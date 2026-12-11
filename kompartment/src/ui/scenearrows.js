/**
 * Arrows on a picture of a scene: what moves between its shapes, as the run
 * has it (../sim/sceneflows.js), each arrow as wide as what it carries at the
 * time on show.
 *
 * Three things are settled here, each on its own. **Which arrows there are**
 * (`arrowRoutes`): one between a pair of shapes for the net flux between them,
 * or one each way, and the same for what leaves the scene or enters it. That
 * is the run's, and does not change as the time moves. **Where each goes**
 * (`placeRoutes`): that is the picture's, and is kept while the picture
 * stands, as is **which of them it draws** (`chooseRoutes`): those whose
 * shapes are large enough on it to carry one, or the largest so many of those.
 * **How wide each is now** (`widthOf`, `arrowsAt`), and **what is said of it**
 * (`arrowText`).
 *
 * **Where an arrow goes.** Shapes that meet along the straight line between
 * where each is seen are joined by a short arrow across where they meet,
 * square to the edge they share. Others by an arrow from where one is seen
 * towards where the other is, along a gentle bow to its right -- so that the
 * two ways between one pair, or several arrows into one shape, stay apart --
 * and only over what lies between the two: it starts where it leaves the one
 * and its head is where it reaches the other. What leaves the scene is a short
 * arrow out through the shape's edge, square to it, away from the middle of
 * the picture -- or the nearest way round, where another shape lies that way
 * -- and what enters it one in. Each is asked of what the picture shows where
 * (`seen`), which a flat picture and one in three dimensions both answer: an
 * arrow to a shape that is hidden from where the picture is seen is not drawn,
 * and the strip says so.
 *
 * Painted with no more of a canvas than an `SvgCanvas` has, as the rest of a
 * picture is (./scenepaint.js): an outline filled in the ink of the page's
 * text, edged in the ground's colour so that it stands off whatever it lies
 * on.
 */

import { positionOn, amountText, rateUnit } from './holdings.js';
import { OUTSIDE } from '../sim/flows.js';

/** The narrowest and the widest an arrow's shaft is drawn, in pixels. */
export const ARROW_THIN = 1.5;
export const ARROW_THICK = 10;

/** How far apart the points looked at along a line are, in pixels. */
const STEP = 3;

/** How far an arrow between two shapes bows to its right, as a part of how far apart they are seen. */
const BOW = 0.12;

/** How far an arrow each way is set to its right, in pixels: its pair lies as far to the other side. */
const SIDE = ARROW_THICK / 2 + 2;

/** How wide a key's arrow is drawn, in pixels. */
const KEY_GLYPH = 64;

/**
 * How large the shapes a picture's arrows join are, in pixels across at
 * their median, for the arrows to be drawn at their full size: on smaller
 * ones they are drawn smaller -- every arrow of a picture alike, so that a
 * width still says how much an arrow carries against another.
 */
export const FULL_SHAPE = 80;

/** The least share of their full size a picture's arrows are drawn at (`arrowFit`). */
export const LEAST_FIT = 0.15;

/**
 * How large, in pixels across, each shape an arrow joins has to be on a
 * picture for the arrow to be drawn there (`chooseRoutes`): one at the least
 * size the arrows are drawn at, `LEAST_FIT` of `FULL_SHAPE`.
 */
export const LEAST_SHAPE = LEAST_FIT * FULL_SHAPE;

/** The thinnest a shaft is drawn, at any size of the arrows. */
export const ARROW_FLOOR = 0.75;

/**
 * The size a picture's arrows are drawn at, as a share of their full size:
 * from how large the shapes they join are on it -- the median of each one's
 * size across, the square root of the box it is seen in -- against
 * `FULL_SHAPE`. Nought where that is under `LEAST_FIT`, which for the arrows
 * `chooseRoutes` keeps it never is. One where no shape an arrow joins is
 * seen.
 *
 * @param {object[]} routes  `arrowRoutes`
 * @param {Map<string, {box: number[]}>} parts  what the picture shows of
 *   each shape, by its id: the box it is seen in, `[left, top, right, bottom]`
 */
export function arrowFit(routes, parts) {
	const sizes = [];
	const counted = new Set();
	for (const r of routes) {
		for (const id of [r.a, r.b]) {
			if (id == null || counted.has(id)) continue;
			counted.add(id);
			const box = parts.get(id)?.box;
			if (!box) continue;
			const w = box[2] - box[0];
			const h = box[3] - box[1];
			if (w > 0 && h > 0) sizes.push(Math.sqrt(w * h));
		}
	}
	if (!sizes.length) return 1;
	sizes.sort((x, y) => x - y);
	const fit = Math.min(1, sizes[Math.floor(sizes.length / 2)] / FULL_SHAPE);
	return fit < LEAST_FIT ? 0 : fit;
}

/**
 * How large an arrow's shapes are on a picture, in pixels across: the smaller
 * of the two it joins -- the one, for what leaves the scene or enters it --
 * each the square root of the box it is seen in. Null where a shape at an end
 * is not seen: hidden from the view, which is said apart from too small.
 *
 * @param {{a: string|null, b: string|null}} route
 * @param {Map<string, {box: number[]}>} parts  as `arrowFit` takes them
 */
export function routeSize(route, parts) {
	let least = Infinity;
	for (const id of [route.a, route.b]) {
		if (id == null) continue;
		const box = parts.get(id)?.box;
		if (!box) return null;
		const w = box[2] - box[0];
		const h = box[3] - box[1];
		least = Math.min(least, w > 0 && h > 0 ? Math.sqrt(w * h) : 0);
	}
	return least === Infinity ? null : least;
}

