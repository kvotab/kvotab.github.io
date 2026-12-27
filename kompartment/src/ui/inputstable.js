/**
 * The Inputs tab: every number the model is given, in one table to read and to
 * type in.
 *
 * What the rows are, and what writing to one does, is ../domain/inputs.js.
 * This draws them and carries the keys and the clipboard: Enter and the arrows
 * go up and down a column as they do in a spreadsheet, cells pasted out of one
 * fill the column from where the caret is, and the table copied into one comes
 * back by the names in it, in whatever order it has got there.
 *
 * DRAWN OVER AND OVER, AND KEPT. Every edit draws the table again, and it is
 * typed in: a row that is still there keeps its elements, so the keyboard, the
 * caret and the scroll stay where they are, and only the cells that say
 * something else are touched. What is being typed is never drawn over.
 *
 * A PAGE AT A TIME. The rows come as they are drawn and a page of them is what
 * is drawn, with the way to more at its end; so the size of a model is not the
 * price of a keystroke. Copying takes all the rows there are.
 */

import { EditError, KIND_LABEL } from '../domain/edit.js';
import {
	INPUT_CELLS, INPUT_KINDS, fillInputs, inputCells, inputList, inputName, isWholeTable, placeInputs, readCells, setInput,
} from '../domain/inputs.js';
import { describePDF } from '../domain/pdf.js';
import { blockIcon } from './icons.js';
import { el } from './parts.js';
import { openPDFEditor } from './pdfeditor.js';
import { commaNote, readNumber } from './readnum.js';
import { toTSV } from './tableviews.js';

/** How many rows are drawn, and how many more each time more are asked for. */
export const PAGE = 300;
const MORE = 1000;

/** How many of the cells a paste could not fill are named. */
const NAMED = 6;

/** What is shown, in words, for the choice beside the filter. */
const VIEWS = {
	all: 'everything',
	set: 'only what is set',
	spread: 'with a distribution',
	unitless: 'without a unit',
	uncommented: 'without a comment',
};

const CELL = { value: 'Value', unit: 'Unit', pdf: 'Distribution', comment: 'Comment' };

/** What is asked for: kept from one drawing to the next, and gone with the model. */
const nothingAsked = () => ({ query: '', kinds: new Set(), show: 'all', open: new Set(), most: PAGE });

let view = nothingAsked();
/** The panel's own elements, made once. */
let parts = null;
/** What it was last drawn from. */
let now = null;
/** The box being typed in, which nothing is drawn over. */
let typing = null;
/** What the last paste did, until it is put away, there is another, or it is undone. */
let report = null;

/** Another model: what was asked of the last one is no question to this. */
export function forgetInputs() {
	view = nothingAsked();
	report = null;
	typing = null;
}

const counted = (n) => Number(n).toLocaleString('en-US').replace(/,/g, '\u202f');
const plural = (n, one, many = `${one}s`) => `${counted(n)} ${n === 1 ? one : many}`;

/**
 * Draws the table into the tab's panel.
 *
 * @param {HTMLElement} host
 * @param {object} project  the raw model
 * @param {object} hooks
 * @param {(label: string) => void} hooks.onChange    the model was edited, and what the step is called
 * @param {(e: any, tone: string) => void} hooks.onStatus
 * @param {(name: string) => void} hooks.onOpenSettings  a block's own window
 * @param {(text: string, what: string) => void} hooks.onCopy
 * @param {(name: string) => string|null} [hooks.held]  why a block may not be edited, if it may not
 * @param {() => HTMLElement} [hooks.info]
 */
export function renderInputs(host, project, hooks = {}) {
	// Undone, or another text of the model: what a paste did is over with it.
	if (now && now.project !== project) report = null;
	now = { project: project ?? {}, hooks, list: null };
	if (parts?.host !== host || !host.contains(parts.scroll)) parts = build(host);
	draw();
}

// --- the panel --------------------------------------------------------------------

