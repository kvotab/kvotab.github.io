/**
 * Whether a file has the form of a model, before anything is made of it.
 *
 * What a model *says* is judged elsewhere, block by block and in the words of
 * models: an unknown name, a half-life below zero, two blocks called the same.
 * All of that takes for granted that a list is a list and a block a block, and
 * a file written by hand or by a program somebody is still working on need not
 * be so. `"transfers": 5` got as far as the first thing that walked the list,
 * which said `(raw.transfers ?? []).filter is not a function`, with the model
 * that had been open half replaced behind it. So the form is looked at first,
 * and what is wrong with it is said by where it is in the file.
 *
 * **Only the containers.** Whether something is a list, an object in braces or a
 * plain value is what the rest of the program depends on; whether a plain value
 * is a number or a text is not, since every reader of one makes it what it needs
 * and says so where it cannot -- but for a list that may be written as one text,
 * `A + B`, which a number is not. Nothing of the format is refused, whichever of
 * its ways of writing a thing it is written in, the older ones too.
 *
 * **And the keys nobody reads.** A key this format has not got is not read, and
 * a model with `intial` for `initial` runs, from zero. That is no reason to
 * refuse the file -- somebody may keep notes of their own in it -- and it is
 * worth a line: `unknownKeys`, for the warnings.
 *
 * The engines in Python, Julia and C++ look at the form too, and say it in the
 * same words. They read the table below (`MODEL_SHAPE`) as
 * python/tools/gen_data.mjs writes it down, so run that after a change here.
 */

import { SINGULAR, aKind } from './blocks.js';
import { COLLECTIONS } from './systems.js';
import { LEGACY_KEYS, LEGACY_COLLECTIONS } from './keys.js';
import { FARF_EQUATION_KEYS, FARF_STRUCTURE_KEYS, FARF_CHOICE_KEYS } from './farfield.js';
import { WASTE_EQUATION_KEYS } from './wastepackage.js';
import { DIS_EQUATION_KEYS } from './disruption.js';
import { nameDistance } from './suggest.js';

// --- what a value may be -------------------------------------------------------

const PLAIN = { plain: true };
const TEXT = { text: true };
const ANY = {};
const list = (of = ANY, item = null) => ({ list: of, item });
/** An object with keys of the model's own: each value is `of`. */
const map = (of = ANY) => ({ map: of });
/** An object with the format's keys. A key that is not among them may hold anything. */
const obj = (keys = {}, more = {}) => ({ keys, ...more });
/** One of several. */
const either = (...of) => ({ either: of });

const words = (s) => Object.fromEntries(s.trim().split(/\s+/).map((k) => [k, PLAIN]));

/** Where a block is per index: an object, or for the shorthand one name or a list of them. */
const INDEX = either(map(PLAIN), PLAIN, list(PLAIN));
/** A distribution: an object, or the text it is written as elsewhere, `unif(min=1,max=3)`. */
const PDF = either(obj({ params: map(ANY) }), PLAIN);
/** A point's two numbers and its distribution. A number may be missing: the run says which, and the table's settings show it. */
const POINT = { ...list(either(PLAIN, obj())), gaps: true };
const POINTS = either(list(either(POINT, obj()), 'a point'), PLAIN);
/** What a compartment starts with: one for every index, or an object with one for each nuclide. */
const START = either(PLAIN, map(PLAIN));

/** What a block of any kind may carry. */
const COMMON = {
	...words(`name system group unit comment enabled locked hidden color colour line_width dash symbol label
		note notes collapsed shape x y w h per_nuclide default transport`),
	index_lists: list(PLAIN), qa: obj(), values_by_nuclide: map(ANY), alias: ANY,
	// Worked out from the others and written by a program that saved a model it had built.
	...words('kind qname'),
};

/**
 * What each kind carries beside that, and which of it an entry may say for one
 * index. `default` is an older name of the kind's value, so it may be all that
 * the value may.
 */
