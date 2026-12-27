/**
 * Where the keyboard is, when what has it is drawn again, or read; and that it
 * is seen there.
 *
 * The forms, the lists and the rows of buttons here are drawn from the model
 * and drawn again when it has changed, rather than patched. The control that
 * had the keyboard goes with them, and a browser gives it to nothing then: the
 * next key does nothing, and somebody who works without a mouse begins again
 * from the top. So what draws them has the control found again, by what it is
 * called, and gives it the keyboard back (`keepKeyboard`, and `refresh` of a
 * window in ./modal.js).
 *
 * And a box is read when it is left, which a key pressed in it does not do.
 * ⌘Enter runs the model and ⌘S saves it, from a box being typed in as well, so
 * what is in the box is taken in before either, and the keyboard stays in it
 * (`takeTyped`). Without that the run and the file have the value from before,
 * under a box that shows the new one. Enter by itself in such a box is the same
 * (`enterTakes`).
 *
 * And what the keyboard comes to by Tab or an arrow is seen, all of it: a browser
 * leaves a control that shows in part where it is, and under a head that stays it
 * may show not at all (`keepInSight`).
 *
 * And it is not taken from somebody who is typing, by a window that opens because an
 * answer has come (`handsAreBusy`); nor is a button drawn again under the hand that holds
 * it (`isHeld`).
 */

import { isRunKey, ownId } from './parts.js';
import { typedNumber } from './readnum.js';

/** What can have the keyboard, in the order it stands on the page. */
export const FOCUSABLE = 'input, select, textarea, button, summary, a[href], [tabindex="0"]';

/** A box of one line that a value is typed in. One that searches is not: Enter there is no answer. */
export const TYPED = 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"], [type="search"])';

/** Whether something is there to be seen, scrolled to or not. */
export const isShown = (n) => (n.checkVisibility ? n.checkVisibility({ visibilityProperty: true }) : n.getClientRects().length > 0);

/** Whether Tab stops at a control, as it stands. */
export function isStop(n) {
	return n.tabIndex >= 0 && !n.disabled && (n.tagName !== 'A' || n.hasAttribute('href')) && isShown(n);
}

/**
 * What tells the controls of a form apart, the surest first: the id it was
 * given, its name to a screen reader, its name in the form, and for what is
 * pressed, what it says.
 */
const CALLED = [
	ownId,
	(n) => n.getAttribute('aria-label') || n.labels?.[0]?.textContent.trim(),
	(n) => n.getAttribute('name'),
	(n) => (/^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) ? '' : (n.textContent ?? '').trim().slice(0, 120)),
];

/**
 * How to find a control again after what is around it has been drawn anew: by
 * what it is called, and by which it is of those that are called the same.
 * Null where the keyboard is not in there.
 */
export function focusKey(body, active) {
	if (!active || active === body || !body.contains(active)) return null;
	// Tab passes some that the arrow keys go between, as the blocks of the diagram.
	const among = active.matches(FOCUSABLE) ? FOCUSABLE : `${FOCUSABLE}, [tabindex]`;
	const all = [...body.querySelectorAll(among)];
	return {
		among,
		called: CALLED.map((by) => {
			const name = by(active);
			return name ? { name, nth: all.filter((n) => by(n) === name).indexOf(active) } : null;
		}),
		at: all.indexOf(active),
		// Whether it is by keys that somebody is there: what was pressed with a
		// mouse has the keyboard in some browsers, and a neighbour given it
		// would answer to the next Enter.
		byKeys: active.matches(':focus-visible'),
		// A textarea's too: an equation is typed in one (see ./equationbox.js).
		caret: typeof active.selectionStart === 'number'
			&& /^(text|search|number|textarea|)$/.test(active.type ?? '')
			? [active.selectionStart, active.selectionEnd] : null,
	};
}

/** The nearest to a place that Tab stops at, what comes after it first. */
function nearest(all, at) {
	for (let d = 0; d <= all.length; d++) {
		for (const k of [at + d, at - d]) if (all[k] && isStop(all[k])) return all[k];
	}
	return null;
}

