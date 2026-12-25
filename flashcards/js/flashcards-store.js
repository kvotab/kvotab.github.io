/* ==========================================================================
   GLOSOR - WHAT IS KEPT

   The shape of what flashcards.html keeps in localStorage, under
   'flashcards.v1', and everything done to it that needs no page (Node runs
   this file for the tests): checking it on the way in, the days somebody has
   practised, a round to go on with, and the copy that can be saved as a file
   and read in again on another computer.

     {v, current, profiles: {p1: {name, settings, facts, days, open}},
      lists: [{id, name, lang, words: [[svenska, ord], …]}], draft}

     facts   per card key {n times asked, w times missed, box 1-3, d the day
             it was last asked, s the longer waits it has reached in box 3}
     days    per day the number of cards answered
     open    the round, or the test, that was left before its end
     draft   a list being written and not saved yet, so that a phone that
             throws the page away meanwhile does not take the words with it
   ========================================================================== */

const FC_STORE = (() => {
  'use strict';

  const W = typeof FC_WORDS !== 'undefined' ? FC_WORDS : require('./flashcards-words.js');

  const KEY = 'flashcards.v1';

  const DEFAULTS = Object.freeze({
    lang: 'en', dir: 'till', mode: 'skriv', count: 20, pics: true, speak: true, accents: 'valfri', article: 'valfri', sound: false,
    look: 'kvot', voiceEn: '', voiceEs: '',
  });
  const CHOICES = Object.freeze({
    lang: ['en', 'es'], dir: ['till', 'fran', 'blandat'], mode: ['skriv', 'bygg', 'valj', 'vand', 'lyssna'], count: [10, 20, 30, 0],
    pics: [true, false], speak: [true, false], accents: ['valfri', 'krav'], article: ['valfri', 'krav'], sound: [true, false],
  });

  /** Whether a setting may have a value. A voice is whatever the browser calls it. */
  function allowed(name, value) {
    if (CHOICES[name]) return CHOICES[name].includes(value);
    if (name === 'look') return typeof CARD_LOOKS !== 'undefined' ? CARD_LOOKS.ids.includes(value) : typeof value === 'string';
    return (name === 'voiceEn' || name === 'voiceEs') && typeof value === 'string' && value.length <= 200;
  }

  const newProfile = name => ({ name, settings: { ...DEFAULTS }, facts: Object.create(null), days: Object.create(null), open: null });

  const cleanText = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
  const isObject = x => !!x && typeof x === 'object';
  const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s));
  const isKey = s => typeof s === 'string' && s.length > 0 && s.length <= 300;
  const isCount = (n, max) => Number.isInteger(n) && n >= 0 && n < max;

  /* ── Checking it on the way in ───────────────────────────────────────── */

  const DAYS_KEPT = 400;

  function cleanDays(raw) {
    const days = Object.create(null);
    if (isObject(raw)) {
      for (const day of Object.keys(raw).filter(isDay).sort().slice(-DAYS_KEPT)) {
        const n = Math.floor(Number(raw[day]));
        if (n > 0 && n < 1e6) days[day] = n;
      }
    }
    return days;
  }

  function cleanFacts(raw) {
    const facts = Object.create(null);
    if (!isObject(raw)) return facts;
    for (const [key, st] of Object.entries(raw)) {
      if (!isObject(st) || !Number.isFinite(st.n) || st.n < 1 || !isKey(key)) continue;
      const box = [1, 2, 3].includes(st.box) ? st.box : 1;
      facts[key] = {
        n: Math.floor(st.n), w: Math.max(0, Math.floor(Number(st.w) || 0)), box,
        d: isDay(st.d) ? st.d : '',
      };
      if (box === 3 && (st.s === 1 || st.s === 2)) facts[key].s = st.s;
    }
    return facts;
  }

  /*
    A round left before its end: which cards, how far, and which pile each
    has gone to. A round that does not add up - more cards sorted than have
    been asked, a card sorted twice - is dropped, not mended.
  */
  function cleanOpen(raw) {
    if (!isObject(raw) || !['round', 'test'].includes(raw.kind) || !W.LANGS[raw.lang] || !isDay(raw.day) || !Array.isArray(raw.cards)) return null;
    const cards = raw.cards.filter(c => Array.isArray(c) && c.length === 2 && isKey(c[0]) && isKey(c[1])).map(c => [c[0], c[1]]);
    const n = cards.length;
    if (!n || n > 1000 || n !== raw.cards.length) return null;
    const open = {
      kind: raw.kind, lang: raw.lang, day: raw.day, title: cleanText(raw.title, 200), cards,
      ids: (Array.isArray(raw.ids) ? raw.ids : []).filter(id => typeof id === 'string' && id.length <= 40).slice(0, 200),
    };
    if (raw.kind === 'test') {
      open.typed = cards.map((_, i) => cleanText(Array.isArray(raw.typed) ? raw.typed[i] : '', 200));
      return open;
    }
    if (!isCount(raw.i, n) || !Array.isArray(raw.kan) || !Array.isArray(raw.ova) || raw.kan.length + raw.ova.length !== raw.i) return null;
    const kan = raw.kan.filter(i => isCount(i, raw.i));
    const ova = raw.ova.filter(o => Array.isArray(o) && isCount(o[0], raw.i)).map(o => [o[0], typeof o[1] === 'string' ? o[1].slice(0, 200) : null]);
    if (new Set([...kan, ...ova.map(o => o[0])]).size !== raw.i) return null;
    return Object.assign(open, { i: raw.i, kan, ova });
  }

  const DRAFT_MOST = 40000;

  function cleanDraft(raw) {
    if (!isObject(raw) || !W.LANGS[raw.lang] || typeof raw.text !== 'string' || !raw.text.trim()) return null;
    return {
      list: typeof raw.list === 'string' && /^l\d{1,6}$/.test(raw.list) ? raw.list : '', lang: raw.lang,
      name: cleanText(raw.name, W.LIMITS.name), text: raw.text.slice(0, DRAFT_MOST),
    };
  }

  /*
    Storage is written by this page, but it can be edited by hand or left by
    an older version, and a copy can come from anywhere, so every field is
    checked on the way in, and a list is held to the same limits as one
    arriving in a link. The maps are prototype-free: a key read from storage
    is only ever a map key.
  */
  function clean(raw) {
    const out = { v: 1, current: null, profiles: Object.create(null), lists: [], draft: null };
    if (isObject(raw)) {
      if (isObject(raw.profiles)) {
        for (const [id, p] of Object.entries(raw.profiles)) {
          if (!/^p\d{1,6}$/.test(id) || !isObject(p)) continue;
          const profile = newProfile(cleanText(p.name, 30) || 'Jag');
          if (isObject(p.settings)) for (const k of Object.keys(DEFAULTS)) if (allowed(k, p.settings[k])) profile.settings[k] = p.settings[k];
          profile.facts = cleanFacts(p.facts);
          profile.days = cleanDays(p.days);
          /* Kept since before the days were counted: the day each word was last asked says some of it. */
          if (!isObject(p.days)) for (const st of Object.values(profile.facts)) if (st.d) profile.days[st.d] = (profile.days[st.d] || 0) + 1;
          profile.open = cleanOpen(p.open);
          out.profiles[id] = profile;
        }
      }
      if (Array.isArray(raw.lists)) {
        for (const l of raw.lists.slice(0, W.LIMITS.lists)) {
          if (!isObject(l) || !/^l\d{1,6}$/.test(l.id) || !W.LANGS[l.lang] || !Array.isArray(l.words)) continue;
          const words = l.words
            .filter(p => Array.isArray(p) && p.length === 2 && p.every(x => typeof x === 'string' && x.trim()))
            .slice(0, W.LIMITS.words)
            .map(([sv, x]) => [cleanText(sv, W.LIMITS.field), cleanText(x, W.LIMITS.field)]);
          if (!words.length || out.lists.some(o => o.id === l.id)) continue;
          out.lists.push({ id: l.id, name: cleanText(l.name, W.LIMITS.name) || 'Min lista', lang: l.lang, words });
        }
      }
      if (typeof raw.current === 'string' && out.profiles[raw.current]) out.current = raw.current;
      out.draft = cleanDraft(raw.draft);
    }
    if (!Object.keys(out.profiles).length) out.profiles.p1 = newProfile('Jag');
    if (!out.current) out.current = Object.keys(out.profiles)[0];
    return out;
  }

  /* ── Numbers for new people and lists ────────────────────────────────── */

  const nextNumber = ids => Math.max(0, ...ids.map(id => Number(id.slice(1))).filter(Number.isFinite)) + 1;
  const nextProfileId = store => `p${nextNumber(Object.keys(store.profiles))}`;
  const nextListId = store => `l${nextNumber(store.lists.map(l => l.id))}`;

  /* ── The days somebody has practised ─────────────────────────────────── */

  /** One more card (or n) answered on this day. */
  function countDay(profile, day, n = 1) {
    profile.days[day] = (profile.days[day] || 0) + n;
    const days = Object.keys(profile.days).sort();
    for (const old of days.slice(0, Math.max(0, days.length - DAYS_KEPT))) delete profile.days[old];
  }

  const isoDay = n => new Date(n * 86400000).toISOString().slice(0, 10);

  /** The seven days up to this one, which comes last: [{day, n}]. */
  function lastDays(profile, today) {
    const n = W.dayNumber(today);
    return Array.from({ length: 7 }, (_, i) => isoDay(n - 6 + i)).map(day => ({ day, n: profile.days[day] || 0 }));
  }

  /** How many days in a row somebody has practised, up to today - or up to yesterday, before the first card of today. */
  function inARow(profile, today) {
    const n = W.dayNumber(today);
    let last = profile.days[today] ? n : n - 1, row = 0;
    while (profile.days[isoDay(last--)]) row++;
    return row;
  }

  /* ── A copy in a file ────────────────────────────────────────────────── */

  /** Everything but the round in progress and a list not saved yet, as the text of a file. */
  function backup(store, day) {
    const profiles = {};
    for (const [id, p] of Object.entries(store.profiles)) {
      profiles[id] = { name: p.name, settings: p.settings, facts: p.facts, days: p.days };
    }
    return JSON.stringify({ glosor: 1, saved: day, store: { v: 1, current: store.current, profiles, lists: store.lists } }, null, 1);
  }

  /** A copy read back: {saved, store}, or null for a file that is none. */
  function readBackup(text) {
    let raw = null;
    try {
      raw = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    } catch (e) {
      return null; // no JSON at all: some other file
    }
    if (!isObject(raw) || raw.glosor !== 1 || !isObject(raw.store) || !isObject(raw.store.profiles)) return null;
    const store = clean(raw.store);
    store.draft = null;
    for (const p of Object.values(store.profiles)) p.open = null;
    return { saved: isDay(raw.saved) ? raw.saved : '', store };
  }

  /** Who is in a store, and how many words each has practised. */
  const people = store => Object.values(store.profiles).map(p => ({ name: p.name, words: Object.keys(p.facts).length }));

  /* The one of two that knows more: the later one, or the one asked more often. */
  const fresher = (a, b) => (!a ? b : !b ? a : a.d !== b.d ? (a.d > b.d ? a : b) : b.n > a.n ? b : a);

  /**
   * A copy put together with what is here: people by their name, each word
   * as whichever of the two asked it last, and the lists that are not here.
   * Settings stay as they are here. A list with a name taken by another list
   * gets "(kopia)" after its own.
   *
   * @returns {{store, people: number, lists: number, left: number}} the new
   *   store, the people and lists added, and the lists there was no room for
   */
  function merge(here, there) {
    const store = clean(JSON.parse(JSON.stringify(here)));
    const out = { store, people: 0, lists: 0, left: 0 };
    const same = (a, b) => a.trim().toLocaleLowerCase('sv') === b.trim().toLocaleLowerCase('sv');
    for (const p of Object.values(there.profiles)) {
      const mine = Object.values(store.profiles).find(q => same(q.name, p.name));
      if (!mine) {
        store.profiles[nextProfileId(store)] = Object.assign(newProfile(p.name), {
          settings: { ...p.settings }, facts: Object.assign(Object.create(null), p.facts), days: Object.assign(Object.create(null), p.days),
        });
        out.people++;
        continue;
      }
      for (const [key, st] of Object.entries(p.facts)) mine.facts[key] = { ...fresher(mine.facts[key], st) };
      for (const [day, n] of Object.entries(p.days)) mine.days[day] = Math.max(mine.days[day] || 0, n);
    }
    for (const l of there.lists) {
      if (store.lists.some(m => m.lang === l.lang && JSON.stringify(m.words) === JSON.stringify(l.words))) continue;
      if (store.lists.length >= W.LIMITS.lists) { out.left++; continue; }
      const taken = store.lists.some(m => m.lang === l.lang && same(m.name, l.name));
      const name = taken ? `${l.name.slice(0, W.LIMITS.name - 8)} (kopia)` : l.name;
      store.lists.push({ id: nextListId(store), name, lang: l.lang, words: l.words });
      out.lists++;
    }
    return out;
  }

  return {
    KEY, DEFAULTS, CHOICES, allowed, newProfile, clean, nextProfileId, nextListId, countDay, lastDays, inARow, backup, readBackup, people, merge,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FC_STORE;
