/**
 * What the keyboard comes to, all of it in sight (`bringInSight` and `keepInSight`
 * in ../src/ui/keyboard.js); whether somebody's hands are busy (`watchHands`), which
 * an answer that opens a window asks first; and what is said, in sight for as long
 * as it takes to be read (../src/ui/notices.js).
 *
 *   node test/run.js "^in sight: "      the part the suite runs
 *
 * The page is laid out by hand here: boxes with a place and a size, some of which
 * hold more than there is room for and scroll, some of which stay put as they do.
 * Where a thing is, and what lies over it, is worked out from that alone. With a
 * browser's own layout, at every control there is, it is
 * resources/tests/site/test-chrome-kompartment-sight.py.
 */

import { bringInSight, handsAreBusy, isHeld, keepInSight, lastAct, watchHands } from '../src/ui/keyboard.js';
import { lifeOf, stillUnread } from '../src/ui/notices.js';

/** [name, fn] for the suite. None of them may wait: what the page is, is theirs for as long as they run. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`in sight: ${name}`, fn]);

const json = (v) => JSON.stringify(v);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const same = (a, b, what) => assert(json(a) === json(b), `${what ?? 'not the same'}: ${json(a)}, not ${json(b)}`);

// --- a page laid out by hand ------------------------------------------------------

const CLEAR = { left: 'auto', right: 'auto', top: 'auto', bottom: 'auto' };

/**
 * A box: `at` in the one it is in, `size`, and `all` it holds, where that is more
 * than its size and it scrolls. `stays` names the edges it keeps to as the box round
 * it is scrolled, `off` how far from them. `lines` are the pieces of a link set over
 * more than one.
 */
class Box {
	constructor(name, { at = [0, 0], size, all = null, stays = [], off = 0, fixed = false, pad = {}, lines = null }, ...kids) {
		Object.assign(this, { name, at, size, all: all ?? size, stays, off, fixed, pad, lines, kids, scroll: [0, 0], parentElement: null, clientLeft: 0, clientTop: 0 });
		for (const k of kids) k.parentElement = this;
	}

	get clientWidth() { return this.size[0]; }

	get clientHeight() { return this.size[1]; }

	get scrollWidth() { return this.all[0]; }

	get scrollHeight() { return this.all[1]; }

	get scrollLeft() { return this.scroll[0]; }

	set scrollLeft(x) { this.scroll[0] = Math.min(Math.max(0, x), this.all[0] - this.size[0]); }

	get scrollTop() { return this.scroll[1]; }

	set scrollTop(y) { this.scroll[1] = Math.min(Math.max(0, y), this.all[1] - this.size[1]); }

	get ownerDocument() { return { defaultView: { getComputedStyle: (n) => n.style }, elementFromPoint: (x, y) => this.page.under(x, y) }; }

	get page() { return this.parentElement?.page ?? this; }

	get style() {
		const by = (k) => (this.all[k] > this.size[k] ? 'auto' : 'visible');
		return {
			...CLEAR, ...Object.fromEntries(this.stays.map((edge) => [edge, `${this.off}px`])),
			position: this.fixed ? 'fixed' : this.stays.length ? 'sticky' : 'static', overflowX: by(0), overflowY: by(1),
			scrollPaddingLeft: '0px', scrollPaddingRight: '0px', scrollPaddingTop: '0px', scrollPaddingBottom: '0px', ...this.pad,
		};
	}

	/** Where it is on the page, as everything round it is scrolled. */
	get corner() {
		if (!this.parentElement) return [0, 0];
		if (this.fixed) return this.at;
		const { corner, scroll } = this.parentElement;
		const where = [0, 1].map((k) => corner[k] + this.at[k] - scroll[k]);
		let box = this.parentElement;
		while (box.parentElement && json(box.all) === json(box.size)) box = box.parentElement;
		for (const [edge, k, end] of [['left', 0, false], ['top', 1, false], ['right', 0, true], ['bottom', 1, true]]) {
			if (!this.stays.includes(edge)) continue;
			where[k] = end ? Math.min(where[k], box.corner[k] + box.size[k] - this.size[k] - this.off) : Math.max(where[k], box.corner[k] + this.off);
		}
		return where;
	}

	getBoundingClientRect() {
		const [left, top] = this.corner;
		return { left, top, right: left + this.size[0], bottom: top + this.size[1] };
	}