/**
 * Gives it the keyboard, and the caret where it was. Where nothing is called
 * that any more, what stands nearest to where it stood has it, for somebody who
 * is there by keys: the × of the next row, once one has been taken away.
 *
 * @param {Element} body
 * @param {object} key  what `focusKey` said of it
 * @param {Element|null} [instead]  what has it, rather than the nearest, where
 *   nothing is called that any more
 * @returns {boolean} whether something has it
 */
export function refocus(body, key, instead = null) {
	const all = [...body.querySelectorAll(key.among)];
	const has = (n) => { n?.focus({ preventScroll: true }); return !!n && document.activeElement === n && !nobodyHasIt(); };
	for (const [k, by] of CALLED.entries()) {
		const had = key.called[k];
		const like = had ? all.filter((n) => by(n) === had.name) : [];
		if (!like.length) continue;
		// The last of several that is gone leaves it to the one before.
		const next = like[had.nth] ?? like.at(-1);
		if (!has(next)) break;
		if (key.caret && typeof next.setSelectionRange === 'function') {
			try { next.setSelectionRange(key.caret[0], key.caret[1]); } catch { /* not a text field */ }
		}
		return true;
	}
	return has(instead) || (key.byKeys && has(nearest(all, key.at)));
}

/**
 * The row that stands where another did, once a tree has been drawn again: that row
 * itself, or where it has gone the nearest below it that has not, or else above it.
 *
 * @template {{key: string}} T
 * @param {Array<{key: string}>} was  the rows before, in order
 * @param {number} at                 which of them; -1 for none
 * @param {T[]} now                   the rows there are
 * @returns {T|null}
 */
export function standsFor(was, at, now) {
	if (at < 0) return null;
	const there = new Map(now.map((r) => [r.key, r]));
	const key = [...was.slice(at), ...was.slice(0, at).reverse()].map((r) => r.key).find((k) => there.has(k));
	return there.get(key) ?? null;
}

/** The part of the page a control is in, which stands while what is in it is drawn again. */
export const partOf = (node) => node?.closest?.('dialog, #sidebar, [role="tabpanel"], header, footer') ?? document.body;

/**
 * What has the keyboard where nothing near what had it can: the contents of the
 * window it was in, which hear Escape, and on the page the tab in front.
 */
export function toItsPlace(part) {
	const to = part.closest?.('dialog')?.querySelector('.modal-body') ?? document.querySelector('.tab[aria-selected="true"]');
	to?.focus({ preventScroll: true });
}

/**
 * Whether nothing on the page has the keyboard: what had it is gone, is hidden,
 * or has let go of it. Safari leaves it with what is hidden until the page is
 * drawn, and gives it to nothing then.
 */
export function nobodyHasIt() {
	const on = document.activeElement;
	return !on || on === document.body || !isShown(on);
}

/**
 * Said of a part of the page that is about to be drawn again: what has the
 * keyboard in it has it again when it is.
 *
 * Once whoever draws is done with all of it: one press may draw three rows, and
 * its own twice. And not where something else has been given the keyboard
 * meanwhile, as a window that opens is.
 *
 * @param {Element|null} host  what holds the part, and is not drawn again itself
 */
export function keepKeyboard(host) {
	const had = host && focusKey(host, document.activeElement);
	if (!had) return;
	const back = () => { if (owed.delete(back) && nobodyHasIt() && !refocus(host, had) && had.byKeys) toItsPlace(host); };
	owed.add(back);
	queueMicrotask(back);
}

/** What parts drawn again in this turn have still to give back. */
const owed = new Set();

/** Has it given back now, for what asks who has the keyboard in the same turn as a part is drawn again. */
export function keyboardBack() {
	for (const back of [...owed]) back();
}

/**
 * The keyboard, lent to what opens in front of the page: a window, a menu. What
 * has it now has it again when that goes.
 *
 * Drawn again meanwhile, as the row of a tree is by an edit made in the window,
 * it is found by what it is called. A block on the diagram that is not there
 * under its name any more -- put in a group, given another, taken away by a step
 * back -- leaves the keyboard to the diagram, which has the keys, as an edit made
 * on the diagram itself does: the nearest block would open its own settings at
 * the next Enter.
 *
 * Safari gives a button no keyboard when it is pressed with the mouse, and then
 * nothing has it to lend. What was pressed is lent it from all the same, and has
 * it if keys were used in what opened. Where they were not, it is still the one
 * pressed last, for a window that opens as a menu goes.
 *
 * A button in a row of a tree, which Tab passes, may be out only while the pointer
 * is on the row, as the star of an endpoint is, and can then not have it back. The
 * row can.
 *
 * @returns {(how?: FocusOptions) => void} gives it back
 */
