/**
 * What changed between two versions of a model.
 *
 * GoldSim keeps a version history inside the file and can print a report of
 * the differences between any two versions. This tool has an undo stack and a
 * file; the report is the useful half of that feature without the history: two
 * models in, a list of differences out, in words a reviewer can read. The two
 * models are the one in front of you and either the file as it was opened or
 * another file altogether -- the second is how a modeller answers "what did
 * they change between the January and the March assessment".
 *
 * The comparison is by name, block for block, field for field, and as far into
 * a field as the difference is: a value by the index it stands at, a number of
 * a distribution by its name, a point of a table by its x. What is said has to
 * be true above all where it says that nothing differs, so a thing the report
 * cannot tell apart is told as a difference, and only what is known to be none
 * is left out: where a block sits on the canvas and what of the diagram is
 * shown, when the file was saved, the order values per index are written in. A
 * comment is a difference, because a changed comment is a changed model to a
 * reviewer. A block that vanished under one name and appeared under another
 * with everything else identical is reported as renamed, or as moved to
 * another sub-system, rather than as two changes, since that is what happened.
 */

import { SINGULAR, kindName } from './blocks.js';
import { COLLECTIONS, baseName, qualifiedName } from './systems.js';
import { QA_LABEL } from './qa.js';
import { migrateFarfieldDefaults } from './keys.js';
import { underAnyName } from './edit.js';

/** Fields that describe the drawing, not the model. */
const LAYOUT = new Set(['x', 'y', 'w', 'h', 'shape', 'colour', 'color', 'line_width', 'dash', 'collapsed', 'label']);

/** Top-level keys that are compared some other way than as a block collection. */
const HEADER = new Set(['name', 'description', 'author']);
/**
 * When the file was made and last saved: facts about the file rather than
 * about the model, so two saves of the same model are not two versions of it.
 */
const STAMPS = new Set(['created', 'saved']);
/** Where everything on the diagram sits, and what of it is shown. */
const DIAGRAM = new Set(['layout', 'view']);
const OWN = new Set(['simulation', 'nuclides', 'index_lists', ...COLLECTIONS, ...HEADER, ...STAMPS, ...DIAGRAM]);

/** Fields of words, in which nothing written is the same as no field. */
const WORDS = new Set(['comment', 'description', 'note', 'notes']);

/** How wide a value is printed, and in how many places a list may differ before it is shown as one. */
const WIDTH = 72;
const MANY = 12;

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isPlain = (v) => typeof v === 'string' || typeof v === 'number';

/** Stable JSON: the same object spelt the same way whatever the key order. */
function canonical(v) {
	if (v === undefined) return 'undefined';
	return JSON.stringify(v, (key, value) => {
		if (value && typeof value === 'object' && !Array.isArray(value)) {
			const out = {};
			for (const k of Object.keys(value).sort()) out[k] = value[k];
			return out;
		}
		return value;
	});
}

/** Nothing said: no field, or a list or an object with nothing in it. */
const saysNothing = (v) => v === undefined
	|| (Array.isArray(v) ? v.length === 0 : isObject(v) && Object.keys(v).length === 0);

/** Whether two values say the same. A number is the same number written as text, as every field reads it. */
function same(a, b) {
	if (isPlain(a) && isPlain(b)) return String(a) === String(b);
	return canonical(a) === canonical(b);
}

const sortedKeys = (...objects) => [...new Set(objects.flatMap((o) => Object.keys(o ?? {})))].sort();

/**
 * How two versions of one value differ: one row, or one for each place inside
 * it that does, `pdf.params.gm` or `actions[2].share`.
 */
function valueChanges(field, before, after) {
	if (same(before, after)) return [];
	if (isObject(before) && isObject(after)) {
		// Of another kind -- a distribution, a series of times -- it is
		// another thing, and is shown as one.
		if (!same(before.kind, after.kind)) return [{ field, before, after }];
		return sortedKeys(before, after).flatMap((k) => (k === 'enabled'
			? switchChange(`${field}.${k}`, before[k], after[k])
			: valueChanges(`${field}.${k}`, before[k], after[k])));
	}
	if (Array.isArray(before) && Array.isArray(after)) return listChanges(field, before, after);
	return [{ field, before, after }];
}

