/**
 * A scene as cells: every shape as the bricks and the wedges that fill it.
 *
 * A picture needs a shape's surface (./scenemesh.js). A program that draws a
 * scene itself -- that cuts it wherever its user puts a plane, hides a part
 * of it, or adds up what a region holds -- needs what is inside the surface
 * too, and takes it as cells: solid pieces with their corners named. The
 * files such programs open are written from what is made here
 * (../io/scenefiles.js).
 *
 * **Every form is a figure raised** (`raisedOf`), so its cells are the pieces
 * of that figure, raised:
 *
 *   - a box is one brick;
 *   - a cylinder is a wedge a side of its circle, about its axis;
 *   - a ring is a brick a side, between its two circles; and
 *   - an outline is a wedge a triangle of its figure.
 *
 * A brick has eight corners and a wedge six, and both are among the handful
 * of cells every such program knows, convex and flat-sided: none of them has
 * to be told what a face of many corners is.
 *
 * **The cells of a shape hold what the shape holds.** A circle is written as
 * a polygon, and a polygon drawn inside its circle is smaller than it: by a
 * tenth at eight sides, by a hundredth at twenty-four. A program that
 * multiplies a concentration by a cell's volume would come that much short.
 * So the polygon here is the one *as large as* its circle, a little wider at
 * its corners, and the cells of every shape add up to the shape's own volume
 * (`volumeOf` in ./scenegeom.js).
 *
 * **A cell's corners are in one order**: the corners of its lower face --
 * lower along the raising -- anticlockwise as seen from the upper, and then
 * the upper face's, each over the one below it. A writer turns that into its
 * format's own order.
 *
 * **Kept where they are.** A picture's surfaces are written about the
 * scene's middle, for a graphics card's single precision. These are for
 * programs that count in double, and for people who will read coordinates off
 * them: they stay in the scene's own metres.
 *
 * Pure: numbers in, typed arrays out.
 */

import { cross2, fillOf } from './scenegeom.js';
import { raisedOf, earsOf } from './scenemesh.js';

/** How many corners a brick has, and a wedge: which is how a cell says what it is. */
export const BRICK = 8;
export const WEDGE = 6;

/**
 * How many sides a circle has in cells. Every side of a round shape is a
 * cell, and what a cell holds is written again for every time of a run: so
 * fewer than on a picture, and fewer still as round shapes multiply.
 */
export function cellSides(shapes) {
	let round = 0;
	for (const s of shapes ?? []) if (s.form === 'cylinder' || s.form === 'ring') round++;
	if (round <= 300) return 24;
	if (round <= 1200) return 16;
	if (round <= 3000) return 12;
	return 8;
}

/** Three numbers to a point, as many points as are asked for. */
class Points {
	constructor() {
		this.a = new Float64Array(3 * 1024);
		this.n = 0;
	}

	/** Adds the point of a raised figure and gives its number. */
	add(r, a, b, h) {
		if (3 * this.n + 3 > this.a.length) {
			const next = new Float64Array(this.a.length * 2);
			next.set(this.a);
			this.a = next;
		}
		const o = 3 * this.n;
		this.a[o] = r.o[0] + a * r.e1[0] + b * r.e2[0] + h * r.e3[0];
		this.a[o + 1] = r.o[1] + a * r.e1[1] + b * r.e2[1] + h * r.e3[1];
		this.a[o + 2] = r.o[2] + a * r.e1[2] + b * r.e2[2] + h * r.e3[2];
		return this.n++;
	}
}

/**
 * The volume of a cell, from its corners: of a wedge, or of a brick as the
 * two wedges either of its lower face's diagonals makes of it. Positive for a
 * cell whose corners are in the order this file writes them in.
 *
 * @param {Float64Array|number[]} points  three numbers a point
 * @param {ArrayLike<number>} corners  six or eight numbers of points
 */
export function cellVolume(points, corners) {
	if (corners.length === BRICK) {
		const [a, b, c, d, e, f, g, h] = corners;
		return cellVolume(points, [a, b, c, e, f, g]) + cellVolume(points, [a, c, d, e, g, h]);
	}
	// A wedge is three pyramids on a corner, and a pyramid a triple product.
	const p = (i) => [points[3 * i], points[3 * i + 1], points[3 * i + 2]];
	const [a, b, c, d, e, f] = Array.from(corners, p);
	const six = (o, u, v, w) => {
		const [ux, uy, uz] = [u[0] - o[0], u[1] - o[1], u[2] - o[2]];
		const [vx, vy, vz] = [v[0] - o[0], v[1] - o[1], v[2] - o[2]];
		const [wx, wy, wz] = [w[0] - o[0], w[1] - o[1], w[2] - o[2]];
		return ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx);
	};
	return (six(a, b, c, d) + six(b, c, d, e) + six(c, d, e, f)) / 6;
}