export function lendKeyboard() {
	// What it is opened from may be drawn again in this very turn, by the press
	// that opens it.
	keyboardBack();
	const byPress = nobodyHasIt() && pressedLast?.isConnected ? pressedLast : null;
	const had = byPress ?? (document.activeElement instanceof Element ? document.activeElement : null);
	const from = (had?.tabIndex < 0 && had.closest('[role="treeitem"]')) || had;
	const part = partOf(from);
	const called = focusKey(part, from);
	const canvas = from?.closest('svg[tabindex="0"]') ?? null;
	return (how) => {
		if (byPress && pressedLast) pressedLast = byPress;
		else if (from?.isConnected) {
			from.focus(how);
			// It is out of sight now, on a tab that is not in front any more.
			if (from !== document.body && nobodyHasIt()) toItsPlace(part);
		} else if (called && part.isConnected) {
			// Keys used in what opened are as good as keys used before it.
			const byKeys = called.byKeys || !pressedLast;
			if (!refocus(part, { ...called, byKeys }, canvas) && byKeys) toItsPlace(part);
		}
	};
}

/** The two ways a box scrolls: its edges, the room in it, what moves it, and what the stylesheet says of it. */
const WAYS = [
	{ from: 'left', to: 'right', edge: 'clientLeft', room: 'clientWidth', all: 'scrollWidth', at: 'scrollLeft', scrolls: 'overflowX', before: 'scrollPaddingLeft', after: 'scrollPaddingRight' },
	{ from: 'top', to: 'bottom', edge: 'clientTop', room: 'clientHeight', all: 'scrollHeight', at: 'scrollTop', scrolls: 'overflowY', before: 'scrollPaddingTop', after: 'scrollPaddingBottom' },
];

/** What is kept free beside a control, in pixels: the line round what has the keyboard is drawn there. */
const RING = 3;

/** Whether something stays where it is as the box round it scrolls this way. */
const staysPut = (style, way) => style.position === 'sticky' && (style[way.from] !== 'auto' || style[way.to] !== 'auto');

/** Moves a box so far that a control is between two edges, or fills what is between them where there is no room for it. */
function between(box, way, node, from, to) {
	let it = node.getBoundingClientRect();
	// A link broken over two lines that there is no room for is seen where it begins.
	if (it[way.to] - it[way.from] > to - from) [it] = node.getClientRects();
	const ring = Math.min(RING, (to - from - (it[way.to] - it[way.from])) / 2);
	if (ring < 0) {
		if (it[way.from] > from) box[way.at] += it[way.from] - from;
		else if (it[way.to] < to) box[way.at] += it[way.to] - to;
	} else if (it[way.from] < from + ring) box[way.at] += it[way.from] - from - ring;
	else if (it[way.to] > to - ring) box[way.at] += it[way.to] - to + ring;
}

/** No row that stays put is lower than this, nor any column narrower, in pixels: a control is looked at so closely the way it scrolls. */
const LEAST = 16;

/** Where to look at a control from one end of it to the other, a pixel inside: at both and halfway, or as closely as what may lie over it asks. */
function places(from, to, closely) {
	const parts = closely ? Math.max(2, Math.ceil((to - from) / LEAST)) : 2;
	return Array.from({ length: parts + 1 }, (_, k) => from + 1 + ((to - from - 2) * k) / parts);
}

/** What lies over a control because it stays put in the box: a head, a column of names, a row of buttons at the foot. */
function whatStaysOver(node, box, way, styleOf) {
	const it = node.getBoundingClientRect();
	for (const x of places(it.left, it.right, way.from === 'left')) {
		for (const y of places(it.top, it.bottom, way.from === 'top')) {
			for (let n = node.ownerDocument.elementFromPoint(x, y); n && n !== box && !n.contains(node); n = n.parentElement) {
				if (box.contains(n) && staysPut(styleOf(n), way)) return n;
			}
		}
	}
	return null;
}