function build(host) {
	const find = el('input', {
		type: 'search', className: 'search-input inp-find', spellcheck: false,
		placeholder: 'Filter by name, index, unit or comment', 'aria-label': 'Filter the inputs',
	});
	find.addEventListener('input', () => ask({ query: find.value }));
	find.addEventListener('keydown', (ev) => {
		if (ev.key === 'Escape' && find.value) { ev.stopPropagation(); find.value = ''; ask({ query: '' }); }
		// Down into the table, as out of a search box anywhere.
		if (ev.key === 'ArrowDown') { ev.preventDefault(); step(null, 'value', 1); }
	});

	const kinds = el('span', { className: 'search-kinds inp-kinds', role: 'group', 'aria-label': 'Kinds of block' });
	const chips = new Map(INPUT_KINDS.map((kind) => {
		const chip = el('button', { type: 'button', className: 'search-chip', 'aria-pressed': 'false' }, KIND_LABEL[kind]);
		chip.addEventListener('click', () => {
			// None pressed means all of them, as over the tree.
			const next = new Set(view.kinds);
			if (!next.delete(kind)) next.add(kind);
			ask({ kinds: next });
		});
		kinds.append(chip);
		return [kind, chip];
	}));

	const show = el('select', { 'aria-label': 'Which inputs to show' },
		Object.keys(VIEWS).map((v) => el('option', { value: v }, VIEWS[v])));
	show.addEventListener('change', () => ask({ show: show.value }));

	const every = el('button', { type: 'button', className: 'search-chip', 'aria-pressed': 'false' }, 'A row for every index');
	every.addEventListener('click', () => ask({ open: view.open === true ? new Set() : true }));

	const copy = el('button', { type: 'button', className: 'ghost' }, 'Copy');
	copy.addEventListener('click', () => {
		now.hooks.onCopy?.(toTSV(inputCells(now.list.rows())), 'the table');
	});

	const said = el('p', { className: 'hint inp-said', role: 'status' });
	const told = el('div', { className: 'draft-offer inp-report', role: 'status', hidden: true });

	const head = el('tr', {}, ['Block', 'Index', ...INPUT_CELLS.map((c) => CELL[c])]
		.map((name) => el('th', { scope: 'col', className: `inp-h-${name.toLowerCase()}` }, name)));
	const body = el('tbody');
	const table = el('table', { className: 'inp-table' }, el('thead', {}, head), body);
	const foot = el('div', { className: 'inp-foot' });
	const scroll = el('div', { className: 'inp-scroll' }, table, foot);

	table.addEventListener('input', (ev) => { if (cellOf(ev.target)) typing = ev.target; });
	table.addEventListener('change', (ev) => { if (cellOf(ev.target)) commit(ev.target); });
	table.addEventListener('focusout', (ev) => { if (ev.target === typing) commit(ev.target); });
	table.addEventListener('keydown', onKey);
	table.addEventListener('paste', onPaste);
	table.addEventListener('click', onPress);

	host.replaceChildren(
		el('div', { className: 'toolbar inp-bar' }, find, kinds, el('label', { className: 'inp-show' }, 'Show', show),
			el('span', { className: 'spacer' }), now.hooks.info?.() ?? null),
		el('div', { className: 'toolbar inp-how' }, said, el('span', { className: 'spacer' }), every, copy),
		told, scroll);
	return { host, find, chips, show, every, copy, said, told, table, body, foot, scroll, rows: new Map(), heads: new Map() };
}

/** Asks for something else: a new list begins at its first page and its top. */
function ask(change) {
	view = { ...view, ...change, most: PAGE };
	draw();
	if (!('open' in change)) parts.scroll.scrollTop = 0;
}

function draw() {
	let list = inputList(now.project, view);
	// A kind the model has no more of narrows the table no longer.
	if ([...view.kinds].some((kind) => !list.tally.kinds[kind])) {
		view.kinds = new Set([...view.kinds].filter((kind) => list.tally.kinds[kind]));
		list = inputList(now.project, view);
	}
	now.list = list;
	drawBar(list);
	drawReport();
	drawRows(list);
}

function drawBar({ tally, total, blocks, opens }) {
	const { find, chips, show, every, copy, said } = parts;
	if (find.value !== view.query) find.value = view.query;
	for (const [kind, chip] of chips) {
		const n = tally.kinds[kind] ?? 0;
		const on = view.kinds.has(kind);
		chip.hidden = !n;
		chip.classList.toggle('is-on', on);
		chip.setAttribute('aria-pressed', String(on));
	}
	// One kind is no choice.
	parts.chips.get(INPUT_KINDS[0]).parentElement.hidden = Object.keys(tally.kinds).length < 2;
	for (const option of show.options) {
		const n = tally[option.value];
		option.textContent = option.value === 'all' ? VIEWS.all : `${VIEWS[option.value]} (${counted(n)})`;
		option.disabled = !n && option.value !== view.show && option.value !== 'all';
	}
	show.value = view.show;
	const openAll = view.open === true || (opens.length > 0 && opens.every((id) => view.open.has(id)));
	every.hidden = !opens.length;
	every.classList.toggle('is-on', openAll);
	every.setAttribute('aria-pressed', String(openAll));
	copy.disabled = !total;

	const asked = view.query.trim() || view.kinds.size || view.show !== 'all';
	said.replaceChildren(...(!tally.all ? [] : asked
		? [`${plural(total, 'row')} of ${plural(blocks, 'block')} `, clearButton()]
		: [[`${plural(tally.set, 'value')} set in ${plural(blocks, 'block')}`,
			tally.spread && `${counted(tally.spread)} with a distribution`,
			tally.unitless && `${plural(tally.unitless, 'block')} without a unit`,
		].filter(Boolean).join(' · ')]));
}