/**
 * Which of a picture's arrows it draws, decided arrow by arrow: each whose
 * shapes are large enough on it to carry one, at least `LEAST_SHAPE` across
 * (`routeSize`) -- or of those the largest `most` -- and the size they are all
 * drawn at, from the shapes those join (`arrowFit`), every one alike so that
 * a width still says how much one carries against another. An arrow with a
 * shape at an end hidden from the view is not drawn either. A section of
 * caissons in a vault draws the arrows between the caissons, the vault and
 * the rock, and leaves out those between the small shapes inside, rather than
 * leaving out all of them for the many small ones.
 *
 * @param {object[]} routes  `arrowRoutes`
 * @param {Map<string, {box: number[]}>} parts  as `arrowFit` takes them
 * @param {number} [most]  the largest so many, as `largestRoutes`; nought for all
 * @returns {{routes: object[], fit: number, small: number, hidden: number, cut: number}}
 *   `routes` those to draw, at `fit` of their full size -- nought where every
 *   arrow seen is too small -- and how many are not: too `small` on the
 *   picture, `hidden` from the view, `cut` as smaller than the largest so many
 */
export function chooseRoutes(routes, parts, most = 0) {
	const fitting = [];
	let small = 0;
	let hidden = 0;
	for (const r of routes) {
		const size = routeSize(r, parts);
		if (size == null) hidden++;
		else if (size < LEAST_SHAPE) small++;
		else fitting.push(r);
	}
	const chosen = largestRoutes(fitting, most);
	const fit = chosen.length ? arrowFit(chosen, parts) : (small ? 0 : 1);
	return { routes: chosen, fit, small, hidden, cut: fitting.length - chosen.length };
}

/**
 * The largest `most` of a picture's arrows, by the most each carries at any
 * time of the run either way, in the order they came; every one where `most`
 * is nought or there are no more. By the run, not the time on show, so that
 * the same arrows are drawn at every time.
 */
export function largestRoutes(routes, most) {
	if (!(most > 0) || routes.length <= most) return routes;
	const peak = (r) => {
		let top = 0;
		for (let k = 0; k < r.series.length; k++) {
			const v = Math.abs(r.series[k]);
			if (v > top && v !== Infinity) top = v;
		}
		return top;
	};
	const keep = new Set(routes.map((r, i) => [peak(r), i])
		.sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, most).map(([, i]) => i));
	return routes.filter((_, i) => keep.has(i));
}

/** How long a short arrow -- across where two shapes meet, or through an edge -- is at a width. */
export function shortLength(w) {
	return 20 + 2.6 * w;
}

/** The head of an arrow at a width: how long it is, and how far it reaches to either side of the line. */
export function headOf(w) {
	return { long: 6 + 1.7 * w, half: 3.2 + 1.15 * w };
}

/**
 * The arrows a reading makes, drawn one way: each with the series it is drawn
 * by, which for a net arrow is signed -- positive from `a` to `b`, or out of
 * the scene where `b` is none.
 *
 * @param {object|null} reading  `sceneFlows`'s answer
 * @param {'net'|'each'} mode
 * @param {string[]} order  the shapes' ids in the scene's order, which says
 *   which end of a pair its net arrow is reckoned from
 * @returns {Array<{key: string, a: string|null, b: string|null, series: Float64Array, there: object|null, back: object|null}>}
 *   `there` and `back` the reading's arrows each way, as far as there are
 *   two; one each way has only `there`
 */
export function arrowRoutes(reading, mode, order = []) {
	const flows = reading?.arrows ?? [];
	if (mode === 'each') {
		return flows.map((f) => ({
			key: `${f.from ?? ''}>${f.to ?? ''}`, a: f.from, b: f.to, series: f.series, there: f, back: null,
		}));
	}
	const rank = new Map(order.map((id, i) => [id, i]));
	const pairs = new Map();
	for (const f of flows) {
		let forward;
		let a;
		let b = null;
		if (f.from != null && f.to != null) {
			// The two ways between a pair one arrow, reckoned from the one first in the
			// scene; from the one first by name, of two that are not in it.
			const ra = rank.get(f.from) ?? Infinity;
			const rb = rank.get(f.to) ?? Infinity;
			forward = ra < rb || (ra === rb && String(f.from) <= String(f.to));
			[a, b] = forward ? [f.from, f.to] : [f.to, f.from];
		} else {
			// What leaves a shape's edge and what enters it make one arrow, reckoned outwards.
			forward = f.from != null;
			a = forward ? f.from : f.to;
		}
		const key = `${a ?? ''}>${b ?? ''}`;
		let r = pairs.get(key);
		if (!r) {
			r = { key, a, b, series: null, there: null, back: null };
			pairs.set(key, r);
		}
		if (forward) r.there = f;
		else r.back = f;
	}
	const out = [];
	for (const r of pairs.values()) {
		const T = (r.there ?? r.back).series.length;
		const series = new Float64Array(T);
		for (let k = 0; k < T; k++) series[k] = (r.there ? r.there.series[k] : 0) - (r.back ? r.back.series[k] : 0);
		out.push({ ...r, series });
	}
	return out;
}

/** The most an arrow carries at any time of the run, by size: what the widths are drawn up to. */
export function topOf(routes) {
	let top = 0;
	for (const r of routes) {
		for (let k = 0; k < r.series.length; k++) {
			const v = Math.abs(r.series[k]);
			if (v > top && v !== Infinity) top = v;
		}
	}
	return top;
}

