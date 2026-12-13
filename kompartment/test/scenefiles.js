/**
 * A run on a scene, saved whole: a scene's shapes as the cells that fill them
 * (../src/domain/scenecells.js), what a file says of each shape at each time
 * (../src/domain/scenevalues.js), the files ParaView and Tecplot open
 * (../src/io/scenefiles.js), an animated GIF (../src/io/gif.js), and what a
 * file is kept under (../src/ui/scenesave.js).
 *
 * Every file is read back here by a reader written for the test, from the
 * format's own account and not from the writer: a `.vtu` by its tags and its
 * base64, a Tecplot file by its keywords, a GIF bit by bit with the width of
 * its codes kept as the format says. What other programs make of the files
 * -- VTK's readers and its measure of each cell, Pillow and ffmpeg for the
 * GIF -- is in INTERNALS.md, and the menu that saves them is tested in a
 * browser: resources/tests/site/test-chrome-kompartment-scenes-3d.py.
 *
 *   node test/run.js "scene files"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import * as cells from '../src/domain/scenecells.js';
import * as sg from '../src/domain/scenegeom.js';
import * as sv from '../src/domain/scenevalues.js';
import * as files from '../src/io/scenefiles.js';
import { Colours, GifWriter } from '../src/io/gif.js';
import { unzip, entryText } from '../src/io/zip.js';
import * as save from '../src/ui/scenesave.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`scene files: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function close(a, b, tol, msg) {
	assert(Math.abs(a - b) <= tol, `${msg ?? 'not close'}: ${a} against ${b}`);
}

/** One of every form, upright and lying, turned and not; an outline that bends and one that crosses itself; and a shape that is no solid. */
const FORMS = [
	{ id: 'box', form: 'box', at: [0, 0, 0], size: [20, 10, 8] },
	{ id: 'turned', form: 'box', at: [5, 5, -3], size: [4, 2, 6], turn: 30 },
	{ id: 'drum', form: 'cylinder', at: [20, 0, 0], radius: 3, height: 6 },
	{ id: 'liner', form: 'ring', at: [0, 30, 0], radius: 3, inner: 2, height: 6 },
	{ id: 'pipe', form: 'cylinder', at: [0, 0, 10], radius: 1, height: 12, axis: 'x' },
	{ id: 'sleeve', form: 'ring', at: [0, 0, 20], radius: 2, inner: 1.5, height: 12, axis: 'y', turn: 20 },
	{ id: 'ell', form: 'outline', at: [40, 0, 0], points: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]], height: 3 },
	{ id: 'lle', form: 'outline', at: [40, 20, 0], points: [[0, 10], [4, 10], [4, 4], [10, 4], [10, 0], [0, 0]], height: 3 },
	{ id: 'bow', form: 'outline', at: [60, 0, 0], points: [[0, 0], [4, 4], [4, 0], [0, 4]], height: 2 },
	{ id: 'flat', form: 'box', at: [0, 0, 0], size: [1, 1, 0] },
];

/** The corners of cell `i`. */
const cornersOf = (c, i) => c.corners.subarray(c.starts[i], c.starts[i + 1]);

// --- cells ------------------------------------------------------------------------------------------

test('every form is filled by bricks and wedges whose corners are in one order, and which hold what the form holds', () => {
	for (const sides of [8, 24, 72]) {
		const c = cells.sceneCells(FORMS, { sides });
		assert(c.count === FORMS.length && c.sides === sides && c.cells === c.of.length && c.starts.length === c.cells + 1 && c.starts[c.cells] === c.corners.length);
		const per = FORMS.map(() => 0);
		const kinds = FORMS.map(() => [0, 0]);
		for (let i = 0; i < c.cells; i++) {
			const ids = cornersOf(c, i);
			assert(ids.length === cells.BRICK || ids.length === cells.WEDGE, `a cell of ${ids.length} corners`);
			// No corner twice, and every one a point there is.
			assert(new Set(ids).size === ids.length && Math.max(...ids) < c.points.length / 3);
			// In the order the file says: lower face anticlockwise seen from the upper, which is a volume above nought.
			const v = cells.cellVolume(c.points, ids);
			assert(v > 0, `${FORMS[c.of[i]].id}: a cell of volume ${v} at ${sides} sides`);
			per[c.of[i]] += v;
			kinds[c.of[i]][ids.length === cells.BRICK ? 0 : 1]++;
		}
		// A box is one brick, a cylinder a wedge a side, a ring a brick a side, an outline a wedge a triangle: an L of six
		// corners is four, and a bow two halves, each cut in two at the level where its line crosses itself.
		assert(json(kinds) === json([[1, 0], [1, 0], [0, sides], [sides, 0], [0, sides], [sides, 0], [0, 4], [0, 4], [0, 4], [0, 0]]), json(kinds));
		// And the cells of a shape add up to the shape's own volume: a circle's too, at any number of sides.
		FORMS.forEach((s, i) => {
			if (s.id === 'flat') return;
			const want = sg.volumeOf(s);
			close(per[i], want, 1e-9 * want, `${s.id} at ${sides} sides`);
		});
	}
	// The same cells turned the other way round are a volume below nought: the measure tells the order.
	const c = cells.sceneCells([FORMS[0], FORMS[2]], { sides: 8 });
	const brick = Array.from(cornersOf(c, 0));
	assert(cells.cellVolume(c.points, [brick[3], brick[2], brick[1], brick[0], brick[7], brick[6], brick[5], brick[4]]) < 0);
	const wedge = Array.from(cornersOf(c, 1));
	assert(cells.cellVolume(c.points, [wedge[0], wedge[2], wedge[1], wedge[3], wedge[5], wedge[4]]) < 0);
});

test('a cell’s upper face lies over its lower, a round shape’s polygon is as large as its circle, and no two shapes share a point', () => {
	const c = cells.sceneCells(FORMS, { sides: 12 });
	const p = (i) => [c.points[3 * i], c.points[3 * i + 1], c.points[3 * i + 2]];
	// Upright shapes: every upper corner straight above the lower one it is named after.
	for (let i = 0; i < c.cells; i++) {
		const s = FORMS[c.of[i]];
		if (s.axis) continue;
		const ids = cornersOf(c, i);
		const half = ids.length / 2;
		for (let k = 0; k < half; k++) {
			const [lo, hi] = [p(ids[k]), p(ids[k + half])];
			close(lo[0], hi[0], 1e-12, s.id);
			close(lo[1], hi[1], 1e-12, s.id);
			assert(hi[2] > lo[2], `${s.id}: the upper face is not above`);
		}
	}
	// The drum: twelve corners further from the axis than the radius, by what makes the polygon the circle's area.
	const k = Math.sqrt((2 * Math.PI) / (12 * Math.sin((2 * Math.PI) / 12)));
	const drum = FORMS.findIndex((s) => s.id === 'drum');
	const far = new Set();
	for (let i = 0; i < c.cells; i++) {
		if (c.of[i] !== drum) continue;
		for (const id of cornersOf(c, i)) far.add(Math.hypot(p(id)[0] - 20, p(id)[1]).toFixed(9));
	}
	assert(json([...far].sort()) === json(['0.000000000', (3 * k).toFixed(9)]), json([...far]));
	close(k, 1.0233267, 1e-7, 'how much wider twelve sides are than their circle');
	// Each shape's points are its own.
	const owner = new Map();
	for (let i = 0; i < c.cells; i++) {
		for (const id of cornersOf(c, i)) {
			assert(!owner.has(id) || owner.get(id) === c.of[i], 'a point of two shapes');
			owner.set(id, c.of[i]);
		}
	}
	assert(owner.size === c.points.length / 3, 'a point no cell has');
});

test('cells stay in the scene’s own metres, on a national grid to the last digit; fewer sides as round shapes multiply', () => {
	const at = [674123.25, 6580456.75, -62.5];
	const c = cells.sceneCells([{ id: 'b', form: 'box', at, size: [20, 10, 8] }]);
	const xs = new Set();
	const ys = new Set();
	const zs = new Set();
	for (let i = 0; i < c.points.length; i += 3) { xs.add(c.points[i]); ys.add(c.points[i + 1]); zs.add(c.points[i + 2]); }
	assert(json([...xs].sort()) === json([674113.25, 674133.25]) && json([...ys].sort()) === json([6580451.75, 6580461.75])
		&& json([...zs].sort((a, b) => a - b)) === json([-62.5, -54.5]), json([[...xs], [...ys], [...zs]]));
	assert(c.points instanceof Float64Array && c.corners instanceof Uint32Array && c.cells === 1);
	// As many sides as the scene can afford.
	const round = (n) => Array.from({ length: n }, () => ({ form: 'cylinder' }));
	assert(json([0, 300, 301, 1200, 1201, 3000, 3001, 5000].map((n) => cells.cellSides(round(n)))) === '[24,24,16,16,12,12,8,8]');
	assert(cells.cellSides([{ form: 'box' }, { form: 'outline' }, { form: 'ring' }]) === 24 && cells.cellSides(null) === 24);
	assert(cells.sceneCells(Array.from({ length: 301 }, (_, i) => ({ id: `c${i}`, form: 'cylinder', at: [i * 3, 0, 0], radius: 1, height: 1 }))).sides === 16);
	// Nothing at all, and nothing but what is no solid.
	for (const none of [null, [], [FORMS[9]]]) {
		const e = cells.sceneCells(none);
		assert(e.cells === 0 && e.points.length === 0 && e.corners.length === 0 && json([...e.starts]) === '[0]');
	}
});

// --- what a file says of each shape ------------------------------------------------------------------

/** A run's series, as a scene reads them: packages of two nuclides, a volume, and a series of one nuclide only. */
function fakeRun() {
	const outputs = [];
	const columns = [];
	const add = (o, values) => { outputs.push(o); columns.push(Float64Array.from(values)); };
	for (const [n, scale] of [['A', 1], ['B', 10]]) {
		for (const [p, k] of [['p1', 1], ['p2', 2]]) {
			add({ block: 'Waste', nuclide: n, dims: ['N', 'P'], index: [n, p], unit: 'Bq', label: `Waste [${n}, ${p}]` }, [100 * scale * k, 50 * scale * k, 0]);
		}
	}
	add({ block: 'Water', nuclide: null, dims: [], index: [], unit: 'm3', label: 'Water' }, [5, 5, 5]);
	add({ block: 'Rock', nuclide: 'B', dims: ['N'], index: ['B'], unit: 'Bq', label: 'Rock [B]' }, [0, 400, -900]);
	return { outputs, column: (i) => columns[i], times: 3 };
}

const RUN_SHAPES = [
	{ id: 's1', form: 'box', at: [0, 0, 0], size: [2, 2, 2.5], series: [{ block: 'Waste', index: { P: 'p1' } }] },
	{ id: 's2', form: 'box', at: [0, 0, 0], size: [1, 1, 1], series: [{ block: 'Rock' }] },
	{ id: 's3', form: 'box', at: [0, 0, 0], size: [1, 1, 1] },
	{ id: 's4', form: 'cylinder', at: [9, 0, 0], radius: 1, height: 2, series: [{ block: 'Waste' }] },
];

