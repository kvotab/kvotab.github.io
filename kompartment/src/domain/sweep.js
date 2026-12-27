/**
 * A sweep: the model run at each of a row of values of one input, the rest
 * held where they are.
 *
 * A tornado moves an input to two places and asks how far the output went. A
 * sweep moves it along a row and asks how it got there: whether the answer
 * rises in proportion, levels off, has its top in the middle of the range or
 * falls over an edge. It needs no distribution, only values -- and a second
 * input may be moved with the first, which gives a line for each of its.
 *
 * What a sweep is before anything is run is here: which values, of what, in
 * which order; and after it, how the runs lie along the axis of a chart and in
 * the rows of a table. The runs themselves are a design like a tornado's
 * (`designFor` in ../sim/probabilistic.js), and the window it is asked for in
 * is ../ui/sweepdialog.js.
 *
 * RUN 0 IS THE MODEL ITSELF, everything at its own value: what every other run
 * is set against, and a point of the curve where that value lies in the range.
 */

import { STATS, STAT_LABEL, statisticOf } from './categories.js';
import { asDistribution, valueAtProbability } from './sample.js';

/** How the values lie between the ends of a row. */
export const SPACINGS = {
	factor: 'by equal factors',
	even: 'evenly',
	list: 'typed one by one',
};

/** The most values of the first input: past that the curve is no better for more. */
export const MOST_VALUES = 200;

/** The most of a second: each is a line of its own, told from the others by its colour. */
export const MOST_SECOND = 8;

/** How many values a row has to begin with: ten steps, with one in the middle. */
export const POINTS = 11;

/** What a run may be read for: a statistic of its curve, and when it was at its largest. */
export const SWEEP_STATS = ['max', 'when', ...STATS.filter((s) => s !== 'max')];
export const SWEEP_STAT_LABEL = { ...STAT_LABEL, when: 'time of the peak' };

/** What stands for all the values of a parameter at once. No name of one has a space in it. */
export const everyKey = (name) => `every ${name}`;

/** The parameter a key stands for all the values of; null for the key of one. */
export const nameOfEvery = (key) => (String(key).startsWith('every ') ? String(key).slice(6) : null);

const figures = (v, n) => Number(v.toPrecision(n));

/**
 * A number as it is typed and read: every figure it has, and with a power of
 * ten where that is the shorter way to say one whose zeros would have to be
 * counted.
 */
export function inText(v) {
	const plain = String(v);
	const size = Math.abs(v);
	if (!(size > 0 && size < 1e-3) && !(size >= 1e5 && Number.isFinite(v))) return plain;
	const power = v.toExponential().replace('e+', 'e');
	return power.length < plain.length ? power : plain;
}
const inTexts = (values) => values.map(inText).join(', ');

/** Units that say a number has none. */
const NO_UNIT = new Set(['', '-', '–', '—', '1', 'unitless', 'dimensionless', 'fraction']);

/**
 * How far up values go to begin with. A number of at most one without a unit
 * may be a share of something -- a porosity, a fraction -- and a share does not
 * go past one, whatever else is not known about it.
 */
const topOf = (values) => (values.every((v) => NO_UNIT.has(String(v.unit ?? '').trim()) && v.value >= 0 && v.value <= 1) ? 1 : Infinity);

/**
 * What can be swept: every value of every parameter, under the name a sample
 * and the optimiser have for it too (`Kd[I-129]`) -- and, before those of a
 * parameter with several, all of them together. They have no one value to be
 * moved to, so they are moved by a factor.
 *
 * @param {Array<{key: string, name: string, value: number, unit?: string, spec?: object}>} variables
 *   as `variablesOf` in ../sim/calibrate.js lists them, a parameter's together
 * @returns {Array<{key, name, label, every: boolean, count: number, value: number, top: number, unit: string, spec: object|null}>}
 *   `value` is where the model has it -- one, of a factor -- `top` how far up a
 *   row of values goes to begin with, and `spec` its distribution
 */
export function sweepInputs(variables) {
	const out = [];
	for (let i = 0; i < variables.length;) {
		const { name } = variables[i];
		let j = i;
		while (j < variables.length && variables[j].name === name) j += 1;
		const of = variables.slice(i, j);
		// By a factor, nothing but zeros stays nothing but zeros.
		const largest = of.reduce((most, v) => Math.max(most, Math.abs(v.value)), 0);
		if (of.length > 1 && largest > 0) {
			out.push({
				key: everyKey(name), name, label: `${name}, every index at once`, every: true, count: of.length,
				value: 1, top: topOf(of) / largest, unit: '', spec: null,
			});
		}
		for (const v of of) {
			out.push({
				key: v.key, name, label: v.key, every: false, count: 1,
				value: v.value, top: topOf([v]), unit: v.unit ?? '', spec: v.spec ?? null,
			});
		}
		i = j;
	}
	return out;
}

