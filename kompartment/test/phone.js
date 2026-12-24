/**
 * The editor in a small window and under a finger: when a window is a small
 * one, a bar that slides saying so, a finger held still for a right-click, one
 * that reads a drawing and two that bring it closer, a block picked before it
 * is moved, and what a chart leaves out where there is no room for it. A page,
 * a clock and fingers of the tests' own. In a browser:
 * resources/tests/site/test-chrome-kompartment-phone.py.
 */

import { readFileSync, readdirSync } from 'node:fs';
import {
	NARROW_WINDOW, SMALL_WINDOW, aboveKeyboard, drawerCovers, isCompact, keepScale, slide, slideTo, watchCompact,
} from '../src/ui/compact.js';
import {
	HOLD_MS, HOLD_SLOP, canTouch, longPresses, menuPress, menuPressed, pinchOf, pinches, pointed,
} from '../src/ui/touch.js';
import { GraphEditor } from '../src/ui/graph.js';
import { TimeChart } from '../src/ui/chart.js';
import { ChartStack } from '../src/ui/chartstack.js';
import { panelTopic } from '../src/ui/panelinfo.js';
import { asTyped, el } from '../src/ui/parts.js';
import { onPage } from './asking.js';

const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const near = (a, b, by, what = '') => assert(Math.abs(a - b) <= by, `${what} ${a}, not ${b}`);
const same = (a, b, what = '') => assert(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`);
const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

export const TESTS = [];
const test = (name, fn) => TESTS.push([`phone: ${name}`, fn]);

/** An event as much as anything here asks of one. */
class Ev {
	constructor(type, init = {}) {
		Object.assign(this, { type, detail: 1, defaultPrevented: false, stopped: false }, init);
	}

	preventDefault() { this.defaultPrevented = true; }

	stopPropagation() { this.stopped = true; }

	stopImmediatePropagation() { this.stopped = true; }
}

/** What takes listeners, and tells them. */
class Listening {
	constructor() { this.on = new Map(); }

	addEventListener(type, fn) { this.on.set(type, [...this.on.get(type) ?? [], fn]); }

	removeEventListener(type, fn) { this.on.set(type, (this.on.get(type) ?? []).filter((f) => f !== fn)); }

	tell(ev) {
		for (const fn of this.on.get(ev.type) ?? []) {
			fn(ev);
			if (ev.stopped) return;
		}
	}
}

/**
 * A page to press on. What listens on the window hears a press before what is
 * under the finger does, as the tool's own listeners do, and the clock goes
 * when it is told to.
 */
function withPage(run, more = {}) {
	const page = new Listening();
	let now = 1000;
	let due = [];
	/** Something to press: what it is, by the selectors it answers to, and what it was sent. */
	const thing = (is = [], { answers = false } = {}) => {
		const it = Object.assign(new Listening(), {
			isConnected: true, sent: [],
			closest: (selector) => (selector.split(',').some((s) => is.includes(s.trim())) ? it : null),
			contains: (other) => other === it,
			dispatchEvent(ev) {
				ev.target = it;
				page.tell(ev);
				if (ev.stopped) return;
				it.sent.push(ev);
				if (ev.type === 'contextmenu' && answers) ev.preventDefault();
				it.tell(ev);
			},
		});
		return it;
	};
	const finger = (target, type, x, y, more = {}) => {
		const ev = new Ev(type, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, ...more });
		target.dispatchEvent(ev);
		return ev;
	};
	const wait = (ms) => {
		const until = now + ms;
		for (;;) {
			const next = due.filter((d) => d.at <= until).sort((a, b) => a.at - b.at)[0];
			if (!next) break;
			due = due.filter((d) => d !== next);
			now = next.at;
			next.fn();
		}
		now = until;
	};
	onPage(() => run({ page, thing, finger, wait }), {
		more: {
			window: page, PointerEvent: Ev, MouseEvent: Ev,
			setTimeout: (fn, ms) => { const d = { fn, at: now + ms }; due.push(d); return d; },
			clearTimeout: (d) => { due = due.filter((x) => x !== d); },
			performance: { now: () => now }, ...more,
		},
	});
}

const types = (it) => it.sent.map((e) => e.type).join(' ');

// --- a finger held still -------------------------------------------------------------

test('a finger held still for as long as a phone waits is a right-click where it is, and what it had begun is dropped first', () => withPage(({ page, thing, finger, wait }) => {
	const stop = longPresses(page);
	const block = thing([], { answers: true });
	finger(block, 'pointerdown', 40, 60);
	wait(HOLD_MS - 1);
	same(types(block), 'pointerdown', 'before its time');
	// It trembles, as a finger does.
	finger(block, 'pointermove', 40 + HOLD_SLOP - 1, 60);
	wait(1);
	same(types(block), 'pointerdown pointermove pointercancel contextmenu', 'at its time');
	const menu = block.sent.at(-1);
	same([menu.clientX, menu.clientY, menu.button, menu.bubbles, menu.cancelable], [40, 60, 2, true, true], 'the right-click');
	assert(block.sent.at(-2).pointerId === 1, 'another finger’s press was dropped');
	// It opened a menu: the click some browsers send after it does nothing, and the next press is a press.
	finger(block, 'pointerup', 40, 60);
	const after = finger(block, 'click', 40, 60);
	assert(after.stopped && after.defaultPrevented, 'the click after it went through');
	wait(3000);
	finger(block, 'pointerdown', 40, 60);
	finger(block, 'pointerup', 40, 60);
	assert(!finger(block, 'click', 40, 60).stopped, 'and so did the next one’s');
	// A click by the keyboard is nobody's finger.
	finger(block, 'pointerdown', 40, 60);
	wait(HOLD_MS);
	assert(!finger(block, 'click', 0, 0, { detail: 0 }).stopped, 'a button pressed by its key');
	stop();
	finger(block, 'pointerdown', 40, 60);
	block.sent.length = 0;
	wait(5000);
	same(types(block), '', 'when it is over');
}));

test('a finger that moves, is lifted, is joined by another or has a page scrolled under it is no right-click, and no mouse is', () => withPage(({ page, thing, finger, wait }) => {
	longPresses(page);
	const row = thing([], { answers: true });
	const menus = () => row.sent.filter((e) => e.type === 'contextmenu').length;
	const after = (what, fn) => {
		finger(row, 'pointerdown', 100, 100);
		fn();
		wait(HOLD_MS * 3);
		assert(menus() === 0, `${what} opened a menu`);
		finger(row, 'pointerup', 100, 100);
	};
	after('one on its way', () => { wait(200); finger(row, 'pointermove', 100, 100 + HOLD_SLOP + 1); });
	after('one lifted', () => { wait(HOLD_MS - 1); finger(row, 'pointerup', 100, 100); });
	after('one called off', () => { wait(200); finger(row, 'pointercancel', 100, 100); });
	after('the first of two', () => { wait(200); finger(row, 'pointerdown', 150, 100, { pointerId: 2, isPrimary: false }); });
	after('one a view scrolled under', () => { wait(200); page.tell(new Ev('scroll')); });
	finger(row, 'pointerdown', 100, 100, { pointerType: 'mouse' });
	wait(HOLD_MS * 3);
	assert(menus() === 0, 'a mouse button held opened a menu');
	// Gone meanwhile: drawn again under the finger.
	finger(row, 'pointerdown', 100, 100);
	row.isConnected = false;
	wait(HOLD_MS);
	assert(menus() === 0, 'what is gone opened a menu');
}));

test('a finger that rests in a field, or on what is dragged and has no menu, has its press left alone', () => withPage(({ page, thing, finger, wait }) => {
	longPresses(page);
	for (const is of ['input', 'textarea', 'select', '[contenteditable]', 'a[href]', '[data-no-menu]']) {
		const it = thing([is], { answers: true });
		finger(it, 'pointerdown', 10, 10);
		wait(HOLD_MS * 2);
		same(types(it), 'pointerdown', is);
	}
	// What is dragged and has no menu of its own says so where it is made.
	const marks = {
		'../src/ui/sceneeditor.js': 'scene-edit-canvas', '../src/ui/sceneview.js': 'scene-canvas', '../src/ui/profileview.js': 'profile-canvas',
		'../src/ui/canvasbar.js': 'canvas-bar', '../src/ui/modal.js': 'modal-head', '../index.html': 'pane-grip',
	};
	for (const [file, name] of Object.entries(marks)) {
		const at = source(file).split('\n').find((l) => new RegExp(`(className: '|class=")${name}['"]`).test(l));
		assert(at?.includes('data-no-menu'), `${name}: ${at}`);
	}
}));

