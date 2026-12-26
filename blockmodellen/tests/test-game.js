/* Stars, days in a row, badges and what is kept, in Node:

     node blockmodellen/tests/test-game.js
*/
'use strict';

process.env.TZ = 'Europe/Stockholm';           // where the pupil's days begin an hour or two before Greenwich's

const G = require('../js/blockmodellen-game.js');
const P = require('../js/blockmodellen-problems.js');
const UNITS = P.UNITS.map(u => ({ id: u.id, lessons: u.lessons.map(l => l.id) }));

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}

check('stars: 90 % and up three, 70 % two, below one', [1, 0.9, 0.89, 0.7, 0.69, 0].map(G.stars), [3, 3, 2, 2, 1, 1]);
check('days are the pupil\'s own, from midnight to midnight', [new Date(2026, 10, 25, 23, 59), new Date(2026, 10, 26, 0, 30), new Date(2026, 6, 1, 1, 30)].map(G.dayKey), ['2026-11-25', '2026-11-26', '2026-07-01']);
check('a day later, across a month', G.addDays('2026-11-30', 1), '2026-12-01');

/* What was stored can be anything. */
check('nothing stored: a blank store', G.validate(null), G.blank());
check('rubbish stored: a blank store', G.validate('x'), G.blank());
const bad = G.validate({
  solved: -4, days: { '2026-11-25': 3, 'not a day': 9, '__proto__': 1 }, streak: { count: 5, last: 'yesterday', best: 'a lot' },
  lessons: { 'delhel-1': { stars: 7, times: 2 }, '<img>': { stars: 3 } }, types: { jmf: { tries: 3, right: 9 }, nope: { tries: 1, right: 1 } },
  badges: { first: '2026-11-25', fake: 12 }, flags: { steps: 'yes', built: true }, run: { now: 3, best: 1 },
  settings: { name: '  lisa<script> ', pron: 'den', speech: 'no', level: 4, way: 'x', pad: true },
  tricky: { 'jm-fler': '2026-11-20', 'li-dela': 'today', '<b>': '2026-11-20' }, tests: [{ day: '2026-11-21', right: 9, of: 6 }, { day: 'x', right: 1, of: 2 }, { day: '2026-11-22', right: 1, of: 0 }, 7],
  open: { kind: 'lesson', id: 'jmf-2', screens: [{ k: 'problem', mode: 'solve', tid: 'jm-fler', seed: -1 }], i: 0 },
});
check('a negative count is none', bad.solved, 0);
check('only days are kept', Object.keys(bad.days), ['2026-11-25']);
check('days in a row without a last day are none', [bad.streak.count, bad.streak.best], [0, 0]);
check('stars at most three, lessons only by their names', bad.lessons, { 'delhel-1': { stars: 3, times: 2 } });
check('right never more than tried, only known kinds', bad.types, { jmf: { tries: 3, right: 3 } });
check('only badges with a day', bad.badges, { first: '2026-11-25' });
check('only flags that are true', bad.flags, { built: true });
check('the best run is at least the run now', bad.run, { now: 3, best: 3 });
check('a name is letters only, with a capital', bad.settings.name, 'Lisascript');
check('settings out of range are the defaults', [bad.settings.pron, bad.settings.speech, bad.settings.level, bad.settings.way, bad.settings.pad], ['hen', true, 1, 'solve', 'auto']);
check('settings in range are kept', (() => { const t = G.validate({ settings: { pron: 'hon', speech: false, level: 3, way: 'draw', pad: 'off' } }).settings; return [t.pron, t.speech, t.level, t.way, t.pad]; })(), ['hon', false, 3, 'draw', 'off']);
check('what was missed: known names and days only', bad.tricky, { 'jm-fler': '2026-11-20' });
check('tests: with a day, never more right than there were', bad.tests, [{ day: '2026-11-21', right: 6, of: 6 }]);
check('a run with a problem that can not be made is no run', bad.open, null);
check('names: spaces, hyphens and å ä ö kept, 20 letters at most', [G.cleanName('anna-karin'), G.cleanName('Åsa'), G.cleanName('x'.repeat(30)).length, G.cleanName(42)], ['Anna-karin', 'Åsa', 20, '']);