function clearButton() {
	const b = el('button', { type: 'button', className: 'insp-link' }, 'Show everything');
	b.addEventListener('click', () => { ask({ query: '', kinds: new Set(), show: 'all' }); parts.find.focus(); });
	return b;
}

/** What the last paste did: how much was written, and each cell that was not, and why. */
function drawReport() {
	const { told } = parts;
	told.hidden = !report;
	if (!report) { told.replaceChildren(); return; }
	const { changed, emptied = 0, refused, beyond, rounded = [] } = report;
	const shut = el('button', { type: 'button', className: 'ghost icon', 'aria-label': 'Put this away' }, '\u00d7');
	shut.addEventListener('click', () => { report = null; drawReport(); });
	told.classList.toggle('is-warn', refused.length > 0 || beyond > 0 || rounded.length > 0);
	// A handful are named. More than that are a table that was only looked at.
	const which = rounded.length > NAMED ? '' : ` (${rounded.map(inputName).join('; ')})`;
	told.replaceChildren(el('div', { className: 'draft-what' },
		el('b', {}, changed > emptied ? `${plural(changed - emptied, 'cell')} filled in. ` : emptied ? '' : 'Nothing was changed. ',
			emptied ? `${plural(emptied, 'cell')} emptied. ` : ''),
		beyond ? `${plural(beyond, 'line')} had no row left to go in. ` : null,
		rounded.length ? `${plural(rounded.length, 'cell')} came back with fewer digits of the number that is here, as a spreadsheet `
			+ `shows it, and ${rounded.length === 1 ? 'is' : 'are'} left as ${rounded.length === 1 ? 'it was' : 'they were'}${which}. ` : null,
		refused.length ? `${plural(refused.length, 'cell')} left as ${refused.length === 1 ? 'it was' : 'they were'}:` : null,
		refused.length ? el('ul', {}, refused.slice(0, NAMED).map(({ row, why }) => el('li', {},
			row ? [el('b', {}, inputName(row)), ` \u2014 ${why}`] : why)),
		refused.length > NAMED ? el('li', {}, `and ${plural(refused.length - NAMED, 'more', 'more')}`) : null) : null), shut);
}

// --- the rows -----------------------------------------------------------------------

function drawRows(list) {
	const { body, foot, rows: had } = parts;
	const next = new Map();
	const nodes = [];
	let kind = null;
	let last = null;
	let n = 0;
	for (const row of list.rows()) {
		if (n === view.most) break;
		n += 1;
		if (row.kind !== kind) { kind = row.kind; nodes.push(headOf(kind, list.tally.kinds[kind])); last = null; }
		// Two blocks of one name, which a damaged file may have, are two rows.
		let id = row.id;
		while (next.has(id)) id += '\n';
		const rec = had.get(id) ?? newRow(id);
		// Under the first row of a setting its name is only a reminder.
		fill(rec, row, row.item === last);
		last = row.item;
		next.set(id, rec);
		nodes.push(rec.tr);
	}
	parts.rows = next;

	// The ones that go, then the rest into place: a row that has not moved is
	// not touched, and keeps the keyboard.
	const stay = new Set(nodes);
	for (const node of [...body.children]) if (!stay.has(node)) node.remove();
	nodes.forEach((node, i) => { if (body.children[i] !== node) body.insertBefore(node, body.children[i] ?? null); });

	foot.replaceChildren();
	const left = list.total - n;
	if (left > 0) {
		const more = el('button', { type: 'button' }, `Show ${left > MORE ? `${counted(MORE)} more of ${counted(left)}` : `the other ${counted(left)}`}`);
		more.addEventListener('click', () => { view.most += MORE; draw(); });
		foot.append(el('p', { className: 'hint' }, `${counted(n)} of ${counted(list.total)} rows. `, more));
	} else if (!list.tally.all) {
		foot.append(el('p', { className: 'hint' }, 'The model has no numbers to set yet. A parameter or a compartment added on the Build tab gets a row here.'));
	} else if (!list.total) {
		foot.append(el('p', { className: 'hint' }, 'Nothing fits that. ', clearButton()));
	}
}

