/**
 * Scenes of an assessment's size: hundreds of shapes, sections through
 * things much wider than they are high, vaults of hundreds of compartments.
 * Where shapes are looked for (../src/ui/scenepaint.js `shapeAt`, filed by
 * place) and arrows placed by asking once what is seen at a point
 * (../src/ui/scenearrows.js); arrows as large as the shapes make room for,
 * left out where they cannot be carried, and the largest so many; heights
 * drawn longer (../src/domain/scenegeom.js, ../src/domain/scenecamera.js); a
 * sub-system as one shape (../src/domain/appinputs.js `matchShapeSeries`,
 * ../src/sim/sceneflows.js), followed through a rename; where a picture opens;
 * and a difference said as a share.
 *
 *   node test/run.js "large scenes:"
 */

import { readFileSync } from 'node:fs';
import * as sg from '../src/domain/scenegeom.js';
import * as sc from '../src/domain/scenes.js';
import * as sv from '../src/domain/scenevalues.js';
import * as ai from '../src/domain/appinputs.js';
import * as ed from '../src/domain/edit.js';
import * as H from '../src/ui/holdings.js';
import { cameraOf } from '../src/domain/scenecamera.js';
import { sceneMesh } from '../src/domain/scenemesh.js';
import { viewport, seenOnPicture, shapeAt, footOf, placeLabels, paintScene, MAX_BESIDE } from '../src/ui/scenepaint.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';
import {
	placeRoutes, arrowFit, largestRoutes, arrowsAt, keptClear, arrowOutline, arrowLine, shortLength, headOf,
	chooseRoutes, routeSize, arrowTally, ARROW_THICK, ARROW_FLOOR, FULL_SHAPE, LEAST_FIT, LEAST_SHAPE,
} from '../src/ui/scenearrows.js';
import { SceneView, pictureLabel } from '../src/ui/sceneview.js';
import { run } from '../src/sim/runner.js';
import { sceneFlows } from '../src/sim/sceneflows.js';
import { appTopic } from '../src/ui/appinfo.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`large scenes: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** A seeded random number in [0, 1), so a failure can be run again. */
function random(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6D2B79F5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Caissons in a row, each a waste box inside walls cut in five along each side, and gravel: a scene of hundreds of shapes. */
function caissons(count = 6) {
	const shapes = [];
	const routes = [];
	let n = 0;
	const box = (x, y, z, dx, dy, dz) => {
		const s = { id: `s${n++}`, form: 'box', at: [x + dx / 2, y + dy / 2, z], size: [dx, dy, dz], series: [{ block: `B${n}` }] };
		shapes.push(s);
		return s;
	};
	for (let c = 0; c < count; c++) {
		const x0 = c * 18;
		const waste = box(x0 + 0.5, 0.5, 0.5, 15, 15, 7);
		for (let k = 0; k < 5; k++) {
			for (const wall of [box(x0, k * 3.2, 0.5, 0.5, 3.2, 7), box(x0 + 15.5, k * 3.2, 0.5, 0.5, 3.2, 7),
				box(x0 + k * 3.2, 15.5, 0.5, 3.2, 0.5, 7), box(x0 + k * 3.2, 0, 0.5, 3.2, 0.5, 7)]) {
				routes.push({ key: `${waste.id}>${wall.id}`, a: waste.id, b: wall.id }, { key: `${wall.id}>`, a: wall.id, b: null });
			}
		}
		for (let k = 0; k < 8; k++) box(x0 - 1, -1 + k * 2.2, -1, 1, 2.2, 10);
	}
	return { shapes, routes };
}

// --- where shapes are looked for -----------------------------------------------------------------

test('shapes looked for by place: the shape at a point is the one a look at every shape, last drawn first, finds -- inside, outside and on every edge', () => {
	const rnd = random(7);
	const shapes = [];
	for (let i = 0; i < 300; i++) {
		const form = i % 5 === 0 ? 'cylinder' : (i % 7 === 0 ? 'ring' : 'box');
		const at = [rnd() * 200, rnd() * 120, 0];
		if (form === 'box') shapes.push({ id: `b${i}`, form, at, size: [1 + rnd() * 30, 1 + rnd() * 20, 1] });
		else if (form === 'cylinder') shapes.push({ id: `c${i}`, form, at, radius: 1 + rnd() * 12, height: 1 });
		else shapes.push({ id: `r${i}`, form, at, radius: 4 + rnd() * 10, inner: 2, height: 1 });
	}
	const items = sg.pictureOf(shapes, 'plan');
	// A look at each shape, the last first: what a picture of fewer shapes than are filed does.
	const plain = (X, Y) => {
		for (let i = items.length - 1; i >= 0; i--) if (shapeAt([items[i]], X, Y)) return items[i];
		return null;
	};
	let n = 0;
	for (let k = 0; k < 20000; k++) {
		const X = -10 + rnd() * 240;
		const Y = -10 + rnd() * 160;
		if (shapeAt(items, X, Y) !== plain(X, Y)) throw new Error(`another shape at ${X}, ${Y}`);
		n++;
	}
	for (const it of items) {
		for (const [X, Y] of [[it.box[0], it.box[1]], [it.box[2], it.box[3]], [it.box[0], it.box[3]], [(it.box[0] + it.box[2]) / 2, it.box[1]]]) {
			if (shapeAt(items, X, Y) !== plain(X, Y)) throw new Error(`another shape on an edge at ${X}, ${Y}`);
			n++;
		}
	}
	assert(n > 21000);
	// Filed once for a picture, and kept with its items: a picture made again is filed again.
	assert(src('../src/ui/scenepaint.js').includes('const FILED = new WeakMap();'));
	// All in one place, and nothing anywhere: still the same answers.
	const one = sg.pictureOf(Array.from({ length: 60 }, (_, i) => ({ id: `x${i}`, form: 'box', at: [0, 0, 0], size: [2, 2, 1] })), 'plan');
	assert(shapeAt(one, 0, 0) === one[one.length - 1] && shapeAt(one, 5, 5) === null && shapeAt([], 0, 0) === null);
});

test('arrows are placed by asking the picture once what is seen at a point, to the places asking every shape gives', () => {
	const { shapes, routes } = caissons(5);
	const items = sg.pictureOf(shapes, 'plan', 3);
	const port = viewport(sg.frameOf(shapes, 'plan'), 700, 360, { foot: 40 });
	const parts = seenOnPicture(items, port);
	const byId = new Map(parts.map((p) => [p.shape.id, p]));
	const how = { centre: [350, 160], bounds: [0, 0, 700, 320], mode: 'net' };
	const once = placeRoutes(routes, byId, { ...how, seenAt: parts.seenAt });
	const each = placeRoutes(routes, byId, how);
	assert(json([...once]) === json([...each]), 'the places differ');
	assert([...once.values()].filter(Boolean).length > routes.length * 0.8, `${[...once.values()].filter(Boolean).length} of ${routes.length} placed`);
	// What the picture says is seen at a point: the shape on top, by its id; nothing off the shapes.
	const waste = parts.find((p) => p.shape.id === 's0');
	assert(parts.seenAt(...waste.spot) === 's0' && parts.seenAt(-50, -50) === null);
	// And the same of a picture in three dimensions, read off what it shows at each pixel.
	assert(/list\.seenAt = \(x, y\) => \{\n\t\tconst i = seen\.at\(x, y\);/.test(src('../src/ui/scenespace.js')), 'a picture in three dimensions is asked of every shape');
});

// --- as large as the shapes make room for --------------------------------------------------------

test('arrows are as large as the shapes they join make room for, every one alike, and left out where the shapes cannot carry one', () => {
	const part = (size) => ({ box: [0, 0, size, size] });
	const routes = [{ a: 'a', b: 'b' }, { a: 'b', b: 'c' }, { a: 'c', b: null }];
	const parts = (sizes) => new Map(Object.entries(sizes).map(([id, s]) => [id, part(s)]));
	// The median of the shapes they join, against the full size: at most one.
	assert(arrowFit(routes, parts({ a: 40, b: 40, c: 400 })) === 40 / FULL_SHAPE);
	assert(arrowFit(routes, parts({ a: 200, b: 160, c: 400 })) === 1);
	// Too small to carry one: none.
	assert(arrowFit(routes, parts({ a: 3, b: 4, c: 400 })) === 0 && LEAST_FIT * FULL_SHAPE > 4);
	// Only the shapes arrows join count, and a shape not seen not at all; none seen, full size.
	assert(arrowFit([{ a: 'a', b: null }], parts({ a: 40, b: 2, c: 2 })) === 0.5);
	assert(arrowFit(routes, new Map()) === 1);
	// A thin shape is as large as its box's area makes it: 2 by 200 is 20 across.
	assert(arrowFit([{ a: 'w', b: null }], new Map([['w', { box: [0, 0, 2, 200] }]])) === 20 / FULL_SHAPE);

	// Drawn at that size: the shaft's width, the short arrow's length, the head -- and never thinner than a line.
	const place = { c: [100, 100], u: [1, 0], gap: 0, points: null };
	const lay = new Map([['x', place]]);
	lay.fit = 0.25;
	const scale = H.scaleFor(100, 'linear');
	const route = { key: 'x', a: 'p', b: 'q', series: Float64Array.from([100, 1]) };
	const [big] = arrowsAt([route], lay, 0, scale);
	assert(Math.abs(big.width - ARROW_THICK * 0.25) < 1e-9, String(big.width));
	const length = Math.hypot(big.line[1][0] - big.line[0][0], big.line[1][1] - big.line[0][1]);
	assert(Math.abs(length - shortLength(ARROW_THICK) * 0.25) < 1e-9, `${length}`);
	const reach = Math.max(...big.outline.map((p) => Math.abs(p[1] - 100)));
	assert(Math.abs(reach - headOf(ARROW_THICK).half * 0.25) < 1e-6, `${reach}`);
	const [thin] = arrowsAt([route], lay, 1, scale);
	assert(thin.width === ARROW_FLOOR, `${thin.width}`);
	// At its full size, the arrow it always was.
	const full = arrowOutline(arrowLine(place, ARROW_THICK), ARROW_THICK);
	assert(Math.abs(Math.max(...full.map((p) => Math.abs(p[1] - 100))) - headOf(ARROW_THICK).half) < 1e-6);
	// What names keep clear of is the arrows at that size.
	const clear = keptClear(lay);
	assert(clear([100, 104, 110, 110]) && !clear([100, 100 + (ARROW_THICK * 0.25) / 2 + 3.5, 110, 120]));
	// Placed at that size: one each way set aside by half the widest arrow at it.
	const two = placeRoutes([{ key: 'a>b', a: 'a', b: 'b' }], new Map([
		['a', { box: [0, 0, 100, 100], spot: [50, 50], seen: (x, y) => x < 100 && y < 100 && x >= 0 && y >= 0 }],
		['b', { box: [100, 0, 200, 100], spot: [150, 50], seen: (x, y) => x >= 100 && x < 200 && y >= 0 && y < 100 }],
	]), { centre: [100, 50], bounds: [0, 0, 200, 100], mode: 'each', fit: 0.5 });
	assert(two.fit === 0.5 && Math.abs(two.get('a>b').c[1] - (50 + ((ARROW_THICK / 2) * 0.5 + 2))) < 1e-6, json(two.get('a>b')));
});

test('the largest so many arrows, by the most each carries at any time either way, in the order they came; all of them for nought', () => {
	const r = (key, ...v) => ({ key, series: Float64Array.from(v) });
	const routes = [r('a', 1, 2), r('b', 0, -50), r('c', 9, 0), r('d', 3, 3), r('e', 50, 0)];
	assert(json(largestRoutes(routes, 2).map((x) => x.key)) === json(['b', 'e']), 'the largest by size either way, in their order');
	assert(json(largestRoutes(routes, 3).map((x) => x.key)) === json(['b', 'c', 'e']));
	assert(largestRoutes(routes, 0) === routes && largestRoutes(routes, 9) === routes);
	// A tie goes to the one that came first; a number that is no number counts for nothing.
	assert(json(largestRoutes([r('x', 5), r('y', 5), r('z', NaN), r('w', Infinity)], 1).map((x) => x.key)) === json(['x']));
});

/** A Scene part's view as a page has it once shown a run, without the page: `shapes` with `routes` read for them. */
function viewOf(shapes, { routes = [], most = 0, view = 'plan', cut = null, stretch = 1, arrows = 'net' } = {}) {
	const t = Float64Array.from([0, 10, 100]);
	const outputs = shapes.map((s) => ({ block: s.series?.[0]?.block ?? s.id, nuclide: null, dims: [], index: [], unit: 'Bq', label: s.id }));
	const cfg = {
		shapes, view, cut, per: 'amount', scale: 'log6', nuclide: null, at: null, labels: false, key: true, arrows, arrowsMost: most, stretch,
		shows: 'time', times: [], curve: 'run', limit: null, sample: null, against: 'none', beside: [], user: 'c1',
		results: { t, outputs, column: () => Float64Array.from([1, 2, 3]) }, timeUnit: 'year', name: 'Scene', clock: null,
	};
	const view_ = Object.create(SceneView.prototype);
	Object.assign(view_, {
		state: {}, cfg, items: sg.stretchedPicture(sg.pictureOf(shapes, view, cut), view, stretch), frame: sg.stretchedFrame(sg.frameOf(shapes, view), view, stretch),
		values: null, times: 3, playing: false, timer: 0, hover: null, frameK: null, saving: '', told: '',
		flows: null, shown: null, routes, arrowScale: H.scaleFor(0), arrowPlaces: null, arrowsFor: '', drawnArrows: [], arrowTally: null,
		hoverArrow: null, mode: 'time', peaks: null, whenScale: H.timeScaleFor(null), steps: [], panels: [], hoverK: null,
		places: null, placedFor: '', readout: { textContent: '' }, scale: H.scaleFor(3), kept: null,
		wordsOf: (shape) => ({ name: pictureLabel(shape), valued: !!shape.series?.length }),
	});
	return view_;
}

/** Each route with a series of its own, the i-th carrying i + 1 at the second time: the later, the larger. */
const withSeries = (rs) => rs.map((x, i) => ({ ...x, series: Float64Array.from([0, i + 1, 1]) }));

test('a Scene part leaves out the arrows its shapes cannot carry and says so, says how many of how many it draws, and keys them at their size', () => {
	const { shapes, routes } = caissons(4);
	// The plan of the caissons in a picture this small: walls of a pixel or two, and every arrow has one at an end.
	const small = viewOf(shapes, { routes: withSeries(routes) });
	const port = viewport(small.frame, 320, 160);
	const lay = small.arrowsPlaced('320x160', () => seenOnPicture(small.items, port), [0, 0, 320, 160], false);
	const told = arrowTally(lay);
	assert(lay.fit === 0 && lay.size === 0 && json(told) === json({ total: routes.length, drawn: 0, small: routes.length, hidden: 0, cut: 0 }), json(told));
	small.values = new Map([['s0', Float64Array.from([1, 2, 3])]]);
	small.arrowTally = told;
	small.say();
	assert(small.readout.textContent === 'The arrows are left out: the shapes are too small on this picture to carry them.', small.readout.textContent);
	assert(small.fittedKey({ arrows: { width: 9 } }, lay).arrows === null, 'a key to arrows not drawn');
	// Said as soon as a painting finds it, which in three dimensions is only once the picture stands still: what the
	// sentence turns on changes, and the strip is spoken again.
	const fresh = viewOf(shapes, { routes: withSeries(routes) });
	const before = fresh.arrowsState();
	fresh.arrowTally = told;
	assert(fresh.arrowsState() !== before && viewOf(shapes).arrowsState() === viewOf(shapes, { routes: [] }).arrowsState());
	const code = src('../src/ui/sceneview.js');
	assert(/\tpaint\(\) \{\n(?:\t\t[^\n]*\n)*?\t\tconst said = this\.arrowsState\(\);\n/.test(code)
		&& /\} else if \(said !== this\.arrowsState\(\)\) this\.say\(\);\n\t\}/.test(code), 'the strip is not spoken again when painting finds the arrows left out');
	// Large on the screen: drawn at a size, the key at it too.
	const large = viewOf(shapes.slice(0, 1).concat({ id: 'z', form: 'box', at: [200, 0, 0], size: [100, 100, 1], series: [{ block: 'Z' }] }),
		{ routes: withSeries([{ key: 's0>z', a: 's0', b: 'z' }]) });
	const portL = viewport(large.frame, 900, 500);
	const layL = large.arrowsPlaced('900x500', () => seenOnPicture(large.items, portL), [0, 0, 900, 500], false);
	assert(layL.fit > 0 && layL.size === 1 && large.fittedKey({ arrows: { width: 9 } }, layL).arrows.fit === layL.fit, `${layL.fit}`);
	// How it is said, every way the arrows can come out: the two sentences a picture says most as they always were.
	const say = (o) => {
		const v = viewOf(shapes);
		v.values = small.values;
		v.arrowTally = {
			total: 815, drawn: 815, small: 0, hidden: 0, cut: 0, ...o,
		};
		v.say();
		return v.readout.textContent;
	};
	assert(say({}) === '' && say({ drawn: 50, cut: 765 }) === 'The 50 largest of 815 arrows are drawn.');
	assert(say({ drawn: 813, hidden: 2 }) === '2 arrows are not drawn: a shape at one end is hidden from this view.');
	assert(say({ drawn: 814, hidden: 1 }) === '1 arrow is not drawn: a shape at one end is hidden from this view.');
	assert(say({ drawn: 0, small: 815 }) === 'The arrows are left out: the shapes are too small on this picture to carry them.');
	assert(say({ drawn: 500, small: 312, hidden: 3 }) === '500 of 815 arrows are drawn (312 with shapes too small here, 3 with a shape hidden from view).');
	assert(say({ drawn: 50, small: 312, hidden: 1, cut: 452 })
		=== 'The 50 largest of 815 arrows are drawn (312 with shapes too small here, 1 with a shape hidden from view).');
	assert(say({ drawn: 0, small: 1, hidden: 814 }) === 'No arrow is drawn (1 with a shape too small here, 814 with a shape hidden from view).');
	assert(say({ total: 1500, drawn: 1000, small: 500 }) === '1,000 of 1,500 arrows are drawn (500 with shapes too small here).');
	assert(say({ total: 41, drawn: 1, small: 40 }) === '1 of 41 arrows is drawn (40 with shapes too small here).');
	// Short enough for a part half a page wide, as the trial's section had it.
	assert(say({ drawn: 50, small: 156, hidden: 450, cut: 159 }).length <= 110);
	assert(say({ drawn: 0, hidden: 815 }) === '815 arrows are not drawn: a shape at one end is hidden from this view.');
	// The part draws the largest where it is told to, by its setting -- of those the picture can carry.
	assert(/const chosen = chooseRoutes\(this\.routes, byId, this\.cfg\.arrowsMost \?\? 0\);/.test(code) && /arrowsMost: c\.arrows_most \?\? 0,/.test(src('../src/ui/appwidgets.js')));
});

test('arrows are drawn arrow by arrow: those whose shapes have room on the picture, all at the size those make room for, and of them the largest so many; the rest counted, too small or hidden', () => {
	const part = (w, h = w) => ({ box: [0, 0, w, h] });
	const parts = new Map([['big', part(120)], ['mid', part(40)], ['tiny', part(4)], ['wall', part(2, 200)]]);
	const r = (key, a, b, peak) => ({ key, a, b, series: Float64Array.from([0, peak]) });
	const routes = [
		r('big>mid', 'big', 'mid', 5), r('big>tiny', 'big', 'tiny', 50), r('mid>', 'mid', null, 3), r('tiny>', 'tiny', null, 9),
		r('big>gone', 'big', 'gone', 7), r('wall>big', 'wall', 'big', 1),
	];
	// Each by the smaller of its shapes: a wall 2 by 200 is 20 across, room enough; one of 4 is not; one not seen is hidden.
	assert(routeSize(routes[0], parts) === 40 && routeSize(routes[2], parts) === 40 && routeSize(routes[1], parts) === 4
		&& routeSize(routes[4], parts) === null && routeSize(routes[5], parts) === 20);
	assert(LEAST_SHAPE === LEAST_FIT * FULL_SHAPE && LEAST_SHAPE > 4 && LEAST_SHAPE < 20);
	const every = chooseRoutes(routes, parts);
	assert(json(every.routes.map((x) => x.key)) === json(['big>mid', 'mid>', 'wall>big']) && every.small === 2 && every.hidden === 1 && every.cut === 0,
		json(every));
	// All at the size the shapes those join make room for: the median of the wall, mid and big against the full size.
	assert(every.fit === 40 / FULL_SHAPE && every.fit === arrowFit(every.routes, parts), String(every.fit));
	// The largest two of those that can be drawn -- not the largest of all, which joins a shape too small.
	const two = chooseRoutes(routes, parts, 2);
	assert(json(two.routes.map((x) => x.key)) === json(['big>mid', 'mid>']) && two.cut === 1 && two.small === 2 && two.hidden === 1, json(two));
	// None with room: left out, at nought; none seen: hidden, at the full size.
	assert(chooseRoutes([routes[1], routes[3]], parts).fit === 0 && chooseRoutes([routes[4]], parts).fit === 1 && chooseRoutes([routes[4]], parts).hidden === 1);

	// On a picture: a caisson whose walls are too small here to carry an arrow, and the rock beside it, which is not.
	const { shapes, routes: inside } = caissons(1);
	const rock = { id: 'rock', form: 'box', at: [40, 8, 0], size: [20, 16, 1], series: [{ block: 'Rock' }] };
	const all = withSeries([...inside, { key: 's0>rock', a: 's0', b: 'rock' }]);
	const view = viewOf([...shapes, rock], { routes: all });
	const port = viewport(view.frame, 450, 250);
	const lay = view.arrowsPlaced('450x250', () => seenOnPicture(view.items, port), [0, 0, 450, 250], false);
	const told = arrowTally(lay);
	assert(json(told) === json({ total: all.length, drawn: 1, small: inside.length, hidden: 0, cut: 0 }) && lay.fit === 1, `${json(told)} ${lay.fit}`);
	// What is drawn is what was chosen: the caisson to the rock, and no arrow to a wall -- at the second time, on widths
	// up to the most any carries.
	view.state.k = 1;
	view.arrowScale = H.scaleFor(all.length);
	const drawn = view.arrowsNow(lay, true);
	assert(json(drawn.map((d) => d.key)) === '["s0>rock"]', json(drawn.map((d) => d.key)));
	view.values = new Map([['s0', Float64Array.from([1, 2, 3])]]);
	view.arrowTally = told;
	view.say();
	assert(view.readout.textContent === `1 of ${all.length} arrows is drawn (${inside.length} with shapes too small here).`, view.readout.textContent);
	// Larger, the walls have room too, and every arrow is drawn.
	const portL = viewport(view.frame, 1800, 1000);
	const layL = view.arrowsPlaced('1800x1000', () => seenOnPicture(view.items, portL), [0, 0, 1800, 1000], false);
	assert(arrowTally(layL).drawn === all.length && arrowTally(layL).small === 0, json(arrowTally(layL)));
});

test('a picture to keep places its arrows once for every frame and every picture of a strip, and leaves the screen’s as they were', () => {
	const { shapes, routes } = caissons(2);
	const view = viewOf(shapes, { routes: routes.map((x) => ({ ...x, series: Float64Array.from([1, 1, 1]) })) });
	const port = viewport(view.frame, 1200, 700);
	let asked = 0;
	const partsOf = () => {
		asked++;
		return seenOnPicture(view.items, port);
	};
	const screen = view.arrowsPlaced('1200x700', partsOf, [0, 0, 1200, 700], false);
	const first = view.arrowsPlaced('1200x700', partsOf, [0, 0, 1200, 700], true);
	const again = view.arrowsPlaced('1200x700', partsOf, [0, 0, 1200, 700], true);
	assert(asked === 2 && again === first && view.arrowPlaces === screen, `${asked}`);
	// Another picture is placed again; and a picture changed places both again.
	view.arrowsPlaced('600x350', partsOf, [0, 0, 600, 350], true);
	assert(asked === 3);
	view.unplace();
	assert(view.printPlaces === null && view.printWords === null && view.arrowPlaces === null);
	// The words likewise, by `wordsPlaced`.
	let worded = 0;
	const make = () => ({ n: ++worded });
	const a = view.wordsPlaced('w', true, make);
	assert(view.wordsPlaced('w', true, make) === a && worded === 1 && view.wordsPlaced('w', false, make) !== a && worded === 2);
});

// --- names beside shapes too small for them -----------------------------------------------------

/** A context that measures text at six pixels a letter, as far as placing words needs one. */
const measuring = () => ({ save() {}, restore() {}, font: '', measureText: (t) => ({ width: t.length * 6 }) });

test('a shape too small for its name has it beside it, joined by a line: in clear room, on no shape, no other name and no arrow', () => {
	// A wide box, and a strip a metre wide beside it -- 4 px on the picture -- with room to its right.
	const shapes = [
		{ id: 'big', name: 'Wide', form: 'box', at: [50, 50, 0], size: [100, 100, 1] },
		{ id: 'thin', name: 'Wall', form: 'box', at: [101, 50, 0], size: [1, 100, 1] },
	];
	const items = sg.pictureOf(shapes, 'plan');
	const port = viewport([-10, -10, 200, 110], 840, 480);
	const words = (shape) => ({ name: shape.name, valued: false });
	const room = [0, 0, 840, 480];
	const at = placeLabels(measuring(), items, port, words, 'x', null, room);
	const wall = at.get('thin');
	const box = seenOnPicture(items, port).find((p) => p.shape.id === 'thin').box;
	assert(at.get('big') && !at.get('big').beside, 'the wide one is named on itself');
	assert(wall && wall.beside && wall.lines === 1 && wall.x > box[2] && Math.abs(wall.beside[0] - box[2]) < 1e-9 && wall.beside[1] === (box[1] + box[3]) / 2,
		json(wall));
	// Without the room, none beside: as before, for a caller that does not give it.
	assert(!placeLabels(measuring(), items, port, words, 'x').has('thin'));
	// Something on its right: to its left, which is the wide box -- so over it or under it.
	const crowded = sg.pictureOf([...shapes, { id: 'right', name: 'R', form: 'box', at: [140, 50, 0], size: [76, 100, 1] }], 'plan');
	const there = placeLabels(measuring(), crowded, port, words, 'x', null, room).get('thin');
	assert(there?.beside && (there.y < box[1] || there.y > box[3]), json(there));
	// An arrow in the way of every place: no name beside.
	assert(!placeLabels(measuring(), items, port, words, 'x', () => true, room).get('thin')?.beside);
	// No room round it: none.
	assert(!placeLabels(measuring(), items, port, words, 'x', null, [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1]).get('thin')?.beside);
	// Many small ones: the largest first, at most so many, and no two names on each other.
	const many = Array.from({ length: 40 }, (_, i) => ({ id: `w${i}`, name: `Wall ${i}`, form: 'box', at: [i * 20, (i % 3) * 30, 0], size: [2 + (i % 5) * 0.2, 16, 1] }));
	const mp = sg.pictureOf(many, 'plan');
	const mport = viewport(sg.frameOf(many, 'plan'), 1600, 600);
	const placed = [...placeLabels(measuring(), mp, mport, words, 'x', null, [0, 0, 1600, 600]).values()].filter((v) => v.beside);
	assert(placed.length > 5 && placed.length <= MAX_BESIDE, String(placed.length));
	const boxes = placed.map((v) => [v.x - 30, v.y - 6.5, v.x + 30, v.y + 6.5]);
	assert(boxes.every((a, i) => boxes.every((b, j) => i === j || !(a[0] < b[2] - 13 && b[0] < a[2] - 13 && a[1] < b[3] && b[1] < a[3]))), 'two names on each other');
	// Painted on the ground in the page's ink, on a halo of the ground, with a line from it to the
	// shape's edge; the name on a shape is in the shape's own ink, as before.
	const c = {
		surface: '#ffffff', sunken: '#eeeeee', text: '#000000', muted: '#555555', faint: '#888888', line: '#999999', grid: '#e5e5e5',
		select: '#2a78d6', danger: '#b3261e', shapes: Object.fromEntries(sc.SCENE_COLOURS.map((n) => [n, '#336699'])),
		ramp: H.rampOf(H.RAMP_STOPS), font: 'sans-serif',
	};
	const svg = new SvgCanvas(840, 480);
	paintScene(svg, 840, 480, {
		items, port, colours: c, places: at, arrows: [], bar: false, key: null,
		look: (shape) => ({ fill: '#dddddd', ink: '#123456', dim: '#666666', name: shape.name, value: '' }),
	});
	const out = svg.toSVG({ background: c.surface });
	const texts = [...out.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)].map((m) => [m[2], /fill="(#[0-9a-f]{6})"/.exec(m[1])?.[1], /stroke="(#[0-9a-f]{6})"/.exec(m[1])?.[1]]);
	const walls = texts.filter((t) => t[0] === 'Wall');
	assert(walls.some((t) => t[1] === c.text) && walls.some((t) => t[2] === c.surface) && texts.some((t) => t[0] === 'Wide' && t[1] === '#123456'), json(texts));
	const lines = [...out.matchAll(/<path ([^>]*)\/>/g)].map((m) => m[1]).filter((p) => new RegExp(`stroke="${c.muted}"`).test(p) && /fill="none"/.test(p));
	const r2 = (v) => Math.round(v * 100) / 100;
	assert(lines.length === 1 && lines[0].includes(`L ${r2(wall.beside[0])} ${r2(wall.beside[1])}"`), json(lines));
});

