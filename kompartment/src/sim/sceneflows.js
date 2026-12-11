/**
 * What moves between the shapes of a scene: for one nuclide, or for all of
 * them together, the rate the model's transfers carry from what one shape
 * shows to what another shows, added up shape to shape, at every output time
 * of a run. What a Scene part of an app draws as arrows (../ui/scenearrows.js).
 *
 * A shape shows blocks of the model (../domain/scenes.js), each whole or at
 * some of its indices, as an app's results name them. A transfer carries an
 * amount from one block to another, element by element: its value times its
 * donor's inventory, or its value alone where it is an absolute flux. That is
 * worked out here as ./flows.js works it out for the account and the diagram
 * -- from the stored states, by the derivative's own arithmetic, each index
 * carried to its two ends through the projection the builder writes -- and
 * each element's two ends are then looked for among the shapes:
 *
 *   - from what one shape shows to what another shows, it is that pair's;
 *   - from a shape to what no shape shows, or out of the model, it **leaves
 *     the scene**, and the other way it **enters** it;
 *   - from a shape to itself it is no arrow: it stays where it is.
 *
 * Every element is booked to every shape that shows its end, so two shapes
 * that show the same block both have its arrows: each shape's arrows are what
 * crosses its own edge.
 *
 * Besides a compartment, an end is a far-field path -- the transfer that
 * delivers into one, and the one that reads its release out -- or a set of
 * waste packages, whose transfer out is the release. A release no transfer
 * carries has left the model. Decay and ingrowth move nothing from one place
 * to another, and are not here; nor is what a set of waste packages does
 * within itself.
 *
 * **Each way on its own.** A pair's two directions are two series, from which
 * the page draws one arrow of the net flux, or one each way.
 *
 * Pure: a run in, numbers out. Worked out where the run is held.
 */

import { UNINDEXED } from '../domain/massbalance.js';
import { ALL_NUCLIDES } from '../domain/scenevalues.js';
import {
	OUTSIDE, nuclideDims, positions, locator,
} from './flows.js';
import { materialDim, unitAt } from './runner.js';

/**
 * The most numbers a reading hands over: arrows times output times. A scene of
 * a thousand cells side by side is two thousand arrows; at a thousand output
 * times that is two million numbers, sixteen megabytes.
 */
export const FLOWS_MOST = 32e6;

const NONE = [];

/**
 * What moves between a scene's shapes over a run.
 *
 * @param {object} results  a run: `{project, system, t, y}`, y a row per time
 * @param {object} what
 * @param {Array<{id: string, series?: Array<{block: string, index?: object}>}>} what.shapes
 *   the scene's shapes, as far as what each shows
 * @param {string|null} [what.nuclide]  the nuclide; `ALL_NUCLIDES` for all of
 *   them together; null for what is of no nuclide, which is what a scene
 *   shows whose series are of none
 * @returns {{nuclide: string|null, unit: string|null, arrows: object[]}}
 *   `unit` what moves is counted in -- per unit of the model's time -- empty
 *   where it has none and null where what moves is in more than one; each
 *   arrow `{from, to, series, lines, others}`: `from` and `to` shapes' ids,
 *   one of them null for what leaves or enters the scene; `series` its rate at
 *   each output time, NaN where the model gives no number; `lines` the
 *   transfers and sources that carry something along it at some time;
 *   `others`, of one that leaves or enters the scene, the blocks or sources at
 *   its far end, `OUTSIDE` for out of the model. An arrow that never carries
 *   anything is left out, and so is a unit nothing is carried in.
 */