/** Whether two inputs are of the same number, in part or in whole, and cannot be moved apart. */
export const sameNumber = (a, b) => a.key === b.key || (a.name === b.name && (a.every || b.every));

/**
 * The 1st percentile and the 99th of an input's distribution, which a row
 * begins with and the window says; no numbers for one with none.
 *
 * @returns {[number, number]}
 */
export function spanOf(spec) {
	const by = asDistribution(spec);
	return [valueAtProbability(by, 0.01), valueAtProbability(by, 0.99)];
}

/**
 * A row to begin with. Over the distribution, where the input has one: from
 * its 1st percentile to its 99th. Otherwise a decade either side of the value
 * the model holds, as the optimiser's bounds are -- and no further up than
 * `top`.
 *
 * @param {object} input    of `sweepInputs`
 * @param {number} [points]
 * @returns {{key: string, spacing: string, from: string, to: string, points: string, list: string}}
 *   as the window has it: texts, to be typed over
 */
export function suggestAxis(input, points = POINTS) {
	const axis = (from, to, spacing) => ({
		key: input.key, spacing, from: inText(from), to: inText(to), points: String(points), list: '',
	});
	if (input.spec) {
		const [low, high] = spanOf(input.spec).map((v) => figures(v, 3));
		if (high > low) return axis(low, high, low > 0 && high / low >= 10 ? 'factor' : 'even');
	}
	const v = input.value;
	if (v > 0) return axis(figures(v / 10, 12), figures(Math.min(10 * v, input.top), input.every ? 3 : 12), 'factor');
	if (v < 0) return axis(figures(2 * v, 12), 0, 'even');
	return axis(0, 1, 'even');
}

/** A row as the model's file has it, as texts to be typed over. */
const rowFrom = (a) => ({
	key: a.of,
	spacing: Array.isArray(a.values) ? 'list' : a.spacing === 'even' ? 'even' : 'factor',
	from: a.from == null ? '' : inText(a.from), to: a.to == null ? '' : inText(a.to), points: String(a.points ?? POINTS),
	list: Array.isArray(a.values) ? inTexts(a.values) : '',
});

/**
 * What the window that asks for a sweep has in it: which inputs, one or two,
 * and the rows as they were last typed -- of every input there was one for, so
 * that an input chosen again has its values as they were left.
 *
 * It begins with what was swept last, by this page or by the file's record of
 * it (`simulation.sweep`), unless a parameter is selected that has nothing to do
 * with that: then that parameter is the one meant.
 *
 * @param {Array} inputs  of `sweepInputs`
 * @param {object} [from]
 * @param {{keys: string[], rows: object[]}|null} [from.last]  this page's
 * @param {{axes: object[]}|null} [from.record]  the file's
 * @param {string|null} [from.prefer]  the parameter selected
 * @returns {{keys: string[], rows: object[]}}  `rows[n][key]` is the row the
 *   input `key` had as the first (0) or the second (1)
 */
export function setupFrom(inputs, { last = null, record = null, prefer = null } = {}) {
	const by = new Map(inputs.map((i) => [i.key, i]));
	// An input that has another name since is in the record by it, and not in
	// what the page remembers.
	const left = last?.keys.filter((key) => by.has(key)).length;
	const recorded = Array.isArray(record?.axes) ? record.axes.filter((a) => by.has(a?.of)).length : 0;
	const stands = last && (left === last.keys.length || left >= recorded);
	const setup = stands ? last : { keys: [], rows: [{}, {}] };
	if (!stands && recorded) {
		for (const a of record.axes) {
			const n = setup.keys.length;
			if (n > 1 || !by.has(a?.of)) continue;
			setup.keys.push(a.of);
			setup.rows[n][a.of] = rowFrom(a);
		}
	}
	setup.keys = setup.keys.filter((key) => by.has(key));
	const meant = prefer && by.get(setup.keys[0])?.name !== prefer ? inputs.find((i) => i.name === prefer) : null;
	if (meant) setup.keys = [meant.key];
	if (!setup.keys.length && inputs.length) setup.keys = [inputs[0].key];
	if (setup.keys.length > 1 && sameNumber(by.get(setup.keys[0]), by.get(setup.keys[1]))) setup.keys.length = 1;
	return setup;
}