// --- heights drawn longer ------------------------------------------------------------------------

test('heights drawn longer: a picture from a side and its frame stretched, a plan as it is, the camera in three dimensions, and the scale bar says it', () => {
	const shapes = [
		{ id: 'v', form: 'box', at: [100, 10, -100], size: [200, 20, 8] },
		{ id: 'c', form: 'cylinder', at: [50, 10, -100], radius: 2, height: 30, axis: 'x' },
	];
	const front = sg.pictureOf(shapes, 'front');
	const tall = sg.stretchedPicture(front, 'front', 10);
	const v0 = front.find((it) => it.shape.id === 'v');
	const v1 = tall.find((it) => it.shape.id === 'v');
	assert(v1.box[0] === v0.box[0] && v1.box[2] === v0.box[2] && v1.box[1] === v0.box[1] * 10 && v1.box[3] === v0.box[3] * 10, json(v1.box));
	assert(v1.rings[0].every(([x, y], i) => x === v0.rings[0][i][0] && y === v0.rings[0][i][1] * 10) && v1.area === v0.area * 10);
	// A cylinder lying east to west is as long as it was and ten times as tall from the south,
	// and from the east its circle is an ellipse ten times as tall as it is wide.
	const c1 = tall.find((it) => it.shape.id === 'c');
	assert(Math.abs((c1.box[2] - c1.box[0]) - 30) < 1e-9 && Math.abs((c1.box[3] - c1.box[1]) - 40) < 1e-9, json(c1.box));
	const end = sg.stretchedPicture(sg.pictureOf(shapes, 'side'), 'side', 10).find((it) => it.shape.id === 'c');
	assert(Math.abs((end.box[3] - end.box[1]) / (end.box[2] - end.box[0]) - 10) < 1e-6, json(end.box));
	// A plan, and a stretch of one, are left as they are.
	const plan = sg.pictureOf(shapes, 'plan');
	assert(sg.stretchedPicture(plan, 'plan', 10) === plan && sg.stretchedPicture(front, 'front', 1) === front);
	const frame = sg.frameOf(shapes, 'front');
	assert(json(sg.stretchedFrame(frame, 'front', 10)) === json([frame[0], frame[1] * 10, frame[2], frame[3] * 10]) && sg.stretchedFrame(frame, 'plan', 10) === frame);
	// In three dimensions, by the camera: a metre up is drawn ten times as long, and the picture is fitted to it.
	const mesh = sceneMesh(shapes);
	const look = { bearing: 0, elevation: 0 };
	const flat = cameraOf(look, mesh, 800, 600);
	const stretched = cameraOf(look, mesh, 800, 600, { stretch: 10 });
	const up = (cam) => cam.project([0, 0, 1])[1] - cam.project([0, 0, 0])[1];
	const across = (cam) => cam.project([1, 0, 0])[0] - cam.project([0, 0, 0])[0];
	assert(Math.abs(up(stretched) / across(stretched) - 10 * (up(flat) / across(flat))) < 1e-9, `${up(stretched)} ${across(stretched)}`);
	// Ten times as high still fits under the length across; a hundred times does not, and the picture is fitted to it.
	assert(stretched.s === flat.s && cameraOf(look, mesh, 800, 600, { stretch: 100 }).s < flat.s, 'not fitted to the taller picture');
	assert(json(stretched.basis) === json(flat.basis), 'the light and the directions are stretched');
	// The scale bar is of lengths across, and says the stretch.
	const ctx = { save() {}, restore() {}, measureText: (t) => ({ width: t.length * 6 }), font: '' };
	const m = { colours: { font: 'x' }, bar: true, port: { s: 2 }, stretch: 10 };
	assert(footOf(ctx, 600, m).bar.text === '20 m · heights ×10', footOf(ctx, 600, m).bar.text);
	assert(footOf(ctx, 600, { ...m, stretch: 1 }).bar.text === '20 m');
	// A part stretches a picture with heights in it: from a side, or in three dimensions.
	const part = (view) => viewOf(shapes, { view, stretch: 10 });
	assert(part('front').stretchOf() === 10 && part('side').stretchOf() === 10 && part('3d').stretchOf() === 10 && part('plan').stretchOf() === 1);
	assert(viewOf(shapes, { view: 'front' }).stretchOf() === 1);
});

