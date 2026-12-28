#!/usr/bin/env node
/* What the page says of a grid that is too coarse for the model on it (rtm/js/rtm-model.js, reaches and the warnings of
   upwinding; rtm/js/rtm-checks.js, coarse), against runs of the model and closed answers: how wide the grid alone makes a
   front, how far in a species reaches from an end that is held and how much of what should come in does, that each way it
   offers puts it right, and that it says nothing where it cannot be certain.

       node rtm/tests/test-grid.js [-v]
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
const { RtmModel, RtmChecks } = global;

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
/** A number against the one it should be, `allowed` apart at most. */
function near(label, got, want, allowed) {
  checks += 1;
  const good = Math.abs(got - want) <= allowed;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${got} against ${want} (allowed ${allowed})` : ''}`);
  if (!good) failures.push(label);
}

const SOLVER = { method: 'ndf', rtol: 1e-8, atol: 1e-20, matrix: 'auto', norm: 'max', maxOrder: 5, minOrder: 1, hmax: 0, h0: 0, kappa: 1e-3,
  maxJacAge: 20, belowTolRun: 5, stagnationTol: 0.5, maxSteps: 500000, maxPoints: 40000, nonNegative: false, autoAtol: false, smoothEst: true };
/** A text run by the worker's own handler; what it said, where it failed. */
function runOf(text) {
  let last = null;
  handleRtmMessage({ type: 'run', id: 1, text, solver: SOLVER }, (m) => { if (m.type !== 'progress') last = m; });
  if (last.type !== 'result') throw new Error(`${last.stage}: ${last.error}\n${text}`);
  return last;
}
/** The concentration of the first species in every cell, at the run's last point. */
const lastOf = (r) => r.model.centres.map((_, i) => r.states[(r.n - 1) * r.width + i * r.model.stride * r.model.nspecies]);
/** The settings of a column, its species and whatever else, as a text. */
const column = (settings, species, more = '') => `<SETTINGS>\nMODE = transport\n${Object.entries(settings)
  .map(([k, v]) => `${k} = ${v}`).join('\n')}\n\n<SPECIES>\n${species}\n\n${more}`;
const said = (text) => RtmChecks.check(text, RtmModel.compile(text));
/** A text with a fix put in. */
function mended(text, fix) {
  const e = RtmChecks.applyFix(text, fix);
  return text.slice(0, e.from) + e.insert + text.slice(e.to);
}
/** The first number before a %, as the words have it. */
const percent = (p) => Number(/(\d+(?:\.\d+)?) %/.exec(p.said)[1]);
/** Where a falling profile, linear between its points, passes h. */
const passing = (x, c, h) => { for (let i = 1; i < c.length; i++) if (c[i] <= h && c[i - 1] > h) return x[i - 1] + ((x[i] - x[i - 1]) * (c[i - 1] - h)) / (c[i - 1] - c[i]); return NaN; };
// One standard deviation to each side of the middle of a front.
const [UP, DOWN] = [0.8413, 0.1587];

