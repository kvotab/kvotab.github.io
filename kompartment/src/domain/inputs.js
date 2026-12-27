/**
 * Every number a model is given, as the rows of one table.
 *
 * The values of a model are in its blocks, each behind settings of its own:
 * the right place to say what one number means, and a poor one to look two
 * hundred of them over, to put in a column that came from a spreadsheet, or to
 * see which have no unit and not a word of where they are from. This works the
 * rows out and writes to them; the panel that shows them is
 * ../ui/inputstable.js.
 *
 * WHAT A ROW IS. One number that can be typed. A parameter without index lists
 * is one row. One that has them is a row for the value every index takes and
 * one for each index that has a value of its own; opened, it has a row for
 * every combination, the empty ones to be filled in. A compartment is what it
 * holds at the start; a waste package and a far-field path are each of their
 * settings; and a rate or an expression is here where what is written in it is
 * a number and not an equation. A lookup table is a row that says how many
 * points it has, since those are edited where there is room for them.
 *
 * WORKED OUT AS THEY ARE ASKED FOR. A parameter over two lists of forty is
 * sixteen hundred rows, a model can have hundreds of such, and the table is
 * drawn again after every edit. So the list is of *items* -- one setting of
 * one block -- how many rows each has is arithmetic, and the rows come out of
 * a generator the panel stops when its page is full.
 */

import * as ed from './edit.js';
import { DIS_LABEL, TIMING_KEYS, timingOf } from './disruption.js';
import { FARF_NUCLIDE_KEYS, activeEquationKeys, farfSetting } from './farfield.js';
import { describePDF, formatPDF, parsePDF, specOf } from './pdf.js';
import { qualifiedName } from './systems.js';
import { derivedUnit, inventoryUnit, timeUnit } from './units.js';
import { FAILURE_KEYS, WASTE_LABEL, WASTE_NUCLIDE_KEYS, failureOf, wasteUnit } from './wastepackage.js';

/** The kinds that have rows, in the order the table has them. */
export const INPUT_KINDS = [
	'parameter', 'compartment', 'waste_package', 'farfield', 'inflow', 'transfer',
	'expression', 'event', 'lookup',
];

/** What the table can be narrowed to, beside a name and a kind. */
export const INPUT_VIEWS = ['all', 'set', 'spread', 'unitless', 'uncommented'];

/** The columns that can be written to, from left to right. */
export const INPUT_CELLS = ['value', 'unit', 'pdf', 'comment'];

/** What the columns are headed when the table is copied, which is how it is known when it comes back. */
export const INPUT_HEAD = ['Block', 'Input', 'Index', 'Value', 'Unit', 'Distribution', 'Comment'];

/** What the row of the value every index takes is called, and what stands for a list an entry does not name. */
export const EVERY = 'every index';
const everyOf = (list) => `every ${list}`;
const BETWEEN = ' \u00b7 ';

/** The kinds whose unit is theirs to say. A flux has the one its ends give it, and a setting its own. */
const OWN_UNIT = new Set(['parameter', 'compartment', 'expression', 'lookup']);

const text = (v) => (v == null || typeof v === 'object' ? '' : String(v).trim());
const own = (o, key) => !!o && Object.hasOwn(o, key);
const isNumber = (s) => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s);
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Whether a setting is written as a number, for the block as a whole or at any index. */
const numbered = (block, key) => isNumber(text(block[key]))
	|| (block.entries ?? []).some((e) => own(e, key) && isNumber(text(e[key])));

/**
 * The settings of a block that are numbers to type: what each is kept as, what
 * it is called beside the block's name, the lists it can differ over, and its
 * unit where the block does not say one.
 */
