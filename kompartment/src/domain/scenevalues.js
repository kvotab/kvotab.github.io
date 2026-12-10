/**
 * A scene against a run: which of the run's series each shape adds up, the
 * nuclides there are to choose between, and the number a shape shows at each
 * output time.
 *
 * ./scenes.js is a scene as data and ./scenegeom.js is its geometry. A shape
 * names series as an app's results do -- a block, and optionally which of its
 * indices -- and shows them **added up**: a waste form indexed by package
 * with no package chosen is all the packages, and a shape given three
 * compartments holds what the three hold. Where the series are per nuclide a
 * picture is of one nuclide at a time, or of all of them together.
 *
 * Pure: a run's outputs and its columns in, numbers out.
 */

import { blocksByName, matchSeries, seriesRefProblem } from './appinputs.js';
import { volumeOf } from './scenegeom.js';

/** The choice of every nuclide added up, where a picture is offered one. */
export const ALL_NUCLIDES = '*';

/**
 * The nuclides the shapes' series are of, in the run's own order. Empty
 * where nothing the shapes show is per nuclide, and then there is no choice
 * to make.
 */
export function sceneNuclides(outputs, shapes) {
	const seen = new Set();
	const marked = new Set();
	for (const shape of shapes ?? []) {
		for (const ref of shape.series ?? []) {
			for (const i of matchSeries(outputs, ref)) {
				if (marked.has(i)) continue;
				marked.add(i);
				if (outputs[i].nuclide != null) seen.add(i);
			}
		}
	}
	const out = [];
	for (const i of [...seen].sort((a, b) => a - b)) {
		const n = outputs[i].nuclide;
		if (!out.includes(n)) out.push(n);
	}
	return out;
}

/**
 * The run's series each shape adds up for one nuclide, by the shape's id.
 *
 * A series that is of no nuclide -- a water volume, a dose summed already --
 * counts whichever is chosen. A shape whose series are all of other nuclides
 * shows nothing of this one, and has an empty list.
 *
 * @param {string|null} nuclide  one of `sceneNuclides`, `ALL_NUCLIDES`, or
 *   null where there are none
 * @returns {Map<string, number[]>} positions in `outputs`
 */
export function scenePicks(outputs, shapes, nuclide) {
	const out = new Map();
	const every = nuclide == null || nuclide === ALL_NUCLIDES;
	for (const shape of shapes ?? []) {
		if (!shape.series?.length) continue;
		const picked = new Set();
		for (const ref of shape.series) {
			for (const i of matchSeries(outputs, ref)) {
				const of = outputs[i].nuclide;
				if (every || of == null || of === nuclide) picked.add(i);
			}
		}
		out.set(shape.id, [...picked].sort((a, b) => a - b));
	}
	return out;
}

/**
 * The unit the picked series share, for the key: empty where they have none,
 * and null where they are of more than one, which no one key can say.
 */
export function sceneUnit(outputs, picks) {
	let unit;
	for (const list of picks.values()) {
		for (const i of list) {
			const u = outputs[i].unit ?? '';
			if (unit === undefined) unit = u;
			else if (u !== unit) return null;
		}
	}
	return unit ?? '';
}

/**
 * What one shape shows at each output time: its series added up, over its
 * volume where the picture is of concentrations.
 *
 * @param {(i: number) => ArrayLike<number>} column  a series' values by its
 *   position in the run's outputs
 * @param {number[]} picked  the shape's series, from `scenePicks`
 * @param {number} times  how many output times the run has
 * @param {number} [volume]  the shape's volume, to divide by; nothing for
 *   amounts
 * @returns {Float64Array|null} null for a shape that shows nothing of the
 *   nuclide chosen. NaN where a series is not a number -- or has not arrived.
 */
export function shapeValues(column, picked, times, volume = null) {
	if (!picked?.length) return null;
	const out = new Float64Array(times);
	for (const i of picked) {
		const col = column(i);
		for (let k = 0; k < times; k++) out[k] += col ? col[k] : NaN;
	}
	if (volume != null) for (let k = 0; k < times; k++) out[k] /= volume;
	return out;
}

/**
 * What every shape of a scene shows, by id, with the most any of them comes
 * to over the run, which is what the picture's scale is drawn up to.
 *
 * @param {object[]} shapes
 * @param {Map<string, number[]>} picks
 * @param {(i: number) => ArrayLike<number>} column
 * @param {number} times
 * @param {'amount'|'volume'} per
 * @returns {{values: Map<string, Float64Array>, top: number, waiting: boolean}}
 *   `waiting` where a value is not a number at the run's first time, which is
 *   a series still on its way more often than one that is not a number
 */
export function sceneValues(shapes, picks, column, times, per = 'amount') {
	const values = new Map();
	let top = 0;
	let waiting = false;
	for (const shape of shapes ?? []) {
		const picked = picks.get(shape.id);
		if (!picked?.length) continue;
		const v = shapeValues(column, picked, times, per === 'volume' ? volumeOf(shape) : null);
		values.set(shape.id, v);
		if (times && Number.isNaN(v[0])) waiting = true;
		for (let k = 0; k < times; k++) {
			const a = Math.abs(v[k]);
			if (a > top && a !== Infinity) top = a;
		}
	}
	return { values, top, waiting };
}

/**
 * What is wrong with what a shape shows, in a sentence, or null: checked
 * against a run's series where they are known and against the model's blocks
 * where they are not, as a result of an app is.
 *
 * @param {Map} [blocks]  the model's blocks by name, from `blocksByName`, for
 *   a caller asking about every shape of a scene
 */
export function shapeProblem(raw, shape, outputs, blocks = null) {
	for (const ref of shape?.series ?? []) {
		const wrong = seriesRefProblem(raw, ref, outputs, blocks);
		if (wrong) return wrong;
	}
	return null;
}

/**
 * What is wrong with what each shape of a scene shows, by the shape's id:
 * only the shapes something is wrong with are in it.
 *
 * @returns {Map<string, string>}
 */
export function shapeProblems(raw, shapes, outputs) {
	const blocks = blocksByName(raw, outputs);
	const out = new Map();
	for (const shape of shapes ?? []) {
		const wrong = shape.series?.length ? shapeProblem(raw, shape, outputs, blocks) : null;
		if (wrong) out.set(shape.id, wrong);
	}
	return out;
}
