#!/usr/bin/env node
/* ==========================================================================
   THE COLUMN, AS THE PAGE TELLS OF IT, THE RULES (rtm/js/rtm-column.js), in Node

   On models compiled by the worker as the page has them: what the axis along
   a column is and where a cell, a distance and another run's cells are on it;
   what its ends are called and what crossed them, each by the way it went;
   how much of its water lies before a place, and how far a front has come
   that has cleared so much of it, against sums made here of rings and shells;
   what its layers are, and where one ends; what its distances are written in;
   and which species a chart along it opens on, of runs made here. The wiring
   -- the axes, the lines and the words in the page -- is test-ui-geometry.py's
   to prove, and that of the unit and the first choice test-ui-aids.py's.

     node rtm/tests/test-column.js [-v]
   ========================================================================== */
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
const C = load('rtm/js', 'rtm-column.js');

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
/** Numbers against what they should be, to 1 in 10^12 of the largest: '' where they are, or how far off the furthest is. */
const same = (got, want) => {
  if (got.length !== want.length) return `${got.length} of them, and not ${want.length}`;
  const off = Math.max(...got.map((v, i) => Math.abs(v - want[i]))) / Math.max(...want.map(Math.abs));
  return off < 1e-12 ? '' : `${off} off`;
};

/** A model as the page has it: the worker's summary of it. */
function model(settings, params = '', species = 'A 1 D=1e-3 left=0 right=0') {
  const text = `<SETTINGS>\nMODE = transport\n${Object.entries(settings).map(([k, v]) => `${k} = ${v}`).join('\n')}\n<SPECIES>\n${species}\n${
    params ? `<PARAMETERS>\n${params}\n` : ''}`;
  let last = null;
  handleRtmMessage({ type: 'compile', id: 1, text }, (m) => { last = m; });
  if (last.type !== 'compiled') throw new Error(`${last.error}\n${text}`);
  return last.model;
}
const LAYERS = 'por 0-0.35m 0.43\npor 0.35m-1.35m 0.2\nDp 0-0.35m 1e-3\nDp 0.35m-1.35m 2e-2';
const LAYERED = { LENGTH: 1.35, CELLS: 27, POROSITY: 'por' };
const plane = model({ LENGTH: 2, CELLS: 4 });
const layered = model(LAYERED, LAYERS, 'A 1 D=Dp left=0 right=0');
const rings = model({ ...LAYERED, GEOMETRY: 'cylinder', INNER_RADIUS: 0.5 }, LAYERS, 'A 1 D=Dp left=0 right=0');
const shells = model({ GEOMETRY: 'sphere', INNER_RADIUS: 0.5, LENGTH: 1, CELLS: 5, GRID: 'log', GRID_RATIO: 8 });
const ball = model({ GEOMETRY: 'sphere', LENGTH: 1e-3, CELLS: 4 });
const rod = model({ GEOMETRY: 'cylinder', LENGTH: 0.2, CELLS: 4 });
const number = (v) => String(v);
const cells = (n) => `${n} cells`;

console.log('--- the axis along it ---');
check('a plane by the distance from its left-hand face, a cylinder and a sphere by the radius', [plane, layered, rings, ball].map((m) => [C.title(m), C.head(m), C.round(m), C.solid(m)]), [
  ['distance from the left-hand face (m)', 'distance (m)', false, false], ['distance from the left-hand face (m)', 'distance (m)', false, false],
  ['radius (m)', 'radius (m)', true, false], ['radius (m)', 'radius (m)', true, true]]);
check('the cells\' centres on it: distances in a plane, radii in a cylinder, an empty middle counted', [plane.centres, same(rings.centres, Array.from({ length: 27 }, (_, i) => 0.5 + 0.05 * (i + 0.5))), same(ball.centres, [1.25e-4, 3.75e-4, 6.25e-4, 8.75e-4])],
  [[0.25, 0.75, 1.25, 1.75], '', '']);
check('a distance given along a column is moved out by the inner radius', [C.at(plane, 0.3), C.at(rings, 0.3), C.at(ball, 3e-4)], [0.3, 0.8, 3e-4]);
check('where a cell is, in words', [C.place(plane, plane.centres[1]), C.place(rings, rings.centres[0]), C.place(rings, rings.centres[0], 6), C.place(ball, 1.25e-4)], ['0.75 m', 'r = 0.525 m', 'r = 0.525 m', 'r = 0.125 mm']);
check('another run beside it: two round ones by their own radii, a plane from its own face', [C.along(shells, rings) === shells.centres, same(C.along(plane, rings), [0.75, 1.25, 1.75, 2.25]), same(C.along(rings, plane), Array.from({ length: 27 }, (_, i) => 0.05 * (i + 0.5))),
  C.along(plane), C.along(plane, layered)], [true, '', '', plane.centres, plane.centres]);
