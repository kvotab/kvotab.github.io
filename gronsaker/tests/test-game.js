/*
  What the days add up to: rainbow, clover, goals, points and things, packets,
  the week and its card, what is proposed and what never is, the guessing game.
  Run: node gronsaker/tests/test-game.js
*/
'use strict';
const assert = require('node:assert');
const S = require('../js/gronsaker-store.js');
const V = require('../js/gronsaker-veg.js');
const G = require('../js/gronsaker-game.js');
const F = require('../js/gronsaker-facts.js');
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

const DAY = '2026-12-25', LETTERS = 'abcghklmprsv';
const family = (n = 3) => { const a = S.fresh(); a.family = [{ id: 'ma', name: 'Mamma', animal: 'rav', goal: 5 }, { id: 'pa', name: 'Pappa', animal: 'bjorn', goal: 5 }, { id: 'el', name: 'Elsa', animal: 'kanin', goal: 3 }].slice(0, n); return a; };
/** The same garden on another phone: other ids, and what was noted last lies first. */
const twin = a => ({ ...a, family: a.family.map(m => ({ ...m, id: 'z' + m.id })), days: Object.fromEntries(Object.entries(a.days).reverse().map(([d, x]) => [d, Object.fromEntries(Object.entries(x).reverse().map(([m, list]) => ['z' + m, list.slice().reverse()]))])) });
const eat = (a, day, who, ids) => { for (const w of who.split(' ')) for (const id of ids.split(' ')) S.put(a, day, w, id); return a; };

// ── A day ───────────────────────────────────────────────────────────────────
{
  const a = family();
  same('an empty day', [G.day(a, DAY).set.size, G.day(a, DAY).colours, G.goals(a, DAY).map(g => g.done)], [0, [], [false, false, false]]);
  eat(a, DAY, 'ma el', 'gurka tomat'); eat(a, DAY, 'el', 'majs'); eat(a, DAY, 'pa', 'rodlok sort9');
  let d = G.day(a, DAY);
  same('what all of them had between them, and a sort that is not known here does not count', [...d.set].sort(), ['gurka', 'majs', 'rodlok', 'tomat']);
  same('its colours in the rainbow\'s order', d.colours, ['rod', 'gul', 'gron', 'lila']);
  same('each for themselves', d.each.map(e => [e.id, e.list.length]), [['ma', 2], ['pa', 1], ['el', 3]]);
  same('and by their own goal', G.goals(a, DAY), [{ id: 'ma', goal: 5, n: 2, done: false }, { id: 'pa', goal: 5, n: 1, done: false }, { id: 'el', goal: 3, n: 3, done: true }]);
  ok('four of five is no rainbow', !d.rainbow);
  eat(a, DAY, 'pa', 'vitlok');
  ok('five is', G.day(a, DAY).rainbow);
  a.own = [{ id: 'eg1', name: 'Tång', colour: 'lila', kind: 'gront' }, { id: 'eg2', name: 'Rambutan', colour: 'rod', kind: 'frukt' }]; eat(a, DAY, 'ma', 'eg1');
  same('one\'s own counts, with its colour', [G.day(a, DAY).set.has('eg1'), G.colourOf(a, 'eg1'), G.colourOf(a, 'sort9')], [true, 'lila', null]);
  same('and with its kind', [G.day(a, DAY).kinds, G.day(eat(a, DAY, 'ma', 'eg2'), DAY).kinds], [['gront'], ['gront', 'frukt']]);
}
{
  const a = family();
  eat(a, DAY, 'pa', 'mandel'); eat(a, DAY, 'el', 'gurka tomat');
  same('kinds in their order, whoever ate them', G.day(a, DAY).kinds, ['gront', 'notter']);
  same('two kinds are no clover', G.clover(G.day(a, DAY).kinds), 0);
  same('three are a treklöver, four a fyrklöver', [G.clover(G.day(eat(a, DAY, 'ma', 'banan'), DAY).kinds), G.clover(G.day(eat(a, DAY, 'ma', 'hallon'), DAY).kinds)], [3, 4]);
  same('seeds are of the same kind as nuts', G.day(eat(family(), DAY, 'ma', 'linfron valnotter'), DAY).kinds, ['notter']);
}

// ── A goal for the week ─────────────────────────────────────────────────────
{
  const a = family(), of = day => G.goals(a, day).map(g => [g.n, g.goal, g.done]), none = [0, 15, false];
  a.per = 'week'; a.family[2].week = 3;
  eat(a, '2026-12-20', 'el', 'majs'); eat(a, '2026-12-21', 'el', 'gurka tomat sort9'); eat(a, '2026-12-23', 'el', 'gurka');
  same('different sorts, however many days one had them, and none that is not known here', of(DAY), [none, none, [2, 3, false]]);
  same('the same on all of its days, from Monday to Sunday', S.week(DAY).days.map(d => of(d)[2]), Array(7).fill([2, 3, false]));
  same('the Sunday before is of another week, and so is the Monday after', [of('2026-12-20')[2], of('2026-12-28')[2]], [[1, 3, false], [0, 3, false]]);
  eat(a, '2026-12-27', 'el', 'morot');
  same('one more on any of its days, and it is reached on all of them', S.week(DAY).days.map(d => of(d)[2]), Array(7).fill([3, 3, true]));
  same('what one has had is not the others\'', of(DAY).slice(0, 2), [none, none]);
  same('a bed still has what was eaten that day', G.day(a, '2026-12-23').each[2].list, ['gurka']);
  delete a.per;
  same('and by the day it is the day\'s goal again', ['2026-12-21', '2026-12-23'].map(d => of(d)[2]), [[2, 3, false], [1, 3, false]]);
}

