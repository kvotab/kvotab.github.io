/**
 * Reading, writing and drawing a lookup table's points.
 *
 * A table is a list of (x, y) pairs, and the real ones are long: the models on
 * this machine average 82 points per table and one has 1961. Nobody types
 * those, they paste them, so the editor is a text box with one pair per line --
 * which is what a spreadsheet column pair and a CSV both already are.
 *
 * Shared by the inspector, which edits a table, and the diagram, which draws a
 * thumbnail of one.
 */

import { asTyped, el, svg } from './parts.js';
import { readPair } from './readnum.js';
import { pointNumber } from '../domain/lookup.js';

/** `x, y` per line, which is what the text box holds. */
export function pointsToText(points) {
	return (points ?? []).map((p) => `${fmt(p?.[0])}, ${fmt(p?.[1])}`.trim()).join('\n');
}

/**
 * Enough digits to round-trip a double, without `1` coming back as `1.0000000`.
 * What is no number is shown as it is written, and one that is missing as
 * nothing, never as 0: that is what leaving the box would then have written.
 */
function fmt(v) {
	const n = pointNumber(v);
	return Number.isFinite(n) ? String(n) : String(v ?? '').trim();
}

/**
 * Parses the text box back into points.
 *
 * Separators are comma, tab, semicolon or whitespace, so a column pair copied
 * out of Excel, a CSV line and a hand-typed `0 1` all work -- and a comma is a
 * decimal mark where something else parts the two, as in a Swedish spreadsheet:
 * see `readPair`. A blank line is skipped rather than read as a point at the
 * origin.
 *
 * @returns {{points: Array<[number, number]>, error: string|null}}
 */
export function parsePointsText(text) {
	const points = [];
	const lines = String(text ?? '').split(/\r?\n/);
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i].trim();
		if (!line || line.startsWith('#')) continue;
		const pair = readPair(line);
		if (!pair) {
			const parts = line.split(/[,;\s]+/).filter(Boolean);
			return {
				points,
				error: parts.length === 2
					? `Line ${i + 1} ("${line}") is not a pair of numbers.`
					: `Line ${i + 1} has ${parts.length} value${parts.length === 1 ? '' : 's'}; each line needs `
						+ 'an x and a y, as "0, 1".',
			};
		}
		points.push(pair);
	}
	// Two points at the same x are how a table expresses a step, so they are
	// allowed; the same x three times is not something to guess at.
	const seen = new Map();
	for (const [x] of points) seen.set(x, (seen.get(x) ?? 0) + 1);
	for (const [x, n] of seen) {
		if (n > 2) return { points, error: `x = ${x} appears ${n} times.` };
	}
	return { points, error: null };
}

/**
 * The points to draw for a block: its own table, or the first indexed one when
 * the block keeps its data per index. A thumbnail, so the first is
 * representative enough -- the inspector shows them all.
 */
export function tablePoints(block) {
	const own = block?.points ?? [];
	if (own.length) return own;
	for (const e of block?.entries ?? []) if (e.points?.length) return e.points;
	return [];
}

/**
 * A sparkline path for a table, fitted to the box (x, y, w, h).
 *
 * **It draws the rule the table is actually read with.** This used to draw
 * straight segments whatever the interpolation was, on the argument that at
 * thumbnail size a staircase and a line differ by less than a pixel. That is
 * true of a table of two hundred points and quite false of one with five: a
 * five-point table read with *use input below* is a staircase, and drawing it
 * as a sloping line shows a quantity ramping where the model holds it flat --
 * which is the one thing a reader looks at a lookup table's picture to find
 * out. Every picture of a table now has the same shape as the table.
 *
 * `linear` and `extrapolate` are straight segments between the points.
 * `below` holds each value until the next point (a step *after* each x),
 * `above` takes the next value immediately (a step *before* it), and `nearest`
 * changes over half way between. Those three are exactly what `makeTable` does
 * in ../domain/lookup.js -- the same three cases, in the same order -- and if
 * one changes there this has to change with it.
 *
 * A flat table draws down the middle rather than dividing by a zero range.
 *
 * @param {Array} points
 * @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {string} [interpolation] one of INTERPOLATIONS; linear by default
 */
