/**
 * Transfer matrix.
 *
 * Laid out the way a Jacobian is drawn: **the blocks are on the diagonal and
 * the interactions are off it**. Row i, column j is what flows out of the
 * block named at (i,i) and into the block named at (j,j), so the diagonal is a
 * staircase of names and everything beside it is a transfer.
 *
 * That saves the header band a from/to grid needs -- the diagonal is the
 * header, in both directions at once -- and it is the shape anyone who has
 * looked at a sparsity pattern already knows how to read. Each filled cell
 * carries the elbow that says which way it runs: in along its row from the
 * name on the diagonal, out down or up its column to the other one.
 *
 * The extra row and column marked "outside" are transfers with no compartment
 * at one end -- inflows from, and outflows to, the world beyond the model.
 *
 * A click selects and a double-click opens, as everywhere else; nothing is
 * made by a click. What can be made, and done, is on the right-click, which
 * depends on where it lands -- see `wireMenu`. A tile on the diagonal can be
 * dragged along it to another place among its neighbours -- see
 * `wireArrange`.
 */

import * as ed from '../domain/edit.js';
import { qualifiedName, baseName, parentOf } from '../domain/systems.js';
import { inkFor } from './ink.js';
import {
	heldUnder, heldBy, carriedBy, peakOf, scaleFor, positionOn, tintAt, amountText, rateUnit,
} from './holdings.js';
import { el, svg } from './parts.js';
import { storedText, storeText } from './browserstore.js';
import { carry, shieldOver, seenOf } from './carry.js';
import { openMenu } from './menu.js';
import { wheelPixels } from './wheel.js';
import { menuPressed, pinches } from './touch.js';
import { symbolNodes } from './symbol.js';
import { sizeFor, wordPieces } from './nodelabels.js';
import { hasSymbol } from '../domain/symbol.js';

const OUTSIDE = 'outside';

/**
 * Which way a cell runs, drawn as the path it takes.
 *
 * A cell's donor is the name on the diagonal along its own row and its
 * receiver is the name on the diagonal down its own column, so the flow is an
 * elbow: in along the row, a quarter turn, out along the column. Which way it
 * turns follows from which side of the diagonal the cell is on, and that is
 * the whole of what has to be said -- above it the receiver is further down
 * the list, below it the receiver is further up.
 *
 * Drawn rather than written, because an arrow that traces the route needs no
 * convention remembered: the line starts where the donor's name is and ends
 * pointing at the receiver's.
 *
 * @param {boolean} down true above the diagonal, where the flow turns down
 */
function flowArrow(down) {
	const g = svg('svg', {
		class: 'matrix-arrow', viewBox: '0 0 22 22', width: 16, height: 16,
		'aria-hidden': 'true', focusable: 'false',
	});
	g.append(svg('path', {
		class: 'matrix-arrow-line',
		// Above the diagonal: in from the left (the donor is back along the
		// row), turning down. Below it: in from the right, turning up.
		d: down ? 'M 2 5 H 11 Q 15 5 15 9 V 12' : 'M 20 17 H 11 Q 7 17 7 13 V 10',
		fill: 'none',
	}));
	g.append(svg('path', {
		class: 'matrix-arrow-head',
		d: down ? 'M 15 18.5 l 3.4 -5.4 h -6.8 z' : 'M 7 3.5 l 3.4 5.4 h -6.8 z',
	}));
	return g;
}

/**
 * A block's own colour, if it was given one.
 *
 * Only the explicit choice: a block with no colour keeps the cell's theme
 * background, the way it keeps the diagram's default fill. `findBlock` walks
 * every collection, so this is the one lookup rather than a guess from which
 * list the name came out of.
 */
function colorOf(project, name, index = null) {
	const block = ed.findBlock(project, name, index)?.block;
	const color = String(block?.color ?? '').trim();
	return color || null;
}

/**
 * Whether no flux can ever run from a block of kind `ka` into one of kind
 * `kb` -- `null` for outside the model.
 *
 * The rule a line drawn on the diagram follows (`_legalTargets` in
 * ./graph.js): nothing is delivered into waste packages, and a release -- out
 * of a path, or out of packages -- is not delivered straight into a path. The
 * grid had only the second, and for paths alone: a cell offered to deliver
 * into a set of packages and then reported that it could not.
 */
function refused(ka, kb) {
	return kb === 'waste_package' || (ed.RELEASING.has(ka) && kb === 'farfield');
}

/** What `refused` says, in words, about the pair named `from` and `to`. */
function refusalText(kb, from, to) {
	return kb === 'waste_package'
		? `${to} is a set of waste packages: nothing flows into them, their release comes out.`
		: `A release from ${from} cannot be delivered straight into ${to}: give it a `
			+ 'compartment in between.';
}

// --- slots -------------------------------------------------------------------

/** What a slot stands for when a flux lands on it; undefined for a label. */
const idOf = (slot) => (slot.kind === 'block' ? slot.name
	: slot.kind === 'group' ? slot.path
		: slot.kind === 'outside' ? null : undefined);
/** What to call it on screen, and what to call it in a tooltip. */
const nameOf = (slot) => (slot.kind === 'outside' ? OUTSIDE : slot.local);
const fullOf = (slot) => (slot.kind === 'block' ? slot.name
	: slot.kind === 'outside' ? 'outside the model'
		: slot.group ? `group ${slot.local}` : slot.path);

/** Whether a slot is inside the open sub-system at `f`. */
const within = (f, at) => at > f.from && at <= f.to;

/**
 * The open sub-system whose band a cell is part of, if any: the band runs
 * along the top row and down the left column of the group its header opens.
 */
function bandOf(frames, r, c, i, j) {
	return r.kind === 'head'
		? frames.find((f) => f.path === r.path && within(f, j))
		: frames.find((f) => f.path === c.path && within(f, i));
}

// --- the sheet ---------------------------------------------------------------
//
// The grid is n squares by n, and n is every block and fold on it: a
// sub-system of five hundred blocks opened with its groups is six hundred, a
// third of a million squares, and nearly all of them empty. A table draws an
// element for every one of them, and the grid is drawn again at every edit --
// seconds each time. So the grid is a sheet instead, `--n` squares of
// `--cell` each way, and only what is there is drawn on it: the tiles on the
// diagonal and the squares that hold a flux, placed by row and column, the
// strips of squares that no flux can cross under them, and over them the
// frames round what is open and the lines between the squares. An empty
// square is no element at all. What it says on hover (`wireTips`) and what its
// right-click offers (`menuAt`) are found from where the pointer is
// (`cellAt`).

/** Puts `node` on the sheet at row `i`, column `j`, `h` squares tall and `w` wide. */
function place(node, i, j, h = 1, w = 1) {
	node.style.setProperty('--i', String(i));
	node.style.setProperty('--j', String(j));
	if (h !== 1) node.style.setProperty('--h', String(h));
	if (w !== 1) node.style.setProperty('--w', String(w));
	return node;
}

/**
 * The strips of empty squares that are not plain, as `{kind, i, j, h, w}` --
 * `kind` the class it is drawn with; on a band, `path`, the open sub-system's
 * or group's whose band it is, and `group` on a group's -- in the order they
 * are drawn, each over the ones before it.
 *
 * `na` first: the squares no flux may fill (`refused`). Nothing flows into a
 * set of waste packages, so its whole column; and a release is not delivered
 * straight into a path, so along the row of each path and each set of
 * packages, the columns of the paths. Then an open header's own row and
 * column (`bandOf`): the band over what it frames, and `void` beyond it on
 * either side. The columns before the rows, and every strip opaque, so that
 * where a header's row crosses another header's column the row is what shows:
 * a square on a header's row is that header's, whatever its column is.
 *
 * @param {{slots: object[], frames: object[], kinds: Map<string, string>}} grid  a `matrixGrid`
 */
export function matrixFills({ slots, frames, kinds }) {
	const n = slots.length;
	const out = [];
	const kindOf = (slot) => (slot.kind === 'block' ? kinds.get(slot.name) : null);
	const paths = [];
	slots.forEach((slot, j) => {
		const kind = kindOf(slot);
		if (kind === 'waste_package') out.push({ kind: 'na', i: 0, j, h: n, w: 1 });
		if (kind === 'farfield') paths.push(j);
	});
	const runs = [];
	for (const j of paths) {
		const last = runs.at(-1);
		if (last && last.j + last.w === j) last.w++;
		else runs.push({ j, w: 1 });
	}
	slots.forEach((slot, i) => {
		if (!ed.RELEASING.has(kindOf(slot))) return;
		for (const r of runs) out.push({ kind: 'na', i, j: r.j, h: 1, w: r.w });
	});
	// From its header to the last thing it frames: a band over those, void
	// before them and after.
	const along = (f) => [
		{ kind: 'void', from: 0, to: f.from - 1 },
		{ kind: 'band', from: f.from + 1, to: f.to, group: !!f.group, path: f.path },
		{ kind: 'void', from: f.to + 1, to: n - 1 },
	].filter((s) => s.to >= s.from);
	for (const f of frames) {
		for (const s of along(f)) out.push({ kind: s.kind, group: s.group, path: s.path, i: s.from, j: f.from, h: s.to - s.from + 1, w: 1 });
	}
	for (const f of frames) {
		for (const s of along(f)) out.push({ kind: s.kind, group: s.group, path: s.path, i: f.from, j: s.from, h: 1, w: s.to - s.from + 1 });
	}
	return out;
}

/**
 * The tints of the open sub-systems and groups that have been given a colour
 * (see `.matrix-area` in app.css), over the square each frames, its header to
 * its last member both ways -- and each square in the colour of the innermost
 * of them it is in, rather than in all of theirs, which mixed a pale group
 * inside a blue sub-system to grey. So the tint of one with another inside
 * it is the strips of its square round the other's: `pieces`, as
 * `{path, color, i, j, h, w}`, none over another.
 *
 * And `bands`, the colour each open one's band takes by its path: its own, or
 * where it has none the colour of the area it is in, so that its band is a
 * stronger tint of the colour round it rather than the accent mixed with it.
 * And `colours`, the colour each open one was given itself, by its path, for
 * its frame (`matrixEdges`): a frame with none is in the theme's, which says
 * that it has none.
 *
 * @param {object} project
 * @param {{frames: object[], groups?: Map}} grid  a `matrixGrid`
 * @returns {{pieces: object[], bands: Map<string, string>, colours: Map<string, string>}}
 */
