#!/usr/bin/env node
/* The relay, and the game's and the phones' ends of it, in Node:

     node cyklar/tests/test-relay.mjs

   Three parts. The first speaks to a relay as a page would, one WebSocket
   at a time, and checks what the relay says and whom it closes: a room
   opened, phones in and out, messages passed each way and to no one else,
   a code taken, a game or a phone that connects again, a phone removed, a
   room full, closed, and run out. The second is the same rules run without
   a network (who may use the relay, which addresses are rooms), and which
   relay a page has: the site's own for a page of the site, none for a page
   served from anywhere else, and the one it names itself. The third
   connects CY_NET's RelayHost and RelayGuest (cyklar-net.js) through the
   relay: links made, lost and made anew on each side, and when a phone
   gives up.

   The relay is the tests' own (relay-local.mjs, started here on a free
   port), which runs the rooms' rules of cyklar/relay/room.mjs. With
   RELAY_URL=ws://... the first and third parts speak to that relay instead:
   the Cloudflare Worker run by `wrangler dev`, or the one deployed (give
   RELAY_ORIGIN an origin it takes). The room that runs out is then left
   out: it needs the relay's clock turned. Exit status 0 when every check
   passes. */

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { start, clock } from './relay-local.mjs';
import { LIMITS, allowed, asked } from '../relay/room.mjs';

const require = createRequire(import.meta.url);
const N = require('../js/cyklar-net.js');

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) {
    failures.push(label);
    console.log(`FAIL  ${label}: ${a} (expected ${b})`);
  } else if (process.env.VERBOSE) console.log(`ok    ${label}`);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await wait(10);
  }
  return !!fn();
}

const local = process.env.RELAY_URL ? null : await start(0);
const BASE = (process.env.RELAY_URL || `ws://127.0.0.1:${local.port}`).replace(/\/+$/, '');
const ORIGIN = process.env.RELAY_ORIGIN || 'http://127.0.0.1:8872';
const socket = (address) => new WebSocket(address, { headers: { Origin: ORIGIN } });
// The checks of what is taken for dead, or for gone, ping in tens of milliseconds where the pages do in seconds.
// That suits a relay on this machine; one across the internet, where an answer can take a tenth of a second now
// and then, gets five times as long for each.
const FAR = !/^wss?:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/.test(BASE + '/');
const K = FAR ? 5 : 1;

// a room of this run's own: four of the letters, by chance
const code = () => N.roomCode();
const key = (n) => `key-of-the-test-${String(n).padStart(4, '0')}`;
const gid = (n) => `guest-${String(n).padStart(4, '0')}`;

// One connection, as a page has it: what came, in order, and how it ended.
function client(path, origin = ORIGIN) {
  const c = { got: [], byes: [], code: null, closing: null, ws: null };
  c.ws = new WebSocket(BASE + path, origin == null ? undefined : { headers: { Origin: origin } });
  // how it ended: by the relay's last word, or else by the code of the closing
  c.ws.onmessage = (e) => {
    const bye = /^~\{"t":"bye","code":(\d+)\}$/.exec(e.data);
    if (bye) { c.code = Number(bye[1]); c.byes.push(Number(bye[1])); } else c.got.push(e.data);
  };
  c.ws.onerror = () => {};
  c.ws.onclose = (e) => { c.closing = e.code; if (c.code == null) c.code = e.code; };
  c.opened = new Promise((r) => { c.ws.onopen = () => r(true); c.ws.addEventListener('close', () => r(false)); });
  c.has = (text, ms) => until(() => c.got.includes(text), ms);
  c.ended = (ms) => until(() => c.code != null, ms);
  c.send = (text) => c.ws.send(text);
  c.close = () => { try { c.ws.close(); } catch (e) { /* closed */ } };
  return c;
}
const host = (room, k) => client(`/room/${room}?role=host&key=${k}`);
const guest = (room, id) => client(`/room/${room}?role=guest&id=${id}`);
const said = (c) => c.got.filter((x) => x !== '~q');

/* ── The relay, spoken to ────────────────────────────────────────────── */

