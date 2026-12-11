/**
 * A scene as surfaces: every shape of one as the triangles that bound it and
 * the lines that are its edges, and the faces a plane makes where it cuts
 * them. This is what a picture in three dimensions is drawn from
 * (../ui/scene3d.js); the flat pictures need none of it (./scenegeom.js).
 *
 * **Every form is something raised.** A box, a cylinder or a ring on end and
 * an outline are a figure in plan raised from one level to another; a
 * cylinder or a ring lying down is a circle raised along its axis. So there
 * is one routine: the walls over the figure's edges, and the figure itself
 * at each end. A wall is smooth where the figure turns gently -- a circle --
 * and creased where it turns a corner, and a crease is drawn as an edge.
 *
 * **Kept about its own middle.** A scene may lie anywhere within a million
 * kilometres of the origin (`REACH`), and a graphics card counts in single
 * precision: seven digits, which at a national grid's coordinates is half a
 * metre. Every position here is written relative to `origin`, the middle of
 * the scene's box, where single precision is ample.
 *
 * **A circle has as many sides as the scene can afford**: `CIRCLE_SIDES`, as
 * on the flat pictures, for a few hundred round shapes, and fewer for
 * thousands (`sidesFor`). A cut is worked out on the same polygons, so a cut
 * face meets its walls exactly.
 *
 * Pure: numbers in, typed arrays out. No page is needed and nothing is drawn.
 */

import {
	solidOf, circle, signedArea, cross2, crossingsOf, fillOf, CIRCLE_SIDES,
} from './scenegeom.js';

/** Below this turn, in degrees, a wall is smooth across a corner of its figure. */
const SMOOTH_TURN = 30;
const SMOOTH_COS = Math.cos((SMOOTH_TURN * Math.PI) / 180);

/**
 * How many sides a circle is given in a scene of so many round shapes: the
 * flat pictures' number while that is cheap, and fewer as they multiply.
 */
export function sidesFor(shapes) {
	let round = 0;
	for (const s of shapes ?? []) if (s.form === 'cylinder' || s.form === 'ring') round++;
	if (round <= 300) return CIRCLE_SIDES;
	if (round <= 1200) return 48;
	if (round <= 3000) return 32;
	return 24;
}

/**
 * A shape as a figure raised: its rings in a plane -- the first anticlockwise,
 * a second its bore -- the three directions of that plane and of the raising,
 * and the two levels along the third it is raised between.
 *
 * @returns {object|null} `{rings, o, e1, e2, e3, h0, h1}`: the point of the
 *   figure `[a, b]` at the level `h` is `o + a e1 + b e2 + h e3`
 */
export function raisedOf(shape, sides = CIRCLE_SIDES) {
	const solid = solidOf(shape, sides);
	if (!solid) return null;
	let rings;
	let frame;
	if (solid.upright) {
		rings = solid.rings;
		frame = { o: [0, 0, 0], e1: [1, 0, 0], e2: [0, 1, 0], e3: [0, 0, 1], h0: solid.z0, h1: solid.z1 };
	} else {
		const { c, u, w, half, r, ri, zc } = solid;
		rings = [circle(r, sides)];
		if (ri > 0) rings.push(circle(ri, sides));
		// Across it, up, and along it: a right-handed three, as east, north and up are.
		frame = { o: [c[0], c[1], zc], e1: [w[0], w[1], 0], e2: [0, 0, 1], e3: [u[0], u[1], 0], h0: -half, h1: half };
	}
	if (!(frame.h1 > frame.h0)) return null;
	// An outline is drawn by hand, and a hand crosses its own line: such a
	// figure is what the even-odd rule fills of it, as on a flat picture, and
	// has no inside to go anticlockwise round.
	const levels = shape.form === 'outline' ? crossingsOf(rings[0]) : [];
	if (levels.length) {
		return fillOf(rings, levels).length ? { rings: [rings[0]], ...frame, crossed: true, levels } : null;
	}
	const area = signedArea(rings[0]);
	if (!(Math.abs(area) > 0)) return null;
	const out = [area < 0 ? [...rings[0]].reverse() : rings[0]];
	if (rings[1]) out.push(signedArea(rings[1]) < 0 ? [...rings[1]].reverse() : rings[1]);
	return { rings: out, ...frame };
}