export function matrixTints(project, { frames, groups = ed.groupIndex(project) }) {
	const bands = new Map();
	const colours = new Map();
	const areas = [];
	// The frames round the one at hand, the innermost last, each with the
	// area whose colour it is in. Frames nest, so the frames in the order of
	// their headers are each inside the last one still open at that header.
	const around = [];
	for (const f of [...frames].sort((a, b) => a.from - b.from)) {
		while (around.length && around.at(-1).to < f.from) around.pop();
		const outer = around.at(-1)?.area ?? null;
		const color = f.group ? ed.groupColor(project, f.path, groups) : ed.systemColor(project, f.path);
		let area = outer;
		if (color) {
			colours.set(f.path, color);
			area = { path: f.path, color, from: f.from, to: f.to, holes: [] };
			areas.push(area);
			outer?.holes.push(area);
		}
		if (area) bands.set(f.path, area.color);
		around.push({ to: f.to, area });
	}
	// Each area's square less the squares of the areas inside it: those are
	// on the diagonal, apart and in order, so what is left is row upon row of
	// the whole width between them, and beside each one, its rows to the left
	// and to the right of it.
	const pieces = [];
	for (const a of areas) {
		const piece = (i, h, j, w) => {
			if (h > 0 && w > 0) pieces.push({ path: a.path, color: a.color, i, j, h, w });
		};
		const width = a.to - a.from + 1;
		let row = a.from;
		for (const hole of a.holes) {
			piece(row, hole.from - row, a.from, width);
			const h = hole.to - hole.from + 1;
			piece(hole.from, h, a.from, hole.from - a.from);
			piece(hole.from, h, hole.to + 1, a.to - hole.to);
			row = hole.to + 1;
		}
		piece(row, a.to - row + 1, a.from, width);
	}
	return { pieces, bands, colours };
}

/**
 * The frames round what is open, as strips along their edges:
 * `{dashed, side, line, from, to, color}` -- the edge `side` of row or column
 * `line`, from square `from` to `to` along it, in `color` where the frame was
 * given a colour of its own (`colourOf`) and null where it is in the theme's.
 * A group's frame is dashed, a sub-system's solid. Where two frames share an
 * edge -- a sub-system whose last member is a sub-system too -- the edge is
 * one strip, drawn once, or where their colours differ, in the inner one's
 * along the inner one's part of it, as a square is tinted by the innermost
 * frame round it; the dashed strips first, so that a solid one on the same
 * edge is over them.
 */
export function matrixEdges(frames, colourOf = () => null) {
	const by = new Map();
	for (const f of frames) {
		const dashed = !!f.group;
		const color = colourOf(f) ?? null;
		for (const [side, line] of [['top', f.from], ['bottom', f.to], ['left', f.from], ['right', f.to]]) {
			const key = `${dashed}\u0000${side}\u0000${line}`;
			if (!by.has(key)) by.set(key, { dashed, side, line, spans: [] });
			by.get(key).spans.push({ from: f.from, to: f.to, color });
		}
	}
	const out = [];
	for (const { dashed, side, line, spans } of by.values()) {
		// Whose edge each square along it is: frames nest, so the outermost
		// first and each one inside it over it.
		spans.sort((a, b) => a.from - b.from || b.to - a.to);
		const lo = spans[0].from;
		let hi = lo;
		for (const s of spans) hi = Math.max(hi, s.to);
		const at = new Array(hi - lo + 1);
		for (const s of spans) at.fill(s.color, s.from - lo, s.to - lo + 1);
		let run = null;
		for (let k = lo; k <= hi; k++) {
			const color = at[k - lo];
			if (color === undefined) run = null;
			else if (run && run.color === color) run.to = k;
			else out.push(run = { dashed, side, line, from: k, to: k, color });
		}
	}
	return out.sort((a, b) => Number(b.dashed) - Number(a.dashed));
}

/**
 * One of `matrixEdges`' strips, placed on the sheet: the row or the column of
 * squares it runs along, with the edge drawn inside them -- along their top
 * or bottom, down their left or right -- where each square drew its own
 * piece of it, inside the line between squares (see `.matrix-edge`).
 */
function edgeStrip({ dashed, side, line, from, to, color = null }) {
	const across = side === 'top' || side === 'bottom';
	const far = side === 'bottom' || side === 'right';
	const strip = el('div', {
		className: `matrix-edge ${across ? 'is-across' : 'is-down'} ${dashed ? 'is-dashed' : 'is-solid'}${far ? ' is-far' : ''}`,
	});
	// A frame given a colour is drawn in it (see `.matrix-edge` in app.css).
	if (color) strip.style.setProperty('--own', color);
	return across ? place(strip, line, from, 1, to - from + 1) : place(strip, from, line, to - from + 1, 1);
}

/**
 * The square under the pointer (or under a tile, for a menu from the
 * keyboard): `{i, j}`, or null off the sheet. A square with something in it
 * says where it is; an empty one is found from where on the sheet the point
 * is, every square being the same.
 */
function cellAt(sheet, view, ev) {
	const t = ev.target instanceof Element ? ev.target : null;
	if (!t || !sheet.contains(t)) return null;
	const box = t.closest('.matrix-self, .matrix-pair');
	if (box && sheet.contains(box)) {
		const i = Number(box.dataset.i);
		return { i, j: box.dataset.j == null ? i : Number(box.dataset.j) };
	}
	const n = view.slots.length;
	const r = sheet.getBoundingClientRect();
	if (!n || !(r.width > 0 && r.height > 0)) return null;
	const i = Math.floor(((ev.clientY - r.top) / r.height) * n);
	const j = Math.floor(((ev.clientX - r.left) / r.width) * n);
	return i >= 0 && i < n && j >= 0 && j < n ? { i, j } : null;
}

/**
 * What an empty square says when the pointer rests on it: what the band of an
 * open header frames, why no flux may fill it, or that a fold is in the way.
 * Nothing for a square that holds something, or for a plain empty one.
 */
export function emptyTitle(view, i, j) {
	const r = view.slots[i];
	const c = view.slots[j];
	if (!r || !c || i === j) return '';
	if (r.kind === 'head' || c.kind === 'head') {
		const band = bandOf(view.frames, r, c, i, j);
		if (!band) return '';
		return band.group
			? `group ${ed.groupName(band.path)} \u2014 what it holds is framed here, under the names it always had`
			: `${band.path} \u2014 everything inside it is framed here`;
	}
	if (view.pairAt(i, j).length) return '';
	const kb = view.kinds.get(idOf(c));
	if (refused(view.kinds.get(idOf(r)), kb)) return refusalText(kb, fullOf(r), fullOf(c));
	if (r.kind === 'group' || c.kind === 'group') {
		return `${fullOf(r.kind === 'group' ? r : c)} is folded up. Unfold it `
			+ 'to connect the block inside it that a flux would belong to.';
	}
	return '';
}

// --- zoom ------------------------------------------------------------------
//
// Every cell is the same square (`--cell` in app.css), so the grid reads as
// the matrix it is -- a pattern whose shape says something about the model --
// rather than as a table whose columns are as wide as their longest rate. A
// square big enough to read a rate in is too big to see a landscape model's
// pattern in, so the grid zooms: the buttons above it, or the wheel -- a
// pinch on a trackpad too -- about the pointer, as the diagram does.
// By CSS `zoom` on the sheet, which scales its layout and not only its
// picture, so the panel's scrollbars stay true.

const ZOOM_MIN = 0.2;
const ZOOM_MAX = 2.5;
const ZOOM_STEP = 1.25;
const ZOOM_KEY = 'kompartment.matrixZoom';

/**
 * How far a pixel of wheel zooms: the diagram's rate (`_onWheel` in
 * ./graph.js), so that a notch does the same to both views of one model.
 */
const WHEEL_RATE = 0.0015;

/** The zoom, kept for the next visit: a view setting, so the browser's, not the model's. */
let zoom = (() => {
	const z = Number(storedText(ZOOM_KEY));
	return Number.isFinite(z) && z > 0 ? clampZoom(z) : 1;
})();

function clampZoom(z) {
	return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
}

/** The zoom the grid is drawn at. */
export function matrixZoom() {
	return zoom;
}

/**
 * Zooms the grid in `host` to `next`, keeping the point at (`cx`, `cy`) --
 * window coordinates -- where it is on screen; the middle of the view when no
 * point is given, which is what the buttons mean.
 */
export function setMatrixZoom(host, next, cx = null, cy = null) {
	const sheet = host.querySelector('.matrix');
	const z = clampZoom(next);
	if (!sheet || z === zoom) { zoom = z; return; }
	const r = host.getBoundingClientRect();
	const px = (cx ?? r.left + host.clientWidth / 2) - r.left;
	const py = (cy ?? r.top + host.clientHeight / 2) - r.top;
	// Where the sheet starts in the scrolled content, and where the point is
	// within it: the sheet is what scales, so the point scales about its
	// corner.
	const t = sheet.getBoundingClientRect();
	const ox = t.left - r.left + host.scrollLeft;
	const oy = t.top - r.top + host.scrollTop;
	const k = z / zoom;
	const inX = px + host.scrollLeft - ox;
	const inY = py + host.scrollTop - oy;
	zoom = z;
	sheet.style.zoom = String(z);
	host.scrollLeft = ox + inX * k - px;
	host.scrollTop = oy + inY * k - py;
	storeText(ZOOM_KEY, z);
	const level = host.querySelector('.matrix-zoom-level');
	if (level) level.textContent = `${Math.round(z * 100)}%`;
}

/** The zoom that puts the whole grid in the panel, no larger than 100%. */
function fitZoom(host) {
	const sheet = host.querySelector('.matrix');
	if (!sheet) return zoom;
	const t = sheet.getBoundingClientRect();
	// What is over the grid: the zoom and, with a run shown on the grid, the
	// strip it is shown from, with the gap under it.
	const strip = host.querySelector(':scope > .holdings-bar')?.getBoundingClientRect().height ?? 0;
	const bar = (host.querySelector('.matrix-zoom')?.getBoundingClientRect().height ?? 0) + (strip ? strip + 8 : 0);
	// The size at 100%: what is on screen, divided by the zoom it is drawn at.
	const w = t.width / zoom;
	const h = t.height / zoom;
	if (!(w > 0 && h > 0)) return zoom;
	return clampZoom(Math.min(1, (host.clientWidth - 24) / w, (host.clientHeight - bar - 24) / h));
}

/**
 * The zoom's buttons, above the grid and staying there as it scrolls -- and
 * the switch for the run on the grid, which is the page's and the diagram's
 * too (`paintHoldings`).
 */
function zoomBar(host) {
	const button = (text, title, act, cls = '') => {
		const b = el('button', { type: 'button', className: `ghost ${cls}`.trim(), title, 'aria-label': title }, text);
		b.addEventListener('click', act);
		return b;
	};
	const run = button('Results', 'Results \u2014 each block coloured by what it holds and each transfer by what it '
		+ 'carries, at a time of the last run', () => views.get(host)?.hooks.onShowRun?.(), 'matrix-run');
	run.setAttribute('aria-label', 'Show the run on the grid');
	run.setAttribute('aria-pressed', String(!!views.get(host)?.runShown));
	return el('div', { className: 'matrix-zoom', role: 'group', 'aria-label': 'Zoom' },
		button('\u2212', 'Zoom out', () => setMatrixZoom(host, zoom / ZOOM_STEP)),
		button(`${Math.round(zoom * 100)}%`, 'Back to 100%', () => setMatrixZoom(host, 1), 'matrix-zoom-level'),
		button('+', 'Zoom in', () => setMatrixZoom(host, zoom * ZOOM_STEP)),
		button('Fit', 'The whole grid in view', () => setMatrixZoom(host, fitZoom(host))),
		el('span', { className: 'tb-sep', 'aria-hidden': 'true' }),
		run,
		el('span', { className: 'hint matrix-zoom-hint' }, 'or the wheel \u00b7 drag the grid to move it'));
}