// --- a sub-system as one shape -------------------------------------------------------------------

/**
 * Outputs of a run of a vault in a sub-system: two compartments, an expression, a far-field path's whole and its cell, a
 * set of waste packages' inventory and its release, a rate; and a block outside.
 */
const OUTPUTS = [
	{ kind: 'compartment', block: 'Vault.NF.Waste', nuclide: 'A', dims: ['N'], index: ['A'] },
	{ kind: 'compartment', block: 'Vault.NF.Waste', nuclide: 'B', dims: ['N'], index: ['B'] },
	{ kind: 'compartment', block: 'Vault.NF.Buffer', nuclide: 'A', dims: ['N'], index: ['A'] },
	{ kind: 'expression', block: 'Vault.NF.Total', nuclide: 'A', dims: ['N'], index: ['A'] },
	{ kind: 'farfield_inventory', block: 'Vault.Rock held', nuclide: 'A', dims: ['N'], index: ['A'] },
	{ kind: 'farfield_cell', block: 'Vault.Rock.c1', nuclide: 'A', dims: ['N'], index: ['A'] },
	{ kind: 'compartment', block: 'Vaults.X', nuclide: 'A', dims: ['N'], index: ['A'] },
	{ kind: 'waste_inventory', block: 'Vault.NF.Packages', nuclide: 'A', dims: ['N'], index: ['A'] },
	{ kind: 'waste_package', block: 'Vault.NF.Packages', nuclide: 'A', dims: ['N'], index: ['A'] },
];