test('a file has a variable for each nuclide and one of them all, named with its unit, each a number a shape at each time', () => {
	const { outputs, column, times } = fakeRun();
	const made = sv.sceneVariables(outputs, RUN_SHAPES);
	assert(json(made.variables.map((v) => [v.nuclide, v.name, v.unit])) === json([['A', 'A [Bq]', 'Bq'], ['B', 'B [Bq]', 'Bq'], [sv.ALL_NUCLIDES, 'All nuclides [Bq]', 'Bq']]),
		json(made.variables.map((v) => [v.nuclide, v.name, v.unit])));
	assert(json(made.variables.map((v) => v.what)) === json(['what the shape holds of A', 'what the shape holds of B', 'what the shape holds of all the nuclides together']));
	// The series the variables are made of: each once, in the run's order; the water is no shape's.
	assert(json(made.needs) === '[0,1,2,3,5]', json(made.needs));
	// A number a shape, at the times asked for and in their order; none for a shape that shows nothing, or nothing of the nuclide.
	const flat = (arrays) => arrays.map((a) => [...a].map((v) => (Number.isNaN(v) ? null : v)));
	const [a, b, all] = made.variables;
	assert(json(flat(sv.variableValues(RUN_SHAPES, a, column, times, 'amount', [0, 1, 2]))) === '[[100,null,null,300],[50,null,null,150],[0,null,null,0]]',
		json(flat(sv.variableValues(RUN_SHAPES, a, column, times, 'amount', [0, 1, 2]))));
	assert(json(flat(sv.variableValues(RUN_SHAPES, b, column, times, 'amount', [2, 0]))) === '[[0,-900,null,0],[1000,0,null,3000]]');
	assert(json(flat(sv.variableValues(RUN_SHAPES, all, column, times, 'amount', [1]))) === '[[550,400,null,1650]]');
	assert(json(flat(sv.variableValues(RUN_SHAPES, all, column, times, 'amount', []))) === '[]');
	// Over each shape's volume: ten cubic metres, one, and the cylinder's two pi.
	const per = sv.sceneVariables(outputs, RUN_SHAPES, 'volume');
	assert(json(per.variables.map((v) => v.name)) === json(['A [Bq/m³]', 'B [Bq/m³]', 'All nuclides [Bq/m³]']) && per.variables[0].what === 'what the shape holds of A, over the volume of the shape');
	const over = sv.variableValues(RUN_SHAPES, per.variables[2], column, times, 'volume', [0])[0];
	close(over[0], 110, 1e-12);
	close(over[3], 3300 / (2 * Math.PI), 1e-9);
	// One nuclide is one variable; none is one too, named for what it is; units that differ are left out of the name.
	assert(json(sv.sceneVariables(outputs, [RUN_SHAPES[1]]).variables.map((v) => v.name)) === '["B [Bq]"]');
	const water = sv.sceneVariables(outputs, [{ id: 'w', form: 'box', at: [0, 0, 0], size: [1, 1, 1], series: [{ block: 'Water' }] }]);
	assert(json(water.variables.map((v) => [v.nuclide, v.name, v.what])) === json([[null, 'Amount [m3]', 'what the shape holds']]) && json(water.needs) === '[4]');
	const mixed = sv.sceneVariables(outputs, [{ id: 'm', form: 'box', at: [0, 0, 0], size: [1, 1, 1], series: [{ block: 'Rock' }, { block: 'Water' }] }]);
	assert(json(mixed.variables.map((v) => [v.name, v.unit])) === json([['B', null]]));
	assert(json(sv.sceneVariables(outputs, [RUN_SHAPES[2]]).variables.map((v) => v.name)) === '["Amount"]' && sv.sceneVariables(outputs, []).needs.length === 0);
	// A series that has not arrived is not a number, as on a picture.
	assert(Number.isNaN(sv.variableValues(RUN_SHAPES, a, (i) => (i === 0 ? null : column(i)), times, 'amount', [0])[0][0]));
});

test('a file kept under a size holds the first of a run’s times, every so many after it, and the last', () => {
	for (let times = 0; times <= 400; times += times < 30 ? 1 : 37) {
		for (const room of [1, 2, 3, 7, 24, 240, 1000]) {
			const { steps, stride } = sv.stepsWithin(times, 1, room);
			if (!times) { assert(steps.length === 0); continue; }
			assert(steps[0] === 0 && steps[steps.length - 1] === times - 1, `${times} in ${room}: ${steps}`);
			assert(steps.every((k, i) => i === 0 || k > steps[i - 1]), 'not in order');
			// Never more than there is room for -- but two at the least: a run has a first time and a last.
			assert(steps.length <= Math.max(2, room), `${times} in ${room}: ${steps.length} times`);
			// All of them where they fit, and then no step skipped but the last's.
			if (times <= Math.max(2, room)) assert(stride === 1 && steps.length === times);
			assert(steps.every((k, i) => i === 0 || i === steps.length - 1 || k - steps[i - 1] === stride));
			assert(steps.length < 2 || steps[steps.length - 1] - steps[steps.length - 2] <= stride);
		}
	}
	assert(json(sv.stepsWithin(1000, 10, 1000)) === json({ steps: [...Array.from({ length: 91 }, (_, i) => i * 11), 999], stride: 11 }));
	assert(json(sv.stepsWithin(7, 1, 3).steps) === '[0,3,6]' && json(sv.stepsWithin(11, 1, 3).steps) === '[0,5,10]' && json(sv.stepsWithin(12, 1, 3).steps) === '[0,6,11]');
	// What a time takes is what decides: the same room in bytes is fewer times of a larger scene.
	assert(sv.stepsWithin(500, 2e6, 128e6).steps.length === 64 && sv.stepsWithin(500, 2e5, 128e6).steps.length === 500);
	assert(sv.stepsWithin(5, 0, 10).steps.length === 5);
});

test('a run is played through every one of its times up to so many, through every so many of more, and always to the last', () => {
	const of = (times) => sv.playedSteps(times, 240);
	assert(json(of(0)) === '{"steps":[],"stride":1}' && json(of(1).steps) === '[0]' && json(of(3).steps) === '[0,1,2]');
	assert(of(240).stride === 1 && of(240).steps.length === 240);
	// One more, and it is every second: the last is among them whether the step lands on it or not.
	assert(of(241).stride === 2 && of(241).steps.length === 121 && of(241).steps[120] === 240);
	assert(of(400).stride === 2 && of(400).steps.length === 201 && json(of(400).steps.slice(-3)) === '[396,398,399]');
	assert(of(480).stride === 2 && of(480).steps.length === 241 && of(481).stride === 3 && of(481).steps.length === 161);
	for (const times of [5, 239, 240, 241, 999, 1000, 5000, 123457]) {
		const { steps, stride } = of(times);
		assert(steps[0] === 0 && steps[steps.length - 1] === times - 1 && steps.length <= 241, `${times}: ${steps.length} steps`);
		assert(steps.every((k, i) => i === 0 || (i === steps.length - 1 ? k - steps[i - 1] <= stride && k > steps[i - 1] : k - steps[i - 1] === stride)));
	}
});

test('a file is of every nuclide at every time where that fits, of fewer times where it does not, and of the nuclide on show before too few', () => {
	const variables = ['A', 'B', 'C', sv.ALL_NUCLIDES].map((nuclide) => ({ nuclide, name: nuclide }));
	const sizeOf = (per) => (list) => ({ once: 1e6, each: per * list.length + 1000 });
	// It fits: all of it.
	let fit = save.fitRun(variables, 400, sizeOf(1000), 'B');
	assert(fit.variables.length === 4 && fit.steps.length === 400 && fit.stride === 1 && fit.alone === false);
	// Thinned, but enough left to follow: still every nuclide.
	fit = save.fitRun(variables, 400, sizeOf(250e3), 'B');
	assert(fit.variables.length === 4 && fit.alone === false && fit.stride === 4 && fit.steps.length === 101 && fit.steps[0] === 0 && fit.steps[100] === 399, json([fit.stride, fit.steps.length]));
	assert((250e3 * 4 + 1000) * fit.steps.length + 1e6 <= save.BYTES_MOST);
	// Too few: the nuclide on show alone, at as many times as that leaves room for.
	fit = save.fitRun(variables, 400, sizeOf(2e6), 'B');
	assert(fit.alone === true && json(fit.variables.map((v) => v.nuclide)) === '["B"]' && fit.steps.length >= save.TIMES_LEAST && fit.steps.length < 400, json([fit.alone, fit.steps.length]));
	assert((2e6 + 1000) * fit.steps.length + 1e6 <= save.BYTES_MOST);
	// A nuclide on show that is none of them -- there is no choice, or it is another picture's -- is the first.
	assert(save.fitRun(variables, 400, sizeOf(2e6), 'Z').variables[0].nuclide === 'A' && save.fitRun(variables, 400, sizeOf(2e6), null).variables[0].nuclide === 'A');
	// One variable has nothing to fall back on; a short run is whole whatever it weighs.
	fit = save.fitRun([variables[0]], 400, sizeOf(20e6), 'A');
	assert(fit.alone === false && fit.steps.length === 6 && fit.steps[5] === 399, json(fit.steps));
	fit = save.fitRun(variables, 3, sizeOf(1e3), 'A');
	assert(fit.steps.length === 3 && !fit.alone);
	// A run of few times is not said to be too few of them.
	fit = save.fitRun(variables, 10, sizeOf(2e6), 'B');
	assert(fit.alone === false && fit.steps.length === 10 && fit.variables.length === 4, json([fit.alone, fit.steps.length]));
	assert(save.BYTES_MOST === 128e6 && save.TIMES_LEAST === 24);
	// The size it is kept under is the caller's to say; and however little a time weighs, a file holds no more than ten thousand.
	fit = save.fitRun(variables, 400, sizeOf(1000), 'B', 1e6 + 50 * 5000);
	assert(fit.steps.length <= 50 && fit.steps.length >= 40 && fit.alone === false && fit.steps[fit.steps.length - 1] === 399, json([fit.steps.length, fit.stride]));
	fit = save.fitRun(variables, 50000, sizeOf(1), 'B');
	assert(save.TIMES_MOST === 10000 && fit.steps.length === 8335 && fit.stride === 6 && fit.steps[0] === 0 && fit.steps[8334] === 49999 && fit.alone === false, json([fit.steps.length, fit.stride]));
	assert(save.fitRun(variables, 10000, sizeOf(1), 'B').steps.length === 10000 && save.fitRun(variables, 10001, sizeOf(1), 'B').steps.length === 5001);
	assert(json(Object.entries(save.RUN_KINDS).map(([k, s]) => [k, s.label, s.extension])) === json([['gif', 'Animation (GIF)', 'gif'], ['paraview', 'For ParaView', 'zip'], ['tecplot', 'For Tecplot', 'dat']]));
});

// --- the files ---------------------------------------------------------------------------------------

/** A scene on a national grid: a rock that shows nothing, six shapes that show something, and a bow that shows nothing either. */
const GRID = [
	{ id: 'rock', name: 'Rock', form: 'box', at: [674000, 6580000, -70], size: [120, 30, 30], colour: 'slate' },
	{ id: 'box', form: 'box', at: [674000, 6580000, -62], size: [20, 10, 8], turn: 20, series: [{ block: 'A' }] },
	{ id: 'drum', form: 'cylinder', at: [674030, 6580000, -62], radius: 3, height: 6, series: [{ block: 'B' }] },
	{ id: 'liner', form: 'ring', at: [674030, 6580000, -62], radius: 5, inner: 3.5, height: 6, series: [{ block: 'C' }] },
	{ id: 'pipe', form: 'cylinder', at: [673970, 6580000, -60], radius: 1, height: 12, axis: 'x', turn: 15, series: [{ block: 'D' }] },
	{ id: 'sleeve', form: 'ring', at: [673970, 6580000, -61], radius: 2, inner: 1.5, height: 12, axis: 'y', series: [{ block: 'E' }] },
	{ id: 'ell', form: 'outline', at: [674000, 6579990, -60], points: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]], height: 3, series: [{ block: 'F' }] },
	{ id: 'bow', form: 'outline', at: [674040, 6580010, -60], points: [[0, 0], [4, 4], [4, 0], [0, 4]], height: 2 },
];
const GRID_TIMES = [0, 1, 10, 100, 1000, 1e4, 1e5, 1e6];
const GRID_SHOWS = GRID.map((s) => !!s.series?.length);

