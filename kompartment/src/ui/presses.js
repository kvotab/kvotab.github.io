/**
 * A press on something that was drawn again under it, and a Tab to it.
 *
 * Type in a field, then press a button. The browser commits the field first:
 * its `change` comes after the button went down and before it comes up. Every
 * form here draws itself again on a change, the button with the rest, so what
 * comes up is another button than the one that went down -- and for that a
 * browser sends no click. The press did nothing, and had to be made twice.
 *
 * A form that waited to be drawn until the button was up would have buttons
 * that still mean the model as it was before the change. So the forms draw as
 * they do, and the press is landed here, once for the whole page: what went
 * down is looked for in what was drawn instead of it -- by what it says, and
 * by which it is of those that say the same -- and is clicked. A field that
 * was pressed gets the keyboard, which the browser could not give to one that
 * was no longer there.
 *
 * Only a press that leaves a field somebody was in is watched: nothing else
 * commits one.
 *
 * Tab commits a field too, and before the next one has the keyboard: the
 * browser had chosen where to go, and by the time it goes there that control has
 * been drawn again as well. So nothing had the keyboard, the next Tab began at
 * the top of the form, and a column of numbers could not be typed without the
 * mouse. The control that was next is found as a pressed one is (`landTabs`).
 *
 * And some buttons go away with their own press: the × of a row, what dismisses
 * a line or brings back a model. Pressed with a key, one has the keyboard, which
 * goes to what stands nearest to where it stood (`landAnswers`).
 */

import { focusKey, isShown, isStop, nobodyHasIt, partOf, refocus, toItsPlace } from './keyboard.js';
import { ownId } from './parts.js';

/** What can be pressed: controls, and the rows and chips that take a press themselves. */
const PRESSABLE = 'button, a, summary, label, input, select, textarea, [role], [tabindex], [data-key]';

/** What a `change` can come from. */
const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** How far a press may move and still be a press, in pixels. */
const SLOP = 6;

/** What one control says, by which it is known when it has been drawn again. */
export function saysOf(node) {
	return JSON.stringify([
		node.tagName, ownId(node), node.type || '', node.getAttribute('aria-label') || '', node.getAttribute('data-key') || '',
		FIELDS.has(node.tagName) ? '' : (node.textContent ?? '').trim().slice(0, 120),
	]);
}

const alike = (root, says) => [...root.querySelectorAll(PRESSABLE)].filter((n) => saysOf(n) === says);

/**
 * Where a control is, in words that still hold when it is drawn again: what it
 * says, and which it is of those in its window that say the same -- or that
 * were in it, where the window has been drawn again since (`among`).
 */
export function placeOf(node, root, among = null) {
	const says = saysOf(node);
	const all = among ? among.filter((n) => saysOf(n) === says) : alike(root, says);
	return { root, says, at: all.indexOf(node), of: all.length };
}

/**
 * The control in that place now, or null where that cannot be told: there are
 * more or fewer of them than there were, and none is the only one. A press on
 * the wrong row's × would be worse than one that did nothing.
 */
export function nowAt({ root, says, at, of }) {
	const all = alike(root, says);
	if (all.length === of) return all[at] ?? null;
	return all.length === 1 ? all[0] : null;
}

const isTyped = (n) => n.tagName === 'TEXTAREA' || n.tagName === 'SELECT'
	|| (n.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|file|color|range)$/.test(n.type));

/** Gives a field the keyboard, with the caret where it was pressed or its list open. */
function enter(field, ev) {
	field.focus({ preventScroll: true });
	if (field.tagName === 'SELECT') {
		// Not in every browser, and refused where the press is too long ago.
		try { field.showPicker?.(); } catch { /* it has the keyboard: a key opens it */ }
		return;
	}
	const at = field.ownerDocument.caretPositionFromPoint?.(ev.clientX, ev.clientY);
	if (at?.offsetNode === field) try { field.setSelectionRange(at.offset, at.offset); } catch { /* no text to put it in */ }
}

/** Watches the page from now on. */
export function landPresses(doc = document) {
	let down = null;
	doc.addEventListener('pointerdown', (ev) => {
		down = null;
		const typing = doc.activeElement;
		if (ev.button !== 0 || !FIELDS.has(typing?.tagName)) return;
		const node = ev.target?.closest?.(PRESSABLE);
		// What the diagram draws has a pointer of its own (./graph.js).
		if (!node || node.namespaceURI !== typing.namespaceURI || node === typing || node.contains(typing)) return;
		down = { node, x: ev.clientX, y: ev.clientY, ...placeOf(node, node.closest('dialog') ?? doc.body) };
	}, true);
	doc.addEventListener('pointercancel', () => { down = null; }, true);
	// `mouseup` and not `pointerup`: under a finger the field is committed
	// between the two, by the mouse events that follow the touch.
	doc.addEventListener('mouseup', (ev) => {
		const was = down;
		down = null;
		if (!was || was.node.isConnected || !was.root.isConnected) return;
		if (Math.abs(ev.clientX - was.x) > SLOP || Math.abs(ev.clientY - was.y) > SLOP) return;
		// After whatever else the browser has to say about this press.
		setTimeout(() => {
			const now = nowAt(was);
			if (!now || now.disabled) return;
			if (isTyped(now)) { enter(now, ev); return; }
			now.dispatchEvent(new MouseEvent('click', {
				bubbles: true, cancelable: true, composed: true, view: ev.view, detail: 1,
				clientX: ev.clientX, clientY: ev.clientY, screenX: ev.screenX, screenY: ev.screenY,
				ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, shiftKey: ev.shiftKey, altKey: ev.altKey,
			}));
		}, 0);
	}, true);
}