/**
 * The output time an arrow carries the most at, by size -- either way, for a
 * net arrow -- the first where it carries that most twice: where a picture of
 * peaks draws it. -1 for one that never carries anything that is a number.
 */
export function peakStep(series) {
	let k = -1;
	let most = 0;
	const n = series?.length ?? 0;
	for (let i = 0; i < n; i++) {
		const v = Math.abs(series[i]);
		if (!Number.isFinite(v)) continue;
		if (k < 0 || v > most) {
			most = v;
			k = i;
		}
	}
	return k;
}

/**
 * The width an arrow is drawn at for what it carries, on a scale: null for
 * one that carries nothing now, or no number, which is not drawn.
 */
export function widthOf(scale, value) {
	if (value == null || !Number.isFinite(value) || value === 0 || scale.empty) return null;
	const p = positionOn(scale, value);
	return Math.round((ARROW_THIN + (ARROW_THICK - ARROW_THIN) * p) * 100) / 100;
}

// --- where each goes ---------------------------------------------------------

/**
 * A point where a shape is seen: the middle of what is seen of it, or the
 * nearest place to that which is the shape's. Null for a shape that is not
 * seen at all.
 *
 * @param {{box: number[], spot: number[]|null, seen: (x: number, y: number) => boolean}|undefined} part
 */
export function seenSpot(part) {
	if (!part) return null;
	const { box, spot, seen } = part;
	if (spot && seen(spot[0], spot[1])) return spot;
	const [x0, y0, x1, y1] = box;
	const mx = spot?.[0] ?? (x0 + x1) / 2;
	const my = spot?.[1] ?? (y0 + y1) / 2;
	const near = (p, q) => Math.hypot(p[0] - mx, p[1] - my) - Math.hypot(q[0] - mx, q[1] - my);
	const tries = [];
	for (let a = 1; a < 12; a++) {
		for (let b = 1; b < 12; b++) tries.push([x0 + ((x1 - x0) * a) / 12, y0 + ((y1 - y0) * b) / 12]);
	}
	tries.sort(near);
	const found = tries.find(([x, y]) => seen(x, y));
	if (found) return found;
	// A sliver -- a ring's wall seen edge on -- that the twelfths fall either side of.
	const step = Math.max(1, Math.sqrt(((x1 - x0) * (y1 - y0)) / 40000));
	let best = null;
	for (let y = y0 + step / 2; y < y1; y += step) {
		for (let x = x0 + step / 2; x < x1; x += step) {
			if (seen(x, y) && (!best || near([x, y], best) < 0)) best = [x, y];
		}
	}
	return best;
}

/** The boundary between where `inside` holds and where it does not, between two places along a line. */
function refine(inside, lo, hi) {
	for (let i = 0; i < 12; i++) {
		const mid = (lo + hi) / 2;
		if (inside(mid)) lo = mid;
		else hi = mid;
	}
	return (lo + hi) / 2;
}

/** How far round a point on an edge its two sides are looked for, in pixels. */
const ROUND = 6;

/** How many points round it are looked at. */
const ROUNDS = 32;

/**
 * The way across a shape's edge at a point, square to it, out of the shape --
 * `inside` says where it is -- and how far the edge is from straight there:
 * how many of the points round it lie on the other side of the straight edge
 * square to that way, which a corner has some of. Null where the point has
 * not the shape on one side and something else on the other.
 */
function squareTo(inside, c) {
	const round = [];
	let ax = 0;
	let ay = 0;
	let na = 0;
	let bx = 0;
	let by = 0;
	let nb = 0;
	for (let i = 0; i < ROUNDS; i++) {
		const x = c[0] + ROUND * Math.cos((2 * i * Math.PI) / ROUNDS);
		const y = c[1] + ROUND * Math.sin((2 * i * Math.PI) / ROUNDS);
		const is = inside(x, y);
		round.push([x, y, is]);
		if (is) {
			ax += x;
			ay += y;
			na++;
		} else {
			bx += x;
			by += y;
			nb++;
		}
	}
	if (!na || !nb) return null;
	const ux = bx / nb - ax / na;
	const uy = by / nb - ay / na;
	const l = Math.hypot(ux, uy);
	if (!(l > 1e-9)) return null;
	const u = [ux / l, uy / l];
	let misfit = 0;
	for (const [x, y, is] of round) if ((x - c[0]) * u[0] + (y - c[1]) * u[1] > 0 === is) misfit++;
	return { u, misfit };
}

/**
 * The way across where two shapes meet, from the first into the second:
 * square to whichever of the two has the straighter edge there -- a shape
 * set in a corner of another meets it along the inner one's straight side.
 * `d` where neither can say.
 */
function across(A, B, c, d) {
	const out = squareTo(A.seen, c);
	const back = squareTo(B.seen, c);
	const into = back && { u: [-back.u[0], -back.u[1]], misfit: back.misfit };
	if (out && (!into || out.misfit <= into.misfit)) return out.u;
	return into ? into.u : d;
}

/**
 * The middle of an edge, from a point on it: followed each way along it for
 * as long as `from` holds on one side of it and `into` on the other -- the
 * edge two shapes share, or the part of a shape's edge with nothing beyond
 * it -- so that an arrow across it stands in the middle of it.
 */