// --- the panel's gestures -----------------------------------------------------
//
// Wired once per panel: the grid is drawn again on every edit and the panel
// is not, and a listener added with each drawing would answer every gesture
// once for every edit made since the tab was opened. What a gesture needs from
// the drawing in front of it -- the model, the slots, the hooks -- is filed
// under the panel by `renderMatrix`, and read when the gesture happens.

/** What the grid on screen in a panel was drawn from. */
const views = new WeakMap();
const wired = new WeakSet();

function wire(host) {
	if (wired.has(host)) return;
	wired.add(host);
	const zoomed = zoomer(host);
	wireWheel(host, zoomed);
	wirePinch(host, zoomed);
	wirePan(host);
	wireArrange(host);
	wireMenu(host);
	wireTips(host);
}

/**
 * What an empty square says when the pointer rests on it (`emptyTitle`). An
 * empty square is no element to carry a title, so the sheet carries the one
 * of the square under the pointer -- and none while the pointer is over
 * something on the sheet, a tile with its own or the edge of a square that
 * holds one, which would otherwise say what the last empty square said.
 */
function wireTips(host) {
	host.addEventListener('pointermove', (ev) => {
		const view = views.get(host);
		const sheet = host.querySelector('.matrix');
		if (!view || !sheet) return;
		const at = ev.target === sheet ? cellAt(sheet, view, ev) : null;
		const text = at ? emptyTitle(view, at.i, at.j) : '';
		if (sheet.title !== text) sheet.title = text;
	});
}

/**
 * The wheel zooms, about the pointer, as it does on the diagram.
 *
 * The two views of one model answer the same gesture the same way and at the
 * same rate. What a plain wheel did here before -- scroll -- is a drag on the
 * grid's empty space now (`wirePan`), and the scrollbars are still there. A
 * pinch on a trackpad arrives as a wheel with Ctrl held, and zooms the grid
 * rather than the whole page.
 *
 * Sideways is left to scroll: a trackpad swiped left or right, or Shift and a
 * mouse wheel, still moves the grid along its rows, since nothing about a
 * zoom is sideways.
 */