console.log('--- a front that the grid spreads ---');
{
  const flow = (more, species = 'X 0 left=1') => column({ CELLS: 20, LENGTH: 1, ADVECTION: 1, VELOCITY: 1, LEFT: 'robin', RIGHT: 'free', TEND: 1, ...more }, species);
  const text = flow({ DIFFUSION: 0 });
  const [p, ...rest] = said(text);
  check('advection with no D: said on the line of CELLS, the limited scheme offered first and then the cells', [text.split('\n')[p.line - 1], rest, p.fixes.map((f) => f.word)],
    ['CELLS = 20', [], ['ADVECTION_SCHEME = limited', 'CELLS = 400']]);
  check('  as what D the grid spreads it', /as a D of v\*dz\/2 = 2\.50e-2 would/.test(p.said));
  // The front 20 such cells in, in a longer column of them.
  const width = (cells, more) => {
    const r = runOf(flow({ DIFFUSION: 0, CELLS: 2 * cells, LENGTH: 2, ...more }));
    const c = lastOf(r);
    return passing(r.model.centres, c, DOWN) - passing(r.model.centres, c, UP);
  };
  near('  how much of the column it takes up once it has crossed it, by a run', percent(p), 100 * width(20), 1.5);
  near('  with the cells it offers it is the 10 % it says', 100 * width(400), 10, 0.2);
  const few = [20, 100].map((n) => n * width(n, { ADVECTION_SCHEME: 'limited' }));
  check('  the limited scheme keeps it to a few cells, in 20 and in 100', few.map((n) => n > 2 && n < 7.5), [true, true]);
  check('  either puts an end to it', p.fixes.map((f) => said(mended(text, f))), [[], []]);
  check('  a species with no D beside one that has it is named', said(flow({}, 'A 0 left=1 D=1\nX 0 left=1')).map((q) => /^X has no D, and the grid does/.test(q.said)), [true]);
  // What is in cells that are not alike: the time a front takes to pass the far end, of the time it needs to get there.
  for (const [name, more] of [['a hollow cylinder', { GEOMETRY: 'cylinder', INNER_RADIUS: 0.2 }], ['cells that grow', { GRID: 'log', GRID_RATIO: 8 }]]) {
    const uneven = flow({ DIFFUSION: 0, ...more });
    const m = RtmModel.compile(uneven);
    const T = m.shape.held / m.shape.flow;
    const r = runOf(uneven.replace('TEND = 1', `TEND = ${3 * T}`));
    const c = Array.from({ length: r.n }, (_, q) => 1 - r.states[q * r.width + 19]);
    near(`  in ${name} by the water in each cell`, percent(said(uneven)[0]), (100 * (passing(Array.from(r.t), c, DOWN) - passing(Array.from(r.t), c, UP))) / T, 3);
  }
  check('not a word where the text writes upwind itself, where the water flowing in is what is there, or in one cell, a tank', [
    said(flow({ DIFFUSION: 0, ADVECTION_SCHEME: 'upwind' })), said(flow({ DIFFUSION: 0 }, 'X 1 left=1')), said(flow({ DIFFUSION: 0, CELLS: 1 }))], [[], [], []]);
  check('  nor of a species the rock takes up on its way', said(column({ CELLS: 20, LENGTH: 1, ADVECTION: 1, VELOCITY: 1, LEFT: 'robin', RIGHT: 'free', TEND: 1, WETTED_SURFACE: 1,
    MATRIX_DEPTH: 1, MATRIX_POROSITY: 0.01, MATRIX_DENSITY: 2700, MATRIX_CELLS: 5 }, 'X 0 left=1 Dm=1e-3')).filter((q) => /the grid does/.test(q.said)), []);
  check('  and it is said of a step in what is there at the start', said(`${flow({ DIFFUSION: 0 }, 'X 0')}\n<INITIAL>\nX 0-4 1\n`).length, 1);

  const slow = (D, more = {}) => flow(more, `X 0 left=1 D=${D}\nY 0 left=1 D=${2 * D}`);
  const [q, ...others] = said(slow(1e-3));
  check('a D that is less than the grid\'s part: said once, of the species it is worst for', [others, q.said, q.fixes.map((f) => f.word)], [[],
    'The grid spreads X more than its D does: on 20 cells the upwind scheme adds v*dz/2 = 2.50e-2 to its D of 1.00e-3. ADVECTION_SCHEME = limited adds far less '
    + 'on the same cells; with upwind it takes 500 cells to bring the grid\'s part below D.', ['ADVECTION_SCHEME = limited', 'CELLS = 500']]);
  check('  and not of a front besides, which one with no D has', said(slow(1e-3).replace('Y 0 left=1 D=0.002', 'Y 0 left=1')).map((s) => /^The grid spreads X/.test(s.said)), [true]);
  check('  quiet with either, and with a D as great as the grid\'s part', [...q.fixes.map((f) => said(mended(slow(1e-3), f))), said(slow(2.5e-2))], [[], [], []]);
  check('  and said with one cell fewer', said(slow(1e-3, { CELLS: 499 })).length, 1);
  check('a grid of FACES has no CELLS to set: the scheme alone is offered, and how much thinner the cells would be',
    said(slow(1e-3, { CELLS: 4, FACES: '0, 0.2, 0.4, 0.7, 1' }).replace('LENGTH = 1\n', '')).map((s) => [s.fixes.map((f) => f.word), /cells 150 times as thin/.test(s.said)]), [[['ADVECTION_SCHEME = limited'], true]]);
  check('PECLET, where the grid spreads more than it asks for: the same two ways', said(flow({ PECLET: 50 })).map((s) => s.fixes.map((f) => f.word)), [['ADVECTION_SCHEME = limited', 'CELLS = 25']]);
}

