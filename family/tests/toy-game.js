/* Two small games for the family link's own tests, with what a game's family
   file has to be (../js/family-sync.js): test-sync.mjs plays the first one in
   Node, toy-page.js both of them in a page.

   TOY.many   people with numbers of their own (p1, p2 ...), each with facts
              and, if they have done something that is counted, how much, and
              how far they have come in a list; lists; a counter; a setting;
              and the device's own: who is here now, and the look
   TOY.one    a game for one: lessons with stars, points, and the device's own
              loudness; models that one has drawn, a second part of one's own
              in a store by itself; and songs, which are the whole family's: a
              part with a mark of its own in the first store */

const TOY = (() => {
  'use strict';
  const S = typeof FAM_SYNC !== 'undefined' ? FAM_SYNC : require('../js/family-sync.js');
  const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const copy = x => JSON.parse(JSON.stringify(x));

  /* What a box holds may be anything. */
  const word = x => (typeof x === 'string' ? x : ''), number = (x, or = 0) => (Number.isFinite(x) ? x : or);
  const texts = x => Object.fromEntries(Object.entries(x).map(([id, text]) => [id, word(text)]));

  const JAG = 'Jag';
  const untouched = p => p.name === JAG && !Object.keys(p.facts).length && !p.did, did = p => (number(p.did) ? { did: p.did } : {});
  /* How far somebody has come in the lists. The family's id for one has a letter before it there, as in the games. */
  const got = (p, as) => { const all = Object.entries(isObject(p.got) ? p.got : {}).map(([id, n]) => [as(id), number(n)]).filter(([id]) => id); return all.length ? { got: Object.fromEntries(all) } : {}; };
  const many = {
    fresh: () => ({ mark: '', people: { p1: { name: JAG, facts: {} } }, lists: {}, count: 0, level: 1, current: 'p1', look: 'plain' }),
    rules: { count: S.RULES.sum, 'people.*.did': S.RULES.sum, 'people.*.facts.*': S.RULES.latest('d', 'n'), 'people.*.got.*': 'max' },
    /* Somebody of whom nothing is known but that they are called as everybody is at first is nobody yet. */
    out: (store, ids) => ({
      people: Object.fromEntries(Object.entries(store.people).filter(([, p]) => !untouched(p)).map(([id, p]) => [ids.there(id), { name: p.name, facts: p.facts, ...did(p), ...got(p, list => (store.lists[list] ? `e:${ids.there(list)}` : '')) }])),
      lists: Object.fromEntries(Object.entries(store.lists).map(([id, l]) => [ids.there(id), l])),
      count: store.count, level: store.level,
    }),
    /* `most`: only so many lists fit; the ones with the lowest ids at the family's, whichever device it is. */
    into: (most, some = () => 10 + Math.floor(Math.random() * 1e6)) => (shared, store, ids) => {
      const free = (letter, ...taken) => { let id; do id = letter + some(); while (taken.some(o => o[id])); return id; };
      const next = { ...store, people: {}, lists: {}, count: number(shared.count), level: number(shared.level, store.level) };
      for (const there of Object.keys(shared.lists || {}).filter(id => isObject(shared.lists[id])).sort().slice(0, most)) next.lists[ids.here(there, () => free('e', store.lists, next.lists))] = copy(shared.lists[there]);
      const list = id => { const at = ids.knownHere(id.slice(2)); return next.lists[at] ? at : ''; };
      for (const [there, p] of Object.entries(shared.people || {})) if (isObject(p)) next.people[ids.here(there, () => free('p', store.people, next.people))] = copy({ name: word(p.name), facts: p.facts || {}, ...did(p), ...got(p, list) });
      if (!Object.keys(next.people).length) next.people = many.fresh().people;
      if (!next.people[next.current]) next.current = Object.keys(next.people)[0];
      return next;
    },
    meet: (store, shared, ids) => {
      const { people, lists } = isObject(shared) ? shared : {}, as = l => (isObject(l) ? JSON.stringify([l.name, l.text]) : '');
      S.meetByName(Object.entries(store.people).filter(([, p]) => !untouched(p)).map(([id, p]) => [id, p.name]), people, ids, p => (isObject(p) ? word(p.name) : ''));
      S.meetByName(Object.entries(store.lists).map(([id, l]) => [id, as(l)]), lists, ids, as);
    },
  };

  const one = {
    fresh: () => ({ mark: '', stars: {}, points: 0, loud: 5, songs: {}, songMark: '' }),
    untouched: (store, shelf) => !Object.keys(store.stars).length && !store.points && !Object.keys(shelf.models).length,
    rules: { points: S.RULES.sum, 'stars.*': 'max' },
    out: store => ({ stars: store.stars, points: store.points }),
    into: (shared, store) => ({ ...store, stars: copy(shared.stars || {}), points: number(shared.points) }),
    clean: store => ({ ...one.fresh(), loud: store.loud, songs: store.songs, songMark: store.songMark }),
    models: { fresh: () => ({ mark: '', models: {} }), rules: {}, out: shelf => shelf.models, into: (shared, shelf) => ({ ...shelf, models: texts(shared) }) },
    songs: { rules: {}, out: store => store.songs, into: (shared, store) => ({ ...store, songs: texts(shared) }) },
  };
  return { many, one };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TOY;