/** A point of a raised figure, in the scene's metres. */
function pointOf(r, a, b, h) {
	return [
		r.o[0] + a * r.e1[0] + b * r.e2[0] + h * r.e3[0],
		r.o[1] + a * r.e1[1] + b * r.e2[1] + h * r.e3[1],
		r.o[2] + a * r.e1[2] + b * r.e2[2] + h * r.e3[2],
	];
}

/** Whether a point is in a triangle that goes anticlockwise, its sides included. */
function inTriangle(p, a, b, c) {
	return cross2(a, b, p) >= 0 && cross2(b, c, p) >= 0 && cross2(c, a, p) >= 0;
}

/**
 * A figure with no hole as triangles of its own corners: `[i, j, k, …]`,
 * three numbers a triangle, each the place of a point in the ring, going
 * anticlockwise.
 *
 * By cutting ears: a corner whose triangle with its neighbours holds no
 * other corner is cut off, until three are left. Only the ring's own points
 * are used, and every one of them: a triangle's side never runs past a point
 * that is on it -- a point on the straight line between its neighbours, as
 * an outline typed on a grid has them -- because a graphics card draws two
 * triangles that meet such a side from either end with a hair's gap between
 * them, where it draws none between two that share both ends. So the
 * triangles meet each other, and the walls raised from the same points,
 * corner to corner. A ring that crosses itself has no such triangles; what is
 * left when no ear can be found is closed as a fan, so that the routine
 * always ends and a figure drawn wrong is drawn, wrong.
 *
 * @param {number[][]} ring  anticlockwise
 */
export function earsOf(ring) {
	const n = ring.length;
	const out = [];
	if (n < 3) return out;
	let convex = true;
	for (let i = 0; i < n && convex; i++) {
		// A point on the line between its neighbours is no corner of a fan: a ray to one beyond would run past it.
		if (cross2(ring[i], ring[(i + 1) % n], ring[(i + 2) % n]) <= 0) convex = false;
	}
	if (convex) {
		for (let i = 1; i + 1 < n; i++) out.push(0, i, i + 1);
		return out;
	}
	const prev = new Int32Array(n);
	const next = new Int32Array(n);
	for (let i = 0; i < n; i++) { prev[i] = (i + n - 1) % n; next[i] = (i + 1) % n; }
	let left = n;
	let at = 0;
	let idle = 0;
	while (left > 3 && idle < left) {
		const a = prev[at];
		const c = next[at];
		const turn = cross2(ring[a], ring[at], ring[c]);
		let ear = turn > 0;
		if (ear) {
			// No other corner in it or on its sides: only one that does not turn the figure's own way can be.
			for (let k = next[c]; k !== a; k = next[k]) {
				const q = ring[k];
				if (cross2(ring[prev[k]], q, ring[next[k]]) > 0) continue;
				if ((q[0] === ring[a][0] && q[1] === ring[a][1]) || (q[0] === ring[at][0] && q[1] === ring[at][1])
					|| (q[0] === ring[c][0] && q[1] === ring[c][1])) continue;
				if (inTriangle(q, ring[a], ring[at], ring[c])) { ear = false; break; }
			}
		}
		if (ear) {
			out.push(a, at, c);
			next[a] = c;
			prev[c] = a;
			left--;
			idle = 0;
			at = c;
		} else {
			idle++;
			at = c;
		}
	}
	// Three left, or a ring no ear was found in: what remains, as a fan.
	const first = at;
	for (let k = next[first]; next[k] !== first; k = next[k]) {
		if (cross2(ring[first], ring[k], ring[next[k]]) !== 0) out.push(first, k, next[k]);
	}
	return out;
}

/**
 * The triangles of a raised figure's end: by places in its rings' points,
 * the outer ring's first and then the bore's, going anticlockwise.
 */
function endOf(rings) {
	const [outer, bore] = rings;
	const n = outer.length;
	if (bore && bore.length === n) {
		// A ring's end is the band between its two circles, corner for corner.
		const out = [];
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			out.push(i, j, n + i, n + i, j, n + j);
		}
		return out;
	}
	return earsOf(outer);
}

/** A typed array that grows as it is written. */
class Grow {
	constructor(Type, room) {
		this.Type = Type;
		this.a = new Type(room);
		this.n = 0;
	}