/** The line a kind's rows stand under. */
function headOf(kind, n) {
	let head = parts.heads.get(kind);
	if (!head) {
		const count = el('span', { className: 'inp-count' });
		const tr = el('tr', { className: 'inp-kind' }, el('th', { colSpan: 6, scope: 'colgroup' }, KIND_LABEL[kind], count));
		head = { tr, count };
		parts.heads.set(kind, head);
	}
	head.count.textContent = counted(n);
	return head.tr;
}

function newRow(id) {
	const title = el('span', { className: 'inp-name' });
	const open = el('button', { type: 'button', className: 'inp-block' });
	const what = el('span', { className: 'inp-what' });
	const twisty = el('button', { type: 'button', className: 'inp-twisty' });
	const label = el('span', { className: 'inp-label' });
	const state = el('span', { className: 'inp-state' });
	const cells = Object.fromEntries(INPUT_CELLS.map((c) => [c, { td: el('td', { className: `inp-${c}` }), as: null, node: null }]));
	const tr = el('tr', { className: 'inp-row' },
		el('th', { scope: 'row' }, open, what),
		el('td', { className: 'inp-index' }, twisty, label, state),
		INPUT_CELLS.map((c) => cells[c].td));
	return { id, tr, open, title, what, twisty, label, state, cells, kind: null, row: null };
}

function fill(rec, row, again) {
	const { tr, open, title, what, twisty, label, state } = rec;
	rec.row = row;
	if (rec.kind !== row.kind) { rec.kind = row.kind; open.replaceChildren(blockIcon(row.kind), title); }
	say(title, row.name);
	name(open, `Settings of ${row.name}`);
	say(what, row.what);
	tr.classList.toggle('is-again', again);
	tr.classList.toggle('has-what', !!row.what);
	tr.classList.toggle('has-spread', !!row.pdf);
	tr.classList.toggle('is-every', row.role === 'every');
	const out = row.off || row.left;
	tr.classList.toggle('is-out', !!out);
	// With a value at every index there is no more to open.
	const shut = !row.each || (row.each.set === row.each.of && !row.each.open);
	if (twisty.hidden !== shut) twisty.hidden = shut;
	if (row.each) {
		say(twisty, row.each.open ? '\u25be' : '\u25b8');
		twisty.setAttribute('aria-expanded', String(row.each.open));
		name(twisty, `A row for each of the ${counted(row.each.of)} indices of ${inputName(row)}`);
	}
	say(label, row.label);
	say(state, row.left ? 'left out of the run' : row.off ? 'switched off'
		: row.each ? `${counted(row.each.set)} of ${counted(row.each.of)} set` : '');
	state.toggleAttribute('data-off', !!out);
	const held = now.hooks.held?.(row.name) ?? null;
	const of = inputName(row);

	if (row.points != null) go(rec, 'value', plural(row.points, 'point'), `${plural(row.points, 'point')} of ${of}, edited in its settings`);
	else if (row.equation) go(rec, 'value', row.text, `${of} is the equation ${row.text}, edited in its settings`, true);
	else {
		box(rec, 'value', row.text, `Value of ${of}`, {
			// What applies while nothing is typed, greyed as in the settings.
			placeholder: row.takes || (row.role === 'every' ? 'none' : ''), held, mono: true,
		});
	}
	if (row.unitHere) box(rec, 'unit', row.unit, `Unit of ${row.name}`, { placeholder: 'no unit', held });
	else words(rec, 'unit', row.unit);
	if (row.pdfHere) {
		const text = row.pdf ? describePDF(row.pdf) : 'none';
		go(rec, 'pdf', text, `Distribution of ${of}: ${text}`);
		rec.cells.pdf.td.classList.toggle('is-own', row.ownPdf);
	} else words(rec, 'pdf', '');
	// What says nothing takes no room where there is little: on a phone.
	rec.cells.pdf.td.classList.toggle('is-bare', !row.pdf);
	rec.cells.comment.td.classList.toggle('is-bare', !row.commentHere || !row.comment);
	// A comment of several lines is read and written where there is room for
	// them: a box of one line would lose how it is laid out.
	if (row.commentHere && /\n/.test(row.comment)) go(rec, 'comment', row.comment.replace(/\s+/g, ' '), `Comment on ${row.name}, edited in its settings`);
	else if (row.commentHere) box(rec, 'comment', row.comment, `Comment on ${row.name}`, { placeholder: '', held });
	else words(rec, 'comment', '');
}