// ── Points and things ───────────────────────────────────────────────────────
{
  const a = family();
  same('nothing gives nothing', [G.points(a), G.things(0), G.next(0).thing.id, G.next(0).left, G.next(0).part], [0, [], 'vattenkanna', 10, 0]);
  eat(a, '2026-12-01', 'ma', 'gurka');
  same('a sort, and the first time ever', G.points(a), 2);
  eat(a, '2026-12-01', 'pa el', 'gurka');
  same('however many ate it', G.points(a), 2);
  eat(a, '2026-12-02', 'ma', 'gurka');
  same('the next day a point again, but no longer new', G.points(a), 3);
  eat(a, '2026-11-30', 'ma', 'gurka');
  same('noted afterwards for a day before: counted anew', G.points(a), 4);
  eat(a, '2026-12-03', 'el', 'tomat gulpaprika gurka rodlok vitlok');
  same('a whole rainbow', G.points(a), 4 + 5 + 4 + 3);
  S.put(a, '2026-12-03', 'el', 'vitlok', false);
  same('taken back is taken back', G.points(a), 4 + 4 + 3);
  const b = family(); eat(b, '2026-12-03', 'el', 'tomat apple'); eat(b, '2026-12-03', 'ma', 'jordgubbar');
  same('a treklöver', G.points(b), 3 + 3 + 2);
  eat(b, '2026-12-03', 'pa', 'mandel');
  same('a fyrklöver gives three more', G.points(b), 4 + 4 + 2 + 3);
  eat(b, '2026-12-04', 'pa', 'mandel tomat apple jordgubbar');
  same('and the next day the same again, with nothing new', G.points(b), 13 + 4 + 5);
  a.cards['2026-W49'] = ['v:gurka', 'v:tomat', 'v:rodlok', 'v:gulpaprika', ...Array(12).fill('v:svartrot')];
  same('a row on the week\'s card', [G.card(a, '2026-W49').rows, G.points(a)], [[0], 11 + 5]);
  let last = 0;
  for (const t of G.THINGS) { ok('things come one after another, further and further apart', t.at > last); last = t.at; }
  same('the first and the last', [G.things(9).length, G.things(10).map(t => t.id), G.things(1e6).length, G.next(1e6)], [0, ['vattenkanna'], G.THINGS.length, null]);
  const n = G.next(15); same('how far it is to the next', [n.thing.id, n.left, Math.round(n.part * 100)], ['fjaril', 10, 33]);
}

