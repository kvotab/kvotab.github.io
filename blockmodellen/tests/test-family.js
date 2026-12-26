/* node blockmodellen/tests/test-family.js - what a pupil's devices share of
   what has been done and of the models drawn, and how two are put together.
   test-family.js 200 7 tries 200 rounds at random, from the seed 7. */
'use strict';

const G = require('../js/blockmodellen-game.js');
const O = require('../js/blockmodellen-own.js');
const P = require('../js/blockmodellen-problems.js');
const F = require('../js/blockmodellen-family.js');
const SYNC = require('../../family/js/family-sync.js');
const tryPart = require('../../family/tests/adapter.js');

const ROUNDS = Number(process.argv[2]) || 60, SEED = Number(process.argv[3]) || 1;
let failed = 0, count = 0;
function check(label, got, want) {
  count++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed++;
}
const plain = x => JSON.parse(JSON.stringify(x));
const sorted = x => Object.fromEntries(Object.entries(x).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

/* ── A page with nothing drawn ────────────────────────────────────────── */

/* What it keeps goes through the page's own check each time, as it does in a
   browser. part is given what blockmodellen.js gives it. */
function page(part, check1, raw) {
  const here = { store: check1(raw), busy: false };
  const keep = s => { here.store = check1(plain(s)); };
  here.part = part({ store: () => here.store, take: keep, save: () => keep(here.store), busy: () => here.busy });
  return here;
}
const pupil = raw => page(F.progress, G.validate, raw || null);
const drawer = raw => page(F.models, O.cleanShelf, raw || null);

/* What somebody does, as the page does it. */
const CTX = { units: P.UNITS.map(u => ({ id: u.id, lessons: u.lessons.map(l => l.id) })) };
const [LUNDI, MARDI, MERCREDI] = ['2026-12-21', '2026-12-22', '2026-12-23'];
const [ONE, TWO, THREE] = P.LESSONS.map(l => l.id);
const solve = (here, n, day = LUNDI, more = {}) => { for (let i = 0; i < n; i++) G.solved(here.store, day, { type: 'jmf', tid: 'jmf-mer', counts: true, first: true, ...more }, CTX); };
const lesson = (here, id, accuracy = 1, day = LUNDI, extra = {}) => G.finishLesson(here.store, id, accuracy, day, extra, CTX);
const exam = (here, right, day = LUNDI) => G.finishTest(here.store, right, 6, day, CTX);
/* "Börja om från början" */
const anew = here => { here.store = G.validate({ settings: here.store.settings, mark: here.store.mark }); };
/* "Flytta till en annan enhet": the link of one read in on another */
const move = (from, to, day = LUNDI) => { to.store = G.merge(to.store, G.uncarry(plain(G.carry(from.store))), day, CTX); };

const TODAY = '2026-12-25';
const model = (title, bits = 2) => O.clean({ title, rows: [{ name: 'Kim', bits, x: 0, mark: 0, names: [] }], values: { A: 12, 'A.b': '?' } });
const draw = (here, own, day = TODAY) => { here.store = O.shelve(here.store, own, day); return here.store.open; };
const redraw = (here, title, own, day = TODAY) => { Object.assign(here.store.list.find(e => e.own.title === title), { own, day }); };
const drop = (here, title) => { here.store.list = here.store.list.filter(e => e.own.title !== title); };
const titles = here => here.store.list.filter(e => !O.isBlank(e.own)).map(e => e.own.title);

/* The devices of a family where one pupil practises: sync() brings them in
   step, one after another, as family.js does. */
function family() {
  const server = { ver: 0, box: null };
  let n = 0;
  const newId = () => `id${9999 - ++n}`; // each before the last one, so that the order of ids is not the order of things
  const at = here => {
    here.kept = here.kept || new Map(); here.device = here.device || newId();
    const net = {
      get: async (box, not) => (server.ver && server.ver !== not ? { ver: server.ver, box: plain(server.box) } : { ver: server.ver }),
      put: async (box, ver, it, less) => {
        if (ver !== server.ver) return { ok: false, ver: server.ver, box: plain(server.box) };
        server.ver = ver + 1; server.box = plain(it); server.less = less;
        return { ok: true, ver: server.ver };
      },
      day: async () => [plain(server.then)],
    };
    return { device: here.device, newId, whose: 'kim', net, keep: { get: async b => here.kept.get(b) || null, put: async (b, it) => { here.kept.set(b, plain(it)); } } };
  };
  return {
    server,
    async sync(...pages) { for (const here of pages) here.said = await SYNC.run('box', here.part, at(here)); },
    back: here => SYNC.bringBack('box', here.part, at(here), 1),
    turnTo: async (here, whose) => (await SYNC.turnTo('box', here.part, { ...at(here), whose }))(),
  };
}
/* Devices that know each other, with what the first one has. */
async function known(...pages) { const f = family(); await f.sync(...pages, ...pages); return f; }

(async () => {
  /* ── What goes and what stays ───────────────────────────────────────── */
  {
    const a = pupil(), b = pupil({ settings: { pad: 'on', speech: false } });
    lesson(a, ONE, 1, LUNDI, { steps: true }); solve(a, 3); solve(a, 1, MARDI, { first: false }); exam(a, 4, MARDI);
    Object.assign(a.store.settings, { name: 'Kim', pron: 'hon', level: 3, way: 'draw', speech: true, pad: 'off' });
    a.store.open = { kind: 'lesson', id: TWO, type: null, level: 1, way: 'solve', day: MARDI, screens: [{ k: 'card', n: 0 }], i: 0, items: [], results: [], answers: {}, sketches: {} };
    const f = await known(a, b), { mark, settings, ...all } = plain(a.store), its = plain(b.store);
    check('all that has been done is on the other device', sorted(Object.fromEntries(Object.keys(all).map(k => [k, its[k]]))), sorted({ ...all, open: { ...all.open, day: null } }));
    check('with the name, and how hard the problems are to be', [its.settings.name, its.settings.pron, its.settings.level, its.settings.way], ['Kim', 'hon', 3, 'draw']);
    check('the number keys and the voice are each device\'s own', [a.store.settings.pad, a.store.settings.speech, its.settings.pad, its.settings.speech], ['off', true, 'on', false]);
    check('nor are they sent', /pad|speech|mark/.test(JSON.stringify(f.server.box.data)), false);
    check('or taken from what has come', (({ settings: s }) => [s.pad, s.speech])(b.part.into({ settings: { pad: 'off', speech: true } }, b.store)), ['on', false]);
    check('the store is known by its mark, which says whose it is', [mark.split('.')[0], its.mark.split('.')[0], mark === its.mark], ['kim', 'kim', false]);
    check('which is in no link', JSON.stringify(G.carry(a.store)).includes(mark), false);
    check('nothing changes the second time', await (async () => { const was = JSON.stringify([a.store, b.store, f.server.ver]); await f.sync(a, b, a); return [a.said, b.said, JSON.stringify([a.store, b.store, f.server.ver]) === was]; })(), ['even', 'even', true]);
    a.store.settings.name = ''; a.store.settings.level = 1;
    await f.sync(a, b);
    check('a name that is taken out is taken out', [b.store.settings.name, b.store.settings.level, b.store.settings.pron], ['', 1, 'hon']);
  }
  {
    const nothing = () => [G.blank(), O.cleanShelf(null)], is = how => { const [store, shelf] = nothing(); how(store, shelf); return F.untouched(store, shelf); };
    check('where nothing has been done nothing has been done', [is(() => {}), is(s => { s.settings.pad = 'on'; s.settings.speech = false; }), is((s, l) => { l.list.push({ id: 1, day: TODAY, own: O.blank() }); })], [true, true, true]);
    check('a problem, a name, a test begun or a model is something', [is(s => { G.solved(s, LUNDI, { wrong: true }, CTX); }), is(s => { s.settings.name = 'Kim'; }), is(s => { s.open = {}; }), is((s, l) => { l.list.push({ id: 1, day: TODAY, own: model('Sidan 1') }); })], [false, false, false, false]);
  }

  /* ── A lesson under way ─────────────────────────────────────────────── */
  const under = (id, i) => ({ kind: 'lesson', id, type: null, level: 1, way: 'solve', day: LUNDI, screens: [{ k: 'card', n: 0 }, { k: 'card', n: 1 }, { k: 'problem', mode: 'solve', tid: 'jmf-mer', seed: 5, own: null }], i, items: [], results: [], answers: {}, sketches: {} });
  const six = Array.from({ length: 6 }, (_, i) => ({ k: 'problem', mode: 'test', tid: 'jmf-mer', seed: 10 + i, own: null }));
  const testing = (i, answers, sketches = {}) => ({ kind: 'test', id: null, type: null, level: 1, way: 'solve', day: LUNDI, screens: six, i, items: [], results: [], answers, sketches });
  const practising = n => ({ ...testing(n, {}), kind: 'practice', type: 'jmf', items: Array(n).fill(true), results: Array.from({ length: n }, (_, i) => ({ n: i, how: 'first', answer: 7 })) });
  {
    const a = pupil(), b = pupil();
    a.store.open = under(ONE, 1);
    const f = await known(a, b), at = here => here.store.open && [here.store.open.id, here.store.open.i];
    check('a lesson that is left on one device can be gone on with on another', at(b), [ONE, 1]);
    b.store.open = under(ONE, 2);
    await f.sync(b, a);
    check('from where it has come since', at(a), [ONE, 2]);
    a.store.open = null; lesson(a, ONE);
    await f.sync(a, b);
    check('and when it is done it is so on both', [at(a), at(b), b.store.lessons[ONE].times], [null, null, 1]);
    a.store.open = under(TWO, 1); b.store.open = under(THREE, 2);
    await f.sync(a, b, a);
    check('of two that are begun at the same time there is one, the same on both', [at(a), at(b)], [[THREE, 2], [THREE, 2]]);
    a.store.open = null; b.store.open = under(THREE, 1);
    await f.sync(a, b, a);
    check('one that is gone on with is not over because it is over elsewhere', [at(a), at(b)], [[THREE, 1], [THREE, 1]]);
    a.store.open = testing(3, { 0: 5, 1: 6, 2: 7 });
    await f.sync(a, b);
    b.store.open.day = MARDI; a.store.open = null; exam(a, 4, MARDI);
    await f.sync(b, a, b);
    check('but one that has only been looked at there, on another day, is over', [a.store.open, b.store.open], [null, null]);
    const both = async (first, second) => { const c = pupil(), d = pupil(), two = await known(c, d); c.store.open = first; d.store.open = second; await two.sync(c, d, c); return [c, d].map(here => here.store.open.kind); };
    const test = testing(2, { 0: 5, 1: 6 }), looked = under(ONE, 0);
    check('one that has only been looked at does not take the place of a test with answers in it', [await both(test, looked), await both(looked, test)], Array(2).fill(['test', 'test']));
    check('nor does a practice: what was answered in that is counted already', [await both(test, practising(4)), await both(practising(4), test)], Array(2).fill(['test', 'test']));
    check('but it does that of a test without an answer', [await both(testing(2, {}), practising(4)), await both(practising(4), testing(0, {}))], Array(2).fill(['practice', 'practice']));
  }
  {
    // The same one gone on with on both, without contact.
    const a = pupil(), b = pupil(), at = here => (({ i, answers, sketches }) => [i, answers, sketches])(plain(here.store.open));
    a.store.open = testing(1, { 0: 5 }, { 0: 'abc' });
    const f = await known(a, b);
    a.store.open = testing(3, { 0: 5, 1: 6, 2: 7 }, { 0: 'abc', 2: 'def' }); b.store.open = testing(5, { 0: 4, 5: 9 }, { 0: 'abc', 5: 'ghi' });
    await f.sync(a, b, a);
    check('a test has what is answered and drawn on either', [at(a), at(b)], Array(2).fill([3, { 0: 4, 1: 6, 2: 7, 5: 9 }, { 0: 'abc', 2: 'def', 5: 'ghi' }]));
    a.store.open = testing(2, { 0: 4, 1: 6, 5: 9 }); b.store.open = testing(1, { 0: 4, 1: 8, 2: 7, 5: 9 });
    await f.sync(a, b, a);
    check('but not an answer that has been taken out', [at(a)[1], at(b)[1]], Array(2).fill({ 0: 4, 1: 8, 5: 9 }));
    const of = here => [here.store.open.kind, here.store.open.i, here.store.open.results.length, here.store.open.items.length];
    a.store.open = practising(1); await f.sync(a, b);
    a.store.open = practising(4); b.store.open = practising(2);
    await f.sync(a, b, a);
    check('a practice goes on from where it has come furthest', [of(a), of(b)], Array(2).fill(['practice', 4, 4, 4]));
    a.store.open = practising(5); delete a.store.mark;     // an older copy of the page has saved it
    await f.sync(a, b);
    check('also where it is not known that the two have met', [of(a), of(b)], Array(2).fill(['practice', 5, 5, 5]));
    a.store.open = null; await f.sync(a, b);
    const other = { ...testing(1, { 0: 3 }), screens: six.map(s => ({ ...s, seed: s.seed + 50 })) };
    a.store.open = other; b.store.open = testing(2, { 1: 8, 2: 9 });
    await f.sync(a, b, a);
    check('two tests with other problems in them are not put together', [at(a), at(b)], Array(2).fill([2, { 1: 8, 2: 9 }, {}]));
  }

  /* ── Both at the same time ──────────────────────────────────────────── */
  {
    const a = pupil(), b = pupil();
    solve(a, 10); lesson(a, ONE, 0.5);
    const f = await known(a, b);
    solve(a, 3); solve(a, 1, LUNDI, { first: false, tid: 'jmf-x' }); lesson(a, ONE, 1);
    solve(b, 3); solve(b, 2, LUNDI, { type: 'brak', tid: 'brak-x' }); lesson(b, ONE, 0.8);
    await f.sync(a, b, a);
    check('what two have solved on the same day is added up', [a.store.solved, a.store.days, b.store.solved], [19, { [LUNDI]: 19 }, 19]);
    check('so are the tries of a kind, and those that were right', sorted(plain(b.store.types)), { brak: { tries: 2, right: 2 }, jmf: { tries: 17, right: 16 } });
    check('a lesson has the most stars, and all the times', plain([a.store.lessons[ONE], b.store.lessons[ONE]]), Array(2).fill({ stars: 3, times: 3 }));
    solve(a, 3, MARDI); solve(b, 3, MARDI); lesson(a, TWO, 1, MARDI); lesson(b, TWO, 0.5, MARDI);
    await f.sync(a, b, a);
    check('a day, and a lesson, that is new to both is added up too', plain([a.store.days[MARDI], b.store.days[MARDI], a.store.solved, b.store.lessons[TWO], a.store.types.jmf.tries]), [6, 6, 25, { stars: 3, times: 2 }, 23]);
    check('the lesson after which the next one comes is one that is done', [a.store.last, b.store.last], [TWO, TWO]);
  }
  {
    // A badge has the day it was earned first; what was missed is tricky until it is solved.
    const a = pupil(), b = pupil();
    solve(a, 2, LUNDI, { first: false, tid: 'x' }); solve(a, 1, LUNDI, { first: false, tid: 'y' });
    const f = await known(a, b);
    lesson(a, ONE, 1, MERCREDI); lesson(b, TWO, 1, MARDI, { hard: true });
    solve(a, 1, MERCREDI, { tid: 'x' }); solve(a, 1, MERCREDI, { tid: 'z', first: false }); solve(b, 1, MARDI, { tid: 'z', first: false }); solve(b, 1, MARDI, { tid: 'w', first: false });
    for (const [here, day] of [[a, MARDI], [b, MERCREDI]]) solve(here, 1, day, { tid: 'v', first: false });
    await f.sync(a, b, a);
    check('a badge has the earliest day', [a.store.badges.first, b.store.badges.first, b.store.badges.three], [MARDI, MARDI, MARDI]);
    check('what one has solved is no longer tricky for the other, and what one has missed is', plain([sorted(a.store.tricky), sorted(b.store.tricky)]), Array(2).fill({ v: MARDI, w: MARDI, y: LUNDI, z: MARDI }));
    check('a badge that no count tells of can be had from either', plain([a.store.flags, b.store.flags].map(sorted)), Array(2).fill({ again: true, hard: true }));
  }
  {
    // Right the first time, in a row.
    const row = async (first, ofA, ofB) => {
      const a = pupil(), b = pupil();
      solve(a, first);
      const f = await known(a, b);
      for (const [here, list] of [[a, ofA], [b, ofB]]) for (const right of list) solve(here, 1, LUNDI, { first: right });
      await f.sync(a, b, a);
      return [a.store.run.now, a.store.run.best, b.store.run.now, b.store.run.best];
    };
    check('a row goes on on both', await row(2, [1, 1], [1]), [5, 5, 5, 5]);
    check('and gives its badge when something is done', await (async () => { const a = pupil(), b = pupil(), f = await known(a, b); solve(a, 3); solve(b, 2); await f.sync(a, b, a); const had = 'run5' in a.store.badges; lesson(a, ONE); return [had, 'run5' in a.store.badges]; })(), [false, true]);
    check('one that is missed ends it', await row(4, [0, 1], [1]), [2, 5, 2, 5]);
    check('and the best row stays', await row(4, [1, 1, 0], [0]), [0, 6, 0, 6]);
    check('on both, too', await row(4, [0, 1, 1], [0, 1]), [1, 4, 1, 4]);
  }

  /* ── The days in a row ──────────────────────────────────────────────── */
  {
    const a = pupil(), b = pupil(), f = await known(a, b);
    solve(a, 1, LUNDI); solve(b, 1, MARDI); solve(a, 1, MERCREDI);
    check('two who practise every other day', [a.store.streak.count, b.store.streak.count], [1, 1]);
    await f.sync(a, b, a);
    check('have practised every day', plain([a.store.streak, b.store.streak]), Array(2).fill({ count: 3, last: MERCREDI, best: 3 }));
    solve(b, 1, '2026-12-24');
    await f.sync(b, a);
    check('and go on from there', plain([a.store.streak, G.streakNow(a.store, '2026-12-24')]), [{ count: 4, last: '2026-12-24', best: 4 }, 4]);
  }
  {
    const a = pupil(), b = pupil();
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) solve(a, 1, day);
    const f = await known(a, b);
    solve(a, 1, '2026-12-05'); solve(b, 1, MARDI);
    await f.sync(a, b, a);
    check('a row that has been broken does not go on, but is the best one', plain([a.store.streak, b.store.streak]), Array(2).fill({ count: 1, last: MARDI, best: 3 }));
    check('a row whose days are not known is as long as it says', G.joinStreak({ count: 4, last: MARDI, best: 6 }, { count: 1, last: LUNDI, best: 1 }, {}), { count: 4, last: MARDI, best: 6 });
  }
  {
    // On one of them the clock was two months ahead for a day.
    const a = pupil(), b = pupil(), now = day => [a, b].map(here => G.streakNow(here.store, day));
    for (const day of [LUNDI, MARDI, '2027-03-01', MERCREDI]) solve(a, 1, day);
    const f = await known(a, b);
    check('a day after today is not the end of the row, here or there', now(MERCREDI), [3, 3]);
    solve(b, 1, '2026-12-24');
    await f.sync(b, a);
    solve(a, 1, '2026-12-25'); solve(b, 1, '2026-12-25');
    await f.sync(a, b, a);
    check('and it goes on on both', now('2026-12-25'), [5, 5]);
    check('also when that day comes', await (async () => { for (let day = '2026-12-26'; day < '2027-03-01'; day = G.addDays(day, 1)) solve(b, 1, day); await f.sync(a, b, a); return now('2027-03-01'); })(), [71, 71]);
  }
  {
    // More days than are kept.
    const a = pupil(), b = pupil();
    let day = '2025-06-01';
    for (let i = 0; i < 450; i++, day = G.addDays(day, 1)) solve(a, 1, day);
    const f = await known(a, b);
    check('a row that is longer than the days that are kept is the same on a new device', [Object.keys(b.store.days).length, b.store.streak.count, b.store.solved], [400, 450, 450]);
    solve(a, 1, day); solve(b, 2, day); solve(b, 1, G.addDays(day, 1)); solve(a, 1, G.addDays(day, 2));
    await f.sync(a, b, a);
    check('and goes on over the days of both', [a.store.streak.count, b.store.streak.count, a.store.solved, Object.keys(b.store.days).length, b.store.days[day]], [453, 453, 455, 400, 3]);
    check('nor does the family keep more days', Object.keys(f.server.box.data.done.days).length, 400);
    check('the days that there is no more room for do not come and go', await (async () => { const was = f.server.ver; await f.sync(a, b, a, b); return [a.said, b.said, f.server.ver === was]; })(), ['even', 'even', true]);
  }

  /* ── The tests ──────────────────────────────────────────────────────── */
  {
    const a = pupil(), b = pupil(), of = here => here.store.tests.map(t => `${t.day.slice(8)}: ${t.right}`);
    exam(a, 5); exam(a, 5);
    const f = await known(a, b);
    check('two tests of one day with the same result are two', of(b), ['21: 5', '21: 5']);
    exam(a, 5); exam(b, 5); exam(b, 2); exam(a, 6, MARDI);
    await f.sync(a, b, a);
    check('and one more on each is two more', [of(a), of(b)], Array(2).fill(['21: 5', '21: 5', '21: 5', '21: 5', '21: 2', '22: 6']));
    for (let i = 0; i < 12; i++) { exam(a, i % 7, MERCREDI); exam(b, i % 5, '2026-12-24'); }
    await f.sync(a, b, a, b, a);
    check('the last twenty are kept, the same ones on both', [a.store.tests.length, of(a).filter(t => t < '24').length, JSON.stringify(of(a)) === JSON.stringify(of(b)), a.said, b.said], [20, 8, true, 'even', 'even']);
    check('nor does the family keep more', f.server.box.data.tests.length, 20);
  }

  /* ── Begun anew ─────────────────────────────────────────────────────── */
  {
    const a = pupil(), b = pupil();
    solve(a, 8, LUNDI); solve(a, 4, MARDI); lesson(a, ONE); exam(a, 3); a.store.settings.name = 'Kim'; solve(a, 1, MARDI, { tid: 'x', first: false });
    const f = await known(a, b), { mark } = a.store;
    b.store.open = { kind: 'practice', id: null, type: 'mix', level: 1, way: 'solve', day: MARDI, screens: [{ k: 'problem', mode: 'solve', tid: 'jmf-mer', seed: 5, own: null }], i: 0, items: [], results: [], answers: {}, sketches: {} };
    anew(a);
    check('to begin anew keeps the mark, or nobody else would hear of it', a.store.mark, mark);
    await f.sync(a, b);
    const { settings, open, mark: m2, ...left } = plain(b.store), { settings: s2, open: o2, ...empty } = plain(G.blank());
    check('everything goes on the other device', sorted(left), sorted(empty));
    check('but for the name, and the lesson under way there', [settings.name, !!open], ['Kim', true]);
  }
  {
    const a = pupil(), b = pupil();
    solve(a, 8, LUNDI); solve(a, 4, MARDI); lesson(a, ONE, 1, MARDI); exam(a, 3, MARDI);
    const f = await known(a, b);
    anew(a); solve(a, 1, MERCREDI);
    solve(b, 2, MERCREDI); lesson(b, TWO, 1, MERCREDI); exam(b, 3, MARDI);
    await f.sync(a, b, a);
    const want = { solved: 3, days: { [MERCREDI]: 3 }, streak: 1, types: { jmf: { tries: 3, right: 3 } }, lessons: [TWO], tests: 1, last: TWO, run: 3 };
    check('one begins anew while the other goes on: what is new is there, all of it, and nothing else', [a, b].map(({ store: s }) => ({ solved: s.solved, days: sorted(s.days), streak: s.streak.count, types: s.types, lessons: Object.keys(s.lessons), tests: s.tests.length, last: s.last, run: s.run.best })), [want, want]);
  }
  for (const first of ['who begins anew', 'who goes on']) {
    const a = pupil(), b = pupil();
    solve(a, 8); lesson(a, ONE); lesson(a, ONE);
    const f = await known(a, b);
    anew(a); solve(b, 2); lesson(b, ONE, 0.8);
    await (first === 'who goes on' ? f.sync(b, a, b) : f.sync(a, b, a));
    check(`one begins anew while the other goes on with the same lesson, the same day: what has been done since is there (${first} is heard first)`, [a, b].map(({ store: s }) => [s.solved, s.days, s.types, s.lessons]), Array(2).fill([2, { [LUNDI]: 2 }, { jmf: { tries: 2, right: 2 } }, { [ONE]: { stars: 3, times: 1 } }]));
  }
  {
    const a = pupil(), b = pupil();
    solve(a, 10); lesson(a, ONE); lesson(a, ONE); exam(a, 6); exam(a, 6); exam(a, 6);
    const f = await known(a, b);
    for (const here of [a, b]) { anew(here); solve(here, 2, MARDI); lesson(here, ONE, 1, MARDI); exam(here, 6, MARDI); }
    await f.sync(a, b, a);
    check('both begin anew: what each has done since is added up', [a, b].map(({ store: s }) => [s.solved, s.days, s.types.jmf.tries, s.lessons[ONE].times, s.tests.length, s.streak.count, s.run.now]), Array(2).fill([4, { [MARDI]: 4 }, 4, 2, 2, 1, 2]));
  }

  {
    // What comes and goes by itself: a lesson under way, and a setting that is as it was from the start again.
    const a = pupil(), b = pupil();
    a.store.open = under(ONE, 1); a.store.settings.way = 'draw';
    const f = await known(a, b);
    f.server.then = plain(f.server.box);
    a.store.open = null; lesson(a, ONE); a.store.settings.way = 'solve';
    await f.sync(a, b);
    check('that a lesson is over, or a setting as it was from the start, is no loss, and an earlier day does not bring them back', [f.server.less, await f.back(a), a.store.open, a.store.settings.way, b.store.open], [0, false, null, 'solve', null]);
  }

  {
    // By mistake, and the family has what there was on another day.
    const a = pupil(), b = pupil();
    solve(a, 8, LUNDI); lesson(a, ONE, 1, LUNDI); exam(a, 3, LUNDI); a.store.settings.name = 'Kim';
    const f = await known(a, b);
    f.server.then = plain(f.server.box);
    anew(a); a.store.settings.name = 'Kimmen';
    await f.sync(a, b);
    solve(b, 2, MARDI);
    await f.sync(b, a);
    check('what was there comes back, with what has been done since', [await f.back(a), a.store.solved, sorted(a.store.days), a.store.lessons[ONE], a.store.tests.length, a.store.settings.name, a.store.streak.count], [true, 10, { [LUNDI]: 8, [MARDI]: 2 }, { stars: 3, times: 1 }, 1, 'Kimmen', 2]);
    solve(b, 1, MARDI);
    await f.sync(a, b, a);
    check('on all devices, and nothing twice', [a, b].map(({ store: s }) => [s.solved, sorted(s.days), s.types.jmf.tries, s.tests.length, s.streak.count]), Array(2).fill([11, { [LUNDI]: 8, [MARDI]: 3 }, 9, 1, 2]));
    check('and that is all there was', await f.back(a), false);
  }

  /* ── The first meeting ──────────────────────────────────────────────── */
  const before = () => {
    const a = pupil(), b = pupil();
    solve(a, 5, LUNDI); solve(a, 2, MARDI); lesson(a, ONE, 0.8); lesson(a, ONE, 0.5); exam(a, 4); exam(a, 4); solve(a, 1, MARDI, { tid: 'x', first: false }); a.store.settings.name = 'Kim';
    solve(b, 3, LUNDI); solve(b, 6, MERCREDI, { type: 'brak' }); lesson(b, ONE, 1, MARDI); lesson(b, THREE, 0.5, MERCREDI); exam(b, 4); b.store.settings.name = 'Ki'; b.store.settings.pron = 'hon';
    return [a, b];
  };
  {
    const [a, b] = before(), f = await known(a, b);
    const want = [{ [LUNDI]: 5, [MARDI]: 3, [MERCREDI]: 6 }, 14, [3, 2], [ONE, THREE].sort(), { brak: { tries: 6, right: 6 }, jmf: { tries: 8, right: 7 } }, 2, { x: MARDI }, 3, 'Kim', 'hon'];
    check('two devices with something from before: all days and lessons of both, and nothing counted twice', [a, b].map(({ store: s }) => [sorted(s.days), s.solved, [s.lessons[ONE].stars, s.lessons[ONE].times], Object.keys(s.lessons).sort(), sorted(s.types), s.tests.length, s.tricky, s.streak.count, s.settings.name, s.settings.pron]), [want, want]);
    b.store = G.validate({ ...plain(b.store), mark: undefined }); // an older copy of the page has saved it
    solve(b, 1, MERCREDI);
    await f.sync(b, a);
    check('a store that has lost its mark meets the family for the first time, and nothing is doubled', [a.store.solved, a.store.days[MERCREDI], a.store.tests.length], [15, 7, 2]);
    b.store = G.blank();
    await f.sync(b, a);
    check('a browser that has forgotten everything takes nothing away, and gets all of it back', [a.store.solved, b.store.solved, b.store.settings.name], [15, 15, 'Kim']);
  }

  {
    // How many tries, and how many of them were right, belong together.
    const a = pupil(), b = pupil();
    solve(a, 5); solve(a, 5, LUNDI, { first: false }); solve(b, 8); lesson(b, TWO);
    await known(a, b);
    check('where only the one has done a lesson the next one comes after that', [a.store.last, b.store.last], [TWO, TWO]);
    check('a kind that both have tried before they met: as the one has it who has tried more', plain([a.store.types, b.store.types]), Array(2).fill({ jmf: { tries: 10, right: 5 } }));
  }

  /* ── The link to another device ─────────────────────────────────────── */
  {
    const a = pupil(), b = pupil();
    solve(a, 10); exam(a, 4); exam(a, 4);
    const f = await known(a, b);
    solve(a, 5, MARDI); exam(a, 5, MARDI); lesson(a, ONE, 1, MARDI);
    await f.sync(a); // b has not heard of it
    move(a, b);
    check('what is read from a link: the same person\'s, but not the store the family knows', b.store.mark, 'kim.');
    await f.sync(b, a, b);
    check('what the family has already is not counted once more', [a, b].map(({ store: s }) => [s.solved, s.days, s.types.jmf.tries, s.lessons[ONE].times, s.tests.length, s.streak.count]), Array(2).fill([15, { [LUNDI]: 10, [MARDI]: 5 }, 15, 1, 3, 2]));
    check('and it is known again after that', [b.store.mark.split('.')[1] !== '', a.said, b.said], [true, 'even', 'even']);
    const old = pupil();
    solve(old, 4, MERCREDI); lesson(old, TWO); exam(old, 1, MERCREDI); exam(old, 1, MERCREDI);
    move(old, b); move(old, b);
    await f.sync(b, a);
    check('what only the link has comes to all, once', [a.store.solved, a.store.days[MERCREDI], Object.keys(a.store.lessons).sort(), a.store.tests.map(t => t.right)], [19, 4, [ONE, TWO].sort(), [4, 4, 5, 1, 1]]);
    const alone = pupil();
    move(old, alone);
    check('without a family there is no mark', 'mark' in alone.store, false);
  }

  /* ── Somebody else plays here ───────────────────────────────────────── */
  {
    const a = pupil({ settings: { pad: 'on' } }), m = drawer(), f = await known(a), g = await known(m);
    solve(a, 5); a.store.settings.name = 'Kim'; draw(m, model('Sidan 1')); draw(m, O.blank());
    a.store.open = { kind: 'lesson', id: ONE, type: null, level: 1, way: 'solve', day: LUNDI, screens: [{ k: 'card', n: 0 }], i: 0, items: [], results: [], answers: {}, sketches: {} };
    await f.sync(a); await g.sync(m);
    const { box } = f.server;
    f.server.ver = g.server.ver = 0; f.server.box = g.server.box = null; // Bo has no boxes yet
    await f.turnTo(a, 'bo'); await g.turnTo(m, 'bo');
    check('they begin from the beginning, with the number keys of the device', [a.store.solved, a.store.settings.name, a.store.open, a.store.settings.pad, m.store.list, a.store.mark.split('.')[0], m.store.mark.split('.')[0]], [0, '', null, 'on', [], 'bo', 'bo']);
    f.server.ver = 9; f.server.box = box; a.kept.clear();
    await f.turnTo(a, 'kim');
    check('and Kim goes on where Kim was, in a lesson too', [a.store.solved, a.store.settings.name, a.store.open && a.store.open.id], [5, 'Kim', ONE]);
  }

  /* ── The models ─────────────────────────────────────────────────────── */
  {
    const a = drawer(), b = drawer();
    draw(a, model('Sidan 1')); draw(a, model('Sidan 2')); draw(b, model('Läxan', 5)); draw(b, O.blank());
    const mine = b.store.open;
    const f = await known(a, b);
    check('the models of both are on both, in the same order', [titles(a), titles(b)], [['Läxan', 'Sidan 2', 'Sidan 1'], ['Läxan', 'Sidan 2', 'Sidan 1']].map(() => titles(a)));
    check('all three of them', titles(a).slice().sort(), ['Läxan', 'Sidan 1', 'Sidan 2']);
    check('as they were drawn', [a, b].map(x => O.same(x.store.list.find(e => e.own.title === 'Läxan').own, model('Läxan', 5))), [true, true]);
    check('a blank one is no business of the others, and is what is on the board still', [a.store.list.length, b.store.list.length, b.store.open === mine, O.isBlank(b.store.list[0].own), Object.keys(f.server.box.data.shelf.models).length], [3, 4, true, true, 3]);
    check('nothing but the models is sent', [Object.keys(f.server.box.data), sorted(f.server.box.data.shelf).models !== undefined, [...new Set(Object.values(f.server.box.data.shelf.models).flatMap(e => Object.keys(e)))].sort(), Object.keys(f.server.box.data.shelf).sort()], [['shelf'], true, ['day', 'own'], ['models', 'order']]);
    draw(a, model('Sidan 3')); drop(a, 'Sidan 1');
    await f.sync(a, b);
    check('a new one comes first, and one that is taken away goes', [titles(b)[0], titles(b).includes('Sidan 1'), titles(b).length], ['Sidan 3', false, 3]);
    redraw(b, 'Sidan 2', model('Sidan 2', 7));
    await f.sync(b, a);
    check('one that is drawn on is drawn on, and stands where it stood', [titles(a), a.store.list.find(e => e.own.title === 'Sidan 2').own.rows[0].bits], [titles(b), 7]);
    check('nothing changes the second time', await (async () => { const was = JSON.stringify([a.store, b.store]); await f.sync(a, b, a); return [a.said, b.said, JSON.stringify([a.store, b.store]) === was]; })(), ['even', 'even', true]);
    const gone = a.store.list[0].id;
    drop(a, 'Sidan 3');
    const next = draw(a, model('Sidan 4'));
    check('a new one has a number that nobody has had', next !== gone && !b.store.list.some(e => e.id === next), true);
    await f.sync(a, b);
    check('so that it is not taken for the one that is gone', titles(b).slice().sort(), ['Läxan', 'Sidan 2', 'Sidan 4']);
  }
  {
    // Drawn on in two places: whose drawing is it that goes?
    const a = drawer(), b = drawer();
    draw(a, model('Sidan 1')); draw(a, model('Sidan 2'));
    const f = await known(a, b);
    for (const { store: s } of [a, b]) s.open = s.list[1].id;
    redraw(a, 'Sidan 1', model('Sidan 1', 3), '2026-12-24'); redraw(b, 'Sidan 1', model('Sidan 1', 4), '2026-12-25');
    await f.sync(a, b, a);
    const bits = here => here.store.list.map(e => [e.own.title, e.own.rows[0].bits]);
    check('two who have drawn on the same model: neither drawing is lost, and none is a mixture', [bits(a), bits(b)], Array(2).fill([['Sidan 2', 2], ['Sidan 1', 4], ['Sidan 1', 3]]));
    check('and each has its own drawing on the board', [a, b].map(({ store: s }) => s.list.find(e => e.id === s.open).own.rows[0].bits), [3, 4]);
    redraw(a, 'Sidan 2', model('Sidan 2', 6), '2026-12-26'); redraw(b, 'Sidan 2', model('Sidan 2', 6), '2026-12-27');
    await f.sync(a, b, a, b, a);
    check('the same drawing is one, whichever day', [titles(a), a.store.list[0].day, a.said, b.said], [['Sidan 2', 'Sidan 1', 'Sidan 1'], '2026-12-27', 'even', 'even']);
    drop(a, 'Sidan 2'); redraw(b, 'Sidan 2', model('Sidan 2', 9));
    await f.sync(a, b, a);
    check('one that is taken away while it is drawn on stays, and in its place', [bits(a)[0], bits(b)[0]], [['Sidan 2', 9], ['Sidan 2', 9]]);
    drop(a, 'Sidan 2'); draw(b, model('Sidan 3'));
    await f.sync(a, b, a);
    const { models: all, order } = f.server.box.data.shelf;
    check('one that is gone is nowhere', [titles(a), titles(b), order.slice().sort()], [...Array(2).fill(['Sidan 3', 'Sidan 1', 'Sidan 1']), Object.keys(all).sort()]);
  }
  {
    // Twice on the same one.
    const a = drawer(), b = drawer();
    draw(a, model('Sidan 1'));
    const f = await known(a, b), bits = here => here.store.list.map(e => e.own.rows[0].bits);
    for (const n of [3, 5]) {
      Object.assign(a.store.list[0], { own: model('Sidan 1', n), day: '2026-12-24' }); Object.assign(b.store.list[0], { own: model('Sidan 1', n + 1), day: TODAY });
      await f.sync(a, b, a);
    }
    check('nor is any drawing lost when it happens again', [bits(a), bits(b)], Array(2).fill([6, 5, 3]));
  }
  {
    // Two that are the same in every way, and the second one is on the board.
    const a = drawer(), b = drawer();
    draw(a, model('Kopia')); draw(a, model('Kopia'));
    const f = await known(a, b), { id } = a.store.list[1];
    a.store.open = id;
    draw(b, model('Sidan 1'));
    await f.sync(b, a);
    check('what is on the board stays there', [a.store.list.length, a.store.open === id], [3, true]);
  }
  {
    // The first meeting.
    const a = drawer(), b = drawer();
    draw(a, model('Gammal'), '2026-10-01'); draw(a, model('Samma'), '2026-11-01'); draw(a, model('Ny'), '2026-12-20');
    const twin = model('Samma'); twin.values = { 'A.b': '?', A: 12 };
    draw(b, twin, '2026-11-02'); draw(b, model('Samma', 9), '2026-11-03'); draw(b, model('Äldst'), '2026-09-01');
    await known(a, b);
    check('the same model on two devices is one, another of the same name is another, and the oldest are last', [titles(a), titles(b), a.store.list.find(e => e.own.title === 'Samma' && e.own.rows[0].bits === 2).day], [...Array(2).fill(['Ny', 'Samma', 'Samma', 'Gammal', 'Äldst']), '2026-11-02']);
    const c = drawer(), d = drawer();
    draw(c, model('Läxan', 2)); draw(d, model('Läxan', 5));
    await known(c, d);
    check('two that are only called the same are two', [c, d].map(here => here.store.list.map(e => e.own.rows[0].bits).sort()), [[2, 5], [2, 5]]);
  }
  {
    // More than there is room for.
    const a = drawer(), b = drawer();
    for (let i = 0; i < 30; i++) { draw(a, model(`a${i}`), G.addDays('2026-10-01', 2 * i)); draw(b, model(`b${i}`), G.addDays('2026-10-01', 2 * i + 1)); }
    const f = await known(a, b);
    check('two full shelves: the latest thirty, the same ones on both', [titles(a).length, titles(a)[0], titles(a)[29], JSON.stringify(titles(a)) === JSON.stringify(titles(b))], [30, 'b29', 'a15', true]);
    check('and none is lost', Object.keys(f.server.box.data.shelf.models).length, 60);
    check('it comes to rest', await (async () => { await f.sync(a, b, a, b); return [a.said, b.said]; })(), ['even', 'even']);
    for (const t of ['b29', 'a29', 'b28']) drop(a, t);
    await f.sync(a, b, a);
    check('when some go the others come', [titles(a).length, titles(b)[29], Object.keys(f.server.box.data.shelf.models).length], [30, 'b13', 57]);
    draw(b, O.blank());
    await f.sync(b, a);
    check('a blank one on the board takes up a place: the page lets go of the last one, as always', [titles(b).length, titles(a).length, titles(a).includes('b13')], [29, 30, false]);
    draw(b, model('Ny'), TODAY);
    await f.sync(b, a, b);
    check('a new one is first on both', [titles(a)[0], titles(b)[0], titles(a).length, titles(b).length], ['Ny', 'Ny', 30, 30]);
  }
  {
    // Emptied by mistake.
    const a = drawer(), b = drawer();
    draw(a, model('Sidan 1'), '2027-03-01'); draw(a, model('Sidan 2')); // the clock was ahead when the first was drawn
    const f = await known(a, b);
    f.server.then = plain(f.server.box);
    const gone = a.store.list.find(e => e.own.title === 'Sidan 2'), { id } = gone;
    gone.own = O.blank();
    await f.sync(a, b);
    check('one that is emptied is gone', [titles(b), a.store.list.length], [['Sidan 1'], 2]);
    check('what the family had on another day comes back', [await f.back(a), titles(a).slice().sort(), a.store.list.filter(e => e.id === id).length, a.store.list.length], [true, ['Sidan 1', 'Sidan 2'], 1, 3]);
    await f.sync(a, b);
    check('on all devices', titles(b).slice().sort(), ['Sidan 1', 'Sidan 2']);
    redraw(a, 'Sidan 1', model('Sidan 1', 8));
    check('and nothing that is there is changed by it', [await f.back(a), a.store.list.find(e => e.own.title === 'Sidan 1').own.rows[0].bits, titles(a).length], [false, 8, 2]);
    b.store.list.find(e => e.own.title === 'Sidan 2').own = O.blank();
    check('also one that has just been emptied', [await f.back(b), titles(b).slice().sort(), b.store.list.length], [true, ['Sidan 1', 'Sidan 2'], 3]);
  }
  {
    // Taken away by mistake, both, but the family has only heard of the one.
    const a = drawer(), b = drawer();
    draw(a, model('Sidan 1'));
    const f = await known(a, b);
    draw(b, model('Sidan 2')); draw(b, model('Sidan 3'));
    await f.sync(b, a);
    f.server.then = plain(f.server.box);
    drop(a, 'Sidan 2'); await f.sync(a); drop(a, 'Sidan 3');
    check('two that are gone come back, each with a number of its own', [await f.back(a), titles(a), new Set(a.store.list.map(e => e.id)).size], [true, ['Sidan 1', 'Sidan 3', 'Sidan 2'], 3]);
  }
  {
    // An earlier day, where the shelf is nearly full.
    const a = drawer(), b = drawer();
    for (let i = 1; i <= 30; i++) draw(a, model(`Sidan ${i}`), G.addDays('2026-10-01', i));
    const f = await known(a, b);
    f.server.then = plain(f.server.box);
    for (const t of ['Sidan 30', 'Sidan 29', 'Sidan 28']) drop(a, t);
    draw(a, model('Sidan 31'));
    await f.sync(a, b);
    const was = titles(b);
    check('as many come back as there is room for, and nothing goes for them', [await f.back(b), was.length, titles(b)], ['some', 28, [...was, 'Sidan 30', 'Sidan 29']]);
    await f.sync(b, a, b);
    check('on both', [titles(a), b.said], [titles(b), 'even']);
  }
  {
    // A link with a model in it, and an old copy of the page.
    const a = drawer(), b = drawer();
    draw(a, model('Sidan 1'));
    const f = await known(a, b), { mark } = a.store;
    draw(a, O.decode(O.encode(model('Från en länk'))));
    check('a model from a link: the shelf is the same shelf, with one more', a.store.mark, mark);
    await f.sync(a, b);
    check('which all get', titles(b), ['Från en länk', 'Sidan 1']);
    b.store = O.cleanShelf({ list: [], open: null });
    await f.sync(b, a);
    check('a browser that has forgotten its models gets them back', [titles(a), titles(b)], Array(2).fill(['Från en länk', 'Sidan 1']));
    check('a shelf that is broken has no mark, so that nothing is taken for removed', ['mark' in O.cleanShelf({ mark: 'kim.x' }), 'mark' in O.cleanShelf({ mark: 'kim.x', list: [] }), 'mark' in O.cleanShelf({ mark: 'x'.repeat(81), list: [] })], [false, true, false]);
  }

  /* ── A box from another version of the page ─────────────────────────── */
  {
    const a = pupil(), b = pupil();
    solve(a, 3); lesson(a, ONE);
    const f = await known(a, b), { data } = f.server.box;
    data.lessons[ONE].fastest = 12; data.lessons['later-1'] = { stars: 2, times: 1 }; data.types.nysort = { tries: 4, right: 4 }; data.something = { new: 1 };
    f.server.ver++;
    lesson(a, ONE, 1, MARDI); solve(a, 1, MARDI);
    await f.sync(a, b);
    check('what a later version of the page has put there is left there', [f.server.box.data.lessons[ONE], !!f.server.box.data.lessons['later-1'], f.server.box.data.types.nysort, f.server.box.data.something], [{ stars: 3, times: 2, fastest: 12 }, true, { tries: 4, right: 4 }, { new: 1 }]);
    const odd = [null, 'x', 7, [], {}, { __proto__: null, x: null }, { solved: 'x', days: 'x', streak: 7 }, { days: { [LUNDI]: -1, x: 2 } }, { models: { a: null, b: 'x', c: { own: 7 } }, order: 'x' }, [null, { day: 5 }]];
    const wrong = [];
    for (const kind of [pupil, drawer]) {
      for (const key of ['lessons', 'types', 'done', 'run', 'badges', 'flags', 'tricky', 'tests', 'settings', 'last', 'shelf']) {
        for (const x of odd) {
          const c = kind(), g = await known(c), act = () => (kind === pupil ? (solve(c, 1), lesson(c, ONE), exam(c, 3)) : draw(c, model('Sidan 1')));
          act(); await g.sync(c); act();
          g.server.box.data[key] = x; g.server.ver++;
          try { await g.sync(c, c); kind().part.into(g.server.box.data, kind().store, SYNC.Ids({}, () => 'x')); } catch (e) { wrong.push(`${key} = ${JSON.stringify(x)}: ${e.message}`); }
        }
      }
    }
    check('a box with something odd in it does not stop the sharing', wrong, []);
    const e = title => ({ day: TODAY, own: model(title) }), into = shelf => F.models({ store: () => null }).into({ shelf }, O.cleanShelf(null), SYNC.Ids({}, () => 'x')).list.map(x => x.own.title);
    check('models that the order does not name come last, the same way whichever way they lie', [into({ models: { c: e('c'), a: e('a'), b: e('b') }, order: ['b', 'x'] }), into({ models: { a: e('a'), b: e('b'), c: e('c') }, order: ['b'] })], [['b', 'a', 'c'], ['b', 'a', 'c']]);
    const [blank, holed] = [{ day: TODAY, own: O.blank() }, e('b')];
    holed.own.rows.push({}); delete holed.own.rows[1];
    check('a blank one is left out, and a row that is not there is a row', into({ models: { a: blank, b: holed }, order: ['a', 'b'] }), ['b']);
    const { random } = Math;
    let n = 0;
    Math.random = () => (n++ >> 1) / 99; // each number twice
    check('two models never get the same number', into({ models: { a: e('a'), b: e('b'), c: e('c') }, order: ['a', 'b', 'c'] }), ['a', 'b', 'c']);
    Math.random = random;
  }

  /* ── Anything, in any order ─────────────────────────────────────────── */
  const any = (list, rnd) => list[Math.floor(rnd() * list.length)];
  const some = rnd => `2026-12-${10 + Math.floor(rnd() * 14)}`;
  let n = 0;
  await tryPart({
    page: () => pupil(), check: (what, ...a) => check(`what is done: ${what}`, ...a), rounds: ROUNDS, seed: SEED,
    adds: [
      (here, rnd) => solve(here, 1 + Math.floor(rnd() * 4), some(rnd), { type: any(G.KINDS, rnd), tid: `t${++n % 60}`, first: rnd() < 0.7 }),
      (here, rnd) => lesson(here, any(P.LESSONS, rnd).id, rnd(), some(rnd), { hard: rnd() < 0.1, mixed: rnd() < 0.1 }),
      (here, rnd) => { here.store.settings.level = any([1, 2, 3], rnd); here.store.settings.name = any(['Kim', 'Bo', ''], rnd); here.store.settings.pad = any(G.PADS, rnd); },
      (here, rnd) => { here.store.flags[any(G.FLAGS, rnd)] = true; },
    ],
    acts: [(here, rnd) => exam(here, Math.floor(rnd() * 7), some(rnd)), here => anew(here), here => { here.store.settings.name = ''; }, (here, rnd) => { here.store.open = rnd() < 0.4 ? null : rnd() < 0.5 ? under(any([ONE, TWO], rnd), Math.floor(rnd() * 4)) : testing(Math.floor(rnd() * 6), Object.fromEntries(six.map((_, i) => [i, Math.floor(rnd() * 9)]).filter(() => rnd() < 0.5))); }, (here, rnd) => { const [t] = Object.keys(here.store.tricky); if (t) solve(here, 1, some(rnd), { tid: t }); }],
    things: box => [...Object.keys(box.lessons), ...Object.keys(box.done.days), ...Object.keys(box.badges).map(k => `märket ${k}`), ...Object.keys(box.flags), ...Object.keys(box.types)],
  });
  const more = (here, rnd) => { if (titles(here).length < 9) draw(here, model(`Sidan ${++n}`, 1 + Math.floor(rnd() * 9)), some(rnd)); };
  const change = [
    (here, rnd) => { const t = any(titles(here), rnd); if (t) drop(here, t); },
    (here, rnd) => { const t = any(titles(here), rnd); if (t) redraw(here, t, model(rnd() < 0.5 ? t : `Sidan ${++n}`, 1 + Math.floor(rnd() * 9)), some(rnd)); },
  ];
  // A blank one takes up a place, and is on one device only: so one run has blank ones, and the other more than there is room for.
  for (const [name, adds, acts] of [
    ['models', [more, here => { if (here.store.list.length < 9) draw(here, O.blank()); }], [...change, (here, rnd) => { const e = any(here.store.list, rnd); if (e) { here.store.open = e.id; if (rnd() < 0.5) e.own = O.blank(); } }]],
    ['full shelves', [more], [...change, (here, rnd) => { for (let i = 0; i < 25; i++) draw(here, model(`Sidan ${++n}`), some(rnd)); }]],
  ]) await tryPart({ page: () => drawer(), check: (what, ...a) => check(`${name}: ${what}`, ...a), rounds: ROUNDS, seed: SEED, adds, acts, things: box => Object.values(box.shelf.models).map(e => e.own.title) });

  /* Three devices that are never sure that what they sent has arrived: in the
     end every problem is counted, and none twice. */
  {
    let seed = SEED;
    const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 16777216; };
    const wrong = [];
    for (let round = 0; round < ROUNDS; round++) {
      const pages = [pupil(), pupil(), pupil()], f = await known(...pages);
      const done = { solved: 0, days: {}, tries: 0, right: 0, times: 0, tests: [] };
      const cut = { on: true };
      const { sync } = f, lossy = async here => {
        // The server has it, and the device never hears of it.
        const { put } = here.part, was = f.server.ver;
        if (cut.on && rnd() < 0.3) {
          const real = Object.getOwnPropertyDescriptor(f.server, 'ver');
          let armed = false;
          Object.defineProperty(f.server, 'ver', { configurable: true, enumerable: true, get: () => { if (armed) { armed = false; throw new Error('cut'); } return real.value; }, set: v => { real.value = v; armed = true; } });
          try { await sync(here); } catch (e) { if (e.message !== 'cut') throw e; }
          Object.defineProperty(f.server, 'ver', { ...real, value: real.value });
        } else await sync(here);
        return [put, was];
      };
      for (let i = 0; i < 60; i++) {
        const here = any(pages, rnd), day = some(rnd), what = rnd();
        if (what < 0.35) { const first = rnd() < 0.6, k = 1 + Math.floor(rnd() * 3); solve(here, k, day, { first }); done.solved += k; done.days[day] = (done.days[day] || 0) + k; done.tries += k; if (first) done.right += k; }
        else if (what < 0.45) { lesson(here, any([ONE, TWO], rnd), rnd(), day); done.times++; done.days[day] = done.days[day] || 0; }
        else if (what < 0.5 && done.tests.length < 20) { const right = Math.floor(rnd() * 3); exam(here, right, day); done.tests.push(`${day} ${right}`); done.days[day] = done.days[day] || 0; }
        else await lossy(here);
      }
      cut.on = false;
      await sync(...pages, ...pages, ...pages);
      for (const { store: s } of pages) {
        const t = s.types.jmf || { tries: 0, right: 0 };
        const got = { solved: s.solved, days: sorted(s.days), tries: t.tries, right: t.right, times: Object.values(s.lessons).reduce((a, l) => a + l.times, 0), tests: s.tests.map(x => `${x.day} ${x.right}`).sort() };
        const want = { ...done, days: sorted(done.days), tests: done.tests.slice().sort() };
        if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push([got, want]);
      }
    }
    check('three devices, with answers lost on the way: every problem, day, lesson and test is counted once', wrong.slice(0, 1), []);
  }

  console.log(`\n${count - failed} of ${count} checks passed`);
  process.exitCode = failed ? 1 : 0;
})();
