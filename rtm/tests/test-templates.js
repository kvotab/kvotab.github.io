#!/usr/bin/env node
/* ==========================================================================
   THE MODELS TO BEGIN FROM

       node rtm/tests/test-templates.js

   Every model of rtm-templates.js as somebody who presses New… gets it: with
   the answers that stand in its boxes from the start, and with others in
   other units. Each compiles without a warning, runs, and comes to what is
   known of it without this page:

     the beaker        half of it after one half-life, whatever the units
     the column        the tracer where the water is, the other behind it by
                       what it is held back
     the mineral       the water saturated, by the constant and Davies' own
                       equation; all of the solid gone where there is little
     the slab          Crank's answer for a plane sheet from one side
     the microbes      what is eaten times the yield, less what has died
     the crack         the time at which half comes out, from the answer for
                       a crack in endless rock

   And the answers themselves: a decimal comma, a number that is none, a
   porosity above one, two species of one name.
   ========================================================================== */
'use strict';

const path = require('path');

const jsDir = path.join(__dirname, '..', '..', 'resources', 'js');
const rtmDir = path.join(__dirname, '..', 'js');
require(path.join(jsDir, 'ode-core.js'));
require(path.join(__dirname, '..', '..', 'facsimile', 'js', 'facsimile-model.js'));
const FacsimileODE = require(path.join(jsDir, 'facsimile-solver.js'));
const RtmModel = require(path.join(rtmDir, 'rtm-model.js'));
const RtmTemplates = require(path.join(rtmDir, 'rtm-templates.js'));

let failed = 0;
let passed = 0;
function check(name, got, want = true) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'ok   ' : 'FAIL '} ${name}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
}
/** Whether two numbers agree to within a share of the one that is known. */
const near = (name, got, known, share) => check(`${name}: ${Number(got).toPrecision(4)} beside ${Number(known).toPrecision(4)}`,
  Math.abs(got - known) <= share * Math.abs(known), true);

const { TEMPLATES, make } = RtmTemplates;
const textOf = (id, answers) => { const g = make(id, answers); if (g.faults) throw new Error(`${id}: ${JSON.stringify(g.faults)}`); return g; };

/** The model run as the page runs it: at the times asked for, and at its end. */
function run(text, times = []) {
  const m = RtmModel.compile(text);
  const r = FacsimileODE.runModel(m, { solver: 'ndf', tend: m.settings.TEND, rtol: 1e-6, atol: 1e-20, nonNegative: true, stagnationTol: 0.5,
    maxSteps: 500000, maxPoints: 1e9, outputTimes: times });
  const n = m.speciesNames.length;
  const last = r.y[r.y.length - 1];
  return { m, r, n, last, at: (i) => r.grid.y[i], k: (name) => m.speciesNames.indexOf(name) };
}
/** How far along the column a profile falls to half of `full`, between the two cells it does so in. */
function halfway(run, y, k, full) {
  const { m, n } = run;
  const x = m.grid.centres;
  for (let c = 1; c < m.fracture; c++) {
    const a = y[(c - 1) * m.stride * n + k];
    const b = y[c * m.stride * n + k];
    if (b < full / 2) return x[c - 1] + ((a - full / 2) / (a - b)) * (x[c] - x[c - 1]);
  }
  return NaN;
}

console.log('--- every model as it stands ---');
check('they have names of their own and a sentence each', [new Set(TEMPLATES.map((t) => t.id)).size, new Set(TEMPLATES.map((t) => t.name)).size,
  TEMPLATES.every((t) => /^[A-Z].*\.$/.test(t.says))], [TEMPLATES.length, TEMPLATES.length, true]);
