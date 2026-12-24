/**
 * A chain by place, painted: the curve of what each place along it holds, and
 * the map of a far-field path, along it one way and into the rock the other.
 *
 * Two pictures of one reading (../domain/profiles.js), painted through a
 * canvas's calls and through no others than a picture saved as lines can take
 * (./svgcanvas.js): a picture on the screen and the file saved of it are the
 * same routine run twice. Nothing here knows a run or a page; ./profileview.js
 * hands it what to paint.
 *
 * **The curve** has a mark for every place and a line through them: a place
 * is a compartment or a cell, and holds one amount, so the line is there to
 * carry the eye from one to the next and the marks are the numbers. The curve
 * at the time on show is drawn over the curves at the times the part names
 * besides, each in a colour of its own.
 *
 * **The map** is a cell a rectangle: as wide as its place along the path and
 * as tall as its layer is deep, in the one hue a run is shown in everywhere
 * (./holdings.js). The fracture is a band of its own over the rock, at no
 * scale: half an aperture against metres of rock is nothing to draw.
 */

import { tokensOf } from './canvasparts.js';
import {
	rampOf, positionOn, tintAt, amountText, scaleTokens, SCALE_STOPS, RAMP_STOPS,
} from './holdings.js';
import {
	SERIES_COLORS, logTicks, linTicks, tickTexts, lineLook, legendBand, paintLegendBand,
} from './chart.js';
import { lengthText } from './scenepaint.js';

/** The room round a picture. */
const PAD = 10;
/** The height of the line a saved picture says what it is of in. */
const HEAD = 20;
/** How tall the fracture's band is on a map, and the room between it and the rock. */
const FRACTURE = 14;
const GAP = 4;
/** How many flat steps a key's ramp is painted in. */
const KEY_STEPS = 40;
/** Places up to this many each get a mark on a curve. */
const MARKS_UP_TO = 80;
/** The least room, up the value axis, a lettered tick is given. */
const TICK_ROOM = 16;

const FONT_STACK = 'ui-sans-serif, -apple-system, "Segoe UI", system-ui, sans-serif';

/**
 * The colours a profile is painted in, as the element it is in has them: the
 * page's tokens, or the theme's of an app that wears one.
 */
export function profileColours(node, scale = 'blue') {
	const v = tokensOf(node);
	return {
		surface: v('--surface-1', '#fcfcfb'),
		text: v('--text-primary', '#0b0b0b'),
		muted: v('--text-secondary', '#52514e'),
		faint: v('--text-muted', '#8a8880'),
		grid: v('--grid', 'rgba(0,0,0,0.07)'),
		axis: v('--axis', 'rgba(0,0,0,0.25)'),
		select: v('--select', '#2a78d6'),
		series: Array.from({ length: SERIES_COLORS }, (_, i) => v(`--series-${i + 1}`, '#2a78d6')),
		// What is held, in the part's colour scale (`SCENE_COLOUR_SCALES` in ../domain/apps.js).
		ramp: rampOf(scaleTokens(scale).map((t) => v(t, '')), SCALE_STOPS[scale] ?? RAMP_STOPS),
		font: v('--chart-font', '') || FONT_STACK,
	};
}

/** A rectangle as a path: the one way both a canvas and a picture of lines take one. */
function box(ctx, x, y, w, h) {
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.lineTo(x + w, y);
	ctx.lineTo(x + w, y + h);
	ctx.lineTo(x, y + h);
	ctx.closePath();
}

function line(ctx, x0, y0, x1, y1) {
	ctx.beginPath();
	ctx.moveTo(x0, y0);
	ctx.lineTo(x1, y1);
	ctx.stroke();
}

/** A name cut to a width, with an ellipsis where it is cut. */
function fitted(ctx, text, width) {
	if (ctx.measureText(text).width <= width) return text;
	let s = String(text);
	while (s.length > 1 && ctx.measureText(`${s}…`).width > width) s = s.slice(0, -1);
	return `${s}…`;
}

/**
 * The axis along the chain, under a plot: the places by name where every
 * name has room, and otherwise by number or by distance, with what the axis
 * is of under it.
 *
 * @returns {(value: number) => number} where a place along the chain is across the plot
 */
