/**
 * A press on something that was drawn again under it.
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
 */

/** What can be pressed: controls, and the rows and chips that take a press themselves. */
const PRESSABLE = 'button, a, summary, label, input, select, textarea, [role], [tabindex], [data-key]';

/** What a `change` can come from. */
const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** How far a press may move and still be a press, in pixels. */
const SLOP = 6;

/** What one control says, by which it is known when it has been drawn again. */
export function saysOf(node) {
	return JSON.stringify([
		node.tagName, node.id || '', node.type || '', node.getAttribute('aria-label') || '', node.getAttribute('data-key') || '',
		FIELDS.has(node.tagName) ? '' : (node.textContent ?? '').trim().slice(0, 120),
	]);
}

const alike = (root, says) => [...root.querySelectorAll(PRESSABLE)].filter((n) => saysOf(n) === says);

/**
 * Where a control is, in words that still hold when it is drawn again: what it
 * says, and which it is of those in its window that say the same.
 */
export function placeOf(node, root) {
	const says = saysOf(node);
	const all = alike(root, says);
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
