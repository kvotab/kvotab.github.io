/**
 * A modal dialog.
 *
 * Built on the browser's own `<dialog>`, so Escape, the backdrop, the focus
 * trap and the inertness of everything behind it come for free rather than
 * being re-implemented badly.
 *
 * The one thing added is `refresh`: what a dialog here holds is an editor over
 * the live model, and an edit in it can change what the form should show --
 * ticking an index list adds a grid, renaming a block changes the title. The
 * caller hands over a `build` function rather than a finished node, and the
 * dialog runs it again whenever it is told to.
 */

import { el, foldedOut, tieLabels, visibleBox } from './parts.js';
import { infoButton, closeInfo } from './infopanel.js';
import { FOCUSABLE, focusKey, isStop, lendKeyboard, nobodyHasIt, refocus, takeTyped, TYPED } from './keyboard.js';

/**
 * The dialogs on screen, innermost last.
 *
 * A stack rather than a single slot, because a dialog can open another and the
 * one underneath has to come back: editing a distribution from a parameter's
 * settings and closing it should land back in the settings, not on the diagram
 * with the settings gone. `<dialog>` nests natively -- `showModal` over an open
 * dialog puts the new one on top and makes the old one inert -- so all this
 * has to do is remember the order and not close what it did not open.
 *
 * Replacing one dialog with another is still possible and is still what some
 * callers want; it is spelled `closeModal()` and then `open…`, which is what
 * they already did. *"the dialog gets out of the way"*, says the one that
 * opens the index lists.
 */
const stack = [];

/**
 * Whether this Escape has already shut something.
 *
 * Chrome sends the close request to *every* open dialog for one press rather
 * than only to the topmost, so opening a distribution over a parameter's
 * settings and pressing Escape once closed both -- verified at this module,
 * with no application code in the way, and with a real click first in case it
 * was user activation. So the press is claimed by the first dialog to see it,
 * and the ones underneath refuse.
 *
 * Reset when a key goes down: that is the next press, and every close request
 * from one press comes after its keydown. And on a macrotask, for a request
 * that no key is behind, such as a phone's back gesture. Not on that alone: a
 * browser hands over a key that is waiting before it runs a timer, so while
 * the page is busy a second press comes first, and was taken for the same one.
 */
let escapeTaken = false;
const newPress = () => { escapeTaken = false; };
function claimEscape() {
	if (escapeTaken) return false;
	escapeTaken = true;
	setTimeout(newPress, 0);
	return true;
}

/**
 * Closing by pressing the backdrop -- and *only* by pressing the backdrop.
 *
 * A `<dialog>` shown modally has no wrapper: the element is the box, and the
 * backdrop is its own pseudo-element, so a press out there is reported against
 * the dialog itself while a press on anything inside is reported against that
 * thing. `ev.target === dialog` is therefore the test for "on the backdrop".
 *
 * WHY NOT `click`. A click event is dispatched on the nearest common ancestor
 * of where the press began and where it ended. Select the text of a field by
 * dragging out past the edge of the box and the release lands on the backdrop,
 * so the common ancestor is the dialog -- indistinguishable, to a `click`
 * handler, from a press on the backdrop. The window shut in the middle of an
 * edit, which is the one moment it must not.
 *
 * So both ends of the gesture have to be on the backdrop: a press that starts
 * inside never dismisses however it ends, and one that starts on the backdrop
 * and is dragged into the box does not either.
 */
export function dismissOnBackdrop(dialog, close) {
	let pressed = false;
	dialog.addEventListener('pointerdown', (ev) => {
		// The primary button only: a right-click on the backdrop is a context
		// menu, not a dismissal.
		pressed = ev.target === dialog && (ev.button ?? 0) === 0;
	});
	dialog.addEventListener('pointerup', (ev) => {
		const dismiss = pressed && ev.target === dialog;
		pressed = false;
		if (dismiss) close();
	});
	// A press whose release never arrives here -- the pointer left the window,
	// or something took capture of it -- must not leave the flag standing for
	// whatever is pressed next.
	dialog.addEventListener('pointercancel', () => { pressed = false; });
}

