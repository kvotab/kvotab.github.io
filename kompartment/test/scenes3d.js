/**
 * Scenes in three dimensions: a scene's shapes as surfaces and the faces a
 * plane cuts of them (../src/domain/scenemesh.js), where a picture is seen
 * from and what that makes of a point (../src/domain/scenecamera.js), what a
 * drag, the wheel, a key and two fingers make of that
 * (../src/ui/scenespace.js), and what is read back off the graphics card
 * (../src/ui/scene3d.js).
 *
 * What the card itself draws is tested in a browser, which has one:
 * resources/tests/site/test-chrome-kompartment-scenes-3d.py.
 *
 *   node test/run.js "in 3D"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import * as sm from '../src/domain/scenemesh.js';
import * as sg from '../src/domain/scenegeom.js';
import * as cam from '../src/domain/scenecamera.js';
import * as sc from '../src/domain/scenes.js';
import * as apps from '../src/domain/apps.js';
import * as ed from '../src/domain/edit.js';
import * as space from '../src/ui/scenespace.js';
import { seenIn, seenThrough, MARKED } from '../src/ui/scene3d.js';
import { viewport, placeWords } from '../src/ui/scenepaint.js';
import { viewCaption, SPACE, SceneView, pictureLabel } from '../src/ui/sceneview.js';
import {
	shapesMenu, shapeMenu, looksAfter, looksText, partLooks, looksOfPart, LISTED_ALONE,
} from '../src/ui/sceneshapes.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`scenes in 3D: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function close(a, b, tol, msg) {
	assert(Math.abs(a - b) <= tol, `${msg ?? 'not close'}: ${a} against ${b}`);
}

/** A bundled example, as the editor holds it once opened. */
function example(file) {
	let raw = JSON.parse(src(`../examples/${file}`));
	raw = ed.migrateKeys(raw);
	ed.materialiseShorthand(raw);
	return raw;
}

/** One of every form, each two ways up or round, apart from each other; and one that is no solid. */
const FORMS = [
	{ id: 'box', form: 'box', at: [0, 0, 0], size: [4, 2, 3] },
	{ id: 'turned', form: 'box', at: [10, 5, -2], size: [4, 2, 3], turn: 30 },
	{ id: 'drum', form: 'cylinder', at: [0, 10, 0], radius: 2, height: 5 },
	{ id: 'liner', form: 'ring', at: [0, 20, 0], radius: 2, inner: 1, height: 5 },
	{ id: 'pipe', form: 'cylinder', at: [20, 0, 0], radius: 2, height: 8, axis: 'x' },
	{ id: 'sleeve', form: 'ring', at: [20, 10, 0], radius: 2, inner: 1.5, height: 8, axis: 'y', turn: 20 },
	{ id: 'ell', form: 'outline', at: [30, 0, 0], points: [[0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4]], height: 2 },
	{ id: 'lle', form: 'outline', at: [30, 10, 0], points: [[0, 4], [1, 4], [1, 1], [4, 1], [4, 0], [0, 0]], height: 2 },
	{ id: 'bow', form: 'outline', at: [40, 0, 0], points: [[0, 0], [4, 4], [4, 0], [0, 4]], height: 2 },
	{ id: 'flat', form: 'box', at: [0, 0, 0], size: [0, 2, 3] },
];

/**
 * What the triangles of one shape of a mesh come to: how many they are, the
 * volume they enclose -- the sum over them of the pyramid each makes with the
 * origin, which is the volume where they close and look outward -- how many
 * of their sides have no triangle going the other way along them, how many
 * corners say a direction their triangle does not look in, and how many edge
 * lines the shape has.
 */
function surfaceOf(mesh, s) {
	const P = (i) => [mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]];
	const sides = new Map();
	let volume = 0;
	let triangles = 0;
	let astray = 0;
	for (let t = 0; t < mesh.index.length; t += 3) {
		const [a, b, c] = [mesh.index[t], mesh.index[t + 1], mesh.index[t + 2]];
		if (mesh.ids[a] !== s) continue;
		assert(mesh.ids[b] === s && mesh.ids[c] === s, 'a triangle of two shapes');
		triangles++;
		const [p, q, r] = [P(a), P(b), P(c)];
		volume += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
		const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
		const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
		const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
		for (const i of [a, b, c]) {
			if (!(n[0] * mesh.nor[i * 4] + n[1] * mesh.nor[i * 4 + 1] + n[2] * mesh.nor[i * 4 + 2] > 0)) astray++;
		}
		for (const [i, j] of [[a, b], [b, c], [c, a]]) {
			const side = `${P(i).join()}|${P(j).join()}`;
			sides.set(side, (sides.get(side) ?? 0) + 1);
		}
	}
	let open = 0;
	for (const [side, n] of sides) {
		const [from, to] = side.split('|');
		if ((sides.get(`${to}|${from}`) ?? 0) !== n) open++;
	}
	let lines = 0;
	for (const id of mesh.segIds) if (id === s) lines++;
	return { triangles, volume, open, astray, lines };
}

/** The area of a circle as it is written: a polygon of so many sides. */
const polygonCircle = (r, sides) => (sides / 2) * Math.sin((2 * Math.PI) / sides) * r * r;

// --- surfaces ---------------------------------------------------------------------------

test('every form is a closed surface that looks outward, and encloses the volume its form has', () => {
	const mesh = sm.sceneMesh(FORMS);
	const N = sg.CIRCLE_SIDES;
	assert(mesh.count === FORMS.length && mesh.sides === N);
	// What each is made of: a wall of two triangles over every edge of its
	// figure, and the figure at each end.
	const made = {
		box: 8 + 2 * 2, turned: 8 + 2 * 2, drum: 2 * N + 2 * (N - 2), liner: 2 * 2 * N + 2 * 2 * N, pipe: 2 * N + 2 * (N - 2),
		sleeve: 2 * 2 * N + 2 * 2 * N, ell: 12 + 2 * 4, lle: 12 + 2 * 4,
	};
	// Its volume as a figure raised: a circle is the polygon it is written as.
	const raisedVolume = {
		box: 24,
		turned: 24,
		drum: polygonCircle(2, N) * 5,
		liner: (polygonCircle(2, N) - polygonCircle(1, N)) * 5,
		pipe: polygonCircle(2, N) * 8,
		sleeve: (polygonCircle(2, N) - polygonCircle(1.5, N)) * 8,
		ell: 7 * 2,
		lle: 7 * 2,
	};
	FORMS.forEach((shape, s) => {
		const got = surfaceOf(mesh, s);
		if (shape.id === 'flat') {
			// No solid: nothing of it is drawn, and it has no box.
			assert(mesh.raised[s] === null && got.triangles === 0 && got.lines === 0 && Number.isNaN(mesh.bounds[s * 6]), json(got));
			return;
		}
		assert(got.astray === 0, `${shape.id}: ${got.astray} corners look another way than their triangle`);
		if (shape.id === 'bow') return;
		assert(got.triangles === made[shape.id], `${shape.id}: ${got.triangles} triangles for ${made[shape.id]}`);
		assert(got.open === 0, `${shape.id}: its surface is open along ${got.open} sides`);
		// Single precision, about the scene's middle: six digits.
		close(got.volume, raisedVolume[shape.id], raisedVolume[shape.id] * 2e-6, `${shape.id}: its volume`);
		// And the form's own number, which a circle of 72 sides comes within a part in 700 of.
		close(got.volume, sg.volumeOf(shape), sg.volumeOf(shape) * 1.5e-3, `${shape.id}: its volume by its form`);
	});
	// The corners are kept about the scene's middle, and a shape's box is where its corners are.
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (let i = 0; i < mesh.pos.length; i++) {
		lo[i % 3] = Math.min(lo[i % 3], mesh.pos[i]);
		hi[i % 3] = Math.max(hi[i % 3], mesh.pos[i]);
	}
	for (let k = 0; k < 3; k++) {
		close(lo[k], -mesh.half[k], 1e-4, 'the least of the scene');
		close(hi[k], mesh.half[k], 1e-4, 'the most of the scene');
	}
	close(mesh.radius, Math.hypot(...mesh.half), 1e-12);
	// From x = -2, the box's west side, to 44, the bow's east; and from the turned box's foot at -2 to the drum's top at 5.
	close(mesh.origin[0], 21, 1e-9); close(mesh.half[0], 23, 1e-9);
	close(mesh.origin[2], 1.5, 1e-9); close(mesh.half[2], 3.5, 1e-9);
	const box = [...mesh.bounds.slice(0, 6)].map((v, i) => v + mesh.origin[i % 3]);
	assert(json(box.map((v) => Math.round(v * 1e4) / 1e4)) === '[-2,-1,0,2,1,3]', json(box));
	// A lying cylinder rests on its level: from it to a diameter above.
	const pipe = [...mesh.bounds.slice(4 * 6, 5 * 6)].map((v, i) => Math.round((v + mesh.origin[i % 3]) * 1e4) / 1e4);
	assert(json(pipe) === '[16,-2,0,24,2,4]', json(pipe));
	// Nothing to draw is a mesh of nothing, about the origin.
	const none = sm.sceneMesh([]);
	assert(none.count === 0 && none.index.length === 0 && none.runs.length === 0 && json(none.origin) === '[0,0,0]' && none.radius > 0);
	assert(sm.sceneMesh(null).count === 0 && sm.sceneMesh([{ form: 'sphere' }]).index.length === 0);
});

test('a wall is smooth round a circle and creased at a corner, and an edge is drawn at a crease and round each end', () => {
	const mesh = sm.sceneMesh(FORMS);
	const N = sg.CIRCLE_SIDES;
	const lines = (id) => surfaceOf(mesh, FORMS.findIndex((s) => s.id === id)).lines;
	// A box: four edges round each end and four up its corners.
	assert(lines('box') === 12 && lines('turned') === 12, `${lines('box')}`);
	// A cylinder: its two rims, and nothing along its wall. A ring: four rims.
	assert(lines('drum') === 2 * N && lines('pipe') === 2 * N && lines('liner') === 4 * N && lines('sleeve') === 4 * N, `${lines('drum')}`);
	// An outline of six corners: six edges round each end, six up.
	assert(lines('ell') === 18 && lines('lle') === 18 && lines('bow') === 12, `${lines('ell')} ${lines('bow')}`);
	// Every line of a shape joins two of its own corners.
	const corners = new Set();
	for (let i = 0; i < mesh.ids.length; i++) corners.add(`${mesh.ids[i]}:${mesh.pos[i * 3]},${mesh.pos[i * 3 + 1]},${mesh.pos[i * 3 + 2]}`);
	for (let i = 0; i < mesh.segIds.length; i++) {
		for (const end of [mesh.segA, mesh.segB]) {
			assert(corners.has(`${mesh.segIds[i]}:${end[i * 3]},${end[i * 3 + 1]},${end[i * 3 + 2]}`), 'an edge ends where no corner is');
		}
	}
	// Round the drum the wall's corners look straight out from its axis, each its own way: that is what makes it round.
	const s = FORMS.findIndex((f) => f.id === 'drum');
	const centre = [0 - mesh.origin[0], 10 - mesh.origin[1]];
	let wall = 0;
	for (let i = 0; i < mesh.ids.length; i++) {
		if (mesh.ids[i] !== s || mesh.nor[i * 4 + 2] !== 0) continue;
		wall++;
		const out = [(mesh.pos[i * 3] - centre[0]) / 2, (mesh.pos[i * 3 + 1] - centre[1]) / 2];
		close(mesh.nor[i * 4] / 127, out[0], 0.01, 'a wall of the drum looks aside');
		close(mesh.nor[i * 4 + 1] / 127, out[1], 0.01, 'a wall of the drum looks aside');
	}
	assert(wall === 4 * N, `${wall}`);
	// A box's corners look square out of its faces: along one axis each.
	for (let i = 0; i < mesh.ids.length; i++) {
		if (mesh.ids[i] !== 0) continue;
		const n = [mesh.nor[i * 4], mesh.nor[i * 4 + 1], mesh.nor[i * 4 + 2]].map(Math.abs).sort((a, b) => a - b);
		assert(json(n) === '[0,0,127]', json(n));
	}
	// An outline that bends gently is smooth where it does: sixteen sides turn 22.5 degrees a corner, six turn 60.
	const gon = (n) => ({ form: 'outline', at: [0, 0, 0], height: 1, points: sg.circle(3, n) });
	const smooth = sm.sceneMesh([gon(16), gon(6)]);
	assert(surfaceOf(smooth, 0).lines === 32 && surfaceOf(smooth, 1).lines === 18, `${surfaceOf(smooth, 0).lines} ${surfaceOf(smooth, 1).lines}`);
});