test('a sub-system as one shape: what holds an amount inside its path, each index it names, and a block’s own series where there is one', () => {
	const match = (ref) => ai.matchShapeSeries(OUTPUTS, ref);
	// The vault: its compartments, its waste packages' inventory and its far-field path's whole -- not the cell, the
	// packages' release, the expression, or a namesake.
	assert(json(match({ block: 'Vault' })) === json([0, 1, 2, 4, 7]), json(match({ block: 'Vault' })));
	assert(json(match({ block: 'Vault.NF' })) === json([0, 1, 2, 7]));
	assert(json(match({ block: 'Vault', index: { N: 'B' } })) === json([1]));
	// A block is its own series, as for any result; nothing for a path nothing is in.
	assert(json(match({ block: 'Vault.NF.Total' })) === json([3]) && match({ block: 'Nowhere' }).length === 0 && match({ block: 'Vault.N' }).length === 0);
	// A picture of it adds them up, by nuclide; and its nuclides are those of what it holds.
	const shapes = [{ id: 'v', series: [{ block: 'Vault' }] }];
	assert(json(sv.scenePicks(OUTPUTS, shapes, 'A').get('v')) === json([0, 2, 4, 7]) && json(sv.sceneNuclides(OUTPUTS, shapes)) === json(['A', 'B']));
	// What a shape may stand for, offered by the designer: each sub-system holding something, with the dimensions all it holds shares.
	const choices = ai.systemChoices(OUTPUTS, ['Vault', 'Vault.NF', 'Empty']);
	assert(json(choices.map((c) => [c.block, c.kind, c.dims, c.indices, c.count])) === json([['Vault', 'system', ['N'], [['A', 'B']], 5], ['Vault.NF', 'system', ['N'], [['A', 'B']], 4]]),
		json(choices));
});

