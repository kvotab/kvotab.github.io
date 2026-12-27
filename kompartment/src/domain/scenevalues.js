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

import { blocksByName, matchShapeSeries, shapeRefProblem, SUMMED_KIND } from './appinputs.js';
import { MAX_SERIES } from './apps.js';
import { systemPaths } from './systems.js';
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
			for (const i of matchShapeSeries(outputs, ref)) {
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
			for (const i of matchShapeSeries(outputs, ref)) {
				const of = outputs[i].nuclide;
				if (every || of == null || of === nuclide) picked.add(i);
			}
		}
		out.set(shape.id, [...picked].sort((a, b) => a - b));
	}
	return out;
}

/**
 * Where a shape's series are in a sample, for a picture of the spread: each
 * by its label, as a sample keeps a block's series; and a sub-system the
 * shape stands for as the sums the sample made of it, which it keeps in place
 * of what is inside (`SUMMED_KIND`). Null where the sample keeps not all of
 * the shape: a statistic of some of its series would be of a smaller amount,
 * not of the shape.
 *
 * @param {object[]} runOutputs  the run's, which the picture's shapes are picked from
 * @param {object[]} sampleOutputs  the sample's kept series
 * @param {(label: string) => number|undefined} kOf  a run's series in the sample, by its label
 * @param {object} shape
 * @param {string|null} nuclide  as `scenePicks` takes it
 * @returns {number[]|null} positions in `sampleOutputs`
 */
export function sampleKs(runOutputs, sampleOutputs, kOf, shape, nuclide) {
	const summed = summedIn(sampleOutputs);
	const ks = new Set();
	for (const ref of shape.series ?? []) {
		const one = [{ id: '', series: [ref] }];
		if (ref?.block && summed.has(ref.block)) {
			for (const k of scenePicks(sampleOutputs, one, nuclide).get('')) ks.add(k);
			continue;
		}
		for (const i of scenePicks(runOutputs, one, nuclide).get('') ?? []) {
			const k = kOf(runOutputs[i].label);
			if (k === undefined) return null;
			ks.add(k);
		}
	}
	return [...ks].sort((a, b) => a - b);
}

const summedCache = new WeakMap();

