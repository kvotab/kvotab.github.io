/* ==========================================================================
   THE FAMILY LINK (family.js)

   A family's devices share what is done in the games. Nobody has an account:
   one device makes a family, which is a secret; the others get the secret in
   a link, a QR code or a code to type. Everything is locked with it on the
   device (family-lock.js) before it goes to the server (../worker/), which
   keeps it without being able to read it. What was changed on two devices is
   put together on the devices (family-merge.js, family-sync.js).

   Nothing is asked of any server before somebody has made or joined a family.

   A game takes part by a small file of its own, which calls

     KVOT_FAMILY.game({
       id: 'winnetkakort',      what its box is called; never to be changed
       title: 'Winnetkakort',   as the texts call it
       lang: () => 'sv',        or 'en'
       single: false,           true for a game that one person at a time
                                plays: then each person has a box of their own
       untouched: () => true,   (single) whether nothing has been done here yet
       parts: [adapter],        what family-sync.js asks of a game; more than
                                one when it keeps things in several stores, or
                                things of several kinds. Those after the first
                                have a `box`, an ending for the box's name. In
                                a game for one, a part that is `common` is the
                                whole family's, whoever plays (songs somebody
                                has written, say); the first one never is
     })

   when it has started, and

     KVOT_FAMILY.changed('winnetkakort')   each time the game has saved
     KVOT_FAMILY.on('winnetkakort')        whether it is shared from here
     KVOT_FAMILY.also('winnetkakort')      ' Det gäller på familjens alla
                                           enheter.', or nothing: to end a
                                           question about removing something
     KVOT_FAMILY.me()                      what the one who uses this device
                                           is called, or ''
     KVOT_FAMILY.stop('sudoku')            it is not shared from here any
                                           more, until somebody says so in the
                                           dialog, and what was kept here of
                                           it for the family is forgotten:
                                           before a game forgets what this
                                           browser has, and no other

   In the game's settings, wherever they are drawn:

     <fieldset data-family-if hidden>      shown when there is a server
       <legend>Familjen</legend>
       <div data-family data-text="wk-help" data-button="wk-btn wk-btn-quiet"></div>
     </fieldset>

   The div is filled in here and kept up to date; its text and button take the
   classes named. A page that draws its settings by script calls refresh()
   when it has drawn them.

   This file knows the browser and the dialog. What is kept in the browser:

     localStorage kvot.family.v1   the secret, who this device is, the people
                                   and the devices, who plays which game here
     IndexedDB    kvot-family      boxes: what each box held when it was last
                                   seen; left: what others than the one who
                                   plays had done here in a family that this
                                   browser has left
   ========================================================================== */

/* Where one of the files it needs has not come, a page goes on as it does without a server. (Had this one just stopped,
   its name would be of no use for good: even typeof throws at it, and so would a game each time it saves.) */
