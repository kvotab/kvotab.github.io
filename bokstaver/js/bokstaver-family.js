/* ==========================================================================
   BOKSTÄVER: WHAT A FAMILY SHARES

   What of the store (bokstaver-store.js) goes to the family's other devices,
   and what becomes of it there. How that is done (when, by which way, locked
   how) is the family link's (family/README.md).

     { writers: { <id>: { who, left, slant, hook, ink, sets, dose, hard,
                          checked, days, words, runs, own, won, pass, sat,
                          same: { <day>: … },
                          letters: { a: { plan: { level, due, last }, good, bad,
                                          looks: { before, after }, best } } } },
       order: [id] }

   before, after and best are ink, and so is most of same, the sentence that is
   written now and then; that goes as text. It is thousands of numbers, and a
   round of the family link looks at all there is many times, also while
   somebody writes: a text is looked at in one go, and no stroke is late for it.

   The ids are the family's: a child who writes on two devices has another one
   on each of them, and is known by the name when the two meet.

   What stays on the device: who writes there now, whether a pen is used, and
   how large the rows are. Those are so many millimetres of that screen, and
   go with the finger or the pencil that is used there.
   ========================================================================== */

/* Where one of the family link's files has not come the page goes on as it does without a family. */
const BK_FAMILY = (begin => {
  try {
    return begin();
  } catch (e) {
    ignoreFailure('bokstaver: the family link', e);
    return { init() {} };
  }
})(() => {
  'use strict';

  const node = typeof module !== 'undefined' && !!module.exports;
  const S = node ? require('./bokstaver-store.js') : BK_STORE;
  const M = node ? require('../../family/js/family-merge.js') : FAM_MERGE;
  const SYNC = node ? require('../../family/js/family-sync.js') : FAM_SYNC;
  const GAME = 'bokstaver';

  const { sum, least, chosen } = SYNC.RULES, { isObject } = M;
  const object = x => (isObject(x) ? x : {});
  const entries = x => Object.entries(object(x));

  /* ── Both have changed the same thing ────────────────────────────────── */

  /*
    How well a letter sits, when it comes back and when it was last practised
    are written together, so they are one thing: the later practice says how
    it is. Of two on the same day the one that brings the letter back sooner.

    A letter that goes another way in a word or in Kollen falls without having
    been practised. It falls as far from what the other device has come to,
    and twice where it has fallen on both.

    Two that meet for the first time may be the same work, by way of a file:
    then the letter keeps the best that either has.
  */
  const number = x => (typeof x === 'number' && x === x ? x : 0);
  const planOf = x => (isObject(x) ? { level: number(x.level), due: number(x.due), last: number(x.last) } : null);
  const plan = Object.assign((mine, theirs, base, { prefer, met }) => {
    const a = planOf(mine), b = planOf(theirs), was = planOf(base);
    if (!a || !b) return a || b || undefined;
    if (!met) return prefer === 'mine' ? a : S.betterPlan(a, b);
    const fell = p => !!was && p.last === was.last && p.level < was.level;
    if (fell(a) || fell(b)) return { level: Math.max(1, Math.min(S.WAIT.length - 1, a.level + b.level - was.level)), due: Math.min(a.due, b.due), last: Math.max(a.last, b.last) };
    return (S.passed(b.last) - S.passed(a.last) || a.due - b.due || a.level - b.level) > 0 ? b : a;
  }, { counts: true });

  /* Ink as text, and as ink again; undefined when it is none. The same ink is the same text, whichever device made it. */
  const packed = q => JSON.stringify(S.inkOf(q));
  const opened = text => { try { return S.inkOf(JSON.parse(text)); } catch (e) { return undefined; } };
  const looksOf = (x, how) => { const { before, after } = object(x), some = Object.entries({ before: how(before), after: how(after) }).filter(([, q]) => q); return some.length ? Object.fromEntries(some) : undefined; };
  const looks = (mine, theirs) => looksOf(S.joinLooks(object(looksOf(mine, opened)), object(looksOf(theirs, opened))), packed);

  /* The finest one is the child's own choice: the last that was made, however many stars it has. */
  function best(mine, theirs, base, { prefer, met }) {
    const a = opened(mine), b = opened(theirs);
    if (!met && prefer === 'mine') return packed(a || b);
    return packed(prefer === 'mine' ? S.laterBest(a, b) : S.laterBest(b, a));
  }

  /* Minutes against the clock: as many of each as the two have made together since last time. */
  const runs = Object.assign((mine, theirs, base, how) => {
    const had = Array.isArray(base) ? S.tally(base) : null;
    return S.joinRuns(mine, theirs, (here, there, pair) => sum(here, there, had ? had.get(pair) || 0 : undefined, how));
  }, { counts: true });

  /* The same sentence, now and then: a text for each day it was written. */
  const read = x => entries(x).map(([, text]) => { try { return JSON.parse(text); } catch (e) { return null; } });
  const written = list => Object.fromEntries(list.map(q => [q.day, JSON.stringify(q)]));
  const same = (mine, theirs) => written(S.joinSame(read(mine), read(theirs)));

  /* The day's pass: what is left of it is told by the letters, so it is the later one that goes on. */
  const pass = (mine, theirs) => S.laterPass(S.passOf(mine), S.passOf(theirs)) || undefined;

  /* An ink that has been won on one of the devices is won. */
  const won = (mine, theirs) => S.INKS.map(i => i.id).filter(id => [mine, theirs].some(list => Array.isArray(list) && list.includes(id)));

  const RULES = {
    order: 'list',
    'writers.*.slant': chosen(false), 'writers.*.hook': chosen(false), 'writers.*.ink': chosen('bla'), 'writers.*.sets': chosen(['small']),
    'writers.*.dose': chosen('lagom'), 'writers.*.hard': chosen('lagom'),
    'writers.*.checked': least, 'writers.*.days': (mine, theirs) => S.joinDays(mine, theirs), 'writers.*.words': sum, 'writers.*.runs': runs,
    'writers.*.own': 'list', 'writers.*.won': won, 'writers.*.pass': pass, 'writers.*.same': same, 'writers.*.sat.*': least,
    'writers.*.letters.*.plan': plan, 'writers.*.letters.*.good': sum, 'writers.*.letters.*.bad': sum,
    'writers.*.letters.*.looks': looks, 'writers.*.letters.*.best': best,
  };

  /**
   * A part of the family link (family/js/family-sync.js says what each does).
   * page: {store(), take(store), save(), busy(), me()}, where store() is what
   * the browser has kept, whichever tab wrote it last, and me() what whoever
   * uses this device is called, or ''.
   */
  function part(page) {
    function out(store, ids) {
      const writers = store.writers.map(w => {
        const { who, left, slant, hook, ink, sets, dose, hard, checked, days, words, runs: minutes, own, won: inks, pass: begun, same: sentence, sat } = w;
        const letters = Object.entries(w.letters).map(([ch, q]) => {
          const { level, due, last, good, bad } = q, seen = looksOf(q, packed), finest = packed(q.best);
          return [ch, { plan: { level, due, last }, good, bad, ...(seen ? { looks: seen } : {}), ...(finest ? { best: finest } : {}) }];
        });
        return [ids.there(w.id), { who, left, slant, hook, ink, sets, dose, hard, checked, days, words, runs: minutes, own, won: inks, ...(begun ? { pass: begun } : {}), same: written(sentence), sat, letters: Object.fromEntries(letters) }];
      });
      return { writers: Object.fromEntries(writers), order: writers.map(([id]) => id) };
    }

    /* As the page has it, from what a box has: nothing but what the page's own check can look at. */
    const letterOf = q => { const { level, due, last } = object(q.plan); return { level, due, last, good: q.good, bad: q.bad, ...looksOf(q.looks, opened), best: opened(q.best) }; };

    /*
      Who has room here: those who are here already, so that nobody is gone
      from their own device, and then the others in the family's order. Who is
      left out stays in the family's box.
    */
    function into(box, store, ids) {
      const there = object(box.writers), all = new Set(Object.keys(there).filter(id => isObject(there[id]) && typeof there[id].who === 'string' && there[id].who.trim()));
      const order = [...new Set([...(Array.isArray(box.order) ? box.order : []).filter(id => all.has(id)), ...[...all].sort()])];
      const here = new Map(store.writers.map(w => [w.id, w])), isHere = id => here.has(ids.knownHere(id));
      let room = S.ROOM.writers - order.filter(isHere).length;
      const writers = order.filter(id => isHere(id) || room-- > 0).map(id => {
        const w = there[id], own = ids.here(id, S.newId), was = here.get(own);
        return { ...w, id: own, size: was && was.size, same: read(w.same), letters: Object.fromEntries(entries(w.letters).filter(([, q]) => isObject(q)).map(([ch, q]) => [ch, letterOf(q)])) };
      });
      // Nobody has been chosen here yet: it is whoever uses the device. Somebody who is gone leaves nobody in their place.
      const me = page.me(), user = me && writers.find(w => S.sameName(w.who, me));
      const now = store.now === null ? (user ? user.id : null) : writers.some(w => w.id === store.now) ? store.now : '';
      return S.sound({ writers, now });
    }

    /* The same name is the same child. */
    const meet = (store, box, ids) => SYNC.meetByName(store.writers.map(w => [w.id, w.who]), box && box.writers, ids, w => (isObject(w) && typeof w.who === 'string' ? w.who : ''));

    /* Whoever has said that they use this device, and writes already, need not be asked who they are. */
    function before() {
      const store = page.store(), me = page.me(), user = me && store.now === null && store.writers.find(w => S.sameName(w.who, me));
      if (user && !page.busy()) page.take({ ...store, now: user.id });
    }

    return {
      store: page.store, mark: () => page.store().mark || '',
      stamp(mark) { page.store().mark = mark; page.save(); },
      take(store, mark) { page.take({ ...store, mark }); },
      fresh: S.fresh, busy: page.busy, rules: RULES, before, out, into, meet,
    };
  }

  /** The page has started: from here on it is shared, if this browser is in a family. */
  function init() {
    if (typeof KVOT_FAMILY === 'undefined') return;
    KVOT_FAMILY.game({
      id: GAME, title: 'Bokstäver', lang: () => 'sv', single: false, untouched: () => false,
      parts: [part({ store: BK.latest, take: BK.take, save: BK.save, busy: BK.busy, me: KVOT_FAMILY.me })],
    });
  }

  return { GAME, part, init };
});

if (typeof module !== 'undefined' && module.exports) module.exports = BK_FAMILY;