function paintAlong(ctx, plot, m) {
	const c = m.colours;
	const { x, edges } = m.places;
	const n = x.length;
	const lo = edges[0];
	const hi = edges[n];
	const X = (v) => plot.x + ((v - lo) / (hi - lo || 1)) * plot.w;
	ctx.font = `11px ${c.font}`;
	ctx.fillStyle = c.muted;
	ctx.strokeStyle = c.axis;
	ctx.lineWidth = 1;
	ctx.setLineDash([]);
	ctx.textBaseline = 'top';
	ctx.textAlign = 'center';
	const base = plot.y + plot.h;
	line(ctx, plot.x, base + 0.5, plot.x + plot.w, base + 0.5);
	const slot = plot.w / Math.max(1, n);
	const named = m.names?.length === n && !m.places.measured
		&& m.names.every((name) => ctx.measureText(name).width <= slot - 6);
	if (named) {
		m.names.forEach((name, i) => ctx.fillText(name, X(x[i]), base + 4));
	} else {
		const ticks = m.places.measured
			? linTicks(lo, hi, Math.max(2, Math.floor(plot.w / 70)))
			: linTicks(1, n, Math.max(2, Math.min(n, Math.floor(plot.w / 40)))).filter((v) => Number.isInteger(v) && v >= 1 && v <= n);
		const texts = tickTexts(ticks, false);
		ticks.forEach((v, k) => {
			const at = X(m.places.measured ? v : x[v - 1]);
			line(ctx, at + 0.5, base, at + 0.5, base + 3);
			ctx.fillText(texts[k], at, base + 4);
		});
	}
	ctx.font = `600 11px ${c.font}`;
	ctx.fillText(m.xTitle, plot.x + plot.w / 2, base + 18);
	return X;
}

/** The point the release is measured at, where a path has cells past it: a rule down the plot, and what it is. */
function paintRelease(ctx, plot, X, m) {
	if (m.places.release == null) return;
	const c = m.colours;
	const at = Math.round(X(m.places.release)) + 0.5;
	ctx.save();
	ctx.strokeStyle = c.muted;
	ctx.lineWidth = 1;
	ctx.setLineDash([3, 3]);
	line(ctx, at, plot.y - 2, at, plot.y + plot.h);
	ctx.setLineDash([]);
	ctx.font = `11px ${c.font}`;
	ctx.fillStyle = c.muted;
	ctx.textBaseline = 'bottom';
	const words = 'release point';
	const wide = ctx.measureText(words).width;
	// On the path's side of the rule, where there is the room.
	ctx.textAlign = at - plot.x > wide + 8 ? 'right' : 'left';
	ctx.fillText(words, ctx.textAlign === 'right' ? at - 4 : at + 4, plot.y - 3);
	ctx.restore();
}

/**
 * The ticks of a logarithmic axis that there is room to letter: all of them
 * where they fit, and otherwise the whole decades, every one or every few,
 * counted from the top so that the most there is keeps its number.
 */
function roomy(ticks, most) {
	if (ticks.length <= most) return ticks;
	const whole = ticks.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9);
	const from = whole.length ? whole : ticks;
	const step = Math.ceil(from.length / Math.max(1, most));
	return from.filter((_, i) => (from.length - 1 - i) % step === 0);
}

/** What a saved picture is of, in a line over it. */
function paintCaption(ctx, w, m) {
	if (!m.caption) return 0;
	const c = m.colours;
	ctx.font = `600 12px ${c.font}`;
	ctx.fillStyle = c.text;
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	ctx.fillText(fitted(ctx, m.caption, w - 2 * PAD), PAD, HEAD / 2 + 2);
	return HEAD;
}

/**
 * Paints the curve of a chain: what each place holds, against the place.
 *
 * @param {object} ctx  a canvas's 2D context, or an `SvgCanvas`
 * @param {number} w
 * @param {number} h
 * @param {object} m
 * @param {object} m.colours  `profileColours`
 * @param {object} m.places  `placesAlong`
 * @param {string[]|null} m.names  the places' names, to letter the axis with where they fit
 * @param {string} m.xTitle  what the axis along the chain is of
 * @param {string} m.yTitle  what the values are in
 * @param {object} m.scale  `scaleFor`, over the whole run
 * @param {Array<{label: string, values: ArrayLike<number>, now?: boolean}>} m.curves
 *   a value a place each; the curve at the time on show is `now`
 * @param {number|null} [m.hover]  the place under the pointer
 * @param {string} [m.caption]  a line over the picture: what it is of
 * @returns {{plot: object, placeAt: (x: number, y: number) => number|null}}
 */