export function sparkPath(points, x, y, w, h, interpolation = 'linear') {
	if (!points || points.length === 0 || w <= 2 || h <= 2) return null;
	const pts = [...points]
		.map((p) => [pointNumber(p[0]), pointNumber(p[1])])
		.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
		.sort((a, b) => a[0] - b[0]);
	if (!pts.length) return null;
	if (pts.length === 1) return `M ${x} ${y + h / 2} L ${x + w} ${y + h / 2}`;

	// The ranges by a loop: a table's points spread into one call ran past the
	// stack at some 125,000.
	let x0 = Infinity;
	let x1 = -Infinity;
	let y0 = Infinity;
	let y1 = -Infinity;
	for (const [px, py] of pts) {
		if (px < x0) x0 = px;
		if (px > x1) x1 = px;
		if (py < y0) y0 = py;
		if (py > y1) y1 = py;
	}
	const sx = x1 > x0 ? w / (x1 - x0) : 0;
	const sy = y1 > y0 ? h / (y1 - y0) : 0;
	const at = (p) => [
		x + (sx ? (p[0] - x0) * sx : w / 2),
		y + h - (sy ? (p[1] - y0) * sy : h / 2),
	];

	// More points than pixels is path data nobody can see, so thin by column --
	// but always keep the last, or the line stops short of the right edge.
	// Thinning a staircase drops whole steps rather than shaving a line, which
	// is fine for the same reason: past one point per pixel there is nothing
	// left to see either way.
	const step = Math.max(1, Math.ceil(pts.length / Math.max(2, Math.round(w))));
	const shown = [];
	for (let i = 0; i < pts.length; i += step) shown.push(pts[i]);
	if ((pts.length - 1) % step !== 0) shown.push(pts[pts.length - 1]);

	const out = [];
	let last = null;
	const move = (px, py) => {
		// A staircase repeats points where a step has no width -- the first
		// one under *above*, any pair sharing an x -- and a path full of
		// zero-length segments is longer to send and no different to look at.
		const key = `${px.toFixed(1)} ${py.toFixed(1)}`;
		if (key === last) return;
		out.push(`${out.length ? 'L' : 'M'} ${key}`);
		last = key;
	};
	const stepped = interpolation === 'below' || interpolation === 'above'
		|| interpolation === 'nearest';

	if (!stepped) {
		for (const p of shown) move(...at(p));
		return out.join(' ');
	}

	// Where the value changes, between one point and the next.
	const changeAt = (a, b) => {
		if (interpolation === 'below') return at(b)[0];     // holds until the next x
		if (interpolation === 'above') return at(a)[0];     // takes the next value at once
		return (at(a)[0] + at(b)[0]) / 2;                   // nearest: half way
	};
	for (let i = 0; i < shown.length; i++) {
		const [px, py] = at(shown[i]);
		if (i === 0) { move(px, py); continue; }
		const cut = changeAt(shown[i - 1], shown[i]);
		const prevY = at(shown[i - 1])[1];
		// Along at the old value to where it changes, then up or down to the
		// new one, then along to the point itself.
		move(cut, prevY);
		move(cut, py);
		move(px, py);
	}
	return out.join(' ');
}

// --- the editor ------------------------------------------------------------

/** The curve's own box, in its own units: stretched to the width it is given. */
const PREVIEW_W = 260;
const PREVIEW_H = 56;
/** Room at its edges for the width of the line. */
const PREVIEW_PAD = 3;

/**
 * A larger version of the diagram's sparkline, with its range along two axes.
 *
 * `interpolation` because the picture has to be of the table as it is read:
 * see `sparkPath`.
 *
 * The curve is drawn in a box of its own, stretched to whatever width the
 * window gives it -- a line can be, with a stroke that does not scale -- and
 * the numbers are text around that box rather than in it. In it, they were
 * stretched with it: in a wide window a 9-pixel `20000` came out nearly twice
 * as wide as it was tall, and wider again as the window was pulled out. The
 * y range is down the left, its largest value level with the top of the
 * curve's box and its smallest with the bottom, and the x range along the
 * bottom, as an axis has them.
 *
 * `of` is what it is called to a screen reader: two tables of one block may well
 * go over the same x and the same y.
 */
