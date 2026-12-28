#!/usr/bin/env node
/* A run taken account of (rtm/js/rtm-account.js), through the worker's own handler: what is made of nothing, what should
   balance and does not, minerals that take up more room than the pores have, why a run came no further, and the words for
   each -- on models whose answers are known, and on every example of the page, of which nothing is to be said.

       node rtm/tests/test-account.js [-v]
*/
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const load = (dir, file) => require(path.join(root, dir, file));
global.FacsimileModel = load('facsimile/js', 'facsimile-model.js');
global.FacsimileODE = load('resources/js', 'facsimile-solver.js');
global.RtmModel = load('rtm/js', 'rtm-model.js');
global.FacsimileOdeJulia = load('facsimile/js', 'facsimile-ode-julia.js');
global.RtmAccount = load('rtm/js', 'rtm-account.js');
global.RtmEdit = load('rtm/js', 'rtm-edit.js');
global.RtmChecks = load('rtm/js', 'rtm-checks.js');
global.RtmProblems = load('rtm/js', 'rtm-problems.js');
const { handleRtmMessage } = load('rtm/js', 'rtm-worker.js');
const { RTM_DEFAULT_MODEL } = load('rtm/js', 'rtm-default.js');
const { RTM_EXAMPLES } = load('rtm/js', 'rtm-examples.js');
const { RtmModel, RtmAccount, FacsimileODE } = global;

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
const near = (got, want, share) => (Math.abs(got - want) <= share * Math.abs(want) ? 'near' : got);

// The settings a run of the page is given.
const SOLVER = { method: 'ndf', rtol: 1e-6, atol: 1e-20, matrix: 'auto', norm: 'max', maxOrder: 5, minOrder: 1, hmax: 0, h0: 0, kappa: 1e-3,
  maxJacAge: 20, belowTolRun: 5, stagnationTol: 0.5, maxSteps: 500000, maxPoints: 4000, nonNegative: true, autoAtol: false, smoothEst: true };
/** A text run by the worker's handler: its answer, or its error. */
function runOf(text, solver = {}) {
  let last = null;
  handleRtmMessage({ type: 'run', id: 1, text, solver: { ...SOLVER, ...solver } }, (m) => { if (m.type !== 'progress') last = m; });
  return last;
}
const batch = (tend, species, reactions) => `<SETTINGS>\nMODE = batch\nTEND = ${tend}\n<SPECIES>\n${species}\n<REACTIONS>\n${reactions}\n`;
const column = (species, reactions, more = '') => `<SETTINGS>\nMODE = transport\nCELLS = 50\nLENGTH = 1\nDIFFUSION = 1\nTIME_UNIT = year\nTEND = 10\n${
  more || 'LEFT = dirichlet\nRIGHT = neumann'}\n<SPECIES>\n${species}\n<REACTIONS>\n${reactions}\n`;
// How a test writes a time, an amount and a distance, for the words.
const F = { time: (t) => `${Number(t.toPrecision(3))} s`, amount: (name, v) => `${Number(v.toPrecision(3))}`, length: (x) => `${Number(x.toPrecision(3))} m` };

