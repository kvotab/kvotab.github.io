/* ==========================================================================
   SUDOKU - KEEPING WHAT HAS BEEN DONE SAFE

   All that somebody has done in sudoku.html is one text in the browser's
   storage (SU_RECORD says what is in it). This file sees to it that there is
   more than that one:

     copies    how it stood at the end of a day it was played, for the last
               seven of them and one a week for eight weeks before that; and
               how it stood before it was replaced by a file or by one of the
               copies, or reset. They are in this browser too (IndexedDB
               sudoku-copies), and each says whose it is: in a family several
               people may play here;
     aside     a text that cannot be read (cut short, or not the page's) is
               put aside as it is before anything is written over it;
     fetched   a file of the page's, asked for once more when nothing has
               been heard of it for a while, and then given up: the browser
               itself waits for ever;
     lasting   whether the browser has promised not to clear what is kept
               here when it runs short of room.

   Which copies stay, and what is told of them, needs no page, so that Node
   can run it (sudoku/tests/test-safe.js).
   ========================================================================== */

const SU_SAFE = ((R) => {
  'use strict';

  // ── What a store has in it ────────────────────────────────────────────────

  // How much somebody has done: the puzzles solved, the games in progress
  // and the lessons practised. All of them 0: nothing worth a copy.
  function tally(store) {
    const s = store || {}, add = (o, f) => Object.values(o || {}).reduce((n, x) => n + f(x), 0);
    return {
      solved: Math.max(add(s.stats, (x) => (x && x.solved) || 0), (s.history || []).length),
      going: Object.values(s.games || {}).filter((g) => g && !g.done && R.begun(g)).length,
      lessons: add(s.training, (x) => (x && (x.done || x.clean) ? 1 : 0)),
      mine: Object.keys(s.mine || {}).length,
    };
  }
  const worth = (store) => Object.values(tally(store)).some(Boolean);
  // Whose a store is: its mark begins with that (sudoku-family.js); '' for
  // somebody who is in no family.
  const whoOf = (store) => String((store && store.mark) || '').split('.')[0];

  // ── Which copies stay ─────────────────────────────────────────────────────

  const DAYS = 7, WEEKS = 8, BEFORE = 5, BEFORE_DAYS = 60;
  // The Monday of a day's week, by which two days are known to be of one week.
  const weekOf = (day) => { const n = R.dayNumber(day); return n - ((n + 3) % 7); };
  // A copy of what was last changed at `at`: named by its day, so that the
  // day's later one takes the earlier one's place; one made before something
  // is replaced has a name of its own.
  function copyOf(store, text, why, now) {
    const at = R.when(store.savedAt, now) || now, who = whoOf(store);
    return Object.assign({ key: why === 'day' ? `${who}|day|${R.dayKey(at)}` : `${who}|before|${now}`, why, who, at: why === 'day' ? at : now, text }, tally(store));
  }
  // The names of the copies that go: what is left is, of each person's, the
  // last days, a day a week before them, and the latest of the others.
  function spare(copies, now) {
    const out = [], people = new Set(copies.map((c) => c.who));
    for (const who of people) {
      const mine = copies.filter((c) => c.who === who).sort((a, b) => b.at - a.at);
      const days = mine.filter((c) => c.why === 'day'), weeks = new Set();
      days.slice(0, DAYS).forEach((c) => weeks.add(weekOf(R.dayKey(c.at))));
      const first = new Set(weeks);
      for (const c of days.slice(DAYS)) {
        const w = weekOf(R.dayKey(c.at));
        if (weeks.has(w) || weeks.size - first.size >= WEEKS) out.push(c.key); else weeks.add(w);
      }
      mine.filter((c) => c.why !== 'day').forEach((c, k) => { if (k >= BEFORE || now - c.at > BEFORE_DAYS * 86400000) out.push(c.key); });
    }
    return out;
  }

  // ── The copies themselves ─────────────────────────────────────────────────

  // A browser that has no IndexedDB, or none here (some private windows), has
  // no copies: every call is refused then, and the page goes on without. One
  // that does not answer is not waited for.
  //
  // Safari keeps a page that is left for another as it stands, and what it was
  // reading or writing with it: every other page of the site waits for that,
  // for as long as the one that was left lies in the browser's history. So
  // what is under way is taken back when the page is left, and nothing is
  // begun until it is shown again. The copy of that day is made at the next
  // visit.
  const NAME = 'sudoku-copies', SLOW = 4000;
  const live = new Set();       // of each thing under way, what takes it back
  let base = null, left = false;
  const here = () => { if (left) throw new Error('the page has been left'); };
  const within = (p) => { let timer = 0; return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error('no answer')), SLOW); })]).finally(() => clearTimeout(timer)); };
  function open() {
    if (!base) {
      base = new Promise((yes, no) => {
        if (typeof indexedDB === 'undefined' || !indexedDB) { no(new Error('no IndexedDB')); return; }
        // (being made, the first time, it is taken back as well; Safari may not hear of that in time)
        const ask = indexedDB.open(NAME, 1), back = () => { if (ask.transaction) ask.transaction.abort(); };
        live.add(back);
        ask.onupgradeneeded = () => { try { ask.result.createObjectStore('copies', { keyPath: 'key' }); } catch (e) { /* taken back before this was heard */ } };
        ask.onsuccess = () => {
          live.delete(back);
          const db = ask.result;
          db.onversionchange = () => { db.close(); base = null; };
          db.onclose = () => { base = null; };
          yes(db);
        };
        ask.onerror = () => { live.delete(back); no(ask.error || new Error('not opened')); };
        ask.onblocked = () => no(new Error('blocked'));
      });
      base.catch(() => { base = null; });
    }
    return base;
  }
  // One transaction: what(copies, give) asks, and gives what is to come back.
  async function begin(mode, what) {
    for (let again = false; ; again = true) {
      here();
      const db = await open();
      here();
      let tx;
      // (a connection that the browser has shut by itself, while the page slept, is opened anew: once)
      try { tx = db.transaction('copies', mode); } catch (e) { base = null; if (again) throw e; continue; }
      return new Promise((yes, no) => {
        const back = () => tx.abort();
        let out;
        live.add(back);
        const over = (f, x) => () => { live.delete(back); f(x()); };
        tx.oncomplete = over(yes, () => out);
        tx.onabort = tx.onerror = over(no, () => tx.error || new Error('not done'));
        what(tx.objectStore('copies'), (x) => { out = x; });
      });
    }
  }
  const run = (mode, what) => within(begin(mode, what));
  const all = () => run('readonly', (s, give) => { const r = s.getAll(); r.onsuccess = () => give(r.result); });

  // A copy put in, and those that have had their time taken out. The same as
  // the last one of its kind is not written again.
  let last = '';
  async function put(store, why) {
    if (!worth(store)) return false;
    const now = Date.now(), text = JSON.stringify(store), copy = copyOf(store, text, why, now);
    if (why === 'day' && last === text) return false;
    await run('readwrite', (s) => {
      const r = s.getAll();
      r.onsuccess = () => { s.put(copy); for (const k of spare([...r.result.filter((c) => c.key !== copy.key), copy], now)) s.delete(k); };
    });
    if (why === 'day') last = text;
    return true;
  }
  // Those of one person, the latest first, without their texts.
  async function list(who) {
    return (await all()).filter((c) => c.who === who).sort((a, b) => b.at - a.at).map(({ text, ...rest }) => Object.assign(rest, { bytes: text.length }));
  }
  // The store of a copy, put right as any that is read.
  async function get(key) {
    const c = await run('readonly', (s, give) => { const r = s.get(key); r.onsuccess = () => give(r.result); });
    if (!c) throw new Error('no such copy');
    return R.readCopy(c.text);
  }
  // All of them gone; what they were is given, so that it can be undone.
  async function clear() {
    const was = await run('readwrite', (s, give) => { const r = s.getAll(); r.onsuccess = () => give(r.result); s.clear(); });
    last = '';
    return was;
  }
  const putBack = (copies) => run('readwrite', (s) => { for (const c of copies) s.put(c); });

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => { left = true; for (const back of live) { try { back(); } catch (e) { /* done already */ } } });
    window.addEventListener('pageshow', () => { left = false; });
  }

  // ── A text that cannot be read ────────────────────────────────────────────

  const ASIDE = 'sudoku.v1.damaged';
  function putAside(text) {
    try { localStorage.setItem(ASIDE, text); return true; } catch (e) { return false; }
  }
  const aside = () => { try { return localStorage.getItem(ASIDE); } catch (e) { return null; } };
  // Room for what is kept is worth more than what was put aside.
  function dropAside() {
    try { const had = localStorage.getItem(ASIDE) !== null; localStorage.removeItem(ASIDE); return had; } catch (e) { return false; }
  }

  // ── A file of the page's ──────────────────────────────────────────────────

  // The text of a file. When nothing has come for 15 seconds, or the
  // connection breaks, or the file is empty, it is asked for once more, past
  // the browser's own copy; then it is given up. A file that is not there
  // (404) is not asked for again.
  const WAIT = { silent: 15000 };       // (the browser tests wait for less)
  async function text(url) {
    for (let k = 0; ; k++) {
      try { return await once(url, WAIT.silent, k > 0); } catch (e) { if (k || e.status) throw e; }
    }
  }
  async function once(url, silent, again) {
    const stop = new AbortController();
    let timer = 0;
    const heard = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), silent); };
    heard();
    try {
      const r = await fetch(url, { signal: stop.signal, cache: again ? 'no-cache' : 'default' });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
      let out = '';
      if (r.body && r.body.getReader) {
        const reader = r.body.getReader(), words = new TextDecoder();
        for (;;) {
          heard();
          const { done, value } = await reader.read();
          if (done) break;
          out += words.decode(value, { stream: true });
        }
        out += words.decode();
      } else out = await r.text();
      if (!out) throw new Error('an empty file');
      return out;
    } finally { clearTimeout(timer); }
  }

  // ── Whether it lasts ──────────────────────────────────────────────────────

  // Whether the browser has promised not to clear what is kept here by itself:
  // true, false, or null where it does not say.
  async function lasting() {
    try { return await navigator.storage.persisted(); } catch (e) { return null; }
  }
  // Asks it to. Firefox puts the question to its user, so there it is asked
  // only when somebody has pressed for it (`pressed`).
  async function askToLast(pressed) {
    try {
      if (await navigator.storage.persisted()) return true;
      if (!pressed && /firefox/i.test(navigator.userAgent)) return false;
      return await navigator.storage.persist();
    } catch (e) { return null; }
  }

  return { tally, worth, whoOf, copyOf, spare, put, list, get, clear, putBack, ASIDE, putAside, aside, dropAside, WAIT, text, lasting, askToLast };
})(typeof SU_RECORD !== 'undefined' ? SU_RECORD : require('./sudoku-record.js'));

if (typeof module !== 'undefined' && module.exports) module.exports = SU_SAFE;