check('  which is said where one is a plane and the other is not, and only there', [C.beside(plane, rings), C.beside(ball, plane), C.beside(shells, rings), C.beside(plane, layered)],
  ['each column drawn from the face it begins at', 'each column drawn from the face it begins at', '', '']);

console.log('\n--- what its distances are written in ---');
const film = model({ LENGTH: 2e-4, CELLS: 20 });
check('metres from a tenth of one, millimetres from one of those, else micrometres', [100, 0.2, 0.1, 0.0999, 1e-3, 9.99e-4, 2e-7].map((x) => C.unitTo(x)[1]), ['m', 'm', 'm', 'mm', 'mm', 'µm', 'µm']);
check('  a tenth is one though it is a sum that comes just short of it; and nothing is in metres', [C.unitTo(0.09999999999999999), C.unitTo(9.999999999999999e-4), C.unitTo(0)], [[1, 'm'], [1000, 'mm'], [1, 'm']]);
check('a distance alone, and beside others of which the furthest says the unit', [C.written(0.195), C.written(5e-6), C.written(5e-6, 2e-4), C.written(5e-6, 0.02), C.written(0.0123456, 0.02), C.written(0.0123456, 0.02, 2), C.written(0, 0.02)],
  ['0.195 m', '5 µm', '5 µm', '0.005 mm', '12.35 mm', '12 mm', '0 mm']);
check('  one far smaller than those is a power of ten, and no row of noughts', [C.written(2e-9, 0.02), C.written(2e-5, 3)], ['2e-6 mm', '2e-5 m']);
check('all that is along a column in the one unit, by how far it goes on its axis', [film, plane, rings, ball, rod].map((m) => C.measure(m)[1]), ['µm', 'm', 'm', 'mm', 'm']);
check('  a cell of it, and how long it is', [C.place(film, film.centres[0]), C.place(film, film.centres[19]), C.span(film), C.span(plane), C.span(rings)], ['5 µm', '195 µm', '200 µm', '2 m', '1.35 m']);
check('  its axis on a chart, and in a file', [C.title(film, 'µm'), C.head(ball, 'mm'), C.title(film), C.head(ball)], ['distance from the left-hand face (µm)', 'radius (mm)', 'distance from the left-hand face (m)', 'radius (m)']);
{
  const rock = model({ LENGTH: 10, CELLS: 4, ADVECTION: 1, VELOCITY: 1, MATRIX_CELLS: 5, MATRIX_DEPTH: 0.01, MATRIX_POROSITY: 0.01, APERTURE: 1e-3 }, '', 'A 1 D=1e-3 De=1e-6 left=0 right=0');
  check('into the rock behind a cell, by how deep the rock is', [C.into(rock, 5e-4), C.into(rock, rock.matrix.total), C.place(rock, rock.centres[0])], ['0.5 mm', '10 mm', '1.25 m']);
}
{
  const table = { head: ['front', 'at the end (m)', 'speed (m/h)', 'its share', 'Ca (m)'], rows: [['calcite', 1.5e-4, 3e-6, 0.5, 2], ['gypsum', null, 0, 1, 3]], lengths: [1, 2] };
  check('a table in the unit of its chart: the columns that are distances, and what they are headed', C.tabled(table, C.unitTo(2e-4)),
    { head: ['front', 'at the end (µm)', 'speed (µm/h)', 'its share', 'Ca (m)'], rows: [['calcite', 150, 3, 0.5, 2], ['gypsum', null, 0, 1, 3]], lengths: [1, 2] });
  check('  as it is where that is metres, and one with no distances', [C.tabled(table, C.unitTo(3)) === table, C.tabled({ head: ['t (s)'], rows: [[1]] }, C.unitTo(2e-4))], [true, { head: ['t (s)'], rows: [[1]] }]);
}

