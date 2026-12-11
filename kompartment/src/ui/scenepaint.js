/**
 * A scene, painted: a picture of one on anything shaped like a canvas's 2D
 * context.
 *
 * The same routine paints the screen and, through `SvgCanvas`, the vector
 * picture a report takes (./svgcanvas.js): a second routine for SVG would be
 * a second picture, and the two would disagree about a label within a month.
 * So nothing here uses more of a canvas than `SvgCanvas` has -- no gradient,
 * no clip, no transparency of its own -- and a colour key is a row of flat
 * steps rather than a gradient. A map under a plan is a picture of its own,
 * paled before it comes here (./scenemap.js), and cut to the picture's room
 * by the part of it that is drawn rather than by a clip (`mapPart`).
 *
 * What is painted is decided elsewhere. ../domain/scenegeom.js says what a
 * view shows of each shape, in metres; the view that owns the picture
 * (./sceneview.js) says how each shape is drawn *now* -- its fill and its
 * words, at the time and for the nuclide on show -- and where the picture
 * sits in its box. This file turns those into strokes.
 */

import { VIEWS, pointInRings, labelSpot } from '../domain/scenegeom.js';
import { SCENE_COLOURS } from '../domain/scenes.js';
import {
	tintAt, rampOf, amountText, WHEN_STOPS, DIFF_STOPS, RAMP_STOPS, SCALE_STOPS, scaleTokens,
} from './holdings.js';
import { paintArrows, arrowKeyOf, paintArrowKey } from './scenearrows.js';
import { tokensOf } from './canvasparts.js';
import { fmtTime as fmtNumber } from './summary.js';

const FONT_STACK = 'ui-sans-serif, -apple-system, "Segoe UI", system-ui, sans-serif';

/** What the scene's axes are called on a picture. */
const AXIS_NAMES = { x: 'east', y: 'north', z: 'up' };

/** The room round a picture, and between the things at its foot. */
const PAD = 12;
const FOOT_ROW = 22;

/** How many shapes of one picture are given a label: the largest of them. */
const MAX_LABELS = 400;

/**
 * How many names a picture puts beside their shapes, where the shapes are
 * too small for them: the largest first, and no more, so that a scene of
 * hundreds of small shapes is not buried in its own names.
 */
export const MAX_BESIDE = 24;

/** How far from its shape a name put beside it is, in pixels. */
const BESIDE_GAP = 6;

/** How many flat steps a key's ramp is painted in. */
const KEY_STEPS = 40;

/**
 * How wide the band a hollow shape is drawn as, in pixels: its colour, between
 * two lines of the edges' a pixel wide.
 */
export const HOLLOW_BAND = 3;

/** How wide the ground round a name over a map, in pixels: so the name is read over whatever the map has there. */
const HALO = 3;

/**
 * The colours a picture is painted in, as the element it is in has them: the
 * page's tokens, or the theme's of an app that wears one.
 */
export function sceneColours(node, scale = 'blue') {
	const v = tokensOf(node);
	const shapes = {};
	for (const name of SCENE_COLOURS) shapes[name] = v(`--shape-${name}`, '#5b6470');
	const font = v('--chart-font', '');
	return {
		surface: v('--surface-1', '#fcfcfb'),
		sunken: v('--surface-sunken', '#eeeeec'),
		text: v('--text-primary', '#0b0b0b'),
		muted: v('--text-secondary', '#52514e'),
		faint: v('--text-muted', '#8a8880'),
		line: v('--border-strong', 'rgba(0,0,0,0.22)'),
		grid: v('--grid', 'rgba(0,0,0,0.07)'),
		select: v('--select', '#2a78d6'),
		danger: v('--danger', '#b3261e'),
		shapes,
		// What is held, in the part's colour scale (`SCENE_COLOUR_SCALES` in ../domain/apps.js).
		ramp: rampOf(scaleTokens(scale).map((t) => v(t, '')), SCALE_STOPS[scale] ?? RAMP_STOPS),
		// When a shape holds the most, in a hue of its own; and a difference, either side of a grey.
		when: rampOf([1, 2, 3, 4, 5].map((i) => v(`--when-${i}`, '')), WHEN_STOPS),
		diff: rampOf([1, 2, 3, 4, 5].map((i) => v(`--diff-${i}`, '')), DIFF_STOPS),
		font: font || FONT_STACK,
	};
}

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

