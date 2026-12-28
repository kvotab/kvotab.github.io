#!/usr/bin/env node
/* Columns that are not one plane of one material: layers, cylinders and spheres (rtm/js/rtm-model.js, columnShape),
   against closed answers -- the flux through layers in a row, ln r and 1/r, a front through two layers, what spreads into
   a ball or a rod, what decays on its way, a flow that thins out -- and by what they must keep: a column whose layers are
   of one material is the column of one to the last bit, a cylinder or a sphere of a great radius is the plane, what is in a
   column changes by what crosses its ends and by its reactions and nothing else, at a state and over a run, and its Jacobian
   is that of its derivative.

       node rtm/tests/test-geometry.js [-v]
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
const { RtmModel, RtmChecks, FacsimileODE } = global;

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
/** A number against the one it should be, to a share of it. */
function near(label, got, want, share) {
  const off = Math.abs(got - want) / Math.abs(want);
  checks += 1;
  const good = off <= share;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${got} against ${want}, ${off.toExponential(2)} apart (allowed ${share})` : ''}`);
  if (!good) failures.push(label);
}

const SOLVER = { method: 'ndf', rtol: 1e-9, atol: 1e-20, matrix: 'auto', norm: 'max', maxOrder: 5, minOrder: 1, hmax: 0, h0: 0, kappa: 1e-3,
  maxJacAge: 20, belowTolRun: 5, stagnationTol: 0.5, maxSteps: 500000, maxPoints: 40000, nonNegative: false, autoAtol: false, smoothEst: true };
const ask = (msg) => { let last = null; handleRtmMessage(msg, (m) => { if (m.type !== 'progress') last = m; }); return last; };
/** A text run by the worker's own handler; what it said, where it failed. */
function runOf(text, solver = {}) {
  const r = ask({ type: 'run', id: 1, text, solver: { ...SOLVER, ...solver } });
  if (r.type !== 'result') throw new Error(`${r.stage}: ${r.error}\n${text}`);
  return r;
}
const budgetOf = (r, name) => ask({ type: 'budget', id: 2, runKey: r.runKey, of: { kind: 'species', name } });
/** The concentration of a species in every cell at the run's last point. */
const lastOf = (r, name) => {
  const k = r.model.species.indexOf(name);
  return r.model.centres.map((_, i) => r.states[(r.n - 1) * r.width + i * r.model.stride * r.model.nspecies + k]);
};
const refusal = (text) => { try { RtmModel.compile(text); return ''; } catch (e) { return e.message; } };
/** The settings of a column, its species and whatever else, as a text. */
const column = (settings, species, more = '') => `<SETTINGS>\nMODE = transport\nTIME_UNIT = year\n${Object.entries(settings)
  .map(([k, v]) => `${k} = ${v}`).join('\n')}\n\n<SPECIES>\n${species}\n\n${more}`;

/** erfc to round-off: the series near 0, the continued fraction beyond. */
function erfc(x) {
  if (x < 0) return 2 - erfc(-x);
  if (x < 2.5) {
    let term = x;
    let sum = x;
    for (let n = 1; n < 200 && Math.abs(term) > 1e-17 * Math.abs(sum); n++) { term *= (-x * x) / n; sum += term / (2 * n + 1); }
    return 1 - (2 / Math.sqrt(Math.PI)) * sum;
  }
  let f = 0;
  for (let k = 80; k >= 1; k--) f = (k / 2) / (x + f);
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
}

/**
 * What a model must keep whatever is in it, at a state with every species in every cell: that what the column holds changes
 * by what crosses its two ends and what the reactions make, and by nothing else -- the largest that it is off by, as a share
 * of what moves -- and that its Jacobian is that of its derivative. With DIFFUSION_GRADIENT = activity the model's Jacobian
 * holds the activity coefficients where they are, on purpose: what is asked there is the derivative of the `neutral` species
 * in themselves, which the ionic strength has nothing of.
 */
function keeps(text, { reacting = false, neutral = null } = {}) {
  const m = RtmModel.compile(text);
  const ns = m.speciesNames.length;
  const y = m.initialState();
  // Seeded, the same at every run of the tests: values of one size, no two alike.
  let seed = 7;
  const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < y.length; k++) y[k] = 0.2 + next();
  const f = new Float64Array(y.length);
  m.rhs(0, y, f);
  const besides = [new Float64Array(ns), new Float64Array(ns)];
  if (m.endsBesides) m.endsBesides(0, y, ...besides);
  let worst = 0;
  for (let s = 0; s < ns; s++) {
    if (!m.mobile[s]) continue;
    let change = 0;
    let size = 0;
    for (let i = 0; i < m.fracture; i++) {
      for (let j = 0; j < m.stride; j++) {
        const water = m.shape.water[i] * (j ? m.matrix.aw * m.matrix.d[j - 1] : 1);
        const at = (i * m.stride + j) * ns + s;
        change += water * m.massOf[at] * f[at];
        size += Math.abs(water * m.massOf[at] * f[at]);
      }
    }
    const end = (face) => face.constant + face.terms.reduce((a, [k, w]) => a + w * y[k], 0);
    const crossed = end(m.faces.left[s]) + besides[0][s] - end(m.faces.right[s]) - besides[1][s];
    if (!reacting) worst = Math.max(worst, Math.abs(change - crossed) / size);
  }
  const jac = RtmModel.verifyJacobian(m, 0, y);
  const asked = (k) => !neutral || neutral.includes(m.speciesNames[k % ns]);
  return { sum: worst, jacobian: [jac.discrepancies.filter((d) => asked(d.row) && asked(d.col)).length, neutral ? null : jac.outsidePattern] };
}
/**
 * And that over a run, solved no more carefully than the page does, the account of it finds nothing made of nothing, and every
 * sum closed: as near as what crossed the ends can be summed over the run's own steps.
 */
const kept = (label, text, opts) => {
  const k = keeps(text, opts);
  const { account } = runOf(text, { rtol: 1e-6 });
  const closed = account.sums > 0 && account.worst.off < 1e-4 && account.worst.beyond === 0 && account.nothing.length === 0;
  check(label, [k.sum < 2e-13 ? 'to round-off' : k.sum, k.jacobian, closed ? 'closed' : account], ['to round-off', [0, null], 'closed']);
};
/** Every state and time of two runs, the same bits. */
const sameBits = (a, b) => a.n === b.n && Buffer.compare(Buffer.from(a.states.buffer), Buffer.from(b.states.buffer)) === 0
  && Buffer.compare(Buffer.from(a.t.buffer), Buffer.from(b.t.buffer)) === 0;