	room(more) {
		if (this.n + more <= this.a.length) return;
		const next = new this.Type(Math.max(this.a.length * 2, this.n + more));
		next.set(this.a.subarray(0, this.n));
		this.a = next;
	}

	done() {
		return this.a.slice(0, this.n);
	}
}

/** The most levels shapes are told apart by where they share a face: what a renderer has room for. */
export const LEVEL_MOST = 127;

/**
 * How many runs the triangles of a scene are kept in, by level: the shapes
 * of a level deeper than these share the last run.
 */
export const LEVEL_RUNS = 9;

/**
 * How deep each shape lies in the others, for telling two apart where a
 * face of one lies in a face of the other -- the lid of a canister flush
 * with the top of its buffer, a well's rim level with the ground it is sunk
 * in. There a picture has to choose, and it shows the smaller: the one that
 * is in the other.
 *
 * A shape's level is one more than the highest level among the larger shapes
 * whose boxes run into its own, so of any two that overlap the smaller has
 * the higher level, however many others either of them lies in. Shapes that
 * only touch -- one layer on the next -- do not run into each other.
 *
 * @param {Float32Array|Float64Array} bounds  six numbers a shape: the least
 *   and the most of it along each axis; NaN for a shape that is no solid
 * @param {number} count
 * @returns {Uint8Array} a level a shape, 0 for one in no larger shape
 */
export function levelsOf(bounds, count) {
	const levels = new Uint8Array(count);
	const size = new Float64Array(count);
	const order = [];
	let reach = 0;
	for (let s = 0; s < count; s++) {
		const o = s * 6;
		if (!(bounds[o] <= bounds[o + 3])) continue;
		size[s] = (bounds[o + 3] - bounds[o]) * (bounds[o + 4] - bounds[o + 1]) * (bounds[o + 5] - bounds[o + 2]);
		reach = Math.max(reach, bounds[o + 3] - bounds[o], bounds[o + 4] - bounds[o + 1], bounds[o + 5] - bounds[o + 2]);
		order.push(s);
	}
	// The larger first; of two as large, the one earlier in the scene.
	order.sort((a, b) => size[b] - size[a] || a - b);
	// Two boxes that meet in less than this only touch.
	const least = reach * 1e-6;
	for (let i = 1; i < order.length; i++) {
		const s = order[i];
		const o = s * 6;
		let level = 0;
		for (let j = 0; j < i && level < LEVEL_MOST; j++) {
			const t = order[j];
			if (levels[t] < level) continue;
			const p = t * 6;
			if (bounds[o] < bounds[p + 3] - least && bounds[p] < bounds[o + 3] - least
				&& bounds[o + 1] < bounds[p + 4] - least && bounds[p + 1] < bounds[o + 4] - least
				&& bounds[o + 2] < bounds[p + 5] - least && bounds[p + 2] < bounds[o + 5] - least) level = levels[t] + 1;
		}
		levels[s] = Math.min(LEVEL_MOST, level);
	}
	return levels;
}

/**
 * A scene as surfaces.
 *
 * @param {object[]} shapes  a scene's shapes, as ./scenes.js reads them
 * @param {{sides?: number}} [opts]  how many sides a circle has, where it is
 *   not left to `sidesFor`
 * @returns {object} `{count, sides, origin, half, radius, raised, bounds,
 *   levels, runs, spans, pos, nor, ids, index, segA, segB, segIds}`: `levels`
 *   is `levelsOf`, and `runs` the triangles of each level as a stretch of
 *   `index` -- `{level, first, count}` in numbers of `index` -- for a renderer
 *   that draws a level a little before the one it lies in; `spans` two
 *   numbers a shape, the first of its triangles' corners in `index` and how
 *   many there are, none for a shape that is no solid; `pos` three
 *   numbers a corner in
 *   metres from `origin`; `nor` four bytes a corner, the direction its face
 *   looks in (the fourth nothing); `ids` the shape each corner is of, by its
 *   place in `shapes`; `index` three corners a triangle, anticlockwise seen
 *   from outside; `segA`, `segB` and `segIds` the two ends and the shape of
 *   each edge line; `bounds` six numbers a shape, the least and the most of
 *   it along each axis, NaN for a shape that is no solid; `half` half the
 *   scene's size along each axis, and `radius` half its diagonal
 */