console.log('\n--- how far in what is used up reaches ---');
{
  const slab = (more = {}, species = 'O2 0 D=1e-2 left=2.5e-4', rest = '<REACTIONS>\nO2 => , k = 100\n') => column({ CELLS: 20, LENGTH: 1, DIFFUSION: 1, LEFT: 'dirichlet', TEND: 10, ...more }, species, rest);
  const text = slab();
  const [p, ...others] = said(text);
  check('a loss quicker than a cell can show: on the line of the species, how deep, how wide, and how much comes in', [p.line, others, p.said, p.fixes.map((f) => f.word)], [10, [],
    'O2 reaches about 10 mm in from the left end before line 13 uses it up, and cell 0 there is 50 mm wide: what comes in is about 37 % of what it should be. Cells of 5 mm there show it.',
    ['CELLS = 160', 'GRID = log, GRID_RATIO = 35']]);
  /** What comes in at the end on a run's own grid, steady, over what should. */
  const comesIn = (t, exact, D = 1e-2, held = 2.5e-4) => {
    const r = runOf(t);
    return (2 * D * (held - lastOf(r)[0])) / r.model.width[0] / exact;
  };
  const exact = 2.5e-4 * Math.sqrt(1e-2 * 100);
  near('  as a run has it', percent(p), 100 * comesIn(text, exact), 0.6);
  check('  each way there is lets in 95 % at least, and nothing more is said', p.fixes.map((f) => { const now = mended(text, f); return [comesIn(now, exact) > 0.95, said(now)]; }), [[true, []], [true, []]]);
  // Alike cells of width w: 2/w (1 - c), c = 2/(3 + m - l), l the ratio from one cell to the next, m = k w2/D.
  const closed = (m) => { const l = 1 + m / 2 - Math.sqrt(m + (m * m) / 4); return (2 * (1 - 2 / (3 + m - l))) / Math.sqrt(m); };
  for (const cells of [15, 40, 100]) {
    near(`  on ${cells} cells the share is the closed one of alike cells`, RtmModel.compile(slab({ CELLS: cells })).reaches()[0].share, closed(100 / cells ** 2 / 1e-2), 2e-4);
  }
  check('  said from k dz2/D = 0.44 on, and not at 0.42', [150, 155].map((n) => said(slab({ CELLS: n })).length), [1, 0]);
  // Monod: 2.5e-2 C/(K + C), whose integral is known.
  const monod = slab({}, undefined, '<REACTIONS>\nO2 => , r = 2.5e-2*[O2]/(1e-5 + [O2])\n');
  const flux = Math.sqrt(2 * 1e-2 * 2.5e-2 * (2.5e-4 - 1e-5 * Math.log(26)));
  const [q] = said(monod);
  near('a rate that levels off: how deep is D C over the flux that goes in', RtmModel.compile(monod).reaches()[0].depth, (1e-2 * 2.5e-4) / flux, 2e-6);
  near('  and how much comes in is what a run has', percent(q), 100 * comesIn(monod, flux), 0.6);
  check('  which either way puts right', q.fixes.map((f) => { const now = mended(monod, f); return [comesIn(now, flux) > 0.94, said(now)]; }), [[true, []], [true, []]]);
  check('of two it is so for, the one it is worse for, and the other by its name', said(slab({}, 'O2 0 D=1e-2 left=2.5e-4\nHS- 0 D=1e-2 left=1e-3', '<REACTIONS>\nO2 => , k = 20\nHS- => , k = 100\n'))
    .map((s) => [s.line, /^HS- reaches about 10 mm/.test(s.said), /The same goes for O2\.$/.test(s.said)]), [[11, true, true]]);
  // Decay of everything there is, at R: a layer of sqrt(D/(k R)).
  const decay = slab({ CELLS: 10, TEND: 100 }, 'X 0 D=1e-3 R=5 left=1', '<REACTIONS>\nX => , k = 2, on = inventory\n');
  near('decay of the whole inventory goes by R', RtmModel.compile(decay).reaches()[0].depth, Math.sqrt(1e-3 / 10), 1e-9);
  near('  what comes in as a run has it', percent(said(decay)[0]), 100 * comesIn(decay, Math.sqrt(1e-3 * 10), 1e-3, 1), 0.6);
  // The outer face of a ball: what goes in steadily is D c/a (a/d coth(a/d) - 1) a unit of its area.
  const ball = column({ CELLS: 20, LENGTH: 0.01, DIFFUSION: 1, GEOMETRY: 'sphere', RIGHT: 'dirichlet', TEND: 1000 }, 'O2 0 D=2e-9 right=2.5e-4', '<REACTIONS>\nO2 => , k = 0.1\n');
  const [b] = said(ball);
  check('from the outer face of a ball, its last cell named and the grid fine at that end', [/in from the outer face before line 14 uses it up, and cell 19 there is 500 \u00b5m wide/.test(b.said),
    b.fixes.map((f) => f.word)], [true, ['CELLS = 120', 'GRID = log, GRID_RATIO = 0.043']]);
  const into = (t) => {
    const r = runOf(t);
    const c = lastOf(r);
    return r.model.shape.water.reduce((sum, w, i) => sum + 0.1 * w * c[i], 0) / (4 * Math.PI * 1e-4);
  };
  const a = 0.01 / Math.sqrt(2e-9 / 0.1);
  const goes = ((2e-9 * 2.5e-4) / 0.01) * (a / Math.tanh(a) - 1);
  near('  what comes in as a run has it', percent(b), (100 * into(ball)) / goes, 1.5);
  check('  which either way puts right', b.fixes.map((f) => into(mended(ball, f)) / goes > 0.95), [true, true]);
}