{
  const R = code();
  const early = guest(R, gid(1));
  await early.ended();
  check('a phone at a code no game holds is turned away', early.code, 4404);

  const h = host(R, key(1));
  check('a game opens a room', [await h.opened, await h.has('~{"t":"room","guests":[]}')], [true, true]);

  const stranger = client(`/room/${R}?role=guest&id=${gid(9)}`, 'https://elsewhere.example');
  await stranger.ended();
  check('a page from elsewhere is not let in', [await stranger.opened, stranger.got], [false, []]);
  const nameless = client(`/room/${R}?role=guest&id=${gid(9)}`, null);
  await nameless.ended();
  check('nor a connection that says no origin', await nameless.opened, false);

  const a = guest(R, gid(1));
  check('a phone comes in by the code, and is told the game is there', [await a.opened, await a.has('~{"t":"in","host":true}')], [true, true]);
  check('the game is told who', await h.has(`~{"t":"join","g":"${gid(1)}"}`));
  const b = guest(R, gid(2));
  await b.has('~{"t":"in","host":true}');
  await h.has(`~{"t":"join","g":"${gid(2)}"}`);

  a.send('{"t":"hi","name":"Ada"}');
  check('what a phone says reaches the game, under the phone\'s id', await h.has(`${gid(1)}\n{"t":"hi","name":"Ada"}`));
  h.send(`${gid(1)}\n{"t":"v","n":1}`);
  check('what the game says to a phone reaches that phone', await a.has('{"t":"v","n":1}'));
  await wait(60);
  check('and no other', said(b), ['~{"t":"in","host":true}']);
  a.send('~{"t":"kick","g":"' + gid(2) + '"}');
  h.send(`${gid(7)}\n{"t":"v","n":2}`);
  h.send('no phone named here');
  const long = 'x'.repeat(LIMITS.chars + 1);
  a.send(long);
  a.send('{"after":"the long one"}');
  check('a phone still hears nothing but its own, and the relay goes on', await h.has(`${gid(1)}\n{"after":"the long one"}`));
  check('a message too long is not passed on, nor a phone\'s word to the relay, nor one for a phone that is not there',
    [h.got.some((x) => x.length > LIMITS.chars), b.code, said(a).length, said(b).length], [false, null, 2, 1]);
  a.send('~p');
  h.send('~p');
  check('a ~p is answered ~q', [await a.has('~q'), await h.has('~q')], [true, true]);

  const other = host(R, key(2));
  await other.ended();
  check('another game cannot take the code', other.code, 4409);
  check('and the room is as it was', [h.code, a.code], [null, null]);

  // a phone that connects again takes its own place
  const before = h.got.length;
  const a2 = guest(R, gid(1));
  check('a phone that connects again is in', await a2.has('~{"t":"in","host":true}'));
  await a.ended();
  check('its older connection is closed for it', a.code, 4001);
  await wait(80);
  check('and the game is told it came in, not that it left', h.got.slice(before), [`~{"t":"join","g":"${gid(1)}"}`]);

  // a phone goes
  b.close();
  check('a phone whose connection ends: the game is told', await h.has(`~{"t":"left","g":"${gid(2)}"}`));

  // the game goes and comes back
  h.close();
  check('the game\'s connection ends: its phones are told, and stay', [await a2.has('~{"t":"host","on":false}'), a2.code], [true, null]);
  a2.send('{"t":"said while the game was away"}');
  const late = guest(R, gid(3));
  check('a phone can come in meanwhile, and is told the game is not there', await late.has('~{"t":"in","host":false}'));
  const thief = host(R, key(2));
  await thief.ended();
  check('the code is still the game\'s own', thief.code, 4409);
  const h2 = host(R, key(1));
  await until(() => h2.got.length > 0);
  check('the game comes back with its key, and is told who is in the room', [...JSON.parse(h2.got[0].slice(1)).guests].sort(), [gid(1), gid(3)]);
  check('and the phones that it is back', [await a2.has('~{"t":"host","on":true}'), await late.has('~{"t":"host","on":true}')], [true, true]);
  await wait(60);
  check('what was said while it was away is not kept', h2.got.length, 1);

  // the game connects again while its older connection is still up
  const h3 = host(R, key(1));
  await until(() => h3.got.length > 0);
  await h2.ended();
  check('the game connected twice: the older connection is closed', h2.code, 4001);
  await wait(80);
  check('and the phones are not told that it went', a2.got.filter((x) => x === '~{"t":"host","on":false}').length, 1);

  // removed
  h3.send(`~{"t":"kick","g":"${gid(3)}"}`);
  await late.ended();
  check('a phone the game removes is closed, and told so', late.code, 4403);
  check('the game is told it left', await h3.has(`~{"t":"left","g":"${gid(3)}"}`));

  // dropped: unlike a phone removed, it may come back
  const quietOne = guest(R, gid(4));
  await quietOne.has('~{"t":"in","host":true}');
  h3.send(`~{"t":"drop","g":"${gid(4)}"}`);
  await quietOne.ended();
  const left4 = () => h3.got.filter((x) => x === `~{"t":"left","g":"${gid(4)}"}`).length;
  check('a phone the game drops is closed, and told that it was dropped', [quietOne.code, await until(() => left4() === 1)], [4002, true]);
  const backOne = guest(R, gid(4));
  check('and it can come in again', await backOne.has('~{"t":"in","host":true}'));
  backOne.close();
  await until(() => left4() === 2);

  // full
  const many = [];
  for (let i = 0; i < LIMITS.guests - 1; i++) many.push(guest(R, gid(100 + i)));
  await Promise.all(many.map((m) => m.has('~{"t":"in","host":true}')));
  const extra = guest(R, gid(200));
  await extra.ended();
  check(`a room has ${LIMITS.guests} phones and no more`, [many.every((m) => m.code == null), extra.code], [true, 4429]);
  const a3 = guest(R, gid(1));
  check('one of them can still connect again', await a3.has('~{"t":"in","host":true}'));

  // closed
  h3.send('~{"t":"end"}');
  await Promise.all([a3, ...many].map((m) => m.ended()));
  check('the game closes the room: every phone is closed', [...new Set([a3, ...many].map((m) => m.code))], [4404]);
  await h3.ended();
  check('and the game\'s own connection', h3.code, 1000);
  const after = guest(R, gid(1));
  await after.ended();
  check('the code is no room any more', after.code, 4404);
  const next = host(R, key(2));
  check('and another game can open one under it', await next.has('~{"t":"room","guests":[]}'));
  next.send('~{"t":"end"}');
  await next.ended();
}