export function paintCurve(ctx, w, h, m) {
	const c = m.colours;
	const { scale } = m;
	ctx.save();
	const head = paintCaption(ctx, w, m);
	const entries = m.curves.map((curve, k) => ({ label: curve.label, series: { slot: k }, si: k }));
	const band = m.curves.length > 1 ? legendBand(entries.length, w) : { rows: 0, height: 0 };

	// The value axis: from nothing, or from the scale's floor, to the most
	// the run comes to, with a little air over it.
	const log = scale.log && !scale.empty;
	const top = scale.empty ? 1 : scale.top;
	const lo = log ? scale.floor : 0;
	const hi = log ? top * 2 : top * 1.06;
	ctx.font = `11px ${c.font}`;
	const tall = Math.max(20, h - head - PAD - 10 - 36 - band.height);
	const ticks = log
		? roomy(logTicks(lo, hi), Math.max(2, Math.floor(tall / TICK_ROOM)))
		: linTicks(lo, hi, Math.max(2, Math.floor(tall / 32)));
	const lettered = tickTexts(ticks, log);
	const left = PAD + 14 + Math.max(24, ...lettered.map((s) => ctx.measureText(s).width)) + 6;
	const plot = {
		x: left,
		y: head + PAD + 10,
		w: Math.max(20, w - left - PAD - 4),
		h: tall,
	};
	const base = plot.y + plot.h;
	// How far up the plot a value is: under nothing where a logarithmic
	// scale has no place for it, which is under the plot's foot.
	const F = (v) => {
		if (v == null || Number.isNaN(v)) return null;
		if (!log) return Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1)));
		return v > 0 ? Math.min(1, Math.log(v / lo) / Math.log(hi / lo)) : -Infinity;
	};
	const Yf = (f) => base - f * plot.h;
	/** Where a value is up the plot, or null for one the plot has no place for. */
	const Y = (v) => {
		const f = F(v);
		return f == null || f < 0 ? null : Yf(f);
	};

	// The grid and the value axis.
	ctx.lineWidth = 1;
	ctx.setLineDash([]);
	ctx.textAlign = 'right';
	ctx.textBaseline = 'middle';
	ticks.forEach((v, i) => {
		const y = Math.round(Yf(F(v))) + 0.5;
		ctx.strokeStyle = c.grid;
		line(ctx, plot.x, y, plot.x + plot.w, y);
		ctx.fillStyle = c.muted;
		ctx.fillText(lettered[i], plot.x - 6, y);
	});
	ctx.strokeStyle = c.axis;
	line(ctx, plot.x + 0.5, plot.y, plot.x + 0.5, plot.y + plot.h);
	if (m.yTitle) {
		ctx.save();
		ctx.translate(PAD + 5, plot.y + plot.h / 2);
		ctx.rotate(-Math.PI / 2);
		ctx.font = `600 11px ${c.font}`;
		ctx.fillStyle = c.muted;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(m.yTitle, 0, 0);
		ctx.restore();
	}
	const X = paintAlong(ctx, plot, m);
	paintRelease(ctx, plot, X, m);

	// The curves: the times named first, the time on show over them.
	const { x } = m.places;
	const order = m.curves.map((curve, k) => ({ curve, k })).sort((a, b) => (a.curve.now ? 1 : 0) - (b.curve.now ? 1 : 0));
	for (const { curve, k } of order) {
		const look = lineLook({ slot: k }, k, c);
		ctx.strokeStyle = look.stroke;
		ctx.fillStyle = look.stroke;
		ctx.lineWidth = curve.now ? 2 : 1.5;
		ctx.lineJoin = 'round';
		ctx.lineCap = look.dash.length ? 'butt' : 'round';
		ctx.setLineDash(look.dash);
		// A line that goes under the foot of a logarithmic plot is drawn to
		// where it crosses the foot and taken up again where it comes back:
		// along the foot it would say the least the scale shows.
		ctx.beginPath();
		let prev = null;
		for (let i = 0; i < x.length; i++) {
			const f = F(curve.values[i]);
			if (f == null) { prev = null; continue; }
			const px = X(x[i]);
			const on = f >= 0;
			if (!prev) {
				if (on) ctx.moveTo(px, Yf(f));
			} else if (prev.on && on) {
				ctx.lineTo(px, Yf(f));
			} else if (prev.on) {
				if (Number.isFinite(f)) ctx.lineTo(prev.px + (prev.f / (prev.f - f)) * (px - prev.px), base);
			} else if (on) {
				if (Number.isFinite(prev.f)) {
					ctx.moveTo(prev.px + (-prev.f / (f - prev.f)) * (px - prev.px), base);
					ctx.lineTo(px, Yf(f));
				} else ctx.moveTo(px, Yf(f));
			}
			prev = { px, f, on };
		}
		ctx.stroke();
		ctx.setLineDash([]);
		if (x.length > MARKS_UP_TO) continue;
		const r = curve.now ? 3 : 2;
		for (let i = 0; i < x.length; i++) {
			const y = Y(curve.values[i]);
			if (y == null) continue;
			ctx.beginPath();
			ctx.arc(X(x[i]), y, r, 0, 2 * Math.PI);
			ctx.fill();
		}
	}

	// The place under the pointer: a rule down the plot, and the mark ringed.
	if (m.hover != null && m.hover >= 0 && m.hover < x.length) {
		const at = Math.round(X(x[m.hover])) + 0.5;
		ctx.strokeStyle = c.faint;
		ctx.lineWidth = 1;
		line(ctx, at, plot.y, at, plot.y + plot.h);
		const now = m.curves.find((curve) => curve.now) ?? m.curves[0];
		const y = now ? Y(now.values[m.hover]) : null;
		if (y != null) {
			ctx.strokeStyle = c.text;
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(X(x[m.hover]), y, 5, 0, 2 * Math.PI);
			ctx.stroke();
		}
	}
	if (band.rows) paintLegendBand(ctx, entries, w, h - band.height, c, band);
	ctx.restore();

	const edges = m.places.edges;
	return {
		plot,
		placeAt: (px, py) => {
			if (px < plot.x || px > plot.x + plot.w || py < plot.y - 4 || py > plot.y + plot.h + 4) return null;
			for (let i = 0; i < x.length; i++) if (px <= X(edges[i + 1])) return i;
			return x.length - 1;
		},
	};
}