/* Days in a row. */
const s = G.blank();
G.solved(s, '2026-11-20', { type: 'jmf', counts: true, first: true }, { units: UNITS });
check('the first day: one day in a row', [G.streakNow(s, '2026-11-20'), s.streak.best], [1, 1]);
G.solved(s, '2026-11-20', { type: 'jmf', counts: true, first: false }, { units: UNITS });
check('the same day again: still one', s.streak.count, 1);
G.solved(s, '2026-11-21', { type: 'brak', counts: true, first: true }, { units: UNITS });
G.solved(s, '2026-11-22', { type: 'brak', counts: true, first: true }, { units: UNITS });
check('three days running: three in a row', [s.streak.count, G.streakNow(s, '2026-11-23')], [3, 3]);
check('a day missed: the count is over, as of the day after', G.streakNow(s, '2026-11-24'), 0);
G.solved(s, '2026-11-25', { type: 'jmf', counts: true, first: true }, { units: UNITS });
check('and starts again at one, the best kept', [s.streak.count, s.streak.best], [1, 3]);
for (const [what, wrong] of [['two months ahead', '2027-01-20'], ['a day ahead', '2026-11-23'], ['years behind', '2020-01-01']]) {
  const t = G.blank(), row = ['2026-11-20', '2026-11-21', wrong, '2026-11-22', '2026-11-22'].map(d => { G.solved(t, d); return G.streakNow(t, d); });
  check(`a clock that was ${what} for a day does not end the row`, [row.filter((_, i) => i !== 2), G.streakNow(t, '2026-11-23'), G.solved(t, '2026-11-23').streak.after, t.streak.best], [[1, 2, 3, 3], what === 'a day ahead' ? 4 : 3, 4, 4]);
}
check('problems solved, by day', [s.solved, s.days['2026-11-20'], s.days['2026-11-25']], [5, 2, 1]);
check('kinds: tried and right the first time', s.types, { jmf: { tries: 3, right: 2 }, brak: { tries: 2, right: 2 } });
check('a problem drawn as help, or in a lesson that draws, is no try', (() => { const t = G.blank(); G.solved(t, '2026-11-25', { type: 'jmf', counts: false }); return t.types; })(), {});
check('the run of firsts: broken by a miss', [s.run.now, s.run.best], [3, 3]);
check('a kind the pupil misses often is a kind to practise', (() => { const t = G.blank(); for (const f of [false, false, true]) G.solved(t, '2026-11-25', { type: 'rest', counts: true, first: f }); for (let i = 0; i < 4; i++) G.solved(t, '2026-11-25', { type: 'jmf', counts: true, first: true }); return G.weakTypes(t); })(), ['rest']);
check('but not after one try, or two', [1, 2, 3].map(n => { const t = G.blank(); for (let i = 0; i < n; i++) G.solved(t, '2026-11-25', { type: 'rest', counts: true, first: false }); return G.weakTypes(t); }), [[], [], ['rest']]);

/* Lessons and badges. */
const b = G.blank();
let res = G.finishLesson(b, 'start-1', 0.8, '2026-11-25', {}, { units: UNITS });
check('a lesson: its stars and the first time', [res.stars, res.best, res.firstTime], [2, 2, true]);
check('the first lesson is a badge', res.badges.map(x => x.id), ['first']);
res = G.finishLesson(b, 'start-1', 0.5, '2026-11-25', {}, { units: UNITS });
check('a worse go keeps the best stars', [res.stars, res.best, b.lessons['start-1']], [1, 2, { stars: 2, times: 2 }]);
res = G.finishLesson(b, 'start-2', 1, '2026-11-25', { steps: true }, { units: UNITS });
check('the eight steps without a slip, and three stars', res.badges.map(x => x.id).sort(), ['steps', 'three']);
check('a badge once only', G.finishLesson(b, 'start-2', 1, '2026-11-25', { steps: true }, { units: UNITS }).badges, []);
for (const u of UNITS) G.finishLesson(b, u.lessons[0], 1, '2026-11-25', {}, { units: UNITS });
check('a lesson in every chapter', !!b.badges.units, true);
check('not yet every fraction lesson with three stars', !!b.badges.brak, false);
for (const u of UNITS.filter(x => x.id === 'brak' || x.id === 'rest')) for (const id of u.lessons) G.finishLesson(b, id, 1, '2026-11-25', {}, { units: UNITS });
check('every fraction lesson with three stars', !!b.badges.brak, true);
const c = G.blank();
for (let i = 0; i < 10; i++) G.solved(c, '2026-11-25', { type: 'lika', counts: true, first: true, built: i === 3 }, { units: UNITS });
check('ten solved, five in a row, a model drawn alone', ['solved10', 'run5', 'built'].map(id => !!c.badges[id]), [true, true, true]);
check('every badge has words and a picture', G.BADGES.every(x => x.title && x.how && x.icon), true);
check('badge ids are unique', new Set(G.BADGES.map(x => x.id)).size, G.BADGES.length);

