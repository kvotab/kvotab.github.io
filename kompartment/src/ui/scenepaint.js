/**
 * A scene, painted: a picture of one on anything shaped like a canvas's 2D
 * context.
 *
 * The same routine paints the screen and, through `SvgCanvas`, the vector
 * picture a report takes (./svgcanvas.js): a second routine for SVG would be
 * a second picture, and the two would disagree about a label within a month.
 * So nothing here uses more of a canvas than `SvgCanvas` has -- no gradient,
 * no clip, no transparency of its own -- and a colour key is a row of flat
 * steps rather than a gradient.
 *
 * What is painted is decided elsewhere. ../domain/scenegeom.js says what a
 * view shows of each shape, in metres; the view that owns the picture
 * (./sceneview.js) says how each shape is drawn *now* -- its fill and its
 * words, at the time and for the nuclide on show -- and where the picture
 * sits in its box. This file turns those into strokes.
 */

import { VIEWS, pointInRings, labelSpot } from '../domain/scenegeom.js';
import { SCENE_COLOURS } from '../domain/scenes.js';
import { tintAt, rampOf, amountText } from './holdings.js';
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

/** How many flat steps a key's ramp is painted in. */
const KEY_STEPS = 40;

/**
 * The colours a picture is painted in, as the element it is in has them: the
 * page's tokens, or the theme's of an app that wears one.
 */
export function sceneColours(node) {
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
		ramp: rampOf([1, 2, 3, 4, 5].map((i) => v(`--held-${i}`, ''))),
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
	for (let i = items.length - 1; i >= 0; i--) {
		const { box, rings } = items[i];
		if (X < box[0] || X > box[2] || Y < box[1] || Y > box[3]) continue;
		if (pointInRings([X, Y], rings)) return items[i];
	}
	return null;
}

/**
 * Where each shape's words go, worked out once for a picture and kept while
 * its geometry and its place stand: a step of the time changes a number, not
 * where it is written.
 *
 * A label goes where its shape is seen, and only where it fits: at the
 * middle of the shape where that is not under another, and otherwise at the
 * nearest place within it that is clear -- which is where the name of a
 * barrier goes, in the band of it that shows round what is inside.
 *
 * @param {object} ctx  to measure text with
 * @param {object[]} items
 * @param {object} port  a `viewport`
 * @param {(shape: object) => {name: string, valued: boolean}} wordsOf
 * @returns {Map<string, {x: number, y: number, lines: number}>} by shape id,
 *   in pixels; `lines` 2 where there is room for a value under the name
 */
