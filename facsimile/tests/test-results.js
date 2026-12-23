#!/usr/bin/env node
/*
  What facsimile-results.js works out of a run once it has ended.

  The observables: worked out at each point with the constants as they stood
  there, which an event may have changed on the way -- a run ends with the last
  of them, and to use those for the whole of it is to report, for a rod that
  stopped leaking after 400 hours, that it never leaked.

  The account: how much each reaction has turned over by each time. It is held
  against answers known in closed form, against species put into the model to
  count a reaction's turns as the solver integrates them, and against the
  balance of every species of the canister model.

      node facsimile/tests/test-results.js

  Exit status is 0 when every check passes.
*/
'use strict';
const path = require('path');

const jsDir = path.join(__dirname, '..', 'js');
const sharedJs = path.join(__dirname, '..', '..', 'resources', 'js');  // facsimile-solver.js, the shared integrator's entry
const FacsimileModel = require(path.join(jsDir, 'facsimile-model.js'));
const FacsimileODE = require(path.join(sharedJs, 'facsimile-solver.js'));
const R = require(path.join(jsDir, 'facsimile-results.js'));
const { FACSIMILE_DEFAULT_MODEL, FACSIMILE_PRESETS } = require(path.join(jsDir, 'facsimile-default.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  const ok = a === b;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${a} (expected ${b})`}`);
  if (!ok) failures.push(label);
}
function near(label, got, want, tol) {
  const rel = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);
  checks++;
  const ok = rel <= tol;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${got} against ${want}, relative ${rel.toExponential(2)} > ${tol}`}`);
  if (!ok) failures.push(label);
}

const HOUR = 3600;
const YEAR = 365.25 * 86400;

/** A model compiled for an account, run, and its states a row per point, flat. */
function run(text, options, settings) {
  const model = FacsimileModel.compile(text, { reactionRates: true, settings });
  const start = R.constantsOf(model);
  const res = FacsimileODE.runModel(model, { solver: 'ndf', nonNegative: true, ...options });
  const states = new Float64Array(res.t.length * model.nspecies);
  res.y.forEach((y, k) => states.set(y, k * model.nspecies));
  return { model, start, res, states };
}
const accountOf = ({ model, start, res, states }, most) => R.account(model, res.t, states, start, res.events, most);
/** What a reaction has turned over at the end of an account. */
const total = (acc, j) => acc.amounts[(acc.t.length - 1) * acc.nreactions + j];

/* ======================================================================
   The observables of a run with an event in it
   ====================================================================== */
