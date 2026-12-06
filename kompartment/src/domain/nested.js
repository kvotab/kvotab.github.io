/**
 * The blocks filed under their sub-systems: an arrangement of the project
 * file's text for reading and editing on the JSON tab, and never one a file is
 * written in.
 *
 * A file keeps its blocks in lists, a kind each, and a block says where it is
 * with its own `name` and `system`:
 *
 *     "parameters": [
 *       { "name": "Volume", "system": "North.NearField", "value": 2500.5 },
 *
 * so in a model of a thousand parameters those of one sub-system are wherever
 * they were made. Arranged here they are together, under the sub-system's path
 * and then under their own names:
 *
 *     "parameters": {
 *       "North.NearField": {
 *         "Volume": { "value": 2500.5 },
 *
 * The model's own level has no path, and its key is "".
 *
 * WHY THE FILE STAYS IN LISTS. A list can hold two blocks of one name, and
 * the model is then refused by name; an object cannot, and a reader keeps the
 * second of two equal keys without a word -- a block copied and not renamed
 * would be a block lost. The order of a list is part of the model, and the
 * order of an object's keys is no part of JSON. And a list is what four
 * engines read. So the arrangement is made from the lists and read back into
 * them, and three things make that safe:
 *
 *   - `nestBlocks` leaves a list as it is where filing it would lose
 *     something: an entry that is no block, two blocks of one name, a name
 *     that an object would list out of turn.
 *   - `unnestBlocks` puts a block the text left alone back as the block the
 *     model had -- its own keys in their own order -- and at its own place in
 *     the list, so applying an edit to one block changes one block.
 *   - `duplicateBlockKeys` reads the text itself for a key written twice,
 *     which nothing that has been through JSON.parse can still show.
 */

import { COLLECTIONS, SEPARATOR } from './systems.js';

const KINDS = new Set(COLLECTIONS);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** A key a JavaScript object lists before every other, whenever it was set: `"7"`. */
const INDEX_LIKE = /^\d+$/;

/** A key set as plain data whatever it is called: `__proto__` is a name here, not a prototype. */
function put(o, key, value) {
	Object.defineProperty(o, key, { value, enumerable: true, writable: true, configurable: true });
	return o;
}

/** What is wrong with a text in this arrangement, in the words of somebody editing it. */
export class ArrangementError extends Error {
	constructor(message) {
		super(message);
		this.name = 'ArrangementError';
	}
}

/**
 * Paths in the order the block tree walks them: a sub-system before what is
 * inside it, and names ordered ignoring case. The model's own level, which is
 * the empty path, comes first.
 */
export function comparePaths(a, b) {
	const pa = a ? a.split(SEPARATOR) : [];
	const pb = b ? b.split(SEPARATOR) : [];
	for (let i = 0; i < pa.length && i < pb.length; i++) {
		const la = pa[i].toLowerCase();
		const lb = pb[i].toLowerCase();
		if (la !== lb) return la < lb ? -1 : 1;
		if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
	}
	return pa.length - pb.length;
}

/** A block without the two keys the arrangement says by where the block is. */
function body(block) {
	const out = {};
	for (const k of Object.keys(block)) if (k !== 'name' && k !== 'system') put(out, k, block[k]);
	return out;
}

/** The sub-system a block of a list is in, as the key it is filed under. */
const systemKey = (block) => block.system ?? '';

/**
 * One list filed by sub-system and name, or null where that would lose
 * something and the list is better left a list.
 */
function fileList(list) {
	if (!Array.isArray(list)) return null;
	const bySystem = new Map();
	for (const b of list) {
		if (!isObject(b) || !own(b, 'name') || typeof b.name !== 'string') return null;
		if (b.system != null && typeof b.system !== 'string') return null;
		const system = systemKey(b);
		if (INDEX_LIKE.test(b.name) || INDEX_LIKE.test(system)) return null;
		let blocks = bySystem.get(system);
		if (!blocks) bySystem.set(system, blocks = new Map());
		if (blocks.has(b.name)) return null;
		blocks.set(b.name, body(b));
	}
	const out = {};
	for (const system of [...bySystem.keys()].sort(comparePaths)) {
		const filed = {};
		for (const [name, block] of bySystem.get(system)) put(filed, name, block);
		put(out, system, filed);
	}
	return out;
}

/**
 * The model with each list of blocks filed by sub-system and name.
 *
 * Everything else is as it was, and in its place: the result is for
 * `JSON.stringify` and shares the model's own values, so it is never to be
 * edited.
 */