function middleOf(from, into, c, u) {
	const t = [-u[1], u[0]];
	// The point of the edge on the line across it through a point, if the edge is there.
	const onEdge = (q) => {
		const a = [q[0] - u[0] * ROUND, q[1] - u[1] * ROUND];
		const b = [q[0] + u[0] * ROUND, q[1] + u[1] * ROUND];
		if (!from(a[0], a[1]) || !into(b[0], b[1])) return null;
		let lo = 0;
		let hi = 1;
		for (let i = 0; i < 6; i++) {
			const mid = (lo + hi) / 2;
			if (from(a[0] + (b[0] - a[0]) * mid, a[1] + (b[1] - a[1]) * mid)) lo = mid;
			else hi = mid;
		}
		const s = (lo + hi) / 2;
		return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
	};
	const ways = [[], []];
	for (const [w, sign] of [[0, 1], [1, -1]]) {
		let q = c;
		for (let i = 0; i < 400; i++) {
			const next = onEdge([q[0] + t[0] * sign * STEP, q[1] + t[1] * sign * STEP]);
			if (!next) break;
			ways[w].push(next);
			q = next;
		}
	}
	const edge = [...ways[1].reverse(), c, ...ways[0]];
	return edge[Math.floor(edge.length / 2)];
}

/**
 * Where a line from one shape to another leaves the first and reaches the
 * second, as places along it from 0 to 1. Null where one of the two covers it
 * all: they are seen one over the other.
 *
 * @param {(s: number) => number[]} at  the line's point at a place along it
 * @param {number} N  how many steps it is looked at in
 */
function crossing(A, B, at, N) {
	const inA = (s) => {
		const p = at(s);
		return A.seen(p[0], p[1]);
	};
	const inB = (s) => {
		const p = at(s);
		return B.seen(p[0], p[1]);
	};
	// Where it leaves the first: after the last point of it that is the first
	// shape's, counted from its start. Set to the right, an arrow each way may
	// begin off its shape, and then begins where it is.
	let sE = 0;
	if (inA(0)) {
		let j = 1;
		while (j <= N && inA(j / N)) j++;
		if (j > N) return null;
		sE = refine(inA, (j - 1) / N, j / N);
	}
	let sN = 1;
	if (inB(1)) {
		let j = N - 1;
		while (j >= 0 && inB(j / N)) j--;
		if (j < 0) return null;
		sN = refine((s) => !inB(s), j / N, (j + 1) / N);
	}
	return { sE, sN };
}

/**
 * Where an arrow from one shape to another goes, or null where it cannot be
 * drawn: one of the two is not seen, or they are seen one over the other.
 *
 * Shapes that meet along the straight line between them are joined by a
 * short arrow across where they do, square to the edge they share. Others by
 * a bow to the right, over only what lies between the two.
 *
 * @returns {{c: number[], u: number[], gap: number, points: number[][]|null}|null}
 *   `points` the bow from where it leaves the first to where it reaches the
 *   second, `gap` how long that is; `c` and `u` the middle of it and the way
 *   it runs there, about which a short arrow is drawn where the gap is too
 *   short for a long one
 */
function between(A, B, P, Q, side) {
	if (!A || !B || !P || !Q) return null;
	let dx = Q[0] - P[0];
	let dy = Q[1] - P[1];
	const L = Math.hypot(dx, dy);
	if (L < 2) return null;
	dx /= L;
	dy /= L;
	const d = [dx, dy];
	// To its right on the picture, whose y runs down.
	const n = [-dy, dx];
	const N = Math.max(8, Math.ceil((L * 1.1) / STEP));
	// Across where they meet, at a point of it: in the middle of the edge they
	// share, square to it, and set to its right for one each way.
	const meeting = (p) => {
		const u = across(A, B, p, d);
		const c = middleOf(A.seen, B.seen, p, u);
		return { c: [c[0] - u[1] * side, c[1] + u[0] * side], u, gap: 0, points: null };
	};
	const line = (s) => [P[0] + (Q[0] - P[0]) * s, P[1] + (Q[1] - P[1]) * s];
	const flat = crossing(A, B, line, N);
	if (!flat) return null;
	// A seam a pixel or two wide between two shapes is where they meet.
	if ((flat.sN - flat.sE) * L <= STEP) return meeting(line((flat.sE + flat.sN) / 2));
	const C = [(P[0] + Q[0]) / 2 + n[0] * 2 * BOW * L, (P[1] + Q[1]) / 2 + n[1] * 2 * BOW * L];
	const bow = (s) => {
		const r = 1 - s;
		return [r * r * P[0] + 2 * r * s * C[0] + s * s * Q[0], r * r * P[1] + 2 * r * s * C[1] + s * s * Q[1]];
	};
	// A bow one of the two covers all of goes straight instead.
	const bent = crossing(A, B, bow, N);
	const at = bent ? bow : line;
	const { sE, sN } = bent ?? flat;
	if (sN <= sE) return meeting(at((sE + sN) / 2));
	// Found between the two spots themselves, and only then set to the right
	// for one each way: set aside first, a line between two shapes one inside
	// the other can miss the one it starts from.
	const aside = (q) => [q[0] + n[0] * side, q[1] + n[1] * side];
	const points = [];
	const count = Math.max(2, Math.ceil((sN - sE) * N));
	for (let i = 0; i <= count; i++) points.push(aside(at(sE + ((sN - sE) * i) / count)));
	let gap = 0;
	for (let i = 1; i < points.length; i++) gap += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
	// The middle, and the way the line runs there.
	const c = aside(at((sE + sN) / 2));
	const ahead = at(Math.min(1, (sE + sN) / 2 + 1e-3));
	const behind = at(Math.max(0, (sE + sN) / 2 - 1e-3));
	const l = Math.hypot(ahead[0] - behind[0], ahead[1] - behind[1]) || 1;
	return { c, u: [(ahead[0] - behind[0]) / l, (ahead[1] - behind[1]) / l], gap, points };
}