test('a picture of the spread reads a shape standing for a sub-system off the sums the sample kept of it, a block by its label, and a shape the sample keeps not all of not at all', () => {
	const runOutputs = OUTPUTS.map((o) => ({ ...o, label: `${o.block} [${o.index.join(', ')}]` }));
	// The sample: the block outside as itself, and the vault as what it holds, a sum for each nuclide.
	const sample = [
		{ ...runOutputs[6] },
		{ kind: ai.SUMMED_KIND, block: 'Vault', nuclide: 'A', dims: ['N'], index: ['A'], label: 'Vault [A]' },
		{ kind: ai.SUMMED_KIND, block: 'Vault', nuclide: 'B', dims: ['N'], index: ['B'], label: 'Vault [B]' },
	];
	const byLabel = new Map(sample.map((o, k) => [o.label, k]));
	const kOf = (label) => byLabel.get(label);
	const ks = (series, nuclide) => sv.sampleKs(runOutputs, sample, kOf, { id: 's', series }, nuclide);
	assert(json(ks([{ block: 'Vault' }], 'A')) === json([1]) && json(ks([{ block: 'Vault' }], sv.ALL_NUCLIDES)) === json([1, 2]));
	assert(json(ks([{ block: 'Vault', index: { N: 'B' } }], sv.ALL_NUCLIDES)) === json([2]));
	assert(json(ks([{ block: 'Vaults.X' }], 'A')) === json([0]) && json(ks([{ block: 'Vault' }, { block: 'Vaults.X' }], 'A')) === json([0, 1]));
	// A block inside it the sample keeps not as itself: nothing, rather than part of the shape.
	assert(ks([{ block: 'Vault.NF.Waste' }], 'A') === null && ks([{ block: 'Vault.NF.Waste' }, { block: 'Vault' }], 'A') === null);
	// A sample with no sums of it keeps a sub-system shape's parts or not at all.
	assert(sv.sampleKs(runOutputs, [sample[0]], kOf, { id: 's', series: [{ block: 'Vault' }] }, 'A') === null);
	// The worker's sums are of what holds an amount, by index and unit -- not the release, the cell or the expression.
	const groups = ai.heldSums(['Vault', 'Vaults.X'])(OUTPUTS);
	assert(json(groups.map((g) => [g.output.kind, g.output.block, g.output.index, g.output.label, g.members])) === json([
		['system', 'Vault', ['A'], 'Vault [A]', [0, 2, 4, 7]], ['system', 'Vault', ['B'], 'Vault [B]', [1]],
	]), json(groups));
	assert(ai.heldSums(['Vault.NF'])(OUTPUTS.map((o, k) => (k === 2 ? { ...o, unit: 'mol' } : o))).length === 3 && ai.heldSums([]) === null);
});