export function sceneMesh(shapes, { sides = sidesFor(shapes) } = {}) {
	const list = shapes ?? [];
	const count = list.length;
	const raised = new Array(count);
	const boxes = new Float64Array(count * 6).fill(NaN);
	const all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
	for (let s = 0; s < count; s++) {
		const r = raisedOf(list[s], sides);
		raised[s] = r;
		if (!r) continue;
		const lo = [Infinity, Infinity, Infinity];
		const hi = [-Infinity, -Infinity, -Infinity];
		for (const [a, b] of r.rings[0]) {
			for (const h of [r.h0, r.h1]) {
				const p = pointOf(r, a, b, h);
				for (let k = 0; k < 3; k++) {
					if (p[k] < lo[k]) lo[k] = p[k];
					if (p[k] > hi[k]) hi[k] = p[k];
				}
			}
		}
		for (let k = 0; k < 3; k++) {
			boxes[s * 6 + k] = lo[k];
			boxes[s * 6 + 3 + k] = hi[k];
			if (lo[k] < all[k]) all[k] = lo[k];
			if (hi[k] > all[3 + k]) all[3 + k] = hi[k];
		}
	}
	const some = all[0] <= all[3];
	const origin = some ? [(all[0] + all[3]) / 2, (all[1] + all[4]) / 2, (all[2] + all[5]) / 2] : [0, 0, 0];
	const half = some ? [(all[3] - all[0]) / 2, (all[4] - all[1]) / 2, (all[5] - all[2]) / 2] : [1, 1, 1];
	const bounds = new Float32Array(count * 6);
	for (let i = 0; i < count * 6; i++) bounds[i] = boxes[i] - origin[i % 3];
	// The shapes are made surfaces level by level, so that the triangles of a level are one stretch.
	const levels = levelsOf(bounds, count);
	const run = (s) => Math.min(levels[s], LEVEL_RUNS - 1);
	const order = Array.from({ length: count }, (_, s) => s).sort((a, b) => run(a) - run(b) || a - b);
	const runs = [];

	const pos = new Grow(Float32Array, 4096);
	const nor = new Grow(Int8Array, 4096);
	const ids = new Grow(Uint16Array, 1024);
	const index = new Grow(Uint32Array, 4096);
	const segA = new Grow(Float32Array, 2048);
	const segB = new Grow(Float32Array, 2048);
	const segIds = new Grow(Uint16Array, 1024);
	let corners = 0;

	/** A corner of the surface: a point, the way its face looks, and its shape. */
	const corner = (p, nx, ny, nz, shape) => {
		pos.room(3);
		pos.a[pos.n++] = p[0] - origin[0];
		pos.a[pos.n++] = p[1] - origin[1];
		pos.a[pos.n++] = p[2] - origin[2];
		nor.room(4);
		nor.a[nor.n++] = Math.round(nx * 127);
		nor.a[nor.n++] = Math.round(ny * 127);
		nor.a[nor.n++] = Math.round(nz * 127);
		nor.a[nor.n++] = 0;
		ids.room(1);
		ids.a[ids.n++] = shape;
		return corners++;
	};
	const triangle = (a, b, c) => {
		index.room(3);
		index.a[index.n++] = a;
		index.a[index.n++] = b;
		index.a[index.n++] = c;
	};
	const edge = (p, q, shape) => {
		segA.room(3);
		segB.room(3);
		for (let k = 0; k < 3; k++) {
			segA.a[segA.n++] = p[k] - origin[k];
			segB.a[segB.n++] = q[k] - origin[k];
		}
		segIds.room(1);
		segIds.a[segIds.n++] = shape;
	};

	// Where each shape's triangles are in `index`, which they are made into one
	// shape after another: for a renderer that draws a few shapes on their own,
	// as one does those it shows what lies behind through, the farthest first.
	const spans = new Uint32Array(count * 2);
	let open = -1;
	const close = () => {
		if (open >= 0) spans[open * 2 + 1] = index.n - spans[open * 2];
	};
	for (const s of order) {
		const r = raised[s];
		if (!r) continue;
		close();
		open = s;
		spans[s * 2] = index.n;
		if (runs[runs.length - 1]?.level !== run(s)) runs.push({ level: run(s), first: index.n, count: 0 });
		const { e1, e2, e3, h0, h1 } = r;
		if (r.crossed) {
			// No inside to tell the outside by: each wall is drawn looking both
			// ways, and each end is what the even-odd rule fills.
			const ring = r.rings[0];
			for (let i = 0, n = ring.length; i < n; i++) {
				const p = ring[i];
				const q = ring[(i + 1) % n];
				const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
				if (!(len > 0)) continue;
				const p0 = pointOf(r, p[0], p[1], h0);
				const q0 = pointOf(r, q[0], q[1], h0);
				const q1 = pointOf(r, q[0], q[1], h1);
				const p1 = pointOf(r, p[0], p[1], h1);
				for (const sign of [1, -1]) {
					const f = [(sign * (q[1] - p[1])) / len, (-sign * (q[0] - p[0])) / len];
					const nx = f[0] * e1[0] + f[1] * e2[0];
					const ny = f[0] * e1[1] + f[1] * e2[1];
					const nz = f[0] * e1[2] + f[1] * e2[2];
					const a = corner(p0, nx, ny, nz, s);
					const b = corner(q0, nx, ny, nz, s);
					const c = corner(q1, nx, ny, nz, s);
					const d = corner(p1, nx, ny, nz, s);
					if (sign > 0) { triangle(a, b, c); triangle(a, c, d); } else { triangle(a, c, b); triangle(a, d, c); }
				}
				edge(p0, q0, s);
				edge(p1, q1, s);
				edge(p0, p1, s);
			}
			const filled = fillOf(r.rings, r.levels);
			for (const [h, way] of [[h1, 1], [h0, -1]]) {
				for (const t of filled) {
					const [a, b, c] = t.map(([x, y]) => corner(pointOf(r, x, y, h), way * e3[0], way * e3[1], way * e3[2], s));
					if (way > 0) triangle(a, b, c); else triangle(a, c, b);
				}
			}
			continue;
		}
		r.rings.forEach((ring, which) => {
			const n = ring.length;
			// The bore's wall looks into the bore: its edges are gone round the other way.
			const sign = which === 0 ? 1 : -1;
			const dirs = new Array(n);
			const faces = new Array(n);
			for (let i = 0; i < n; i++) {
				const p = ring[i];
				const q = ring[(i + 1) % n];
				const dx = q[0] - p[0];
				const dy = q[1] - p[1];
				const len = Math.hypot(dx, dy);
				dirs[i] = len > 0 ? [dx / len, dy / len] : null;
				faces[i] = len > 0 ? [(sign * dy) / len, (-sign * dx) / len] : null;
			}
			// At each point of the ring: the one direction a smooth wall looks in, or none at a crease.
			const smooth = new Array(n);
			for (let i = 0; i < n; i++) {
				const a = dirs[(i + n - 1) % n];
				const b = dirs[i];
				smooth[i] = null;
				if (!a || !b || a[0] * b[0] + a[1] * b[1] <= SMOOTH_COS) continue;
				const fa = faces[(i + n - 1) % n];
				const fb = faces[i];
				const len = Math.hypot(fa[0] + fb[0], fa[1] + fb[1]);
				if (len > 0) smooth[i] = [(fa[0] + fb[0]) / len, (fa[1] + fb[1]) / len];
			}
			const looking = (f) => [f[0] * e1[0] + f[1] * e2[0], f[0] * e1[1] + f[1] * e2[1], f[0] * e1[2] + f[1] * e2[2]];
			for (let i = 0; i < n; i++) {
				if (!faces[i]) continue;
				const j = (i + 1) % n;
				const p0 = pointOf(r, ring[i][0], ring[i][1], h0);
				const q0 = pointOf(r, ring[j][0], ring[j][1], h0);
				const q1 = pointOf(r, ring[j][0], ring[j][1], h1);
				const p1 = pointOf(r, ring[i][0], ring[i][1], h1);
				const np = looking(smooth[i] ?? faces[i]);
				const nq = looking(smooth[j] ?? faces[i]);
				const a = corner(p0, np[0], np[1], np[2], s);
				const b = corner(q0, nq[0], nq[1], nq[2], s);
				const c = corner(q1, nq[0], nq[1], nq[2], s);
				const d = corner(p1, np[0], np[1], np[2], s);
				if (sign > 0) { triangle(a, b, c); triangle(a, c, d); } else { triangle(a, c, b); triangle(a, d, c); }
				edge(p0, q0, s);
				edge(p1, q1, s);
				if (!smooth[i]) edge(p0, p1, s);
			}
		});
		// The two ends: the figure itself, looking along the raising and against it.
		const flat = r.rings.length > 1 && r.rings[1].length === r.rings[0].length ? [...r.rings[0], ...r.rings[1]] : r.rings[0];
		const ends = endOf(r.rings);
		for (const [h, way] of [[h1, 1], [h0, -1]]) {
			const first = corners;
			for (const [a, b] of flat) corner(pointOf(r, a, b, h), way * e3[0], way * e3[1], way * e3[2], s);
			for (let t = 0; t < ends.length; t += 3) {
				if (way > 0) triangle(first + ends[t], first + ends[t + 1], first + ends[t + 2]);
				else triangle(first + ends[t], first + ends[t + 2], first + ends[t + 1]);
			}
		}
	}

	close();

	return {
		count,
		sides,
		origin,
		half,
		radius: Math.hypot(half[0], half[1], half[2]),
		raised,
		bounds,
		levels,
		runs: runs.map((span, i) => ({ ...span, count: (runs[i + 1]?.first ?? index.n) - span.first })).filter((span) => span.count > 0),
		spans,
		pos: pos.done(),
		nor: nor.done(),
		ids: ids.done(),
		index: index.done(),
		segA: segA.done(),
		segB: segB.done(),
		segIds: segIds.done(),
	};
}