console.log('\n--- its ends, and what an amount is counted to ---');
check('an end: a plane\'s as the caller calls it, a round one\'s by its face', [C.end(plane, 'left', 'the left'), C.end(rings, 'left', 'the left'), C.end(ball, 'right', 'the right-hand end')], ['the left', 'the inner face', 'the outer face']);
check('an amount and a flux: to each m² of the water, of the column, to each metre, for the whole', [plane, layered, rings, ball].map((m) => [C.per(m), C.unit(m)]), [
  ['concentration × m per m² of the water\'s cross-section', 'm'], ['concentration × m per m² of the column', 'm'],
  ['concentration × m³ per metre of the cylinder', 'm²'], ['concentration × m³ for the whole sphere', 'm³']]);
check('what crossed the ends, each by the way it went', C.crossings(plane, [1, 2, 0], [0.5, 0, 1]), [{ head: 'came in at the left', values: [1, 2, 0] }, { head: 'went out at the right', values: [0.5, 0, 1] }]);
check('  out at the left and in at the right, not a minus the other way', C.crossings(plane, [-1, -2], [-3, 0]), [{ head: 'went out at the left', values: [1, 2] }, { head: 'came in at the right', values: [3, 0] }]);
check('  one way in one row and the other in the next: net', C.crossings(rings, [1, -2], [0, 0]), [{ head: 'came in at the inner face, net', values: [1, -2] }, { head: 'went out at the outer face', values: [0, 0] }]);
check('  round-off the other way does not turn it', C.crossings(plane, [1e6, -1e-5], [1, 1])[0].head, 'came in at the left');
check('  a solid one has no inner face for anything to cross', C.crossings(ball, [0, 0], [-1, -2]), [{ head: 'came in at the outer face', values: [1, 2] }]);
check('  no nought with a minus before it', C.crossings(plane, [0, -1], [0, 1]).map((x) => x.values.some((v) => Object.is(v, -0))), [false, false]);

console.log('\n--- the water before a place, and a front ---');
// The water of a ring, a shell or a slab from a to b, of porosity por, for each metre of the cylinder, the whole sphere, each m² of the plane.
const slab = (a, b, por = 1) => por * (b - a);
const ring = (a, b, por = 1) => por * Math.PI * (b * b - a * a);
const shell = (a, b, por = 1) => por * (4 / 3) * Math.PI * (b ** 3 - a ** 3);
check('in a plane of one porosity, the share of its length', [C.crossed(plane, 0.5), C.crossed(plane, 0.5, true)], [0.25, 0.75]);
{
  const all = slab(0, 0.35, 0.43) + slab(0.35, 1.35, 0.2);
  check('in layers, by the water each has', same([0, 0.2, 0.35, 0.5, 1.35].map((x) => C.crossed(layered, x)),
    [0, slab(0, 0.2, 0.43), slab(0, 0.35, 0.43), slab(0, 0.35, 0.43) + slab(0.35, 0.5, 0.2), all].map((v) => v / all)), '');
  const out = ring(0.5, 0.85, 0.43) + ring(0.85, 1.85, 0.2);
  check('in rings, by their radii, a place inside a cell too', same([0.5, 0.61, 0.85, 1, 1.85].map((x) => C.crossed(rings, x)),
    [0, ring(0.5, 0.61, 0.43), ring(0.5, 0.85, 0.43), ring(0.5, 0.85, 0.43) + ring(0.85, 1, 0.2), out].map((v) => v / out)), '');
  check('  and from the outer face inwards, the rest', same([0.5, 0.61, 1.85].map((x) => C.crossed(rings, x, true)), [out, out - ring(0.5, 0.61, 0.43), 0].map((v) => v / out)), '');
}
{
  const all = shell(0.5, 1.5);
  check('in shells of widths of their own', same([0.7, 1.2].map((x) => C.crossed(shells, x)), [shell(0.5, 0.7) / all, shell(0.5, 1.2) / all]), '');
}
check('a front that has cleared so much of a column has come so far: a plane\'s length, a ring\'s and a ball\'s radius',
  same([C.cleared(plane, 0.7), C.cleared(rings, ring(0.5, 0.9)), C.cleared(shells, shell(0.5, 1.1)), C.cleared(ball, shell(0, 4e-4)), C.cleared(rod, ring(0, 0.05))], [0.7, 0.4, 0.6, 4e-4, 0.05]), '');
check('  and from the outer face, where the water flows inwards', same([C.cleared(plane, 0.7, true), C.cleared(rings, ring(1.7, 1.85), true), C.cleared(ball, shell(6e-4, 1e-3), true)], [0.7, 0.15, 4e-4]), '');
check('  the whole of it, and none', [same([C.cleared(rings, rings.shape.volume.reduce((a, v) => a + v, 0))], [1.35]), Math.abs(C.cleared(rings, 0)) < 1e-15, Math.abs(C.cleared(ball, 0)) < 1e-15], ['', true, true]);

