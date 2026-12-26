/*
  What a family's phones share of the garden, and what comes of it when more
  than one of them has gone on: people, days, sorts and dishes of their own,
  what is left out, the week's card. The phones here are pages with nothing
  drawn, with a small server between them.
  Run: node gronsaker/tests/test-family.js
*/
'use strict';
const assert = require('node:assert');
const V = require('../js/gronsaker-veg.js');
const S = require('../js/gronsaker-store.js');
const G = require('../js/gronsaker-game.js');
const F = require('../js/gronsaker-family.js');
const M = require('../../family/js/family-merge.js');
const SYNC = require('../../family/js/family-sync.js');
const tryPart = require('../../family/tests/adapter.js');
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };
const plain = x => JSON.parse(JSON.stringify(x));

const DAY = '2026-12-25', EVE = '2026-12-24', WEEK = '2026-W52', ANIMALS = ['kanin', 'rav', 'bjorn', 'igelkott', 'groda'];

// ── Phones ──────────────────────────────────────────────────────────────────

/** A page: what comes from elsewhere is read as what a browser has kept is. mods: other scripts than these, a later page's. */
function phone(all = S.fresh(), { store = S, family = F } = {}) {
  const here = { all: store.sound(plain(all), ANIMALS), busy: false };
  const keep = next => { here.all = store.sound(plain(next), ANIMALS); };
  here.part = family.part({ store: () => here.all, stamp: mark => { here.all.mark = mark; }, take: keep, busy: () => here.busy }, ANIMALS);
  return here;
}
const who = (here, name) => here.all.family.find(m => m.name === name).id;
const mine = (here, name) => here.all.own.find(o => o.name === name);
const sort = (here, name) => (mine(here, name) ? mine(here, name).id : name);
// What somebody does with a page. Sorts: the page's by their ids, their own by their names.
const add = (here, ...names) => { for (const n of names) here.all.family.push(S.member(n, 'rav')); return here; };
const eat = (here, name, sorts, day = DAY, on = true) => { for (const s of sorts.split(' ')) S.put(here.all, day, who(here, name), sort(here, s), on); return here; };
const undo = (here, name, sorts, day = DAY) => eat(here, name, sorts, day, false);
const own = (here, name, colour = 'lila', kind = 'gront') => { here.all.own.push(S.own(name, colour, kind)); return here; };
const drop = (here, name) => { S.drop(here.all, who(here, name)); return here; };
/** As dropOwn() in gronsaker-boxes.js. */
const dropOwn = (here, name) => {
  const { all } = here, { id } = mine(here, name), but = list => list.filter(x => x !== id);
  Object.assign(all, { own: all.own.filter(o => o.id !== id), wish: but(all.wish), off: but(all.off), dishes: all.dishes.map(d => ({ ...d, veg: but(d.veg) })).filter(d => d.veg.length) });
  for (const day of Object.keys(all.days)) for (const m of all.family) S.put(all, day, m.id, id, false);
  for (const [d, last] of Object.entries(all.dished)) { last.veg = but(last.veg); if (!last.veg.length) delete all.dished[d]; }
  for (const t of Object.values(all.taste)) delete t[id];
};
/** What a garden says, by names: the ids are each phone's own. */
const called = ({ all }) => id => (S.veg(all, id) || { name: `(${id})` }).name;
const days = here => Object.fromEntries(here.all.family.map(m => [m.name, Object.fromEntries(Object.keys(here.all.days).sort().filter(d => here.all.days[d][m.id]).map(d => [d, here.all.days[d][m.id].map(called(here)).sort()]))]));
const ids = (here, name, day = DAY) => S.eaten(here.all, day, who(here, name)).slice().sort();
const on = (here, name, day = DAY) => (days(here)[name] || {})[day] || [];
const people = here => here.all.family.map(m => m.name);
const sorts = here => here.all.own.map(o => o.name);

/** A family of such phones: sync() brings one after the other in step, as family.js does. */
function family() {
  const server = { ver: 0, box: null }, f = { server, sync, back };
  // (Each id before the one that came before it: the order of ids is not the order of things.)
  let n = 0;
  const newId = () => `${'zyxwvutsrq'[Math.floor(n / 1000)]}${999 - n++ % 1000}`;
  const keep = here => ({ get: async b => plain(here.kept.get(b) || null), put: async (b, it) => { here.kept.set(b, plain(it)); } });
  const net = {
    get: async (box, not) => (server.ver && server.ver !== not ? { ver: server.ver, box: plain(server.box) } : { ver: server.ver }),
    put: async (box, ver, it) => { if (ver !== server.ver) return { ok: false, ver: server.ver, box: plain(server.box) }; server.ver = ver + 1; server.box = plain(it); return { ok: true, ver: server.ver }; },
    day: async () => [plain(f.earlier)],
  };
  async function sync(...phones) {
    for (const here of phones) {
      here.kept ||= new Map(); here.device ||= newId();
      here.said = await SYNC.run(F.GAME, here.part, { device: here.device, newId, net, keep: keep(here) });
    }
  }
  /** "Hämta tillbaka": what the box held when `earlier` was put away. */
  async function back(here) { here.kept ||= new Map(); return SYNC.bringBack(F.GAME, here.part, { newId, net, keep: keep(here) }, DAY); }
  return f;
}
const box = f => f.server.box.data;
/** Do they come to rest: after two rounds nothing more is sent, and nothing changes on any of them? */
const rest = async (f, ...phones) => {
  await f.sync(...phones, ...phones);
  const was = JSON.stringify(phones.map(x => x.all)), { ver } = f.server;
  await f.sync(...phones);
  return phones.every(x => x.said === 'even') && f.server.ver === ver && JSON.stringify(phones.map(x => x.all)) === was;
};