/**
 * What has been scrolled inside the contents, and how to find each again after
 * they have been rebuilt. A list with a scroll bar of its own is where most of
 * the ticking and typing in a window is done -- a value for each of forty
 * nuclides -- and every tick and every value rebuilds it.
 */
function scrolledIn(body) {
	return [...body.querySelectorAll('*')].filter((n) => n.scrollTop || n.scrollLeft).map((n) => {
		const like = n.tagName.toLowerCase() + (n.classList.length ? `.${CSS.escape(n.classList[0])}` : '');
		return {
			like, at: [...body.querySelectorAll(like)].indexOf(n), shows: n.getAttribute('data-shows'),
			top: n.scrollTop, left: n.scrollLeft,
		};
	});
}

/** Puts one back, unless it says that it shows something else than it did (`data-shows`). */
function scrollBack(body, { like, at, shows, top, left }) {
	const now = body.querySelectorAll(like)[at];
	if (now && now.getAttribute('data-shows') === shows) Object.assign(now, { scrollTop: top, scrollLeft: left });
}

/** What is being looked for in the contents: the answer to another question is read from its first row. */
const lookedFor = (body) => JSON.stringify([...body.querySelectorAll('[type="search"]')].map((n) => n.value));

/** What brings up the keyboard of a phone. */
const WRITTEN = `${TYPED}, [type="search"], textarea`;

/** What the foot of a window is called: the row of the buttons that end it. */
const FOOT = ':is(.pdf-foot, .ep-foot, .imp-foot, .np-actions, .share-actions)';

/** The main button of a window, in its foot, where it can be pressed. */
const mainButton = (body) => body.querySelector(`${FOOT} .primary:not(:disabled)`);

/**
 * What a window has first to be used: where Tab would come to first in it. Of
 * radio buttons it is the one that is chosen, as it is for Tab; and where there
 * are only the buttons in the foot it is the main one, whichever comes first.
 */
function firstIn(body) {
	const all = [...body.querySelectorAll(FOCUSABLE)];
	const first = all.find((n) => isStop(n));
	if (first?.type === 'radio') return all.find((n) => n.name === first.name && n.checked && isStop(n)) ?? first;
	return (first?.closest(FOOT) && mainButton(body)) || first;
}

/**
 * Gives the keyboard to what a window is for. A browser gives it to the first
 * button there is, which is the (i) in the title bar: Enter there opens a text
 * about the window, and the arrow keys scroll nothing.
 *
 * A form begins in its first box, and any other window at the first thing there
 * is to use in it. The contents themselves have it, from where Tab goes to that
 * thing and the arrow keys scroll, in a window with nothing to use; under a
 * finger, where a box would bring the keyboard up over half of the window; and
 * in one that floats beside the page, where what is typed next may be meant for
 * the page: ⌘Z is a box's own in a box.
 */
function begin(body, { form, floating }) {
	const first = floating ? null
		: form ? body.querySelector(`${TYPED}, [type="search"], select, textarea, .peak-of`) : firstIn(body);
	const finger = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
	if (!first || (finger && (form || first.matches(WRITTEN)))) { body.focus({ preventScroll: true }); return; }
	first.focus({ preventScroll: true });
	if (first.matches(TYPED)) first.select();
}

/**
 * ⌘ or Ctrl with Enter, which on the page runs the model: in a window it
 * presses the main button in the foot, since the model is behind what is being
 * asked. In a form that is filled in and left by that button, Enter by itself
 * does so too, in a box of one line.
 *
 * The box is read first, as it is when it is left. Where it then holds another
 * number than the one typed -- one out of bounds is put back, or cut to size --
 * the keyboard stays there, for that to be seen before anything is run with it.
 */
function enterGoesOn(dialog, body, form) {
	dialog.addEventListener('keydown', (ev) => {
		if (ev.key !== 'Enter' || ev.isComposing || ev.defaultPrevented || ev.altKey || ev.shiftKey) return;
		const from = ev.target !== body && body.contains(ev.target) ? ev.target : null;
		if (!ev.metaKey && !ev.ctrlKey && !(form && from?.matches(TYPED))) return;
		ev.preventDefault();
		ev.stopPropagation();
		if (takeTyped(body)) mainButton(body)?.click();
	});
}