console.log('\n--- what it is made of ---');
check('its layers: where the material changes on the axis, and what is either side', [C.steps(layered), C.steps(rings)].map((list) => list.map((s) => [Number(s.x.toPrecision(12)), s.before, s.after])),
  [0.35, 0.85].map((x) => [[x, [['porosity', 0.43], ['Dp', 1e-3]], [['porosity', 0.2], ['Dp', 2e-2]]]]));
check('  none in a column of one material, nor in one whose material goes from cell to cell', [C.steps(plane), C.steps(ball), C.steps(model({ LENGTH: 1, CELLS: 40, POROSITY: 'por' }, 'por all 0.2+0.1*x'))], [[], [], []]);
check('  what a cell is made of', [C.layerAt(rings, 6), C.layerAt(rings, 7), C.layerAt(plane, 0)], [[['porosity', 0.43], ['Dp', 1e-3]], [['porosity', 0.2], ['Dp', 2e-2]], null]);
check('the column in a few words', [plane, film, rings, ball, rod].map((m) => C.what(m, { cells })), ['a column of 4 cells over 2 m', 'a column of 20 cells over 200 µm', 'a hollow cylinder from 0.5 to 1.85 m in radius, in 27 cells',
  'a sphere of 1 mm in radius, in 4 cells', 'a cylinder of 0.2 m in radius, in 4 cells']);
check('and its layers in a sentence, a round one\'s by radius', [plane, layered, rings].map((m) => C.made(m, { number })), ['', '2 layers: 0 to 0.35 m, porosity 0.43 and Dp 0.001; 0.35 to 1.35 m, porosity 0.2 and Dp 0.02',
  '2 layers, by radius: 0.5 to 0.85 m, porosity 0.43 and Dp 0.001; 0.85 to 1.85 m, porosity 0.2 and Dp 0.02']);
const grain = (size) => model({ GEOMETRY: 'sphere', LENGTH: size, CELLS: 4, POROSITY: 'por' }, 'por 0-1 0.1\npor 2-3 0.4');
check('  a grain\'s in millimetres, a speck\'s in micrometres, all its places in the one', [1e-3, 2e-5].map((size) => C.made(grain(size), { number })),
  ['2 layers, by radius: 0 to 0.5 mm, porosity 0.1; 0.5 to 1 mm, porosity 0.4', '2 layers, by radius: 0 to 10 µm, porosity 0.1; 10 to 20 µm, porosity 0.4']);
check('  a material that goes from cell to cell by its least and its most', C.made(model({ LENGTH: 1, CELLS: 40, POROSITY: 'por' }, 'por all 0.2+0.4*x'), { number: (v) => v.toFixed(3) }), 'By the cell, porosity from 0.205 to 0.595');

console.log('\n--- where it changes, on a chart ---');
const thin = (places, how) => C.lines(places, 'ink', how).map((s) => [s.type, s.xref, s.x0, s.x1, s.yref, s.y0, s.y1, s.line.color, s.line.width]);
check('the places on a chart\'s axis: its own, and another run\'s, moved as its cells are', [C.changes(plane), same(C.changes(rings), [0.85]), same(C.changes(rings, plane), [0.35]), same(C.changes(layered, rings), [0.85]), same(C.changes(rings, ball), [0.85])], [[], '', '', '', '']);
check('a line up the chart at each', thin([0.35, 0.85]), [0.35, 0.85].map((x) => ['line', 'x', x, x, 'y domain', 0, 1, 'ink', 1]));
check('  across it, where the column is along y, in the picture it is of', thin([0.35], { across: true, axes: ['x2', 'y2'] }), [['line', 'x2 domain', 0, 1, 'y2', 0.35, 0.35, 'ink', 1]]);
check('  on a map black on a wider white, to be seen on any colour', thin([0.35], { across: true, map: true }), [[3, 'rgba(255, 255, 255, 0.65)'], [1, 'rgba(0, 0, 0, 0.8)']].map(([w, c]) => ['line', 'x domain', 0, 1, 'y', 0.35, 0.35, c, w]));
check('and what they are, in words', [C.lined([], layered), C.lined([0.35], layered), C.lined([0.85, 1.35], rings), C.lined([1, 2, 3, 4, 5], layered)], ['', 'the thin line at 0.35 m is where the material changes',
  'the thin lines at r = 0.85 and 1.35 m are where the material changes', 'the 5 thin lines are where the material changes']);