test('a sub-system as one shape draws what crosses its edge and nothing that moves inside it; is no problem of its shape; and follows a rename', () => {
	const model = {
		name: 'vault in rock',
		simulation: { start_time: 0, end_time: 100, output_points: 5, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12, time_unit: 'year' },
		systems: ['Vault'],
		compartments: [
			{ name: 'Waste', system: 'Vault', initial: '1', index_lists: [] },
			{ name: 'Buffer', system: 'Vault', initial: '0', index_lists: [] },
			{ name: 'Rock', initial: '0', index_lists: [] },
		],
		transfers: [
			{ name: 'leach', from: 'Vault.Waste', to: 'Vault.Buffer', rate: '0.1' },
			{ name: 'escape', from: 'Vault.Buffer', to: 'Rock', rate: '0.05' },
		],
		scenes: [{ name: 'Site', shapes: [
			{ id: 'v', form: 'box', at: [0, 0, 0], size: [10, 10, 5], series: [{ block: 'Vault' }] },
			{ id: 'r', form: 'box', at: [20, 0, 0], size: [10, 10, 5], series: [{ block: 'Rock' }] },
		] }],
	};
	const results = run(model);
	const shapes = sc.readScenes(model)[0].shapes;
	const flows = sceneFlows(results, { shapes, nuclide: null });
	// One arrow, from the vault to the rock, of what escapes: the leaching inside the vault is none.
	assert(flows.arrows.length === 1 && flows.arrows[0].from === 'v' && flows.arrows[0].to === 'r', json(flows.arrows.map((a) => [a.from, a.to])));
	assert(json(flows.arrows[0].lines) === json(['Vault.escape']) || json(flows.arrows[0].lines).includes('escape'), json(flows.arrows[0].lines));
	// The vault's shape shows something, and nothing is wrong with it -- with a run or without; a path nothing has is.
	const outputs = results.outputs();
	assert(sv.shapeProblems(model, shapes, outputs).size === 0 && sv.shapeProblems(model, shapes, null).size === 0);
	const wrong = [{ id: 'w', series: [{ block: 'Vaul' }] }];
	assert(sv.shapeProblems(model, wrong, null).get('w') === "'Vaul' is not in the model." && sv.shapeProblems(model, wrong, outputs).has('w'));
	// Renamed, the vault's shape follows it, as its blocks' names do.
	ed.renameSystem(model, 'Vault', 'Silo');
	const after = sc.readScenes(model)[0].shapes;
	assert(json(after.map((s) => s.series[0].block)) === json(['Silo', 'Rock']), json(after.map((s) => s.series)));
	// And so in Python and Julia: the app's names are followed by where a sub-system's path goes too.
	assert(/def app_name_of\(n: str\) -> Optional\[str\]:\n {12}to = new_name_of\(n\)\n {12}if to:\n {16}return to\n {12}where = new_system_of\(n, None\)/
		.test(readFileSync(new URL('../python/kompartment/model.py', import.meta.url), 'utf8')), 'Python does not follow a sub-system into a scene');
	assert(/where_ = new_system_of\(n, nothing\)/.test(readFileSync(new URL('../julia/src/model/edit.jl', import.meta.url), 'utf8')), 'Julia does not follow a sub-system into a scene');
});