/**
 * Puts a dialog where it already is, in coordinates it can then be moved in.
 *
 * A `<dialog>` is centred by the browser, and centring is what makes an open
 * one *move* when its contents change: a validation message appears under a
 * field, the dialog grows by a line, and it grows by half a line in each
 * direction -- so the field under the pointer shifts while it is being typed
 * into. Pinned to where it opened, it grows downwards like anything else.
 *
 * Measured after `showModal`, because that is when the browser has laid it out.
 */
function pin(dialog) {
	const r = dialog.getBoundingClientRect();
	dialog.style.margin = '0';
	dialog.style.left = `${Math.round(r.left)}px`;
	dialog.style.top = `${Math.round(r.top)}px`;
}

/**
 * Moves a window that has grown past the foot of what can be seen up by what
 * it grew. Pinned where it opened, one that opened small and was given twenty
 * rows had its buttons under the edge of the screen, where they could not be
 * scrolled to. By no more than it grew: one somebody has put half off the
 * screen is left there.
 */
function growInView(dialog) {
	if (typeof ResizeObserver === 'undefined') return;
	let height = dialog.getBoundingClientRect().height;
	new ResizeObserver(() => {
		const r = dialog.getBoundingClientRect();
		const grew = r.height - height;
		height = r.height;
		// Of one that has stepped aside it is the place it goes back to.
		const back = aside.get(dialog);
		const top = back?.top ?? r.top;
		const box = visibleBox();
		const over = Math.min(top + r.height - (box.bottom - 8), grew);
		const to = Math.round(over > 0 ? Math.max(Math.min(top, box.top + 8), top - over) : top);
		if (back) { back.top = to; return; }
		if (over > 0) dialog.style.top = `${to}px`;
		noteOutside(dialog);
	}).observe(dialog);
}

/** How far each window stands outside what can be seen, on the side it does: where somebody put it. */
const outside = new WeakMap();

function noteOutside(dialog) {
	const r = dialog.getBoundingClientRect();
	const box = visibleBox();
	outside.set(dialog, {
		left: Math.max(0, box.left - r.left), right: Math.max(0, r.right - box.right), bottom: Math.max(0, r.bottom - box.bottom),
	});
}

/**
 * That the window of the browser has another size: looked at when the page is laid out for
 * it, which the rules for a small window have a part in (./compact.js), and once a frame.
 */
let looked = 0;
function roomChanged() {
	cancelAnimationFrame(looked);
	looked = requestAnimationFrame(keepInView);
}

/**
 * Every window in sight again, where the room they stand in has become smaller: a
 * phone turned on its side, the browser's window pulled in. Pinned where it opened,
 * one stood with its buttons under the edge of the screen, where neither a finger
 * nor the keyboard could bring them up. Whole where it fits, and one that somebody
 * has put partly off the screen by no more than it was; one pulled out by its corner
 * to more than there is now gives way first.
 */
function keepInView() {
	const box = visibleBox();
	for (const { dialog, body } of stack) {
		stepBack(dialog);
		const tall = dialog.getBoundingClientRect().height - (box.bottom - box.top - 16);
		if (tall > 0 && body.style.height) {
			const h = Math.max(120, Math.floor(body.getBoundingClientRect().height - tall));
			body.style.height = `${h}px`;
			body.style.maxHeight = `${h}px`;
		}
		if (dialog.style.width) dialog.style.width = `${Math.round(Math.min(parseFloat(dialog.style.width), box.right - box.left - 16))}px`;
		const r = dialog.getBoundingClientRect();
		const off = outside.get(dialog) ?? { left: 0, right: 0, bottom: 0 };
		const x = Math.min(r.left, box.right + (off.right || -8) - r.width);
		const y = Math.min(r.top, box.bottom + (off.bottom || -8) - r.height);
		dialog.style.left = `${Math.round(Math.max(off.left ? -off.left : box.left + Math.min(8, Math.max(0, (box.right - box.left - r.width) / 2)), x))}px`;
		dialog.style.top = `${Math.round(Math.max(box.top + 8, y))}px`;
	}
}