test('a figure is cut into triangles of its own corners, whichever way it bends', () => {
	const area = (ring, ears) => {
		let a = 0;
		for (let t = 0; t < ears.length; t += 3) {
			const one = sg.cross2(ring[ears[t]], ring[ears[t + 1]], ring[ears[t + 2]]) / 2;
			assert(one > 0, `a triangle of ${one} square metres: it goes the wrong way round, or is none`);
			a += one;
		}
		return a;
	};
	// A convex one is a fan from its first corner.
	const square = [[0, 0], [2, 0], [2, 2], [0, 2]];
	assert(json(sm.earsOf(square)) === '[0,1,2,0,2,3]' && json(sm.earsOf([[0, 0], [1, 0]])) === '[]' && json(sm.earsOf([[0, 0], [1, 0], [0, 1]])) === '[0,1,2]');
	// An L, a comb, a spiral and a star: n corners make n - 2 triangles, and they cover it once.
	const ell = [[0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4]];
	const comb = [[0, 0], [7, 0], [7, 5], [6, 5], [6, 1], [5, 1], [5, 5], [4, 5], [4, 1], [3, 1], [3, 5], [2, 5], [2, 1], [1, 1], [1, 5], [0, 5]];
	const spiral = [[0, 0], [6, 0], [6, 6], [1, 6], [1, 2], [4, 2], [4, 4], [3, 4], [3, 3], [2, 3], [2, 5], [5, 5], [5, 1], [0, 1]];
	const star = Array.from({ length: 14 }, (_, i) => {
		const r = i % 2 ? 1 : 3;
		return [r * Math.cos((Math.PI * i) / 7), r * Math.sin((Math.PI * i) / 7)];
	});
	for (const [name, ring] of [['ell', ell], ['comb', comb], ['spiral', spiral], ['star', star]]) {
		const ears = sm.earsOf(ring);
		assert(ears.length === 3 * (ring.length - 2), `${name}: ${ears.length / 3} triangles of ${ring.length} corners`);
		assert(ears.every((i) => Number.isInteger(i) && i >= 0 && i < ring.length), `${name}: a corner that is not its own`);
		close(area(ring, ears), sg.signedArea(ring), 1e-9, `${name}: its triangles' area`);
	}
	// A point on the line between its neighbours is a corner of a triangle like any other: no side runs past it.
	const straight = [[0, 0], [2, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4], [0, 2]];
	const edged = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];
	for (const [name, ring] of [['an L with points along its sides', straight], ['a square with a point in each side', edged], ['comb', comb]]) {
		const ears = sm.earsOf(ring);
		assert(ears.length === 3 * (ring.length - 2), `${name}: ${ears.length / 3} triangles of ${ring.length} corners`);
		close(area(ring, ears), sg.signedArea(ring), 1e-12, name);
		for (let t = 0; t < ears.length; t += 3) {
			for (const [i, j] of [[ears[t], ears[t + 1]], [ears[t + 1], ears[t + 2]], [ears[t + 2], ears[t]]]) {
				ring.forEach((p, k) => {
					if (k === i || k === j) return;
					const on = sg.cross2(ring[i], ring[j], p) === 0
						&& Math.min(ring[i][0], ring[j][0]) <= p[0] && p[0] <= Math.max(ring[i][0], ring[j][0])
						&& Math.min(ring[i][1], ring[j][1]) <= p[1] && p[1] <= Math.max(ring[i][1], ring[j][1]);
					assert(!on, `${name}: a side from ${json(ring[i])} to ${json(ring[j])} runs past the point ${json(p)}`);
				});
			}
		}
	}
	// A ring that crosses itself has no such triangles, and the routine ends all the same.
	assert(Array.isArray(sm.earsOf([[0, 0], [4, 4], [4, 0], [0, 4]])));
	// Four hundred corners, the most an outline has, turning both ways: every one of them used.
	const cog = Array.from({ length: 400 }, (_, i) => {
		const r = i % 2 ? 9 : 10;
		return [r * Math.cos((Math.PI * i) / 200), r * Math.sin((Math.PI * i) / 200)];
	});
	assert(cog.length === sc.MAX_POINTS);
	close(area(cog, sm.earsOf(cog)), sg.signedArea(cog), 1e-9, 'a cog of 400 corners');
});

test('an outline that crosses itself is what the even-odd rule fills of it: its area, its volume, and the solid drawn', () => {
	// A bow: two triangles that meet at a point, of four square metres each.
	const bow = [[0, 0], [4, 4], [4, 0], [0, 4]];
	assert(json(sg.crossingsOf(bow)) === '[2]' && json(sg.crossingsOf([[0, 0], [4, 0], [4, 4], [0, 4]])) === '[]' && json(sg.crossingsOf([])) === '[]');
	const filled = (rings, more) => sg.fillOf(rings, more).reduce((a, t) => a + Math.abs(sg.cross2(...t)) / 2, 0);
	close(filled([bow], [2]), 8, 1e-12);
	// Its signed area is nothing, which is not what is drawn; and a lopsided bow's is the difference of its halves.
	assert(sg.signedArea(bow) === 0 && sg.drawnArea(bow) === 8);
	const lopsided = [[0, 0], [6, 6], [6, 4], [0, 4]];
	// The lines cross at (4, 4): a triangle of 8 below it and one of 2 beside it.
	close(sg.drawnArea(lopsided), 10, 1e-12);
	close(Math.abs(sg.signedArea(lopsided)), 6, 1e-12);
	// A figure that does not cross itself is its area, whichever way round.
	const ell = [[0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4]];
	assert(sg.drawnArea(ell) === 7 && sg.drawnArea([...ell].reverse()) === 7);
	// So a shape of it holds what is drawn of it, and a concentration is over that.
	close(sg.volumeOf({ form: 'outline', at: [3, 3, 3], points: bow, height: 2 }), 16, 1e-12);
	close(sg.volumeOf({ form: 'outline', at: [0, 0, 0], points: lopsided, height: 0.5, turn: 30 }), 5, 1e-9);
	// Rings filled together: one inside another is a hole, two apart are both, by the same routine.
	const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
	close(filled([rect(0, 0, 10, 10), rect(4, 4, 6, 6)]), 96, 1e-12);
	close(filled([rect(0, 0, 10, 10), rect(20, 0, 22, 2)]), 104, 1e-12);
	close(filled([sg.circle(2), sg.circle(1)]), polygonCircle(2, sg.CIRCLE_SIDES) - polygonCircle(1, sg.CIRCLE_SIDES), 1e-9);
	// As a solid: an end each way of what is filled, and a wall each side of every edge, since it has no inside to tell an outside by.
	const mesh = sm.sceneMesh([{ form: 'outline', at: [0, 0, 0], points: bow, height: 2 }]);
	assert(mesh.raised[0].crossed === true && json(mesh.raised[0].levels) === '[2]');
	const up = [0, 0];
	const wall = [0, 0];
	for (let t = 0; t < mesh.index.length; t += 3) {
		const [a, b, c] = [0, 1, 2].map((k) => mesh.index[t + k]).map((i) => [mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]]);
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
		const size = Math.hypot(...n) / 2;
		if (Math.abs(n[2]) > 1e-9) up[n[2] > 0 ? 0 : 1] += size;
		else wall[n[0] + n[1] * 1e-3 > 0 ? 0 : 1] += size;
	}
	close(up[0], 8, 1e-5, 'the bow’s top'); close(up[1], 8, 1e-5, 'the bow’s underside');
	// Four edges, two of them 4 m and two the diagonal, 2 m high: each seen from both sides.
	const walls = (4 + 4 + 2 * Math.hypot(4, 4)) * 2;
	close(wall[0], walls, 1e-4, 'the bow’s walls one way'); close(wall[1], walls, 1e-4, 'the bow’s walls the other way');
	// A line with nothing inside it is no solid.
	assert(sm.raisedOf({ form: 'outline', at: [0, 0, 0], points: [[0, 0], [1, 1], [2, 2]], height: 1 }) === null);
});

test('a scene far from the origin is kept about its own middle, where single precision is ample', () => {
	// A national grid's coordinates: seven digits before the decimal point.
	const shapes = [
		{ id: 'a', form: 'box', at: [674000.25, 6580000.5, -500], size: [0.3, 0.2, 0.1] },
		{ id: 'b', form: 'cylinder', at: [674003.75, 6580002.5, -499.5], radius: 0.25, height: 1 },
	];
	const mesh = sm.sceneMesh(shapes);
	// From the box's west side at …000.10 to the drum's east at …004.00, and from …000.40 north to …002.75.
	close(mesh.origin[0], 674002.05, 1e-6); close(mesh.origin[1], 6580001.575, 1e-6);
	let most = 0;
	for (const v of mesh.pos) most = Math.max(most, Math.abs(v));
	assert(most < 3, `a corner ${most} m from the middle of a scene 4 m wide`);
	const box = surfaceOf(mesh, 0);
	assert(box.open === 0 && box.astray === 0);
	close(box.volume, 0.006, 0.006 * 2e-5, 'a box of six litres');
	close(surfaceOf(mesh, 1).volume, polygonCircle(0.25, sg.CIRCLE_SIDES), 2e-6);
	// A cut there is where it is said to be, in the scene's own metres.
	const cut = sm.cutMesh(mesh, 0, 674000.3);
	close(cut.areas[0], 0.02, 1e-9); assert(cut.areas[1] === 0);
});

test('a circle has as many sides as the scene can afford, and the most shapes a scene holds are meshed', () => {
	const round = (n) => Array.from({ length: n }, () => ({ form: 'cylinder' }));
	assert(sm.sidesFor(round(300)) === sg.CIRCLE_SIDES && sm.sidesFor(round(301)) === 48 && sm.sidesFor(round(1200)) === 48 && sm.sidesFor(round(1201)) === 32
		&& sm.sidesFor(round(3000)) === 32 && sm.sidesFor(round(3001)) === 24 && sm.sidesFor([]) === sg.CIRCLE_SIDES && sm.sidesFor(null) === sg.CIRCLE_SIDES);
	// Only what is round counts: a scene of boxes with one drum draws it at its best.
	assert(sm.sidesFor([...Array.from({ length: 4000 }, () => ({ form: 'box' })), { form: 'ring' }]) === sg.CIRCLE_SIDES);
	// A scene full of drums: each one's triangles and lines, and a number a corner that says whose it is.
	const many = Array.from({ length: sc.MAX_SHAPES }, (_, i) => ({
		id: `s${i + 1}`, form: 'cylinder', at: [(i % 100) * 3, Math.floor(i / 100) * 3, 0], radius: 1, height: 2,
	}));
	const mesh = sm.sceneMesh(many);
	assert(mesh.sides === 24 && mesh.index.length === sc.MAX_SHAPES * (2 * 24 + 2 * 22) * 3 && mesh.segIds.length === sc.MAX_SHAPES * 48);
	assert(mesh.ids[mesh.ids.length - 1] === sc.MAX_SHAPES - 1 && mesh.ids.length === mesh.pos.length / 3 && mesh.nor.length === mesh.ids.length * 4);
	// The card is told a shape by sixteen bits, one of them for nothing: a scene never holds more.
	assert(sc.MAX_SHAPES < 65535);
	const last = surfaceOf(mesh, sc.MAX_SHAPES - 1);
	assert(last.open === 0 && last.astray === 0 && last.triangles === 92);
	close(last.volume, polygonCircle(1, 24) * 2, 1e-4);
	// A mesh is asked its sides, where a view wants its own.
	assert(sm.sceneMesh(many.slice(0, 3), { sides: 12 }).sides === 12 && sm.sceneMesh(many.slice(0, 3)).sides === sg.CIRCLE_SIDES);
});

// --- cut ---------------------------------------------------------------------------------

