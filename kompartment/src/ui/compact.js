/**
 * A small window: a phone, upright or on its side, or a window made that small.
 *
 * The editor is laid out for a desk: a panel beside the work, a bar of controls
 * over both, a line of facts under them. At the width of a phone the panel took
 * two thirds of the window and the tabs ran off the edge; on its side the bars
 * took two thirds of the height. So a small window is laid out another way: the
 * panel is a drawer over the work, opened by the first button of the row of
 * tabs, and each bar is one row that slides sideways.
 *
 * When that is, is said here and nowhere else. The answer is a class on the
 * root element, which the rules for it in ../../css/app.css are keyed on, and
 * `isCompact()` for the little the script does another way. The width is the
 * one at which an app built here changes to a phone's layout too (640, see
 * ./apprun.js); the height is that of a phone on its side with its browser's
 * bars, on a window no wider than a phone is long, since a low window on a desk
 * has the width for the panel.
 *
 * A bar that slides says that there is more of it: `slide` fades the end that
 * runs on, because a phone draws no scroll bar until one is moving.
 */

export const NARROW_WINDOW = '(max-width: 640px)';
export const SMALL_WINDOW = `${NARROW_WINDOW}, (max-height: 500px) and (max-width: 1000px)`;

/** What a strip that slides is: its element and what looks at it, while the window is small. */
const strips = new Map();

let small = false;

/** Whether the window is a small one, as things stand. */
export const isCompact = () => small;

/** Whether the panel lies over the work when it is open, as on a phone upright, rather than beside it. */
export const drawerCovers = () => !!globalThis.matchMedia?.(NARROW_WINDOW).matches;

/**
 * Watches the window's size, and says so when it becomes a small one or stops
 * being one: `changed(small, first)`, which is called at the start as well,
 * small or not, with `first`.
 */
export function watchCompact(changed) {
	const query = globalThis.matchMedia?.(SMALL_WINDOW);
	const say = (first) => {
		small = !!query?.matches;
		document.documentElement.classList.toggle('is-compact', small);
		for (const strip of strips.values()) strip.watch(small);
		changed(small, first);
	};
	query?.addEventListener?.('change', () => say(false));
	say(true);
}

/** Whether this is one of Apple's phones or tablets. An iPad says that it is a Macintosh, which has no screen to touch. */
const applesOwn = (nav) => /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);

/**
 * Keeps the page at its size when a field is pressed on an iPhone or an iPad.
 *
 * Safari there enlarges the page until the type of the field is 16 pixels high,
 * and leaves it so: at the type of a settings window that is 1.4 times, with a
 * third of the window past its edge, for every number that is changed.
 * `maximum-scale=1` stops that and nothing else, since two fingers may always
 * enlarge a page there. Other browsers take the words as they stand and would
 * no longer let it be enlarged at all, so they are said to Apple's alone.
 *
 * What counts is the line of the page that has the window, which is the one
 * round this when the site frames it.
 */
export function keepScale(nav = globalThis.navigator, pages = [globalThis, globalThis.parent]) {
	if (!nav || !applesOwn(nav)) return;
	for (const page of new Set(pages)) {
		try {
			const line = page.document.querySelector('meta[name="viewport"]');
			if (line && !/maximum-scale/.test(line.content)) line.content += ', maximum-scale=1';
		} catch { /* a page round this one that is not the site's own: out of reach */ }
	}
}

/** What a phone puts its keyboard up for. */
const TYPED = 'textarea, [contenteditable], input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=button])';

/** How much of the window is left free between the field typed in and the keyboard, in pixels. */
const ABOVE_KEYS = 12;

/** What covers less of the window than this is not a keyboard but a bar of the browser's. */
const LEAST_KEYS = 100;

/** How long a browser is given to bring the field into sight itself, which it does for one that was tapped. */
const OWN_PAN_MS = 350;