/** The row of an input as the first (0) or the second (1) of a sweep: as it was left, or one to begin with. */
export const rowOf = (setup, n, input) => (setup.rows[n][input.key] ??= suggestAxis(input, n ? 3 : POINTS));

/**
 * What the model's file keeps of a sweep, so that it can be had again.
 *
 * @param {Array<{row: object, values: number[]}>} axes  the rows as typed, and
 *   the values they come to
 * @param {(text: string) => number|null} read
 */
export const recordOf = (axes, read) => ({
	axes: axes.map(({ row, values }) => (row.spacing === 'list' ? { of: row.key, values }
		: { of: row.key, spacing: row.spacing, from: read(row.from), to: read(row.to), points: values.length })),
});

/**
 * Values with no more figures than it takes to tell them apart: each within a
 * hundredth of the way to its neighbour of where the arithmetic put it. A
 * fifth of a decade is 1.584893192461114 of a factor to a computer, and 1.585
 * to whoever reads the axis.
 */
function readable(values) {
	const gap = (i) => Math.min(
		i > 0 ? values[i] - values[i - 1] : Infinity,
		i + 1 < values.length ? values[i + 1] - values[i] : Infinity,
	);
	for (let n = 3; n < 15; n++) {
		// The ends are what was typed.
		const out = values.map((v, i) => (i === 0 || i === values.length - 1 ? v : figures(v, n)));
		if (out.every((v, i) => Math.abs(v - values[i]) <= 0.01 * gap(i))) return out;
	}
	return values;
}

/**
 * The values of a row as it was typed, the smallest first, or why there are none.
 *
 * @param {{spacing: string, from: string, to: string, points: string, list: string}} axis
 * @param {object} how
 * @param {(text: string) => number|null} how.read      reads a number (`readNumber` in ../ui/readnum.js)
 * @param {(text: string) => {values: number[], bad: string[]}} how.readList  and a list of them
 * @param {number} [how.most]
 * @returns {{values: number[], why: string}}
 */
export function axisValues(axis, { read, readList, most = MOST_VALUES }) {
	const none = (why) => ({ values: [], why });
	if (axis.spacing === 'list') {
		const { values, bad } = readList(axis.list);
		if (bad.length) return none(`“${bad[0]}” is not a number.`);
		const row = [...new Set(values)].sort((a, b) => a - b);
		if (row.length < 2) return none('Type two values or more.');
		if (row.length > most) return none(`At most ${most} values can be run, and these are ${row.length.toLocaleString('en')}.`);
		return { values: row, why: '' };
	}
	const ends = [];
	for (const [text, where] of [[axis.from, 'begin'], [axis.to, 'end']]) {
		const v = read(text);
		if (v == null) return none(String(text ?? '').trim() ? `“${text}” is not a number.` : `Say where the values ${where}.`);
		ends.push(v);
	}
	const n = read(axis.points);
	if (!Number.isInteger(n) || n < 2 || n > most) return none(`From 2 to ${most} values can be run.`);
	const [low, high] = ends[0] < ends[1] ? ends : [ends[1], ends[0]];
	if (low === high) return none('The values begin and end at the same place.');
	if (axis.spacing === 'factor' && !(low * high > 0)) {
		return none('Equal factors need both ends on the same side of zero: move one of them, or take the values evenly.');
	}
	const row = Array.from({ length: n }, (_, i) => {
		if (i === 0) return low;
		if (i === n - 1) return high;
		const f = i / (n - 1);
		return axis.spacing === 'factor' ? low * (high / low) ** f : low + (high - low) * f;
	});
	return { values: readable(row), why: '' };
}

/** How many runs a sweep is: one of the model as it is, and one for each value of the first input at each of the second. */
export const runsOf = (axes) => 1 + axes.reduce((n, { values }) => n * values.length, 1);

/**
 * What run `i` has its inputs at, one value an axis -- or null for run 0,
 * which has the model's own. The first input's values go by the fastest.
 *
 * @param {Array<{values: number[]}>} axes
 * @returns {number[]|null}
 */
export function valuesAt(axes, i) {
	if (i === 0) return null;
	let rest = i - 1;
	return axes.map(({ values }) => {
		const k = rest % values.length;
		rest = (rest - k) / values.length;
		return values[k];
	});
}

/** An input at a value, in words: `Kd[I-129] = 0.002`, or `Kd × 2` where all of its values are moved. */
export const saysAt = (axis, value) => (axis.every ? `${axis.name} × ${inText(value)}` : `${axis.key} = ${inText(value)}`);

