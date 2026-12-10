/**
 * A chain by place, as a picture reads it: what is drawn along it, what is
 * drawn into the rock, and where each place and each layer falls.
 *
 * A reading (`chainProfile` in ../sim/profiles.js) is what every cell of a
 * chain holds at every output time: `along` places, and behind each place of
 * a far-field path `layers` matrix layers, row 0 being the fracture itself. A
 * Profile part of an app draws it two ways (../ui/profileview.js): a curve of
 * what each place holds, and -- of a path -- a map, along it one way and into
 * the rock the other. This is the arithmetic of both, and of the third thing
 * a Profile can be of, which needs no reading: blocks listed in the order
 * they lie in, each a place (`listedProfile`).
 *
 * Pure: a reading in, numbers out.
 */

import { ALL_NUCLIDES, sceneNuclides, scenePicks, sceneUnit, shapeValues } from './scenevalues.js';

/** What the cell at a place and a row is called: a transport's compartment, `F3`, `M3_2`. */
export function cellName(p, place, row = 0) {
	if (p.names) return p.names[place] ?? '';
	return row ? `M${place + 1}_${row}` : `F${place + 1}`;
}

/** What a place along a chain is called: a compartment's name, or a path's fracture cell. */
export function placeName(p, place) {
	return cellName(p, place, 0);
}

/**
 * What each place along a chain holds at each output time, a value for each
 * time and place: `out[k * along + place]`.
 *
 * @param {object} p  a reading
 * @param {'all'|'fracture'|'matrix'} [what]  of a far-field path: everything
 *   at the place, what is in the fracture there, or what is in the rock
 *   beside it. A chain with no layers holds one thing a place
 */
export function alongOf(p, what = 'all') {
	const rows = p.layers + 1;
	if (rows === 1) return p.values;
	const from = what === 'matrix' ? 1 : 0;
	const to = what === 'fracture' ? 1 : rows;
	const n = p.times * p.along;
	const out = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		let sum = 0;
		for (let j = from; j < to; j++) sum += p.values[i * rows + j];
		out[i] = sum;
	}
	return out;
}

/**
 * What each cell of a path holds over its depth, a value for each time, place
 * and row as the reading has them: an amount a metre, which is a
 * concentration up to the wetted surface the cells of a path share. The water
 * in the fracture is over its own depth, half the aperture. Null where the
 * reading has no depths.
 */
export function overDepth(p) {
	if (!p.depth) return null;
	const rows = p.layers + 1;
	const out = new Float64Array(p.values.length);
	for (let i = 0; i < out.length; i++) out[i] = p.values[i] / p.depth[i % rows];
	return out;
}

/** The most any of the values comes to, by size, over the whole run: what a picture's scale is drawn up to. */
export function topOf(values) {
	let top = 0;
	for (let i = 0; i < values.length; i++) {
		const a = Math.abs(values[i]);
		if (a > top && a !== Infinity) top = a;
	}
	return top;
}

/**
 * Where the places fall along a picture's axis.
 *
 * By number, 1 to however many there are, where no length is given. With a
 * length, in that: the places this side of the release point are equal
 * stretches of it -- a transport's compartments are one compartment repeated,
 * and a path's fracture cells equal shares of its travel time -- and the
 * cells past the release point go on beyond it at the same stretch each.
 *
 * @param {object} p  a reading
 * @param {number|null} [length]  the chain's length to its release point
 * @returns {{x: Float64Array, edges: Float64Array, release: number|null, measured: boolean}}
 *   `x` each place's middle, `edges` where each begins and the last ends,
 *   `release` where the release point is where there are cells past it
 */
export function placesAlong(p, length = null) {
	const n = p.along;
	const measured = length != null && length > 0 && Number.isFinite(length) && p.release > 0;
	const step = measured ? length / p.release : 1;
	const start = measured ? 0 : 0.5;
	const x = new Float64Array(n);
	const edges = new Float64Array(n + 1);
	for (let i = 0; i < n; i++) {
		edges[i] = start + i * step;
		x[i] = start + (i + 0.5) * step;
	}
	edges[n] = start + n * step;
	return { x, edges, release: p.release < n ? edges[p.release] : null, measured };
}

/**
 * Where the matrix layers of a path fall down a picture, each edge as a share
 * of the way from the fracture wall to the deepest rock modelled, and the
 * depths worth lettering.
 *
 * In metres where the reading has depths: evenly, or by the logarithm, which
 * is how layers that grow by a ratio are each given room -- the first layer
 * then stands as tall as the second, since its near edge is at no depth at
 * all. Where there are no depths the layers are equal rows, lettered by
 * number.
 *
 * @param {object} p  a reading of a path
 * @param {'log'|'linear'} [scale]
 * @returns {{edges: Float64Array, ticks: Array<{at: number, depth: number|null, layer: number|null}>, total: number|null, log: boolean}}
 *   `edges` has one more entry than there are layers, from 0 to 1; a tick is
 *   `at` a share of the way down, of a `depth` in metres or of a `layer`
 */