test('a plane cuts each form in the face the flat views draw of it, and the larger face is drawn first', () => {
	const mesh = sm.sceneMesh(FORMS);
	const views = ['side', 'front', 'plan'];
	let faces = 0;
	// A level, a distance north through the pipe and the outline, east through the lying ring, and three more.
	for (const [axis, at] of [[2, 1], [1, 0.5], [0, 21], [1, 10.3], [0, 0.5], [1, 20], [2, 3.5], [0, 18.5]]) {
		const cut = sm.cutMesh(mesh, axis, at);
		assert(cut.axis === axis && cut.at === at && cut.areas.length === FORMS.length);
		FORMS.forEach((shape, s) => {
			const flat = sg.outlineOf(shape, views[axis], at);
			// The bow's flat outline is one ring that crosses itself: what is drawn of it is what is filled.
			const drawn = !flat ? 0 : shape.id === 'bow' && flat.rings.length === 1 && sg.crossingsOf(flat.rings[0]).length
				? sg.drawnArea(flat.rings[0]) : sg.areaOf(flat.rings);
			// The flat views cut a circle as the circle it is, and the solid as the polygon it is drawn as -- so
			// that a cut face meets its walls -- which is the same where the plane is across a standing one.
			const same = shape.form === 'box' || shape.form === 'outline' || (axis === 2 && (shape.axis ?? 'z') === 'z');
			close(cut.areas[s], drawn, same ? 1e-9 + drawn * 1e-9 : drawn * 5e-3, `${shape.id} cut across ${'xyz'[axis]} at ${at}`);
			assert((cut.areas[s] > 0) === (drawn > 0), `${shape.id} cut across ${'xyz'[axis]} at ${at}: one of the two pictures misses it`);
			if (drawn > 0) faces++;
		});
		// The triangles handed to the card are those faces: three corners each, on the plane, of the same area.
		const area = new Float64Array(FORMS.length);
		for (let t = 0; t < cut.ids.length; t += 3) {
			const [a, b, c] = [0, 1, 2].map((k) => [cut.pos[(t + k) * 3], cut.pos[(t + k) * 3 + 1], cut.pos[(t + k) * 3 + 2]]);
			assert(cut.ids[t] === cut.ids[t + 1] && cut.ids[t] === cut.ids[t + 2]);
			for (const p of [a, b, c]) {
				close(p[axis] + mesh.origin[axis], at, 1e-4, 'a corner of a cut face off its plane');
				// And where the shape is: within its box, every way.
				for (let k = 0; k < 3; k++) {
					assert(p[k] >= mesh.bounds[cut.ids[t] * 6 + k] - 1e-4 && p[k] <= mesh.bounds[cut.ids[t] * 6 + 3 + k] + 1e-4,
						`${FORMS[cut.ids[t]].id} cut across ${'xyz'[axis]} at ${at}: a corner of its face is outside it`);
				}
			}
			const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
			const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
			area[cut.ids[t]] += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
		}
		for (let s = 0; s < FORMS.length; s++) close(area[s], cut.areas[s], 1e-4 + cut.areas[s] * 1e-5, `${FORMS[s].id}: the face on the card`);
		// The larger first, so that the smaller is drawn over it.
		const order = [];
		for (let t = 0; t < cut.ids.length; t += 3) if (order[order.length - 1] !== cut.ids[t]) order.push(cut.ids[t]);
		assert(new Set(order).size === order.length, 'a shape’s face in two stretches');
		for (let i = 1; i < order.length; i++) assert(cut.areas[order[i - 1]] >= cut.areas[order[i]], `the faces are not the larger first: ${json(order)}`);
		// The lines round a face close: every point of them is an end of two, or of four where two loops touch.
		const ends = new Map();
		for (let i = 0; i < cut.segIds.length; i++) {
			for (const end of [cut.segA, cut.segB]) {
				const p = `${cut.segIds[i]}:${[0, 1, 2].map((k) => end[i * 3 + k].toFixed(3)).join()}`;
				ends.set(p, (ends.get(p) ?? 0) + 1);
			}
		}
		for (const [p, n] of ends) assert(n % 2 === 0, `a line round a cut face ends in the open at ${p}`);
		for (let i = 0; i < cut.segIds.length; i++) {
			for (const end of [cut.segA, cut.segB]) {
				for (let k = 0; k < 3; k++) {
					assert(end[i * 3 + k] >= mesh.bounds[cut.segIds[i] * 6 + k] - 1e-4 && end[i * 3 + k] <= mesh.bounds[cut.segIds[i] * 6 + 3 + k] + 1e-4,
						`${FORMS[cut.segIds[i]].id}: a line round its cut face is outside it`);
				}
			}
		}
	}
	assert(faces >= 14, `${faces} faces were compared`);
	// A plane that passes nothing cuts nothing; one along a shape's own face cuts that face.
	const beside = sm.cutMesh(mesh, 2, 50);
	assert(beside.ids.length === 0 && beside.segIds.length === 0 && beside.areas.every((a) => a === 0));
	close(sm.cutMesh(mesh, 2, 3).areas[0], 8, 1e-9, 'a box cut along its top');
	close(sm.cutMesh(mesh, 2, 0).areas[0], 8, 1e-9, 'a box cut along its underside');
	assert(sm.cutMesh(mesh, 2, 3.001).areas[0] === 0);
	// Barriers inside each other: the outer's face with the inner's over it.
	const nest = sm.sceneMesh([
		{ id: 'waste', form: 'box', at: [0, 0, 2], size: [2, 2, 2] },
		{ id: 'rock', form: 'box', at: [0, 0, 0], size: [10, 10, 6] },
		{ id: 'clay', form: 'cylinder', at: [0, 0, 1], radius: 3, height: 4 },
	]);
	const through = sm.cutMesh(nest, 1, 0);
	const drawn = [];
	for (let t = 0; t < through.ids.length; t += 3) if (drawn[drawn.length - 1] !== through.ids[t]) drawn.push(through.ids[t]);
	assert(json(drawn) === '[1,2,0]', json(drawn));
	assert(json([...through.areas]) === '[4,60,24]', json([...through.areas]));
});

// --- which of two faces in one plane ------------------------------------------------------

test('how deep a shape lies in the others: the smaller of two that run into each other is a level deeper', () => {
	const boxes = (list) => {
		const bounds = new Float32Array(list.length * 6);
		list.forEach((b, i) => bounds.set(b ?? [NaN, NaN, NaN, NaN, NaN, NaN], i * 6));
		return bounds;
	};
	const levels = (list) => [...sm.levelsOf(boxes(list), list.length)];
	const cube = (x, y, z, half) => [x - half, y - half, z - half, x + half, y + half, z + half];
	// Barriers inside each other, in any order of the list.
	assert(json(levels([cube(0, 0, 0, 8), cube(0, 0, 0, 4), cube(0, 0, 0, 2), cube(0, 0, 0, 1)])) === '[0,1,2,3]');
	assert(json(levels([cube(0, 0, 0, 2), cube(0, 0, 0, 8), cube(0, 0, 0, 1), cube(0, 0, 0, 4)])) === '[2,0,3,1]');
	// Layers on each other, and blocks side by side, only touch.
	assert(json(levels([[0, 0, 0, 10, 10, 1], [0, 0, 1, 10, 10, 2], [0, 0, 2, 10, 10, 3], [10, 0, 0, 20, 10, 3]])) === '[0,0,0,0]');
	// Apart from each other, however large and small.
	assert(json(levels([cube(0, 0, 0, 8), cube(100, 0, 0, 1), cube(0, 100, 0, 2)])) === '[0,0,0]');
	// A tunnel with two holes in its floor, a canister in one of them, and the fill over it: the canister is
	// two deep, and the lid flush with the top of its hole is still in it.
	const tunnel = [0, 0, 0, 40, 6, 6];
	const hole = (x) => [x, 1, -8, x + 2, 3, 0.5];
	const canister = [5.5, 1.5, -7, 6.5, 2.5, 0.5];
	assert(json(levels([tunnel, hole(5), hole(15), canister, [0, 0, 6, 40, 6, 9]])) === '[0,1,1,2,0]', json(levels([tunnel, hole(5), hole(15), canister, [0, 0, 6, 40, 6, 9]])));
	// Two as large as each other that overlap: the later of the list is drawn over the earlier.
	assert(json(levels([cube(0, 0, 0, 2), cube(1, 0, 0, 2)])) === '[0,1]');
	// What is no solid is in nothing and holds nothing.
	assert(json(levels([cube(0, 0, 0, 8), null, cube(0, 0, 0, 1)])) === '[0,0,1]' && json(levels([])) === '[]');
	// A level is seven bits on the card, the eighth saying a shape is marked: deeper than that is no deeper.
	assert(sm.LEVEL_MOST === 127 && MARKED === 128 && (sm.LEVEL_MOST & MARKED) === 0);
	const deep = levels(Array.from({ length: 200 }, (_, i) => cube(0, 0, 0, 400 - i)));
	assert(deep.every((level, i) => level === Math.min(i, sm.LEVEL_MOST)), json(deep.slice(120, 132)));
	// And one that runs into the deepest alone, as a step of a stair does into the step before it.
	const stair = levels(Array.from({ length: 132 }, (_, i) => [i, 0, 0, i + 1.5, 1000 - i, 1]));
	assert(stair.every((level, i) => level === Math.min(i, sm.LEVEL_MOST)), json(stair.slice(124, 132)));
	// A scene's own: its shapes' boxes, and the triangles of each level in one stretch, the shallowest first.
	const shapes = [
		{ id: 'tunnel', form: 'box', at: [20, 3, 0], size: [40, 6, 6] },
		{ id: 'hole', form: 'cylinder', at: [6, 3, -8], radius: 1, height: 8.5 },
		{ id: 'canister', form: 'cylinder', at: [6, 3, -7], radius: 0.5, height: 7.5 },
		{ id: 'fill', form: 'box', at: [20, 3, 6], size: [40, 6, 3] },
		{ id: 'other', form: 'cylinder', at: [16, 3, -8], radius: 1, height: 8.5 },
	];
	const mesh = sm.sceneMesh(shapes);
	assert(json([...mesh.levels]) === '[0,1,2,0,1]', json([...mesh.levels]));
	assert(json(mesh.runs.map((r) => r.level)) === '[0,1,2]' && mesh.runs[0].first === 0, json(mesh.runs));
	let next = 0;
	for (const span of mesh.runs) {
		assert(span.first === next && span.count > 0 && span.count % 3 === 0, json(span));
		for (let i = span.first; i < span.first + span.count; i++) {
			assert(mesh.levels[mesh.ids[mesh.index[i]]] === span.level, `a triangle of level ${mesh.levels[mesh.ids[mesh.index[i]]]} in the stretch of level ${span.level}`);
		}
		next += span.count;
	}
	assert(next === mesh.index.length, 'the stretches leave triangles out');
	// Deeper than the stretches there are, the shapes share the last.
	const nest = sm.sceneMesh(Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, form: 'box', at: [0, 0, i], size: [30 - 2 * i, 30 - 2 * i, 30 - 2 * i] })));
	assert(json([...nest.levels]) === '[0,1,2,3,4,5,6,7,8,9,10,11]' && nest.runs.length === sm.LEVEL_RUNS && nest.runs[sm.LEVEL_RUNS - 1].count === 4 * 36, json(nest.runs));
	// The bundled biosphere: the well in the soil, and the lake's water in its bed.
	const levelsOf = (file) => {
		const scene = sc.readScenes(example(file))[0];
		const m = sm.sceneMesh(scene.shapes);
		return Object.fromEntries(scene.shapes.map((s, i) => [s.name || s.id, m.levels[i]]));
	};
	const bio = levelsOf('biosphere.json');
	assert(Object.values(bio).some((l) => l === 1) && Object.values(bio).some((l) => l === 0), json(bio));
});

// --- where it is seen from --------------------------------------------------------------

