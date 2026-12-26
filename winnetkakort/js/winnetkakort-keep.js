/* ==========================================================================
   WINNETKAKORT - WHAT IS KEPT

   The progress of everybody who practises in this browser, as it lies in
   localStorage under 'winnetkakort.v1', and as a file that takes it to
   another device. No page here, so Node can run it
   (winnetkakort/tests/test-keep.js).

     { v: 1, current: 'p1',
       profiles: { p1: { name, look, settings, facts, best, minute, days,
                         folded, last, round } },
       own: [{ id: 'e1', name, text }],
       mark }

     facts    a record for each card (winnetkakort-plan.js)
     best     a pile's shortest time, all of it right at the first go
     minute   a pile's most right answers in one minute
     days     how much was practised each day
     folded   the groups that are closed on the first view
     last     which of the page's own piles was practised last
     round    a round left before its end, to go on with the same day
     own      the piles written by whoever uses the page, shared by all
     mark     the family link's (winnetkakort-family.js), once the store has
              been shared: by it the store is known again. Never in the file

   Everything read is checked field by field: it may be older than the page,
   edited by hand, or a file from somebody else. The maps have no prototype:
   a key that is read is never anything but a key.
   ========================================================================== */

const WK_KEEP = (() => {
  'use strict';

  const node = typeof WK_PLAN === 'undefined';
  const P = node ? require('./winnetkakort-plan.js') : WK_PLAN;
  const OWN = node ? require('./winnetkakort-own.js') : WK_OWN;
  const validLook = id => (typeof CARD_LOOKS === 'undefined' ? /^[a-z]{2,16}$/.test(id) : CARD_LOOKS.valid(id));

  const MINUTE = -1; // the choice of "count" that is a round of one minute
  const DEFAULTS = Object.freeze({
    mode: 'skriv', direkt: false, limit: 5, count: 20, goal: 20, form: 'vanlig', signs: 'punkt', pad: 'auto', sound: false,
  });
  const CHOICES = Object.freeze({
    mode: ['skriv', 'vand'], direkt: [true, false], limit: [3, 5, 8, 12, 0], count: [10, 20, 30, 0, MINUTE], goal: [10, 20, 40, 0],
    form: ['vanlig', 'saknat', 'blandat'], signs: ['punkt', 'kryss'], pad: ['auto', 'pa', 'av'], sound: [true, false],
  });
  const LOOK = 'kvot';
  const NAME = 30;
  const FIRST_NAME = 'Jag'; // whoever is there before anybody has given a name

  const map = () => Object.create(null);
  const isObject = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const entries = o => (isObject(o) ? Object.entries(o) : []);
  const number = x => { const n = typeof x === 'number' || typeof x === 'string' ? Number(x) : 0; return Number.isFinite(n) ? n : 0; }; // an object may have a valueOf that is none
  const whole = (x, least = 0) => Math.max(least, Math.floor(number(x)));
  const tidy = name => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, NAME).trim() : '');

  const newProfile = (name, settings = DEFAULTS) => ({
    name, look: LOOK, settings: { ...settings }, facts: map(), best: map(), minute: map(), days: map(), folded: [], last: '', round: null,
  });

  /* ── Reading ─────────────────────────────────────────────────────────── */

  function cleanSettings(raw, standard = DEFAULTS) {
    const out = { ...standard };
    if (isObject(raw)) for (const k of Object.keys(DEFAULTS)) if (CHOICES[k].includes(raw[k])) out[k] = raw[k];
    return out;
  }

  function cleanFact(st) {
    if (!isObject(st) || !Number.isFinite(st.n) || st.n < 1) return null;
    const out = { n: whole(st.n), w: whole(st.w), s: whole(st.s), t: Math.max(0, number(st.t)), d: P.isDay(st.d) ? st.d : '', b: 0 };
    out.b = P.stepOf({ ...out, b: whole(st.b) });
    return out;
  }

  /* A round left before its end: the cards done, as they went, and those left. */
  function cleanRound(r) {
    if (!isObject(r) || !P.isDay(r.d) || !Array.isArray(r.ids) || !Array.isArray(r.left) || !Array.isArray(r.done)) return null;
    const text = x => typeof x === 'string' && x.length <= 200;
    const done = r.done.filter(x => Array.isArray(x) && text(x[0]) && ['a', 'b', 'c', 'text'].includes(x[1]))
      .map(x => [x[0], x[1], x[2] ? 1 : 0, whole(x[3]), text(x[4]) ? x[4].slice(0, 20) : '', x[5] ? 1 : 0]);
    const left = r.left.filter(text);
    if (!left.length || !done.length) return null;
    return {
      d: r.d, kind: r.kind === 'igen' ? 'igen' : 'hog', ids: r.ids.filter(text).slice(0, 200),
      mode: r.mode === 'vand' ? 'vand' : 'skriv', news: whole(r.news), done, left,
    };
  }

  function cleanProfile(raw, shared) {
    const p = newProfile(tidy(raw.name) || FIRST_NAME, cleanSettings(raw.settings, shared));
    if (typeof raw.look === 'string' && validLook(raw.look)) p.look = raw.look;
    for (const [key, st] of entries(raw.facts)) {
      const fact = cleanFact(st);
      if (fact && key.length <= 200) p.facts[key] = fact;
    }
    for (const [id, ms] of entries(raw.best)) if (Number.isFinite(ms) && ms > 0) p.best[id] = ms;
    for (const [id, n] of entries(raw.minute)) if (Number.isFinite(n) && n >= 1) p.minute[id] = whole(n);
    for (const [day, d] of entries(raw.days)) {
      if (!P.isDay(day) || !isObject(d) || !(whole(d.n) >= 1)) continue;
      p.days[day] = { n: whole(d.n), k: Math.min(whole(d.k), whole(d.n)), t: whole(d.t) };
    }
    if (Array.isArray(raw.folded)) p.folded = raw.folded.filter(id => typeof id === 'string' && /^[a-z0-9]{1,16}$/.test(id));
    if (typeof raw.last === 'string' && /^[a-z0-9]{1,16}$/.test(raw.last)) p.last = raw.last;
    p.round = cleanRound(raw.round);
    return p;
  }

  function cleanOwn(raw) {
    const out = [], seen = new Set();
    for (const o of Array.isArray(raw) ? raw : []) {
      if (!isObject(o) || typeof o.id !== 'string' || !/^e\d{1,6}$/.test(o.id) || seen.has(o.id) || typeof o.text !== 'string') continue;
      if (o.text.length > OWN.LIMITS.text || out.length >= OWN.LIMITS.piles) continue;
      seen.add(o.id);
      out.push({ id: o.id, name: OWN.tidyName(o.name), text: o.text });
    }
    return out;
  }

  /**
   * A store that is right in every field, from whatever was read.
   *
   * The settings were once one set for everybody ('settings' beside the
   * profiles): each of those who were there then keeps them as their own.
   */
  function clean(raw) {
    const out = { v: 1, current: null, profiles: map(), own: [] };
    if (isObject(raw)) {
      if (typeof raw.mark === 'string' && raw.mark && raw.mark.length <= 80) out.mark = raw.mark;
      const shared = cleanSettings(raw.settings);
      for (const [id, p] of entries(raw.profiles)) if (/^p\d{1,6}$/.test(id) && isObject(p)) out.profiles[id] = cleanProfile(p, shared);
      out.own = cleanOwn(raw.own);
      if (typeof raw.current === 'string' && out.profiles[raw.current]) out.current = raw.current;
    }
    if (!Object.keys(out.profiles).length) out.profiles.p1 = newProfile(FIRST_NAME);
    if (!out.current) out.current = Object.keys(out.profiles)[0];
    return out;
  }

  /** What was the best with a pile holds no longer: it is gone, or has other cards. */
  function forgetBest(store, id) {
    for (const p of Object.values(store.profiles)) { delete p.best[id]; delete p.minute[id]; }
  }

  /**
   * A pile of one's own is removed, and given back; null for one that is not
   * there. What was learnt with its cards stays. The next pile may get its
   * id, so nothing that is kept may go on naming it.
   */
  function dropPile(store, id) {
    const at = store.own.findIndex(o => o.id === id);
    if (at < 0) return null;
    forgetBest(store, id);
    for (const { round } of Object.values(store.profiles)) if (round) round.ids = round.ids.filter(x => x !== id);
    return store.own.splice(at, 1)[0];
  }

  /**
   * The next free id with this letter: p3 after p1 and p2. In a store that is
   * shared with other devices it is one that nobody has had: a number that has
   * been let go of here is still somebody to the others.
   */
  function nextId(letter, ids, shared = false) {
    if (!shared) return `${letter}${Math.max(0, ...ids.map(id => Number(id.slice(1)))) + 1}`;
    for (;;) {
      const id = `${letter}${100000 + Math.floor(Math.random() * 800000)}`;
      if (!ids.includes(id)) return id;
    }
  }

  /* ── The file ────────────────────────────────────────────────────────── */

  const FILE = 'winnetkakort';

  /** Everybody's progress and the piles of one's own, as the text of a file. */
  function toFile(store, today) {
    const people = Object.values(store.profiles).map(({ name, look, settings, facts, best, minute, days, last }) => ({ name, look, settings, facts, best, minute, days, last }));
    return JSON.stringify({ file: FILE, v: 1, saved: today, people, own: store.own });
  }

  /** What a file holds, checked as storage is, or null for a file that is not one of these. */
  function fromFile(text) {
    let raw;
    try {
      raw = JSON.parse(text);
    } catch (e) {
      return null; // not JSON: some other file
    }
    if (!isObject(raw) || raw.file !== FILE || !Array.isArray(raw.people)) return null;
    const people = raw.people.filter(isObject).map(p => cleanProfile(p)).map(p => ({ ...p, round: null }));
    return { saved: P.isDay(raw.saved) ? raw.saved : '', people, own: cleanOwn(raw.own) };
  }

  const later = (a, b) => (!b || a.d > b.d || (a.d === b.d && a.n > b.n));
  const untouched = p => p.name === FIRST_NAME && !Object.keys(p.facts).length && !Object.keys(p.days).length;

  /**
   * Put a file's people and piles into the store.
   *
   * Somebody with the same name is the same person: of each card's two
   * records the one answered last counts, of each day's the larger, of each
   * record the better. So the same file can be read twice, and two devices
   * can take turns, without anything being counted double or lost.
   *
   * What comes of it has no mark. The file may be from another of the family's
   * devices, and what the family knows already must not be counted once more:
   * the two meet as if for the first time.
   *
   * @returns {{added: string[], updated: string[], same: string[], own: number}}
   */
  function merge(store, file) {
    const out = { added: [], updated: [], same: [], own: 0 };
    delete store.mark;
    /* A pile that is here already keeps its id; a new one may need another. */
    const ids = map();
    for (const o of file.own) {
      const here = store.own.find(x => x.name === o.name && x.text === o.text);
      if (here) { ids[o.id] = here.id; continue; }
      if (store.own.length >= OWN.LIMITS.piles) continue;
      ids[o.id] = store.own.some(x => x.id === o.id) ? nextId('e', store.own.map(x => x.id)) : o.id;
      store.own.push({ ...o, id: ids[o.id] });
      out.own++;
    }
    const idHere = id => (/^e\d+$/.test(id) ? ids[id] : id);

    for (const from of file.people) {
      const id = Object.keys(store.profiles).find(x => store.profiles[x].name.toLowerCase() === from.name.toLowerCase());
      const isNew = !id;
      const p = isNew ? newProfile(from.name, from.settings) : store.profiles[id];
      let changed = 0;
      for (const [key, st] of Object.entries(from.facts)) if (later(st, p.facts[key])) { p.facts[key] = { ...st }; changed++; }
      for (const [day, d] of Object.entries(from.days)) if (!p.days[day] || d.n > p.days[day].n) { p.days[day] = { ...d }; changed++; }
      for (const [set, ms] of Object.entries(from.best)) if (idHere(set) && !(p.best[idHere(set)] <= ms)) { p.best[idHere(set)] = ms; changed++; }
      for (const [set, n] of Object.entries(from.minute)) if (idHere(set) && !(p.minute[idHere(set)] >= n)) { p.minute[idHere(set)] = n; changed++; }
      if (!p.last && from.last) p.last = idHere(from.last) || '';
      if (isNew) {
        p.look = from.look;
        store.profiles[nextId('p', Object.keys(store.profiles))] = p;
        out.added.push(p.name);
      } else out[changed ? 'updated' : 'same'].push(p.name);
    }
    /* The nameless one the page starts with, if nobody has practised as that. */
    if (out.added.length) {
      for (const [id, p] of Object.entries(store.profiles)) if (untouched(p) && Object.keys(store.profiles).length > 1) delete store.profiles[id];
      if (!store.profiles[store.current]) store.current = Object.keys(store.profiles)[0];
    }
    return out;
  }

  return { DEFAULTS, CHOICES, MINUTE, LOOK, NAME, FIRST_NAME, whole, tidy, newProfile, clean, forgetBest, dropPile, nextId, toFile, fromFile, merge };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WK_KEEP;