console.log('\n--- made of nothing ---');
{
  // A goes at 0.2 a second whatever is left of it: gone after 5 s of 10, and one more of it is made of nothing.
  const blind = batch(10, 'A 1\nB 0', 'A => B, r = k, k = 0.2');
  const [x] = runOf(blind).account.nothing;
  check('a rate that does not read what it uses goes on when it is gone: which, from when, how much, by which line',
    [x.species, near(x.from, 5, 1e-3), near(x.put, 1, 1e-3), x.lines.map((l) => [l.line, l.reads])], ['A', 'near', 'near', [[8, false]]]);
  check('  in words', RtmAccount.nothingWords(x, F),
    'A ran out at 5 s, and line 8 went on using it: 1 more than there was, made of nothing. The rate of line 8 does not read [A].');
  check('with the rule off it goes below nought, by as much', runOf(blind, { nonNegative: false }).account.nothing.map((y) => [y.species, y.below, near(y.put, 1, 1e-3)]),
    [['A', true, 'near']]);
  check('a rate that stops with it has nothing said of it', [batch(10, 'A 1\nB 0', 'A => B, k = 2'), batch(1000, 'S 1\nP 0', 'S => P, r = v*[S]/(0.1 + [S]), v = 0.2')]
    .map((t) => runOf(t).account.nothing.length), [0, 0]);
  // The other of two that react is the one that runs out.
  const second = runOf(batch(100, 'CH4 1e-2\nO2 2.5e-4\nCO2 0', 'CH4 + 2 O2 => CO2, r = k*[CH4], k = 0.005')).account.nothing;
  check('of two that react, the one that runs out is named, and the line reads the other', second.map((y) => [y.species, y.lines.map((l) => l.reads)]), [['O2', [false]]]);
  // In a column, where: the far end is out first.
  const far = runOf(column('A 1 left=1 D=1e-3\nB 0 left=0 D=1e-3', 'A => B, r = 0.5')).account.nothing[0];
  check('in a column, the cell it is worst in, and how far along it is', [far.species, far.place.cell > 20, far.place.x > 0.4, / in cell \d+, 0\.\d+ m along/.test(RtmAccount.nothingWords(far, F))],
    ['A', true, true, true]);
  {
    // A distance is written by how far the column goes on its axis: a plane's length, a sphere's outermost radius.
    const told = (r) => { const to = []; RtmAccount.nothingWords(r, { ...F, length: (x, goes) => { to.push(goes); return ''; } }); return to; };
    const ball = runOf(column('A 1 left=1 D=1e-3\nB 0 left=0 D=1e-3', 'A => B, r = 0.5').replace('LENGTH = 1\n', 'LENGTH = 1\nGEOMETRY = sphere\nINNER_RADIUS = 0.5\n')).account.nothing[0];
    check('  how far the column goes is told with it', [told(far), told(ball)], [[1], [1.5]]);
  }
  check('a species held where it is does not run out', runOf(batch(10, 'A 0 fixed\nB 0', 'A => B, r = 0.2')).account.nothing.length, 0);
}

console.log('\n--- a rate that stops with what it uses ---');
{
  const { stopWith } = RtmAccount;
  check('the law, and a factor that is nought when none is left', stopWith('A => B, r = k, k = 0.2', 'A', 1), 'A => B, r = k*[A]/(0.001 + [A]), k = 0.2');
  check('  a sum in brackets, a comment and the blanks left as they are', stopWith('  A => B,  r = k + q*[C] , k = 2 # why, r = 3', 'A', 5e-4),
    '  A => B,  r = (k + q*[C])*[A]/(5e-7 + [A]) , k = 2 # why, r = 3');
  check('  a comma in brackets is not its end, and a number\'s own minus no difference', stopWith('Ca+2 => X, r = pow(k, 2)*1e-3, k = 2', 'Ca+2', 0.02),
    'Ca+2 => X, r = pow(k, 2)*1e-3*[Ca+2]/(0.00002 + [Ca+2]), k = 2');
  check('a line with no law of its own, and one of two ways, are left', [stopWith('A => B, k = 2', 'A', 1), stopWith('A <=> B, r = k, rb = 0, k = 2', 'A', 1)], [null, null]);
  const text = batch(10, 'A 1\nB 0', 'A => B, r = k, k = 0.2');
  const mended = runOf(text.replace('A => B, r = k, k = 0.2', stopWith('A => B, r = k, k = 0.2', 'A', 1)));
  const { t, states, width, n } = mended;
  const at = (time) => { let i = 0; while (i < n - 1 && t[i] < time) i += 1; return states[i * width]; };
  check('the model run so: nothing made of nothing, and the same as before while there is any', [mended.type, mended.account.nothing, near(at(4), 1 - 0.2 * t[Array.from(t).findIndex((v) => v >= 4)], 0.02)],
    ['result', [], 'near']);
}