const KVOT_FAMILY = (begin => {
  try {
    return begin(FAM_MERGE, FAM_LOCK, FAM_SYNC, FAM_WORDS);
  } catch (e) {
    ignoreFailure('family: beginning', e);
    return { game() {}, changed() {}, refresh() {}, open() {}, stop() {}, ready: () => false, on: () => false, also: () => '', me: () => '' };
  }
})((FAM_MERGE, FAM_LOCK, FAM_SYNC, FAM_WORDS) => {
  'use strict';

  /* The server (family/worker/README.md says how it is put up). While SERVER
     is '' the pages show nothing of all this. The tests name one of their own
     in window.__kvotFamily. */
  const SERVER = 'https://kvot-family.kvotab.workers.dev';
  const PAGES = ['https://kvotab.se'];

  const KEY = 'kvot.family.v1', MARK = '#familj=', DAY = 86400e3;
  /* The boxes that belong to one person, with what the game is called: what goes when a person is removed, whichever game's
     page that is done on. */
  const PERSONAL = { piano: 'Pianoskolan', blockmodellen: 'Blockmodellen', 'blockmodellen/rita': '', sudoku: 'Sudoku' };

  const server = () => (typeof window.__kvotFamily === 'string' ? window.__kvotFamily : PAGES.includes(location.origin) ? SERVER : '');
  const ready = () => !!server() && !!(window.crypto && crypto.subtle);
  /* How long ago. What lies ahead of the clock was put down when the clock was wrong, and is long ago. */
  const ago = at => { const ms = Date.now() - at; return ms < 0 ? Infinity : ms; };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const isObject = FAM_MERGE.isObject;

  /* ── What this browser knows of the family ───────────────────────────── */

  const text = (x, most) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, most) : '');
  /* Only what can be used, and no more than fits: the first ones by their ids, the same on every device. */
  const some = (x, most, how) => Object.fromEntries((isObject(x) ? Object.keys(x) : []).filter(id => /^[\w-]{1,30}$/.test(id) && isObject(x[id]) && text(x[id].name, 40)).sort().slice(0, most).map(id => [id, how(x[id])]));
  const people = x => some(x, 40, p => ({ name: text(p.name, 30) }));
  const devices = x => some(x, 60, d => ({ name: text(d.name, 40), day: /^\d{4}-\d\d-\d\d$/.test(d.day) ? d.day : '', who: text(d.who, 30) }));
  function read() {
    let h;
    try { h = JSON.parse(localStorage.getItem(KEY)); } catch (e) { h = null; }
    if (!isObject(h) || h.v !== 1 || !FAM_LOCK.readSecret(h.secret) || !text(h.device, 30)) return null;
    const games = {};
    for (const [id, g] of Object.entries(isObject(h.games) ? h.games : {})) if (isObject(g)) games[id] = { who: text(g.who, 30), off: g.off === true, asked: g.asked === true };
    return { v: 1, secret: h.secret, device: h.device, me: text(h.me, 30), mark: text(h.mark, 40), gone: h.gone === true, kept: h.kept === true, people: people(h.people), devices: devices(h.devices), games };
  }

  let home = null, holds = true; // what is known, and whether this browser keeps it
  /** What is known, as it is now: another tab may have changed it a moment ago. */
  const known = () => { if (holds) home = read(); return home; };
  function write() {
    try { if (home) localStorage.setItem(KEY, JSON.stringify(home)); else localStorage.removeItem(KEY); holds = true; } catch (e) { holds = false; ignoreFailure('family: keeping', e); }
  }
  function change(how) { if (known()) { how(home); write(); } refresh(); }
  /* What was begun in a family that this browser has left in the meantime goes no further. */
  const member = secret => { if (!known() || home.secret !== secret) throw FAM_LOCK.trouble('left'); };
  const personOf = id => (home && home.people[id] ? home.people[id].name : '');
  const here = id => (home.games[id] || (home.games[id] = { who: '', off: false, asked: false }));

  function deviceName() {
    const ua = navigator.userAgent, touch = navigator.maxTouchPoints > 1, app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const sv = lang() === 'sv';
    const what = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? (sv ? 'Androidtelefon' : 'Android phone') : (sv ? 'Androidplatta' : 'Android tablet'))
      : /CrOS/.test(ua) ? 'Chromebook' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? (sv ? 'Windowsdator' : 'Windows PC') : /Linux/.test(ua) ? (sv ? 'Linuxdator' : 'Linux PC') : (sv ? 'Enhet' : 'Device');
    return app ? `${what}, ${sv ? 'hemskärmen' : 'home screen'}` : what;
  }

  /** This device was here today, and who uses it. Those that have not been seen for half a year fall away. */
  function seen() {
    if (!known()) return;
    const d = home.devices[home.device], old = new Date(Date.now() - 180 * DAY).toISOString().slice(0, 10);
    if (d && d.day === today() && d.who === home.me) return;
    change(h => {
      h.devices[h.device] = { name: d ? d.name : deviceName(), day: today(), who: h.me };
      for (const [id, x] of Object.entries(h.devices)) if (x.day && x.day < old) delete h.devices[id];
    });
  }

  /* ── Words ───────────────────────────────────────────────────────────── */

  const lang = () => { const g = g0(); return g && g.lang() === 'en' ? 'en' : 'sv'; };
  const say = (word, vars = {}) => FAM_WORDS[lang()][word].replace(/\{(\w+)\}/g, (all, k) => (vars[k] === undefined ? all : vars[k]));
  const time = at => new Date(at).toLocaleTimeString(lang() === 'sv' ? 'sv-SE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  function dayText(day) {
    if (!day) return '';
    const ago = Math.round((new Date(`${today()}T12:00`) - new Date(`${day}T12:00`)) / DAY);
    if (ago === 0) return say('today');
    if (ago === 1) return say('yesterday');
    return new Date(`${day}T12:00`).toLocaleDateString(lang() === 'sv' ? 'sv-SE' : 'en-GB', { day: 'numeric', month: 'long' });
  }

  const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

  /* ── The server ──────────────────────────────────────────────────────── */

  let held = { secret: '', keys: null };
  async function keysOf(secret) {
    if (held.secret !== secret) held = { secret, keys: FAM_LOCK.open(FAM_LOCK.readSecret(secret)) };
    return held.keys;
  }

  let aloft = 0; // bytes on their way that arrive though the page is shut: a browser takes 64 KiB of them at a time
  /**
   * One question. Gives {head, rest}; throws with why = 'offline' when there
   * is no answer, or the server's own word for what is wrong. 'conflict' is an
   * answer like any other.
   */
  async function send(path, head, body = null, going = false) {
    const line = new TextEncoder().encode(`${JSON.stringify(head)}\n`), bytes = body ? FAM_LOCK.joined(line, body) : line;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
    const lives = (!!body || going) && aloft + bytes.length < 60000, weight = lives ? bytes.length : 0;
    let r, all;
    const ask = async keepalive => {
      // No headers of its own, so that the browser need not ask first whether it may ask.
      r = await fetch(server() + path, { method: 'POST', body: bytes, credentials: 'omit', cache: 'no-store', redirect: 'error', keepalive, signal: stop.signal });
      all = new Uint8Array(await r.arrayBuffer());
    };
    aloft += weight;
    try {
      // A browser may count what has just arrived for a moment yet, and refuse the next: then that goes like anything else.
      await ask(lives).catch(e => { if (!lives || stop.signal.aborted) throw e; return ask(false); });
    } catch (e) {
      throw FAM_LOCK.trouble('offline', String(e));
    } finally { clearTimeout(timer); aloft -= weight; }
    const end = all.indexOf(10);
    let said = null;
    try { said = JSON.parse(new TextDecoder().decode(all.subarray(0, end))); } catch (e) { /* not the server that answered */ }
    if (end < 0 || !isObject(said) || r.status >= 500 && said.error !== 'full') throw FAM_LOCK.trouble('offline', `answered ${r.status}`);
    if (!r.ok && said.error !== 'conflict') throw FAM_LOCK.trouble(said.error || 'offline', `refused: ${r.status}`);
    return { status: r.status, head: said, rest: all.subarray(end + 1) };
  }

  /* What a box looks like inside its lock. */
  async function opened(keys, box, bytes) {
    const it = await FAM_LOCK.unlock(keys, box, bytes);
    if (isObject(it) && it.v > 1) throw FAM_LOCK.trouble('newer');
    if (!isObject(it) || it.v !== 1 || !isObject(it.data) || typeof it.gen !== 'string') throw FAM_LOCK.trouble('broken');
    return { gen: it.gen, seen: isObject(it.seen) ? it.seen : {}, data: it.data };
  }
  /* gone() is asked when a box that was there has been taken away: whether it is to be put there again. */
  function netFor(keys, going, still = () => {}, gone = async () => {}) {
    const to = `/f/${keys.id}`, about = async (what, box) => ({ do: what, pass: keys.pass, box: await FAM_LOCK.nameOf(keys, box) });
    const ask = async (...a) => { const got = await send(...a); still(); return got; };
    return {
      async get(box, not) {
        const { head, rest } = await ask(to, { ...await about('get', box), not }, null, going);
        if (not && !head.ver) await gone();
        return { ver: head.ver, box: rest.length ? await opened(keys, box, rest) : undefined };
      },
      async put(box, ver, it, less) {
        const { status, head, rest } = await ask(to, { ...await about('put', box), ver, ...(less ? { less } : {}) }, await FAM_LOCK.lock(keys, box, { v: 1, ...it }), going);
        if (status === 409 && ver && !head.ver) await gone();
        return status === 409 ? { ok: false, ver: head.ver, box: rest.length ? await opened(keys, box, rest) : undefined } : { ok: true, ver: head.ver };
      },
      async days(box) { return (await ask(to, await about('days', box))).head.days; },
      /** The box as it was that day: in the end, and before something was taken out of it. The last one first. */
      async day(box, day) {
        const those = [];
        for (const { ver } of (await this.days(box)).filter(d => d.day === day)) {
          const { rest } = await ask(to, { ...await about('get', box), was: ver });
          if (rest.length) those.push(await opened(keys, box, rest)); // it may have gone since, to make room
        }
        return those;
      },
      async drop(box) { await ask(to, await about('drop', box)); },
    };
  }

  /* ── What each box held when it was last seen (IndexedDB) ────────────── */

  const memory = new Map(); // for a browser that keeps nothing
  let base = null, unread = 0;
  const done = r => new Promise((go, fail) => { r.onsuccess = () => go(r.result); r.onerror = () => fail(r.error); r.onblocked = () => fail(new Error('blocked')); });
  function database() {
    if (!base) {
      base = (async () => {
        const r = indexedDB.open('kvot-family', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('boxes'); r.result.createObjectStore('left', { autoIncrement: true }); };
        const db = await done(r);
        db.onversionchange = () => { db.close(); base = null; };
        db.onclose = () => { base = null; };
        return db;
      })();
    }
    return base;
  }
  /**
   * One transaction: what(boxes, left, t) asks, and gives the request, or a list of them. Safari may have lost the
   * database while the page slept, or never answer: then it is opened once more, and after that it is an error.
   */
  async function within(mode, what) {
    for (let again = true; ; again = false) {
      let timer = 0;
      const late = new Promise((go, fail) => { timer = setTimeout(() => fail(new Error('the database does not answer')), 10000); });
      try {
        const t = (await Promise.race([database(), late])).transaction(['boxes', 'left'], mode), r = what(t.objectStore('boxes'), t.objectStore('left'), t);
        await Promise.race([new Promise((go, fail) => { t.oncomplete = go; t.onabort = () => fail(t.error || new Error('aborted')); }), late]);
        return Array.isArray(r) ? r.map(x => x.result) : r.result;
      } catch (e) {
        base = null;
        if (!again) throw e;
      } finally { clearTimeout(timer); }
    }
  }
  const keepFor = (keys, still = () => {}) => ({
    async get(box) {
      const at = `${keys.id}/${box}`;
      if (memory.has(at)) return memory.get(at);
      let got = null;
      try { got = await within('readonly', boxes => boxes.get(at)); unread = 0; } catch (e) {
        ignoreFailure('family: reading what was known', e);
        // Not read is not the same as not known: it is tried again later, unless the database is broken for good.
        if (home && home.kept && unread++ < 3) throw FAM_LOCK.trouble('offline', 'what was known could not be read');
      }
      still();
      return got || null;
    },
    async put(box, it) {
      const at = `${keys.id}/${box}`;
      let kept = true;
      try {
        // Told that this is all of it, the database is done sooner: the page may be on its way out.
        await within('readwrite', (boxes, left, t) => { const r = boxes.put(it, at); if (t.commit) t.commit(); return r; });
      } catch (e) { kept = false; ignoreFailure('family: keeping what is known', e); }
      still();
      if (kept) memory.delete(at); else memory.set(at, it);
      if (kept && !home.kept) change(h => { h.kept = true; });
    },
  });

  /* One at a time for a game in a browser, in whichever tab: its boxes may lie in one store. A tab that was put to sleep
     in the middle does not hold the others up for ever: when they have tried for three quarters of a minute they take over,
     and what it had begun goes no further. `what` is given a function to call after each wait, which throws if that has
     happened. Whoever has pressed a button is patient, and waits a quarter of a minute for the turn; else it is tried again
     in three seconds. Throws 'taken' when the turn is somebody else's. */
  const turns = new Map(), misses = new Map();
  async function alone(name, what, patient = false) {
    if (!navigator.locks) { // before Safari 15.4: one at a time in a tab
      const now = (turns.get(name) || Promise.resolve()).then(() => what(() => {}));
      turns.set(name, now.catch(() => {}));
      return now;
    }
    const missed = misses.get(name) || 0, stop = new AbortController(), timer = patient ? setTimeout(() => stop.abort(), 15000) : 0;
    let last = 0, robbed = false, got = null;
    const still = () => { if (robbed || Date.now() - last > 30000) throw FAM_LOCK.trouble('taken'); last = Date.now(); };
    try {
      await navigator.locks.request(`kvot-family ${name}`, missed > 14 ? { steal: true } : patient ? { signal: stop.signal } : { ifAvailable: true }, async lock => {
        clearTimeout(timer);
        if (!lock) return;
        last = Date.now();
        // An error is told as one: thrown in here it would be put in Firefox's console, though it is taken care of.
        got = await what(still).then(result => ({ result }), error => ({ error }));
      });
    } catch (e) {
      if (e.name !== 'AbortError') throw e;
      robbed = last > 0; got = null; // else it has waited long enough
    } finally { clearTimeout(timer); }
    if (!got) { misses.set(name, robbed ? 0 : missed + (patient ? 5 : 1)); throw FAM_LOCK.trouble('taken'); }
    if (got.error) throw got.error;
    misses.delete(name);
    return got.result;
  }

  /* ── The games ───────────────────────────────────────────────────────── */

  const games = new Map(); // id -> what the game gave, and how it goes
  const g0 = () => [...games.values()].find(g => !g.quiet); // the page's game
  let own = false;          // the family is changing the store itself just now
  const mine = f => (...a) => { const was = own; own = true; try { return f(...a); } finally { own = was; } };

  /* The people and the devices are shared the same way, from what is above. */
  const about = {
    id: 'familj', title: '', single: false, quiet: true, lang: () => lang(),
    parts: [{
      rules: { 'devices.*.day': 'max' },
      store() { if (!known()) throw FAM_LOCK.trouble('left'); return home; },
      mark: () => about.parts[0].store().mark,
      stamp(mark) { change(h => { h.mark = mark; }); },
      out: h => ({ people: h.people, devices: h.devices }),
      into: (shared, h) => ({ ...h, people: people(shared.people), devices: devices(shared.devices) }),
      take(h, mark) { change(now => { now.people = h.people; now.devices = h.devices; now.mark = mark; }); },
      busy: () => false,
    }],
  };

  /**
   * The person whose store it is. Its mark says so, if it was given since this device joined: before that somebody else
   * may have played here. Else it is whoever was said here, or it was found to be the last time.
   */
  function whose(g, part = g.parts[0]) {
    if (!g.single || part.common) return '';
    const [id, device] = String(part.mark() || '').split('.'), { who } = here(g.id);
    if (device === home.device && home.people[id]) return id;
    if (home.people[who]) return who;
    return g.untouched() && home.people[home.me] ? home.me : '';
  }
  const markOf = who => `${who}.${home.device}`;
  const nameOf = (g, part) => `${g.id}${part.box ? `/${part.box}` : ''}`;
  const boxFor = (g, part, who = whose(g, part)) => `${nameOf(g, part)}${g.single && !part.common ? `/${who}` : ''}`;
  const shares = g => !!home && !home.gone && ready() && !here(g.id).off && (!g.single || !!whose(g));

  function game(it) {
    const g = { ...it, parts: it.parts.map(p => ({ ...p, take: mine(p.take), stamp: mine(p.stamp), before: mine(p.before || (() => {})) })), timer: 0, due: 0, begun: [0, 0, 0, 0], running: null, again: false, dirty: false, queued: false, since: 0, tries: 0, at: 0, trouble: '', rest: 0 };
    games.set(g.id, g);
    if (g.quiet) return;
    start();
    refresh();
  }

  function soon(g, ms) {
    const due = Date.now() + ms;
    if (g.timer && g.due <= due) return;
    clearTimeout(g.timer);
    g.due = due;
    g.timer = setTimeout(() => { g.timer = 0; go(g); }, ms);
  }
  /** So long, in ms, has what is done here to wait: not after half a minute's quiet, nor for the first four times in two minutes. */
  const pause = g => Math.max(0, Math.min(30000 - ago(g.begun[3]), 120000 - ago(g.begun[0])));
  /**
   * The game has saved. That is shared at once, or as soon as a row of quick presses is over: whoever has just made
   * something ready for somebody else may shut the page in the next moment. While somebody goes on and on it is shared twice
   * a minute, and no more often when nobody answers.
   */
  function changed(id) {
    const g = games.get(id), now = Date.now();
    if (own || !g || !shares(g)) return;
    g.dirty = true;
    if (!g.since) g.since = now;
    if (!g.queued) { // else it asks for its turn every third second, whatever is done meanwhile
      clearTimeout(g.timer); g.timer = 0;
      const wait = ago(g.begun[3]) > 30000 ? 100 : Math.max(500, pause(g));
      soon(g, Math.max(0, Math.min(wait, g.since + 30000 - now)));
    }
    if (dialog && dialog.open && view.live && !waiting) view.live();
  }

  /** One part in step. What was begun goes no further when the game is not shared from here any more, or somebody else plays it. */
  async function bring(g, part, still, going = false, what = FAM_SYNC.run) {
    const { secret, device } = home, keys = await keysOf(secret);
    member(secret);
    part.before();
    const who = whose(g, part), box = boxFor(g, part, who);
    const same = () => { still(); member(secret); if (here(g.id).off || whose(g, part) !== who) throw FAM_LOCK.trouble('left'); };
    same();
    // Somebody who has been removed is not to be put there again by a device that has not heard of it.
    const gone = async () => { if (who) { await go(games.get('familj')); same(); } };
    const said = await what(box, part, { device, newId: FAM_LOCK.newId, whose: markOf(who), net: netFor(keys, going, same, gone), keep: keepFor(keys, same) });
    part.noted = part.mark();
    return said;
  }
  /** All of a game in step, part by part. */
  async function inStep(g, still, going = false) {
    if (!known() || !shares(g)) throw FAM_LOCK.trouble('left'); // while it waited for its turn
    // From here on it is known whose it is, also when a part has no mark as yet, or a store has lost its own.
    const who = whose(g), said = [];
    if (who && here(g.id).who !== who) change(() => { here(g.id).who = who; });
    // What is done in any of its parts from now on is new to the family, however long it takes until it answers.
    for (const part of g.parts) if (part.noted !== part.mark()) await bring(g, part, still, going, FAM_SYNC.note);
    await bringAlong(g, still);
    for (const part of g.parts) said.push(await bring(g, part, still, going));
    return said;
  }

  /**
   * Brings a game in step, now or when somebody's hands are off it. What has been done here does not wait for them, for it
   * changes nothing on the page that it is sent, unless they go on and on. Resolves when it is done, however it went.
   */
  function go(g, why = '') {
    if (!shares(g)) return Promise.resolve();
    if (g.running) { g.again = true; return g.running; }
    const rest = g.rest - Date.now(); // an hour at the most, unless the clock was wrong
    if (rest > 0 && rest <= 3600e3 && why !== 'now') { soon(g, rest); return Promise.resolve(); }
    if (why !== 'going' && !(g.since && !pause(g)) && g.parts.some(p => p.busy())) { g.dirty = true; soon(g, 1500); return Promise.resolve(); }
    if (g.dirty) g.begun = [...g.begun.slice(1), Date.now()]; // a look at what is new does not hold back what is done after it
    clearTimeout(g.timer); g.timer = 0; g.again = false; g.dirty = false; g.queued = false; g.since = 0;
    g.running = (async () => {
      try {
        const said = await alone(g.id, still => inStep(g, still, why === 'going'), why === 'now'), again = said.includes('again');
        g.trouble = ''; g.tries = 0; g.rest = 0;
        if (again || said.includes('waiting')) { g.dirty = true; soon(g, again ? 3000 : 1500); }
        if (!again) g.at = Date.now();
      } catch (e) { failed(g, e); }
      g.running = null;
      refresh();
      if (g.again) soon(g, 300);
    })();
    refresh();
    return g.running;
  }
  function failed(g, e) {
    const why = e && e.why;
    if (why === 'left') return;
    g.dirty = true;
    if (why === 'taken') { g.queued = true; soon(g, 3000); return; }
    if (why === 'offline') { g.trouble = why; soon(g, [5, 15, 60, 300, 900][Math.min(g.tries++, 4)] * 1000); return; }
    if (why === 'gone') { change(h => { h.gone = true; }); return; }
    g.trouble = ['full', 'size', 'often', 'newer', 'broken'].includes(why) ? why : 'fault';
    g.rest = Date.now() + (why === 'often' ? 3600e3 : 600e3); // no sooner than that
    if (g.trouble === 'fault') reportFailure('family: sharing', e);
    else soon(g, g.rest - Date.now());
  }

  const all = f => { for (const g of games.values()) if (shares(g)) f(g); };
  let started = false, touched = Date.now(), beat = 0;
  /* While somebody sits here: what have the others done? Asked every other minute, and only in a family. */
  function listen() {
    if (!!home === !!beat) return;
    if (!home) { clearInterval(beat); beat = 0; return; }
    beat = setInterval(() => {
      if (document.hidden || ago(touched) > 600e3) return;
      all(g => { if (!g.timer && !g.running && ago(g.at) > (g.quiet ? 3600e3 : 110e3)) go(g); });
    }, 20000);
  }
  function start() {
    if (!ready()) return;
    if (!started) {
      started = true;
      if (!games.has('familj')) game(about);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) { all(g => { if (g.dirty || g.timer) go(g, 'going'); }); return; }
        if (known() && !home.gone) seen();
        all(g => { if (ago(g.at) > 10000) go(g); });
      });
      window.addEventListener('online', () => all(g => { if (g.trouble === 'offline') { g.tries = 0; go(g); } }));
      window.addEventListener('pageshow', e => { if (e.persisted) all(g => go(g)); });
      window.addEventListener('storage', e => {
        if (e.key !== KEY && e.key !== null) return;
        const had = home && home.secret;
        home = read(); behind = null;
        refresh();
        if (home && home.secret !== had) all(g => go(g));
      });
      let rested = false;
      for (const what of ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'keyup']) {
        document.addEventListener(what, () => {
          rested = rested || ago(touched) > 60e3;
          touched = Date.now();
          if (!rested || what.endsWith('down')) return;
          // Whoever comes back to a page that has lain there awake is to go on with what is new, and not with what it had. That comes
          // when the first press is over: what is under the finger, or has the keyboard, is not to be drawn anew.
          rested = false;
          all(g => { if (!g.quiet && ago(g.at) > 10000) soon(g, 100); });
        }, { capture: true, passive: true });
      }
      window.addEventListener('hashchange', e => { if (invitation(new URL(e.newURL).hash)) invited(); });
    }
    listen();
    if (home && !home.gone) {
      seen();
      all(g => go(g));
    }
    if (link) invited(); else askWho();
  }

  /* ── The link ────────────────────────────────────────────────────────── */

  /* It is read as soon as this file is, before the game looks at the address,
     and taken out of it at once: it is a key, and is not to be left there. (The
     browser's history has it all the same, as the address that was opened.) */
  let link = null; // {secret} or {broken: true}
  function invitation(hash) {
    if (!hash.startsWith(MARK) || !ready()) return false;
    const secret = FAM_LOCK.readSecret(hash.slice(MARK.length));
    link = secret ? { secret: FAM_LOCK.showSecret(secret) } : { broken: true };
    history.replaceState(history.state, '', location.pathname + location.search);
    return true;
  }
  const linkText = () => `${location.origin}${location.pathname}${MARK}${home.secret}`;

  /* ── Making, joining, leaving ────────────────────────────────────────── */

  async function begin(secret, make, name) {
    const keys = await keysOf(secret), device = FAM_LOCK.newId();
    const fresh = { v: 1, secret, device, me: '', mark: '', gone: false, kept: false, people: {}, devices: {}, games: {} };
    if (make) {
      await send(`/f/${keys.id}`, { do: 'make', pass: keys.pass });
      fresh.me = FAM_LOCK.newId();
      fresh.people[fresh.me] = { name };
    } else {
      // Who is in it already is asked before this device joins.
      const got = await netFor(keys).get('familj', 0);
      if (!got.box) throw FAM_LOCK.trouble('gone');
      Object.assign(fresh, { people: people(got.box.data.people), devices: devices(got.box.data.devices) });
    }
    const free = () => { if (known() && !home.gone) throw FAM_LOCK.trouble('another'); }; // another tab was before this one
    free();
    await forget(home);
    free();
    if (!dialog.open) throw FAM_LOCK.trouble('left'); // whoever has shut it in the meantime did not want to
    home = fresh;
    write();
    seen();
    if (make) await go(games.get('familj'));
  }
  /** Whoever uses this device: somebody who is there, or a new one. */
  const personCalled = name => Object.keys(home.people).find(k => home.people[k].name.toLocaleLowerCase('sv') === name.toLocaleLowerCase('sv')) || '';
  function thatIs(id, name) {
    change(h => {
      const me = id || personCalled(name) || FAM_LOCK.newId();
      if (!h.people[me]) h.people[me] = { name };
      h.me = me;
    });
    seen();
    all(g => go(g));
  }
  async function leave() {
    if (home && !home.gone) {
      // The others see that it has gone, if they can be told.
      try { change(now => { delete now.devices[now.device]; }); await go(games.get('familj')); } catch (e) { ignoreFailure('family: leaving', e); }
    }
    const was = home;
    home = null; write(); held = { secret: '', keys: null };
    for (const g of games.values()) { clearTimeout(g.timer); g.timer = 0; g.trouble = ''; g.at = 0; g.dirty = false; }
    await forget(was);
    refresh();
  }
  async function end() {
    const keys = await keysOf(home.secret);
    try { await send(`/f/${keys.id}`, { do: 'end', pass: keys.pass }); } catch (e) { if (e.why !== 'gone') throw e; }
    change(h => { h.gone = true; });
    await leave();
  }
  /** A family that has been removed from the server is made once more, with the same link, of what is here. */
  async function again() {
    const keys = await keysOf(home.secret);
    await send(`/f/${keys.id}`, { do: 'make', pass: keys.pass });
    await forget(home);
    change(h => { h.gone = false; });
    await Promise.all([...games.values()].filter(shares).map(g => go(g)));
  }

  /* In a game for one only what the one who plays has done lies in the game's own store; what others have done here is in
     the family's boxes. When this browser leaves the family that is kept, by the name of whoever did it, and put into
     theirs when somebody in a family here is called so again. */
  let behind = null; // [[key, {part, name, data}]], as it was last read
  function ofOthers(h, at, rec) {
    const [, id, ...rest] = at.split('/'), who = rest.pop();
    return rec.box && h.people[who] && (h.games[id] || {}).who !== who ? { part: [id, ...rest].join('/'), name: h.people[who].name, data: rec.box.data } : null;
  }
  /** What was known of the family's boxes goes; h is what was known of the family. */
  async function forget(h) {
    memory.clear(); behind = null;
    try {
      const id = h && (await keysOf(h.secret)).id;
      await within('readwrite', (boxes, left) => {
        const r = boxes.openCursor();
        r.onsuccess = () => {
          const c = r.result, stays = c && h && c.key.startsWith(`${id}/`) && ofOthers(h, c.key, c.value);
          if (stays) left.add(stays);
          if (c) { c.delete(); c.continue(); }
        };
        return r;
      });
    } catch (e) { ignoreFailure('family: forgetting', e); }
  }
  /** The games in which others than the one who plays now have done something here, by their titles. */
  async function others() {
    try {
      const { id } = await keysOf(home.secret), [at, all] = await within('readonly', boxes => [boxes.getAllKeys(), boxes.getAll()]);
      const those = at.filter((k, i) => k.startsWith(`${id}/`) && ofOthers(home, k, all[i])).map(k => k.split('/')[1]);
      return [...new Set(those)].map(name => (games.get(name) || {}).title || PERSONAL[name] || name);
    } catch (e) { ignoreFailure('family: who has played here', e); return []; }
  }
  async function bringAlong(g, still) {
    if (!g.single) return;
    const { secret } = home, keys = await keysOf(secret), same = () => { still(); member(secret); };
    if (!behind) behind = await within('readonly', (boxes, left) => [left.getAllKeys(), left.getAll()]).then(([at, all]) => at.map((k, i) => [k, all[i]]), () => []);
    for (const [at, it] of behind) {
      const part = g.parts.find(p => !p.common && nameOf(g, p) === it.part), id = part && personCalled(it.name);
      if (!id) continue;
      try {
        // As if a device that has it in its store met the family for the first time.
        let store = part.into(it.data, part.fresh(), FAM_SYNC.Ids({}, FAM_LOCK.newId)), mark = '';
        const stand = { ...part, store: () => store, mark: () => mark, stamp(m) { mark = m; }, take(s, m) { store = s; mark = m; }, busy: () => false };
        const said = await FAM_SYNC.run(boxFor(g, part, id), stand, { device: FAM_LOCK.newId(), newId: FAM_LOCK.newId, whose: markOf(id), net: netFor(keys, false, same), keep: { get: async () => null, put: async () => {} } });
        if (said === 'again') continue;
        await within('readwrite', (boxes, left) => left.delete(at));
        behind = behind.filter(x => x[0] !== at);
      } catch (e) {
        if (['offline', 'left', 'taken', 'gone'].includes(e.why)) throw e;
        ignoreFailure('family: what others have done here', e); // it stays where it is, and does not stand in the way
      }
    }
  }

  /** Another person plays this game here from now on: in all its parts at once, or not at all, and then false. */
  async function turnTo(g, id) {
    // What is here, with the same numbers for the same things each time it is asked.
    const now = part => { let n = 0; return JSON.stringify([part.mark(), part.out(part.store(), FAM_SYNC.Ids({}, () => `x${n++}`))]); };
    const did = await alone(g.id, async still => {
      if (!known()) throw FAM_LOCK.trouble('left');
      const { secret } = home, keys = await keysOf(secret), same = () => { still(); member(secret); }, ready = [];
      await bringAlong(g, still);
      for (const part of g.parts.filter(p => !p.common && whose(g, p) !== id)) {
        // What is here has to be with the family before it is left behind.
        let was = null;
        for (let i = 0; i < 4 && was === null; i++) {
          const as = now(part), how = await bring(g, part, still);
          // In the middle of something, too: whoever asks for it means it, and what is new there is not needed here any more.
          if (['even', 'waiting'].includes(how) && now(part) === as) was = as;
        }
        if (was === null) return false;
        ready.push([part, was, await FAM_SYNC.turnTo(boxFor(g, part, id), part, { newId: FAM_LOCK.newId, whose: markOf(id), net: netFor(keys, false, same), keep: keepFor(keys, same) })]);
      }
      if (ready.some(([part, was]) => now(part) !== was)) return false;
      for (const [, , take] of ready) take();
      change(() => { here(g.id).who = id; });
      return true;
    }, true);
    if (did) go(g);
    return did;
  }

  /** What an earlier day had and has gone since comes back here, and with that to the others. Gives the word for how it went. */
  async function bringBack(g, day) {
    const said = await alone(g.id, async still => {
      if (!known()) throw FAM_LOCK.trouble('left');
      const { secret } = home, keys = await keysOf(secret), same = () => { still(); member(secret); };
      // What the others have done since has to be here first: that day has some of it, too, and it would be counted once more.
      for (const part of g.parts) {
        let how = '';
        for (let i = 0; i < 4 && !['even', 'taken'].includes(how); i++) how = await bring(g, part, still);
        if (!['even', 'taken'].includes(how)) throw FAM_LOCK.trouble('taken'); // the page is in the middle of something
      }
      const each = [];
      for (const part of g.parts) each.push(await FAM_SYNC.bringBack(boxFor(g, part), part, { newId: FAM_LOCK.newId, net: netFor(keys, false, same), keep: keepFor(keys, same) }, day));
      return each;
    }, true);
    if (said.includes(true) || said.includes('some')) go(g);
    return said.includes('some') || said.includes('full') ? 'backFull' : said.includes(true) ? 'backDone' : 'backNothing';
  }

  /**
   * A game is shared from here, or not any more. What was done, or begun anew, while it was not says nothing about what the
   * family has: with marks that nobody knows the two are put together as at the very first meeting.
   */
  function share(g, on) {
    change(() => { here(g.id).off = !on; });
    if (!on) return;
    for (const part of g.parts) part.stamp(`${markOf(whose(g, part))}.${FAM_LOCK.newId()}`);
    go(g);
  }
  /** It has been said who plays a game here. */
  function playedBy(g, who) {
    change(() => { Object.assign(here(g.id), { who, off: false, asked: true }); });
    all(x => go(x));
  }

  /** This browser is to forget a game: what was kept of it for the family goes, too, whoever did it. */
  function stop(id) {
    if (known()) change(() => { here(id).off = true; });
    const its = name => name === id || name.startsWith(`${id}/`);
    behind = null;
    for (const at of memory.keys()) if (its(at.slice(at.indexOf('/') + 1))) memory.delete(at);
    within('readwrite', (boxes, left) => {
      const without = (r, those) => { r.onsuccess = () => { const c = r.result; if (c) { if (those(c)) c.delete(); c.continue(); } }; return r; };
      return [without(boxes.openCursor(), c => its(c.key.slice(c.key.indexOf('/') + 1))), without(left.openCursor(), c => its(c.value.part))];
    }).catch(e => ignoreFailure('family: forgetting a game', e));
  }

  async function removePerson(id) {
    const keys = await keysOf(home.secret), net = netFor(keys), boxes = new Set(Object.keys(PERSONAL).map(box => `${box}/${id}`));
    for (const g of games.values()) for (const part of g.parts) if (g.single && !part.common) boxes.add(boxFor(g, part, id));
    for (const box of boxes) await net.drop(box);
    change(h => {
      delete h.people[id];
      if (h.me === id) h.me = '';
      for (const g of Object.values(h.games)) if (g.who === id) g.who = '';
    });
    await go(games.get('familj'));
    for (const box of boxes) await net.drop(box); // a device that had not heard of it yet may have put it there again
  }

  /* ── In the settings ─────────────────────────────────────────────────── */

  const TROUBLE = { offline: 'offlineText', size: 'fullText', full: 'fullText', often: 'oftenText', newer: 'newerText', broken: 'brokenText', fault: 'faultText' };
  /** What the settings say, and what the button there does. */
  function state(g) {
    if (!home) return { say: say('offText'), button: say('offButton'), act: () => open('start') };
    const button = say('onButton'), act = () => open('family');
    if (home.gone) return { say: say('goneText'), button, act };
    if (here(g.id).off) return { say: say('notHere', { game: g.title }), button, act };
    if (g.single && !whose(g)) return { say: say('askText'), button, act: () => open('plays') };
    const trouble = g.trouble || games.get('familj').trouble; // the people and the devices may be in trouble by themselves
    return { say: (g.single ? say('onAs', { who: personOf(whose(g)) }) : say('onText')) + (trouble ? ` ${say(TROUBLE[trouble])}` : ''), trouble, button, act };
  }
  function refresh() {
    listen();
    const g = g0();
    if (!g) return;
    for (const box of document.querySelectorAll('[data-family-if]')) box.hidden = !ready();
    if (!ready()) return;
    for (const at of document.querySelectorAll('[data-family]')) {
      if (!at.firstChild) at.append(h('p', { class: at.dataset.text, role: 'status' }), h('div', { class: at.dataset.row }, h('button', { type: 'button', class: at.dataset.button, onclick: () => state(g).act() })));
      const now = state(g), said = at.firstChild, press = at.querySelector('button');
      if (said.textContent !== now.say) said.textContent = now.say;
      if (press.textContent !== now.button) press.textContent = now.button;
    }
    if (!dialog || !dialog.open || waiting) return;
    if (view.of && (!home || home.secret !== view.of)) show(home ? 'family' : 'start'); // another tab has left the family it is about
    else if (view.live) view.live();
  }

  /* ── The dialog ──────────────────────────────────────────────────────── */

  function h(tag, more = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(more)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v; // only what is made here: the QR code
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
    return e;
  }
  const p = (words, cls) => h('p', { class: cls, text: words });
  const button = (words, act, cls = '') => h('button', { type: 'button', class: `kvf-btn ${cls}`, text: words, onclick: act });
  const pick = (...kids) => h('div', { class: 'kvf-people' }, ...kids);
  const row = (...kids) => h('div', { class: 'kvf-row' }, ...kids);

  let dialog = null, body = null, title = null, note = null, view = {}, from = null, watch = 0, calm = 0, waiting = false;
  function open(name, more) {
    if (!dialog) {
      title = h('h2', { class: 'kvf-title', tabindex: '-1' });
      body = h('div', { class: 'kvf-body' });
      note = h('p', { class: 'kvf-note', role: 'status' });
      const shut = h('button', { type: 'button', class: 'kvf-shut', onclick: close }, h('span', { 'aria-hidden': 'true', text: '×' }));
      dialog = h('dialog', { class: 'kvf-dialog', 'aria-labelledby': 'kvf-title' }, h('div', { class: 'kvf-head' }, title, shut), body, note);
      title.id = 'kvf-title';
      dialog.shut = shut;
      // A press beside it closes it, when it began beside it too.
      let outside = false;
      dialog.addEventListener('pointerdown', e => { outside = e.target === dialog; });
      dialog.addEventListener('click', e => { if (e.target === dialog && outside) close(); });
      dialog.addEventListener('close', closed); // Escape closes it, too
      // The game under it has keys of its own.
      dialog.addEventListener('keydown', e => e.stopPropagation());
      document.body.append(dialog);
    }
    dialog.lang = lang();
    dialog.shut.setAttribute('aria-label', say('close'));
    if (!dialog.open) { closed(); from = document.activeElement; dialog.showModal(); }
    show(name, more);
  }
  function close() { if (dialog && dialog.open) { dialog.close(); closed(); } }
  /* The browser may tell of it a good while later, when the dialog has been opened again. */
  function closed() {
    if (dialog.open || !view.name) return;
    const { name } = view, on = document.activeElement;
    clearInterval(watch);
    view = {}; body.replaceChildren();
    if (name === 'who') all(g => go(g)); // whoever did not say who they are is in the family all the same
    // The browser gives the focus back to what had it, unless the page has drawn that anew.
    if (from && !from.isConnected && (!on || on === document.body || dialog.contains(on))) { const b = document.querySelector('[data-family] button'); if (b) b.focus({ preventScroll: true }); }
    from = null;
  }
  function tell(words = '', bad = false) { note.textContent = words; note.classList.toggle('kvf-bad', bad); }
  const pressed = () => [...body.querySelectorAll('button, input, summary')];
  /** `again`: the same view with something new in it, which stays where it was. Nothing is shown any more when the dialog has been shut. */
  function show(name, more, again = false) {
    if (!dialog.open) return;
    // The second of two quick taps, or one that was on its way when the view changed, was not meant for what is there now.
    body.classList.add('kvf-calm');
    clearTimeout(calm);
    calm = setTimeout(() => body.classList.remove('kvf-calm'), 400);
    const top = body.scrollTop, on = again ? pressed().indexOf(document.activeElement) : -1, unfolded = again && !!body.querySelector('details[open]');
    if (!again) tell();
    view = { name, of: home ? home.secret : '' };
    const it = VIEWS[name](more);
    title.textContent = it.title;
    body.replaceChildren(...it.body.filter(Boolean));
    view.live = it.live;
    if (unfolded && body.querySelector('details')) body.querySelector('details').open = true;
    body.scrollTop = again ? top : 0;
    if (!again || on >= 0) (pressed()[on] || title).focus({ preventScroll: true });
    if (it.then) it.then();
    // While the family is looked at, the others' doings show at once: whoever invites sees the new device come.
    clearInterval(watch);
    if (it.live) watch = setInterval(() => { const g = games.get('familj'); if (shares(g) && !g.running && !document.hidden && ago(touched) < 600e3) go(g); }, 8000);
  }

  /** While something is asked of the server the dialog says so, and nothing can be pressed twice. `sorry` is what is said when the server has had enough of it. */
  async function doing(what, words = say('wait'), sorry = 'askedOften') {
    if (waiting) return;
    waiting = true;
    const on = document.activeElement;
    tell(words);
    dialog.setAttribute('aria-busy', 'true');
    const those = [...body.querySelectorAll('button, input')].filter(e => !e.disabled);
    for (const e of those) e.disabled = true;
    try {
      await what();
      if (note.textContent === words) tell();
    } catch (e) {
      const why = e && e.why;
      if (why === 'left') tell(); // it was shut in the meantime, or another tab has left the family
      else tell(say({ offline: 'noContact', gone: 'noFamily', full: sorry, often: sorry, another: 'another', taken: 'elsewhere' }[why] || 'fault', { game: g0().title }), true);
      if (!why) reportFailure('family: dialog', e);
    } finally {
      waiting = false;
      dialog.removeAttribute('aria-busy');
      for (const e of those) e.disabled = false;
      // Whoever goes by the keys is where they were, if that is still there.
      if (dialog.open && on && on.isConnected && document.activeElement === document.body) on.focus({ preventScroll: true });
      refresh();
    }
  }

  /** A field with its label and its button; `act` is given what was typed. */
  function field(label, go, act, { value = '', most = 30, code = false } = {}) {
    const input = h('input', { type: 'text', class: `kvf-field${code ? ' kvf-code' : ''}`, maxlength: most, value, autocomplete: 'off', autocorrect: 'off', autocapitalize: code ? 'characters' : 'words', spellcheck: 'false', enterkeyhint: 'go' });
    return h('form', { class: 'kvf-form', onsubmit: e => { e.preventDefault(); const typed = text(input.value, most); if (typed) act(typed); else input.focus(); } },
      h('label', { class: 'kvf-label' }, h('span', { text: label }), input), h('button', { type: 'submit', class: 'kvf-btn kvf-go', text: go }));
  }

  const listed = names => { try { return new Intl.ListFormat(lang(), { type: 'conjunction' }).format(names); } catch (e) { return names.join(', '); } }; // before Safari 14.1: no such thing
  /* Leaving and ending: whoever has played here before the one who plays now is not seen any more, which has to be said. */
  const parting = name => doing(async () => show(name, await others()));
  const ofThose = those => (those.length ? p(say('leaveOthers', { games: listed(those) })) : null);
  /* What was done here before anybody gave a name goes to whoever uses the device, where a game has such a person. */
  const ofNobody = () => (g0().parts.some(x => x.nameless && x.nameless()) ? p(say('whoText'), 'kvf-dim') : null);

  const VIEWS = {
    start: () => ({
      title: say('family'),
      body: [p(say('startText')), p(say('safeText'), 'kvf-dim'), row(button(say('make'), () => show('make'), 'kvf-go'), button(say('join'), () => show('join')))],
    }),

    make: () => ({
      title: say('make'),
      body: [p(say('makeText')), field(say('whoTitle'), say('makeGo'), name => doing(async () => {
        await begin(FAM_LOCK.showSecret(FAM_LOCK.newSecret()), true, name);
        const g = g0();
        if (g.single && !whose(g)) show('plays', 'invite'); else { all(x => go(x)); show('invite'); }
      }, say('wait'), 'tooMany')), ofNobody(), row(button(say('back'), () => show('start')))],
    }),

    join: () => ({
      title: say('join'),
      body: [p(say('joinLink')), p(say('joinCode')),
        field(say('code'), say('joinGo'), typed => {
          const code = FAM_LOCK.readCode(typed);
          if (!code) { tell(say('codeWrong'), true); return; }
          doing(async () => {
            const keys = await FAM_LOCK.openCode(code);
            let secret = null;
            try { secret = await FAM_LOCK.unlockSecret(keys, (await send('/code', { do: 'take', slot: keys.slot })).rest); } catch (e) {
              if (e.why !== 'code' && e.why !== 'often') throw e;
              tell(say(e.why === 'often' ? 'codeOften' : 'codeNone'), true);
              return;
            }
            if (!secret) { tell(say('codeNone'), true); return; }
            await join(FAM_LOCK.showSecret(secret));
          });
        }, { most: 20, code: true }),
        row(button(say('back'), () => show('start')))],
    }),

    invited: secret => ({
      title: say('invitedTitle'),
      body: [p(say('invitedText')), p(say('safeText'), 'kvf-dim'), row(button(say('joinGo'), () => doing(() => join(secret)), 'kvf-go'), button(say('notNow'), close))],
    }),

    /* Words alone, and a way on. */
    told: ({ words, more }) => ({ title: say('family'), body: [p(words), row(...(more || []), button(say('close'), close))] }),

    who: () => ({
      title: say('whoTitle'),
      body: [
        ofNobody(),
        pick(...Object.entries(home.people).map(([id, x]) => button(x.name, () => { thatIs(id, x.name); after(); }, 'kvf-person'))),
        field(say('whoElse'), say('whoGo'), name => { thatIs('', name); after(); }),
      ],
    }),

    plays: (next = 'family') => {
      const g = g0(), order = Object.keys(home.people).sort((a, b) => (b === home.me) - (a === home.me));
      const is = id => { playedBy(g, id); show(next); };
      return {
        title: say('playsTitle', { game: g.title }),
        body: [p(say('playsText')),
          pick(...order.map(id => button(personOf(id), () => is(id), 'kvf-person'))),
          field(say('whoElse'), say('addGo'), name => { const id = personCalled(name) || FAM_LOCK.newId(); change(now => { now.people[id] = now.people[id] || { name }; }); is(id); }),
          row(button(say('playsNot', { game: g.title }), () => { change(() => { Object.assign(here(g.id), { off: true, asked: true }); }); if (next === 'family') close(); else show(next); }))],
        then: () => change(() => { here(g.id).asked = true; }), // once is enough: after that it can be said in the settings
      };
    },

    family: () => {
      const g = g0();
      if (!home) return VIEWS.start();
      const who = g.single ? whose(g) : '', drawn = () => JSON.stringify([home.gone, home.me, home.people, home.devices, here(g.id).off, g.single && whose(g)]), was = drawn();
      const status = p('', 'kvf-status'), live = () => {
        if (drawn() !== was) { show('family', undefined, true); return; } // the others have changed something, or another tab
        const now = state(g);
        status.textContent = g.running ? say('sharing') : now.trouble || !shares(g) ? now.say : g.dirty || g.timer ? say('soonText') : g.at ? say('evenAt', { time: time(g.at) }) : '';
      };
      // A child's device is not to make the old family again when a parent has ended it because its link had gone astray.
      if (home.gone) return { title: say('family'), live, body: [p(say('goneText')), p(say('againText')), row(button(say('againGo'), () => doing(async () => { await again(); show('family'); }, say('wait'), 'tooMany')), button(say('leaveGo'), () => parting('leave')))] };
      live();
      const persons = Object.entries(home.people).sort((a, b) => a[1].name.localeCompare(b[1].name, 'sv'));
      const ours = Object.entries(home.devices).sort((a, b) => (b[1].day > a[1].day) - (b[1].day < a[1].day));
      const tick = h('input', { type: 'checkbox', class: 'kvf-tick', onchange: () => { share(g, tick.checked); show('family', undefined, true); } });
      tick.checked = !here(g.id).off;
      return {
        title: say('family'), live, then: () => { if (g.dirty) go(g); }, // whoever looks wants it done
        body: [
          h('section', {}, h('h3', { text: say('here', { game: g.title }) }),
            h('label', { class: 'kvf-check' }, tick, h('span', { text: say('share', { game: g.title }) })),
            here(g.id).off ? null : status,
            !here(g.id).off && g.single ? (who
              ? h('div', {}, p(say('playsNow', { who: personOf(who) })), persons.length > 1 ? h('details', {}, h('summary', { text: say('turnGo') }), p(say('turnText', { game: g.title, who: personOf(who) }), 'kvf-dim'),
                pick(...persons.filter(([id]) => id !== who).map(([id, x]) => button(say('turnTo', { who: x.name }), () => doing(async () => { if (await turnTo(g, id)) show('family'); else tell(say('elsewhere', { game: g.title }), true); }, say('turning', { who: x.name })), 'kvf-person')))) : null)
              : row(button(say('playsTitle', { game: g.title }), () => show('plays'), 'kvf-go'))) : null),
          h('section', {}, h('h3', { text: say('people') }),
            h('ul', { class: 'kvf-list' }, ...persons.map(([id, x]) => h('li', {}, h('span', { class: 'kvf-grow', text: id === home.me ? `${x.name} ${say('you')}` : x.name }),
              button(say('rename'), () => show('rename', id), 'kvf-small'), persons.length > 1 ? button(say('remove'), () => show('remove', id), 'kvf-small') : null))),
            row(home.people[home.me] ? null : button(say('whoTitle'), () => show('who'), 'kvf-go'), button(say('addPerson'), () => show('add')))),
          h('section', {}, h('h3', { text: say('devices') }),
            h('ul', { class: 'kvf-list' }, ...ours.map(([id, d]) => h('li', {}, h('span', { class: 'kvf-grow', text: personOf(d.who) ? `${d.name} · ${personOf(d.who)}` : d.name }), h('span', { class: 'kvf-dim', text: id === home.device ? say('thisOne') : d.day ? say('lastDay', { day: dayText(d.day) }) : '' })))),
            row(button(say('inviteGo'), () => show('invite'), 'kvf-go'))),
          h('section', {}, h('h3', { text: say('more') }),
            row(shares(g) ? button(say('backGo'), () => show('back')) : null, button(say('leaveGo'), () => parting('leave')), button(say('endGo'), () => parting('end')))),
        ],
      };
    },

    invite: () => {
      const url = linkText(), qr = typeof CY_QR !== 'undefined', at = h('input', { type: 'text', class: 'kvf-field kvf-link', readonly: true, value: url, 'aria-label': say('linkLabel'), onfocus: () => at.select() });
      const code = h('div', { class: 'kvf-coded' }), before = new Set(Object.keys(home.devices));
      const live = () => {
        const came = Object.keys(home ? home.devices : {}).filter(d => !before.has(d));
        if (!came.length || waiting) return;
        for (const d of came) before.add(d);
        tell(say('came', { device: came.map(d => home.devices[d].name).join(', ') }));
      };
      return {
        title: say('inviteTitle'), live,
        body: [p(say(qr ? 'inviteText' : 'inviteLink')),
          qr ? h('div', { class: 'kvf-qr', role: 'img', 'aria-label': say('qrLabel'), html: CY_QR.svg(CY_QR.encode(url, { level: 'M' }), { border: 4 }) }) : null,
          at,
          row(button(say('copy'), async () => { try { await navigator.clipboard.writeText(url); tell(say('copied')); } catch (e) { at.focus(); at.select(); tell(say('copyNot'), true); } }, 'kvf-go'),
            navigator.share ? button(say('send'), () => { navigator.share({ text: say('sendText'), url }).catch(e => { if (e.name !== 'AbortError') ignoreFailure('family: sending the link', e); }); }) : null),
          p(say('inviteCare'), 'kvf-dim'),
          h('section', {}, p(say('homeText')), code, row(button(say('codeGo'), () => doing(async () => {
            const it = FAM_LOCK.newCode(), keys = await FAM_LOCK.openCode(it);
            await send('/code', { do: 'leave', slot: keys.slot }, await FAM_LOCK.lockSecret(keys, FAM_LOCK.readSecret(home.secret)));
            code.replaceChildren(h('output', { class: 'kvf-shown', text: FAM_LOCK.showCode(it) }), p(say('codeText'), 'kvf-dim'));
          }, say('codeWait'), 'codeNot')))),
          row(button(say('back'), () => show('family')))],
      };
    },

    add: () => ({ title: say('addPerson'), body: [field(say('whoCalled'), say('addGo'), name => named('', name)), row(button(say('back'), () => show('family')))] }),
    rename: id => ({ title: say('rename'), body: [field(say('whoCalled'), say('renameGo'), name => named(id, name), { value: personOf(id) }), row(button(say('back'), () => show('family')))] }),
    remove: id => ({
      title: say('removeTitle', { who: personOf(id) }),
      body: [p(say('removeText', { who: personOf(id), games: listed(Object.values(PERSONAL).filter(Boolean)) })), row(button(say('remove'), () => doing(async () => { await removePerson(id); show('family'); })), button(say('cancel'), () => show('family'), 'kvf-go'))],
    }),

    back: () => {
      const g = g0(), list = pick();
      return {
        title: say('backTitle'),
        body: [p(say('backText', { game: g.title })), list, row(button(say('back'), () => show('family')))],
        then: () => doing(async () => {
          const keys = await keysOf(home.secret), net = netFor(keys), days = new Set();
          for (const part of g.parts) for (const { day } of await net.days(boxFor(g, part))) days.add(day);
          // The server's days begin at midnight in Greenwich: noon there is the same day in all of Europe.
          const dated = [...days].sort((a, b) => b - a).map(d => [d, capital(dayText(new Date(d * DAY + DAY / 2).toISOString().slice(0, 10)))]);
          list.replaceChildren(...(dated.length ? dated.map(([d, words]) => button(words, () => doing(async () => { tell(say(await bringBack(g, d))); }), 'kvf-person')) : [p(say('backNone', { game: g.title }))]));
        }),
      };
    },

    leave: (those = []) => ({
      title: say('leaveTitle'),
      body: [p(say('leaveText')), ofThose(those), home.gone || Object.keys(home.devices).length > 1 ? null : p(say('leaveLast')),
        row(button(say('leaveYes'), () => doing(async () => { await leave(); show('told', { words: say('left') }); })), button(say('leaveNo'), () => show('family'), 'kvf-go'))],
    }),
    end: (those = []) => ({
      title: say('endTitle'),
      body: [p(say('endText')), ofThose(those), row(button(say('endYes'), () => doing(async () => { await end(); show('told', { words: say('ended') }); })), button(say('endNo'), () => show('family'), 'kvf-go'))],
    }),
  };

  function named(id, name) {
    if (personCalled(name) && personCalled(name) !== id) { tell(say('taken'), true); return; }
    change(h2 => { h2.people[id || FAM_LOCK.newId()] = { name }; });
    go(games.get('familj'));
    show('family');
  }
  async function join(secret) {
    if (home && !home.gone && home.secret === secret) { show('told', { words: say('already') }); return; }
    if (home && !home.gone) { show('told', { words: say('another'), more: [button(say('leaveGo'), () => parting('leave'))] }); return; }
    await begin(secret, false);
    show('who');
  }
  /* The device knows who it is: on to the game. */
  function after() {
    const g = g0();
    if (g.single && !whose(g)) show('plays'); else show('told', { words: say(holds ? 'joinedText' : 'joinedNot') });
  }
  function invited() {
    const it = link;
    link = null;
    if (!it) return;
    if (it.broken) open('told', { words: say('linkBroken') });
    else open('invited', it.secret);
  }
  /* A game for one, opened for the first time since the device joined: whose is what lies here? */
  function askWho() {
    const g = g0();
    if (g && g.single && home && !home.gone && !here(g.id).off && !here(g.id).asked && !whose(g) && Object.keys(home.people).length) open('plays');
  }

  home = read();
  invitation(location.hash);

  return {
    game, changed, refresh, ready,
    /** The family's box; with 'back' the days that can be fetched back, where the game is shared. */
    open: view => open(!home ? 'start' : view === 'back' && shares(g0()) ? view : 'family'),
    on: id => { const g = games.get(id); return !!g && shares(g); },
    also: id => { const g = games.get(id); return g && shares(g) ? ` ${say('everywhere')}` : ''; },
    me: () => (home && !home.gone ? personOf(home.me) : ''),
    stop,
    /** For the tests: brings everything in step at once, and says how it stands. */
    async now() { for (const g of games.values()) if (shares(g)) { if (g.running) await g.running; await go(g, 'now'); } return KVOT_FAMILY.inspect(); },
    inspect: () => ({ home: home && JSON.parse(JSON.stringify(home)), games: Object.fromEntries([...games.values()].map(g => [g.id, { shares: !!home && shares(g), who: home ? whose(g) : '', dirty: g.dirty, running: !!g.running, timer: !!g.timer, trouble: g.trouble, at: g.at }])), view: view.name || '' }),
  };
});