test('a browser that makes a right-click of a held finger itself is left to it, and one that does it late is not heard twice', () => withPage(({ page, thing, finger, wait }) => {
	longPresses(page);
	const block = thing([], { answers: true });
	// Android's, a little before ours: what the finger had begun is dropped, and there is no second.
	finger(block, 'pointerdown', 40, 60);
	wait(HOLD_MS - 50);
	block.sent.length = 0;
	const theirs = finger(block, 'contextmenu', 40, 60);
	assert(!theirs.stopped, 'the browser’s own was swallowed');
	same(types(block), 'pointercancel contextmenu', 'the browser’s own');
	wait(HOLD_MS * 2);
	same(types(block), 'pointercancel contextmenu', 'and then ours too');
	assert(finger(block, 'click', 40, 60).stopped, 'the click after it');
	// After ours: the same press again.
	finger(block, 'pointerdown', 40, 60);
	wait(HOLD_MS);
	const again = finger(block, 'contextmenu', 40, 60);
	assert(again.stopped && again.defaultPrevented, 'the menu was opened twice');
	// And where nothing answered ours, what the browser makes of a held finger is its own.
	const words = thing();
	finger(words, 'pointerdown', 40, 60);
	wait(HOLD_MS);
	same(types(words), 'pointerdown pointercancel contextmenu', 'on a line of text');
	assert(!finger(words, 'contextmenu', 40, 60).defaultPrevented, 'marking text was refused');
	assert(!finger(words, 'click', 40, 60).stopped, 'a click was swallowed where no menu had opened');
	// A mouse's right-click is none of this.
	wait(5000);
	assert(!finger(block, 'contextmenu', 5, 5, { pointerType: 'mouse' }).stopped, 'a mouse’s');
}));