/** A switch that is on where nothing is said of it. */
const switchChange = (field, before, after) => (
	(before !== false) === (after !== false) ? [] : [{ field, before, after }]);

/** What each of a list's members is known by, where every one of them has it and no two the same. */
function keyOfAll(...lists) {
	for (const keyOf of [(x) => x.id, (x) => (x.name == null || x.name === '' ? null : qualifiedName(x))]) {
		const known = lists.every((list) => {
			const keys = list.map((x) => (isObject(x) ? keyOf(x) : null));
			return keys.every((k) => k != null && k !== '') && new Set(keys.map(String)).size === keys.length;
		});
		if (known) return (x) => String(keyOf(x));
	}
	return null;
}

/** The x of every point of a table, where that tells them apart. */
function pointsByX(...lists) {
	const ok = lists.every((list) => list.every((p) => Array.isArray(p) && p.length >= 2 && isPlain(p[0]))
		&& new Set(list.map((p) => String(p[0]))).size === list.length);
	return ok ? (p) => `x = ${p[0]}` : null;
}

/** Two lists whose members are known by a key: what came, what went, what changed, and the order. */
function changesByKey(field, before, after, keyOf, { read = (x) => x, inside = false, ordered = true } = {}) {
	const out = [];
	const was = new Map(before.map((x) => [keyOf(x), read(x)]));
	const now = new Map(after.map((x) => [keyOf(x), read(x)]));
	const whole = (key, a, b) => (inside
		? valueChanges(`${field}[${key}]`, a ?? {}, b ?? {})
		: [{ field: `${field}[${key}]`, before: a, after: b }]);
	for (const [key, x] of was) if (!now.has(key)) out.push(...whole(key, x, undefined));
	for (const [key, x] of now) {
		out.push(...(was.has(key) ? valueChanges(`${field}[${key}]`, was.get(key), x) : whole(key, undefined, x)));
	}
	if (ordered) out.push(...orderChange(`${field}, the order`, [...was.keys()], [...now.keys()]));
	return out;
}

/** The same names in another order: one row, over the names the two have in common. */
function orderChange(field, before, after) {
	const [was, now] = [new Set(before), new Set(after)];
	const [a, b] = [before.filter((k) => now.has(k)), after.filter((k) => was.has(k))];
	return same(a, b) ? [] : [{ field, before: a.join(', '), after: b.join(', ') }];
}

/** The points of a lookup table, by their x: a run sorts them by it, so their order in the file says nothing. */
function pointChanges(field, before, after) {
	const byX = Array.isArray(before) && Array.isArray(after) && !same(before, after) ? pointsByX(before, after) : null;
	if (!byX) return valueChanges(field, before, after);
	const read = ([, value, pdf, ...more]) => ({ value, ...(pdf == null ? {} : { pdf }), ...(more.length ? { more } : {}) });
	const out = changesByKey(field, before, after, byX, { read, inside: true, ordered: false });
	return out.length <= MANY ? out : [{ field, before, after }];
}

/** Two lists. By what their members are known by where they have such a thing, else by their places. */
function listChanges(field, before, after) {
	const keyOf = keyOfAll(before, after);
	if (keyOf) return changesByKey(field, before, after, keyOf);

	const whole = [{ field, before, after }];
	if (![...before, ...after].some(isObject)
		&& [before, after].every((v) => canonical(v).length <= WIDTH)) return whole;
	// What the two begin with and end with in common, and the places between:
	// one member put in is that member, and not every one after it.
	const least = Math.min(before.length, after.length);
	let head = 0;
	while (head < least && same(before[head], after[head])) head++;
	let tail = 0;
	while (tail < least - head && same(before[before.length - 1 - tail], after[after.length - 1 - tail])) tail++;
	const [a, b] = [before.slice(head, before.length - tail), after.slice(head, after.length - tail)];
	const n = Math.max(a.length, b.length);
	if (n > MANY) return whole;
	const out = [];
	for (let i = 0; i < n; i++) out.push(...valueChanges(`${field}[${head + i + 1}]`, a[i], b[i]));
	return out;
}