/**
 * Scrolls what holds a control as far as it takes for the whole of it to be
 * seen, and no further: past the edges of each box that scrolls round it, and
 * out from under what stays put in that box. A control there is no room for fills
 * the room there is, as a chart does in a low window.
 */
export function bringInSight(control) {
	// Of a drawing it is the drawing that scrolls: what is in it is moved by whoever draws.
	const node = control.ownerSVGElement ?? control;
	const view = node.ownerDocument.defaultView;
	const styleOf = (n) => view.getComputedStyle(n);
	// The ways it does not move itself, being in a head that stays.
	const still = new Set();
	for (let box = node; box; box = box.parentElement) {
		const style = styleOf(box);
		for (const way of box === node ? [] : WAYS) {
			if (!/auto|scroll/.test(style[way.scrolls]) || box[way.all] <= box[way.room]) continue;
			const pad = (side) => (still.has(way) ? 0 : parseFloat(style[side]) || 0);
			const start = box.getBoundingClientRect()[way.from] + box[way.edge];
			let from = start + pad(way.before);
			let to = start + box[way.room] - pad(way.after);
			between(box, way, node, from, to);
			// A head and a foot at the most: out from under the one, it may be under the other.
			for (let k = 0; k < 2 && !still.has(way); k++) {
				const over = whatStaysOver(node, box, way, styleOf);
				if (!over) break;
				const it = over.getBoundingClientRect();
				if (styleOf(over)[way.from] !== 'auto') from = Math.max(from, it[way.to]);
				else to = Math.min(to, it[way.from]);
				between(box, way, node, from, to);
			}
			still.delete(way);
		}
		if (style.position === 'fixed') return;
		for (const way of WAYS) if (staysPut(style, way)) still.add(way);
	}
}

/** The keys that take the keyboard from one control to another. */
const GOES = /^(Tab|Arrow|Home|End|Page)/;

/**
 * Has what the keyboard comes to by a key be seen, all of it. Watches the page
 * from now on.
 *
 * A browser leaves what shows in part where it is: Chrome and Safari scroll
 * nothing sideways to a box that shows 32 pixels, Firefox nothing at all to one
 * that shows any. And nothing is moved for a pointer or a finger, under which it
 * would be another thing.
 *
 * @param {Document} [doc]
 * @param {(control: Element) => void} [uncover]  told what it has come to, to put away what lies over that
 * @param {(control: Element) => void} [makeWay]  the same, once that has been scrolled to where it stays
 */
export function keepInSight(doc = document, uncover = () => {}, makeWay = () => {}) {
	let byKey = false;
	doc.addEventListener('keydown', (ev) => { byKey = GOES.test(ev.key); }, true);
	doc.addEventListener('pointerdown', () => { byKey = false; }, true);
	doc.addEventListener('focusin', ({ target }) => {
		if (!byKey) return;
		uncover(target);
		// Once the browser has done its own: what did not show at all it puts in the middle.
		requestAnimationFrame(() => {
			if (doc.activeElement !== target) return;
			bringInSight(target);
			makeWay(target);
		});
	}, true);
}

/** The box typed in last, while it has the keyboard; when; and whether what is in it has not been read. */
let typing = null;
/** Whether something is pressed with the mouse, a pen or a finger. */
let pressed = false;
/** The control that was pressed with one of them, until a key is used. */
let pressedLast = null;

/** How long somebody who has stopped typing is taken to be thinking of the next word. */
const PAUSE = 2000;

/** When somebody last did something with the page. */
let acted = -Infinity;

/** The time of the last key, press or drop, by the page's clock: what was on show then has been seen (./notices.js). */
export const lastAct = () => acted;

/**
 * Watches the hands from now on, for `handsAreBusy`, `lastAct` and `lendKeyboard`.
 *
 * @param {EventTarget} [page]  the window, which hears of everything before the rest of
 *   the page: a menu that Escape closes asks whether a key was used in it
 */