/** Text put in an element only where it says something else, and the same of its name. */
function say(node, text) { if (node.textContent !== text) node.textContent = text; }
function name(node, label) { if (node.getAttribute('aria-label') !== label) node.setAttribute('aria-label', label); }

/** A cell's element of one sort, the one in it kept while it is of that sort. */
function sort(rec, cell, as, make) {
	const c = rec.cells[cell];
	if (c.as === as) return c.node;
	c.as = as;
	c.node = make();
	c.node.dataset.cell = cell;
	c.td.replaceChildren(c.node);
	return c.node;
}

function box(rec, cell, text, label, { placeholder = '', held = null, mono = false } = {}) {
	const input = sort(rec, cell, 'box', () => el('input', { type: 'text', spellcheck: cell === 'comment', className: mono ? 'mono' : '' }));
	if (input !== typing && input.value !== text) input.value = text;
	if (input.placeholder !== placeholder) input.placeholder = placeholder;
	name(input, label);
	if (input.readOnly !== !!held) input.readOnly = !!held;
}

/** A cell that is changed somewhere else, and is the way there. */
function go(rec, cell, text, label, mono = false) {
	const b = sort(rec, cell, 'go', () => el('button', { type: 'button', className: 'inp-go' }));
	b.classList.toggle('mono', mono);
	say(b, text);
	name(b, label);
}

const words = (rec, cell, text) => say(sort(rec, cell, 'said', () => el('span', { className: 'inp-words' })), text);

// --- typing ------------------------------------------------------------------------

/** The row and the column of an element in the table, where it is one that is typed in or pressed. */
function cellOf(node) {
	const cell = node?.dataset?.cell;
	const tr = cell && node.closest('tr');
	if (!tr) return null;
	for (const rec of parts.rows.values()) if (rec.tr === tr) return { rec, cell };
	return null;
}

/** What a box says while nothing is being typed in it. */
const written = (rec, cell) => (cell === 'value' ? rec.row.text : cell === 'unit' ? rec.row.unit : rec.row.comment);

/**
 * Writes what a box says to the model. A text that will not do is put back as
 * it was and said, as in the settings.
 *
 * @returns {boolean} whether it was taken, or there was nothing to take
 */
function commit(input) {
	const at = cellOf(input);
	if (typing === input) typing = null;
	if (!at) return true;
	const { rec, cell } = at;
	const typed = input.value;
	if (typed === written(rec, cell)) return true;
	try {
		if (!setInput(rec.row, cell, typed, readNumber)) { input.value = written(rec, cell); return true; }
	} catch (e) {
		input.value = written(rec, cell);
		if (!(e instanceof EditError)) throw e;
		now.hooks.onStatus?.(`${inputName(rec.row)}: ${e.message}`, 'warn');
		return false;
	}
	now.hooks.onChange?.(cell === 'value' ? `Set ${inputName(rec.row)}` : `Change the ${cell} of ${rec.row.name}`);
	const note = cell === 'value' && commaNote(typed);
	if (note) now.hooks.onStatus?.(note, 'info');
	return true;
}

/**
 * The caret in the next box of a column, up or down, with what is in it marked:
 * over the rows without one, and into the next page. From no row it is from
 * beyond the first of them, or the last.
 *
 * @returns {boolean} whether there was one to go to
 */
function step(from, cell, by) {
	const boxIn = (rec) => (rec.cells[cell].as === 'box' ? rec.cells[cell].node : null);
	for (;;) {
		const rows = [...parts.rows.values()];
		let i = from ? rows.findIndex((rec) => rec.id === from) : by > 0 ? -1 : rows.length;
		if (from && i < 0) return false;
		do i += by; while (rows[i] && !boxIn(rows[i]));
		if (rows[i]) {
			const input = boxIn(rows[i]);
			// Just into view: left to itself the browser puts a box that was
			// out of it in the middle, and the page jumps every few rows.
			input.focus({ preventScroll: true });
			input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
			input.select();
			return true;
		}
		if (by < 0 || rows.length >= now.list.total) return false;
		view.most += MORE;
		draw();
	}
}