console.log('\n--- what nothing changes ---');
{
  const names = (text) => RtmAccount.sums(RtmModel.compile(text)).map((s) => s.name);
  check('A => B => C: their sum, though B and C are also elements', names(batch(10, 'A 1\nB 0\nC 0', 'A => B, k = 1\nB => C, k = 1')), ['A + B + C']);
  check('  with their numbers', names(batch(10, 'X 1\nY 0', '2 X => Y, k = 1')), ['X + 2 Y']);
  check('an element every line balances, by its name, and what else the lines leave as it is', names(batch(10, 'CO2 1e-3\nHCO3- 0\nH+ 1e-7\nH2O 55.5', 'CO2 + H2O => HCO3- + H+, k = 1')),
    ['C', 'CO2 + H+']);
  check('one that a line loses is no sum', names(batch(10, 'A 1\nB 0', 'A => B, k = 1\nB =>, k = 1')), []);
  check('nor one with a species held in it', names(batch(10, 'A 1 fixed\nB 0', 'A => B, k = 1')), []);
  const rob = batch(1e5, 'A 1\nB 0\nC 0', 'A => B, k = 0.04\nB + C => A + C, k = 1e4\n2 B => B + C, k = 3e7');
  const good = runOf(rob).account;
  check('Robertson\'s: the sum holds to the last digits, and nothing is said', [good.sums, good.worst.share < 1e-12, RtmAccount.sumWords(good.worst, F)], [1, true, '']);
  const bad = runOf(rob, { rtol: 0.99, atol: 1 }).account.worst;
  check('  solved carelessly it does not, and that is said', [bad.share > 0.01, /^A \+ B \+ C should stay at 1 and ends at \S+\. The run is not to be trusted: use smaller tolerances\.$/.test(RtmAccount.sumWords(bad, F))], [true, true]);
  // What comes in and goes out is taken into account: a column fed at one end and open at the other.
  const open = runOf(column('A 0 left=1 D=1e-3\nB 0 left=0 D=1e-3', 'A => B, k = 0.5', 'ADVECTION = 1\nVELOCITY = 0.3\nLEFT = robin\nRIGHT = free')).account;
  check('a column that is fed: what came in and went out counted, it closes', [open.worst.open, open.worst.share < 1e-3, RtmAccount.sumWords(open.worst, F)], [true, true, '']);
}