const BLOCKS = {
	compartments: {
		keys: { ...words('abstol non_negative handle_decay dydt'), initial: START, default: START },
		entry: 'initial abstol non_negative dydt',
	},
	transfers: {
		keys: { ...words('from to rate multiply_by_donor sum_extra_indices'), availability: obj() },
		entry: 'rate multiply_by_donor',
	},
	inflows: { keys: words('from to rate multiply_by_donor sum_extra_indices'), entry: 'rate' },
	parameters: { keys: { ...words('value'), pdf: PDF }, entry: 'value', entryKeys: { pdf: PDF } },
	expressions: { keys: words('equation operation argument'), entry: 'equation' },
	functions: { keys: { ...words('equation'), parameters: list(PLAIN) }, entry: 'equation' },
	lookups: {
		keys: { ...words('interpolation cyclic argument'), points: POINTS, default: POINTS, realisations: ANY },
		entry: '', entryKeys: { points: POINTS, realisations: ANY },
	},
	index_reductions: { keys: words('target operation percentile'), entry: 'target' },
	block_reductions: {
		keys: { ...words('operation percentile'), targets: either(list(PLAIN), TEXT) },
		entry: '', entryKeys: { targets: either(list(PLAIN), TEXT) },
	},
	min_maxes: {
		keys: words('target of operation reset_trigger start_trigger stop_trigger'),
		entry: 'target reset_trigger start_trigger stop_trigger',
	},
	running_means: {
		keys: words('target of reset_trigger start_trigger stop_trigger'),
		entry: 'target reset_trigger start_trigger stop_trigger',
	},
	snapshots: { keys: words('target of trigger initial'), entry: 'target trigger initial' },
	delays: { keys: words('target of delay'), entry: 'target delay' },
	triggers: { keys: words('first second direction'), entry: 'first second direction' },
	farfields: {
		keys: words([...FARF_EQUATION_KEYS, ...FARF_STRUCTURE_KEYS, ...FARF_CHOICE_KEYS, 'handle_decay report_cells to'].join(' ')),
		entry: FARF_EQUATION_KEYS.join(' '),
	},
	waste_packages: {
		keys: words([...WASTE_EQUATION_KEYS, 'failure packages handle_decay to'].join(' ')),
		entry: WASTE_EQUATION_KEYS.join(' '),
	},
	events: { keys: { ...words([...DIS_EQUATION_KEYS, 'timing sampled'].join(' ')), actions: list(obj(), 'an action') } },
};

const blockShape = (kind) => {
	const { keys, entry = null, entryKeys = {} } = BLOCKS[kind];
	return obj({
		...COMMON, ...keys,
		entries: list(obj({
			index: INDEX, ...words('unit comment'),
			// Where an entry may say anything the block itself does.
			...(entry == null ? keys : words(entry || 'unit')), ...entryKeys,
		}, { what: 'an entry' }), 'an entry'),
	}, { what: aKind(SINGULAR[kind]) });
};

const TIMES = obj({ ...words('kind from to points step every per'), times: either(list(PLAIN), PLAIN) });

const SIMULATION = obj({
	...words(`start_time end_time output_points spacing solver rtol abstol time_unit non_negative saturation_enabled
		iterations seed sampling show_mean decay_ceiling mass_balance auto_abstol bdf norm_control error_norm matrix
		jacobian max_step initial_step max_steps max_order min_order newton_kappa max_jac_age below_tol_run
		stagnation_tol min_change_time tornado_low tornado_high output_mode split qa`),
	output_times: list(TIMES, 'a series of times'),
	switch_times: either(list(PLAIN), PLAIN),
	endpoints: list(PLAIN),
	percentiles: list(PLAIN),
	partial: either(list(PLAIN), PLAIN),
	varied: either(list(PLAIN), PLAIN),
	correlations: list(obj(), 'a pair'),
	categories: list(obj(), 'a category'),
	gsa: obj(),
	sweep: obj({ axes: list(obj({ ...words('of spacing from to points'), values: list(PLAIN) }), 'an input') }),
}, { what: 'the simulation settings' });

const INDEX_LIST = obj({
	...words('name comment for_contaminants for_nuclides for_elements for_scenarios sub_set_of derived enabled'),
	indices: list(either(PLAIN, obj()), 'an index'),
	mapping: obj({ to: PLAIN, pairs: list(obj(), 'a pair') }),
}, { what: 'an index list' });

const COMPONENTS = list(obj({ series: list(ANY), tabs: list(ANY), times: list(ANY), hidden: list(ANY) }), 'a component');

/** The whole file. */
export const MODEL_SHAPE = obj({
	...words('name description author created saved decay_unit scenario'),
	simulation: SIMULATION,
	nuclides: list(PLAIN),
	half_lives: map(PLAIN),
	chains: list(list(PLAIN), 'a decay pair'),
	index_lists: list(INDEX_LIST, 'an index list'),
	systems: list(PLAIN),
	transports: list(PLAIN),
	disabled_systems: list(PLAIN),
	groups: list(obj(), 'a group'),
	layout: map(obj()),
	view: obj(),
	shapes: list(obj(), 'a shape'),
	derived: list(obj(), 'an output'),
	references: list(obj(), 'a limit or data'),
	app: obj({ pages: list(obj({ components: COMPONENTS }), 'a page') }),
	scenes: list(obj({ shapes: list(obj(), 'a shape'), map: obj() }), 'a scene'),
	data_file: either(obj(), PLAIN),
	...Object.fromEntries(COLLECTIONS.map((k) => [k, list(blockShape(k), aKind(SINGULAR[k]))])),
}, { what: 'a model' });