test('a shape that lists more series than it shows shows the first, and says so; the count is never written back', () => {
	const series = Array.from({ length: 45 }, (_, i) => ({ block: `B${i}` }));
	const raw = { scenes: [{ name: 'S', shapes: [{ id: 's1', form: 'box', at: [0, 0, 0], size: [1, 1, 1], series }] }] };
	const [shape] = sc.readScenes(raw)[0].shapes;
	assert(shape.series.length === 32 && shape.listed === 45 && !json(shape).includes('listed'), json(Object.keys(shape)));
	const outputs = series.map((s) => ({ kind: 'compartment', block: s.block, dims: [], index: [] }));
	assert(sv.shapeProblems(raw, [shape], outputs).get('s1')
		=== 'It lists 45 series and shows the first 32: have it stand for the sub-system they are in, by its path, rather than list them.',
	sv.shapeProblems(raw, [shape], outputs).get('s1'));
	// Copied, it is a shape of 32 series, as written.
	assert(!('listed' in { ...shape }));
});

// --- where a picture opens, and a difference as a share ------------------------------------------

test('a Scene and a Profile part open at the end of the run and on all their nuclides together, where they name neither', () => {
	const shapes = [{ id: 'v', form: 'box', at: [0, 0, 0], size: [1, 1, 1], series: [{ block: 'V' }] }];
	const view = viewOf(shapes);
	assert(view.startAt() === 2, String(view.startAt()));
	view.cfg.at = 10;
	assert(view.startAt() === 1);
	const code = src('../src/ui/sceneview.js');
	assert(/nuclide = choices\.includes\(cfg\.nuclide\) \? cfg\.nuclide : \(choices\.includes\(ALL_NUCLIDES\) \? ALL_NUCLIDES : \(choices\[0\] \?\? null\)\);/.test(code),
		'a part opens on the first nuclide');
	const profile = src('../src/ui/profileview.js');
	assert(/const asked = state\.nuclide \?\? \(cfg\.nuclide \|\| ALL_NUCLIDES\);/.test(profile)
		&& /state\.k = cfg\.at == null \|\| !Number\.isFinite\(cfg\.at\) \? times - 1 : nearestTime\(r\.t, cfg\.at\);/.test(profile), 'a profile opens at the start, on one nuclide');
	const designer = src('../src/ui/appdesigner.js');
	assert((designer.match(/placeholder: `the end of the run \(\$\{unit\}\)`/g) ?? []).length === 2 && !/the first time \(/.test(designer));
	assert((designer.match(/nuclides\.length > 1 \? 'all together' : 'the first'/g) ?? []).length === 2);
});

test('a difference is said as a share of what it is a difference from, in a few figures', () => {
	assert(H.shareText(-222.9, 2.164e7) === '0.001 %' && H.shareText(100, 300) === '33 %' && H.shareText(3, 20) === '15 %' && H.shareText(250, 100) === '250 %');
	assert(H.shareText(1, 1e10) === '1e-8 %' && H.shareText(15, 1000) === '1.5 %');
	assert(H.shareText(0, 5) === '' && H.shareText(5, 0) === '' && H.shareText(NaN, 5) === '' && H.shareText(5, Infinity) === '');
});

// --- the designer, the (i), the Guide, and the page ----------------------------------------------

test('the designer offers heights, how many arrows are drawn and a sub-system for a shape; the (i) and the Guide say them; the strip has room to', () => {
	const designer = src('../src/ui/appdesigner.js');
	assert(/row\('Heights', choice\('stretch', apps\.SCENE_STRETCH\.map/.test(designer) && /info\('scene-stretch'\)/.test(designer));
	assert(/row\('Drawn', choice\('arrows_most', apps\.SCENE_ARROWS_MOST\.map/.test(designer));
	assert(/\['system', 'Sub-systems: all each holds'\]/.test(designer) && /systems: true,/.test(src('../src/ui/sceneeditor.js')));
	const guide = src('../GUIDE.md');
	for (const heading of ['### Heights drawn longer', '### Arrows between the shapes', '### What a shape shows']) assert(guide.includes(heading), heading);
	assert(appTopic('scene-stretch').more === 'Heights drawn longer' && /heights ×10/.test(json(appTopic('scene-stretch'))));
	assert(/the largest so many/i.test(json(appTopic('scene-arrows'))) && /A sub-system as one shape/.test(json(appTopic('scene-shows'))));
	assert(/x and y are the middle of a shape as the plan shows it, and z the level `/.test(src('../src/ui/sceneeditor.js')), 'the table’s hint does not say where a shape is');
	assert(/\| `x`, `y`, `z` \| Its place, in metres: east and north of its middle as the plan shows it, and the level of its underside\. \|/.test(guide));
	// The strip's sentence takes a row of its own where it has not room beside the controls.
	assert(/\.scene-readout \{\n\tflex: 1 1 360px;/.test(src('../css/app.css')));
	// A picture in three dimensions is drawn in the room between its head and its foot.
	assert(/ctx\.drawImage\(got\.canvas[^\n]*\n(?:\t+\/\/[^\n]*\n)+\t\tctx\.fillStyle = colours\.surface;\n\t\tif \(head > 0\) ctx\.fillRect\(0, 0, w, head\);\n\t\tif \(foot > 0\) ctx\.fillRect\(0, h - foot, w, foot\);/
		.test(src('../src/ui/scenespace.js')), 'a turned picture covers its key');
});