console.log('--- layers ---');
const LAYERS = `<PARAMETERS>
por 0-0.35m 0.43
por 0.35-1.35m 0.2
Dp  0-0.35m 1e-3
Dp  0.35-1.35m 2e-2
`;
{
  // Held at 1 and at 0: what comes through is 1 over the layers' resistances in a row, L/(porosity D).
  const J = 1 / (0.35 / (0.43 * 1e-3) + 1 / (0.2 * 2e-2));
  const r = runOf(column({ CELLS: 27, LENGTH: 1.35, POROSITY: 'por', LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 6000 }, 'A 0 D=Dp left=1 right=0', LAYERS));
  const b = budgetOf(r, 'A');
  near('two layers held at 1 and 0: what comes in at last is 1 over their resistances in a row', b.fluxIn[r.n - 1], J, 1e-9);
  near('  and what goes out is the same', b.fluxOut[r.n - 1], J, 1e-9);
  const c = lastOf(r, 'A');
  near('  and straight in each, by its own slope: at the middle of the first', c[3], 1 - J * (0.175 / (0.43 * 1e-3)), 1e-9);
  near('  and of the second', c[16], J * (0.525 / (0.2 * 2e-2)), 1e-9);
  // What is in it: the water of each layer times what is dissolved there.
  const held = c.reduce((s, v, i) => s + v * (i < 7 ? 0.43 : 0.2) * 0.05, 0);
  near('  the budget counts each cell by its water', b.total[r.n - 1], held, 1e-12);
}
{
  /*
    A front from a face held at 1 into a layer of thickness l, and on into
    another that goes on for ever: the heat of a composite solid, Carslaw and
    Jaeger's 12.8, by its images. D is the diffusivity there and porosity
    times D the conductivity.
  */
  const [por1, D1, por2, D2] = [0.43, 1e-3, 0.2, 2e-2];
  const l = 0.35;
  const exact = (x, t) => {
    const k = Math.sqrt(D1 / D2);
    const sigma = (por2 * D2 * k) / (por1 * D1);
    // Each image is so much of the one before it.
    const a = (sigma - 1) / (sigma + 1);
    const q = 2 * Math.sqrt(D1 * t);
    let sum = 0;
    for (let n = 0; n < 60; n++) {
      sum += x <= l ? a ** n * (erfc((2 * n * l + x) / q) - a * erfc(((2 * n + 2) * l - x) / q))
        : (2 / (1 + sigma)) * a ** n * erfc(((2 * n + 1) * l + k * (x - l)) / q);
    }
    return sum;
  };
  const off = (n) => {
    const r = runOf(column({ CELLS: n, LENGTH: 6.35, POROSITY: 'por', LEFT: 'dirichlet', RIGHT: 'neumann', TEND: 40 }, 'A 0 D=Dp left=1',
      LAYERS.replaceAll('1.35m', '6.35m')));
    const c = lastOf(r, 'A');
    return Math.max(...c.map((v, i) => Math.abs(v - exact(r.model.centres[i], 40))));
  };
  const [coarse, fine] = [off(127), off(254)];
  check('a front through one layer and into the next, against its series of images: within 0.3 % on cells of 5 cm', coarse < 0.003 || coarse);
  check('  and four times nearer on half the cells\' width', (coarse / fine > 3.6 && coarse / fine < 4.4) || [coarse, fine]);
}
{
  // Held at 1, closed at its far end, decaying at k: in each layer C'' = (k/D) C, the water and porosity D C' the same on both sides.
  const [por1, D1, por2, D2, k] = [0.43, 1e-3, 0.2, 2e-2, 0.005];
  const [L1, L2] = [0.35, 1];
  const [m1, m2] = [Math.sqrt(k / D1), Math.sqrt(k / D2)];
  // In the second C = c cosh(m2 (L - x)); at the edge its flux is por2 D2 m2 tanh(m2 L2) times what is there.
  const g = (por2 * D2 * m2 * Math.tanh(m2 * L2)) / (por1 * D1 * m1);
  const J = por1 * D1 * m1 * ((Math.tanh(m1 * L1) + g) / (1 + g * Math.tanh(m1 * L1)));
  const flux = (n) => {
    const r = runOf(column({ CELLS: n, LENGTH: 1.35, POROSITY: 'por', LEFT: 'dirichlet', RIGHT: 'neumann', TEND: 4000 }, 'A 0 D=Dp left=1',
      `${LAYERS}<REACTIONS>\nA =>, k = ${k}\n`));
    return budgetOf(r, 'A').fluxIn[r.n - 1];
  };
  const [coarse, fine] = [flux(54), flux(108)];
  near('what decays on its way through two layers comes in at the rate of its closed answer', fine, J, 2e-3);
  check('  the more nearly, by the square of the cells\' width', ((q) => (q > 3.6 && q < 4.4) || q)((coarse / J - 1) / (fine / J - 1)));
}
{
  // The same flow through both layers: the water is faster where there is less of it, and takes the time of all the water there is.
  const settings = { CELLS: 135, LENGTH: 1.35, POROSITY: 'por', ADVECTION: 1, ADVECTION_SCHEME: 'limited', DIFFUSION: 0, VELOCITY: 0.01, LEFT: 'robin', RIGHT: 'free' };
  const water = 0.35 * 0.43 + 1 * 0.2;
  const r = runOf(column({ ...settings, TEND: water / 0.01 }, 'A 0 left=1', LAYERS));
  near('a front of the water\'s own is half-way through as the last of the old water leaves', budgetOf(r, 'A').cumIn[r.n - 1], water, 1e-9);
  const c = lastOf(r, 'A');
  check('  and stands at the outlet', [c[120] > 0.9, c[134] > 0.3 && c[134] < 0.7], [true, true]);
  const long = runOf(column({ ...settings, TEND: 300 }, 'A 0 left=1 R=3', LAYERS));
  near('at last the column holds what flows in, in all its water and as many times that as R', budgetOf(long, 'A').total[long.n - 1], 3 * water, 1e-6);
  near('TRAVEL_TIME is that water over the flow', RtmModel.compile(column({ ...settings, TEND: 1, VELOCITY: undefined, TRAVEL_TIME: water / 0.01 }, 'A 0 left=1', LAYERS)
    .replace('VELOCITY = undefined\n', '')).settings.VELOCITY, 0.01, 1e-12);
}
{
  // A salt of two ions across two layers: neither goes without the other, and the pair at 2 D+ D-/(D+ + D-) in each.
  const D = (a, b) => (2 * a * b) / (a + b);
  const J = 0.1 / (0.35 / (0.43 * D(1e-3, 3e-3)) + 1 / (0.2 * D(2e-2, 6e-2)));
  const r = runOf(column({ CELLS: 27, LENGTH: 1.35, POROSITY: 'por', DIFFUSION: 'nernst-planck', LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 6000 },
    'M+ 1e-3 D=Dm left=0.101 right=0.001\nX- 1e-3 D=Dx left=0.101 right=0.001',
    `${LAYERS}Dm 0-0.35m 1e-3\nDm 0.35-1.35m 2e-2\nDx 0-0.35m 3e-3\nDx 0.35-1.35m 6e-2\n`));
  const c = lastOf(r, 'M+');
  const x = lastOf(r, 'X-');
  check('a salt through two layers stays neutral in every cell', Math.max(...c.map((v, i) => Math.abs(v - x[i]) / v)) < 1e-9);
  // Its slope in each layer is the flux over the porosity times the pair's own diffusivity.
  near('  and spreads through each at the pair\'s own diffusivity', (c[2] - c[3]) / 0.05, J / (0.43 * D(1e-3, 3e-3)), 1e-7);
  near('  the second too', (c[20] - c[21]) / 0.05, J / (0.2 * D(2e-2, 6e-2)), 1e-7);
}

{
  // Layers by their D alone, with the one porosity: amounts are to each m2 of the water then, and the porosity is in none of them.
  const J = 1 / (0.35 / 1e-3 + 1 / 2e-2);
  const settings = { CELLS: 27, LENGTH: 1.35, POROSITY: 0.2, LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 6000 };
  const r = runOf(column(settings, 'A 0 D=Dp left=1 right=0', LAYERS));
  near('two layers of one porosity: what goes through at last, to each m2 of the water', budgetOf(r, 'A').fluxOut[r.n - 1], J, 1e-9);
  check('  is said to be that', r.model.shape.counted.per, 'per m² of the water\'s cross-section');
  // A layer in which it does not spread at all: nothing beyond the first cell's side of it, the layer before it full.
  const shut = runOf(column({ ...settings, POROSITY: 'por' }, 'A 0 D=Dp left=1 right=0', `${LAYERS}Dp 0.35-0.6m 0\n`));
  const c = lastOf(shut, 'A');
  check('a layer that it does not spread in lets nothing through', [c.slice(0, 7).every((v) => Math.abs(v - 1) < 1e-6), c.slice(7).every((v) => v === 0), budgetOf(shut, 'A').cumOut[shut.n - 1]], [true, true, 0]);
}