export function nestBlocks(raw) {
	if (!isObject(raw)) return raw;
	const out = {};
	for (const key of Object.keys(raw)) {
		put(out, key, (KINDS.has(key) ? fileList(raw[key]) : null) ?? raw[key]);
	}
	return out;
}

/** Whether a parsed text has any of its blocks filed rather than listed. */
export function isArranged(parsed) {
	return isObject(parsed) && COLLECTIONS.some((kind) => own(parsed, kind) && isObject(parsed[kind]));
}

const quoted = (s) => JSON.stringify(s);
const describe = (v) => (v === null ? 'null' : Array.isArray(v) ? 'a list' : typeof v === 'string' ? 'a string'
	: typeof v === 'number' ? 'a number' : typeof v === 'boolean' ? String(v) : 'something else');

/**
 * The blocks of one kind, read out of their sub-systems: `{system, name,
 * body}` for each, a sub-system at a time and in the order they are written.
 */
function readFiled(kind, filed) {
	const queues = [];
	for (const system of Object.keys(filed)) {
		const blocks = filed[system];
		if (!isObject(blocks)) {
			throw new ArrangementError(`under "${kind}", ${quoted(system)} is ${describe(blocks)} where the blocks of a `
				+ 'sub-system should be: an object in braces, with each block under its name');
		}
		const items = [];
		for (const name of Object.keys(blocks)) {
			const block = blocks[name];
			if (!isObject(block)) {
				throw new ArrangementError(`under "${kind}", ‘${name}’ in ${quoted(system)} is ${describe(block)} where a `
					+ 'block should be: an object in braces');
			}
			for (const k of ['name', 'system']) {
				if (own(block, k)) {
					throw new ArrangementError(`under "${kind}", ‘${name}’ in ${quoted(system)} has a "${k}" of its own: `
						+ 'filed like this a block is named by the key it is under, and its sub-system is the key over that');
				}
			}
			items.push({ system, name, body: block, at: Infinity });
		}
		if (items.length) queues.push(items);
	}
	return queues;
}

/**
 * Gives every block its place in the list, against the list the model has.
 *
 * What the text shows is the order of the blocks of one sub-system; how the
 * blocks of different sub-systems lie between each other in the list it does
 * not show, so that is taken from the model as it stands. Each sub-system has
 * its places in the model's list, and its blocks go into them:
 *
 *   - Where the text has the blocks the model has in the model's order, each
 *     of those keeps its own place. A block that is not the model's -- a new
 *     one, a renamed one -- takes the place of one of its sub-system that the
 *     text no longer has, where one lies between its neighbours, and
 *     otherwise comes straight after the block written before it.
 *   - Where the text has them in another order, the sub-system's places are
 *     filled in the order written, and what is left over follows the last.
 *
 * A sub-system the list has nothing of comes after everything else.
 *
 * So an edit that adds nothing and takes nothing away leaves the list in the
 * order it was, a renamed block is where it was, one added or deleted moves
 * no other, and two blocks written the other way round change places.
 */
function place(queues, baseList) {
	const slots = new Map();
	if (Array.isArray(baseList)) {
		baseList.forEach((b, i) => {
			if (!isObject(b)) return;
			const system = systemKey(b);
			let slot = slots.get(system);
			if (!slot) slots.set(system, slot = { at: [], names: new Map(), blocks: new Map() });
			slot.at.push(i);
			if (!slot.names.has(b.name)) { slot.names.set(b.name, i); slot.blocks.set(b.name, b); }
		});
	}
	const placed = [];
	for (const items of queues) {
		const slot = slots.get(items[0].system);
		if (!slot) { placed.push(...items); continue; }
		// The model's own blocks among them, and whether they are written in
		// the model's order.
		let last = -1;
		let inOrder = true;
		const kept = new Set();
		for (const it of items) {
			const i = slot.names.get(it.name);
			it.own = i ?? -1;
			if (i === undefined) continue;
			it.was = slot.blocks.get(it.name);
			if (i < last) inOrder = false;
			last = i;
			kept.add(i);
		}
		if (!inOrder) {
			items.forEach((it, k) => { it.at = slot.at[Math.min(k, slot.at.length - 1)]; });
			placed.push(...items);
			continue;
		}
		const free = slot.at.filter((i) => !kept.has(i));
		// For each block, the place of the next one after it that is the model's.
		const until = new Array(items.length);
		let next = Infinity;
		for (let k = items.length - 1; k >= 0; k--) {
			until[k] = next;
			if (items[k].own >= 0) next = items[k].own;
		}
		let f = 0;
		let before = null;
		for (let k = 0; k < items.length; k++) {
			const it = items[k];
			if (it.own >= 0) {
				it.at = it.own;
			} else {
				while (f < free.length && free[f] <= (before ?? -1)) f += 1;
				if (f < free.length && free[f] < until[k]) { it.at = free[f]; f += 1; }
				else if (before !== null) it.at = before;
				else it.at = until[k] - 0.5;
			}
			before = it.at;
			placed.push(it);
		}
	}
	// By place, and where two share one -- a block and those written after it
	// with no place of their own -- in the order written.
	return placed
		.map((it, k) => [it, k])
		.sort((x, y) => (x[0].at - y[0].at) || (x[1] - y[1]))
		.map(([it]) => it);
}