for (const t of TEMPLATES) {
  const { text, view } = textOf(t.id);
  const m = RtmModel.compile(text);
  check(`${t.name}: it compiles, and the page warns of nothing`, m.warnings, []);
  check('  its lines are no longer than the text box shows', Math.max(...text.split('\n').map((l) => l.length)) <= 90);
  check('  it opens on species it has, in a cell it has', [view.picked.every((p) => m.speciesNames.includes(p)), view.cell < m.cells], [true, true]);
  check('  and has a title and a comment', [/^## \S/.test(text), t.id === 'empty' || /\n# \S/.test(text)], [true, true]);
}

console.log('--- a stirred beaker ---');
for (const [answers, half, start] of [[{}, 1, 1e-3], [{ from: 'Fe+2', into: 'Fe+3', start: '2,5', 'start.unit': 'µmol/L', half: '30', 'half.unit': 'days' }, 30, 2.5e-6]]) {
  const g = run(textOf('beaker', answers).text, [half, 3 * half]);
  near(`half of it after ${half} ${g.m.settings.TIME_UNIT}`, g.at(0)[0], start / 2, 1e-5);
  near('  an eighth after three half-lives, the rest the other', g.at(1)[1], (start * 7) / 8, 1e-5);
}

console.log('--- a column water flows through ---');
for (const [answers, u, L, R, c] of [
  [{}, 0.1, 1, 4, 1e-3],
  [{ length: '50', 'length.unit': 'cm', speed: '2', 'speed.unit': 'cm an hour', spread: '1', 'spread.unit': 'cm', held: '2,5', comes: '20', 'comes.unit': 'µmol/L' }, 0.02, 0.5, 2.5, 2e-5],
]) {
  const { text } = textOf('column', answers);
  const [t1, t2] = [(0.5 * L) / u, (0.5 * L * R) / u];
  const g = run(text, [t1, t2]);
  near(`half of the tracer is where the water is after ${t1} ${g.m.settings.TIME_UNIT}`, halfway(g, g.at(0), 0, c), L / 2, 0.02);
  near(`  and the other after ${R} times as long`, halfway(g, g.at(1), 1, c), L / 2, 0.02);
  // By the end the front has gone 1.4 column lengths, for the one that is held back.
  near('  by the end what comes out is what comes in', g.last[(g.m.cells - 1) * g.n + 1], c, 0.02);
}

console.log('--- a mineral dissolving ---');
/** What the water holds of a salt of two ions at saturation, by Davies' equation at 25 °C: the amount, by bisection. */
function saturated(logK, charges, counts, davies) {
  let [lo, hi] = [1e-9, 10];
  for (let i = 0; i < 200; i++) {
    const s = Math.sqrt(lo * hi);
    const I = 0.5 * s * counts.reduce((a, n, j) => a + n * charges[j] ** 2, 0);
    const lg = davies ? (z) => -0.5085 * z * z * (Math.sqrt(I) / (1 + Math.sqrt(I)) - 0.3 * I) : () => 0;
    const lgQ = counts.reduce((a, n, j) => a + n * (Math.log10(n * s) + lg(charges[j])), 0);
    if (lgQ < logK) lo = s; else hi = s;
  }
  return lo;
}
for (const [which, answers, known] of [
  ['Gypsum', {}, saturated(-4.58, [2, 2], [1, 1], true)],
  ['Halite', { there: '10', 'there.unit': 'mol/kg', fast: '1', 'fast.unit': 'mol/kg' }, saturated(1.57, [1, 1], [1, 1], false)],
  ['Fluorite', { fast: '0,1' }, saturated(-10.6, [2, 1], [1, 2], true)],
  ['Quartz', { fast: '0.01', 'per.unit': 'days' }, 10 ** -3.98],
]) {
  const g = run(textOf('mineral', { which, ...answers }).text);
  near(`${which}: the water comes to hold`, g.last[0], known, 0.004);
  const there = g.r.y[0][g.k(which)];
  near('  and the solid is less by as much', there - g.last[g.k(which)], g.last[0], 1e-4);
}
{
  const g = run(textOf('mineral', { there: '2' }).text);
  check('of a little gypsum nothing is left', g.last[g.k('Gypsum')] < 2e-6);
}

console.log('--- diffusion into a slab ---');
{
  const { text } = textOf('slab', {});
  const D = 2e-10 * 86400;
  const L = 0.05;
  const t = 20;
  const g = run(text, [t]);
  const y = g.at(0);
  // Crank (1975), (4.17): a sheet closed at one side, held at c0 at the other.
  const exact = (x) => 1 - (4 / Math.PI) * Array.from({ length: 60 }, (_, i) => ((-1) ** i / (2 * i + 1))
    * Math.exp((-D * (2 * i + 1) ** 2 * Math.PI ** 2 * t) / (4 * L * L)) * Math.cos(((2 * i + 1) * Math.PI * (L - x)) / (2 * L))).reduce((a, b) => a + b, 0);
  const off = Math.max(...g.m.grid.centres.map((x, c) => Math.abs(y[c] / 1e-3 - exact(x))));
  check(`after ${t} days the profile is Crank's, to ${off.toExponential(1)} of the water outside`, off < 2e-3);
  const two = run(textOf('slab', { layers: 'two' }).text);
  const last = two.last;
  check('through two layers it goes on falling, and steeper in the tighter one', [last.every((v, c) => !c || v <= last[c - 1] + 1e-12),
    (last[41] - last[60]) > 3 * (last[1] - last[20])], [true, true]);
}

console.log('--- microbes ---');
{
  const g = run(textOf('microbes', {}).text);
  const top = Math.max(...g.r.y.map((y) => y[1]));
  // Were none to die, they would become what they were and the yield of all the food.
  check(`they come to ${(top / (1e-5 + 0.2 * 5e-3)).toPrecision(3)} of what the food could make of them, and die off after`, [top < 1e-5 + 0.2 * 5e-3, top > 0.9 * 0.2 * 5e-3,
    g.last[1] < 0.95 * top, g.last[0] < 1e-9], [true, true, true, true]);
}

console.log('--- a crack in rock ---');
{
  const { text } = textOf('crack', {});
  const g = run(text);
  const out = 19 * g.m.stride * g.n;
  const half = (k) => { const i = g.r.y.findIndex((y) => y[out + k] >= 0.5); return g.r.t[i]; };
  const De = 1e-14 * 31557600;
  // c = erfc(F sqrt(De (eps + rho Kd)) / (2 sqrt(t - tw))) behind endless rock, 1/2 where the argument is 0.4769.
  const known = (holds) => 10 + (1e10 * De * holds) / (4 * 0.476936 ** 2);
  near('half of the tracer comes out after, in years', half(0), known(0.002), 0.12);
  near('  of the one that sticks after', half(1), known(0.002 + 2.7), 0.12);
  check('  as its text says', [/17 years for the tracer/.test(text), /9400 years for the one that sticks/.test(text)], [true, true]);
}

console.log('--- the answers ---');
const faults = (id, answers) => { const g = make(id, answers); return g.faults ? g.faults.map((f) => f.key) : []; };
check('a decimal comma is a decimal point', textOf('beaker', { half: '1,5' }).text === textOf('beaker', { half: '1.5' }).text);
check('what is no number, nought and below are told of, each by its box', faults('beaker', { start: 'much', half: '0' }), ['start', 'half']);
check('  an empty box as well', faults('column', { length: '' }), ['length']);
check('no more pores than there is material', [faults('slab', { pores: '1.2' }), faults('slab', { pores: '1' })], [['pores'], []]);
check('held back less than not at all', [faults('column', { held: '0.5' }), faults('column', { held: '1' })], [['held'], []]);
check('no sorption at all leaves the one that sticks out', textOf('crack', { Kd: '0' }).text.includes('Sticks  '), false);
check('two of one name, and a name that is none', [faults('beaker', { into: 'A' }), faults('beaker', { from: '2 A' }), faults('beaker', { from: '' })], [['into'], ['from'], ['from']]);
check('names with a charge are names', faults('beaker', { from: 'Fe+2', into: 'Fe(OH)2+' }), []);
check('there is no model of another name', !!make('nothing').faults);

console.log(`\n${passed} of ${passed + failed} checks passed`);
process.exitCode = failed ? 1 : 0;
