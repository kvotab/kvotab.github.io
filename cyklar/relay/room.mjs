/* ==========================================================================
   THE RELAY - A ROOM (room.mjs)

   A room is one game and its phones. The game (the host) opens it under a
   code of four letters and a key of its own; the phones (guests) come in by
   the code. The relay passes what a phone says to the game and what the
   game says to a phone, and nothing else: it keeps no message, and of a
   room only its key and when it was made.

   What goes over a connection is text:

     a phone to the relay     its message, as it is
     the relay to the game    <the phone's id> \n <its message>
     the game to the relay    <a phone's id> \n <the message for it>
     the relay to a phone     the message, as it is

   and what the relay itself says or is told starts with ~ and is JSON:

     to the game    ~{"t":"room","guests":[ids]}   the room is open; who is in it
                    ~{"t":"join","g":id}           a phone came in (or came back)
                    ~{"t":"left","g":id}           a phone's connection ended
     to a phone     ~{"t":"in","host":true|false}  in the room; is the game there
                    ~{"t":"host","on":true|false}  the game came back, or went
     from the game  ~{"t":"kick","g":id}           end a phone's connection for good
                    ~{"t":"drop","g":id}           end it; the phone may connect again
                    ~{"t":"end"}                   close the room
     from anyone    ~p                             answered with ~q

   A connection the relay will not have is told so, ~{"t":"bye","code":n},
   and closed with the same code (a page is not always shown the code of
   a closing, or shown it late: the word before it is what it goes by):

     4001 replaced   a newer connection took its place (the same phone, or
                     the same game, connected again)
     4002 dropped    the game has not heard from this phone for a while (a
                     phone that is there after all connects again)
     4403 removed    the game ended this phone's connection
     4404 no room    no game holds this code (never did, or it ended)
     4409 taken      another game holds this code
     4429 full       the room has its sixteen phones

   A game that loses its connection has ten minutes to come back with its
   key; its phones wait in the room meanwhile. After that the room is gone.

   The rules are written against `at`, the place a room lives in, so that
   the same rules run in a Cloudflare Durable Object (worker.js) and in the
   tests' own relay (../tests/relay-local.mjs):

     at.get(name), at.put(name, value), at.clear()   what the room remembers
     at.sockets(tag)      its open connections: 'host', 'guest' or 'g:<id>'
     at.accept(sock, tags, note), at.note(sock)      a connection taken in
     at.refuse(sock, code, why, last)                or not: sent `last`, closed
     at.send(sock, text), at.close(sock, code, why)
     at.wake(ms)          have tick() called in ms
     at.now()
   ========================================================================== */

export const LIMITS = {
  guests: 16,              // phones in a room
  chars: 131072,           // the longest message taken
  idleMs: 10 * 60 * 1000,  // how long a room waits for its game to come back
};

export const CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/;
const ID = /^[A-Za-z0-9_-]{8,24}$/;
const KEY = /^[A-Za-z0-9_-]{16,64}$/;

const tell = (c) => '~' + JSON.stringify(c);
const bye = (code) => tell({ t: 'bye', code });

// A connection in the room is ended, or one at the door turned away.
function shut(at, sock, code, why) {
  at.send(sock, bye(code));
  at.close(sock, code, why);
}
const turnAway = (at, sock, code, why) => at.refuse(sock, code, why, bye(code));

// What a connection asks for, by its address: /room/<code>?role=host&key=...
// or ?role=guest&id=... Null for anything else.
export function asked(url) {
  const m = /^\/room\/([A-Z]{4})$/.exec(url.pathname);
  if (!m || !CODE.test(m[1])) return null;
  const role = url.searchParams.get('role');
  if (role === 'host') {
    const key = url.searchParams.get('key') || '';
    return KEY.test(key) ? { code: m[1], role, key } : null;
  }
  if (role === 'guest') {
    const id = url.searchParams.get('id') || '';
    return ID.test(id) ? { code: m[1], role, id } : null;
  }
  return null;
}

// Whether a page at this origin may use the relay. `list` is origins with
// commas between; one that ends in :* takes any port (for trying it out on
// one's own machine).
export function allowed(origin, list) {
  const o = String(origin || '');
  if (!o) return false;
  return String(list || '').split(',').map((s) => s.trim()).filter(Boolean).some((a) => (
    a.endsWith(':*') ? o === a.slice(0, -2) || (o.startsWith(a.slice(0, -1)) && /^\d+$/.test(o.slice(a.length - 1))) : o === a
  ));
}

