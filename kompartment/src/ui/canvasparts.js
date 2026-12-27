/**
 * What every small picture on a canvas starts with: the canvas made ready,
 * and the colours it is to be drawn in.
 *
 * The histograms, the scatter, a distribution's density, the sensitivity
 * curves and the fitted distributions are each a few dozen lines of drawing
 * on a canvas of their own. The Chart is not one of them: it keeps its canvas
 * between draws and sizes it only when its box has changed (./chart.js).
 * And where a canvas is drawn in its own pixels on a page shown at another
 * size, and where a pointer is over it in them (`cssZoom`, `pointerIn`).
 */

import { fmtTime } from '../domain/timeseries.js';

/**
 * How many of the window's pixels each of an element's own CSS pixels takes:
 * more than one on a page drawn larger by CSS `zoom` -- the running app at a
 * size over 100% (./apprun.js) -- and one everywhere else.
 *
 * A canvas on such a page is drawn in its own pixels, the ones `clientWidth`
 * counts, while where a pointer is and `getBoundingClientRect` are in the
 * window's. So a place read off a pointer is divided by this, and a canvas
 * holds this many times as many dots, or it is drawn blurred.
 */
export function cssZoom(node) {
	const z = node?.currentCSSZoom;
	return Number.isFinite(z) && z > 0 ? z : 1;
}

/**
 * Where a pointer is over `node`, in the element's own pixels: see `cssZoom`.
 *
 * @returns {{x: number, y: number, z: number}}  `z` the zoom it is drawn at
 */
export function pointerIn(node, ev) {
	const box = node.getBoundingClientRect();
	const z = cssZoom(node);
	return { x: (ev.clientX - box.left) / z, y: (ev.clientY - box.top) / z, z };
}

/**
 * A canvas made ready to draw on: sized to its box in device pixels, scaled
 * so that the drawing is in CSS pixels, and cleared. `w0` by `h0` where the
 * canvas has no box yet, which is a canvas not yet in the page.
 *
 * @returns {{ctx: CanvasRenderingContext2D, w: number, h: number}|null}
 *   null where the browser gives no 2D context
 */
export function freshCanvas(canvas, w0, h0) {
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;
	// The device's pixels to one of the canvas's own: on a page drawn larger,
	// as many more as it is drawn larger.
	const dpr = (window.devicePixelRatio || 1) * cssZoom(canvas);
	const w = canvas.clientWidth || w0;
	const h = canvas.clientHeight || h0;
	canvas.width = Math.round(w * dpr);
	canvas.height = Math.round(h * dpr);
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.clearRect(0, 0, w, h);
	return { ctx, w, h };
}

/**
 * The stylesheet's tokens as an element has them, so that a picture follows
 * the theme the way everything else here does: `token('--border', '#333')`,
 * with what to use where the token is not set.
 *
 * @returns {(name: string, fallback: string) => string}
 */
export function tokensOf(node) {
	const style = getComputedStyle(node);
	return (name, fallback) => style.getPropertyValue(name).trim() || fallback;
}

/**
 * Where a time falls across a picture `width` wide from `left`.
 *
 * On a log axis where `asked` for one, which is where the Chart's own time axis
 * is: the first century of a hundred-thousand-year run is where half the story
 * is, and a curve there is to be read beside the Chart's. A logarithm has no
 * nought, so such an axis begins at the first time after it, and a run with one
 * time after nought or none has an even one.
 *
 * @param {ArrayLike<number>} t  the run's times, in order
 * @returns {{at: (time: number) => number, log: boolean, t0: number, tN: number}}
 */
export function timeScale(t, left, width, asked = true) {
	const tN = t[t.length - 1];
	let first = 0;
	while (first < t.length - 1 && !(t[first] > 0)) first++;
	const log = asked && t[first] > 0 && t[first] < tN;
	const t0 = log ? t[first] : t[0];
	const span = log ? Math.log(tN / t0) : tN - t0;
	const at = (x) => left + (span > 0 ? (log ? Math.log(x / t0) : x - t0) / span : 0) * width;
	return { at, log, t0, tN };
}

/**
 * The times such a scale is lettered at: the decades of a log one -- every
 * second or third of many, 2 and 5 between them where they are few -- and round
 * steps on an even one.
 */
export function timeTicks({ log, t0, tN }) {
	if (!(tN > t0)) return [t0];
	if (log) {
		const within = (steps) => {
			const out = [];
			for (let e = Math.floor(Math.log10(t0)); e <= Math.ceil(Math.log10(tN)); e++) {
				for (const m of steps) {
					const v = Number(`${m}e${e}`);
					if (v >= t0 * (1 - 1e-9) && v <= tN * (1 + 1e-9)) out.push(v);
				}
			}
			return out;
		};
		const decades = within([1]);
		if (decades.length < 3) return within([1, 2, 5]);
		const every = Math.ceil(decades.length / 7);
		return decades.filter((_, i) => (decades.length - 1 - i) % every === 0);
	}
	const raw = (tN - t0) / 5;
	const mag = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 5, 10].map((m) => m * mag).find((d) => d >= raw * (1 - 1e-9));
	const at = [];
	for (let k = Math.ceil(t0 / step - 1e-9); k * step <= tN + step * 1e-9; k++) at.push(Number((k * step).toPrecision(12)));
	return at;
}

/** The time axis under such a picture, its letters from `y` down: without it a reader sees that something came and went, and not when. */
export function letterTimes(ctx, scale, left, width, y, ink) {
	ctx.fillStyle = ink;
	ctx.font = '9px system-ui, sans-serif';
	ctx.textAlign = 'center';
	ctx.textBaseline = 'top';
	for (const v of timeTicks(scale)) {
		ctx.fillText(fmtTime(v), Math.min(left + width - 10, Math.max(left + 10, scale.at(v))), y);
	}
}