console.log('\n--- the observables, with the constants as they stood ---');
{
  // A is fed at FEED until the clock reaches 4, and an equation reports the feed.
  const text = `
<SETTINGS>
FEED = 0.5
<SPECIES>
A
<INITIAL>
A = 1
<EQUATIONS>
IN = 2*FEED
<REACTIONS>
= A, rf = FEED
<EVENTS>
t - 4, FEED = 0
<OUTPUTS>
TOTAL = A + 0*IN
`;
  const { model, start, res } = run(text, { tend: 10, rtol: 1e-9, atol: 1e-14, hmax: 0.5 });
  check('the event fired once, and says what it changed', res.events.map((e) => [Math.round(e.t * 1e6) / 1e6, e.changed.join()]), [[4, 'FEED = 0']]);
  const got = R.observe(model, res.t, res.y, start, res.events);
  const k = got.t.length;
  const col = model.observeNames.indexOf('IN');
  const at = (t) => { let i = 0; while (res.t[i] < t) i += 1; return got.observed[i * model.observeNames.length + col]; };
  check('before it the equation reads the constant the case has', [at(0), at(1), at(3.4)], [1, 1, 1]);
  check('after it, the one the event made of it', [at(4.6), at(9), at(10)], [0, 0, 0]);
  const atEvent = Array.from(res.t).findIndex((t) => t === res.events[0].t);
  check('the point stored at the event is what led to it', atEvent > 0 && got.observed[atEvent * model.observeNames.length + col], 1);
  check('a row a point, of observables and of states', [got.n, got.observed.length, got.states.length], [k, k * model.observeNames.length, k * model.nspecies]);
  check('the states are the run\'s own', Array.from(got.states).every((v, i) => v === res.y[Math.floor(i / model.nspecies)][i % model.nspecies]));
  check('and the model is left with the constants of the case', model.constantValues().FEED, 0.5);

  // The same twice over: nothing of one is left for the next.
  const again = R.observe(model, res.t, res.y, start, res.events);
  check('worked out a second time it is the same', Buffer.compare(Buffer.from(again.observed.buffer), Buffer.from(got.observed.buffer)), 0);
  // Without the events the whole run has the constant of the start.
  const without = R.observe(model, res.t, res.y, start, null);
  check('a run without events has the case\'s constants throughout', without.observed[(k - 1) * model.observeNames.length + col], 1);
}
{
  // One that cannot be worked out is not a number there, and the rest of the run stands.
  const fake = {
    P: new Float64Array(1), nspecies: 1, observeNames: ['A', 'B'],
    initialState: () => new Float64Array(1), applyEvent() {},
    observe(t, y, out) { if (t === 1) throw new Error('no'); out[0] = y[0]; out[1] = t; },
  };
  const got = R.observe(fake, Float64Array.of(0, 1, 2), [[5], [6], [7]], R.constantsOf(fake), []);
  check('a point that cannot be worked out is NaN, and only that point', Array.from(got.observed).map(String), ['5', '0', 'NaN', 'NaN', '7', '2']);
}
{
  // Two events, and what the constants are between them.
  const model = FacsimileModel.compile(`
<SETTINGS>
K = 1
<SPECIES>
A
<REACTIONS>
= A, rf = K
<EVENTS>
t - 2, K = K + 1
t - 5, K = 10*K
`);
  const start = R.constantsOf(model);
  const events = [{ event: 0, t: 2, changed: ['K'] }, { event: 1, t: 3, changed: [] }, { event: 1, t: 5, changed: ['K'] }];
  const now = () => model.constantValues().K;
  const r = R.replay(model, start, events);
  check('an event that changed nothing is not gone through again', r.changes.length, 2);
  const seen = [];
  for (const t of [0, 2, 2.5, 5, 6]) { r.before(t); seen.push(now()); }
  check('gone through by the time: each from after its own instant on', seen, [1, 1, 2, 2, 20]);
  const s = R.replay(model, start, events);
  check('  from the start again', now(), 1);
  const bySteps = [0, 1, 2, 3].map((k) => { s.after(k); return now(); });
  check('  or by how many of them, no more than there are', bySteps, [1, 2, 20, 20]);
}

/* ======================================================================
   Which points to keep
   ====================================================================== */
console.log('\n--- which points to keep ---');
{
  check('fewer than asked for: all of them', R.thin(Float64Array.of(0, 1, 2), 5), [0, 1, 2]);
  const twenty = Array.from({ length: 20 }, (_, k) => k);
  check('  and just as many: all of them', R.thin(Float64Array.from(twenty), 20), twenty);
  const T = Float64Array.from({ length: 5000 }, (_, k) => (k ? 10 ** (-6 + 14 * k / 4999) : 0));
  const kept = R.thin(T, 400, [T[1234], 3.3e4]);
  check('the two ends are kept', [kept[0], kept[kept.length - 1]], [0, 4999]);
  check('no more than asked for', kept.length <= 400 && kept.length > 300);
  check('in order, each once', kept.every((k, i) => !i || k > kept[i - 1]));
  const i = R.lastAt(T, 3.3e4);
  check('an instant that must be kept is, with the point after it', [1234, 1235, i, i + 1].map((k) => kept.includes(k)), [true, true, true, true]);
  // Half evenly along the steps, half evenly in the logarithm of the time: on steps that crowd at the end,
  // the early decades have their share all the same.
  const crowd = Float64Array.from({ length: 5000 }, (_, k) => (k < 100 ? 10 ** (-6 + 13 * k / 99) : 1e7 * (1 + (k - 99) / 4900)));
  const some = R.thin(crowd, 200);
  check('where the steps crowd at the end the early decades are kept too', some.filter((k) => k < 100).length > 60, true);
  check('  and the crowd has its half', some.filter((k) => k >= 100).length > 60, true);

  check('the last point at or before a time', [-1, 0, 0.5, 1, 9].map((t) => R.lastAt([0, 1, 2], t)), [-1, 0, 0, 1, 2]);
  check('  where there is none', [R.lastAt([], 1), R.lastAt([5], 1)], [-1, -1]);
}

/* ======================================================================
   What a turn of a reaction does
   ====================================================================== */