/**
 * The index an entry stands at, as `{list: index}` however the file has it:
 * so in every model that has been opened, and by the index alone, or by one for
 * each list in the block's order, in a file written by hand.
 */
function placeOfEntry(entry, lists) {
	const at = entry.index ?? entry.indices;
	if (isObject(at)) return Object.fromEntries(Object.entries(at).map(([list, index]) => [list, String(index)]));
	const names = Array.isArray(at) ? at : at == null ? [] : [at];
	const known = names.length === lists.length;
	return Object.fromEntries(names.map((name, i) => [known ? lists[i] : `${i + 1}`, String(name)]));
}

/** That index in words: `Cs-137`; `Bay, Cs-137` in the order of the block's lists; `Site = Bay` where it names only some of them. */
function placeText(at, lists) {
	const named = Object.keys(at);
	if (!named.length) return 'any index';
	const inOrder = [...lists.filter((l) => named.includes(l)), ...named.filter((l) => !lists.includes(l))];
	const all = !named.some((l) => !lists.includes(l)) && named.length === lists.length;
	return inOrder.map((l) => (all || /^\d+$/.test(l) ? at[l] : `${l} = ${at[l]}`)).join(', ');
}

/** A block's values per index by where they stand, each without its index. */
function entriesByPlace(entries, lists) {
	const out = new Map();
	for (const entry of Array.isArray(entries) ? entries : []) {
		if (!isObject(entry)) continue;
		const { index, indices, ...said } = entry;
		const at = placeOfEntry(entry, lists);
		const text = canonical(at);
		// Two at one index: the first against the first, the second against the second.
		let n = 1;
		while (out.has(`${n} ${text}`)) n++;
		out.set(`${n} ${text}`, { at, n, said });
	}
	return out;
}

/** Values per index, by the index and not by their places in the file: their order there says nothing. */
function entryChanges(before, after) {
	const out = [];
	const lists = [...new Set([...(after?.index_lists ?? []), ...(before?.index_lists ?? [])].map(String))];
	const was = entriesByPlace(before?.entries, lists);
	const now = entriesByPlace(after?.entries, lists);
	const kept = (before?.index_lists ?? []).map(String);
	const here = (after?.index_lists ?? []).map(String);
	const say = (key, { at, n }, a, b) => {
		const place = placeText(at, now.has(key) && here.length ? here : kept.length ? kept : lists);
		const field = `entries[${place}${n > 1 ? `, number ${n}` : ''}]`;
		for (const k of sortedKeys(a, b)) out.push(...fieldChange(`${field}.${k}`, k, a?.[k], b?.[k]));
	};
	for (const [key, entry] of was) if (!now.has(key)) say(key, entry, entry.said, undefined);
	for (const [key, entry] of now) say(key, entry, was.get(key)?.said, entry.said);
	return out;
}

/**
 * A review as one line: what it came to, who made it and when, and whether the
 * block is locked by it. When is the day; `to` the minute or the second, where
 * the day does not tell two of them apart.
 */
function reviewText(qa, to = 10) {
	if (!isObject(qa) || !qa.status) return undefined;
	const last = Array.isArray(qa.history) ? qa.history[qa.history.length - 1] : null;
	const said = [QA_LABEL[qa.status] ?? String(qa.status)];
	if (last?.reviewer || last?.by) said[0] += ` by ${last.reviewer || last.by}`;
	if (last?.at) said.push(`${String(last.at).slice(0, to).replace('T', ' ')}${to > 10 ? ' UTC' : ''}`);
	if (last?.comment) said.push(String(last.comment));
	if (qa.locked) said.push('locked');
	return said.join(', ');
}