test('a finger that has opened a menu marks no text until it is lifted, and what was marked under it is let go', () => {
	const root = new Set();
	let marked = 1;
	withPage(({ page, thing, finger, wait }) => {
		longPresses(page);
		const cell = thing([], { answers: true });
		finger(cell, 'pointerdown', 40, 60);
		assert(!root.has('is-resting') && marked === 1, 'before there is a menu');
		wait(HOLD_MS);
		assert(root.has('is-resting') && marked === 0, `under the menu: ${[...root]}, ${marked} marked`);
		// Another finger lifted is not this one.
		finger(cell, 'pointerup', 90, 60, { pointerId: 2, isPrimary: false });
		assert(root.has('is-resting'), 'another finger ended it');
		finger(cell, 'pointerup', 40, 60);
		assert(!root.has('is-resting'), 'once it is lifted');
		// Where nothing answered, the browser marks what it does.
		marked = 1;
		const words = thing();
		finger(words, 'pointerdown', 40, 60);
		wait(HOLD_MS);
		assert(!root.has('is-resting') && marked === 1, 'on a line of text');
		// Lifted unseen, it ends with the next press.
		finger(cell, 'pointerdown', 40, 60);
		wait(HOLD_MS);
		finger(words, 'pointerdown', 10, 10);
		assert(!root.has('is-resting'), 'at the next press');
	}, {
		document: { documentElement: { classList: { toggle: (name, on) => { if (on) root.add(name); else root.delete(name); } } } },
		getSelection: () => ({ removeAllRanges: () => { marked = 0; } }),
	});
	assert(/^\.is-resting \{ -webkit-user-select: none; user-select: none; /m.test(source('../css/app.css')), 'the stylesheet does not know it');
});

// --- one finger that reads, two that bring closer ----------------------------------------

test('a tap reads what is under it, and so does a finger drawn sideways; what was said stays until the next press', () => withPage(({ page, thing, finger }) => {
	const canvas = thing();
	const said = [];
	pointed(canvas, { point: (ev) => said.push(ev.clientX), away: () => said.push('away') });
	const next = (x) => { const ev = new Ev('pointerdown', { clientX: x }); page.tell(ev); };
	// Put down, nothing yet: it may be the page that is moved.
	finger(canvas, 'pointerdown', 50, 50);
	same(said, [], 'before it is lifted');
	finger(canvas, 'pointerup', 51, 50);
	same(said, [51], 'a tap');
	finger(canvas, 'pointerleave', 51, 50);
	same(said, [51], 'once lifted');
	next(300);
	same(said, [51, 'away'], 'a press elsewhere');
	next(300);
	same(said, [51, 'away'], 'and another');
	// Drawn sideways: from where it is clearly on its way.
	said.length = 0;
	finger(canvas, 'pointerdown', 50, 50);
	for (const x of [55, 59, 61, 70, 90]) finger(canvas, 'pointermove', x, 50);
	finger(canvas, 'pointerup', 90, 50);
	same(said, [61, 70, 90], 'drawn along');
	// Another finger's moves are not this one's, and a press the browser takes for its scrolling says nothing.
	said.length = 0;
	finger(canvas, 'pointerdown', 50, 50);
	same(said, ['away'], 'the press that ends the last');
	finger(canvas, 'pointermove', 90, 50, { pointerId: 2, isPrimary: false });
	finger(canvas, 'pointercancel', 52, 70);
	same(said, ['away'], 'called off');
	// A mouse is somewhere all the time.
	said.length = 0;
	finger(canvas, 'pointermove', 12, 50, { pointerType: 'mouse' });
	finger(canvas, 'pointerleave', 12, 50, { pointerType: 'mouse' });
	same(said, [12, 'away'], 'a mouse');
}));

test('two fingers: what was between them stays between them, as much larger as they are further apart', () => {
	const g = pinchOf([[0, 0], [100, 0]], [[20, 10], [220, 10]]);
	same(g, { from: { x: 50, y: 0 }, to: { x: 120, y: 10 }, by: 2 }, 'apart and moved');
	near(pinchOf([[0, 0], [30, 40]], [[0, 0], [15, 20]]).by, 0.5, 1e-12, 'together');
	// On top of one another they give no scale to blow up.
	assert(Number.isFinite(pinchOf([[5, 5], [5, 5]], [[0, 0], [90, 0]]).by), 'two in one place');
});

test('two fingers on a panel that scrolls under one: each step of theirs, none of the page’s own enlarging, and nothing for one', () => withPage(({ thing }) => {
	const panel = thing();
	const other = thing();
	const steps = [];
	pinches(panel, (g) => steps.push([g.by, g.to.x]));
	const touch = (type, ...at) => {
		const ev = new Ev(type, { touches: at.map(([x, on = panel]) => ({ clientX: x, clientY: 0, target: on })) });
		panel.tell(ev);
		return ev;
	};
	assert(!touch('touchstart', [10]).defaultPrevented && !touch('touchmove', [60]).defaultPrevented, 'one finger was kept from scrolling');
	assert(touch('touchstart', [0], [100]).defaultPrevented, 'the page may enlarge itself');
	assert(touch('touchmove', [0], [200]).defaultPrevented, 'and go on');
	touch('touchmove', [0], [400]);
	same(steps, [[2, 100], [2, 200]], 'step by step');
	// One lifted: over, whatever the other does, until there are two again.
	touch('touchend', [0]);
	assert(!touch('touchmove', [90]).defaultPrevented, 'the one left');
	touch('touchstart', [0], [50, other]);
	touch('touchmove', [0], [90, other]);
	assert(steps.length === 2, 'a finger on something else counted');
}));

test('the menu’s press is named for what is at hand, and the (i) says what a finger does where there is a screen to touch', () => {
	const having = (...yes) => ({ more: { matchMedia: (q) => ({ matches: yes.includes(q) }) } });
	const headings = (key) => panelTopic(key).sections.map((s) => s.heading);
	onPage(() => {
		same([menuPress(), menuPressed(), canTouch()], ['Right-click', 'right-click', false], 'a mouse');
		for (const key of ['tree', 'chart', 'canvasbar']) assert(!headings(key).includes('With a finger'), key);
	}, having());
	// A laptop with a touch screen: both.
	onPage(() => {
		same([menuPress(), canTouch()], ['Right-click', true], 'both');
		for (const key of ['tree', 'chart', 'canvasbar']) assert(headings(key).includes('With a finger'), key);
	}, having('(any-pointer: coarse)'));
	onPage(() => {
		same([menuPress(), menuPressed(), canTouch()], ['Hold a finger on', 'hold a finger on', true], 'a phone');
	}, having('(any-pointer: coarse)', '(pointer: coarse)'));
});

// --- the diagram ---------------------------------------------------------------------------

/** A diagram without a page: what it selects and how it stands, and no drawing. */
function diagram(more = {}) {
	const done = [];
	const g = Object.assign(Object.create(GraphEditor.prototype), {
		project: { model: {} }, camera: { x: 0, y: 0, k: 1 }, drag: null, connect: null, fingers: new Map(), several: false,
		picked: new Set(), pickedShapes: new Set(),
		root: { setPointerCapture() {}, focus() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }), querySelectorAll: () => [], contains: () => true },
		overlay: { querySelector: () => null },
		hint: { hidden: true },
		_shieldFor() {}, _applyView() {}, render() {}, _minZoom: () => 0.02,
		_dragMembers: () => [],
		_underFinger: (ev) => ev.target,
		_select(name) { done.push(`select ${name}`); this.picked = new Set(name == null ? [] : [name]); },
		_pickToggle(name) { done.push(`toggle ${name}`); if (!this.picked.delete(name)) this.picked.add(name); },
		...more,
	});
	const on = (what) => ({ closest: (selector) => what?.[selector] ?? null });
	const block = (name) => on({ '.gnode': { dataset: { name } } });
	const press = (type, x, y, target = on(null), extra = {}) => g[type]({
		pointerType: 'touch', isPrimary: true, pointerId: 1, button: 0, clientX: x, clientY: y, target, ...extra,
	});
	/** Down on something, along, and up. */
	const go = (target, ...along) => {
		const [[x, y], ...rest] = along;
		press('_onDown', x, y, target);
		for (const [u, v] of rest) press('_onMove', u, v);
		press('_onUp', ...along.at(-1));
	};
	return { g, done, on, block, press, go };
}