/** Two variables on the grid scene: every shape that shows something a number at each time, but the drum none of the second. */
function gridVariables() {
	return ['Tc-99 [Bq]', 'I-129 [Bq]'].map((name, v) => ({
		name,
		values: GRID_TIMES.map((t, k) => Float64Array.from(GRID, (s, i) => (GRID_SHOWS[i] ? (v === 1 && i === 2 ? NaN : (i + 1) * 10 ** (v * 3) * Math.exp(-k / (i + 1))) : NaN))),
	}));
}

/** What a `.vtu` holds, read by its tags: {order, time, points, cells, arrays: {name: typed array}, cellData: [names], scalars}. */
function readVtu(text) {
	const head = /<VTKFile type="UnstructuredGrid" version="1\.0" byte_order="(\w+)" header_type="UInt32">/.exec(text);
	assert(head, 'not a VTK unstructured grid');
	assert(head[1] === 'LittleEndian', 'written on a machine of the other byte order');
	const piece = /<Piece NumberOfPoints="(\d+)" NumberOfCells="(\d+)">/.exec(text);
	const TYPES = { Float64: Float64Array, Int32: Int32Array, UInt8: Uint8Array };
	const arrays = {};
	const order = [];
	const tag = /<DataArray type="(\w+)" Name="([^"]*)"((?: \w+="[^"]*")*) format="binary">([A-Za-z0-9+/=]*)<\/DataArray>/g;
	for (let m = tag.exec(text); m; m = tag.exec(text)) {
		const bytes = Buffer.from(m[4], 'base64');
		// Its own account of its length first, in four bytes, and then exactly so many.
		const said = bytes.readUInt32LE(0);
		assert(said === bytes.length - 4, `${m[2]}: says ${said} bytes, has ${bytes.length - 4}`);
		assert(m[4].length === 4 * Math.ceil(bytes.length / 3), `${m[2]}: not one run of base64`);
		const own = new Uint8Array(bytes.subarray(4));
		const name = m[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
		arrays[name] = new TYPES[m[1]](own.buffer, 0, own.length / TYPES[m[1]].BYTES_PER_ELEMENT);
		order.push([name, m[1], m[3].trim()]);
	}
	const data = /<CellData(?: Scalars="([^"]*)")?>([\s\S]*)<\/CellData>/.exec(text);
	return {
		points: Number(piece[1]), cells: Number(piece[2]), arrays, order, scalars: data[1] ?? null,
		cellData: [...data[2].matchAll(/Name="([^"]*)"/g)].map((m) => m[1]),
	};
}

test('base64 is the usual one, at every length a file ends on', () => {
	let seed = 7;
	const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed >>> 24; };
	for (const n of [0, 1, 2, 3, 4, 5, 6, 7, 100, 6143, 6144, 6145, 20000]) {
		const bytes = Uint8Array.from({ length: n }, rnd);
		assert(files.base64(bytes) === Buffer.from(bytes).toString('base64'), `at ${n} bytes`);
	}
});

test('a .vtu is a grid VTK’s own account describes: its points, its cells as hexahedra and wedges, and a number a cell', () => {
	const c = cells.sceneCells(GRID);
	const variables = gridVariables();
	const text = files.vtuOf(c, { time: 1e4, arrays: variables.map((v) => ({ name: v.name, values: v.values[5] })) });
	assert(text.startsWith('<?xml version="1.0"?>\n<VTKFile ') && text.endsWith('</VTKFile>\n'));
	const g = readVtu(text);
	assert(g.points === c.points.length / 3 && g.cells === c.cells);
	// The time, for a reader handed this file alone.
	assert(json(g.order[0]) === json(['TimeValue', 'Float64', 'NumberOfTuples="1"']) && g.arrays.TimeValue[0] === 1e4);
	// The points as they are, in double: a national grid's metres to the last digit.
	assert(json(g.order[1]) === json(['Points', 'Float64', 'NumberOfComponents="3"']) && g.arrays.Points.length === c.points.length);
	assert(g.arrays.Points.every((v, i) => v === c.points[i]), 'a point is not where it was');
	// The cells: every corner, where each cell ends, and 12 for a hexahedron or 13 for a wedge.
	assert(json(g.order.slice(2, 5).map((o) => o.slice(0, 2))) === json([['connectivity', 'Int32'], ['offsets', 'Int32'], ['types', 'UInt8']]));
	assert(g.arrays.connectivity.length === c.corners.length && g.arrays.connectivity.every((v, i) => v === c.corners[i]));
	assert(g.arrays.offsets.length === c.cells && g.arrays.offsets.every((v, i) => v === c.starts[i + 1]));
	assert(g.arrays.types.every((v, i) => v === (c.starts[i + 1] - c.starts[i] === 8 ? 12 : 13)));
	const kinds = [0, 0];
	for (const t of g.arrays.types) kinds[t - 12]++;
	assert(json(kinds) === json([1 + 1 + 24 + 24, 24 + 24 + 4 + 4]), json(kinds));
	// On the cells: which shape each is a piece of, from one, and the variables in their order -- the first the one to colour by.
	assert(json(g.cellData) === json(['Shape', 'Tc-99 [Bq]', 'I-129 [Bq]']) && g.scalars === 'Tc-99 [Bq]');
	assert(g.arrays.Shape.every((v, i) => v === c.of[i] + 1));
	for (const v of variables) {
		const got = g.arrays[v.name];
		assert(got instanceof Float64Array && got.length === c.cells);
		for (let i = 0; i < c.cells; i++) {
			const want = v.values[5][c.of[i]];
			assert(Object.is(got[i], want) || (Number.isNaN(got[i]) && Number.isNaN(want)), `${v.name}, cell ${i}: ${got[i]} for ${want}`);
		}
	}
	// A shape that shows nothing, and one that holds nothing of a nuclide, are not a number.
	const drum = c.of.indexOf(2);
	assert(Number.isNaN(g.arrays['Tc-99 [Bq]'][0]) && Number.isNaN(g.arrays['I-129 [Bq]'][drum]) && g.arrays['Tc-99 [Bq]'][drum] > 0);
	// A name is said as XML says one; and no variable at all is still a grid.
	const odd = readVtu(files.vtuOf(c, { time: 0, arrays: [{ name: 'A & <B> "c" [Bq]', values: variables[0].values[0] }] }));
	assert(json(Object.keys(odd.arrays).slice(-1)) === json(['A & <B> "c" [Bq]']));
	const bare = readVtu(files.vtuOf(c, { time: 0, arrays: [] }));
	assert(json(bare.cellData) === '["Shape"]' && bare.scalars === null);
	// The cells once for a run: handed in, they are the ones written.
	const vtk = files.vtkCells(c);
	assert(files.vtuOf(c, { time: 1e4, arrays: variables.map((v) => ({ name: v.name, values: v.values[5] })), vtk }) === text);
	// What a time weighs, without writing it: to the byte, whatever its variables are called and however large the scene.
	const bytesOf = (cc, names, time) => new TextEncoder().encode(files.vtuOf(cc, { time, arrays: names.map((name) => ({ name, values: variables[0].values[0] })) })).length;
	for (const names of [[], ['Tc-99 [Bq]'], ['A [Bq/m³]', 'A & <B> "c"', 'All nuclides [Bq/m³]'], Array.from({ length: 40 }, (_, i) => `Nuclide-${i} [Bq]`)]) {
		for (const scene of [GRID, [GRID[1]], [GRID[2]], GRID.slice(0, 5), [], Array.from({ length: 40 }, () => GRID[3])]) {
			const cc = cells.sceneCells(scene);
			assert(files.vtuSize(cc, names) === bytesOf(cc, names, 1e4), `${names.length} variables on ${cc.cells} cells: reckoned ${files.vtuSize(cc, names)}, written ${bytesOf(cc, names, 1e4)}`);
		}
	}
	assert(bytesOf(c, ['a'], 0) === bytesOf(c, ['a'], -1.2345678901234567e-300));
});

test('a .pvd lists a run’s grids with their times, and the set for ParaView has a table of the shapes and a page saying what is what', async () => {
	const pvd = files.pvdOf([{ time: 0, file: 'scene_0000.vtu' }, { time: 1.0352317759307386, file: 'a&b.vtu' }, { time: 1e6, file: 'scene_0002.vtu' }]);
	assert(pvd.startsWith('<?xml version="1.0"?>\n<VTKFile type="Collection" version="0.1" byte_order="LittleEndian">\n<Collection>\n') && pvd.endsWith('</Collection>\n</VTKFile>\n'));
	assert(json([...pvd.matchAll(/<DataSet timestep="([^"]*)" group="" part="0" file="([^"]*)"\/>/g)].map((m) => [m[1], m[2]]))
		=== json([['0', 'scene_0000.vtu'], ['1.0352317759307386', 'a&amp;b.vtu'], ['1000000', 'scene_0002.vtu']]));

	const c = cells.sceneCells(GRID);
	const variables = gridVariables().map((v, i) => ({ ...v, what: `what the shape holds of nuclide ${i}` }));
	const called = { ell: 'An "L", bent', drum: 'Drum, steel', pipe: 'Pipe\nin two lines' };
	const rows = GRID.map((s) => ({ id: s.id, name: s.name ?? called[s.id] ?? s.id, form: s.form, volume: sg.volumeOf(s), shows: (s.series ?? []).map((r) => r.block).join('; ') }));
	const told = [];
	const made = await files.paraviewFiles({
		title: 'A vault', cells: c, rows, times: GRID_TIMES, of: 29, stride: 4, timeUnit: 'year', variables, fmt: (v) => (v >= 1e6 ? '1e6' : String(v)),
		onStep: (done, of) => { told.push([done, of]); },
	});
	// The list first, a grid a time, the table and the page.
	assert(json(made.map((f) => f.name)) === json(['scene.pvd', ...GRID_TIMES.map((_, k) => `scene_000${k}.vtu`), 'shapes.csv', 'README.txt']));
	assert(json(told) === json(GRID_TIMES.map((_, k) => [k + 1, 8])));
	const listed = [...made[0].text.matchAll(/timestep="([^"]*)" group="" part="0" file="([^"]*)"/g)].map((m) => [Number(m[1]), m[2]]);
	assert(json(listed) === json(GRID_TIMES.map((t, k) => [t, `scene_000${k}.vtu`])));
	made.slice(1, 9).forEach((f, k) => {
		const g = readVtu(f.text);
		assert(g.arrays.TimeValue[0] === GRID_TIMES[k] && json(g.cellData) === json(['Shape', 'Tc-99 [Bq]', 'I-129 [Bq]']));
		const ell = c.of.indexOf(6);
		assert(g.arrays['Tc-99 [Bq]'][ell] === variables[0].values[k][6]);
	});
	// The table: a row a shape, numbered as the cells say, quoted where a name needs it.
	const table = made[9].text.split('\r\n');
	assert(table[0] === 'shape,id,name,form,volume_m3,shows' && table[table.length - 1] === '' && made[9].text.split('\r\n').length === GRID.length + 2);
	assert(table[1] === '1,rock,Rock,box,108000,' && table[3] === `3,drum,"Drum, steel",cylinder,${Number((Math.PI * 54).toPrecision(6))},B` && table[7] === '7,ell,"An ""L"", bent",outline,192,F', json(table));
	assert(made[9].text.includes('5,pipe,"Pipe\nin two lines",cylinder,'), 'a name of two lines is not between quotes');
	// The page: plain letters, what to open, every file and every variable, and which of the run's times these are.
	const page = made[10].text;
	assert(/^[\x20-\x7e\r\n]*$/.test(page), 'the page is not plain ASCII');
	assert(page.startsWith('A vault\r\n') && page.includes('Open scene.pvd in ParaView and press Apply.'));
	assert(page.includes("the list of the times: 8 times, from 0 to 1e6 year: every 4th of the run's 29 output times, and the last\r\n"), page);
	const pageLines = page.split('\r\n');
	const starts = new Set();
	for (const [name, what] of [['scene.pvd', 'the list of the times: 8 times'], ['scene_0000.vtu ...', 'the scene at each of them'],
		['shapes.csv', 'the shapes: their numbers, names, forms, volumes, and what each shows'],
		['Shape', 'the number of the shape the cell is a piece of, as shapes.csv has it'],
		['Tc-99 [Bq]', 'what the shape holds of nuclide 0'], ['I-129 [Bq]', 'what the shape holds of nuclide 1']]) {
		const line = pageLines.find((l) => l.startsWith(`  ${name}  `) && l.slice(2 + name.length).trimStart().startsWith(what));
		assert(line, `the page has no line of ${name}: ${what}`);
		starts.add(line.length - line.slice(2 + name.length).trimStart().length);
	}
	// What each is starts in one column, as a list reads: two spaces past the longest of the names.
	assert(starts.size === 1 && [...starts][0] === 2 + 'scene_0000.vtu ...'.length + 2, json([...starts]));
	const longNamed = await files.paraviewFiles({
		title: 't', cells: c, rows, times: [0], of: 1, timeUnit: 'year', variables: [{ name: 'A nuclide of a long name [Bq/m3]', what: 'what it is', values: variables[0].values }],
	});
	const longLines = longNamed[3].text.split('\r\n');
	assert(longLines.includes('  A nuclide of a long name [Bq/m3]  what it is') && longLines.includes(`  Shape${' '.repeat(29)}the number of the shape the cell is a piece of, as shapes.csv has it`),
		json(longLines.filter((l) => l.startsWith('  '))));
	assert(page.includes('round shape of 24 about its axis') && page.includes('x east, y north, z up') && page.includes('not a number (NaN)'));
	// More than ten thousand times are numbered to as many digits as they need.
	const long = await files.paraviewFiles({ title: 't', cells: cells.sceneCells([GRID[1]]), rows: [rows[1]], times: Array.from({ length: 10001 }, (_, k) => k), of: 10001, timeUnit: 's', variables: [] });
	assert(long[1].name === 'scene_00000.vtu' && long[10001].name === 'scene_10000.vtu' && long[0].text.includes('file="scene_10000.vtu"'));
});