// ── Packets ─────────────────────────────────────────────────────────────────
{
  const a = family();
  eat(a, '2026-12-02', 'ma el', 'gurka'); eat(a, '2026-12-01', 'el', 'gurka majs'); eat(a, '2026-12-05', 'pa', 'gurka sort9');
  const p = G.packets(a);
  same('days, helpings, first and last, and who', [p.get('gurka').days, p.get('gurka').times, p.get('gurka').first, p.get('gurka').last, [...p.get('gurka').who].sort()], [3, 4, '2026-12-01', '2026-12-05', ['el', 'ma', 'pa']]);
  same('of one alone', [G.packets(a, 'el').get('gurka').days, G.packets(a, 'ma').has('majs'), p.has('sort9')], [2, false, false]);
  same('levels', [0, 1, 3, 4, 9, 10, 24, 25, 400].map(G.level), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  const f = G.firsts(a);
  same('when each had something for the first time', [f.pa.get('gurka'), f.el.get('gurka'), f.el.get('majs'), f.ma.get('majs')], ['2026-12-05', '2026-12-01', '2026-12-01', undefined]);
}

// ── What comes first, and what is proposed ──────────────────────────────────
{
  const a = family();
  same('to begin with what most people eat', G.usual(a, DAY), G.USUAL.slice(0, 8));
  for (let i = 1; i <= 10; i++) eat(a, S.plus(DAY, -i), 'ma', 'svartrot');
  for (let i = 60; i <= 70; i++) eat(a, S.plus(DAY, -i), 'ma', 'majrova');
  for (let i = 200; i <= 240; i++) eat(a, S.plus(DAY, -i), 'ma', 'ramslok');
  const u = G.usual(a, DAY);
  same('then what the family eats, of late more than before', G.ranked(a, DAY).slice(0, 2), ['svartrot', 'majrova']);
  same('eight of them, and not what was eaten half a year ago', [u.length, u.includes('svartrot'), u.includes('majrova'), u.includes('ramslok')], [8, true, true, false]);
  same('they stand in an order of their own, so that they stay where they are', u, [...G.USUAL.slice(0, 6), 'svartrot', 'majrova'].sort((x, y) => (G.USUAL.indexOf(x) + 1 || 99 + V.BY[x].at) - (G.USUAL.indexOf(y) + 1 || 99 + V.BY[y].at)));
  const before = G.usual(a, DAY); eat(a, DAY, 'ma pa el', 'kronartskocka mangold');
  same('nothing changes places while one is noting', G.usual(a, DAY), before);
  same('never one that is not there twice', new Set(G.usual(a, DAY, 40)).size, G.usual(a, DAY, 40).length);
  const c = family(); eat(c, '2026-12-24', 'ma', 'linser mangold'); eat(c, '2026-12-24', 'pa el', 'mangold');
  same('of two eaten on as many days the one comes first that more of them had', G.ranked(c, DAY).slice(0, 2), ['mangold', 'linser']);
  c.off = ['mangold'];
  same('what has been left out does not lie in front', [G.ranked(c, DAY)[0], G.ranked(c, DAY).includes('mangold')], ['linser', false]);
  c.off = []; for (let i = 1; i < 9; i++) eat(c, S.plus(DAY, -i), 'ma pa el', 'paranotter');
  same('nor what small children are advised against, however often it was eaten', G.ranked(c, DAY).includes('paranotter'), false);
  c.off = ['frukt', 'bar', 'gnotter', 'gfron'];
  same('nor does a whole kind', G.usual(c, DAY, 20).filter(id => V.BY[id].kind !== 'gront'), []);
  same('nor one that is unknown', G.usual(eat(family(), '2026-12-24', 'ma', 'sort9'), DAY).includes('sort9'), false);
}
{
  const a = family();
  same('no hint before anything is eaten', G.hint(a, DAY), null);
  eat(a, DAY, 'ma', 'tomat gurka majs');
  const h = G.hint(a, DAY);
  ok('a colour that is missing, with three of it', ['lila', 'vit'].includes(h.colour) && h.ideas.length === 3 && h.ideas.every(id => V.BY[id].colour === h.colour));
  same('the same one all day', G.hint(a, DAY), h);
  eat(a, DAY, 'pa', 'rodlok vitlok');
  same('and none when the rainbow is whole', G.hint(a, DAY), null);
}
{
  const a = family();
  for (let i = 1; i < 10; i++) eat(a, S.plus(DAY, -i), 'ma', 'gurka tomat morot');
  const seen = new Set();
  for (let n = 0; n < 300; n++) { const w = G.wheel(a, DAY, G.chance(n)); ok('ten different ones', w.length === 10 && new Set(w).size === 10); w.forEach(id => seen.add(id)); }
  ok('nothing of what was eaten these weeks', !seen.has('gurka') && !seen.has('tomat') && !seen.has('morot'));
  ok('and much else', seen.size > 40, String(seen.size));
  const b = family(); for (const v of V.VEG) eat(b, DAY, 'ma', v.id);
  same('something even when all has been eaten', G.wheel(b, DAY, G.chance(1)).length, 10);
}
// What is left out, and what small children are advised against, is proposed nowhere: not in any month, on wheel, card or among ideas.
{
  const QUIET = V.VEG.filter(v => v.quiet).map(v => v.id), sweet = id => V.BY[id] && V.BY[id].kind !== 'gront';
  const found = (off, year = 2026) => {
    const seen = new Set(), dealt = [];
    for (let i = 0; i < 180; i++) {
      const a = family(), day = S.plus(`${year}-01-05`, i * 2); a.off = off;
      for (let d = 1; d < 9; d++) eat(a, S.plus(day, -d), 'ma', ['gurka mandel', 'morot kiwi paranotter', 'banan hallon'][d % 3]);
      eat(a, day, 'el', ['tomat', 'mandel', 'hallon', 'banan spenat'][i % 4]);
      const wheel = G.wheel(a, day, G.chance(i)), card = G.deal(a, day), hint = G.hint(a, day);
      ok('at least half of the wheel is vegetables', wheel.filter(id => !sweet(id)).length >= 5, wheel.join());
      ok('and at least half of the card has nothing to do with sweeter things', card.filter(k => { const [t, id] = k.split(':'), x = t === 'v' ? V.BY[id] : G.TASKS[id]; return x && x.kind && x.kind !== 'gront'; }).length <= 8, card.join());
      [...wheel, ...(hint ? hint.ideas : []), ...card.filter(k => k[0] === 'v').map(k => k.slice(2)), ...card.flatMap(k => G.would(a, k))].forEach(id => seen.add(id)); dealt.push(...card);
    }
    return { seen: [...seen], dealt: [...new Set(dealt)] };
  };
  const all = found([]);
  same('every kind is proposed when nothing is left out', V.KINDS.map(k => all.seen.some(id => V.BY[id].kind === k.id)), [true, true, true, true]);
  same('but never what small children are advised against', all.seen.filter(id => QUIET.includes(id)), []);
  ok('nearly everything else comes some time', V.VEG.filter(v => !v.quiet && !all.seen.includes(v.id)).length === 0, V.VEG.filter(v => !v.quiet && !all.seen.includes(v.id)).map(v => v.id).join());
  const none = found(['gnotter', 'gfron', 'kiwi']);
  same('an allergy: no nuts, no seeds and no kiwi anywhere', none.seen.filter(id => V.BY[id].kind === 'notter' || id === 'kiwi'), []);
  same('and no square that asks for them', none.dealt.filter(k => k === 'v:kiwi' || k[0] === 't' && (G.TASKS[k.slice(2)].kind === 'notter' || G.TASKS[k.slice(2)].leaves > 3)), []);
  ok('a treklöver can still be asked for', none.dealt.includes('t:klover'));
  // Nuts without seeds, and seeds without nuts: each is asked for by its own name.
  for (const [off, other] of [['gnotter', 'fron'], ['gfron', 'notter']]) {
    const half = found([off]), of = k => (k[0] === 't' ? G.TASKS[k.slice(2)] : {});
    same(off + ': of the two only the others', [...new Set(half.seen.filter(id => V.BY[id].kind === 'notter').map(id => V.BY[id].group))], [other]);
    ok(off + ': no square that speaks of both', !half.dealt.includes('t:not') && half.dealt.some(k => of(k).kind === 'notter') && half.dealt.includes('t:fyrklover'), half.dealt.join());
  }
  // One sort at a time, until nothing of a kind is left: then nothing asks for it either.
  const each = test => V.VEG.filter(test).map(v => v.id), oneByOne = found([...each(v => v.group === 'notter'), ...each(v => v.group === 'citrus'), 'champinjoner', 'kantareller']);
  same('nuts, citrus and mushrooms left out one by one: no square that asks for them', oneByOne.dealt.filter(k => ['t:not', 't:nottva', 't:citrus', 't:svamp'].includes(k)), []);
  const only = found(['gnotter', 'gfron', 'frukt', 'bar']);
  same('with vegetables alone it is about them alone', [only.seen.filter(sweet), only.dealt.filter(k => k[0] === 't' && (G.TASKS[k.slice(2)].kind || G.TASKS[k.slice(2)].leaves))], [[], []]);
  ok('no card speaks of anybody\'s goal', ![all, none, only].some(x => x.dealt.some(k => k === 't:mal' || k === 't:malalla')));
  const a = family(); a.off = ['gnotter', 'gfron', 'kiwi'];
  for (let n = 0; n < 200; n++) ok('nor is anybody shown them to guess', G.quiz(a, G.chance(n)).every(q => q.options.every(id => V.BY[id].kind !== 'notter' && id !== 'kiwi' && !V.BY[id].quiet)));
  // A kind as a family has it.
  const b = family(), nuts = () => { const k = G.kind(b, 'notter'); return [k.name, k.whole, k.one, k.pics]; };
  same('nuts and seeds', nuts(), ['Nötter och frön', 'Nötter och frön', 'nötter eller frön', ['hasselnotter', 'mandel', 'solrosfron']]);
  b.off = ['gnotter']; same('seeds alone', nuts(), ['Frön', 'Frön', 'frön', ['solrosfron', 'pumpafron', 'sesamfron']]);
  b.off = ['gfron', 'mandel']; same('nuts alone, and none that is left out looks out of the drawer', nuts(), ['Nötter', 'Nötter', 'nötter', ['hasselnotter', 'valnotter', 'cashewnotter']]);
  b.off = [...each(v => v.group === 'fron')]; same('the same when all seeds are left out one by one', nuts().slice(0, 3), ['Nötter', 'Nötter', 'nötter']);
  same('the kinds that are played', [[], ['gnotter'], ['gnotter', 'gfron'], each(v => v.kind === 'bar'), ['frukt', 'bar', ...each(v => v.kind === 'notter' && !v.quiet)]].map(off => { b.off = off; return G.played(b).join(); }), ['gront,frukt,bar,notter', 'gront,frukt,bar,notter', 'gront,frukt,bar', 'gront,frukt,notter', 'gront']);
  same('eaten all the same it counts', [G.points(eat(a, DAY, 'ma', 'mandel')), G.day(a, DAY).kinds], [2, ['notter']]);
  same('may it be proposed?', ['mandel', 'kiwi', 'banan', 'stjarnfrukt', 'gurka'].map(id => G.offers(a, V.BY[id])), [false, false, true, false, true]);
}

// ── The week ────────────────────────────────────────────────────────────────
{
  const a = family();
  eat(a, '2026-12-14', 'ma', 'gurka tomat'); eat(a, '2026-12-21', 'el', 'gurka majs morot'); eat(a, '2026-12-25', 'ma el', 'gurka'); eat(a, '2026-12-28', 'ma', 'spenat');
  const w = G.week(a, DAY);
  same('its sorts, colours, those that are new, and how many there were the week before', [[...w.set].sort(), w.colours, w.fresh.sort(), w.before], [['gurka', 'majs', 'morot'], ['gul', 'gron'], ['majs', 'morot'], 2]);
  same('what each had for the first time, and what they had on most days', w.each.map(e => [e.id, e.fresh, e.often]), [['ma', [], null], ['pa', [], null], ['el', ['gurka', 'majs', 'morot'], 'gurka']]);
  same('each for themselves', w.each.map(e => [e.id, e.set.size, e.best]), [['ma', 1, { key: '2026-12-25', n: 1 }], ['pa', 0, null], ['el', 3, { key: '2026-12-21', n: 3 }]]);
  same('seven days', w.days.map(d => d.set.size), [3, 0, 0, 0, 1, 0, 0]);
  eat(a, '2026-12-22', 'pa', 'apple mandel'); eat(a, '2026-12-25', 'pa', 'banan hallon linfron');
  const x = G.week(a, DAY);
  same('how many of each kind, and its clovers', [x.kinds, x.clovers], [[['gront', 3], ['frukt', 2], ['bar', 1], ['notter', 2]], [4]]);
  same('a week from its key', [G.weekDays('2026-W53'), G.weekDays('2027-W01')[0], G.weekDays('2025-W01')[0]], [S.week('2027-01-01').days, '2027-01-04', '2024-12-30']);
}

// ── The card ────────────────────────────────────────────────────────────────
{
  const hard = G.SQUARE;
  for (const l of G.LINES) same('one of each hardness in every line', l.map(i => hard[i]).sort(), [0, 1, 2, 3]);
  const kin = k => (k.startsWith('t:') ? G.TASKS[k.slice(2)].kin : k.startsWith('b:') ? 'b' : k);
  let easy = 0, weeks = 0;
  for (const n of [1, 2, 3]) for (let i = 0; i < 160; i++) {
    const a = family(n), day = S.plus('2026-01-05', i * 7);
    if (i % 2) for (let d = 1; d < 40; d++) eat(a, S.plus(day, -d), 'ma', ['gurka', 'morot', 'spenat', 'linser', 'svartkal'][d % 5]);
    const c = G.deal(a, day), key = S.week(day).key;
    ok('sixteen different squares', c.length === 16 && new Set(c).size === 16, c.join());
    ok('that can be kept', c.every(k => /^[a-z0-9:]{1,30}$/.test(k)));
    ok('only one of a kin', new Set(c.map(kin)).size === 16, c.map(kin).join());
    same('and so does one that only a later version of the page knows', [G.asks(a, 'v:nysort'), G.asks(a, 't:nyuppgift'), G.asks(a, 'v:morot'), G.asks(a, 'b:k')], ['Något nytt', 'Något nytt', 'Morot', 'Börjar på K']);
    ok('that say what they ask for, in a few words', c.every(k => { const t = G.asks(a, k); return t && t.length <= 40; }), c.join());
    ok('nothing that takes two in a family of one', n > 1 || c.every(k => !k.startsWith('t:') || !G.TASKS[k.slice(2)].people), c.join());
    same('the same card for the same week, whichever order the family stands in, and on another of their phones', [G.deal(a, day), G.deal({ ...a, family: a.family.slice().reverse() }, day), G.deal(twin(a), day)], [c, c, c]);
    a.cards[key] = c;
    // A family that eats ten sorts a day, whatever they are: a row now and then, not always.
    const rnd = G.chance(i * 7 + n), mine = G.usual(a, day, 24);
    for (const d of S.week(day).days) for (const id of G.shuffled(mine, rnd).slice(0, 6)) for (const m of a.family) if (rnd() < 0.7) S.put(a, d, m.id, id);
    weeks++; if (G.card(a, key).rows.length) easy++;
  }
  console.log(`   a family that eats six usual sorts a day gets a row in ${Math.round(100 * easy / weeks)} weeks of a hundred`);
}
{
  const a = family(), key = '2026-W52', has = (k, day, who, ids) => { const b = family(); b.cards[key] = [k, ...Array(15).fill('v:x')]; day.split(' ').forEach(d => eat(b, d, who, ids)); return G.card(b, key).cells[0].by; };
  same('a card that was never dealt', G.card(a, key), { cells: [], rows: [], full: false });
  same('a vegetable by its name', [has('v:gurka', DAY, 'ma', 'gurka'), has('v:gurka', DAY, 'ma', 'tomat'), has('v:gurka', '2026-12-28', 'ma', 'gurka')], [['gurka'], null, null]);
  same('a letter', [has('b:m', DAY, 'ma', 'morot'), has('b:m', DAY, 'ma', 'tomat')], [['morot'], null]);
  const cases = {
    rod: ['ma', 'tomat', 'gurka'], gul: ['ma', 'majs', 'gurka'], under: ['ma', 'morot', 'gurka'], blad: ['ma', 'spenat', 'gurka'], vit: ['ma', 'vitlok', 'gurka'], lila: ['ma', 'rodlok', 'gurka'],
    kal: ['ma', 'broccoli', 'gurka'], kaltva: ['ma', 'broccoli vitkal', 'broccoli gurka'], kaltre: ['ma', 'broccoli vitkal rodkal', 'broccoli vitkal'], balja: ['ma', 'linser', 'gurka'], baljatva: ['ma', 'linser arter', 'linser'],
    lok: ['ma', 'gullok vitlok', 'gullok gurka'], svamp: ['ma', 'champinjoner', 'gurka'], alla: ['ma el', 'gurka', null], farger: ['ma', 'tomat majs gurka rodlok', 'tomat majs gurka spenat'], mal: ['ma', 'gurka tomat morot majs linser', 'gurka tomat morot majs'],
    malalla: ['ma pa el', 'gurka tomat morot majs linser', 'gurka tomat morot'], sju: ['ma', 'gurka tomat morot majs linser arter vitlok', 'gurka tomat morot majs linser arter'],
    tio: ['ma', 'gurka tomat morot majs linser arter vitlok gullok rodlok spenat', 'gurka tomat morot majs linser arter vitlok gullok rodlok'], gront: ['ma', 'gurka spenat arter', 'gurka spenat tomat'],
    frukt: ['ma', 'banan', 'hallon'], frukttva: ['ma', 'banan apple', 'banan gurka'], frukttre: ['ma', 'banan apple kiwi', 'banan apple hallon'], citrus: ['ma', 'lime', 'mango'], bar: ['ma', 'krusbar', 'banan'], bartva: ['ma', 'krusbar hallon', 'krusbar banan'],
    bartre: ['ma', 'krusbar hallon lingon', 'krusbar hallon'], skogsbar: ['ma', 'lingon', 'jordgubbar'], not: ['ma', 'linfron', 'banan'], nottva: ['ma', 'valnotter mandel', 'valnotter linfron'], fron: ['ma', 'chiafron', 'mandel'], frontva: ['ma', 'chiafron linfron', 'chiafron mandel'],
    klover: ['ma', 'gurka banan mandel', 'gurka banan apple'], fyrklover: ['ma', 'gurka banan mandel hallon', 'gurka banan mandel'],
    regnbage: ['ma', 'tomat majs gurka rodlok vitlok', 'tomat majs gurka rodlok'],
  };
  for (const [id, [who, yes, no]] of Object.entries(cases)) { ok(id + ' is fulfilled', !!has('t:' + id, DAY, who, yes)); if (no) ok(id + ' is not fulfilled by less', !has('t:' + id, DAY, who, no)); }
  ok('two had the same: not when one had it alone, nor on two days', !has('t:alla', DAY, 'ma', 'gurka') && (() => { const b = family(); b.cards[key] = ['t:alla', ...Array(15).fill('v:x')]; eat(b, '2026-12-24', 'ma', 'gurka'); eat(b, DAY, 'pa', 'gurka'); return !G.card(b, key).cells[0].by; })());
  // Somebody new in the family, or a goal that is raised, takes nothing from a card that is over.
  const past = family(2); past.cards['2026-W51'] = ['t:alla', 't:farger', 't:klover', 't:regnbage', ...Array(12).fill('v:svartrot')]; for (const d of S.week('2026-12-14').days) eat(past, d, 'ma pa', 'gurka tomat morot majs apple banan rodlok vitlok mandel hallon spenat linser');
  const sum = G.points(past), more = { ...past, family: [...past.family.map(m => ({ ...m, goal: 15 })), { id: 'fa', name: 'Farmor', animal: 'uggla', goal: 5 }] };
  same('there is something to lose', G.card(past, '2026-W51').rows, [0]);
  same('and nothing is lost', G.points(more), sum);
  same('nor by any other task that is dealt', Object.keys(G.TASKS).filter(k => !G.TASKS[k].old).filter(id => { const by = f => !!G.card({ ...f, cards: { '2026-W51': ['t:' + id, ...Array(15).fill('v:x')] } }, '2026-W51').cells[0].by; return by(past) !== by(more); }), []);
  ok('three green ones on two days are not three on one', (() => { const b = family(); b.cards[key] = ['t:gront', ...Array(15).fill('v:x')]; eat(b, '2026-12-24', 'ma', 'gurka spenat'); eat(b, DAY, 'ma', 'arter'); return !G.card(b, key).cells[0].by; })());
  ok('five sorts on three days', !!has('t:femtre', '2026-12-21 2026-12-23 2026-12-25', 'ma', 'tomat majs gurka rodlok vitlok') && !has('t:femtre', '2026-12-21 2026-12-23', 'ma', 'tomat majs gurka rodlok vitlok'));
  ok('and on five', !!has('t:femfem', '2026-12-21 2026-12-22 2026-12-23 2026-12-24 2026-12-25', 'ma', 'tomat majs gurka rodlok vitlok') && !has('t:femfem', '2026-12-21 2026-12-22 2026-12-23 2026-12-25', 'ma', 'tomat majs gurka rodlok vitlok'));
  same('what every object answers to is no task', [G.TASKS.constructor, G.asks(a, 't:constructor'), has('t:constructor', DAY, 'ma', 'gurka')], [undefined, 'Något nytt', null]);
  ok('something new for somebody', (() => { const b = family(); b.cards[key] = ['t:ny', ...Array(15).fill('v:x')]; eat(b, '2026-12-01', 'ma pa', 'gurka'); eat(b, DAY, 'ma', 'gurka'); const no = G.card(b, key).cells[0].by; eat(b, DAY, 'el', 'gurka'); return !no && G.card(b, key).cells[0].by[0] === 'gurka'; })());
  const now = Object.keys(F.SEASON).find(id => G.inSeason(id, 12)), not = V.VEG.find(v => !G.inSeason(v.id, 12)).id;
  ok('Swedish and in season', !!has('t:sasong', DAY, 'ma', now) && !has('t:sasong', DAY, 'ma', not));
  same('every task has been tried', Object.keys(G.TASKS).filter(id => !(id in cases) && !['femtre', 'femfem', 'ny', 'sasong'].includes(id)), []);
  for (const [id, t] of Object.entries(G.TASKS)) { ok('a short text: ' + t.text, t.text.length <= 28 && /^[A-ZÅÄÖ]/.test(t.text)); ok('has a way to be fulfilled: ' + id, t.of ? V.VEG.filter(v => t.of(v.id, a)).length >= (t.n || 1) : typeof t.test === 'function'); }
  for (const l of G.letters(a)) ok('a letter that two in every shop begin with: ' + l, G.would(a, 'b:' + l).filter(id => V.BY[id].easy === 3).length >= 2, l);
  same('the letters', G.letters(a).join(''), LETTERS);
  const fewer = { ...a, off: ['frukt', 'bar', 'gnotter', 'gfron'] };
  same('fewer where kinds are left out', G.letters(fewer).every(l => LETTERS.includes(l)) && G.letters(fewer).length < LETTERS.length, true);
  same('what would do', [G.would(a, 'v:gurka'), G.would(a, 't:svamp').sort(), G.would(a, 't:tio')], [['gurka'], ['champinjoner', 'kantareller'], []]);
}
{
  const a = family(), key = '2026-W52'; a.cards[key] = G.deal(a, DAY);
  for (let n = 0; n < 200; n++) {
    const at = n % 16, was = a.cards[key].slice();
    ok('another square', G.swap(a, key, at, G.chance(n)) && a.cards[key][at] !== was[at]);
    ok('the others stay', a.cards[key].every((k, i) => i === at || k === was[i]));
    ok('still sixteen different', new Set(a.cards[key]).size === 16);
  }
}
// Something is left out in the middle of a week: the squares that ask for it are changed, but for those that are full.
{
  const key = '2026-W52', a = family(); a.cards[key] = ['v:mandel', 't:not', 'v:hallon', 't:fyrklover', 'v:kiwi', 't:citrus', 'b:m', 't:lok', ...['gurka', 'tomat', 'morot', 'majs', 'spenat', 'linser', 'vitkal', 'purjolok'].map(id => 'v:' + id)];
  const was = a.cards[key].slice(); eat(a, DAY, 'ma', 'mandel');
  same('nothing is changed where nothing was left out', [G.mend(a, key), a.cards[key]], [0, was]);
  a.off = ['gnotter', 'gfron', 'kiwi']; const twin = JSON.parse(JSON.stringify(a));
  same('two of the four are changed: what is full stays', G.mend(a, key), 2);
  same('those that were full, and those that ask for something else', a.cards[key].map((k, i) => k === was[i]), [true, true, true, false, false, ...Array(11).fill(true)]);
  ok('and what came asks for nothing that was left out', a.cards[key].filter((k, i) => k !== was[i]).every(k => G.would(a, k).every(id => G.offers(a, V.BY[id]))), a.cards[key].join());
  same('once is enough', G.mend(a, key), 0);
  same('and on the other phone the same ones come', [G.mend(twin, key), twin.cards[key]], [2, a.cards[key]]);
  // Left out sort by sort; a letter that nothing is left for; and what is dealt no longer.
  const b = family(); b.cards[key] = ['t:svamp', 'b:h', 't:mal', 't:malalla', 't:nyuppgift', 'v:nysort', 't:citrus', 't:tio', ...was.slice(8)];
  b.off = ['champinjoner', 'kantareller', ...V.VEG.filter(v => v.name[0] === 'H').map(v => v.id)];
  const old = b.cards[key].slice(); G.mend(b, key);
  same('one by one too, letters too, and goals are asked for no longer; what a later page has dealt stays', b.cards[key].map((k, i) => k === old[i]), [false, false, false, false, ...Array(12).fill(true)]);
  const c = family(); c.cards[key] = ['t:mal', ...was.slice(1, 8), ...was.slice(8)]; eat(c, DAY, 'el', 'gurka tomat morot');
  G.mend(c, key);
  same('but a goal that was reached on this week\'s card counts', [c.cards[key][0], !!G.card(c, key).cells[0].by], ['t:mal', true]);
}

// ── What a press has brought about ──────────────────────────────────────────
{
  const a = family(), tell = f => { const was = G.stands(a, DAY); f(); return G.news(was, G.stands(a, DAY)).map(n => n.kind + (n.id === undefined ? '' : ':' + n.id)); };
  a.cards['2026-W52'] = ['v:gurka', 'v:tomat', 'v:majs', 'v:vitlok', ...Array(12).fill('v:svartrot')];
  same('a colour and a square', tell(() => eat(a, DAY, 'el', 'gurka')), ['square:0', 'colour:gron']);
  same('nothing for one more of the same', tell(() => eat(a, DAY, 'ma', 'gurka')), []);
  same('and nothing for taking back', tell(() => S.put(a, DAY, 'ma', 'gurka', false)), []);
  same('three is Elsa\'s goal', tell(() => eat(a, DAY, 'el', 'tomat majs')), ['goal:el', 'square:1', 'square:2', 'colour:rod', 'colour:gul']);
  same('a row, and with it the first thing', tell(() => eat(a, DAY, 'pa', 'vitlok')), ['thing:vattenkanna', 'row:0', 'square:3', 'colour:vit']);
  same('the rainbow says its colours itself', tell(() => eat(a, DAY, 'pa', 'rodlok')), ['rainbow']);
  same('two days are not held against each other', G.news(G.stands(a, DAY), G.stands(a, '2026-12-24')), []);
}
{
  const a = family(), tell = (day, f) => { const was = G.stands(a, day); f(); return G.news(was, G.stands(a, day)).filter(n => n.kind === 'goal').map(n => n.id); };
  a.per = 'week'; a.family[2].week = 3;
  same('a goal for the week: not by what the day has', tell('2026-12-21', () => eat(a, '2026-12-21', 'el', 'gurka tomat')), []);
  same('nor by the same once more', tell('2026-12-22', () => eat(a, '2026-12-22', 'el', 'gurka tomat')), []);
  same('but by one more, on whichever day', tell('2026-12-24', () => eat(a, '2026-12-24', 'el', 'majs')), ['el']);
  same('and it is said once that week', [tell('2026-12-24', () => eat(a, '2026-12-24', 'el', 'morot')), tell(DAY, () => eat(a, DAY, 'el', 'spenat linser vitkal'))], [[], []]);
  same('and again the week after', tell('2026-12-28', () => eat(a, '2026-12-28', 'el', 'gurka tomat majs')), ['el']);
}
{
  const a = family(), tell = f => { const was = G.stands(a, DAY); f(); return G.news(was, G.stands(a, DAY)).map(n => n.kind + (n.id === undefined ? '' : ':' + n.id)); };
  same('two kinds are nothing to speak of', tell(() => eat(a, DAY, 'ma', 'gurka vattenmelon')), ['colour:rod', 'colour:gron']);
  same('a third is a treklöver, said before a new colour', tell(() => eat(a, DAY, 'el', 'mandel')), ['clover:3', 'colour:vit']);
  same('the fourth a fyrklöver', tell(() => eat(a, DAY, 'el', 'hallon')), ['thing:vattenkanna', 'clover:4']);
  same('nothing for one that goes', tell(() => S.put(a, DAY, 'el', 'hallon', false)), []);
}

// ── A month and a year ──────────────────────────────────────────────────────
{
  const a = family(), sorts = list => [...list].sort();
  eat(a, '2026-11-30', 'el', 'gurka majs'); eat(a, '2026-12-01', 'ma', 'gurka tomat'); eat(a, '2026-12-01', 'el', 'gurka'); eat(a, '2026-12-24', 'el', 'gurka rodlok'); eat(a, '2026-12-31', 'pa', 'mandel'); eat(a, '2027-01-01', 'pa', 'mandel citron');
  const m = G.month(a, '2026-12-15');
  same('a month has its days and what was eaten on them', [m.key, m.days.length, m.days.filter(d => d.set.size).map(d => d.key), sorts(m.set)], ['2026-12', 31, ['2026-12-01', '2026-12-24', '2026-12-31'], ['gurka', 'mandel', 'rodlok', 'tomat']]);
  same('held against the one before it, also over the turn of a year', [m.before, G.month(a, '2027-01-05').before, G.month(a, '2026-11-05').before], [2, 4, 0]);
  same('what was had for the first time', [sorts(m.fresh), G.month(a, '2026-11-05').fresh.length], [['mandel', 'rodlok', 'tomat'], 2]);
  same('and what was had on the most days, of two the one that is better known', [m.oftest.slice(0, 2), G.month(a, '2027-02-01').oftest], [[['gurka', 2], ['tomat', 1]], []]);
  same('each of them has their own', m.each.map(e => [e.id, sorts(e.set)]), [['ma', ['gurka', 'tomat']], ['pa', ['mandel']], ['el', ['gurka', 'rodlok']]]);
  const y = G.year(a, 2026);
  same('a year has twelve months with all their days', [y.year, y.months.length, y.months.reduce((n, x) => n + x.days.length, 0)], [2026, 12, 365]);
  same('and how many sorts there were on each', y.months.flatMap(x => x.days).filter(([, n]) => n), [['2026-11-30', 2], ['2026-12-01', 2], ['2026-12-24', 2], ['2026-12-31', 1]]);
  same('how many in all, and in each month', [y.set.size, y.months.map(x => x.set.size)], [5, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4]]);
  same('held against the year before', [G.year(a, 2027).before, G.year(a, 2026).before, G.year(a, 2027).set.size], [5, 0, 2]);
  same('a year without anything', [G.year(a, 2030).set.size, G.year(a, 2030).months.length, G.year(a, 2030).days.length], [0, 12, 1]);
}
{
  // Whatever has been noted: the parts add up to the whole, and a week is as it was when it was counted alone.
  const a = family(), rnd = G.chance(11);
  for (let d = '2026-09-10'; d <= '2027-02-10'; d = S.plus(d, 1)) if (rnd() < .8) for (const m of a.family) for (let i = 0; i < 4; i++) S.put(a, d, m.id, G.pick(V.VEG, rnd).id);
  for (const d of ['2026-09-20', '2026-12-31', '2027-01-01', '2027-02-05']) {
    const m = G.month(a, d), days = m.days.map(x => G.together(a, x.key)), all = new Set(days.flatMap(s => [...s]));
    same('a month is its days', [m.set.size, m.rainbows, m.clovers.length, m.oftest.length], [all.size, m.days.filter(x => G.day(a, x.key).rainbow).length, m.days.filter(x => G.clover(G.day(a, x.key).kinds)).length, all.size]);
    ok('the most first', m.oftest.every(([id, n], i) => n === days.filter(s => s.has(id)).length && (!i || m.oftest[i - 1][1] >= n)));
    same('and the kinds are all of it', m.kinds.reduce((n, [, k]) => n + k, 0), all.size);
    const y = G.year(a, m.year), at = y.months[m.month - 1];
    same('the year says the same of it', [at.key, at.set.size, at.days.map(([, n]) => n)], [m.key, m.set.size, m.days.map(x => x.set.size)]);
    const w = G.week(a, d);
    same('a week is the same days, whichever way one looks at it', w.days.map(x => x.set.size), S.week(d).days.map(x => G.together(a, x).size));
  }
}