console.log('\n--- what a turn of a reaction does ---');
{
  const model = FacsimileModel.compile(`
<SPECIES>
A B C M
<REACTIONS>
A + A = B, kf = 1
A + M = B + M, kf = 1
2 A + B = 3 C + A, kf = 1
= A, rf = 1
C = , kf = 1
`);
  const net = (j) => Object.fromEntries(R.netOf(model.reactions[j]));
  check('two of a species used is two', net(0), { A: -2, B: 1 });
  check('one that takes part and comes out again is not counted', net(1), { A: -1, B: 1 });
  check('what is used and made of one species is the difference', net(2), { A: -1, B: -1, C: 3 });
  check('a source makes, and a sink uses', [net(3), net(4)], [{ A: 1 }, { C: -1 }]);
}

/* ======================================================================
   The account, where the answer is known

   Each model has a reaction without a rate besides, so that two touch every
   species of it: these are on the sums of the rates, and what one reaction
   alone did to a species is read off the species.
   ====================================================================== */
console.log('\n--- the account against closed forms ---');
{
  const K1 = 0.7, K2 = 0.2;
  const it = run(`
<SPECIES>
A B C
<INITIAL>
A = 1
<REACTIONS>
A = B, kf = ${K1}
B = C, kf = ${K2}
A + C = , kf = 0
`, { tend: 12, rtol: 1e-9, atol: 1e-15 });
  const acc = accountOf(it);
  check('a chain needs nothing put right', acc.balanced, []);
  let worst = 0;
  acc.t.forEach((t, row) => {
    const first = 1 - Math.exp(-K1 * t);
    const second = 1 - (K2 * Math.exp(-K1 * t) - K1 * Math.exp(-K2 * t)) / (K2 - K1);
    worst = Math.max(worst, Math.abs(acc.amounts[row * 3] - first), Math.abs(acc.amounts[row * 3 + 1] - second));
  });
  check(`each reaction of A = B = C at every time kept (off by ${worst.toExponential(1)})`, worst < 1e-6);
  check('the account starts at nought', [acc.amounts[0], acc.amounts[1], acc.t[0]], [0, 0, 0]);
  check('  and says which of the run\'s points its rows are', Array.from(acc.points).every((k, row) => it.res.t[k] === acc.t[row]));
  check('every species\' balance closes', Array.from(acc.off).every((v) => v < 1e-5));
}
{
  // Second order, two of A for one turn: A = 1/(1 + 2kt).
  const it = run('<SPECIES>\nA B\n<INITIAL>\nA = 1\n<REACTIONS>\nA + A = B, kf = 0.5\nA + B = , kf = 0\n', { tend: 50, rtol: 1e-9, atol: 1e-15 });
  const A = it.states[(it.res.t.length - 1) * 2];
  near('two of A to a turn: half as many turns as A is gone by', total(accountOf(it), 0), (1 - A) / 2, 1e-6);
}
{
  // Forward and back: the turns are what is left of the two.
  const it = run('<SPECIES>\nA B\n<INITIAL>\nA = 1\n<REACTIONS>\n%3%1 : A = B\nA + B = , kf = 0\n', { tend: 20, rtol: 1e-9, atol: 1e-15 });
  near('a reversible reaction counts forward less back', total(accountOf(it), 0), 0.75, 1e-6);
  // From the other side it runs against the way it is written: turns below nought, which make what it is written to use.
  const back = run('<SPECIES>\nA B\n<INITIAL>\nB = 1\n<REACTIONS>\n%3%1 : A = B\nA + B = , kf = 0\n', { tend: 20, rtol: 1e-9, atol: 1e-15 });
  const acc = accountOf(back);
  near('  and below nought where it goes the other way', total(acc, 0), -0.25, 1e-6);
  check('  by its own rate, with no balance called in', acc.balanced, []);
  const [a, b] = ['A', 'B'].map((name) => R.between(acc, back.model.reactions, name, 0, 20).rows[0].amount);
  check('  which makes the A it is written to use, and uses the B', [a > 0.2499, a < 0.2501, b === -a], [true, true, true]);
}
{
  // The rate is switched off half way, between two steps like any other.
  const K = 0.3;
  const text = `
<SETTINGS>
K = ${K}
<SPECIES>
A B
<INITIAL>
A = 1
<REACTIONS>
A = B, kf = K
A + B = , kf = 0
<EVENTS>
t - 2.5, K = 0
t - 6, K = 1
`;
  const it = run(text, { tend: 8, rtol: 1e-9, atol: 1e-15 });
  const acc = accountOf(it);
  check('two events changed the rate', it.res.events.map((e) => e.changed.join()), ['K = 0', 'K = 1']);
  const at = (t) => { const row = Array.from(acc.t).findIndex((x) => x >= t); return acc.amounts[row * 2]; };
  near('up to the first the rate is the case\'s', at(2.5), 1 - Math.exp(-K * 2.5), 1e-6);
  check('between them nothing turns over', Math.abs(at(5.9) - at(2.5)) < 1e-9);
  near('and after the second it is the event\'s', total(acc, 0), 1 - Math.exp(-K * 2.5 - 1 * 2), 1e-6);
  check('with nothing put right by a balance', acc.balanced, []);
  check('and the constants left as the case has them', it.model.constantValues().K, K);
}
{
  // Many more points than are wanted: the sums are over all of them, and only the rows are fewer.
  const it = run('<SPECIES>\nA B\n<INITIAL>\nA = 1\n<REACTIONS>\nA = B, kf = 1\nA + B = , kf = 0\n', { tend: 5, rtol: 1e-8, atol: 1e-14, hmax: 0.002 });
  const acc = accountOf(it, 50);
  check(`${it.res.t.length} points thinned to 50 or fewer rows`, it.res.t.length > 2000 && acc.t.length <= 50);
  near('  the last of which has the whole of it', total(acc, 0), 1 - Math.exp(-5), 1e-6);
  const row = Math.floor(acc.t.length / 2);
  near('  and one in the middle what there was by then', acc.amounts[row * 2], 1 - Math.exp(-acc.t[row]), 1e-6);
}
{
  // The same with an event on the way: the row at it and the one after it are where the rate turns.
  const it = run('<SETTINGS>\nK = 1\n<SPECIES>\nA B\n<INITIAL>\nA = 1\n<REACTIONS>\nA = B, kf = K\nA + B = , kf = 0\n<EVENTS>\nt - 2.3456, K = 0\n',
    { tend: 5, rtol: 1e-8, atol: 1e-14, hmax: 0.002 });
  const acc = accountOf(it, 20);
  const { t } = it.res.events[0];
  const row = Array.from(acc.t).indexOf(t);
  check('an event\'s instant is among the few rows kept', row > 0 && acc.t.length <= 20);
  check('  and the solver\'s next point after it', acc.points[row + 1], acc.points[row] + 1);
  near('  with what had turned over by then', acc.amounts[row * 2], 1 - Math.exp(-t), 1e-6);
  check('  and nothing more after it', Math.abs(total(acc, 0) - acc.amounts[row * 2]) < 1e-9);
}
{
  // Steps of very different lengths side by side, as they are where the solver starts again, and a time stored twice.
  // The states carry the solver's own noise, which a cubic through two points next to each other makes much of.
  const model = FacsimileModel.compile('<SPECIES>\nA B\n<INITIAL>\nA = 1\n<REACTIONS>\nA = B, kf = 1\nA + B = , kf = 0\n', { reactionRates: true });
  const times = [];
  for (let k = 0; k <= 80; k++) { const t = k * 0.05; times.push(t); if (k % 10 === 5) times.push(t + 1e-9); if (k % 10 === 8) times.push(t); }
  const T = Float64Array.from(times);
  const states = new Float64Array(T.length * 2);
  T.forEach((t, k) => { const A = Math.exp(-t) * (1 + 1e-7 * (k % 2 ? 1 : -1)); states.set([A, 1 - A], 2 * k); });
  const acc = R.account(model, T, states, R.constantsOf(model), []);
  check('a time stored twice, and one next to another: every amount is a number', Array.from(acc.amounts).every(Number.isFinite));
  near('  and the whole is right', total(acc, 0), 1 - Math.exp(-4), 1e-6);
  check('  by its own rate, with no balance called in', acc.balanced, []);
}