if (local) {
  // a room whose game does not come back
  const R = code();
  const h = host(R, key(5));
  await h.has('~{"t":"room","guests":[]}');
  const a = guest(R, gid(1));
  await a.has('~{"t":"in","host":true}');
  h.close();
  await a.has('~{"t":"host","on":false}');
  clock.skew += LIMITS.idleMs - 5000;
  await local.rooms.get(R).at.tick();
  const b = guest(R, gid(2));
  check('a room waits for its game', [await b.has('~{"t":"in","host":false}'), a.code], [true, null]);
  clock.skew += 6000;
  await local.rooms.get(R).at.tick();
  await a.ended();
  await b.ended();
  check('ten minutes, and the room is gone', [a.code, b.code], [4404, 4404]);
  const other = host(R, key(6));
  check('its code is free for another game', await other.has('~{"t":"room","guests":[]}'));
  other.close();
  // the same without the clock's call: whoever comes next finds it run out
  const R2 = code();
  const h2 = host(R2, key(7));
  await h2.has('~{"t":"room","guests":[]}');
  const c = guest(R2, gid(3));
  await c.has('~{"t":"in","host":true}');
  h2.close();
  await c.has('~{"t":"host","on":false}');
  clock.skew += LIMITS.idleMs + 1;
  const d = guest(R2, gid(4));
  await d.ended();
  await c.ended();
  check('a room run out is gone for whoever comes next, and for those waiting in it', [d.code, c.code], [4404, 4404]);
  const back = host(R2, key(7));
  check('its game, back too late, opens an empty room', await back.has('~{"t":"room","guests":[]}'));
  back.close();
  clock.skew = 0;
}

/* ── The rules that need no network ──────────────────────────────────── */