function settingsOf(project, block, kind, dims) {
	const role = ed.transportOf(project, block) ? ed.transportRole(block) : null;
	switch (kind) {
		case 'parameter': return [{ key: 'value', what: '' }];
		// The last compartment of a transport chain starts as the first one
		// does, and what is written in it is not read.
		case 'compartment': return role === 'end' ? [] : [{ key: 'initial', what: 'Initial inventory' }];
		case 'waste_package': return [...WASTE_NUCLIDE_KEYS, ...FAILURE_KEYS[failureOf(block)] ?? []].map((key) => ({
			key, what: WASTE_LABEL[key], dims: WASTE_NUCLIDE_KEYS.includes(key) ? dims : [],
			unit: () => wasteUnit(key, timeUnit(project), inventoryUnit(project)),
		}));
		case 'farfield': {
			// What describes the path and not the nuclide holds one value for
			// each of whatever else the path is indexed by.
			const decay = ed.decayDimensionOf(project, block);
			const over = dims.filter((d) => d !== decay);
			return activeEquationKeys(block)
				// Left empty, the first layer's thickness is worked out.
				.filter((key) => key !== 'pen_dep_0' || numbered(block, key))
				.map((key) => {
					const { what, unit } = farfSetting(key, timeUnit(project));
					return { key, what, unit: () => unit, dims: FARF_NUCLIDE_KEYS.includes(key) ? dims : over };
				});
		}
		case 'inflow': case 'transfer':
			return numbered(block, 'rate')
				? [{ key: 'rate', what: 'Rate', unit: () => derivedUnit(project, block, kind) }] : [];
		case 'expression':
			if (role === 'counter' || role === 'operation' || !numbered(block, 'equation')) return [];
			return [{ key: 'equation', what: role === 'number' ? 'Number of compartments' : '' }];
		case 'event': return (TIMING_KEYS[timingOf(block)] ?? []).filter((key) => numbered(block, key)).map((key) => ({
			key, what: DIS_LABEL[key], dims: [],
			unit: () => (key === 'rate' ? `1/${timeUnit(project)}` : timeUnit(project)),
		}));
		case 'lookup': return [{ key: 'points', what: 'Points', table: true }];
		default: return [];
	}
}

/** Every combination of one name out of each list, the last list fastest. */
function* product(lists) {
	if (lists.some((l) => !l.length)) return;
	const at = lists.map(() => 0);
	for (;;) {
		yield at.map((k, d) => lists[d][k]);
		let d = lists.length - 1;
		while (d >= 0 && ++at[d] === lists[d].length) at[d--] = 0;
		if (d < 0) return;
	}
}

/** A unit in letters and figures alone, for a filter: `m^3`, `m³` and `m3` are one. */
const plainUnit = (unit) => text(unit).replace(/[²³]/g, (c) => (c === '²' ? '2' : '3')).replace(/\^/g, '');

/**
 * The rows of a model's inputs that a filter lets through.
 *
 * `query` is a name pattern as the tree's is. One that fits a block -- its
 * name, its unit, its comment, what the setting is called -- gives every row
 * of it, and one that fits an index the rows at that index. `kinds` is a set
 * of kinds, and an empty one means all of them. `show` is one of
 * `INPUT_VIEWS`: everything, only the values that are set, those with a
 * distribution, or a row for each block with no unit or with no comment.
 * `open` holds the items that have a row for every combination, by the `item`
 * of their rows, or is true for all of them.
 *
 * @param {object} project  the raw model
 * @param {{query?: string, kinds?: Iterable<string>, show?: string, open?: Set<string>|true}} [filter]
 */