test('the three flat views are three places a picture is seen from: the same scale, and every point where the flat view has it', () => {
	const shapes = [
		{ id: 'a', form: 'box', at: [10, 20, -5], size: [40, 10, 6] },
		{ id: 'b', form: 'cylinder', at: [-12, 31, 2], radius: 4, height: 9 },
		{ id: 'c', form: 'cylinder', at: [30, -8, 0], radius: 3, height: 20, axis: 'x' },
	];
	const mesh = sm.sceneMesh(shapes);
	const axis = { x: 0, y: 1, z: 2 };
	const from = { plan: [0, 90], front: [0, 0], side: [90, 0] };
	assert(json(Object.keys(from)) === json(Object.keys(sg.VIEWS)));
	for (const [view, [bearing, elevation]] of Object.entries(from)) {
		const v = sg.VIEWS[view];
		const basis = cam.basisOf(bearing, elevation);
		// Across the picture, up it and out of it are the view's own axes.
		const unit = (k, sign = 1) => [0, 1, 2].map((i) => (i === k ? sign : 0));
		for (const [got, want] of [[basis.right, unit(axis[v.across])], [basis.up, unit(axis[v.up])], [basis.toward, unit(axis[v.into], v.near)]]) {
			for (let k = 0; k < 3; k++) close(got[k], want[k], 1e-12, `${view}: its axes`);
		}
		const room = { head: 20, foot: 48 };
		const port = viewport(sg.frameOf(shapes, view), 800, 600, room);
		const camera = cam.cameraOf({ bearing, elevation }, mesh, 800, 600, room);
		close(camera.s, port.s, port.s * 1e-9, `${view}: its scale`);
		for (let i = 0; i < mesh.pos.length; i += 3 * 37) {
			const p = [mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2]];
			const [x, y] = camera.project(p);
			close(x, port.x(p[axis[v.across]] + mesh.origin[axis[v.across]]), 1e-6, `${view}: a point across`);
			close(y, port.y(p[axis[v.up]] + mesh.origin[axis[v.up]]), 1e-6, `${view}: a point up`);
		}
	}
	// Three directions square to each other and of one length, from anywhere; and a right hand of them.
	for (const [b, e] of [[0, 0], [30, 30], [137, -42], [271, 89], [45, 90], [200, -90]]) {
		const { right, up, toward } = cam.basisOf(b, e);
		const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
		for (const [p, q, want] of [[right, right, 1], [up, up, 1], [toward, toward, 1], [right, up, 0], [right, toward, 0], [up, toward, 0]]) {
			close(dot(p, q), want, 1e-12, `from ${b}, ${e}`);
		}
		const cross = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];
		for (let k = 0; k < 3; k++) close(cross[k], toward[k], 1e-12, 'a left hand');
	}
	// Up is up the picture from anywhere but straight above or below.
	assert(cam.basisOf(123, 10).up[2] > 0 && cam.basisOf(123, -80).up[2] > 0);
	// A place is brought within a turn, and between straight below and straight above; what is no number is the usual place.
	assert(json(cam.HOME) === '[30,30]');
	assert(json(cam.lookFrom(400, 120)) === '[40,90]' && json(cam.lookFrom(-90, -100)) === '[270,-90]' && json(cam.lookFrom(360, 0)) === '[0,0]'
		&& json(cam.lookFrom(-0, -0)) === '[0,0]' && json(cam.lookFrom(NaN, undefined)) === '[30,30]' && json(cam.lookFrom(-360, 45)) === '[0,45]');
});