// --- cut ---------------------------------------------------------------------------------

/** A convex ring kept where `value(point)` is no less than `least`. */
function keptAbove(ring, value, least) {
	const out = [];
	for (let i = 0, n = ring.length; i < n; i++) {
		const p = ring[i];
		const q = ring[(i + 1) % n];
		const vp = value(p) - least;
		const vq = value(q) - least;
		if (vp >= 0) out.push(p);
		if ((vp >= 0) !== (vq >= 0)) {
			const t = vp / (vp - vq);
			out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
		}
	}
	return out;
}

/**
 * Where a plane across one of the scene's axes cuts a raised figure: the
 * face it makes, as triangles, and the lines round it.
 *
 * @param {object} r  `raisedOf`
 * @param {0|1|2} axis  the axis the plane is across: east, north or up
 * @param {number} at  where along it, in the scene's metres
 * @returns {{triangles: number[][][], lines: number[][][]}|null} points in
 *   the scene's metres; null where the plane misses it
 */
export function sectionOf(r, axis, at) {
	const tiny = 1e-9;
	const along = r.e3[axis];
	const d = at - r.o[axis];
	const triangles = [];
	const lines = [];
	if (Math.abs(along) > 1 - tiny) {
		// Across the raising: the figure itself, at that level.
		const h = d / along;
		if (!(h >= r.h0 && h <= r.h1)) return null;
		for (const t of fillOf(r.rings, r.levels)) triangles.push(t.map(([a, b]) => pointOf(r, a, b, h)));
		for (const ring of r.rings) {
			for (let i = 0, n = ring.length; i < n; i++) {
				const p = ring[i];
				const q = ring[(i + 1) % n];
				lines.push([pointOf(r, p[0], p[1], h), pointOf(r, q[0], q[1], h)]);
			}
		}
		return triangles.length ? { triangles, lines } : null;
	}
	const na = r.e1[axis];
	const nb = r.e2[axis];
	if (Math.abs(along) < tiny) {
		// Along the raising: a line across the figure, and what it passes
		// through raised from end to end.
		const crossings = [];
		for (const ring of r.rings) {
			for (let i = 0, n = ring.length; i < n; i++) {
				const p = ring[i];
				const q = ring[(i + 1) % n];
				const dp = na * p[0] + nb * p[1] - d;
				const dq = na * q[0] + nb * q[1] - d;
				// Half open, so a corner on the line is counted once.
				if ((dp <= 0) === (dq <= 0)) continue;
				const t = dp / (dp - dq);
				crossings.push(-nb * (p[0] + t * (q[0] - p[0])) + na * (p[1] + t * (q[1] - p[1])));
			}
		}
		crossings.sort((a, b) => a - b);
		for (let i = 0; i + 1 < crossings.length; i += 2) {
			const [s0, s1] = [crossings[i], crossings[i + 1]];
			if (!(s1 > s0)) continue;
			const pa = [d * na - s0 * nb, d * nb + s0 * na];
			const pb = [d * na - s1 * nb, d * nb + s1 * na];
			const a0 = pointOf(r, pa[0], pa[1], r.h0);
			const b0 = pointOf(r, pb[0], pb[1], r.h0);
			const b1 = pointOf(r, pb[0], pb[1], r.h1);
			const a1 = pointOf(r, pa[0], pa[1], r.h1);
			triangles.push([a0, b0, b1], [a0, b1, a1]);
			lines.push([a0, b0], [b0, b1], [b1, a1], [a1, a0]);
		}
		return triangles.length ? { triangles, lines } : null;
	}
	// At an angle to the raising, which only a lying cylinder or ring is cut
	// at: each point of its circle where the plane meets the line raised from
	// it, as far as that is between the two ends.
	const level = ([a, b]) => (d - na * a - nb * b) / along;
	const kept = [];
	for (const ring of r.rings) {
		let part = keptAbove(ring, level, r.h0);
		part = keptAbove(part, (p) => -level(p), -r.h1);
		if (part.length >= 3) kept.push(part);
	}
	if (!kept.length) return null;
	const lift = (p) => pointOf(r, p[0], p[1], level(p));
	for (const t of fillOf(kept)) triangles.push(t.map(lift));
	for (const ring of kept) {
		for (let i = 0, n = ring.length; i < n; i++) lines.push([lift(ring[i]), lift(ring[(i + 1) % n])]);
	}
	return triangles.length ? { triangles, lines } : null;
}