console.log('\n--- the room the minerals take ---');
{
  // Calcite forms at 0.1 (1 + x) mol a litre a second in ten cells over a metre: 36.9 cm3 a mole, so that a litre of it takes
  // 1000/(36.9 * 0.195) s in the last cell, 0.95 m along, and 138.97 to 258 s from there back to the first. The quartz is as it was.
  const forms = (start = '', settings = '', tend = 400) => `<SETTINGS>\nMODE = transport\nCELLS = 10\nLENGTH = 1\nTEND = ${tend}\nLEFT = dirichlet\nRIGHT = neumann\n${settings}<SPECIES>\n`
    + `A 1 fixed\nQuartz 40 mineral Vm=22.7\nCalcite ${start || 0} mineral Vm=36.9\nGypsum 0 mineral\n<PARAMETERS>\nf all 1 + x\n<REACTIONS>\nA => Calcite, r = 0.1*f\n`;
  const filled = (text) => { const r = runOf(text); return r.account ? r.account.filled : r.error; };
  const x = filled(forms());
  check('a mineral that forms at a known rate: where the pores are full first, from when, how much it comes to, in how many cells more',
    [x.full.cell, near(x.full.from, 1000 / (36.9 * 0.195), 1e-6), near(x.full.room, 400 * 0.195 * 0.0369, 1e-6), x.full.more, x.full.by, x.per],
    [9, 'near', 'near', 9, ['Calcite'], 'litre']);
  check('  in words', RtmAccount.filledWords(x, F), 'The pores in cell 9, 0.95 m along, are full from 139 s on, and in 9 more cells later: what has formed there of Calcite '
    + 'takes up to 2.9 L to each litre of water. This model does not close the pores: the run goes on as if there were room.');
  check('  and for the record of the run, with the mineral whose volume is not known', RtmAccount.roomWords(x, F),
    'at most 2.9 L more to each litre of water than at the start, in cell 9, 0.95 m along, at 400 s, without Gypsum, whose Vm is not given');
  const much = filled(forms('50'));
  check('what was there at the start is the rock\'s own and takes nothing of the pores, however much it is', [much.full.cell, near(much.full.from, x.full.from, 1e-6), near(much.full.room, x.full.room, 1e-6)],
    [9, 'near', 'near']);
  const early = filled(forms('', '', 100));
  check('a run that ends before: nothing is said of it but in its record', [early.full, RtmAccount.filledWords(early, F), RtmAccount.roomWords(early, F)],
    [null, '', 'at most 0.72 L more to each litre of water than at the start, in cell 9, 0.95 m along, at 100 s, without Gypsum, whose Vm is not given']);
  // Few points kept: the time between two of them by a straight line, which this is.
  check('of a run that keeps few points, still when', near(runOf(forms(), { maxPoints: 7 }).account.filled.full.from, x.full.from, 1e-3), 'near');

  // One that dissolves makes room for the one that forms: 60 cm3 a mole of B for every 40 of A.
  const turns = (more = '') => `<SETTINGS>\nMODE = transport\nCELLS = 4\nLENGTH = 1\nTEND = 1000\nLEFT = dirichlet\nRIGHT = neumann\n${more}<SPECIES>\nPortlandite 60 mineral Vm=40\nCalcite 0 mineral Vm=60\n`
    + '<REACTIONS>\nPortlandite => Calcite, k = 1\n';
  const t = filled(turns());
  check('one that dissolves makes room for one that forms: a litre more where fifty moles have turned, and the one that grew is named',
    [near(t.full.from, Math.log(6), 2e-3), near(t.full.room, 1.2, 1e-5), t.full.by], ['near', 'near', ['Calcite']]);
  const less = filled(turns().replace('Vm=60', 'Vm=20'));
  check('  and where what forms is smaller there is more room than there was', [less.full, RtmAccount.roomWords(less, F)], [null, 'nowhere more than at the start']);
  const round = filled(turns('GEOMETRY = sphere\nINNER_RADIUS = 2\n'));
  check('in a sphere, by the radius', / in cell 0, at a radius of 2\.13 m, are full/.test(RtmAccount.filledWords(round, F)), true);

  // As the charts draw it.
  const r = runOf(forms('0.5'));
  let q = null;
  handleRtmMessage({ type: 'quantities', id: 2, runKey: r.runKey, keys: ['vol(minerals)'], cells: [3] }, (m) => { q = m; });
  const k = r.model.species.indexOf('Calcite');
  const last = r.n - 1;
  check('as a quantity for the charts: the amount times the volume of a mole at every point, the mineral it is without named',
    [q.type, r.model.quantities.filter((y) => y.group === 'minerals').map((y) => [y.key, y.label, y.unit]),
      [0, 1, last].every((i) => Math.abs(q.values[i] - 40 * 0.0227 - 0.0369 * r.states[i * r.width + 3 * r.model.species.length + k]) < 1e-12), q.values[last] > 1.9],
    ['quantities', [['vol(minerals)', 'volume of the minerals (without Gypsum)', 'L per L of water']], true, true]);

  // From <VOLUMES>, which a model under ACTIVITY has them in for its log K.
  const room = (species, volumes) => {
    try {
      const x = RtmModel.compile(`<SETTINGS>\nMODE = batch\nACTIVITY = davies\n<SPECIES>\nNa+ 0.1\nCl- 0.1\n${species}\n${volumes ? `<VOLUMES>\n${volumes}\n` : ''}`).room;
      return [x.terms.map(([s, v]) => [s, Number(v.toPrecision(12))]), x.without, x.per];
    } catch (e) { return e.message; }
  };
  check('from <VOLUMES> as from Vm on the line, to each kilogram of water there', [room('Halite 1 mineral', 'Halite 27.1'), room('Halite 1 mineral Vm=27.1'), room('Halite 1 mineral Vm=27.1', 'Halite 27.1')],
    Array(3).fill([[[2, 0.0271]], [], 'kilogram']));
  check('  two that are not alike are refused', /Halite is given two volumes, Vm=27\.1 on its line and 30 in <VOLUMES>: one of them is enough\.$/.test(room('Halite 1 mineral Vm=27.1', 'Halite 30')), true);
  // The pressure of a gas held as minerals are, CO2(g), is no solid: neither counted, though a database gives a volume, nor missed.
  check('  the pressure of a gas held as a mineral is no solid, whatever volume it is given: neither in the sum nor named as missing from it',
    [room('Halite 1 mineral\nCO2(g) 10 mineral', 'Halite 27.1'), room('Halite 1 mineral\nCO2(g) 10 mineral', 'Halite 27.1\nCO2(g) 24465'),
      String(room('Halite 1 mineral\nCO2(g) 10 mineral Vm=24465')).replace(/^Line \d+: /, '').slice(0, 44)],
    [[[[2, 0.0271]], [], 'kilogram'], [[[2, 0.0271]], [], 'kilogram'], 'Vm is given to CO2(g), which is no solid. It']);
  const refused = (species) => { try { RtmModel.compile(`<SETTINGS>\nMODE = batch\n<SPECIES>\n${species}\n`); return ''; } catch (e) { return e.message.replace(/^Line \d+: /, ''); } };
  check('Vm is a solid\'s: refused on what is in the water and on a gas, taken on what does not move', [refused('A 1 Vm=20').slice(0, 45), refused('Air 1 gas Vm=20').slice(0, 41), refused('Rust 1 immobile Vm=20'), refused('A 1 mineral Vm=0').slice(0, 13)],
    ['Vm is given to A, which is in the water. It i', 'Vm is given to Air, which is no solid. It', '', 'Vm = 0 for A:']);

  const batchOf = runOf(forms().replace(/MODE = transport\nCELLS = 10\nLENGTH = 1/, 'MODE = batch').replace(/LEFT.*\nRIGHT.*\n/, '').replace('<PARAMETERS>\nf all 1 + x\n', '').replace('0.1*f', '0.1'));
  check('in a batch there are no pores: the volume is there to draw, and nothing is said', [batchOf.account.filled, batchOf.model.quantities.some((y) => y.key === 'vol(minerals)')], [null, true]);
  const without = runOf(forms().replace(/ Vm=[0-9.]+/g, ''));
  check('where no volume is known there is nothing new', [without.account.filled, without.model.quantities.some((y) => y.group === 'minerals')], [null, false]);
}