export function inputList(project, filter = {}) {
	const kinds = new Set(filter.kinds ?? []);
	const show = INPUT_VIEWS.includes(filter.show) ? filter.show : 'all';
	const asked = !!text(filter.query);
	const open = filter.open ?? new Set();
	const matches = ed.nameMatcher(filter.query);
	const matchesUnit = ed.nameMatcher(plainUnit(filter.query));
	const left = ed.leftOutOfRun(project ?? {});
	const tally = { all: 0, set: 0, spread: 0, unitless: 0, uncommented: 0, kinds: {} };

	/** The lists of a block, looked up once for each set of them: which names are on, where each stands, how many fit. */
	const known = new Map();
	const listsOf = (dims) => {
		const key = dims.join('\n');
		if (!known.has(key)) {
			const on = ed.dimensionIndices(project, dims);
			known.set(key, {
				on,
				hits: asked ? on.map((names) => names.filter(matches).length) : [],
				off: ed.switchedOff(project, dims),
				place: dims.map((name) => new Map((ed.findIndexList(project, name)?.indices ?? []).map((i, n) => [i.name, n]))),
			});
		}
		return known.get(key);
	};

	const items = [];
	for (const kind of INPUT_KINDS) {
		const blocks = (project?.[ed.PLURAL[kind]] ?? []).map((block) => ({ block, name: qualifiedName(block) }))
			.sort((a, b) => byName.compare(a.name, b.name));
		for (const { block, name } of blocks) {
			const dims = ed.effectiveDims(project, block);
			const settings = settingsOf(project, block, kind, dims);
			if (!settings.length) continue;
			tally.kinds[kind] = (tally.kinds[kind] ?? 0) + 1;
			// Every entry by where it stands, so that a table of thousands is
			// not gone through once for each of its rows. The first of two at
			// one place is the one that is read.
			const at = (index) => dims.map((d) => index?.[d] ?? '').join('\n');
			const entries = new Map();
			for (const e of block.entries ?? []) if (!entries.has(at(e.index))) entries.set(at(e.index), e);
			const blockHit = !asked || [name, block.name, block.comment].some((s) => text(s) && matches(text(s)))
				|| (!!text(block.unit) && matchesUnit(plainUnit(block.unit)));
			for (const [nth, setting] of settings.entries()) {
				const item = {
					id: `${name}\n${setting.key}`, block, name, kind, at, entries, first: nth === 0,
					key: setting.key, what: setting.what, table: !!setting.table, dims: setting.dims ?? dims,
					unit: setting.unit ?? (() => text(block.unit)),
					left: left.has(name),
				};
				// What is set at an index, and for a parameter what is spread
				// at one, sorted into whole combinations and those that leave
				// a list out, which stand for every index of it.
				item.set = [];
				for (const entry of entries.values()) {
					const has = own(entry, item.key);
					const spread = kind === 'parameter' && !!entry.pdf;
					const named = Object.keys(entry.index ?? {});
					if ((!has && !spread) || !named.length || !named.every((d) => item.dims.includes(d))) continue;
					item.set.push({ entry, index: entry.index, has, spread, whole: named.length === item.dims.length });
				}
				items.push(item);
				const itself = item.table ? !!block.points?.length : text(block[item.key]) !== '';
				const has = (itself ? 1 : 0) + item.set.filter((s) => s.has).length;
				const spreads = kind === 'parameter' ? (block.pdf ? 1 : 0) + item.set.filter((s) => s.spread).length : 0;
				tally.all += 1;
				tally.set += has;
				tally.spread += spreads;
				item.unitless = item.first && OWN_UNIT.has(kind) && !text(block.unit);
				item.uncommented = item.first && !text(block.comment);
				if (item.unitless) tally.unitless += 1;
				if (item.uncommented) tally.uncommented += 1;
				item.hit = blockHit || (!!item.what && matches(item.what));
				item.itself = itself;
			}
		}
	}

	const listed = items.filter((item) => !kinds.size || kinds.has(item.kind));

	/** Whether the row of the value every index takes is among those asked for. */
	const showsItself = (item) => item.hit && ({
		all: true, set: item.itself, spread: item.kind === 'parameter' && !!item.block.pdf,
		unitless: item.unitless, uncommented: item.uncommented,
	}[show]);

	/** The set ones among those asked for: at the indices the filter fits, and with what the view is of. */
	const setOnes = (item) => {
		if (show === 'unitless' || show === 'uncommented') return [];
		return item.set.filter((s) => (show === 'spread' ? s.spread : show === 'set' ? s.has : true)
			&& (item.hit || Object.values(s.index).some(matches)));
	};

	const opens = (item) => show === 'all' && !item.table && item.dims.length > 0;
	const opened = (item) => open === true || open.has(item.id);

	/** Whether the combinations with nothing of their own are asked for as well: opened, or at an index the filter fits. */
	const showsEmpty = (item) => opens(item) && (item.hit ? opened(item) : asked);

	const count = (item) => {
		const ones = setOnes(item);
		let n = showsItself(item) ? 1 : 0;
		if (!showsEmpty(item)) return n + ones.length;
		const { on, hits, off } = listsOf(item.dims);
		const all = on.reduce((m, names) => m * names.length, 1);
		// At an index the filter fits: all of them but those where none does.
		n += item.hit ? all : all - on.reduce((m, names, d) => m * (names.length - hits[d]), 1);
		return n + ones.filter((s) => !s.whole || off(s.index)).length;
	};

	function* rowsOf(item) {
		if (showsItself(item)) {
			const row = rowAt(item, {});
			// How many there are to open, which is nothing where a list is empty.
			const each = opens(item) ? listsOf(item.dims).on.reduce((m, names) => m * names.length, 1) : 0;
			if (each) row.each = { of: each, set: item.set.filter((s) => s.has && s.whole && !listsOf(item.dims).off(s.index)).length, open: opened(item) };
			yield row;
		}
		const ones = setOnes(item);
		if (!item.dims.length) return;
		const { on, off, place } = listsOf(item.dims);
		// By the lists' own order, a list left out before its first index.
		const where = (index) => item.dims.map((d, n) => (index[d] == null ? -1 : place[n].get(index[d]) ?? Infinity));
		const sorted = (indexes) => indexes.map((index) => ({ index, at: where(index) }))
			.sort((a, b) => { for (let d = 0; d < a.at.length; d++) if (a.at[d] !== b.at[d]) return a.at[d] < b.at[d] ? -1 : 1; return 0; })
			.map(({ index }) => index);
		for (const index of sorted(ones.filter((s) => !s.whole).map((s) => s.index))) yield rowAt(item, index, off(index));
		const whole = ones.filter((s) => s.whole).map((s) => s.index);
		const indexOf = (names) => Object.fromEntries(item.dims.map((d, n) => [d, names[n]]));
		if (!showsEmpty(item)) {
			for (const index of sorted(whole)) yield rowAt(item, index, off(index));
			return;
		}
		// What is set for an index that is switched off is kept, and stands
		// where the index does: only then do the rows have to be sorted.
		const dormant = whole.filter((index) => off(index));
		const fits = (names) => item.hit || names.some(matches);
		if (dormant.length) {
			const each = [...product(on)].filter(fits).map(indexOf);
			for (const index of sorted([...each, ...dormant])) yield rowAt(item, index, off(index));
			return;
		}
		for (const names of product(on)) if (fits(names)) yield rowAt(item, indexOf(names));
	}

	const total = listed.reduce((n, item) => n + count(item), 0);
	return {
		tally,
		total,
		blocks: new Set(listed.filter(count).map((item) => item.name)).size,
		/** The items that can be opened: those with a list to go over. */
		opens: show === 'all' ? listed.filter((item) => opens(item) && listsOf(item.dims).on.every((names) => names.length)).map((item) => item.id) : [],
		*rows() { for (const item of listed) yield* rowsOf(item); },
	};
}

