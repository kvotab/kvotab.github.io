/* ==========================================================================
   GRÖNSAKSLANDET: SOMEBODY ELSE'S GARDEN

   What the page is about is seen first when some weeks have been noted, and
   nobody has that on the day they come. So the first page offers a garden to
   look at: Elsa, Nils, Mamma and Morfar have noted what they ate for five or
   six weeks, up to this morning. Everything in it can be pressed. Nothing is
   kept of it, and what one has of one's own is not touched (example() in
   gronsaker.js).

   What they ate on a day follows from the day, so the garden is the same for
   whoever looks again. Today they have four of the five colours, and they are
   a few drops short of the next thing: whoever fills the rainbow sees what the
   page does for a family that goes on.

   Pure. Node runs it in tests/test-example.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const V = node ? require('./gronsaker-veg.js') : root.GR_VEG;
  const S = node ? require('./gronsaker-store.js') : root.GR_STORE;
  const G = node ? require('./gronsaker-game.js') : root.GR_GAME;

  // not: what is left on the plate.
  const WHO = [
    { id: 'elsa', name: 'Elsa', animal: 'kanin', goal: 5, not: ['champinjoner', 'oliver', 'rodlok', 'ruccola', 'selleri'], taste: { blabar: 3, gurka: 3, clementin: 3, champinjoner: 1 } },
    { id: 'nils', name: 'Nils', animal: 'rav', goal: 4, not: ['gullok', 'rodlok', 'champinjoner', 'oliver', 'ruccola', 'palsternacka', 'rotselleri', 'kalrot', 'avokado'], taste: { majs: 3, banan: 3, broccoli: 2 } },
    { id: 'mamma', name: 'Mamma', animal: 'uggla', goal: 6, not: [], taste: { avokado: 3, rodbeta: 3 } },
    { id: 'morfar', name: 'Morfar', animal: 'bjorn', goal: 5, not: ['avokado', 'edamame', 'mango'], taste: { palsternacka: 3, lingon: 3 } },
  ];
  /** A dish of their own, and what they would like to try. */
  const SOUP = { id: 'rmorfarssoppa', name: 'Morfars soppa', veg: ['palsternacka', 'morot', 'purjolok', 'kalrot', 'orter'] };
  const WISH = ['granatapple', 'fankal', 'kronartskocka'];

  // From Monday to Sunday. For dinner it is one of two.
  const DINNER = [['kottfarssas', 'linssoppa'], [SOUP.id, 'gronsakssoppa'], ['wok', 'grekisk'], ['rotsaker', 'poke'], ['tacos'], ['pizza', 'hamburgare'], ['sallad', 'rotsaker']];
  const BREAKFAST = [['blabar'], ['banan', 'blabar'], ['lingon', 'banan'], ['blabar', 'hallon'], ['apple'], ['russin', 'hasselnotter'], ['solrosfron', 'blabar']];
  const BESIDE = ['gurka', 'morot', 'tomat', 'majs', 'arter', 'broccoli', 'rodpaprika', 'blomkal', 'gronabonor', 'vitkal'];
  /** What there is in the bowl of fruit at that time of the year. */
  const FRUIT = month => (month < 3 || month > 10 ? ['clementin', 'apelsin', 'apple', 'banan', 'paron', 'kiwi'] : month < 6 ? ['apple', 'banan', 'apelsin', 'vindruvor', 'mango'] : month < 9 ? ['jordgubbar', 'vattenmelon', 'nektarin', 'korsbar', 'banan'] : ['apple', 'plommon', 'paron', 'vindruvor', 'banan']);
  /** What they have had when somebody looks: every colour but the blue and purple. */
  const TODAY = { elsa: ['gurka', 'morot', 'apple'], nils: ['gurka', 'banan'], mamma: ['gronsallad', 'tomat', 'gurka', 'kikarter'], morfar: [] };

  const DISHES = [...V.DISHES, SOUP], LONGEST = 60, NEXT = 'vaxthus';

  function eat(all, day) {
    const rnd = G.chance(G.seed('landet' + day)), some = (list, n) => G.shuffled(list, rnd).slice(0, n), at = S.weekday(day), what = G.pick(DINNER[at], rnd), dish = DISHES.find(d => d.id === what);
    // The first two make the dish; the rest is what there was at home.
    const dinner = [...dish.veg.slice(0, 2), ...some(dish.veg.slice(2), 1 + Math.floor(rnd() * 2.4))], [beside] = some(BESIDE, 1), bowl = some(FRUIT(Number(day.slice(5, 7))), 2);
    for (const m of WHO) for (const id of [...(rnd() < .6 ? BREAKFAST[at] : []), ...some(bowl, 1), ...dinner, ...(rnd() < .5 ? [beside] : [])]) if (!m.not.includes(id) && rnd() < .88) S.put(all, day, m.id, id);
    S.dished(all, dish.id, day, dish.veg.filter(id => dinner.includes(id)));
  }
  /** Nobody writes every day, and nothing is lost by that. */
  const forgot = day => G.chance(G.seed('glömt' + day))() < .1;

  /** The state as it is with only the last days of it, and with cards for no other weeks. */
  function since(all, first) {
    const days = Object.fromEntries(Object.entries(all.days).filter(([d]) => d >= first)), weeks = new Set(Object.keys(days).map(d => S.week(d).key));
    return { ...all, days, cards: Object.fromEntries(Object.entries(all.cards).filter(([w]) => weeks.has(w))) };
  }

  /** today: the day it is to be. Gives a state such as GR_STORE keeps. */
  function make(today) {
    const all = S.fresh(), keys = [];
    all.family = WHO.map(({ id, name, animal, goal }) => ({ id, name, animal, goal }));
    all.taste = Object.fromEntries(WHO.map(m => [m.id, { ...m.taste }]));
    all.dishes = [{ ...SOUP, veg: SOUP.veg.slice() }]; all.wish = WISH.slice();
    all.calls = { barnen: ['elsa', 'nils'], jag: ['mamma'] }; all.seen = ['lek'];
    for (let n = LONGEST; n > 0; n--) {
      const day = S.plus(today, -n);
      if (n === LONGEST || !S.weekday(day)) all.cards[S.week(day).key] = G.deal(all, day);
      if (n < 3 || !forgot(day)) { eat(all, day); keys.push(day); }
    }
    const now = S.week(today).key;
    if (!all.cards[now]) all.cards[now] = G.deal(all, today);
    for (const [who, ids] of Object.entries(TODAY)) for (const id of ids) S.put(all, today, who, id);

    // So many of the days that the next thing comes with the rainbow of today: one sort more, and what a whole one gives.
    const most = G.THINGS.find(t => t.id === NEXT).at - 1, least = most + 1 - G.POINTS.sort - G.POINTS.rainbow, sum = i => G.points(since(all, keys[i]));
    let from = 0, to = keys.length - 1;
    while (from < to) { const i = Math.ceil((from + to) / 2); if (sum(i) >= least) from = i; else to = i - 1; }
    const out = since(all, keys[from]);
    // The first of them were perhaps not noted to the end.
    for (const day of keys.slice(from, from + 3)) for (const id of G.together(out, day)) {
      if (G.points(out) <= most) return out;
      const was = out.days[day], left = Object.entries(was).map(([who, list]) => [who, list.filter(x => x !== id)]).filter(([, list]) => list.length);
      if (left.length) { out.days[day] = Object.fromEntries(left); if (G.points(out) < least) out.days[day] = was; }
    }
    return out;
  }

  const api = { make, WHO, TODAY };
  if (node) module.exports = api;
  root.GR_EXAMPLE = api;
})(typeof window !== 'undefined' ? window : globalThis);