/** Keeps it on the screen, whatever was dragged where. */
function within(x, y, dialog) {
	const r = dialog.getBoundingClientRect();
	// A strip of the header stays reachable at every edge, so a dialog cannot
	// be dropped somewhere it can never be picked up again.
	const edge = 60;
	// Within what can be seen: in the site's page its header is over the top of
	// the window, and a title bar dropped under it could never be picked up.
	const box = visibleBox();
	return {
		x: Math.min(box.right - edge, Math.max(edge - r.width, x)),
		y: Math.min(box.bottom - edge, Math.max(box.top, y)),
	};
}

/** The floating windows that have stepped aside for the keyboard, and where each of them stood. */
const aside = new WeakMap();

/** Puts one back where it stood. */
function stepBack(dialog) {
	const was = aside.get(dialog);
	if (!was) return;
	aside.delete(dialog);
	dialog.style.left = `${Math.round(was.left)}px`;
	dialog.style.top = `${Math.round(was.top)}px`;
}

/** What two rectangles have in common, and how large one is. */
const common = (a, b) => ({
	left: Math.max(a.left, b.left), right: Math.min(a.right, b.right), top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom),
});
const areaOf = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);

/**
 * That what the keyboard comes to does not lie under a floating window: it steps
 * aside. The page behind one is in use, and Tab goes on to it from the last control
 * in the window; where the window of the browser is low or narrow all of the page is
 * under it, and Enter would press what nobody can see.
 *
 * To the side where most of it stays in sight, with its title within reach, and from
 * where it stands only when it lies over something: it goes back as the keyboard
 * comes into it again. What takes up more than half of what can be seen both ways,
 * the diagram or a long text, it may lie over while a third of that shows.
 *
 * @param {Element} control what the keyboard has come to, where it is to be seen
 */
export function makeWay(control) {
	const own = floaters.find((d) => d.contains(control));
	if (own) stepBack(own);
	if (own || pageIsHeld()) return;
	const box = visibleBox();
	const on = common(control.getBoundingClientRect(), box);
	const large = on.right - on.left > (box.right - box.left) / 2 && on.bottom - on.top > (box.bottom - box.top) / 2;
	const allowed = large ? areaOf(on) * 2 / 3 : 0;
	for (const dialog of [...floaters].reverse()) {
		const now = dialog.getBoundingClientRect();
		const covered = common(now, on);
		if (areaOf(covered) <= allowed) continue;
		// A menu, or a list of suggestions, is in front of the windows itself.
		if (!dialog.contains(document.elementFromPoint((covered.left + covered.right) / 2, (covered.top + covered.bottom) / 2))) continue;
		const from = aside.get(dialog) ?? { left: now.left, top: now.top };
		const gap = 8;
		const [best] = [
			[on.left - gap - now.width, from.top], [on.right + gap, from.top],
			[from.left, on.top - gap - now.height], [from.left, on.bottom + gap],
		].map(([left, top]) => {
			const { x, y } = within(left, top, dialog);
			const there = { left: x, top: y, right: x + now.width, bottom: y + now.height };
			return { x, y, over: areaOf(common(there, on)), seen: areaOf(common(there, box)), far: Math.hypot(x - from.left, y - from.top) };
		}).sort((a, b) => a.over - b.over || b.seen - a.seen || a.far - b.far);
		if (best.over >= areaOf(covered)) continue;
		aside.set(dialog, from);
		dialog.style.left = `${Math.round(best.x)}px`;
		dialog.style.top = `${Math.round(best.y)}px`;
	}
}

/**
 * Dragging by the header.
 *
 * The header and not the whole dialog: everything else in one is a control, and
 * a form whose fields drag the window is a form that cannot be text-selected.
 * The close button is excluded for the same reason.
 */