export function sceneFlows(results, { shapes = [], nuclide = null } = {}) {
	const { project, system } = results;
	const t = results.t;
	const y = results.y;
	const T = t?.length ?? 0;
	const layout = system.layout;
	const space = layout.indexSpace;
	const isNuclide = nuclideDims(project, space);

	// --- which shapes show each block, and at which of its indices -------------
	const shows = new Map();
	const ids = [];
	(shapes ?? []).forEach((shape, i) => {
		ids.push(shape?.id ?? null);
		for (const ref of shape?.series ?? []) {
			if (!ref?.block) continue;
			if (!shows.has(ref.block)) shows.set(ref.block, []);
			shows.get(ref.block).push({ i, index: Object.entries(ref.index ?? {}) });
		}
	});
	/**
	 * The shapes that show an end, by their place in the list: none for an end
	 * no shape shows. A shape shows its block's ends, and a shape that names a
	 * sub-system by its path shows the ends of everything in it -- so that what
	 * moves inside a vault drawn as one shape is no arrow, and what crosses its
	 * edge is.
	 */
	const seenBy = (end) => {
		if (!end) return NONE;
		let out = null;
		const take = (list) => {
			for (const { i, index } of list) {
				if (out?.includes(i)) continue;
				// As an app's result matches a series: each index named, along the dimension it names.
				if (index.every(([l, v]) => {
					const d = end.dims.indexOf(l);
					return d >= 0 && end.tuple[d] === v;
				})) (out ??= []).push(i);
			}
		};
		const own = shows.get(end.block);
		if (own) take(own);
		// The sub-systems the block is in, the nearest first.
		for (let cut = end.block.lastIndexOf('.'); cut > 0; cut = end.block.lastIndexOf('.', cut - 1)) {
			const within = shows.get(end.block.slice(0, cut));
			if (within) take(within);
		}
		return out ?? NONE;
	};

	// --- the ends of a move ------------------------------------------------------
	/**
	 * An end of a move: the block it is of, where along each of the block's
	 * dimensions, and what it holds is counted in. Null for an end the
	 * projection cannot reach, and none for nothing; what it reaches is a state
	 * of the block, which is all the projection ever gives.
	 */
	const endOf = (entry, off) => {
		if (!entry || off == null) return null;
		const dims = entry.dims ?? [];
		const tuple = dims.length ? space.tupleAt(dims, off - entry.base) : [];
		const m = dims.findIndex(isNuclide);
		const family = m >= 0 ? tuple[m] : UNINDEXED;
		// Counted in what the run's outputs say it holds (`unitAt` in
		// ./runner.js), and so in what the shapes say: what its block states, at
		// every index, and where it states none the unit of the material at the
		// index. A path's unit is its release's, a rate: no help.
		let unit;
		if (entry.kind === 'compartment' || entry.kind === 'waste_package') {
			const md = materialDim(layout, dims);
			unit = unitAt(layout, entry, md ? tuple[dims.indexOf(md)] ?? null : null);
		}
		return {
			block: entry.qname ?? entry.name, dims, tuple, family, unit,
		};
	};
	const every = nuclide === ALL_NUCLIDES;
	const wanted = (end) => !!end && (every || end.family === (nuclide ?? UNINDEXED));

	// --- booking each move to its arrows ----------------------------------------
	// An arrow's series is made only once it is known there are not too many.
	const arrows = new Map();
	const arrowOf = (from, to) => {
		const key = `${from ?? ''}\u0000${to ?? ''}`;
		let a = arrows.get(key);
		if (!a) {
			a = {
				from, to, series: null, lines: new Set(), others: new Set(),
			};
			arrows.set(key, a);
		}
		return a;
	};
	/**
	 * Each move to be worked out: how its rate is read, the arrows it adds to
	 * -- each with the block or the source at the far end of one that leaves
	 * or enters the scene -- and what it is of. Only what carries something at
	 * some time is named on its arrows.
	 */
	const moves = [];
	/**
	 * @param {object|null} src  the end it leaves, or null for none
	 * @param {object|null} tgt  the end it reaches, or null for none
	 * @param {(X: Float64Array, row: Float64Array) => number} rate
	 * @param {string} line  the transfer or source it is of
	 * @param {string} from  what is at its start where no shape shows it: a
	 *   block, a source, or `OUTSIDE`
	 * @param {string} to  and at its end
	 */
	const book = (src, tgt, rate, line, from, to) => {
		if (!wanted(src) && !wanted(tgt)) return;
		const FS = seenBy(src);
		const TS = seenBy(tgt);
		const into = [];
		if (FS.length && TS.length) {
			for (const a of FS) {
				for (const b of TS) if (a !== b) into.push({ arrow: arrowOf(ids[a], ids[b]), other: null });
			}
		} else if (FS.length) {
			for (const a of FS) into.push({ arrow: arrowOf(ids[a], null), other: to });
		} else if (TS.length) {
			for (const b of TS) into.push({ arrow: arrowOf(null, ids[b]), other: from });
		}
		if (!into.length) return;
		moves.push({
			rate, into, line, unit: src?.unit ?? tgt?.unit, carried: false,
		});
	};

	// --- the moves of the model ---------------------------------------------------
	const stateByName = new Map(layout.states.map((s) => [s.name, s]));
	const algByName = new Map(layout.algebraic.map((a) => [a.name, a]));
	const wasteByName = new Map((layout.wastes ?? []).map((W) => [W.name, W]));
	const exposedOf = (W) => layout.states.find((s) => s.kind === 'waste_package' && s.base === W.exposed);
	// Out of a set of waste packages, what moves leaves their exposed inventory.
	const entryOf = (name) => {
		if (!name) return null;
		const W = wasteByName.get(name);
		return W ? exposedOf(W) ?? null : stateByName.get(name) ?? null;
	};
	// The blocks whose release a transfer carries on: what no transfer carries has left the model.
	const carried = new Set();
	for (const tr of project.transfers ?? []) {
		const alg = algByName.get(tr.qname ?? tr.name);
		if (!alg) continue;
		if (tr.from) carried.add(tr.from);
		const src = entryOf(tr.from);
		const tgt = entryOf(tr.to);
		const findSrc = locator(space, alg.dims, src, tr.name);
		const findTgt = locator(space, alg.dims, tgt, tr.name);
		const byDonor = !!tr.multiply_by_donor && !!src;
		const line = tr.qname ?? tr.name;
		for (let off = 0; off < alg.width; off++) {
			const pos = positions(space, alg.dims, off);
			const d = findSrc ? findSrc(pos) : null;
			const r = findTgt ? findTgt(pos) : null;
			const slot = alg.base + off;
			const from = endOf(src, d);
			const to = endOf(tgt, r);
			book(from, to,
				byDonor ? (X, row) => X[slot] * (d != null ? row[d] : 0) : (X) => X[slot],
				line, from?.block ?? tr.from ?? OUTSIDE, to?.block ?? tr.to ?? OUTSIDE);
		}
	}
	// A source delivers into a compartment, or into a far-field path.
	for (const s of project.inflows ?? []) {
		const alg = algByName.get(s.qname ?? s.name);
		const tgt = entryOf(s.to);
		if (!alg || !tgt) continue;
		const findTgt = locator(space, alg.dims, tgt, s.name);
		if (!findTgt) continue;
		const line = s.qname ?? s.name;
		for (let off = 0; off < alg.width; off++) {
			const r = findTgt(positions(space, alg.dims, off));
			const slot = alg.base + off;
			const to = endOf(tgt, r);
			book(null, to, (X) => X[slot], line, line, to?.block ?? OUTSIDE);
		}
	}
	// A release no transfer carries on leaves the model: a set of waste
	// packages', and a far-field path's.
	for (const W of layout.wastes ?? []) {
		if (carried.has(W.name)) continue;
		const exposed = exposedOf(W);
		if (!exposed) continue;
		for (let off = 0; off < W.width; off++) {
			const slot = W.release + off;
			book(endOf(exposed, exposed.base + off), null, (X) => X[slot], W.name, W.name, OUTSIDE);
		}
	}
	for (const p of layout.farfields ?? []) {
		const rel = p.algRelease;
		if (carried.has(p.name) || !rel) continue;
		for (let off = 0; off < rel.width; off++) {
			const slot = rel.base + off;
			const at = { base: 0, dims: rel.dims, kind: 'farfield', name: p.name };
			book(endOf(at, off), null, (X) => X[slot], p.name, p.name, OUTSIDE);
		}
	}

	const out = [...arrows.values()];
	if (out.length * T > FLOWS_MOST) {
		throw new Error(`What moves between the shapes is ${out.length.toLocaleString('en-US')} arrows at `
			+ `${T.toLocaleString('en-US')} output times, which is more than can be drawn: report the run at fewer times.`);
	}
	for (const a of out) a.series = new Float64Array(T);

	// --- worked out at every output time ---------------------------------------
	if (moves.length) {
		for (let k = 0; k < T; k++) {
			const row = y[k];
			const X = system.evaluateAlgebraic(t[k], row);
			for (const mv of moves) {
				const v = mv.rate(X, row);
				const said = Number.isFinite(v) ? v : NaN;
				if (said !== 0) mv.carried = true;
				for (const { arrow } of mv.into) arrow.series[k] += said;
			}
		}
	}
	const units = new Set();
	for (const mv of moves) {
		if (!mv.carried) continue;
		if (mv.unit !== undefined) units.add(mv.unit);
		for (const { arrow, other } of mv.into) {
			arrow.lines.add(mv.line);
			if (other != null) arrow.others.add(other);
		}
	}
	const moving = (series) => {
		for (let k = 0; k < series.length; k++) if (series[k] !== 0) return true;
		return false;
	};
	return {
		nuclide,
		unit: units.size > 1 ? null : (units.values().next().value ?? ''),
		arrows: out.filter((a) => moving(a.series)).map((a) => ({
			from: a.from, to: a.to, series: a.series, lines: [...a.lines], others: [...a.others],
		})),
	};
}