export function watchHands(page = window) {
	const did = () => { acted = performance.now(); };
	for (const how of ['pointerdown', 'keydown', 'drop']) page.addEventListener(how, did, true);
	// A screen reader or a switch presses a button with no pointer to it.
	page.addEventListener('click', (ev) => { if (!ev.detail) did(); }, true);
	// What a program writes in a box is nobody's typing.
	page.addEventListener('input', (ev) => { if (ev.isTrusted) typing = { box: ev.target, at: performance.now(), unread: true }; }, true);
	page.addEventListener('change', ({ target }) => { if (target === typing?.box) typing.unread = false; }, true);
	page.addEventListener('focusout', () => { typing = null; }, true);
	page.addEventListener('pointerdown', ({ target, clientX: x, clientY: y }) => {
		pressed = true;
		pressedLast = target?.closest?.(FOCUSABLE) ?? null;
		pointer = { x, y, moved: false };
	}, true);
	page.addEventListener('keydown', () => { pressedLast = null; }, true);
	for (const over of ['pointerup', 'pointercancel']) page.addEventListener(over, () => { pressed = false; }, true);
	page.addEventListener('pointermove', ({ buttons, clientX: x, clientY: y }) => {
		// Let go of over the browser's own menu, of which the page is not told.
		if (pressed && !buttons) pressed = false;
		pointer = { x, y, moved: x !== pointer.x || y !== pointer.y };
	}, { capture: true, passive: true });
}

/** Where the pointer was last, and whether it was moved there. */
let pointer = { x: null, y: null, moved: false };

/**
 * Whether the pointer has been moved, which a row that marks itself under it asks.
 * A list that opens where the pointer lies, or is scrolled there, comes under it as
 * well, and the row that Enter is about to take is not to change for that.
 */
export const pointerMoved = () => pointer.moved;

/**
 * Whether something is pressed, with the mouse, a pen or a finger. A control that is drawn
 * again before it is let go of gets no click, so what an answer changes waits for that.
 */
export const isHeld = () => pressed;

/**
 * Whether somebody is in the middle of typing or dragging something: a box that has the
 * keyboard was typed in a moment ago, or holds what has not been read yet; or a button of the
 * mouse is held.
 */
export const handsAreBusy = () => pressed || (!!typing && typing.box === document.activeElement
	&& (performance.now() - typing.at < PAUSE || (typing.unread && typing.box.matches(IN_A_BOX))));

const IN_A_BOX = `${TYPED}, textarea`;

/** Whether a box holds what was typed in it: the same number in other digits is, and so is a text put in order. */
function holds(box, typed) {
	const was = typedNumber(typed, NaN);
	const is = typedNumber(box.value, NaN);
	return box.value === typed || was === is || (Number.isNaN(was) && Number.isNaN(is));
}

/**
 * Has the box with the keyboard read, as it is when it is left, and leaves the
 * keyboard in it.
 *
 * Where it then holds another number than the one typed -- one out of bounds is
 * put back, or cut to size -- or says that it cannot be read, what is in it is
 * marked, for that to be seen before anything is done with the model.
 *
 * @param {Element} body  what holds the box, and is drawn again with it
 * @returns {boolean} whether what was typed was taken
 */
export function takeTyped(body) {
	const box = document.activeElement;
	if (!box?.matches?.(IN_A_BOX) || !body.contains(box)) return true;
	const typed = box.value;
	const at = focusKey(body, box);
	box.blur();
	if (nobodyHasIt()) refocus(body, at);
	const now = document.activeElement;
	// A box that went away once it was read was read: another has the keyboard.
	const again = now === box || at.called.some((had, k) => had && CALLED[k](now) === had.name);
	if (!again || !now.matches(IN_A_BOX)) return true;
	if (holds(now, typed) && now.getAttribute('aria-invalid') !== 'true') return true;
	now.select();
	return false;
}

/**
 * Enter in a box that is read when it is left: it is read, and has the keyboard
 * still, for what is typed next. For a box's `keydown`.
 *
 * Under a finger it is left, which puts the phone's own keyboard away.
 *
 * The key is taken, because one the page acts on and does not cancel is the
 * browser's to act on as well; and not while a word is being composed, when
 * Enter is the input method's. Nor with ⌘ or Ctrl held, which runs the model.
 *
 * @returns {boolean} whether the key was Enter and the box was read
 */
export function enterTakes(ev, box) {
	if (ev.key !== 'Enter' || ev.isComposing || isRunKey(ev)) return false;
	ev.preventDefault();
	if (globalThis.matchMedia?.('(pointer: coarse)').matches) box.blur();
	else takeTyped(partOf(box));
	return true;
}