/**
 * Moves an arrow about `c` along its way `u`, as little as it can, so that
 * both its ends -- `half` each side of `c` -- lie inside `bounds`.
 */
function keptInside(c, u, half, bounds) {
	const M = 2;
	let lo = -Infinity;
	let hi = Infinity;
	for (const end of [-half, half]) {
		for (let axis = 0; axis < 2; axis++) {
			const e = c[axis] + u[axis] * end;
			const min = bounds[axis] + M;
			const max = bounds[axis + 2] - M;
			if (Math.abs(u[axis]) < 1e-9) continue;
			const a = (min - e) / u[axis];
			const b = (max - e) / u[axis];
			lo = Math.max(lo, Math.min(a, b));
			hi = Math.min(hi, Math.max(a, b));
		}
	}
	if (lo > hi) return c;
	const t = Math.min(hi, Math.max(lo, 0));
	return [c[0] + u[0] * t, c[1] + u[1] * t];
}

/** How far past the last shape it crosses an arrow out of the scene reaches, in pixels. */
const OUT_REACH = 16;

/**
 * Where an arrow out of a shape's edge, or into it, goes: across the shape's
 * edge, square to it, in the middle of a straight stretch of it with nothing
 * beyond -- what leaves the scene is not drawn going into another shape --
 * and facing as far away from the middle of the picture as such an edge can.
 * Looked for along every way out of the shape from where it is seen, turned
 * from the one away from the middle a little at a time; a corner only where
 * there is nothing better. A shape with others all round it has its arrow
 * across the fewest of them, out to where nothing is.
 *
 * @param {(x: number, y: number) => boolean} seenAny  whether a shape is seen
 *   at a point: off the shape itself, whether another is
 */
function edge(part, P, centre, bounds, side, inward, seenAny, fit = 1) {
	if (!part || !P) return null;
	const within = (x, y) => x >= bounds[0] && x <= bounds[2] && y >= bounds[1] && y <= bounds[3];
	const inside = (x, y) => within(x, y) && part.seen(x, y);
	const free = (x, y) => !inside(x, y) && (!within(x, y) || !seenAny(x, y));
	const most = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]);
	const dx = P[0] - centre[0];
	const dy = P[1] - centre[1];
	const L = Math.hypot(dx, dy);
	const d = L < 2 ? [0, -1] : [dx / L, dy / L];
	let best = null;
	for (let i = 0; i < 32; i++) {
		const turn = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 16);
		const w = [d[0] * Math.cos(turn) - d[1] * Math.sin(turn), d[0] * Math.sin(turn) + d[1] * Math.cos(turn)];
		const at = (s) => [P[0] + w[0] * s, P[1] + w[1] * s];
		const on = (s) => inside(P[0] + w[0] * s, P[1] + w[1] * s);
		let s = 0;
		while (s < most && on(s + STEP)) s += STEP;
		const e = refine(on, s, s + STEP);
		// On over the shapes beyond, if there are any, to where nothing is.
		const crossed = (t) => {
			const q = at(t);
			return within(q[0], q[1]) && !free(q[0], q[1]);
		};
		let f = e + STEP;
		if (crossed(f)) {
			while (f < most && crossed(f + STEP)) f += STEP;
			f = refine(crossed, f, f + STEP);
		} else f = e;
		const p = at(e);
		let score;
		let u = w;
		if (f > e) {
			// Across others: the fewer pixels of them the better, then facing away from the middle.
			score = 2 + (f - e) / 20 - (w[0] * d[0] + w[1] * d[1]) / 4;
		} else {
			// Lexical: straight, then facing away from the middle.
			const sq = squareTo(inside, p);
			u = sq?.u ?? w;
			score = (sq && sq.misfit <= 2 ? 0 : 1) - (u[0] * d[0] + u[1] * d[1]) / 4;
		}
		if (!best || score < best.score - 1e-9) best = { score, p, u, w, e, f, at };
	}
	if (best.f > best.e) {
		// From where it leaves the shape to past the last it crosses, kept on the picture.
		let reach = best.f + OUT_REACH;
		while (reach > best.f && !within(...best.at(reach))) reach -= 1;
		const n = [-best.w[1] * side, best.w[0] * side];
		let points = [best.at(best.e), best.at(reach)].map((q) => [q[0] + n[0], q[1] + n[1]]);
		if (inward) points = points.reverse();
		const c = [(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2];
		const u = inward ? [-best.w[0], -best.w[1]] : best.w;
		return { c, u, gap: reach - best.e, points };
	}
	const c0 = best.score < 1 ? middleOf(inside, free, best.p, best.u) : best.p;
	// The way it points, and to its right.
	const u = inward ? [-best.u[0], -best.u[1]] : best.u;
	const c = [c0[0] - u[1] * side, c0[1] + u[0] * side];
	return { c: keptInside(c, u, (shortLength(ARROW_THICK) * fit) / 2, bounds), u, gap: 0, points: null };
}

/**
 * Where each arrow goes on a picture, by its key: null for one that cannot be
 * drawn there.
 *
 * @param {object[]} routes  `arrowRoutes`
 * @param {Map<string, {box: number[], spot: number[]|null, seen: (x: number, y: number) => boolean}>} parts
 *   what the picture shows of each shape, by its id, in pixels: the box it is
 *   seen in, `[left, top, right, bottom]`, where its middle is, and whether it
 *   is the shape seen at a point
 * @param {object} how
 * @param {number[]} how.centre  the middle of the picture, which what leaves
 *   the scene points away from
 * @param {number[]} how.bounds  the picture, `[left, top, right, bottom]`
 * @param {'net'|'each'} how.mode
 * @param {((x: number, y: number) => string|null)|null} [how.seenAt]  the id of
 *   the shape seen at a point, where the picture can say it in one question
 * @returns {Map<string, object|null>}
 */