console.log('\n--- what every column of layers keeps ---');
{
  const two = 'A 0 D=Dp left=1 right=0.3\nB 0 D=0.004 left=0.2 R=Rb';
  const params = `${LAYERS}Rb 0-0.35m 5\nRb 0.35-1.35m 1.5\n`;
  const ends = { CELLS: 27, LENGTH: 1.35, POROSITY: 'por', TEND: 10 };
  const flow = { ADVECTION: 1, VELOCITY: 0.01 };
  kept('held at both ends', column({ ...ends, LEFT: 'dirichlet', RIGHT: 'dirichlet' }, two, params));
  kept('a flow in at one end and out at the other', column({ ...ends, ...flow, LEFT: 'robin', RIGHT: 'free' }, two, params));
  kept('  the other way', column({ ...ends, ...flow, VELOCITY: -0.01, LEFT: 'free', RIGHT: 'robin' }, two, params));
  kept('  with a dispersion of its own, on past its end', column({ ...ends, ...flow, PECLET: 7, LEFT: 'dirichlet', RIGHT: 'semi-infinite' }, two, params));
  kept('  that end with no cells past it', column({ ...ends, ...flow, PECLET: 7, LEFT: 'dirichlet', RIGHT: 'semi-infinite', EXTRA_CELLS: 0 }, two, params));
  kept('  by the limited scheme', column({ ...ends, ...flow, ADVECTION_SCHEME: 'limited', PECLET: 30, LEFT: 'robin', RIGHT: 'free' }, two, params));
  kept('  the other way too', column({ ...ends, ...flow, VELOCITY: -0.01, ADVECTION_SCHEME: 'limited', LEFT: 'free', RIGHT: 'dirichlet' }, two, params));
  kept('a reservoir at either end', column({ ...ends, ...flow, LEFT: 'reservoir', RIGHT: 'reservoir' }, two, params));
  kept('on cells of different widths', column({ ...ends, ...flow, GRID: 'log', GRID_RATIO: 12, PECLET: 9, LEFT: 'robin', RIGHT: 'free' }, two, params));
  kept('with a rock beside it', column({ ...ends, ...flow, LEFT: 'robin', RIGHT: 'free', WETTED_SURFACE: 50, MATRIX_DEPTH: 0.2, MATRIX_POROSITY: 0.01, MATRIX_CELLS: 5 },
    `${two.replace('R=Rb', 'R=Rb Dm=1e-5 Kd=1e-4')}`, params));
  const ions = 'M+ 1e-3 D=Dp left=0.1 right=0.2\nK+ 1e-3 D=0.004 left=0.2 right=0.1\nX- 1e-3 D=0.03 left=0.3 right=0.3 R=Rb';
  const pull = { ...ends, ...flow, DIFFUSION: 'nernst-planck' };
  kept('ions that pull on each other', column({ ...pull, LEFT: 'dirichlet', RIGHT: 'dirichlet' }, ions, params));
  kept('  between two reservoirs', column({ ...pull, LEFT: 'reservoir', RIGHT: 'reservoir' }, ions, params));
  kept('  on past the end', column({ ...pull, PECLET: 7, LEFT: 'robin', RIGHT: 'semi-infinite' }, ions, params));
  const down = { ...ends, ...flow, ACTIVITY: 'davies', DIFFUSION_GRADIENT: 'activity' };
  const besides = `${ions}\nN 1e-3 D=Dp left=0.1 right=0.4`;
  kept('  what spreads down its activity', column({ ...down, LEFT: 'dirichlet', RIGHT: 'dirichlet' }, besides, params), { neutral: ['N'] });
  kept('  and pulls on the rest besides', column({ ...down, DIFFUSION: 'nernst-planck', LEFT: 'reservoir', RIGHT: 'semi-infinite' }, besides, params), { neutral: ['N'] });
  const byD = { ...ends, ...flow, POROSITY: 0.2 };
  kept('layers of one porosity', column({ ...byD, PECLET: 9, LEFT: 'dirichlet', RIGHT: 'free' }, two, params));
  kept('  and ions in them', column({ ...byD, DIFFUSION: 'nernst-planck', LEFT: 'dirichlet', RIGHT: 'dirichlet' }, ions, params));
}