console.log('\n--- how far in it has come by the end of the run ---');
{
  const slab = (more = {}, species = 'Cl- 0 D=1e-9 left=0.1', rest = '') => column({ CELLS: 20, LENGTH: 1, DIFFUSION: 1, LEFT: 'dirichlet', TEND: 1e5, ...more }, species, rest);
  const holds = (t) => { const r = runOf(t); const c = lastOf(r); return c.reduce((sum, v, i) => sum + v * r.model.width[i], 0); };
  const come = 2 * Math.sqrt((1e-9 * 1e5) / Math.PI);
  const [p, ...others] = said(slab());
  check('early diffusion: how far in, by when, and how much of it has come', [others, p.line, p.said, p.fixes.map((f) => f.word)], [[], 10,
    'By TEND, 1e5 s, diffusion has brought Cl- about 11 mm in from the left end, and cell 0 there is 50 mm wide: what has come in is about 34 % of what it should be. '
    + 'Cells of 5.6 mm there show it.', ['CELLS = 120', 'GRID = log, GRID_RATIO = 30']]);
  near('  as a run has it, against 2 c sqrt(D t/pi)', percent(p), (100 * holds(slab())) / (0.1 * come), 0.6);
  for (const cells of [40, 70]) {
    near(`  and on ${cells} cells`, RtmModel.compile(slab({ CELLS: cells })).reaches()[0].share, holds(slab({ CELLS: cells })) / (0.1 * come), 2e-3);
  }
  const slowed = slab({ CELLS: 70, TEND: 4e5 }, 'X 0 D=1e-9 R=4 left=0.1');
  const [x] = RtmModel.compile(slowed).reaches();
  near('  one that R slows has come as far in R times the time', x.depth, come, 1e-12);
  near('  and its share is a run\'s, what it holds R times what is in the water', x.share, (4 * holds(slowed)) / (0.1 * 4 * come), 2e-3);
  check('  each way there is lets in 95 % at least, and nothing more is said', p.fixes.map((f) => { const now = mended(slab(), f); return [holds(now) / (0.1 * come) > 0.945, said(now)]; }), [[true, []], [true, []]]);
  const out = slab({}, 'Cl- 0.1 D=1e-9 left=0\nBr- 0.1 D=1e-9 left=0');
  check('washed out of the column: what has gone out, and the others it is so for', said(out).map((s) => s.said),
    ['By TEND, 1e5 s, diffusion has taken Cl- out of about 11 mm at the left end, and cell 0 there is 50 mm wide: what has gone out is about 34 % of what it should be. '
    + 'Cells of 5.6 mm there show it. The same goes for Br-.']);
  near('  as a run has it', 34, (100 * (0.1 - holds(out))) / (0.1 * come), 0.6);
  // A source that decays as what has gone in does: what is in the column is a share of what is left of the source.
  const source = slab({ LEFT: 'reservoir', TEND: 1e5 }, 'X 0 D=1e-9 R=4 left=1', '<REACTIONS>\nX => , k = 1e-5, on = inventory\n');
  const [s] = said(source);
  check('from a reservoir that decays as the column does, the decay stops nothing: it is by the time', /^By TEND/.test(s.said));
  near('  its share as a run has it, R counted', percent(s), (100 * holds(source) * 4) / (Math.exp(-1) * 4 * 2 * Math.sqrt((1e-9 * 1e5) / (4 * Math.PI))), 1);
}

