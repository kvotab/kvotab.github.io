/**
 * A chain read by place: what each compartment of a transport, or each cell
 * of a far-field path, holds of one nuclide at every output time of a run.
 *
 * A run lists a chain by its ends. A transport's compartments between Begin
 * and End take part in the run and are not among its series, and a far-field
 * path's cells are listed only where the path asks for them, since there are
 * hundreds. A picture of the chain by place -- how far along it a nuclide has
 * come, how deep into the rock -- needs every one of them at every output
 * time. They are all among the run's states, and this reads them out of it,
 * where the run is held: nothing is solved again and nothing about the run is
 * changed.
 *
 * **One nuclide at a time**, or all of them added up: a path of a hundred
 * cells with forty layers behind each, over a thousand output times, is
 * thirty megabytes of numbers a nuclide.
 *
 * **Added up over everything else the chain is indexed by**, as what a block
 * holds on the diagram is (`heldAndCarried` in ./flows.js): a path indexed by
 * the landscape objects as well is that many paths side by side, and a place
 * along it holds what they all hold there. Its layers are then no one depth,
 * and it is given none.
 */

import { cellIndex } from '../domain/farfield.js';
import { transportPaths, roleOf } from '../domain/transport.js';
import { systemOf } from '../domain/systems.js';
import { ALL_NUCLIDES } from '../domain/scenevalues.js';
import { nuclideDims, positions } from './flows.js';
import { unitAt } from './runner.js';

/**
 * The most numbers one reading hands over: a quarter of a gigabyte of them.
 * More than that is a run reported at more times than a picture has pixels.
 */
export const PROFILE_MOST = 32e6;

/** A chain that cannot be read by place, with why: said on the part that asked. */
export class ProfileError extends Error {
	constructor(message) {
		super(message);
		this.name = 'ProfileError';
	}
}

/**
 * Which transport a name stands for: the sub-system itself, or its Begin or
 * its End -- a part names the chain by a block, so that a rename or a move
 * carries it along. Null for a name that is none of them.
 */
function transportOf(project, chain) {
	const paths = transportPaths(project);
	if (paths.includes(chain)) return chain;
	const block = (project.compartments ?? []).find((c) => (c.qname ?? c.name) === chain);
	if (!block) {
		// A Begin or an End that is switched off is not among the project's
		// blocks, and its transport is off with it: the chain is then the
		// sub-system the name stands in, which the reader says is switched
		// off. A transport that still has both its ends is not named by
		// anything else that is switched off in it.
		const parent = chain.slice(0, Math.max(0, chain.lastIndexOf('.')));
		if (!project.disabled?.has(chain) || !paths.includes(parent)) return null;
		const roles = (project.compartments ?? []).filter((c) => systemOf(c) === parent).map(roleOf);
		return roles.includes('begin') && roles.includes('end') ? null : parent;
	}
	const role = roleOf(block);
	if (role !== 'begin' && role !== 'end') return null;
	const path = systemOf(block);
	return paths.includes(path) ? path : null;
}

/** Which nuclides a reading is of: the one asked for where the chain has it, else its first; all of them for `ALL_NUCLIDES`. */
function chosen(names, asked) {
	if (!names.length) return { nuclide: null, picked: null };
	if (asked === ALL_NUCLIDES && names.length > 1) return { nuclide: ALL_NUCLIDES, picked: names.map((_, i) => i) };
	const at = names.indexOf(asked);
	return { nuclide: names[Math.max(0, at)], picked: [Math.max(0, at)] };
}

/** Refuses a reading too large to hand over. */
function sized(chain, times, cells) {
	if (times * cells > PROFILE_MOST) {
		throw new ProfileError(`'${chain}' is ${cells.toLocaleString('en-US')} places at ${times.toLocaleString('en-US')} `
			+ 'output times, which is more than can be drawn: report the run at fewer times.');
	}
}

/**
 * Adds the states up into the reading: `sources[c]` the states place `c`
 * holds, a row of the run at a time, as the run keeps them.
 */
function gather(y, times, sources) {
	const cells = sources.length;
	const values = new Float64Array(times * cells);
	for (let k = 0; k < times; k++) {
		const row = y[k];
		const at = k * cells;
		for (let c = 0; c < cells; c++) {
			const from = sources[c];
			let sum = 0;
			for (let j = 0; j < from.length; j++) sum += row[from[j]];
			values[at + c] = sum;
		}
	}
	return values;
}