test('the times a file holds are said in a sentence, with how they were chosen where they are not all of them', () => {
	assert(files.timesSaid([0, 1, 2], 3, 'year') === '3 times, from 0 to 2 year');
	assert(files.timesSaid([7], 1, 'year') === 'one time, 7 year');
	// With no step said, nothing is said of one -- whatever the run's own count.
	assert(files.timesSaid([0, 5], 9, 'year') === '2 times, from 0 to 5 year' && files.timesSaid([0, 5], 9, 'year', 1) === '2 times, from 0 to 5 year');
	assert(files.timesSaid([0, 2, 4], 5, 'year', 2) === "3 times, from 0 to 4 year: every 2nd of the run's 5 output times, and the last");
	assert(files.timesSaid([0, 3, 4], 5, 'd', 3).includes('every 3rd of') && files.timesSaid([0, 4, 5], 6, 'd', 4).includes('every 4th of'));
	assert(json([11, 12, 13, 21, 22, 23, 101, 111, 112].map((n) => /every (\w+) of/.exec(files.timesSaid([0, n, n + 1], n + 2, 's', n))[1]))
		=== json(['11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th', '112th']));
	assert(files.timesSaid(Array.from({ length: 1200 }, (_, k) => k * 5), 6000, 'year', 5).startsWith('1,200 times, from 0 to 5995 year: every 5th of the run\'s 6,000 output times'));
	// As whoever asks writes a time.
	assert(files.timesSaid([0, 1e6], 2, 'year', 1, (v) => v.toExponential(0)) === '2 times, from 0e+0 to 1e+6 year');
	assert(files.timesSaid([0, 1234567.891], 2, 'year') === '2 times, from 0 to 1234570 year');
});

/** A Tecplot text file as its keywords say it: {title, variables, notes, zones: [{name, nodes, elements, time, strand, vars: {n: values}, cells, shared}]}. */
function readTecplot(text) {
	const lines = text.split('\n');
	let at = 0;
	const notes = [];
	while (lines[at].startsWith('#')) notes.push(lines[at++].slice(2));
	const title = /^TITLE = "(.*)"$/.exec(lines[at++])[1];
	const variables = [...lines[at++].replace(/^VARIABLES = /, '').matchAll(/"([^"]*)"/g)].map((m) => m[1]);
	const zones = [];
	let longest = 0;
	const numbers = (n) => {
		const out = [];
		while (out.length < n) {
			longest = Math.max(longest, lines[at].length);
			for (const word of lines[at++].split(' ')) out.push(word);
		}
		assert(out.length === n, `an array of ${out.length} numbers where ${n} were due`);
		return out;
	};
	while (at < lines.length && lines[at] !== '') {
		const name = /^ZONE T="(.*)"$/.exec(lines[at++]);
		assert(name, `no zone at line ${at}`);
		let head = '';
		while (lines[at]?.startsWith(' ')) head += lines[at++];
		assert(head.includes('ZONETYPE=FEBRICK') && head.includes('DATAPACKING=BLOCK'));
		const nodes = Number(/NODES=(\d+)/.exec(head)[1]);
		const elements = Number(/ELEMENTS=(\d+)/.exec(head)[1]);
		const centred = /VARLOCATION=\(\[(\d+)(?:-(\d+))?\]=CELLCENTERED\)/.exec(head);
		const [c0, c1] = [Number(centred[1]), Number(centred[2] ?? centred[1])];
		assert((head.match(/DOUBLE/g) ?? []).length === variables.length, 'not every variable in double');
		const passive = /PASSIVEVARLIST=\[(\d+)(?:-(\d+))?\]/.exec(head);
		const [p0, p1] = passive ? [Number(passive[1]), Number(passive[2] ?? passive[1])] : [0, -1];
		const share = /VARSHARELIST=\(\[(\d+)-(\d+)\]=(\d+)\)/.exec(head);
		const [s0, s1, from] = share ? [Number(share[1]), Number(share[2]), Number(share[3])] : [0, -1, 0];
		const linked = /CONNECTIVITYSHAREZONE=(\d+)/.exec(head);
		const time = /SOLUTIONTIME=([^\s,]+)/.exec(head);
		const strand = /STRANDID=(\d+)/.exec(head);
		const zone = { name: name[1], nodes, elements, time: time ? Number(time[1]) : null, strand: strand ? Number(strand[1]) : 0, vars: {}, shared: !!share };
		for (let v = 1; v <= variables.length; v++) {
			if (v >= p0 && v <= p1) continue;
			if (v >= s0 && v <= s1) { zone.vars[v] = zones[from - 1].vars[v]; continue; }
			zone.vars[v] = numbers(v >= c0 && v <= c1 ? elements : nodes);
		}
		if (linked) zone.cells = zones[Number(linked[1]) - 1].cells;
		else zone.cells = Array.from({ length: elements }, () => numbers(8).map(Number));
		zones.push(zone);
	}
	assert(at === lines.length - 1, 'something after the last zone');
	return { title, variables, notes, zones, longest };
}

test('a Tecplot file is a zone a time on one strand, the cells said once and shared, with the shapes that show nothing a zone of no time', () => {
	const c = cells.sceneCells(GRID);
	const variables = gridVariables();
	const pieces = files.tecplotOf({
		title: 'A test "scene"\nof two lines', cells: c, shows: GRID_SHOWS, times: GRID_TIMES, timeUnit: 'year', variables, notes: ['Written for a test.', 'In two\nlines.'],
	});
	assert(Array.isArray(pieces) && pieces.every((p) => typeof p === 'string'));
	const t = readTecplot(pieces.join(''));
	// A title and names between quotes have none of their own; a note is one line.
	assert(t.title === "A test 'scene' of two lines" && json(t.notes) === json(['Written for a test.', 'In two lines.']));
	assert(json(t.variables) === json(['X [m]', 'Y [m]', 'Z [m]', 'Shape', 'Tc-99 [Bq]', 'I-129 [Bq]']));
	// No line of numbers is long: five coordinates, sixteen shape numbers or eight amounts, well short of what Tecplot reads of one.
	assert(t.zones.length === 1 + GRID_TIMES.length && t.longest <= 120, `${t.zones.length} zones, a line of ${t.longest}`);
	// What shows nothing: a zone of no time and no strand, with no numbers for the variables.
	const still = t.zones[0];
	assert(still.name === 'Shapes that show nothing' && still.time === null && still.strand === 0 && !still.shared);
	assert(json(Object.keys(still.vars)) === '["1","2","3","4"]' && still.elements === 1 + 4 && json([...new Set(still.vars[4])]) === '["1","8"]');
	// The run: a zone a time, all of one strand, named for its time; the first with its own points and cells, the rest sharing them.
	const moving = t.zones.slice(1);
	assert(json(moving.map((z) => z.time)) === json(GRID_TIMES) && moving.every((z) => z.strand === 1));
	assert(json(moving.map((z) => z.name)) === json(['0 year', '1 year', '10 year', '100 year', '1000 year', '10000 year', '100000 year', '1000000 year']));
	assert(!moving[0].shared && moving.slice(1).every((z) => z.shared && z.cells === moving[0].cells && z.vars[1] === moving[0].vars[1] && z.vars[4] === moving[0].vars[4]));
	assert(moving[0].elements === c.cells - 5 && moving.every((z) => z.elements === moving[0].elements && z.nodes === moving[0].nodes));
	// Every cell is eight numbers of its zone's own points, from one: a wedge with its third and its sixth corner twice.
	const zonePoint = (z, n) => [Number(z.vars[1][n - 1]), Number(z.vars[2][n - 1]), Number(z.vars[3][n - 1])];
	let wedges = 0;
	const volumes = GRID.map(() => 0);
	for (const z of [still, moving[0]]) {
		assert(z.cells.length === z.elements && z.cells.every((b) => b.length === 8 && b.every((n) => Number.isInteger(n) && n >= 1 && n <= z.nodes)));
		z.cells.forEach((b, i) => {
			const wedge = b[2] === b[3];
			assert(wedge === (b[6] === b[7]) && new Set(b).size === (wedge ? 6 : 8), json(b));
			if (wedge) wedges++;
			// Measured from the file's own coordinates, by the corners in the order the file has them.
			const pts = [];
			const ids = (wedge ? [b[0], b[1], b[2], b[4], b[5], b[6]] : b).map((n, k) => { pts.push(...zonePoint(z, n)); return k; });
			volumes[Number(z.vars[4][i]) - 1] += cells.cellVolume(pts, ids);
		});
	}
	assert(wedges === 24 + 24 + 4 + 4, `${wedges} wedges`);
	// A national grid's metres to a hundredth of a millimetre, which on a pipe a metre in radius is a part in a hundred thousand.
	GRID.forEach((s, i) => close(volumes[i], sg.volumeOf(s), 1e-5 * sg.volumeOf(s), `${s.id} as Tecplot has it`));
	const xs = moving[0].vars[1].map(Number);
	assert(Math.min(...xs) > 673950 && Math.max(...xs) < 674050 && moving[0].vars[1].some((w) => /\.\d{4,}/.test(w)));
	// The numbers: seven digits of each, and nought where there is none.
	moving.forEach((z, k) => {
		[5, 6].forEach((v) => {
			z.vars[v].forEach((word, i) => {
				const want = variables[v - 5].values[k][Number(z.vars[4][i]) - 1];
				if (Number.isNaN(want)) assert(word === '0', `${word} where there is no number`);
				else close(Number(word), want, 5e-7 * Math.abs(want), `${t.variables[v - 1]} at ${z.time}`);
				assert(word.replace(/e[-+]?\d+$/, '').replace(/[-.]/g, '').replace(/^0+/, '').length <= 7, `${word} has more than seven digits`);
			});
		});
	});
	// A number is written the shorter way of the two: an inventory in becquerel is not sixteen digits, nor a trace a row of noughts.
	const sized = [0, -0, 5, 1234567, 12345678, 123456.7, 0.001234567, 0.0001234567, 1.5e15, 1.2345678e15, 6.02214076e23, 1e-7, 1.2345678e-12, -2.5e-9, 1e21, 0.1 + 0.2];
	const written = readTecplot(files.tecplotOf({ title: 't', cells: cells.sceneCells(sized.map(() => GRID[1])), shows: sized.map(() => true), times: [0], timeUnit: 's', variables: [{ name: 'v', values: [sized] }] }).join('')).zones[0].vars[5];
	assert(json(written) === json(['0', '0', '5', '1234567', '12345680', '123456.7', '0.001234567', '1.234567e-4', '1.5e+15', '1.234568e+15', '6.022141e+23', '1e-7', '1.234568e-12', '-2.5e-9', '1e+21', '0.3']), json(written));
	assert(written.every((w, i) => Math.abs(Number(w) - sized[i]) <= 5e-7 * Math.abs(sized[i]) && w.length <= 13));
	// Infinity is no number of a file either.
	const inf = readTecplot(files.tecplotOf({ title: 't', cells: cells.sceneCells([GRID[1]]), shows: [true], times: [0], timeUnit: 's', variables: [{ name: 'v', values: [[Infinity]] }] }).join(''));
	assert(json(inf.zones[0].vars[5]) === '["0"]' && inf.zones.length === 1 && inf.zones[0].name === '0 s');
	// One variable, none, and a scene of which nothing shows anything.
	const one = readTecplot(files.tecplotOf({ title: 't', cells: c, shows: GRID_SHOWS, times: [0, 5], timeUnit: 'd', variables: [variables[0]], fmt: (v) => `t${v}` }).join(''));
	assert(one.variables.length === 5 && one.zones.length === 3 && json(one.zones.map((z) => z.name)) === json(['Shapes that show nothing', 't0 d', 't5 d']));
	const none = readTecplot(files.tecplotOf({ title: 't', cells: c, shows: GRID.map(() => false), times: [0, 5], timeUnit: 'd', variables: [variables[0]] }).join(''));
	assert(none.zones.length === 1 && none.zones[0].elements === c.cells);
	const bare = readTecplot(files.tecplotOf({ title: 't', cells: c, shows: GRID_SHOWS, times: [0], timeUnit: 'd', variables: [] }).join(''));
	assert(bare.variables.length === 4 && bare.zones.length === 2);
});