/* ======================================================================
   A rate the run did not go by
   ====================================================================== */
console.log('\n--- a rate the run did not go by, put right by the balance ---');
{
  // The states are made here: A goes to B as its rate says, and to C at half the rate that the model's line for it
  // gives. The line at fault is the one to be put right, and only it.
  const model = FacsimileModel.compile(`
<SPECIES>
A B C
<INITIAL>
A = 1
<REACTIONS>
A = B, kf = 0.3
A = C, kf = 0.4
`, { reactionRates: true });
  const n = 400, T = Float64Array.from({ length: n }, (_, k) => 10 * k / (n - 1));
  const states = new Float64Array(n * 3);
  T.forEach((t, k) => { const A = Math.exp(-0.5 * t); states.set([A, 0.6 * (1 - A), 0.4 * (1 - A)], k * 3); });
  const acc = R.account(model, T, states, R.constantsOf(model), []);
  check('the reaction whose rate is wrong is taken from a balance, the other is not', acc.balanced.map((b) => b.reaction), [1]);
  check('  and the species it was taken from is one it touches', ['A', 'C'].includes(acc.balanced[0].species));
  near('  which gives what it did', total(acc, 1), 0.4 * (1 - Math.exp(-5)), 1e-4);
  near('  and leaves the other as its rate has it', total(acc, 0), 0.6 * (1 - Math.exp(-5)), 1e-4);
  check('every balance closes afterwards', Array.from(acc.off).every((v) => v < 1e-3));
}
{
  // A species nothing touches has no balance to close, and one that nothing explains stays off: said, not hidden.
  const model = FacsimileModel.compile('<SPECIES>\nA B N\n<INITIAL>\nA = 1\n<REACTIONS>\nA = B, kf = 0.5\n', { reactionRates: true });
  const T = Float64Array.from({ length: 200 }, (_, k) => k / 20);
  const states = new Float64Array(200 * 3);
  T.forEach((t, k) => { const A = Math.exp(-0.5 * t); states.set([A, 0.5 * (1 - A), k], k * 3); });
  const acc = R.account(model, T, states, R.constantsOf(model), []);
  check('a species that no reaction touches has nothing off', acc.off[2], 0);
  check('what does not add up either way is left as the rates have it, and reported as off', [acc.balanced.length, acc.off[0] < 1e-6, acc.off[1] > 0.4], [0, true, true]);
}