export function placeLabels(ctx, items, port, wordsOf, font) {
	const out = new Map();
	const size = (it) => (it.box[2] - it.box[0]) * (it.box[3] - it.box[1]);
	const order = items.map((it, i) => i).sort((a, b) => size(items[b]) - size(items[a])).slice(0, MAX_LABELS);
	ctx.save();
	ctx.font = `600 11px ${font}`;
	for (const i of order) {
		const it = items[i];
		const { name, valued } = wordsOf(it.shape);
		if (!name && !valued) continue;
		const wide = Math.max(name ? ctx.measureText(name).width : 0, valued ? 52 : 0) + 8;
		const boxW = (it.box[2] - it.box[0]) * port.s;
		const boxH = (it.box[3] - it.box[1]) * port.s;
		if (wide > boxW || boxH < 15) continue;
		const lines = name && valued && boxH >= 30 ? 2 : 1;
		const tall = lines * 13 + 2;
		// Whether words centred on a point of the picture are on this shape
		// and under no other: the middle of their box, its four corners and
		// the middle of each side -- the corners alone would let a name sit
		// across the bore of a ring, or across what stands in it.
		const clear = (X, Y) => {
			const dx = wide / 2 / port.s;
			const dy = tall / 2 / port.s;
			return [[0, 0], [-dx, -dy], [dx, -dy], [-dx, dy], [dx, dy], [0, -dy], [0, dy], [-dx, 0], [dx, 0]]
				.every(([a, b]) => shapeAt(items, X + a, Y + b) === it);
		};
		const spot = labelSpot(it.rings);
		let at = spot && clear(spot.x, spot.y) ? [spot.x, spot.y] : null;
		if (!at) {
			// A grid of places over the shape's box, the nearest its middle first.
			const mx = (it.box[0] + it.box[2]) / 2;
			const my = (it.box[1] + it.box[3]) / 2;
			const tries = [];
			for (let a = 1; a < 8; a++) {
				for (let b = 1; b < 8; b++) {
					tries.push([it.box[0] + ((it.box[2] - it.box[0]) * a) / 8, it.box[1] + ((it.box[3] - it.box[1]) * b) / 8]);
				}
			}
			tries.sort((p, q) => Math.hypot(p[0] - mx, p[1] - my) - Math.hypot(q[0] - mx, q[1] - my));
			at = tries.find(([X, Y]) => clear(X, Y)) ?? null;
		}
		if (at) out.set(it.shape.id, { x: port.x(at[0]), y: port.y(at[1]), lines });
	}
	ctx.restore();
	return out;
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

/**
 * What is at the foot of a picture and how tall it is: the scale bar with
 * the directions on the left and the key on the right, on one row where
 * there is room for both and on two where there is not.
 *
 * @returns {{height: number, bar: object|null, key: object|null}}
 */
export function footOf(ctx, w, m) {
	if (!m.bar && !m.key) return { height: 0, bar: null, key: null };
	ctx.save();
	ctx.font = `11px ${m.colours.font}`;
	let bar = null;
	if (m.bar) {
		const metres = niceBelow(90 / m.port.s);
		const text = lengthText(metres);
		bar = { metres, text, width: 34 + metres * m.port.s + 6 + ctx.measureText(text).width };
	}
	let key = null;
	if (m.key && !m.key.scale.empty) {
		const { scale, title } = m.key;
		const low = scale.log ? `≤ ${amountText(scale.floor)}` : '0';
		const top = amountText(scale.top);
		const words = (title ? ctx.measureText(title).width + 8 : 0)
			+ ctx.measureText(low).width + ctx.measureText(top).width + 12;
		const ramp = Math.max(40, Math.min(110, w - 2 * PAD - words));
		key = { low, top, title, ramp, width: words + ramp };
	}
	ctx.restore();
	const both = bar && key;
	const rows = both && bar.width + key.width + 24 > w - 2 * PAD ? 2 : 1;
	return { height: rows * FOOT_ROW + 4, bar, key, rows };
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
 *   `{fill, ink, dim, name, value, dashed}`
 * @param {Map<string, object>|null} [m.places]  where the labels go
 *   (`placeLabels`); none for a picture without them
 * @param {Set<string>} [m.selected]  shapes drawn as chosen
 * @param {boolean} [m.bar]  a scale bar, with the directions
 * @param {string} [m.view]  the view, for the directions
 * @param {{scale: object, title: string}|null} [m.key]  the colour key
 * @param {string} [m.caption]  a line over the picture: what it is of
 * @param {number} [m.grid]  a grid's spacing in metres, for a picture being drawn on
 * @param {object} [m.foot]  `footOf`, where it has been worked out already
 */
export function paintScene(ctx, w, h, m) {
	const c = m.colours;
	const { port } = m;
	ctx.save();
	ctx.lineJoin = 'round';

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
		ctx.fillStyle = look.fill;
		ctx.fill('evenodd');
		ctx.strokeStyle = look.edge ?? c.line;
		ctx.lineWidth = 1;
		ctx.setLineDash(look.dashed ? [4, 3] : []);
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

	if (m.places) {
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		for (const it of m.items) {
			const at = m.places.get(it.shape.id);
			const look = looks.get(it.shape.id);
			if (!at || !look) continue;
			const two = at.lines === 2 && look.name && look.value;
			if (look.name) {
				ctx.font = `600 11px ${c.font}`;
				ctx.fillStyle = look.ink;
				ctx.fillText(look.name, at.x, at.y - (two ? 6.5 : 0));
			}
			if (look.value && (two || !look.name)) {
				ctx.font = `10.5px ${c.font}`;
				ctx.fillStyle = look.dim;
				ctx.fillText(look.value, at.x, at.y + (two ? 6.5 : 0));
			}
		}
	}

	if (m.caption) {
		ctx.font = `11px ${c.font}`;
		ctx.textAlign = 'left';
		ctx.textBaseline = 'top';
		ctx.fillStyle = c.muted;
		ctx.fillText(m.caption, PAD, 8);
	}

	const foot = m.foot ?? footOf(ctx, w, m);
	if (foot.bar) paintBar(ctx, PAD, h - 6 - (foot.rows === 2 ? FOOT_ROW : 0) - FOOT_ROW / 2, foot.bar, m);
	if (foot.key) paintKey(ctx, w - PAD - foot.key.width, h - 6 - FOOT_ROW / 2, foot.key, m);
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

	const from = x + 34;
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
	ctx.fillText(bar.text, to + 6, y);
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
	for (let i = 0; i < KEY_STEPS; i++) {
		ctx.fillStyle = tintAt(c.ramp, i / (KEY_STEPS - 1)).fill;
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