test('on the diagram a finger moves the view from anywhere, and a tap picks: a block is picked before it is moved', () => {
	const { g, done, block, press, go } = diagram();
	// From a block nobody has picked, which stays where it is.
	go(block('Lake'), [100, 100], [104, 100], [120, 100], [160, 130]);
	assert(done.length === 0 && !g.drag, done.join());
	// From where the finger was clearly on its way: it does not jump by what it trembled.
	same([g.camera.x, g.camera.y], [40, 30], 'the view');
	// A tap, trembling a little.
	go(block('Lake'), [100, 100], [105, 103]);
	same(done, ['select Lake'], 'a tap');
	same([g.camera.x, g.camera.y], [40, 30], 'the view after a tap');
	// It is picked now: the same drag has hold of it.
	press('_onDown', 100, 100, block('Lake'));
	assert(g.drag?.kind === 'node' && g.drag.name === 'Lake', JSON.stringify(g.drag));
	g.drag = null;
	// A tap on nothing lets go.
	go(undefined, [300, 200]);
	same(done, ['select Lake', 'select null'], 'a tap on nothing');
	// A mouse has a block at once, as ever.
	press('_onDown', 100, 100, block('Mire'), { pointerType: 'mouse' });
	assert(g.drag?.kind === 'node' && g.drag.name === 'Mire', 'by mouse');
});

test('Select several: a tap adds a block or takes it out, a drag on the background draws a box, and the bar’s button follows', () => {
	const told = [];
	const { g, done, block, press, go } = diagram({ bar: { syncSeveral() { told.push(g.several); } } });
	g.setSeveral(true);
	go(block('Lake'), [100, 100]);
	go(block('Mire'), [200, 100]);
	same([...g.picked], ['Lake', 'Mire'], 'two taps');
	go(block('Lake'), [100, 100]);
	same([...g.picked], ['Mire'], 'and a third on the first');
	assert(done.every((d) => d.startsWith('toggle')), done.join());
	press('_onDown', 300, 200);
	assert(g.drag?.kind === 'marquee', `${g.drag?.kind} on the background`);
	g.drag = null;
	g.setSeveral(false);
	same(told, [true, false], 'the bar');
	go(block('Lake'), [100, 100]);
	same([...g.picked], ['Lake'], 'one again');
});

test('two fingers on the diagram: the view follows both, what the first had begun is put back, and it goes on with the one that is left', () => {
	const { g, done, block, press } = diagram();
	const second = { pointerId: 2, isPrimary: false };
	let back = 0;
	// The first has hold of a picked block and has moved it.
	g.picked.add('Lake');
	press('_onDown', 100, 100, block('Lake'));
	Object.assign(g.drag, { moved: true, undo: () => { back++; } });
	press('_onDown', 200, 100, undefined, second);
	assert(back === 1 && g.drag?.kind === 'pinch', `${back} put back, ${g.drag?.kind}`);
	// Twice as far apart, about what was between them, which is where they are now.
	press('_onMove', 50, 120);
	press('_onMove', 250, 120, undefined, second);
	near(g.camera.k, 2, 1e-9, 'the zoom');
	const between = (150 - g.camera.x) / g.camera.k;
	near(between, 150, 1e-9, 'what was between them');
	near((120 - g.camera.y) / g.camera.k, 100, 1e-9, 'and across');
	// One lifted: the other goes on moving the view, and nothing is selected when it goes too.
	const at = { ...g.camera };
	press('_onUp', 250, 120, undefined, second);
	press('_onMove', 80, 150);
	near(g.camera.x - at.x, 30, 1e-9, 'the one left');
	press('_onUp', 80, 150);
	assert(!g.drag && !g.fingers.size && done.length === 0, done.join());
	// A finger whose lifting never came is not one of two the next time.
	g.fingers.set(9, [0, 0]);
	press('_onDown', 10, 10);
	same([...g.fingers.keys()], [1], 'fingers held to be down');
	assert(g.drag?.kind === 'pan', g.drag?.kind);
});