{
  // Two reactions could close A, and the one listed first does no harm elsewhere. C says which of them it was.
  const model = FacsimileModel.compile('<SPECIES>\nA C\n<INITIAL>\nA = 1\n<REACTIONS>\nA = , kf = 0.3\nA = C, kf = 0.1\n', { reactionRates: true });
  const n = 400, T = Float64Array.from({ length: n }, (_, k) => 10 * k / (n - 1));
  const states = new Float64Array(n * 2);
  T.forEach((t, k) => { const A = Math.exp(-0.5 * t); states.set([A, 0.4 * (1 - A)], k * 2); });
  const acc = R.account(model, T, states, R.constantsOf(model), []);
  check('of two that would close a species the one put right is the one that closes most', acc.balanced.map((b) => b.reaction), [1]);
  near('  which gives what it did', total(acc, 1), 0.4 * (1 - Math.exp(-5)), 1e-4);
  check('  and closes both species', Array.from(acc.off).every((v) => v < 1e-3));
}
{
  // Constant rates, so that every number is known. Ten of A go to D as the model says. To B it has 0.1 going, where A
  // has lost 15.1 that way and B has gained 2.1: the two species do not agree, and no amount closes both.
  const made = (text, ends) => {
    const model = FacsimileModel.compile(text, { reactionRates: true });
    const T = Float64Array.from({ length: 101 }, (_, k) => k / 10);
    const states = new Float64Array(T.length * ends.length);
    T.forEach((t, k) => ends.forEach(([from, to], i) => { states[k * ends.length + i] = from + (to - from) * t / 10; }));
    return R.account(model, T, states, R.constantsOf(model), []);
  };
  const acc = made('<SPECIES>\nA B D\n<INITIAL>\nA = 100\n<REACTIONS>\nA = B, rf = 0.01\nA = D, rf = 1\n', [[100, 74.9], [0, 2.1], [0, 10]]);
  check('one is put right once, by the one balance', acc.balanced, [{ reaction: 0, species: 'A' }]);
  near('  to what that balance says', total(acc, 0), 15.1, 1e-9);
  near('  and what is left off is a share of what then passes through the other species', acc.off[1], (15.1 - 2.1) / 15.1, 1e-9);
  check('  the rest closing', [acc.off[0] < 1e-9, acc.off[2] < 1e-9], [true, true]);

  // So much passes through A that it cannot tell: the balance is B's, which the reaction names second.
  const by = made('<SPECIES>\nA B D\n<INITIAL>\nA = 1e6\n<REACTIONS>\nA = B, rf = 0.01\nA = D, rf = 1e5\n', [[2e6, 2e6 - 1e6 - 2.1], [0, 2.1], [0, 1e6]]);
  check('the species it was taken from is named, not the first that the reaction touches', by.balanced, [{ reaction: 0, species: 'B' }]);
  near('  and what that species has gained is what the reaction did', total(by, 0), 2.1, 1e-9);

  // Both have gained ten, where one only turns into the other.
  const both = made('<SPECIES>\nA B\n<REACTIONS>\nA = B, rf = 0.01\n', [[0, 10], [0, 10]]);
  check('a species is never off by more than the whole of what passed through it', [both.balanced.length, both.off[0] < 1e-9, both.off[1]], [1, true, 1]);
}