/** What was written down of two reviews of one block, but for the stamp each is kept with. */
function reviewChanges(before, after) {
	for (const to of [10, 16, 19]) {
		const [a, b] = [reviewText(before, to), reviewText(after, to)];
		if (a !== b) return [{ field: 'review', before: a, after: b }];
	}
	const written = (qa) => (isObject(qa) ? { ...qa, stamp: undefined, ...(qa.status ? {} : { history: undefined }) } : {});
	return valueChanges('review', written(before), written(after));
}

/** One field of a block, of an entry or of the settings. */
function fieldChange(field, key, before, after) {
	if (key === 'enabled') return switchChange(field, before, after);
	if (key === 'qa' && (isObject(before) || isObject(after))) return reviewChanges(before, after);
	if (key === 'points') return pointChanges(field, before, after);
	if (WORDS.has(key) && !before && !after) return [];
	// Which lists a block is indexed by is written out where it is none.
	if (key !== 'index_lists' && saysNothing(before) && saysNothing(after)) return [];
	return valueChanges(field, before, after);
}

/**
 * The fields that differ between two blocks of one name, or between two sets
 * of settings.
 *
 * Indexed entries are matched by their index rather than by position, so a
 * value changed at `Cs-137` is reported as `entries[Cs-137].value`, and a value
 * added at an index as `entries[Cs-137].value` that was not there before.
 *
 * @returns {Array<{field: string, before: *, after: *}>}
 */
export function fieldChanges(before, after) {
	const out = [];
	for (const k of sortedKeys(before, after)) {
		if (LAYOUT.has(k) || k === 'name') continue;
		out.push(...(k === 'entries' ? entryChanges(before, after) : fieldChange(k, k, before?.[k], after?.[k])));
	}
	return out;
}

/**
 * A block without its layout, its review and its name, for telling a rename
 * or a move from a change. What means the same is spelt the same: see
 * `fieldChange`.
 */
function body(kind, named) {
	const block = underAnyName(kind, named);
	const out = {};
	for (const [k, v] of Object.entries(block)) {
		if (LAYOUT.has(k) || k === 'name' || k === 'system' || k === 'group' || k === 'qa') continue;
		if (k === 'enabled' ? v !== false : (WORDS.has(k) && !v) || (k !== 'index_lists' && saysNothing(v))) continue;
		out[k] = isPlain(v) ? String(v) : v;
	}
	if (out.entries) {
		const lists = (block.index_lists ?? []).map(String);
		out.entries = [...entriesByPlace(block.entries, lists)].map(([key, { said }]) => [key, said])
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	}
	return canonical(out);
}

/** The name a list or a nuclide goes by, whether it is a string or an object. */
const nameOf = (x) => (isObject(x) ? String(x.name ?? '') : String(x ?? ''));

/** What is said of a list's member or of a nuclide besides its name. */
const saidOf = (x) => (isObject(x) ? { ...x, name: undefined } : {});

/** What is drawn on the diagram, without where it is drawn. */
const withoutPlaces = (list) => (Array.isArray(list)
	? list.map((x) => (isObject(x) ? Object.fromEntries(Object.entries(x).filter(([k]) => !LAYOUT.has(k))) : x)) : list);

/**
 * The differences between two models.
 *
 * @returns {{
 *   same: boolean,
 *   name: {before: string, after: string}|null,
 *   description: {before: string, after: string}|null,
 *   author: {before: string, after: string}|null,
 *   blocks: {
 *     added: Array<{kind: string, name: string}>,
 *     removed: Array<{kind: string, name: string}>,
 *     renamed: Array<{kind: string, from: string, to: string, moved: boolean}>,
 *     changed: Array<{kind: string, name: string, fields: Array<{field: string, before: *, after: *}>}>,
 *     counted: {before: number, after: number},
 *   },
 *   lists: Array<{name: string, added: string[], removed: string[], fields: Array}>,
 *   listsAdded: string[], listsRemoved: string[],
 *   nuclides: {added: string[], removed: string[], changed: Array<{name: string, fields: Array}>},
 *   settings: Array<{field: string, before: *, after: *}>,
 *   other: Array<{field: string, before: *, after: *}>,
 * }}
 */