console.log('\n--- a cylinder and a sphere ---');
// What a face of each is, and what the way from one radius to another counts.
const ROUND = {
  cylinder: { area: (r) => 2 * Math.PI * r, volume: (a, b) => Math.PI * (b * b - a * a), way: (a, b) => Math.log(b / a) / (2 * Math.PI) },
  sphere: { area: (r) => 4 * Math.PI * r * r, volume: (a, b) => (4 / 3) * Math.PI * (b ** 3 - a ** 3), way: (a, b) => (1 / a - 1 / b) / (4 * Math.PI) },
};
for (const [shape, is] of Object.entries(ROUND)) {
  {
    // Seven cells of 0.3 m round a hole of 5 cm: far too coarse for anything that is not worked out as it is.
    const r = runOf(column({ GEOMETRY: shape, INNER_RADIUS: 0.05, LENGTH: 2.1, CELLS: 7, POROSITY: 0.3, LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 2e4 },
      'A 0 D=0.01 left=1 right=0.2'));
    const b = budgetOf(r, 'A');
    const J = (0.3 * 0.01 * 0.8) / is.way(0.05, 2.15);
    near(`a ${shape} held at 1 inside and 0.2 outside: what comes in is that over the way between, however coarse the cells`, b.fluxIn[r.n - 1], J, 1e-12);
    near('  and what goes out is the same', b.fluxOut[r.n - 1], J, 1e-10);
    const c = lastOf(r, 'A');
    check(`  the profile is that of ${shape === 'cylinder' ? 'ln r' : '1/r'} in every cell`,
      Math.max(...c.map((v, i) => Math.abs(v - (1 - 0.8 * (is.way(0.05, r.model.centres[i]) / is.way(0.05, 2.15)))))) < 1e-12);
    near('  and the budget counts each cell by its own volume of water', b.total[r.n - 1],
      c.reduce((sum, v, i) => sum + v * 0.3 * is.volume(0.05 + 0.3 * i, 0.35 + 0.3 * i), 0), 1e-12);
  }
  {
    // Two layers round it in a row: the ways add up, each over its porosity and its D.
    const J = 1 / (is.way(0.5, 0.85) / (0.43 * 1e-3) + is.way(0.85, 1.85) / (0.2 * 2e-2));
    const r = runOf(column({ GEOMETRY: shape, INNER_RADIUS: 0.5, LENGTH: 1.35, CELLS: 27, POROSITY: 'por', LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 1e4 },
      'A 0 D=Dp left=1 right=0', LAYERS));
    near('  two layers round it let through 1 over their resistances in a row', budgetOf(r, 'A').fluxOut[r.n - 1], J, 1e-8);
  }
  {
    // A salt of a slow ion and a fast one goes at the pair's own 2 D1 D2/(D1 + D2), on cells as coarse as those above.
    const r = runOf(column({ GEOMETRY: shape, INNER_RADIUS: 0.05, LENGTH: 2.1, CELLS: 7, POROSITY: 0.3, DIFFUSION: 'nernst-planck', LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 2e4 },
      'M+ 0.2 D=0.01 left=1 right=0.2\nX- 0.2 D=0.03 left=1 right=0.2'));
    near('  a salt round it, each of its ions as much as the other', budgetOf(r, 'M+').fluxIn[r.n - 1], (0.3 * 0.015 * 0.8) / is.way(0.05, 2.15), 1e-9);
    near('  and out', budgetOf(r, 'X-').fluxOut[r.n - 1], (0.3 * 0.015 * 0.8) / is.way(0.05, 2.15), 1e-8);
  }
}
{
  /*
    A ball in water held at 1, none in it at the start: Crank's series for
    what is in it (6.20) and where (6.18), and the same for a rod, by the
    zeros of J0 (5.22, 5.23). T is D t/a^2.
  */
  const J = (nu, x) => { let v = 0; const n = 200; for (let i = 0; i < n; i++) { const q = (Math.PI * (i + 0.5)) / n; v += Math.cos(nu * q - x * Math.sin(q)); } return v / n; };
  const zeros = Array.from({ length: 40 }, (_, k) => {
    let x = (k + 0.75) * Math.PI;
    for (let i = 0; i < 40; i++) x += J(0, x) / J(1, x);
    return x;
  });
  const series = {
    sphere: { taken: (T) => { let v = 1; for (let n = 1; n < 400; n++) v -= (6 / (Math.PI * n) ** 2) * Math.exp(-((n * Math.PI) ** 2) * T); return v; },
      at: (r, T) => { let v = 1; for (let n = 1; n < 400; n++) v += (2 / (Math.PI * r)) * ((-1) ** n / n) * Math.sin(n * Math.PI * r) * Math.exp(-((n * Math.PI) ** 2) * T); return v; } },
    cylinder: { taken: (T) => zeros.reduce((v, a) => v - (4 / (a * a)) * Math.exp(-a * a * T), 1),
      at: (r, T) => zeros.reduce((v, a) => v - ((2 * J(0, a * r)) / (a * J(1, a))) * Math.exp(-a * a * T), 1) },
  };
  for (const [shape, is] of Object.entries(ROUND)) {
    const a = 0.02;
    const D = 1e-3;
    const at = (T, n) => {
      const r = runOf(column({ GEOMETRY: shape, LENGTH: a, CELLS: n, POROSITY: 0.25, RIGHT: 'dirichlet', TEND: (T * a * a) / D }, `A 0 D=${D} right=1`));
      const b = budgetOf(r, 'A');
      return { taken: b.total[r.n - 1] / (0.25 * is.volume(0, a)), came: -b.cumOut[r.n - 1] / (0.25 * is.volume(0, a)),
        off: Math.max(...lastOf(r, 'A').map((v, i) => Math.abs(v - series[shape].at(r.model.centres[i] / a, T)))) };
    };
    for (const T of [0.01, 0.05, 0.1, 0.3]) near(`a solid ${shape} takes up, at D t/a2 = ${T}, what its series says`, at(T, 80).taken, series[shape].taken(T), T < 0.05 ? 1.2e-3 : 2e-4);
    const [coarse, fine] = [at(0.05, 40), at(0.05, 80)];
    check('  where its series has it, in every cell', fine.off < 2e-4 || fine.off);
    check('  four times nearer on half the cells\' width, what is taken up and where', [coarse.taken, coarse.off].map((v, i) => {
      const q = i ? v / fine.off : (v / series[shape].taken(0.05) - 1) / (fine.taken / series[shape].taken(0.05) - 1);
      return (q > 3.6 && q < 4.4) || q;
    }), [true, true]);
    near('  and what came in by its surface is what is in it', fine.came, fine.taken, 1e-5);
  }
}
{
  /*
    What decays on its way: at last D (C'' + (g/r) C') = k C. In a ball held
    at its surface C goes as sinh(m r)/r, in a rod as I0(m r); round a ball,
    held at its surface and at nought further out, as sinh(m (b - r))/r.
  */
  const [D, por, k] = [1e-3, 0.4, 0.09];
  const m = Math.sqrt(k / D);
  const I = (nu, x) => { let v = 0; let term = (x / 2) ** nu; for (let j = 0; j < 80; j++) { v += term; term *= (x * x) / 4 / ((j + 1) * (j + 1 + nu)); } return v; };
  const flux = (settings, species, end, n) => {
    const r = runOf(column({ ...settings, POROSITY: por, CELLS: n, TEND: 400 }, species, `<REACTIONS>\nA =>, k = ${k}\n`));
    return budgetOf(r, 'A')[end][r.n - 1];
  };
  const cases = [
    ['a ball that uses up what comes into it', { GEOMETRY: 'sphere', LENGTH: 0.3, RIGHT: 'dirichlet' }, 'A 0 D=1e-3 right=2', 'fluxOut',
      -4 * Math.PI * 0.3 * por * D * 2 * ((m * 0.3) / Math.tanh(m * 0.3) - 1)],
    ['a rod', { GEOMETRY: 'cylinder', LENGTH: 0.3, RIGHT: 'dirichlet' }, 'A 0 D=1e-3 right=2', 'fluxOut',
      (-2 * Math.PI * 0.3 * por * D * 2 * m * I(1, m * 0.3)) / I(0, m * 0.3)],
    ['what a ball gives off, decaying round it', { GEOMETRY: 'sphere', INNER_RADIUS: 0.2, LENGTH: 0.5, LEFT: 'dirichlet', RIGHT: 'dirichlet' }, 'A 0 D=1e-3 left=1 right=0', 'fluxIn',
      4 * Math.PI * 0.2 * por * D * ((m * 0.2) / Math.tanh(m * 0.5) + 1)],
  ];
  for (const [label, settings, species, end, J] of cases) {
    const [coarse, fine] = [40, 80].map((n) => flux(settings, species, end, n));
    near(`${label}: at last at the rate of its closed answer`, fine, J, 2e-3);
    check('  the more nearly, by the square of the cells\' width', ((q) => (q > 3.6 && q < 4.4) || q)((coarse / J - 1) / (fine / J - 1)));
  }
}
{
  /*
    A flow outwards, held at 1 where it begins and at 0 where it ends: the
    flux is the same through every face, Q C - A(r) por D C'. Between
    cylinders C is a + b r^nu, nu = Q/(2 pi por D); between spheres
    a + b exp(-p/r), p = Q/(4 pi por D).
  */
  const [r1, r2, D, por, q] = [0.5, 2.5, 0.05, 0.3, 0.09];
  for (const [shape, is] of Object.entries(ROUND)) {
    const Q = q * is.area(r1);
    const f = shape === 'cylinder' ? (r) => (r / r2) ** (Q / (2 * Math.PI * por * D)) : (r) => Math.exp((Q / (4 * Math.PI * por * D)) * (1 / r2 - 1 / r));
    const J = Q / (1 - f(r1));
    const at = (n, scheme, way = 1) => {
      const r = runOf(column({ GEOMETRY: shape, INNER_RADIUS: r1, LENGTH: r2 - r1, CELLS: n, POROSITY: por, ADVECTION: 1, ADVECTION_SCHEME: scheme, VELOCITY: way * q,
        LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 4000 }, `A 0 D=${D} left=${way > 0 ? 1 : 0} right=${way > 0 ? 0 : 1}`));
      return { flux: budgetOf(r, 'A').fluxOut[r.n - 1], c: lastOf(r, 'A'), x: r.model.centres };
    };
    const off = (n, scheme) => { const a = at(n, scheme); return Math.max(...a.c.map((v, i) => Math.abs(v - (1 - f(a.x[i])) / (1 - f(r1))))); };
    const [coarse, fine] = shape === 'cylinder' ? [off(20, 'limited'), off(40, 'limited')] : [off(80, 'limited'), off(160, 'limited')];
    check(`a flow out through a ${shape}, against diffusion from its far side: the profile, by the limited scheme`, fine < 5e-4 || fine);
    check('  and more than three times nearer on half the cells\' width', coarse / fine > 3 || [coarse, fine]);
    const [once, twice] = [at(80, 'upwind').flux, at(160, 'upwind').flux];
    near('  the flux, by the upwind scheme', twice, J, 4e-3);
    check('  which is of the first order: twice nearer', ((x) => (x > 1.8 && x < 2.2) || x)((once - J) / (twice - J)));
    // Inwards, from 1 outside to 0 at the inner face: Q C - A por D C' again, Q below nought.
    const g = (r) => 1 / f(r);
    near('  and inwards', at(80, 'limited', -1).flux, -Q * (g(r1) / (g(r1) - g(r2))), 2e-3);
  }
}
{
  // Water alone: it fills the volume there is, and is as long on its way.
  for (const [shape, is] of Object.entries(ROUND)) {
    const water = 0.3 * is.volume(0.5, 2.5);
    const Q = 0.02 * is.area(0.5);
    const settings = { GEOMETRY: shape, INNER_RADIUS: 0.5, LENGTH: 2, CELLS: 100, POROSITY: 0.3, ADVECTION: 1, ADVECTION_SCHEME: 'limited', DIFFUSION: 0, LEFT: 'robin', RIGHT: 'free' };
    const r = runOf(column({ ...settings, VELOCITY: 0.02, TEND: water / Q }, 'A 0 left=1'));
    near(`the water of a ${shape} is changed as the flow through its inner face has brought as much as it holds`, budgetOf(r, 'A').cumIn[r.n - 1], water, 1e-9);
    const c = lastOf(r, 'A');
    check('  the front at the outlet then, and no further', [c[90] > 0.9, c[99] > 0.3 && c[99] < 0.7], [true, true]);
    near('  which is its travel time', r.model.travelTime, water / Q, 1e-12);
    near('  and TRAVEL_TIME gives the flow back', RtmModel.compile(column({ ...settings, TRAVEL_TIME: water / Q, TEND: 1 }, 'A 0 left=1')).settings.VELOCITY, 0.02, 1e-12);
  }
}