console.log('\n--- why a run came no further ---');
{
  const said = (text, solver = {}) => {
    const e = runOf(text, solver);
    if (e.type !== 'error') return `it ran: ${e.type}`;
    return `${e.why.cause}: ${RtmAccount.whyWords(e.why, F, { said: e.error, maxSteps: { ...SOLVER, ...solver }.maxSteps })}`;
  };
  const like = (got, want) => (want.test(got) ? 'as it should' : got);
  check('a species that grows without limit, and the line that makes it', like(said(batch(100, 'A 1.0\nB 0', '2 A => 3 A, k = 0.1\nA => B, k = 0.01')),
    /^grows: A grows without limit: it has come to \d+, made by line 8\.$/), 'as it should');
  check('a rate divided by what is not there', said(batch(100, 'A 1.0\nB 0', 'A => B, r = k*[A]/[B], k = 0.01')),
    'norate: the rate of line 8 is no number where [B] is nought, as it is at the start.');
  check('a rate that takes the logarithm of what is below nought', like(said(batch(100, 'A 1\nB 0\nC 0', 'A => B, r = k, k = 0.05\nA => C, r = kk*log(5*[A]-1), kk = 0.001')), /^norate: the rate of line 10 is no number: a root or a logarithm of what is below nought is none, and it reads \[A\]\.$/), 'as it should');
  check('in a column, which cell', like(said(column('A 0.1 D=1e-3 left=2', '2 A => 3 A, k = 1')), /^grows: A grows without limit in cell \d+, 0?\.?\d+ m along: it has come to \d+, made by line 13\.$/), 'as it should');
  check('the steps used up, and how many they were', said(batch(1e5, 'A 1\nB 0\nC 0', 'A => B, k = 0.04\nB + C => A + C, k = 1e4\n2 B => B + C, k = 3e7'), { maxSteps: 200 }).replace(/^\w+: /, ''),
    'it had used up its 200 steps. More of them take it further.');
  const carbon = '<SETTINGS>\nMODE = batch\nTEND = 100\nEQUILIBRATE = always\n<SPECIES>\nH+ 1e-7\nOH- 1e-7\nHCO3- 1e-3\nCO3-2 1e-6\nCO2 1e-4\nX 0\n<EQUILIBRIUM>\n'
    + 'H2O <=> H+ + OH-, logK = -14\nCO3-2 + H+ <=> HCO3-, logK = 10.329\nCO3-2 + 2 H+ <=> CO2 + H2O, logK = 16.681\n<REACTIONS>\nHCO3- => X, r = 1e-4\n';
  check('an element used up that the relations need', like(said(carbon), /^gone: all the C in the water has been used up, by line 17, and the relations held need some of it\.$/), 'as it should');
  const e = runOf(batch(100, 'A 1.0\nB 0', '2 A => 3 A, k = 0.1\nA => B, k = 0.01'));
  check('what had been run before it stopped is handed over with how it ended: how far, of how much, and why',
    [e.partial.ended.asked, e.partial.ended.reached > 9 && e.partial.ended.reached < 11, e.partial.ended.why.cause, e.partial.ended.error === e.error, e.partial.stats.nsteps > 10, !!e.partial.account],
    [100, true, 'grows', true, true, true]);
}