test('a finger means the handle within its reach, the line or block beside it on nothing, and a port only of what is picked', () => {
	const at = (x, y, w = 10, h = 10, more = {}) => ({
		getBoundingClientRect: () => ({ left: x - w / 2, top: y - h / 2, width: w, height: h }), closest: () => null, dataset: {}, ...more,
	});
	const node = at(100, 100, 80, 40);
	node.closest = (s) => (s.split(',').some((x) => x.trim() === '.gnode') ? node : null);
	const nothing = at(0, 0);
	const grip = at(140, 120);
	let handles = [grip];
	const line = { closest: (s) => (s.includes('[data-edge]') ? line : null) };
	let under = [];
	const { g } = diagram({ _underFinger: GraphEditor.prototype._underFinger });
	Object.assign(g.root, { querySelectorAll: () => handles });
	onPage(() => {
		const on = (x, y, target) => g._underFinger({ clientX: x, clientY: y, target });
		assert(on(128, 112, node) === grip, 'a corner’s grip, from inside the block');
		assert(on(104, 102, node) === node, 'the middle of the block is the block');
		assert(on(150, 130, nothing) === grip, 'the grip, from outside');
		assert(on(180, 160, nothing) === nothing, 'out of its reach');
		handles = [];
		// Beside a line, which is thinner than a finger.
		under = [[200, 60]];
		assert(on(200, 50, nothing) === line, 'the line beside it');
		under = [];
		assert(on(200, 50, nothing) === nothing, 'where there is none');
		// The port of a block that is not picked is the block.
		const port = at(140, 100);
		port.closest = (s) => (s === '[data-port]' ? port : s.split(',').some((x) => x.trim() === '.gnode') ? node : null);
		assert(on(140, 100, port) === node, 'a port of what is not picked');
		g.picked.add('Lake');
		g._nodeEl = () => ({ querySelector: () => port });
		assert(on(136, 100, port) === port, 'a port of what is');
		// Seen from afar a block's port and its grips are a few pixels apart: the port, unless the finger is on a grip.
		port.dataset.port = 'Lake';
		const corner = at(140, 108);
		handles = [corner];
		assert(on(145, 105, nothing) === port, 'between the two');
		assert(on(141, 110, nothing) === corner, 'on the grip');
	}, { more: { document: { elementFromPoint: (x, y) => (under.some(([u, v]) => Math.hypot(u - x, v - y) < 3) ? line : null) } } });
});

test('a diagram that was seen whole is seen whole again when a phone is turned, and one looked at closely stays as it is', () => {
	const g = Object.assign(Object.create(GraphEditor.prototype), {
		camera: { x: 20, y: 10, k: 0.5 }, _extentNow: () => ({ x0: 0, y0: 0, x1: 600, y1: 400 }),
	});
	assert(g._wholeIn({ w: 390, h: 300 }), 'all of it is in view');
	assert(!g._wholeIn({ w: 300, h: 300 }), 'its right edge is not');
	g.camera.x = -20;
	assert(!g._wholeIn({ w: 390, h: 300 }), 'its left edge is not');
	g._extentNow = () => null;
	assert(!g._wholeIn({ w: 390, h: 300 }), 'an empty one has nothing to be seen');
});

// --- the chart --------------------------------------------------------------------------------

/** A chart of a few lines without a canvas, its plot 300 by 200 from (50, 20). */
function chart(lines = 2, more = {}) {
	const t = Float64Array.from({ length: 11 }, (_, i) => i * 10);
	const c = Object.create(TimeChart.prototype);
	Object.assign(c, {
		data: { t, series: Array.from({ length: lines }, (_, k) => ({ label: `s${k}`, values: t })) },
		plot: { x: 50, y: 20, w: 300, h: 200 }, zoom: null, xLog: false, yLog: false, near: [], hover: null, drag: null,
		fingers: new Map(), _finger: null, _pinch: null, hasLegend: false, axisX: true,
		canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }), setPointerCapture() {} },
		tooltip: { hidden: true },
		sx: (v) => 50 + v * 3, ix: (x) => (x - 50) / 3,
		draw() {}, _scheduleDraw() {}, _moved() {}, _positionTooltip() {}, _showTooltip() { this.tooltip.hidden = false; },
	}, more);
	c._unread = () => { globalThis.window.removeEventListener('pointerdown', c._unread, true); c._forgetHover(); };
	return c;
}

test('a finger on the chart reads the time under it, drawn sideways takes the readout along, and leaves it until the next press', () => withPage(({ page, finger, thing }) => {
	const picked = [];
	const c = chart(2, { onPick: (i) => picked.push(i) });
	const canvas = Object.assign(thing(), { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }), setPointerCapture() {} });
	c.canvas = canvas;
	for (const [type, fn] of [['pointerdown', '_onDown'], ['pointermove', '_onMove'], ['pointerup', '_onUp'], ['pointercancel', '_onUp'], ['pointerleave', '_onLeave']]) {
		canvas.addEventListener(type, (ev) => c[fn](ev));
	}
	finger(canvas, 'pointerdown', 110, 100);
	assert(c.hover === null && !picked.length, 'read before it was lifted');
	finger(canvas, 'pointerup', 111, 100);
	finger(canvas, 'pointerleave', 111, 100);
	same([c.hover, picked, c.tooltip.hidden], [2, [2], false], 'a tap');
	page.tell(new Ev('pointerdown', { clientX: 5, clientY: 5 }));
	same([c.hover, c.tooltip.hidden], [null, true], 'after a press elsewhere');
	// Drawn along: read all the way, and no time is picked.
	finger(canvas, 'pointerdown', 110, 100);
	finger(canvas, 'pointermove', 114, 100);
	assert(c.hover === null, 'a finger that trembles');
	finger(canvas, 'pointermove', 200, 100);
	assert(c.hover === 5, `${c.hover}`);
	finger(canvas, 'pointermove', 291, 100);
	finger(canvas, 'pointerup', 291, 100);
	same([c.hover, picked, c.zoom], [8, [2], null], 'drawn along');
	// Called off -- by a menu, by the browser: nothing is read.
	finger(canvas, 'pointerdown', 110, 100);
	finger(canvas, 'pointercancel', 110, 100);
	same([c.hover, picked], [null, [2]], 'called off');
}));