console.log('\n--- what every cylinder and sphere keeps ---');
for (const shape of ['cylinder', 'sphere']) {
  const two = 'A 0 D=Dp left=1 right=0.3\nB 0 D=0.004 left=0.2 R=Rb';
  const params = `${LAYERS}Rb 0-0.35m 5\nRb 0.35-1.35m 1.5\n`;
  const ends = { GEOMETRY: shape, INNER_RADIUS: 0.4, CELLS: 27, LENGTH: 1.35, POROSITY: 'por', TEND: 10 };
  const flow = { ADVECTION: 1, VELOCITY: 0.05 };
  const solid = { ...ends, INNER_RADIUS: 0 };
  const ions = 'M+ 1e-3 D=Dp left=0.1 right=0.2\nK+ 1e-3 D=0.004 left=0.2 right=0.1\nX- 1e-3 D=0.03 left=0.3 right=0.3 R=Rb';
  const pull = { ...ends, ...flow, DIFFUSION: 'nernst-planck' };
  kept(`${shape}: held at both ends`, column({ ...ends, LEFT: 'dirichlet', RIGHT: 'dirichlet' }, two, params));
  kept('  solid, held at its surface', column({ ...solid, RIGHT: 'dirichlet' }, two, params));
  kept('  solid, in a reservoir', column({ ...solid, RIGHT: 'reservoir' }, two, params));
  kept('  a flow outwards', column({ ...ends, ...flow, LEFT: 'robin', RIGHT: 'free' }, two, params));
  kept('  and inwards', column({ ...ends, ...flow, VELOCITY: -0.05, LEFT: 'free', RIGHT: 'robin' }, two, params));
  kept('  with a dispersion of its own, on past its end', column({ ...ends, ...flow, PECLET: 7, LEFT: 'dirichlet', RIGHT: 'semi-infinite', EXTRA_CELLS: 9 }, two, params));
  kept('  that end with no cells past it', column({ ...ends, ...flow, PECLET: 7, LEFT: 'dirichlet', RIGHT: 'semi-infinite', EXTRA_CELLS: 0 }, two, params));
  kept('  by the limited scheme', column({ ...ends, ...flow, ADVECTION_SCHEME: 'limited', PECLET: 30, LEFT: 'robin', RIGHT: 'free' }, two, params));
  kept('  the other way too', column({ ...ends, ...flow, VELOCITY: -0.05, ADVECTION_SCHEME: 'limited', LEFT: 'free', RIGHT: 'dirichlet' }, two, params));
  kept('  a reservoir at either end', column({ ...ends, ...flow, LEFT: 'reservoir', RIGHT: 'reservoir' }, two, params));
  kept('  on cells of different widths', column({ ...ends, ...flow, GRID: 'log', GRID_RATIO: 12, PECLET: 9, LEFT: 'robin', RIGHT: 'free' }, two, params));
  kept('  ions that pull on each other', column({ ...pull, LEFT: 'dirichlet', RIGHT: 'dirichlet' }, ions, params));
  kept('  between two reservoirs', column({ ...pull, LEFT: 'reservoir', RIGHT: 'reservoir' }, ions, params));
  kept('  what spreads down its activity, solid', column({ ...solid, ACTIVITY: 'davies', DIFFUSION_GRADIENT: 'activity', RIGHT: 'dirichlet' },
    `${ions}\nN 1e-3 D=Dp right=0.4`, params), { neutral: ['N'] });
}

console.log('\n--- what is made, taken, held and moved in one ---');
for (const [label, settings] of [['layers', {}], ['a cylinder of them', { GEOMETRY: 'cylinder', INNER_RADIUS: 0.4 }], ['a sphere of them', { GEOMETRY: 'sphere', INNER_RADIUS: 0.4 }]]) {
  const flow = { CELLS: 27, LENGTH: 1.35, POROSITY: 'por', ADVECTION: 1, VELOCITY: 0.05, LEFT: 'robin', RIGHT: 'free', TEND: 20, ...settings };
  const r = runOf(column(flow, 'CO2 0 D=Dp left=1\nCO 0 D=Dp\nO2 0.5 fixed', `${LAYERS}\n<REACTIONS>\nCO2 => CO, k = 0.05\nCO + O2 => CO2, k = 0.01\n`));
  const at = r.n - 1;
  const b = budgetOf(r, 'CO2');
  const of = { kind: 'species', name: 'CO2' };
  const { lines } = ask({ type: 'lines', id: 3, runKey: r.runKey, of });
  const [gone, back] = lines.map((l) => l.madeCum[at] + l.takenCum[at]);
  near(`${label}: what the two lines did to a species is what its budget is left with`, gone + back, b.byReactions[at], 1e-4);
  near('  what holding gave of another is what the line took of it', budgetOf(r, 'O2').byHolding[at], back, 1e-9);
  const { links } = ask({ type: 'flows', id: 4, runKey: r.runKey, of: { kind: 'element', name: 'C' } });
  const link = (from, to) => (links.find((l) => l.from === from && l.to === to) || {}).value;
  near('  where the carbon goes: in at the one end, as the budget has it', link('#inLeft', 'CO2'), b.cumIn[at], 1e-12);
  near('  from one species to the other, what the lines did', link('CO2', 'CO'), -(gone + back), 1e-12);
  near('  and built up', link('CO2', '#builtUp'), b.total[at] - b.total[0], 1e-12);
  const q = runOf(column({ ...flow, EQUILIBRATE: 'always' }, 'A 1 D=Dp left=1\nB 1 D=Dp left=0', `${LAYERS}\n<EQUILIBRIUM>\nA <=> B, logK = 0.3\n`));
  const { relations: [moved] } = ask({ type: 'relations', id: 5, runKey: q.runKey, of: { kind: 'species', name: 'B' } });
  near('  what a relation moved of one is what its budget is left with', moved.part[q.n - 1], budgetOf(q, 'B').byReactions[q.n - 1], 1e-4);
}

