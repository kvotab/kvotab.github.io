/* ==========================================================================
   BOKSTÄVER: KEEPING WHAT HAS BEEN DONE SAFE

   All that somebody has done here is one text in the browser's storage
   (bokstaver-store.js says what is in it). This file sees to it that there is
   more than that one:

     copies    how it stood at the end of a day when somebody wrote, for the
               last seven of them and one a week for eight weeks before that;
               and how it stood before something was taken away, or read in from
               a file or from one of the copies. They are in this browser too
               (IndexedDB, bokstaver-copies)
     aside     a text that cannot be read, cut short or not the page's, is put
               aside as it is before anything is written over it
     lasting   whether the browser has promised not to clear away what is kept
               here when it runs short of room

   A browser that has no IndexedDB, or none in a private window, has no
   copies, and the page does as well without.

   Which copies stay, and what is told of them, needs no page: Node runs it in
   tests/test-safe.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const S = node ? require('./bokstaver-store.js') : root.BK_STORE;

  // ── What is in a store ───────────────────────────────────────────────────

  /** Who writes in it, and how far each has come. */
  const who = store => store.writers.map(w => ({ who: w.who, learned: S.learnedAll(w), days: w.days.length }));
  /** Whether there is anything worth a copy: a name alone is soon written again. */
  const worth = store => store.writers.some(w => w.days.length || w.own.length || Object.keys(w.letters).length);

  // ── Which copies stay ────────────────────────────────────────────────────

  const DAYS = 7, WEEKS = 8, BEFORE = 5, BEFORE_DAYS = 60;
  /** The Monday of a day's week, by which two days are known to be of one week. */
  const weekOf = day => day - ((day + 3) % 7);

  /** A copy: named by its day, so that the day's later one takes the place of the earlier; one that was made before something was taken away has a name of its own. */
  const copyOf = (store, text, why, day, now) => ({ key: why === 'day' ? `day|${day}` : `before|${now}`, why, day, at: now, text, who: who(store) });

  /** The names of the copies that go: what is left is the last days, a day a week before them, and the latest of the others. */
  function spare(copies, day) {
    const late = copies.slice().sort((a, b) => b.day - a.day || b.at - a.at), days = late.filter(c => c.why === 'day'), weeks = new Set(days.slice(0, DAYS).map(c => weekOf(c.day))), most = weeks.size + WEEKS, out = [];
    for (const c of days.slice(DAYS)) { const w = weekOf(c.day); if (weeks.has(w) || weeks.size >= most) out.push(c.key); else weeks.add(w); }
    late.filter(c => c.why !== 'day').forEach((c, k) => { if (k >= BEFORE || day - c.day > BEFORE_DAYS) out.push(c.key); });
    return out;
  }

  // ── The copies themselves ────────────────────────────────────────────────

  /*
    Safari keeps a page that is left for another as it stands, and what it was
    reading or writing with it: every other page of the site waits for that, for
    as long as the one that was left lies in the browser's history. So what is
    under way is taken back when the page is left, and nothing is begun until it
    is shown again. The copy of that day is then made at the next visit.
  */
  const NAME = 'bokstaver-copies', SLOW = 4000;
  const live = new Set();                     // of each thing under way, what takes it back
  let base = null, left = false;
  /** An error that does not say that this browser can have no copies (`later`): another time there may be an answer. */
  const notNow = text => Object.assign(new Error(text), { later: true });
  const here = () => { if (left) throw notNow('the page has been left'); };
  const within = p => { let timer = 0; return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(notNow('no answer')), SLOW); })]).finally(() => clearTimeout(timer)); };

  function open() {
    if (!base) {
      base = new Promise((yes, no) => {
        if (typeof indexedDB === 'undefined' || !indexedDB) { no(new Error('no IndexedDB')); return; }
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
  /** One transaction: what(copies, give) asks, and gives what is to come back. */
  async function begin(mode, what) {
    for (let again = false; ; again = true) {
      here();
      const db = await open();
      here();
      let tx;
      // A connection that the browser has shut by itself, while the page slept, is opened anew: once.
      try { tx = db.transaction('copies', mode); } catch (e) { base = null; if (again) throw e; continue; }
      return new Promise((yes, no) => {
        const back = () => tx.abort();
        let out;
        live.add(back);
        const over = (f, x) => () => { live.delete(back); f(x()); };
        tx.oncomplete = over(yes, () => out);
        tx.onabort = tx.onerror = over(no, () => tx.error || notNow('not done'));
        what(tx.objectStore('copies'), x => { out = x; });
      });
    }
  }
  const run = (mode, what) => within(begin(mode, what));
  const all = () => run('readonly', (s, give) => { const r = s.getAll(); r.onsuccess = () => give(r.result); });

  /** Makes a copy of a store, whose text is given if it is at hand, and takes out those that have had their time. Says whether there was anything to copy. */
  let last = '';
  async function put(store, why = 'day', text = JSON.stringify(store)) {
    if (!worth(store) || (why === 'day' && last === text)) return false;
    const copy = copyOf(store, text, why, S.dayOf(), Date.now());
    await run('readwrite', s => {
      const r = s.getAll();
      r.onsuccess = () => { s.put(copy); for (const k of spare([...r.result.filter(c => c.key !== copy.key), copy], copy.day)) s.delete(k); };
    });
    if (why === 'day') last = text;
    return true;
  }
  /** Those there are, the latest first, without their texts. */
  async function list() { return (await all()).sort((a, b) => b.day - a.day || b.at - a.at).map(({ text, ...rest }) => rest); }
  /** The store of a copy, put right as any that is read; null when there is no such copy any more. */
  async function get(key) {
    const c = await run('readonly', (s, give) => { const r = s.get(key); r.onsuccess = () => give(r.result); }), store = c && S.read(c.text);
    if (c && !store) throw new Error('a copy that is no store');
    return store || null;
  }
  /** All of them gone. */
  async function clear() { await run('readwrite', s => { s.clear(); }); last = ''; }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => { left = true; for (const back of live) { try { back(); } catch (e) { /* done already */ } } });
    window.addEventListener('pageshow', () => { left = false; });
  }

  // ── A text that cannot be read ───────────────────────────────────────────

  const ASIDE = `${S.KEY}.damaged`;
  function putAside(text) { try { localStorage.setItem(ASIDE, text); return true; } catch (e) { return false; } }
  const aside = () => { try { return localStorage.getItem(ASIDE); } catch (e) { return null; } };
  /** Room for what is kept is worth more than what was put aside. Says whether there was any to be had. */
  function dropAside() { try { const had = localStorage.getItem(ASIDE) !== null; localStorage.removeItem(ASIDE); return had; } catch (e) { return false; } }

  // ── Whether it lasts ─────────────────────────────────────────────────────

  /** Whether the browser has promised not to clear away by itself what is kept here; false where it does not say. */
  const lasting = async () => { try { return await navigator.storage.persisted(); } catch (e) { return false; } };
  /** Asks it for that promise. Firefox puts the question to its user, in the middle of whatever is going on: there it is not asked. */
  async function askToLast() { try { return await lasting() || (!/firefox/i.test(navigator.userAgent) && await navigator.storage.persist()); } catch (e) { return false; } }

  const api = { who, worth, weekOf, copyOf, spare, put, list, get, clear, ASIDE, putAside, aside, dropAside, lasting, askToLast };
  if (node) module.exports = api;
  root.BK_SAFE = api;
})(typeof window !== 'undefined' ? window : globalThis);
