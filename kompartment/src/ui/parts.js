/**
 * Pieces both side panels are built from.
 *
 * The left panel and the inspector rail are different views over the same
 * model, and a control that looks and behaves differently in each is a small
 * tax on everyone who uses both. So the collapsible section lives here, once,
 * and each panel supplies only what it cannot share: the open state, which the
 * left panel keeps in the application state and the rail keeps per section
 * across selections.
 */

/**
 * A field that keeps what is typed as it is typed. A phone's keyboard begins
 * the first word with a capital and puts one of its own in the place of a word
 * it does not know, and what is typed here is names, equations and numbers:
 * `doseCoeff` came out as another block. Every one-line box is made so (`el`),
 * and the boxes of many lines that hold no prose are.
 */
export const asTyped = (field) => {
	field.setAttribute?.('autocapitalize', 'none');
	field.setAttribute?.('autocorrect', 'off');
	return field;
};

/** The properties a browser reads as text, where `null` would be the word. */
const WORDS = new Set(['title', 'placeholder', 'className', 'id', 'name', 'alt']);

/** The kinds of `input` that take text. */
const TEXT = new Set([undefined, 'text', 'search']);

/**
 * One DOM element, with properties and children: the helper every panel is
 * built from. Here, once -- it used to be pasted into fifteen files, byte for
 * byte, and a fix to it would have been fifteen fixes.
 */
export const el = (tag, props = {}, ...kids) => {
	// A hyphenated name is an *attribute*, not a property: `aria-label` and
	// `aria-hidden` written as properties land as plain JS fields on the
	// element and reach neither the accessibility tree nor the stylesheet.
	// Nineteen of them across the panels said nothing at all --
	// including the accessible name of every value box in the left panel,
	// which is the one place a screen reader has to be told what a field is,
	// since the name beside it is a label that deliberately labels nothing.
	const attrs = {};
	const n = document.createElement(tag);
	for (const k of Object.keys(props)) {
		if (k.includes('-')) attrs[k] = props[k];
		// What is not there is left out: the browser would write the word
		// `undefined` for it, in the box or as the tooltip.
		else if (props[k] !== undefined && !(props[k] === null && WORDS.has(k))) n[k] = props[k];
	}
	if (tag === 'input' && TEXT.has(props.type)) asTyped(n);
	for (const [k, v] of Object.entries(attrs)) {
		if (v == null || v === false) n.removeAttribute(k);
		else n.setAttribute(k, v === true ? '' : String(v));
	}
	for (const k of kids.flat()) {
		if (k == null || k === false) continue;
		n.append(k.nodeType ? k : document.createTextNode(String(k)));
	}
	return n;
};

/** What a label can name, in the forms here. */
const FIELD = 'input, select, textarea';
let tied = 0;

/**
 * The id a control was given by whoever made it, which finds it again when the
 * form around it has been drawn anew; not one from `tieLabels`, which is another
 * each time.
 */
export const ownId = (node) => (/^field-\d+$/.test(node.id) ? '' : node.id || '');

/**
 * The parts of `host` that are folded out, to be so again once it has been drawn anew:
 * `const again = foldedOut(host); ...drawn...; again();`. Those with a `data-fold` of
 * their own, by which each is found; a panel's sections keep theirs with their caller
 * (see `section`). None is folded in that is drawn open.
 */
export function foldedOut(host) {
	const parts = () => [...host.querySelectorAll('details[data-fold]')];
	const open = new Set(parts().filter((part) => part.open).map((part) => part.dataset.fold));
	return () => { for (const part of parts()) if (open.has(part.dataset.fold)) part.open = true; };
}

/**
 * Ties every label in `root` to the field after it in its row, so that a press
 * on the word goes to the field and a screen reader says the word with it. A
 * label with its field inside it, or that names one already, is left as it is.
 *
 * @template {HTMLElement} T
 * @param {T} root
 * @returns {T}  the same
 */
export function tieLabels(root) {
	for (const label of root.querySelectorAll('label:not([for])')) {
		if (!label.textContent.trim() || label.querySelector(FIELD)) continue;
		for (let next = label.nextElementSibling; next && next.tagName !== 'LABEL'; next = next.nextElementSibling) {
			const field = next.matches(FIELD) ? next : next.querySelector(FIELD);
			if (!field) continue;
			if (!field.id) { tied += 1; field.id = `field-${tied}`; }
			label.htmlFor = field.id;
			break;
		}
	}
	return root;
}

