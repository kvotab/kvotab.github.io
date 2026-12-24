/**
 * What a finger has instead of a right button.
 *
 * Most of what can be done to a thing here is on its right-click menu: the
 * diagram's blocks and its background, the tree's rows, the chart, the transfer
 * grid. Android's browser sends `contextmenu` for a finger held still; Safari
 * on an iPhone or an iPad sends nothing, and the menus could not be had there
 * at all. So a finger held still for as long as a phone waits is made into one,
 * for the whole page at once: whatever answers to a right-click answers to it,
 * without knowing.
 *
 * The press is called off first (`pointercancel`), as a browser does when a
 * gesture turns out to be its own: what the finger had begun -- a pan, a drag,
 * a time picked on a chart -- is dropped rather than finished when the finger
 * is lifted under an open menu. And the click that some browsers still send
 * after it is swallowed.
 */

/** How long a finger is held still before it is a right-click: a phone's own time. */
export const HOLD_MS = 500;

/** How far it may tremble meanwhile, in the window's pixels. */
export const HOLD_SLOP = 10;

/**
 * What opens a thing's menu, in a sentence that says so: `Right-click the
 * background to add one` is no help to somebody with a screen to touch. By the
 * main pointer rather than by any: a laptop with a touch screen has a mouse.
 */
export const menuPress = () => (globalThis.matchMedia?.('(pointer: coarse)').matches ? 'Hold a finger on' : 'Right-click');

/** The same within a sentence. */
export const menuPressed = () => menuPress().replace(/^./, (c) => c.toLowerCase());

/**
 * Whether there is a screen to touch at all, beside a mouse or not: where the
 * (i) topics say what a finger does (`withFinger` in ./panelinfo.js).
 */
export const canTouch = () => !!globalThis.matchMedia?.('(any-pointer: coarse)').matches;

/** A second `contextmenu` this soon after the first is the browser's own for the same press. */
const SAME_PRESS_MS = 1200;

/**
 * Where a press held is not a menu's. In a field it is the browser's: marking
 * text, pasting. And what is dragged and has no menu -- a handle, a bar, a
 * drawing read or turned by finger -- says so with `data-no-menu`: a finger that
 * rests on it is about to drag it, and calling its press off would lose the drag.
 */
const ITS_OWN = 'input, textarea, select, option, [contenteditable], a[href], [data-no-menu]';

/**
 * Makes a finger held still a right-click, everywhere in the page.
 *
 * @param {EventTarget} [page] the window
 * @returns {() => void} stops it again
 */
export function longPresses(page = window) {
	/** The finger that is down and has not moved: where, on what, and its clock. */
	let held = null;
	/** When a press became a right-click, whose doing that was, and the finger it was. */
	let made = null;

	const forget = () => {
		if (held) clearTimeout(held.clock);
		held = null;
	};

	/**
	 * Until the finger that opened a menu is lifted, there is nothing to mark
	 * (`.is-resting` in ../../css/app.css). Safari marks the word under a finger
	 * held about as long as ours: the one that was there, or, a moment later,
	 * a word of the menu, and lays its own Copy and Look Up over it.
	 */
	const resting = (on) => {
		globalThis.document?.documentElement?.classList.toggle('is-resting', on);
		if (on) globalThis.getSelection?.()?.removeAllRanges();
	};

	const callOff = (press) => {
		press.target.dispatchEvent(new PointerEvent('pointercancel', {
			bubbles: true, cancelable: false, pointerId: press.id, pointerType: 'touch', isPrimary: true,
			clientX: press.x, clientY: press.y,
		}));
	};

	const fire = () => {
		const press = held;
		held = null;
		if (!press?.target.isConnected) return;
		const ev = new MouseEvent('contextmenu', {
			bubbles: true, cancelable: true, composed: true, view: globalThis.window ?? null,
			clientX: press.x, clientY: press.y, button: 2, buttons: 0,
		});
		made = { at: performance.now(), id: press.id, ours: true, taken: false, sending: true };
		callOff(press);
		press.target.dispatchEvent(ev);
		made.sending = false;
		// Nothing here answers to it: the browser may do what it does with a
		// finger held on a line of text.
		made.taken = ev.defaultPrevented;
		resting(made.taken);
	};

	const down = (ev) => {
		// A press of its own: the click after the last one is long past.
		made = null;
		resting(false);
		if (ev.pointerType !== 'touch') { forget(); return; }
		// A second finger is a gesture of two.
		if (held || !ev.isPrimary) { forget(); return; }
		if (ev.target?.closest?.(ITS_OWN)) return;
		held = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, target: ev.target };
		held.clock = setTimeout(fire, HOLD_MS);
	};
	const moved = (ev) => {
		if (!held || ev.pointerId !== held.id) return;
		if (Math.hypot(ev.clientX - held.x, ev.clientY - held.y) > HOLD_SLOP) forget();
	};
	const up = (ev) => {
		if (held && ev.pointerId === held.id) forget();
		if (made && !made.sending && ev.pointerId === made.id) resting(false);
	};

	/** The browser's own: first, it takes the place of ours; after ours, it is the same press again. */
	const menu = (ev) => {
		if (made?.sending) return;
		if (made?.ours && performance.now() - made.at < SAME_PRESS_MS) {
			if (made.taken) { ev.preventDefault(); ev.stopImmediatePropagation(); }
			return;
		}
		if (!held) return;
		const press = held;
		forget();
		made = { at: performance.now(), id: press.id, ours: false, taken: true, sending: false };
		callOff(press);
	};
	const click = (ev) => {
		if (!made?.taken || ev.detail === 0) return;
		made = null;
		ev.preventDefault();
		ev.stopImmediatePropagation();
	};

	const on = [
		['pointerdown', down], ['pointermove', moved], ['pointerup', up], ['pointercancel', up],
		['contextmenu', menu], ['click', click],
	];
	for (const [type, fn] of on) page.addEventListener(type, fn, true);
	// A view that scrolls under the finger has moved, whatever the finger did.
	page.addEventListener('scroll', forget, true);
	return () => {
		forget();
		resting(false);
		for (const [type, fn] of on) page.removeEventListener(type, fn, true);
		page.removeEventListener('scroll', forget, true);
	};
}