export function compareModels(before, after) {
	// A far-field path written before its outlet and matrix layers were a
	// choice says nothing about them, and opening it writes what it meant
	// into the block. That is the same model, so both sides are read that way
	// before anything is compared: a file against the model it was opened
	// into reports no change the reader did not make.
	before = migrateFarfieldDefaults(before ?? {});
	after = migrateFarfieldDefaults(after ?? {});
	const out = {
		same: true,
		name: null,
		description: null,
		author: null,
		blocks: { added: [], removed: [], renamed: [], changed: [], counted: { before: 0, after: 0 } },
		lists: [], listsAdded: [], listsRemoved: [],
		nuclides: { added: [], removed: [], changed: [] },
		settings: [],
		other: [],
	};

	for (const k of HEADER) {
		const a = String(before[k] ?? '');
		const b = String(after[k] ?? '');
		if (a !== b) out[k] = { before: a, after: b };
	}

	// Blocks, kind by kind. A name is unique within a kind and across kinds
	// alike, but the report says the kind so the reader need not know that.
	for (const kind of COLLECTIONS) {
		const was = new Map((before[kind] ?? []).map((b) => [qualifiedName(b), b]));
		const now = new Map((after[kind] ?? []).map((b) => [qualifiedName(b), b]));
		out.blocks.counted.before += was.size;
		out.blocks.counted.after += now.size;
		const removed = [];
		for (const [name, b] of was) {
			if (!now.has(name)) { removed.push([name, b]); continue; }
			const fields = fieldChanges(b, now.get(name));
			if (fields.length) out.blocks.changed.push({ kind, name, fields });
		}
		const added = [];
		for (const [name, b] of now) if (!was.has(name)) added.push([name, b]);
		// A rename: gone under one name, back under another, otherwise the
		// same. Matched on the whole body, so two blocks that merely look
		// alike are not paired -- an added and a removed parameter both
		// holding `1` would be, and that is a defensible reading of it. Of
		// several alike, the one that kept its own name was moved.
		const bodies = new Map();
		for (const [name, b] of removed) {
			const key = body(kind, b);
			if (!bodies.has(key)) bodies.set(key, []);
			bodies.get(key).push(name);
		}
		const pairs = new Map();
		const pair = (which) => {
			for (const [name, b] of added) {
				const like = pairs.has(name) ? null : bodies.get(body(kind, b));
				const at = like ? like.findIndex((from) => which(from, name)) : -1;
				if (at >= 0) pairs.set(name, like.splice(at, 1)[0]);
			}
		};
		pair((from, to) => baseName(from) === baseName(to));
		pair(() => true);
		for (const [name] of added) {
			const from = pairs.get(name);
			if (from === undefined) out.blocks.added.push({ kind, name });
			else out.blocks.renamed.push({ kind, from, to: name, moved: baseName(from) === baseName(name) });
		}
		const paired = new Set(pairs.values());
		for (const [name] of removed) if (!paired.has(name)) out.blocks.removed.push({ kind, name });
	}

	// Index lists: by name, then by member.
	{
		const was = new Map((before.index_lists ?? []).map((l) => [nameOf(l), l]));
		const now = new Map((after.index_lists ?? []).map((l) => [nameOf(l), l]));
		for (const name of was.keys()) if (!now.has(name)) out.listsRemoved.push(name);
		for (const [name, l] of now) {
			if (!was.has(name)) { out.listsAdded.push(name); continue; }
			const prior = was.get(name);
			const a = (prior.indices ?? []).map(nameOf);
			const b = (l.indices ?? []).map(nameOf);
			const added = b.filter((x) => !a.includes(x));
			const removed = a.filter((x) => !b.includes(x));
			const fields = fieldChanges(
				{ ...prior, indices: undefined, name: undefined },
				{ ...l, indices: undefined, name: undefined },
			);
			// Members that stayed but changed -- one switched off, a material's unit.
			const byName = new Map((prior.indices ?? []).map((i) => [nameOf(i), i]));
			for (const i of l.indices ?? []) {
				if (!byName.has(nameOf(i))) continue;
				for (const f of fieldChanges(saidOf(byName.get(nameOf(i))), saidOf(i))) {
					fields.push({ ...f, field: `${nameOf(i)}.${f.field}` });
				}
			}
			fields.push(...orderChange('the order', a, b));
			if (added.length || removed.length || fields.length) {
				out.lists.push({ name, added, removed, fields });
			}
		}
	}

	// Nuclides: names, and what is said about each.
	{
		const was = new Map((before.nuclides ?? []).map((n) => [nameOf(n), n]));
		const now = new Map((after.nuclides ?? []).map((n) => [nameOf(n), n]));
		for (const name of was.keys()) if (!now.has(name)) out.nuclides.removed.push(name);
		for (const [name, n] of now) {
			if (!was.has(name)) { out.nuclides.added.push(name); continue; }
			const fields = fieldChanges(saidOf(was.get(name)), saidOf(n));
			if (fields.length) out.nuclides.changed.push({ name, fields });
		}
	}

	// The simulation settings, key by key.
	out.settings = fieldChanges(before.simulation ?? {}, after.simulation ?? {});

	// Anything else at the top level, as far in as it differs. The figures on
	// the diagram and its groups are what they are wherever they are drawn.
	for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
		if (OWN.has(k)) continue;
		if (saysNothing(before[k]) && saysNothing(after[k])) continue;
		if (k === 'shapes' || k === 'groups') {
			const [a, b] = [withoutPlaces(before[k] ?? []), withoutPlaces(after[k] ?? [])];
			const keyOf = Array.isArray(a) && Array.isArray(b) ? keyOfAll(a, b) : null;
			out.other.push(...(keyOf ? changesByKey(k, a, b, keyOf, { ordered: false }) : valueChanges(k, a, b)));
			continue;
		}
		out.other.push(...valueChanges(k, before[k], after[k]));
	}

	out.same = !out.name && !out.description && !out.author
		&& !out.blocks.added.length && !out.blocks.removed.length
		&& !out.blocks.renamed.length && !out.blocks.changed.length
		&& !out.lists.length && !out.listsAdded.length && !out.listsRemoved.length
		&& !out.nuclides.added.length && !out.nuclides.removed.length && !out.nuclides.changed.length
		&& !out.settings.length && !out.other.length;
	return out;
}