test('the matrix a graphics card is given puts a point where the page says it is, and nothing of the scene out of its depth', () => {
	const mesh = sm.sceneMesh(FORMS);
	const w = 800;
	const h = 600;
	for (const look of [
		{ bearing: 37, elevation: 22, zoom: 1.7, pan: [3, -2] }, { bearing: 0, elevation: 90 }, { bearing: 200, elevation: -35, zoom: 0.4, pan: [-10, 6] },
	]) {
		const camera = cam.cameraOf(look, mesh, w, h, { head: 20, foot: 30 });
		const m = camera.matrix;
		assert(m instanceof Float32Array && m.length === 16);
		for (const p of [[1.5, -2.25, 3.75], [0, 0, 0], [-20, 9, -3], [mesh.half[0], mesh.half[1], mesh.half[2]]]) {
			// By columns, as a card multiplies: -1 to 1 across and up the picture, the nearest at -1.
			const card = [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
			const [x, y, depth] = camera.project(p);
			assert(card[3] === 1, 'a far point is drawn smaller: the picture is not a drawing');
			close(((card[0] + 1) * w) / 2, x, 2e-3, 'across'); close(((1 - card[1]) * h) / 2, y, 2e-3, 'down');
			close(-card[2] * mesh.radius * 1.05, depth, 1e-4, 'towards the viewer');
		}
		// Every corner of the scene is within the depth a card keeps, whatever it is seen from.
		for (let i = 0; i < mesh.pos.length; i += 3) {
			const z = m[2] * mesh.pos[i] + m[6] * mesh.pos[i + 1] + m[10] * mesh.pos[i + 2] + m[14];
			assert(z > -0.96 && z < 0.96, `a corner at the depth ${z}`);
		}
	}
	// The middle of the scene is the middle of the room the picture leaves it, and nearer is a larger depth.
	const camera = cam.cameraOf({ bearing: 0, elevation: 0 }, mesh, w, h, { head: 20, foot: 30, pad: 10 });
	assert(json(camera.project([0, 0, 0]).slice(0, 2)) === json([400, 20 + 10 + (600 - 50 - 20) / 2]));
	assert(camera.project([0, -5, 0])[2] > camera.project([0, 5, 0])[2], 'from the south, the south is the farther');
	assert(camera.ox === 400 && camera.w === w && camera.h === h && camera.bearing === 0 && camera.elevation === 0 && camera.zoom === 1 && json(camera.pan) === '[0,0]');
});

test('a scene is fitted whole from where the picture opened, and keeps that size while it is turned', () => {
	const mesh = sm.sceneMesh([{ id: 'slab', form: 'box', at: [0, 0, 0], size: [100, 40, 10] }]);
	const fit = (look, w = 800, h = 600, room) => cam.cameraOf(look, mesh, w, h, room);
	// From the south it is 100 m across and 10 up: the width decides, with twelve pixels clear each side.
	close(fit({ bearing: 0, elevation: 0 }).s, 776 / 100, 1e-12);
	// From above, 100 by 40; from the east, 40 by 10.
	close(fit({ bearing: 0, elevation: 90 }).s, 776 / 100, 1e-12);
	close(fit({ bearing: 90, elevation: 0 }).s, 776 / 40, 1e-9);
	// In a low picture the height decides, less what is kept clear above and below it.
	close(fit({ bearing: 0, elevation: 0 }, 800, 100, { head: 10, foot: 20 }).s, (100 - 30 - 24) / 10, 1e-12);
	// Seen aslant, the box about it is fitted: none of its corners is out of the picture.
	const aslant = fit({ bearing: 30, elevation: 30 });
	for (const sx of [-50, 50]) {
		for (const sy of [-20, 20]) {
			for (const sz of [-5, 5]) {
				const [x, y] = aslant.project([sx, sy, sz]);
				assert(x >= 12 - 1e-9 && x <= 788 + 1e-9 && y >= 12 - 1e-9 && y <= 588 + 1e-9, `a corner at ${x}, ${y}`);
			}
		}
	}
	// One of them touches the room's edge: it is fitted, not merely inside.
	const xs = [-50, 50].flatMap((sx) => [-20, 20].flatMap((sy) => [-5, 5].map((sz) => aslant.project([sx, sy, sz])[0])));
	close(Math.min(...xs), 12, 1e-9, 'the fitted box’s left side');
	// Turned from there the scale stays what it was fitted to, so the scene does not swell and shrink as it goes round.
	const opened = space.lookAt([30, 30]);
	assert(json(opened) === json({ bearing: 30, elevation: 30, zoom: 1, pan: [0, 0], fitted: [30, 30] }));
	const round = cam.turned(opened, -200, 50);
	assert(round.bearing === 110 && round.elevation === 50 && json(round.fitted) === '[30,30]');
	assert(fit(round).s === aslant.s && fit({ ...round, fitted: undefined }).s !== aslant.s);
	// A look with nothing said is the usual place, and a zoom out of range is held to the range.
	assert(json(space.lookAt(null)) === json(space.lookAt(cam.HOME)) && json(space.lookAt([400, 120]).fitted) === '[40,90]');
	assert(fit({ zoom: 1e9 }).zoom === cam.ZOOM_MOST && fit({ zoom: 1e-9 }).zoom === cam.ZOOM_LEAST && fit({ zoom: -1 }).zoom === 1 && fit({ zoom: NaN }).zoom === 1);
	// A scene of no size does not divide by nothing.
	const point = cam.cameraOf({}, { half: [0, 0, 0], radius: 0 }, 400, 300);
	assert(Number.isFinite(point.s) && point.matrix.every((v) => Number.isFinite(v)));
});

test('a drag turns the picture or moves it by as much as the pointer went, and the wheel keeps what is under the pointer there', () => {
	const mesh = sm.sceneMesh(FORMS);
	const room = { head: 0, foot: 40 };
	const look = { bearing: 37, elevation: 22, zoom: 1.7, pan: [3, -2], fitted: [30, 30] };
	const camera = cam.cameraOf(look, mesh, 800, 600, room);
	const p = [4, -7, 2];
	const [x0, y0] = camera.project(p);
	// Moved: every point of the scene goes as far as the pointer did, whatever the zoom.
	const moved = cam.cameraOf(cam.panned(look, camera, 100, -30), mesh, 800, 600, room);
	close(moved.project(p)[0], x0 + 100, 1e-9); close(moved.project(p)[1], y0 - 30, 1e-9);
	assert(json(space.draggedLook('move', look, camera, 100, -30)) === json(cam.panned(look, camera, 100, -30)));
	// Turned: four tenths of a degree a pixel; dragging right brings the scene's left side round to the front,
	// dragging down tips its top towards the viewer; over the top it stops at straight above.
	const turned = space.draggedLook('turn', look, camera, 50, 20);
	close(turned.bearing, 17, 1e-12); close(turned.elevation, 30, 1e-12);
	assert(turned.zoom === 1.7 && json(turned.pan) === '[3,-2]');
	assert(cam.turned(look, 0, 1000).elevation === 90 && cam.turned(look, 0, -1000).elevation === -90);
	close(cam.turned(look, 150, 0).bearing, 337, 1e-9);
	// What a press begins: the plain button turns, shift or the middle or the right one moves.
	assert(space.pressOf({ button: 0 }) === 'turn' && space.pressOf({ button: 0, shiftKey: true }) === 'move' && space.pressOf({ button: 1 }) === 'move'
		&& space.pressOf({ button: 2 }) === 'move');
	// Closer by a factor about a point: the point of the scene that was under it still is.
	const under = (c, x, y) => [(x - c.ox) / c.s + c.pan[0], (c.oy - y) / c.s + c.pan[1]];
	const before = under(camera, 250, 180);
	const nearer = cam.cameraOf(cam.zoomedAbout(look, camera, 250, 180, 1.9), mesh, 800, 600, room);
	close(nearer.zoom, 1.7 * 1.9, 1e-12); close(nearer.s, camera.s * 1.9, 1e-9);
	const after = under(nearer, 250, 180);
	close(after[0], before[0], 1e-9); close(after[1], before[1], 1e-9);
	// No closer than the closest, and what is under the pointer stays there even so.
	const closest = cam.cameraOf(cam.zoomedAbout(look, camera, 250, 180, 1e6), mesh, 800, 600, room);
	assert(closest.zoom === cam.ZOOM_MOST);
	close(under(closest, 250, 180)[0], before[0], 1e-9);
	// The wheel: away from the viewer brings it closer, by the same factor back again, about the pointer in the picture's box.
	const box = { left: 100, top: 50, width: 800, height: 600 };
	const wheel = (deltaY, at = [350, 230]) => space.wheeledLook(look, camera, { deltaY, deltaMode: 0, clientX: at[0], clientY: at[1] }, box);
	const up = wheel(-120);
	const down = wheel(120);
	assert(up.zoom > look.zoom && down.zoom < look.zoom);
	close(up.zoom * down.zoom, look.zoom ** 2, 1e-12);
	const wheeled = cam.cameraOf(up, mesh, 800, 600, room);
	close(under(wheeled, 250, 180)[0], before[0], 1e-9); close(under(wheeled, 250, 180)[1], before[1], 1e-9);
	// A pointer outside the box is taken as at its edge.
	assert(json(wheel(-120, [0, 0])) === json(wheel(-120, [100, 50])) && json(wheel(-120, [5000, 5000])) === json(wheel(-120, [900, 650])));
	// On a running app drawn at 200% the box and the pointer are in the window's pixels, twice as
	// many: the same turn over the same point of the picture makes the same look, by pixels, lines
	// or pages (a page the picture's own height), and the edge is the picture's edge.
	const twice = { left: 100, top: 50, width: 1600, height: 1200 };
	for (const [deltaY, deltaMode] of [[-120, 0], [-3, 1], [-1, 2], [2, 2]]) {
		const at = (x, y, b, z) => json(space.wheeledLook(look, camera, { deltaY, deltaMode, clientX: x, clientY: y }, b, z));
		assert(at(100 + 2 * 250, 50 + 2 * 180, twice, 2) === at(350, 230, box), `${deltaY} ${deltaMode}`);
		assert(at(5000, 5000, twice, 2) === at(900, 650, box) && at(0, 0, twice, 2) === at(100, 50, box), `${deltaY} ${deltaMode} at the edge`);
	}
	// A page of a picture shorter than the most a turn moves (240 pixels): its own height, not the window's.
	const short = { left: 100, top: 50, width: 200, height: 160 };
	const page = (b, z) => space.wheeledLook(look, camera, { deltaY: -1, deltaMode: 2, clientX: 100 + 50 * z, clientY: 50 + 40 * z }, b, z);
	const once = page(short, 1);
	close(once.zoom, look.zoom * Math.exp(160 * 0.0015), 1e-12);
	assert(json(page({ ...short, width: 400, height: 320 }, 2)) === json(once), 'a page is the window’s pixels on a page drawn larger');
});

test('a key turns the picture by a step, brings it closer or puts it back; two fingers bring it closer and move it', () => {
	const mesh = sm.sceneMesh(FORMS);
	const home = space.lookAt([30, 30]);
	const look = { bearing: 350, elevation: 80, zoom: 2, pan: [5, 1], fitted: [30, 30] };
	const camera = cam.cameraOf(look, mesh, 800, 600);
	const key = (k, more = {}) => space.keyedLook(look, camera, { key: k, ...more }, home);
	// Fifteen degrees an arrow: round the turn, and no further than straight above.
	assert(key('ArrowLeft').bearing === 5 && key('ArrowRight').bearing === 335 && key('ArrowUp').elevation === 90 && key('ArrowDown').elevation === 65);
	assert(key('ArrowLeft').zoom === 2 && json(key('ArrowLeft').pan) === '[5,1]');
	// Plus and minus, with or without shift, about the middle of the picture: what is there stays there.
	close(key('+').zoom, 2.5, 1e-12); close(key('=').zoom, 2.5, 1e-12); close(key('-').zoom, 1.6, 1e-12); close(key('_').zoom, 1.6, 1e-12);
	assert(json(key('+').pan.map((v) => Math.round(v * 1e9) / 1e9)) === '[5,1]');
	// Home, or nought, puts it back as it opened, and hands out a look of its own each time.
	assert(json(key('Home')) === json(home) && json(key('0')) === json(home) && key('Home') !== home && key('Home').pan !== home.pan && key('Home').fitted !== home.fitted);
	// A key that is not the picture's is left to the page, and so is one with Ctrl, Alt or the command key.
	assert(key('a') === null && key('Tab') === null && key('Enter') === null && key(' ') === null && key('Escape') === null);
	assert(key('ArrowLeft', { ctrlKey: true }) === null && key('+', { metaKey: true }) === null && key('Home', { altKey: true }) === null);
	// Two fingers: twice as far apart is twice as close, about the point between them.
	const from = [[300, 300], [500, 300]];
	const apart = space.pinchedLook(look, camera, from, [[200, 300], [600, 300]]);
	close(apart.zoom, 4, 1e-12);
	const under = (c, x, y) => [(x - c.ox) / c.s + c.pan[0], (c.oy - y) / c.s + c.pan[1]];
	const pinched = cam.cameraOf(apart, mesh, 800, 600);
	close(under(pinched, 400, 300)[0], under(camera, 400, 300)[0], 1e-9); close(under(pinched, 400, 300)[1], under(camera, 400, 300)[1], 1e-9);
	// And what was under each finger is under it still.
	close(under(pinched, 200, 300)[0], under(camera, 300, 300)[0], 1e-9); close(under(pinched, 600, 300)[0], under(camera, 500, 300)[0], 1e-9);
	// Moved together they move the picture: what was between them goes where they go.
	const carried = cam.cameraOf(space.pinchedLook(look, camera, from, [[340, 250], [540, 250]]), mesh, 800, 600);
	assert(carried.zoom === 2);
	close(under(carried, 440, 250)[0], under(camera, 400, 300)[0], 1e-9); close(under(carried, 440, 250)[1], under(camera, 400, 300)[1], 1e-9);
	// Both at once, and two fingers put down on one spot divide by nothing.
	const both = cam.cameraOf(space.pinchedLook(look, camera, from, [[250, 350], [650, 350]]), mesh, 800, 600);
	close(under(both, 250, 350)[0], under(camera, 300, 300)[0], 1e-9); close(under(both, 650, 350)[1], under(camera, 500, 300)[1], 1e-9);
	const same = space.pinchedLook(look, camera, [[300, 300], [300, 300]], [[300, 300], [301, 300]]);
	assert(Number.isFinite(same.zoom) && same.pan.every((v) => Number.isFinite(v)));
});

test('where a picture is seen from, in words: over it, and in the caption of one kept', () => {
	const text = (bearing, elevation) => space.lookText({ bearing, elevation });
	assert(text(0, 0) === 'from the south' && text(30, 30) === 'from the south-east, 30° up' && text(90, -20) === 'from the east, 20° down'
		&& text(180, 45) === 'from the north, 45° up' && text(270, 0.4) === 'from the west' && text(350, 10) === 'from the south, 10° up'
		&& text(135, 60) === 'from the north-east, 60° up' && text(225, 1) === 'from the north-west, 1° up' && text(315, 0) === 'from the south-west',
	json([text(0, 0), text(30, 30), text(90, -20), text(270, 0.4), text(350, 10)]));
	assert(text(77, 90) === 'from above' && text(77, 89.6) === 'from above' && text(12, -90) === 'from below' && text(12, 89.4) === 'from the south, 89° up');
	assert(space.lookText(null) === 'from the south-east, 30° up' && space.lookText({}) === 'from the south-east, 30° up');
	// A picture's caption: 3D, where from, and a cut by its place along the axis it is across.
	assert(SPACE === '3d' && SPACE === apps.SCENE_SPACE);
	const look = space.lookAt([30, 30]);
	assert(viewCaption(SPACE, null, { look }) === '3D from the south-east, 30° up', viewCaption(SPACE, null, { look }));
	assert(viewCaption(SPACE, 12, { axis: 'y', look }) === '3D from the south-east, 30° up, cut 12 m north'
		&& viewCaption(SPACE, -1500, { axis: 'x', look: space.lookAt([0, 90]) }) === '3D from above, cut −1.5 km east'
		&& viewCaption(SPACE, 2.5, { look }) === '3D from the south-east, 30° up, cut 2.5 m up'
		&& viewCaption(SPACE, NaN, { axis: 'y', look }) === '3D from the south-east, 30° up'
		&& viewCaption(SPACE, 0, { axis: 'z', look }) === '3D from the south-east, 30° up, cut 0 m up', viewCaption(SPACE, 0, { axis: 'z', look }));
	assert(viewCaption(SPACE) === '3D from the south-east, 30° up');
	// What a view says where it cannot draw one: in Node there is no card to ask.
	assert(space.spaceTrouble() === space.NO_SPACE && /WebGL 2/.test(space.NO_SPACE) && /comes back/.test(space.SPACE_AWAY));
	assert(space.SpacePicture.can() === false && space.SpacePicture.drawing() === false);
});

test('a cut opens towards whoever looks at the picture, and where it is seen along the plane it is the flat views’ own', () => {
	assert(json(cam.CUT_AXES) === '{"z":"plan","y":"front","x":"side"}' && apps.SCENE_CUTS === cam.CUT_AXES);
	for (const [across, view] of Object.entries(cam.CUT_AXES)) assert(sg.VIEWS[view].into === across, `${across} is not the axis into the ${view}`);
	const planes = (from) => ['x', 'y', 'z'].map((a) => cam.cutPlane(a, 5, from));
	// From the south-east and above: what is east, south and above is taken away.
	assert(json(planes(cam.HOME)) === json([{ axis: 0, at: 5, away: 1 }, { axis: 1, at: 5, away: -1 }, { axis: 2, at: 5, away: 1 }]), json(planes(cam.HOME)));
	assert(json(planes(undefined)) === json(planes(cam.HOME)) && json(planes(null)) === json(planes(cam.HOME)));
	// From the north-west and below: the other side of each.
	assert(json(planes([200, -10]).map((p) => p.away)) === '[-1,1,-1]');
	// From the south, level: east and up are along the picture, and their sides are the flat views' --
	// above a level, east of a distance east -- as a plan and a view from the east take them.
	assert(json(planes([0, 0]).map((p) => p.away)) === '[1,-1,1]');
	for (const [across, view] of Object.entries(cam.CUT_AXES)) {
		// Seen as the flat view is seen, the side taken away is the one towards the viewer: `near`.
		const from = { plan: [0, 90], front: [0, 0], side: [90, 0] }[view];
		assert(cam.cutPlane(across, 0, from).away === sg.VIEWS[view].near, `${view}: the cut opens away from the viewer`);
	}
	// Seen along a cut across north -- from the east, or from straight above -- what is south of it is taken away.
	assert(cam.cutPlane('y', 0, [90, 0]).away === -1 && cam.cutPlane('y', 0, [0, 90]).away === -1 && cam.cutPlane('x', 0, [0, 90]).away === 1);
	// What is no axis is a level.
	assert(cam.cutPlane('w', 1).axis === 2 && cam.cutPlane(undefined, 1).axis === 2);
	// The light is over the viewer's left shoulder wherever the scene is turned: the same on the picture.
	for (const [b, e] of [[0, 0], [30, 30], [211, -40], [90, 90]]) {
		const basis = cam.basisOf(b, e);
		const light = cam.lightOf(basis);
		const on = (d) => light[0] * d[0] + light[1] * d[1] + light[2] * d[2];
		close(Math.hypot(...light), 1, 1e-12);
		const len = Math.hypot(0.35, 0.55, 0.76);
		close(on(basis.right), -0.35 / len, 1e-12); close(on(basis.up), 0.55 / len, 1e-12); close(on(basis.toward), 0.76 / len, 1e-12);
		// A face square to it is drawn in full, and one turned away no darker than seven tenths.
		close(cam.shadeOf(light, light), cam.LIGHT_FULL, 1e-12);
		assert(cam.shadeOf(light.map((v) => -v), light) === cam.LIGHT_LEAST && cam.shadeOf(basis.toward, light) > cam.shadeOf(basis.right, light));
	}
	assert(cam.LIGHT_FULL === 1 && cam.LIGHT_LEAST === 0.7);
	// The mark at the foot: east, north and up as they point on the picture.
	const axes = cam.axesOf(cam.basisOf(0, 90));
	assert(json(axes.map((a) => a.map((v) => Math.round(v * 1e9) / 1e9 || 0))) === '[[1,0,0],[0,1,0],[0,0,1]]', json(axes));
	const fromEast = cam.axesOf(cam.basisOf(90, 0)).map((a) => a.map((v) => Math.round(v * 1e9) / 1e9 || 0));
	assert(json(fromEast) === '[[0,0,1],[1,0,0],[0,1,0]]', json(fromEast));
});

// --- what is seen where -----------------------------------------------------------------

/** A picture as the card hands one back: `rows` from the top down, a digit a pixel -- the shape's place in the list, or a dot for none. */
function seenOf(rows) {
	const h = rows.length;
	const w = rows[0].length;
	const data = new Uint8Array(w * h * 4);
	rows.forEach((row, y) => {
		for (let x = 0; x < w; x++) {
			const ch = row[x];
			if (ch === '.') continue;
			const k = parseInt(ch, 36) + 1;
			// The card's rows run from the foot up.
			const i = ((h - 1 - y) * w + x) * 4;
			data[i] = k & 255;
			data[i + 1] = k >> 8;
			data[i + 3] = 255;
		}
	});
	return seenIn(data, w, h);
}

test('which shape is where is read off a drawing of each in the colour that is its number', () => {
	const seen = seenOf([
		'..........',
		'.000......',
		'.0110..22.',
		'.0110..22.',
		'.000......',
	]);
	assert(seen.w === 10 && seen.h === 5);
	// A point of the picture, counted from its top left; and nothing outside it.
	assert(seen.at(1, 1) === 0 && seen.at(2.9, 2.2) === 1 && seen.at(8, 3) === 2 && seen.at(0, 0) === -1 && seen.at(5, 2) === -1);
	assert(seen.at(-1, 2) === -1 && seen.at(10, 2) === -1 && seen.at(2, 5) === -1 && seen.at(NaN, 1) === -1);
	// What each is seen in: its box, the sums of its pixels' places, and how many they are.
	const r = seen.regions(4);
	const part = (k) => [...r.slice(k * 7, k * 7 + 7)];
	// Of the first: three pixels in each of two rows and two in each of two more, from 1 to 4 both ways.
	assert(json(part(0)) === json([1, 1, 4, 4, 6 + 5 + 5 + 6, 3 + 4 + 6 + 12, 10]), json(part(0)));
	assert(json(part(1)) === json([2, 2, 3, 3, 10, 10, 4]) && json(part(2)) === json([7, 2, 8, 3, 30, 10, 4]), json(part(1)));
	// A shape that is hidden is seen nowhere.
	assert(part(3)[6] === 0 && part(3)[0] === Infinity);
	assert(seen.regions(0).length === 0 && seen.regions(1).length === 7);
	// A number over 255 is two bytes: the 300th shape.
	const data = new Uint8Array(4 * 4);
	data.set([301 & 255, 301 >> 8, 0, 255], 0);
	const far = seenIn(data, 2, 2);
	assert(far.at(0, 1) === 300 && far.at(0, 0) === -1 && far.regions(301)[300 * 7 + 6] === 1);
	// The parts a picture's words are placed from: a shape that is seen, its box a pixel past its last, and its middle.
	const shapes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'hidden' }];
	const parts = space.seenParts(seen, shapes);
	assert(json(parts.map((p) => p.shape.id)) === '["a","b","c"]');
	assert(json(parts[1].box) === '[2,2,4,4]' && json(parts[1].spot) === '[3,3]' && json(parts[2].box) === '[7,2,9,4]' && json(parts[2].spot) === '[8,3]', json(parts[1]));
	assert(parts[0].seen(1, 1) && !parts[0].seen(2, 2) && parts[1].seen(2, 2) && !parts[1].seen(8, 3));
	// The shader writes the number the same way round: low byte red, high byte green, one more than the place.
	const card = src('../src/ui/scene3d.js');
	assert(/int k = i \+ 1;\n\tvId = vec4\(float\(k & 255\), float\(\(k >> 8\) & 255\), 0\.0, 255\.0\) \/ 255\.0;/.test(card), 'the card writes a shape’s number another way than it is read');
});

