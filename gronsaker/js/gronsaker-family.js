/* ==========================================================================
   GRÖNSAKSLANDET: ONE GARDEN ON SEVERAL PHONES

   What of the store (gronsaker-store.js) goes to the family's other phones,
   and what becomes of it there. How that is done, when, by which way and
   locked how, is the family link's (family/README.md).

     { family: { <id>: { name, animal, goal, week, days: { <day>: { <sort>: 1 } },
                         taste: { <sort>: 3 } } },
       order:  { family: [id] },
       per:    'week', where the goals are for a week,
       own:    { <id>: { name, colour, kind, n } },
       dishes: { <id>: { name, veg: { <sort>: 1 } } },
       dished: { <dish>: { day, veg: { <sort>: 1 } } },
       cards:  { <week>: [its sixteen squares] },
       wish:   { <sort>: 1 },
       off:    { <sort, or a kind as a whole>: 1 } }

   The ids are the family's, for Elsa has another one on each phone. A sort or
   a dish of the page's is called the same everywhere; one of the family's own
   has e: or r: before its id. One that is neither may be a later page's: it
   stays, and is sent on as it is.

   What stays on the phone: who is ticked and whom a press is for, who "jag" and
   "barnen" are, sound and faces, what it has told of, and when a file was last
   saved.

   A sort of their own whose name the page has learned since is the page's sort
   from then on, but not on all phones on the same day. In what is shared it
   goes on as their own, so that it is one sort to all of them.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const V = node ? require('./gronsaker-veg.js') : root.GR_VEG;
  const T = node ? require('./gronsaker-text.js') : root.GR_TEXT;
  const S = node ? require('./gronsaker-store.js') : root.GR_STORE;
  const G = node ? require('./gronsaker-game.js') : root.GR_GAME;
  // (One of the link's files may not have come: then nothing is shared.)
  const M = node ? require('../../family/js/family-merge.js') : typeof FAM_MERGE !== 'undefined' ? FAM_MERGE : null;
  const SYNC = node ? require('../../family/js/family-sync.js') : typeof FAM_SYNC !== 'undefined' ? FAM_SYNC : null;
  const GAME = 'gronsaker', { HOLDS } = S;

  const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const names = x => (isObject(x) ? Object.keys(x) : []);
  const entries = x => (isObject(x) ? Object.entries(x) : []);
  const from = Object.fromEntries;
  const text = (x, most) => (typeof x === 'string' ? S.tidy(x, most) : '');
  const DISHES = new Set(V.DISHES.map(d => d.id));

  // ── The page's sort that has been their own ──────────────────────────────

  /*
    ids knows it: "romanesco" here is the family's "x7k..." there. When the
    others have taken theirs away it is the page's alone, and a colon, which no
    id of the family's has, says so.
  */
  const shared = (id, ids) => { const q = ids.known(id); return q && q[0] !== ':' ? q : ''; };
  const alone = (id, ids) => { ids.tie(id, ':' + id); };

  // ── What is shared of a store ────────────────────────────────────────────

  function out(store, ids) {
    const own = new Map(store.own.map(o => [o.id, ids.there(o.id)])), dishes = new Map(store.dishes.map(d => [d.id, ids.there(d.id)])), known = V.VEG.filter(v => shared(v.id, ids));
    for (const v of known) own.set(v.id, ids.there(v.id));
    // One of their own that has been taken away is nothing any longer.
    const called = new Map(), sort = id => { let k = called.get(id); if (k === undefined) called.set(id, k = own.has(id) ? 'e:' + own.get(id) : V.BY[id] || !S.isMade(id) ? id : ''); return k; };
    const sorts = list => { const o = {}; for (const id of list) { const k = sort(id); if (k) o[k] = 1; } return o; };
    const some = o => names(o).length > 0;
    const all = names(store.days), late = all.length > HOLDS.days ? all.sort().slice(-HOLDS.days) : all;
    const days = id => { const o = {}; for (const day of late) { const list = store.days[day][id]; if (!list) continue; const d = sorts(list); if (some(d)) o[day] = d; } return o; };
    return {
      family: from(store.family.map(({ id, name, animal, goal, week }) => [ids.there(id), { name, animal, goal, ...(week ? { week } : {}), days: days(id), taste: from(entries(store.taste[id]).map(([v, n]) => [sort(v), n]).filter(([v]) => v)) }])),
      order: { family: store.family.map(m => ids.there(m.id)) },
      ...(S.weekly(store) ? { per: store.per } : {}),
      own: from([...store.own, ...known].map(({ id, name, colour, kind, n }) => [own.get(id), { name, colour, kind, ...(n ? { n } : {}) }])),
      dishes: from(store.dishes.map(({ id, name, veg }) => [dishes.get(id), { name, veg: sorts(veg) }])),
      dished: from(entries(store.dished).map(([id, { day, veg }]) => [dishes.has(id) ? 'r:' + dishes.get(id) : DISHES.has(id) || !S.isMade(id) ? id : '', { day, veg: sorts(veg) }]).filter(([id, { veg }]) => id && some(veg))),
      cards: from(names(store.cards).sort().slice(-HOLDS.cards).map(w => [w, store.cards[w]])),
      wish: sorts(store.wish), off: sorts(store.off),
    };
  }

  // ── A store with what is shared in it ────────────────────────────────────

  /**
   * animals: those that this page can draw. What there is no room for is left
   * out by the names it has in the family, so that it is the same on all
   * phones. In a list what is here keeps its place, and what has come is last.
   */
  function into(box, store, ids, animals = null) {
    const first = (o, ok, most) => names(o).filter(k => ok(o[k])).sort().slice(0, most), called = (x, most) => isObject(x) && !!text(x.name, most);
    /** The same list as before with what is new after it. was: as it is here. */
    const laid = (list, was) => { const on = new Set(list); return was ? [...new Set([...was.filter(id => on.has(id)), ...list])] : [...on]; };
    const here = new Map(), own = [], theirs = new Set(first(box.own, x => called(x, 24), HOLDS.own));
    for (const q of theirs) {
      const { name, colour, kind, n } = box.own[q], at = S.paged(name);
      if (at && !theirs.has(shared(at, ids))) ids.tie(at, q);
      const id = at || ids.here(q, () => S.newId('e'));
      here.set('e:' + q, id);
      if (!at) own.push({ id, name, colour, kind, n });
    }
    for (const v of V.VEG) { const q = shared(v.id, ids); if (q && !here.has('e:' + q)) { here.set('e:' + q, v.id); alone(v.id, ids); } }
    const sort = k => here.get(k) || (S.isId(k) ? k : '');
    const sorts = (o, was, most = HOLDS.sorts) => laid(first(o, n => n === 1, Infinity).filter(sort).slice(0, most).map(sort), was);

    const dishes = [];
    for (const q of first(box.dishes, x => called(x, 24) && names(x.veg).some(sort), HOLDS.dishes)) {
      const id = ids.here(q, () => S.newId('r')), { name, veg } = box.dishes[q];
      here.set('r:' + q, id);
      dishes.push({ id, name, veg: sorts(veg, (store.dishes.find(d => d.id === id) || {}).veg, 30) });
    }
    const dish = k => (k.startsWith('r:') ? here.get(k) : S.isId(k) ? k : '') || '';
    const dished = {};
    for (const k of first(box.dished, x => isObject(x) && S.isDay(x.day), Infinity).filter(dish).slice(0, HOLDS.dished)) dished[dish(k)] = { day: box.dished[k].day, veg: sorts(box.dished[k].veg, (store.dished[dish(k)] || {}).veg, 30) };

    // In the family's order; whoever it does not name comes last.
    const good = first(box.family, x => called(x, 20), Infinity), there = new Set(good), order = isObject(box.order) && Array.isArray(box.order.family) ? box.order.family.filter(q => there.has(q)) : [];
    const people = [...new Set([...order, ...good])].slice(0, HOLDS.family), family = [], days = {}, taste = {};
    const late = new Set([...new Set(people.flatMap(q => names(box.family[q].days)))].filter(S.isDay).sort().slice(-HOLDS.days));
    for (const day of late) days[day] = {};
    for (const q of people) {
      const m = box.family[q], id = ids.here(q, () => S.newId('m'));
      family.push({ id, name: m.name, animal: m.animal, goal: m.goal, week: m.week });
      for (const [day, d] of entries(m.days)) if (late.has(day)) days[day][id] = sorts(d, store.days[day] && store.days[day][id], S.MOST.day);
      taste[id] = from(first(m.taste, n => [1, 2, 3].includes(n), Infinity).filter(sort).slice(0, HOLDS.sorts).map(k => [sort(k), m.taste[k]]));
    }
    const placed = (list, was) => laid(list.map(x => x.id), was.map(x => x.id)).map(id => list.find(x => x.id === id));
    return S.sound({ ...store, family, per: box.per, days, taste, own: placed(own, store.own), dishes: placed(dishes, store.dishes), dished, cards: box.cards, wish: sorts(box.wish, store.wish), off: sorts(box.off, store.off) }, animals);
  }

  // ── Two who meet ─────────────────────────────────────────────────────────

  /**
   * The same name is the same person, the same sort and the same dish, also
   * when they are made on two phones on one day. Those who have been taken away
   * on another phone and written in again there have begun anew: that is seen to
   * by the family link (follow() in family-sync.js).
   */
  function meet(store, box, ids) {
    const b = isObject(box) ? box : {}, named = o => from(entries(o).filter(([, x]) => isObject(x) && !!text(x.name, 60)).sort(([p], [q]) => (p < q ? -1 : 1))), own = named(b.own);
    for (const [list, there] of [[store.family, named(b.family)], [store.own, own], [store.dishes, named(b.dishes)]]) SYNC.meetByName(list.map(x => [x.id, T.fold(x.name)]), there, ids, x => T.fold(x.name));
    for (const [q, x] of entries(own)) { const at = S.paged(x.name); if (at && !own[shared(at, ids)]) ids.tie(at, q); }
  }

  // ── Where both have changed the same ─────────────────────────────────────

  /** Day by day: a day of which nothing is left has been emptied, and is not a day that has never been. */
  function days(mine, theirs, base, how) {
    if (!isObject(mine) || !isObject(theirs)) return isObject(mine) ? mine : theirs;
    const all = new Set([...names(mine), ...names(theirs)]), whole = o => from([...all].map(day => [day, isObject(o[day]) ? o[day] : {}]));
    return from(entries(M.three(isObject(base) ? whole(base) : undefined, whole(mine), whole(theirs), null, how)).filter(([, d]) => names(d).length));
  }

  /** What was in a dish the last time: the later day's, and of the same day all of it. */
  function dished(mine, theirs) {
    const a = isObject(mine) && S.isDay(mine.day) ? mine.day : '', b = isObject(theirs) && S.isDay(theirs.day) ? theirs.day : '';
    if (a !== b) return a > b ? mine : theirs;
    return { day: b, veg: from([...new Set([...names(theirs && theirs.veg), ...names(mine && mine.veg)])].sort().slice(0, 30).map(k => [k, 1])) };
  }

  const isCard = c => Array.isArray(c) && c.length === 16;
  /** A card on which both have got other squares since they had it in common: the new ones of each. */
  function squares(mine, theirs, base) {
    const c = theirs.map((k, i) => (k === base[i] ? mine[i] : k));
    return new Set(c).size === c.length ? c : theirs;
  }

  /**
   * A part of the family link: family/js/family-sync.js says what each does.
   * page: { store(), stamp(mark), take(store), busy() }, where store() is what
   * the browser has kept, whichever window wrote it last.
   */
  function part(page, animals = null) {
    let last = { store: S.fresh(), box: {} };                     // those that are being put together
    const rules = {
      'family.*.days': days, 'order.family': 'list', 'own.*.n': 'max', 'dished.*': dished,
      /*
        The week has one card. Two phones may each have dealt one before they
        have heard of each other: then the one that the family had first stays,
        for somebody is at it. But no full row is lost: a card with more of them
        goes before one with fewer, and with it what they have brought to the
        garden. (Which week it is, is seen from where it lies.)
      */
      'cards.*': (mine, theirs, base, how) => {
        if (!isCard(mine) || !isCard(theirs)) return isCard(mine) ? mine : theirs;
        if (isCard(base)) return squares(mine, theirs, base);
        if (how.prefer === 'mine' && !how.met) return mine;       // what comes back from an earlier day takes nothing's place
        const week = names(last.box.cards).find(w => last.box.cards[w] === theirs), rows = all => G.card(all, week).rows.length;
        return week && rows(last.store) > rows(into(last.box, S.fresh(), SYNC.Ids({}, () => ''), animals)) ? mine : theirs;
      },
    };
    return {
      store: page.store, mark: () => page.store().mark || '', stamp: page.stamp, busy: page.busy, fresh: S.fresh, rules, out,
      into: (box, store, ids) => into(box, store, ids, animals),
      meet(store, box, ids) { last = { store, box: isObject(box) ? box : {} }; meet(store, box, ids); },
      take(store, mark) { store.mark = mark; page.take(store); },
      // What was in a dish the last time gives way to what is in it this time: nobody has taken it away.
      gone: (was, now) => M.gone(was, now, ['dished.*.veg']),
    };
  }

  /** The page has started: from here on the garden is shared, if this browser is in a family. */
  function init() {
    if (!SYNC || !M || typeof KVOT_FAMILY === 'undefined') return;
    KVOT_FAMILY.game({ id: GAME, title: 'Grönsakslandet', lang: () => 'sv', single: false, untouched: () => false, parts: [part(GR.link, root.GR_PICS.ANIMALS.map(a => a.id))] });
    root.GR_BOXES.known();
  }

  root.GR_FAMILY = { GAME, part, init };
  if (node) module.exports = root.GR_FAMILY;
})(typeof window !== 'undefined' ? window : globalThis);