// --- a moving picture --------------------------------------------------------------------------------

/**
 * A GIF read strictly, as the format's own account has it: every picture as
 * it is shown after the ones before it, with what the file says of each.
 * Throws at anything the account does not allow -- a code read at the wrong
 * width shows as one of those.
 */
function readGif(bytes) {
	let p = 0;
	const byte = () => { if (p >= bytes.length) throw new Error('the file ends early'); return bytes[p++]; };
	const word = () => byte() | (byte() << 8);
	const text = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(byte()); return s; };
	const head = text(6);
	if (head !== 'GIF89a') throw new Error(`not a GIF89a: ${head}`);
	const width = word();
	const height = word();
	const packed = byte();
	const background = byte();
	byte();
	if (!(packed & 0x80)) throw new Error('no list of colours for all');
	const size = 2 << (packed & 7);
	const table = bytes.subarray(p, p + size * 3);
	p += size * 3;
	const blocks = () => {
		const parts = [];
		for (;;) {
			const n = byte();
			if (!n) break;
			parts.push(bytes.subarray(p, p + n));
			p += n;
			if (p > bytes.length) throw new Error('a block runs past the end');
		}
		return parts;
	};
	const out = { width, height, colours: size, table, background, loops: null, frames: [], ends: [], clears: [], spare: [] };
	const canvas = new Uint8Array(width * height * 4);
	let control = null;
	for (;;) {
		const kind = byte();
		if (kind === 0x3b) break;
		if (kind === 0x21) {
			const label = byte();
			if (label === 0xf9) {
				if (byte() !== 4) throw new Error('a control of another size');
				const flags = byte();
				const delay = word();
				const see = byte();
				control = { delay, transparent: flags & 1 ? see : null, disposal: (flags >> 2) & 7 };
				if (byte() !== 0) throw new Error('a control not ended');
			} else if (label === 0xff) {
				const name = text(byte());
				const parts = blocks();
				if (name === 'NETSCAPE2.0') out.loops = parts[0][1] | (parts[0][2] << 8);
			} else blocks();
			continue;
		}
		if (kind !== 0x2c) throw new Error(`an unknown part: ${kind}`);
		const x0 = word();
		const y0 = word();
		const w = word();
		const h = word();
		if (byte() & 0xc0) throw new Error('a list of its own, or interlaced');
		if (x0 + w > width || y0 + h > height || !w || !h) throw new Error('a picture outside the screen');
		const first = byte();
		const parts = blocks();
		let total = 0;
		for (const part of parts) {
			total += part.length;
			if (part !== parts[parts.length - 1] && part.length !== 255) throw new Error('a short block before the last');
		}
		const data = new Uint8Array(total);
		let at = 0;
		for (const part of parts) { data.set(part, at); at += part.length; }
		const clear = 1 << first;
		const end = clear + 1;
		let codeSize = first + 1;
		let next = end + 1;
		let prev = -1;
		const prefix = new Int32Array(4096);
		const suffix = new Uint8Array(4096);
		const pixels = new Uint8Array(w * h);
		const stack = new Uint8Array(4097);
		let n = 0;
		let hold = 0;
		let bits = 0;
		let q = 0;
		let clears = 0;
		const firstOf = (code) => { let c = code; while (c >= clear) c = prefix[c]; return c; };
		for (;;) {
			while (bits < codeSize) {
				if (q >= data.length) throw new Error(`the picture’s data ends with no end said (codes of ${codeSize} bits, the next run ${next})`);
				hold |= data[q++] << bits;
				bits += 8;
			}
			const code = hold & ((1 << codeSize) - 1);
			hold >>>= codeSize;
			bits -= codeSize;
			if (code === clear) { codeSize = first + 1; next = end + 1; prev = -1; clears++; continue; }
			if (code === end) break;
			if (code > next || (code === next && prev < 0)) throw new Error(`a run not yet made: ${code} of ${next}`);
			let entry = code;
			let top = 0;
			if (code === next) { stack[top++] = firstOf(prev); entry = prev; }
			while (entry >= clear) { stack[top++] = suffix[entry]; entry = prefix[entry]; }
			stack[top++] = entry;
			if (n + top > pixels.length) throw new Error('more pixels than the picture has');
			while (top) pixels[n++] = stack[--top];
			if (prev >= 0 && next < 4096) {
				prefix[next] = prev;
				suffix[next] = code === next ? firstOf(prev) : firstOf(code);
				next++;
				if (next === 1 << codeSize && codeSize < 12) codeSize++;
			}
			prev = code;
		}
		if (n !== pixels.length) throw new Error(`fewer pixels than the picture has: ${n} of ${pixels.length}`);
		if (q !== data.length) throw new Error(`bytes left after the end: ${data.length - q}`);
		if (hold !== 0) throw new Error('bits left after the end');
		out.ends.push(next);
		out.clears.push(clears);
		out.spare.push(bits);
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				const c = pixels[y * w + x];
				if (control && c === control.transparent) continue;
				const i = ((y0 + y) * width + x0 + x) * 4;
				canvas[i] = table[c * 3];
				canvas[i + 1] = table[c * 3 + 1];
				canvas[i + 2] = table[c * 3 + 2];
				canvas[i + 3] = 255;
			}
		}
		if (control && control.disposal !== 1) throw new Error('a picture taken away after it is shown');
		out.frames.push({ rgba: canvas.slice(), delay: control?.delay ?? 0, box: [x0, y0, w, h], transparent: control?.transparent ?? null, pixels });
		control = null;
	}
	if (p !== bytes.length) throw new Error('bytes after the file’s end');
	return out;
}

/** A picture of one colour a pixel, from colours by number: four bytes a pixel. */
function pictureOf(list, numbers) {
	const rgba = new Uint8Array(numbers.length * 4);
	for (let i = 0; i < numbers.length; i++) {
		const c = numbers[i];
		rgba[i * 4] = list[c * 3];
		rgba[i * 4 + 1] = list[c * 3 + 1];
		rgba[i * 4 + 2] = list[c * 3 + 2];
		rgba[i * 4 + 3] = 255;
	}
	return rgba;
}

test('a GIF’s pixels are packed so that a strict reader has every one back, at every length and where the codes grow a bit', () => {
	const list = new Uint8Array(255 * 3);
	for (let i = 0; i < 255; i++) { list[i * 3] = i; list[i * 3 + 1] = 255 - i; list[i * 3 + 2] = (i * 7) % 256; }
	let seed = 12345;
	const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
	const noise = new Uint8Array(9000);
	for (let i = 0; i < noise.length; i++) noise[i] = Math.floor(rnd() * 255);
	const ends = new Set();
	const lengths = [];
	// Every length to where the codes have grown twice, and stretches about where they grow again and where the table is full.
	for (let n = 1; n <= 1100; n++) lengths.push(n);
	for (let n = 1700; n <= 1900; n++) lengths.push(n);
	for (let n = 3700; n <= 4000; n++) lengths.push(n);
	// And one about where the table, filling for the third time, has the codes grow as the picture ends.
	for (let n = 8650; n <= 8670; n++) lengths.push(n);
	lengths.push(8191, 8192, 9000);
	let wider = 0;
	for (const n of lengths) {
		const rgba = pictureOf(list, noise.subarray(0, n));
		const w = new GifWriter({ width: n, height: 1, colours: list });
		w.add(rgba, 100);
		const back = readGif(w.end());
		const got = back.frames[0].rgba;
		for (let i = 0; i < n * 4; i++) assert(got[i] === rgba[i], `noise of ${n}: pixel ${i >> 2} read back as another`);
		ends.add(back.ends[0]);
		// An end said a bit wider, of which that bit is all a byte of its own holds.
		if ([512, 1024, 2048].includes(back.ends[0]) && back.spare[0] === 7) wider++;
	}
	// The one place where a reader that keeps to the format cannot do without the wider end: said at the old width, the
	// file would stop a bit short of what is read. It is rare -- a table's first two fillings leave the bits so that the
	// last byte always has room, and this noise meets it once in its first twenty thousand lengths, at 8,662.
	assert(wider === 1, `${wider} pictures ended where the end, said a bit wider, needs a byte more`);
	// Among them the ends where the reader's codes have just grown a bit, and the end said after the table filled.
	for (const edge of [512, 1024, 2048, 4096]) assert(ends.has(edge), `no picture ended with the next run at ${edge}`);
	// Long stretches of one colour, which make the longest runs: a picture of one colour, and stripes.
	for (const [width, height, of] of [[640, 480, () => 3], [300, 200, (x) => (x >> 4) % 5], [257, 31, (x, y) => (x + y) % 2]]) {
		const numbers = new Uint8Array(width * height);
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) numbers[y * width + x] = of(x, y);
		const rgba = pictureOf(list, numbers);
		const w = new GifWriter({ width, height, colours: list });
		w.add(rgba, 100);
		const file = w.end();
		const back = readGif(file);
		assert(back.frames[0].rgba.every((v, i) => v === rgba[i]), `${width} by ${height}`);
		assert(file.length < width * height / 4, `${width} by ${height} of long stretches took ${file.length} bytes`);
	}
});