/** The sub-systems a sample keeps as sums, by path: once per sample. */
function summedIn(outputs) {
	if (!Array.isArray(outputs)) return new Set();
	let set = summedCache.get(outputs);
	if (!set) {
		set = new Set();
		for (const o of outputs) if (o?.kind === SUMMED_KIND) set.add(o.block);
		summedCache.set(outputs, set);
	}
	return set;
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
 * A shape's series added up where the run is (`sums`), as `shapeValues` gives
 * it: a copy, over the shape's volume where there is one -- the same to the
 * bit, since the sum was made in the same order -- and NaN throughout until
 * it has come.
 *
 * @param {ArrayLike<number>|null|undefined} sum
 * @param {number} times
 * @param {number} [volume]
 * @returns {Float64Array}
 */
export function summedValues(sum, times, volume = null) {
	if (!sum) return new Float64Array(times).fill(NaN);
	const out = Float64Array.from(sum);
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
 * @param {((groups: number[][]) => {values: ArrayLike<number>[]|null, waiting: boolean, gone?: string})|null} [sums]
 *   the run's series added up where it is, a group a shape, where the run can
 *   do that: then no series of it is read here (`column` is not called)
 * @returns {{values: Map<string, Float64Array>, top: number, waiting: boolean, gone?: string}}
 *   `waiting` where a value is not a number at the run's first time, which is
 *   a series still on its way more often than one that is not a number; `gone`
 *   why the sums are not to come, where they are not
 */
export function sceneValues(shapes, picks, column, times, per = 'amount', sums = null) {
	const values = new Map();
	let top = 0;
	let waiting = false;
	const drawn = (shapes ?? []).filter((shape) => picks.get(shape.id)?.length);
	const got = sums ? sums(drawn.map((shape) => picks.get(shape.id))) : null;
	drawn.forEach((shape, j) => {
		const volume = per === 'volume' ? volumeOf(shape) : null;
		const v = got ? summedValues(got.values?.[j], times, volume) : shapeValues(column, picks.get(shape.id), times, volume);
		values.set(shape.id, v);
		if (times && Number.isNaN(v[0])) waiting = true;
		for (let k = 0; k < times; k++) {
			const a = Math.abs(v[k]);
			if (a > top && a !== Infinity) top = a;
		}
	});
	return got?.gone ? { values, top, waiting: false, gone: got.gone } : { values, top, waiting };
}

/**
 * The most a shape shows over the run, and the output time it first shows it
 * at: what a map of peaks and a map of when they fall are drawn from. Read as
 * a Value part reads its peak (`statistic` in ./apps.js): the largest number
 * -- not the largest size -- over the times that are numbers.
 *
 * @param {ArrayLike<number>|null} values  a shape's, from `sceneValues`
 * @returns {{value: number, k: number}} the peak and the place of its time
 *   among the run's; NaN and -1 where no time is a number
 */
export function peakOf(values) {
	let value = NaN;
	let k = -1;
	const n = values?.length ?? 0;
	for (let i = 0; i < n; i++) {
		const v = values[i];
		if (!Number.isFinite(v)) continue;
		if (k < 0 || v > value) {
			value = v;
			k = i;
		}
	}
	return { value, k };
}

/** The peak of what each shape shows (`peakOf`), by the shape's id. */
export function scenePeaks(values) {
	const out = new Map();
	for (const [id, series] of values ?? []) out.set(id, peakOf(series));
	return out;
}

/**
 * Where each shape's series of a run are in another run, one kept beside it
 * to set it against: the same series, by what they are called, in the same
 * unit. A shape one of whose series the other run has not got, or counts in
 * another unit, is null: a sum of some of them would be another sum, and its
 * difference no difference of the two runs.
 *
 * @param {object[]} outputs  the run's
 * @param {Map<string, number[]>} picks  each shape's series in the run (`scenePicks`)
 * @param {object[]} other  the other run's outputs
 * @returns {Map<string, number[]|null>} by the shape's id, places in `other`
 */
export function keptPicks(outputs, picks, other) {
	const at = new Map();
	(other ?? []).forEach((o, i) => { if (!at.has(o.label)) at.set(o.label, i); });
	const out = new Map();
	for (const [id, picked] of picks) {
		const found = picked.map((i) => {
			const j = at.get(outputs[i].label);
			return j !== undefined && (other[j].unit ?? '') === (outputs[i].unit ?? '') ? j : undefined;
		});
		out.set(id, found.some((j) => j === undefined) ? null : found);
	}
	return out;
}

/**
 * A series read at other times: what a run reported at its own output times
 * holds at another run's -- between two of its times on the straight line
 * between them, and before its first or after its last no number. At the
 * same times it is the same numbers.
 *
 * @param {ArrayLike<number>} values  at the times `from`
 * @param {ArrayLike<number>} from  its times, in order
 * @param {ArrayLike<number>} to  the times it is wanted at
 * @returns {Float64Array}
 */
export function ontoTimes(values, from, to) {
	const out = new Float64Array(to.length);
	const n = from.length;
	if (n === to.length && Array.prototype.every.call(to, (t, k) => t === from[k])) {
		for (let k = 0; k < n; k++) out[k] = values[k];
		return out;
	}
	let j = 0;
	for (let k = 0; k < to.length; k++) {
		const t = to[k];
		if (!n || !(t >= from[0] && t <= from[n - 1])) {
			out[k] = NaN;
			continue;
		}
		if (from[j] > t) j = 0;
		// To the last of its times at or before this one: a time the two have in
		// common is read as it is, not as the far end of a line, which loses it
		// beside a number many decades larger.
		while (j < n - 1 && from[j + 1] <= t) j++;
		if (from[j] === t || j === n - 1) {
			out[k] = values[j];
			continue;
		}
		const f = (t - from[j]) / (from[j + 1] - from[j]);
		out[k] = values[j] + (values[j + 1] - values[j]) * f;
	}
	return out;
}

/**
 * The output times a picture is drawn at for each of the times named, in the
 * order they are named: the nearest to each. Two names nearest one output
 * time are one picture, and a name that is not a number is none.
 *
 * @param {ArrayLike<number>} t  the run's output times
 * @param {number[]} times  the times named, in the model's time unit
 * @returns {number[]} places among the run's output times
 */
export function nearestSteps(t, times) {
	const out = [];
	const n = t?.length ?? 0;
	if (!n) return out;
	for (const at of times ?? []) {
		if (!Number.isFinite(at)) continue;
		let best = 0;
		for (let k = 1; k < n; k++) if (Math.abs(t[k] - at) < Math.abs(t[best] - at)) best = k;
		if (!out.includes(best)) out.push(best);
	}
	return out;
}

/**
 * What a file of a run on a scene says of each shape: the variables a program
 * that opens it is given to colour the shapes by.
 *
 * One for each nuclide the shapes' series are of, and one more of all of them
 * together where there are several -- the choices a picture offers, all at
 * once, since a file is opened by a program that has a list to choose from
 * and a picture has one colour a shape. Where nothing the shapes show is per
 * nuclide there is one variable. Each is named for a list of that kind:
 * `Tc-99 [Bq]`, `All nuclides [Bq/m³]`, `Amount [m³]`.
 *
 * @param {object[]} outputs  the run's
 * @param {object[]} shapes
 * @param {'amount'|'volume'} per
 * @returns {{variables: Array<{nuclide: string|null, name: string, what: string, unit: string|null, picks: Map<string, number[]>}>, needs: number[]}}
 *   `what` the variable in words, for a page that explains a file; `unit` as
 *   the variable is in, with the volume it is over where it is; `needs` the
 *   series the variables are made of, by their place in `outputs`
 */
export function sceneVariables(outputs, shapes, per = 'amount') {
	const nuclides = sceneNuclides(outputs, shapes);
	const choices = nuclides.length > 1 ? [...nuclides, ALL_NUCLIDES] : nuclides.length ? nuclides : [null];
	const needs = new Set();
	const variables = choices.map((nuclide) => {
		const picks = scenePicks(outputs, shapes, nuclide);
		for (const list of picks.values()) for (const i of list) needs.add(i);
		const own = sceneUnit(outputs, picks);
		const unit = own == null ? null : per === 'volume' ? `${own || '1'}/m³` : own;
		const of = nuclide === ALL_NUCLIDES ? 'All nuclides' : (nuclide ?? 'Amount');
		let what = 'what the shape holds';
		if (nuclide === ALL_NUCLIDES) what += ' of all the nuclides together';
		else if (nuclide != null) what += ` of ${nuclide}`;
		if (per === 'volume') what += ', over the volume of the shape';
		return { nuclide, name: unit ? `${of} [${unit}]` : of, what, unit, picks };
	});
	return { variables, needs: [...needs].sort((a, b) => a - b) };
}

/**
 * A variable of `sceneVariables` at some of the run's output times: a number
 * a shape at each, in the shapes' order.
 *
 * @param {number[]} steps  the output times wanted, by their place in the run
 * @param {ArrayLike<number>[]|null} [sums]  the variable's groups
 *   (`variableGroups`) added up where the run is, where they were: then no
 *   series is read here
 * @returns {Float64Array[]} one a step. NaN for a shape that shows nothing
 *   of the variable, and where a series is not a number
 */
export function variableValues(shapes, variable, column, times, per, steps, sums = null) {
	const out = steps.map(() => new Float64Array(shapes.length).fill(NaN));
	shapes.forEach((shape, s) => {
		const volume = per === 'volume' ? volumeOf(shape) : null;
		// Added up where the run is, a group a shape (`variableGroups`), where they were.
		const v = sums ? (variable.picks.get(shape.id)?.length ? summedValues(sums[s], times, volume) : null)
			: shapeValues(column, variable.picks.get(shape.id), times, volume);
		if (v) steps.forEach((k, j) => { out[j][s] = v[k]; });
	});
	return out;
}

/**
 * The groups of a variable's series a run adds up where it is, for
 * `variableValues`: one a shape, in the shapes' order, empty for a shape that
 * shows nothing of it.
 *
 * @returns {number[][]}
 */
export function variableGroups(shapes, variable) {
	return shapes.map((shape) => variable.picks.get(shape.id) ?? []);
}

/**
 * Which of a run's output times a file of it holds, where every one of them
 * would make it larger than `most`: the first, then every so many, and the
 * last whatever the step.
 *
 * @param {number} times  how many output times the run has
 * @param {number} each  what one of them takes of the file, in any unit
 * @param {number} most  what the file may come to, in that unit
 * @returns {{steps: number[], stride: number}}
 */
export function stepsWithin(times, each, most) {
	const room = Math.max(2, Math.floor(most / Math.max(each, 1e-9)));
	const stride = times <= room ? 1 : Math.ceil((times - 1) / (room - 1));
	const steps = [];
	for (let k = 0; k < times; k += stride) steps.push(k);
	if (times && steps[steps.length - 1] !== times - 1) steps.push(times - 1);
	return { steps, stride };
}

/**
 * The output times a run is played through: every one of a run of up to
 * `most`, of a longer run every so many from the first, and the last whatever
 * the step. What a play button steps through, and so what a moving picture of
 * the run is made of.
 *
 * @param {number} times  how many output times the run has
 * @param {number} most  the most steps a run is played in
 * @returns {{steps: number[], stride: number}}
 */
export function playedSteps(times, most) {
	const stride = Math.max(1, Math.ceil(times / most));
	const steps = [];
	for (let k = 0; k < times; k += stride) steps.push(k);
	if (times && steps[steps.length - 1] !== times - 1) steps.push(times - 1);
	return { steps, stride };
}

/**
 * What is wrong with what a shape shows, in a sentence, or null: checked
 * against a run's series where they are known and against the model's blocks
 * where they are not, as a result of an app is.
 *
 * @param {Map} [blocks]  the model's blocks by name, from `blocksByName`, for
 *   a caller asking about every shape of a scene
 */
export function shapeProblem(raw, shape, outputs, blocks = null, pathsOf = null) {
	for (const ref of shape?.series ?? []) {
		const wrong = shapeRefProblem(raw, ref, outputs, blocks, pathsOf);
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
	// A sub-system a shape names stands for what it holds: the model's are
	// read once, where one is asked about, off the blocks already in hand.
	let paths = null;
	const pathsOf = () => (paths ??= new Set(systemPaths(raw, blocks ? [...blocks.values()].map((e) => e.block) : null)));
	const out = new Map();
	for (const shape of shapes ?? []) {
		const wrong = shape.series?.length ? shapeProblem(raw, shape, outputs, blocks, pathsOf) : null;
		if (wrong) out.set(shape.id, wrong);
		else if (shape.listed > MAX_SERIES) {
			// Listed in the file, and more than a shape shows: the first are shown.
			out.set(shape.id, `It lists ${shape.listed.toLocaleString('en')} series and shows the first ${MAX_SERIES}: `
				+ 'have it stand for the sub-system they are in, by its path, rather than list them.');
		}
	}
	return out;
}
