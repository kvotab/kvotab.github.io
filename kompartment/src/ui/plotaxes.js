/**
 * The axes of a picture that is not over time: a histogram, a scatter.
 *
 * A range along each axis, as many ticks as have room for their numbers, the
 * grid, the titles, and the limits the values are set against. The ticks and
 * the way a number is written are the time chart's (./chart.js), so a value is
 * lettered alike wherever it is shown.
 *
 * What it draws on is a canvas, or the surface a saved picture is written
 * through (./svgcanvas.js), so everything is a path or a text.
 */

import {
	LIMIT_DASH, axisFont, isRound, labelFont, limitValue, linTicks, logTicks, tickTexts, truncate,
} from './chart.js';
import { parseColor } from './linestyles.js';

/** How much of an axis what it is of keeps, when it is run out to a limit. */
const LEAST_KEPT = 0.5;

/**
 * An axis from `lo` to `hi`, straight or logarithmic: `at` is how far along it
 * a value is, 0 to 1, and `from` the way back.
 */
export function axisOver(lo, hi, log = false) {
	const to = log ? Math.log : (v) => v;
	const a = to(lo);
	const span = to(hi) - a;
	return {
		lo, hi, log,
		at: (v) => (to(v) - a) / span,
		from: (f) => (log ? Math.exp(a + f * span) : a + f * span),
	};
}

/** The range of some columns, of the values an axis can show; null where it can show none. */
export function rangeOf(columns, log = false) {
	let lo = Infinity;
	let hi = -Infinity;
	for (const c of columns) {
		for (let i = 0; i < c.length; i++) {
			const v = c[i];
			if (!Number.isFinite(v) || (log && v <= 0)) continue;
			if (v < lo) lo = v;
			if (v > hi) hi = v;
		}
	}
	return hi >= lo ? spread(lo, hi, log) : null;
}

/** A range that is one: where there is a single value, some room on both sides of it. */
function spread(lo, hi, log) {
	if (hi > lo) return { lo, hi };
	const by = Math.abs(lo || 1) / 2;
	return log ? { lo: lo / 2, hi: hi * 2 } : { lo: lo - by, hi: hi + by };
}

/** The range with a share of it more at each end; not past zero for what never goes there. */
export function roomy({ lo, hi }, log = false, by = 0.04) {
	if (log) {
		const f = (hi / lo) ** by;
		return { lo: lo / f, hi: hi * f };
	}
	const more = (hi - lo) * by;
	return { lo: lo >= 0 ? Math.max(0, lo - more) : lo - more, hi: hi <= 0 ? Math.min(0, hi + more) : hi + more };
}

/**
 * The range run out to the limits on what it is of, the nearest first, while
 * that keeps half of the axis: one further off is named at the edge instead.
 */
export function reaching({ lo, hi }, log, limits) {
	const to = log ? Math.log : (v) => v;
	const own = to(hi) - to(lo);
	const past = (v) => (v > hi ? to(v) - to(hi) : to(lo) - to(v));
	let out = { lo, hi };
	for (const v of limits.filter((x) => (x > hi || x < lo) && (!log || x > 0)).sort((a, b) => past(a) - past(b))) {
		const next = { lo: Math.min(out.lo, v), hi: Math.max(out.hi, v) };
		if (own / (to(next.hi) - to(next.lo)) < LEAST_KEPT) break;
		out = next;
	}
	// The line of a limit is not to lie on the frame.
	const by = roomy(out, log, 0.03);
	return { lo: out.lo < lo ? by.lo : lo, hi: out.hi > hi ? by.hi : hi };
}

/** The first digit of a tick of a logarithmic axis: 2 in `2e-6`. */
const digitOf = (v) => Math.round(v / 10 ** Math.floor(Math.log10(v) + 1e-9));

/** Sets of ticks for an axis, from the closest to the most sparse. */
function tickSets({ lo, hi, log }, whole) {
	const sets = [];
	const all = log ? logTicks(lo, hi) : [];
	if (log && all.every(isRound)) {
		sets.push(all, all.filter((v) => [1, 2, 5].includes(digitOf(v))), all.filter((v) => [1, 3].includes(digitOf(v))));
		const [from, to] = [Math.ceil(Math.log10(lo) - 1e-9), Math.floor(Math.log10(hi) + 1e-9)];
		for (const step of [1, 2, 3, 5, 10, 20, 50, 100]) {
			const decades = [];
			for (let e = Math.ceil(from / step) * step; e <= to; e += step) decades.push(10 ** e);
			sets.push(decades);
		}
		// Less than two decades and little room: some of what there is.
		for (const every of [2, 3, 4]) sets.push(all.filter((_, i) => i % every === 0));
	}
	// Under a logarithmic axis too, where it is a small part of a decade.
	if (!sets.length) {
		for (const n of [8, 6, 5, 4, 3, 2, 1]) sets.push(linTicks(lo, hi, n).filter((v) => !whole || Number.isInteger(v)));
	}
	return sets.filter((ticks) => ticks.length > 1);
}