export function depthRows(p, scale = 'log') {
	const nm = p.layers;
	const edges = new Float64Array(nm + 1);
	if (!p.depth || nm < 1) {
		for (let j = 0; j <= nm; j++) edges[j] = nm ? j / nm : 0;
		const every = Math.max(1, Math.ceil(nm / 6));
		const ticks = [];
		for (let j = every; j <= nm; j += every) ticks.push({ at: (j - 0.5) / nm, depth: null, layer: j });
		return { edges, ticks, total: null, log: false };
	}
	const cum = new Float64Array(nm + 1);
	for (let j = 1; j <= nm; j++) cum[j] = cum[j - 1] + p.depth[j];
	const total = cum[nm];
	const log = scale === 'log' && nm > 1 && cum[1] > 0;
	if (!log) {
		for (let j = 0; j <= nm; j++) edges[j] = cum[j] / total;
		return { edges, ticks: linearTicks(total).map((d) => ({ at: d / total, depth: d, layer: null })), total, log: false };
	}
	// The near edge of the first layer is at no depth, which a logarithm has
	// no place for: it is put as far above the layer's far edge as that is
	// above the second layer's.
	const lo = cum[1] * Math.min(0.5, cum[1] / cum[2]);
	const span = Math.log(total) - Math.log(lo);
	const at = (d) => (d <= lo ? 0 : (Math.log(d) - Math.log(lo)) / span);
	for (let j = 1; j <= nm; j++) edges[j] = at(cum[j]);
	edges[nm] = 1;
	const ticks = [];
	for (let e = Math.ceil(Math.log10(lo) + 1e-9); 10 ** e <= total * (1 + 1e-9); e++) {
		ticks.push({ at: at(10 ** e), depth: 10 ** e, layer: null });
	}
	if (!ticks.length) ticks.push({ at: 1, depth: total, layer: null });
	return { edges, ticks, total, log: true };
}

/** A few round depths from above nothing to `total`, for an even axis. */
function linearTicks(total) {
	const raw = total / 4;
	const p = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
	const out = [];
	for (let d = step; d <= total * (1 + 1e-9); d += step) out.push(Number(d.toPrecision(12)));
	return out;
}

/** The output time nearest a time: its place among the run's times, 0 for none given. */
export function nearestTime(t, at) {
	if (at == null || !Number.isFinite(at) || !t?.length) return 0;
	let best = 0;
	for (let k = 1; k < t.length; k++) if (Math.abs(t[k] - at) < Math.abs(t[best] - at)) best = k;
	return best;
}

/**
 * Blocks listed in the order they lie in, read as a chain: a place each, and
 * what the place holds what its series add up to -- as a shape of a scene
 * holds what its series do (./scenevalues.js). For a chain drawn by hand as
 * compartments, and for anything else worth seeing against place: a
 * concentration worked out per compartment is a profile too.
 *
 * @param {object[]} outputs  the run's
 * @param {object[]} series  the references, a place each
 * @param {string|null} nuclide  the nuclide asked for, or `ALL_NUCLIDES`
 * @param {(i: number) => ArrayLike<number>} column
 * @param {number} times
 * @returns {object} a reading, as `chainProfile` returns one, with `kind`
 *   `'listed'`; `waiting` where a series has not arrived
 */
export function listedProfile(outputs, series, nuclide, column, times) {
	const shapes = (series ?? []).map((ref, i) => ({ id: String(i), series: [ref] }));
	const nuclides = sceneNuclides(outputs, shapes);
	let of = null;
	if (nuclides.length) {
		if (nuclide === ALL_NUCLIDES && nuclides.length > 1) of = ALL_NUCLIDES;
		else of = nuclides.includes(nuclide) ? nuclide : nuclides[0];
	}
	const picks = scenePicks(outputs, shapes, of);
	const along = shapes.length;
	const values = new Float64Array(times * along);
	let waiting = false;
	shapes.forEach((shape, i) => {
		const v = shapeValues(column, picks.get(shape.id), times);
		// A place none of whose series is of the nuclide holds none of it.
		if (!v) return;
		if (times && Number.isNaN(v[0])) waiting = true;
		for (let k = 0; k < times; k++) values[k * along + i] = v[k];
	});
	const names = series.map((ref) => {
		const base = ref.block.slice(ref.block.lastIndexOf('.') + 1);
		const index = Object.values(ref.index ?? {});
		return `${base}${index.length ? ` [${index.join(', ')}]` : ''}`;
	});
	return {
		chain: null,
		kind: 'listed',
		nuclide: of,
		nuclides,
		unit: sceneUnit(outputs, picks),
		along,
		release: along,
		layers: 0,
		depth: null,
		names,
		times,
		values,
		waiting,
	};
}
