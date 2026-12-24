/**
 * The peaks and totals a model asks for: the list `derived` in it, and the
 * edits of that list.
 *
 * What each kind is, and how it is worked out, is in ./derived.js, which a run
 * reads. This is the half an editor needs: what to call one, what it may be
 * called, what follows when it is renamed, and what the list comes to on
 * curves that are at hand already -- so that a number asked for is on the
 * screen at once, without a run to work it out.
 */

import {
	DERIVED_KINDS, PERIOD_KINDS, autoNamed, derivedBlocks, derivedUnit, isSeries, peakName, reduce,
} from './derived.js';
import { nameTaken } from './blocks.js';
import { callDerived, freeDerivedName } from './mentions.js';

/** What each kind is called where one is chosen, in the order they are offered. */
export const PEAK_LABEL = {
	max: 'Largest value',
	time_of_max: 'When it is largest',
	min: 'Smallest value',
	at_time: 'Value at a time',
	integral: 'Running total',
	period_mean: 'Mean over each period',
	period_sum: 'Total over each period',
	period_change: 'Change over each period',
	period_rate: 'Rate of change over each period',
};

/** What a kind needs to be told beside its series: `at`, `period` or nothing. */
export function peakNeeds(kind) {
	if (kind === 'at_time') return 'at';
	return PERIOD_KINDS.includes(kind) ? 'period' : null;
}

/** The list as the model has it, whatever is in it; empty where it has none. */
export const peaksOf = (project) => (Array.isArray(project?.derived) ? project.derived : []);

/**
 * Why one may not be called `name`, or null where it may.
 *
 * @param {object} [own]  the one that is being renamed, which may keep its name
 */
export function peakNameProblem(project, name, own = null) {
	if (!name.trim()) return 'It needs a name.';
	if (/[<>\r\n]/.test(name)) return 'A name cannot hold a line break or an angle bracket.';
	if (nameTaken(project, name)) return `'${name}' is the name of a block.`;
	if (peaksOf(project).some((d) => d !== own && String(d?.name ?? '') === name)) return `Another is called '${name}' already.`;
	return null;
}

/** What a kind is told where it needs telling: the end of the run, and one. */
function withNeeds(project, d) {
	const needs = peakNeeds(d.kind);
	const out = { ...d };
	if (needs !== 'at') delete out.at;
	else if (!Number.isFinite(Number(out.at ?? NaN))) out.at = Number(project?.simulation?.end_time ?? 0) || 0;
	if (needs !== 'period') delete out.period;
	else if (!(Number(out.period) > 0)) out.period = 1;
	return out;
}

/**
 * Asks for one of a kind of each of `series`, passing over any the model asks
 * for already.
 *
 * @param {string[]} series  as the chart spells them, or another of the list
 * @param {{at?: number, period?: number}} [how]
 * @returns {string[]} the names of those that were added
 */
export function addPeaks(project, kind, series, how = {}) {
	if (!DERIVED_KINDS.includes(kind)) throw new Error(`'${kind}' is not one of ${DERIVED_KINDS.join(', ')}.`);
	const names = [];
	for (const of of series) {
		const d = withNeeds(project, { kind, of, ...how });
		if (peaksOf(project).some((x) => x?.kind === kind && x.of === of && x.at === d.at && x.period === d.period)) continue;
		const name = freeDerivedName(project, peakName(project, d));
		if (!Array.isArray(project.derived)) project.derived = [];
		project.derived.push({ name, ...d });
		names.push(name);
	}
	return names;
}

/**
 * Changes one: its kind, its series, its time, its period or its name.
 *
 * One that still has the name it was given takes the name of what it is now;
 * one somebody has named keeps it.
 */
export function updatePeak(project, i, patch) {
	const was = peaksOf(project)[i];
	if (!was) return null;
	let name = String(was.name ?? '');
	const next = withNeeds(project, { ...was, ...patch, name });
	for (const [key, says] of [['at', 'a time'], ['period', 'a length of time']]) {
		if (!Object.hasOwn(patch, key)) continue;
		const v = Number(patch[key]);
		if (patch[key] === '' || patch[key] === null || !Number.isFinite(v) || (key === 'period' && !(v > 0))) {
			throw new Error(`'${patch[key] ?? ''}' is not ${says}${key === 'period' ? ' above zero' : ''}.`);
		}
		next[key] = v;
	}
	if (Object.hasOwn(patch, 'name')) {
		name = String(patch.name).trim();
		const why = peakNameProblem(project, name, was);
		if (why) throw new Error(why);
	} else if (autoNamed(project, was)) name = freeDerivedName(project, peakName(project, next), was);
	project.derived[i] = next;
	callDerived(project, next, name);
	return next;
}

/** Takes one off the list. */
export function removePeak(project, i) {
	peaksOf(project).splice(i, 1);
	if (project.derived && !project.derived.length) delete project.derived;
}

/**
 * The curve each was read off, through any others of the list between: the
 * peak of the yearly mean of a dose is of the dose. What a chart draws it over.
 *
 * @returns {Map<string, string>} name -> the series, where there is one
 */
export function peakRoots(project) {
	const of = new Map();
	for (const d of derivedBlocks(project)) if (!of.has(String(d.name))) of.set(String(d.name), String(d.of));
	const out = new Map();
	for (const name of of.keys()) {
		let at = of.get(name);
		for (let steps = 0; of.has(at) && steps <= of.size; steps++) at = of.get(at);
		if (!of.has(at)) out.set(name, at);
	}
	return out;
}

/**
 * What the list comes to on the curves of a run, as the run itself works it
 * out (`outputBlocks` and `seriesMany` in ../sim/runner.js).
 *
 * @param {ArrayLike<number>} t  the output times
 * @param {(label: string) => ArrayLike<number>|null} valuesOf  a series of the run
 * @param {(label: string) => string} unitOf
 * @returns {Map<string, {unit: string, value: number|null, values: ArrayLike<number>}>}
 *   by name, those that could be worked out: `value` is the number it is, and
 *   null for one that is a curve
 */
export function readPeaks(project, t, valuesOf, unitOf) {
	const timeUnit = project?.simulation?.time_unit ?? 'year';
	const out = new Map();
	let pending = derivedBlocks(project);
	const own = new Set(pending.map((d) => String(d.name)));
	while (pending.length) {
		const later = [];
		for (const d of pending) {
			const of = String(d.of);
			const from = own.has(of) ? out.get(of) : { values: valuesOf(of), unit: unitOf(of) };
			if (out.has(String(d.name))) continue;
			if (!from?.values) { if (own.has(of)) later.push(d); continue; }
			const v = reduce(d.kind, t, from.values, { at: Number(d.at), period: Number(d.period) });
			const curve = isSeries(d.kind);
			out.set(String(d.name), {
				unit: derivedUnit(d.kind, from.unit, timeUnit),
				value: curve ? null : v,
				values: curve ? v : new Float64Array(t.length).fill(v),
			});
		}
		if (later.length === pending.length) break;
		pending = later;
	}
	return out;
}
