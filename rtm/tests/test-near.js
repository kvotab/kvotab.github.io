#!/usr/bin/env node
/* ==========================================================================
   HOW NEAR A FITTED RUN IS TO WHAT WAS MEASURED, IN WORDS (rtm/js/rtm-near.js),
   in Node

   The words by themselves; and then fits made by the worker (rtmFit), of a
   dye that fades in the light: what is said of one that went well, of one
   that starts a million times off, of numbers that nothing measured depends
   on, of two and three that cannot be told apart, of one so fast that it does
   not show, of too few points and of a wrong kind of reaction. How the page
   shows them is test-ui.py's to prove (its part on the Fit tab).

     node rtm/tests/test-near.js
   ========================================================================== */
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const load = (f) => require(path.join(root, f));
load('facsimile/js/facsimile-model.js');
global.FacsimileODE = load('resources/js/facsimile-solver.js');
global.RtmModel = load('rtm/js/rtm-model.js');
const { handleRtmMessage } = load('rtm/js/rtm-worker.js');
const N = load('rtm/js/rtm-near.js');

let checks = 0;
const failed = [];
function check(label, got, want = true) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? '  ok ' : '  FAIL'} ${label}${ok ? '' : `\n         got  ${JSON.stringify(got)}\n         want ${JSON.stringify(want)}`}`);
  if (!ok) failed.push(label);
}

// ---------------------------------------------------------------- the words

check('an amount off by its logarithm: as a share while that is small, then as a factor, two figures of each',
  [1e-6, 0.0124, 0.0414, 0.17, 0.3, 1, 7].map((x) => N.offBy(x)),
  ['less than 0.1 %', '2.9 %', '10 %', '48 %', 'a factor of 2', 'a factor of 10', 'more than a factor of a million']);
check('whichever side it is on, and a pH or a potential as the difference', [N.offBy(-0.0124), N.offBy(-0.0234, true), N.offBy(0.0123, true, 'V'), N.offBy(1e-5, true)],
  ['2.9 %', '0.023', '0.012 V', 'less than 0.001']);
check('with its side: 20 % below is four fifths of it, a tenth above is a tenth more', [N.sideOf(Math.log10(0.8)), N.sideOf(Math.log10(1.1)), N.sideOf(-0.3), N.sideOf(-0.05, true), N.sideOf(0.31, true)],
  ['20 % below', '10 % above', 'a factor of 2 below', '0.05 below', '0.31 above']);

{
  const P = (key, residual, before, more = {}) => ({ key, residual, before, index: key === 'pH', kind: 'time', t: 1, ...more });
  const cols = N.nearness([P('Ca+2', 0.01, 0.2), P('pH', 0.02, 0.4), P('Ca+2', -0.03, 0.2, { t: 5 }), P('pH', -0.02, -0.4)]);
  check('column by column, in the order they come: the root mean square now and before, and the point furthest off',
    cols.map((c) => [c.key, c.index, c.n, Number(c.off.toFixed(6)), Number(c.before.toFixed(6)), c.worst.t]),
    [['Ca+2', false, 2, Number(Math.sqrt(0.0005).toFixed(6)), 0.2, 5], ['pH', true, 2, 0.02, 0.4, 1]]);
  const say = { name: (k) => k, unit: () => '', place: (p) => `${p.t} h` };
  check('several columns in a sentence', N.nearSays(cols, say), 'The measurements typically lie off the fitted run: Ca+2 by 5.3 % (a factor of 1.6 before the fit), pH by 0.02 (0.4 before the fit).');
  check('one column, with the furthest point of it and what it was before the fit', N.nearSays(cols.slice(0, 1), say),
    'The measurements typically lie 5.3 % off the fitted run, at the most 7.2 % (5 h). Before the fit it was a factor of 1.6.');
  check('  in few words, for the status line', N.nearSays(cols.slice(0, 1), say, { brief: true }), 'The measurements typically lie 5.3 % off the run, and before the fit a factor of 1.6.');
  check('one point has no typical', N.nearSays(N.nearness([P('A', 0.01, 0.02)]), say), 'The measurements lie 2.3 % off the fitted run. Before the fit it was 4.7 %.');
  check('more columns than a line holds: the rest counted', N.nearSays(['a', 'b', 'c', 'd', 'e', 'f'].flatMap((k) => N.nearness([P(k, 0.01)])), say),
    'The measurements typically lie off the fitted run: a by 2.3 %, b by 2.3 %, c by 2.3 %, d by 2.3 %, and 2 more.');
}

{
  const sides = (s) => N.oneSided([...s].map((c) => (c === '+' ? 1 : c === '-' ? -1 : 0)));
  check('the sides a run lies on: up and down at random is nothing to speak of, half above and then half below is, and so is all on one side',
    [sides('+-++-+--+-+-'), sides('++++++------'), sides('++++++++++++'), sides('+++++++++')], [null, { sides: 2, expected: 7 }, { sides: 1, expected: 6 }, null]);
}

// ------------------------------------------------------------- fits by the worker

const solver = { method: 'ndf', rtol: 1e-6, atol: 1e-12, nonNegative: true, maxPoints: 4000 };
const fit = (text, params) => {
  let out = null;
  handleRtmMessage({ type: 'fit', id: 1, text, solver, params: params.map(([name, start]) => ({ kind: 'parameter', name, start })), columns: null },
    (m) => { if (m.type !== 'progress') out = m; });
  if (out.type !== 'fit') throw new Error(JSON.stringify(out));
  return out;
};
const DATA = [[0, 1.02e-5], [1, 7.8e-6], [2, 6.4e-6], [4, 3.9e-6], [6, 2.6e-6], [8, 1.55e-6], [12, 6.6e-7]];
const dye = (reactions, parameters, data = DATA, more = '') => `<SETTINGS>\nTIME_UNIT = hour\nTEND = 12\n\n<SPECIES>\nDye 1.02e-5\n${more}\n<PARAMETERS>\n${
  parameters}\n\n<REACTIONS>\n${reactions}\n\n<DATA>\ntime Dye\n${data.map((r) => r.join(' ')).join('\n')}\n`;
const name = (p) => p.name;
const kinds = (r) => N.doubts(r, name).map((d) => d.kind);
const fig = (x) => Number(x.toPrecision(3));
const FIRST = dye('Dye => , k = kd', 'kd all 0.1');

const well = fit(FIRST, [['kd', 0.1]]);
check('a fit that went well: 0.231 an hour, some 3 % off where it was a factor of 2.2 before, and nothing to say against it',
  [fig(well.params[0].value), N.offBy(N.nearness(well.points)[0].off), N.offBy(N.nearness(well.points)[0].before), kinds(well), well.sought.length], [0.231, '2.9 %', 'a factor of 2.2', [], 0]);

/*
  From a millionth of a millionth, and from a million: nothing measured is
  moved by it there, so that there is no slope to go by, and the fit used to
  stay where it was. It is looked for, a decade at a time.
*/
const far = [1e-9, 1e6].map((start) => fit(FIRST, [['kd', start]]));
check('started a hundred million times too small, and four million times too large: the same answer to six figures, the same error, and it says that it was looked for',
  far.map((r) => [Math.abs(r.params[0].value / well.params[0].value - 1) < 1e-6, Math.abs(r.params[0].se / well.params[0].se - 1) < 1e-3, kinds(r)]), [[true, true, ['sought']], [true, true, ['sought']]]);
check('  in words', N.doubts(far[0], name)[0].says,
  'At 1e-9, where it was to start from, kd changes nothing that was measured. It was looked for, ten times more and ten times less at a time, and the fit went on from 0.1.');

const beside = dye('Dye => , k = kd\nZ => , k = kz', 'kd all 0.1\nkz all 1', DATA, 'Z 1');
const idle = fit(beside, [['kd', 0.1], ['kz', 1]]);
check('one that nothing measured depends on: left where it was, its error not known, the other found as if it were alone',
  [idle.params[1].value, kinds(idle), Math.abs(idle.params[0].value / well.params[0].value - 1) < 1e-4, idle.runs < 60], [1, ['idle'], true, true]);
check('  and alone: the fit has nothing to do, and says that and no more', kinds(fit(beside, [['kz', 1]])), ['idle']);

/*
  A product of two: each step has them move as one, and what the matrix's
  inverse had to say of them was its rounding -- an error of nought, and a
  correlation of the wrong sign.
*/
const two = fit(dye('Dye => , k = ka*kb', 'ka all 0.1\nkb all 1'), [['ka', 0.1], ['kb', 1]]);
check('two that cannot be told apart: neither has an error, their correlation is -1, their product is what the one was',
  [two.params.map((p) => p.se), two.corr[0][1].toFixed(6), two.free, kinds(two), Math.abs((two.params[0].value * two.params[1].value) / well.params[0].value - 1) < 1e-4],
  [[null, null], '-1.000000', [0, 1], ['tied'], true]);
check('  more of the one makes up for less of the other', / more of the one makes up for less of the other\./.test(N.doubts(two, name)[0].says));
check('  the curve is as sure as with the one: its band the same to a tenth, though a number more is fitted', (() => {
  const b = [two, well].map((r) => { const c = r.curves[0]; const i = Math.floor(c.x.length / 2); return Math.log10(c.band.hi[i] / c.band.lo[i]); });
  return Math.abs(b[0] / b[1] / Math.sqrt(6 / 5) - 1) < 0.1;
})());
const three = fit(dye('Dye => , k = ka*kb*kc', 'ka all 0.1\nkb all 1\nkc all 1'), [['ka', 0.1], ['kb', 1], ['kc', 1]]);
check('three in one knot, no two of them alone', [kinds(three), N.doubts(three, name)[0].says.slice(0, 49)], [['tied'], 'The measurements cannot tell ka, kb and kc apart:']);
const mixed = fit(dye('Dye => , k = ka*kb\nZ => Dye, k = kc', 'ka all 0.1\nkb all 1\nkc all 0.05', DATA, 'Z 1e-6'), [['ka', 0.1], ['kb', 1], ['kc', 0.05]]);
check('two in a knot and a third beside it: the third keeps its error', [mixed.free, mixed.params.map((p) => p.se !== null)], [[0, 1], [false, false, true]]);

const chain = `<SETTINGS>\nTIME_UNIT = hour\nTEND = 12\n\n<SPECIES>\nA 1e-5\nB 0\n\n<PARAMETERS>\nk1 all 3\nk2 all 0.1\n\n<REACTIONS>\nA => B, k = k1\nB => , k = k2\n\n<DATA>\ntime B\n1 8.0e-6\n2 6.4e-6\n4 4.0e-6\n6 2.55e-6\n8 1.6e-6\n12 6.6e-7\n`;
const quick = fit(chain, [['k1', 3], ['k2', 0.1]]);
check('one that is done before the first measurement: all that is known of it is that it is not slower, and that is what is said',
  [kinds(quick), quick.params[0].value > 30, / anything larger does as well\. The measurements give it a lower limit, and no more\.$/.test(N.doubts(quick, name)[0].says)], [['beyond'], true, true]);

check('as many numbers as points', kinds(fit(dye('Dye => , k = kd', 'kd all 0.1', [[6, 2.6e-6]]), [['kd', 0.1]])), ['few']);
check('the runs allowed used up: how to go on', kinds({ ...well, why: 'the runs allowed are used up' }), ['spent']);
check('one that did not move', kinds({ ...well, params: [{ ...well.params[0], start: well.params[0].value }] }), ['still']);
check('hardly held: from what to what', N.doubts({ ...well, params: [{ ...well.params[0], value: 0.2, se: 0.6 }] }, name).map((d) => [d.kind, d.says]),
  [['loose', 'The measurements hardly hold kd: anything from 0.013 to 3 does about as well.']]);
check('weighed by standard deviations: further off than they allow, nearer than they lead one to expect, and neither',
  [[40, 1e-5], [0.2, 0.9999], [6, 0.42]].map(([chi2, pChi2]) => kinds({ ...well, weighted: true, chi2, dof: 6, pChi2 })), [['worse'], ['better'], []]);

/* The wrong kind of reaction: two and two together, where each goes by itself. Measured often enough, it shows in the sides. */
// The errors of measuring, 2 % at the most, by a draw that is the same every time.
let seed = 20261227;
const drawn = () => { seed = (seed * 48271) % 2147483647; return (2 * seed) / 2147483647 - 1; };
const often = Array.from({ length: 24 }, (_, i) => [0.5 * (i + 1), Number((1.02e-5 * Math.exp(-0.231 * 0.5 * (i + 1)) * (1 + 0.02 * drawn())).toPrecision(4))]);
const right = fit(dye('Dye => , k = kd', 'kd all 0.1', often), [['kd', 0.1]]);
const wrong = fit(dye('2 Dye => , k = kd', 'kd all 1e4', often), [['kd', 1e4]]);
check('a dye that fades molecule by molecule, fitted so and fitted two and two: the second bends where the measurements do not', [kinds(right), kinds(wrong)], [[], ['shape']]);
check('  in words', N.doubts(wrong, name).map((d) => d.says), ['The fitted run lies on one side of Dye for long stretches: it changes side once in 24 points, where chance would have it do so some 11 times. '
  + 'The model bends where the measurements do not. Look at the residuals, under Show.']);

console.log(`\n${checks - failed.length} of ${checks} checks passed`);
if (failed.length) { console.log(`FAILED: ${failed.join('; ')}`); process.exitCode = 1; }