console.log('\n--- not a word where it is not certain ---');
{
  const slab = (more, species, rest) => column({ CELLS: 20, LENGTH: 1, DIFFUSION: 1, LEFT: 'dirichlet', TEND: 10, ...more }, species, rest);
  const loss = '<REACTIONS>\nO2 => , k = 100\n';
  const O2 = 'O2 0 D=1e-2 left=2.5e-4';
  const quiet = (label, text) => check(label, said(text).filter((p) => !p.old).map((p) => p.said), []);
  check('said of it as it is', said(slab({}, O2, loss)).length, 1);
  quiet('  a rate that reads another species of the water', slab({}, `${O2}\nFe+2 1e-3 D=1e-2`, '<REACTIONS>\nO2 + 4 Fe+2 => , r = 1e5*[O2]*[Fe+2]\n'));
  check('  one that reads what nothing changes is said', said(slab({}, `${O2}\nPyrite 1e-3 immobile`, '<REACTIONS>\nO2 => , r = 1e5*[O2]*[Pyrite]\n')).length, 1);
  quiet('  and one of a mineral that is used up is not', slab({}, `${O2}\nPyrite 1e-3 immobile`, '<REACTIONS>\nO2 + Pyrite => , r = 1e5*[O2]*[Pyrite]\n'));
  quiet('  a rate by the clock', slab({}, O2, '<REACTIONS>\nO2 => , r = 100*[O2]*exp(-t)\n'));
  quiet('  a species that is also made inside', slab({}, O2, `${loss} => O2, k = 1e-3\n`));
  quiet('  a flow that carries it in', slab({ ADVECTION: 1, VELOCITY: 10, RIGHT: 'free' }, O2, loss));
  quiet('  an end that nothing is held at', slab({ LEFT: 'neumann' }, 'O2 2.5e-4 D=1e-2', loss));
  quiet('  a loss in the first cell alone, a surface\'s', slab({}, O2, '<PARAMETERS>\nks 0 100\nks 1-19 0\n\n<REACTIONS>\nO2 => , r = ks*[O2]\n'));
  quiet('  a surface layer', slab({ SURFACE_LAYER: 0.05 }, O2, loss));
  quiet('  a relation that it takes part in', slab({ EQUILIBRATE: 'always' }, 'O2 1e-4 D=1e-2 left=2.5e-4\nO2s 2e-4 immobile', `<EQUILIBRIUM>\nO2 <=> O2s, K = 2\n\n${loss}`));
  quiet('  a cell of it that is held', `${slab({}, O2, loss)}\n<INITIAL>\nO2 3 1e-4 fixed\n`);
  quiet('  ions that pull on each other', slab({ DIFFUSION: 'nernst-planck', TEND: 1e-3 }, 'Na+ 1e-3 D=1e-2 left=2e-3\nCl- 1e-3 D=2e-2 left=2e-3'));
  check('  the same ions each by its own D are', said(slab({ TEND: 1e-3 }, 'Na+ 1e-3 D=1e-2 left=2e-3\nCl- 1e-3 D=2e-2 left=2e-3')).length, 1);
  quiet('  round a rod that is thinner than the layer', slab({ GEOMETRY: 'cylinder', INNER_RADIUS: 0.02 }, O2, loss));
  quiet('  layers thinner than what reaches through them', slab({ POROSITY: 'por' }, 'O2 0 D=Dl left=2.5e-4', `<PARAMETERS>\npor all 0.3\nDl 0 1e-2\nDl 1-19 1e-4\n\n${loss}`));
  quiet('  the water at the end changing while it comes in', `${slab({ TEND: 1e-2 }, 'X 0 D=1e-2 left=1', '')}\n<INFLOW>\nt 5e-3\nX 2\n`);
  check('  as when it does not change', said(slab({ TEND: 1e-2 }, 'X 0 D=1e-2 left=1', '')).length, 1);
  check('no button that moves the cells where the text gives some by their number, the words all the same', said(slab({}, O2, `<PARAMETERS>\nz 0-19 1\n\n${loss}`)).map((p) => [/^O2 reaches/.test(p.said), p.fixes]), [[true, []]]);
  check('  and none that would move a layer\'s edge off a side: more cells, not other ones', said(slab({ POROSITY: 'por' }, O2, `<PARAMETERS>\npor 0-0.35m 0.4\npor 0.35-1m 0.2\n\n${loss}`)).map((p) => p.fixes.map((f) => f.word)), [['CELLS = 160']]);
}

check('no rule failed', RtmChecks.check.failed, []);
console.log(failures.length ? `\n${failures.length} of ${checks} checks FAILED` : `\nall ${checks} checks passed`);
// Not process.exit(): output still on its way to a pipe would be cut.
process.exitCode = failures.length ? 1 : 0;
