/* ==========================================================================
   GRÖNSAKSLANDET: NOTHING IS LOST BY A MISTAKE

   All that a family has noted is one text in the browser's storage
   (gronsaker-store.js). Here it is seen to that there is more than that one.

     daily     how it was when a day began, before anything was noted on it:
               the last seven days, and one a week for eight weeks before them
     before    how it was before something went that no press brings back:
               somebody in the family, a sort of their own, all of it; and
               before a file or an earlier copy took its place. The last five
     list      the copies, the latest first, each with the state that is in it
     able      is there a place for them in this browser?
     some      are there any?
     clear     all of them gone, for whoever wants to leave nothing behind
     fade      where the garden has been emptied they go too, after a month
     aside     a text that cannot be read is put aside as it is, before anything
               is written over it

   The copies are in this browser as well: they help against a mistake, not
   against a phone that is lost or a browser that has been cleared. For that
   there is the file, and the family's other phones.

   They are kept with the page's copy of itself, in the browser's cache, and not
   in a database: Safari keeps every other page of the site waiting for one that
   was being written to when its page was left. A browser that has no such place,
   or none in a private window, has no copies, and the page goes on without.

   Which of them stay needs no page: Node runs it in tests/test-safe.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const S = node ? require('./gronsaker-store.js') : root.GR_STORE;

  // ── Which of them stay ───────────────────────────────────────────────────

  const DAYS = 7, WEEKS = 8, BEFORE = 5, MONTH = 30 * 86400000;
  /** A copy's name: "dag-2026-12-27", or "fore-" and the time in ms. Another name is not one of them. */
  const kindOf = name => (/^dag-/.test(name) && S.isDay(name.slice(4)) ? 'dag' : /^fore-\d{13}$/.test(name) ? 'fore' : '');
  const timeOf = name => (kindOf(name) === 'dag' ? S.dateOf(name.slice(4)).getTime() : Number(name.slice(5)));
  /** Those that have had their time, by their names. */
  function spare(names, now = Date.now()) {
    const late = kind => names.filter(n => kindOf(n) === kind).sort((a, b) => timeOf(b) - timeOf(a)), out = names.filter(n => !kindOf(n));
    const days = late('dag'), week = n => S.week(n.slice(4)).key, first = new Set(days.slice(0, DAYS).map(week)), more = new Set();
    for (const n of days.slice(DAYS)) { const w = week(n); if (first.has(w) || more.has(w) || more.size >= WEEKS) out.push(n); else more.add(w); }
    late('fore').forEach((n, i) => { if (i >= BEFORE || now - timeOf(n) > MONTH) out.push(n); });
    return out;
  }
  /** Those that are more than a month old: where there is no garden any longer nobody goes on making new ones, by which the old would go. */
  const old = (names, now = Date.now()) => names.filter(n => !kindOf(n) || now - timeOf(n) > MONTH);

  // ── The copies ───────────────────────────────────────────────────────────

  // (Not a name that begins as the page's own copy does: the worker clears those away when it is renewed.)
  const NAME = 'kvot-gronsaker-kopior', SLOW = 5000;
  const place = name => new URL(`./gronsaker/kopior/${name}.json`, root.location.href).href;
  const nameOf = url => url.split('/').pop().replace(/\.json$/, '');
  /** A browser that does not answer is not waited for. */
  const within = p => { let t = 0; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('no answer')), SLOW); })]).finally(() => clearTimeout(t)); };
  const open = () => (typeof caches === 'undefined' ? Promise.reject(new Error('no place for copies')) : caches.open(NAME));
  const names = async box => (await box.keys()).map(r => nameOf(r.url));

  async function put(name, text, why) {
    const box = await open();
    await box.put(place(name), new Response(`{"at":${Date.now()},"why":${JSON.stringify(why)},"all":${text}}`, { headers: { 'content-type': 'application/json' } }));
    for (const n of spare(await names(box))) await box.delete(place(n));
    return true;
  }
  const quietly = p => within(p).catch(() => false);
  let making = null;                   // the copy that is being made: whoever asks for them wants that one too
  /** text: what the browser has kept, as it is. The first of a day is the one that stays: what goes wrong later in the day is not in it. */
  const daily = (text, day) => (making = quietly((async () => ((await (await open()).match(place('dag-' + day))) ? false : put('dag-' + day, text, 'dag')))()));
  /** why: what it was that was done, as it is told in the list. */
  let last = 0;
  const before = (text, why) => { last = Math.max(Date.now(), last + 1); return (making = quietly(put('fore-' + last, text, why))); };

  async function read(box, name) {
    const r = await box.match(place(name));
    if (!r) return null;
    try { const { at, why, all } = await r.json(), state = S.sound(all, root.GR_PICS && root.GR_PICS.ANIMALS.map(a => a.id)); return state.family.length ? { name, at: Number(at) || timeOf(name), why: why === 'dag' ? '' : String(why || ''), day: kindOf(name) === 'dag' ? name.slice(4) : '', all: state } : null; } catch (e) { return null; }
  }
  /** [{ name, at, why, day, all }], the latest first. One that cannot be read is not there. */
  const list = () => Promise.resolve(making).then(() => within((async () => {
    const box = await open(), out = [];
    for (const n of (await names(box)).filter(kindOf)) { const c = await read(box, n); if (c) out.push(c); }
    return out.sort((a, b) => b.at - a.at);
  })())).catch(() => []);
  const some = () => within((async () => (await names(await open())).some(kindOf))()).catch(() => false);
  const able = () => within(open()).then(() => true, () => false);
  const clear = () => quietly(typeof caches === 'undefined' ? Promise.resolve(false) : caches.delete(NAME));
  const fade = () => quietly((async () => { const box = await open(); for (const n of old(await names(box))) await box.delete(place(n)); return true; })());

  // ── A text that cannot be read ───────────────────────────────────────────

  const ASIDE = 'gronsaker.skadad';
  const aside = {
    /** Where there is no room for the same text twice it is moved: key is where it lies. */
    put(storage, text, key) {
      try { storage.setItem(ASIDE, text); return true; } catch (e) { /* no room for both */ }
      try { storage.removeItem(key); storage.setItem(ASIDE, text); return true; } catch (e) { /* nor for the one */ }
      try { storage.setItem(key, text); } catch (e) { /* a browser that keeps nothing had nothing */ }
      return false;
    },
    get(storage) { try { return storage.getItem(ASIDE) || ''; } catch (e) { return ''; } },
    drop(storage) { try { storage.removeItem(ASIDE); } catch (e) { /* it is not there */ } },
  };

  const api = { spare, old, daily, before, list, some, able, clear, fade, aside, NAME, ASIDE, DAYS, WEEKS };
  if (node) module.exports = api;
  root.GR_SAFE = api;
})(typeof window !== 'undefined' ? window : globalThis);