/* ======================================================================
   A species that one reaction alone touches
   ====================================================================== */
console.log('\n--- a species that one reaction alone touches ---');
{
  // C goes from nought to two and back to nought, and its reaction's rate is a ten thousandth off: less than a balance is
  // looked into for, and at the end the whole of what the sum of the rates has. The states are made here.
  const n = 801, END = 2 * Math.PI;
  const T = Float64Array.from({ length: n }, (_, k) => END * k / (n - 1));
  const states = T.map((t) => 1 - Math.cos(t));
  const of = (more) => {
    const model = FacsimileModel.compile(`<SPECIES>\nC\n<REACTIONS>\n= C, rf = sin(t) + 1E-4\n${more}`, { reactionRates: true });
    const acc = R.account(model, T, states, R.constantsOf(model), []);
    const { made, used } = R.between(acc, model.reactions, 'C', 0, END);
    return { acc, made, used };
  };
  const alone = of('');
  check('what one alone did to a species is the change in it, to the last digit, at every time', Array.from(alone.acc.amounts).every((v, k) => v === states[k]));
  check('  so that of one made and gone again nothing is left as made', [states[n - 1], alone.made, alone.used], [0, 0, 0]);
  check('  with its balance closed and no word of it, the rate having been good', [alone.acc.off[0], alone.acc.balanced], [0, []]);
  const two = of('C = , kf = 0\n');
  near('where another touches it as well, neither can be told from the species, and it is as the rates have it', two.made, 1e-4 * END, 1e-6);
  check('  that not being off by enough to look into', [two.acc.off[0] > 1e-4, two.acc.off[0] < 1e-3, two.acc.balanced], [true, true, []]);
}
{
  // There is so much of A and of D that what goes of them is a few thousand times the last digit of it.
  const model = FacsimileModel.compile('<SPECIES>\nA B D\n<INITIAL>\nA = 1\nD = 1\n<REACTIONS>\nA = B, rf = 1E-12\nD = B, rf = 1E-12\n', { reactionRates: true });
  const T = Float64Array.from({ length: 101 }, (_, k) => k / 100);
  const states = new Float64Array(T.length * 3);
  T.forEach((t, k) => states.set([1 - 1e-12 * t, 2e-12 * t, 1 - 1e-12 * t], k * 3));
  const acc = R.account(model, T, states, R.constantsOf(model), []);
  near('a change that is lost in the last digits of what there is says less than the rate does', total(acc, 0), 1e-12, 1e-9);
}
{
  // B has half of what A lost, and it is B alone that no other reaction touches.
  const model = FacsimileModel.compile('<SPECIES>\nA B\n<INITIAL>\nA = 1\n<REACTIONS>\nA = B, kf = 0.5\nA = , kf = 0\n', { reactionRates: true });
  const T = Float64Array.from({ length: 200 }, (_, k) => k / 20);
  const states = new Float64Array(T.length * 2);
  T.forEach((t, k) => { const A = Math.exp(-0.5 * t); states.set([A, 0.5 * (1 - A)], k * 2); });
  const acc = R.account(model, T, states, R.constantsOf(model), []);
  check('one that is far off, where to go by it would open another, is left as the rates have it and said to be off',
    [acc.balanced.length, acc.off[0] < 1e-6, acc.off[1] > 0.4], [0, true, true]);
}

/* ======================================================================
   What made and what used a species
   ====================================================================== */