export function placeRoutes(routes, parts, { centre, bounds, mode, seenAt = null, fit = 1 }) {
	const spots = new Map();
	const spotOf = (id) => {
		if (!spots.has(id)) spots.set(id, seenSpot(parts.get(id)));
		return spots.get(id);
	};
	// One each way is set aside by half the widest arrow and a gap: of arrows at their size.
	const side = mode === 'each' ? (SIDE - 2) * fit + 2 : 0;
	// Whether any shape is seen at a point: asked once of the picture where it
	// can say which (`seenAt`), else of each shape -- which is every shape of
	// the picture for every point looked at, and seconds on a scene of hundreds.
	const all = [...parts.values()];
	const seenAny = seenAt
		? (x, y) => {
			const id = seenAt(x, y);
			return id != null && parts.has(id);
		}
		: (x, y) => all.some((p) => p.seen(x, y));
	const out = new Map();
	for (const r of routes) {
		if (r.a != null && r.b != null) {
			out.set(r.key, between(parts.get(r.a), parts.get(r.b), spotOf(r.a), spotOf(r.b), side));
		} else {
			const id = r.a ?? r.b;
			out.set(r.key, edge(parts.get(id), spotOf(id), centre, bounds, side, r.a == null, seenAny, fit));
		}
	}
	// The size they are placed for, which they are drawn at (`arrowsAt`).
	out.fit = fit;
	return out;
}

/**
 * The line an arrow is drawn along at a width, from its tail to the tip of
 * its head: the bow where the gap it spans is long enough, and otherwise a
 * short arrow about its middle. Turned round for a net arrow that is carrying
 * the other way now.
 */
export function arrowLine(place, w, reversed = false, fit = 1) {
	if (!place) return null;
	const len = shortLength(w) * fit;
	let pts;
	if (place.points && place.gap >= len) pts = place.points;
	else {
		const [cx, cy] = place.c;
		const [ux, uy] = place.u;
		pts = [[cx - (ux * len) / 2, cy - (uy * len) / 2], [cx + (ux * len) / 2, cy + (uy * len) / 2]];
	}
	return reversed ? pts.slice().reverse() : pts;
}

/**
 * The outline of an arrow along a line at a width: its shaft and its head,
 * as one ring of points to fill.
 */
export function arrowOutline(pts, w, fit = 1) {
	if (!pts || pts.length < 2) return null;
	const cum = [0];
	for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
	const S = cum[cum.length - 1];
	if (!(S > 0)) return null;
	const full = headOf(w);
	const head = { long: full.long * fit, half: full.half * fit };
	// A head never more than most of a short arrow, and as much narrower.
	const long = Math.min(head.long, S * 0.7);
	const half = head.half * (long / head.long);
	// The shaft as wide as the arrows' size makes it, and never thinner than a line.
	const shaftW = Math.max(ARROW_FLOOR, w * fit);
	const baseAt = S - long;
	const shaft = [];
	let i = 0;
	for (; i < pts.length && cum[i] < baseAt; i++) shaft.push(pts[i]);
	const j = Math.max(1, i);
	const f = (baseAt - cum[j - 1]) / Math.max(1e-9, cum[j] - cum[j - 1]);
	const base = [pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * f, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * f];
	shaft.push(base);
	const tip = pts[pts.length - 1];
	const left = [];
	const right = [];
	for (let k = 0; k < shaft.length; k++) {
		const p = shaft[Math.max(0, k - 1)];
		const q = shaft[Math.min(shaft.length - 1, k + 1)];
		let nx = -(q[1] - p[1]);
		let ny = q[0] - p[0];
		const l = Math.hypot(nx, ny);
		if (l > 0) {
			nx /= l;
			ny /= l;
		} else {
			// One point of shaft: square to the head.
			const hl = Math.hypot(tip[0] - base[0], tip[1] - base[1]) || 1;
			nx = -(tip[1] - base[1]) / hl;
			ny = (tip[0] - base[0]) / hl;
		}
		left.push([shaft[k][0] - (nx * shaftW) / 2, shaft[k][1] - (ny * shaftW) / 2]);
		right.push([shaft[k][0] + (nx * shaftW) / 2, shaft[k][1] + (ny * shaftW) / 2]);
	}
	const hl = Math.hypot(tip[0] - base[0], tip[1] - base[1]) || 1;
	const hx = -(tip[1] - base[1]) / hl;
	const hy = (tip[0] - base[0]) / hl;
	return [
		...left,
		[base[0] - hx * half, base[1] - hy * half],
		tip,
		[base[0] + hx * half, base[1] + hy * half],
		...right.reverse(),
	];
}

/**
 * Whether a box -- `[left, top, right, bottom]`, in pixels -- comes within
 * `r` of a line of points: what a name is kept clear of.
 */
export function boxNearLine(box, pts, r) {
	const x0 = box[0] - r;
	const y0 = box[1] - r;
	const x1 = box[2] + r;
	const y1 = box[3] + r;
	for (let i = 1; i < pts.length; i++) {
		// The piece clipped to the box, by its two ends' places along it.
		const [ax, ay] = pts[i - 1];
		const dx = pts[i][0] - ax;
		const dy = pts[i][1] - ay;
		let lo = 0;
		let hi = 1;
		const clip = (p, q) => {
			if (p === 0) return q >= 0;
			const t = q / p;
			if (p < 0) { if (t > hi) return false; if (t > lo) lo = t; } else { if (t < lo) return false; if (t < hi) hi = t; }
			return true;
		};
		if (clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dy, ay - y0) && clip(dy, y1 - ay) && lo <= hi) return true;
	}
	return false;
}