/**
 * A text in this arrangement, as the model a file holds: every filed kind a
 * list again. A kind the text has as a list is left as it is, so a text in
 * either arrangement, or in both, reads the same way.
 *
 * `base` is the model as it stands. With it a block the text left alone comes
 * back as the model's own block, and every block at its place in the model's
 * list (see `place`); without it the lists are in the order written, which is
 * all a check of the text needs.
 *
 * Throws an `ArrangementError` where what is filed is not blocks.
 */
export function unnestBlocks(arranged, base = null) {
	if (!isArranged(arranged)) return arranged;
	const out = {};
	for (const key of Object.keys(arranged)) {
		const value = arranged[key];
		if (!KINDS.has(key) || !isObject(value)) { put(out, key, value); continue; }
		const queues = readFiled(key, value);
		const ordered = isObject(base) ? place(queues, base[key]) : queues.flat();
		put(out, key, ordered.map((it) => {
			// The block the model had, where the text says nothing else of it:
			// its keys in the order they were in, `name` and `system` wherever
			// they stood among them.
			if (it.was && JSON.stringify(body(it.was)) === JSON.stringify(it.body)) return structuredClone(it.was);
			const block = put({}, 'name', it.name);
			if (it.system) put(block, 'system', it.system);
			for (const k of Object.keys(it.body)) put(block, k, it.body[k]);
			return block;
		}));
	}
	return out;
}

/**
 * Where a text in this arrangement has a key twice that stands for one thing:
 * `{at, reason}`, `at` the offset of the second, or null.
 *
 * Looked for at the three levels a repeat costs a block at -- the model's own
 * keys, the sub-systems under a kind, and the blocks under a sub-system --
 * and in the text, since a parsed object has kept the second of the two and
 * forgotten the first. The text is JSON already: this runs on what
 * `JSON.parse` has read.
 */
export function duplicateBlockKeys(text) {
	const TOKEN = /"(?:[^"\\]|\\.)*"|[{}[\],]/g;
	const stack = [];
	let m;
	while ((m = TOKEN.exec(text)) !== null) {
		const c = m[0];
		const top = stack[stack.length - 1];
		if (c === '{') {
			const level = stack.length === 0 ? 'model'
				: stack.length === 1 && KINDS.has(top.key) ? 'kind'
					: stack.length === 2 && top.level === 'kind' ? 'system'
						: null;
			stack.push({ object: true, wait: true, level, key: null, seen: level ? new Set() : null });
		} else if (c === '[') {
			stack.push({ object: false });
		} else if (c === '}' || c === ']') {
			stack.pop();
		} else if (c === ',') {
			if (top?.object) top.wait = true;
		} else if (top?.object && top.wait) {
			// A string where a key comes, and so a key: what follows it, up to
			// the next comma of this object, is its value.
			top.wait = false;
			if (!top.level) continue;
			const key = JSON.parse(c);
			if (top.seen.has(key)) {
				const kind = stack[0].key;
				const reason = top.level === 'model' ? `the model has ${quoted(key)} twice: the second would replace the first`
					: top.level === 'kind' ? `${quoted(key)} is there twice under "${kind}": the second would replace the first, `
						+ 'and every block under the first be lost'
						: `‘${key}’ is there twice in ${quoted(stack[1].key)} under "${kind}": two blocks of one name, of `
							+ 'which the second would replace the first';
				return { at: m.index, reason };
			}
			top.seen.add(key);
			top.key = key;
		}
	}
	return null;
}