{
  const u = (s) => new URL(s, 'https://relay.example');
  check('a room\'s address, for the game', asked(u('/room/BCDF?role=host&key=0123456789abcdef')), { code: 'BCDF', role: 'host', key: '0123456789abcdef' });
  check('and for a phone', asked(u('/room/BCDF?role=guest&id=abcdefgh')), { code: 'BCDF', role: 'guest', id: 'abcdefgh' });
  check('what is no room\'s address', ['/room/ABCD?role=guest&id=abcdefgh', '/room/BCD?role=guest&id=abcdefgh', '/room/bcdf?role=guest&id=abcdefgh',
    '/room/BCDF?role=guest&id=short', '/room/BCDF?role=guest&id=has%0Anewline', '/room/BCDF?role=host&key=short', '/room/BCDF?role=tv&key=0123456789abcdef',
    '/room/BCDF', '/rooms/BCDF?role=guest&id=abcdefgh', '/'].map((p) => asked(u(p))), new Array(10).fill(null));
  check('every code the game makes is a room\'s', Array.from({ length: 400 }, () => N.roomCode()).every((c) => asked(u(`/room/${c}?role=guest&id=abcdefgh`))));
  check('the pages that may use the relay', ['https://kvotab.se', 'https://kvotab.se.evil.example', 'http://kvotab.se', 'https://www.kvotab.se', '', null]
    .map((o) => allowed(o, 'https://kvotab.se')), [true, false, false, false, false, false]);
  check('any port, where the list says so', ['http://127.0.0.1:8872', 'http://127.0.0.1', 'http://127.0.0.1:88x', 'http://127.0.0.1.evil.example:80', 'https://kvotab.se']
    .map((o) => allowed(o, 'https://kvotab.se, http://127.0.0.1:*')), [true, true, false, false, true]);
  check('a code as it is typed', ['bcdf', ' B c-D f ', 'BCDF', 'ABCD', 'BCD', 'BCDFG', '', null].map((x) => N.roomTyped(x)), ['BCDF', 'BCDF', 'BCDF', '', '', '', '', '']);

  // Which relay a page has. A page is stood in for by its address (location.origin) and by what it names
  // itself before its scripts run (window.__kvotRelay).
  const pageAt = (origin, named) => {
    globalThis.location = { origin };
    globalThis.window = named === undefined ? {} : { __kvotRelay: named };
    try { return N.relayAddress(); } finally { delete globalThis.location; delete globalThis.window; }
  };
  const site = pageAt('https://kvotab.se');
  check('a page of the site has the site\'s relay: a wss address, with no / at its end', /^wss:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(site), true);
  check('a page served from anywhere else has none, and asks nothing of it',
    ['http://127.0.0.1:8872', 'http://localhost:8000', 'http://kvotab.se', 'https://www.kvotab.se', 'https://kvotab.se.example.com', 'https://example.com', 'null', 'file://']
      .map((o) => pageAt(o)), new Array(8).fill(''));
  check('a page that names a relay has that one, wherever it is served from', [pageAt('http://127.0.0.1:8872', 'ws://127.0.0.1:8972/'), pageAt('https://kvotab.se', 'ws://127.0.0.1:8972')],
    ['ws://127.0.0.1:8972', 'ws://127.0.0.1:8972']);
  check('and one that names none has none, on the site too', [pageAt('https://kvotab.se', ''), pageAt('http://127.0.0.1:8872', '')], ['', '']);
  // the pages the relay takes (ORIGINS in its wrangler.toml) and the pages that are given it are the same
  const toml = readFileSync(new URL('../relay/wrangler.toml', import.meta.url), 'utf8');
  const origins = (toml.match(/^ORIGINS\s*=\s*"([^"]*)"/m) || [])[1] || '';
  check('the relay takes the pages that are given it', [origins !== '', allowed('https://kvotab.se', origins)], [true, true]);
  check('and every page it takes is given it', origins.split(',').map((s) => s.trim()).filter(Boolean).map((o) => pageAt(o) === site), origins.split(',').map((s) => s.trim()).filter(Boolean).map(() => true));
}

/* ── The game's end and a phone's ────────────────────────────────────── */