/** The part of a list of entries that stands for an index: named by fewer lists, and by the same names. */
const standsFor = (part, index) => Object.entries(part).every(([d, name]) => index[d] === name);

/** What applies at an index that has nothing of its own: the closest of what stands for it, or the block's. */
function inherited(item, index, key) {
	const asked = Object.keys(index).length;
	let best = item.block[key];
	let most = 0;
	for (const s of item.set) {
		const n = Object.keys(s.index).length;
		if (n >= asked || n <= most || !own(s.entry, key) || !standsFor(s.index, index)) continue;
		best = s.entry[key];
		most = n;
	}
	return best;
}

/**
 * One row: what it is, what stands in it, and what can be written to it.
 *
 * @typedef {object} InputRow
 * @property {string} id        its own, and the same from one drawing to the next
 * @property {string} item      the setting it is of, which its other rows have as well
 * @property {string} name      the block, by its whole name
 * @property {string} kind
 * @property {string} what      which of the block's settings, or '' for the one it is
 * @property {object} index     `{ list: name }`, empty for the block's own row
 * @property {'one'|'every'|'some'|'each'} role  the only value of a setting, the
 *   one every index takes, one that stands for several, or one combination's
 * @property {string} label     the index in words
 * @property {string} text      its own value, or '' where it has none
 * @property {string} takes     what applies meanwhile, or '' where nothing does
 * @property {boolean} equation  whether what is written there is an equation
 * @property {number|null} points  how many points, for a lookup table
 * @property {string} unit
 * @property {boolean} unitHere     whether the unit is written in this row
 * @property {object|null} pdf      its distribution, or the one that applies
 * @property {boolean} ownPdf       whether that is its own
 * @property {boolean} itemPdf      whether the parameter has one, for the indices without their own
 * @property {boolean} pdfHere      whether it can have one
 * @property {string} comment
 * @property {boolean} commentHere
 * @property {object|null} off      what keeps the index out of the run, as `ed.switchedOff` has it
 * @property {boolean} left         whether the block is left out of the run
 * @property {{of: number, set: number, open: boolean}|null} each  in the row of
 *   what every index takes: how many combinations there are, how many of them
 *   have a value of their own, and whether all of them have a row
 */