	getClientRects() {
		const all = this.getBoundingClientRect();
		return (this.lines ?? [[0, 0, ...this.size]]).map(([x, y, w, h]) => ({ left: all.left + x, top: all.top + y, right: all.left + x + w, bottom: all.top + y + h }));
	}

	contains(n) { for (let k = n; k; k = k.parentElement) if (k === this) return true; return false; }

	* walk() { yield this; for (const k of this.kids) yield* k.walk(); }

	/** What is seen at a point: what stays put lies over what does not. */
	under(x, y) {
		const has = ({ left, top, right, bottom }) => x >= left && x < right && y >= top && y < bottom;
		const up = (n) => (n ? [n, ...up(n.parentElement)] : []);
		const there = [...this.walk()].filter((n) => up(n).every((k) => k !== n && json(k.all) === json(k.size) ? true : has(k.getBoundingClientRect())));
		return there.filter((n) => up(n).some((k) => k.stays.length || k.fixed)).at(-1) ?? there.at(-1) ?? null;
	}
}
const box = (name, how, ...kids) => new Box(name, how, ...kids);
const scrolls = (...boxes) => boxes.map((b) => b.scroll);

/** The page with something for `requestAnimationFrame`, done when it is told to be. */
function frames(run) {
	const later = [];
	const was = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
	Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value: (fn) => later.push(fn) });
	try {
		run(() => { while (later.length) later.shift()(); });
	} finally {
		if (was) Object.defineProperty(globalThis, 'requestAnimationFrame', was);
		else delete globalThis.requestAnimationFrame;
	}
}

/** A page's events, told by hand. */
function telling(rest = {}) {
	const heard = {};
	return {
		...rest,
		addEventListener: (type, fn) => { (heard[type] ??= []).push(fn); },
		tell(type, ev = {}) { for (const fn of heard[type] ?? []) fn({ type, isTrusted: true, ...ev }); },
	};
}

// --- brought in sight -------------------------------------------------------------

test('a control past an edge is brought in as far as it takes, with the line that is drawn round it, and one that shows is left', () => {
	const at = (x) => box('b', { at: [x, 5], size: [60, 20] });
	const [first, whole, half, last] = [at(0), at(110), at(170), at(540)];
	const row = box('row', { size: [200, 30], all: [600, 30] }, first, whole, half, last);
	box('page', { size: [800, 600] }, row);
	const from = (x, control) => { row.scrollLeft = x; bringInSight(control); return row.scrollLeft; };
	same([from(0, whole), from(60, whole)], [0, 60], 'one that shows');
	same([from(0, half), from(0, last)], [33, 400], 'past the right edge, and the last there is');
	same([from(200, half), from(200, whole), from(200, first)], [167, 107, 0], 'past the left edge, and the first there is');
	// Up and down the same, and in both ways at once.
	const cell = box('c', { at: [500, 900], size: [60, 20] });
	const table = box('table', { size: [200, 100], all: [700, 1000] }, cell);
	box('page', { size: [800, 600] }, table);
	bringInSight(cell);
	same(table.scroll, [363, 823], 'in a table that scrolls both ways');
});

test('it comes out from under what stays put, at either end, and what is in that is not taken along', () => {
	const row = (y) => box('row', { at: [0, y], size: [200, 20] });
	const [under, over, clear] = [row(60), row(300), row(200)];
	const inHead = box('sort', { at: [250, 5], size: [40, 20] });
	const head = box('head', { size: [600, 30], stays: ['top'] }, inHead);
	const foot = box('foot', { at: [0, 960], size: [600, 40], stays: ['bottom'] }, box('ok', { at: [10, 10], size: [40, 20] }));
	const list = box('list', { size: [200, 200], all: [600, 1000] }, under, over, clear, head, foot);
	box('page', { size: [800, 600] }, list);
	const from = (y, control) => { list.scroll = [0, y]; bringInSight(control); return list.scroll; };
	same(from(50, under), [0, 27], 'under the head');
	same(from(150, over), [0, 163], 'over the foot');
	same(from(120, clear), [0, 120], 'between the two');
	// The head stays: it is at the top wherever the list is. Sideways it goes with the list.
	same(from(150, inHead), [93, 150], 'in the head');
	same(from(150, foot.kids[0]), [0, 150], 'in the foot');
	// Room that the stylesheet keeps is kept.
	list.pad = { scrollPaddingTop: '50px' };
	same(from(50, under), [0, 7], 'with room kept over it');
	same(from(150, inHead), [93, 150], 'in the head, which is in that room');
	// The list is itself in one that scrolls: there the head lies over nothing of its own.
	const sort = box('sort', { at: [10, 5], size: [40, 20] });
	const inner = box('list', { at: [0, 300], size: [200, 200], all: [200, 1000] }, box('head', { size: [200, 30], stays: ['top'] }, sort));
	const outer = box('outer', { size: [300, 100], all: [300, 900] }, inner);
	box('page', { size: [800, 600] }, outer);
	bringInSight(sort);
	same(scrolls(inner, outer), [[0, 0], [0, 228]], 'in the head of a list that is itself brought in, from below');
	outer.scrollTop = 600;
	bringInSight(sort);
	same(scrolls(inner, outer), [[0, 0], [0, 302]], 'and from above');
});