// ── Guess what it is ────────────────────────────────────────────────────────
for (let n = 0; n < 400; n++) {
  const q = G.quiz(family(), G.chance(n));
  ok('six questions about different ones', q.length === 6 && new Set(q.map(x => x.id)).size === 6);
  for (const x of q) ok('four different answers, the right one among them', x.options.length === 4 && new Set(x.options).size === 4 && x.options.includes(x.id) && x.options.every(id => V.BY[id]));
}

// ── Years of it ─────────────────────────────────────────────────────────────
{
  const a = family(), rnd = G.chance(5);
  for (let d = '2024-01-01'; d <= DAY; d = S.plus(d, 1)) { for (const m of a.family) for (let i = 0; i < 6; i++) S.put(a, d, m.id, G.pick(V.VEG, rnd).id); const w = S.week(d).key; if (!a.cards[w]) a.cards[w] = G.deal(a, d); }
  const ms = f => { const t = process.hrtime.bigint(); f(); return Number(process.hrtime.bigint() - t) / 1e6; };
  G.stands(a, DAY);
  const t = [ms(() => G.stands(a, DAY)), ms(() => G.usual(a, DAY)), ms(() => G.packets(a)), ms(() => G.week(a, DAY))].map(x => Math.round(x * 10) / 10);
  console.log(`   three years: a press is judged in ${t[0]} ms, the usual ones ${t[1]}, the packets ${t[2]}, the week ${t[3]}`);
}
console.log(`ok: ${checks} checks`);