test('pictures of one size become a GIF that plays them in turn: one list of colours, each after the first only what has changed', () => {
	const W = 200;
	const H = 120;
	const N = 12;
	const frames = [];
	for (let k = 0; k < N; k++) {
		const f = new Uint8ClampedArray(W * H * 4);
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++) {
				let c = [250, 250, 248];
				if (y > 100) c = [Math.round((255 * x) / W), 80, 255 - Math.round((255 * x) / W)];
				if (x > 20 && x < 90 && y > 20 && y < 80) c = [30 + k * 15, 60, 200 - k * 10];
				if ((x - 140) ** 2 + (y - 50) ** 2 < 900) c = [200, 40 + k * 12, 40];
				if (x > 10 + k * 12 && x < 22 + k * 12 && y > 86 && y < 96) c = [10, 10, 10];
				f.set([c[0], c[1], c[2], 255], (y * W + x) * 4);
			}
		}
		frames.push(f);
	}
	const colours = new Colours();
	for (const f of frames) colours.add(f);
	const list = colours.list();
	// A ground, a ramp of two hundred, twelve of the box, twelve of the disc and the mark: each kept as it is.
	assert(list.length === 226 * 3, `${list.length / 3} colours`);
	const w = new GifWriter({ width: W, height: H, colours: list });
	frames.forEach((f, k) => w.add(f, k === N - 1 ? 1500 : 90));
	assert(w.frames === N);
	const file = w.end();
	const back = readGif(file);
	assert(back.width === W && back.height === H && back.colours === 256 && back.loops === 0 && back.frames.length === N);
	// Every picture as it was given, to the last pixel: none has more colours than the list holds.
	frames.forEach((f, k) => {
		const got = back.frames[k].rgba;
		for (let i = 0; i < f.length; i++) assert(got[i] === f[i], `picture ${k}: pixel ${i >> 2} is not as given`);
	});
	// Hundredths of a second, as the format counts.
	assert(json(back.frames.map((f) => f.delay)) === json([...Array(N - 1).fill(9), 150]));
	// The first whole; each after it the box round what changed -- the mark, the box and the disc -- and see-through where nothing did.
	assert(json(back.frames[0].box) === json([0, 0, W, H]) && back.frames[0].transparent === null);
	assert(json(back.frames[1].box) === json([11, 21, 159, 75]) && json(back.frames[5].box) === json([21, 21, 149, 75]), json(back.frames.map((f) => f.box)));
	assert(back.frames.slice(1).every((f) => f.transparent === 255 && f.pixels.includes(255)));
	// The ground between the box and the disc has not changed: see-through there, in every picture after the first.
	const between = (f) => f.pixels[(30 - f.box[1]) * f.box[2] + (100 - f.box[0])];
	assert(back.frames.slice(1).every((f) => between(f) === 255));
	assert(file.length < 12000, `${file.length} bytes`);

	// Nothing changed at all: a picture of one pixel that keeps its time. And played so many times as asked.
	const one = frames[0];
	const still = new GifWriter({ width: W, height: H, colours: list, loops: 3 });
	still.add(one, 90);
	still.add(one, 90);
	still.add(one, 5);
	const s = readGif(still.end());
	assert(json(s.frames.map((f) => f.box)) === json([[0, 0, W, H], [0, 0, 1, 1], [0, 0, 1, 1]]) && json(s.frames.map((f) => f.delay)) === '[9,9,2]' && s.loops === 3);
	assert(s.frames[2].rgba.every((v, i) => v === one[i]));
	// A time too long for the file's two bytes is the longest there is.
	const slow = new GifWriter({ width: 1, height: 1, colours: list });
	slow.add(new Uint8Array([250, 250, 248, 255]), 1e9);
	assert(readGif(slow.end()).frames[0].delay === 65535);
});

test('colours past what a list holds are shared out by where the pixels are, and each pixel is given the nearest', () => {
	// More than twenty thousand colours on a picture, each counted as it is: 255 listed, every pixel near what it was.
	const W = 150;
	const H = 150;
	const f = new Uint8ClampedArray(W * H * 4);
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) f.set([(x * 255) / (W - 1), (y * 255) / (H - 1), 128 + 60 * Math.sin(x / 9) * Math.cos(y / 7), 255], (y * W + x) * 4);
	}
	const colours = new Colours();
	colours.add(f);
	assert(colours.exact && colours.exact.size === W * H, `${colours.exact?.size} colours`);
	const list = colours.list();
	assert(list.length === 255 * 3);
	const w = new GifWriter({ width: W, height: H, colours: list });
	w.add(f, 100);
	const got = readGif(w.end()).frames[0].rgba;
	let sum = 0;
	let worst = 0;
	for (let i = 0; i < W * H; i++) {
		for (let c = 0; c < 3; c++) {
			const d = Math.abs(got[i * 4 + c] - f[i * 4 + c]);
			sum += d;
			worst = Math.max(worst, d);
		}
	}
	assert(sum / (W * H * 3) < 8 && worst < 32, `off by ${sum / (W * H * 3)} on average, ${worst} at most`);
	// A drawing: large flat areas and a few pixels between them. The flat colours come through as they are.
	const d = new Uint8ClampedArray(300 * 100 * 4);
	const flats = [[200, 100, 50], [50, 100, 200], [21, 26, 32], [190, 194, 198]];
	let seed = 99;
	const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed >>> 24; };
	for (let i = 0; i < 300 * 100; i++) {
		const edge = i % 300 > 290;
		d.set(edge ? [rnd(), rnd(), rnd(), 255] : [...flats[Math.floor((i % 300) / 75)], 255], i * 4);
	}
	const drawn = new Colours();
	drawn.add(d);
	assert(drawn.exact.size > 800);
	const palette = drawn.list();
	const has = (c) => { for (let i = 0; i < palette.length; i += 3) if (palette[i] === c[0] && palette[i + 1] === c[1] && palette[i + 2] === c[2]) return true; return false; };
	for (const c of flats) assert(has(c), `the flat colour ${c} is not in the list`);
	const dw = new GifWriter({ width: 300, height: 100, colours: palette });
	dw.add(d, 100);
	const back = readGif(dw.end()).frames[0].rgba;
	for (let i = 0; i < 300 * 100; i++) {
		if (i % 300 > 290) continue;
		assert(back[i * 4] === d[i * 4] && back[i * 4 + 1] === d[i * 4 + 1] && back[i * 4 + 2] === d[i * 4 + 2], `a flat pixel ${i} changed colour`);
	}
	// Only some of the pixels counted: a colour of a large area is still found.
	const some = new Colours();
	some.add(d, 7);
	const few = some.list();
	assert(few.length <= 255 * 3 && [0, 1, 2].every((k) => few.includes(flats[0][k])));
	// More colours than are counted one by one -- a photograph's: counted in bins, and still a list of 255 with every pixel near.
	const P = 256;
	const photo = new Uint8ClampedArray(P * P * 4);
	for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) photo.set([x, y, (x * 7 + y * 13) % 256, 255], (y * P + x) * 4);
	const many = new Colours();
	many.add(photo);
	assert(many.exact === null && many.count instanceof Float64Array);
	const coarse = many.list();
	assert(coarse.length === 255 * 3);
	const pw = new GifWriter({ width: P, height: P, colours: coarse });
	pw.add(photo, 100);
	const seen = readGif(pw.end()).frames[0].rgba;
	let off = 0;
	for (let i = 0; i < P * P * 4; i++) off += Math.abs(seen[i] - photo[i]);
	assert(off / (P * P * 3) < 16, `a photograph’s pixel is off by ${off / (P * P * 3)}`);
	// As many colours as the list holds are each kept as it is; one more, and two of them share a place.
	const each = (n) => { const px = new Uint8Array(n * 4); for (let i = 0; i < n; i++) px.set([i, (i * 37) % 256, 255 - i, 255], i * 4); return px; };
	const keys = (bytes) => { const out = new Set(); for (let i = 0; i < bytes.length; i += 3) out.add((bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2]); return out; };
	const full = new Colours();
	full.add(each(255));
	const kept = keys(full.list());
	assert(kept.size === 255 && [...keys(each(255).filter((_, i) => i % 4 !== 3))].every((k) => kept.has(k)), `${kept.size} colours kept of 255`);
	const over = new Colours();
	over.add(each(256));
	assert(over.list().length === 255 * 3);
	// A list shorter than the colours is cut where half of the pixels lie to either side: of four in a row, two and two.
	const inRow = new Colours();
	inRow.add(Uint8Array.of(0, 0, 0, 255, 10, 0, 0, 255, 20, 0, 0, 255, 30, 0, 0, 255));
	assert(json([...inRow.list(2)]) === '[5,0,0,25,0,0]', json([...inRow.list(2)]));
	// And a colour counts by its pixels, not by its stretches: one long stretch among three hundred colours that each come
	// three times, a pixel at a time, is the colour kept as it is -- most of the picture is of it.
	const ground = [115, 115, 128];
	const specks = Array.from({ length: 300 }, (_, i) => [(i % 20) * 12, Math.floor(i / 20) * 16, 128]);
	const speckled = new Uint8Array((10000 + 900) * 4);
	for (let i = 0; i < 10000; i++) speckled.set([...ground, 255], i * 4);
	for (let i = 0; i < 900; i++) speckled.set([...specks[i % 300], 255], (10000 + i) * 4);
	const weighed = new Colours();
	weighed.add(speckled);
	assert(weighed.exact.size === 301 && keys(weighed.list()).has((115 << 16) | (115 << 8) | 128), 'the colour of most of a picture is not in its list');
	// The last stretch of a picture is counted as the others are.
	const ends = new Colours();
	ends.add(Uint8Array.of(1, 2, 3, 255, 1, 2, 3, 255, 9, 8, 7, 255));
	assert(json([...ends.list()]) === '[1,2,3,9,8,7]', json([...ends.list()]));
	// No picture at all is a list of one colour, and a list asked shorter is shorter.
	assert(json([...new Colours().list()]) === '[0,0,0]' && colours.list(16).length === 16 * 3 && drawn.list(2).length === 6);
});

test('a GIF is no larger than the format counts, and a picture has to fill it', () => {
	const list = new Uint8Array([0, 0, 0, 255, 255, 255]);
	for (const [width, height] of [[0, 10], [10, 0], [65536, 1], [1, 65536], [NaN, 1]]) {
		let said = '';
		try { new GifWriter({ width, height, colours: list }); } catch (err) { said = err.message; }
		assert(said === `A GIF cannot be ${width} by ${height} pixels.`, said);
	}
	const w = new GifWriter({ width: 4, height: 4, colours: list });
	let said = '';
	try { w.add(new Uint8Array(4 * 4 * 4 - 4), 90); } catch (err) { said = err.message; }
	assert(said === 'A picture of the GIF is smaller than the GIF.', said);
	// A list longer than 255 is cut there: the last of the 256 means *as the picture before*.
	const long = new Uint8Array(300 * 3).fill(9);
	const cut = new GifWriter({ width: 1, height: 1, colours: long });
	assert(cut.count === 255 && cut.same === 255);
	// The file as it starts and ends: its kind, its size, a list of 256 colours, the looping, and the last byte.
	const g = new GifWriter({ width: 300, height: 2, colours: list });
	g.add(new Uint8Array(300 * 2 * 4).fill(255), 90);
	const file = g.end();
	assert(String.fromCharCode(...file.subarray(0, 6)) === 'GIF89a' && file[6] === 44 && file[7] === 1 && file[8] === 2 && file[9] === 0 && file[10] === 0xf7);
	assert(String.fromCharCode(...file.subarray(13 + 768 + 3, 13 + 768 + 14)) === 'NETSCAPE2.0' && file[file.length - 1] === 0x3b);
	assert(json([...file.subarray(13, 19)]) === '[0,0,0,255,255,255]');
});