test('a low row that stays put a little way from the edge is found over a high control, and a control comes out from under a head and then from under the foot', () => {
	// The row lies between the top of the control and its middle, with neither of them under it.
	const cell = box('cell', { at: [0, 144], size: [90, 90] });
	const grid = box('grid', { size: [400, 300], all: [400, 900] }, cell, box('bar', { size: [400, 20], stays: ['top'], off: 20 }));
	box('page', { size: [800, 600] }, grid);
	const from = (y) => { grid.scrollTop = y; bringInSight(cell); return grid.scrollTop; };
	same(from(136), 101, 'under a row in the upper half of it');
	same(from(90), 90, 'below the row');
	// The names down the side, as narrow as a letter, and a wide control.
	const wide = box('wide', { at: [130, 0], size: [150, 20] });
	const row = box('row', { size: [200, 30], all: [700, 30] }, wide, box('names', { size: [18, 30], stays: ['left'], off: 12 }));
	box('page', { size: [800, 600] }, row);
	row.scrollLeft = 124;
	bringInSight(wide);
	same(row.scrollLeft, 97, 'under the names');
	// Between the head and the foot there is just the room it takes: out from under the one, it is under the other.
	const it = box('it', { at: [0, 200], size: [50, 60] });
	const list = box('list', { size: [200, 120], all: [200, 600] }, it, box('head', { size: [200, 30], stays: ['top'] }),
		box('foot', { at: [0, 570], size: [200, 30], stays: ['bottom'] }));
	box('page', { size: [800, 600] }, list);
	const at = (y) => { list.scrollTop = y; bringInSight(it); return list.scrollTop; };
	same([at(190), at(120)], [170, 170], 'between a head and a foot');
});

test('every box round it is scrolled, up to a window that lies over the page', () => {
	const control = box('c', { at: [0, 200], size: [50, 20] });
	const inner = box('inner', { at: [0, 150], size: [100, 100], all: [100, 400] }, control);
	const outer = box('outer', { size: [100, 200], all: [100, 500] }, inner);
	const page = box('page', { size: [800, 120], all: [800, 900] }, outer);
	bringInSight(control);
	same(scrolls(inner, outer, page), [[0, 123], [0, 50], [0, 80]], 'one in another');
	const late = box('c', { at: [0, 200], size: [50, 20] });
	const body = box('body', { size: [100, 100], all: [100, 400] }, late);
	const over = box('window', { at: [20, 90], size: [100, 100], fixed: true }, body);
	const behind = box('page', { size: [800, 120], all: [800, 900] }, over);
	bringInSight(late);
	same(scrolls(body, behind), [[0, 123], [0, 0]], 'in a window');
});