/**
 * A scene as cells.
 *
 * @param {object[]} shapes  a scene's shapes, as ./scenes.js reads them
 * @param {{sides?: number}} [opts]  how many sides a circle has, where it is
 *   not left to `cellSides`
 * @returns {object} `{count, sides, points, corners, starts, of, cells}`:
 *   `points` three numbers a point, in the scene's metres; `corners` the
 *   corners of every cell one after another, each the number of a point;
 *   `starts` where each cell's corners begin in `corners`, with the end of
 *   the last after them, so that a cell of eight is a brick and one of six a
 *   wedge; `of` the shape each cell is of, by its place in `shapes`; `cells`
 *   how many there are. A shape that is no solid has none. No point is
 *   shared between two shapes.
 */
export function sceneCells(shapes, { sides = cellSides(shapes) } = {}) {
	const list = shapes ?? [];
	const points = new Points();
	const corners = [];
	const starts = [0];
	const of = [];
	const cell = (s, ids) => {
		for (const id of ids) corners.push(id);
		starts.push(corners.length);
		of.push(s);
	};
	list.forEach((shape, s) => {
		const r = raisedOf(shape, sides);
		if (!r) return;
		const [h0, h1] = [r.h0, r.h1];
		// A ring of the figure as points, at the lower level and at the upper.
		const raised = (ring) => [ring.map(([a, b]) => points.add(r, a, b, h0)), ring.map(([a, b]) => points.add(r, a, b, h1))];
		if (r.crossed) {
			// What the even-odd rule fills of a line that crosses itself, in triangles with corners of their own.
			const seen = new Map();
			const at = ([a, b], h, level) => {
				const key = `${a},${b},${level}`;
				if (!seen.has(key)) seen.set(key, points.add(r, a, b, h));
				return seen.get(key);
			};
			for (const t of fillOf(r.rings, r.levels)) {
				if (!(cross2(t[0], t[1], t[2]) > 0)) continue;
				cell(s, [...t.map((p) => at(p, h0, 0)), ...t.map((p) => at(p, h1, 1))]);
			}
			return;
		}
		const round = shape.form === 'cylinder' || shape.form === 'ring';
		// A circle's polygon made as large as the circle, about its middle.
		const full = (ring) => {
			if (!round) return ring;
			const m = ring.length;
			const k = Math.sqrt((2 * Math.PI) / (m * Math.sin((2 * Math.PI) / m)));
			let [ca, cb] = [0, 0];
			for (const [a, b] of ring) { ca += a / m; cb += b / m; }
			return ring.map(([a, b]) => [ca + (a - ca) * k, cb + (b - cb) * k]);
		};
		const outer = full(r.rings[0]);
		const n = outer.length;
		if (r.rings[1]) {
			// Between two circles of as many sides: a brick a side.
			const inner = full(r.rings[1]);
			if (inner.length !== n) return;
			const [lo, hi] = raised(outer);
			const [li, ui] = raised(inner);
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				cell(s, [lo[i], lo[j], li[j], li[i], hi[i], hi[j], ui[j], ui[i]]);
			}
			return;
		}
		if (shape.form === 'box' && n === 4) {
			const [lo, hi] = raised(outer);
			cell(s, [...lo, ...hi]);
			return;
		}
		const [lo, hi] = raised(outer);
		if (shape.form === 'cylinder') {
			// About the middle, which is a point of its own: a wedge a side, none of them a sliver.
			let [ca, cb] = [0, 0];
			for (const [a, b] of outer) { ca += a / n; cb += b / n; }
			const c0 = points.add(r, ca, cb, h0);
			const c1 = points.add(r, ca, cb, h1);
			for (let i = 0; i < n; i++) {
				const j = (i + 1) % n;
				cell(s, [c0, lo[i], lo[j], c1, hi[i], hi[j]]);
			}
			return;
		}
		// An outline: a wedge on every triangle of its figure, of the figure's own corners.
		const ears = earsOf(outer);
		for (let t = 0; t < ears.length; t += 3) {
			const [i, j, k] = [ears[t], ears[t + 1], ears[t + 2]];
			if (!(cross2(outer[i], outer[j], outer[k]) > 0)) continue;
			cell(s, [lo[i], lo[j], lo[k], hi[i], hi[j], hi[k]]);
		}
	});
	return {
		count: list.length,
		sides,
		points: points.a.slice(0, 3 * points.n),
		corners: Uint32Array.from(corners),
		starts: Uint32Array.from(starts),
		of: Uint32Array.from(of),
		cells: of.length,
	};
}