function channels(color) {
	const m = HEX_RE.exec(String(color ?? '').trim());
	if (!m) return null;
	let hex = m[1];
	if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
	return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

/**
 * One colour laid over another at a strength, as a flat colour: what a
 * shape that only stands for something is filled with, pale enough for the
 * shapes that show a number to be the picture. The colour itself where
 * either is not written as hex.
 */
export function washOf(color, ground, strength = 0.3) {
	const a = channels(color);
	const b = channels(ground);
	if (!a || !b) return color;
	return `#${a.map((c, i) => Math.round(b[i] + (c - b[i]) * strength).toString(16).padStart(2, '0')).join('')}`;
}

/** A length in metres as a scale bar says it: `5 m`, `2 km`, `50 cm`. */
export function lengthText(metres) {
	if (metres >= 1000) return `${fmtNumber(metres / 1000)} km`;
	if (metres >= 1) return `${fmtNumber(metres)} m`;
	if (metres >= 0.01) return `${fmtNumber(metres * 100)} cm`;
	if (metres >= 0.001) return `${fmtNumber(metres * 1000)} mm`;
	return `${fmtNumber(metres)} m`;
}

/** The largest of 1, 2 and 5 times a power of ten that is no more than `v`. */
export function niceBelow(v) {
	if (!(v > 0) || !Number.isFinite(v)) return 1;
	const p = 10 ** Math.floor(Math.log10(v));
	const f = v / p;
	return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p;
}

/**
 * Where a picture sits in its box: the scale, in pixels a metre, and the two
 * ways between metres and pixels.
 *
 * A frame is fitted whole, with equal scales both ways -- a picture of
 * something real is not stretched -- in the room the box leaves once its
 * head and its foot are taken off. `zoom` and `pan` are a viewer's own: so
 * many times closer, and so many metres off the frame's middle.
 *
 * @param {number[]|null} frame  `[left, bottom, right, top]` in metres
 */
export function viewport(frame, w, h, { head = 0, foot = 0, zoom = 1, pan = [0, 0] } = {}) {
	const [l, b, r, t] = frame ?? [-1, -1, 1, 1];
	const roomW = Math.max(10, w - 2 * PAD);
	const roomH = Math.max(10, h - head - foot - 2 * PAD);
	const s = Math.min(roomW / Math.max(r - l, 1e-9), roomH / Math.max(t - b, 1e-9)) * zoom;
	const cx = (l + r) / 2 + pan[0];
	const cy = (b + t) / 2 + pan[1];
	const ox = w / 2;
	const oy = head + PAD + roomH / 2;
	return {
		s,
		x: (X) => ox + (X - cx) * s,
		y: (Y) => oy - (Y - cy) * s,
		X: (px) => cx + (px - ox) / s,
		Y: (py) => cy - (py - oy) / s,
	};
}

/**
 * The shape a point of the picture is on: the one drawn last there, which is
 * the one seen. Null for a point on none.
 *
 * @param {object[]} items  `pictureOf` in ../domain/scenegeom.js
 * @param {number} X  across, in metres
 * @param {number} Y  up, in metres
 */
export function shapeAt(items, X, Y) {
	if (items.length < FILED_FROM) {
		for (let i = items.length - 1; i >= 0; i--) {
			const { box, rings } = items[i];
			if (X < box[0] || X > box[2] || Y < box[1] || Y > box[3]) continue;
			if (pointInRings([X, Y], rings)) return items[i];
		}
		return null;
	}
	const f = filedOf(items);
	if (!(X >= f.x0 && X <= f.x1 && Y >= f.y0 && Y <= f.y1)) return null;
	const list = f.cells[cellIndex(f.y0, f.dy, f.ny, Y) * f.nx + cellIndex(f.x0, f.dx, f.nx, X)];
	for (let j = list.length - 1; j >= 0; j--) {
		const it = items[list[j]];
		const { box } = it;
		if (X < box[0] || X > box[2] || Y < box[1] || Y > box[3]) continue;
		if (pointInRings([X, Y], it.rings)) return it;
	}
	return null;
}

/**
 * How many shapes a picture has before `shapeAt` files them by place: under
 * it, looking at every one is as quick as filing them.
 */
const FILED_FROM = 48;

/** The shapes of a picture filed by place, by the picture's items. */
const FILED = new WeakMap();

/** Which cell of `n` from `from`, each `d` wide, a coordinate is in: the last for the far edge itself. */
function cellIndex(from, d, n, v) {
	if (!(d > 0)) return 0;
	return Math.max(0, Math.min(n - 1, Math.floor((v - from) / d)));
}

/**
 * The shapes of a picture filed by place, for `shapeAt`: the picture cut
 * into a grid of about as many cells as shapes, each listing the shapes whose
 * box reaches into it in the order they are drawn -- so that the shape at a
 * point is looked for among the few there, last drawn first, rather than
 * among every one. Placing a scene's arrows and names asks where shapes are
 * hundreds of thousands of times, and a scene of hundreds of shapes asked of
 * each was seconds a picture. Made once for a picture's items, and kept with
 * them.
 */
function filedOf(items) {
	let f = FILED.get(items);
	if (f) return f;
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (const { box } of items) {
		if (box[0] < x0) x0 = box[0];
		if (box[1] < y0) y0 = box[1];
		if (box[2] > x1) x1 = box[2];
		if (box[3] > y1) y1 = box[3];
	}
	const side = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(items.length))));
	const nx = x1 > x0 ? side : 1;
	const ny = y1 > y0 ? side : 1;
	const dx = (x1 - x0) / nx;
	const dy = (y1 - y0) / ny;
	const cells = Array.from({ length: nx * ny }, () => []);
	items.forEach(({ box }, i) => {
		const ax = cellIndex(x0, dx, nx, box[0]);
		const bx = cellIndex(x0, dx, nx, box[2]);
		const ay = cellIndex(y0, dy, ny, box[1]);
		const by = cellIndex(y0, dy, ny, box[3]);
		for (let cy = ay; cy <= by; cy++) {
			for (let cx = ax; cx <= bx; cx++) cells[cy * nx + cx].push(i);
		}
	});
	f = { x0, y0, x1, y1, nx, ny, dx, dy, cells };
	FILED.set(items, f);
	return f;
}