function rowAt(item, index, off = null) {
	const { block, dims, key, kind } = item;
	const named = Object.keys(index).length;
	const role = !dims.length ? 'one' : !named ? 'every' : named < dims.length ? 'some' : 'each';
	const itself = role === 'one' || role === 'every';
	const holder = itself ? block : item.entries.get(item.at(index));
	const mine = itself || own(holder, key);
	const written = mine && !item.table ? text(holder?.[key]) : '';
	const ownPdf = kind === 'parameter' && !!holder?.pdf;
	const row = {
		id: `${item.id}\n${itself ? '' : item.at(index)}`,
		item: item.id,
		name: item.name, kind, what: item.what, index, role,
		label: role === 'one' ? '' : role === 'every' ? EVERY : dims.map((d) => index[d] ?? everyOf(d)).join(BETWEEN),
		text: written,
		takes: itself || item.table ? '' : text(inherited(item, index, key)),
		equation: written !== '' && !isNumber(written),
		points: item.table ? (mine ? holder?.[key] : inherited(item, index, key))?.length ?? 0 : null,
		unit: item.unit(),
		unitHere: itself && item.first && OWN_UNIT.has(kind),
		pdf: kind === 'parameter' ? specOf(ownPdf ? holder.pdf : itself ? null : inherited(item, index, 'pdf')) : null,
		ownPdf,
		itemPdf: kind === 'parameter' && !!block.pdf,
		pdfHere: kind === 'parameter',
		comment: text(block.comment),
		commentHere: itself && item.first,
		off,
		left: item.left,
		each: null,
	};
	// What the row is written through, which is no part of what it says.
	Object.defineProperty(row, 'through', { value: item });
	return row;
}

/** A row's value, unit, distribution or comment as it is copied. */
export function inputCell(row, cell) {
	switch (cell) {
		case 'value': return row.points != null ? `${row.points} ${row.points === 1 ? 'point' : 'points'}` : row.text;
		case 'unit': return row.unit;
		// A list of a thousand draws is said, and the rest written so that it
		// can be read back.
		case 'pdf': return !row.ownPdf ? '' : row.pdf?.kind === 'pg' ? describePDF(row.pdf) : formatPDF(row.pdf);
		default: return row.commentHere ? row.comment.replace(/\s+/g, ' ') : '';
	}
}

/** The table as text cells, its heading first. */
export const inputCells = (rows) => [
	INPUT_HEAD,
	...[...rows].map((row) => [row.name, row.what, row.label, ...INPUT_CELLS.map((cell) => inputCell(row, cell))]),
];

// --- writing ------------------------------------------------------------------

/** What a row is called in a message: `Kd at I-129`. */
export function inputName(row) {
	const what = row.what ? `${row.name}, ${row.what.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}` : row.name;
	return row.role === 'one' || row.role === 'every' ? what : `${what} at ${row.label}`;
}