test('a name goes where its shape is seen: about the middle of what shows of it, and nowhere on a shape that is hidden', () => {
	// A rock 200 by 120 with a vault in the middle of it that hides its middle, and a sliver at its edge.
	const rows = [];
	for (let y = 0; y < 120; y++) {
		let row = '';
		for (let x = 0; x < 200; x++) {
			if (x >= 60 && x < 140 && y >= 30 && y < 90) row += '1';
			else if (x >= 190 && y < 6) row += '2';
			else row += '0';
		}
		rows.push(row);
	}
	const seen = seenOf(rows);
	const shapes = [
		{ id: 'rock', name: 'Rock', series: [{ block: 'A' }] }, { id: 'vault', name: 'Vault', series: [{ block: 'B' }] },
		{ id: 'sliver', name: 'Sliver' }, { id: 'behind', name: 'Behind' },
	];
	const ctx = new SvgCanvas(200, 120);
	const words = (shape) => ({ name: shape.name, valued: !!shape.series });
	const places = placeWords(ctx, space.seenParts(seen, shapes), words, 'sans-serif');
	// The vault's words at its middle, with room for a number under its name.
	const vault = places.get('vault');
	assert(vault && vault.lines === 2, json(vault));
	close(vault.x, 100, 1e-9); close(vault.y, 60, 1e-9);
	// The rock's middle is the vault's: its words are in the band of it that shows.
	const rock = places.get('rock');
	assert(rock && seen.at(rock.x, rock.y) === 0, json(rock));
	assert(rock.y < 30 || rock.y >= 90 || rock.x < 60 || rock.x >= 140, 'the rock is named across the vault');
	// What is too small for its name has none, and what is not seen at all is not asked.
	assert(!places.has('sliver') && !places.has('behind'), json([...places.keys()]));
});

// --- the page ---------------------------------------------------------------------------