console.log('\n--- what made and what used a species ---');
{
  const model = FacsimileModel.compile(`
<SPECIES>
A B C
<REACTIONS>
A = B, kf = 1
B + B = C, kf = 1
C = A, kf = 1
= C, rf = 1
`);
  const acc = { t: Float64Array.of(0, 10, 20), nreactions: 4, amounts: Float64Array.of(0, 0, 0, 0, 4, 1, 0, 3, 10, 2, 0.5, 3) };
  const rows = (name, a, b) => R.between(acc, model.reactions, name, a, b);
  check('B over the whole of it: the reaction that makes it first, and two of it to a turn of the other',
    rows('B', 0, 20), { made: 10, used: 4, rows: [{ reaction: 0, amount: 10 }, { reaction: 1, amount: -4 }] });
  check('A: made by one and used by another', rows('A', 0, 20), { made: 0.5, used: 10, rows: [{ reaction: 0, amount: -10 }, { reaction: 2, amount: 0.5 }] });
  check('C, which three touch: the largest first, not the first in the text', rows('C', 0, 20).rows, [{ reaction: 3, amount: 3 }, { reaction: 1, amount: 2 }, { reaction: 2, amount: -0.5 }]);
  check('between two of the times', rows('B', 10, 20), { made: 6, used: 2, rows: [{ reaction: 0, amount: 6 }, { reaction: 1, amount: -2 }] });
  const mid = rows('B', 5, 15);
  check('  or inside two steps, in proportion', [mid.made, mid.used], [5, 2]);
  const parts = [rows('B', 0, 7), rows('B', 7, 13), rows('B', 13, 20)].map((r) => r.made).reduce((a, b) => a + b, 0);
  near('  and the parts add up to the whole', parts, 10, 1e-12);
  check('beyond the ends it is the run\'s own ends', [rows('B', -5, 99).made, rows('B', 20, 99).made, rows('B', -5, 0).made], [10, 0, 0]);
  check('a reaction that did nothing in between is there, at nought', rows('C', 10, 20).rows.find((r) => r.reaction === 3).amount, 0);
  check('a species that nothing touches', R.between(acc, model.reactions, 'X', 0, 20), { made: 0, used: 0, rows: [] });
  check('where a time falls: the row before, and how far on', [R.place(0, acc.t), R.place(15, acc.t), R.place(20, acc.t), R.place(-1, acc.t)], [[0, 0], [1, 0.5], [1, 1], [0, 0]]);
  check('  among one time alone', R.place(5, [0]), [0, 0]);
  check('what a reaction had turned over by a time: before the run, at one of its times, between two, at its end and past it',
    [-1, 10, 15, 20, 99].map((t) => R.turnedOver(acc, 0, t)), [0, 4, 7, 10, 10]);
  check('  at the end the last of them itself, however small beside the one before', R.turnedOver({ t: [0, 1, 2], nreactions: 1, amounts: [0, 0.1, 1e-34] }, 0, 2), 1e-34);
}

/* ======================================================================
   The canister model
   ====================================================================== */