function ids(at) {
  const seen = new Set();
  for (const s of at.sockets('guest')) {
    const n = at.note(s);
    if (n && n.id) seen.add(n.id);
  }
  return [...seen];
}

// A room whose game went and did not come back in time.
function ranOut(at, room) {
  return !at.sockets('host').length && room.hostLeft > 0 && at.now() - room.hostLeft >= LIMITS.idleMs;
}

async function empty(at) {
  for (const g of at.sockets('guest')) shut(at, g, 4404, 'no room');
  await at.clear();
}

// A new connection.
export async function enter(at, sock, ask) {
  let room = await at.get('room');
  if (room && ranOut(at, room)) {
    await empty(at);
    room = null;
  }
  if (ask.role === 'host') {
    if (room && room.key !== ask.key) return turnAway(at, sock, 4409, 'taken');
    for (const old of at.sockets('host')) shut(at, old, 4001, 'replaced');
    await at.put('room', { key: ask.key, made: room ? room.made : at.now(), hostLeft: 0 });
    at.accept(sock, ['host'], { role: 'host' });
    at.send(sock, tell({ t: 'room', guests: ids(at) }));
    for (const g of at.sockets('guest')) at.send(g, tell({ t: 'host', on: true }));
    return undefined;
  }
  if (!room) return turnAway(at, sock, 4404, 'no room');
  const same = at.sockets('g:' + ask.id);
  if (!same.length && ids(at).length >= LIMITS.guests) return turnAway(at, sock, 4429, 'full');
  for (const old of same) shut(at, old, 4001, 'replaced');
  at.accept(sock, ['guest', 'g:' + ask.id], { role: 'guest', id: ask.id });
  const hosts = at.sockets('host');
  at.send(sock, tell({ t: 'in', host: hosts.length > 0 }));
  for (const h of hosts) at.send(h, tell({ t: 'join', g: ask.id }));
  return undefined;
}

// A connection said something.
export async function said(at, sock, text) {
  if (typeof text !== 'string' || text.length > LIMITS.chars) return;
  if (text === '~p') { at.send(sock, '~q'); return; }
  const note = at.note(sock);
  if (!note) return;
  if (note.role === 'guest') {
    if (text[0] === '~') return;
    for (const h of at.sockets('host')) at.send(h, note.id + '\n' + text);
    return;
  }
  if (text[0] === '~') {
    let c = null;
    try { c = JSON.parse(text.slice(1)); } catch (e) { return; }
    if (!c || typeof c !== 'object') return;
    if ((c.t === 'kick' || c.t === 'drop') && ID.test(String(c.g))) {
      const gone = c.t === 'kick' ? [4403, 'removed'] : [4002, 'dropped'];
      for (const g of at.sockets('g:' + c.g)) shut(at, g, gone[0], gone[1]);
    } else if (c.t === 'end') {
      await empty(at);
      shut(at, sock, 1000, 'ended');
    }
    return;
  }
  const cut = text.indexOf('\n');
  if (cut < 8 || cut > 24) return;
  const id = text.slice(0, cut);
  if (!ID.test(id)) return;
  const body = text.slice(cut + 1);
  for (const g of at.sockets('g:' + id)) at.send(g, body);
}

// A connection ended.
export async function left(at, sock) {
  const note = at.note(sock);
  if (!note) return;
  if (note.role === 'guest') {
    if (at.sockets('g:' + note.id).some((s) => s !== sock)) return;   // the same phone has a newer one
    for (const h of at.sockets('host')) at.send(h, tell({ t: 'left', g: note.id }));
    return;
  }
  if (at.sockets('host').some((s) => s !== sock)) return;             // the game has a newer one
  const room = await at.get('room');
  if (!room) return;                                                   // the game closed the room itself
  room.hostLeft = at.now();
  await at.put('room', room);
  for (const g of at.sockets('guest')) at.send(g, tell({ t: 'host', on: false }));
  at.wake(LIMITS.idleMs + 1000);
}

// Called when a time asked for with at.wake() has come.
export async function tick(at) {
  const room = await at.get('room');
  if (room && ranOut(at, room)) await empty(at);
}
