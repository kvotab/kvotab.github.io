/**
 * Limits and measured data: what a model's results are set against.
 *
 * A result is seldom read on its own. A dose is read against the limit it has
 * to stay under, a concentration against what was measured in the lake. Both
 * are kept with the model, in its list `references`, and no run reads them:
 *
 *   { kind: 'limit', of, value }     one value of a block, or of one series
 *   { kind: 'data', of, points }     what was measured of one series, each
 *                                    point `[time, value]`, or with how far
 *                                    it reaches, `[time, value, low, high]`
 *
 * with a `name` where somebody has given one and a `comment` for where it is
 * from. Times are in the model's time unit and values in the unit of what they
 * are of, as everything on the chart is. One without a name is called after
 * what it is of, and so follows that through a rename.
 *
 * What is worked out here is what a report says of them: how high the results
 * come under a limit and when they are over it, and how far a model is from
 * what was measured. The chart draws them (../ui/chart.js), and an
 * optimisation can take the measured points for its targets (`targetsFrom`).
 */

import { valueAt } from './apps.js';
import { parted } from './mentions.js';
import * as fdlibm from './fdlibm.js';

export const REFERENCE_KINDS = ['limit', 'data'];

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The list as the model has it, whatever is in it; empty where it has none. */
export const referencesOf = (project) => (Array.isArray(project?.references) ? project.references : []);

/** What one is called: its own name, or what it is and what it is of. */
export function referenceName(ref) {
	const own = String(ref?.name ?? '').trim();
	if (own) return own;
	const of = String(ref?.of ?? '').trim() || '…';
	return ref?.kind === 'data' ? `Measured ${of}` : `Limit on ${of}`;
}

/**
 * A point as four numbers, `low` and `high` NaN where nobody said, or null for
 * one that is not a time and a value.
 */
export function readPoint(p) {
	if (!Array.isArray(p) || p.length < 2) return null;
	const [t, v, low, high] = p.map((x) => (x == null || x === '' ? NaN : Number(x)));
	if (!Number.isFinite(t) || !Number.isFinite(v)) return null;
	const reaches = Number.isFinite(low) && Number.isFinite(high) && low <= high;
	return { t, v, low: reaches ? low : NaN, high: reaches ? high : NaN };
}

/** The points that can be read, in the order of time. */
export function pointsOf(ref) {
	const out = (Array.isArray(ref?.points) ? ref.points : []).map(readPoint).filter(Boolean);
	return out.sort((a, b) => a.t - b.t);
}

/** Points as a file has them: two numbers, or four where a point says how far it reaches. */
export const asPoints = (points) => [...points].sort((a, b) => a.t - b.t)
	.map((p) => (Number.isFinite(p.low) && Number.isFinite(p.high) ? [p.t, p.v, p.low, p.high] : [p.t, p.v]));

/**
 * Those that can be drawn and compared: a limit with a value, data with a
 * point, each of something.
 *
 * @returns {Array<{i: number, kind: string, name: string, of: string, value?: number, points?: object[]}>}
 *   `i` is where in the list each is
 */
export function readReferences(project) {
	const out = [];
	referencesOf(project).forEach((ref, i) => {
		if (!isObject(ref)) return;
		const of = String(ref.of ?? '').trim();
		if (!of) return;
		if (ref.kind === 'limit') {
			const value = ref.value == null || ref.value === '' ? NaN : Number(ref.value);
			if (Number.isFinite(value)) out.push({ i, kind: 'limit', name: referenceName(ref), of, value });
		} else if (ref.kind === 'data') {
			const points = pointsOf(ref);
			if (points.length) out.push({ i, kind: 'data', name: referenceName(ref), of, points });
		}
	});
	return out;
}

/**
 * What keeps one from being drawn, for the problem strip.
 *
 * @param {(series: string) => string|null} [problemWith]  why a run has no
 *   series of that name, null where it has one
 * @param {(name: string) => boolean} [isBlock]  whether a name is that of a
 *   block with results, which a limit may be of
 * @returns {Array<{i: number, name: string, field: string, message: string}>}
 */