/** Puts a value at a row's index, or takes it away with `undefined`; the entry goes with the last thing in it. */
function put(row, key, value) {
	const { through, index } = row;
	const { block, entries } = through;
	if (row.role === 'one' || row.role === 'every') {
		if (value === undefined) delete block[key];
		else block[key] = value;
		return;
	}
	const at = through.at(index);
	let entry = entries.get(at);
	if (value === undefined) {
		if (!entry) return;
		delete entry[key];
		if (Object.keys(entry).some((k) => k !== 'index')) return;
		block.entries.splice(block.entries.indexOf(entry), 1);
		entries.delete(at);
		return;
	}
	if (!entry) {
		entry = { index: { ...index } };
		if (!Array.isArray(block.entries)) block.entries = [];
		block.entries.push(entry);
		entries.set(at, entry);
	}
	entry[key] = value;
}

/**
 * Writes one cell, as typed.
 *
 * An emptied value at an index takes the one that applies again; an emptied
 * value of the block itself is refused, since a number has to be there. A cell
 * whose text says what is there already is left alone, as is one typed with
 * nothing to say.
 *
 * @param {InputRow} row
 * @param {'value'|'unit'|'pdf'|'comment'} cell
 * @param {string|object|null} typed  text, or a distribution's specification
 * @param {(text: string) => number|null} read  how a number is read here
 * @returns {boolean} whether the model was changed
 * @throws {ed.EditError} with what is wrong with it
 */
export function setInput(row, cell, typed, read) {
	const { block, key, unit } = row.through;
	const said = typeof typed === 'string' ? typed.trim() : typed;
	const refuse = (why) => { throw new ed.EditError(why); };
	if (cell === 'unit' || cell === 'comment') {
		const now = cell === 'unit' ? unit() : text(block.comment);
		const flat = (s) => s.replace(/\s+/g, ' ');
		if (flat(said) === flat(now)) return false;
		if (cell === 'unit' ? !row.unitHere : !row.commentHere) {
			if (!said) return false;
			refuse(cell === 'comment' ? `The comment is about the whole of ${row.name} and stands in its first row`
				: OWN_UNIT.has(row.kind) ? `The unit is one for the whole of ${row.name} and stands in its first row`
					: `Its unit follows from the model${now ? `: ${now}` : ''}`);
		}
		block[cell] = typed.trim();
		return true;
	}
	if (cell === 'pdf') {
		if (!row.pdfHere) return said ? refuse('Only a parameter has a distribution') : false;
		if (typeof said === 'string') {
			if (said === inputCell(row, 'pdf')) return false;
			if (said) {
				const spec = parsePDF(said) ?? refuse(`“${said}” is not a distribution`);
				put(row, 'pdf', spec);
				return true;
			}
		}
		if (!said && !row.ownPdf) return false;
		put(row, 'pdf', said || undefined);
		return true;
	}
	if (saysTheSame('value', said, inputCell(row, 'value'), read)) return false;
	if (row.points != null) return said ? refuse(`The points of ${row.name} are edited in its settings`) : false;
	if (row.equation) refuse(`What stands there is an equation, ${row.text}, and is changed in the settings of ${row.name}`);
	if (!said) {
		if (row.role === 'one' || row.role === 'every') refuse('A number has to be there: 0 for none');
		put(row, key, undefined);
		return true;
	}
	const n = read(said) ?? refuse(`“${said}” is not a number`);
	// Everything but a parameter's value is an equation the model keeps as
	// text, and a number in it stays as it was typed: 1e12 is not 1000000000000.
	put(row, key, row.kind === 'parameter' ? n : isNumber(said) ? said : String(n));
	return true;
}

/** Whether a cell says what stood there: a number may be written another way, and still be that number. */
function saysTheSame(cell, said, was, read) {
	const flat = (s) => s.replace(/\s+/g, ' ').trim();
	if (flat(said) === flat(was)) return true;
	if (cell !== 'value') return false;
	const n = read(said);
	return n != null && n === read(was);
}

/**
 * Whether a cell says the number that stood there with fewer digits.
 *
 * A spreadsheet writes out what it shows, and it shows a number with an
 * exponent to two decimals whatever the cell holds: 4.468e9 comes back as
 * 4.47E+09 from a table in which nobody touched it. Fewer than three digits
 * are a number somebody has typed.
 */
