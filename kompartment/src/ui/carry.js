/**
 * Carrying something to another place with the pointer: a tile along the
 * transfer grid's diagonal, a chip in its index list.
 *
 * Pointer events of its own rather than the browser's drag and drop, which
 * has a picture of its own on the way, no say in where a drop may land, and
 * no scrolling of a pane under the pointer. One gesture, here once, and each
 * view supplies what only it knows: what is lifted, where it would land, and
 * what a drop does.
 *
 * A press that wanders less than the slack is still a click, and is left to
 * whoever listens for one. One that goes further is a carry, and the click
 * its release is followed by is swallowed, so that what was moved somewhere
 * is not also switched, folded or selected when it gets there.
 *
 * Followed on the window, which hears the pointer whether or not the capture
 * asked for is given; the capture is asked of the pane, which outlives the
 * drawing a drop replaces. On the way the pane scrolls under the pointer
 * near its edges, nothing on the page is picked up as text, and Escape puts
 * everything back. A drawing of the view under the carry, by an edit made
 * some other way, lets it go.
 */

import { el } from './parts.js';

/** How near a pane's edge a carry has to come for the pane to scroll under it. */
const EDGE = 36;

/** How far the pane scrolls in a frame there, at most: at the edge, or past it. */
const EDGE_STEP = 18;

/**
 * A gesture's cursor over a pane while it lasts -- the closed hand of a pan
 * and of a carry: one element over the pane's inside, fixed where the pane is
 * on the window, put in when the gesture starts and taken out by the caller
 * when it ends. `className` gives it its cursor.
 *
 * Not a class on the pane. The cursor is inherited, and what is in the pane
 * has hands of its own that a rule for everything there had to override, so
 * the class restyled everything in the pane at the start of the gesture and
 * again at its end -- tens of thousands of elements on a large sub-system
 * unfolded on the transfer grid, and a hitch each way. Nothing a gesture does
 * asks what is under the pointer -- the pane holds the pointer, and a drop is
 * found from where things are -- so the element takes nothing from it. Inside
 * the pane, so that the wheel over it still reaches the pane.
 */
export function shieldOver(pane, className) {
	const r = pane.getBoundingClientRect();
	const shield = el('div', { className, 'aria-hidden': 'true' });
	shield.style.left = `${r.left + pane.clientLeft}px`;
	shield.style.top = `${r.top + pane.clientTop}px`;
	shield.style.width = `${pane.clientWidth}px`;
	shield.style.height = `${pane.clientHeight}px`;
	pane.append(shield);
	return shield;
}

/**
 * Swallows the click a carry's release is about to be followed by, wherever
 * it lands: what the press started on, or whatever the drawing put there
 * since. Dropped again straight after, in case none comes.
 */
export function swallowClick() {
	const swallow = (e) => {
		e.stopPropagation();
		e.preventDefault();
	};
	window.addEventListener('click', swallow, { capture: true, once: true });
	setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}

/** A pane's inside, on the window: what of its content can be seen. */
export function seenOf(pane) {
	const r = pane.getBoundingClientRect();
	const left = r.left + pane.clientLeft;
	const top = r.top + pane.clientTop;
	return { left, top, right: left + pane.clientWidth, bottom: top + pane.clientHeight };
}

/**
 * Near an edge the pane scrolls, faster the nearer -- towards an edge the
 * pointer has moved towards since the press, so that something picked up
 * near one does not set the pane off on its own. Up and down, and sideways
 * as well where `sideways` says the pane's content runs that way.
 */
export function scrollNear(pane, d, sideways) {
	const s = seenOf(pane);
	const step = (gap) => Math.ceil(EDGE_STEP * Math.min(1, (EDGE - Math.max(0, gap)) / EDGE));
	const dx = !sideways ? 0
		: d.x < s.left + EDGE && d.x < d.x0 ? -step(d.x - s.left)
			: d.x > s.right - EDGE && d.x > d.x0 ? step(s.right - d.x) : 0;
	const dy = d.y < s.top + EDGE && d.y < d.y0 ? -step(d.y - s.top)
		: d.y > s.bottom - EDGE && d.y > d.y0 ? step(s.bottom - d.y) : 0;
	if (dx) pane.scrollLeft += dx;
	if (dy) pane.scrollTop += dy;
}

