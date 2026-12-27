/**
 * Where the keyboard is, when what has it is drawn again, read, or gone with
 * its own press (../src/ui/keyboard.js and `landAnswers` in ../src/ui/presses.js);
 * a drag that is to select nothing (`landDrags`); and a text two have changed,
 * made one (`merge` in ../src/ui/undo.js), which is what becomes of an edit on
 * the JSON tab when the model is changed elsewhere.
 *
 *   node test/run.js "^the keyboard"      the part the suite runs
 *
 * With real keys, and on the page itself:
 * resources/tests/site/test-chrome-kompartment-keyboard.py.
 */

import { readFileSync } from 'node:fs';
import {
	enterTakes, focusKey, isStop, keepKeyboard, keyboardBack, lendKeyboard, nobodyHasIt, partOf, pointerMoved, refocus, takeTyped, watchHands,
} from '../src/ui/keyboard.js';
import { foldedOut, isRunKey } from '../src/ui/parts.js';
import { landAnswers, landDrags } from '../src/ui/presses.js';
import { apply, diff, merge } from '../src/ui/undo.js';

/** [name, fn] for the suite. None of them may wait: each has a page of its own for as long as it runs. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`the keyboard: ${name}`, () => onPage(fn)]);

const json = (v) => JSON.stringify(v);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const same = (a, b, what) => assert(json(a) === json(b), `${what ?? 'not the same'}: ${json(a)}, not ${json(b)}`);

// --- a page of what the keyboard can be on ----------------------------------------

/** Where a list of selectors is parted, not at a comma inside brackets. */
const parted = (list) => list.split(/,\s*(?![^()]*\))/).map((s) => s.trim());