/** How far a point is from a line of points, in pixels. */
export function distanceToLine(pts, x, y) {
	let best = Infinity;
	for (let i = 1; i < pts.length; i++) {
		const [ax, ay] = pts[i - 1];
		const dx = pts[i][0] - ax;
		const dy = pts[i][1] - ay;
		const l2 = dx * dx + dy * dy;
		const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
		best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
	}
	return best;
}

/**
 * The arrow at a point of the picture, as last painted: the one drawn last
 * there, which is the one seen. Null for none.
 *
 * @param {Array<{line: number[][], width: number}>} drawn
 */
export function arrowAt(drawn, x, y) {
	for (let i = (drawn?.length ?? 0) - 1; i >= 0; i--) {
		const d = drawn[i];
		if (distanceToLine(d.line, x, y) <= Math.max(d.width / 2, headOf(d.width).half * 0.6) + 3) return d;
	}
	return null;
}

// --- the arrows at a time, and in words ----------------------------------------------

/**
 * The arrows as they are at one output time: each as wide as what it carries
 * then, a net one pointing the way it carries then, and one that carries
 * nothing then, or no number, not drawn. The thinnest first, so that a thick
 * one lies over a thin one, and the one pointed at over all.
 *
 * @param {object[]} routes  `arrowRoutes`
 * @param {Map<string, object|null>|null} lay  `placeRoutes`
 * @param {number|((route: object) => number)} k  the output time, by its
 *   place among them; or the time of each arrow -- `peakStep` of what it
 *   carries, on a picture of peaks
 * @param {object} scale  what the widths are on (`widthOf`)
 * @param {string|null} [marked]  the key of the one pointed at
 * @returns {Array<{key: string, route: object, value: number, width: number, line: number[][], outline: number[][], marked: boolean}>}
 */
export function arrowsAt(routes, lay, k, scale, marked = null) {
	if (!lay) return [];
	const out = [];
	for (const route of routes) {
		const place = lay.get(route.key);
		if (!place) continue;
		// One time for every arrow, or a time of each arrow's own: its peak, on a picture of peaks.
		const at = typeof k === 'function' ? k(route) : k;
		if (!(at >= 0)) continue;
		const value = route.series[at];
		const full = widthOf(scale, value);
		if (full == null) continue;
		// At the size the picture's arrows are placed for: see `arrowFit`.
		const fit = lay.fit ?? 1;
		const line = arrowLine(place, full, value < 0, fit);
		const outline = arrowOutline(line, full, fit);
		if (!outline) continue;
		out.push({
			key: route.key, route, value, width: Math.max(ARROW_FLOOR, full * fit), line, outline,
			marked: marked != null && marked === route.key,
		});
	}
	out.sort((a, b) => (a.marked - b.marked) || (a.width - b.width));
	return out;
}

/**
 * How many arrows cannot be drawn on a picture (`placeRoutes`): a shape at one
 * end is hidden there -- those `chooseRoutes` set aside, and those placing
 * found no way for.
 */
export function hiddenOf(lay) {
	return arrowTally(lay)?.hidden ?? 0;
}

/**
 * What a picture's arrows come to, as placed: how many there are, how many
 * are drawn, and why the others are not -- a shape at an end too small on the
 * picture to carry one, one hidden from the view, or not among the largest so
 * many (`chooseRoutes`, set on the placing as `total`, `small`, `hidden` and
 * `cut`). What the strip says of them. Null where none is placed.
 *
 * @returns {{total: number, drawn: number, small: number, hidden: number, cut: number}|null}
 */
export function arrowTally(lay) {
	if (!lay) return null;
	let drawn = 0;
	let unplaced = 0;
	for (const place of lay.values()) {
		if (place) drawn++;
		else unplaced++;
	}
	return {
		total: lay.total ?? lay.size, drawn, small: lay.small ?? 0, hidden: (lay.hidden ?? 0) + unplaced, cut: lay.cut ?? 0,
	};
}

/**
 * Whether words in a box -- `[left, top, right, bottom]`, in pixels -- would
 * lie on an arrow at its widest and longest: what a name keeps clear of, so
 * that it stays where it is as the time moves. Null where no arrow is placed.
 */
export function keptClear(lay) {
	if (!lay) return null;
	const fit = lay.fit ?? 1;
	const lines = [];
	for (const place of lay.values()) if (place) lines.push(arrowLine(place, ARROW_THICK, false, fit));
	if (!lines.length) return null;
	const r = (ARROW_THICK * fit) / 2 + 3;
	return (box) => lines.some((line) => boxNearLine(box, line, r));
}

/** How many of the transfers an arrow is of are named. */
const LINES_NAMED = 2;

/** The transfers an arrow is of, in words: `by Migration`, `by There and Back`, `by 4 transfers`. */
function byLines(lines) {
	if (!lines?.length) return '';
	if (lines.length > LINES_NAMED) return `by ${lines.length} transfers`;
	return `by ${lines.join(' and ')}`;
}

/**
 * What is at the far end of an arrow out of the scene, or the near end of one
 * into it, in words: `outside the model`, `Rock`, `Rock and 2 more`.
 */
function farEnd(names) {
	const said = [...new Set(names ?? [])].map((n) => (n === OUTSIDE ? 'outside the model' : n));
	if (!said.length) return 'outside the scene';
	if (said.length > 2) return `${said[0]} and ${said.length - 1} more`;
	return said.join(' and ');
}