test('two fingers zoom the chart along the axis they are drawn apart along, about what is between them, and move it as they move', () => withPage(({ thing }) => {
	const c = chart(1);
	const canvas = Object.assign(thing(), { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }), setPointerCapture() {} });
	c.canvas = canvas;
	const send = (fn, id, x, y) => c[fn](new Ev(fn, { pointerType: 'touch', pointerId: id, isPrimary: id === 1, clientX: x, clientY: y }));
	const was = c._range();
	const two = (a, b) => { send('_fingerDown', 1, ...a); send('_fingerDown', 2, ...b); };
	const to = (a, b) => { send('_fingerMoved', 1, ...a); send('_fingerMoved', 2, ...b); };
	// Side by side at the same height, twice as far apart: the time axis alone.
	two([150, 120], [250, 120]);
	to([100, 120], [300, 120]);
	near(c.zoom.xMin, 25, 1e-9, 'from');
	near(c.zoom.xMax, 75, 1e-9, 'to');
	near(c.zoom.yMin, was.yMin, 1e-9, 'the value axis from');
	near(c.zoom.yMax, was.yMax, 1e-9, 'the value axis to');
	// Lifted, the one that is left reads nothing.
	send('_fingerUp', 2, 300, 120);
	send('_fingerMoved', 1, 160, 120);
	assert(c.hover === null, 'the one left read the chart');
	send('_fingerUp', 1, 160, 120);
	assert(c.hover === null && !c.fingers.size, 'and lifted');
	// One over the other: the value axis alone, and up is more.
	c.zoom = null;
	two([200, 170], [200, 70]);
	to([200, 220], [200, 20]);
	near(c.zoom.xMin, was.xMin, 1e-9, 'the time axis from');
	near(c.zoom.xMax, was.xMax, 1e-9, 'the time axis to');
	near((c.zoom.yMax - c.zoom.yMin) / (was.yMax - was.yMin), 0.5, 1e-9, 'half as much of it');
	send('_fingerUp', 2, 0, 0);
	send('_fingerUp', 1, 0, 0);
	// Moved together: along with them, no closer.
	c.zoom = null;
	two([150, 120], [250, 120]);
	to([180, 120], [280, 120]);
	near(c.zoom.xMin, -10, 1e-9, 'moved from');
	near(c.zoom.xMax, 90, 1e-9, 'moved to');
	// Close together at the start: no zoom while they tremble, and none by a jump, but one by as much
	// as they go on from there. From twenty apart about 110, then a hundred, and back.
	const far = (gap) => { to([200 - gap / 2, 120], [200 + gap / 2, 120]); const r = c._range(); return (r.xMax - r.xMin) / 100; };
	c.zoom = null;
	two([190, 120], [210, 120]);
	same([10, 30, 40].map(far), [1, 1, 1], 'close together');
	near(far(44), 40 / 44, 1e-9, 'and a little further');
	near(far(100), 0.4, 1e-9, 'and as far as they go');
	near(far(20), 1, 1e-9, 'and back');
}));

test('a chart names its lines at their ends, unless it is narrow and its legend does; and a low one has the title of time beside the axis', () => {
	const names = (lines, w, hasLegend) => chart(lines, { hasLegend })._namesLines(w);
	assert(names(2, 900, true) && names(2, 900, false), 'on a wide one');
	assert(names(1, 300, false), 'on a narrow one with no legend to do it');
	assert(!names(2, 300, true), 'on a narrow one with a legend');
	assert(!names(9, 900, true) && !names(0, 900, true), 'too many, or none');
	const beside = (w, h, axisX = true) => chart(1, { axisX })._titleBeside(w, h);
	assert(beside(800, 120), 'low and wide');
	assert(!beside(800, 400) && !beside(300, 120) && !beside(800, 120, false), 'high, narrow, or with its time axis on the panel below');
	// The legend of a picture lists what the picture does not name itself.
	same(chart(2, { hasLegend: true, refs: { limits: [], data: [] } })._legendEntries(300).map((e) => e.label), ['s0', 's1'], 'a narrow picture');
	same(chart(2, { hasLegend: true, refs: { limits: [], data: [] } })._legendEntries(900).map((e) => e.label), [], 'a wide one');
});

test('a stack of charts names every line itself only when each of its panels does', () => {
	const stack = (...named) => Object.assign(Object.create(ChartStack.prototype), { panels: named.map((n) => ({ chart: { named: n } })) });
	assert(stack(true, true).namesLines() && !stack(true, false).namesLines(), 'all or not');
	assert(!stack().namesLines(), 'nothing drawn names nothing');
});

// --- the window ---------------------------------------------------------------------------------

/** What a window has to say of its size, and a page's root to say it on. */
function sized(run) {
	const root = new Set();
	const asked = [];
	let small = false;
	let narrow = false;
	const query = { get matches() { return small; }, addEventListener: (_, fn) => asked.push(fn) };
	const frames = [];
	const seen = [];
	class Watch {
		constructor(fn) { this.fn = fn; this.of = null; seen.push(this); }

		observe(node) { this.of = node; }

		disconnect() { this.of = null; }
	}
	onPage(() => run({
		root,
		turn(to, { upright = true } = {}) { small = to; narrow = to && upright; for (const fn of asked) fn(); },
		frame() { for (const fn of frames.splice(0)) fn(); },
		watching: (node) => seen.filter((w) => w.of === node).length,
	}), {
		more: {
			document: { documentElement: { classList: { toggle: (name, on) => { if (on) root.add(name); else root.delete(name); } } } },
			matchMedia: (q) => (q === SMALL_WINDOW ? query : { matches: q === NARROW_WINDOW && narrow }),
			requestAnimationFrame: (fn) => frames.push(fn),
			ResizeObserver: Watch, MutationObserver: Watch,
		},
	});
}

test('a small window is said to be one at the start and whenever that changes, and the panel covers the work only upright', () => sized(({ root, turn }) => {
	const told = [];
	watchCompact((small, first) => told.push([small, first]));
	same([told, isCompact(), root.has('is-compact')], [[[false, true]], false, false], 'at the start');
	turn(true);
	same([told.at(-1), isCompact(), root.has('is-compact'), drawerCovers()], [[true, false], true, true, true], 'a phone upright');
	turn(true, { upright: false });
	assert(isCompact() && !drawerCovers(), 'on its side the panel is beside the work');
	turn(false);
	same([told.at(-1), isCompact(), root.has('is-compact')], [[false, false], false, false], 'a desk again');
}));