function fewerDigits(said, was, read) {
	const now = read(was);
	const n = read(said);
	if (!n || now == null || n === now) return false;
	const digits = said.replace(/[eE].*$/, '').replace(/\D/g, '').replace(/^0+/, '').length;
	if (digits < 3) return false;
	const unit = 10 ** (Math.floor(Math.log10(Math.abs(n))) - digits + 1);
	return Math.abs(n - now) <= 0.5000001 * unit;
}

// --- many at once ---------------------------------------------------------------

/**
 * Cells out of the text a spreadsheet puts on the clipboard: a line for each
 * row, tabs between the cells, and quotation marks around one that has a line
 * break, a tab or a quotation mark in it. The line that ends the text is none.
 */
export function readCells(pasted) {
	const src = String(pasted ?? '').replace(/\r\n?/g, '\n').replace(/\n$/, '');
	const rows = [[]];
	let i = 0;
	for (;;) {
		let cell = '';
		if (src[i] === '"') {
			let j = i + 1;
			for (; j < src.length; j++) {
				if (src[j] !== '"') cell += src[j];
				else if (src[j + 1] === '"') { cell += '"'; j++; } else break;
			}
			// A quotation mark that begins a cell and never closes, or closes
			// with more behind it, was part of what the cell says.
			if (src[j] === '"' && (j + 1 >= src.length || '\t\n'.includes(src[j + 1]))) i = j + 1;
			else cell = null;
		} else cell = null;
		if (cell == null) {
			const end = src.slice(i).search(/[\t\n]/);
			cell = end < 0 ? src.slice(i) : src.slice(i, i + end);
			i += cell.length;
		}
		rows.at(-1).push(cell);
		if (i >= src.length) return rows;
		if (src[i] === '\n') rows.push([]);
		i += 1;
	}
}

/** Whether pasted cells are this table coming back: headed as it is copied. */
export function isWholeTable(cells) {
	const head = (cells[0] ?? []).map((c) => c.trim().toLowerCase());
	return head.includes('block') && INPUT_CELLS.some((_, n) => head.includes(INPUT_HEAD[n + 3].toLowerCase()));
}

/**
 * Many cells written at once.
 *
 * From a cell of the table, as `rows` has the rows from there on: the first
 * line goes in the first of them, its cells in the columns from `column` on.
 * Rows that are out of reach -- more lines than rows -- are counted.
 *
 * A blank cell clears a value of an index's own and leaves everything else
 * alone: numbers copied with the empty columns beside them would take away
 * every unit, distribution and comment. In the table coming back it was emptied
 * there, and is here. A cell that will not do is left as it was and said: the
 * rest are written.
 * One that says what stood there before any of them was written is no edit, so
 * a unit changed in the one row it stands in is not refused by all the others.
 *
 * @param {Iterable<InputRow>} rows
 * @param {'value'|'unit'|'pdf'|'comment'} column
 * @param {string[][]} cells
 * @param {{read: (text: string) => number|null, held?: (name: string) => string|null}} how
 *   how a number is read here, and why a block may not be written to, if it may not
 * @returns {{changed: number, emptied: number, refused: {row: InputRow, why: string}[], beyond: number}}
 *   `emptied` is how many of those changed hold nothing now
 */
export function fillInputs(rows, column, cells, how) {
	const out = { changed: 0, emptied: 0, refused: [], beyond: 0 };
	const from = INPUT_CELLS.indexOf(column);
	const next = rows[Symbol.iterator]();
	const placed = [];
	for (const [n, line] of cells.entries()) {
		const { value: row, done } = next.next();
		if (done) { out.beyond = cells.length - n; break; }
		line.forEach((typed, k) => {
			const cell = INPUT_CELLS[from + k];
			if (!cell || (cell !== 'value' && !typed.trim())) return;
			placed.push({ row, cell, typed, was: inputCell(row, cell) });
		});
	}
	return writeAll(out, placed, how);
}

/**
 * Many cells, those first that stand where their block has them: a unit filled down all the
 * rows of its block is then what the others say already, whichever of them comes first. What
 * is refused is said in the order of the cells all the same.
 */