{
  const hostLinks = [];
  const states = [];
  const rooms = [];
  const game = new N.RelayHost({ url: BASE, socket, onLink: (l) => hostLinks.push(l), onState: (s) => states.push(s), onRoom: (c) => rooms.push(c) });
  check('with no relay named there is none to open', [new N.RelayHost({}).open(), N.relayAddress()], [false, '']);
  check('the game opens its room', [game.open(), await until(() => game.state === 'open'), rooms.length, N.roomTyped(game.code) === game.code, states], [true, true, 1, true, ['connecting', 'open']]);

  const lost = new N.RelayGuest(game.code === 'BBBB' ? 'CCCC' : 'BBBB', { url: BASE, socket, onGone: (why) => { lost.why = why; } });
  lost.open();
  check('a phone at a code that is no room is told so', [await until(() => lost.state === 'gone'), lost.why], [true, 'no room']);

  const phoneLinks = [];
  const phoneStates = [];
  const phone = new N.RelayGuest(game.code, { url: BASE, socket, onLink: (l) => phoneLinks.push(l), onState: (s) => phoneStates.push(s), onGone: (why) => { phone.why = why; } });
  phone.open();
  check('a phone comes in: a link at each end', [await until(() => phoneLinks.length === 1 && hostLinks.length === 1), phone.state, hostLinks[0].id === phone.id, hostLinks[0].open, phoneLinks[0].open],
    [true, 'open', true, true, true]);
  // what comes before anyone listens is kept
  phoneLinks[0].send({ t: 'hi', name: 'Ada' });
  phoneLinks[0].send({ t: 'ready' });
  await until(() => hostLinks[0].inbox.length === 2);
  const heard = [];
  hostLinks[0].onmessage = (m) => heard.push(m);
  check('what a phone says before the game listens is kept, in order', heard, [{ t: 'hi', name: 'Ada' }, { t: 'ready' }]);
  const seen = [];
  phoneLinks[0].onmessage = (m) => seen.push(m);
  hostLinks[0].send({ t: 'v', n: 1, text: 'åäö \n "quoted"' });
  check('the game to the phone, whatever the text', [await until(() => seen.length === 1), seen[0]], [true, { t: 'v', n: 1, text: 'åäö \n "quoted"' }]);
  check('each link counts what it carried', [phoneLinks[0].sent, hostLinks[0].received, hostLinks[0].sent, phoneLinks[0].received], [2, 2, 1, 1]);

  // the phone's connection goes (its screen locked): it finds its way back by itself
  const closes = [];
  hostLinks[0].onclose = (why) => closes.push('game: ' + why);
  phoneLinks[0].onclose = (why) => closes.push('phone: ' + why);
  phone.ws.close();
  check('a phone whose connection goes: its link closes, and a new one is made at each end without anyone doing anything',
    [await until(() => phoneLinks.length === 2 && hostLinks.length === 2 && hostLinks[1].open), phoneLinks[0].closed, hostLinks[0].closed, phone.state, hostLinks[1].id === phone.id],
    [true, true, true, 'open', true]);
  check('each end was told its link closed', [closes.filter((c) => c.startsWith('phone')), closes.filter((c) => c.startsWith('game')).length], [['phone: relay lost'], 1]);
  check('a closed link sends nothing', [phoneLinks[0].send({ t: 'late' }), hostLinks[0].send({ t: 'late' })], [false, false]);
  check('the game still has one link for the phone', game.links.size, 1);
  phoneLinks[1].send({ t: 'hi', name: 'Ada' });
  check('the new link carries', await until(() => hostLinks[1].inbox.length === 1));

  // a connection that says nothing any more is found out by the ~p
  const quiet = new N.RelayGuest(game.code, { url: BASE, socket, pingMs: 60 * K, onLink: (l) => { quiet.n = (quiet.n || 0) + 1; } });
  quiet.open();
  await until(() => quiet.n === 1);
  const dead = quiet.ws;
  dead.onmessage = null;          // nothing is heard on it any more
  const sentOn = dead.send.bind(dead);
  dead.send = () => {};           // and nothing gets out
  check('a connection gone silent is let go and another made', [await until(() => quiet.n === 2 && quiet.ws !== dead, 2000 * K), quiet.state], [true, 'open']);
  void sentOn;
  check('one kept alive by its answers is left alone', await (async () => { const ws = quiet.ws; await wait(400 * K); return quiet.ws === ws; })());
  quiet.close();
  await until(() => game.links.size === 1);

  // a phone the game hears nothing from
  {
    const links = [];
    const g2 = new N.RelayHost({ url: BASE, socket, pingMs: 60 * K, quietMs: 600 * K, onLink: (l) => { links.push(l); l.onclose = (why) => { l.why = why; }; } });
    g2.open();
    await until(() => g2.state === 'open');
    const p2 = new N.RelayGuest(g2.code, { url: BASE, socket, pingMs: 60 * K, onLink: () => { p2.n = (p2.n || 0) + 1; } });
    p2.open();
    await until(() => links.length === 1 && p2.n === 1);
    await wait(1300 * K);
    check('a phone says that it is there, and keeps its link though it says nothing else', [links.length, links[0].open, p2.n, links[0].received], [1, true, 1, 0]);
    p2.pulse = () => {};   // in the room still, and silent
    check('a phone the game does not hear: its link is closed as silent', [await until(() => links[0].closed, 3000 * K), links[0].why], [true, 'silent']);
    check('and the phone, dropped at the relay, comes in again by itself', [await until(() => links.length >= 2 && p2.n >= 2 && p2.state === 'open', 3000 * K), p2.done], [true, false]);
    delete p2.pulse;
    await wait(800 * K);
    const n = links.length;
    await wait(1300 * K);
    check('heard again, it keeps the link it has', [links.length, links[n - 1].open, links[n - 1].why || ''], [n, true, '']);
    p2.close();
    g2.close();
  }

  // the game's connection goes: the phones wait, and all are linked anew when it is back
  const n0 = hostLinks.length;
  game.ws.close();
  check('the game\'s connection goes: its links close, and the phone waits', [await until(() => phoneStates.includes('waiting')), phoneLinks[1].closed, hostLinks[n0 - 1].closed], [true, true, true]);
  check('the game finds its way back: the same room, a new link at each end',
    [await until(() => game.state === 'open' && hostLinks.length === n0 + 1 && phoneLinks.length === 3 && phone.state === 'open'), rooms.length, rooms[0] === rooms[1]], [true, 2, true]);
  phoneLinks[2].send({ t: 'hi', again: true });
  check('and it carries', await until(() => hostLinks[n0].inbox.length === 1));

  // the game removes a phone
  hostLinks[n0].close('removed');
  check('a link the game closes: the phone is told it was removed, and does not come back', [await until(() => phone.state === 'gone'), phone.why, phoneLinks[2].closed], [true, 'removed', true]);
  await wait(150);
  check('no new link was made for it', [hostLinks.length, game.links.size], [n0 + 1, 0]);

  // a phone that leaves
  const leaver = new N.RelayGuest(game.code, { url: BASE, socket, onLink: (l) => { leaver.l = l; } });
  leaver.open();
  await until(() => !!leaver.l && game.links.size === 1);
  const its = [...game.links.values()][0];
  leaver.l.close('left');
  check('a phone closes its link: the game\'s link for it closes, and the phone does not come back', [await until(() => its.closed && game.links.size === 0), leaver.done], [true, true]);

  // a code that is taken
  const second = new N.RelayHost({ url: BASE, socket });
  second.code = game.code;
  second.open();
  check('a game that asks for a code in use gets another', [await until(() => second.state === 'open'), second.code !== game.code, game.state], [true, true, 'open']);
  second.close();

  // the game closes the room
  const last = new N.RelayGuest(game.code, { url: BASE, socket, onGone: (why) => { last.why = why; } });
  last.open();
  await until(() => last.state === 'open');
  game.close();
  check('the game closes: its phones are told there is no room', [await until(() => last.state === 'gone'), last.why, game.state], [true, 'no room', 'off']);
}

if (local) {
  // the relay out of reach
  const game = new N.RelayHost({ url: BASE, socket });
  game.open();
  await until(() => game.state === 'open');
  const phone = new N.RelayGuest(game.code, { url: BASE, socket, giveUpMs: 900, onGone: (why) => { phone.why = why; } });
  phone.open();
  await until(() => phone.state === 'open');
  const port = local.port;
  await local.close();
  check('the relay gone: both ends try again', [await until(() => game.state === 'lost' && phone.state === 'lost'), phone.done], [true, false]);
  check('a phone gives up after its time, and says so', [await until(() => phone.state === 'gone', 8000), phone.why], [true, 'no contact']);
  check('the game goes on trying', [game.state, game.done], ['lost', false]);
  const again = await start(port);
  check('the relay back: the game opens its room anew, under its code', [await until(() => game.state === 'open', 8000), again.rooms.has(game.code)], [true, true]);
  game.close();
  phone.close();
  await again.close();
}

console.log(`${checks - failures.length} of ${checks} checks passed`);
if (failures.length) process.exitCode = 1;
setTimeout(() => process.exit(process.exitCode || 0), 200).unref();