/** A far-field path, cell by cell. */
function pathProfile(results, entry, asked) {
	const { system, t, y } = results;
	const space = system.layout.indexSpace;
	const { farf, block } = entry;
	if (farf.laplace) {
		throw new ProfileError(`'${entry.name}' is worked out semi-analytically and has no cells to show: `
			+ 'a path worked out on cells has.');
	}
	const {
		nnuc, otherWidth, ncells, listName, structure: g,
	} = farf;
	const names = listName ? space.indexNames(listName) : [];
	const { nuclide, picked } = chosen(names, asked);
	const along = g.n_f + g.n_b;
	const layers = g.n_m;
	sized(entry.name, t.length, along * (layers + 1));
	const ms = picked ?? [0];
	const sources = new Array(along * (layers + 1));
	for (let k = 0; k < along; k++) {
		for (let j = 0; j <= layers; j++) {
			const cell = cellIndex(k, j, layers);
			const from = new Int32Array(otherWidth * ms.length);
			let n = 0;
			for (let o = 0; o < otherWidth; o++) {
				const base = entry.base + o * ncells * nnuc + cell * nnuc;
				for (const m of ms) from[n++] = base + m;
			}
			sources[k * (layers + 1) + j] = from;
		}
	}
	// The rock the cells are of, where the path is one path: the water's own
	// depth in front of the first layer, then each layer's. As the run starts
	// with them, which for the matched layers is as it keeps them.
	let depth = null;
	if (otherWidth === 1 && t.length) {
		try {
			const X = system.evaluateAlgebraic(t[0], y[0]);
			const geo = system.paths?.[entry.farfIndex]?.geometryAt?.(X, 0);
			if (geo && geo.d.length === layers && geo.aw > 0 && Number.isFinite(geo.aw)) {
				depth = new Float64Array(layers + 1);
				depth[0] = 1 / geo.aw;
				depth.set(geo.d, 1);
			}
		} catch {
			// A path whose layers cannot be laid out again is drawn by its
			// layers' numbers.
			depth = null;
		}
	}
	return {
		chain: entry.name,
		kind: 'farfield',
		nuclide,
		nuclides: names,
		// The release is an inventory a unit of time; what a cell holds is the
		// inventory, as the path's own series say it (`farfieldOutputs`).
		unit: String(block.unit ?? '').replace(/\/[^/]*$/, '') || 'Bq',
		along,
		// The cells past the release point stand for rock downstream of it:
		// what is in them has been released.
		release: g.downstream ? g.n_f : along,
		layers,
		depth,
		times: t.length,
		values: gather(y, t.length, sources),
	};
}

/**
 * What the run's own series of Begin are in, at the nuclides read (`unitAt`
 * in ./runner.js): what the compartment states, and where it states none the
 * unit of each nuclide -- stable carbon in kgC on a catalogue that carries
 * it. Null where the nuclides added up are in more than one.
 */
function chainUnit(layout, first, materials) {
	const units = new Set(materials.map((material) => unitAt(layout, first, material)));
	return units.size > 1 ? null : units.values().next().value ?? '';
}

/** A transport, compartment by compartment. */
function transportProfile(results, path, asked) {
	const { project, system, t, y } = results;
	const layout = system.layout;
	const space = layout.indexSpace;
	const elements = system.builtFrom?.transportElements?.get(path);
	if (!elements?.length) {
		throw new ProfileError(`'${path}' is switched off, or is no chain in this run: it has no compartments to show.`);
	}
	const byName = new Map(layout.states.filter((s) => s.kind === 'compartment').map((s) => [s.name, s]));
	const states = elements.map((q) => byName.get(q));
	if (states.some((s) => !s)) throw new ProfileError(`'${path}' is not in this run as the chain it is now: run the model again.`);
	const first = states[0];
	const isNuclide = nuclideDims(project, space);
	const m = first.dims.findIndex(isNuclide);
	const names = m >= 0 ? space.indexNames(first.dims[m]) : [];
	const { nuclide, picked } = chosen(names, asked);
	sized(path, t.length, states.length);
	const wanted = picked ? new Set(picked) : null;
	const sources = states.map((s) => {
		const from = [];
		for (let off = 0; off < s.width; off++) {
			if (wanted && !wanted.has(positions(space, s.dims, off)[m])) continue;
			from.push(s.base + off);
		}
		return Int32Array.from(from);
	});
	return {
		chain: path,
		kind: 'transport',
		nuclide,
		nuclides: names,
		unit: chainUnit(layout, first, picked ? picked.map((i) => names[i]) : [null]),
		along: states.length,
		release: states.length,
		layers: 0,
		depth: null,
		names: elements.map((q) => q.slice(q.lastIndexOf('.') + 1)),
		times: t.length,
		values: gather(y, t.length, sources),
	};
}

/**
 * A chain of a run, read by place.
 *
 * @param {object} results  a run: `{project, system, t, y}`, y a row per time
 * @param {object} opts
 * @param {string} opts.chain  a far-field path, by its qualified name; or a
 *   transport, by its sub-system or by its Begin or its End
 * @param {string|null} [opts.nuclide]  the nuclide; the chain's first where
 *   it has none of that name, and `ALL_NUCLIDES` for all of them added up
 * @returns {object} `{chain, kind, nuclide, nuclides, unit, along, release,
 *   layers, depth, names?, times, values}`: `kind` is `'farfield'` or
 *   `'transport'`; `nuclides` the ones there are to choose from, none for a
 *   chain that is not by nuclide; `along` how many places there are along the
 *   chain, of which the first `release` are this side of the point its
 *   release is measured at; `layers` how many matrix layers are behind each
 *   place, none for a transport; `depth` the thickness in metres of what each
 *   row holds -- the water in the fracture, then each layer -- or null where
 *   the layers are of no one depth; `names` a transport's compartments; and
 *   `values` what each cell holds, a value for each time, place and row:
 *   `values[(k * along + place) * (layers + 1) + row]`, row 0 the fracture
 * @throws {ProfileError} for a name that is no chain of the run, and for a
 *   chain with nothing to read by place
 */
export function chainProfile(results, { chain, nuclide = null } = {}) {
	const { project, system } = results;
	const name = String(chain ?? '');
	const entry = system.layout.states.find((s) => s.kind === 'farfield' && s.name === name);
	if (entry) return pathProfile(results, entry, nuclide);
	const path = transportOf(project, name);
	if (path) return transportProfile(results, path, nuclide);
	throw new ProfileError(name
		? `'${name}' is no far-field path and no transport of this run.`
		: 'No chain is named.');
}