/** A depth as an axis says it: a length, or a layer by its number. */
function depthText(tick) {
	return tick.depth != null ? lengthText(tick.depth) : `layer ${tick.layer}`;
}

/**
 * The key to a map's colours, at the foot of the picture on the right: what
 * the colours are of, and the least and the most with the ramp between them.
 */
function paintKey(ctx, w, y, m) {
	const c = m.colours;
	const { scale } = m;
	if (scale.empty) return;
	ctx.font = `11px ${c.font}`;
	ctx.textBaseline = 'middle';
	const low = scale.log ? `≤ ${amountText(scale.floor)}` : '0';
	const top = amountText(scale.top);
	const words = (m.keyTitle ? ctx.measureText(m.keyTitle).width + 8 : 0)
		+ ctx.measureText(low).width + ctx.measureText(top).width + 12;
	const ramp = Math.max(40, Math.min(120, w - 2 * PAD - words));
	let x = Math.max(PAD, w - PAD - words - ramp);
	ctx.fillStyle = c.muted;
	ctx.textAlign = 'left';
	if (m.keyTitle) {
		ctx.fillText(m.keyTitle, x, y);
		x += ctx.measureText(m.keyTitle).width + 8;
	}
	ctx.fillText(low, x, y);
	x += ctx.measureText(low).width + 6;
	const step = ramp / KEY_STEPS;
	for (let i = 0; i < KEY_STEPS; i++) {
		ctx.fillStyle = tintAt(c.ramp, i / (KEY_STEPS - 1)).fill;
		// A hair over the next, so that no ground shows between the steps.
		box(ctx, x + i * step, y - 5, step + (i < KEY_STEPS - 1 ? 0.6 : 0), 10);
		ctx.fill();
	}
	ctx.strokeStyle = c.axis;
	ctx.lineWidth = 1;
	box(ctx, x + 0.5, y - 5.5, ramp, 11);
	ctx.stroke();
	x += ramp + 6;
	ctx.fillStyle = c.muted;
	ctx.fillText(top, x, y);
}

/**
 * Paints the map of a far-field path: a cell a rectangle, along the path one
 * way and into the rock the other, coloured by what it shows.
 *
 * @param {object} ctx  a canvas's 2D context, or an `SvgCanvas`
 * @param {number} w
 * @param {number} h
 * @param {object} m
 * @param {object} m.colours  `profileColours`
 * @param {object} m.places  `placesAlong`
 * @param {string} m.xTitle
 * @param {object} m.rows  `depthRows`
 * @param {number} m.layers  how many matrix layers there are
 * @param {ArrayLike<number>} m.cells  a value a cell at the time on show: for
 *   each place its fracture cell, then its layers from the fracture inwards
 * @param {object} m.scale  `scaleFor`, over the whole run
 * @param {string} m.keyTitle  what the colours are of
 * @param {{place: number, row: number}|null} [m.hover]  the cell under the pointer
 * @param {string} [m.caption]
 * @returns {{plot: object, cellAt: (x: number, y: number) => {place: number, row: number}|null}}
 */