/**
 * Where each shape's words go, worked out once for a picture and kept while
 * its geometry and its place stand: a step of the time changes a number, not
 * where it is written.
 *
 * A label goes where its shape is seen, and only where it fits: at the
 * middle of the shape where that is not under another, and otherwise at the
 * nearest place within it that is clear -- which is where the name of a
 * barrier goes, in the band of it that shows round what is inside. A shape
 * too small for its name has the name beside it instead, joined to it by a
 * line, where the picture has clear room round it (`room`): to its right,
 * its left, over it or under it, on no shape, no other name and no arrow.
 *
 * @param {object} ctx  to measure text with
 * @param {object[]} items
 * @param {object} port  a `viewport`
 * @param {(shape: object) => {name: string, valued: boolean}} wordsOf
 * @param {string} font
 * @param {(box: number[]) => boolean} [avoid]  whether words in a box,
 *   `[left, top, right, bottom]` in pixels, would be on something else drawn
 *   over the shapes -- an arrow -- and so go elsewhere: over it only where
 *   the shape has no other place for them
 * @param {number[]} [room]  the picture's room, `[left, top, right, bottom]`
 *   in pixels, for names put beside their shapes; none without it
 * @returns {Map<string, {x: number, y: number, lines: number, beside?: number[]}>}
 *   by shape id, in pixels; `lines` 2 where there is room for a value under
 *   the name; `beside` for a name put beside its shape, the point of the
 *   shape's edge the line to it goes to
 */
export function placeLabels(ctx, items, port, wordsOf, font, avoid = null, room = null) {
	return placeWords(ctx, seenOnPicture(items, port), wordsOf, font, avoid, room);
}

/**
 * What a flat picture shows of each shape, in pixels, for placing what goes
 * on the shapes -- their words, and arrows between them: the box each fills,
 * where its middle is, and whether it is the shape seen at a point.
 *
 * @returns {Array<{shape: object, box: number[], spot: number[]|null, seen: (x: number, y: number) => boolean}>}
 *   with `seenAt(x, y)`: the id of the shape seen at a point, or null
 */
export function seenOnPicture(items, port) {
	const parts = items.map((it) => {
		const spot = labelSpot(it.rings);
		return {
			shape: it.shape,
			box: [port.x(it.box[0]), port.y(it.box[3]), port.x(it.box[2]), port.y(it.box[1])],
			spot: spot ? [port.x(spot.x), port.y(spot.y)] : null,
			seen: (x, y) => shapeAt(items, port.X(x), port.Y(y)) === it,
		};
	});
	// And which shape is seen at a point, asked once rather than of each.
	parts.seenAt = (x, y) => shapeAt(items, port.X(x), port.Y(y))?.shape.id ?? null;
	return parts;
}

/**
 * The placing itself, for any picture that can say what is seen where: the
 * flat ones through `placeLabels`, and one in three dimensions with what its
 * renderer read off the scene (./scenespace.js).
 *
 * @param {Array<{shape: object, box: number[], spot: number[]|null, seen: (x: number, y: number) => boolean}>} seen
 *   for each shape the box it fills on the picture, `[left, top, right,
 *   bottom]` in pixels; where its middle is, if that is the place to try
 *   first; and whether it is the shape seen at a point
 * @param {(box: number[]) => boolean} [avoid]  as `placeLabels` takes it
 * @param {number[]} [room]  as `placeLabels` takes it
 */