export function pointsPreview(points, interpolation = 'linear', of = 'The table') {
	const plot = svg('svg', {
		class: 'lk-preview-plot',
		viewBox: `0 0 ${PREVIEW_W} ${PREVIEW_H}`,
		preserveAspectRatio: 'none',
		'aria-hidden': 'true',
		focusable: 'false',
	});
	const d = sparkPath(points, PREVIEW_PAD, PREVIEW_PAD,
		PREVIEW_W - 2 * PREVIEW_PAD, PREVIEW_H - 2 * PREVIEW_PAD, interpolation);
	if (!d) {
		return el('div', { className: 'lk-preview is-empty' },
			el('span', { className: 'lk-preview-note' }, 'no points'));
	}
	plot.append(svg('path', { class: 'lk-preview-line', d }));

	const num = (v) => String(Number(v.toPrecision(4)));
	// Each axis's finite values, their ends by a loop, as for the path.
	let x0 = Infinity;
	let x1 = -Infinity;
	let y0 = Infinity;
	let y1 = -Infinity;
	for (const p of points) {
		const px = pointNumber(p[0]);
		const py = pointNumber(p[1]);
		if (Number.isFinite(px)) { if (px < x0) x0 = px; if (px > x1) x1 = px; }
		if (Number.isFinite(py)) { if (py < y0) y0 = py; if (py > y1) y1 = py; }
	}
	const tick = (cls, v) => el('span', { className: `lk-preview-tick ${cls}` }, num(v));
	return el('div', {
		className: 'lk-preview',
		role: 'img',
		'aria-label': `${of}: x from ${num(x0)} to ${num(x1)}, y from ${num(y0)} to ${num(y1)}`,
	},
	// A flat table is one value, said once and level with its line, which
	// `sparkPath` draws across the middle.
	tick(y0 === y1 ? 'lk-preview-ymax is-flat' : 'lk-preview-ymax', y1),
	y0 === y1 ? null : tick('lk-preview-ymin', y0),
	plot,
	el('span', { className: 'lk-preview-xaxis' }, tick('', x0), tick('', x1)));
}

/** How many lines a box with a line per thing opens with: those in it and one more, within what a form has room for. */
export const rowsFor = (lines, least, most = 16) => Math.min(most, Math.max(least, lines + 1));

/**
 * The points editor: a preview, a text box, and what it currently says.
 *
 * Committed on blur rather than per keystroke, like every other field here --
 * a half-typed line is not a table, and re-rendering the panel under the
 * cursor would take the text away mid-edit.
 *
 * @param {{points: Array, onCommit: (points: Array) => void,
 *          onStatus?: (message: string, level?: string) => void,
 *          rows?: number, placeholder?: string, label?: string,
 *          unread?: Map<string, {text: string, over: string}>, key?: string}} opts
 *   `rows` the fewest lines the box opens with
 *   `label` its name to a screen reader, where there are more than one
 *   `unread` what was typed and is no table yet, by the box it was typed in
 *   (`key`): the window's, so that a box drawn again has it again, with what is
 *   wrong with it -- for as long as the points are those it was typed over
 */
export function pointsBox({
	points, onCommit, onStatus = null, rows = 7, placeholder = '',
	interpolation = 'linear', label = null, unread = null, key = '',
}) {
	const over = unread ? JSON.stringify(points ?? []) : '';
	if (unread?.has(key) && unread.get(key).over !== over) unread.delete(key);
	const left = unread?.get(key)?.text ?? null;
	const box = el('div', { className: 'lk-points' });
	const picture = (pts) => pointsPreview(pts, interpolation, label ? `${label}, drawn` : undefined);
	const preview = el('div', { className: 'lk-preview-wrap' }, picture(points ?? []));
	const area = asTyped(el('textarea', {
		className: 'lk-text mono',
		rows: rowsFor((points ?? []).length, rows),
		spellcheck: false,
		value: left ?? pointsToText(points),
		placeholder: placeholder || 'x, y\n0, 1\n100, 4',
		'aria-label': label ?? 'Points',
	}));
	const status = el('p', { className: 'lk-status' });

	const describe = (pts, error) => {
		status.classList.toggle('is-error', !!error);
		status.textContent = error
			|| (pts.length
				? `${pts.length} point${pts.length === 1 ? '' : 's'}`
				: 'No points: this table reads as zero everywhere.');
	};
	// A table that came with a gap in it says so from the start.
	const whole = (p) => Number.isFinite(pointNumber(p?.[0])) && Number.isFinite(pointNumber(p?.[1]));
	describe(points ?? [], left == null && (points ?? []).every(whole) ? null : parsePointsText(area.value).error);

	area.addEventListener('change', () => {
		const { points: next, error } = parsePointsText(area.value);
		describe(next, error);
		if (error) {
			unread?.set(key, { text: area.value, over });
			onStatus?.(error, 'warn');
			return;
		}
		unread?.delete(key);
		preview.replaceChildren(picture(next));
		onCommit(next);
	});
	// Live feedback on the preview while typing, without committing: seeing
	// the curve is the whole reason to paste a column of numbers here.
	area.addEventListener('input', () => {
		const { points: next, error } = parsePointsText(area.value);
		describe(next, error);
		if (!error) preview.replaceChildren(picture(next));
	});

	box.append(preview, area, status);
	return box;
}