test('what there is no room for fills the room there is, and a link over two lines is seen where it begins', () => {
	// From the side it shows at; and where it fills the room as it is, whatever part of it that is, it is left.
	for (const [at, to, what] of [[0, 50, 'a part of it to the right'], [20, 50, 'more of it'], [70, 70, 'its middle'], [100, 100, 'its end'], [130, 100, 'the last of it, to the left'], [400, 100, 'past it']]) {
		const wide = box('wide', { at: [50, 0], size: [250, 20] });
		const row = box('row', { size: [200, 30], all: [600, 30] }, wide);
		box('page', { size: [800, 600] }, row);
		row.scrollLeft = at;
		bringInSight(wide);
		same(row.scrollLeft, to, `wider than the room, ${what}`);
	}
	// As does what is higher, a chart in a low window; and what stays put over it takes of the room it fills.
	const chart = box('chart', { at: [0, 120], size: [100, 300] });
	const head = box('head', { at: [0, 0], size: [100, 40], stays: ['top'] });
	const tab = box('tab', { size: [100, 200], all: [100, 900] }, chart, head);
	box('page', { size: [800, 600] }, tab);
	bringInSight(chart);
	same(tab.scrollTop, 120, 'higher than the room');
	tab.scrollTop = 260;
	bringInSight(chart);
	same(tab.scrollTop, 220, 'and from below');
	// As wide as the text it is in, both pieces together; the first begins far to the right.
	const link = box('link', { at: [0, 0], size: [590, 40], lines: [[500, 0, 90, 20], [0, 20, 30, 20]] });
	const text = box('text', { size: [200, 60], all: [600, 60] }, link);
	box('page', { size: [800, 600] }, text);
	bringInSight(link);
	same(text.scrollLeft, 393, 'the first piece of it');
	// A thing exactly as wide as the room is put in it with no line round it.
	const exact = box('exact', { at: [100, 0], size: [200, 20] });
	const slot = box('slot', { size: [200, 30], all: [600, 30] }, exact);
	box('page', { size: [800, 600] }, slot);
	bringInSight(exact);
	same(slot.scrollLeft, 100, 'as wide as the room');
});

test('of a drawing it is the drawing that is brought in', () => {
	const drawing = box('svg', { at: [150, 0], size: [100, 20] });
	const row = box('row', { size: [200, 30], all: [600, 30] }, drawing);
	box('page', { size: [800, 600] }, row);
	bringInSight({ ownerSVGElement: drawing });
	same(row.scrollLeft, 53);
});

test('only what a key takes the keyboard to is brought in, once the browser has done its own', () => frames((soon) => {
	const control = box('b', { at: [170, 5], size: [60, 20] });
	const row = box('row', { size: [200, 30], all: [600, 30] }, control);
	box('page', { size: [800, 600] }, row);
	const uncovered = [];
	const doc = telling({ activeElement: control });
	keepInSight(doc, (what) => uncovered.push(what.name));
	const goes = (how) => {
		row.scrollLeft = 0;
		how();
		doc.tell('focusin', { target: control });
		same(row.scrollLeft, 0, 'before the browser has done its own');
		soon();
		return row.scrollLeft;
	};
	for (const key of ['Tab', 'ArrowDown', 'ArrowLeft', 'Home', 'End', 'PageUp']) same(goes(() => doc.tell('keydown', { key })), 33, key);
	same(uncovered.length, 6, 'told of each');
	// By a letter of its own, or pressed: nothing is moved under a pointer or a finger.
	same(goes(() => doc.tell('keydown', { key: 's' })), 0, 'a letter');
	same(goes(() => { doc.tell('keydown', { key: 'Tab' }); doc.tell('pointerdown'); }), 0, 'a press');
	same(uncovered.length, 6, 'told of others');
	// Gone on to the next by then.
	doc.tell('keydown', { key: 'Tab' });
	row.scrollLeft = 0;
	doc.tell('focusin', { target: control });
	doc.activeElement = null;
	soon();
	same(row.scrollLeft, 0, 'somewhere else by then');
}));

// --- whether somebody's hands are busy --------------------------------------------