console.log('\n--- between two steps of a solver ---');
for (const [name, text, species] of [
  ['oxygen that methane uses up', batch(100, 'CH4 1e-2\nO2 2.5e-4\nCO2 0', 'CH4 + 2 O2 => CO2, r = k*[CH4], k = 0.005'), 'O2'],
  ['sulphate that methane uses up', batch(100, 'CH4 1e-2\nSO4-2 1e-3\nHS- 0', 'CH4 + SO4-2 => HS-, r = k*[CH4], k = 0.1'), 'SO4-2']]) {
  const m = RtmModel.compile(text);
  const k = m.speciesNames.indexOf(species);
  const outputTimes = Array.from({ length: 401 }, (_, i) => i / 4);
  const at = (rtol) => FacsimileODE.runModel(m, { ...SOLVER, solver: 'ndf', rtol, tend: 100, outputTimes }).grid.y.map((y) => y[k]);
  const [a, b] = [at(1e-6), at(1e-8)];
  check(`${name}: never read below nought, and two runs a hundred times apart in care read the same`,
    [Math.min(...a, ...b) >= 0, Math.max(...a.map((v, i) => Math.abs(v - b[i]))) < 1e-3 * Math.max(...a)], [true, true]);
}

console.log('\n--- the models of the page ---');
for (const e of [{ id: 'the built-in model', text: RTM_DEFAULT_MODEL }, ...RTM_EXAMPLES]) {
  const r = runOf(e.text);
  const a = r.account || {};
  check(`${e.id}: nothing to say of it${r.type === 'result' ? `, ${a.sums} sum${a.sums === 1 ? '' : 's'} followed` : ''}`,
    [r.type, a.nothing ? a.nothing.map((x) => x.species) : null, a.worst ? RtmAccount.sumWords(a.worst, F) : '', RtmAccount.filledWords(a.filled, F)], ['result', [], '', '']);
}

console.log(failures.length ? `\n${failures.length} of ${checks} checks FAILED` : `\nall ${checks} checks passed`);
// Not process.exit(): output still on its way to a pipe would be cut.
process.exitCode = failures.length ? 1 : 0;