console.log('\n--- of a great radius: the plane ---');
{
  /*
    The same slab out of a cylinder and a ball of ten thousand kilometres:
    everything there is of it, over the area of its inner face, is the
    plane's, whose amounts are to each m2 of its water's own cross-section.
  */
  const R = 1e7;
  const cases = [
    ['a decaying tracer held at one end', { LEFT: 'dirichlet', RIGHT: 'neumann' }, 'A 0 D=0.01 left=1\nB 0 D=0.02'],
    ['a flow with its own dispersion, on past the end', { ADVECTION: 1, VELOCITY: 0.02, PECLET: 9, LEFT: 'robin', RIGHT: 'semi-infinite', EXTRA_CELLS: 9 }, 'A 0 left=1\nB 0 R=2'],
    ['the limited scheme, inwards', { ADVECTION: 1, VELOCITY: -0.02, ADVECTION_SCHEME: 'limited', LEFT: 'free', RIGHT: 'dirichlet' }, 'A 0 D=0.001 right=1\nB 0 D=0.001 right=0.1'],
    ['ions between two waters', { DIFFUSION: 'nernst-planck', LEFT: 'dirichlet', RIGHT: 'dirichlet' }, 'A+ 1e-3 D=0.01 left=0.1\nB- 1e-3 D=0.03 left=0.1'],
  ];
  for (const [label, settings, species] of cases) {
    const ions = label.startsWith('ions');
    const text = (more) => column({ ...settings, ...more, CELLS: 30, LENGTH: 1.5, POROSITY: 0.25, TEND: 40 }, species, ions ? '' : '<REACTIONS>\nA => B, k = 0.05\nB =>, k = 0.02\n');
    const name = ions ? 'B-' : 'B';
    const numbers = (r, area) => { const b = budgetOf(r, name); return [...lastOf(r, name), b.total[r.n - 1] / area, b.fluxIn[r.n - 1] / area, b.fluxOut[r.n - 1] / area]; };
    const flat = numbers(runOf(text({})), 1);
    const top = Math.max(...flat.map(Math.abs));
    const apart = Object.entries(ROUND).map(([shape, is]) => {
      const r = runOf(text({ GEOMETRY: shape, INNER_RADIUS: R }));
      return numbers(r, 0.25 * is.area(R)).reduce((most, v, i) => Math.max(most, Math.abs(v - flat[i]) / top), 0);
    });
    check(label, apart.map((v) => v < 2e-6 || v), [true, true]);
  }
}
{
  // A flow that goes on past the end of the column: in a column four times as long it is what it is anyhow.
  const goesOn = (label, settings, more = '', allowed = 5e-4) => {
    const at = (L, right) => runOf(column({ ...settings, LENGTH: L, CELLS: L * 40, ADVECTION: 1, LEFT: 'robin', RIGHT: right, TEND: 30 }, 'A 0 D=0.01 left=1', more));
    const [short, long] = [at(1, 'semi-infinite'), at(4, 'free')];
    const [a, b] = [lastOf(short, 'A'), lastOf(long, 'A')];
    check(`${label}: a semi-infinite end is as if the column went on`, [short.model.extra.n > 1, ((v) => v < allowed || v)(Math.max(...a.map((v, i) => Math.abs(v - b[i]))))], [true, true]);
  };
  for (const shape of ['cylinder', 'sphere']) goesOn(shape, { GEOMETRY: shape, INNER_RADIUS: 1, POROSITY: 0.3, VELOCITY: 0.06 });
  // Of the last layer, which is what the text says of the cells past the first 0.4 m, however long the column is.
  goesOn('layers', { POROSITY: 'por', VELOCITY: 0.01 }, '<PARAMETERS>\npor all 0.25\npor 0-0.4m 0.5\n', 1e-3);
}

console.log('\n--- layers of one material ---');
{
  // The same column three ways: its numbers on their lines, by names that are one number all along, and by that number in two layers.
  const more = '<REACTIONS>\nA => B, k = 0.05\nB =>, k = 0.02\n';
  const cases = [
    ['held at both ends', { CELLS: 27, LENGTH: 1.35, LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 60 }],
    ['a flow with its own dispersion, on past its end, on cells that widen', { CELLS: 40, LENGTH: 1.35, GRID: 'powerlaw', GRID_POWER: 1.6,
      ADVECTION: 1, VELOCITY: 0.01, PECLET: 11, LEFT: 'robin', RIGHT: 'semi-infinite', TEND: 60 }],
    ['the limited scheme, by its travel time', { CELLS: 27, LENGTH: 1.35, ADVECTION_SCHEME: 'limited', TRAVEL_TIME: 30, LEFT: 'dirichlet', RIGHT: 'free', TEND: 60 }],
    ['ions together', { CELLS: 27, LENGTH: 1.35, DIFFUSION: 'nernst-planck', LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 60 }],
  ];
  for (const [label, settings] of cases) {
    const text = (por, D) => column({ ...settings, POROSITY: por }, label.startsWith('ions')
      ? `M+ 1e-3 D=${D} left=0.1\nX- 1e-3 D=0.03 left=0.1` : `A 0 D=${D} left=1\nB 0 D=0.003 R=2`,
    `${por === 'por' ? `<PARAMETERS>\npor 0-0.35m 0.3\npor 0.35-1.35m 0.3\nDp 0-0.35m 0.012\nDp 0.35-1.35m 0.012\n` : ''}${label.startsWith('ions') ? '' : more}`);
    check(`${label}: the same to the last bit`, sameBits(runOf(text('por', 'Dp')), runOf(text(0.3, 0.012))));
  }
}

console.log('\n--- parts of the column in metres ---');
{
  const settings = { CELLS: 20, LENGTH: 1, TEND: 1 };
  const D = (lines, species = 'A 0 D=Dp left=1', more = '') => RtmModel.compile(column(settings, species, `<PARAMETERS>\n${lines}\n${more}`));
  const cells = (m) => Array.from(m.speciesList[0].Dcell || [m.speciesList[0].D]);
  const twos = (a, b) => Array.from({ length: 20 }, (_, i) => (i < a ? 1e-3 : i < b ? 5e-3 : 1e-3));
  check('0.2-0.45m is the cells whose middle is between the two', cells(D('Dp all 1e-3\nDp 0.2-0.45m 5e-3')).map((v, i) => (v === 5e-3 ? i : -1)).filter((i) => i >= 0), [4, 5, 6, 7, 8]);
  check('  the same with its ends the other way round, with an m on both and with an exponent', ['0.45-0.2m', '0.2m-0.45m', '2e-1-4.5e-1m'].map((w) => cells(D(`Dp all 1e-3\nDp ${w} 5e-3`)).join() === twos(4, 9).join()), [true, true, true]);
  check('0.52m is the cell that place is in', cells(D('Dp all 1e-3\nDp 0.52m 5e-3')).indexOf(5e-3), 10);
  const m = D('Dp all 1e-3', 'A 0 D=Dp left=1', '<INITIAL>\nA 0.2-0.45m 3\nA 0.52m 4 fixed\n');
  check('<INITIAL> takes them too', [Array.from(m.initialState()).map((v, i) => (v ? `${i}:${v}` : '')).filter(Boolean), m.held], [['4:3', '5:3', '6:3', '7:3', '8:3', '10:4'], [{ species: 'A', cells: [10] }]]);
  check('and a table measured at a place', RtmModel.compile(column(settings, 'A 0 D=1e-3 left=1', '<DATA>\ntime A cell = 0.52m\n0.5 0.1\n')).data[0].cell, 10);
  check('a line that reaches the end goes on past it', RtmModel.compile(column({ ...settings, ADVECTION: 1, VELOCITY: 1, LEFT: 'robin', RIGHT: 'semi-infinite', EXTRA_CELLS: 3 }, 'A 0 left=1 R=Ra',
    '<PARAMETERS>\nRa 0-0.5m 1\nRa 0.5-1m 7\n')).massOf.slice(-4).join(), '7,7,7,7');
  check('past the end of the column is refused', refusal(column(settings, 'A 0', '<INITIAL>\nA 0.5-1.2m 3\n')), 'Line 12: 0.5-1.2m: 1.2 m is past the end of the column, which is 1 m long.');
  check('a part with no cell\'s middle in it is refused, by the cell it is in', refusal(column(settings, 'A 0', '<INITIAL>\nA 0.21-0.22m 3\n')),
    'Line 12: 0.21-0.22m is no cell: the centre of none lies there. Cell 4 goes from 0.2 to 0.25 m: a layer that thin needs thinner cells.');
}