/** A value as the report prints it, all of it: unmistakably absent when absent. */
function inFull(v) {
	if (v === undefined) return '(absent)';
	if (v === null) return 'null';
	if (typeof v === 'string') return v === '' ? '(empty)' : v;
	if (typeof v === 'number' || typeof v === 'boolean') return String(v);
	return canonical(v);
}

/** The same, short: words are given whole, a list or an object is cut where the line would be too long. */
export function shown(v, width = WIDTH) {
	const text = inFull(v);
	return typeof v === 'string' || text.length <= width ? text : `${text.slice(0, width - 1)}…`;
}

/**
 * Two values that differ, short, so that what differs can be seen: where the
 * first difference lies beyond the cut, each is shown from a little before it.
 */
export function shownBeside(before, after, width = WIDTH) {
	const [a, b] = [inFull(before), inFull(after)];
	const long = (v, text) => typeof v !== 'string' && text.length > width;
	if (!long(before, a) && !long(after, b)) return [a, b];
	let at = 0;
	while (at < a.length && a[at] === b[at]) at++;
	if (at < width - 16) return [shown(before, width), shown(after, width)];
	const from = at - 24;
	const part = (v, text) => (long(v, text)
		? `…${text.slice(from, from + width - 2)}${from + width - 2 < text.length ? '…' : ''}` : text);
	return [part(before, a), part(after, b)];
}

/** One line per differing field: `value: 0.1 → 0.2`. */
function fieldLines(fields, indent) {
	return fields.map((f) => {
		const [a, b] = shownBeside(f.before, f.after);
		return `${indent}${f.field}: ${a} → ${b}`;
	});
}