/* The lesson done last says where to go on. */
const la = G.blank();
G.finishLesson(la, 'jmf-1', 1, '2026-12-01', {}, { units: UNITS });
G.finishLesson(la, 'start-1', 1, '2026-12-02', {}, { units: UNITS });
check('the lesson done last is noted', [G.blank().last, la.last], [null, 'start-1']);
check('and kept, but not one that has not been done', [G.validate(JSON.parse(JSON.stringify(la))).last, G.validate({ last: 'brak-1', lessons: { 'jmf-1': { stars: 1, times: 1 } } }).last, G.validate({ last: 7 }).last], ['start-1', null, null]);
check('it does not go along to another device: that one has its own', [G.uncarry(G.carry(la)).last, G.merge(la, G.uncarry(G.carry(b)), '2026-12-02', { units: UNITS }).last], [null, 'start-1']);

/* The day is noted, problems or not. */
const t0 = G.blank();
G.finishLesson(t0, 'start-1', 1, '2026-12-01', {}, { units: UNITS });
check('a day with a lesson of cards alone is a day too', t0.days, { '2026-12-01': 0 });
G.solved(t0, '2026-12-01', { type: 'jmf', tid: 'jm-fler', counts: true, first: true });
check('and its problems are counted on it', t0.days, { '2026-12-01': 1 });
const long = G.blank();
for (let i = 0; i < 420; i++) G.touch(long, G.addDays('2025-01-01', i));
check('four hundred days are kept, the oldest go', [Object.keys(long.days).length, Object.keys(long.days).sort()[0], long.streak.count], [400, G.addDays('2025-01-01', 20), 420]);

/* Problems missed, to come back to. */
const k = G.blank();
G.solved(k, '2026-12-01', { type: 'jmf', tid: 'jm-fler', counts: true, first: false });
G.solved(k, '2026-12-02', { type: 'jmf', tid: 'jm-farre', counts: true, first: false });
G.solved(k, '2026-12-03', { type: 'jmf', tid: 'jm-fler', counts: true, first: false });
G.solved(k, '2026-12-03', { type: 'lika', tid: 'li-dela', counts: false, first: false });
G.solved(k, '2026-12-03', { type: 'lika', tid: 'li-ggr', counts: true, first: true });
check('a problem missed is noted, with the first day; one drawn step by step, or right, is not', k.tricky, { 'jm-fler': '2026-12-01', 'jm-farre': '2026-12-02' });
check('the one missed longest ago comes first', G.trickyList(k), ['jm-fler', 'jm-farre']);
check('solved without help it is gone, and there is a badge for that', [G.solved(k, '2026-12-04', { type: 'jmf', tid: 'jm-fler', counts: true, first: true }).badges.map(x => x.id).includes('again'), G.trickyList(k)], [true, ['jm-farre']]);

/* A test. */
const q = G.blank();
for (let i = 0; i < 6; i++) G.solved(q, '2026-12-05', { type: 'brak', tid: 'br-del', counts: true, first: i !== 2, wrong: i === 2 });
check('a problem wrong in a test is tried and missed, and not solved', [q.solved, q.types.brak, q.days['2026-12-05'], Object.keys(q.tricky)], [5, { tries: 6, right: 5 }, 5, []]);
let ft = G.finishTest(q, 5, 6, '2026-12-05', { units: UNITS });
check('a test handed in is kept, and is a badge', [q.tests, ft.badges.map(x => x.id), q.flags.allright], [[{ day: '2026-12-05', right: 5, of: 6 }], ['test'], undefined]);
ft = G.finishTest(q, 6, 6, '2026-12-06', { units: UNITS });
check('all right is another', ft.badges.map(x => x.id), ['allright']);
for (let i = 0; i < 30; i++) G.finishTest(q, i % 6, 6, '2026-12-07');
check('the last twenty tests are kept', [q.tests.length, q.tests[19].right], [20, 5]);
check('a lesson of harder problems is a badge', G.finishLesson(G.blank(), 'jmf-4', 0.5, '2026-12-05', { hard: true }, { units: UNITS }).badges.map(x => x.id).includes('hard'), true);