/**
 * As many ticks as have room for their numbers, on an axis `px` long.
 *
 * @param {(text: string) => number} needs  what a number takes of that length
 * @param {{whole?: boolean}} [opts]  `whole` for an axis of a count
 * @returns {{ticks: number[], texts: string[]}}
 */
export function ticksAlong(axis, px, needs, { whole = false } = {}) {
	for (const ticks of tickSets(axis, whole)) {
		const texts = tickTexts(ticks, axis.log);
		let clear = -Infinity;
		if (ticks.every((v, i) => {
			const half = needs(texts[i]) / 2;
			const at = axis.at(v) * px;
			const fits = at - half >= clear;
			clear = at + half;
			return fits;
		})) return { ticks, texts };
	}
	return { ticks: [], texts: [] };
}

/** The room on the right, for half of the last number under the axis. */
const RIGHT = 14;

/**
 * Where the plot lies in a picture `w` by `h`, once the numbers and the titles
 * have what they need, with the ticks of both axes and the way from a value to
 * a place: `px` and `py`.
 *
 * @param {object} opts
 * @param {object} opts.x  from `axisOver`
 * @param {object} opts.y
 * @param {string} [opts.xTitle]
 * @param {string} [opts.yTitle]
 * @param {number} [opts.top]    what is left over the plot
 * @param {boolean} [opts.whole] the vertical axis counts something
 */
export function layOut(ctx, c, w, h, { x, y, xTitle = '', yTitle = '', top = 10, whole = false }) {
	ctx.font = axisFont(c);
	const wide = (s) => ctx.measureText(s).width;
	const plot = { x: 0, y: top, w: 0, h: Math.max(10, h - top - (xTitle ? 37 : 21)) };
	const up = ticksAlong(y, plot.h, () => 15, { whole });
	plot.x = Math.ceil(Math.max(12, ...up.texts.map(wide))) + (yTitle ? 27 : 11);
	plot.w = Math.max(10, w - plot.x - RIGHT);
	const across = ticksAlong(x, plot.w, (s) => wide(s) + 10);
	return {
		...plot, w0: w, h0: h, axes: { x, y }, across, up, xTitle, yTitle,
		px: (v) => plot.x + x.at(v) * plot.w,
		py: (v) => plot.y + (1 - y.at(v)) * plot.h,
	};
}

/** The grid, the two axes with their numbers, and what they are of. */
export function drawAxes(ctx, c, plot) {
	const { x, y, w, h, w0, h0, across, up, px, py, xTitle, yTitle } = plot;
	ctx.save();
	ctx.setLineDash([]);
	ctx.lineWidth = 1;
	ctx.strokeStyle = c.grid;
	ctx.beginPath();
	for (const v of across.ticks) {
		const at = Math.round(px(v)) + 0.5;
		ctx.moveTo(at, y);
		ctx.lineTo(at, y + h);
	}
	for (const v of up.ticks) {
		const at = Math.round(py(v)) + 0.5;
		ctx.moveTo(x, at);
		ctx.lineTo(x + w, at);
	}
	ctx.stroke();
	ctx.strokeStyle = c.axis;
	ctx.beginPath();
	ctx.moveTo(x + 0.5, y);
	ctx.lineTo(x + 0.5, y + h + 0.5);
	ctx.lineTo(x + w, y + h + 0.5);
	ctx.stroke();

	ctx.font = axisFont(c);
	ctx.fillStyle = c.muted;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'top';
	across.ticks.forEach((v, i) => {
		// The last number is kept in the picture.
		const half = ctx.measureText(across.texts[i]).width / 2;
		ctx.fillText(across.texts[i], Math.min(px(v), w0 - half - 1), y + h + 6);
	});
	ctx.textAlign = 'right';
	ctx.textBaseline = 'middle';
	up.ticks.forEach((v, i) => { ctx.fillText(up.texts[i], x - 7, py(v)); });

	ctx.fillStyle = c.faint;
	ctx.textAlign = 'center';
	if (xTitle) {
		ctx.textBaseline = 'bottom';
		ctx.fillText(truncate(ctx, xTitle, w), x + w / 2, h0 - 1);
	}
	if (yTitle) {
		ctx.save();
		ctx.translate(1, y + h / 2);
		ctx.rotate(-Math.PI / 2);
		ctx.textBaseline = 'top';
		ctx.fillText(truncate(ctx, yTitle, h + 20), 0, 0);
		ctx.restore();
	}
	ctx.restore();
}