function wireWheel(host, zoomed) {
	host.addEventListener('wheel', (ev) => {
		if (!host.querySelector('.matrix')) return;
		if (!ev.ctrlKey && Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;
		ev.preventDefault();
		zoomed(Math.exp(-wheelPixels(ev.deltaY, ev.deltaMode, host.clientHeight) * WHEEL_RATE), ev.clientX, ev.clientY);
	}, { passive: false });
}

/**
 * Two fingers do the same about the point between them, and move the grid with
 * it. One is left to the browser, which scrolls a panel under it.
 */
function wirePinch(host, zoomed) {
	pinches(host, ({ from, to, by }) => {
		if (!host.querySelector('.matrix')) return;
		host.scrollLeft -= to.x - from.x;
		host.scrollTop -= to.y - from.y;
		zoomed(by, to.x, to.y);
	});
}

/**
 * Zooms by a factor about a point, at most once a frame. A trackpad sends sixty
 * of these a second, and each one lays the sheet out again at its new size,
 * which on a grid of a few thousand fluxes is a frame's work by itself.
 */
function zoomer(host) {
	let pending = null;
	return (factor, x, y) => {
		if (pending) {
			pending.factor *= factor;
			pending.x = x;
			pending.y = y;
			return;
		}
		pending = { factor, x, y };
		requestAnimationFrame(() => {
			const p = pending;
			pending = null;
			setMatrixZoom(host, zoom * p.factor, p.x, p.y);
		});
	};
}

/** How far a press may wander and still be a click rather than a drag. */
const PAN_SLACK = 4;

/**
 * A drag on the grid's empty space moves it.
 *
 * What the wheel did before it zoomed, and what a drag on the diagram's empty
 * canvas does: a grid of any size is larger than its panel, and a drag moves
 * it both ways at once. From empty space only -- a cell with nothing in it,
 * the band along an open sub-system, the margin round the grid -- since
 * everything else on it is a button that a click selects. The middle button
 * moves it from anywhere, over the tiles too. A finger is left to the
 * browser, which already scrolls a panel under one.
 *
 * A press that never became a drag is a click on nothing, and clears the
 * selection, as it does on the diagram.
 */
function wirePan(host) {
	let drag = null;
	host.addEventListener('pointerdown', (ev) => {
		if (drag || ev.pointerType === 'touch') return;
		const middle = ev.button === 1;
		// Ctrl and a click is the Mac's right-click, and belongs to the menu.
		if (!middle && (ev.button !== 0 || ev.ctrlKey || !isEmptySpace(host, ev))) return;
		drag = {
			id: ev.pointerId, middle, x: ev.clientX, y: ev.clientY,
			left: host.scrollLeft, top: host.scrollTop, moved: false,
		};
		host.setPointerCapture(ev.pointerId);
		// No text selected across the panel while it moves, and the keyboard
		// left wherever it was.
		ev.preventDefault();
	});
	host.addEventListener('pointermove', (ev) => {
		if (!drag || ev.pointerId !== drag.id) return;
		const dx = ev.clientX - drag.x;
		const dy = ev.clientY - drag.y;
		if (!drag.moved) {
			if (Math.hypot(dx, dy) < PAN_SLACK) return;
			drag.moved = true;
			drag.shield = shieldOver(host, 'matrix-shield');
		}
		host.scrollLeft = drag.left - dx;
		host.scrollTop = drag.top - dy;
	});
	const end = (ev) => {
		if (!drag || ev.pointerId !== drag.id) return;
		const clicked = ev.type === 'pointerup' && !drag.moved && !drag.middle;
		drag.shield?.remove();
		drag = null;
		const view = views.get(host);
		if (clicked && view?.selection) view.hooks.onSelect?.(null);
	};
	host.addEventListener('pointerup', end);
	host.addEventListener('pointercancel', end);
	host.addEventListener('lostpointercapture', end);
}

/** Whether a press is on the grid's empty space rather than on something on it. */
function isEmptySpace(host, ev) {
	const t = ev.target;
	if (!(t instanceof Element) || !host.contains(t)) return false;
	// Everything that is a control: the tiles, which are buttons, and the
	// zoom's bar.
	if (t.closest('button, a, input, select, textarea, .matrix-zoom')) return false;
	// A crowded square's stack is only ever hit on its own scrollbar, or in
	// the two pixels between its tiles.
	if (t.classList.contains('is-crowded')) return false;
	// And the panel's own scrollbars, where a press is the scrollbar's.
	if (t === host) {
		const r = host.getBoundingClientRect();
		if (ev.clientX - r.left - host.clientLeft >= host.clientWidth
			|| ev.clientY - r.top - host.clientTop >= host.clientHeight) return false;
	}
	return true;
}

// --- arranging the diagonal ---------------------------------------------------
//
// A tile on the diagonal -- a block, or a sub-system folded or open -- can be
// dragged along it to another place among the others in its own sub-system.
// Its row and its column go there together, being the same thing, and an open
// sub-system takes everything framed in it along: what is inside one sits
// together on both axes, so the places it can go are between its neighbours.
// Where it goes is kept with the model, as a position on the diagram is
// (`moveOnMatrix` in ../domain/edit.js), and no number changes. The keyboard
// does the same a place at a time, and so does the right-click.

/** What a slot on the diagonal stands for when it moves; null for `outside`. */
const movableId = (slot) => (slot?.kind === 'block' ? slot.name
	: slot?.kind === 'group' || slot?.kind === 'head' ? slot.path : null);

/**
 * What moving the tile on the diagonal at slot `at` moves, and among what.
 *
 * `units` are the blocks and sub-systems of its sub-system as the grid has
 * them, in order, each with the run of slots it spans: one for a block or a
 * folded sub-system, and for an open one its header and everything framed
 * under it. `self` is which of them is the tile's own. Null for a slot that
 * nothing moves from: the world outside the model.
 *
 * @param {{slots: object[], frames: object[]}} grid  a `matrixGrid`
 * @returns {{id: string, self: number,
 *   units: {id: string, from: number, to: number}[]}|null}
 */
export function arrangeUnits(grid, at) {
	const id = movableId(grid.slots[at]);
	if (id == null) return null;
	// The run it moves along: its sub-system, and the group it is in there.
	// A grid made without groups says nothing of either, and the sub-system
	// is then what the name says.
	const runOf = (slot, of) => slot.home ?? parentOf(of);
	const parent = runOf(grid.slots[at], id);
	const units = [];
	grid.slots.forEach((slot, i) => {
		const of = movableId(slot);
		if (of == null || runOf(slot, of) !== parent) return;
		const to = slot.kind === 'head'
			? (grid.frames.find((f) => f.path === slot.path)?.to ?? i) : i;
		units.push({ id: of, from: i, to });
	});
	return { id, units, self: units.findIndex((u) => u.id === id) };
}

/**
 * Where unit `self` of `units`, dragged `by` slots along the diagonal, would
 * go: the index of the unit it would go just before -- `units.length` for
 * after the last of them -- or `self` itself, where it would stay.
 *
 * As a list sorted by hand does it: going down, it passes each neighbour whose
 * middle its far edge has passed, and going up, each whose middle its near
 * edge has. So it goes past a neighbour once it is more than half way over it,
 * whatever either of them spans. An open sub-system is many slots, and with
 * the pointer alone to go by, a block dragged past one would have had to cross
 * all of it before anything moved.
 */
export function arrangeTarget(units, self, by) {
	const u = units[self];
	const middle = (x) => (x.from + x.to + 1) / 2;
	if (by > 0) {
		let k = self + 1;
		while (k < units.length && middle(units[k]) < u.to + 1 + by) k++;
		return k === self + 1 ? self : k;
	}
	let k = self;
	while (k > 0 && middle(units[k - 1]) > u.from + by) k--;
	return k;
}

/**
 * Dragging a tile along the diagonal, and Alt with an arrow key on one.
 *
 * The gesture is `carry` (./carry.js), which the chips of an index list have
 * too. A press on a tile that moves less than `PAN_SLACK` is still a click:
 * a block is selected, a sub-system folds. One that moves further carries the
 * tile, and the click that follows its release is swallowed, so that a
 * sub-system dragged somewhere does not fold when it gets there as well. The
 * panel holds the pointer, since it outlives the drawing a drop replaces.
 *
 * On the way, the tile is left faint where it was -- with everything framed
 * under it, for an open sub-system -- its name follows the pointer, and a line
 * along a row boundary crosses one down the same column boundary at a dot on
 * the diagonal, where it would go. How far it has gone is read along whichever
 * axis the pointer has moved further along: dragged straight down, the tile
 * follows the rows; along a row, the columns; along the diagonal, both, which
 * then agree. In slots, so that a zoom by the wheel on the way changes
 * nothing. Near the panel's edge the grid scrolls under it, both ways, and
 * Escape puts it back.
 */
function wireArrange(host) {
	let drag = null;

	host.addEventListener('pointerdown', (ev) => {
		if (drag || ev.button !== 0 || ev.ctrlKey || ev.pointerType === 'touch') return;
		const tile = ev.target instanceof Element ? ev.target.closest('.matrix-self > button') : null;
		const view = views.get(host);
		const sheet = host.querySelector('.matrix');
		if (!tile || !view || !sheet?.contains(tile)) return;
		const plan = arrangeUnits(view, Number(tile.parentElement.dataset.i));
		// Alone in its sub-system, it has nowhere to go: the press is a click.
		if (!plan || plan.units.length < 2) return;
		drag = {
			plan, view, sheet, target: plan.self,
			from: slotsAt(sheet, view, ev.clientX, ev.clientY),
		};
		carry(ev, drag, {
			slack: PAN_SLACK,
			pane: () => host,
			shield: 'matrix-shield',
			sideways: true,
			gone: (d) => !d.sheet.isConnected,
			lift,
			show,
			lower,
			drop: (d) => {
				if (d.target === d.plan.self) return;
				arrange(host, d.view, d.plan.id, d.plan.units[d.target]?.id ?? null);
			},
			over: () => { drag = null; },
		});
	});

	// A place at a time from the keyboard, on the tile that has the focus: up
	// is before the neighbour above it, down after the one below.
	host.addEventListener('keydown', (ev) => {
		if (!ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
		if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
		const tile = ev.target instanceof Element ? ev.target.closest('.matrix-self > button') : null;
		const view = views.get(host);
		if (!tile || !view || !host.contains(tile) || drag) return;
		ev.preventDefault();
		const plan = arrangeUnits(view, Number(tile.parentElement.dataset.i));
		const k = plan ? plan.self + (ev.key === 'ArrowUp' ? -1 : 2) : -1;
		if (!plan || k < 0 || k > plan.units.length) return;
		if (arrange(host, view, plan.id, plan.units[k]?.id ?? null)) refocus(host, plan.id);
	});

	/**
	 * The tile left faint where it was -- with everything framed under it,
	 * for an open sub-system -- its name to follow the pointer, and the
	 * cross that says where.
	 */
	function lift(d) {
		const unit = d.plan.units[d.plan.self];
		d.faint = [];
		for (let i = unit.from; i <= unit.to; i++) {
			const tile = d.view.diagonal?.[i]?.querySelector(':scope > .matrix-block');
			if (!tile) continue;
			tile.classList.add('is-dragged');
			d.faint.push(tile);
		}
		d.ghost = ghostOf(d.view, d.view.slots[unit.from]);
		const mark = (extra = '') => el('div', {
			className: `matrix-drop${extra}`, 'aria-hidden': 'true', hidden: true,
		});
		d.across = mark();
		d.down = mark();
		d.point = mark(' is-point');
		document.body.append(d.ghost, d.across, d.down, d.point);
	}

	function lower(d) {
		for (const n of [d.ghost, d.across, d.down, d.point]) n?.remove();
		d.ghost = d.across = d.down = d.point = null;
		for (const t of d.faint ?? []) t.classList.remove('is-dragged');
		d.faint = null;
	}

	/** Where the drag would land, worked out and drawn. */
	function show(d) {
		const t = d.sheet.getBoundingClientRect();
		const n = d.view.slots.length;
		if (!(t.width > 0 && t.height > 0)) return;
		const at = slotsAt(d.sheet, d.view, d.x, d.y, t);
		const bx = at.x - d.from.x;
		const by = at.y - d.from.y;
		d.target = arrangeTarget(d.plan.units, d.plan.self, Math.abs(by) >= Math.abs(bx) ? by : bx);
		if (d.ghost) d.ghost.style.transform = `translate(${Math.round(d.x + 14)}px, ${Math.round(d.y + 12)}px)`;
		if (!d.across) return;
		d.across.hidden = true;
		d.down.hidden = true;
		d.point.hidden = true;
		if (d.target === d.plan.self) return;
		const { units } = d.plan;
		const slot = d.target < units.length ? units[d.target].from : units[units.length - 1].to + 1;
		const x = t.left + (slot / n) * t.width;
		const y = t.top + (slot / n) * t.height;
		// On the window and over everything, so cut to what of the panel can
		// be seen: the grid runs on under the panel's edges.
		const s = seenOf(host);
		const left = Math.max(t.left, s.left);
		const right = Math.min(t.right, s.right);
		const top = Math.max(t.top, s.top);
		const bottom = Math.min(t.bottom, s.bottom);
		const rowSeen = y >= s.top - 1 && y <= s.bottom + 1;
		const columnSeen = x >= s.left - 1 && x <= s.right + 1;
		if (rowSeen && right > left) put(d.across, left, y - 1, right - left, 2);
		if (columnSeen && bottom > top) put(d.down, x - 1, top, 2, bottom - top);
		// And a dot where they cross, on the diagonal: at the grid's corner,
		// for the first place, the two lines alone run along its edges.
		if (rowSeen && columnSeen) put(d.point, x - 5, y - 5, 10, 10);
	}
}

/** Where a point on the window is on the grid, in slots along each axis. */
function slotsAt(sheet, view, x, y, rect = sheet.getBoundingClientRect()) {
	const n = view.slots.length;
	return { x: ((x - rect.left) / rect.width) * n, y: ((y - rect.top) / rect.height) * n };
}

/** A line of the drop's cross, put on the window. */
function put(line, x, y, w, h) {
	line.hidden = false;
	line.style.left = `${x}px`;
	line.style.top = `${y}px`;
	line.style.width = `${w}px`;
	line.style.height = `${h}px`;
}

/** What follows the pointer while a tile is dragged: its name, painted as it is. */
function ghostOf(view, slot) {
	const name = slot.kind === 'head' ? `\u25be ${slot.local}`
		: slot.kind === 'group' ? `\u25b8 ${slot.local}` : slot.local;
	const g = el('div', {
		className: `matrix-ghost${slot.kind === 'block' ? '' : ' is-system'}`,
		'aria-hidden': 'true',
	}, name);
	const tile = slot.kind === 'group' || slot.kind === 'head';
	const own = slot.kind === 'block' ? colorOf(view.project, slot.name, view.blocks)
		: tile && slot.group ? ed.groupColor(view.project, slot.path, view.groups)
			: tile ? ed.systemColor(view.project, slot.path) : null;
	if (own) paint(g, own);
	return g;
}

/**
 * Puts the block or sub-system `id` just before `before` on the diagonal --
 * after the last of its neighbours for null -- as a step of its own, and
 * selects it, as a drag on the diagram selects what it moves.
 *
 * @returns {boolean} whether anything moved
 */
function arrange(host, view, id, before) {
	const { project, hooks } = view;
	try {
		if (!ed.moveOnMatrix(project, id, before)) return false;
	} catch (e) {
		hooks.onStatus?.(e, 'warn');
		return false;
	}
	arranged(host, view, `Move ${baseName(id)} on the grid`);
	const found = ed.findBlock(project, id);
	hooks.onSelect?.({ kind: found ? found.kind : 'system', name: id });
	return true;
}

/**
 * An arrangement made: a step to undo, and the grid drawn again -- an edit of
 * the layout alone leaves it as it was drawn, since nothing else about the
 * layout is on it.
 */
function arranged(host, view, label) {
	if (view.hooks.onArrange) {
		view.hooks.onArrange(label);
		return;
	}
	view.hooks.onChange?.({ layoutOnly: true, label });
	renderMatrix(host, view.project, view.selection, view.hooks, { open: view.open });
}

/** The keyboard back on the tile for `id`, in sight: the one it was on is gone with the grid. */
function refocus(host, id) {
	const tile = [...host.querySelectorAll('.matrix-self > button')].find((b) => b.dataset.name === id);
	if (!tile) return;
	tile.focus({ preventScroll: true });
	tile.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/**
 * The right-click, which offers what can be done where it lands.
 *
 * A block on the diagonal and a transfer off it get the menu the diagram gives
 * them -- they are the same blocks, and a menu that depended on which view a
 * block was found in would be two menus to learn -- with what only the grid
 * can add to it. A sub-system's tile gets its menu and the fold. And the empty
 * places get what can be put there: an empty cell is a pair of blocks, so the
 * transfer between them; the dashed `outside` on the diagonal is the world
 * beyond the model, so an inflow or an outflow; and the margin round the grid
 * is the model itself, where a block goes -- inside the sub-system whose band
 * was pointed at, when it was one.
 */
function wireMenu(host) {
	host.addEventListener('contextmenu', (ev) => {
		const view = views.get(host);
		if (!view) return;
		ev.preventDefault();
		const menu = menuAt(host, view, ev);
		if (!menu) return;
		// From the keyboard -- the menu key, Shift+F10 -- there is no pointer,
		// and the menu opens over what has the focus.
		let { clientX: x, clientY: y } = ev;
		if (!x && !y && ev.target instanceof Element) {
			const r = ev.target.getBoundingClientRect();
			x = r.left + r.width / 2;
			y = r.top + r.height / 2;
		}
		openMenu({ x, y, ...menu });
	});
}

/** The menu for whatever `target` is part of, or null when there is none. */
function menuAt(host, view, ev) {
	const t = ev.target instanceof Element ? ev.target : null;
	if (t?.closest('.matrix-zoom')) return { title: 'zoom', items: viewItems(host) };
	const sheet = host.querySelector('.matrix');
	const cell = sheet ? cellAt(sheet, view, ev) : null;
	if (!cell) return placeMenu(host, view, '');
	const { i, j } = cell;
	const row = view.slots[i];
	const col = view.slots[j];
	if (!row || !col) return placeMenu(host, view, '');

	// The diagonal: the thing itself, wherever in its square the click was --
	// and its place on the diagonal, which only the grid has.
	if (i === j) {
		if (row.kind === 'block') {
			const shared = view.hooks.blockMenu?.(row.name, []) ?? null;
			return {
				title: shared?.title ?? row.name,
				items: [...arrangeItems(host, view, i), ...(shared ? [{ separator: true }, ...shared.items] : [])],
			};
		}
		if ((row.kind === 'group' || row.kind === 'head') && row.group) return groupMenu(host, view, row, i);
		if (row.kind === 'group' || row.kind === 'head') return systemMenu(host, view, row, i);
		return outsideMenu(host, view);
	}
	// An open sub-system's band, which is a place in it rather than a pair --
	// and an open group's, a place in its sub-system that is in the group.
	if (row.kind === 'head' || col.kind === 'head') {
		const band = bandOf(view.frames, row, col, i, j);
		if (band?.group) return placeMenu(host, view, ed.groupSystem(band.path), band.path);
		return placeMenu(host, view, band?.path ?? '');
	}
	const tile = t.closest('[data-name]');
	if (tile) {
		// One of the transfers in the cell: its own menu, and another beside it.
		const another = pairItem(view, i, j);
		return view.hooks.blockMenu?.(tile.dataset.name, another.disabled ? [] : [another]) ?? null;
	}
	if (t.closest('.matrix-summary')) return summaryMenu(host, view, i, j);
	return {
		title: `${fullOf(row)} \u2192 ${fullOf(col)}`,
		items: [{ heading: 'Add' }, pairItem(view, i, j), { separator: true }, ...viewItems(host)],
	};
}

/**
 * The item that adds a flux to the cell at row `i`, column `j`: out of the
 * block named along the row and into the one down the column.
 *
 * What the `+` in an empty cell used to do on a click -- which made a click
 * on the grid an edit, where everywhere else in the application it selects.
 * Refused, with the reason, where the pair cannot be joined by hand: a fold at
 * either end has no one block to connect, and `refused` is the diagram's rule.
 *
 * @param {object} view  a `matrixGrid`, with the `project` and the `hooks`
 */
export function pairItem(view, i, j) {
	const r = view.slots[i];
	const c = view.slots[j];
	const a = idOf(r);
	const b = idOf(c);
	const ka = view.kinds.get(a) ?? null;
	const kb = view.kinds.get(b) ?? null;
	const another = view.pairAt(i, j).length > 0;
	const release = ed.RELEASING.has(ka);
	const label = a == null
		? `${another ? 'Another inflow' : 'Inflow'} into ${c.local}`
		: release
			? `${r.local}\u2019s release ${b == null ? 'out of the model' : `into ${c.local}`}`
			: b == null
				? `${another ? 'Another outflow' : 'Outflow'} from ${r.local} out of the model`
				: `${another ? 'Another transfer' : 'Transfer'} from ${r.local} to ${c.local}`;
	const folded = r.kind === 'group' ? r : c.kind === 'group' ? c : null;
	const why = folded
		? `${folded.path} is folded up. Unfold it to connect the block inside it that a flux `
			+ 'would belong to.'
		: refused(ka, kb) ? refusalText(kb, fullOf(r), fullOf(c))
			: release ? ed.releaseTaken(view.project, a) : '';
	if (why) return { label, disabled: true, title: why };
	return {
		label,
		title: a == null ? `A source term: what comes into ${b} from outside the model`
			: kb === 'farfield' ? `Into the first fracture cell of ${b}`
				: another ? 'Beside the one already here; their fluxes add' : '',
		onPick: () => addFlux(view, a == null ? 'inflow' : 'transfer', a, b),
	};
}

/** Adds a flux, and selects it: the new tile, in its cell. */
function addFlux(view, kind, a, b) {
	const { project, hooks } = view;
	try {
		// Into the model from outside is a source term, as the diagram's
		// `Inflow` makes it, rather than a transfer with no donor.
		const block = kind === 'inflow'
			? ed.addSource(project, { to: b })
			: ed.addTransfer(project, a, b);
		hooks.onChange?.();
		hooks.onSelect?.({ kind, name: qualifiedName(block) });
	} catch (e) {
		hooks.onStatus?.(e, 'warn');
	}
}

/** A sub-system's tile, at slot `at`: the fold, its place, and the menu the diagram gives it. */
/** A group's tile: open or fold it, move it along, and the diagram's menu for it. */
function groupMenu(host, view, slot, at) {
	const open = slot.kind === 'head';
	const fold = {
		label: open ? `Fold ${slot.local} up` : `Open ${slot.local}`,
		hint: 'click',
		title: open
			? 'Back to one row and one column, where every flux in and out of it lands'
			: 'What it holds on the grid, framed together, each block under the name it always had',
		onPick: () => view.hooks.onToggleSystem?.(slot.path),
	};
	const shared = view.hooks.blockMenu?.(slot.path, []) ?? null;
	return {
		title: shared?.title ?? `group ${slot.local}`,
		items: [fold, ...arrangeItems(host, view, at), ...(shared ? [{ separator: true }, ...shared.items] : [])],
	};
}

function systemMenu(host, view, slot, at) {
	const open = slot.kind === 'head';
	const fold = {
		label: open ? `Fold ${slot.local} up` : `Unfold ${slot.local}`,
		hint: 'click',
		title: open
			? 'Back to one row and one column, where every flux in and out of it lands'
			: 'Its blocks on the grid, framed together, with each flux against the block it joins',
		onPick: () => view.hooks.onToggleSystem?.(slot.path),
	};
	const shared = view.hooks.blockMenu?.(slot.path, addItems(host, view, slot.path)) ?? null;
	return {
		title: shared?.title ?? `sub-system ${slot.path}`,
		items: [fold, ...arrangeItems(host, view, at), ...(shared ? [{ separator: true }, ...shared.items] : [])],
	};
}

/**
 * Moving the tile on the diagonal at slot `at` a place along it: what a drag
 * does, for the menu, as Alt and an arrow key does it for the keyboard.
 */
function arrangeItems(host, view, at) {
	const plan = arrangeUnits(view, at);
	if (!plan) return [];
	const { id, units, self } = plan;
	const slot = view.slots[at];
	const system = ed.isGroupId(id) ? ed.groupSystem(id) : parentOf(id);
	const where = slot?.inGroup ? `group ${ed.groupName(slot.inGroup)}`
		: system ? baseName(system) : 'the top level';
	const prev = units[self - 1];
	const next = units[self + 1];
	const alone = units.length < 2
		? `Nothing else is in ${where} to move it past: a block or sub-system moves among those beside it`
		: '';
	return [
		{
			label: 'Move up',
			hint: 'Alt+\u2191',
			disabled: !prev,
			title: prev ? `Before ${baseName(prev.id)}: its row goes up and its column left, on the grid alone`
				: alone || `It is first in ${where} already`,
			onPick: () => { if (arrange(host, view, id, prev.id)) refocus(host, id); },
		},
		{
			label: 'Move down',
			hint: 'Alt+\u2193',
			disabled: !next,
			title: next ? `After ${baseName(next.id)}: its row goes down and its column right, on the grid alone`
				: alone || `It is last in ${where} already`,
			onPick: () => { if (arrange(host, view, id, units[self + 2]?.id ?? null)) refocus(host, id); },
		},
	];
}

/** Several fluxes folded into one cell: the fold, and a way to each of them. */
function summaryMenu(host, view, i, j) {
	const r = view.slots[i];
	const c = view.slots[j];
	const group = r.kind === 'group' ? r : c;
	const here = view.pairAt(i, j);
	return {
		title: `${here.length} fluxes, ${fullOf(r)} \u2192 ${fullOf(c)}`,
		items: [
			{
				label: `Unfold ${group.local}`,
				hint: 'click',
				title: `Each of them against the block inside ${group.path} that it joins`,
				onPick: () => view.hooks.onToggleSystem?.(group.path),
			},
			{
				label: 'Select',
				items: here.map((t) => {
					const name = qualifiedName(t);
					return {
						label: name,
						hint: `${t.from ?? OUTSIDE} \u2192 ${t.to ?? OUTSIDE}`,
						onPick: () => view.hooks.onSelect?.({
							kind: t.from === undefined || t._source ? 'inflow' : 'transfer', name,
						}),
					};
				}),
			},
			{ separator: true },
			...viewItems(host),
		],
	};
}

/** The world beyond the model, on the diagonal: what comes in, and what leaves. */
function outsideMenu(host, view) {
	const { project } = view;
	const named = (list) => (list ?? []).map((b) => qualifiedName(b));
	const into = [...named(project.compartments), ...named(project.farfields)];
	const from = [...into, ...named(project.waste_packages)];
	return {
		title: 'outside the model',
		items: [
			{ heading: 'Add' },
			{
				label: 'Inflow into',
				title: 'A source term: what comes into the model from outside it',
				disabled: !into.length,
				items: into.map((b) => ({ label: b, onPick: () => addFlux(view, 'inflow', null, b) })),
			},
			{
				label: 'Outflow from',
				title: 'What leaves the model',
				disabled: !from.length,
				items: from.map((a) => {
					// A path or a set of packages has one release, and it may
					// already be going somewhere.
					const taken = ed.RELEASING.has(ed.findBlock(project, a)?.kind)
						? ed.releaseTaken(project, a) : '';
					return {
						label: a,
						disabled: !!taken,
						title: taken,
						onPick: () => addFlux(view, 'transfer', a, null),
					};
				}),
			},
			{ separator: true },
			...viewItems(host),
		],
	};
}

/**
 * The margin round the grid, or the band along an open sub-system: a place in
 * the model, `''` for the top level, and what can be put there.
 */
function placeMenu(host, view, system, group = null) {
	const paste = group ? null : view.hooks.pasteItem?.(system) ?? null;
	return {
		title: group ? `group ${ed.groupName(group)}` : system ? `sub-system ${system}` : 'the top level',
		items: [
			{ heading: 'Add here' },
			...addItems(host, view, system, group),
			...(paste ? [{ separator: true }, paste] : []),
			...foldItems(view),
			...orderItems(host, view, system),
			...(host.querySelector('.matrix') ? [{ separator: true }, ...viewItems(host)] : []),
		],
	};
}

/**
 * The model's own order put back on the diagonal, inside the sub-system whose
 * band was pointed at -- or everywhere, from the margin. Offered, if off, on
 * a grid nobody has arranged too: it is where the menu says that tiles can be
 * dragged at all.
 */
function orderItems(host, view, system) {
	if (!host.querySelector('.matrix')) return [];
	const inside = system ? ` inside ${baseName(system)}` : '';
	const moved = ed.hasMatrixOrder(view.project, system);
	return [
		{ separator: true },
		{
			label: 'Back to the model\u2019s order',
			disabled: !moved,
			title: moved
				? `Every block and sub-system${inside} on the diagonal in the order the model lists them: `
					+ 'compartments, far-field pathways and waste packages, then sub-systems'
				: `Nothing${inside} has been moved along the diagonal. Drag a block or a sub-system there `
					+ 'to put it somewhere else among its neighbours.',
			onPick: () => {
				if (ed.clearMatrixOrder(view.project, system)) {
					arranged(host, view, `Put the grid${inside} back in the model\u2019s order`);
				}
			},
		},
	];
}

/**
 * The blocks this grid has a place for, made in a sub-system -- `''` for the
 * top level. Compartments, far-field paths and waste packages are what sit on
 * the diagonal, and a sub-system is what folds; the rest of what a model is
 * made of is drawn nowhere on the grid, and is on the diagram's menu and
 * beside the tree's search, where it can be seen arriving.
 */
function addItems(host, view, system, group = null) {
	const transport = !!system && ed.isTransport(view.project, system);
	const item = (label, title, what) => ({
		label, title, onPick: () => addBlock(host, view, what, system, group),
	});
	return [
		item('Compartment', 'A box that holds an inventory over time', 'compartment'),
		item('Far-field pathway', 'Transport along a fracture in rock, with diffusion into the '
			+ 'rock matrix. A source term goes into it and the release comes out the other side.',
		'farfield'),
		item('Waste packages', 'The source term with its barriers: an inventory inside packages '
			+ 'that fail over time, and a release drawn out of the block into the near field.',
		'waste_package'),
		transport
			? {
				label: 'Sub-system', disabled: true,
				title: 'A transport is a chain of compartments and holds no sub-system of its own',
			}
			: item('Sub-system', 'A named place to put blocks, with its own namespace', 'system'),
	];
}

/** Makes one of `addItems`' blocks, selects it and brings it into view. */
function addBlock(host, view, what, system, group = null) {
	const { project, hooks } = view;
	try {
		const made = {
			compartment: () => qualifiedName(ed.addCompartment(project, { system })),
			farfield: () => qualifiedName(ed.addFarfield(project, { system })),
			waste_package: () => qualifiedName(ed.addWastePackage(project, { system })),
			system: () => ed.addSystem(project, { parent: system }),
		}[what]();
		// Made on a group's band, it is in the group.
		if (group) ed.setGroup(project, [made], group);
		// Unfolded to where it went: inside a fold it would arrive nowhere
		// to be seen.
		if (system) hooks.onUnfoldTo?.(system);
		hooks.onChange?.();
		hooks.onSelect?.({ kind: what, name: made });
		reveal(host, made);
	} catch (e) {
		hooks.onStatus?.(e, 'warn');
	}
}

/** Scrolls the grid to the tile for `name`, if it is on it. */
function reveal(host, name) {
	for (const tile of host.querySelectorAll('[data-name]')) {
		if (tile.dataset.name !== name) continue;
		tile.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		return;
	}
}

/**
 * How much unfolding everything may put on the grid -- a row for every block
 * on it, and a square for every pair joined by a flux -- before it is refused.
 * The sheet draws only those, so they are what it costs: a model of some
 * thirteen hundred blocks and seven thousand fluxes opened whole is 5,500 of
 * them and a third of a second a drawing in Chrome, and this is about twice
 * that, which the grid would be drawn again in at every edit.
 */
const UNFOLD_MOST = 12000;

/**
 * Every sub-system and group folded, or every one open -- where the grid can
 * hold that.
 */
function foldItems(view) {
	const systems = ed.systems(view.project);
	const groups = ed.groups(view.project);
	const all = [...systems, ...groups];
	if (!all.length) return [];
	const what = systems.length && groups.length ? 'sub-system and group'
		: systems.length ? 'sub-system' : 'group';
	// Unfolded, every block on the grid is a row and every pair joined is a
	// square drawn: past `UNFOLD_MOST` of those, the folds are what keep the
	// grid quick to draw again at every edit.
	const unfolded = matrixGrid(view.project, new Set(all));
	const rows = unfolded.slots.length;
	const joined = unfolded.cells.length;
	const big = rows + joined > UNFOLD_MOST;
	const shut = !all.some((p) => view.open.has(p));
	return [
		{ separator: true },
		{
			label: `Fold every ${what}`,
			disabled: shut,
			title: shut ? 'They are all folded already' : 'Each back to one row and one column',
			onPick: () => view.hooks.onFoldAll?.(false),
		},
		{
			label: `${systems.length ? 'Unfold' : 'Open'} every ${what}`,
			disabled: big || all.every((p) => view.open.has(p)),
			title: big
				? `Unfolded, the grid would be ${rows.toLocaleString()} rows, with fluxes in `
					+ `${joined.toLocaleString()} squares: too much to draw again at every edit. `
					+ 'Unfold the ones you want to read.'
				: `Every block on the grid, with each ${what} framed round its own`,
			onPick: () => view.hooks.onFoldAll?.(true),
		},
	];
}

/** What the zoom's buttons do, for a menu opened on the grid's empty space. */
function viewItems(host) {
	return [
		{ label: 'Zoom in', hint: 'scroll', onPick: () => setMatrixZoom(host, zoom * ZOOM_STEP) },
		{ label: 'Zoom out', hint: 'scroll', onPick: () => setMatrixZoom(host, zoom / ZOOM_STEP) },
		{ label: 'Back to 100%', disabled: zoom === 1, onPick: () => setMatrixZoom(host, 1) },
		{
			label: 'Fit to view',
			title: 'The whole grid in view',
			onPick: () => setMatrixZoom(host, fitZoom(host)),
		},
	];
}

// --- the grid ----------------------------------------------------------------

/**
 * What the grid shows, worked out from the model without drawing any of it:
 * its rows and the frames round open sub-systems (`matrixPlan`), what each
 * block on the diagonal is, the fluxes in each cell, and what each folded
 * sub-system swallowed. Apart from the drawing so that what a cell holds and
 * offers can be worked out -- and tested -- without a page.
 *
 * `cells` are the squares that hold a flux, `{i, j, here}` row by row: what
 * the sheet draws, of the n by n squares `pairAt` can be asked about.
 *
 * @param {Set<string>} open  the sub-systems and groups open
 * @returns {{slots: object[], frames: object[], kinds: Map<string, string>,
 *   inside: Map<string, number>, cells: {i: number, j: number, here: object[]}[],
 *   pairAt: (i: number, j: number) => object[]}}
 */
export function matrixGrid(project, open = new Set()) {
	const { slots, frames, representative } = ed.matrixPlan(project, open);
	// Every block by its name, and every group by its id, once for the grid:
	// what its tiles ask of each -- a kind, a colour, a symbol -- is then a
	// lookup rather than a walk of the model each.
	const blocks = ed.blockIndex(project);
	const groups = ed.groupIndex(project);
	// What each block on the diagonal is, looked up once rather than once per
	// square it heads: a row and a column each.
	const kinds = new Map(slots.filter((s) => s.kind === 'block')
		.map((s) => [s.name, ed.findBlock(project, s.name, blocks)?.kind ?? 'compartment']));

	// donor -> receiver -> the transfers between them, keyed by what each end
	// *lands on*: a block, or the closed sub-system standing for it. A list,
	// not one transfer: two blocks may be joined by several, and folding a
	// sub-system up puts more of them in the same cell.
	const byPair = new Map();
	const key = (a, b) => `${a ?? ''}\u0000${b ?? ''}`;
	const add = (k, block) => {
		if (!byPair.has(k)) byPair.set(k, []);
		byPair.get(k).push(block);
	};
	// What a closed sub-system has swallowed: transfers between two blocks
	// inside it, which have no row and no column left to sit on. Counted
	// rather than dropped -- a grid that quietly stops showing part of the
	// model is worse than one that says how much it is not showing.
	const inside = new Map();
	const connections = [
		...(project.transfers ?? []),
		...(project.inflows ?? []).map((x) => ({ ...x, from: null, _source: true })),
	];
	for (const t of connections) {
		const a = representative(t.from);
		const b = representative(t.to);
		if (a != null && a === b) {
			inside.set(a, (inside.get(a) ?? 0) + 1);
			continue;
		}
		add(key(a, b), t);
	}
	// Where each pair is: the slot each end lands on, the world outside
	// keyed as `key` keys it. An end with no slot -- a name the model does not
	// have -- is on no square.
	const slotOf = new Map();
	slots.forEach((s, i) => {
		const id = idOf(s);
		if (id !== undefined) slotOf.set(id ?? '', i);
	});
	const cells = [];
	for (const [k, here] of byPair) {
		const [a, b] = k.split('\u0000');
		const i = slotOf.get(a);
		const j = slotOf.get(b);
		if (i === undefined || j === undefined || i === j) continue;
		cells.push({ i, j, here });
	}
	cells.sort((x, y) => x.i - y.i || x.j - y.j);
	return {
		slots, frames, kinds, inside, cells, blocks, groups,
		pairAt: (i, j) => byPair.get(key(idOf(slots[i]), idOf(slots[j]))) ?? [],
	};
}

/**
 * Moves the highlight to a different connection, leaving the grid alone.
 *
 * The grid is (compartments + paths + 1) squared: a model of two hundred
 * compartments is forty thousand cells, and rebuilding all of them because the
 * selection moved -- which happens on every click anywhere in the application,
 * since `setSelection` re-renders this view -- is the whole cost of the view
 * paid for a class on one cell.
 *
 * Nor is every square looked at for the few that change: what stands for a
 * block on the grid is listed by its name once a drawing, the first time a
 * selection is marked on it (`namedOn`), and the mark is taken off what has it
 * and put on what the list gives -- on a grid of seventeen hundred rows,
 * twenty thousand squares and buttons looked at on every click.
 */
export function markSelection(host, selection) {
	const view = views.get(host);
	if (view) view.selection = selection;
	const name = selection?.name ?? null;
	const named = view ? (view.named ??= namedOn(host)) : namedOn(host);
	const was = view?.marked ?? host.querySelectorAll('.matrix-pair[data-names].is-selected, [data-name].is-selected');
	const now = (name && named.get(name)) || [];
	for (const e of was) e.classList.remove('is-selected');
	for (const e of now) e.classList.add('is-selected');
	if (view) view.marked = now;
}

/**
 * What stands for a block on the grid, by its name: a square by every name it
 * holds, and every button by its own -- the connections inside a cell, a cell
 * may hold several, and the blocks on the diagonal.
 */
function namedOn(host) {
	const named = new Map();
	const add = (name, e) => {
		const at = named.get(name);
		if (at) at.push(e);
		else named.set(name, [e]);
	};
	for (const box of host.querySelectorAll('.matrix-pair[data-names]')) {
		for (const n of box.dataset.names.split('\u0000')) add(n, box);
	}
	for (const btn of host.querySelectorAll('[data-name]')) add(btn.dataset.name, btn);
	return named;
}

/**
 * @param {HTMLElement} host
 * @param {object} project
 * @param {{kind: string, name: string}|null} selection
 * @param {{onChange: Function, onSelect: Function, onStatus: Function,
 *          onOpenSettings: Function, onToggleSystem: Function,
 *          onFoldAll: Function, onUnfoldTo: Function, onArrange: Function,
 *          blockMenu: Function, pasteItem: Function}} hooks
 *   `blockMenu(name, adds)` is the diagram's menu for a block or a
 *   sub-system as items, with the grid's own `adds` in it; `pasteItem` its
 *   Paste, aimed at a sub-system. See `menuAbout` in ./graph.js.
 *   `onArrange(label)` is told that the diagonal has been arranged -- an edit
 *   of the layout alone, named `label` -- and draws the grid again.
 * @param {{open?: Set<string>, strip?: HTMLElement, runShown?: boolean}} [opts]
 *   the sub-systems and groups open; the strip a run is shown on the grid
 *   from, put under the zoom; and whether one is shown
 */
export function renderMatrix(host, project, selection, hooks = {}, opts = {}) {
	// Where the panel was scrolled to, put back once the grid is drawn again:
	// every edit redraws it, and one made from a cell far down the grid should
	// leave that cell where it was.
	const scrolled = { left: host.scrollLeft, top: host.scrollTop };
	host.replaceChildren();
	// Compartments are listed by qualified name: two called Water in different
	// sub-systems are two blocks, and something has to say which is which. On
	// this grid that something is the frame around the sub-system, so the cell
	// shows the local name and keeps the path for its tooltip.
	const comps = (project.compartments ?? []).map((c) => qualifiedName(c));
	const paths = (project.farfields ?? []).map((f) => qualifiedName(f));

	// Which sub-systems and groups are open. The view's, not the model's: it
	// changes nothing and is never saved.
	const open = opts.open ?? new Set();
	// What the panel's gestures read -- see `wire`. Filed before anything is
	// drawn, so that the empty panel of a new model has its menu too.
	const view = {
		project, selection, hooks, open,
		slots: [], frames: [], kinds: new Map(), pairAt: () => [],
		// Whether a run is shown on the grid, for the switch on its bar.
		runShown: !!opts.runShown,
	};
	views.set(host, view);
	wire(host);

	if (!comps.length) {
		host.append(el('div', { className: 'empty' },
			`Add a compartment to start building the model: ${menuPressed()} here, or use the `
			+ 'buttons beside the search.'));
		return;
	}

	const grid = matrixGrid(project, open);
	const { slots, frames, kinds, inside, cells, blocks, groups } = grid;
	Object.assign(view, grid);

	const isPath = new Set(paths);
	// A folded sub-system's tile carries a second line -- what it holds -- and
	// the tile is placed out of flow, so it cannot make the row taller for
	// itself. The rows are given the room when any group is on the grid.
	const anyGroups = slots.some((x) => x.kind === 'group');
	const sheet = el('div', {
		className: `matrix${anyGroups ? ' has-groups' : ''}`,
	});
	// `--n` squares each way, at the zoom the grid is read at. See the note
	// above `place`.
	sheet.style.setProperty('--n', String(slots.length));
	sheet.style.zoom = String(zoom);

	// The open sub-systems and groups given a colour of their own, and the
	// squares each tints.
	const tints = matrixTints(project, grid);

	// Under everything, the strips of empty squares that are not plain ones --
	// an open header's band in the colour of the area it is in, where it is in
	// one.
	for (const f of matrixFills(grid)) {
		const strip = place(el('div', {
			className: `matrix-fill matrix-${f.kind}${f.group ? ' is-group-band' : ''}`,
		}), f.i, f.j, f.h, f.w);
		const band = f.kind === 'band' ? tints.bands.get(f.path) : null;
		if (band) strip.style.setProperty('--own', band);
		sheet.append(strip);
	}

	// A square with fluxes in it.
	const pair = ({ i, j, here }) => {
		const r = slots[i];
		const c = slots[j];
		// A pair no line may join, whatever is open -- see `refused`.
		const impossible = refused(kinds.get(idOf(r)), kinds.get(idOf(c)));
		// A pair with a folded sub-system at either end cannot be joined
		// *by hand* -- there is no single block at that end to connect --
		// which is a different thing, and must not look like the first: a
		// square holding seven fluxes should not be greyed out as forbidden.
		const folded = r.kind === 'group' || c.kind === 'group';
		const box = place(el('div', {
			className: [
				'matrix-pair',
				impossible ? 'matrix-na' : '',
				'matrix-has',
				here.some((t) => selection?.name === qualifiedName(t)) ? 'is-selected' : '',
			].filter(Boolean).join(' '),
		}), i, j);
		box.dataset.i = String(i);
		box.dataset.j = String(j);
		box.dataset.names = here.map((t) => qualifiedName(t)).join('\u0000');

		// Which way this square runs. Above the diagonal the receiver is
		// further down the list, so the elbow turns down; below it, up.
		const down = j > i;

		if (here.length > 1 && folded) {
			// Several fluxes across a folded boundary. Summarised rather
			// than listed: every one of them belongs to a block that is
			// not on the grid, so reading its rate here says less than
			// the count does -- and a dozen of them stacked in one square
			// made the row a screen tall, which is the opposite of what
			// folding a sub-system is for. Unfolding the group is one
			// click away, and that is where the detail belongs.
			box.append(summaryCell(here, {
				hooks, down, from: fullOf(r), to: fullOf(c),
				open: r.kind === 'group' ? r.path : c.path,
			}));
		} else {
			box.append(cellStack(here, {
				project, selection, hooks, down, from: fullOf(r), to: fullOf(c),
			}));
		}
		return box;
	};

	// And the ground of each square on the diagonal, under what is drawn on
	// the squares: its tile is drawn last, over the frames and the lines.
	slots.forEach((slot, i) => {
		const path = slot.kind === 'block' && isPath.has(slot.name);
		sheet.append(place(el('div', { className: `matrix-fill matrix-diag${path ? ' is-path' : ''}` }), i, i));
	});

	// Over all of those, a tint of the colour an open sub-system or group was
	// given, over what it frames: laid over the strips and the diagonal's
	// ground rather than mixed into each, so that a strip crossing it is told
	// apart from a plain square still. Under the frames, the lines and the
	// tiles, which keep their own colours.
	for (const p of tints.pieces) {
		const area = place(el('div', { className: 'matrix-fill matrix-area' }), p.i, p.j, p.h, p.w);
		area.style.setProperty('--own', p.color);
		sheet.append(area);
	}

	// Over those, the frames round what is open, each in the colour it was
	// given or the theme's, and the lines between the squares: a border along
	// every row and down every column, which stays a whole pixel at any zoom,
	// where a picture of lines thins away.
	for (const e of matrixEdges(frames, (f) => tints.colours.get(f.path))) sheet.append(edgeStrip(e));
	const lines = el('div', { className: 'matrix-lines' });
	for (let k = 0; k < slots.length; k++) {
		lines.append(place(el('div', { className: 'is-row' }), k, 0), place(el('div', { className: 'is-column' }), 0, k));
	}
	sheet.append(lines);

	// And last, over everything, the squares with something in them, a row at
	// a time and along each row, which is the order the keyboard goes through
	// them: the tile on the diagonal among its row's fluxes, where its column
	// comes. Each is drawn only while it is in view, or nearly (see
	// `.matrix-self` in app.css).
	const diagonal = [];
	let next = 0;
	for (let i = 0; i < slots.length; i++) {
		while (next < cells.length && cells[next].i === i && cells[next].j < i) sheet.append(pair(cells[next++]));
		const self = place(diagonalCell(slots[i], { project, selection, hooks, isPath, kinds, inside, blocks, groups }), i, i);
		self.dataset.i = String(i);
		diagonal.push(self);
		sheet.append(self);
		while (next < cells.length && cells[next].i === i) sheet.append(pair(cells[next++]));
	}
	view.diagonal = diagonal;
	// Under the zoom, the strip a run is shown from, when the page gives one:
	// its own element, kept from one drawing to the next (./holdingsbar.js).
	host.append(zoomBar(host), ...(opts.strip ? [opts.strip] : []), sheet);

	host.append(el('p', { className: 'hint' },
		'The blocks are on the diagonal, the flows between them off it \u2014 the '
		+ 'shape a Jacobian is drawn in. A cell is what leaves the name on the '
		+ 'diagonal along its row and arrives at the name down its column, and '
		+ 'the elbow in it traces that route: above the diagonal it turns down, '
		+ 'below it turns up. Click anything here to select it and double-click '
		+ 'to open its settings, blocks and transfers alike. Right-click for what '
		+ 'can be done where you click: on an empty cell, add the transfer between '
		+ 'its two blocks \u2014 a pair may hold more than one, and their fluxes add '
		+ '\u2014 and on the margin, add a block. The wheel zooms about the pointer, '
		+ 'and dragging the empty grid moves it. Drag a block on the diagonal along '
		+ 'it to put it somewhere else among its neighbours, its row and its column '
		+ 'together, or press Alt+\u2191 or Alt+\u2193 on it; the order is saved with '
		+ 'the model and changes no number, and the margin\u2019s right-click puts the '
		+ 'model\u2019s own order back.'
		+ (frames.length || slots.some((x) => x.kind === 'group')
			? ' A sub-system folds up into a single row and column, with every '
				+ 'flux in and out of it landing there; a click on its tile unfolds '
				+ 'it, to show the blocks inside framed together, and selects it. '
				+ 'A group folds the same way, framed with a dashed line. Both start '
				+ 'folded, folding one folds everything inside it, and one dragged '
				+ 'along the diagonal takes everything inside it along.'
			: '')
		+ (paths.length
			? ' A far-field path sits on the diagonal like any other block: a flux '
				+ 'goes into its first fracture cell, and its release comes out of '
				+ 'its last \u2014 and that rate is the release itself, so it is not '
				+ 'editable.'
			: '')));
	host.scrollLeft = scrolled.left;
	host.scrollTop = scrolled.top;
}

/** The diagonal: a block, a folded sub-system, or an open one's header. */
function diagonalCell(slot, ctx) {
	const { project, selection, hooks, isPath, kinds, inside, blocks, groups } = ctx;
	// `matrix-slot-<kind>`, not `matrix-<kind>`: a block's slot would then be
	// `matrix-block`, the tile's own class, and the square took the tile's
	// border, corners and `inset: 2px` -- which moved the whole diagonal two
	// pixels right and down.
	const box = el('div', {
		className: `matrix-self matrix-slot-${slot.kind}${
			slot.kind === 'outside' ? ' matrix-outside'
				: slot.kind === 'block' && isPath.has(slot.name) ? ' matrix-path' : ''}`,
	});

	if (slot.kind === 'outside') {
		box.title = 'The world beyond the model: its row is what comes in from '
			+ 'outside, its column what leaves. Right-click it to add either.';
		// A tile of its own, like every other thing on the diagonal, so the
		// grid does not have one cell that is a bare word. Not a control:
		// there is nothing to select and nothing to open.
		box.append(el('span', { className: 'matrix-block matrix-nowhere' }, OUTSIDE));
		return box;
	}

	// A sub-system, or a group of the model's (the same tile, dashed as its
	// frame is): its name, what it holds, and the one control that folds it.
	if (slot.kind === 'group' || slot.kind === 'head') {
		const isGroup = !!slot.group;
		const isOpen = slot.kind === 'head';
		const held = slot.kind === 'group'
			? [
				`${slot.blocks} block${slot.blocks === 1 ? '' : 's'}`,
				slot.systems ? `${slot.systems} sub-system${slot.systems === 1 ? '' : 's'}` : '',
				inside.get(slot.path) ? `${inside.get(slot.path)} flux inside` : '',
			].filter(Boolean).join(', ')
			: '';
		const title = isGroup
			? `group ${slot.local} \u2014 ${isOpen
				? 'open: what it holds is framed here. A click folds it up and selects it.'
				: `folded up, holding ${held}. A click opens it and selects it.`}`
				+ ' Its blocks keep their names. Drag it along the diagonal to move it, with everything in it.'
			: `${slot.path} \u2014 ${isOpen
				? 'unfolded: the blocks inside it are framed here. A click folds it up and selects it.'
				: `folded up, holding ${held}. A click unfolds it and selects it.`}`
				+ ' Drag it along the diagonal to move it, with everything inside it.';
		const btn = el('button', {
			className: `matrix-block matrix-system${isGroup ? ' matrix-group' : ''}${isOpen ? ' is-open' : ''}`,
			type: 'button',
			title,
		});
		btn.dataset.name = slot.path;
		// Drawn selected when it is: folding draws the grid again, and a tile
		// that lost its ring on the way would say the selection had gone.
		if (selection?.name === slot.path) btn.classList.add('is-selected');
		// Its colour, when it has been given one, as on the diagram.
		const own = isGroup ? ed.groupColor(project, slot.path, groups) : ed.systemColor(project, slot.path);
		if (own) paint(btn, own);
		btn.append(el('span', { className: 'matrix-fold' }, isOpen ? '\u25be' : '\u25b8'));
		btn.append(el('span', { className: 'matrix-system-name' }, ...breakable(slot.local)));
		if (!isOpen && held) btn.append(el('span', { className: 'matrix-system-held' }, held));
		// A click folds or unfolds it, which is what this view is for -- and
		// selects it, which is what a click on a sub-system means everywhere
		// else, so the Information view shows what it holds and what crosses
		// its edge. The fold first: it draws the grid again, and the selection
		// then marks the tile on the grid as it is drawn.
		btn.addEventListener('click', () => {
			hooks.onToggleSystem?.(slot.path);
			hooks.onSelect?.({ kind: isGroup ? 'group' : 'system', name: slot.path });
		});
		box.append(btn);
		return box;
	}

	// A block. A click selects it, a double-click opens its settings -- the
	// same two gestures it answers on the diagram and in the tree.
	const kind = kinds.get(slot.name) ?? 'compartment';
	// The name in one element of its own, so the tile can centre it as one
	// thing: loose, the name, the bracket and the symbol would each be a flex
	// item and be laid out side by side as three.
	const label = sized(el('span', { className: 'matrix-label' }, ...breakable(nameOf(slot))),
		nameOf(slot), TILE_ROOM, 'tile');
	const btn = el('button', {
		className: 'matrix-block', type: 'button',
		title: `${fullOf(slot)} \u2014 its row is what flows out of it, its column `
			+ `what flows in.${isPath.has(slot.name)
				? ' A far-field path: a flux goes into its first fracture cell and '
					+ 'its release comes out of its last.'
				: ''}\nClick to select it, double-click to open its settings, right-click `
			+ 'for its menu, drag it along the diagonal to move it.',
	}, label);
	// What it is shown as, in brackets after its name, as the tree has it.
	const named = ed.findBlock(project, slot.name, blocks)?.block;
	if (named && hasSymbol(named)) {
		label.append(' (', el('span', { className: 'matrix-symbol' }, ...symbolNodes(named.symbol)), ')');
	}
	btn.dataset.name = slot.name;
	if (selection?.name === slot.name) btn.classList.add('is-selected');
	// Whatever colour the block was given on the diagram. Written as a
	// property, never pasted into a style string: the value comes out of a
	// project file. The label is picked from the fill rather than from the
	// theme, so a dark colour does not hide it.
	const own = colorOf(project, slot.name, blocks);
	if (own) paint(btn, own);
	btn.addEventListener('click', () => hooks.onSelect?.({ kind, name: slot.name }));
	btn.addEventListener('dblclick', (ev) => {
		ev.preventDefault();
		hooks.onOpenSettings?.(slot.name);
	});
	box.append(btn);
	return box;
}

/**
 * Paints the grid by a run: each tile on the diagonal by what its block holds
 * of the nuclide chosen at the time chosen -- a sub-system's or a group's by
 * what everything in it holds -- and each transfer by what it carries, with
 * the number in its square in place of its rate. Several fluxes across a
 * folded edge are painted by what they carry between them. See ./holdings.js.
 *
 * Paints what is drawn, where it is; what a block that holds none of the
 * nuclide looks like is not put back here, so the grid is drawn again
 * (`renderMatrix`) when the run is put away or another nuclide is chosen.
 *
 * @param {object|null} shown  `{holdings, k, scale, ramp, timeUnit}`
 * @returns {{held: object, carried: object}|null} the two scales the grid is
 *   read on, for its key; null with nothing to paint
 */
export function paintHoldings(host, shown) {
	const view = views.get(host);
	const h = shown?.holdings;
	if (!view || !h) return null;
	if (view.heldPlan?.holdings !== h || view.heldPlan.scale !== shown.scale) {
		view.heldPlan = planHoldings(host, view, h, shown.scale);
	}
	const plan = view.heldPlan;
	const { k, ramp } = shown;
	// Blocks counted in more than one unit say their numbers bare: the key says why.
	const unit = h.unit == null ? '' : rateUnit(h.unit, shown.timeUnit);
	for (const tile of plan.tiles) {
		const value = tile.series[k];
		const tint = tintAt(ramp, positionOn(plan.held, value) ?? 0);
		if (tile.fill !== tint.fill) {
			tile.fill = tint.fill;
			paint(tile.el, tint.fill);
		}
		if (tile.says) {
			const text = amountText(value, h.unit);
			if (tile.text !== text) tile.says.textContent = tile.text = text;
		}
	}
	for (const cell of plan.cells) {
		const value = cell.series ? cell.series[k] : 0;
		const tint = tintAt(ramp, positionOn(plan.carried, value) ?? 0);
		if (cell.fill !== tint.fill) {
			cell.fill = tint.fill;
			paint(cell.el, tint.fill);
		}
		if (cell.says) {
			const text = amountText(value, unit);
			if (cell.text !== text) cell.says.textContent = cell.text = text;
		}
	}
	return { held: plan.held, carried: plan.carried };
}

/**
 * What a run gives the grid as it is drawn: the series of each tile and of
 * each square with a flux in it, and the two scales they are read on -- each
 * up to the most any of them comes to over the run. Once for a drawing.
 */
function planHoldings(host, view, h, scale) {
	const tiles = [];
	const cells = [];
	let most = 0;
	let mostCarried = 0;
	for (const btn of host.querySelectorAll('button.matrix-block[data-name]')) {
		const name = btn.dataset.name;
		let series;
		if (btn.classList.contains('matrix-group')) {
			const inside = ed.groupMembers(view.project, name, view.groups, { deep: true });
			series = heldBy(h, inside.blocks, inside.systems);
		} else if (btn.classList.contains('matrix-system')) {
			series = heldUnder(h, name);
		} else {
			series = h.held.get(name) ?? null;
		}
		if (!series) continue;
		tiles.push({ el: btn, series, says: heldLine(btn), fill: null, text: null });
		most = Math.max(most, peakOf(h, series));
	}
	for (const btn of host.querySelectorAll('button.matrix-flow')) {
		const names = btn.dataset.name != null ? [btn.dataset.name]
			: (btn.closest('.matrix-pair')?.dataset.names ?? '').split('\u0000').filter(Boolean);
		const series = carriedBy(h, names);
		cells.push({ el: btn, series, says: btn.querySelector('.matrix-rate'), fill: null, text: null });
		mostCarried = Math.max(mostCarried, peakOf(h, series));
	}
	return {
		holdings: h, scale, tiles, cells,
		held: scaleFor(most, scale),
		carried: scaleFor(mostCarried, scale),
	};
}

/**
 * Where a tile says what it holds: a folded sub-system's or group's line
 * under its name, which says what is in it until a run is shown; a block's
 * line under its own name, made here for the drawing. An unfolded sub-system's
 * tile says nothing: what it holds is on the tiles in its frame.
 */
function heldLine(btn) {
	if (btn.classList.contains('matrix-system')) {
		if (btn.classList.contains('is-open')) return null;
		return btn.querySelector('.matrix-system-held')
			?? btn.appendChild(el('span', { className: 'matrix-system-held' }));
	}
	const label = btn.querySelector('.matrix-label');
	if (!label) return null;
	return label.querySelector('.matrix-held') ?? label.appendChild(el('span', { className: 'matrix-held' }));
}

/** A fill, with the label and the marks on it inked from that fill. */
function paint(el2, color) {
	el2.style.setProperty('background-color', color);
	el2.style.setProperty('--own', color);
	const ink = inkFor(color);
	if (!ink) return;
	el2.style.setProperty('color', ink.strong);
	el2.style.setProperty('--matrix-ink', ink.strong);
	el2.style.setProperty('--matrix-ink-dim', ink.dim);
}

/**
 * A name or a rate for a tile, with the places a line may end marked in it: a
 * tile is some ten letters wide, and a name with nowhere to break is broken
 * where the tile runs out. See `wordPieces` in ./nodelabels.js.
 */
const breakable = (text) => wordPieces(text).flatMap((piece, i) => (i ? [el('wbr'), piece] : [piece]));

/**
 * The width a tile has for a block's name, and for a transfer's rate beside its
 * elbow: a square of 96 less its line, the tile's inset, edge and padding, and
 * the elbow (`.matrix-block`, `.matrix-flow` and `.matrix-arrow` in app.css).
 */
const TILE_ROOM = 77;
const RATE_ROOM = 59;

/** A text's own size, where the tile's would break its longest word. */
function sized(box, text, room, face) {
	const size = sizeFor(text, room, face);
	if (size) box.style.fontSize = `${size}px`;
	return box;
}

/**
 * How many transfers one square holds before it has to scroll: each needs its
 * rate and its name. Two fit; a third is where it gets tight.
 */
const STACK_FITS = 2;

/** The transfers in one cell, newest last. */
function cellStack(here, { selection, hooks, down, from, to }) {
	// Scrolling only when it has to. It used to whenever its content came to
	// more than its box, which a fraction of a pixel of rounding is enough for
	// -- a zoom left at 100.4% by the wheel reads as 100% -- and put a
	// scrollbar beside squares with room to spare.
	const stack = el('div', { className: `matrix-stack${here.length > STACK_FITS ? ' is-crowded' : ''}` });
	for (const t of here) {
		// A source has no `from` key at all; a transfer out of the model has
		// one set to null.
		const isSource = t.from === undefined || t._source;
		const btn = el('button', {
			className: `matrix-cell matrix-flow${
				selection?.name === qualifiedName(t) ? ' is-selected' : ''}`,
			type: 'button',
			title: `${qualifiedName(t)}: ${ed.isBlank(t.rate) ? 'no rate' : t.rate}\n${from} \u2192 ${to}\n`
				+ 'Click to select it, double-click to open its settings, right-click for its menu.',
		},
		// The elbow first: it is the one part of the cell that says which of
		// the two names on the diagonal is the donor.
		flowArrow(down),
		el('span', { className: 'matrix-flux' },
			sized(el('span', { className: 'matrix-rate' }, ...breakable(t.rate || '0')), t.rate, RATE_ROOM, 'rate'),
			el('span', { className: 'matrix-name' }, t.name)));
		btn.dataset.name = qualifiedName(t);
		// Its own colour, if it was given one on the diagram. A line's weight
		// and dash are about a line and have nothing to say in a cell, so only
		// the colour crosses.
		const own = ed.connectionLook(t).color;
		if (own) paint(btn, own);
		btn.addEventListener('click', () => hooks.onSelect?.({
			kind: isSource ? 'inflow' : 'transfer', name: qualifiedName(t),
		}));
		// The same gesture the diagram, the tree and the diagonal use.
		btn.addEventListener('dblclick', (ev) => {
			ev.preventDefault();
			hooks.onOpenSettings?.(qualifiedName(t));
		});
		stack.append(btn);
	}
	return stack;
}

/**
 * Several fluxes across a folded boundary, as a count.
 *
 * Clicking it unfolds the sub-system, which is where each of them can be read
 * against the block it actually joins.
 */
function summaryCell(here, { hooks, down, from, to, open }) {
	const names = here.map((t) => qualifiedName(t));
	const shown = names.slice(0, 8);
	const stack = el('div', { className: 'matrix-stack' });
	const btn = el('button', {
		className: 'matrix-cell matrix-flow matrix-summary', type: 'button',
		title: `${here.length} fluxes from ${from} to ${to}:\n  ${shown.join('\n  ')}`
			+ `${names.length > shown.length ? `\n  \u2026and ${names.length - shown.length} more` : ''}`
			+ `\nClick to unfold ${open} and read them against the blocks they join; `
			+ 'right-click to select one of them.',
	},
	flowArrow(down),
	el('span', { className: 'matrix-flux' },
		el('span', { className: 'matrix-rate' }, `${here.length} fluxes`),
		el('span', { className: 'matrix-name' }, `unfold ${baseName(open)}`)));
	btn.addEventListener('click', () => hooks.onToggleSystem?.(open));
	stack.append(btn);
	return stack;
}