/**
 * What is under the pointer, for a view that says so and does nothing else with
 * a press: `point(ev)` while the pointer is over `node`, `away()` when it goes.
 *
 * A finger is nowhere until it presses, and it hides what it points at. So a tap
 * points, and so does a finger drawn sideways; and what was said stays when the
 * finger is lifted, which is when it can be read, until the next press anywhere.
 * Up and down the finger is the page's, which scrolls: see `touch-action` for
 * these views in ../../css/app.css.
 */
export function pointed(node, { point, away }) {
	let finger = null;
	let said = false;
	const unsay = () => {
		window.removeEventListener('pointerdown', unsay, true);
		if (said) { said = false; away(); }
	};
	const say = (ev) => {
		point(ev);
		if (said) return;
		said = true;
		window.addEventListener('pointerdown', unsay, true);
	};
	node.addEventListener('pointerdown', (ev) => {
		finger = ev.pointerType === 'touch' && ev.isPrimary
			? { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false } : null;
	});
	node.addEventListener('pointermove', (ev) => {
		if (ev.pointerType !== 'touch') { point(ev); return; }
		if (finger?.id !== ev.pointerId) return;
		if (!finger.moved && Math.hypot(ev.clientX - finger.x, ev.clientY - finger.y) < HOLD_SLOP) return;
		finger.moved = true;
		say(ev);
	});
	node.addEventListener('pointerup', (ev) => {
		if (finger?.id === ev.pointerId && !finger.moved) say(ev);
		finger = null;
	});
	node.addEventListener('pointercancel', () => { finger = null; unsay(); });
	node.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') away(); });
}

/**
 * Two fingers on a drawing: what they do to its place and its scale.
 *
 * `from` and `to` are where the two were and are, as `[[x, y], [x, y]]`. The
 * point that was between them stays between them, and the drawing grows as the
 * distance does.
 */
export function pinchOf(from, to) {
	const mid = ([a, b]) => ({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 });
	const far = ([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
	return { from: mid(from), to: mid(to), by: far(to) / Math.max(1, far(from)) };
}

/**
 * Two fingers on a panel that scrolls under one: `zoomed({ from, to, by })`,
 * as `pinchOf` has it, for each move of theirs.
 *
 * By touches rather than by pointers. The scrolling is the browser's there, and
 * a pointer is called off as soon as that begins; a touch is told of every
 * move, and refusing it is what keeps the browser from enlarging the whole page
 * instead.
 */
export function pinches(node, zoomed) {
	let last = null;
	const pair = (ev) => {
		const on = [...ev.touches].filter((t) => node.contains(t.target));
		return on.length === 2 ? on.map((t) => [t.clientX, t.clientY]) : null;
	};
	node.addEventListener('touchstart', (ev) => {
		last = pair(ev);
		if (last) ev.preventDefault();
	}, { passive: false });
	node.addEventListener('touchmove', (ev) => {
		const now = last && pair(ev);
		if (!now) return;
		ev.preventDefault();
		zoomed(pinchOf(last, now));
		last = now;
	}, { passive: false });
	const lifted = (ev) => { last = pair(ev); };
	node.addEventListener('touchend', lifted);
	node.addEventListener('touchcancel', lifted);
}