/* The run under way. */
const open = {
  kind: 'lesson', id: 'jmf-3', type: null, level: 2, way: 'solve', day: '2026-12-22',
  screens: [{ k: 'card', n: 0 }, { k: 'order' }, { k: 'problem', mode: 'solve', tid: 'jm-farre', seed: 77, own: { name: 'Lisa', pron: 'hon' } }, { k: 'problem', mode: 'mixed', tid: 'jm-fler', seed: 5, own: null }],
  i: 3, items: [true, false], results: [{ n: 2, how: 'later', answer: 12 }], answers: { 2: 12 }, sketches: { 2: 'eyJyIjpbXX0' },
};
const withOpen = more => G.validate({ open: Object.assign(JSON.parse(JSON.stringify(open)), more) }).open;
check('a run under way comes back as it was', withOpen({}), open);
check('all its screens done is a run to finish', withOpen({ i: 4 }).i, 4);
check('and one that can not be gone on with is none', [
  { kind: 'game' }, { i: 5 }, { i: -1 }, { i: 1.5 }, { screens: [] }, { screens: 'x' }, { id: null }, { id: '<b>' },
  { screens: [{ k: 'problem', mode: 'solve', tid: 'jm-fler', seed: 0 }] }, { screens: [{ k: 'problem', mode: 'cheat', tid: 'jm-fler', seed: 1 }] }, { screens: [{ k: 'video' }] }, { screens: [null] },
  { screens: Array.from({ length: 41 }, () => ({ k: 'order' })) },
].map(withOpen), Array(13).fill(null));
check('what is odd in it is dropped, and the run is kept', (() => { const o = withOpen({ day: 'now', level: 9, way: 5, items: 'x', results: [{ n: 0, how: 'first' }, { n: 2, how: 'magic' }, { n: 3, how: 'help', answer: 'x' }], answers: { 2: 'x', 9: 1, 3: 4 }, sketches: { 1: 'a b', 2: 7, 3: 'ab-_9', 9: 'ab', 0: 'x'.repeat(6001) } }); return [o.day, o.level, o.way, o.items, o.results, o.answers, o.sketches]; })(), [null, 1, 'solve', [], [{ n: 3, how: 'help', answer: null }], { 3: 4 }, { 3: 'ab-_9' }]);
check('a practice needs no lesson', withOpen({ kind: 'practice', id: undefined, type: 'jmf' }).type, 'jmf');