check('  in the unit of the column, and by the distance where that is what the chart has of a round one', [C.lined([5e-5], film), C.lined([2.5e-4], ball), C.lined([2.5e-4], ball, [2.5e-4], true)],
  ['50 µm', 'r = 0.25 mm', '0.25 mm'].map((at) => `the thin line at ${at} is where the material changes`));
check('  this run\'s, where the one beside it changes elsewhere or nowhere', [C.lined([0.35], layered, [0.35000000000000003]), C.lined([0.35], layered, [0.45]), C.lined([0.35], layered, [])],
  ['the thin line at 0.35 m is where the material changes', ...Array(2).fill('the thin line at 0.35 m is where the material changes in this run')]);
check('the places every run of a sweep has, and none where one has others', [C.shared([[0.35], [0.35000000000000003]]), C.shared([[0.35], [0.4]]), C.shared([[0.35], []]), C.shared([[0.35], undefined]), C.shared([])], [[0.35], [], [], [], []]);

console.log('\n--- which species a chart along it opens on ---');
{
  // A run of three cells at so many times, each species' three values at each: A as good as the same all along, B from nought to its most, C by half of it, D all of itself but next to nothing.
  const names = ['A', 'B', 'C', 'D'];
  const m = { species: names, nspecies: 4, fracture: 3 };
  const run = (...times) => ({ n: times.length, width: 12, states: times.flatMap((t) => [0, 1, 2].flatMap((c) => names.map((nm) => t[nm][c]))) });
  const still = { A: [5, 5, 5.001], B: [1, 1, 1], C: [2, 2, 2], D: [0, 0, 0] };
  const late = { A: [5, 5, 5.001], B: [0, 0.5, 1], C: [1, 1.5, 2], D: [0, 1e-12, 2e-12] };
  check('the first, in the text\'s own order, that differs by half as much as the one that differs most', [C.telling(m, run(still, late), names), C.telling(m, run(still, late), ['C', 'B']), C.telling(m, run(still, late), ['A', 'D', 'C'])], ['B', 'C', 'C']);
  check('  at any time of the run', C.telling(m, run(still, late, still), names), 'B');
  check('  one that is next to nothing beside the rest is none, however it differs', C.telling(m, run(still, late), ['A', 'D']), '');
  check('  \'\' where all are the same all along, or there are none', [C.telling(m, run(still), names), C.telling(m, run(still, late), [])], ['', '']);
  // Behind each cell a layer of rock, which goes its own way: it is the water of the column that is looked at.
  const layers = { species: ['A', 'B'], nspecies: 2, fracture: 2, stride: 2 };
  check('  in a rock, by the water of the column', C.telling(layers, { n: 1, width: 8, states: [1, 1, 0, 9, 1, 2, 5, 9] }, ['A', 'B']), 'B');
}

// Which cells a list has.
{
  const all = (n) => Array.from({ length: n }, (_, i) => i);
  check('a list of the cells has them all, up to two thousand', [1, 2, 20, 2000].map((n) => String(C.offered(n)) === String(all(n))), [true, true, true, true]);
  const gaps = (cells) => [...new Set(cells.slice(1).map((c, i) => c - cells[i]))].sort((a, b) => b - a);
  check('  of more, every second, fifth, tenth and so on, from the first, and the last',
    [2001, 4001, 10001, 20001, 200000, 1000000].map((n) => { const cells = C.offered(n); return [cells.length <= 2002, cells[0], cells[cells.length - 1], gaps(cells)[0]]; }),
    [[true, 0, 2000, 2], [true, 0, 4000, 5], [true, 0, 10000, 10], [true, 0, 20000, 20], [true, 0, 199999, 100], [true, 0, 999999, 500]]);
  check('  and those that are chosen, each once, in their place', [C.offered(4001, [7, 10, 7]).slice(0, 5), C.offered(4001, [7, 10]).length], [[0, 5, 7, 10, 15], 802]);
  check('  a choice that is no cell of it is not among them: an end of the column, all of it, or one of a longer column', [C.offered(3, ['right', NaN, 3, -1, 1.5]), C.offered(3, ['column'])], [[0, 1, 2], [0, 1, 2]]);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(`FAILED:\n  ${failures.join('\n  ')}`); process.exitCode = 1; }