function onKey(ev) {
	const at = cellOf(ev.target);
	if (!at || ev.target.tagName !== 'INPUT' || ev.isComposing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
	if (ev.key === 'Escape') {
		if (ev.target.value === written(at.rec, at.cell)) return;
		ev.preventDefault();
		ev.stopPropagation();
		typing = null;
		ev.target.value = written(at.rec, at.cell);
		ev.target.select();
		return;
	}
	const by = { Enter: ev.shiftKey ? -1 : 1, ArrowDown: 1, ArrowUp: -1 }[ev.key];
	if (!by || (ev.shiftKey && ev.key !== 'Enter')) return;
	ev.preventDefault();
	// Where it goes is found before the text is taken: a value emptied in a
	// list of what is set takes its row with it.
	const rows = [...parts.rows.values()];
	const beside = (n) => rows[rows.indexOf(at.rec) + n]?.id ?? null;
	const [behind, ahead] = [beside(-by), beside(by)];
	if (!commit(ev.target)) { ev.target.select(); return; }
	if (parts.rows.has(at.rec.id)) { step(at.rec.id, at.cell, by); return; }
	// Gone with what was typed: the row that took its place, else the one
	// nearest it, else what the list is narrowed by.
	if (!step(behind, at.cell, by) && !step(ahead, at.cell, -by)) parts.find.focus();
}

function onPress(ev) {
	const tr = ev.target.closest?.('tr.inp-row');
	const rec = tr && [...parts.rows.values()].find((r) => r.tr === tr);
	if (!rec) return;
	const button = ev.target.closest('button');
	if (!button) {
		// A press beside a box is meant for it.
		const td = ev.target.closest('td');
		if (td && td !== ev.target.closest('.inp-index')) td.querySelector('input')?.focus();
		return;
	}
	if (button === rec.twisty) {
		const id = rec.row.item;
		const open = new Set(view.open === true ? now.list.opens : view.open);
		if (!open.delete(id)) open.add(id);
		view.open = open;
		draw();
		return;
	}
	if (button.dataset.cell === 'pdf') { spread(rec); return; }
	now.hooks.onOpenSettings?.(rec.row.name);
}

/** The window a distribution is chosen in, as from the parameter's own settings. */
function spread({ id, row }) {
	const why = now.hooks.held?.(row.name);
	if (why) { now.hooks.onStatus?.(`${row.name}: ${why}`, 'warn'); return; }
	const value = readNumber(row.text || row.takes);
	openPDFEditor({
		spec: row.pdf,
		under: row.role === 'one' || row.role === 'every' || !row.itemPdf ? null : { own: row.ownPdf },
		title: row.label && row.role !== 'every' ? `${row.name} [${row.label}]` : row.name,
		unit: row.unit,
		value,
		// As a data file names the list: see ../domain/datalinks.js.
		where: row.role === 'each' ? `${row.name} [${Object.values(row.index).join(', ')}]` : row.name,
		onSave: (next) => {
			// The row as it is by then: the page has been drawn again meanwhile.
			const at = parts.rows.get(id)?.row ?? row;
			if (setInput(at, 'pdf', next, readNumber)) now.hooks.onChange?.(`Change the distribution of ${inputName(at)}`);
		},
	});
}

// --- the clipboard --------------------------------------------------------------------

/**
 * Cells out of a spreadsheet: the table coming back by the names in it, or
 * whatever they are from where the caret is and down. One cell is text like
 * any other, and goes in the box as text does.
 */
function onPaste(ev) {
	const cells = readCells(ev.clipboardData?.getData('text/plain') ?? '');
	if (cells.length < 2 && cells[0].length < 2) return;
	const at = cellOf(ev.target);
	if (!at || ev.target.tagName !== 'INPUT') return;
	ev.preventDefault();
	typing = null;
	const how = { read: readNumber, held: now.hooks.held };
	const whole = isWholeTable(cells);
	const done = whole ? placeInputs(now.project, cells, how) : fillInputs(onwards(at.rec.row.id), at.cell, cells, how);
	report = done;
	if (done.changed) now.hooks.onChange?.(`Fill in ${plural(done.changed, 'input')}`);
	else draw();
	const input = parts.rows.get(at.rec.id)?.cells[at.cell].node;
	if (input?.tagName === 'INPUT') input.value = written(parts.rows.get(at.rec.id), at.cell);
}

/** The rows from one on, those not drawn yet among them. */
function* onwards(id) {
	let on = false;
	for (const row of now.list.rows()) {
		on ||= row.id === id;
		if (on) yield row;
	}
}