/** A colour part of the way to the ink's: for a line worked out from the points it runs through. */
export function inkier(colour, c, by = 0.45) {
	const [a, b] = [parseColor(colour), parseColor(c.text)];
	return a && b ? `rgb(${[0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * by)).join(',')})` : colour;
}

/** A filled rectangle as a path: the surface of a saved picture has no `fillRect`. */
export function fillBox(ctx, x, y, w, h) {
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.lineTo(x + w, y);
	ctx.lineTo(x + w, y + h);
	ctx.lineTo(x, y + h);
	ctx.closePath();
	ctx.fill();
}

/** The limits some series have on them, each once. */
export function limitsOf(items) {
	const out = new Map();
	for (const it of items) for (const l of it.limits ?? []) out.set(`${l.name}\u0000${l.value}`, { name: l.name, value: l.value });
	return [...out.values()];
}

/**
 * The limits on what an axis is of, in ink: a line across the plot with the
 * limit's name and value beside it, and for one past the end of the axis an
 * arrow at that end.
 *
 * @param {Array<{name: string, value: number}>} limits
 * @param {'x'|'y'} [of]  the axis they are on
 */
export function drawLimits(ctx, c, plot, limits, of = 'x') {
	const axis = plot.axes[of];
	const past = (v) => (v > axis.hi ? 1 : v < axis.lo || (axis.log && !(v > 0)) ? -1 : 0);
	ctx.save();
	ctx.strokeStyle = c.text;
	ctx.lineWidth = 1.25;
	ctx.lineCap = 'butt';
	ctx.setLineDash(LIMIT_DASH);
	ctx.beginPath();
	for (const { value } of limits) {
		if (past(value)) continue;
		if (of === 'x') {
			const at = Math.round(plot.px(value)) + 0.5;
			ctx.moveTo(at, plot.y);
			ctx.lineTo(at, plot.y + plot.h);
		} else {
			const at = Math.round(plot.py(value)) + 0.5;
			ctx.moveTo(plot.x, at);
			ctx.lineTo(plot.x + plot.w, at);
		}
	}
	ctx.stroke();
	ctx.setLineDash([]);
	ctx.font = labelFont(c);
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	const taken = [];
	const free = (x, y, w) => y > plot.y + 5 && y < plot.y + plot.h - 5
		&& !taken.some((b) => Math.abs(b.y - y) < 14 && x < b.x + b.w + 8 && b.x < x + w + 8);
	for (const { name, value } of [...limits].sort((a, b) => b.value - a.value)) {
		const end = past(value);
		const words = `${truncate(ctx, name, plot.w * 0.5)}  ${limitValue(value)}`;
		const text = !end ? words : of === 'y' ? `${end > 0 ? '↑' : '↓'} ${words}` : end > 0 ? `${words} →` : `← ${words}`;
		const w = ctx.measureText(text).width;
		const left = plot.x + 6;
		const right = plot.x + plot.w - w - 4;
		const places = [];
		if (of === 'x') {
			const at = plot.px(value);
			const xs = end > 0 ? [right] : end < 0 ? [left] : [at + 6, at - 6 - w].filter((x) => x >= left && x <= right);
			// From the top down, clear of the names already there.
			for (let y = plot.y + 9; y < plot.y + plot.h; y += 14) for (const x of xs.length ? xs : [Math.max(left, Math.min(right, at - w / 2))]) places.push([x, y]);
		} else {
			const at = plot.py(value);
			const ys = end > 0 ? [plot.y + 8] : end < 0 ? [plot.y + plot.h - 9] : [at - 8, at + 9];
			for (const x of [right, left, (left + right) / 2]) for (const y of ys) places.push([x, y]);
		}
		const place = places.find(([x, y]) => free(x, y, w));
		// No room: the words under the picture have its name.
		if (!place) continue;
		const [x, y] = place;
		taken.push({ x, y, w });
		ctx.globalAlpha = 0.8;
		ctx.fillStyle = c.surface;
		fillBox(ctx, x - 3, y - 7, w + 6, 14);
		ctx.globalAlpha = 1;
		ctx.fillStyle = c.text;
		ctx.fillText(text, x, y);
	}
	ctx.restore();
}