export function placeWords(ctx, seen, wordsOf, font, avoid = null, room = null) {
	const out = new Map();
	const size = (c) => (c.box[2] - c.box[0]) * (c.box[3] - c.box[1]);
	const order = seen.map((c, i) => i).sort((a, b) => size(seen[b]) - size(seen[a])).slice(0, MAX_LABELS);
	ctx.save();
	ctx.font = `600 11px ${font}`;
	for (const i of order) {
		const c = seen[i];
		const { name, valued } = wordsOf(c.shape);
		if (!name && !valued) continue;
		const wide = Math.max(name ? ctx.measureText(name).width : 0, valued ? 52 : 0) + 8;
		const boxW = c.box[2] - c.box[0];
		const boxH = c.box[3] - c.box[1];
		if (wide > boxW || boxH < 15) continue;
		const mx = (c.box[0] + c.box[2]) / 2;
		const my = (c.box[1] + c.box[3]) / 2;
		let tries = null;
		const placed = (lines, apart = true) => {
			const tall = lines * 13 + 2;
			// Whether words centred on a point of the picture are on this shape
			// and under no other: the middle of their box, its four corners and
			// the middle of each side -- the corners alone would let a name sit
			// across the bore of a ring, or across what stands in it.
			const clear = (x, y) => [[0, 0], [-1, 1], [1, 1], [-1, -1], [1, -1], [0, 1], [0, -1], [-1, 0], [1, 0]]
				.every(([a, b]) => c.seen(x + (a * wide) / 2, y + (b * tall) / 2))
				&& !(apart && avoid?.([x - wide / 2, y - tall / 2, x + wide / 2, y + tall / 2]));
			if (c.spot && clear(c.spot[0], c.spot[1])) return c.spot;
			if (!tries) {
				// A grid of places over the shape's box, the nearest its middle first.
				tries = [];
				for (let a = 1; a < 8; a++) {
					for (let b = 1; b < 8; b++) tries.push([c.box[0] + (boxW * a) / 8, c.box[3] - (boxH * b) / 8]);
				}
				tries.sort((p, q) => Math.hypot(p[0] - mx, p[1] - my) - Math.hypot(q[0] - mx, q[1] - my));
			}
			return tries.find(([x, y]) => clear(x, y)) ?? null;
		};
		const most = name && valued && boxH >= 30 ? 2 : 1;
		let lines = most;
		let at = placed(lines);
		// Where a number does not fit under the name anywhere on the shape, the name goes alone.
		if (!at && lines === 2) {
			lines = 1;
			at = placed(1);
		}
		// Where what else is drawn leaves the words no room, they go over it.
		if (!at && avoid) {
			lines = most;
			at = placed(lines, false);
			if (!at && lines === 2) {
				lines = 1;
				at = placed(1, false);
			}
		}
		if (at) out.set(c.shape.id, { x: at[0], y: at[1], lines });
	}
	if (room) placeBeside(ctx, seen, order, out, wordsOf, avoid, room);
	ctx.restore();
	return out;
}

/**
 * The names of shapes too small for them, beside the shapes (`placeWords`):
 * the largest shapes first, at most `MAX_BESIDE`, each name to the right of
 * its shape, to its left, over it or under it -- the first of those within
 * the room that is on no shape, on no name put beside another and on no
 * arrow -- with the point of the shape's edge a line goes to. The name alone:
 * what the shape holds is said when it is pointed at.
 */
function placeBeside(ctx, seen, order, out, wordsOf, avoid, room) {
	const anyAt = seen.seenAt ?? ((x, y) => (seen.some((p) => p.seen(x, y)) ? true : null));
	const taken = [];
	const tall = 13;
	let n = 0;
	for (const i of order) {
		if (n >= MAX_BESIDE) break;
		const c = seen[i];
		if (out.has(c.shape.id)) continue;
		const { name } = wordsOf(c.shape);
		if (!name) continue;
		const [l, t, r, b] = c.box;
		// Too small to be seen is too small to be named.
		if (r - l < 1.5 || b - t < 1.5) continue;
		const wide = ctx.measureText(name).width + 6;
		const cx = (l + r) / 2;
		const cy = (t + b) / 2;
		const ways = [
			[r + BESIDE_GAP + wide / 2, cy, [r, cy]],
			[l - BESIDE_GAP - wide / 2, cy, [l, cy]],
			[cx, t - BESIDE_GAP - tall / 2, [cx, t]],
			[cx, b + BESIDE_GAP + tall / 2, [cx, b]],
		];
		for (const [x, y, to] of ways) {
			const box = [x - wide / 2, y - tall / 2, x + wide / 2, y + tall / 2];
			if (box[0] < room[0] || box[1] < room[1] || box[2] > room[2] || box[3] > room[3]) continue;
			if (taken.some((o) => o[0] < box[2] && box[0] < o[2] && o[1] < box[3] && box[1] < o[3])) continue;
			if (avoid?.(box)) continue;
			// On the ground: its middle, its corners and the middle of each side over no shape.
			if ([[0, 0], [-1, 1], [1, 1], [-1, -1], [1, -1], [0, 1], [0, -1], [-1, 0], [1, 0]]
				.some(([a, d]) => anyAt(x + (a * wide) / 2, y + (d * tall) / 2) != null)) continue;
			out.set(c.shape.id, { x, y, lines: 1, beside: to });
			taken.push(box);
			n++;
			break;
		}
	}
}

/**
 * The part of a map within a picture's room, and where it goes: the map's own
 * pixels it is drawn from (`sx`, `sy`, `sw`, `sh`) and the picture's it is
 * drawn to (`dx`, `dy`, `dw`, `dh`). A map larger than the scene is cut at
 * the room's edges, and so is never drawn over the picture's head or foot, or
 * over the picture beside it in a strip. Null where none of it is in the room.
 *
 * @param {{box: number[], width: number, height: number}} map  its edges in
 *   metres -- west, south, east, north -- and its size in pixels
 * @param {object} port  `viewport`
 * @param {number[]} room  `[left, top, right, bottom]` in the picture's pixels
 */
export function mapPart(map, port, room) {
	const [w0, s0, e0, n0] = map.box;
	const west = Math.max(w0, port.X(room[0]));
	const east = Math.min(e0, port.X(room[2]));
	const south = Math.max(s0, port.Y(room[3]));
	const north = Math.min(n0, port.Y(room[1]));
	if (!(east > west && north > south) || !(map.width > 0 && map.height > 0)) return null;
	const kx = map.width / (e0 - w0);
	const ky = map.height / (n0 - s0);
	return {
		sx: (west - w0) * kx,
		sy: (n0 - north) * ky,
		sw: (east - west) * kx,
		sh: (north - south) * ky,
		dx: port.x(west),
		dy: port.y(north),
		dw: (east - west) * port.s,
		dh: (north - south) * port.s,
	};
}

