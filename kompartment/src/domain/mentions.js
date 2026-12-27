/**
 * The model named outside its blocks, followed through a rename.
 *
 * An equation that reads a renamed block is rewritten by ./edit.js, and an
 * app's parts and a scene's shapes by ./apps.js. What is left is lists of
 * names, each read by something that takes a name it does not find for one
 * that is not there -- and says nothing, or little:
 *
 *   simulation.endpoints      the results a probabilistic run keeps, and the
 *                             stars in the tree beside a chart
 *   simulation.switch_times   the times the solver restarts at. One lost is a
 *                             source that is stepped over: a run of nothing
 *   simulation.varied         the inputs a sample varies, as an imported
 *   simulation.partial        project says it and as *Vary only some* does.
 *                             One lost is held at its value, and the spread
 *                             comes out too narrow
 *   simulation.sweep          the inputs of the last parameter sweep
 *   simulation.correlations   the pairs that are drawn together
 *   simulation.categories     the series a realisation is sorted by
 *   derived                   the series a peak or a total is read off
 *   references                what a limit or a set of measured data is of
 *   view.chart_views          what a saved view of the chart draws, and how
 *
 * They are written three ways, and a rename has to keep each as it is: a
 * block's name (`Near.Dose`), a series as the chart labels it (`Near.Dose
 * [I-129, Clay]`), and a sampled input as the sampling plan spells it
 * (`Kd[I-129][Clay]`).
 *
 * An index's name may hold anything but a line break and angle brackets, a
 * comma and a bracket included, so what stands in the brackets is read
 * against the block's own lists and never cut at the commas.
 *
 * The Python and Julia packages do the same, in python/kompartment/mentions.py
 * and julia/src/model/edit_base.jl.
 */

import { followName, renameAppName } from './apps.js';
import { autoNamed, derivedNames, peakName } from './derived.js';
import { everyKey, nameOfEvery } from './sweep.js';

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The ways a chart cuts a list that are not one of its indices: see planChart in ../ui/chartplan.js. */
const SPLIT_WAYS = new Set(['panel', 'sum']);

/** Every text of a list, put back as `fn` gives it. */
function eachText(list, fn) {
	if (!Array.isArray(list)) return;
	list.forEach((v, i) => { if (typeof v === 'string' && v) list[i] = fn(v); });
}

/** Those fields of every object of a list, put back as `fn` gives them. */
function eachField(list, fields, fn) {
	if (!Array.isArray(list)) return;
	for (const it of list) {
		if (!isObject(it)) continue;
		for (const f of fields) if (typeof it[f] === 'string' && it[f]) it[f] = fn(it[f]);
	}
}

/** The saved views of the chart that can be read as one, as the file holds them. */
function viewsOf(raw) {
	const views = raw?.view?.chart_views;
	return Array.isArray(views) ? views.filter(isObject) : [];
}

/**
 * Labels that are kept beside a model and not in it -- the lines a page has on
 * its chart, the blocks a question is pinned with -- followed with the rest.
 * Of each lot `labels()` gives them as they were, and `now` is told what each
 * has become; a label it says nothing of is unchanged.
 *
 * @param {object} raw
 * @param {...{labels: () => string[], now: Map<string, string>}} kept
 */
const beside = new WeakMap();
export function followBeside(raw, ...kept) { beside.set(raw, kept); }

/** Every place that names a block, a series or a sampled input, put back as `fn` gives it. */
function eachMention(raw, fn) {
	for (const { labels, now } of beside.get(raw) ?? []) {
		for (const label of labels()) now.set(label, fn(now.get(label) ?? label));
	}
	const sim = raw?.simulation;
	if (isObject(sim)) {
		eachText(sim.endpoints, fn);
		eachText(sim.switch_times, fn);
		eachText(sim.varied, fn);
		eachText(sim.partial, fn);
		eachField(isObject(sim.sweep) ? sim.sweep.axes : null, ['of'], (key) => {
			const name = nameOfEvery(key);
			return name == null ? fn(key) : everyKey(fn(name));
		});
		eachField(sim.correlations, ['a', 'b', 'group'], fn);
		eachField(sim.categories, ['output'], fn);
	}
	eachField(raw?.derived, ['of'], fn);
	eachField(raw?.references, ['of'], fn);
	for (const v of viewsOf(raw)) {
		eachField(v.picks, ['block'], fn);
		for (const p of Array.isArray(v.picks) ? v.picks : []) if (isObject(p)) eachText(p.labels, fn);
		if (isObject(v.split)) v.split = rekeyed(v.split, fn);
	}
}

/** An object with its keys as `fn` gives them, in the order they were in. */
function rekeyed(object, fn) {
	return Object.fromEntries(Object.entries(object).map(([k, v]) => [fn(k), v]));
}

/** A label or a sampled input's name as the name and the brackets after it. */
export function parted(text) {
	const at = text.indexOf('[');
	if (at <= 0 || !text.endsWith(']')) return [text, ''];
	const end = text[at - 1] === ' ' ? at - 1 : at;
	return [text.slice(0, end), text.slice(end)];
}

const derivedOf = (raw) => (Array.isArray(raw?.derived) ? raw.derived.filter(isObject) : []);