test('hands are busy while a box is typed in, for as long as what is in it has not been read, and while something is pressed', () => {
	const was = Object.fromEntries(['document', 'performance'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
	let now = 1000;
	const doc = telling({ activeElement: null });
	const field = { matches: (list) => /input|textarea/.test(list) };
	const slider = { matches: () => false };
	try {
		Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
		Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
		watchHands(doc);
		const busy = (what, is) => same(handsAreBusy(), is, what);
		busy('nothing has been done', false);
		doc.activeElement = field;
		busy('a box has the keyboard, and nothing is typed', false);
		doc.tell('input', { target: field, isTrusted: false });
		busy('the page writes in it', false);
		doc.tell('input', { target: field });
		busy('typed in', true);
		same(isHeld(), false, 'typed in, and nothing is held');
		now += 60000;
		busy('typed in a minute ago, and not read', true);
		doc.tell('change', { target: field });
		busy('read since', false);
		doc.tell('input', { target: field });
		doc.tell('change', { target: field });
		now += 1000;
		busy('read, and typed in a second ago', true);
		now += 1500;
		busy('two and a half seconds ago', false);
		// Left, by whichever way.
		doc.tell('input', { target: field });
		doc.tell('focusout', { target: field });
		busy('left', false);
		doc.tell('input', { target: field });
		doc.activeElement = slider;
		busy('another has the keyboard', false);
		// What is no box for text is busy for a moment only.
		doc.tell('input', { target: slider });
		busy('a slider moved', true);
		now += 2500;
		busy('a slider moved a while ago', false);
		// Pressed, until it is let go of -- which a menu of the browser's own keeps to itself.
		for (const end of [['pointerup'], ['pointercancel'], ['pointermove', { buttons: 0 }]]) {
			doc.tell('pointerdown');
			busy('pressed', true);
			doc.tell('pointermove', { buttons: 1 });
			busy('dragged', true);
			same(isHeld(), true, 'held');
			doc.tell(...end);
			busy(`after ${end[0]}`, false);
			same(isHeld(), false, `held after ${end[0]}`);
		}
	} finally {
		for (const [k, d] of Object.entries(was)) {
			if (d) Object.defineProperty(globalThis, k, d);
			else delete globalThis[k];
		}
	}
});

// --- what is said -----------------------------------------------------------------

test('a notice that nobody can have read stays as the next one comes, and one that was there when something was done does not', () => {
	const one = (text, at, { tone = 'info', act = null } = {}) => ({ text, act, at, until: at + lifeOf(tone, act) });
	const stay = (shown, text, when) => stillUnread(shown, { text }, when).map((n) => n.text);
	const refused = one('Use letters.', 10, { tone: 'warn' });
	same(stay([refused], 'Saved a.json.', { now: 19, done: 5 }), ['Use letters.'], 'two that one press brings');
	same(stay([refused], 'Saved a.json.', { now: 19, done: 10 }), ['Use letters.'], 'said in the instant of the press');
	same(stay([refused], 'Undid it.', { now: 400, done: 300 }), [], 'something was done since');
	same(stay([refused], 'Saved a.json.', { now: 7509, done: 5 }), ['Use letters.'], 'nothing for seven seconds');
	same(stay([refused], 'Saved a.json.', { now: 7510, done: 5 }), [], 'it has had its time');
	// What was under way is told of by what comes of it, and what the next begins with is in the next.
	same(stay([one('Reading a.json…', 10), one('Saved b.json.', 11)], 'a.json is read.', { now: 20, done: 5 }), ['Saved b.json.'], 'something under way');
	same(stay([one('Some were not worked out.', 10)], 'Some were not worked out. Run it again.', { now: 20, done: 5 }), [], 'the same with more to it');
	same(stay([one('Saved b.json.', 10)], 'Saved b.json.', { now: 20, done: 5 }), [], 'the same again');
	// Something to press is there for its time, whoever types meanwhile, and longer where a hand is on it.
	const offer = one('It is worked out.', 10, { act: { label: 'Show it' } });
	same([stay([offer], 'x', { now: 9000, done: 8000 }), stay([offer], 'x', { now: 15010, done: 8000 })], [['It is worked out.'], []], 'with a button');
	same(stay([offer, refused], 'x', { now: 15010, done: 5, held: (n) => n === offer }), ['It is worked out.'], 'under the pointer');
	// Three at the most, the newest of them.
	same(stay([1, 2, 3, 4].map((n) => one(`${n}`, 10 + n)), 'x', { now: 20, done: 5 }), ['3', '4'], 'one after the other');
	assert(lifeOf('info') < lifeOf('warn') && lifeOf('warn') < lifeOf('info', {}) && lifeOf('ok') === lifeOf('info'), 'how long each stays');
});

test('the last thing done with the page is a key, a press, a drop or a button pressed with no pointer; not what comes of one', () => {
	const was = Object.getOwnPropertyDescriptor(globalThis, 'performance');
	let now = 1000;
	const doc = telling();
	try {
		Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
		watchHands(doc);
		const after = (type, ev) => { now += 10; doc.tell(type, ev); return lastAct() === now; };
		for (const type of ['keydown', 'pointerdown', 'drop']) assert(after(type), `${type} is not counted`);
		assert(after('click', { detail: 0 }), 'a button that a screen reader presses is not counted');
		// The click comes at the end of a press, after what leaving a box brought; and what is typed is a key already.
		for (const [type, ev] of [['click', { detail: 1 }], ['pointerup'], ['change', {}], ['input', {}], ['focusout']]) assert(!after(type, ev), `${type} is counted`);
	} finally {
		if (was) Object.defineProperty(globalThis, 'performance', was);
		else delete globalThis.performance;
	}
});
