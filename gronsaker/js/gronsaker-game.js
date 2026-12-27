/* ==========================================================================
   GRÖNSAKSLANDET: WHAT COMES OF IT

   What the days add up to: the rainbow, the clover, who has reached their
   goal, the points that bring new things to the garden, the seed packets, the
   week and its bingo card, what to propose, and the guessing game.

   Everything is worked out from what was eaten. Nothing is stored but which
   squares a week's card has, so whatever is noted or taken back, on any day,
   is counted anew everywhere.

   What the family has left out (GR_STORE.isOn) is never proposed: there may be
   an allergy behind it. Nor are the few sorts that small children are advised
   against (quiet in GR_VEG). When one of them was eaten all the same it counts
   like anything else.

   Three things are left out on purpose. Nobody is compared with anybody:
   points, card and rainbow belong to the whole family, and no card asks that
   somebody eats up to a goal or that all of them do. Nothing is lost by a day
   without vegetables: there is no row of days to break. And nothing is said of
   weight, calories or what is unhealthy.

   Pure; chance comes in as a function. Node runs it in tests/test-game.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const V = node ? require('./gronsaker-veg.js') : root.GR_VEG;
  const S = node ? require('./gronsaker-store.js') : root.GR_STORE;
  const F = node ? require('./gronsaker-facts.js') : root.GR_FACTS;

  // ── Chance that can be had again ─────────────────────────────────────────

  function seed(text) { let h = 2166136261; for (const c of String(text)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  /** Numbers from 0 to 1, the same ones for the same seed. */
  function chance(n) {
    let a = n >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const pick = (list, rnd) => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];
  function shuffled(list, rnd) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // ── A day ────────────────────────────────────────────────────────────────

  const RAINBOW = V.COLOURS.map(c => c.id);
  const colourOf = (all, id) => { const v = S.veg(all, id); return v ? v.colour : null; };
  /** The colours of some vegetables, in the rainbow's order. */
  function colours(all, ids) { const on = new Set(); for (const id of ids) on.add(colourOf(all, id)); return RAINBOW.filter(c => on.has(c)); }
  /*
    The clover has a leaf for each of the four kinds: vegetables, fruit,
    berries, nuts and seeds. Three on one day are a treklöver, all four a
    fyrklöver.
  */
  const KINDS = V.KINDS.map(k => k.id), CLOVER = 3;
  /** The kinds of some vegetables, in their order. */
  function kinds(all, ids) { const on = new Set(); for (const id of ids) { const v = S.veg(all, id); if (v) on.add(v.kind); } return KINDS.filter(k => on.has(k)); }
  const clover = leaves => (leaves.length >= CLOVER ? leaves.length : 0);
  /** May a sort be proposed to this family? */
  const offers = (all, v) => !v.quiet && S.isOn(all, v);
  /** The kinds that the game proposes for this family: those with something in them that is. */
  const played = all => KINDS.filter(k => V.VEG.some(v => v.kind === k && offers(all, v)));
  /**
   * A kind as this family has it: with pictures of what is proposed, and where
   * only nuts or only seeds are left of the two, by the name of those.
   */
  function kind(all, id) {
    const k = V.KINDS.find(x => x.id === id), on = V.VEG.filter(v => v.kind === id && offers(all, v)), groups = V.GROUPS.filter(g => g.kind === id && on.some(v => v.group === g.id));
    if (!on.length) return k;
    const name = id === 'notter' && groups.length === 1 && groups[0].name, pics = [...k.pics, ...on.slice().sort((a, b) => b.easy - a.easy).map(v => v.id)].filter((p, i, list) => on.some(v => v.id === p) && list.indexOf(p) === i);
    return { ...k, ...(name && { name, whole: name, one: name.toLowerCase() }), pics: pics.slice(0, 3) };
  }

  /** What the family has eaten between them that day: a set of ids, those that the page knows. */
  function together(all, day) {
    const set = new Set(), d = all.days[day];
    if (d) for (const m of all.family) for (const id of d[m.id] || []) if (S.veg(all, id)) set.add(id);
    return set;
  }
  const known = (all, list) => list.filter(id => S.veg(all, id));
  function day(all, key) {
    const set = together(all, key), on = colours(all, set);
    return { key, set, colours: on, rainbow: on.length === RAINBOW.length, kinds: kinds(all, set), each: all.family.map(m => { const list = known(all, S.eaten(all, key, m.id)); return { id: m.id, list, colours: colours(all, list) }; }) };
  }
  /**
   * How far each of them has come on a day: [{ id, goal, n, done }], where n is
   * how many sorts they had. Where the goals are for a week (GR_STORE.weekly) it
   * is how many different ones they had in the week of that day, all of it.
   */
  function goals(all, key) {
    const days = S.weekly(all) ? S.week(key).days : [key];
    return all.family.map(m => { const goal = S.goal(all, m), n = new Set(days.flatMap(d => known(all, S.eaten(all, d, m.id)))).size; return { id: m.id, goal, n, done: n >= goal }; });
  }

  // ── Points, and the things they bring ────────────────────────────────────

  /*
    One for every sort the family has eaten in a day, however many ate it; one
    more the first time ever; three for a whole rainbow; two for a treklöver
    and three more for a fyrklöver; five for a row on the week's card. A family
    that eats eight sorts a day has some seventy in a week.
  */
  const POINTS = { sort: 1, first: 1, rainbow: 3, clover: 2, fourth: 3, row: 5 };
  const THINGS = [
    { id: 'vattenkanna', name: 'Vattenkannan', at: 10 },
    { id: 'fjaril', name: 'Fjärilarna', at: 25 },
    { id: 'fagelskramma', name: 'Fågelskrämman', at: 50 },
    { id: 'solrosor', name: 'Solrosorna', at: 80 },
    { id: 'barbuske', name: 'Bärbusken', at: 100 },
    { id: 'bikupa', name: 'Bikupan', at: 120 },
    { id: 'appeltrad', name: 'Äppelträdet', at: 145 },
    { id: 'fagelholk', name: 'Fågelholken', at: 170 },
    { id: 'vindsnurra', name: 'Vindsnurran', at: 230 },
    { id: 'notskrika', name: 'Nötskrikan', at: 265 },
    { id: 'damm', name: 'Ankdammen', at: 300 },
    { id: 'tomte', name: 'Trädgårdstomten', at: 380 },
    { id: 'vaxthus', name: 'Växthuset', at: 470 },
    { id: 'vaderkvarn', name: 'Väderkvarnen', at: 580 },
    { id: 'ballong', name: 'Tomatballongen', at: 700 },
  ];
  function points(all) {
    let sum = 0;
    const met = new Set();
    for (const key of Object.keys(all.days).sort()) {
      const set = together(all, key);
      sum += set.size * POINTS.sort;
      if (colours(all, set).length === RAINBOW.length) sum += POINTS.rainbow;
      const leaves = clover(kinds(all, set));
      if (leaves) sum += POINTS.clover + (leaves === KINDS.length ? POINTS.fourth : 0);
      for (const id of set) if (!met.has(id)) { met.add(id); sum += POINTS.first; }
    }
    const first = firsts(all);
    for (const w of Object.keys(all.cards)) sum += card(all, w, first).rows.length * POINTS.row;
    return sum;
  }
  const things = n => THINGS.filter(t => n >= t.at);
  /** What comes next: { thing, left, part: how much of the way since the one before }; null when all of them are there. */
  function next(n) {
    const at = THINGS.findIndex(t => n < t.at);
    if (at < 0) return null;
    const from = at ? THINGS[at - 1].at : 0;
    return { thing: THINGS[at], left: THINGS[at].at - n, part: (n - from) / (THINGS[at].at - from) };
  }

  // ── The seed packets ─────────────────────────────────────────────────────

  /** How well one knows a vegetable, by the days it was eaten. */
  const LEVELS = [{ at: 1, name: 'Frö' }, { at: 4, name: 'Grodd' }, { at: 10, name: 'Planta' }, { at: 25, name: 'Skörd' }];
  const level = days => LEVELS.filter(l => days >= l.at).length;

  /**
   * Everything that was eaten, by the whole family or by one of them:
   * Map id → { days, times, first, last, who: ids of those who have had it }.
   */
  function packets(all, who = null) {
    const out = new Map();
    for (const key of Object.keys(all.days).sort()) for (const m of all.family) {
      if (who && m.id !== who) continue;
      for (const id of all.days[key][m.id] || []) {
        if (!S.veg(all, id)) continue;
        let p = out.get(id);
        if (!p) out.set(id, p = { days: 0, times: 0, first: key, last: '', who: new Set() });
        if (p.last !== key) p.days++;
        p.last = key; p.times++; p.who.add(m.id);
      }
    }
    return out;
  }
  /** The day when each of them had each vegetable for the first time: { memberId: Map id → day }. */
  function firsts(all) {
    const out = {};
    for (const m of all.family) out[m.id] = new Map();
    for (const key of Object.keys(all.days).sort()) for (const m of all.family) for (const id of all.days[key][m.id] || []) if (!out[m.id].has(id)) out[m.id].set(id, key);
    return out;
  }

  // ── What to put first, and what to propose ───────────────────────────────

  const USUAL = ['gurka', 'tomat', 'morot', 'majs', 'apple', 'banan', 'broccoli', 'blabar', 'rodpaprika', 'isbergssallad', 'arter', 'clementin', 'avokado', 'vindruvor', 'gullok', 'paron',
    'gronsallad', 'blomkal', 'vitkal', 'sotpotatis', 'spenat', 'rodlok', 'jordgubbar', 'hallon', 'apelsin'];
  /** An order that never changes: those above first, then as they stand in the list, one's own last. */
  const rank = (all, id) => { const i = USUAL.indexOf(id); return i >= 0 ? i : V.BY[id] ? USUAL.length + V.BY[id].at : USUAL.length + V.VEG.length + all.own.findIndex(o => o.id === id); };
  /**
   * What this family eats most, of late more than long ago, the most first.
   * The day itself is left out. Of two that were eaten on as many days the one
   * comes first that more of them had.
   */
  function ranked(all, key) {
    const score = new Map(), heads = new Map(), now = S.dateOf(key);
    for (const d of Object.keys(all.days)) {
      if (d >= key) continue;
      const age = Math.round((now - S.dateOf(d)) / 86400000);
      if (age > 90) continue;
      for (const id of together(all, d)) { score.set(id, (score.get(id) || 0) + Math.exp(-age / 24)); heads.set(id, (heads.get(id) || 0) + all.family.filter(m => S.has(all, d, m.id, id)).length); }
    }
    const own = [...score].filter(([, s]) => s > 0.15).sort((a, b) => b[1] - a[1] || heads.get(b[0]) - heads.get(a[0]) || rank(all, a[0]) - rank(all, b[0])).map(([id]) => id);
    return [...new Set([...own, ...USUAL])].filter(id => offers(all, S.veg(all, id)));
  }
  /**
   * The ones to put first. They stand in an order of their own and not in that
   * of who won, so that from one day to the next most of them are where they
   * were; and since the day itself is left out none moves while one is noting.
   */
  const usual = (all, key, n = 8) => ranked(all, key).slice(0, n).sort((a, b) => rank(all, a) - rank(all, b));

  const monthOf = key => Number(key.slice(5, 7));
  /** Is Swedish grown to be had that month, fresh or from the store? */
  const inSeason = (id, month) => { const s = F.SEASON[id]; return !!s && (s[0].includes(month) || s[1].includes(month)); };
  const harvested = (id, month) => { const s = F.SEASON[id]; return !!s && s[0].includes(month); };

  /** A colour that is missing in the day's rainbow, with three that would fill it; null when there is nothing to say. */
  function hint(all, key) {
    const d = day(all, key);
    if (!d.set.size || d.rainbow) return null;
    const month = monthOf(key), mine = ranked(all, key).slice(0, 40), rnd = chance(seed('tips' + key));
    const missing = RAINBOW.filter(c => !d.colours.includes(c));
    const colour = missing[Math.floor(rnd() * missing.length)];
    const score = v => v.easy * 2 + (mine.includes(v.id) ? 2 : 0) + (inSeason(v.id, month) ? 2 : 0) + rnd() * 2;
    const list = V.VEG.filter(v => v.colour === colour && v.easy > 1 && offers(all, v)).map(v => [score(v), v]).sort((a, b) => b[0] - a[0]).map(([, v]) => v);
    // Two of a kind and one of another, where there is one.
    const [one, two] = list, other = list.slice(2).find(v => two && (one.kind !== two.kind || v.kind !== one.kind)) || list[2];
    return { colour, ideas: [one, two, other].filter(Boolean).map(v => v.id) };
  }

  /** What is on the wheel: what nobody has had for a fortnight, the never tried and what is in season most likely. At least half of it is vegetables. */
  function wheel(all, key, rnd, n = 10) {
    const month = monthOf(key), had = packets(all), since = S.plus(key, -14), known = V.VEG.filter(v => offers(all, v));
    const pool = known.filter(v => { const p = had.get(v.id); return v.easy > 1 || inSeason(v.id, month) ? !(p && p.last > since) : false; });
    const from = pool.length >= n ? pool : known;
    const list = from.map(v => [Math.pow(rnd(), 1 / ((had.has(v.id) ? 1 : 2.2) * (inSeason(v.id, month) ? 1.8 : 1) * v.easy)), v]).sort((a, b) => b[0] - a[0]).map(([, v]) => v);
    const green = list.filter(v => v.kind === KINDS[0]).slice(0, Math.ceil(n / 2)), rest = list.filter(v => !green.includes(v)).slice(0, n - green.length);
    return shuffled([...green, ...rest], rnd).map(v => v.id);
  }

  // ── The week, the month and the year ─────────────────────────────────────

  /** What some days in a row have given, by their keys. earlier: the days that they are held against. */
  function span(all, keys, earlier) {
    const days = keys.map(d => day(all, d)), set = new Set(days.flatMap(d => [...d.set])), had = packets(all);
    const first = firsts(all), before = new Set(earlier.flatMap(d => [...together(all, d)]));
    return {
      days, set, colours: colours(all, set), before: before.size,
      fresh: [...set].filter(id => had.get(id).first >= keys[0]),
      rainbows: days.filter(d => d.rainbow).length,
      kinds: KINDS.map(k => [k, [...set].filter(id => S.veg(all, id).kind === k).length]), clovers: days.map(d => clover(d.kinds)).filter(Boolean),
      each: all.family.map((m, i) => {
        const lists = days.map(d => d.each[i].list), mine = new Set(lists.flat()), best = days.reduce((a, d) => (d.each[i].list.length > a.each[i].list.length ? d : a));
        // often: what they had on most of its days, if on more than one. fresh: what they had for the first time ever.
        const on = id => lists.filter(l => l.includes(id)).length, often = [...mine].reduce((a, id) => (on(id) > (a ? on(a) : 1) ? id : a), null);
        return { id: m.id, set: mine, colours: colours(all, mine), best: best.each[i].list.length ? { key: best.key, n: best.each[i].list.length } : null, often, fresh: [...mine].filter(id => first[m.id].get(id) >= keys[0]) };
      }),
    };
  }
  function week(all, key) { const w = S.week(key); return { ...w, ...span(all, w.days, S.week(S.plus(w.days[0], -7)).days) }; }
  /** What there was on most of some days: [[id, on how many of them]], the most first. */
  function oftest(all, days) {
    const on = new Map();
    for (const d of days) for (const id of d.set) on.set(id, (on.get(id) || 0) + 1);
    return [...on].sort((a, b) => b[1] - a[1] || rank(all, a[0]) - rank(all, b[0]));
  }
  /** A month, held against the one before it. */
  function month(all, key) {
    const m = S.month(key), s = span(all, m.days, S.month(S.plus(m.days[0], -1)).days);
    return { ...m, ...s, oftest: oftest(all, s.days) };
  }
  /** A year: its twelve months, each { key, days: [[day, how many sorts]], set }, and what all of it has given. */
  function year(all, n) {
    const months = Array.from({ length: 12 }, (_, i) => S.month(`${n}-${String(i + 1).padStart(2, '0')}-01`)), before = Object.keys(all.days).filter(d => d.startsWith(`${n - 1}-`)), keys = Object.keys(all.days).filter(d => d.startsWith(`${n}-`)).sort();
    const s = keys.length ? span(all, keys, before) : span({ ...all, days: {} }, [`${n}-01-01`], []), by = new Map(s.days.map(d => [d.key, d]));
    return { ...s, year: n, oftest: oftest(all, s.days), months: months.map(m => ({ ...m, days: m.days.map(d => [d, by.has(d) ? by.get(d).set.size : 0]), set: new Set(m.days.flatMap(d => (by.has(d) ? [...by.get(d).set] : []))) })) };
  }

  // ── The week's bingo card ────────────────────────────────────────────────

  const ofGroup = g => (id, all) => { const v = S.veg(all, id); return !!v && v.group === g; };
  const ofColour = c => (id, all) => colourOf(all, id) === c;
  const ofKind = k => (id, all) => { const v = S.veg(all, id); return !!v && v.kind === k; };
  /*
    What a square may ask for besides a vegetable by its name. hard: 0 comes by
    itself, 3 takes some doing. kin: only one of a kin on a card. kind: it is
    about one of the kinds alone. of, n: so many sorts of what of() says, and
    halves: of nuts or seeds, to whoever has both. leaves: of so many kinds.
    test gets the week ({ all, set, days, first() }) and gives what fulfils it,
    or null. What a family cannot have, for something is left out, it is not
    dealt (can). old: is dealt no longer, for it speaks of goals: whether one
    child or all of them eat so many is nobody else's business, and a goal that
    is raised must not take a row from a week that is over. It counts on cards
    that have it.
  */
  const some = (w, ok, n = 1) => { const hit = [...w.set].filter(id => ok(id, w.all)); return hit.length >= n ? hit.slice(0, Math.max(n, 3)) : null; };
  const aDay = (w, ok) => { const d = w.days.find(ok); return d ? [d.key] : null; };
  const TASKS = {
    __proto__: null,
    rod: { text: 'Något rött', hard: 0, kin: 'rod', of: ofColour('rod') },
    gul: { text: 'Något gult eller orange', hard: 0, kin: 'gul', of: ofColour('gul') },
    under: { text: 'Växer under jorden', hard: 0, kin: 'rot', of: (id, all) => ofGroup('rot')(id, all) || id === 'jordnotter' },
    blad: { text: 'Sallad eller andra blad', hard: 0, kin: 'blad', of: ofGroup('blad') },
    frukt: { text: 'En frukt', hard: 0, kin: 'frukt', kind: 'frukt', of: ofKind('frukt') },
    alla: { text: 'Två äter samma sort', hard: 0, kin: 'alla', people: 2, test: w => aDay(w, d => [...d.set].some(id => d.each.filter(e => e.list.includes(id)).length > 1)) },
    vit: { text: 'Något vitt eller brunt', hard: 1, kin: 'vit', of: ofColour('vit') },
    lila: { text: 'Något blått eller lila', hard: 1, kin: 'lila', of: ofColour('lila') },
    kal: { text: 'En sorts kål', hard: 1, kin: 'kal', of: ofGroup('kal') },
    balja: { text: 'Ärter, bönor eller linser', hard: 1, kin: 'balja', of: ofGroup('balja') },
    lok: { text: 'Två sorters lök', hard: 1, kin: 'lok', of: ofGroup('lok'), n: 2 },
    frukttva: { text: 'Två sorters frukt', hard: 1, kin: 'frukt', kind: 'frukt', of: ofKind('frukt'), n: 2 },
    citrus: { text: 'En citrusfrukt', hard: 1, kin: 'citrus', kind: 'frukt', of: ofGroup('citrus') },
    bar: { text: 'En sorts bär', hard: 1, kin: 'bar', kind: 'bar', of: ofKind('bar') },
    not: { text: 'Nötter eller frön', hard: 1, kin: 'not', kind: 'notter', of: ofKind('notter'), halves: true },
    mal: { text: 'Någon når sitt mål', hard: 1, kin: 'mal', old: true, test: w => aDay(w, d => goals(w.all, d.key).some(g => g.done)) },
    farger: { text: 'Fyra färger samma dag', hard: 1, kin: 'regnbage', test: w => aDay(w, d => d.colours.length >= 4) },
    sju: { text: 'Sju sorter samma dag', hard: 1, kin: 'antal', test: w => aDay(w, d => d.set.size >= 7) },
    gront: { text: 'Tre gröna samma dag', hard: 1, kin: 'gron', test: w => aDay(w, d => [...d.set].filter(id => colourOf(w.all, id) === 'gron').length >= 3) },
    sasong: { text: 'Något svenskt i säsong', hard: 1, kin: 'sasong', test: w => { const hit = new Set(); for (const d of w.days) for (const id of d.set) if (inSeason(id, monthOf(d.key))) hit.add(id); return hit.size ? [...hit].slice(0, 3) : null; } },
    kaltva: { text: 'Två sorters kål', hard: 2, kin: 'kal', of: ofGroup('kal'), n: 2 },
    baljatva: { text: 'Två sorters baljväxter', hard: 2, kin: 'balja', of: ofGroup('balja'), n: 2 },
    svamp: { text: 'Svamp', hard: 2, kin: 'svamp', of: id => id === 'champinjoner' || id === 'kantareller' },
    frukttre: { text: 'Tre sorters frukt', hard: 2, kin: 'frukt', kind: 'frukt', of: ofKind('frukt'), n: 3 },
    bartva: { text: 'Två sorters bär', hard: 2, kin: 'bar', kind: 'bar', of: ofKind('bar'), n: 2 },
    skogsbar: { text: 'Bär från skogen', hard: 2, kin: 'bar', kind: 'bar', of: ofGroup('skogsbar') },
    nottva: { text: 'Två sorters nötter', hard: 2, kin: 'not', kind: 'notter', of: ofGroup('notter'), n: 2 },
    fron: { text: 'En sorts frön', hard: 2, kin: 'fron', kind: 'notter', of: ofGroup('fron') },
    klover: { text: 'En treklöver', hard: 2, kin: 'klover', leaves: CLOVER, test: w => aDay(w, d => d.kinds.length >= CLOVER) },
    ny: { text: 'En ny smak för någon', hard: 2, kin: 'ny', since: 14, test: w => { for (const d of w.days) for (const e of d.each) for (const id of e.list) if (w.first()[e.id].get(id) === d.key) return [id]; return null; } },
    femtre: { text: 'Fem sorter tre dagar', hard: 2, kin: 'dagar', test: w => { const hit = w.days.filter(d => d.set.size >= 5); return hit.length >= 3 ? hit.slice(0, 3).map(d => d.key) : null; } },
    femfem: { text: 'Fem sorter fem dagar', hard: 3, kin: 'dagar', test: w => { const hit = w.days.filter(d => d.set.size >= 5); return hit.length >= 5 ? hit.slice(0, 5).map(d => d.key) : null; } },
    regnbage: { text: 'Hela regnbågen på en dag', hard: 3, kin: 'regnbage', test: w => aDay(w, d => d.rainbow) },
    malalla: { text: 'Alla når målet samma dag', hard: 3, kin: 'mal', old: true, test: w => aDay(w, d => d.each.length > 0 && goals(w.all, d.key).every(g => g.done)) },
    tio: { text: 'Tio sorter samma dag', hard: 3, kin: 'antal', test: w => aDay(w, d => d.set.size >= 10) },
    kaltre: { text: 'Tre sorters kål', hard: 3, kin: 'kal', of: ofGroup('kal'), n: 3 },
    bartre: { text: 'Tre sorters bär', hard: 3, kin: 'bar', kind: 'bar', of: ofKind('bar'), n: 3 },
    frontva: { text: 'Två sorters frön', hard: 3, kin: 'fron', kind: 'notter', of: ofGroup('fron'), n: 2 },
    fyrklover: { text: 'En fyrklöver', hard: 3, kin: 'klover', leaves: KINDS.length, test: w => aDay(w, d => d.kinds.length === KINDS.length) },
  };
  // A square 'b:k' asks for something that begins with K: a letter with enough to choose among in every shop.
  const initial = v => v.name[0].toLowerCase();
  const letters = all => { const on = V.VEG.filter(v => offers(all, v)); return [...new Set(on.map(initial))].filter(l => { const list = on.filter(v => initial(v) === l); return list.length >= 4 && list.filter(v => v.easy === 3).length > 1; }).sort(); };
  const SIDE = 4;
  // Which hardness lies where: every row, column and diagonal has one of each, so that no row is the easy one.
  const SQUARE = [0, 1, 2, 3, 2, 3, 0, 1, 3, 2, 1, 0, 1, 0, 3, 2];
  const LINES = (() => {
    const n = [0, 1, 2, 3], out = [];
    for (const r of n) out.push(n.map(c => r * SIDE + c));
    for (const c of n) out.push(n.map(r => r * SIDE + c));
    out.push(n.map(i => i * SIDE + i), n.map(i => i * SIDE + SIDE - 1 - i));
    return out;
  })();

  /** Can a square be filled with what this family has in its game? One that this version does not know is left alone. */
  function can(all, k) {
    const [type, id] = k.split(':'), t = type === 't' ? TASKS[id] : null;
    if (type === 'v' && V.BY[id]) return S.isOn(all, V.BY[id]);
    if (type !== 'b' && !t) return true;
    if (t && (t.old || t.leaves > played(all).length)) return false;
    if (t && !t.of) return true;
    const list = would(all, k);
    return list.length >= (t && t.n || 1) && (!t || !t.halves || V.GROUPS.every(g => g.kind !== t.kind || list.some(v => V.BY[v].group === g.id)));
  }
  /** What may lie in a square of some hardness for this family in this week: tasks and vegetables, each as its key. */
  function choices(all, key, hard) {
    const month = monthOf(key), mine = ranked(all, key).slice(0, 14), used = Object.keys(all.days).filter(d => d < key).length;
    const tasks = Object.entries(TASKS).filter(([id, t]) => t.hard === hard && can(all, 't:' + id) && (!t.people || all.family.length >= t.people) && (!t.since || used >= t.since)).map(([id]) => 't:' + id);
    if (hard === 1) tasks.push(...letters(all).map(l => 'b:' + l));
    const veg = V.VEG.filter(v => {
      if (!offers(all, v)) return false;
      if (hard === 0) return mine.slice(0, 10).includes(v.id);
      if (mine.slice(0, 10).includes(v.id)) return false;
      if (hard === 1) return v.easy === 3;
      if (hard === 2) return v.easy === 2 && v.id !== 'kantareller' || v.easy === 3 && !mine.includes(v.id) && inSeason(v.id, month);
      return v.easy === 1 && inSeason(v.id, month) || v.easy === 2 && !mine.includes(v.id);
    }).map(v => 'v:' + v.id);
    return { tasks, veg };
  }
  /** What two squares of one card may not share. A task that this version does not know is a kin of its own. */
  const kinOf = k => (k.startsWith('t:') ? (TASKS[k.slice(2)] || { kin: k }).kin : k.startsWith('b:') ? 'bokstav' : k);
  /** Is a square about fruit, berries or nuts and nothing else? */
  const sweet = k => { const [type, id] = k.split(':'), { kind } = (type === 'v' ? V.BY[id] : TASKS[id]) || {}; return !!kind && kind !== KINDS[0]; };

  /**
   * A new card for a week: sixteen keys, no more than half of them about something else than vegetables. Chance follows
   * the week and the names: two phones of a family that have the same notes deal the same card, whichever ids theirs are.
   */
  function deal(all, key) {
    const w = S.week(key), rnd = chance(seed(w.key + (all.family.map(m => m.name.toLowerCase()).sort()[0] || ''))), kins = new Set(), hands = [];
    const take = (list, n, out) => { for (const k of shuffled(list, rnd)) { if (out.length >= n) break; if (kins.has(kinOf(k)) || sweet(k) && out.filter(sweet).length >= SIDE / 2) continue; kins.add(kinOf(k)); out.push(k); } return out; };
    // The hardest first: of a kin it is the easy one that can be spared.
    for (const hard of [3, 2, 1, 0]) { const c = choices(all, w.days[0], hard), out = take(c.tasks, 2, []); take(c.veg, SIDE, out); take(c.tasks, SIDE, out); hands[hard] = shuffled(out, rnd); }
    return SQUARE.map(hard => hands[hard].shift() || 'v:morot');
  }
  /** Another square in place of one that will not do: an allergy, or nothing one can buy. */
  function swap(all, weekKey, at, rnd) {
    const old = all.cards[weekKey], hard = SQUARE[at], w = weekDays(weekKey), c = choices(all, w[0], hard);
    const rest = old.filter((_, i) => i !== at).map(kinOf);
    const list = [...c.tasks, ...c.veg].filter(k => k !== old[at] && !rest.includes(kinOf(k)));
    if (!list.length) return false;
    all.cards[weekKey] = old.map((k, i) => (i === at ? pick(list, rnd) : k));
    return true;
  }
  /**
   * Other squares in place of those that can no longer be filled, for something
   * has been left out of the game; those that are full stay. Chance follows the
   * week and the square, so that all phones of a family get the same ones.
   */
  function mend(all, weekKey) {
    return card(all, weekKey).cells.map((c, i) => !c.by && !can(all, c.key) && swap(all, weekKey, i, chance(seed(weekKey + i + c.key)))).filter(Boolean).length;
  }
  const weekDays = weekKey => { const [y, w] = weekKey.split('-W').map(Number); return S.week(S.plus(S.monday(`${y}-01-04`), (w - 1) * 7)).days; };

  /** The text of a square: what it asks for. A later version of the page may have dealt something that this one does not know. */
  function asks(all, k) {
    const [kind, id] = k.split(':'), known = kind === 'v' ? S.veg(all, id) : TASKS[id];
    if (kind === 'b') return `Börjar på ${id.toUpperCase()}`;
    return known ? known.name || known.text : 'Något nytt';
  }
  /** Which vegetables to name as ideas for a square; none where it is not about one. */
  function would(all, k) {
    const [kind, id] = k.split(':');
    if (kind === 'v') return [id];
    const ok = kind === 'b' ? v => initial(v) === id : TASKS[id] && TASKS[id].of ? v => TASKS[id].of(v.id, all) : () => false;
    return V.VEG.filter(v => ok(v) && offers(all, v)).map(v => v.id);
  }
  /**
   * A week's card as it stands: { cells: [{ key, text, by }], rows: indexes of
   * the lines that are full, full }; empty if none was dealt. first: what
   * firsts() gave, for whoever asks for many cards.
   */
  function card(all, weekKey, first = null) {
    const keys = all.cards[weekKey];
    if (!keys) return { cells: [], rows: [], full: false };
    const days = weekDays(weekKey).map(d => day(all, d)), w = { all, days, set: new Set(days.flatMap(d => [...d.set])), first: () => first || (first = firsts(all)) };
    const cells = keys.map(key => {
      const [kind, id] = key.split(':'), t = TASKS[id];
      const by = kind === 'v' ? (w.set.has(id) ? [id] : null) : kind === 'b' ? some(w, x => initial(S.veg(all, x)) === id) : !t ? null : t.test ? t.test(w) : some(w, t.of, t.n || 1);
      return { key, text: asks(all, key), by };
    });
    const rows = LINES.map((l, i) => (l.every(at => cells[at].by) ? i : -1)).filter(i => i >= 0);
    return { cells, rows, full: cells.every(c => c.by) };
  }

  // ── What a press has brought about ───────────────────────────────────────

  /** How things stand on a day, to be held against how they stood before a press. */
  function stands(all, key) {
    const d = day(all, key), c = card(all, S.week(key).key), n = points(all);
    return { day: key, sorts: d.set.size, colours: d.colours, rainbow: d.rainbow, clover: clover(d.kinds), done: goals(all, key).filter(g => g.done).map(g => g.id), rows: c.rows, squares: c.cells.map((x, i) => (x.by ? i : -1)).filter(i => i >= 0), full: c.full, points: n, things: things(n).map(t => t.id) };
  }
  /**
   * What is worth a word, the greatest first: a new thing in the garden, a full
   * card, a row, the whole rainbow, a fyrklöver, somebody's goal, a treklöver, a
   * square, a new colour. Nothing for what was taken back.
   */
  function news(was, is) {
    const out = [], added = (a, b) => b.filter(x => !a.includes(x));
    if (was.day !== is.day) return out;
    for (const id of added(was.things, is.things)) out.push({ kind: 'thing', id });
    if (is.full && !was.full) out.push({ kind: 'card' });
    else for (const id of added(was.rows, is.rows)) out.push({ kind: 'row', id });
    if (is.rainbow && !was.rainbow) out.push({ kind: 'rainbow' });
    const leaves = is.clover > was.clover ? { kind: 'clover', id: is.clover } : null;
    if (leaves && leaves.id === KINDS.length) out.push(leaves);
    for (const id of added(was.done, is.done)) out.push({ kind: 'goal', id });
    if (leaves && leaves.id < KINDS.length) out.push(leaves);
    for (const id of added(was.squares, is.squares)) out.push({ kind: 'square', id });
    if (!is.rainbow) for (const id of added(was.colours, is.colours)) out.push({ kind: 'colour', id });
    return out;
  }

  // ── Guess what it is ─────────────────────────────────────────────────────

  /** Some questions: { id, options: four ids }. The others are of its kin, so that one has to look. */
  function quiz(all, rnd, n = 6) {
    const known = V.VEG.filter(v => offers(all, v));
    return shuffled(known.filter(v => v.easy > 1 || rnd() < 0.4), rnd).slice(0, n).map(v => {
      const near = known.filter(o => o.id !== v.id), alike = shuffled(near.filter(o => o.colour === v.colour), rnd), kin = shuffled(near.filter(o => o.group === v.group && o.colour !== v.colour), rnd), rest = shuffled(near, rnd);
      const others = [...new Set([...alike.slice(0, 2), ...kin.slice(0, 1), ...alike, ...rest])].slice(0, 3).map(o => o.id);
      return { id: v.id, options: shuffled([v.id, ...others], rnd) };
    });
  }

  const api = {
    RAINBOW, KINDS, CLOVER, POINTS, THINGS, LEVELS, TASKS, LINES, SQUARE, USUAL,
    seed, chance, pick, shuffled, colourOf, colours, kinds, clover, offers, played, kind, together, day, goals, points, things, next, level, packets, firsts,
    ranked, usual, inSeason, harvested, hint, wheel, span, week, month, year, weekDays, letters, can, deal, swap, mend, asks, would, card, stands, news, quiz,
  };
  if (node) module.exports = api;
  root.GR_GAME = api;
})(typeof window !== 'undefined' ? window : globalThis);