/** A map under the plan: the part of it in the picture's room. */
function paintMap(ctx, map, port) {
	const part = mapPart({ box: map.box, width: map.image.width, height: map.image.height }, port, map.room);
	if (!part) return;
	ctx.drawImage(map.image, part.sx, part.sy, part.sw, part.sh, part.dx, part.dy, part.dw, part.dh);
}

/** A shape's outline as the current path. */
function trace(ctx, rings, port) {
	ctx.beginPath();
	for (const ring of rings) {
		for (let i = 0; i < ring.length; i++) {
			const x = port.x(ring[i][0]);
			const y = port.y(ring[i][1]);
			if (i) ctx.lineTo(x, y);
			else ctx.moveTo(x, y);
		}
		ctx.closePath();
	}
}

/** Where a scale bar begins, after the directions before it: two arrows, or three. */
const BAR_LEAD = 34;
const AXES_LEAD = 48;

/**
 * What is at the foot of a picture and how tall it is: the scale bar with
 * the directions on the left, and on the right the key to the colours and
 * the key to the arrows' widths -- on one row where there is room for all of
 * them, and otherwise each a row higher than the last that had none for it.
 *
 * @returns {{height: number, bar: object|null, key: object|null, arrows: object|null, rows: number, at: object}}
 *   `at` the row of each, counted from the foot, and where along it it begins
 */
export function footOf(ctx, w, m) {
	if (!m.bar && !m.key && !m.arrowKey) return { height: 0, bar: null, key: null, arrows: null, rows: 0, at: {} };
	ctx.save();
	ctx.font = `11px ${m.colours.font}`;
	let bar = null;
	if (m.bar) {
		const metres = niceBelow(90 / m.port.s);
		// A length across; and where heights are drawn longer, by how much.
		const text = lengthText(metres) + (m.stretch > 1 ? ` · heights ×${m.stretch}` : '');
		// The directions stand before the bar: two arrows of a flat view, three of one seen from anywhere.
		const lead = m.axes ? AXES_LEAD : BAR_LEAD;
		bar = { metres, text, lead, width: lead + metres * m.port.s + 6 + ctx.measureText(text).width };
	}
	let key = null;
	if (m.key && !m.key.scale.empty) {
		const { scale, title } = m.key;
		// A key of amounts says its ends itself; one of anything else -- times, differences -- is told them.
		const low = m.key.low ?? (scale.log ? `≤ ${amountText(scale.floor)}` : '0');
		const top = m.key.top ?? amountText(scale.top);
		const words = (title ? ctx.measureText(title).width + 8 : 0)
			+ ctx.measureText(low).width + ctx.measureText(top).width + 12;
		const ramp = Math.max(40, Math.min(110, w - 2 * PAD - words));
		key = {
			low, top, title, ramp, width: words + ramp, tints: m.key.tints ?? null,
		};
	}
	const arrows = m.arrowKey ? arrowKeyOf(ctx, m.arrowKey) : null;
	ctx.restore();
	// The keys from the right, the colours' first; the bar on the lowest row with room for it.
	const room = w - 2 * PAD;
	const used = [];
	const at = {};
	for (const [name, item] of [['key', key], ['arrows', arrows]]) {
		if (!item) continue;
		let row = 0;
		while ((used[row] ?? 0) && used[row] + 16 + item.width > room) row++;
		const before = used[row] ?? 0;
		used[row] = before + (before ? 16 : 0) + item.width;
		at[name] = { row, x: w - PAD - used[row] };
	}
	if (bar) {
		let row = 0;
		while ((used[row] ?? 0) && used[row] + 24 + bar.width > room) row++;
		used[row] = (used[row] ?? 0) + bar.width;
		at.bar = { row, x: PAD };
	}
	const rows = Math.max(1, used.length);
	return {
		height: rows * FOOT_ROW + 4, bar, key, arrows, rows, at,
	};
}

/**
 * Paints a picture of a scene.
 *
 * @param {object} ctx  a canvas's 2D context, or an `SvgCanvas`
 * @param {number} w  the picture's width, in the units it is painted in
 * @param {number} h
 * @param {object} m
 * @param {object[]} m.items  what the view shows of each shape, in the order
 *   to draw them (`pictureOf`)
 * @param {object} m.port  where the picture sits (`viewport`)
 * @param {object} m.colours  `sceneColours`
 * @param {(shape: object) => object} m.look  how a shape is drawn now:
 *   `{fill, ink, dim, name, value, dashed, hollow}` -- a hollow one as a band
 *   of its `fill` round its outline, and its words on a ground of their own
 * @param {Map<string, object>|null} [m.places]  where the labels go
 *   (`placeLabels`); none for a picture without them
 * @param {Set<string>} [m.selected]  shapes drawn as chosen
 * @param {boolean} [m.bar]  a scale bar, with the directions
 * @param {string} [m.view]  the view, for the directions
 * @param {{scale: object, title: string}|null} [m.key]  the colour key
 * @param {Array<{outline: number[][], marked?: boolean}>} [m.arrows]  what
 *   moves between the shapes, as arrows to paint over them (./scenearrows.js)
 * @param {{scale: object, title: string}|null} [m.arrowKey]  the key to the
 *   arrows' widths
 * @param {string} [m.caption]  a line over the picture: what it is of
 * @param {number} [m.grid]  a grid's spacing in metres, for a picture being drawn on
 * @param {{image: object, box: number[], room: number[]}} [m.map]  a map
 *   under the plan: a picture as a canvas takes one, its edges in metres
 *   (west, south, east, north), and the room of the picture it may be drawn
 *   in, `[left, top, right, bottom]` in pixels
 * @param {object} [m.foot]  `footOf`, where it has been worked out already
 * @param {number[][]|boolean} [m.axes]  of a picture that is none of the three
 *   flat views: which way east, north and up point on it (`axesOf` in
 *   ../domain/scenecamera.js), or true where only the room for them is asked
 */