/**
 * What the boxes in each row of a list are called by: what the row is about, and
 * which row it is too where another is about the same.
 *
 * @param {Array<string|null|undefined>} names
 * @returns {string[]}
 */
export function rowNames(names) {
	const all = names.map((n) => String(n ?? '').trim());
	return all.map((name, i) => (name && all.indexOf(name) === i && all.lastIndexOf(name) === i ? name : `${name} (row ${i + 1})`.trim()));
}

/**
 * The choices of a list, for a value that comes out of a file.
 *
 * A file may say what is none of them: a solver of another version, a block
 * that is gone. That stands first then, as it is written. With nothing chosen a
 * browser shows the first of a list, as if the file said that one, and choosing
 * it is no change.
 *
 * @param {Array<[string|number|null, string]>} options  each value, and what it is called
 * @param {string|number|null|undefined} value
 * @returns {HTMLOptionElement[]}
 */
export function choiceList(options, value) {
	const now = String(value ?? '');
	const all = options.map(([v, words]) => [String(v ?? ''), words]);
	if (!all.some(([v]) => v === now)) all.unshift([now, now || '\u2014']);
	return all.map(([v, words]) => el('option', { value: v, selected: v === now }, words));
}

/**
 * One SVG element with its attributes: `el` for the diagram, the icons and
 * the figures. Here, once, as `el` is. An attribute given as null or undefined
 * is left off, so a caller can write `{ rx: round ? 4 : null }`.
 */
export const svg = (tag, attrs = {}) => {
	const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
	for (const [k, v] of Object.entries(attrs)) {
		if (v != null) n.setAttribute(k, String(v));
	}
	return n;
};

/**
 * A row of a tree, as far as every tree here has one: where it is in the
 * tree, and the twisty that opens it. The block tree and the Save dialog's
 * two trees each put their own things after the twisty.
 *
 * @param {number} depth  1 at the top
 * @param {{cls?: string, expandable?: boolean, open?: boolean}} spec
 * @param {(open: boolean) => void} onOpen  the twisty clicked, with what the row is to be
 * @returns {{node: HTMLElement, twisty: HTMLElement}}
 */
export function treeRow(depth, spec, onOpen) {
	const node = el('div', {
		className: `trow${spec.cls ? ` ${spec.cls}` : ''}`,
		role: 'treeitem',
		tabIndex: -1,
	});
	node.setAttribute('aria-level', String(depth));
	node.style.paddingLeft = `${4 + (depth - 1) * 13}px`;
	// Drives the hairlines that show which container a row is in; see
	// `.trow` in the stylesheet.
	node.style.setProperty('--depth', String(depth));
	if (spec.expandable) node.setAttribute('aria-expanded', spec.open ? 'true' : 'false');
	const twisty = el('span', {
		className: `twisty${spec.expandable ? '' : ' is-leaf'}`,
		'aria-hidden': 'true',
	}, spec.expandable ? '▸' : '');
	if (spec.expandable) {
		twisty.addEventListener('click', (ev) => {
			ev.stopPropagation();
			onOpen(!spec.open);
		});
	}
	return { node, twisty };
}

/**
 * Whether a fold of a search's answer is drawn open.
 *
 * While a search or a filter narrows a tree, everything still holding a match
 * is open -- a result you have to go digging for is not a result -- but for
 * the folds shut in the answer: `shut` holds each with the matches it held
 * when it was shut. One stays shut while everything it holds is among those,
 * as it is with the search narrowed or widened back, and opens, forgetting it
 * was shut, once it holds a match it did not: a fold shut over one answer
 * never hides what another finds. They are kept apart from the tree's own
 * folds, which are what clearing the search brings back. The left panel's
 * tree, the import dialog's and the two trees of a choice (./tree.js,
 * ./importblocks.js, ./dualtree.js) all fold their answers by this.
 *
 * @param {Map<string, Set<string>>} shut  the folds shut in the answer; one that opens is taken out
 * @param {string} key
 * @param {() => Iterable<string>} holds   the matches the fold holds now, asked only of a shut one
 * @returns {boolean}
 */
export function openInAnswer(shut, key, holds) {
	const held = shut.get(key);
	if (!held) return true;
	for (const name of holds()) {
		if (!held.has(name)) {
			shut.delete(key);
			return true;
		}
	}
	return false;
}