(async () => {
  // ── What goes, and what stays on the phone ─────────────────────────────────
  {
    const f = family(), a = phone(), b = phone();
    add(own(a, 'Lotusrot', 'gron'), 'Mamma', 'Elsa');
    Object.assign(a.all.family[1], { animal: 'groda', goal: 3 });
    eat(eat(a, 'Mamma', 'gurka morot', EVE), 'Elsa', 'Lotusrot gurka');
    const rom = mine(a, 'Lotusrot').id, elsa = who(a, 'Elsa');
    Object.assign(a.all, { taste: { [elsa]: { [rom]: 3, morot: 1 } }, dishes: [{ id: S.newId('r'), name: 'Lasagne', veg: ['tomat', rom] }], wish: ['majs', rom], off: ['gnotter', rom], here: [elsa], calls: { jag: [elsa] }, seen: ['valj'], saved: EVE });
    Object.assign(a.all.set, { sound: true, who: elsa });
    S.dished(a.all, 'tacos', EVE, ['majs', rom]); S.dished(a.all, a.all.dishes[0].id, DAY, ['tomat']);
    a.all.cards[WEEK] = G.deal(a.all, DAY);
    Object.assign(b.all.set, { faces: false }); b.all.seen = ['sak'];
    const was = plain(a.all);
    await f.sync(a, b);
    same('everybody is on the other phone, with their animal and goal', b.all.family.map(m => [m.name, m.animal, m.goal]), [['Mamma', 'rav', 5], ['Elsa', 'groda', 3]]);
    same('and what they have eaten, also of their own sorts', days(b), { Mamma: { [EVE]: ['Gurka', 'Morot'] }, Elsa: { [DAY]: ['Gurka', 'Lotusrot'] } });
    const r = mine(b, 'Lotusrot'), name = called(b);
    same('a sort of their own as it was made', [r.colour, r.kind], ['gron', 'gront']);
    ok('with an id of the phone\'s own, as the people have', r.id !== rom && who(b, 'Elsa') !== elsa && S.isMade(r.id));
    same('what they thought of it', b.all.taste, { [who(b, 'Elsa')]: { morot: 1, [r.id]: 3 } });
    const last = d => [b.all.dished[d].day, b.all.dished[d].veg.map(name).sort()];
    same('their dishes, and what was in a dish the last time', [b.all.dishes.map(d => [d.name, d.veg.map(name).sort()]), last('tacos'), last(b.all.dishes[0].id)], [[['Lasagne', ['Lotusrot', 'Tomat']]], [EVE, ['Lotusrot', 'Majs']], [DAY, ['Tomat']]]);
    same('what they want to try, and what is left out', [b.all.wish, b.all.off].map(l => l.map(name).sort()), [['Lotusrot', 'Majs'], ['(gnotter)', 'Lotusrot']]);
    same('and the week\'s card', b.all.cards, a.all.cards);
    same('who is ticked, whom a press is for, who "jag" is, sound, faces, hints and the day of the file are each phone\'s own', [b.all.here, b.all.calls, b.all.set, b.all.seen, b.all.saved], [[], {}, { sound: false, faces: false }, ['sak'], '']);
    same('the phone that had it all has it as it was', { ...plain(a.all), mark: '' }, { ...was, mark: '' });
    const sent = JSON.stringify(box(f));
    same('nothing of the phone\'s own is sent, nor any id of its', ['here', 'calls', 'jag', 'seen', 'valj', 'saved', 'sound', 'faces', 'mark', 'who', rom, elsa].filter(x => sent.includes(`"${x}"`) || sent.includes(`:${x}`)), []);
    same('and a file does not say that the garden is shared', ['mark' in JSON.parse(S.toFile(a.all)), typeof a.all.mark], [false, 'string']);

    ok('phones that nobody touches come to rest: nothing is sent and nothing changed', await rest(f, a, b));
  }

  // ── Two gardens that become one ────────────────────────────────────────────
  {
    const f = family(), a = add(phone(), 'Mamma', 'Elsa'), b = add(phone(), 'Pappa', ' elsa ', 'Nils');
    own(own(a, 'Lotusrot', 'gron'), 'Tång'); own(own(b, 'Kiwano', 'gul', 'frukt'), 'lotusrot', 'vit');
    a.all.family[1].goal = 2; b.all.family[1].goal = 9;
    eat(eat(a, 'Elsa', 'gurka Lotusrot'), 'Mamma', 'morot'); eat(eat(b, 'elsa', 'lotusrot majs'), 'Pappa', 'Kiwano');
    a.all.off = ['frukt']; b.all.off = ['gnotter', mine(b, 'Kiwano').id]; a.all.wish = ['majs']; b.all.wish = ['arter'];
    a.all.dishes = [{ id: S.newId('r'), name: 'Grytan', veg: ['morot'] }]; b.all.dishes = [{ id: S.newId('r'), name: 'GRYTAN', veg: ['gullok'] }, { id: S.newId('r'), name: 'Soppan', veg: ['purjolok'] }];
    b.all.here = [who(b, 'elsa')];
    await f.sync(a, b, a);
    same('the same name is the same person, the others are added after those who were there', [people(a), people(b)], [['Mamma', 'Elsa', 'Pappa', 'Nils'], ['Mamma', 'Elsa', 'Pappa', 'Nils']]);
    same('and has eaten what either phone says, of a sort that both had made too', [on(a, 'Elsa'), on(b, 'Elsa')], Array(2).fill(['Gurka', 'Lotusrot', 'Majs']));
    same('a sort of the same name is one sort, a dish of the same name one dish', [sorts(a), sorts(b), a.all.dishes.map(d => d.name).sort(), b.all.dishes.map(d => d.name).sort()], [['Lotusrot', 'Tång', 'Kiwano'], ['Kiwano', 'Lotusrot', 'Tång'], ['Grytan', 'Soppan'], ['Grytan', 'Soppan']]);
    same('where they said different things, the family\'s goes first at the first meeting', [b.all.family[1].goal, mine(b, 'Lotusrot').colour], [2, 'gron']);
    same('what either had left out is left out: there may be an allergy behind it', [a.all.off.map(called(a)), b.all.off.map(called(b))].map(l => l.sort()), Array(2).fill(['(frukt)', '(gnotter)', 'Kiwano']));
    same('and either\'s wishes are there', [a.all.wish, b.all.wish], [['majs', 'arter'], ['arter', 'majs']]);
    same('who is ticked goes on being ticked', b.all.here, [who(b, 'Elsa')]);
    ok('and then they are at rest', await rest(f, a, b));
  }

  // ── Both at the same time ──────────────────────────────────────────────────
  {
    const f = family(), a = add(phone(), 'Mamma', 'Elsa'), b = phone();
    eat(a, 'Elsa', 'gurka tomat');
    await f.sync(a, b);
    eat(a, 'Elsa', 'morot'); eat(a, 'Mamma', 'morot'); eat(b, 'Elsa', 'majs arter'); eat(b, 'Elsa', 'gullok', EVE);
    await f.sync(a, b, a);
    same('two who note for the same child on the same day: all of it counts', [on(a, 'Elsa'), on(b, 'Elsa')], Array(2).fill(['Gurka', 'Majs', 'Morot', 'Tomat', 'Ärter']));
    same('and what was noted for others and other days', [on(b, 'Mamma'), on(a, 'Elsa', EVE)], [['Morot'], ['Gul lök']]);
    same('what is here keeps its place, and what comes is last', [a.all.days[DAY][who(a, 'Elsa')], b.all.days[DAY][who(b, 'Elsa')]], [['gurka', 'tomat', 'morot', 'arter', 'majs'], ['gurka', 'tomat', 'majs', 'arter', 'morot']]);
    undo(a, 'Elsa', 'tomat'); eat(b, 'Elsa', 'avokado'); undo(b, 'Elsa', 'gurka');
    await f.sync(b, a, b);
    same('taken back on one is taken back, and nothing else goes', [on(a, 'Elsa'), on(b, 'Elsa')], Array(2).fill(['Avokado', 'Majs', 'Morot', 'Ärter']));
    undo(a, 'Elsa', 'gullok', EVE); eat(b, 'Elsa', 'rodlok', EVE);
    await f.sync(a, b, a);
    same('also when it was all that the day had there', [on(a, 'Elsa', EVE), on(b, 'Elsa', EVE)], Array(2).fill(['Rödlök']));
    eat(a, 'Elsa', 'vitkal', EVE); undo(b, 'Elsa', 'rodlok', EVE);
    await f.sync(a, b, a);
    same('and whichever of them hears of it first', [on(a, 'Elsa', EVE), on(b, 'Elsa', EVE)], Array(2).fill(['Vitkål']));
    a.all.family[1].goal = 7; b.all.family[1].name = 'Elsa-Li'; b.all.family[1].animal = 'groda'; a.all.taste = { [who(a, 'Elsa')]: { gurka: 1 } }; b.all.taste = { [who(b, 'Elsa-Li')]: { gurka: 3, majs: 2 } };
    await f.sync(a, b, a);
    same('a name, an animal and a goal are one thing each', [a, b].map(x => { const m = x.all.family[1]; return [m.name, m.animal, m.goal]; }), Array(2).fill(['Elsa-Li', 'groda', 7]));
    same('of two who said different things of the same, the later to say it counts, on both', [a.all.taste, b.all.taste].map(t => Object.values(t)[0]), Array(2).fill({ gurka: 3, majs: 2 }));
    a.all.off = ['frukt']; a.all.wish = ['majs']; b.all.off = ['bar']; b.all.wish = ['arter'];
    await f.sync(a, b, a);
    a.all.off = ['bar']; a.all.wish = ['majs']; b.all.wish.push('spenat');
    await f.sync(a, b, a);
    same('what is left out and what they want to try: each by itself', [a.all.off, a.all.wish, b.all.off, b.all.wish], [['bar'], ['majs', 'spenat'], ['bar'], ['majs', 'spenat']]);
  }

  // ── Goals for a day or a week ──────────────────────────────────────────────
  {
    const f = family(), a = add(phone(), 'Mamma', 'Elsa'), b = phone(), goals = here => [S.weekly(here.all), ...here.all.family.map(m => S.goal(here.all, m))];
    await f.sync(a, b);
    same('by the day, and nothing is said of it', [goals(a), goals(b), 'per' in box(f), Object.values(box(f).family).some(m => 'week' in m)], [[false, 5, 5], [false, 5, 5], false, false]);
    a.all.per = 'week'; a.all.family[1].week = 20;
    await f.sync(a, b);
    same('one of them would rather have it by the week: so it is on every phone, with the number that was chosen', goals(b), [true, 15, 20]);
    b.all.family[0].week = 25; a.all.family[1].week = 10; a.all.family[1].goal = 7;
    await f.sync(b, a, b);
    same('each number is a thing by itself', [goals(a), goals(b), b.all.family[1].goal], [[true, 25, 10], [true, 25, 10], 7]);
    delete b.all.per;
    await f.sync(b, a);
    same('back to the day is back on every phone, and the numbers for a week are kept', [goals(a), goals(b), a.all.family.map(m => m.week)], [[false, 5, 7], [false, 5, 7], [25, 10]]);
    a.all.per = 'week'; eat(b, 'Elsa', 'gurka');
    await f.sync(a, b, a);
    same('what is noted meanwhile on another phone undoes nothing', [goals(b), on(a, 'Elsa')], [[true, 25, 10], ['Gurka']]);
    ok('and then they are at rest', await rest(f, a, b));
  }
  {
    // Two other phones still have the page from before there were goals for a week: it does not know of them, and passes them by.
    const old = { ...S, sound: (raw, animals) => { const out = S.sound(raw, animals); delete out.per; for (const m of out.family) delete m.week; return out; } };
    const Older = { ...F, part: (game, animals) => { const p = F.part(game, animals); return { ...p, into: (...of) => old.sound(p.into(...of), animals) }; } };
    const f = family(), a = add(phone(), 'Mamma', 'Elsa'), [b, c] = [0, 1].map(() => phone(S.fresh(), { store: old, family: Older }));
    a.all.per = 'week'; a.all.family[1].week = 20;
    await f.sync(a, b, c);
    same('(that page has them by the day)', [S.weekly(b.all), b.all.family.map(m => [m.name, m.goal, 'week' in m])], [false, [['Mamma', 5, false], ['Elsa', 5, false]]]);
    eat(b, 'Elsa', 'majs'); b.all.family[1].goal = 8; b.all.family[0].name = 'Mor';
    await f.sync(b, a, c, b, a);
    same('what is changed there takes nothing of them away', [a.all.per, a.all.family.map(m => [m.name, m.goal, m.week]), on(a, 'Elsa')], ['week', [['Mor', 5, undefined], ['Elsa', 8, 20]], ['Majs']]);
    const b2 = Object.assign(phone(b.all), { kept: b.kept, device: b.device });
    await f.sync(b2);
    same('and with a new page that phone has them too', [b2.all.per, b2.all.family.map(m => m.week)], ['week', [undefined, 20]]);
    ok('and they come to rest, one with the older page among them', await rest(f, a, b2, c));
  }

  // ── Taken away ─────────────────────────────────────────────────────────────
  {
    const f = family(), a = add(phone(), 'Mamma', 'Elsa', 'Nils'), b = phone();
    eat(eat(eat(a, 'Elsa', 'gurka', EVE), 'Nils', 'majs', EVE), 'Mamma', 'tomat', EVE);
    await f.sync(a, b);
    b.all.here = [who(b, 'Nils')]; b.all.calls = { jag: [who(b, 'Nils')] }; b.all.set.who = who(b, 'Nils'); b.all.taste = { [who(b, 'Nils')]: { majs: 3 } };
    await f.sync(b, a);
    drop(a, 'Nils');
    await f.sync(a, b);
    same('somebody who is removed on one phone is gone on the other', [people(b), Object.keys(days(b)), b.all.days[EVE][who(b, 'Elsa')]], [['Mamma', 'Elsa'], ['Mamma', 'Elsa'], ['gurka']]);
    same('and nothing there speaks of them any longer', [b.all.here, b.all.calls, 'who' in b.all.set, b.all.taste, JSON.stringify(box(f)).includes('Nils')], [[], {}, false, {}, false]);
    drop(a, 'Elsa'); eat(b, 'Elsa', 'morot');
    await f.sync(a, b, a);
    same('but whoever is noted for on another phone at that moment stays, with everything', [days(a).Elsa, days(b).Elsa], Array(2).fill({ [EVE]: ['Gurka'], [DAY]: ['Morot'] }));
    f.earlier = plain(f.server.box);
    drop(b, 'Elsa');
    await f.sync(b); add(b, 'Elsa');
    await f.sync(b, a, b);
    same('somebody who is written in again has begun anew, on every phone, as the question said', [people(a), days(a).Elsa, days(b).Elsa], [['Mamma', 'Elsa'], {}, {}]);
    eat(a, 'Elsa', 'gurka');
    await f.sync(a, b);
    same('until somebody wants it back: then it is there again, beside what they have eaten since', [await f.back(b), days(b).Elsa], [true, { [EVE]: ['Gurka'], [DAY]: ['Gurka', 'Morot'] }]);
    await f.sync(b, a);
    drop(b, 'Elsa'); eat(a, 'Elsa', 'majs');
    await f.sync(b); add(b, 'Elsa');
    await f.sync(b, a, b);
    same('what a phone has noted for them before it hears of it stays', [days(a).Elsa, days(b).Elsa], Array(2).fill({ [DAY]: ['Majs'] }));
  }
  {
    const f = family(), a = add(phone(), 'Mamma', 'Elsa'), b = phone(), c = phone();
    own(a, 'Tång'); eat(eat(eat(a, 'Elsa', 'gurka Tång morot', EVE), 'Mamma', 'tomat', EVE), 'Mamma', 'apple', '2026-12-23');
    a.all.dishes = [{ id: S.newId('r'), name: 'Grytan', veg: ['morot', sort(a, 'Tång')] }]; S.dished(a.all, a.all.dishes[0].id, EVE, ['morot']);
    await f.sync(a, b, c);
    f.earlier = plain(f.server.box);
    a.all = S.emptied(a.all);
    await f.sync(a, b);
    same('begun anew on one phone is begun anew on the others', [people(b), b.all.days, sorts(b), b.all.dishes, b.all.dished], [[], {}, [], [], {}]);
    add(own(a, 'Tång'), 'Elsa', 'Mamma'); eat(a, 'Elsa', 'avokado');
    await f.sync(a, b, c, a);
    same('and stays so when the same names are written in again, and a phone that has slept wakes up', [days(a), days(b), days(c), sorts(c), c.all.dishes], [...Array(3).fill({ Elsa: { [DAY]: ['Avokado'] }, Mamma: {} }), ['Tång'], []]);
    ok('...for good', await rest(f, a, b, c));
    eat(a, 'Elsa', 'Tång');
    same('until somebody wants it back', await f.back(a), true);
    same('then it is there again, and what has been noted since is there too, for the same people', [people(a), days(a), sorts(a), a.all.dishes.length], [['Elsa', 'Mamma'], { Elsa: { [EVE]: ['Gurka', 'Morot', 'Tång'], [DAY]: ['Avokado', 'Tång'] }, Mamma: { '2026-12-23': ['Äpple'], [EVE]: ['Tomat'] } }, ['Tång'], 1]);
    await f.sync(a, b, c);
    same('on every phone', [days(b), days(c)], [days(a), days(a)]);
  }
  {
    const f = family(), a = add(own(phone(), 'Tång'), 'Mamma', 'Elsa'), b = phone(), grytan = (here, ...veg) => { here.all.dishes = [{ id: S.newId('r'), name: 'Grytan', veg }]; }, twice = here => [people(here), sorts(here), here.all.dishes.map(d => d.name)].map(l => l.slice().sort());
    eat(eat(a, 'Mamma', 'gurka Tång', EVE), 'Elsa', 'majs', EVE); grytan(a, 'majs');
    await f.sync(a, b);
    f.earlier = plain(f.server.box);
    a.all = S.emptied(a.all);
    await f.sync(a);
    add(own(a, 'Tång'), 'Mamma', 'Elsa', 'Nils'); grytan(a, 'morot');
    await f.sync(a);
    eat(b, 'Mamma', 'Tång'); b.all.family[1].goal = 7; add(b, 'Nils'); b.all.dishes[0].veg.push('tomat');
    await f.sync(b, a, b);
    same('nobody and nothing is there twice when a phone that has not heard of it has gone on with the old garden', [twice(a), twice(b)], Array(2).fill([['Elsa', 'Mamma', 'Nils'], ['Tång'], ['Grytan']]));
    same('and what it has got since is in the new one', [days(a), days(b), a.all.family.find(m => m.name === 'Elsa').goal], [...Array(2).fill({ Mamma: { [DAY]: ['Tång'] }, Elsa: {}, Nils: {} }), 7]);
    for (let i = 1; i < 5; i++) eat(a, 'Elsa', 'Tång', S.plus(DAY, i));
    same('nor when an earlier day comes back that had fewer days than there are now', [await f.back(a), twice(a), Object.keys(days(a).Elsa).length], [true, [['Elsa', 'Mamma', 'Nils'], ['Tång'], ['Grytan']], 5]);
    ok('(and then they are at rest)', await rest(f, a, b));
  }
  {
    const f = family(), a = add(phone(), 'Elsa'), b = phone();
    own(own(a, 'Tång'), 'Kiwano'); eat(a, 'Elsa', 'gurka Tång Kiwano', EVE); a.all.wish = [sort(a, 'Tång')]; a.all.taste = { [who(a, 'Elsa')]: { [sort(a, 'Tång')]: 2 } };
    await f.sync(a, b);
    dropOwn(a, 'Tång');
    await f.sync(a, b, a);
    same('a sort of their own that is removed on one phone is gone on the other, from the days too', [sorts(b), on(b, 'Elsa', EVE), b.all.wish, b.all.taste], [['Kiwano'], ['Gurka', 'Kiwano'], [], {}]);
    eat(a, 'Elsa', 'Kiwano', '2026-12-20'); a.all.dishes = [{ id: S.newId('r'), name: 'Grytan', veg: ['morot', sort(a, 'Kiwano')] }]; a.all.wish = [sort(a, 'Kiwano')];
    await f.sync(a, b);
    dropOwn(a, 'Kiwano');
    await f.sync(a);
    eat(own(a, 'Kiwano', 'rod'), 'Elsa', 'Kiwano');
    await f.sync(a, b, a);
    same('one that is made again under its name has begun anew, also on a phone that has slept meanwhile', [a, b].map(x => [sorts(x), mine(x, 'Kiwano').colour, days(x).Elsa, x.all.wish, x.all.dishes.map(d => d.veg)]), Array(2).fill([['Kiwano'], 'rod', { [EVE]: ['Gurka'], [DAY]: ['Kiwano'] }, [], [['morot']]]));
    undo(a, 'Elsa', 'Kiwano');
    await f.sync(a, b);
    dropOwn(a, 'Kiwano'); eat(b, 'Elsa', 'Kiwano');
    await f.sync(a, b, a);
    same('but one that is noted on another phone at that moment stays, with what was noted', [sorts(a), sorts(b), on(a, 'Elsa'), on(b, 'Elsa')], [['Kiwano'], ['Kiwano'], ['Kiwano'], ['Kiwano']]);
    ok('never as something that has no name', !JSON.stringify([days(a), days(b)]).includes('('));
    const c = phone();
    eat(eat(a, 'Elsa', 'Kiwano', '2026-12-20'), 'Elsa', 'Kiwano', '2026-12-21'); eat(b, 'Elsa', 'Kiwano', '2026-12-22');
    await f.sync(a, c, b, a);
    eat(a, 'Elsa', 'Kiwano', '2026-12-23'); dropOwn(c, 'Kiwano');
    await f.sync(a, c, a);
    same('nor by a phone that has not heard of all that was noted: what it had not heard of stays', [sorts(a), Object.keys(days(a).Elsa).filter(d => days(a).Elsa[d].includes('Kiwano'))], [['Kiwano'], ['2026-12-22', '2026-12-23']]);
    const id = sort(a, 'Kiwano');
    a.all.own = [];
    ok('(here it has none)', a.all.days['2026-12-23'][who(a, 'Elsa')].includes(id));
    await f.sync(a, b);
    same('one that nobody has is not sent on', [JSON.stringify(box(f)).includes(id), on(b, 'Elsa', '2026-12-23')], [false, []]);
  }

  // ── What is in a dish ──────────────────────────────────────────────────────
  {
    const f = family(), a = add(phone(), 'Elsa'), b = phone();
    a.all.dishes = [{ id: S.newId('r'), name: 'Grytan', veg: ['morot', 'gullok'] }];
    await f.sync(a, b);
    const g = x => x.all.dishes[0].id;
    a.all.dishes = [{ id: S.newId('r'), name: 'Grytan', veg: ['morot', 'purjolok'] }];
    b.all.dishes[0] = { ...b.all.dishes[0], veg: ['morot', 'gullok', 'majs'] }; b.all.dishes.unshift({ id: S.newId('r'), name: 'Soppan', veg: ['arter'] });
    await f.sync(a, b, a);
    same('a dish that is made anew under its name is the same dish, and both have changed it', [a, b].map(x => x.all.dishes.map(d => [d.name, d.veg.slice().sort()]).sort()), Array(2).fill([['Grytan', ['majs', 'morot', 'purjolok']], ['Soppan', ['arter']]]));
    S.dished(a.all, 'tacos', EVE, ['tomat']); S.dished(b.all, 'tacos', DAY, ['majs']); S.dished(a.all, 'wok', DAY, ['morot']); S.dished(b.all, 'wok', DAY, ['broccoli']);
    await f.sync(a, b, a);
    same('what was in it the last time: the later day, and of the same day all of it', [a.all.dished, b.all.dished].map(d => [d.tacos, { ...d.wok, veg: d.wok.veg.slice().sort() }]), Array(2).fill([{ day: DAY, veg: ['majs'] }, { day: DAY, veg: ['broccoli', 'morot'] }]));
    const many = V.VEG.slice(0, 60).map(v => v.id);
    S.dished(a.all, 'pizza', DAY, many.slice(0, 30)); S.dished(b.all, 'pizza', DAY, many.slice(30));
    await f.sync(a, b, a);
    same('never more than a dish can hold, and the same on both', [a.all.dished.pizza.veg.length, a.all.dished.pizza.veg.slice().sort(), await rest(f, a, b)], [30, b.all.dished.pizza.veg.slice().sort(), true]);
    a.all.dishes = a.all.dishes.filter(d => d.name !== 'Soppan');
    await f.sync(a, b);
    same('a dish that is removed is gone on the other', b.all.dishes.map(d => d.name), ['Grytan']);
    ok('(and it is another id on each)', g(a) !== g(b));
    S.dished(a.all, 'tacos', '2031-01-01', ['gullok']);
    await f.sync(a, b);
    S.dished(b.all, 'tacos', DAY, ['gurka']);
    await f.sync(b, a);
    same('a day that has not been yet, from a phone whose clock is wrong, is not the latest for ever', a.all.dished.tacos, { day: DAY, veg: ['gurka'] });
  }

  // ── The week's card ────────────────────────────────────────────────────────
  {
    const cardOf = ids => ids.split(' ').map(id => 'v:' + id), hers = cardOf('gurka tomat morot majs arter gullok vitkal rodkal spenat broccoli blomkal purjolok zucchini aubergine avokado palsternacka'), his = hers.slice().reverse();
    const rows = x => G.card(x.all, WEEK).rows.length;
    const deal = here => { here.all.cards[WEEK] ||= G.deal(here.all, DAY); return here; };
    {
      const f = family(), a = add(phone(), 'Mamma', 'Elsa'), b = phone();
      for (let i = 1; i < 40; i++) eat(eat(a, 'Elsa', G.USUAL[i % 25], S.plus('2026-12-21', -i)), 'Mamma', G.USUAL[i * 7 % 25], S.plus('2026-12-21', -i));
      await f.sync(a, b);
      eat(a, 'Elsa', 'gurka'); deal(a); eat(b, 'Mamma', 'mango kiwi'); deal(b);
      ok('two phones that were in step on Sunday deal the same card on Monday, whatever they have noted since and whichever ids they have', who(a, 'Elsa') !== who(b, 'Elsa') && a.all.cards[WEEK].length === 16 && a.all.cards[WEEK].join() === b.all.cards[WEEK].join());
      ok('and come to rest with it', await rest(f, a, b));
    }
    const first = 'gurka tomat morot majs', last = 'palsternacka avokado aubergine zucchini';
    for (const [what, she, he, want] of [['the one that the family had first stays', '', '', hers], ['but not when a row would be lost by it: the one with more of them does', '', last, his], ['of as many rows it is the family\'s', first, last, hers]]) {
      const f = family(), a = add(phone(), 'Mamma'), b = add(phone(), 'Pappa');
      a.all.cards[WEEK] = hers.slice(); b.all.cards[WEEK] = his.slice(); a.all.cards['2026-W51'] = hers.slice(); b.all.cards['2026-W50'] = his.slice();
      if (she) eat(a, 'Mamma', she);
      if (he) eat(b, 'Pappa', he);
      const full = Math.max(rows(a), rows(b));
      await f.sync(a, b, a);
      same(`two cards for a week: ${what}, on both phones`, [a.all.cards[WEEK], b.all.cards[WEEK]], [want, want]);
      ok('no full row is lost', rows(a) >= full && rows(b) >= full && (!he || full > 0));
      same('and the other weeks\' cards are all there', [Object.keys(a.all.cards).sort(), Object.keys(b.all.cards).sort()], Array(2).fill(['2026-W50', '2026-W51', WEEK]));
      ok('that is all', await rest(f, b, a));
    }
    {
      const f = family(), a = add(phone(), 'Mamma'), b = phone();
      a.all.cards[WEEK] = hers.slice();
      await f.sync(a, b);
      const put = (x, at, k) => { x.all.cards[WEEK] = x.all.cards[WEEK].map((was, i) => (i === at ? k : was)); };
      put(a, 0, 'v:rodlok'); put(b, 5, 'v:kiwi'); put(b, 6, 'v:mango'); put(a, 6, 'v:papaya');
      await f.sync(a, b, a);
      same('squares that are changed on either phone are changed, and one that both have changed is the family\'s', [a, b].map(x => [0, 5, 6, 7].map(i => x.all.cards[WEEK][i])), Array(2).fill(['v:rodlok', 'v:kiwi', 'v:papaya', 'v:rodkal']));
      put(a, 1, 'v:persika'); put(b, 2, 'v:persika');
      await f.sync(a, b, a);
      ok('never the same thing in two squares', new Set(a.all.cards[WEEK]).size === 16 && a.all.cards[WEEK].join() === b.all.cards[WEEK].join());
      f.earlier = plain(f.server.box); f.earlier.data.cards[WEEK] = his.slice(); f.earlier.data.cards['2026-W40'] = his.slice();
      const was = a.all.cards[WEEK].join();
      same('an earlier day that comes back brings its cards', [await f.back(a), a.all.cards['2026-W40']], [true, his]);
      same('but leaves the one of the week as it is', a.all.cards[WEEK].join(), was);
    }
    {
      const f = family(), a = add(phone(), 'Mamma'), b = phone();
      for (let i = 1; i < 30; i++) eat(a, 'Mamma', 'hallon jordgubbar gurka apple', S.plus('2026-12-21', -i));
      a.all.cards[WEEK] = hers.slice(0, 15).concat('t:bar');
      await f.sync(a, b);
      for (const x of [a, b]) { x.all.off = ['bar']; G.mend(x.all, WEEK); }
      ok('what has been left out gives the same other square on all phones', a.all.cards[WEEK][15] !== 't:bar' && a.all.cards[WEEK][15] === b.all.cards[WEEK][15]);
    }
  }

  // ── Nothing goes from the garden when two become one ───────────────────────
  {
    const rnd = G.chance(11), some = list => list[Math.floor(rnd() * list.length)];
    let more = 0;
    for (let i = 0; i < 60; i++) {
      const f = family(), two = [add(phone(), 'Mamma', 'Elsa'), add(phone(), 'Pappa', 'Elsa')];
      for (const x of two) for (let d = 0; d < 25; d++) {
        const day = S.plus(DAY, -d), w = S.week(day).key;
        for (const m of people(x)) for (let n = 0; n < 5; n++) eat(x, m, some(G.USUAL), day);
        // ("En ny smak för någon" is the one square that can be empty again: it may not have been the first time after all.)
        x.all.cards[w] ||= G.deal(x.all, day).map(k => (k === 't:ny' ? 't:sasong' : k));
      }
      const was = two.map(x => G.points(x.all));
      await f.sync(...two, ...two);
      const is = two.map(x => G.points(x.all));
      ok('the garden has got as many drops as the one that had most of them, or more', is[0] === is[1] && is[0] >= Math.max(...was), `${was} -> ${is}`);
      if (is[0] > Math.max(...was)) more++;
    }
    ok('(and nearly always more)', more > 50);
  }

  // ── A later page ───────────────────────────────────────────────────────────
  {
    // The scripts once more, with a page that knows one sort more.
    const at = ['veg', 'text', 'facts', 'store', 'game', 'family'].map(n => require.resolve(`../js/gronsaker-${n}.js`)), was = at.map(p => require.cache[p]);
    at.forEach(p => delete require.cache[p]);
    const V2 = require('../js/gronsaker-veg.js'), r = { ...V2.BY.broccoli, id: 'lotusrot', name: 'Lotusrot', words: [], at: V2.VEG.length };
    V2.VEG.push(r); V2.BY.lotusrot = r;
    const S2 = require('../js/gronsaker-store.js'), F2 = require('../js/gronsaker-family.js');
    at.forEach((p, i) => { if (was[i]) require.cache[p] = was[i]; else delete require.cache[p]; });
    const later = { store: S2, family: F2 };
    same('(one page knows it, and one does not)', [S.paged('Lotusrot'), S2.paged('Lotusrot')], [undefined, 'lotusrot']);

    const f = family(), a = add(own(phone(), 'Lotusrot', 'gron'), 'Elsa'), b = phone(), c = phone(S.fresh(), later);
    eat(a, 'Elsa', 'gurka Lotusrot', EVE); a.all.wish = [sort(a, 'Lotusrot')]; a.all.dishes = [{ id: S.newId('r'), name: 'Grytan', veg: [sort(a, 'Lotusrot')] }];
    await f.sync(a, b, c);
    same('a sort of their own that a later page knows by itself is that page\'s there, and their own on the others', [ids(c, 'Elsa', EVE), c.all.own, c.all.wish, c.all.dishes[0].veg, sorts(b)], [['gurka', 'lotusrot'], [], ['lotusrot'], ['lotusrot'], ['Lotusrot']]);
    S2.put(c.all, DAY, who(c, 'Elsa'), 'lotusrot');
    await f.sync(c, b, a, b);
    same('what is noted on either is the same sort on all of them', [on(a, 'Elsa'), on(b, 'Elsa')], [['Lotusrot'], ['Lotusrot']]);
    S2.put(c.all, EVE, who(c, 'Elsa'), 'lotusrot', false); undo(a, 'Elsa', 'Lotusrot');
    await f.sync(c, b, a, c);
    same('and so is what is taken back', [on(a, 'Elsa', EVE), on(b, 'Elsa', EVE), ids(c, 'Elsa', EVE), ids(c, 'Elsa')], [['Gurka'], ['Gurka'], ['gurka'], []]);
    ok('nothing goes to and fro between them', await rest(f, a, b, c));
    // The page is made new on a phone that has had the sort as its own.
    eat(a, 'Elsa', 'Lotusrot');
    await f.sync(a, b, c);
    const id = sort(b, 'Lotusrot'), b2 = Object.assign(phone(b.all, later), { kept: b.kept, device: b.device }), put = f.server.ver;
    same('a phone that gets a later page has the page\'s sort where its own was', [b2.all.own, ids(b2, 'Elsa'), JSON.stringify(b2.all).includes(id)], [[], ['lotusrot'], false]);
    await f.sync(b2, a, c);
    same('and nothing of it goes, on any phone', [on(a, 'Elsa'), sorts(a), ids(c, 'Elsa'), ids(b2, 'Elsa')], [['Lotusrot'], ['Lotusrot'], ['lotusrot'], ['lotusrot']]);
    ok('it is sent once at the most, and then all is at rest', f.server.ver - put <= 1 && await rest(f, b2, a, c));
    dropOwn(a, 'Lotusrot');
    await f.sync(a, b2, c);
    same('when it is removed where it is their own, it is as if they had never had it', [ids(b2, 'Elsa'), ids(c, 'Elsa')], [[], []]);
    S2.put(c.all, DAY, who(c, 'Elsa'), 'lotusrot');
    await f.sync(c, a, b2);
    same('and what is noted after that is the page\'s own sort, which the older page keeps without knowing it', [ids(a, 'Elsa'), ids(b2, 'Elsa'), await rest(f, a, b2, c)], [['lotusrot'], ['lotusrot'], true]);
    eat(a, 'Elsa', 'majs');
    await f.sync(a, c);
    same('and sends on', [ids(c, 'Elsa'), box(f).family[Object.keys(box(f).family)[0]].days[DAY]], [['lotusrot', 'majs'], { lotusrot: 1, majs: 1 }]);
  }

  // ── More than there is room for ────────────────────────────────────────────
  {
    const f = family(), names = k => Array.from({ length: 8 }, (_, i) => `${k}${i}`), a = add(phone(), ...names('A')), b = add(phone(), ...names('B'));
    for (const n of names('A')) eat(a, n, 'gurka'); for (const n of names('B')) eat(b, n, 'majs');
    await f.sync(a, b, a);
    same('of two large families everybody is there, on both phones', [people(a), people(b), Object.values(days(a)).every(d => d[DAY].length === 1)], [[...names('A'), ...names('B')], [...names('A'), ...names('B')], true]);
    ok('and they come to rest', await rest(f, a, b));
  }
  {
    const f = family(), a = add(phone(), 'Elsa'), b = add(phone(), 'Elsa');
    const fill = (here, from, id) => { for (let i = 0; i < 3000; i++) here.all.days[S.plus('2026-12-25', from - i)] = { [here.all.family[0].id]: [id] }; };
    fill(a, 0, 'gurka'); fill(b, -2000, 'morot');
    await f.sync(a, b, a);
    const kept = x => Object.keys(x.all.days).sort();
    same('of more days than are kept the latest are, the same on both', [kept(a).length, kept(a)[0], kept(b).length, kept(b)[0]], [4000, S.plus('2026-12-25', -3999), 4000, S.plus('2026-12-25', -3999)]);
    ok('and it does not go to and fro', await rest(f, a, b));
    eat(a, 'Elsa', 'gurka', '2026-12-26');
    await f.sync(a);
    same('(which nothing has to be taken in for)', a.said, 'even');
    a.all = S.sound(plain(a.all), ANIMALS);                       // the page is opened again
    await f.sync(a, b);
    same('nor when a new day pushes out the oldest', [kept(a).length, kept(a)[0], kept(b)[0], await rest(f, a, b)], [4000, S.plus('2026-12-25', -3998), S.plus('2026-12-25', -3998), true]);
  }

  // ── Whose garden it is: the mark ───────────────────────────────────────────
  {
    const f = family(), a = add(phone(), 'Mamma', 'Elsa'), b = phone();
    eat(a, 'Elsa', 'gurka', EVE);
    await f.sync(a, b);
    b.all = S.fresh();
    await f.sync(b, a);
    same('a phone whose browser has been emptied takes nothing away from the others, and gets it all back', [days(a), days(b)], Array(2).fill({ Mamma: {}, Elsa: { [EVE]: ['Gurka'] } }));
    const file = S.toFile(b.all);
    eat(b, 'Elsa', 'morot'); drop(a, 'Mamma');
    await f.sync(a, b, a);
    a.all = S.merge(a.all, S.fromFile(file).all);
    await f.sync(a, b);
    same('a file that is put together with what is here adds what it has, and takes nothing away', [people(b), days(b).Elsa], [['Elsa', 'Mamma'], { [EVE]: ['Gurka'], [DAY]: ['Morot'] }]);
    const c = phone(S.fromFile(file).all);
    await f.sync(c, a, b);
    same('nor does one that is read on a new phone', [days(a), days(c).Elsa], [{ Elsa: { [EVE]: ['Gurka'], [DAY]: ['Morot'] }, Mamma: {} }, { [EVE]: ['Gurka'], [DAY]: ['Morot'] }]);
    a.busy = true; eat(b, 'Elsa', 'tomat');
    await f.sync(b, a);
    same('while somebody is in the middle of something nothing changes', [a.said, on(a, 'Elsa')], ['waiting', ['Morot']]);
    a.busy = false;
    await f.sync(a);
    same('and then it does', [a.said, on(a, 'Elsa')], ['taken', ['Morot', 'Tomat']]);
  }

  // ── What is in a box may be anything ───────────────────────────────────────
  {
    const f = family(), a = add(phone(), 'Elsa');
    eat(a, 'Elsa', 'gurka');
    await f.sync(a);
    const d = box(f), q = Object.keys(d.family)[0];
    d.family[q].days['2026-02-31'] = { gurka: 1 }; d.family[q].days[DAY] = { 'e:g1': 1, 'e:g2': 1, '<b>': 1, 'e:okänd': 1, sellerirot9: 1, constructor: 1, e9: ['x'] };
    d.family.x = { name: ['Elsa'] }; d.family.y = { name: '<img src=x onerror=alert(1)>', animal: ['rav'], goal: '7', days: [], taste: 4 }; d.family.z = null;
    d.own = { p: { name: '  ' }, r: { name: 'Tång', colour: {}, kind: 3, n: -4 }, g1: { name: 'Gurkor' }, g2: { name: 'gurka' } }; d.dishes = { s: { name: 'Tom', veg: {} } }; d.dished = { tacos: 3, 'r:nej': { day: DAY, veg: { gurka: 1 } } }; d.cards = { [WEEK]: ['x'] };
    f.server.ver++;
    await f.sync(a);
    same('only what makes sense comes in: two sorts that are both the page\'s cucumber are that one, a sort of a later page is there, what nobody can read is not', [Object.keys(a.all.days), ids(a, 'Elsa')], [[DAY], ['gurka', 'sellerirot9']]);
    same('somebody without a name does not, and a strange one is a name like any other', a.all.family.map(m => [m.name, ANIMALS.includes(m.animal), m.goal]), [['Elsa', true, 5], ['<img src=x onerror=a', true, 5]]);
    same('nor an empty dish, a dish that is not there, or a card that is none', [a.all.own.map(o => [o.name, o.colour, o.kind, 'n' in o]), a.all.dishes, a.all.dished, a.all.cards], [[['Tång', 'gron', 'gront', false]], [], {}, {}]);
  }

  // ── Whatever is done, by three phones, in any order ────────────────────────
  {
    let n = 0;
    const some = (list, r) => list[Math.floor(r() * list.length)], NAMES = ['Mamma', 'Pappa', 'Elsa', 'Nils'], OWN = ['Tång', 'Kiwano', 'Rambutan'], DISH = ['Grytan', 'Soppan'];
    const anySort = (all, r) => (r() < 0.25 && all.own.length ? some(all.own, r).id : r() < 0.05 ? 'sellerirot9' : some(V.VEG, r).id), anyDay = r => S.plus(DAY, -Math.floor(r() * 9));
    const put = ({ all }, r, on) => { if (all.family.length) { const day = anyDay(r), m = some(all.family, r).id; S.put(all, day, m, on ? anySort(all, r) : some(S.eaten(all, day, m), r) || 'gurka', on); } };
    await tryPart({
      check: (what, got, want) => same(what, got, want), rounds: 60, page: () => phone(),
      adds: [
        ({ all }, r) => { const name = some(NAMES, r); if (!all.family.some(m => m.name === name)) all.family.push(S.member(name, some(ANIMALS, r))); },
        ...Array(4).fill((here, r) => put(here, r, true)),
        ({ all }, r) => { const name = some(OWN, r); if (!all.own.some(o => o.name === name)) all.own.push(S.own(name, 'gul', 'frukt')); },
        ({ all }, r) => { const name = some(DISH, r); if (!all.dishes.some(d => d.name === name)) all.dishes.push({ id: S.newId('r'), name, veg: [some(V.VEG, r).id] }); },
        ({ all }, r) => { S.dished(all, r() < 0.5 && all.dishes.length ? some(all.dishes, r).id : some(V.DISHES, r).id, anyDay(r), [some(V.VEG, r).id]); },
        ({ all }, r) => { const id = some(V.VEG, r).id; if (!all.wish.includes(id)) all.wish.push(id); },
        ({ all }, r) => { if (all.family.length) (all.taste[some(all.family, r).id] ||= {})[anySort(all, r)] = 1 + Math.floor(r() * 3); },
        ({ all }, r) => { const day = anyDay(r), w = S.week(day).key; if (all.family.length && !all.cards[w]) all.cards[w] = G.deal(all, day); },
        ({ all }, r) => { all.seen.push(`x${++n}`); all.here = all.family.slice(0, 1).map(m => m.id); if (all.family.length) all.set.who = some(all.family, r).id; },
      ],
      acts: [
        (here, r) => put(here, r, false), (here, r) => put(here, r, false),
        ({ all }, r) => { if (all.family.length) S.drop(all, some(all.family, r).id); },
        ({ all }, r) => { if (all.family.length) Object.assign(some(all.family, r), { goal: 1 + Math.floor(r() * 15), animal: some(ANIMALS, r) }); },
        ({ all }, r) => { if (all.family.length) some(all.family, r).week = 1 + Math.floor(r() * 60); if (S.weekly(all)) delete all.per; else all.per = 'week'; },
        here => { if (here.all.own.length) dropOwn(here, here.all.own[0].name); },
        ({ all }) => { all.dishes.pop(); }, ({ all }) => { all.wish.shift(); },
        ({ all }, r) => { const k = some(['gnotter', 'gfron', 'frukt', 'bar', 'kiwi'], r); all.off = all.off.includes(k) ? all.off.filter(x => x !== k) : [...all.off, k]; for (const w of Object.keys(all.cards)) G.mend(all, w); },
        ({ all }, r) => { const w = some(Object.keys(all.cards), r); if (w) G.swap(all, w, Math.floor(r() * 16), r); },
        here => { here.all = S.emptied(here.all); },
      ],
      // (Here all ids are the same one, so that a sort of their own is only that.)
      things: x => [
        ...Object.values(x.family).flatMap(m => [m.name, ...Object.entries(m.days).flatMap(([d, o]) => Object.keys(o).map(id => `${m.name} ${d} ${id.replace(/:.*/, '')}`)), ...Object.keys(m.taste).map(id => `${m.name} tycker ${id.replace(/:.*/, '')}`)]),
        ...Object.values(x.own).map(o => o.name), ...Object.values(x.dishes).map(d => d.name), ...Object.keys(x.wish), ...Object.keys(x.cards),
      ],
    });

    // And told by names, for all of them: what anybody has noted is there in the end, on every phone, and nothing that nobody has.
    const rnd = G.chance(7), all = here => Object.entries(days(here)).flatMap(([m, d]) => Object.entries(d).flatMap(([day, list]) => list.map(v => `${m} ${day} ${v}`))).sort();
    for (let round = 0; round < 40; round++) {
      const f = family(), three = [phone(), phone(), phone()], noted = new Set();
      for (let i = 0; i < 60; i++) {
        const here = some(three, rnd), name = some(NAMES, rnd), v = rnd() < 0.4 ? some(OWN, rnd) : some(G.USUAL, rnd), day = anyDay(rnd);
        if (rnd() < 0.3) { await f.sync(here); continue; }
        if (!people(here).includes(name)) add(here, name);
        if (OWN.includes(v) && !mine(here, v)) own(here, v);
        eat(here, name, v, day); noted.add(`${name} ${day} ${called(here)(sort(here, v))}`);
      }
      await f.sync(...three, ...three);
      for (const here of three) same('whatever anybody has noted is there in the end, on every phone, once, and nothing else', all(here), [...noted].sort());
      same('and nobody and nothing of theirs is there twice', three.map(here => [new Set(people(here)).size === here.all.family.length, new Set(sorts(here)).size === here.all.own.length]), Array(3).fill([true, true]));
      ok('and then they are at rest', await rest(f, ...three));
    }

    // And with people, sorts and dishes taken away and made again, gardens begun anew, and earlier days that come back.
    const told = here => new Set([...all(here), ...people(here), ...sorts(here), ...here.all.dishes.flatMap(d => [d.name, ...d.veg.map(v => `${d.name} ${called(here)(v)}`)])]), without = (a, b) => [...a].filter(x => !b.has(x));
    let times = 0;
    for (let round = 0; round < 120; round++) {
      const f = family(), three = [phone(), phone(), phone()];
      let then = null;
      for (let i = 0; i < 40; i++) {
        const here = some(three, rnd), name = some(NAMES, rnd), v = some(OWN, rnd), dish = some(DISH, rnd), what = rnd();
        if (what < 0.3) {
          if (!people(here).includes(name)) add(here, name);
          if (rnd() < 0.3 && !mine(here, v)) own(here, v);
          eat(here, name, mine(here, v) ? v : some(G.USUAL, rnd), anyDay(rnd));
        } else if (what < 0.36) { if (!here.all.dishes.some(d => d.name === dish)) here.all.dishes.push({ id: S.newId('r'), name: dish, veg: [some(G.USUAL, rnd)] }); }
        else if (what < 0.42) { if (people(here).includes(name)) drop(here, name); }
        else if (what < 0.46) { if (mine(here, v)) dropOwn(here, v); }
        else if (what < 0.49) here.all.dishes.pop();
        else if (what < 0.52) here.all = S.emptied(here.all);
        else if (what < 0.62 && f.server.box) {
          const g = family();
          f.earlier = plain(f.server.box); g.server.ver = 1; g.server.box = f.earlier; then = phone();
          await g.sync(then);
        } else if (what < 0.75 && then) {
          await f.sync(here, here);
          const was = told(here);
          if (await f.back(here)) times++;
          same('an earlier day that comes back takes nothing away, and all of it is there', [without(was, told(here)), without(told(then), told(here))], [[], []]);
        } else await f.sync(here);
      }
      ok('whatever is taken away, made again and brought back: they come to rest', await rest(f, ...three));
      same('with the same garden, and nobody and nothing in it twice', three.map(here => [...told(here)].sort()), Array(3).fill([...told(three[0])].sort()));
      ok('(by their names)', [people(three[0]), sorts(three[0]), three[0].all.dishes.map(d => d.name)].every(l => new Set(l).size === l.length));
    }
    ok('(and many days have come back)', times > 50, times);
  }
  ok('(the rules are given to family-merge.js as it takes them)', !!M.tree(phone().part.rules));
  console.log(`ok: ${checks} checks`);
})().catch(e => { console.error(e); process.exitCode = 1; });