export function paintScene(ctx, w, h, m) {
	const c = m.colours;
	const { port } = m;
	ctx.save();
	ctx.lineJoin = 'round';

	// A map under the plan, under everything else.
	if (m.map) paintMap(ctx, m.map, port);

	if (m.grid > 0 && m.grid * port.s >= 6) {
		ctx.strokeStyle = c.grid;
		ctx.lineWidth = 1;
		ctx.beginPath();
		const x0 = Math.ceil(port.X(0) / m.grid);
		const x1 = Math.floor(port.X(w) / m.grid);
		for (let i = x0; i <= x1; i++) {
			const x = Math.round(port.x(i * m.grid)) + 0.5;
			ctx.moveTo(x, 0);
			ctx.lineTo(x, h);
		}
		const y0 = Math.ceil(port.Y(h) / m.grid);
		const y1 = Math.floor(port.Y(0) / m.grid);
		for (let i = y0; i <= y1; i++) {
			const y = Math.round(port.y(i * m.grid)) + 0.5;
			ctx.moveTo(0, y);
			ctx.lineTo(w, y);
		}
		ctx.stroke();
	}

	// The shapes, in the order the view gives them: the farther or the larger first.
	const looks = new Map();
	for (const it of m.items) {
		const look = m.look(it.shape);
		looks.set(it.shape.id, look);
		trace(ctx, it.rings, port);
		ctx.setLineDash(look.dashed ? [4, 3] : []);
		if (look.hollow) {
			// Its outline alone, as a band of its colour between two lines, which
			// reads on any ground: what is under it -- a map, a shape -- is seen.
			ctx.strokeStyle = look.edge ?? c.line;
			ctx.lineWidth = HOLLOW_BAND + 2;
			ctx.stroke();
			ctx.strokeStyle = look.fill;
			ctx.lineWidth = HOLLOW_BAND;
			ctx.stroke();
			continue;
		}
		ctx.fillStyle = look.fill;
		ctx.fill('evenodd');
		ctx.strokeStyle = look.edge ?? c.line;
		ctx.lineWidth = 1;
		ctx.stroke();
	}
	ctx.setLineDash([]);

	if (m.selected?.size) {
		ctx.strokeStyle = c.select;
		ctx.lineWidth = 2;
		for (const it of m.items) {
			if (!m.selected.has(it.shape.id)) continue;
			trace(ctx, it.rings, port);
			ctx.stroke();
		}
	}

	// What moves between the shapes, over them and under their words.
	paintArrows(ctx, m.arrows, c);
	paintWords(ctx, m, looks);
	paintFrame(ctx, w, h, m);
	ctx.restore();
}

/** The names and the numbers on the shapes, where `m.places` puts them. */
function paintWords(ctx, m, looks) {
	if (!m.places) return;
	const c = m.colours;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	for (const it of m.items) {
		const at = m.places.get(it.shape.id);
		const look = looks.get(it.shape.id);
		if (!at || !look) continue;
		if (at.beside) {
			// A name beside its shape: on the ground, in the ink of the page's
			// text, joined to the shape's edge by a line from the side facing it.
			if (!look.name) continue;
			ctx.font = `600 11px ${c.font}`;
			const half = ctx.measureText(look.name).width / 2 + 3;
			const fromX = Math.max(at.x - half, Math.min(at.x + half, at.beside[0]));
			const fromY = Math.max(at.y - 6.5, Math.min(at.y + 6.5, at.beside[1]));
			ctx.strokeStyle = c.muted;
			ctx.lineWidth = 0.75;
			ctx.beginPath();
			ctx.moveTo(fromX, fromY);
			ctx.lineTo(at.beside[0], at.beside[1]);
			ctx.stroke();
			ctx.strokeStyle = c.surface;
			ctx.lineWidth = HALO;
			ctx.lineJoin = 'round';
			ctx.strokeText(look.name, at.x, at.y);
			ctx.fillStyle = c.text;
			ctx.fillText(look.name, at.x, at.y);
			continue;
		}
		const two = at.lines === 2 && look.name && look.value;
		// A hollow shape's words are on whatever is under it: on a ground of their own.
		const write = (text, x, y) => {
			if (look.hollow) {
				ctx.strokeStyle = c.surface;
				ctx.lineWidth = HALO;
				ctx.lineJoin = 'round';
				ctx.strokeText(text, x, y);
			}
			ctx.fillText(text, x, y);
		};
		if (look.name) {
			ctx.font = `600 11px ${c.font}`;
			ctx.fillStyle = look.ink;
			write(look.name, at.x, at.y - (two ? 6.5 : 0));
		}
		if (look.value && (two || !look.name)) {
			ctx.font = `10.5px ${c.font}`;
			ctx.fillStyle = look.dim;
			write(look.value, at.x, at.y + (two ? 6.5 : 0));
		}
	}
}

