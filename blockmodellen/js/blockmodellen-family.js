/* ==========================================================================
   BLOCKMODELLEN - WHAT A FAMILY SHARES

   What a pupil has done (blockmodellen-game.js) and the pupil's own models
   (blockmodellen-own.js) are the same on all devices where that pupil is the
   one who practises. This file says what of them goes to the other devices,
   and what becomes of it there; how that is done - when, by which way, locked
   how - is the family link's (family/README.md). Two boxes for each person:

     { lessons, types, done: { solved, days, streak }, run, badges, flags,
       tricky, tests, last, open, settings: { name, pron, level, way } }
     { shelf: { models: { <id>: { day, own } }, order: [id] } }

   A setting that is as it was from the start is left out, and so is a model
   with nothing in it. The lesson under way (open) goes along, so that it can
   be gone on with on another device, and is there when somebody else has
   practised meanwhile. What stays on the device: the number keys, the voice,
   and which model is on the board.

   What is counted is counted once: there is what both devices had when they
   last met, and what each has got since. When they have never met, it is not
   known what they have in common, and the larger number stands.
   ========================================================================== */

const BM_FAMILY = (() => {
  'use strict';

  const node = typeof BM_GAME === 'undefined';
  const G = node ? require('./blockmodellen-game.js') : BM_GAME;
  const O = node ? require('./blockmodellen-own.js') : BM_OWN;
  const M = node ? require('../../family/js/family-merge.js') : FAM_MERGE;
  const SYNC = node ? require('../../family/js/family-sync.js') : FAM_SYNC;
  const GAME = 'blockmodellen';

  const { isObject, same } = M;
  const at = (x, k) => (isObject(x) && Object.prototype.hasOwnProperty.call(x, k) ? x[k] : undefined);
  const number = x => (Number.isFinite(x) && x > 0 ? x : 0);

  /* What is the same for both parts of what family/js/family-sync.js asks for.
     page: { store(), save(), take(store), busy() } */
  const door = page => ({
    store: page.store, mark: () => page.store().mark || '', busy: page.busy,
    stamp(mark) { page.store().mark = mark; page.save(); },
    take(store, mark) { store.mark = mark; page.take(store); },
  });

  /* ── Two who have counted ─────────────────────────────────────────────── */

  /* add(mine, theirs, base): what both had, and what each has got since; or
     the larger number, where they have never met. */
  const adding = base => (m, t, b) => SYNC.RULES.sum(m, t, base === undefined ? undefined : b);

  /* Things with names: from the one who has changed it, and each(mine, theirs,
     base) where both have. One that is new to both is such a thing, too. */
  function table(mine, theirs, base, each) {
    const names = new Set([...Object.keys(theirs), ...Object.keys(mine)]);
    return Object.fromEntries([...names].map(k => {
      const [m, t, b] = [mine, theirs, base].map(x => at(x, k));
      return [k, same(m, b) ? t : same(t, b) ? m : each(m, t, b)];
    }).filter(([, v]) => v !== undefined));
  }
  /* A record in such a table, with these fields of it counted. */
  const counted = (fields, add) => (m, t, b) => Object.assign({}, t, m, Object.fromEntries(fields.map(k => [k, add(...[m, t, b].map(x => number(at(x, k))))])));

  /* A rule that is asked also when both have come to the same: two who have
     solved three more each have solved six more. What is not of the kind it
     should be (from another version of the page, say) gives way. */
  const rule = (is, join) => Object.assign((mine, theirs, base) => (!is(theirs) ? mine : !is(mine) ? theirs : join(mine, theirs, base)), { counts: true });

  /* ── What has been done ───────────────────────────────────────────────── */

  const HERE = ['pad', 'speech']; // the settings that are the device's
  const here = store => Object.fromEntries(HERE.map(k => [k, store.settings[k]]));

  function doneOut(store) {
    const { lessons, types, solved, days, streak, run, badges, flags, tricky, tests, last, open } = store;
    const settings = Object.fromEntries(Object.entries(store.settings).filter(([k, v]) => !HERE.includes(k) && v !== G.SETTINGS[k]));
    // The lesson under way without its day: one that is only looked at the day after is as it was.
    return Object.assign({ lessons, types, done: { solved, days, streak }, run, badges, flags, tricky, tests, settings }, last ? { last } : null, open ? { open: Object.assign({}, open, { day: null }) } : null);
  }
  /* A badge for what they have done together is given when something is done
     the next time, and shown then: not here. */
  function doneInto(box, store) {
    const [solved, days, streak] = ['solved', 'days', 'streak'].map(k => at(box.done, k));
    const settings = Object.assign({}, isObject(box.settings) ? box.settings : null, here(store));
    return G.validate(Object.assign({}, box, { solved, days, streak, settings }));
  }

  /*
     The lesson, practice or test under way: what was answered in it is counted
     already, but for a test. Where both have gone on with the same one, it is
     as the one that has come further has it, with what is answered and drawn
     on both: a test can be taken in any order. Of two that are not the same
     there is room for one: rather a test with answers in it, which are nowhere
     else, and not one that has only been looked at.
  */
  const which = open => [open.kind, open.id, open.type, open.screens];
  const far = open => (open.kind === 'test' ? Object.keys(open.answers).length : open.i);
  const worth = open => (open.kind === 'test' && far(open) ? 2 : G.begun(open) ? 1 : 0);
  function underWay(mine, theirs, base, how) {
    const [m, t, b] = [mine, theirs, base].map(open => G.validate({ open }).open);
    if (!m || !t) return m ? mine : theirs;
    if (!same(which(m), which(t))) return (worth(m) === worth(t) ? how.prefer === 'theirs' : worth(t) > worth(m)) ? theirs : mine;
    const was = b || {}, both = k => M.three(was[k], m[k], t[k], null, how);
    return Object.assign({}, far(t) > far(m) ? t : m, { answers: both('answers'), sketches: both('sketches') });
  }

  const DONE = {
    lessons: rule(isObject, (mine, theirs, base) => {
      const times = counted(['times'], adding(base));
      return table(mine, theirs, base, (m, t, b) => Object.assign(times(m, t, b), { stars: Math.max(number(at(m, 'stars')), number(at(t, 'stars'))) }));
    }),
    types: rule(isObject, (mine, theirs, base) => table(mine, theirs, base, base ? counted(['tries', 'right'], adding(base)) : SYNC.RULES.latest('tries', 'right'))),

    done: rule(isObject, (mine, theirs, base) => {
      const [m, t, b] = [mine, theirs, base].map(x => x && G.validate(x)), add = adding(base);
      const { days } = G.validate({ days: table(m.days, t.days, b && b.days, (...n) => add(...n.map(number))) });
      const solved = Math.max(add(m.solved, t.solved, b ? b.solved : 0), Object.values(days).reduce((a, n) => a + n, 0));
      // A day that both had is gone, though there is room for it: somebody has begun anew.
      const anew = b && Object.keys(days).length < G.DAYS && Object.keys(b.days).some(k => days[k] === undefined);
      return { solved, days, streak: anew ? G.rows(days) : G.joinStreak(m.streak, t.streak, days) };
    }),

    /* Right the first time, in a row. One who has fewer than both had has
       missed one: what the other has got since comes after that. */
    run: rule(isObject, (mine, theirs, base) => {
      const [m, t, b] = [mine, theirs, base].map(run => run && G.validate({ run }).run);
      const now = b ? Math.max(Math.min(m.now, t.now), m.now + t.now - b.now) : Math.max(m.now, t.now);
      const anew = b ? [m, t].filter(r => r.best < b.best) : [];
      return { now, best: Math.max(now, ...(anew.length ? anew : [m, t]).map(r => r.best)) };
    }),

    tests: rule(Array.isArray, (mine, theirs, base) => {
      const [m, t, b] = [mine, theirs, base || []].map(tests => G.validate({ tests }).tests), add = adding(base);
      return G.joinTests(t, m, (n, k, test) => add(n, k, b.filter(x => same(x, test)).length));
    }),

    'badges.*': 'min', 'tricky.*': 'min', // the earlier of two days
    open: underWay,
  };

  const progress = page => Object.assign(door(page), { rules: DONE, passing: ['open', 'settings'], out: doneOut, into: doneInto, fresh: () => G.validate({ settings: here(page.store()) }) });

  /* ── The pupil's own models ───────────────────────────────────────────── */

  const drawn = shelf => shelf.list.filter(e => !O.isBlank(e.own));
  const modelsIn = box => at(at(box, 'shelf'), 'models');

  /* The page numbers its models, and 7 is another one on another device. */
  function shelfOut(shelf, ids) {
    const all = drawn(shelf).map(({ id, day, own }) => [ids.there(String(id)), { day, own }]);
    return { shelf: { models: Object.fromEntries(all), order: all.map(([id]) => id) } };
  }

  /* As many as there is room for, from the top of the family's list: the same
     ones on every device. The others stay in the box, and come when some of
     these are gone. A blank one is only here, and takes up a place. The
     drawing that is on the board is there still, if it is among them. */
  function shelfInto(box, shelf, ids) {
    const all = new Map();
    for (const [id, e] of Object.entries(modelsIn(box) || {})) {
      const own = O.clean(at(e, 'own'));
      if (own && !O.isBlank(own)) all.set(id, { day: at(e, 'day'), own });
    }
    const order = at(box.shelf, 'order'), named = (Array.isArray(order) ? order : []).filter(id => all.has(id));
    const blank = shelf.list.filter(e => O.isBlank(e.own)), taken = shelf.list.map(e => e.id);
    const make = () => { const id = O.nextId(taken, true); taken.push(id); return String(id); };
    const numberOf = id => {
      let n = ids.here(id, make);
      // The one that had this number has been emptied here, and has it still.
      if (blank.some(e => String(e.id) === n)) { n = make(); ids.tie(n, id); }
      return Number(n);
    };
    const list = [...new Set([...named, ...[...all.keys()].sort()])].slice(0, O.KEEP - blank.length).map(id => Object.assign({ id: numberOf(id) }, all.get(id)));
    const board = shelf.list.find(e => e.id === shelf.open), still = board ? list.filter(e => same(e.own, board.own)).map(e => e.id) : [];
    return O.cleanShelf({ list: blank.concat(list), open: still.length && !still.includes(shelf.open) ? still[0] : shelf.open });
  }

  /* At the first meeting: a model with the same title and the same in it is the same one. */
  const content = own => (own ? JSON.stringify([own.title, own.rows, own.rest, Object.entries(own.values).sort(), Object.entries(own.at).sort(), own.answer]) : '');
  const meet = (shelf, box, ids) => SYNC.meetByName(drawn(shelf).map(e => [String(e.id), content(e.own)]), modelsIn(box), ids, e => content(O.clean(at(e, 'own'))));

  /*
     A model is one thing, and never put together of two drawings. Where both
     have drawn on the same one, that of the later day keeps its place, and
     the other drawing comes after it as a model of its own.
  */
  const dayOf = e => (typeof at(e, 'day') === 'string' ? e.day : '');
  const later = (mine, theirs) => (dayOf(theirs) > dayOf(mine) ? theirs : mine);
  function shelves(mine, theirs, was, { met, prefer }) {
    if (!isObject(theirs) || !isObject(theirs.models)) return mine;
    // An earlier day is brought back: what has gone since is put after what is here, and what is here stays as it is.
    if (!met && prefer === 'mine') return M.three(undefined, mine, theirs, { 'models.*': 'whole', order: 'list' });
    const base = isObject(was) ? was : undefined;
    // Which models there are says what has been taken away. The order is then
    // of all that either has: one that the one has taken away and the other
    // drawn on is there still, and in its place.
    const all = M.three(base && Object.assign({}, base, { order: [] }), mine, theirs, { 'models.*': later, order: 'list' });
    const { models: list } = all, order = (Array.isArray(all.order) ? all.order : []).filter(id => typeof id === 'string' && at(list, id)), day = id => dayOf(list[id]);
    all.order = order;
    // Two shelves that have never met: the page lets go of the last in the list, so that is where the oldest are to be.
    if (base === undefined) { order.sort((a, b) => (day(a) < day(b) ? 1 : day(a) > day(b) ? -1 : 0)); return all; }
    for (const id of Object.keys(mine.models)) {
      const [m, t, b] = [mine, theirs, base].map(x => at(x.models, id));
      if (!isObject(t) || same(m, b) || same(t, b) || same(m.own, t.own)) continue;
      const other = `${id}-${Math.random().toString(36).slice(2, 12)}`;
      list[other] = same(list[id], m) ? t : m;
      order.splice(order.indexOf(id) + 1, 0, other);
    }
    return all;
  }

  const models = page => Object.assign(door(page), { rules: { shelf: shelves }, out: shelfOut, into: shelfInto, meet, fresh: () => O.cleanShelf(null) });

  /* ── The game ─────────────────────────────────────────────────────────── */

  /* Has nobody done anything here yet? */
  const untouched = (store, shelf) => !drawn(shelf).length && same(doneOut(store), doneOut(G.blank()));

  /** The page has started: from here on it is shared, if this browser is in a family. */
  function init() {
    const shelf = BM.shelf();
    KVOT_FAMILY.game({
      id: GAME, title: 'Blockmodellen', lang: () => 'sv', single: true, untouched: () => untouched(BM.store(), shelf.store()),
      parts: [progress(BM), Object.assign(models(shelf), { box: 'rita' })],
    });
  }

  return { GAME, progress, models, untouched, init };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = BM_FAMILY;