// --- saved ---------------------------------------------------------------------------------------------

/** A run of so many times on RUN_SHAPES, whose series are not there until they are asked for and waited for. */
function slowRun(times) {
	const outputs = [];
	const columns = [];
	const add = (o, f) => { outputs.push(o); columns.push(Float64Array.from({ length: times }, (_, k) => f(k))); };
	for (const [n, scale] of [['A', 1], ['B', 10]]) {
		for (const [p, k] of [['p1', 1], ['p2', 2]]) {
			add({ block: 'Waste', nuclide: n, dims: ['N', 'P'], index: [n, p], unit: 'Bq', label: `Waste [${n}, ${p}]` }, (t) => 100 * scale * k * Math.exp(-t / 25));
		}
	}
	add({ block: 'Water', nuclide: null, dims: [], index: [], unit: 'm3', label: 'Water' }, () => 5);
	add({ block: 'Rock', nuclide: 'B', dims: ['N'], index: ['B'], unit: 'Bq', label: 'Rock [B]' }, (t) => 4 * t);
	const here = new Set();
	const asked = [];
	const none = new Float64Array(times).fill(NaN);
	return {
		asked,
		results: {
			t: Float64Array.from({ length: times }, (_, k) => 10 * k),
			outputs,
			column: (i) => (here.has(i) ? columns[i] : none),
			ready: async (indices) => { asked.push([...indices]); await null; for (const i of indices) here.add(i); },
		},
	};
}

test('a run is saved whole for ParaView: its series waited for, an archive of a grid a time with the table and the page', async () => {
	const run = slowRun(100);
	const told = [];
	const opts = {
		name: 'A vault', shapes: RUN_SHAPES, labelOf: (s) => `The ${s.id}`, results: run.results, timeUnit: 'year', per: 'amount', shown: 'B',
		onStep: (done, of) => { told.push([done, of]); },
	};
	const c = cells.sceneCells(RUN_SHAPES);
	const e = Math.exp(-40 / 25);
	const pv = await save.runFile('paraview', opts);
	assert(pv.blob.type === 'application/zip' && pv.said === '100 times, from 0 to 990 year, with 3 variables', pv.said);
	// What the file is made of was asked for, once, and was there before a number was written.
	assert(json(run.asked) === '[[0,1,2,3,5]]', json(run.asked));
	assert(json(told) === json(Array.from({ length: 100 }, (_, k) => [k + 1, 100])));
	const entries = await unzip(new Uint8Array(await pv.blob.arrayBuffer()));
	const names = [...entries.keys()];
	assert(names.length === 103 && json([names[0], names[1], names[100], names[101], names[102]]) === json(['scene.pvd', 'scene_0000.vtu', 'scene_0099.vtu', 'shapes.csv', 'README.txt']), json(names.slice(0, 3)));
	const g = readVtu(entryText(entries.get('scene_0040.vtu')));
	assert(g.cells === c.cells && g.arrays.TimeValue[0] === 400 && json(g.cellData) === json(['Shape', 'A [Bq]', 'B [Bq]', 'All nuclides [Bq]']));
	// The box of one package, the rock, the shape that shows nothing, and the first wedge of the drum of both packages.
	const first = [0, 1, 2, 3].map((s) => c.of.indexOf(s));
	const row = (name) => first.map((i) => g.arrays[name][i]);
	const same = (got, want) => got.every((v, i) => (Number.isNaN(want[i]) ? Number.isNaN(v) : Math.abs(v - want[i]) <= 1e-12 * Math.abs(want[i])));
	assert(same(row('A [Bq]'), [100 * e, NaN, NaN, 300 * e]), json(row('A [Bq]')));
	assert(same(row('B [Bq]'), [1000 * e, 160, NaN, 3000 * e]), json(row('B [Bq]')));
	assert(same(row('All nuclides [Bq]'), [1100 * e, 160, NaN, 3300 * e]), json(row('All nuclides [Bq]')));
	// The table: each shape as it is called on the picture, and what it shows.
	assert(entryText(entries.get('shapes.csv')) === ['shape,id,name,form,volume_m3,shows', '1,s1,The s1,box,10,Waste [p1]', '2,s2,The s2,box,1,Rock', '3,s3,The s3,box,1,',
		'4,s4,The s4,cylinder,6.28319,Waste', ''].join('\r\n'), entryText(entries.get('shapes.csv')));
	const page = entryText(entries.get('README.txt'));
	assert(page.startsWith('A vault\r\n') && page.includes('the list of the times: 100 times, from 0 to 990 year\r\n') && page.includes('  All nuclides [Bq]   what the shape holds of all the nuclides together\r\n'), page);
	// Per volume: the numbers over each shape's own, and the names saying so.
	const per = await save.runFile('paraview', { ...opts, per: 'volume', shown: null, onStep: null });
	const pg = readVtu(entryText((await unzip(new Uint8Array(await per.blob.arrayBuffer()))).get('scene_0040.vtu')));
	assert(json(pg.cellData) === json(['Shape', 'A [Bq/m³]', 'B [Bq/m³]', 'All nuclides [Bq/m³]']));
	close(pg.arrays['B [Bq/m³]'][first[0]], 100 * e, 1e-10);
	close(pg.arrays['B [Bq/m³]'][first[3]], (3000 * e) / (2 * Math.PI), 1e-10);

	// Kept under a size: fewer of the times, the first and the last among them, and what was written said.
	const each = files.vtuSize(c, ['A [Bq]', 'B [Bq]', 'All nuclides [Bq]']);
	const unpacked = async (blob) => {
		const got = await unzip(new Uint8Array(await blob.arrayBuffer()));
		let bytes = 0;
		for (const [name, data] of got) if (name.endsWith('.vtu')) bytes += data.length;
		return { got, bytes, grids: [...got.keys()].filter((n) => n.endsWith('.vtu')) };
	};
	const thin = await save.runFile('paraview', { ...opts, most: 60.5 * each });
	assert(thin.said === "51 times, from 0 to 990 year: every 2nd of the run's 100 output times, and the last, with 3 variables", thin.said);
	const t = await unpacked(thin.blob);
	assert(t.grids.length === 51 && t.bytes === 51 * each, `${t.bytes} bytes for ${51 * each}`);
	assert(json([0, 1, 49, 50].map((k) => readVtu(entryText(t.got.get(t.grids[k]))).arrays.TimeValue[0])) === '[0,20,980,990]');
	assert(entryText(t.got.get('README.txt')).includes("51 times, from 0 to 990 year: every 2nd of the run's 100 output times, and the last\r\n"));
	// Too few would be left to follow: the nuclide on show alone, at more of the times.
	const alone = await save.runFile('paraview', { ...opts, most: 10.5 * each });
	const m = /^(\d+) times, from 0 to 990 year: every (\d+)th of the run's 100 output times, and the last, with B \[Bq\] alone: all 3 variables would make the file too large$/.exec(alone.said);
	assert(m, alone.said);
	const a = await unpacked(alone.blob);
	assert(a.grids.length === Number(m[1]) && a.grids.length > 10 && a.grids.length < 24 && a.bytes <= 10.5 * each, `${a.grids.length} grids, ${a.bytes} bytes of ${10.5 * each}`);
	assert(json(readVtu(entryText(a.got.get(a.grids[3]))).cellData) === json(['Shape', 'B [Bq]']));
	// With another nuclide on show it is that one; with none, the first.
	assert((await save.runFile('paraview', { ...opts, shown: 'A', most: 10.5 * each })).said.includes('with A [Bq] alone')
		&& (await save.runFile('paraview', { ...opts, shown: sv.ALL_NUCLIDES, most: 10.5 * each })).said.includes('with All nuclides [Bq] alone')
		&& (await save.runFile('paraview', { ...opts, shown: null, most: 10.5 * each })).said.includes('with A [Bq] alone'));

	// A run that is no longer held says so, and nothing is made.
	let said = '';
	try {
		await save.runFile('paraview', { ...opts, results: { ...run.results, ready: () => Promise.reject(new Error('The run on show is no longer held: run the model again, then save.')) } });
	} catch (err) { said = err.message; }
	assert(said === 'The run on show is no longer held: run the model again, then save.', said);
	// A page that hands a part no way to wait is one whose series are all there.
	const whole = slowRun(3);
	await whole.results.ready(whole.results.outputs.map((_, i) => i));
	const plain = await save.runFile('paraview', { ...opts, results: { ...whole.results, ready: undefined } });
	assert(plain.said === '3 times, from 0 to 20 year, with 3 variables');
	// A shape that shows two things says both in the table, and one nuclide alone is named in the sentence.
	const two = [...RUN_SHAPES, { id: 's5', form: 'box', at: [0, 0, 5], size: [1, 1, 1], series: [{ block: 'Waste', index: { P: 'p2' } }, { block: 'Rock' }] }];
	const both = await unzip(new Uint8Array(await (await save.runFile('paraview', { ...opts, shapes: two, results: { ...whole.results, ready: undefined } })).blob.arrayBuffer()));
	assert(entryText(both.get('shapes.csv')).split('\r\n')[5] === '5,s5,The s5,box,1,Waste [p2]; Rock', entryText(both.get('shapes.csv')));
	assert((await save.runFile('paraview', { ...opts, shapes: [RUN_SHAPES[1]], results: { ...whole.results, ready: undefined } })).said === '3 times, from 0 to 20 year, with B [Bq]');
});

