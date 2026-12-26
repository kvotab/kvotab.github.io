/* ==========================================================================
   GLOSOR - WHAT A FAMILY SHARES

   What of the store (flashcards-store.js) goes to the family's other devices,
   and what becomes of it there. How that is done - when, by which way, locked
   how - is the family link's (family/README.md).

     { people: { <id>: { name, settings, facts, days, open, tests } },
       lists:  { <id>: { name, lang, words: [[svenska, ord], …], day } },
       order:  { people: [id], lists: [id] } }

   The ids are the family's: p1 is somebody else on another device. A list of
   one's own that is named in a round has l: before its id, and is l: and no
   more once it has been taken away.

   The lists are everybody's, as they are on one device: a parent writes the
   week's words on the computer, and they are there on the child's iPad.

   What stays on the device: who is practising just now, the list that is
   being written, which language is on the screen, the sounds and the voices.
   And whoever the page has made up by itself and nobody has practised as yet
   ("Jag").

   Two devices, one word: the record of the last answer, with the answers of
   both counted, so a word goes down a box as well as up. A round or a test
   left before its end goes along too, and can be gone on with on another
   device.
   ========================================================================== */

/* Where one of the family link's files has not come the page goes on as it does without a family. */
const FC_FAMILY = (begin => {
  try {
    return begin();
  } catch (e) {
    ignoreFailure('flashcards: the family link', e);
    return { init() {} };
  }
})(() => {
  'use strict';

  const node = typeof FC_STORE === 'undefined';
  const S = node ? require('./flashcards-store.js') : FC_STORE;
  const W = node ? require('./flashcards-words.js') : FC_WORDS;
  const M = node ? require('../../family/js/family-merge.js') : FAM_MERGE;
  const SYNC = node ? require('../../family/js/family-sync.js') : FAM_SYNC;
  const GAME = 'flashcards';

  const { sum, latest, chosen } = SYNC.RULES;
  const { isObject } = M;
  const HERE = ['lang', 'sound', 'speak', 'voiceEn', 'voiceEs']; // the settings that are the device's
  const THEIRS = Object.keys(S.DEFAULTS).filter(k => !HERE.includes(k));
  const GONE = 'l:'; // a list that has been taken away

  /* ── Both have changed the same thing ────────────────────────────────── */

  /* Two records of one thing; what is none, from a hand or a newer page, gives way to the other. */
  const records = (rule, more) => Object.assign((mine, theirs, base, how) => (isObject(mine) && isObject(theirs) ? rule(mine, theirs, base, how) : isObject(mine) ? mine : theirs), more);

  /* An earlier day is brought back: what has gone since then is added to what is here now, which stands as it is. */
  const back = how => !how.met && how.prefer === 'mine';

  const last = latest('d', 'n');
  const word = records((mine, theirs, base, how) => {
    const both = k => sum(mine[k], theirs[k], isObject(base) ? base[k] : undefined, how);
    return { ...(back(how) ? mine : last(mine, theirs)), n: both('n'), w: both('w') };
  }, { counts: true });

  /* All the days of one person at once. The page keeps the last of them, and a day that has fallen off is not to come
     back from another device, nor be missed when an earlier day is brought back. */
  const days = records((mine, theirs, base, how) => S.cleanDays(M.three(base || (how.met ? {} : undefined), mine, theirs, { '*': sum }, how)), { counts: true });

  /* What was left before its end. The same test gone on with on both has what is written on either, card by card: one of them
     may have fewer, where a word of the list has been put right meanwhile. The same round has come as far as where it has come
     furthest. Else it is the later of the two, and on one day a test with words written in it: they are nowhere else. */
  const cardsOf = open => (Array.isArray(open.cards) ? open.cards : []).map(card => (Array.isArray(card) ? card[0] : ''));
  const sheet = open => cardsOf(open).map((key, i) => [key, Array.isArray(open.typed) ? open.typed[i] : '']);
  const written = (...sheets) => Object.fromEntries([...new Map(sheets.flatMap(sheet))].filter(([key, t]) => typeof key === 'string' && typeof t === 'string' && t));
  const sameOne = (a, b) => a.kind === b.kind && ((a.kind === 'test' && Number.isInteger(a.begun) && a.begun === b.begun) || (Array.isArray(a.cards) && M.same(a.cards, b.cards)));
  const come = open => (Number.isInteger(open.i) ? open.i : 0);
  const dayOf = open => (typeof open.day === 'string' ? open.day : '');
  const left = records((mine, theirs, base, how) => {
    if (back(how)) return mine;
    const again = sameOne(mine, theirs), later = dayOf(mine) < dayOf(theirs) ? -1 : dayOf(mine) > dayOf(theirs) ? 1 : 0;
    if (again && mine.kind === 'test') {
      /* A card that only one of them has is as it is there: nobody has rubbed out what is written on it. */
      const typed = new Map(Object.entries(M.three(isObject(base) && sameOne(base, mine) ? written(base) : undefined, written(theirs, mine), written(mine, theirs), null, how)));
      const its = later < 0 ? theirs : mine;
      return { ...its, typed: cardsOf(its).map(key => typed.get(key) || '') };
    }
    const more = again ? come(mine) - come(theirs) : later || Object.keys(written(mine)).length - Object.keys(written(theirs)).length;
    return more > 0 || (!more && how.prefer === 'mine') ? mine : theirs;
  });

  /* What either has added, changed or taken out; but where that leaves no word at all, there would be no list. A word that
     has been put right does not come back beside the right one with an earlier day. */
  function words(mine, theirs, base, how) {
    if (back(how) && Array.isArray(mine) && Array.isArray(theirs)) {
      const since = mine.filter(w => !theirs.some(was => M.same(was, w)));
      theirs = theirs.filter(was => !(Array.isArray(was) && since.some(([sv, word]) => sv === was[0] || word === was[1])));
    }
    const both = M.three({ of: base }, { of: mine }, { of: theirs }, { of: 'list' }, how).of;
    return Array.isArray(both) && !both.length ? mine : both;
  }

  const RULES = {
    'people.*.facts.*': word, 'people.*.days': days, 'people.*.open': left, 'people.*.tests': 'list',
    ...Object.fromEntries(THEIRS.map(k => [`people.*.settings.${k}`, chosen(S.DEFAULTS[k])])),
    'lists.*.words': words, 'order.people': 'list', 'order.lists': 'list',
  };

  /* ── What goes, and what comes ───────────────────────────────────────── */

  const objects = x => Object.fromEntries((isObject(x) ? Object.entries(x) : []).filter(([, v]) => isObject(v)));
  const idle = p => !Object.keys(p.facts).length && !Object.keys(p.days).length && !p.open;
  const same = (a, b) => S.cleanName(a).toLocaleLowerCase('sv') === S.cleanName(b).toLocaleLowerCase('sv');

  /* The newest last: by the day each was made, and of one day as they stand. A list that says no day is older than that. */
  const byAge = lists => lists.slice().sort((a, b) => { const x = a.day || '', y = b.day || ''; return x < y ? -1 : x > y ? 1 : 0; });

  /* Whether there is something left to go on with. A round has asked the first i of its cards. */
  const goesOn = open => open.cards.slice(open.kind === 'round' && Number.isInteger(open.i) ? open.i : 0).some(([, topic]) => topic !== GONE);

  /**
   * A part of the family link (family/js/family-sync.js says what each does).
   * page: {store(), take(store, back), save(), busy(), me()}, where store() is
   * what the browser has kept, whichever tab wrote it last; back is true for
   * what the store was on an earlier day; and me() is what whoever uses this
   * device is called, or ''.
   */
  function part(page) {
    /* Somebody the page has made up itself, who has done nothing: not to be sent to everybody. */
    const nobody = p => idle(p) && (p.name === S.FIRST_NAME || same(p.name, page.me()));
    /* "Jag" is whoever uses the device. As long as nobody has said who that is, it is not known whose it is either. */
    const nameless = p => p.name === S.FIRST_NAME;
    const shared = (id, p, ids) => ids.known(id) !== undefined || !(nobody(p) || nameless(p));

    function out(store, ids) {
      const mine = new Set(store.lists.map(l => l.id));
      const there = topic => (mine.has(topic) ? `l:${ids.there(topic)}` : /^l\d+$/.test(topic) ? GONE : topic);
      const people = Object.entries(store.profiles).filter(([id, p]) => shared(id, p, ids)).map(([id, p]) => {
        const { name, facts } = p, it = { name, settings: Object.fromEntries(THEIRS.map(k => [k, p.settings[k]])), facts, days: p.days, ...(p.tests ? { tests: p.tests } : {}) };
        const open = p.open && { ...p.open, cards: p.open.cards.map(([key, topic]) => [key, there(topic)]), ids: p.open.ids.map(there).filter(topic => topic !== GONE) };
        return [ids.there(id), open && goesOn(open) ? { ...it, open } : it];
      });
      return {
        people: Object.fromEntries(people),
        lists: Object.fromEntries(store.lists.map(({ id, ...list }) => [ids.there(id), list])),
        order: { people: people.map(([id]) => id), lists: byAge(store.lists).map(l => ids.there(l.id)) },
      };
    }

    /* The ones there are, in the family's order; those that it does not name come last. The same on every device. */
    function inOrder(all, order) {
      const known = new Set(Object.keys(all));
      return [...new Set([...(Array.isArray(order) ? order : []).filter(id => known.has(id)), ...[...known].sort()])];
    }

    function into(box, store, ids) {
      const people = objects(box.people), order = isObject(box.order) ? box.order : {};
      for (const [id, p] of Object.entries(people)) if (!S.cleanName(p.name)) delete people[id];
      const lists = objects(Object.fromEntries(Object.entries(objects(box.lists)).map(([id, l]) => [id, S.cleanList(l)])));

      const taken = { p: Object.keys(store.profiles), l: store.lists.map(l => l.id) };
      const here = (letter, there) => {
        const id = ids.here(there, () => S.nextId(letter, taken[letter], true));
        taken[letter].push(id);
        return id;
      };
      /* Of more lists than there is room for, the newest. */
      const own = byAge(inOrder(lists, order.lists).map(there => ({ there, ...lists[there] }))).slice(-W.LIMITS.lists).map(({ there, ...list }) => [`l:${there}`, { id: here('l', there), ...list }]);
      const named = new Map(own.map(([topic, l]) => [topic, l.id]));
      const at = topic => (typeof topic !== 'string' ? '' : named.get(topic) || (/^l(?::|\d+$)/.test(topic) ? GONE : topic));

      const profiles = {};
      for (const there of inOrder(people, order.people)) {
        const id = here('p', there), p = people[there], was = store.profiles[id];
        const settings = { ...(isObject(p.settings) ? p.settings : {}) };
        for (const k of HERE) settings[k] = was ? was.settings[k] : S.DEFAULTS[k];
        let open = null;
        if (isObject(p.open) && Array.isArray(p.open.cards) && p.open.cards.every(Array.isArray)) {
          open = { ...p.open, cards: p.open.cards.map(([key, topic, ...more]) => [key, at(topic), ...more]), ids: Array.isArray(p.open.ids) ? p.open.ids.map(at).filter(topic => topic !== GONE) : [] };
        }
        profiles[id] = { name: p.name, settings, facts: p.facts, days: p.days, open: open && goesOn(open) ? open : null, tests: p.tests };
      }
      /* Those who are only here: "Jag", as long as nobody has said who that is, and whoever uses the device but has not
         practised as yet. Nobody else is to be practised for by mistake, so the one who is chosen stays. */
      const me = page.me(), is = name => Object.keys(profiles).find(id => same(profiles[id].name, name));
      for (const [id, p] of Object.entries(store.profiles)) {
        if (profiles[id] || shared(id, p, ids)) continue;
        if (!idle(p) || (!is(p.name) && (me ? same(p.name, me) : id === store.current))) profiles[id] = p;
      }
      if (!Object.keys(profiles).length) profiles[S.nextId('p', taken.p, true)] = S.newProfile(me || S.FIRST_NAME);

      /* What is being written belongs to a list; when that has gone, it is a new one. */
      const { draft } = store, stays = draft && own.some(([, l]) => l.id === draft.list);
      return S.clean({
        mark: store.mark, news: store.news, current: profiles[store.current] ? store.current : is(me), profiles,
        lists: own.map(([, l]) => l), draft: draft && !stays ? { ...draft, list: '' } : draft,
      });
    }

    /* At the first meeting: the same name is the same person, and the same words in the same language the same list,
       whatever it is called. Each list is compared with all of the others: by a number, for it may be long. */
    function meet(store, box, ids) {
      const { people, lists } = isObject(box) ? box : {}, numbers = new Map();
      const as = (l) => {
        const key = JSON.stringify([l.lang, l.words]);
        if (!numbers.has(key)) numbers.set(key, numbers.size);
        return numbers.get(key);
      };
      const known = Object.fromEntries(Object.entries(objects(lists)).map(([id, l]) => [id, { name: as(l) }]));
      SYNC.meetByName(Object.entries(store.profiles).filter(([, p]) => !nameless(p)).map(([id, p]) => [id, p.name]), objects(people), ids, p => S.cleanName(p.name));
      SYNC.meetByName(store.lists.map(l => [l.id, as(l)]), known, ids);
    }

    /* "Jag" gets the name of whoever uses the device, unless somebody here has it. */
    function before() {
      const store = page.store(), me = S.cleanName(page.me()), jag = Object.values(store.profiles).find(nameless);
      if (!me || !jag || Object.values(store.profiles).some(p => same(p.name, me))) return;
      jag.name = me;
      if (page.busy()) page.save(); else page.take(store);
    }

    return {
      store: page.store, mark: () => page.store().mark || '',
      stamp(mark) { page.store().mark = mark; page.save(); },
      take(store, mark) {
        const back = page.store().mark === mark; // it has no new mark when an earlier day is brought back
        store.mark = mark;
        page.take(store, back);
      },
      nameless: () => Object.values(page.store().profiles).some(p => nameless(p) && !idle(p)),
      fresh: () => S.clean(null), busy: page.busy, rules: RULES, passing: ['people.*.open'], before, out, into, meet,
    };
  }

  /** The page has started: from here on it is shared, if this browser is in a family. */
  function init() {
    if (typeof KVOT_FAMILY === 'undefined' || !FC.store()) return; // it has not come, or the page did not start
    KVOT_FAMILY.game({
      id: GAME, title: 'Glosor', lang: () => 'sv', single: false, untouched: () => false,
      parts: [part({ store: FC.latest, take: FC.take, save: FC.save, busy: FC.busy, me: KVOT_FAMILY.me })],
    });
  }

  return { GAME, part, init };
});

if (typeof module !== 'undefined' && module.exports) module.exports = FC_FAMILY;