/** `wanted`, or that with the first number that makes it no other derived output's. */
export function freeDerivedName(raw, wanted, own = null) {
	const taken = new Set(derivedOf(raw).filter((d) => d !== own).map((d) => String(d.name ?? '')));
	let name = wanted;
	for (let n = 2; taken.has(name); n++) name = `${wanted} (${n})`;
	return name;
}

/**
 * Calls a derived output something else, wherever it is named. Another that
 * was named after it, and by nobody -- the peak of it -- is named again.
 */
export function callDerived(raw, d, name) {
	const before = String(d.name ?? '');
	if (name === before) return;
	const after = derivedOf(raw).filter((x) => x !== d && String(x.of) === before && autoNamed(raw, x));
	d.name = name;
	eachMention(raw, (text) => (text === before ? name : text));
	renameAppName(raw, before, name);
	for (const x of after) callDerived(raw, x, freeDerivedName(raw, peakName(raw, x), x));
}

/**
 * The derived outputs that have the name they were given, to be given it again
 * once what they are of is called something else: a `Peak of Well I-129` of
 * what is now `Borehole [I-129]` says a block the model has not got.
 */
function namedAgain(raw, follow) {
	const auto = derivedOf(raw).filter((d) => autoNamed(raw, d)).map((d) => [d, peakName(raw, d)]);
	follow();
	for (const [d, was] of auto) {
		const now = peakName(raw, d);
		if (now !== was) callDerived(raw, d, freeDerivedName(raw, now, d));
	}
}

/**
 * Follows a rename or a move of blocks, with the `newNameOf` the edit applies
 * to the model's own references.
 *
 * @param {(qualified: string) => string|null} newNameOf
 */
export function retargetMentions(raw, newNameOf) {
	const own = derivedNames(raw);
	namedAgain(raw, () => eachMention(raw, (text) => {
		if (own.has(text)) return text;
		const [name, rest] = parted(text);
		return followName(name, newNameOf) + rest;
	}));
}

/**
 * The indices written in a label's brackets, one per list, with whatever
 * stands after them; null where they are not the lists' own.
 */
export function indicesIn(inner, sep, dims, namesOf) {
	const found = [];
	let rest = inner;
	for (let k = 0; k < dims.length; k++) {
		if (rest === null) return null;
		// The longest that fits, so that `Clay, dry` is not read as `Clay`.
		let hit = null;
		for (const n of namesOf(dims[k])) {
			if ((rest === n || rest.startsWith(n + sep)) && (hit === null || n.length > hit.length)) hit = n;
		}
		if (hit === null) return null;
		found.push(hit);
		rest = rest === hit ? null : rest.slice(hit.length + sep.length);
	}
	return { found, rest };
}

/**
 * Follows index renames: `moves` is list name -> Map(old -> new), as in
 * `retargetAppIndexes` in ./apps.js, and may be asked for before or after the
 * lists themselves are changed.
 *
 * @param {Map<string, Map<string, string>>} moves
 * @param {(name: string) => string[]|null} dimsOf  the lists a block is
 *   indexed by, in their order; null for a name that is no block's
 * @param {(list: string) => string[]} indicesOf    the indices of a list
 */
export function retargetMentionIndexes(raw, moves, dimsOf, indicesOf) {
	if (![...moves.values()].some((m) => m.size)) return;
	const own = derivedNames(raw);
	const known = new Map();
	const namesOf = (list) => {
		if (!known.has(list)) known.set(list, new Set([...(moves.get(list)?.keys() ?? []), ...(indicesOf(list) ?? [])]));
		return known.get(list);
	};
	namedAgain(raw, () => eachMention(raw, (text) => {
		if (own.has(text)) return text;
		const [name, rest] = parted(text);
		if (!rest) return text;
		// A series a run names after a block -- `Rock held`, `Rock.gravel1` --
		// has the block's lists; a point of a table has its time after them.
		const dims = [name, name.slice(0, Math.max(0, name.lastIndexOf(' '))), name.slice(0, Math.max(0, name.lastIndexOf('.')))]
			.map((n) => (n ? dimsOf(n) : null)).find(Boolean) ?? null;
		if (!dims?.some((d) => moves.get(d)?.size)) return text;
		const label = rest.startsWith(' ');
		const [open, sep] = label ? [' [', ', '] : ['[', ']['];
		const read = indicesIn(rest.slice(open.length, -1), sep, dims, namesOf);
		if (!read) return text;
		const now = read.found.map((n, k) => moves.get(dims[k])?.get(n) ?? n);
		return `${name}${open}${[...now, ...(read.rest === null ? [] : [read.rest])].join(sep)}]`;
	}));
	for (const v of viewsOf(raw)) {
		for (const s of Object.values(isObject(v.split) ? v.split : {})) {
			if (!isObject(s?.others)) continue;
			for (const [list, how] of Object.entries(s.others)) {
				if (!SPLIT_WAYS.has(how)) s.others[list] = moves.get(list)?.get(how) ?? how;
			}
		}
	}
}

/** Follows a list rename: only a saved view of the chart names a list. */
export function renameMentionList(raw, from, to) {
	for (const v of viewsOf(raw)) {
		for (const s of Object.values(isObject(v.split) ? v.split : {})) {
			if (!isObject(s)) continue;
			if (s.lines === from) s.lines = to;
			if (isObject(s.others)) s.others = rekeyed(s.others, (list) => (list === from ? to : list));
		}
	}
}