console.log('\n--- an edge inside a cell ---');
{
  const text = (settings, edge = '0.35', more = '') => column({ TEND: 100, ...settings }, 'A 0 D=Dp left=1', `<PARAMETERS>\nDp 0-${edge}m 1e-3\nDp ${edge}-1.35m 2e-2\n${more}`);
  const of = (t) => { const m = RtmModel.compile(t); return { m, said: RtmChecks.check(t, m).filter((p) => !p.old) }; };
  const mended = (t, fix) => { const e = RtmChecks.applyFix(t, fix); return t.slice(0, e.from) + e.insert + t.slice(e.to); };
  check('one on the side of a cell is not spoken of', of(text({ CELLS: 27, LENGTH: 1.35 })).said, []);
  const [e, ...rest] = of(text({ CELLS: 20, LENGTH: 1.35 })).said;
  check('one inside a cell is said once, where the text first has it, with where the run has it', [e.line, e.said, rest],
    [12, '0.35 m is inside cell 5, which goes from 0.3375 to 0.405 m. A cell belongs to one layer or the other, so the edge is at 0.3375 m in the run.', []]);
  check('  and the fewest cells with a side there', [e.fixes[0].word, of(mended(text({ CELLS: 20, LENGTH: 1.35 }), e.fixes[0])).said], ['CELLS = 27', []]);
  for (const [label, settings, edge, more] of [
    ['cells of different widths: the nearest side is moved there', { CELLS: 20, LENGTH: 1.35, GRID: 'log', GRID_RATIO: 30 }],
    ['cells the text gives by their numbers stay as many as they are', { CELLS: 20, LENGTH: 1.35 }, '0.35', '<INITIAL>\nA 0-3 1\n'],
    ['a place no reasonable number of cells has a side at', { CELLS: 20, LENGTH: 1.35 }, '0.3517'],
  ]) {
    const t = text(settings, edge, more);
    const [p] = of(t).said;
    const now = of(mended(t, p.fixes[0]));
    check(label, [p.fixes[0].word, now.said, now.m.fracture, Array.from(now.m.grid.faces).includes(Number(edge || 0.35))], ['Move a cell\u2019s side there', [], 20, true]);
  }
  // Three cells of a third of a metre that the text gives by their numbers, and both edges in the first: with a side at each it would be 5 cm wide.
  const { said: [two] } = of(column({ TEND: 100, CELLS: 3, LENGTH: 1 }, 'A 0 D=Dp left=1', '<PARAMETERS>\nDp all 1e-3\nDp 0.05-0.2m 2e-2\n<INITIAL>\nA 0 1\n'));
  check('edges that would squeeze a cell get no such fix, and are told what would do', [two.said, two.fixes], ['0.05 and 0.2 m are inside cell 0. A cell belongs to '
    + 'one layer or the other, so these edges are at 0 and 0.3333 m in the run. Thinner cells there, by CELLS or FACES, put them where they are written.', []]);
}

console.log('\n--- the two examples of the page ---');
{
  const { RTM_EXAMPLES } = load('rtm/js', 'rtm-examples.js');
  const textOf = (id) => RTM_EXAMPLES.find((e) => e.id === id).text;
  /** What crosses the outer face at stored point i. */
  const out = (r, name, i) => {
    const face = r.model.faces.right[r.model.species.indexOf(name)];
    return face.constant + face.terms.reduce((s, [k, w]) => s + w * r.states[i * r.width + k], 0);
  };
  const barrier = runOf(textOf('barrier'), { rtol: 1e-6 });
  // Its three rings, by the numbers in its text.
  const parts = [[0.5, 0.9, 0.4 * 0.005], [0.9, 1.5, 0.4 * 0.01], [1.5, 2.5, 0.01 * 0.002]].map(([a, b, spreads]) => Math.log(b / a) / spreads);
  const whole = parts.reduce((a, b) => a + b, 0);
  const last = barrier.n - 1;
  near('clay, backfill and rock round a canister: what gets out in the end is what its text says, of iodide', out(barrier, 'Iodide', last), (2 * Math.PI) / whole, 1e-9);
  near('  and as much of caesium', out(barrier, 'Caesium', last), (2 * Math.PI) / whole, 1e-6);
  const halfAt = (name) => barrier.t[Array.from(barrier.t).findIndex((_, i) => out(barrier, name, i) > Math.PI / whole)];
  check('  the numbers it says: how much a year, the rock\'s share of what holds it, and when half of the end is reached',
    [((2 * Math.PI) / whole).toPrecision(3), Math.round((100 * parts[2]) / whole), Number(halfAt('Iodide').toPrecision(2)), Number(halfAt('Caesium').toPrecision(2))], ['0.000242', 98, 180, 81000]);
  const at = Array.from(barrier.t).findIndex((t) => t >= 100);
  const holds = (name, c) => barrier.states[at * barrier.width + c * 2 + barrier.model.species.indexOf(name)];
  check('  after a hundred years iodide is in the rock, and caesium some 20 cm into the clay', [holds('Iodide', 60) > 0.2, holds('Caesium', 9) > 1e-3, holds('Caesium', 14) < 1e-3], [true, true, true]);

  const grain = runOf(textOf('grain'), { rtol: 1e-6 });
  const told = grain.model.data[0].rows;
  check('oxygen into a grain: what its text gives as the exact answer is the exact answer', told.every(([r, c]) => Math.abs(c / (((0.005 / r) * Math.sinh(5 * (r / 0.005))) / Math.sinh(5)) - 1) < 5e-5) && told.length === 20);
  const c = lastOf(grain, 'O2');
  check('  the run lies on it, to a thousandth', Math.max(...c.map((v, i) => { const x = (i + 0.5) / 50; return Math.abs(v - Math.sinh(5 * x) / x / Math.sinh(5)); })) < 1e-3);
  const used = -out(grain, 'O2', grain.n - 1) / (1e-3 * 0.3 * (4 / 3) * Math.PI * 0.005 ** 3);
  check('  the numbers it says: the middle\'s 7 %, 48 % of what it would use, and 41 % in the middle of one half as large',
    [c[0], used, lastOf(runOf(textOf('grain').replace('LENGTH = 0.005 ', 'LENGTH = 0.0025 ')), 'O2')[0]].map((v) => Math.round(100 * v)), [7, 48, 41]);
  check('  and the tracer has filled it', Math.min(...lastOf(grain, 'Tracer')) > 0.88);
  check('neither has anything said of it', [barrier, grain].map((r) => [r.model.warnings, r.model.problems]), [[[], []], [[], []]]);
}

