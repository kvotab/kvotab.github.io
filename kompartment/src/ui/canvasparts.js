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
 * On a log axis where the run is logarithmic -- it starts after zero and
 * spans more than two decades -- which is how these models are reported: the
 * first century of a hundred-thousand-year run is where half the story is.
 *
 * @param {ArrayLike<number>} t  the run's times, in order
 * @returns {{at: (time: number) => number, log: boolean, t0: number, tN: number}}
 */
export function timeScale(t, left, width) {
	const t0 = t[0];
	const tN = t[t.length - 1];
	const log = t0 > 0 && tN / t0 > 100;
	const at = (x) => left + (log
		? (Math.log(x) - Math.log(t0)) / (Math.log(tN) - Math.log(t0))
		: (x - t0) / (tN - t0)) * width;
	return { at, log, t0, tN };
}