const areaOfTriangle = ([a, b, c]) => {
	const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
	return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
};

/**
 * The faces a plane makes of a scene: where it cuts each shape, the larger
 * first -- a section of barriers inside each other is the outer with the
 * inner over it, as on a flat picture (`pictureOf` in ./scenegeom.js) -- and
 * the lines round them.
 *
 * @param {object} mesh  `sceneMesh`
 * @param {0|1|2} axis
 * @param {number} at  in the scene's metres
 * @returns {object} `{axis, at, pos, ids, areas, segA, segB, segIds}`: `pos`
 *   three numbers a corner from the mesh's `origin`, three corners a
 *   triangle; `areas` what the plane cuts of each shape, in square metres
 */
export function cutMesh(mesh, axis, at) {
	const { origin, bounds, raised, count } = mesh;
	const cut = [];
	const areas = new Float64Array(count);
	const where = at - origin[axis];
	for (let s = 0; s < count; s++) {
		const r = raised[s];
		if (!r || !(bounds[s * 6 + axis] <= where + 1e-6 && bounds[s * 6 + 3 + axis] >= where - 1e-6)) continue;
		const sec = sectionOf(r, axis, at);
		if (!sec) continue;
		let area = 0;
		for (const t of sec.triangles) area += areaOfTriangle(t);
		areas[s] = area;
		cut.push({ s, sec, area });
	}
	cut.sort((a, b) => b.area - a.area || a.s - b.s);
	let corners = 0;
	let lines = 0;
	for (const c of cut) { corners += c.sec.triangles.length * 3; lines += c.sec.lines.length; }
	const pos = new Float32Array(corners * 3);
	const ids = new Uint16Array(corners);
	const segA = new Float32Array(lines * 3);
	const segB = new Float32Array(lines * 3);
	const segIds = new Uint16Array(lines);
	let i = 0;
	let j = 0;
	for (const c of cut) {
		for (const t of c.sec.triangles) {
			for (const p of t) {
				pos[i * 3] = p[0] - origin[0];
				pos[i * 3 + 1] = p[1] - origin[1];
				pos[i * 3 + 2] = p[2] - origin[2];
				ids[i++] = c.s;
			}
		}
		for (const [p, q] of c.sec.lines) {
			for (let k = 0; k < 3; k++) {
				segA[j * 3 + k] = p[k] - origin[k];
				segB[j * 3 + k] = q[k] - origin[k];
			}
			segIds[j++] = c.s;
		}
	}
	return { axis, at, pos, ids, areas, segA, segB, segIds };
}