/**
 * What stands round a picture: the line over it, and at its foot the scale
 * bar and the key. Painted by `paintScene` and `paintOver` for a picture of
 * their own, and by itself round a strip of several (`panelsOf`), which have
 * one foot between them.
 */
export function paintFrame(ctx, w, h, m) {
	const c = m.colours;
	if (m.caption) {
		ctx.font = `11px ${c.font}`;
		ctx.textAlign = 'left';
		ctx.textBaseline = 'top';
		ctx.fillStyle = c.muted;
		ctx.fillText(m.caption, PAD, 8);
	}
	const foot = m.foot ?? footOf(ctx, w, m);
	const rowY = (row) => h - 6 - row * FOOT_ROW - FOOT_ROW / 2;
	if (foot.bar) paintBar(ctx, foot.at.bar.x, rowY(foot.at.bar.row), foot.bar, m);
	if (foot.key) paintKey(ctx, foot.at.key.x, rowY(foot.at.key.row), foot.key, m);
	if (foot.arrows) {
		ctx.font = `11px ${c.font}`;
		paintArrowKey(ctx, foot.at.arrows.x, rowY(foot.at.arrows.row), foot.arrows, c);
	}
}

/** The room between two pictures of a strip, and over each for the time it is at. */
const PANEL_GAP = 8;
export const PANEL_HEAD = 20;

/**
 * Where each picture of a strip goes -- a scene at several times, a picture a
 * time, side by side on one scale -- in as many columns as make each of them
 * largest for a scene of its proportions: along a row in the order the times
 * are named, then the next row down. On whole pixels, so that a line one
 * pixel wide stays one.
 *
 * @param {number} n  how many pictures
 * @param {number} aspect  the scene's width over its height, as it is drawn
 * @param {number} w  the whole picture's width
 * @param {number} h  and its height
 * @param {{head?: number, foot?: number}} [room]  what is over the pictures and
 *   under them
 * @returns {Array<{x: number, y: number, w: number, h: number}>}
 */
export function panelsOf(n, aspect, w, h, { head = 0, foot = 0 } = {}) {
	if (!(n > 0)) return [];
	const roomW = Math.max(1, w);
	const roomH = Math.max(1, h - head - foot);
	const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
	let best = null;
	for (let cols = 1; cols <= n; cols++) {
		const rows = Math.ceil(n / cols);
		const pw = Math.floor((roomW - (cols - 1) * PANEL_GAP) / cols);
		const ph = Math.floor((roomH - (rows - 1) * PANEL_GAP) / rows);
		// How wide the scene is drawn in one, fitted whole in what is left of it round the scene.
		const s = Math.min(pw - 2 * PAD, (ph - PANEL_HEAD - 2 * PAD) * a);
		if (!best || s > best.s) best = { cols, pw, ph, s };
	}
	const out = [];
	for (let i = 0; i < n; i++) {
		const col = i % best.cols;
		const row = Math.floor(i / best.cols);
		out.push({
			x: col * (best.pw + PANEL_GAP), y: Math.round(head) + row * (best.ph + PANEL_GAP), w: Math.max(1, best.pw), h: Math.max(1, best.ph),
		});
	}
	return out;
}

/**
 * What is painted over a picture whose shapes something else has drawn -- a
 * scene in three dimensions, which the graphics card draws (./scene3d.js):
 * the words on the shapes, the line over the picture, and its foot. The
 * model is `paintScene`'s, with `m.axes` where the picture is not one of the
 * three flat views.
 */
export function paintOver(ctx, w, h, m) {
	ctx.save();
	const looks = new Map();
	if (m.places) for (const it of m.items) if (m.places.has(it.shape.id)) looks.set(it.shape.id, m.look(it.shape));
	paintArrows(ctx, m.arrows, m.colours);
	paintWords(ctx, m, looks);
	paintFrame(ctx, w, h, m);
	ctx.restore();
}

/**
 * A sentence or two in a picture's place, in lines that fit its width, about
 * its middle: why there is no picture.
 */
export function paintNote(ctx, w, h, text, colours) {
	ctx.save();
	ctx.font = `12px ${colours.font}`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillStyle = colours.muted;
	const room = Math.max(60, Math.min(w - 2 * PAD, 420));
	const lines = [];
	let line = '';
	for (const word of String(text).split(/\s+/)) {
		const longer = line ? `${line} ${word}` : word;
		if (line && ctx.measureText(longer).width > room) {
			lines.push(line);
			line = word;
		} else line = longer;
	}
	if (line) lines.push(line);
	lines.forEach((words, i) => ctx.fillText(words, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 17));
	ctx.restore();
}