/**
 * The stop that comes after a control, or before it.
 *
 * @param {Element[]} all  what can be pressed in the window, in order
 * @param {Element|null} node
 * @param {1|-1} step
 * @param {boolean} fields  only the fields that are typed in
 */
export function nextStop(all, node, step, fields = false, stops = isStop) {
	const at = all.indexOf(node);
	if (at < 0) return null;
	for (let k = at + step; k >= 0 && k < all.length; k += step) {
		if (stops(all[k]) && (!fields || isTyped(all[k]))) return all[k];
	}
	return null;
}

/**
 * Gives the keyboard to where Tab was going when it left a field whose change
 * had the form drawn again; and where nothing comes after the field in its
 * window, to the contents of the window, since a window beside the page hears
 * Escape only while the keyboard is in it. Watches the page from now on.
 */
export function landTabs(doc = document) {
	const win = doc.defaultView;
	// Safari's Tab goes from field to field and passes what is only pressed,
	// unless the Mac is set otherwise, which shows when it first stops at such
	// a thing. With Option it does the opposite.
	let passes = win.navigator.vendor === 'Apple Computer, Inc.';
	let tab = null;
	// What is to be done when the browser has done what it does with the key:
	// a turn later, or as the key comes up, so that whatever writes faster than
	// a hand -- a program that types for its user -- writes in the next field.
	let landing = null;
	const land = () => { const now = landing; landing = null; now?.(); };
	doc.addEventListener('focusin', (ev) => {
		if (passes && tab && !tab.altKey && ev.target !== doc.body && !isTyped(ev.target)) passes = false;
	}, true);
	win.addEventListener('keyup', () => { land(); tab = null; }, true);
	win.addEventListener('keydown', (ev) => {
		tab = null;
		if (ev.key !== 'Tab' || ev.ctrlKey || ev.metaKey) return;
		tab = ev;
		const from = doc.activeElement;
		if (!FIELDS.has(from?.tagName)) return;
		const root = from.closest('dialog') ?? doc.body;
		const were = [...root.querySelectorAll(PRESSABLE)];
		const step = ev.shiftKey ? -1 : 1;
		const fields = passes && !ev.altKey;
		const to = nextStop(were, from, step, fields);
		landing = () => {
			if (ev.defaultPrevented || (to ?? from).isConnected || !root.isConnected) return;
			const field = nowAt(placeOf(from, root, were));
			const has = doc.activeElement;
			// Somebody else has seen to it; what a form does that was drawn
			// again is to give the keyboard back to the field Tab was leaving.
			if (has && has !== doc.body && (from.isConnected || has !== field)) return;
			const now = (to && nowAt(placeOf(to, root, were))) ?? nextStop([...root.querySelectorAll(PRESSABLE)], field, step, fields);
			if (!now || !isStop(now)) {
				if (root !== doc.body) root.querySelector('.modal-body')?.focus({ preventScroll: true });
				return;
			}
			now.focus();
			// As it is after a Tab: what is typed next takes the place of what is there.
			if (now.tagName === 'INPUT' && isTyped(now)) now.select();
		};
		setTimeout(land, 0);
	}, true);
}

/**
 * Gives the keyboard to what stands nearest to a button that went away with the
 * press of a key on it, where nobody has seen to it: in the part of the page it
 * was in, or for a line over all of it, the tab in front. A button pressed with
 * a mouse or a finger leaves nothing to give back; and one that is there still
 * and waits has it given back by whoever has it wait. Watches the page from now
 * on.
 */
export function landAnswers(doc = document) {
	doc.addEventListener('click', (ev) => {
		const on = doc.activeElement;
		if (ev.detail !== 0 || ev.target !== on || on === doc.body) return;
		const part = partOf(on);
		const was = focusKey(part, on);
		if (!was) return;
		was.byKeys = part !== doc.body;
		// Once whoever hears the press is done with it.
		setTimeout(() => {
			if ((on.isConnected && isShown(on)) || !nobodyHasIt()) return;
			if (!(part.isConnected && refocus(part, was))) toItsPlace(part);
		}, 0);
	}, true);
}

/**
 * Has a drag that begins where nothing can be selected -- on the diagram, a
 * window's title, a handle -- select nothing. Safari begins to select at the
 * first text such a drag comes over, and marks all of a panel as the diagram is
 * moved past its edge. Watches the page from now on.
 */
export function landDrags(doc = document) {
	let nothing = false;
	doc.addEventListener('pointerdown', (ev) => {
		const style = doc.defaultView.getComputedStyle(ev.target);
		nothing = (style.userSelect || style.webkitUserSelect) === 'none';
	}, true);
	for (const over of ['pointerup', 'pointercancel', 'dragend']) doc.addEventListener(over, () => { nothing = false; }, true);
	doc.addEventListener('selectstart', (ev) => { if (nothing) ev.preventDefault(); }, true);
}