test('the picture is one drawing surface, its colours a look-up, and each level of shapes drawn a little before the one it lies in', () => {
	const card = src('../src/ui/scene3d.js');
	const spacePic = src('../src/ui/scenespace.js');
	const paint = src('../src/ui/scenepaint.js');
	const view = src('../src/ui/sceneview.js');
	const editor = src('../src/ui/sceneeditor.js');
	// One WebGL context for the page, on a canvas of its own, made when the first picture asks.
	const users = [card, spacePic, paint, view, editor].filter((text) => /getContext\('webgl/.test(text));
	assert(users.length === 1 && users[0] === card && (card.match(/getContext\('webgl2'/g) ?? []).length === 1, 'a second WebGL context');
	assert(/if \(typeof document === 'undefined'\) return shared;/.test(card), 'the renderer asks for a page where there is none');
	// It is copied onto the view's own canvas, and the words are painted over it by the flat pictures' routines.
	// The flat painter draws one picture of its own: a map under a plan.
	assert(/ctx\.drawImage\(got\.canvas, got\.x, got\.y, got\.w, got\.h, 0, 0, w, h\);/.test(spacePic)
		&& (paint.match(/drawImage/g) ?? []).length === 1
		&& /ctx\.drawImage\(map\.image, part\.sx, part\.sy, part\.sw, part\.sh, part\.dx, part\.dy, part\.dw, part\.dh\);/.test(paint));
	assert(/paintOver\(ctx, w, h, \{/.test(view) && /paintOver\(ctx, w, h, \{/.test(editor), 'a 3D picture’s words are painted by a routine of its own');
	// Every uniform a shader reads is one the program is asked the place of, and the other way round: one
	// that is not asked for is never set, and the card says nothing.
	const shader = (name) => new RegExp(`const ${name} = \`([\\s\\S]*?)\`;`).exec(card)?.[1] ?? '';
	const uniformsOf = (...names) => [...new Set(names.flatMap((n) => [...shader(n).matchAll(/uniform (?:(?:lowp|mediump|highp) )?\w+ (\w+);/g)].map((m) => m[1])))].sort();
	const asked = [...card.matchAll(/this\.program\((\w+), (\w+), \[([^\]]*)\],\s*\[([^\]]*)\]\)/g)].map((m) => ({
		vs: m[1], fs: m[2], attributes: m[3].split(',').map((s) => s.trim().replace(/'/g, '')), uniforms: m[4].split(',').map((s) => s.trim().replace(/'/g, '')).sort(),
	}));
	assert(asked.length === 2, `${asked.length} programs`);
	for (const p of asked) {
		assert(json(uniformsOf(p.vs, p.fs)) === json(p.uniforms), `${p.vs}: its uniforms are ${json(uniformsOf(p.vs, p.fs))}, and it asks for ${json(p.uniforms)}`);
		const ins = [...shader(p.vs).matchAll(/^in \w+ (\w+);/gm)].map((m) => m[1]);
		assert(json([...ins].sort()) === json([...p.attributes].sort()), `${p.vs}: its attributes are ${json(ins)}`);
		for (const u of p.uniforms) assert(new RegExp(`\\.at\\.${u}\\b`).test(card), `${u} is never set`);
	}
	// A shape's level and whether it is marked are the fourth byte of its colour: seven bits and one.
	assert(/looks\[i \* 4 \+ 3\] = this\.mesh\.levels\[i\] \+ \(marked\?\.has\(shapes\[i\]\.id\) \? MARKED : 0\);/.test(spacePic));
	assert(/const MARKED_BITS = MARKED - 1;/.test(card) && /& \$\{MARKED_BITS\}\) \* uStep;/.test(card) && /if \(uMarked && said < \$\{MARKED\}\)/.test(card));
	// Each level's stretch of triangles is drawn with its own set-back, a little less the deeper it lies.
	assert(/for \(const span of mesh\.runs\) \{\n\t\t\tgl\.polygonOffset\(1 - LEVEL_SLOPE \* span\.level, 1\);\n\t\t\tgl\.drawElements\(gl\.TRIANGLES, span\.count, gl\.UNSIGNED_INT, span\.first \* 4\);\n\t\t\}/.test(card),
		'the levels are drawn in one stretch');
	const slope = Number(/const LEVEL_SLOPE = ([\d.]+);/.exec(card)?.[1]);
	assert(slope > 0 && 1 - slope * (sm.LEVEL_RUNS - 1) > 0, 'the deepest stretch is set forward of the edges drawn along it');
	// A lost surface is said to be lost, and the pictures are drawn again when it is given back.
	assert(/canvas\.addEventListener\('webglcontextlost', \(ev\) => \{[\s\S]{0,120}?ev\.preventDefault\(\);/.test(card)
		&& /canvas\.addEventListener\('webglcontextrestored', \(\) => \{\s+this\.lost = false;\s+this\.start\(\);\s+for \(const again of \[\.\.\.this\.waiting\]\) again\(\);/.test(card));
	assert(/renderer\(\)\?\.waiting\.add\(this\.again\);/.test(view) && /renderer\(\)\?\.waiting\.delete\(this\.again\);/.test(view), 'a view is not drawn again after the card comes back');
});

test('the 3D picture of a part: turned by hand, the wheel the page’s until it is taken hold of, saved in dots, and set up in the designer', () => {
	const view = src('../src/ui/sceneview.js');
	const css = src('../css/app.css');
	const designer = src('../src/ui/appdesigner.js');
	const info = src('../src/ui/appinfo.js');
	const widgets = src('../src/ui/appwidgets.js');
	const editor = src('../src/ui/sceneeditor.js');
	// The wheel is the picture's only once it has the focus, or with Ctrl or the command key held.
	const wheeled = /\twheeled\(ev\) \{([\s\S]*?)\n\t\}/.exec(view)?.[1] ?? '';
	const guard = wheeled.indexOf('if (document.activeElement !== this.canvas && !ev.ctrlKey && !ev.metaKey) return;');
	assert(guard >= 0 && guard < wheeled.indexOf('ev.preventDefault();'), 'the wheel is taken from a page that is being scrolled');
	assert(/addEventListener\('wheel', \(ev\) => this\.wheeled\(ev\), \{ passive: false \}\)/.test(view));
	// A key the picture acts on is taken from the browser, and one it does not is left to it.
	const keyed = /\tkeyed\(ev\) \{([\s\S]*?)\n\t\}/.exec(view)?.[1] ?? '';
	assert(keyed.indexOf('if (!next) return;') >= 0 && keyed.indexOf('if (!next) return;') < keyed.indexOf('ev.preventDefault();'), 'a key is taken that the picture does not act on');
	// It is reached by the keys and says what it is; a flat picture is a picture and no more.
	assert(/if \(spatial\) this\.canvas\.tabIndex = 0;\n\t\telse this\.canvas\.removeAttribute\('tabindex'\);/.test(view)
		&& /this\.canvas\.setAttribute\('role', spatial \? 'application' : 'img'\);/.test(view));
	// Put back by a button of its own, which is not the Save button's class: under a picture in three dimensions,
	// and under a flat one once its cut has been moved.
	assert(/this\.back = el\('button', \{ type: 'button', className: 'ghost scene-home', hidden: true \}, 'Reset view'\);/.test(view)
		&& /this\.back\.hidden = !spatial && this\.state\.cut === undefined;/.test(view)
		&& /\.scene-home\[hidden\], \.scene-shapes\[hidden\] \{ display: none; \}/.test(css));
	// And beside it the button of the shapes, likewise only in three dimensions.
	assert(/this\.shapesButton\.hidden = !spatial;/.test(view) && /\.scene-save, \.scene-home, \.scene-shapes \{/.test(css));
	// Saved as it is drawn: no SVG of it, and no file of the sentence that says it cannot be drawn.
	assert(/filter\(\(\[kind\]\) => kind !== 'svg' \|\| !this\.spatial\(\)\)/.test(view)
		&& /if \(kind === 'svg'\) throw new Error\('A picture in three dimensions is saved as PNG or JPEG\.'\);/.test(view)
		&& /if \(!SpacePicture\.drawing\(\)\) throw new Error\(spaceTrouble\(\)\);/.test(view));
	assert(/paintNote\(ctx, w, h, spaceTrouble\(\), c\);/.test(view), 'why there is no picture is not said in its place');
	// The words and the arrows are left off while it is turned, and the shape under the pointer is asked of a picture that stands still.
	assert(/const still = !\(this\.gesture\?\.moved \|\| this\.moving\);\n\t\tif \(still\) \{\n\t\t\tconst placed = /.test(view)
		&& /if \(this\.moving \|\| !this\.space\?\.camera\) return;/.test(view));
	// The strip's line of words keeps its height, so that pointing at a shape does not resize the picture.
	const readout = /\.scene-readout \{([^}]*)\}/.exec(css)?.[1] ?? '';
	assert(/min-height: 16px;/.test(readout) && /line-height: 16px;/.test(readout), 'the readout line comes and goes with the pointer');
	for (const rule of ['.scene-canvas.is-space', '.scene-canvas.is-space:focus-visible', '.scene-home', '.scene-cut-axis']) {
		assert(css.includes(rule), `${rule} is not styled`);
	}
	assert(/\.scene-canvas\.is-space \{[^}]*touch-action: pan-y;/.test(css), 'a finger on the picture scrolls the page both ways, or neither');
	// The part hands the view where it opens from and what it is cut across.
	assert(/from: c\.from,/.test(widgets) && /cutAxis: c\.cut_axis,/.test(widgets));
	// The designer: 3D among the views, where it opens from in degrees, and what it is cut across; each explained by an (i).
	assert(/\[apps\.SCENE_SPACE, '3D'\]/.test(designer) && /info\('scene-view'\)/.test(designer) && /info\('scene-from'\)/.test(designer)
		&& /apps\.SCENE_CUTS\[c\.cut_axis\]/.test(designer));
	for (const topic of ['scene-view', 'scene-from', 'scene-cut']) assert(new RegExp(`case '${topic}': return \\{`).test(info), `no (i) for ${topic}`);
	// The scene's own tab of the designer has it too: a fourth view, where a click chooses and a drag turns.
	assert(/\[SPACE, '3D'\]/.test(editor) && /kind: 'look'/.test(editor) && /lookAt\(null\)/.test(editor));
	// The bundled scenes' parts are stored as they are read.
	for (const file of ['biosphere.json', 'landscape.json']) {
		const raw = JSON.parse(src(`../examples/${file}`));
		const parts = (raw.app?.pages ?? []).flatMap((p) => p.components ?? []).filter((c) => c.type === 'scene');
		assert(parts.length > 0, `${file} has no Scene part`);
		for (const c of parts) assert('from' in c && 'cut_axis' in c && apps.SCENE_VIEWS.includes(c.view), `${file}: ${json(c)}`);
	}
});

// --- shapes left out, and seen through -------------------------------------------------------------

test('a picture in three dimensions is told how much of each shape it draws by a byte a shape: left out in every pass, seen through after the solids', () => {
	const r = src('../src/ui/scene3d.js');
	// The faces: off the picture where nothing of the shape is drawn, and in a pass of the solid shapes or of those
	// seen through where it is not of the pass; blended by how much is seen of it in the pass of those seen through.
	assert(/vSeen = texelFetch\(uShown, ivec2\(i % \$\{LOOKS_WIDE\}, i \/ \$\{LOOKS_WIDE\}\), 0\)\.r;\n\tbool solid = vSeen > 254\.5 \/ 255\.0;\n\tif \(vSeen < 0\.5 \/ 255\.0 \|\| \(uPass == 1 && !solid\) \|\| \(uPass == 2 && solid\)\) gl_Position = \$\{OFF\};/.test(r),
		'the faces are not drawn by how much of them is seen');
	assert(/colour = vec4\(vLook\.rgb \* \(uShade\.x \+ \(uShade\.y - uShade\.x\) \* lit\), uPass == 2 \? vSeen : 1\.0\);/.test(r));
	// Of one precision in both shaders, or the program does not link -- and a browser with WebGL is told it has none.
	assert((r.match(/uniform highp int uPass;/g) ?? []).length === 2 && !/uniform (?:lowp |mediump )?int uPass;/.test(r), 'the pass is of two precisions');
	// The edges: of every shape drawn, solid or seen through.
	assert(/if \(texelFetch\(uShown, ivec2\(i % \$\{LOOKS_WIDE\}, i \/ \$\{LOOKS_WIDE\}\), 0\)\.r < 0\.5 \/ 255\.0\) p = \$\{OFF\};/.test(r));
	// Written before each drawing -- the picture and the one shapes are read off -- on a unit of its own.
	assert((r.match(/this\.setShown\(pic\.shown \?\? null, pic\.mesh\.count\);/g) ?? []).length === 2 && /gl\.uniform1i\(face\.at\.uShown, 2\);/.test(r)
		&& /gl\.uniform1i\(line\.at\.uShown, 2\);/.test(r) && /this\.shownData\.fill\(255\);/.test(r));
	// The solid ones first, then those seen through; read off, those seen through where no solid one was drawn.
	assert(/const \{ h, cut, plane \} = this\.solids\(pic, false, see\.length \? 1 : 0\);\n\t\tif \(see\.length\) this\.throughs\(pic, false, plane, see\);/.test(r));
	assert(/gl\.renderbufferStorage\(gl\.RENDERBUFFER, gl\.DEPTH24_STENCIL8, w, h\);/.test(r) && /gl\.DEPTH_STENCIL_ATTACHMENT/.test(r)
		&& /gl\.stencilOp\(gl\.KEEP, gl\.KEEP, gl\.REPLACE\);\n\t\t\tconst \{ plane \} = this\.solids\(pic, true, 1\);\n\t\t\tgl\.stencilFunc\(gl\.EQUAL, 0, 0xff\);/.test(r));
	// Each seen through on its own, the farthest first, its far side before its near one, blended over the solids' depth.
	const through = r.slice(r.indexOf('\tthroughs(pic, ids, plane, list) {'));
	assert(/\.sort\(\(p, q\) => depth\(p\) - depth\(q\)\)/.test(through) && /gl\.cullFace\(gl\.FRONT\);\n\t\t\t\tgl\.drawElements\(gl\.TRIANGLES, count, gl\.UNSIGNED_INT, first\);\n\t\t\t\}\n\t\t\tgl\.cullFace\(gl\.BACK\);/.test(through)
		&& /gl\.depthMask\(false\);/.test(through) && /gl\.uniform1i\(face\.at\.uPass, 2\);/.test(through));
	// The shapes seen through, off the bytes: neither nought nor all.
	assert(json(seenThrough(Uint8Array.from([255, 0, 128, 64, 255, 1]), 5)) === '[2,3]' && seenThrough(null, 3).length === 0);
	// The byte of a look: nought left out, all of it solid, and so much less for one seen through.
	assert(json([0, null, undefined, 25, 50, 75].map(space.seenByte)) === '[0,255,255,191,128,64]');
	// What the picture stands as says them, so what is seen where is read again when they change.
	const sp = src('../src/ui/scenespace.js');
	assert(/shown\[i\] = seenByte\(hidden\?\.has\(shapes\[i\]\.id\) \? 0 : through\?\.get\(shapes\[i\]\.id\) \?\? null\);/.test(sp) && /\+ `\|\$\{this\.seenSaid\}`;/.test(sp)
		&& /mesh: this\.mesh, camera, looks, shown, plane, ratio,/.test(sp));
	// Where each shape's triangles are, for drawing one on its own: its own corners, every triangle once.
	const mesh = sm.sceneMesh([{ id: 'a', form: 'box', at: [0, 0, 0], size: [10, 10, 10] }, { id: 'b', form: 'cylinder', at: [20, 0, 0], radius: 3, height: 5 },
		{ id: 'c', form: 'box', at: [2, 2, 1], size: [2, 2, 2] }]);
	let own = true;
	for (let k = 0; k < 3; k++) for (let i = mesh.spans[k * 2]; i < mesh.spans[k * 2] + mesh.spans[k * 2 + 1]; i++) if (mesh.ids[mesh.index[i]] !== k) own = false;
	assert(own && mesh.spans[1] + mesh.spans[3] + mesh.spans[5] === mesh.index.length && mesh.spans[5] > 0, json([...mesh.spans]));
	// What a drawing without a shape says of it: nothing, so no part of it -- no words, no arrows.
	const shapes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
	const data = new Uint8Array(4 * 4 * 4);
	for (let px = 0; px < 16; px++) data[px * 4] = px < 8 ? 1 : 3;
	const parts = space.seenParts(seenIn(data, 4, 4), shapes);
	assert(json(parts.map((p) => p.shape.id)) === '["a","c"]' && parts.seenAt(1, 1) === 'c' && parts.seenAt(1, 3) === 'a', json(parts.map((p) => p.box)));
});

test('the menu of a scene’s shapes: the ways each can be drawn, by group where there are many, a group drawn so at once; and the menu of one shape', () => {
	const shape = (name, id) => ({ id, name });
	const few = [shape('Rock', 'r'), shape('Vault', 'v'), shape('Waste', 'w')];
	let looks = new Map([['w', 0]]);
	const sets = [];
	const hooks = (shapes) => ({ shapes, labelOf: pictureLabel, looks: () => looks, set: (m) => { sets.push([...m]); looks = new Map(m); } });
	// How they are drawn after a change: in the scene's order, only of its shapes, the solid ones not said.
	assert(json([...looksAfter(few, new Map([['w', 0], ['gone', 50]]), [few[0]], 25)]) === '[["r",25],["w",0]]'
		&& json([...looksAfter(few, new Map([['w', 0]]), [few[2]], null)]) === '[]');
	assert(looksText(few, new Map([['r', 50], ['v', 0], ['w', 0], ['gone', 0]])) === '2 hidden, 1 see-through' && looksText(few, new Map()) === '');
	// As a part says them, and back: the hidden a list, those seen through a map, or nothing.
	const both = partLooks(['v'], { r: 75, v: 25 });
	assert(json([...both]) === '[["r",75],["v",0]]' && json(looksOfPart(both)) === '{"hidden":["v"],"see_through":{"r":75}}'
		&& json(looksOfPart(new Map())) === '{"hidden":[],"see_through":null}');
	// A scene of a few: every shape, ticked where it is drawn, each opening the ways it can be.
	const menu = shapesMenu(hooks(few));
	assert(json(menu.map((i) => i.label ?? (i.separator ? '-' : ''))) === '["Show every shape","-","Rock","Vault","Waste"]', json(menu));
	assert(menu[2].checked() && !menu[4].checked());
	const rock = menu[2].items;
	assert(json(rock.map((i) => i.label)) === json(['Solid', 'See-through 25 %', 'See-through 50 %', 'See-through 75 %', 'Hidden'])
		&& rock[0].checked() && !rock[2].checked() && rock.every((i) => i.keepOpen), json(rock.map((i) => i.label)));
	rock[2].onPick();
	assert(json(sets.at(-1)) === '[["r",50],["w",0]]' && rock[2].checked() && !rock[0].checked() && menu[2].checked());
	rock[4].onPick();
	assert(json(sets.at(-1)) === '[["r",0],["w",0]]' && !menu[2].checked());
	menu[0].onPick();
	assert(json(sets.at(-1)) === '[]');
	// A scene of many: by group, a row of shapes made together one, with the ways for all of it, then its shapes.
	const many = [
		...Array.from({ length: 13 }, (_, i) => shape(`Gravel E ${String(i + 1).padStart(2, '0')}`, `g${i}`)),
		shape('Rock', 'rock'),
		...Array.from({ length: 13 }, (_, i) => shape(`Waste${i + 1}`, `w${i}`)),
	];
	assert(many.length > LISTED_ALONE);
	looks = new Map();
	const big = shapesMenu(hooks(many));
	assert(json(big.map((i) => i.label ?? '-')) === '["Show every shape","-","Gravel E (13)","Rock","Waste (13)"]', json(big.map((i) => i.label)));
	const gravel = big[2].items;
	assert(gravel[0].heading === 'All 13' && json(gravel.slice(1, 6).map((i) => i.label)) === json(['Solid', 'See-through 25 %', 'See-through 50 %', 'See-through 75 %', 'Hidden'])
		&& gravel[6].separator && gravel.length === 20 && gravel[7].label === 'Gravel E 01' && gravel[7].items.length === 5);
	gravel[3].onPick();
	assert(sets.at(-1).length === 13 && sets.at(-1).every(([id, look]) => id.startsWith('g') && look === 50) && gravel[3].checked() && !gravel[1].checked());
	gravel[7].items[4].onPick();
	assert(sets.at(-1)[0][1] === 0 && !gravel[3].checked() && !gravel[1].checked(), json(sets.at(-1).slice(0, 2)));
	gravel[1].onPick();
	assert(json(sets.at(-1)) === '[]' && gravel[1].checked());
	// The menu of one shape: hide it or see through it, its group likewise, all but it or its group; and every shape solid.
	looks = new Map([['rock', 0], ['g4', 25]]);
	const one = shapeMenu({ shape: many[4], ...hooks(many) });
	assert(json(one.map((i) => i.label ?? '-')) === json(['Hide Gravel E 05', 'See through Gravel E 05', 'Draw Gravel E 05 solid', 'Hide every Gravel E (13)',
		'See through every Gravel E (13)', 'Hide all but Gravel E 05', 'Hide all but the Gravel E (13)', '-', 'Show every shape']), json(one.map((i) => i.label)));
	assert(json(one[1].items.map((i) => [i.label, i.checked])) === '[["25 %",true],["50 %",false],["75 %",false]]' && one[8].hint === '1 hidden, 1 see-through');
	one[0].onPick();
	assert(json(sets.at(-1)) === '[["g4",0],["rock",0]]');
	one[1].items[2].onPick();
	assert(json(sets.at(-1)) === '[["g4",75],["rock",0]]');
	one[2].onPick();
	assert(json(sets.at(-1)) === '[["rock",0]]');
	one[4].items[1].onPick();
	assert(sets.at(-1).filter(([, look]) => look === 50).length === 13);
	// All but it: everything else left out, and it as it was drawn, seen through.
	one[5].onPick();
	assert(sets.at(-1).length === many.length && json(sets.at(-1).find(([id]) => id === 'g4')) === '["g4",25]' && sets.at(-1).filter(([, look]) => look === 0).length === many.length - 1);
	one[6].onPick();
	assert(sets.at(-1).filter(([, look]) => look === 0).length === many.length - 13);
	// Of no shape, all solid: drawing every shape solid again, which there is nothing to do.
	looks = new Map();
	const none = shapeMenu({ shape: null, ...hooks(many) });
	assert(none.length === 1 && none[0].disabled && none[0].hint === 'all are solid');
	// A shape on its own, called nothing: by its id; and one drawn solid has no Draw solid.
	const lone = shapeMenu({ shape: { id: 's9' }, ...hooks([{ id: 's9' }, { id: 's8' }]) });
	assert(lone[0].label === 'Hide s9' && !lone.some((i) => i.label?.startsWith('Draw')));
});

test('a Scene part in three dimensions opens drawing its shapes as it says; the viewer’s choice stands until the part’s changes or the view is reset', () => {
	const shapes = [{ id: 's1', name: 'Rock' }, { id: 's2', name: 'Vault' }, { id: 's3', name: 'Waste' }];
	const view = Object.create(SceneView.prototype);
	Object.assign(view, {
		state: {}, cfg: { view: SPACE, shapes, hidden: ['s1', 'gone'], through: { s2: 50 }, from: null }, shapesButton: { textContent: '' },
		places: null, arrowPlaces: null, printPlaces: null, printWords: null,
		// The strip's cut, which Reset view sets back too.
		cutBox: { dataset: { choices: '|z|y|x' }, value: '', disabled: false },
		cutRange: { hidden: true, disabled: false, value: '0', setAttribute() {}, removeAttribute() {} },
		cutText: { hidden: true, textContent: '' }, back: { hidden: true },
	});
	view.say = () => {};
	view.draw = () => {};
	assert(json([...view.hiddenNow()]) === '["s1","gone"]' && json([...view.throughNow()]) === '[["s2",50]]');
	view.syncShapes();
	// An id the scene does not have is not counted.
	assert(view.shapesButton.textContent === 'Shapes · 1 hidden, 1 see-through', view.shapesButton.textContent);
	view.setLooks(new Map([['s3', 75]]));
	assert(view.hiddenNow().size === 0 && json([...view.throughNow()]) === '[["s3",75]]' && view.shapesButton.textContent === 'Shapes · 1 see-through');
	view.setLooks(new Map());
	assert(view.hiddenNow().size === 0 && view.throughNow().size === 0 && view.shapesButton.textContent === 'Shapes');
	// Reset view: as it opened, the part's again.
	view.setLooks(new Map([['s3', 0]]));
	view.home();
	assert(view.state.looks === null && json([...view.hiddenNow()]) === '["s1","gone"]' && view.shapesButton.textContent === 'Shapes · 1 hidden, 1 see-through');
	// The part's own are followed where they change, as where it is seen from is; and handed to the picture.
	const code = src('../src/ui/sceneview.js');
	assert(/const looks = JSON\.stringify\(\[cfg\.hidden \?\? \[\], cfg\.through \?\? null\]\);\s+if \(this\.state\.looksOf !== looks\) \{\s+this\.state\.looks = null;\s+this\.state\.looksOf = looks;/.test(code));
	assert(/hidden: this\.hiddenNow\(\), through: this\.throughNow\(\), ratio, \.\.\.room,/.test(code));
	// A right-click not dragged opens the menu of the shape there; the button the menu of them all.
	assert(/\} else if \(g\.button === 2\) this\.shapeMenuAt\(ev\);/.test(code) && /items: shapesMenu\(this\.shapesHooks\(\)\)/.test(code));
	// The designer's row, for a picture in three dimensions, on the part's own.
	const designer = src('../src/ui/appdesigner.js');
	assert(/out\.push\(row\('Shapes', pick, info\('scene-shapes'\)\)\);/.test(designer)
		&& /looks: \(\) => partLooks\(now\(c\)\.hidden, now\(c\)\.see_through\),\s+set: \(looks\) => patch\(c, looksOfPart\(looks\), 'draw the shapes of a scene'\),/.test(designer));
	// And the part's settings reach its view.
	assert(/hidden: c\.hidden \?\? \[\],\s+through: c\.see_through \?\? null,/.test(src('../src/ui/appwidgets.js')), 'the part’s shapes do not reach its view');
});

test('a Scene part’s cut is the viewer’s to move: from where the part cuts it, whole or across a level, north or east, until the part’s changes or the view is reset', () => {
	// A block from 10 m down to 20 m up, 20 m south to 20 m north, 10 m west to 10 m east.
	const shapes = [{ id: 'b', name: 'Block', form: 'box', at: [0, 0, -10], size: [20, 40, 30] }];
	const strip = (choices) => ({
		cutBox: { dataset: { choices }, value: '', disabled: false },
		cutRange: { hidden: true, disabled: false, value: '0', said: {}, setAttribute(k, v) { this.said[k] = v; }, removeAttribute(k) { delete this.said[k]; } },
		cutText: { hidden: true, textContent: '' }, back: { hidden: true }, shapesButton: { textContent: '' },
		places: null, arrowPlaces: null, printPlaces: null, printWords: null,
	});
	const view = Object.create(SceneView.prototype);
	Object.assign(view, { state: {}, cfg: { view: SPACE, shapes, cut: 5, cutAxis: 'z', from: null } }, strip('|z|y|x'));
	view.say = () => {};
	view.draw = () => {};
	// It opens where the part cuts it: 5 m up, half way along the slider from 10 m down to 20 m up. The place is said
	// beside the slider on its own, the list saying across what, and by the slider whole to whoever hears it.
	view.syncCut();
	assert(view.cutNow() === 5 && view.cutAxisNow() === 'z' && view.cutBox.value === 'z' && view.cutRange.value === '500'
		&& !view.cutRange.hidden && !view.cutRange.disabled && view.cutText.textContent === '5 m' && view.cutRange.said['aria-valuetext'] === '5 m up'
		&& view.plane() !== null, json([view.cutBox, view.cutRange, view.cutText]));
	// Moved by the viewer: cut north, through the middle, the slider half way; and the caption says it.
	view.setCut(0, 'y');
	assert(view.state.cut === 0 && view.state.cutAxis === 'y' && view.cutBox.value === 'y' && view.cutRange.value === '500'
		&& view.cutText.textContent === '0 m' && view.cutRange.said['aria-valuetext'] === '0 m north', json([view.state, view.cutBox, view.cutRange]));
	view.setCut(15, 'y');
	assert(view.cutRange.value === '875' && view.cutText.textContent === '15 m', view.cutRange.value);
	// Seen whole: no plane; the slider stays, idle, and the place blank, so the strip does not move.
	view.setCut(null);
	assert(view.cutNow() === null && view.cutBox.value === '' && !view.cutRange.hidden && view.cutRange.disabled && !view.cutText.hidden
		&& view.cutText.textContent === '' && view.cutRange.said['aria-valuetext'] === undefined && view.plane() === null, json([view.cutRange, view.cutText]));
	// Reset view: the part's cut again; and Reset view stays for a picture in three dimensions.
	view.home();
	assert(view.state.cut === undefined && view.state.cutAxis === undefined && view.cutNow() === 5 && view.cutAxisNow() === 'z'
		&& view.cutBox.value === 'z' && !view.cutRange.disabled && view.cutText.textContent === '5 m' && !view.back.hidden);

	// A flat view is cut its own way only -- the view from the south north -- and has Reset view once its cut has been moved.
	const flat = Object.create(SceneView.prototype);
	Object.assign(flat, { state: {}, cfg: { view: 'front', shapes, cut: null }, items: [] }, strip('|y'));
	flat.say = () => {};
	flat.draw = () => {};
	// Opening whole, it has no slider until it is cut; and once cut, the slider stays when it is whole again.
	flat.syncCut();
	assert(flat.cutAxisNow() === 'y' && flat.cutBox.value === '' && flat.back.hidden && json(flat.cutReach()) === '[-20,20]'
		&& flat.cutRange.hidden && flat.cutText.hidden, json([flat.cutRange, flat.cutText]));
	flat.setCut(10);
	assert(flat.state.cut === 10 && flat.itemsCut === 10 && flat.items.length === 1 && flat.cutBox.value === 'y' && flat.cutText.textContent === '10 m'
		&& flat.cutRange.said['aria-valuetext'] === '10 m north' && !flat.cutRange.hidden && !flat.back.hidden, json([flat.state, flat.items.length, flat.back]));
	flat.setCut(30);
	assert(flat.items.length === 0, 'a cut past the scene meets something');
	flat.home();
	assert(flat.state.cut === undefined && flat.cutNow() === null && flat.itemsCut === null && flat.back.hidden && flat.cutBox.value === ''
		&& !flat.cutRange.hidden && flat.cutRange.disabled && flat.cutText.textContent === '', json([flat.cutRange, flat.cutText]));

	// The part's cut, or its view, changing brings its own back; and everything cut reads the cut in force.
	const code = src('../src/ui/sceneview.js');
	assert(/const cutOf = JSON\.stringify\(\[cfg\.view, cfg\.cut \?\? null, cfg\.cutAxis \?\? null\]\);\s+if \(this\.state\.cutOf !== cutOf\) \{\s+delete this\.state\.cut;\s+delete this\.state\.cutAxis;\s+delete this\.state\.cutShown;/.test(code),
		'the part’s cut changing does not bring its own back');
	assert(/pictureOf\(cfg\.shapes, cfg\.view, this\.cutNow\(\)\)/.test(code) && /return cutPlane\(this\.cutAxisNow\(\), cut, this\.cfg\.from\);/.test(code)
		&& /viewCaption\(cfg\.view, this\.cutNow\(\), \{ axis: this\.cutAxisNow\(\), look: state\.look \}\)/.test(code)
		&& /`\$\{this\.cutNow\(\)\}\|\$\{this\.cutAxisNow\(\)\}` !== cutWas/.test(code), 'something cut reads the part’s cut, not the cut in force');
	// It sits beside Shapes in the strip; and a cut its slider asked for is not drawn once the view is gone.
	assert(/this\.scaleBox, this\.cutGroup, this\.shapesButton, this\.back,/.test(code), 'the strip has no Cut');
	assert(/destroy\(\) \{[^}]*if \(this\.cutFrame\) cancelAnimationFrame\(this\.cutFrame\);/.test(code), 'a cut asked for is drawn after the view is gone');
});