/**
 * The part of the window this tool can be seen in, as `{ top, bottom, left,
 * right }` in the window's pixels.
 *
 * On its own that is the whole window. Framed in the site's page it is not:
 * the page's header and footer are drawn over the top and the bottom of the
 * frame, and the body keeps their heights as its padding so that the tool
 * fills what is left (see css/theme-kvotab.css). Anything that places itself
 * against the window -- a menu, a completion list, a floating window -- has to
 * place itself against this instead, or a menu opened near the bottom opens
 * under the page's footer, where the rows it hides cannot be reached at all.
 */
export function visibleBox() {
	const cs = document.body ? getComputedStyle(document.body) : null;
	const top = Math.max(0, parseFloat(cs?.paddingTop) || 0);
	const bottom = Math.max(0, parseFloat(cs?.paddingBottom) || 0);
	return { top, bottom: window.innerHeight - bottom, left: 0, right: window.innerWidth };
}

/**
 * The modal window in front of everything, or null where there is none. Such a
 * window is drawn over the whole page, and nothing outside it can be pressed:
 * a menu, a notice or a list that is to be used while it is open has to be
 * inside it.
 */
export const frontWindow = () => [...document.querySelectorAll('dialog:modal')].at(-1) ?? null;

/**
 * At most one call per `ms`, with the last one always made.
 *
 * For a colour picker, which reports every colour the pointer crosses on the
 * way to the one chosen -- hundreds per sweep -- and each report used to run
 * the whole edit pipeline: undo, the scan for problems, every panel redrawn.
 * On a large model that was a diagram that could not keep up with the hand.
 * The picker still previews live; it does so a few times a second. A block's
 * picker in its settings uses it, and a sub-system's opened from the diagram.
 */
export function throttled(fn, ms) {
	let timer = null;
	let pending = false;
	return () => {
		if (timer) { pending = true; return; }
		fn();
		timer = setTimeout(() => {
			timer = null;
			if (pending) { pending = false; fn(); }
		}, ms);
	};
}

/**
 * Enter with ⌘ or Ctrl held, which is no control's own: it runs the model, and
 * in a window that is to be answered it presses the main button, whatever has
 * the keyboard. So what answers to Enter lets this one pass.
 */
export const isRunKey = (ev) => ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey);

/** So many of something: `1 block`, `4 blocks`. */
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * A message of the engines or the importers, as the page shows it.
 *
 * They say one sentence for any number, `3 block(s)`, and write a dash as two
 * hyphens: each of them does in its own language, and they are compared word
 * for word. Whoever reads one is told the number, and sees a dash. What stands
 * in double quotes, straight or curled, is the model's, an equation or a name
 * most often, and is left as it is.
 */
export const asRead = (message) => String(message ?? '').replace(
	/"[^"]*"|\u201c[^\u201d]*\u201d|( -- )|\b(\d[\d,]*)((?: [^\s()\d]+)+?)\(s\)( were\b)?/g,
	(all, dash, n, what, were = '') => (dash ? ' \u2014 '
		: n === undefined ? all
			: n === '1' ? `${n}${what}${were && ' was'}` : `${n}${what}s${were}`),
);