test('a run is saved whole for Tecplot: one text file under the same size, with what it is at its head', async () => {
	const run = slowRun(100);
	const told = [];
	const opts = {
		name: 'A vault', shapes: RUN_SHAPES, labelOf: (s) => `The ${s.id}`, results: run.results, timeUnit: 'year', per: 'amount', shown: 'B',
		onStep: (done, of) => { told.push([done, of]); },
	};
	const e = Math.exp(-40 / 25);
	const tp = await save.runFile('tecplot', opts);
	assert(tp.blob.type === 'text/plain' && tp.said === '100 times, from 0 to 990 year, with 3 variables' && json(run.asked) === '[[0,1,2,3,5]]' && json(told) === '[[1,1]]');
	const text = await tp.blob.text();
	const t = readTecplot(text);
	assert(json(t.notes) === json(['A vault: a scene of a compartment model with a run on it, written by Kompartment for Tecplot.', '100 times, from 0 to 990 year.',
		'Lengths are in metres: x east, y north, z up. Shape is the number of the shape a cell is a piece of, in the order of the scene.', 'A shape that holds nothing of a variable is 0 in it.']), json(t.notes));
	assert(t.title === 'A vault' && json(t.variables) === json(['X [m]', 'Y [m]', 'Z [m]', 'Shape', 'A [Bq]', 'B [Bq]', 'All nuclides [Bq]']));
	assert(t.zones.length === 101 && t.zones[0].name === 'Shapes that show nothing' && t.zones[0].elements === 1 && t.zones[41].name === '400 year' && t.zones[41].time === 400);
	// The same numbers as the grids have, to seven digits: by the shape each cell says it is of.
	const z = t.zones[41];
	const of = (name, shape) => Number(z.vars[t.variables.indexOf(name) + 1][z.vars[4].indexOf(String(shape))]);
	close(of('A [Bq]', 1), 100 * e, 5e-6);
	close(of('B [Bq]', 2), 160, 0);
	close(of('A [Bq]', 2), 0, 0);
	close(of('All nuclides [Bq]', 4), 3300 * e, 5e-5);
	// Under a size: what its numbers and its heads come to is never more than was reckoned, so the file is no larger.
	const c = cells.sceneCells(RUN_SHAPES);
	const once = 60 * (c.points.length / 3) + 70 * c.cells + 2000;
	const each = 14 * 3 * (c.cells - 1) + 260 + 7 * 3;
	assert(text.length <= once + 100 * each, `${text.length} characters, reckoned as ${once + 100 * each}`);
	const thin = await save.runFile('tecplot', { ...opts, most: once + 60.5 * each });
	assert(thin.said === "51 times, from 0 to 990 year: every 2nd of the run's 100 output times, and the last, with 3 variables", thin.said);
	const thinned = await thin.blob.text();
	assert(thinned.length <= once + 60.5 * each && readTecplot(thinned).zones.length === 52 && readTecplot(thinned).notes[1] === "51 times, from 0 to 990 year: every 2nd of the run's 100 output times, and the last.");
	const alone = await save.runFile('tecplot', { ...opts, most: once + 10.5 * each });
	assert(/^\d+ times, from 0 to 990 year: every \d+th of the run's 100 output times, and the last, with B \[Bq\] alone: all 3 variables would make the file too large$/.test(alone.said), alone.said);
	const one = readTecplot(await alone.blob.text());
	assert(json(one.variables) === json(['X [m]', 'Y [m]', 'Z [m]', 'Shape', 'B [Bq]']) && one.zones.length > 11 && one.zones.length < 25 && (await alone.blob.text()).length <= once + 10.5 * each);
});

/** As much of a canvas as a moving picture asks of one: it keeps its own pixels, four bytes each. */
function fakeCanvas() {
	const canvas = {
		width: 0,
		height: 0,
		getContext(kind, opts) {
			assert(kind === '2d' && opts?.willReadFrequently === true, 'a canvas read back at every picture is to be one that is read often');
			const ctx = {
				fillStyle: '#000000',
				pixels: null,
				scale: null,
				setTransform: (...m) => { ctx.scale = m; },
				fillRect: (x, y, w, h) => {
					// The ground, over the whole of it: said in pixels of the page, which the transform makes dots.
					assert(x === 0 && y === 0 && w * ctx.scale[0] === canvas.width && h * ctx.scale[3] === canvas.height, 'the ground does not cover the picture');
					const rgb = [1, 3, 5].map((i) => parseInt(ctx.fillStyle.slice(i, i + 2), 16));
					ctx.pixels = new Uint8ClampedArray(canvas.width * canvas.height * 4);
					for (let i = 0; i < ctx.pixels.length; i += 4) ctx.pixels.set([rgb[0], rgb[1], rgb[2], 255], i);
				},
				getImageData: (x, y, w, h) => {
					assert(x === 0 && y === 0 && w === canvas.width && h === canvas.height);
					return { data: ctx.pixels.slice() };
				},
			};
			return ctx;
		},
	};
	return canvas;
}

test('a moving picture is the picture painted at each time in turn, at so many dots a pixel, its colours chosen from times spread over the run', async () => {
	const steps = Array.from({ length: 50 }, (_, j) => 2 * j + 1);
	const colourAt = (k) => [k, 100, 200 - k];
	const painted = [];
	const told = [];
	const paint = (ctx, k) => {
		painted.push(k);
		// A block of the time's own colour on the ground.
		for (let y = 10; y < 30; y++) for (let x = 10; x < 40; x++) ctx.pixels.set([...colourAt(k), 255], (y * 60 + x) * 4);
	};
	const blob = await save.animationOf({
		width: 30, height: 20, scale: 2, background: '#f0f2f4', steps, paint, ms: 90, onStep: (done, of) => { told.push([done, of]); }, canvas: fakeCanvas(),
	});
	assert(blob.type === 'image/gif');
	const gif = readGif(new Uint8Array(await blob.arrayBuffer()));
	// Two dots a pixel; a picture a time; each for as long as asked, and the last held before it starts again, for ever.
	assert(gif.width === 60 && gif.height === 40 && gif.frames.length === 50 && gif.loops === 0);
	assert(json(gif.frames.map((f) => f.delay)) === json([...Array(49).fill(9), 150]) && json(told) === json(steps.map((_, j) => [j + 1, 50])));
	// Painted first at forty or fewer of the times, spread from the first to the last, for the colours; then at every one, in order.
	const chosen = [...Array.from({ length: 25 }, (_, i) => steps[2 * i]), steps[49]];
	assert(json(painted) === json([...chosen, ...steps]), json(painted));
	// The ground as it is; the block in its own colour at the times the colours came from, and in a neighbour's between them.
	gif.frames.forEach((f, j) => {
		const at = (x, y) => [...f.rgba.subarray((y * 60 + x) * 4, (y * 60 + x) * 4 + 3)];
		assert(json(at(2, 2)) === '[240,242,244]' && json(at(50, 35)) === '[240,242,244]', `picture ${j}: the ground is ${at(2, 2)}`);
		const want = colourAt(steps[j]);
		const got = at(20, 20);
		const off = Math.max(...got.map((v, i) => Math.abs(v - want[i])));
		assert(chosen.includes(steps[j]) ? off === 0 : off === 2, `picture ${j}: ${got} for ${want}`);
		assert(json(at(10, 10)) === json(got) && json(at(39, 29)) === json(got) && json(at(40, 29)) === '[240,242,244]');
	});
	// One time is one picture, for as long as any; and a picture that cannot be painted is said, with no file made.
	const one = readGif(new Uint8Array(await (await save.animationOf({ width: 30, height: 20, scale: 1, background: '#ffffff', steps: [7], paint: () => {}, ms: 90, canvas: fakeCanvas() })).arrayBuffer()));
	assert(one.width === 30 && one.height === 20 && one.frames.length === 1 && one.frames[0].delay === 9 && one.frames[0].rgba.every((v) => v === 255));
	let said = '';
	try {
		await save.animationOf({ width: 30, height: 20, scale: 1, background: '#ffffff', steps: [0, 1], paint: () => false, ms: 90, canvas: fakeCanvas() });
	} catch (err) { said = err.message; }
	assert(said === 'The picture could not be drawn.', said);
});

// --- the wiring --------------------------------------------------------------------------------------

test('the run is saved from the picture’s own menu, after the picture: three kinds, each said in the Guide', () => {
	const view = src('../src/ui/sceneview.js');
	// One menu, in two groups: the picture, then the run.
	assert(/\{ heading: 'The picture' \},[\s\S]*\{ separator: true \},\s*\{ heading: 'The run' \},\s*\.\.\.Object\.entries\(RUN_KINDS\)/.test(view));
	// The run's kinds are there before a run, and not to be chosen, with why.
	// A moving picture is of the time on show: not to be chosen for a picture that stands still.
	assert(view.includes("disabled: !run || !moves || !ran,") && view.includes("if (!run) hint = why;")
		&& view.includes("else if (!moves) hint = 'of a picture at the time on show';")
		&& view.includes("else if (!ran) hint = this.kept ? 'of the run, not of a difference' : 'of the run, not of its spread';")
		&& view.includes("'after a run'") && view.includes("const moves = kind !== 'gif' || !this.still();")
		&& view.includes("const ran = kind === 'gif' || (!this.spreadOf() && !this.kept);"));
	// While it is saved nothing of the picture is reached, and the picture on screen keeps its own time.
	assert(/busy\(on\) \{\s*for \(const part of \[this\.wrap, \.\.\.this\.bar\.querySelectorAll\('\.holdings-row'\)\]\) part\.inert = on;/.test(view));
	// Not by moving the time on show, which may be a whole page's: the picture to keep has a time of its own.
	assert(/this\.frameK = k;\s*try \{[\s\S]*?\} finally \{\s*this\.frameK = null;\s*\}/.test(view)
		&& /get k\(\) \{\s*if \(this\.frameK != null\) return this\.frameK;/.test(view) && !/state\.k = k;/.test(view));
	// A moving picture is of the times the play button shows, each for as long: both step by the one reckoning.
	assert(view.split('playedSteps(this.times, PLAY_STEPS)').length === 3 && view.includes('ms: PLAY_MS,') && !view.includes('stepsWithin'));
	// The page hands a part the way to wait for the series a file needs.
	assert(src('../src/ui/app.js').includes('ready: (indices) => ((!r.local && r.detached)'));
	const saving = src('../src/ui/scenesave.js');
	assert(saving.includes('await results.ready?.(made.needs);') && saving.includes('inflateLimit: Infinity'));
	const guide = src('../GUIDE.md');
	for (const kind of Object.values(save.RUN_KINDS)) assert(guide.includes(`**${kind.label}**`), `the Guide does not say ${kind.label}`);
});

test('a run that adds its shapes up where it is is saved from those sums: the same files, and none of its series read', async () => {
	// The page's runs add a shape's series up where the run is (`groupSums` in
	// ../src/ui/app.js), and a file of the run asks for a sum a shape and a
	// variable it writes, those alone, rather than for every series it is made
	// of: here, the series added up in the order each group lists them.
	const run = slowRun(100);
	await run.results.ready(run.results.outputs.map((_, i) => i));
	const asked = [];
	const summing = {
		...run.results,
		column: () => { throw new Error('a series of the run read'); },
		ready: () => { throw new Error('the series of the run asked for'); },
		sumsReady: async (groups) => {
			asked.push(groups);
			await null;
			return groups.map((g) => {
				const o = new Float64Array(run.results.t.length);
				for (const i of g) {
					const c = run.results.column(i);
					for (let k = 0; k < o.length; k++) o[k] += c[k];
				}
				return o;
			});
		},
	};
	const opts = { name: 'A vault', shapes: RUN_SHAPES, labelOf: (s) => `The ${s.id}`, timeUnit: 'year', per: 'amount', shown: 'B' };
	const each = files.vtuSize(cells.sceneCells(RUN_SHAPES), ['A [Bq]', 'B [Bq]', 'All nuclides [Bq]']);
	const entries = async (blob) => {
		if (blob.type !== 'application/zip') return new Map([['', await blob.text()]]);
		const got = await unzip(new Uint8Array(await blob.arrayBuffer()));
		return new Map([...got].map(([name, data]) => [name, entryText(data)]));
	};
	for (const [kind, more, groups] of [['paraview', {}, 3], ['tecplot', {}, 3], ['paraview', { per: 'volume' }, 3], ['paraview', { most: 10.5 * each }, 1]]) {
		asked.length = 0;
		const byColumn = await save.runFile(kind, { ...opts, ...more, results: run.results });
		const bySums = await save.runFile(kind, { ...opts, ...more, results: summing });
		assert(bySums.said === byColumn.said, `${bySums.said} / ${byColumn.said}`);
		const [a, b] = [await entries(byColumn.blob), await entries(bySums.blob)];
		assert(a.size === b.size && [...a].every(([name, text]) => b.get(name) === text), `${kind} ${json(more)}: another file`);
		// A group a shape and a variable written, the shapes in their order, the variables' after one another.
		assert(asked.length === 1 && asked[0].length === groups * RUN_SHAPES.length, json(asked.map((g) => g.length)));
	}
});