/** An older spelling of a key, as the one it is read as. */
const nowCalled = (key, keys) => (Object.prototype.hasOwnProperty.call(keys, key) ? key
	: LEGACY_COLLECTIONS[key] ?? LEGACY_KEYS[key] ?? key);

// --- looking -------------------------------------------------------------------

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** What a value is, for a sentence. */
function found(v) {
	if (v === null) return 'empty (null)';
	if (Array.isArray(v)) return 'a list';
	if (typeof v === 'object') return 'an object in braces';
	if (typeof v === 'string') return v.length ? 'a text' : 'an empty text';
	if (typeof v === 'boolean') return `${v}`;
	return 'a number';
}

function wanted(shape) {
	if (shape.either) return shape.either.map(wanted).filter((w, i, all) => all.indexOf(w) === i).join(' or ');
	if (shape.list) return 'a list';
	if (shape.plain) return 'a plain value';
	if (shape.text) return 'a text';
	return 'an object in braces';
}

const fits = (v, shape) => {
	if (shape.either) return shape.either.some((s) => fits(v, s));
	if (shape.list) return Array.isArray(v);
	if (shape.keys || shape.map) return isObject(v);
	if (shape.plain) return v === null || typeof v !== 'object';
	if (shape.text) return v === null || typeof v === 'string';
	return true;
};

/** Every place where a value is not what belongs there, as `{ path, found, wanted }`. */
function* misfits(v, shape, path) {
	if (shape.either) {
		const s = shape.either.find((one) => fits(v, one));
		if (s) yield* misfits(v, s, path);
		else yield { path, found: found(v), wanted: wanted(shape) };
		return;
	}
	if (!fits(v, shape)) { yield { path, found: found(v), wanted: shape.what ?? wanted(shape) }; return; }
	if (shape.list) {
		for (let i = 0; i < v.length; i++) {
			// A plain value in a list may be left empty; a block may not.
			if ((shape.list.plain || shape.gaps) && (v[i] === null || typeof v[i] !== 'object')) continue;
			if (v[i] === null && !shape.list.plain) {
				yield { path: [...path, { at: i }], found: found(null), wanted: shape.item ?? wanted(shape.list) };
				continue;
			}
			yield* misfits(v[i], shape.list, [...path, { at: i, name: isObject(v[i]) ? v[i].name : null, item: shape.item }]);
		}
		return;
	}
	if (shape.map) {
		if (shape.map === ANY) return;
		for (const k of Object.keys(v)) if (v[k] !== null) yield* misfits(v[k], shape.map, [...path, { key: k }]);
		return;
	}
	if (!shape.keys) return;
	for (const k of Object.keys(v)) {
		// Left empty is as good as left out, wherever a key is optional; all are.
		if (v[k] === null || v[k] === undefined) continue;
		const s = shape.keys[nowCalled(k, shape.keys)];
		if (s) yield* misfits(v[k], s, [...path, { key: k }]);
	}
}

/**
 * Whether a step is at something that is known by a name: a block, an index
 * list, a page. An object in a list of plain values is none of those, whatever
 * name it has, and is told of by its number.
 */
const named = (step) => step.item && typeof step.name === 'string' && step.name.trim();

/** A place in the file, in words: the innermost thing with a name, and what is under it. */
function placeText(path) {
	if (!path.length) return 'the file';
	// From the last step that has a name of its own.
	let from = -1;
	path.forEach((step, i) => { if (named(step)) from = i; });
	const parts = [];
	for (let i = from + 1; i < path.length; i++) {
		const step = path[i];
		if (step.key != null) parts.push(`“${step.key}”`);
		else if (parts.length) parts[parts.length - 1] = `number ${step.at + 1} in ${parts[parts.length - 1]}`;
		else parts.push(`number ${step.at + 1}`);
	}
	const inner = parts.reverse().join(' of ');
	if (from < 0) return inner;
	const outer = `${path[from].item.replace(/^an? /, 'the ')} ${path[from].name.trim()}`;
	return inner ? `${inner} of ${outer}` : outer;
}

/** What is wrong with the form of a model file, a sentence each, up to `most` of them. */
export function shapeProblems(raw, { most = Infinity } = {}) {
	const out = [];
	for (const m of misfits(raw, MODEL_SHAPE, [])) {
		out.push(`${placeText(m.path)} is ${m.found}, and should be ${m.wanted}`);
		if (out.length >= most) break;
	}
	return out;
}