/** Where a run has its inputs, in the same words. */
export function saysRun(axes, i) {
	const at = valuesAt(axes, i);
	return at ? axes.map((a, k) => saysAt(a, at[k])).join(', ') : 'the model’s own values';
}

/** A row of values in a line: all of a few, the first and the last of many. */
export const saysValues = (values) => (values.length <= 7 ? inTexts(values)
	: `${inTexts(values.slice(0, 4))} … ${inTexts(values.slice(-2))}`);

/** A row by how many it is and of what: `11 values of Kd[I-129]`, `11 factors on Kd`. */
export const saysMany = (axis) => `${axis.values.length} ${axis.every ? `factors on ${axis.name}` : `values of ${axis.key}`}`;

/**
 * The parameters' values at one point of a sweep, as the model would have them
 * written into it (`takeValues` in ./edit.js): a factor is put on each of the
 * values it is of.
 *
 * @param {Array<{key: string, name: string, every: boolean}>} axes
 * @param {number[]} at  a value for each
 * @param {Array<{key: string, name: string, value: number}>} variables  as the
 *   model had them when it was swept
 * @returns {Array<{key: string, value: number}>}
 */
export function settingsAt(axes, at, variables) {
	return axes.flatMap((a, k) => (a.every
		? variables.filter((v) => v.name === a.name).map((v) => ({ key: v.key, value: v.value * at[k] }))
		: [{ key: a.key, value: at[k] }]));
}

/** What a sweep is over, in words: `11 values of Kd[I-129], for each of 3 values of Rd`. */
export const saysSweep = ([first, second]) => `${saysMany(first)}${second ? `, for each of ${saysMany(second)}` : ''}`;

/** What its answer is drawn against, for a title: `Kd[I-129], for each of 3 values of Rd`. */
export const saysAgainst = ([first, second]) => `${first.every ? `${first.name}, every index at once` : first.key}${
	second ? `, for each of ${saysMany(second)}` : ''}`;

/** The same number, but for what arithmetic leaves in its last figures. */
const alike = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

/** How far a line may go and still be level, one and the same number all along: to five figures. */
export const LEVEL = 1e-5;

/**
 * How far apart numbers lie, as a share of the largest of them.
 *
 * @param {ArrayLike<number>} values  those of the runs that finished, and NaN
 * @returns {number}  NaN of fewer than two
 */
export function spreadOf(values) {
	let [lo, hi, n] = [Infinity, -Infinity, 0];
	for (const v of values) {
		if (!Number.isFinite(v)) continue;
		n += 1;
		lo = Math.min(lo, v);
		hi = Math.max(hi, v);
	}
	return n < 2 ? NaN : hi === lo ? 0 : (hi - lo) / Math.max(Math.abs(lo), Math.abs(hi));
}

/**
 * How far apart, as a share, two runs may lie on a number the input between
 * them has nothing to do with. Each takes steps of its own through time, so
 * they agree on it only as far as the solver is held to: an error of about the
 * relative tolerance a step, of which some add up. Over the examples it comes to
 * ten times the tolerance at the most.
 *
 * @param {number} rtol  what the runs were held to
 */
export const unsureOf = (rtol) => Math.max(LEVEL, 10 * (Number(rtol) || 0));

/**
 * How far apart the runs' curves of one output go, as a share of the largest
 * any of them comes to. Of the whole curves, and not of a number read off each:
 * what a curve has sunk to below the tolerances is no number to go by.
 *
 * @param {ArrayLike<number>} values  one run's curve after another's
 * @param {number} times              how many points a curve has
 */
export function curvesApart(values, times) {
	let [far, most] = [0, 0];
	for (let j = 0; j < times; j++) {
		let [lo, hi] = [Infinity, -Infinity];
		for (let i = j; i < values.length; i += times) {
			const v = values[i];
			if (!Number.isFinite(v)) continue;
			if (v < lo) lo = v;
			if (v > hi) hi = v;
		}
		if (hi < lo) continue;
		far = Math.max(far, hi - lo);
		most = Math.max(most, Math.abs(lo), Math.abs(hi));
	}
	return most > 0 ? far / most : 0;
}

/** How far an output has to go to be worth opening on, where there is another that goes further. */
const WORTH_SEEING = 0.01;