/** The one-line count: "3 added, 1 removed, 4 changed, 1 renamed". */
export function summary(diff) {
	if (diff.same) return 'no differences';
	const b = diff.blocks;
	const parts = [];
	if (b.added.length) parts.push(`${b.added.length} added`);
	if (b.removed.length) parts.push(`${b.removed.length} removed`);
	if (b.changed.length) parts.push(`${b.changed.length} changed`);
	const moved = b.renamed.filter((x) => x.moved).length;
	if (b.renamed.length > moved) parts.push(`${b.renamed.length - moved} renamed`);
	if (moved) parts.push(`${moved} moved`);
	const rest = diff.lists.length + diff.listsAdded.length + diff.listsRemoved.length
		+ diff.nuclides.added.length + diff.nuclides.removed.length + diff.nuclides.changed.length;
	if (rest) parts.push(`${rest} in the lists and nuclides`);
	if (diff.settings.length) parts.push(`${diff.settings.length} setting${diff.settings.length === 1 ? '' : 's'}`);
	if (diff.name || diff.description || diff.author) parts.push('the name, description or author');
	if (diff.other.length) parts.push(`${diff.other.length} other`);
	return parts.join(', ');
}

/**
 * The report, as lines of text.
 *
 * @param {object} diff  from `compareModels`
 * @param {{before?: string, after?: string}} labels  what the two versions are
 *   called -- file names, usually
 */
export function reportLines(diff, { before = 'the earlier version', after = 'this model' } = {}) {
	const lines = [`Version report: ${after} against ${before}`];
	if (diff.same) { lines.push('', 'No differences.'); return lines; }
	lines.push(`Blocks: ${diff.blocks.counted.before} before, ${diff.blocks.counted.after} after — ${summary(diff)}`);
	if (diff.name) lines.push(`Name: ${shown(diff.name.before)} → ${shown(diff.name.after)}`);
	if (diff.description) lines.push(`Description: ${shown(diff.description.before)} → ${shown(diff.description.after)}`);
	if (diff.author) lines.push(`Author: ${shown(diff.author.before)} → ${shown(diff.author.after)}`);

	const b = diff.blocks;
	if (b.added.length || b.removed.length || b.renamed.length || b.changed.length) lines.push('');
	for (const x of b.added) lines.push(`+ ${kindName(SINGULAR[x.kind])} ${x.name}`);
	for (const x of b.removed) lines.push(`- ${kindName(SINGULAR[x.kind])} ${x.name}`);
	for (const x of b.renamed) lines.push(`↔ ${kindName(SINGULAR[x.kind])} ${x.from} → ${x.to} (${x.moved ? 'moved' : 'renamed'})`);
	for (const x of b.changed) {
		lines.push(`~ ${kindName(SINGULAR[x.kind])} ${x.name}`);
		lines.push(...fieldLines(x.fields, '    '));
	}

	if (diff.listsAdded.length || diff.listsRemoved.length || diff.lists.length) {
		lines.push('', 'Index lists');
		for (const n of diff.listsAdded) lines.push(`+ ${n}`);
		for (const n of diff.listsRemoved) lines.push(`- ${n}`);
		for (const l of diff.lists) {
			const bits = [];
			if (l.added.length) bits.push(`+ ${l.added.join(', ')}`);
			if (l.removed.length) bits.push(`- ${l.removed.join(', ')}`);
			lines.push(`~ ${l.name}${bits.length ? `: ${bits.join('; ')}` : ''}`);
			lines.push(...fieldLines(l.fields, '    '));
		}
	}

	const n = diff.nuclides;
	if (n.added.length || n.removed.length || n.changed.length) {
		lines.push('', 'Nuclides');
		if (n.added.length) lines.push(`+ ${n.added.join(', ')}`);
		if (n.removed.length) lines.push(`- ${n.removed.join(', ')}`);
		for (const x of n.changed) {
			lines.push(`~ ${x.name}`);
			lines.push(...fieldLines(x.fields, '    '));
		}
	}

	if (diff.settings.length) {
		lines.push('', 'Simulation settings');
		lines.push(...fieldLines(diff.settings, ''));
	}
	if (diff.other.length) {
		lines.push('', 'Elsewhere');
		lines.push(...fieldLines(diff.other, ''));
	}
	return lines;
}