/** Whether an element is what one selector says: a tag, #id, .class, [attr], [attr="value"], :not(...) and :focus-visible. */
function is(node, selector) {
	let rest = selector;
	const eat = (re) => { const m = re.exec(rest); if (m) rest = rest.slice(m[0].length); return m; };
	const tag = eat(/^[a-z]+/i);
	if (tag && node.tagName !== tag[0].toUpperCase()) return false;
	while (rest) {
		const m = eat(/^#([\w-]+)/) ?? eat(/^\.([\w-]+)/) ?? eat(/^\[([\w-]+)(?:="([^"]*)")?\]/) ?? eat(/^:not\(([^()]*)\)/) ?? eat(/^:focus-visible/);
		if (!m) throw new Error(`the stand-in page reads no ${rest}`);
		const ok = m[0][0] === '#' ? node.id === m[1]
			: m[0][0] === '.' ? (node.attrs.class ?? '').split(' ').includes(m[1])
				: m[0][0] === '[' ? node.hasAttribute(m[1]) && (m[2] === undefined || node.getAttribute(m[1]) === m[2])
					: m[1] === undefined ? document.byKeys
						: !parted(m[1]).some((s) => is(node, s));
		if (!ok) return false;
	}
	return true;
}

class Thing {
	constructor(tag, attrs = {}, ...kids) {
		const { value = '', disabled = false, hidden = false, tabIndex, onChange = null, ...rest } = attrs;
		Object.assign(this, { tagName: tag.toUpperCase(), attrs: rest, kids: [], parent: null, value, disabled, hidden, onChange, made: [] });
		this.tabIndex = tabIndex ?? (rest.tabindex !== undefined ? Number(rest.tabindex)
			: /^(input|select|textarea|button|summary)$/.test(tag) || (tag === 'a' && 'href' in rest) ? 0 : -1);
		if (/^(input|textarea)$/.test(tag)) this.selectionStart = this.selectionEnd = 0;
		this.append(...kids);
	}

	get id() { return this.attrs.id ?? ''; }

	get type() { return this.attrs.type ?? (this.tagName === 'INPUT' ? 'text' : this.tagName.toLowerCase()); }

	get textContent() { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }

	get isConnected() { return this === document.documentElement || !!this.parent?.isConnected; }

	append(...kids) { for (const k of kids) { if (k instanceof Thing) k.parent = this; this.kids.push(k); } }

	replaceChildren(...kids) {
		const had = document.activeElement;
		for (const k of this.kids) if (k instanceof Thing) k.parent = null;
		this.kids = [];
		this.append(...kids);
		// What had the keyboard is gone, and a browser gives it to nothing then.
		if (had && !had.isConnected) document.activeElement = document.body;
	}

	* walk() { for (const k of this.kids) if (k instanceof Thing) { yield k; yield* k.walk(); } }

	matches(list) { return parted(list).some((s) => is(this, s)); }

	closest(list) { return this.matches(list) ? this : this.parent?.closest(list) ?? null; }

	contains(n) { for (let k = n; k; k = k.parent) if (k === this) return true; return false; }

	querySelectorAll(list) { return [...this.walk()].filter((n) => n.matches(list)); }

	querySelector(list) { return this.querySelectorAll(list)[0] ?? null; }

	hasAttribute(k) { return k in this.attrs; }

	getAttribute(k) { return this.attrs[k] ?? null; }

	checkVisibility() { for (let k = this; k; k = k.parent) if (k.hidden) return false; return this.isConnected; }

	setSelectionRange(from, to) { this.selectionStart = from; this.selectionEnd = to; }

	select() { this.marked = true; }

	focus() {
		if (this.disabled || !this.checkVisibility() || (this.tabIndex < 0 && !this.hasAttribute('tabindex'))) return;
		if (document.activeElement !== this) document.activeElement?.blur?.();
		document.activeElement = this;
	}

	/** Left, and read: what is typed is told of, as a browser tells it. */
	blur() {
		if (document.activeElement !== this) return;
		document.activeElement = document.body;
		if (this.typed !== undefined) { delete this.typed; this.onChange?.(this); }
	}

	/** Typed into, by somebody. */
	write(text) { this.value = text; this.typed = true; this.setSelectionRange(text.length, text.length); }
}
const el = (tag, attrs, ...kids) => new Thing(tag, attrs, ...kids);

/**
 * Runs something with a page of these for `document`, what is asked for later
 * done when it is told to be (`soon`), and gives it the page.
 */
function onPage(run) {
	const heard = {};
	const later = [];
	const doc = {
		byKeys: true,
		activeElement: null,
		defaultView: { getComputedStyle: (n) => ({ userSelect: n.attrs.select ?? 'text' }) },
		addEventListener: (type, fn) => { (heard[type] ??= []).push(fn); },
		/** Tells the page of something, and says whether that was refused. */
		tell(type, ev = {}) {
			const event = { type, refused: false, preventDefault() { this.refused = true; }, ...ev };
			for (const fn of heard[type] ?? []) fn(event);
			return event.refused;
		},
		/** What waits is done. */
		soon() { while (later.length) later.shift()(); },
		querySelector: (s) => doc.documentElement.querySelector(s),
	};
	const mine = { document: doc, Element: Thing, queueMicrotask: (fn) => later.push(fn), setTimeout: (fn) => later.push(fn) };
	const kept = Object.keys(mine).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
	for (const [k, value] of Object.entries(mine)) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
	try {
		doc.body = el('body');
		doc.documentElement = el('html', {}, doc.body);
		doc.activeElement = doc.body;
		run(doc);
	} finally {
		for (const [k, was] of kept) {
			if (was) Object.defineProperty(globalThis, k, was);
			else delete globalThis[k];
		}
	}
}

/** What has the keyboard, in words. */
const on = () => { const a = document.activeElement; return a === document.body ? 'nothing' : a.id || a.getAttribute('aria-label') || a.textContent || a.tagName; };

// --- drawn again ------------------------------------------------------------------

test('what is drawn again is found by its id, its name, its name in the form and what it says, the surest first', (page) => {
	const host = el('div');
	page.body.append(host);
	const draw = (...kids) => host.replaceChildren(...kids);
	const through = (before, k, after) => {
		draw(...before());
		host.kids[k].focus();
		const key = focusKey(host, document.activeElement);
		draw(...after());
		assert(nobodyHasIt(), 'the stand-in page keeps what is gone');
		const given = refocus(host, key);
		return [given, on(), host.kids.indexOf(document.activeElement)];
	};
	// By the id it was given, wherever it has gone to and whatever it says now.
	same(through(() => [el('button', { id: 'copy' }, 'Copy'), el('button', {}, 'Run')], 0,
		() => [el('button', {}, 'Run'), el('button', {}, 'Copy'), el('button', { id: 'copy' }, 'Copied')]), [true, 'copy', 2], 'by its id');
	// Not by one made to tie a label to it, which is another each time and may be somebody else's now.
	same(through(() => [el('input', { id: 'field-1', 'aria-label': 'Unit' }), el('input', { id: 'field-2', 'aria-label': 'Value' })], 1,
		() => [el('input', { id: 'field-2', 'aria-label': 'Unit' }), el('input', { id: 'field-3', 'aria-label': 'Value' })]), [true, 'field-3', 1], 'by its name');
	// Which of those that are called the same.
	const rows = (n) => () => Array.from({ length: n }, () => el('input', { 'aria-label': 'Value' }));
	same(through(rows(4), 2, rows(4))[2], 2, 'the third of four');
	for (const byKeys of [true, false]) {
		page.byKeys = byKeys;
		same(through(rows(4), 3, rows(3))[2], 2, `the last of four, of which one is gone, ${byKeys ? 'by keys' : 'with a mouse'}`);
	}
	page.byKeys = true;
	// By its name in the form, and a button by what it says.
	same(through(() => [el('input', { type: 'radio', name: 'a' }), el('input', { type: 'radio', name: 'b' })], 1,
		() => [el('input', { type: 'radio', name: 'b' }), el('input', { type: 'radio', name: 'a' })])[2], 0, 'by its name in the form');
	same(through(() => [el('button', {}, 'I-129'), el('button', {}, 'Tc-99')], 1,
		() => [el('button', {}, 'Total'), el('button', {}, 'Tc-99'), el('button', {}, 'I-129')]).slice(1), ['Tc-99', 1], 'by what it says');
	// The caret where it was.
	draw(el('input', { 'aria-label': 'Name', value: 'Soil' }));
	host.kids[0].focus();
	host.kids[0].setSelectionRange(1, 3);
	const key = focusKey(host, document.activeElement);
	draw(el('input', { 'aria-label': 'Name', value: 'Soil' }));
	refocus(host, key);
	same([host.kids[0].selectionStart, host.kids[0].selectionEnd], [1, 3], 'the caret');
	// And nothing where the keyboard is not in there.
	const beside = el('button', {}, 'Beside');
	page.body.append(beside);
	beside.focus();
	same([focusKey(host, document.activeElement), focusKey(host, host), focusKey(host, null)], [null, null, null], 'not in there');
});

test('where it is gone the nearest has it, what comes after first, for somebody who is there by keys and nobody else', (page) => {
	const host = el('div');
	page.body.append(host);
	const row = (name) => el('button', { 'aria-label': `Remove ${name}` }, '×');
	const taken = (names, gone, more = () => []) => {
		host.replaceChildren(...names.map(row));
		host.kids[names.indexOf(gone)].focus();
		const key = focusKey(host, document.activeElement);
		// Called by what it says as well, and the × of the row after is not this one: its name says so.
		host.replaceChildren(...names.filter((n) => n !== gone).map(row), ...more());
		return [refocus(host, key), on()];
	};
	page.byKeys = true;
	same(taken(['a', 'b', 'c'], 'b')[0], true, 'something has it');
	page.byKeys = false;
	// By a mouse: found where it is the same, and otherwise left alone.
	host.replaceChildren(el('button', {}, 'Undo'), el('button', {}, 'Redo'));
	host.kids[0].focus();
	const key = focusKey(host, document.activeElement);
	host.replaceChildren(el('button', {}, 'Redo'));
	same([refocus(host, key), on()], [false, 'nothing'], 'pressed with a mouse');
	page.byKeys = true;
	host.replaceChildren(el('button', {}, 'Undo'), el('button', {}, 'Redo'), el('button', {}, 'New'));
	host.kids[1].focus();
	const next = focusKey(host, document.activeElement);
	host.replaceChildren(el('button', {}, 'Undo'), el('button', {}, 'New'));
	same([refocus(host, next), on()], [true, 'New'], 'what came after it');
	// One that cannot have it is passed.
	host.replaceChildren(el('button', {}, 'Undo'), el('button', {}, 'Redo'), el('button', {}, 'New'));
	host.kids[1].focus();
	const past = focusKey(host, document.activeElement);
	host.replaceChildren(el('button', {}, 'Undo'), el('button', { disabled: true }, 'New'), el('button', { hidden: true }, 'Save'));
	same([refocus(host, past), on()], [true, 'Undo'], 'what cannot have it');
	host.replaceChildren(el('button', {}, 'Undo'), el('button', { disabled: true }, 'New'), el('button', {}, 'Save'));
	same([refocus(host, past), on()], [true, 'Save'], 'as near on both sides');
	host.replaceChildren(el('span', {}, 'Nothing'));
	same([refocus(host, past), on()], [false, 'nothing'], 'nothing left in there');
	// Where it is said what is to have it instead, that has it before the nearest, by a mouse as well, while it is there.
	const beside = el('section', { 'aria-label': 'Diagram', tabindex: '0' });
	page.body.append(beside);
	const left = (key, instead) => { host.replaceChildren(el('button', {}, 'Undo'), el('button', {}, 'New')); document.activeElement?.blur?.(); return [refocus(host, key, instead), on()]; };
	same([left(next, beside), left({ ...next, byKeys: false }, beside)], [[true, 'Diagram'], [true, 'Diagram']], 'what is to have it instead');
	same(left(key, beside), [true, 'Undo'], 'it is there under its name');
	same([left(next, el('section', { tabindex: '0' })), left({ ...next, byKeys: false }, el('section', { tabindex: '0' }))], [[true, 'New'], [false, 'nothing']], 'what is to have it instead is gone as well');
	same([el('a', {}), el('a', { href: '#' }), el('button', { disabled: true }), el('input', { tabIndex: -1 })]
		.map((n) => { host.replaceChildren(n); return isStop(n); }), [false, true, false, false], 'what Tab stops at');
});

test('a part of the page that is drawn again gives it back when all of it is drawn, and not over what has it by then', (page) => {
	const tab = el('button', { class: 'tab', 'aria-selected': 'true' }, 'Chart');
	const host = el('div');
	const contents = el('div', { class: 'modal-body', tabindex: '-1' });
	const dialog = el('dialog', {}, contents);
	page.body.append(tab, host, dialog);
	const bar = (...names) => host.replaceChildren(...names.map((n) => el('button', {}, n)));
	bar('Layout', 'Copy');
	host.kids[1].focus();
	// Drawn twice by one press: given back once, to what is there at the end.
	keepKeyboard(host);
	bar('Working…');
	keepKeyboard(host);
	bar('Layout', 'Copy');
	assert(nobodyHasIt(), 'given back before all of it is drawn');
	page.soon();
	same(on(), 'Copy', 'drawn twice');
	// Something else has been given it meanwhile, as a window that opens is.
	keepKeyboard(host);
	bar('Layout', 'Copy');
	const box = el('input', { 'aria-label': 'Name' });
	contents.append(box);
	box.focus();
	page.soon();
	same(on(), 'Name', 'taken from a window that opened');
	// Asked for in the same turn: there at once, and not given a second time.
	host.kids[1].focus();
	keepKeyboard(host);
	bar('Layout', 'Copy');
	keyboardBack();
	assert(document.activeElement === host.kids[1], `asked for in the same turn: ${on()}`);
	host.kids[1].blur();
	page.soon();
	same(on(), 'nothing', 'given a second time');
	box.focus();
	// Not there: nothing is kept, and nothing given.
	keepKeyboard(host);
	keepKeyboard(null);
	page.soon();
	same(on(), 'Name', 'the keyboard was elsewhere');
	// Nothing left in it: the tab in front, and in a window its contents, which hear Escape.
	host.kids[0].focus();
	keepKeyboard(host);
	bar();
	page.soon();
	same(on(), 'Chart', 'nothing is left of the part');
	box.focus();
	keepKeyboard(contents);
	contents.replaceChildren();
	page.soon();
	assert(document.activeElement === contents, `nothing is left in the window: ${on()}`);
	// Of somebody with a mouse nothing is asked: the next Enter would be the tab's.
	page.byKeys = false;
	bar('Copy');
	host.kids[0].focus();
	keepKeyboard(host);
	bar();
	page.soon();
	same(on(), 'nothing', 'a mouse');
	same([partOf(tab), partOf(contents), partOf(null)].map((n) => n.tagName), ['BODY', 'DIALOG', 'BODY'], 'the part of the page');
});

test('what opens in front of the page borrows it, and what had it has it again when that has gone', (page) => {
	const tree = el('section', { id: 'sidebar' });
	const canvas = el('svg', { tabindex: '0', 'aria-label': 'Diagram' });
	const menu = el('button', {}, 'A menu');
	page.body.append(tree, canvas, menu);
	const rows = (host, ...names) => host.replaceChildren(...names.map((n) => el('g', { tabindex: '0', 'aria-label': n })));
	/** Lent, what is asked for done meanwhile, and given back. */
	const lent = (meanwhile = () => {}) => { const back = lendKeyboard(); menu.focus(); meanwhile(); back(); return on(); };
	rows(tree, 'Lake', 'Rock');
	tree.kids[1].focus();
	same(lent(), 'Rock', 'nothing is drawn again');
	same(lent(() => rows(tree, 'Clay', 'Lake', 'Rock')), 'Rock', 'drawn again meanwhile');
	same(lent(() => rows(tree, 'Clay', 'Lake')), 'Lake', 'taken away meanwhile');
	// Drawn again by the press that opens it, which has not come to an end.
	keepKeyboard(tree);
	rows(tree, 'Clay', 'Lake', 'Rock');
	same(lent(), 'Lake', 'drawn again in the same turn');
	page.soon();
	// Of the diagram's blocks the nearest does not have it, but the diagram.
	rows(canvas, 'Sea', 'Shore');
	canvas.kids[0].focus();
	same(lent(() => rows(canvas, 'Sea', 'Shore')), 'Sea', 'a block of the diagram');
	same(lent(() => rows(canvas, 'Shore')), 'Diagram', 'a block taken away');
	document.activeElement.blur();
	same(lent(() => menu.blur()), 'nothing', 'nothing had it');
	const source = (name) => readFileSync(new URL(`../src/ui/${name}.js`, import.meta.url), 'utf8');
	assert(/const giveBack = lendKeyboard\(\);/.test(source('modal')) && /if \(nobodyHasIt\(\)\) giveBack\(\);/.test(source('modal')), 'a window does not give it back');
	assert(/giveBack: lendKeyboard\(\),/.test(source('menu')) && /if \(inMenu\) giveBack\(/.test(source('menu')), 'a menu does not give it back');
});

test('a button that a press gives no keyboard, as in Safari, has it back from a window that was used with keys', (page) => {
	const [opener, other, close] = ['Analyse', 'Undo', 'Close'].map((name) => el('button', {}, name));
	page.body.append(opener, other, close);
	watchHands(document);
	const press = (n) => { document.tell('pointerdown', { target: n }); document.tell('pointerup', { target: n }); };
	const key = () => document.tell('keydown', { key: 'Enter' });
	/** A window opened by a press, used, and closed. */
	const lent = (used) => { document.activeElement.blur?.(); const back = lendKeyboard(); close.focus(); used(); close.blur(); back(); return on(); };
	press(opener);
	same(lent(key), 'Analyse', 'closed with a key');
	press(opener);
	same(lent(() => press(close)), 'nothing', 'closed with the mouse');
	// A menu goes as one of its items is pressed, and a window opens.
	press(opener);
	const item = el('button', {}, 'Peaks and totals');
	page.body.append(item);
	const menu = lendKeyboard();
	press(item);
	item.parent.kids.pop();
	item.parent = null;
	menu();
	same(on(), 'nothing', 'the menu has gone');
	same(lent(key), 'Analyse', 'the window opened from it');
	// Where something has the keyboard, it is that which lends it.
	other.focus();
	press(opener);
	const back = lendKeyboard();
	close.focus();
	key();
	close.blur();
	back();
	same(on(), 'Undo', 'what had it');
	// A key since then is not of that press, and a place that is no control lends nothing.
	press(opener);
	key();
	same(lent(key), 'nothing', 'a window opened with a key');
	press(page.body);
	same(lent(key), 'nothing', 'a press beside everything');
	// What the pointer is over is the picture in the button.
	const glass = el('svg');
	opener.append(glass);
	press(glass);
	same(lent(key), 'Analyse', 'a press on what is drawn in it');
});

test('a row that comes under a pointer lying still is not pointed at', () => {
	watchHands(document);
	const told = (type, clientX, clientY) => { document.tell(type, { target: document.body, clientX, clientY, buttons: 0 }); return pointerMoved(); };
	assert(told('pointermove', 10, 20), 'it has come from elsewhere');
	assert(!told('pointermove', 10, 20), 'a list has opened under it');
	assert(told('pointermove', 11, 20) && told('pointermove', 11, 21), 'it has been moved a little');
	assert(!told('pointerdown', 40, 50) && !told('pointermove', 40, 50), 'the move to where it was pressed is told of afterwards');
	assert(told('pointermove', 40, 49), 'it has been moved since the press');
	// Each list whose marked row Enter takes asks, and goes by nothing else of the pointer's.
	for (const name of ['commandbox', 'complete']) {
		const source = readFileSync(new URL(`../src/ui/${name}.js`, import.meta.url), 'utf8');
		assert(/addEventListener\('pointermove', \(\) => \{ if \([^\n]* && pointerMoved\(\)\) /.test(source), `${name} does not ask`);
		assert(!/'(?:mouse|pointer)(?:enter|over)'/.test(source), `${name} marks a row that has come under the pointer`);
	}
});

// --- read -------------------------------------------------------------------------

test('a box is read as when it is left, and has the keyboard still; one that came to another number is marked', (page) => {
	const host = el('div');
	page.body.append(host);
	const model = { end: 100 };
	let drawn = 0;
	// A field as the forms here have it: read when it is left, and drawn again.
	const draw = () => {
		drawn += 1;
		host.replaceChildren(el('input', { id: `field-${drawn}`, 'aria-label': 'End time', value: String(model.end), onChange: (box) => {
			const n = Number(box.value.replace(',', '.'));
			if (Number.isFinite(n) && box.value.trim()) model.end = Math.min(n, 1000);
			draw();
		} }), el('button', {}, 'Run'));
	};
	const typed = (text) => { draw(); host.kids[0].focus(); host.kids[0].write(text); return [takeTyped(host), model.end, host.kids[0].value, on().startsWith('field-'), !!host.kids[0].marked]; };
	same(typed('250'), [true, 250, '250', true, false], 'a number');
	same(typed('2.5e2'), [true, 250, '250', true, false], 'the same in other digits');
	same(typed('300,5'), [true, 300.5, '300.5', true, false], 'with a comma');
	same(typed('5000'), [false, 1000, '1000', true, true], 'cut to size');
	same(typed('soon'), [false, 1000, '1000', true, true], 'a word');
	same(typed(''), [false, 1000, '1000', true, true], 'emptied');
	// Nothing typed: nothing is read, and the keyboard is where it was.
	draw();
	const was = drawn;
	host.kids[0].focus();
	same([takeTyped(host), drawn === was, on().startsWith('field-'), !!host.kids[0].marked], [true, true, true, false], 'nothing typed');
	// What is no box of text has nothing to be read, and one elsewhere is not this window's.
	host.kids[1].focus();
	same([takeTyped(host), on()], [true, 'Run'], 'a button');
	const search = el('input', { type: 'search', 'aria-label': 'Find' });
	const beside = el('input', { 'aria-label': 'Beside', onChange: () => { throw new Error('a box that is not in there was read'); } });
	page.body.append(search, beside);
	for (const box of [search, beside]) {
		box.focus();
		box.write('x');
		same([takeTyped(box === search ? page.body : host), document.activeElement === box, box.typed], [true, true, true], box.getAttribute('aria-label'));
	}
});

test('a box that says it cannot be read is marked, one that goes when it is read is not looked for, and a text put in order is taken', (page) => {
	const host = el('div');
	page.body.append(host);
	const box = (more) => { const b = el('input', { 'aria-label': 'Times', ...more }); host.replaceChildren(b, el('input', { 'aria-label': 'Unit', value: 'year' })); b.focus(); return b; };
	const times = box({ onChange: (b) => { b.attrs['aria-invalid'] = 'true'; } });
	times.write('1; 2; x');
	same([takeTyped(host), times.marked, document.activeElement === times], [false, true, true], 'it says that it cannot be read');
	const ordered = box({ onChange: (b) => { b.value = b.value.split(/;\s*/).sort().join('; '); } });
	ordered.write('b;a');
	same([takeTyped(host), ordered.value, !!ordered.marked], [true, 'a; b', false], 'a text put in order');
	// A name changed in place: the box is gone, and the one beside it is not marked for another's text.
	const amount = el('input', { 'aria-label': 'Amount', value: '4' });
	const name = box({ 'aria-label': 'New name of Lake', onChange: () => host.replaceChildren(amount) });
	name.write('Mire');
	same([takeTyped(host), on(), !!amount.marked], [true, 'Amount', false], 'a box that goes when it is read');
	// A textarea is read as well: an equation is typed in one.
	let equation = '';
	const area = el('textarea', { 'aria-label': 'Equation', onChange: (b) => { equation = b.value; } });
	host.replaceChildren(area);
	area.focus();
	area.write('k*Water');
	same([takeTyped(host), equation, document.activeElement === area], [true, 'k*Water', true], 'an equation');
	same([{ key: 'Enter' }, { key: 'Enter', metaKey: true }, { key: 'Enter', ctrlKey: true }, { key: 's', metaKey: true }].map((ev) => !!isRunKey(ev)), [false, true, true, false], 'the key that runs the model');
});

test('Enter in a box that is read when it is left has it read, and the keyboard stays in it but for a finger', (page) => {
	const host = el('div');
	page.body.append(host);
	const read = [];
	let drawn = 0;
	const draw = () => {
		drawn += 1;
		host.replaceChildren(el('input', { id: `field-${drawn}`, 'aria-label': 'Time axis from', value: read.at(-1) ?? '', onChange: (box) => { read.push(box.value); draw(); } }), el('button', {}, 'Lock'));
	};
	const key = (k, more = {}) => { const taken = []; return { key: k, isComposing: false, preventDefault: () => taken.push(k), taken, ...more }; };
	const pressed = (text, ev) => { draw(); read.length = 0; const box = host.kids[0]; box.focus(); box.write(text); return [enterTakes(ev, box), ev.taken.length, read.join(), on().startsWith('field-')]; };
	same(pressed('10', key('Enter')), [true, 1, '10', true], 'Enter');
	same(pressed('10', key('Enter', { shiftKey: true })), [true, 1, '10', true], 'Enter with Shift');
	// Another key is the box's own; so is Enter while a word is being composed; and with ⌘ or Ctrl it runs the model.
	for (const [what, ev] of [['a letter', key('a')], ['Escape', key('Escape')], ['a word being composed', key('Enter', { isComposing: true })], ['⌘Enter', key('Enter', { metaKey: true })], ['Ctrl+Enter', key('Enter', { ctrlKey: true })]]) {
		same(pressed('10', ev), [false, 0, '', true], what);
	}
	// Under a finger the box is left, and the phone's keyboard goes.
	globalThis.matchMedia = (asked) => ({ matches: asked === '(pointer: coarse)' });
	try {
		same(pressed('20', key('Enter')), [true, 1, '20', false], 'Enter under a finger');
	} finally {
		delete globalThis.matchMedia;
	}
});

test('a box is read before the window it is in goes, whichever way that is, and before another model takes the place of its own', () => {
	// Chrome alone tells of what was typed in a box that goes with its window, so in Safari and Firefox it was lost; and
	// tried in a browser it is as if nothing were wrong in the one most tests are run in.
	const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
	const modal = read('../src/ui/modal.js');
	const leave = /\tconst leave = \(\) => \{\n\t\tdrop\(\);\n\t\ttakeTyped\(body\);\n\t\};/;
	assert(leave.test(modal), 'leaving a window does not read what is typed in it');
	const lines = modal.split('\n');
	const shuts = lines.map((line, i) => [line, lines[i - 1] ?? '']).filter(([line]) => /\bdialog\.close\(\)/.test(line));
	assert(shuts.length >= 5, `only ${shuts.length} ways to close a window are found`);
	// The one that asks the window as Escape does (`cancel`) has it read where that is answered.
	same(shuts.filter(([line, before]) => !/leave\(\);/.test(before + line) && !/new Event\('cancel'/.test(line)).map(([line]) => line.trim()), [], 'closed with nothing read');
	assert(/dialog\.addEventListener\('cancel', [\s\S]{0,1200}?\n\t\tleave\(\);\n\t\}\);/.test(modal), 'Escape in a window that is to be answered first reads nothing');
	const app = read('../src/ui/app.js');
	assert(/\ttakeTyped\(document\.body\);\n\tconst leaving = leavingModel\(\);/.test(app), 'the model that is left has not what was being typed');
});

test('nothing has the keyboard where what has it is hidden, though the browser says so until the page is drawn', (page) => {
	const stop = el('button', {}, 'Stop');
	const bar = el('div', {}, stop);
	const run = el('button', {}, 'Run');
	page.body.append(bar, run);
	stop.focus();
	assert(!nobodyHasIt(), 'on a button that is seen');
	for (const what of [stop, bar]) {
		what.hidden = true;
		same([on(), nobodyHasIt()], ['Stop', true], `hidden, ${what === stop ? 'itself' : 'with what it is in'}`);
		what.hidden = false;
	}
	assert(!nobodyHasIt(), 'seen again');
	run.focus();
	stop.hidden = true;
	assert(!nobodyHasIt(), 'another has it');
	// Where the browser has no word for it, by whether it takes any room.
	const old = { getClientRects: () => ({ length: old.room }), room: 1 };
	document.activeElement = old;
	const seen = [nobodyHasIt(), (old.room = 0, nobodyHasIt())];
	document.activeElement = document.body;
	same([...seen, nobodyHasIt()], [false, true, true], 'told by its room');
});

// --- gone with its own press ------------------------------------------------------

test('a button that goes away with its own press leaves the keyboard with what is nearest, pressed with a key', (page) => {
	landAnswers(document);
	const tab = el('button', { class: 'tab', 'aria-selected': 'true' }, 'Build');
	const header = el('header', {}, el('button', { id: 'undo' }, 'Undo'), el('button', { id: 'redo' }, 'Redo'));
	const line = el('div', {}, 'Four-compartment is put aside. ', el('button', {}, 'Bring it back'), el('button', {}, 'Dismiss'));
	page.body.append(tab, header, line);
	let atOnce = true;
	const press = (button, does, detail = 0) => {
		button.focus();
		page.tell('click', { target: button, detail });
		does();
		// Some browsers have let go by now of what cannot have it, and some do later.
		const letGo = () => { if (document.activeElement === button && !button.checkVisibility()) document.activeElement = document.body; };
		if (atOnce) letGo();
		page.soon();
		letGo();
		return on();
	};
	const [undo, redo] = header.kids;
	same(press(undo, () => { undo.hidden = true; }), 'redo', 'the last step taken back');
	undo.hidden = false;
	atOnce = false;
	same(press(undo, () => { undo.hidden = true; }), 'redo', 'in a browser that lets go of it later');
	atOnce = true;
	undo.hidden = false;
	same(press(undo, () => {}), 'undo', 'a button that stays');
	// One that waits has it back from whoever has it wait.
	same(press(undo, () => { undo.blur(); undo.disabled = true; }), 'nothing', 'a button that waits');
	undo.disabled = false;
	// Also one that says something else now, under what its press has brought.
	const more = el('button', {}, 'Show more');
	const list = el('header', {}, el('button', {}, 'Soil'), more);
	page.body.append(list);
	same(press(more, () => { more.kids = ['Show less']; list.replaceChildren(...['Soil', 'Mire', 'Lake'].map((n) => el('button', {}, n)), more); more.focus(); }), 'Show less', 'a button that stays under a longer list');
	// Somebody with a mouse is not given a neighbour to press by the next Enter.
	same(press(undo, () => { undo.hidden = true; }, 1), 'nothing', 'pressed with a mouse');
	undo.hidden = false;
	// What a press gives the keyboard to has it.
	const box = el('input', { 'aria-label': 'Name' });
	page.body.append(box);
	same(press(undo, () => { undo.hidden = true; box.focus(); }), 'Name', 'given to a box');
	undo.hidden = false;
	// A line of the page that goes with it: the tab in front, not whatever the page begins with.
	same(press(line.kids[2], () => { line.hidden = true; }), 'Build', 'the line went with its button');
	// And in a window its contents where nothing else is left.
	const contents = el('div', { class: 'modal-body', tabindex: '-1' }, el('button', {}, 'Clear'));
	page.body.append(el('dialog', {}, contents));
	press(contents.kids[0], () => contents.replaceChildren('Nothing is picked.'));
	assert(document.activeElement === contents, `in a window: ${on()}`);
});

test('a drag from where nothing can be selected selects nothing, wherever it goes, and the next one is asked anew', (page) => {
	landDrags(document);
	const picture = el('div', { select: 'none' });
	const text = el('p', {}, 'What it is.');
	page.body.append(picture, text);
	const selects = (from, over) => { page.tell('pointerdown', { target: from }); return !page.tell('selectstart', { target: over }); };
	same(selects(picture, text), false, 'from the picture over the text');
	same(selects(text, text), true, 'from the text');
	for (const end of ['pointerup', 'pointercancel', 'dragend']) {
		page.tell('pointerdown', { target: picture });
		page.tell(end);
		same(!page.tell('selectstart', { target: text }), true, `after ${end}`);
	}
});

// --- a text two have changed --------------------------------------------------------

test('a text changed in two places has both changes, and where the places touch it is said that they do', () => {
	const base = 'one two three four five';
	const cases = [
		['one 2 three four five', 'one two three 4 five', 'one 2 three 4 five'],
		['one two three 4 five', 'one 2 three four five', 'one 2 three 4 five'],
		['one two three four five six', 'zero one two three four five', 'zero one two three four five six'],
		['one three four five', 'one two three five', 'one three five'],
		// Neither changed, one changed, both the same.
		[base, 'one', 'one'], ['one', base, 'one'], ['one 2 three four five', 'one 2 three four five', 'one 2 three four five'],
		// In one place: which of them it is to be cannot be told.
		['one 2 three four five', 'one II three four five', null], ['one two', 'one two three four five six', null],
	];
	for (const [mine, theirs, both] of cases) same(merge(base, mine, theirs), both, `${mine} and ${theirs}`);
	// Of any two changes with something between them; the same whichever was first.
	let seed = 7;
	const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
	const long = Array.from({ length: 60 }, (_, k) => `"key_${k}": ${k * 7},`).join('\n');
	for (let k = 0; k < 400; k++) {
		const at = [next(long.length), next(long.length)].sort((a, b) => a - b);
		if (at[1] - at[0] < 12) continue;
		const [p, q] = [next(8), next(8)];
		const [x, y] = ['<'.repeat(1 + next(5)), '>'.repeat(1 + next(5))];
		const change = (s, from, n, put) => s.slice(0, from) + put + s.slice(from + n);
		const mine = change(long, at[0], p, x);
		const theirs = change(long, at[1], q, y);
		const both = change(change(long, at[1], q, y), at[0], p, x);
		assert(merge(long, mine, theirs) === both && merge(long, theirs, mine) === both, `${json(at)}, ${p}, ${q}, ${x}, ${y}`);
		assert(apply(long, diff(long, both)) === both, 'what is kept of it does not give it back');
	}
});

// --- what is folded out ------------------------------------------------------------

test('what is folded out in a window is so when it is drawn anew, wherever it then stands, and none is folded in', () => {
	const part = (fold, open = false) => ({ dataset: { fold }, open });
	let parts = [part('a', true), part('b'), part('c', true), part('d'), part('gone', true)];
	const asked = [];
	const host = { querySelectorAll: (which) => { asked.push(which); return parts; } };
	const again = foldedOut(host);
	parts = [part('c'), part('b', true), part('new'), part('d'), part('a')];
	again();
	same(parts.map((p) => [p.dataset.fold, p.open]), [['c', true], ['b', true], ['new', false], ['d', false], ['a', true]]);
	// Only those with a name of their own: a panel's sections keep theirs elsewhere.
	same([...new Set(asked)], ['details[data-fold]']);
	const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
	// Before the keyboard goes back: what is folded in cannot have it.
	assert(/const unfold = foldedOut\(body\);[\s\S]*?body\.replaceChildren\(\);\s*build\(body\);\s*tieLabels\(body\);\s*unfold\(\);[\s\S]*?refocus\(body, had\)/
		.test(src('../src/ui/modal.js')), 'a window drawn anew');
	assert(/'data-fold': at,[\s\S]*?key: at,[\s\S]*?det\.open = !!opts\.unread\?\.has\(at\);/.test(src('../src/ui/inspector.js')), 'the points of one index');
	assert(/'data-fold'/.test(src('../src/ui/probdialog.js')) && /'data-fold'/.test(src('../src/ui/dataimport.js'))
		&& src('../src/ui/pdfeditor.js').match(/'data-fold'/g).length === 2 && /if \(sameList\) unfold\(\);/.test(src('../src/ui/indexlists.js')), 'the others');
});