console.log('\n--- what is refused ---');
{
  const settings = { CELLS: 10, LENGTH: 1, TEND: 1 };
  const why = (species, params, more = {}) => refusal(column({ ...settings, ...more }, species, `<PARAMETERS>\n${params}\n`)).replace(/^Line \d+: /, '');
  check('a name that is no parameter', [why('A 0 D=Dq', 'Dp all 1'), why('A 0', 'Dp all 1', { POROSITY: 'por' })],
    ['D = Dq for A is neither a number nor a parameter in <PARAMETERS>.', 'POROSITY = por is neither a number nor a parameter in <PARAMETERS>.']);
  check('a parameter some cells are given none of', why('A 0 D=Dp', 'Dp 0-0.5m 1e-3'), 'D = Dp for A: no line of <PARAMETERS> gives Dp in cells 5 to 9.');
  check('a porosity above 1, in four figures, and none at all', [why('A 0', 'por all 1 + x/0.3', { POROSITY: 'por' }), why('A 0', 'por 0-4 0.3\npor 5-9 0', { POROSITY: 'por' })],
    ['POROSITY = por is 1.167 in cell 0: a porosity is the share of a cell that is water, above 0 and no more than 1.',
      'POROSITY = por is 0 in cell 5: a porosity is the share of a cell that is water, above 0 and no more than 1.']);
  check('a diffusivity below nought', why('A 0 D=Dp', 'Dp all -1'), 'D = Dp for A is -1 in cell 0: a diffusivity is zero or more.');
  check('the rock\'s by cell, and what to write instead', why('A 0 De=Dp', 'Dp all 1'),
    'De = "Dp" for A: De is how fast it spreads in the rock beside the column, one number for the whole of it. Along the column that is D, which may name a parameter given by cell.');
  check('one given to what never moves', why('C 1 mineral D=Dp', 'Dp all 1').startsWith('C is a mineral, which stays where it is'));

  const round = (more, species = 'A 0 D=1 right=1') => refusal(column({ ...settings, ...more }, species));
  check('INNER_RADIUS where nothing is round, on its line', round({ INNER_RADIUS: 0.5 }),
    'Line 7: INNER_RADIUS is where a cylinder or a sphere begins, and GEOMETRY is plane, which has none: give GEOMETRY = cylinder or sphere, or leave INNER_RADIUS out.');
  check('one below nought', round({ GEOMETRY: 'sphere', INNER_RADIUS: -1 }), 'Line 8: INNER_RADIUS = -1 must be zero, for a solid sphere, or more.');
  check('anything through the middle of a solid one', [round({ GEOMETRY: 'cylinder', LEFT: 'dirichlet' }), round({ GEOMETRY: 'sphere', LEFT: 'reservoir' })], [
    'Line 8: LEFT = dirichlet: with INNER_RADIUS = 0 the cylinder is solid and its left end is its axis, which has no area for anything to pass through. Leave LEFT out, or give the INNER_RADIUS of the rod or the hole it lies round.',
    'Line 8: LEFT = reservoir: with INNER_RADIUS = 0 the sphere is solid and its left end is its middle, which has no area for anything to pass through. Leave LEFT out, or give the INNER_RADIUS of the ball it lies round.']);
  check('  but that it is closed may be said', round({ GEOMETRY: 'sphere', LEFT: 'neumann', RIGHT: 'dirichlet' }), '');
  check('  and left out it is closed', RtmModel.compile(column({ ...settings, GEOMETRY: 'sphere', RIGHT: 'dirichlet' }, 'A 0 D=1 right=1')).settings.LEFT, 'neumann');
  check('a flow out of its middle', [round({ GEOMETRY: 'sphere', ADVECTION: 1, VELOCITY: 1 }), round({ GEOMETRY: 'cylinder', TRAVEL_TIME: 3 }), round({ GEOMETRY: 'cylinder', VELOCITY: 1 })], [
    'Line 9: VELOCITY: with INNER_RADIUS = 0 the sphere is solid, and no water comes out of its middle. Leave VELOCITY out, or give the INNER_RADIUS of the ball it lies round.',
    'Line 8: TRAVEL_TIME: with INNER_RADIUS = 0 the cylinder is solid, and no water comes out of its axis. Leave TRAVEL_TIME out, or give the INNER_RADIUS of the rod or the hole it lies round.', '']);
  check('a surface\'s layer in the middle', round({ GEOMETRY: 'sphere', SURFACE_LAYER: 0.01 }),
    'Line 8: SURFACE_LAYER makes the first cell thin, and in a solid sphere that cell is its middle: its surface is the other end. GRID = powerlaw with a GRID_POWER below 1 makes the cells thin there.');
  check('  and one round a ball stands', round({ GEOMETRY: 'sphere', INNER_RADIUS: 1, SURFACE_LAYER: 0.01 }), '');
  check('a rock matrix beside a round column', round({ GEOMETRY: 'cylinder', INNER_RADIUS: 1, MATRIX_DEPTH: 1, MATRIX_POROSITY: 0.01, WETTED_SURFACE: 5 }),
    'Line 9: MATRIX_DEPTH describes a rock matrix, the rock on both sides of a straight fracture that the water runs along: it goes with GEOMETRY = plane alone. '
    + 'In a cylinder the rock can be a layer of the column itself, with a D and a POROSITY of its own.');
  check('a flow that thins out too fast for a column without an end', round({ GEOMETRY: 'sphere', INNER_RADIUS: 1, ADVECTION: 1, VELOCITY: 0.01, LEFT: 'robin', RIGHT: 'semi-infinite' }),
    'Line 12: The flow through the sphere thins out so fast that what diffuses against it reaches back from beyond 10000 cells past the right-hand end, '
    + 'which RIGHT = semi-infinite would need: give a longer LENGTH with RIGHT = free, or EXTRA_CELLS.');
}

console.log('\n--- the words ---');
{
  const of = (more, species = 'A 0 D=1 right=1', rest = '') => RtmModel.compile(column({ CELLS: 4, LENGTH: 1, TEND: 1, RIGHT: 'dirichlet', ...more }, species, rest));
  check('cylindrical and radial are cylinder, spherical is sphere', ['cylindrical', 'Radial', 'spherical', 'sphere', 'plane'].map((w) => of({ GEOMETRY: w }).shape.geometry), ['cylinder', 'cylinder', 'sphere', 'sphere', 'plane']);
  check('a plane written out is the plane of nothing written, to the last bit', sameBits(runOf(column({ CELLS: 9, LENGTH: 1, TEND: 1, GEOMETRY: 'plane', LEFT: 'dirichlet' }, 'A 0 D=0.1 left=1')),
    runOf(column({ CELLS: 9, LENGTH: 1, TEND: 1, LEFT: 'dirichlet' }, 'A 0 D=0.1 left=1'))));
  const m = of({ GEOMETRY: 'sphere', INNER_RADIUS: 2 }, 'A 0 D=1 left=1\nB 1', '<PARAMETERS>\ndose all 8/r**2\nat all x\n\n<REACTIONS>\nB => A, r = dose\n');
  // B is used up at the dose, which is 8/r^2 at the middle of each cell.
  const f = new Float64Array(m.nspecies);
  m.rhs(0, m.initialState(), f);
  check('r in a parameter is the radius, INNER_RADIUS + x', [0, 1, 2, 3].map((i) => Math.abs(-f[i * 2 + 1] - 8 / (2 + 0.125 + 0.25 * i) ** 2) < 1e-14), [true, true, true, true]);
  check('  and in a plane there is none', [{}, { GEOMETRY: 'sphere' }].map((more) => refusal(column({ CELLS: 4, LENGTH: 1, TEND: 1, ...more }, 'A 0', `<PARAMETERS>\ndose all 8/${more.GEOMETRY ? 'q' : 'r'}**2\n`)).replace(/^Line \d+: /, '')), [
    'In "8/r**2": "r" is not defined here. A parameter may use x (the cell centre, m), w (its width), xl and xr (its faces), i (its index), the tables and the parameters named above it.',
    'In "8/q**2": "q" is not defined here. A parameter may use x (the cell centre, m), w (its width), xl and xr (its faces), i (its index), r (the radius at its centre), the tables and the parameters named above it.']);
}

console.log(failures.length ? `\n${failures.length} of ${checks} checks FAILED:\n  ${failures.join('\n  ')}` : `\nall ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;