/**
 * Keeps the field that is typed in out from under a phone's keyboard.
 *
 * The keyboard of an iPhone lies over the page, and Safari moves the page up
 * for a field that was tapped. For one the page itself goes to -- the name of
 * an index after two taps on its chip, the box of a question -- it does not, and
 * the name is typed out of sight. The page is as high as the window and does
 * not scroll, except then: by as much as the keyboard covers.
 *
 * The window that is asked, and moved, is the one of the page round this when
 * the site frames it: a frame is not told that its foot is covered.
 *
 * @returns {() => void} stops it again
 */
export function aboveKeyboard(page = globalThis) {
	let outer = page;
	let frame = null;
	try {
		if (page.parent !== page && page.parent.visualViewport) { outer = page.parent; frame = page.frameElement; }
	} catch { /* framed by a page of somebody else's: only this window can be asked */ }
	const view = outer.visualViewport;
	if (!view) return () => {};
	let clock = 0;
	const look = () => {
		const field = page.document.activeElement;
		if (!field?.matches?.(TYPED)) return;
		// A small window comes up whole, its buttons with it, where there is room.
		const whole = field.closest?.('dialog')?.getBoundingClientRect();
		const box = whole && whole.bottom - whole.top + 2 * ABOVE_KEYS < view.height ? whole : field.getBoundingClientRect();
		// Where what is seen begins, in the pixels the box is given in.
		const top = view.pageTop - outer.scrollY - (frame?.getBoundingClientRect().top ?? 0);
		const under = box.bottom + ABOVE_KEYS - (top + view.height);
		// A box higher than what is left of the window keeps its first line.
		const room = box.top - ABOVE_KEYS - top;
		if (under > 0 && room > 0) outer.scrollBy(0, Math.min(under, room));
	};
	const soon = () => {
		clearTimeout(clock);
		// Nothing covers the window: no keyboard, or one that makes the page itself lower.
		if (outer.document.documentElement.clientHeight - view.height * view.scale < LEAST_KEYS) return;
		clock = setTimeout(look, OWN_PAN_MS);
	};
	view.addEventListener('resize', soon);
	page.document.addEventListener('focusin', soon);
	return () => {
		clearTimeout(clock);
		view.removeEventListener('resize', soon);
		page.document.removeEventListener('focusin', soon);
	};
}

/**
 * Has a bar say at which of its ends there is more of it, for as long as the
 * window is small: `runs-on-before` and `runs-on-after`, which the stylesheet
 * fades. Looked at when it is moved, when its size changes and when what is in
 * it does.
 *
 * @param {HTMLElement} node
 * @param {() => HTMLElement|null} [chosen]  the button of it that is to be in
 *   sight whatever size the bar comes to have, as when a phone is turned
 */
export function slide(node, chosen = () => null) {
	if (!node || strips.has(node)) return;
	let owed = 0;
	const look = () => {
		owed = 0;
		const room = node.scrollWidth - node.clientWidth;
		// A pixel's worth is rounding, not a button out of sight.
		node.classList.toggle('runs-on-before', small && node.scrollLeft > 1);
		node.classList.toggle('runs-on-after', small && room - node.scrollLeft > 1);
	};
	const soon = () => { owed ||= requestAnimationFrame(look); };
	const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
		slideTo(chosen());
		soon();
	});
	const inside = typeof MutationObserver === 'undefined' ? null : new MutationObserver(soon);
	const strip = {
		watch(on) {
			size?.disconnect();
			inside?.disconnect();
			node.removeEventListener('scroll', soon);
			if (on) {
				size?.observe(node);
				inside?.observe(node, {
					childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'],
				});
				node.addEventListener('scroll', soon, { passive: true });
			}
			soon();
		},
	};
	strips.set(node, strip);
	strip.watch(small);
}

/** Brings one of a bar's buttons into sight, sideways only: nothing above it is moved. */
export function slideTo(node) {
	const strip = node?.parentElement;
	if (!small || !strip) return;
	const a = node.getBoundingClientRect();
	const b = strip.getBoundingClientRect();
	// With a little of the next one, which says that there is one.
	const beside = 28;
	if (a.left < b.left + beside) strip.scrollLeft -= b.left + beside - a.left;
	else if (a.right > b.right - beside) strip.scrollLeft += a.right - (b.right - beside);
}