export function referenceProblems(project, problemWith = null, isBlock = null) {
	const out = [];
	const own = new Set((Array.isArray(project?.derived) ? project.derived : []).map((d) => String(d?.name ?? '')));
	referencesOf(project).forEach((ref, i) => {
		const say = (field, message) => out.push({ i, name: referenceName(ref), field, message });
		if (!isObject(ref)) { say('kind', 'It is neither a limit nor measured data.'); return; }
		if (!REFERENCE_KINDS.includes(ref.kind)) {
			say('kind', `'${ref.kind}' is not one of ${REFERENCE_KINDS.join(' and ')}.`);
			return;
		}
		const of = String(ref.of ?? '').trim();
		if (!of) { say('of', 'It does not say what it is of.'); return; }
		if (!own.has(of) && !(ref.kind === 'limit' && isBlock?.(of))) {
			const why = problemWith?.(of);
			if (why) say('of', `It is of '${of}', which no run has. ${why}`);
		}
		if (ref.kind === 'limit') {
			if (ref.value == null || ref.value === '' || !Number.isFinite(Number(ref.value))) say('value', `'${ref.value ?? ''}' is not a number.`);
			return;
		}
		const listed = Array.isArray(ref.points) ? ref.points : [];
		const bad = listed.filter((p) => !readPoint(p)).length;
		if (!listed.length) say('points', 'It has no points.');
		else if (bad) say('points', `${bad} of its ${listed.length} points ${bad === 1 ? 'is' : 'are'} not a time and a value.`);
	});
	return out;
}

// --- editing ----------------------------------------------------------------------------

/** A number that was typed or given, or an error that says it is none. */
function number(v, what) {
	const n = v == null || v === '' ? NaN : Number(v);
	if (!Number.isFinite(n)) throw new Error(`'${v ?? ''}' is not ${what}.`);
	return n;
}

/** Points given as an editor has them, as a file has them. */
function pointsFrom(points) {
	const read = (points ?? []).map((p) => (isObject(p) ? p : readPoint(p)));
	if (!read.length || read.some((p) => !p || !Number.isFinite(p.t) || !Number.isFinite(p.v))) {
		throw new Error('Measured data needs at least one point, each a time and a value.');
	}
	return asPoints(read);
}

/** A reference with its keys in the order a file has them, and none that says nothing. */
function tidy({ kind, name, of, value, points, comment, ...rest }) {
	const out = { kind };
	if (String(name ?? '').trim()) out.name = String(name).trim();
	out.of = of;
	if (kind === 'limit') out.value = value;
	else out.points = points;
	if (String(comment ?? '').trim()) out.comment = String(comment).trim();
	return { ...out, ...rest };
}

/** Adds a limit on a block or a series, or measured data of a series. */
export function addReference(project, { kind, of, value, points, name = '', comment = '' }) {
	if (!REFERENCE_KINDS.includes(kind)) throw new Error(`'${kind}' is not one of ${REFERENCE_KINDS.join(' and ')}.`);
	if (!String(of ?? '').trim()) throw new Error('Say what it is of.');
	const ref = tidy({
		kind, name, of: String(of).trim(), comment,
		value: kind === 'limit' ? number(value, 'a number') : undefined,
		points: kind === 'data' ? pointsFrom(points) : undefined,
	});
	if (!Array.isArray(project.references)) project.references = [];
	project.references.push(ref);
	return ref;
}

/** Changes one: its name, what it is of, its value or its points, where it is from. */
export function updateReference(project, i, patch) {
	const was = referencesOf(project)[i];
	if (!isObject(was)) return null;
	const next = { ...was, ...patch };
	if (Object.hasOwn(patch, 'value')) next.value = number(patch.value, 'a number');
	if (Object.hasOwn(patch, 'points')) next.points = pointsFrom(patch.points);
	project.references[i] = tidy(next);
	return project.references[i];
}

/** Takes one off the list. */
export function removeReference(project, i) {
	referencesOf(project).splice(i, 1);
	if (project.references && !project.references.length) delete project.references;
}

// --- what they are of -------------------------------------------------------------------

/**
 * The series of a run a reference is of: the one of its name, and for a limit
 * on a block every series of the block.
 *
 * @param {Array<{label: string, block?: string}>} outputs
 * @returns {number[]} where they are among the outputs
 */
export function seriesOf(outputs, ref) {
	const out = [];
	(outputs ?? []).forEach((o, i) => {
		if (o.label === ref.of || (ref.kind === 'limit' && o.block === ref.of)) out.push(i);
	});
	return out;
}

/** A series' label without its block: `I-129` of `Dose [I-129]`, and all of `Dose`. */
export function indexOf(label) {
	const [, rest] = parted(String(label));
	return rest.startsWith(' [') ? rest.slice(2, -1) : String(label);
}

// --- a limit and the results ------------------------------------------------------------

/**
 * How results stand to a limit: how high they come, when, and between which
 * output times they are over it.
 *
 * @returns {{most: number, when: number, share: number, over: number, from: number, to: number}|null}
 *   `share` is `most` over the limit, `over` how many output times are above
 *   it; null where there is nothing to read
 */