/* To another device and back. */
const full = G.validate({
  lessons: Object.fromEntries(UNITS.flatMap(u => u.lessons).map((id, i) => [id, { stars: 1 + i % 3, times: 1 + i % 9 }])),
  types: Object.fromEntries(G.KINDS.map((x, i) => [x, { tries: 50 + i, right: 30 + i }])), solved: 2000,
  days: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [G.addDays('2026-06-01', i), i % 14])),
  streak: { count: 200, last: '2026-12-17', best: 200 }, run: { now: 3, best: 21 }, badges: Object.fromEntries(G.BADGES.map(x => [x.id, '2026-11-30'])),
  flags: Object.fromEntries(G.FLAGS.map(x => [x, true])), tricky: { 'jm-fler': '2026-12-01' }, tests: Array.from({ length: 20 }, () => ({ day: '2026-12-10', right: 4, of: 6 })), settings: { name: 'Lisa' }, open,
});
const carried = JSON.stringify(G.carry(full));
check('everything done goes in a link of a length that can be sent', carried.length < 4500, true);
check('the name, the settings and the run under way stay at home', /Lisa|jm-farre|settings/.test(carried), false);
const there = G.uncarry(JSON.parse(carried));
check('and is the same on the other side, but for days older than ninety', [there.lessons, there.types, there.solved, there.streak, there.run, there.badges, there.flags, there.tricky, there.tests, Object.keys(there.days).length], [full.lessons, full.types, full.solved, full.streak, full.run, full.badges, full.flags, full.tricky, full.tests, 90]);
check('what is no such thing is refused', [G.uncarry(null), G.uncarry({}), G.uncarry([1]), G.uncarry({ v: 2 })], [null, null, null, null]);
check('and what is odd in it is dropped', (() => { const x = G.uncarry({ v: 1, l: ['jmf-1.3', 'jmf-2.9.1', '<b>.1.1', 5], t: 'x', s: -3, d: ['20261201.4', '2026.1', 'x'], r: 7, b: ['first.20261201', 'x.y'], f: ['built', 'admin'], k: [null], p: [[1], ['2026-12-01', 1, 6]] }); return [x.lessons, x.solved, x.days, x.badges, x.flags, x.tests]; })(),
  [{ 'jmf-1': { stars: 3, times: 0 }, 'jmf-2': { stars: 3, times: 1 } }, 0, { '2026-12-01': 4 }, { first: '2026-12-01' }, { built: true }, [{ day: '2026-12-01', right: 1, of: 6 }]]);
const pad = G.blank(), dator = G.blank();
pad.settings.name = 'Lisa';
for (const d of ['2026-12-01', '2026-12-02', '2026-12-05']) G.solved(pad, d, { type: 'jmf', tid: 'jm-fler', counts: true, first: true });
for (const d of ['2026-12-03', '2026-12-04']) G.solved(dator, d, { type: 'jmf', tid: 'jm-farre', counts: true, first: false });
G.finishLesson(pad, 'jmf-1', 0.5, '2026-12-05', {}, { units: UNITS });
G.finishLesson(dator, 'jmf-1', 1, '2026-12-04', {}, { units: UNITS });
G.finishLesson(dator, 'jmf-2', 0.8, '2026-12-04', {}, { units: UNITS });
G.finishLesson(pad, 'lika-1', 1, '2026-12-05', {}, { units: UNITS });
G.finishLesson(dator, 'lika-1', 0.5, '2026-12-04', {}, { units: UNITS });
G.finishTest(dator, 5, 6, '2026-12-04', { units: UNITS });
const joined = G.merge(pad, G.uncarry(JSON.parse(JSON.stringify(G.carry(dator)))), '2026-12-05', { units: UNITS });
check('put together: the best stars, every lesson, every day', [joined.lessons, Object.keys(joined.days), joined.solved], [{ 'jmf-1': { stars: 3, times: 1 }, 'lika-1': { stars: 3, times: 1 }, 'jmf-2': { stars: 2, times: 1 } }, ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'], 5]);
check('days on two devices make one row, and its badge', [joined.streak, !!joined.badges.streak3], [{ count: 5, last: '2026-12-05', best: 5 }, true]);
check('a badge both have is from the first of the two days, whichever has the link', [joined, G.merge(dator, G.uncarry(JSON.parse(JSON.stringify(G.carry(pad)))), '2026-12-05', { units: UNITS })].map(x => x.badges.first), ['2026-12-04', '2026-12-04']);
check('and a test done on one is there, once', joined.tests, [{ day: '2026-12-04', right: 5, of: 6 }]);
check('the name here is kept, and the stores put together are as they were', [joined.settings.name, pad.solved, dator.solved, Object.keys(pad.days).length], ['Lisa', 3, 2, 3]);
check('the same link once more adds nothing', G.merge(joined, G.uncarry(JSON.parse(JSON.stringify(G.carry(dator)))), '2026-12-05', { units: UNITS }), joined);
check('nor does a store put together with itself', G.merge(full, G.uncarry(JSON.parse(carried)), '2026-12-17', { units: UNITS }), full);

/* What is kept comes back the same. */
check('stored and read back: the same store', G.validate(JSON.parse(JSON.stringify(b))), b);
check('and a full one', G.validate(JSON.parse(JSON.stringify(full))), full);

console.log(`\n${checks - failures.length} of ${checks} checks passed.`);
process.exit(failures.length ? 1 : 0);