/**
 * Follows a press until its release, as a click or as a carry.
 *
 * `d` is the caller's own record of what was pressed. The gesture keeps its
 * state on it, for `show` and `drop` to read: where the press was (`x0`,
 * `y0`), where the pointer is (`x`, `y`), whether it has become a carry
 * (`moving`) and been given up (`cancelled`), and the pane that holds the
 * pointer (`pane`).
 *
 * @param {PointerEvent} ev   the press
 * @param {object} d          what the caller knows of it
 * @param {object} how
 * @param {number} how.slack           how far a press may wander and still be a click
 * @param {() => Element|null} how.pane what scrolls under the carry and holds the pointer
 * @param {string} how.shield          the class of the hand laid over the pane
 * @param {boolean} [how.sideways]     whether the pane scrolls sideways under it too
 * @param {(d) => boolean} how.gone    whether what is carried over has been drawn again
 * @param {(d) => void} how.lift       what is put up as the carry begins
 * @param {(d) => void} how.show       where it would land, worked out and drawn
 * @param {(d) => void} how.lower      takes down what `lift` put up; called for a click too
 * @param {(d) => void} how.drop       the carry let go somewhere, not given up
 * @param {() => void} how.over        the gesture is over, however it ended
 */
export function carry(ev, d, how) {
	Object.assign(d, {
		pointer: ev.pointerId,
		x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY,
		moving: false, cancelled: false, frame: 0, pane: null, shield: null,
	});
	let over = false;

	// Nothing on the page is picked up as text on the way.
	const noText = (e) => e.preventDefault();

	function unshow() {
		cancelAnimationFrame(d.frame);
		d.frame = 0;
		how.lower(d);
		d.shield?.remove();
		d.shield = null;
		try {
			if (d.pane?.hasPointerCapture(d.pointer)) d.pane.releasePointerCapture(d.pointer);
		} catch { /* the pointer is gone */ }
	}

	function tick() {
		if (over || d.cancelled) return;
		if (how.gone(d)) {
			d.cancelled = true;
			unshow();
			return;
		}
		if (d.pane) scrollNear(d.pane, d, how.sideways);
		how.show(d);
		d.frame = requestAnimationFrame(tick);
	}

	function begin() {
		d.moving = true;
		d.pane = how.pane();
		try { d.pane?.setPointerCapture(d.pointer); } catch { /* already let go */ }
		d.shield = d.pane ? shieldOver(d.pane, how.shield) : null;
		how.lift(d);
		// Placed now, not a frame from now: until then what follows the
		// pointer would sit in the window's corner.
		how.show(d);
		d.frame = requestAnimationFrame(tick);
	}

	function move(e) {
		if (e.pointerId !== d.pointer || d.cancelled) return;
		d.x = e.clientX;
		d.y = e.clientY;
		if (!d.moving) {
			if (Math.hypot(d.x - d.x0, d.y - d.y0) < how.slack) return;
			begin();
		}
		e.preventDefault();
	}

	function stop() {
		window.removeEventListener('pointermove', move, true);
		window.removeEventListener('pointerup', up, true);
		window.removeEventListener('pointercancel', cancel, true);
		window.removeEventListener('keydown', escape, true);
		window.removeEventListener('selectstart', noText, true);
		unshow();
		over = true;
		how.over();
	}

	function up(e) {
		if (e.pointerId !== d.pointer) return;
		// Drawn again under the carry, and what it was measured against is
		// gone with the drawing it was on.
		if (d.moving && how.gone(d)) d.cancelled = true;
		if (d.moving && !d.cancelled) {
			d.x = e.clientX;
			d.y = e.clientY;
			how.show(d);
		}
		stop();
		if (!d.moving) return;
		swallowClick();
		if (!d.cancelled) how.drop(d);
	}

	// A cancelled pointer is followed by no click, so there is nothing to swallow.
	function cancel(e) {
		if (e.pointerId === d.pointer) stop();
	}

	// Escape puts it back. The release still to come is not a click either,
	// so it is waited for -- and the key is taken, or the browser has it.
	function escape(e) {
		if (e.key !== 'Escape' || !d.moving || d.cancelled) return;
		e.preventDefault();
		e.stopPropagation();
		d.cancelled = true;
		unshow();
	}

	window.addEventListener('pointermove', move, true);
	window.addEventListener('pointerup', up, true);
	window.addEventListener('pointercancel', cancel, true);
	window.addEventListener('keydown', escape, true);
	window.addEventListener('selectstart', noText, true);
}