/**
 * Which output the answer of a sweep opens on: the one that was meant, where
 * the input moves it by a hundredth or more, or else another that it does. Where
 * it moves nothing as far as that, the one that was meant if it moves at all, or
 * else another that does -- and where nothing does, the one that was meant.
 *
 * @param {number} meant
 * @param {(moves: (k: number) => boolean) => number|undefined} another  the
 *   first of the outputs that moves, in the order they would be looked for
 * @param {(k: number) => number} apart  how far an output goes (`curvesApart`)
 * @param {number} unsure  how far one may that nothing moves (`unsureOf`)
 */
export function opensOn(meant, another, apart, unsure) {
	for (const least of [Math.max(WORTH_SEEING, unsure), unsure]) {
		const moves = (k) => apart(k) > least;
		const k = moves(meant) ? meant : another(moves);
		if (k !== undefined) return k;
	}
	return meant;
}

/**
 * The runs as lines along the first input's values: one, or one for each value
 * of a second input. The model's own value is a point of a single line where
 * it falls between two others, since run 0 is there to be shown.
 *
 * @param {Array<{values: number[]}>} axes
 * @param {number[]} own  what the model holds of each input; 1 for a factor
 * @returns {{x: number[], lines: Array<{value: number|null, runs: number[]}>, own: number}}
 *   `runs[k]` the run at `x[k]`; `own` which of `x` the model's own value is, or -1
 */
export function layOut(axes, own) {
	const [first, second] = axes;
	const x = [...first.values];
	const n = x.length;
	let at = x.findIndex((v) => alike(v, own[0]));
	if (second) {
		return { x, own: at, lines: second.values.map((value, j) => ({ value, runs: x.map((_, k) => 1 + j * n + k) })) };
	}
	const runs = x.map((_, k) => 1 + k);
	if (at < 0 && own[0] > x[0] && own[0] < x[n - 1]) {
		at = x.findIndex((v) => v > own[0]);
		x.splice(at, 0, own[0]);
		runs.splice(at, 0, 0);
	}
	return { x, own: at, lines: [{ value: null, runs }] };
}

/**
 * The outputs one can be drawn among: its block over every index of one of its
 * lists, the others as this one has them. Its material's list, where it has one
 * with more than this in it, or else the longest.
 *
 * @param {Array<{block: string, dims?: string[], index?: string[]|null, nuclide?: string|null}>} outputs
 * @param {number} index
 * @returns {{list: string, indices: number[]}|null}  null where there is no other
 */
export function amongIts(outputs, index) {
	const one = outputs[index];
	const dims = one?.dims ?? [];
	if (!dims.length || !one.index) return null;
	const along = dims.map(() => []);
	outputs.forEach((o, i) => {
		if (o.block !== one.block || o.index?.length !== dims.length) return;
		const apart = dims.map((_, k) => k).filter((k) => o.index[k] !== one.index[k]);
		if (!apart.length) for (const row of along) row.push(i);
		else if (apart.length === 1) along[apart[0]].push(i);
	});
	const material = one.nuclide == null ? -1 : one.index.indexOf(one.nuclide);
	const at = along[material]?.length > 1 ? material
		: along.reduce((best, row, k) => (row.length > along[best].length ? k : best), 0);
	return along[at].length > 1 ? { list: dims[at], indices: along[at] } : null;
}

/**
 * One number of a run's curve: a statistic of it, or -- `when` -- the time it
 * was at its largest, the first of them where it was there more than once.
 *
 * @param {ArrayLike<number>} values  the runs' curves of one output, one after another
 * @param {ArrayLike<number>} t
 * @param {number} i   which run
 * @param {string} stat  of `SWEEP_STATS`
 * @param {number} at   which time, where that is asked for
 */
export function readingOf(values, t, i, stat, at) {
	const times = t.length;
	if (stat !== 'when') return statisticOf(values, times, i, stat, at);
	const from = i * times;
	let best = -1;
	for (let j = 0; j < times; j++) {
		const v = values[from + j];
		if (Number.isFinite(v) && (best < 0 || v > values[from + best])) best = j;
	}
	return best < 0 ? NaN : t[best];
}

/**
 * The table of a sweep, for a spreadsheet or a file: a row for each value, with
 * a column for each line of the chart.
 *
 * @param {string} head  what the first input is, with its unit
 * @param {ArrayLike<number>} x
 * @param {Array<{label: string, values: ArrayLike<number>}>} lines
 * @returns {string[][]}
 */
export function sweepCells(head, x, lines) {
	const cell = (v) => (Number.isFinite(v) ? String(v) : '');
	return [
		[head, ...lines.map((l) => l.label)],
		...Array.from(x, (v, k) => [String(v), ...lines.map((l) => cell(l.values[k]))]),
	];
}