/** A sentence's first word with a capital. */
const capital = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/**
 * What moves is counted in, per unit of the model's time: `Bq/year`; where it
 * is counted in more than one unit (`sceneFlows`'s null), that it is.
 */
export function fluxUnit(unit, timeUnit) {
	return unit == null ? 'mixed units' : rateUnit(unit, timeUnit);
}

/**
 * What is said of an arrow at an output time: which way it goes, from what to
 * what, what it carries then and by which transfers -- or, of a net arrow
 * with something going both ways, how much goes each way.
 *
 * @param {object} route  one of `arrowRoutes`
 * @param {number} k  the output time, by its place among them
 * @param {object} how
 * @param {(id: string) => string} how.named  a shape's name, by its id
 * @param {string} how.unit  what moves is counted in (`fluxUnit`)
 * @param {boolean} how.net  whether the arrows are of the net flux: an arrow through
 *   the scene's edge holds what goes in as `back` there, and as `there` one each way
 */
export function arrowText(route, k, { named, unit, net }) {
	const r = route;
	const v = r.series[k];
	const much = `${amountText(Math.abs(v))} ${unit}`;
	if (r.a != null && r.b != null) {
		const [from, to] = v < 0 ? [r.b, r.a] : [r.a, r.b];
		if (r.there && r.back) {
			const [one, other] = v < 0 ? [r.back, r.there] : [r.there, r.back];
			return `${capital(named(from))} → ${named(to)}: ${much} net (${amountText(one.series[k])} this way, ${amountText(other.series[k])} back)`;
		}
		const flow = v < 0 ? r.back : r.there;
		const by = byLines(flow?.lines);
		return `${capital(named(from))} → ${named(to)}: ${much}${by ? `, ${by}` : ''}`;
	}
	// Through the scene's edge: out of a shape, or into it.
	const shape = named(r.a ?? r.b);
	const outward = r.a != null && v > 0;
	const flow = net ? (outward ? r.there : r.back) : r.there;
	const by = byLines(flow?.lines);
	const where = farEnd(flow?.others);
	const said = outward ? `${capital(shape)} → ${where}` : `${capital(where)} → ${shape}`;
	return `${said}: ${much}${by ? `, ${by}` : ''}`;
}

/**
 * Paints arrows, each an outline filled in the text's ink and edged in the
 * ground's colour; a marked one -- pointed at -- in the colour of a choice.
 *
 * @param {Array<{outline: number[][], marked?: boolean}>} drawn
 */
export function paintArrows(ctx, drawn, colours) {
	if (!drawn?.length) return;
	ctx.save();
	ctx.lineJoin = 'round';
	ctx.setLineDash([]);
	for (const d of drawn) {
		const ring = d.outline;
		if (!ring) continue;
		ctx.beginPath();
		ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
		ctx.closePath();
		ctx.strokeStyle = colours.surface;
		ctx.lineWidth = 3;
		ctx.stroke();
		ctx.fillStyle = d.marked ? colours.select : colours.text;
		ctx.fill();
	}
	ctx.restore();
}

/**
 * The key to the widths, measured: what it is of, the least, an arrow that
 * widens from the thinnest to the thickest, and the most.
 *
 * @param {{scale: object, title: string}} key
 * @returns {{low: string, top: string, title: string, width: number}|null}
 */
export function arrowKeyOf(ctx, key) {
	if (!key || key.scale.empty) return null;
	const { scale, title } = key;
	const low = scale.log ? `≤ ${amountText(scale.floor)}` : '0';
	const top = amountText(scale.top);
	const words = (title ? ctx.measureText(title).width + 8 : 0) + ctx.measureText(low).width + ctx.measureText(top).width + 12;
	return { low, top, title, width: words + KEY_GLYPH, fit: key.fit ?? 1 };
}

/** Paints the key to the widths, from `x` rightwards about the line `y`. */
export function paintArrowKey(ctx, x, y, key, colours) {
	ctx.save();
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	let at = x;
	if (key.title) {
		ctx.fillStyle = colours.faint;
		ctx.fillText(key.title, at, y);
		at += ctx.measureText(key.title).width + 8;
	}
	ctx.fillStyle = colours.text;
	ctx.fillText(key.low, at, y);
	at += ctx.measureText(key.low).width + 6;
	// A shaft that widens from the thinnest arrow to the thickest, and a head:
	// at the size the picture's arrows are drawn at.
	const fit = key.fit ?? 1;
	const full = headOf(ARROW_THICK);
	const head = { long: full.long * fit, half: full.half * fit };
	const long = Math.min(head.long, KEY_GLYPH * 0.3);
	const half = Math.min(head.half * (long / head.long), 9);
	const base = at + KEY_GLYPH - long;
	const thick = Math.max(ARROW_FLOOR, Math.min(ARROW_THICK * fit, 2 * half - 2));
	const thin = Math.max(ARROW_FLOOR, ARROW_THIN * fit);
	ctx.beginPath();
	ctx.moveTo(at, y - thin / 2);
	ctx.lineTo(base, y - thick / 2);
	ctx.lineTo(base, y - half);
	ctx.lineTo(at + KEY_GLYPH, y);
	ctx.lineTo(base, y + half);
	ctx.lineTo(base, y + thick / 2);
	ctx.lineTo(at, y + thin / 2);
	ctx.closePath();
	ctx.fillStyle = colours.text;
	ctx.fill();
	at += KEY_GLYPH + 6;
	ctx.fillStyle = colours.text;
	ctx.fillText(key.top, at, y);
	ctx.restore();
}