test('the script and the stylesheet mean the same window, and an app’s phone is as narrow', () => {
	same(SMALL_WINDOW, '(max-width: 640px), (max-height: 500px) and (max-width: 1000px)', 'when a window is small');
	assert(SMALL_WINDOW.startsWith(NARROW_WINDOW), NARROW_WINDOW);
	assert(source('../src/ui/apprun.js').includes(`'${NARROW_WINDOW}'`), 'an app changes at another width');
	const css = source('../css/app.css');
	const from = css.indexOf('/* --- a small window: the editor on a phone');
	const to = css.indexOf('/* A phone: one column, the parts in reading order');
	assert(from > 0 && to > from, 'the stylesheet’s part for a small window is not where it was');
	const part = css.slice(from, to).replace(/\/\*[\s\S]*?\*\//g, '');
	const widths = [...part.matchAll(/\((?:max|min)-(?:width|height): (\d+)px\)/g)].map((m) => Number(m[1]));
	assert(widths.length >= 2 && widths.every((w) => w === 640 || w === 641), `the widths it changes at: ${widths}`);
	// Everything in it is for a small window, a finger or a screen without a pointer to hover. A desk
	// gets two things of it: what a touch means on a drawing, and that the header's strip is no box there.
	const parts = (head) => {
		const out = [''];
		let deep = 0;
		for (const c of head) {
			if (c === ',' && !deep) { out.push(''); continue; }
			deep += c === '(' ? 1 : c === ')' ? -1 : 0;
			out[out.length - 1] += c;
		}
		return out.map((one) => one.trim());
	};
	let depth = 0;
	for (const m of part.matchAll(/([^{};]*)([{}])/g)) {
		if (m[2] === '}') { depth--; continue; }
		const says = part.slice(m.index + m[0].length, part.indexOf('}', m.index)).trim();
		for (const one of depth || m[1].trim().startsWith('@') ? [] : parts(m[1])) {
			assert(one.startsWith('.is-compact') || one === '.is-resting' || /^touch-action: [\w -]+;$/.test(says)
				|| (one === '.head-strip' && says === 'display: contents;'), `${one} { ${says} } is a rule for every window`);
		}
		depth++;
	}
});

test('a bar that slides says at which end there is more of it, in a small window only', () => sized(({ turn, frame, watching }) => {
	const row = Object.assign(new Listening(), {
		scrollWidth: 700, clientWidth: 390, scrollLeft: 0, said: new Set(),
	});
	row.classList = { toggle: (name, on) => { if (on) row.said.add(name); else row.said.delete(name); } };
	const says = () => { frame(); return [...row.said].sort().join(); };
	watchCompact(() => {});
	slide(row);
	slide(row);
	assert(says() === '' && watching(row) === 0, `on a desk: ${says()}, looked at ${watching(row)} times over`);
	turn(true);
	assert(says() === 'runs-on-after' && watching(row) === 2, `at its start: ${says()}`);
	row.scrollLeft = 100;
	row.tell(new Ev('scroll'));
	assert(says() === 'runs-on-after,runs-on-before', `in the middle: ${says()}`);
	row.scrollLeft = 309.6;
	row.tell(new Ev('scroll'));
	assert(says() === 'runs-on-before', `at its end, but for rounding: ${says()}`);
	turn(false);
	assert(says() === '' && watching(row) === 0 && !row.on.get('scroll').length, 'on a desk again');
}));

test('a button of a sliding bar is brought into sight with a little of the next one, and nothing is moved on a desk', () => sized(({ turn }) => {
	const strip = { scrollLeft: 50, getBoundingClientRect: () => ({ left: 0, right: 390 }) };
	const button = (left, right) => ({ parentElement: strip, getBoundingClientRect: () => ({ left, right }) });
	watchCompact(() => {});
	slideTo(button(380, 460));
	assert(strip.scrollLeft === 50, 'moved on a desk');
	turn(true);
	slideTo(button(380, 460));
	assert(strip.scrollLeft === 50 + 460 - 362, `${strip.scrollLeft}`);
	slideTo(button(100, 180));
	assert(strip.scrollLeft === 148, 'one in sight was moved');
	slideTo(button(-60, 20));
	assert(strip.scrollLeft === 148 - 88, `${strip.scrollLeft}`);
	slideTo(null);
	turn(false);
}));

// --- a phone's own ways -------------------------------------------------------------------------

test('an iPhone and an iPad are told not to enlarge the page for a field, and nobody else is, nor a page that is not ours', () => {
	const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1', maxTouchPoints: 5 };
	const IPAD = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', maxTouchPoints: 5 };
	const MAC = { ...IPAD, maxTouchPoints: 0 };
	const ANDROID = { userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/150.0 Mobile Safari/537.36', maxTouchPoints: 5 };
	const page = (content = 'width=device-width, initial-scale=1') => {
		const line = { content };
		return { line, document: { querySelector: (q) => (q === 'meta[name="viewport"]' ? line : null) } };
	};
	const foreign = { get document() { throw new Error('of another origin'); } };
	const after = (nav, content) => {
		const [own, round] = [page(content), page(content)];
		keepScale(nav, [own, round]);
		keepScale(nav, [own, foreign]);
		same(own.line.content, round.line.content, 'the page and the one round it');
		return own.line.content;
	};
	const plain = 'width=device-width, initial-scale=1';
	same([IPHONE, IPAD, MAC, ANDROID].map((nav) => after(nav)), [`${plain}, maximum-scale=1`, `${plain}, maximum-scale=1`, plain, plain], 'told');
	same(after(IPHONE, `${plain}, maximum-scale=2`), `${plain}, maximum-scale=2`, 'one that says so itself');
	keepScale(IPHONE, [{ document: { querySelector: () => null } }]);
	keepScale(undefined, []);
	assert(source('../index.html').includes(`content="${plain}"`) && source('../src/ui/app.js').includes('\tkeepScale();\n'), 'the page has another line, or never says it');
});

/** A phone's window, 700 high, with the tool in a frame that fills it, and a keyboard that covers it from below. */
function keyboard(run, { framed = true } = {}) {
	const view = Object.assign(new Listening(), { height: 700, scale: 1, offsetTop: 0, pageTop: 0 });
	const moved = [];
	const root = { clientHeight: 700 };
	const outer = {
		visualViewport: view, innerHeight: 700, scrollY: 0, document: { documentElement: root },
		scrollBy: (_, by) => { moved.push(by); outer.scrollY += by; view.pageTop += by; view.offsetTop += by; },
	};
	outer.parent = outer;
	const doc = Object.assign(new Listening(), { activeElement: null, documentElement: root });
	const page = framed
		? { parent: outer, document: doc, frameElement: { getBoundingClientRect: () => ({ top: -outer.scrollY }) } }
		: Object.assign(outer, { document: doc });
	// In a page of its own what has moved is the page itself.
	const field = (top, bottom, typed = true) => ({
		matches: () => typed, getBoundingClientRect: () => ({ top: top - (framed ? 0 : outer.scrollY), bottom: bottom - (framed ? 0 : outer.scrollY) }),
	});
	withPage(({ wait }) => run({
		page, moved, wait,
		field: (...at) => { doc.activeElement = field(...at); },
		focus: () => doc.tell(new Ev('focusin')),
		keys(on) { view.height = on ? 370 : 700; view.tell(new Ev('resize')); },
		round: () => { page.parent = { get visualViewport() { throw new Error('of another origin'); } }; },
		view, outer,
	}));
}

test('what is typed in is moved out from under a phone’s keyboard, after the browser has had its time, and only then', () => {
	for (const framed of [true, false]) {
		keyboard(({ page, moved, wait, field, focus, keys, outer }) => {
			const stop = aboveKeyboard(page);
			field(540, 560);
			focus();
			wait(2000);
			same(moved, [], 'moved with no keyboard up');
			keys(true);
			same(moved, [], 'before the browser has had its time');
			wait(2000);
			// To twelve above the keyboard: 560 + 12 - 370.
			same(moved, [202], `the field under it, ${framed ? 'framed' : 'in a page of its own'}`);
			// In sight now, and so is one further up; one further down is not.
			focus();
			wait(2000);
			field(300, 320);
			focus();
			wait(2000);
			same(moved, [202], 'one in sight was moved');
			field(600, 620);
			focus();
			wait(2000);
			same(moved, [202, 60], 'the next one down');
			keys(false);
			wait(2000);
			same(moved, [202, 60], 'once the keyboard is away');
			assert(outer.scrollY === 262, `${outer.scrollY}`);
			stop();
			field(690, 700);
			keys(true);
			focus();
			wait(2000);
			same(moved, [202, 60], 'when it is over');
		}, { framed });
	}
	// A box higher than what is left keeps its first line; what is not typed in is left; Safari may have moved it itself.
	keyboard(({ page, moved, wait, field, keys }) => {
		aboveKeyboard(page);
		field(100, 690);
		keys(true);
		wait(2000);
		same(moved, [88], 'a high one');
	});
	keyboard(({ page, moved, wait, field, keys, outer }) => {
		aboveKeyboard(page);
		field(540, 560, false);
		keys(true);
		wait(2000);
		same(moved, [], 'a button');
		field(540, 560);
		keys(true);
		wait(100);
		outer.scrollBy(0, 250);
		moved.length = 0;
		wait(2000);
		same(moved, [], 'after the browser’s own');
	});
	// In a window that has room above the keyboard, the whole of it; in one that has not, the field.
	for (const [bottom, by] of [[660, 660 + 12 - 370], [690, 560 + 12 - 370]]) {
		keyboard(({ page, moved, wait, field, keys }) => {
			aboveKeyboard(page);
			field(540, 560);
			page.document.activeElement.closest = () => ({ getBoundingClientRect: () => ({ top: 330, bottom }) });
			keys(true);
			wait(2000);
			same(moved, [by], `in a window ${bottom - 330} high`);
		});
	}
	// Round it a page of somebody else's, or no such view at all: nothing is thrown.
	keyboard(({ page, round, moved, wait, field, focus }) => {
		round();
		page.visualViewport = null;
		aboveKeyboard(page)();
		field(540, 560);
		focus();
		wait(2000);
		same(moved, [], 'framed by another');
	});
	assert(source('../src/ui/app.js').includes('\taboveKeyboard();\n'), 'nothing asks for it');
});

test('what is typed in a one-line box, or as an equation, is not begun with a capital nor corrected by a phone, and prose is', () => {
	onPage(() => {
		const says = (n) => [n.getAttribute('autocapitalize'), n.getAttribute('autocorrect')];
		const off = ['none', 'off'];
		same([says(el('input', { type: 'text' })), says(el('input')), says(el('input', { type: 'search' }))], [off, off, off], 'a line of text');
		same([says(el('input', { type: 'checkbox' })), says(el('input', { type: 'number' })), says(el('textarea', { rows: 3 }))], [[null, null], [null, null], [null, null]], 'what is not');
		same(says(asTyped(el('textarea'))), off, 'a box that says so');
	});
	// The boxes of many lines that hold no prose are the ones in the letters of a listing.
	for (const file of readdirSync(new URL('../src/ui/', import.meta.url)).filter((f) => f.endsWith('.js'))) {
		for (const m of source(`../src/ui/${file}`).matchAll(/(asTyped\()?el\('textarea', \{([\s\S]*?)\n\t*\}\)/g)) {
			if (/readOnly: true/.test(m[2])) continue;
			assert(!!m[1] === /\bmono\b|scene-table-text/.test(m[2]), `${file}: ${m[0].slice(0, 120)}`);
		}
	}
	assert(/<textarea id="json"[^>]* autocapitalize="none" autocorrect="off"/.test(source('../index.html')), 'the JSON box');
});