/** The directions and the scale bar, from `x` rightwards about the line `y`. */
function paintBar(ctx, x, y, bar, m) {
	const c = m.colours;
	const v = VIEWS[m.view] ?? VIEWS.plan;
	ctx.font = `10px ${c.font}`;
	ctx.fillStyle = c.faint;
	ctx.strokeStyle = c.muted;
	ctx.lineWidth = 1;
	if (Array.isArray(m.axes)) {
		paintAxes(ctx, x + 20, y + 2, m.axes);
	} else if (!m.axes) {
		// Which way is which: an arrow across and an arrow up, each with its letter.
		const ax = x + 3;
		const ay = y + 7;
		ctx.beginPath();
		ctx.moveTo(ax, ay - 14);
		ctx.lineTo(ax, ay);
		ctx.lineTo(ax + 14, ay);
		ctx.moveTo(ax - 2.5, ay - 11);
		ctx.lineTo(ax, ay - 14);
		ctx.lineTo(ax + 2.5, ay - 11);
		ctx.moveTo(ax + 11, ay - 2.5);
		ctx.lineTo(ax + 14, ay);
		ctx.lineTo(ax + 11, ay + 2.5);
		ctx.stroke();
		ctx.textAlign = 'left';
		ctx.textBaseline = 'middle';
		ctx.fillText(AXIS_NAMES[v.up][0].toUpperCase(), ax + 4, ay - 11);
		ctx.fillText(AXIS_NAMES[v.across][0].toUpperCase(), ax + 16, ay - 1);
	}

	const from = x + (bar.lead ?? BAR_LEAD);
	const to = from + bar.metres * m.port.s;
	ctx.strokeStyle = c.text;
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.moveTo(from, y - 3);
	ctx.lineTo(from, y + 3);
	ctx.moveTo(from, y);
	ctx.lineTo(to, y);
	ctx.moveTo(to, y - 3);
	ctx.lineTo(to, y + 3);
	ctx.stroke();
	ctx.font = `11px ${c.font}`;
	ctx.fillStyle = c.muted;
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	ctx.fillText(bar.text, to + 6, y);
}

/**
 * Which way is which on a picture seen from anywhere: east, north and up as
 * three arrows from one point, each as long as it lies across the picture --
 * one that points at the viewer is a dot -- the farthest drawn first.
 *
 * @param {number[][]} axes  `axesOf` in ../domain/scenecamera.js
 */
function paintAxes(ctx, x, y, axes) {
	const reach = 13;
	const order = [0, 1, 2].sort((a, b) => axes[a][2] - axes[b][2]);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	for (const k of order) {
		const [across, up] = axes[k];
		const len = Math.hypot(across, up);
		const tx = x + across * reach;
		const ty = y - up * reach;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(tx, ty);
		if (len > 0.25) {
			// The head: two short strokes back from the tip.
			const ux = across / len;
			const uy = -up / len;
			ctx.moveTo(tx - 3.5 * ux + 2.2 * uy, ty - 3.5 * uy - 2.2 * ux);
			ctx.lineTo(tx, ty);
			ctx.lineTo(tx - 3.5 * ux - 2.2 * uy, ty - 3.5 * uy + 2.2 * ux);
		}
		ctx.stroke();
		if (len > 0.25) ctx.fillText('ENU'[k], x + (across / len) * (reach * len + 7), y - (up / len) * (reach * len + 7));
	}
}

/** The key: what the colours are of, the least, the ramp in flat steps, and the most. */
function paintKey(ctx, x, y, key, m) {
	const c = m.colours;
	ctx.font = `11px ${c.font}`;
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	let at = x;
	if (key.title) {
		ctx.fillStyle = c.faint;
		ctx.fillText(key.title, at, y);
		at += ctx.measureText(key.title).width + 8;
	}
	ctx.fillStyle = c.text;
	ctx.fillText(key.low, at, y);
	at += ctx.measureText(key.low).width + 6;
	const step = key.ramp / KEY_STEPS;
	const tints = key.tints ?? c.ramp;
	for (let i = 0; i < KEY_STEPS; i++) {
		ctx.fillStyle = tintAt(tints, i / (KEY_STEPS - 1)).fill;
		ctx.beginPath();
		ctx.moveTo(at + i * step, y - 5);
		// A hair over the next, so that no ground shows between two steps.
		ctx.lineTo(at + (i + 1) * step + (i < KEY_STEPS - 1 ? 0.5 : 0), y - 5);
		ctx.lineTo(at + (i + 1) * step + (i < KEY_STEPS - 1 ? 0.5 : 0), y + 5);
		ctx.lineTo(at + i * step, y + 5);
		ctx.closePath();
		ctx.fill();
	}
	ctx.strokeStyle = c.line;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(at, y - 5);
	ctx.lineTo(at + key.ramp, y - 5);
	ctx.lineTo(at + key.ramp, y + 5);
	ctx.lineTo(at, y + 5);
	ctx.closePath();
	ctx.stroke();
	at += key.ramp + 6;
	ctx.fillStyle = c.text;
	ctx.fillText(key.top, at, y);
}