export function againstLimit(t, values, limit) {
	const n = Math.min(t?.length ?? 0, values?.length ?? 0);
	let at = -1;
	let over = 0;
	let from = NaN;
	let to = NaN;
	for (let i = 0; i < n; i++) {
		const v = values[i];
		if (!Number.isFinite(v)) continue;
		if (at < 0 || v > values[at]) at = i;
		if (v > limit) {
			if (!over) from = t[i];
			to = t[i];
			over += 1;
		}
	}
	return at < 0 ? null : { most: values[at], when: t[at], share: values[at] / limit, over, from, to };
}

/** Several series added up, output time by output time. */
export function added(columns) {
	const out = Float64Array.from(columns[0] ?? []);
	for (const c of columns.slice(1)) for (let i = 0; i < out.length; i++) out[i] += c[i];
	return out;
}

// --- a model and what was measured ------------------------------------------------------

/**
 * Each point beside what the model has at its time, read between two output
 * times where it falls between them. A point outside the run has nothing to be
 * set against, and `model` is NaN.
 *
 * @returns {Array<{t, v, low, high, model: number, between: boolean}>}
 */
export function compared(points, t, values) {
	const saved = new Set(Array.from(t));
	return points.map((p) => ({ ...p, model: valueAt(t, values, p.t), between: !saved.has(p.t) }));
}

/**
 * How far a model is from what was measured.
 *
 * As a factor where both are above zero, which is how a concentration known to
 * within a factor is compared: the geometric mean of model over measured, and
 * the spread about it, which is a factor as well. In the unit itself
 * otherwise, as the root mean square of the differences.
 *
 * @param {ReturnType<typeof compared>} rows
 */
export function fitOf(rows) {
	const used = rows.filter((r) => Number.isFinite(r.model));
	const out = {
		points: rows.length, used: used.length, between: used.filter((r) => r.between).length,
		rms: NaN, factor: NaN, spread: NaN, within: 0, factors: 0, bars: 0, inside: 0,
	};
	if (!used.length) return out;
	let squares = 0;
	const logs = [];
	for (const r of used) {
		squares += (r.model - r.v) ** 2;
		if (r.model > 0 && r.v > 0) logs.push(fdlibm.log(r.model / r.v));
		if (Number.isFinite(r.low)) {
			out.bars += 1;
			if (r.model >= r.low && r.model <= r.high) out.inside += 1;
		}
	}
	out.rms = Math.sqrt(squares / used.length);
	out.factors = logs.length;
	if (logs.length) {
		const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
		out.factor = fdlibm.exp(mean);
		if (logs.length > 1) out.spread = fdlibm.exp(Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / (logs.length - 1)));
		const two = fdlibm.log(2) * (1 + 1e-12);
		out.within = logs.filter((x) => Math.abs(x) <= two).length;
	}
	return out;
}

/** The times of points inside the run that are not saved ones, each once. */
export function unsavedTimes(points, saved, t0, t1) {
	const has = [...saved];
	const near = (x) => has.some((s) => Math.abs(s - x) <= 1e-9 * Math.max(Math.abs(s), Math.abs(x)));
	return [...new Set(points.map((p) => p.t))].filter((x) => x >= t0 && x <= t1 && !near(x));
}

/**
 * Measured points as the targets of an optimisation, one a point: the series
 * at that time, by the logarithm where every value is above zero, since a
 * misfit is then a factor whatever the size of the value.
 *
 * A point that says how far it reaches counts by it, as one over the square of
 * its width in that scale, and the middle one of them counts one, so that the
 * weights are of the size of those somebody types.
 *
 * @param {Array<{t, v, low, high}>} points
 * @returns {Array<{output, when, time, value, scale, weight}>}
 */
export function targetsFrom(of, points) {
	const log = points.every((p) => p.v > 0);
	const width = (p) => {
		if (!Number.isFinite(p.low)) return NaN;
		const w = log ? (p.low > 0 ? fdlibm.log(p.high / p.low) : NaN) : (p.high - p.low) / Math.abs(p.v || 1);
		return w > 0 ? w : NaN;
	};
	const known = points.map(width).filter(Number.isFinite).sort((a, b) => a - b);
	const middle = known.length ? known[Math.floor((known.length - 1) / 2)] : NaN;
	return points.map((p) => {
		const w = width(p);
		return {
			output: of, when: 'at', time: p.t, value: p.v, scale: log ? 'log' : 'relative',
			weight: Number.isFinite(w) ? Number(((middle / w) ** 2).toPrecision(3)) : 1,
		};
	});
}