/** A file that has not the form of a model. */
export class ModelShapeError extends Error {
	constructor(message, problems = []) {
		super(message);
		this.name = 'Model file';
		this.problems = problems;
	}
}

/** How many places are named in the message. */
const SHOWN = 4;

/**
 * Refuses a file that has not the form of a model, with where and what.
 *
 * @param {any} raw
 * @param {string} [what]  what the file is called in the message
 * @returns {any} the same
 */
export function checkShape(raw, what = 'This') {
	const problems = shapeProblems(raw, { most: 100 });
	if (!problems.length) return raw;
	const rest = problems.length - SHOWN;
	const list_ = problems.slice(0, SHOWN).join('; ');
	const more = rest > 0 ? `; and ${problems.length >= 100 ? 'many' : rest} more` : '';
	throw new ModelShapeError(`${what} does not have the form of a model: ${list_}${more}.`, problems);
}

/**
 * Blocks the file gives no name, a sentence each. Nothing can point at one, and
 * no run can be made with one in the model; but it opens, so it is said among
 * the problems and not here at the door.
 */
export function namelessBlocks(raw) {
	const out = [];
	for (const kind of COLLECTIONS) {
		(Array.isArray(raw?.[kind]) ? raw[kind] : []).forEach((b, i) => {
			if (!isObject(b) || (b.name != null && b.name !== '')) return;
			const one = aKind(SINGULAR[kind]);
			out.push(`${one.replace(/^a/, 'A')} has no name: number ${i + 1} in “${kind}”. `
				+ `Give ${one.replace(/^an?/, 'the')} one in the JSON tab, or take it out there`);
		});
	}
	return out;
}

// --- keys nobody reads ----------------------------------------------------------

/** Kept in a file for somebody else: `$schema`, `_comment`, `x-reviewer`. */
const PRIVATE = /^([$_]|x[-_])/i;

/** Two spellings of the same word: `HalfLives`, `half-lives`, `half_lives`. */
const folded = (k) => k.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The key a misspelt one was probably meant to be, or null. */
function meant(key, keys) {
	const f = folded(key);
	let best = null;
	let least = f.length >= 5 ? 2 : 1;
	for (const k of keys) {
		const d = nameDistance(f, folded(k), least);
		if (d <= least && (best == null || d < least)) { best = k; least = d; }
	}
	return best;
}

/**
 * Keys the format has not got, in the places where it says what there is: the
 * file itself, its simulation settings, its index lists, its blocks and their
 * entries. One row for a key and a kind of block, with the first few that have
 * it. An index list is no block to be shown, so its name is in the message.
 *
 * @param {object} raw  under the names keys have now (`migrateKeys`)
 * @returns {Array<{name: string|null, key: string, meant: string|null, count: number, message: string}>}
 */
export function unknownKeys(raw) {
	if (!isObject(raw)) return [];
	const rows = new Map();
	const look = (o, shape, kind, what, name) => {
		if (!isObject(o)) return;
		for (const k of Object.keys(o)) {
			if (Object.prototype.hasOwnProperty.call(shape.keys, k) || PRIVATE.test(k)) continue;
			const id = `${kind} ${k}`;
			const row = rows.get(id);
			if (row) { row.count += 1; continue; }
			rows.set(id, { name, key: k, meant: meant(k, Object.keys(shape.keys)), count: 1, what });
		}
	};
	look(raw, MODEL_SHAPE, '', 'the model', null);
	look(raw.simulation, SIMULATION, 'simulation', 'the simulation settings', null);
	for (const list of Array.isArray(raw.index_lists) ? raw.index_lists : []) {
		look(list, INDEX_LIST, 'index_lists', `an index list, as ${list?.name ?? 'one without a name'},`, null);
	}
	for (const kind of COLLECTIONS) {
		const shape = MODEL_SHAPE.keys[kind].list;
		const one = aKind(SINGULAR[kind]);
		for (const b of Array.isArray(raw[kind]) ? raw[kind] : []) {
			if (!isObject(b)) continue;
			const name = b.system ? `${b.system}.${b.name}` : b.name ?? null;
			look(b, shape, kind, one, name);
			const { entries } = b;
			if (Array.isArray(entries)) for (const e of entries) look(e, shape.keys.entries.list, `${kind} entry`, `an entry of ${one}`, name);
		}
	}
	return [...rows.values()].map((r) => ({
		name: r.name, key: r.key, meant: r.meant, count: r.count,
		message: `“${r.key}” is not a key ${r.what} can have, so it is not read`
			+ (r.meant ? `. Is it “${r.meant}” that is meant?` : '.')
			+ (r.count > 1 ? ` ${(r.count - 1).toLocaleString('en-US')} more ${r.count === 2 ? 'has' : 'have'} it too.` : ''),
	}));
}