console.log('\n--- the canister model ---');
const settingsOf = (id) => FACSIMILE_PRESETS.find((p) => p.id === id);
{
  // Scenario 11b: 36 g of water a day out of failed rods, until all 600 g is out.
  const p = settingsOf('11b');
  const it = run(FACSIMILE_DEFAULT_MODEL, { tend: YEAR, rtol: 1e-5, atol: 1e-30 }, p.settings);
  const got = R.observe(it.model, it.res.t, it.res.y, it.start, it.res.events);
  const col = (name) => { const k = it.model.observeNames.indexOf(name); return (row) => got.observed[row * it.model.observeNames.length + k]; };
  const rowAt = (h) => Array.from(it.res.t).findIndex((t) => t >= h * HOUR);
  const values = it.model.constantValues();
  const stop = it.res.events.find((e) => e.changed.some((c) => /^H2OINPUTR\b/.test(c))).t / HOUR;
  near('11b: the rods stop when all of the water is out', stop, 24 * values.H2OFINAL / values.H2OINPUTR, 1e-3);
  check('  until then water comes in, and after it none does',
    [col('RH2OIN')(rowAt(1)) > 0, col('RH2OIN')(rowAt(stop - 10)) > 0, col('RH2OIN')(rowAt(stop + 10)), col('RH2OIN')(it.res.t.length - 1)], [true, true, 0, 0]);
  near('  half the time, half the water', col('H2OADDED')(rowAt(stop / 2)), values.H2OFINAL * it.res.t[rowAt(stop / 2)] / HOUR / stop, 1e-3);
  near('  and all of it from then on', col('H2OADDED')(it.res.t.length - 1), values.H2OFINAL, 1e-3);
  const acc = accountOf(it);
  const worst = Array.from(acc.off).reduce((a, v) => Math.max(a, v), 0);
  check(`  the account closes over the event (${worst.toExponential(1)} at the worst)`, worst < 1e-3);
}
{
  // Counters put into the text: a species more on the right of a reaction that does not go back, which the solver
  // integrates with the rest and which changes nothing else.
  const p = settingsOf('16a');
  const lines = FACSIMILE_DEFAULT_MODEL.split('\n');
  const from = lines.findIndex((l) => l.trim() === '<REACTIONS>');
  const plain = FacsimileModel.compile(FACSIMILE_DEFAULT_MODEL, { settings: p.settings });
  const twoWays = (r) => /<|%.*%/.test(lines[r.line - 1]);
  // Those that turn over the most, by the plain model's own account, a dozen of them.
  const base = run(FACSIMILE_DEFAULT_MODEL, { tend: YEAR, rtol: 1e-7, atol: 1e-30 }, p.settings);
  const acc0 = accountOf(base);
  const put = new Set(acc0.balanced.map((b) => b.reaction));
  const picked = plain.reactions.map((r, j) => ({ r, j, turned: Math.abs(total(acc0, j)) }))
    .filter(({ r, j }) => !put.has(j) && !twoWays(r) && r.products.length && /^[^#]*=[^#,]*,/.test(lines[r.line - 1]))
    .sort((a, b) => b.turned - a.turned).slice(0, 12);
  check('a dozen reactions to count', picked.length, 12);
  const text = lines.slice();
  picked.forEach(({ r }, k) => { text[r.line - 1] = text[r.line - 1].replace(/^([^=#]*=[^,#]*?)(\s*,)/, (m, a, b) => `${a} + CNT${k}${b}`); });
  text.splice(text.findIndex((l) => l.trim() === '<SPECIES>') + 1, 0, picked.map((_, k) => `CNT${k}`).join(' '));
  check('  each has its counter', text.filter((l) => /\+ CNT\d+\s*,/.test(l)).length, 12);
  check('  in the section of the reactions', from > 0);
  const it = run(text.join('\n'), { tend: YEAR, rtol: 1e-7, atol: 1e-30 }, p.settings);
  const acc = accountOf(it);
  const ns = it.model.nspecies;
  let worst = 0;
  picked.forEach(({ j }, k) => {
    const i = it.model.species.indexOf(`CNT${k}`);
    acc.points.forEach((point, row) => {
      const counted = it.states[point * ns + i];
      const end = it.states[(it.res.t.length - 1) * ns + i];
      worst = Math.max(worst, Math.abs(acc.amounts[row * acc.nreactions + j] - counted) / end);
    });
  });
  check(`16a: what the account says of each at every time kept is what its counter has (off by ${worst.toExponential(1)} of the whole)`, worst < 1e-3);
}
{
  // Every species of a few cases, the ones whose corrosion is switched by the humidity among them.
  for (const id of ['1', '13g', '16a']) {
    const p = settingsOf(id);
    const it = run(FACSIMILE_DEFAULT_MODEL, { tend: 500 * YEAR, rtol: p.solver.rtol, atol: 1e-30 }, p.settings);
    const acc = accountOf(it);
    const worst = Array.from(acc.off).reduce((a, v) => Math.max(a, v), 0);
    check(`${id}: every species' balance closes over 500 years (${worst.toExponential(1)} at the worst)`, worst < 1e-3);
    check('  in no more rows than the page draws', acc.t.length <= 1500);
    // As the page has it, in moles in the canister to three figures or four; 1e-20 of them is six thousand molecules.
    const cm3 = it.model.constantValues().VOLUME_CM3, ns = it.model.nspecies, last = it.res.t.length - 1;
    const odd = it.model.species.filter((name, i) => {
      const { made, used } = R.between(acc, it.model.reactions, name, 0, 500 * YEAR);
      const gone = (it.states[last * ns + i] - it.states[i]) * cm3;
      return Math.abs((made - used) * cm3 - gone) > 6e-3 * Math.max(made * cm3, used * cm3, Math.abs(gone)) + 1e-20;
    });
    check('  and what made each species less what used it is what it has changed by', odd, []);
    if (id === '13g') {
      const steel = it.model.reactions.map((r, j) => ({ r, j })).filter(({ j }) => acc.balanced.some((b) => b.reaction === j)).map(({ r }) => r.text);
      check('  with the corrosion of the steel among what is taken from a balance', steel.some((t) => /O2|H2O/.test(t)) && steel.length > 0);
      const vol = it.model.constantValues().VOLUME_CM3;
      const of = R.between(acc, it.model.reactions, 'H2O', 0, 500 * YEAR);
      const i = it.model.species.indexOf('H2O');
      const change = (it.states[(it.res.t.length - 1) * it.model.nspecies + i] - it.states[i]) * vol;
      near('  and the water made less the water used is what the water has changed by', (of.made - of.used) * vol, change, 1e-3);
    }
  }
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log(`FAILED: ${failures.join('; ')}`);
  process.exitCode = 1;
}