export function paintMap(ctx, w, h, m) {
	const c = m.colours;
	const { rows, layers, scale } = m;
	ctx.save();
	const head = paintCaption(ctx, w, m);
	ctx.font = `11px ${c.font}`;
	const lettered = rows.ticks.map(depthText);
	const left = PAD + 14 + Math.max(ctx.measureText('Fracture').width, ...lettered.map((s) => ctx.measureText(s).width)) + 6;
	const plot = {
		x: left,
		y: head + PAD + 10,
		w: Math.max(20, w - left - PAD - 4),
		h: Math.max(30, h - head - PAD - 10 - 36 - 22),
	};
	const rock = { y: plot.y + FRACTURE + GAP, h: Math.max(10, plot.h - FRACTURE - GAP) };
	const { edges } = m.places;
	const n = edges.length - 1;
	const lo = edges[0];
	const hi = edges[n];
	const Xe = (v) => plot.x + ((v - lo) / (hi - lo || 1)) * plot.w;
	const rowTop = (j) => (j === 0 ? plot.y : rock.y + rows.edges[j - 1] * rock.h);
	const rowBottom = (j) => (j === 0 ? plot.y + FRACTURE : rock.y + rows.edges[j] * rock.h);

	// The cells. A hair of the ground between them while they are large
	// enough to spare it, so that two of one colour are still two.
	const wide = plot.w / Math.max(1, n);
	const gapX = wide >= 7 ? 1 : 0;
	const perRow = layers + 1;
	for (let i = 0; i < n; i++) {
		const x0 = Xe(edges[i]);
		const x1 = Xe(edges[i + 1]);
		for (let j = 0; j <= layers; j++) {
			const y0 = rowTop(j);
			const y1 = rowBottom(j);
			const gapY = j > 0 && y1 - y0 >= 7 ? 1 : 0;
			const p = positionOn(scale, m.cells[i * perRow + j]);
			ctx.fillStyle = p == null ? c.surface : tintAt(c.ramp, p).fill;
			box(ctx, x0, y0, Math.max(0.5, x1 - x0 - gapX), Math.max(0.5, y1 - y0 - gapY));
			ctx.fill();
		}
	}

	// The depth axis: the fracture named, the rock lettered by depth.
	ctx.fillStyle = c.muted;
	ctx.textAlign = 'right';
	ctx.textBaseline = 'middle';
	ctx.fillText('Fracture', plot.x - 6, plot.y + FRACTURE / 2);
	ctx.strokeStyle = c.axis;
	ctx.lineWidth = 1;
	ctx.setLineDash([]);
	line(ctx, plot.x - 0.5, rock.y, plot.x - 0.5, rock.y + rock.h);
	rows.ticks.forEach((tick, i) => {
		const y = Math.round(rock.y + tick.at * rock.h) + 0.5;
		// One that would stand on the fracture's name is left out.
		if (y < rock.y + 8) return;
		line(ctx, plot.x - 4, y, plot.x - 0.5, y);
		ctx.fillText(lettered[i], plot.x - 6, Math.min(y, rock.y + rock.h - 5));
	});
	ctx.save();
	ctx.translate(PAD + 5, rock.y + rock.h / 2);
	ctx.rotate(-Math.PI / 2);
	ctx.font = `600 11px ${c.font}`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText(rows.total != null ? 'Depth into the rock' : 'Matrix layer', 0, 0);
	ctx.restore();

	const X = paintAlong(ctx, plot, m);
	paintRelease(ctx, plot, X, m);

	if (m.hover && m.hover.place >= 0 && m.hover.place < n && m.hover.row <= layers) {
		const { place, row } = m.hover;
		ctx.strokeStyle = c.text;
		ctx.lineWidth = 1.5;
		box(ctx, Xe(edges[place]) - 0.5, rowTop(row) - 0.5, Xe(edges[place + 1]) - Xe(edges[place]), rowBottom(row) - rowTop(row));
		ctx.stroke();
	}
	paintKey(ctx, w, h - 13, m);
	ctx.restore();

	return {
		plot,
		cellAt: (px, py) => {
			if (px < plot.x || px > plot.x + plot.w || py < plot.y || py > plot.y + plot.h) return null;
			let place = n - 1;
			for (let i = 0; i < n; i++) if (px <= Xe(edges[i + 1])) { place = i; break; }
			if (py <= plot.y + FRACTURE + GAP / 2) return { place, row: 0 };
			let row = layers;
			for (let j = 1; j <= layers; j++) if (py <= rowBottom(j)) { row = j; break; }
			return { place, row };
		},
	};
}