/** A size as people say one: 640 kB, 29 MB, 1.2 GB -- never a handful of bytes. */
export function sizeText(bytes) {
	return bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(1)} GB`
		: bytes >= 1048576 ? `${Math.max(1, Math.round(bytes / 1048576))} MB`
			: `${Math.max(1, Math.round(bytes / 1024))} kB`;
}

/**
 * Controls on a heading's line -- a section's (i), the Information card's
 * buttons -- that are not in its <summary>. A button inside one is a control
 * inside a control, which keyboards and screen readers do not all reach, and
 * Chrome reports each one in the console ("An interactive element was found
 * within a <summary> element"). Nor can they go after the <summary> inside
 * the <details>, which shows nothing else while it is shut. So they go in a
 * bar before the <details>, in a frame holding the two, and the summary keeps
 * a room where they stood (`toolsRoom`): the bar is drawn over it and the
 * room is kept as big as the bar, so the summary lays out as it did and the
 * controls are where they were. The frame is what goes into the panel
 * (`frameOf`); the body still goes into the <details>.
 */
const frames = new WeakMap();		// the <details> -> { frame, bar, room }
const followed = new Map();			// the frame -> its parts, while it is in the page
const resized = typeof ResizeObserver === 'function'
	? new ResizeObserver((entries) => {
		for (const e of entries) fitTools(e.target.closest('.panel-frame'));
	})
	: null;

/** The room a summary keeps for its controls, laid out where they were. */
export const toolsRoom = () => el('span', { className: 'panel-tools-room', 'aria-hidden': 'true' });

/** The <details>, its summary holding a `toolsRoom`, in a frame with a bar of `controls` before it. */
export function framed(box, ...controls) {
	const bar = el('span', { className: 'panel-tools' }, ...controls);
	const frame = el('div', { className: 'panel-frame' }, bar, box);
	const summary = box.querySelector(':scope > summary');
	const room = summary?.querySelector('.panel-tools-room') ?? null;
	frames.set(box, { frame, bar, room });
	if (room) {
		followed.set(frame, { bar, summary, room, seen: false });
		if (resized) {
			resized.observe(bar);
			resized.observe(summary);
		}
	}
	return frame;
}

/** What goes into the panel for a section: its frame, or the section itself. */
export const frameOf = (box) => frames.get(box)?.frame ?? box;
/** The bar a section's heading controls go in, or null. */
export const toolsOf = (box) => frames.get(box)?.bar ?? null;
/** The room its summary keeps for them, or null. */
export const roomOf = (box) => frames.get(box)?.room ?? null;

/* The room as big as the bar, and the bar where the room is. Fitted again
   whenever either changes size; hidden while the summary is. */
function fitTools(frame) {
	const f = frame && followed.get(frame);
	if (!f) return;
	if (!frame.isConnected) {
		// Out of the page after being in it -- the panels are rebuilt on every
		// edit -- or not yet in it, when the observer calls again on its layout.
		if (f.seen) {
			resized?.unobserve(f.bar);
			resized?.unobserve(f.summary);
			followed.delete(frame);
		}
		return;
	}
	f.seen = true;
	const shown = f.summary.getClientRects().length > 0;
	if (!shown) {
		f.bar.hidden = true;
		return;
	}
	if (f.bar.hidden) {
		// Back in sight -- the panels were away while an app ran -- and the
		// bar comes back a frame later, not in the observer's own turn: the
		// bar is watched as well, and a size changed while sizes are being
		// reported is an error the browser raises on the window.
		f.owed ||= requestAnimationFrame(() => {
			f.owed = 0;
			f.bar.hidden = false;
			fitTools(frame);
		});
		return;
	}
	// To the fraction of a pixel: offsetWidth rounds, and a room pushed to
	// the right-hand end would start half a pixel away from the controls.
	const size = f.bar.getBoundingClientRect();
	f.room.style.width = `${size.width}px`;
	f.room.style.height = `${size.height}px`;
	const b = frame.getBoundingClientRect();
	const r = f.room.getBoundingClientRect();
	f.bar.style.left = `${r.left - b.left - frame.clientLeft}px`;
	f.bar.style.top = `${r.top - b.top - frame.clientTop}px`;
}

/**
 * A collapsible panel section.
 *
 * The badge is what a closed section says about itself -- the time span and
 * solver, how many parameters, how many index combinations are set. A header
 * that says only "Simulation" makes you open it to learn anything. It is
 * hidden once the section is open, where the contents say more.
 *
 * With an (i), or `tools` for the Information card's buttons, the section is
 * framed (see `framed`): the panel takes `frameOf(box)`.
 *
 * @param {{id?: string, title: string, badge?: string, badgeTitle?: string,
 *          open?: boolean, onToggle?: (open: boolean) => void,
 *          info?: HTMLElement, tools?: boolean}} opts
 * @returns {HTMLDetailsElement} append the body to it
 */
export function section({
	id = '', title, badge = '', badgeTitle = '', open = true, onToggle = null, info = null, tools = false,
}) {
	const box = el('details', { className: 'panel-section', open: !!open });
	if (id) box.dataset.section = id;
	// Setting `open` at construction queues a toggle event of its own, and
	// reporting that as a choice would overwrite the caller's rule with
	// whatever it happened to render first -- a section that opens only when
	// it has something in it would stay open for every block after the first.
	// Only a change away from the state we set is a real toggle.
	let known = !!open;
	if (onToggle) {
		box.addEventListener('toggle', () => {
			if (box.open === known) return;
			known = box.open;
			onToggle(box.open);
		});
	}
	box.append(el('summary', {},
		el('span', { className: 'panel-section-title' }, title),
		badge
			? el('span', { className: 'panel-section-badge', title: badgeTitle }, badge)
			: null,
		// What the section holds, behind an (i) at the end of the heading:
		// see ./infopanel.js. Drawn over the room kept for it here rather
		// than in the summary (see `framed`), so its click is its own and
		// does not fold the section.
		info || tools ? toolsRoom() : null));
	if (info || tools) framed(box, info);
	return box;
}