function draggable(dialog, handle) {
	handle.addEventListener('pointerdown', (ev) => {
		if ((ev.button ?? 0) !== 0) return;
		if (ev.target.closest('button, input, select, textarea, a')) return;
		aside.delete(dialog);
		const r = dialog.getBoundingClientRect();
		const dx = ev.clientX - r.left;
		const dy = ev.clientY - r.top;
		handle.setPointerCapture(ev.pointerId);
		handle.classList.add('is-dragging');
		const move = (e) => {
			const at = within(e.clientX - dx, e.clientY - dy, dialog);
			dialog.style.left = `${Math.round(at.x)}px`;
			dialog.style.top = `${Math.round(at.y)}px`;
		};
		const done = () => {
			noteOutside(dialog);
			handle.classList.remove('is-dragging');
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', done);
			handle.removeEventListener('pointercancel', done);
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', done);
		handle.addEventListener('pointercancel', done);
		// So the press is not also read as the start of a text selection.
		ev.preventDefault();
	});
}

/**
 * Pulling the corner.
 *
 * The dialog's width and the body's height are what the layout is made of --
 * the head is whatever it needs and the body takes the rest -- so those are
 * what a drag sets. Bounded below by something still usable and above by the
 * window, because a dialog dragged larger than the screen has no corner left
 * to drag back.
 */
function resizable(dialog, grip, body) {
	grip.addEventListener('pointerdown', (ev) => {
		if ((ev.button ?? 0) !== 0) return;
		aside.delete(dialog);
		const r = dialog.getBoundingClientRect();
		const startW = r.width;
		const startH = body.getBoundingClientRect().height;
		// The head, measured: it is taller with a subtitle, and a guess at it
		// let the body be pulled past the bottom of the window.
		const head = r.height - startH;
		const x0 = ev.clientX;
		const y0 = ev.clientY;
		grip.setPointerCapture(ev.pointerId);
		const move = (e) => {
			const w = Math.max(320, Math.min(window.innerWidth - r.left - 8,
				startW + (e.clientX - x0)));
			const h = Math.max(120, Math.min(visibleBox().bottom - r.top - head - 8,
				startH + (e.clientY - y0)));
			dialog.style.width = `${Math.round(w)}px`;
			// A dialog somebody has sized by hand is sized by hand: the cap on
			// its height is a share of the window, and it used to stop the drag
			// there, clipping whatever the body had been pulled out to.
			dialog.style.maxHeight = 'none';
			body.style.height = `${Math.round(h)}px`;
			body.style.maxHeight = `${Math.round(h)}px`;
		};
		const done = () => {
			noteOutside(dialog);
			grip.removeEventListener('pointermove', move);
			grip.removeEventListener('pointerup', done);
			grip.removeEventListener('pointercancel', done);
		};
		grip.addEventListener('pointermove', move);
		grip.addEventListener('pointerup', done);
		grip.addEventListener('pointercancel', done);
		ev.preventDefault();
	});
}

/** How many windows there have been: each has a title of its own to be named by. */
let named = 0;

/**
 * The floating windows, front last: see `openModal({ floating })`. Their
 * stacking is kept here, in a band of its own (30 and up) under the menus,
 * the notices and the pickers, because a window that is not modal is not in
 * the top layer and has to be put in front by hand.
 */
const floaters = [];
const FLOAT_Z = 30;

/**
 * How far from its place a floating window opens, one way, with so many open
 * before it and so much room on that side: a step for each, so that a second
 * block's settings do not land exactly on the first's, and from the start
 * again where the next would go over the edge. A window as wide as a phone's
 * screen takes no step at all: one had its × outside.
 */
export function stepOff(before, room) {
	const steps = Math.min(8, 1 + Math.max(0, Math.floor((room - 8) / 28)));
	return 28 * (before % steps);
}

/** Brings a floating window to the front of the others. */
function raise(dialog) {
	const at = floaters.indexOf(dialog);
	if (at >= 0 && at === floaters.length - 1) return;
	if (at >= 0) floaters.splice(at, 1);
	floaters.push(dialog);
	floaters.forEach((d, i) => d.style.setProperty('z-index', String(FLOAT_Z + i)));
}

/**
 * A window, open.
 *
 * @param {object} opts
 * @param {string|(() => string|Node[])} opts.title  a function is read again on every refresh
 * @param {string|(() => string)} [opts.subtitle]
 * @param {(body: HTMLElement) => void} opts.build  fills the scrolling body
 * @param {() => void} [opts.onClose]
 * @param {boolean} [opts.wide] for a dialog that is panes rather than a form
 * @param {{key: string, topic: object|(() => object)}|null} [opts.info]  what the
 *   dialog is for, behind an (i) in its title bar -- see ./dialoginfo.js
 * @param {boolean} [opts.floating] a window rather than a dialog: shown
 *   without making the page inert, so the page -- and other floating windows
 *   -- can be used while it is open. A block's settings are one: two of them
 *   side by side is how a value is read off one block and typed into
 *   another. Escape closes the one with the keyboard in it, pressing one
 *   brings it to the front, and each new one opens a step down and right of
 *   the last so none hides another.
 * @param {string} [opts.className] classes of the caller's own on the dialog,
 *   there before it is first laid out
 * @param {boolean} [opts.keep] left open by `closeAllModals`: a window that
 *   shows whatever model is open, rather than editing the one that was
 * @param {boolean} [opts.form] one that is filled in and left by the main
 *   button in its foot, as the setup of a run is: the keyboard begins in its
 *   first box (`begin`), and Enter there presses the button (`enterGoesOn`)
 * @returns {{dialog: HTMLDialogElement, head: HTMLElement, body: HTMLElement, close: () => void,
 *   refresh: () => void, focus: () => void, floating: boolean, keep: boolean}}
 */
export function openModal({
	title, subtitle, build, onClose, wide = false, info = null, floating = false,
	className = '', keep = false, form = false,
}) {
	// Where the keyboard was: a dialog opened with Enter on a diagram node
	// hands the focus back to that node when it closes, rather than dropping
	// it on the body so that the next Tab starts from the top of the page.
	const giveBack = lendKeyboard();

	// By its title a window is known to a screen reader, which says it as the
	// keyboard comes into it, and the line under the title after it.
	named += 1;
	const heading = el('h2', { className: 'modal-title', id: `modal-title-${named}` });
	const sub = el('p', { className: 'modal-sub', id: `modal-sub-${named}` });
	const body = el('div', { className: 'modal-body', tabIndex: -1 });
	const close = el('button', {
		className: 'modal-close', type: 'button', title: 'Close (Esc)',
		'aria-label': 'Close',
	}, '×');

	// `wide` is for a dialog that is two panes rather than a form: the form
	// width is chosen so that a column of fields reads well, and a chooser
	// with a plan beside it needs the room instead.
	// What the dialog is for, behind an (i) beside the close button: see
	// ./infopanel.js, which opens its panel inside this dialog so that the
	// dialog's inertness does not reach it.
	const about = info?.key ? infoButton(info.key, info.topic) : null;
	const head = el('div', { className: 'modal-head', 'data-no-menu': true },
		el('div', { className: 'modal-heading' }, heading, sub), about, close);
	head.title = 'Drag to move this window';
	// The corner to pull. A native `resize` on the dialog is the obvious way
	// and cannot be used: `resize` needs `overflow` other than `visible`, and
	// the dialog clips its own rounded corners with `overflow: hidden`, which
	// puts the browser's grip under the clip and out of reach.
	const grip = el('div', { className: 'modal-grip', title: 'Drag to resize', 'data-no-menu': true });
	const dialog = el('dialog', {
		className: `modal${wide ? ' modal-wide' : ''}${floating ? ' is-floating' : ''}${className ? ` ${className}` : ''}`,
		'aria-labelledby': heading.id, 'aria-describedby': sub.id,
	}, head, body, grip);

	// Until something is pressed in it, what comes into it is what it opens with.
	let used = false;
	for (const kind of ['keydown', 'pointerdown']) dialog.addEventListener(kind, () => { used = true; }, { capture: true, once: true });

	let asked = null;
	const refresh = () => {
		// A string, or the nodes a title is made of: a block's title carries
		// its symbol, and a symbol is `<sub>` and `<sup>` elements rather than
		// text -- built, never `innerHTML`, since it comes out of a file.
		const heads = typeof title === 'function' ? title() : title;
		if (Array.isArray(heads)) heading.replaceChildren(...heads.filter((n) => n != null));
		else heading.textContent = heads ?? '';
		const s = typeof subtitle === 'function' ? subtitle() : subtitle;
		sub.textContent = s ?? '';
		sub.hidden = !s;
		// Editing in place, so the body is rebuilt where it stood, and the
		// lists in it: losing the scroll position on every keystroke would
		// make a long form unusable.
		// And the keyboard with it: every control in here is destroyed and
		// rebuilt, so the field that had the focus is found again by what it
		// is -- its label, its id -- or failing that by where it was, and
		// given the focus and the caret back. (After a Tab nothing has it
		// here: `landTabs` in ./presses.js sees to that one.)
		const top = body.scrollTop;
		const lists = scrolledIn(body);
		const unfold = foldedOut(body);
		const had = focusKey(body, document.activeElement);
		// Opened before there was anything to use in it, or nothing but the
		// buttons that end it: what comes now is what it opens with.
		const first = firstIn(body);
		const waiting = first ? !used && !!first.closest(FOOT) && document.activeElement === first
			: document.activeElement === body;
		// The height it had, kept for the length of the rebuild. Without it a
		// form whose fields come and go -- a validation line under an equation,
		// a section that opens when a box is ticked -- resizes under the
		// pointer between one keystroke and the next, and with the window
		// pinned in place that is a jump of the bottom edge rather than of
		// both. Released straight after, so growing is still possible and only
		// the flicker is gone.
		const was = body.getBoundingClientRect().height;
		if (was > 0) body.style.minHeight = `${Math.round(was)}px`;
		body.replaceChildren();
		build(body);
		tieLabels(body);
		unfold();
		body.scrollTop = top;
		const asks = lookedFor(body);
		if (asks === asked) for (const l of lists) scrollBack(body, l);
		asked = asks;
		if (waiting) begin(body, { form, floating });
		else if (had && !refocus(body, had)) body.focus({ preventScroll: true });
		requestAnimationFrame(() => { body.style.minHeight = ''; });
	};

	// Off the stack the moment it is asked to go, not when the browser gets
	// round to the `close` event -- that one is queued, and a caller that
	// closes a dialog and then edits the model would otherwise have its
	// `refreshModal` land on the dialog that is on its way out instead of the
	// one underneath. Which is exactly what the distribution editor does: it
	// closes, then saves.
	const drop = () => {
		const at = stack.findIndex((m) => m.dialog === dialog);
		if (at >= 0) stack.splice(at, 1);
	};
	// And what is being typed in it is taken first, whichever way it goes: a
	// box is read when it is left, and one that goes with its window is left
	// only in Chrome, or where the browser finds what had the keyboard before
	// -- which the first edit made in the window may have drawn again.
	const leave = () => {
		drop();
		takeTyped(body);
	};

	// Escape, which the browser reports as a cancel before it closes anything.
	// Only the dialog on top may take it, and only once per press.
	dialog.addEventListener('cancel', (ev) => {
		if (stack[stack.length - 1]?.dialog !== dialog || !claimEscape()) {
			ev.preventDefault();
			return;
		}
		// The panel an (i) in here opened is in front of the window, so it is
		// what this press closes, wherever in the window the keyboard is; the
		// window goes on the next. (Chrome lets a page refuse a close request
		// only once per user activation, and pressing Escape is not one, so
		// the second press closes the window even when nothing was clicked in
		// between -- which is what it should do anyway.)
		if (dialog.querySelector(':scope > .info-panel')) {
			ev.preventDefault();
			closeInfo();
			return;
		}
		leave();
	});
	// Safari takes the key for itself in a search box, to empty it, also where
	// there is nothing in it, and asks nothing of the window. An empty one lets
	// go of it here, and the window is asked as the browser asks it.
	if (!floating) {
		dialog.addEventListener('keydown', (ev) => {
			if (ev.key !== 'Escape' || ev.isComposing || ev.defaultPrevented) return;
			if (ev.target.type !== 'search' || ev.target.value) return;
			ev.preventDefault();
			if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
		});
	}

	close.addEventListener('click', () => { leave(); dialog.close(); });
	// A floating window has no backdrop to press, and pressing the page beside
	// it is using the page, not dismissing the window.
	if (!floating) dismissOnBackdrop(dialog, () => { leave(); dialog.close(); });
	if (floating) {
		// Escape, which a window that is not modal does not get from the
		// browser: the one with the keyboard in it closes -- a panel an (i) in
		// it opened first, as in a modal one -- unless a field inside has
		// taken the key for itself.
		dialog.addEventListener('keydown', (ev) => {
			if (ev.key !== 'Escape' || ev.defaultPrevented) return;
			ev.preventDefault();
			if (dialog.querySelector(':scope > .info-panel')) { closeInfo(); return; }
			leave();
			dialog.close();
		});
		// In front when pressed or tabbed into.
		dialog.addEventListener('pointerdown', () => raise(dialog), true);
		dialog.addEventListener('focusin', () => raise(dialog));
	}
	dialog.addEventListener('close', () => {
		dialog.remove();
		drop();
		const f = floaters.indexOf(dialog);
		if (f >= 0) floaters.splice(f, 1);
		onClose?.();
		// Only if nothing else has taken it meanwhile.
		if (nobodyHasIt()) giveBack();
	});

	document.body.append(dialog);
	document.addEventListener('keydown', newPress, true);
	window.addEventListener('resize', roomChanged);
	refresh();
	const before = floaters.length;
	if (floating) {
		dialog.show();
		raise(dialog);
	} else {
		dialog.showModal();
	}
	// Where the browser put it becomes where it *is*, so that everything after
	// -- a message appearing under a field, a section opening, a drag -- moves
	// it only when something asks it to.
	pin(dialog);
	if (floating && before) {
		const r = dialog.getBoundingClientRect();
		const box = visibleBox();
		dialog.style.left = `${Math.round(r.left + stepOff(before, box.right - r.right))}px`;
		dialog.style.top = `${Math.round(r.top + stepOff(before, box.bottom - r.bottom))}px`;
	}
	draggable(dialog, head);
	resizable(dialog, grip, body);
	growInView(dialog);
	if (!floating) enterGoesOn(dialog, body, form);
	begin(body, { form, floating });

	const handle = {
		dialog, refresh, floating, keep, head, body,
		close: () => { leave(); dialog.close(); },
		// In front, with the keyboard in it: for a caller asked to open a
		// window that is open already.
		focus: () => {
			stepBack(dialog);
			if (floating) raise(dialog);
			(body.querySelector('input, select, textarea, button') ?? close).focus({ preventScroll: true });
		},
	};
	stack.push(handle);
	return handle;
}

/**
 * Refreshes what can be seen of the dialogs: the innermost modal one, or,
 * when a floating window is on top, every floating window -- each is an
 * editor over the same model, and an edit made in one, or on the page beside
 * them, may change what another should show.
 *
 * A dialog underneath a modal one is not rebuilt while it is under it: it is
 * inert, nobody is reading it, and it is refreshed when it comes back up -- by
 * whatever edit the dialog above it made, which reaches `republish` like any
 * other.
 */
export function refreshModal() {
	const top = stack[stack.length - 1];
	if (!top) return;
	if (!top.floating) { top.refresh(); return; }
	for (const h of stack) if (h.floating) h.refresh();
}

/** Closes the innermost dialog, which is the one a caller inside it means. */
export function closeModal() {
	stack[stack.length - 1]?.close();
}

/**
 * Closes all of them: a new model has nothing to do with the old one's forms.
 * A window opened with `keep` stays, and is refreshed for the model that
 * replaced them.
 */
export function closeAllModals() {
	for (const h of stack.filter((m) => !m.keep).reverse()) h.close();
}

export function modalIsOpen() {
	return stack.length > 0;
}

/** Whether a window is open that has to be answered or closed first: a floating one has not. */
export function pageIsHeld() {
	return stack.some((m) => !m.floating);
}