function writeAll(out, placed, how) {
	const elsewhere = ({ row, cell }) => (cell === 'unit' && !row.unitHere) || (cell === 'comment' && !row.commentHere);
	const refused = [];
	for (const last of [false, true]) {
		placed.forEach((one, i) => {
			const why = elsewhere(one) === last && write(out, one, how);
			if (why) refused[i] = { row: one.row, why };
		});
	}
	refused.forEach((one) => out.refused.push(one));
	return out;
}

/**
 * One cell of many: a blank for a value that has to be there says nothing, nor does what stood there already.
 *
 * @returns {string|null} why it was refused, where it was
 */
function write(out, { row, cell, typed, was }, { read, held }) {
	const said = String(typed ?? '').trim();
	if (cell === 'value' && !said && (row.role === 'one' || row.role === 'every')) return null;
	if (saysTheSame(cell, said, was, read)) return null;
	if (cell === 'value' && out.rounded && fewerDigits(said, was, read)) { out.rounded.push(row); return null; }
	const why = held?.(row.name);
	if (why) return why;
	try {
		if (!setInput(row, cell, said, read)) return null;
	} catch (e) {
		if (!(e instanceof ed.EditError)) throw e;
		return e.message;
	}
	out.changed += 1;
	if (!said) out.emptied += 1;
	return null;
}

/**
 * The table coming back: every line finds its row by the names it was copied
 * with, in whatever order they now are and whatever columns are left.
 *
 * Names are told apart by their case, `k` and `K` being two blocks; a name that
 * has come back in other letters finds its row where there is one it can be.
 *
 * @param {object} project
 * @param {string[][]} cells
 * @param {{read: (text: string) => number|null, held?: (name: string) => string|null}} how  as in `fillInputs`
 * @returns {{changed: number, emptied: number, refused: {row: InputRow|null, why: string}[], beyond: number, rounded: InputRow[]}}
 *   `rounded` are the rows whose number came back with fewer digits and is left
 *   as it is: see `fewerDigits`
 */
export function placeInputs(project, cells, how) {
	const out = { changed: 0, emptied: 0, refused: [], beyond: 0, rounded: [] };
	const head = cells[0].map((c) => c.trim().toLowerCase());
	const column = (name) => head.indexOf(name.toLowerCase());
	const [block, what, index] = INPUT_HEAD.map(column);
	// The rows of the blocks that are named, and of no others: the whole of a
	// large model is far more than a paste is about.
	const named = new Set(cells.slice(1).map((line) => (line[block] ?? '').trim().toLowerCase()).filter(Boolean));
	const some = Object.fromEntries(INPUT_KINDS.map((kind) => [ed.PLURAL[kind],
		(project[ed.PLURAL[kind]] ?? []).filter((b) => named.has(qualifiedName(b).toLowerCase()))]));
	const where = (...names) => names.map((s) => s.trim()).join('\n');
	const rows = new Map();
	const inAnyCase = new Map();
	for (const row of inputList({ ...project, ...some }, { open: true }).rows()) {
		const key = where(row.name, row.what, row.label);
		rows.set(key, row);
		inAnyCase.set(key.toLowerCase(), inAnyCase.has(key.toLowerCase()) ? null : row);
	}
	const placed = [];
	for (const line of cells.slice(1)) {
		const at = (n) => (n < 0 ? '' : (line[n] ?? '').trim());
		if (!line.some((c) => c.trim())) continue;
		const key = where(at(block), at(what), at(index));
		const row = rows.get(key) ?? inAnyCase.get(key.toLowerCase());
		if (!row) {
			out.refused.push({ row: null, why: `There is no input called ${[at(block), at(what), at(index)].filter(Boolean).join(', ') || '(nothing)'}` });
			continue;
		}
		INPUT_CELLS.forEach((cell, n) => {
			const from = column(INPUT_HEAD[n + 3]);
			if (from >= 0) placed.push({ row, cell, typed: line[from], was: inputCell(row, cell) });
		});
	}
	return writeAll(out, placed, how);
}
