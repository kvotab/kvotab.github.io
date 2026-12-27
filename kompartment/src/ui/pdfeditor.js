/**
 * Choosing a distribution for a parameter, and seeing it.
 *
 * A parameter in an assessment is a number and the distribution it was drawn
 * from, per index -- model B carries 644 of them, mostly sorption
 * coefficients with one log-triangular per nuclide per material. The domain
 * half is in ../domain/pdf.js; this is the dialog.
 *
 * **The chart is the point.** A log-triangular given as `min 7e-12, max 5e-11,
 * mode 1e-11` is three numbers that mean nothing until they are a shape, and
 * the mistakes they invite -- a mode outside the range, a truncation that
 * removes most of the mass, a geometric SD of 1.05 where 5 was meant -- are
 * all instantly visible and otherwise invisible. So the curve is drawn as the
 * numbers are typed, on the same grid the distribution lives on: a
 * log-scaled kind gets a log x-axis, because a log-triangular over five
 * decades drawn arithmetically is a spike against a flat line -- and on that
 * axis the density of ln x, so a log-normal is the bell it is in ln x.
 *
 * What it does not do is sample anything. A run here is deterministic and
 * uses the value beside the distribution; this stores, shows and edits what a
 * probabilistic run would need.
 */

import { asTyped, el } from './parts.js';
import { openModal } from './modal.js';
import {
	PDF_KINDS, PDF_KIND_IDS, TRUNCATION, PERCENTILE_TRUNCATION, formatPDF, complete, kindInfo,
	curveOf, describePDF, pdfProblems, supportOf, writtenSpec,
} from '../domain/pdf.js';
import { undrawable } from '../domain/sample.js';
import { dialogInfo } from './dialoginfo.js';
import { readNumberList, typedNumber } from './readnum.js';
import { freshCanvas, tokensOf } from './canvasparts.js';
import { tickTexts } from './chart.js';
import {
	isLink, linkTo, normPath, sameLink, sourceOf,
} from '../domain/datalinks.js';
import { rowsFor } from './lookup-editor.js';

/** What a number may look like while it is being typed: `-`, `1e`, `2,5e-`. */
const HALF_TYPED = /^[-+]?(\d+[.,]?\d*|[.,]\d*)?([eE][-+]?)?$/;

/**
 * The data file a list of values can be kept in, as the page holds it: see
 * `setDataFileAccess`. Until the page says otherwise, there is none.
 */
let dataFiles = {
	current: () => ({ file: null, wants: null, only: false }),
	choose: async () => null,
	adopt: () => {},
};

/**
 * How the editor reaches the model's data file (../domain/datalinks.js),
 * which the page holds:
 *
 * - `current()`: `{file, wants, only}` -- the file a list can be taken from
 *   now, or null; the name of the model's own data file where the model keeps
 *   lists in one the page does not hold; and whether a list may be taken from
 *   that file alone, as it may while the model keeps lists in it.
 * - `choose()`: asks for a file and resolves with it as `current()` gives
 *   `file`, or null; throws, saying why, for a file that cannot be one.
 * - `adopt(file)`: makes `file` the model's data file, as a list taken from
 *   it is saved.
 *
 * A file is `{name, sources, read(link, where), theModels}`: its name, the
 * lists it offers (`listSources`), a link's values read from it -- throwing,
 * saying why, where they cannot be -- and whether the model names it already.
 */
export function setDataFileAccess(access) {
	dataFiles = { ...dataFiles, ...(access ?? {}) };
}

/** What a dataset is, for the list of them: its values, or its rows of so many. */
function shapeText(source) {
	const n = (v) => v.toLocaleString('en-US');
	if (source.dims.length === 1) return `${n(source.dims[0])} values`;
	const [rows, width] = source.dims;
	const what = source.rows ? 'list' : 'row';
	return `${n(rows)} ${what}${rows === 1 ? '' : 's'} of ${n(width)}`;
}

/** A number as a person would type it back. */
function fmt(v) {
	if (v == null) return '';
	if (v === 0) return '0';
	const a = Math.abs(v);
	return a >= 1e5 || a < 1e-4 ? String(v) : String(v);
}

/** The ticks for a log axis: one per decade, or per 3 when there are many. */
export function logTicks(lo, hi) {
	const a = Math.ceil(Math.log10(lo));
	const b = Math.floor(Math.log10(hi));
	const decades = b - a;
	if (decades < 0) return [lo, hi];
	const step = decades > 8 ? Math.ceil(decades / 6) : 1;
	const out = [];
	for (let e = a; e <= b; e += step) out.push(10 ** e);
	return out;
}

/**
 * The unlabelled marks between the labelled ticks of a log axis: 2 to 9 times
 * each power of ten where a decade is wide enough to hold them apart, 2 and 5
 * where it is narrower, and the powers of ten the labels skip when there are
 * many decades. 9 and 10 are a twentieth of a decade apart, so a decade has
 * to be about 80 pixels wide for the nine of them to read as nine.
 */
export function logMinorTicks(lo, hi, pxPerDecade) {
	if (!(lo > 0 && hi > lo)) return [];
	const labelled = new Set(logTicks(lo, hi));
	const multiples = pxPerDecade >= 80 ? [1, 2, 3, 4, 5, 6, 7, 8, 9]
		: pxPerDecade >= 24 ? [1, 2, 5] : [1];
	const out = [];
	for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
		for (const m of multiples) {
			const v = m * 10 ** e;
			if (v >= lo && v <= hi && !labelled.has(v)) out.push(v);
		}
	}
	return out;
}

/** Ticks for a linear axis: a round step, five or so of them. */
function linearTicks(lo, hi) {
	const raw = (hi - lo) / 5;
	const mag = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? mag * 10;
	const out = [];
	for (let x = Math.ceil(lo / step) * step; x <= hi + step * 1e-9; x += step) out.push(x);
	return out;
}

/** The deterministic value as its label on the chart says it. */
const valueText = (v) => {
	const a = Math.abs(v);
	if (v === 0) return '0';
	if (a >= 1e5 || a < 1e-3) return Number(v.toPrecision(3)).toExponential().replace('e+', 'e');
	return String(Number(v.toPrecision(4)));
};

/**
 * The value a deterministic run uses, as a number, or null where there is
 * none: an index's own entry holds what was typed, which may be an expression,
 * and an empty field is no value rather than zero.
 */
export function deterministicValue(value) {
	if (typeof value === 'number') return Number.isFinite(value) ? value : null;
	if (typeof value !== 'string' || value.trim() === '') return null;
	const n = Number(value);
	return Number.isFinite(n) ? n : null;
}

/**
 * Where the chart marks the deterministic value: the value, when it lies in
 * what the chart draws, and null when it does not -- which is when the notes
 * under the chart say it is outside instead.
 */
export function valueOnChart(spec, value) {
	const v = deterministicValue(value);
	const span = v == null ? null : supportOf(spec);
	return span && v >= span[0] && v <= span[1] ? v : null;
}

/**
 * The heights the chart draws for a curve from `curveOf`.
 *
 * On a log axis the height is x·f(x), the density per unit of ln x, so the
 * area between two ticks is the probability between them as it is on a
 * linear one. f(x) itself peaks at the mode of x and leans left of the body
 * the axis shows: a log-normal through P5 = 1 and P95 = 10 would peak at 1.9
 * instead of at its median 3.2, and a log-triangular would not be the
 * triangle in ln x that it is.
 */
export function drawnHeights(curve) {
	return curve.log ? curve.ys.map((y, i) => y * curve.xs[i]) : curve.ys;
}

/**
 * Draws the density on a canvas, and the deterministic value on it where it
 * falls inside.
 *
 * Read from the stylesheet rather than written in, so the picture follows the
 * theme the way every other drawing here does.
 */
export function paint(canvas, spec, value = null) {
	const made = freshCanvas(canvas, 420, 150);
	if (!made) return;
	const { ctx, w, h } = made;

	const token = tokensOf(canvas);
	const ink = token('--text-secondary', '#888');
	const faint = token('--border', '#333');
	const accent = token('--accent', '#3b82f6');
	const strong = token('--text-primary', '#ccc');

	// A parameter with a value keeps a row above the curve for its label,
	// whether or not this shape reaches it: the value does not change while
	// the dialog is open, and a curve that jumped down whenever typing carried
	// the range across it would look like a change of shape.
	const fixed = deterministicValue(value);
	const pad = { l: 8, r: 8, t: fixed == null ? 10 : 22, b: 18 };
	const plotW = w - pad.l - pad.r;
	const plotH = h - pad.t - pad.b;

	const curve = curveOf(spec, { points: 260 });
	if (!curve) {
		ctx.fillStyle = ink;
		ctx.font = '11px system-ui, sans-serif';
		ctx.textAlign = 'center';
		ctx.fillText(complete(spec)
			? 'These numbers do not describe a shape.'
			: 'Fill the numbers in to see the shape.', w / 2, h / 2);
		return;
	}

	const { xs, log, bars } = curve;
	const ys = drawnHeights(curve);
	const lo = xs[0];
	const hi = xs[xs.length - 1];
	const peak = Math.max(...ys, Number.MIN_VALUE);
	const sx = (x) => {
		const f = log
			? (Math.log(x) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))
			: (x - lo) / (hi - lo);
		return pad.l + f * plotW;
	};
	const sy = (y) => pad.t + plotH - (y / peak) * plotH;

	// The axis, and a tick per decade where the scale is logarithmic -- which
	// is the one thing that says *this is five decades wide* rather than
	// leaving the reader to infer it from a shape that looks the same either
	// way. Each labelled tick has a mark under the axis, and a log axis has
	// shorter unlabelled ones between them, so a value can be read off it
	// between the decades too.
	const axisY = pad.t + plotH + 0.5;
	const crisp = (px) => Math.round(px) + 0.5;
	ctx.strokeStyle = faint;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(pad.l, axisY);
	ctx.lineTo(pad.l + plotW, axisY);
	ctx.stroke();

	const mark = (t, length) => {
		ctx.beginPath();
		ctx.moveTo(crisp(sx(t)), axisY);
		ctx.lineTo(crisp(sx(t)), axisY + length);
		ctx.stroke();
	};
	ctx.fillStyle = ink;
	ctx.font = '9.5px system-ui, sans-serif';
	ctx.textAlign = 'center';
	ctx.textBaseline = 'top';
	const ticks = (log ? logTicks(lo, hi) : linearTicks(lo, hi))
		.filter((t) => t >= lo && t <= hi);
	const texts = tickTexts(ticks, log);
	let clear = -Infinity;
	ticks.forEach((t, k) => {
		const px = sx(t);
		ctx.strokeStyle = faint;
		ctx.beginPath();
		ctx.moveTo(crisp(px), pad.t);
		ctx.lineTo(crisp(px), pad.t + plotH);
		ctx.globalAlpha = 0.45;
		ctx.stroke();
		ctx.strokeStyle = ink;
		ctx.globalAlpha = 0.8;
		mark(t, 4);
		ctx.globalAlpha = 1;
		// The number of a tick at either end stands inside the picture, and one
		// that would run into the number before it is left to its mark.
		const half = ctx.measureText(texts[k]).width / 2;
		const at = Math.min(Math.max(px, half + 2), w - half - 2);
		if (at - half < clear) return;
		ctx.fillText(texts[k], at, axisY + 5.5);
		clear = at + half + 5;
	});
	if (log) {
		ctx.strokeStyle = ink;
		ctx.globalAlpha = 0.55;
		for (const t of logMinorTicks(lo, hi, plotW / Math.log10(hi / lo))) mark(t, 2.5);
		ctx.globalAlpha = 1;
	}

	ctx.fillStyle = accent;
	if (bars) {
		// A list is bars: it has no density, and a line through a histogram
		// would claim one.
		const width = Math.max(1, plotW / xs.length - 1);
		for (let i = 0; i < xs.length; i++) {
			const top = sy(ys[i]);
			ctx.globalAlpha = 0.55;
			ctx.fillRect(sx(xs[i]) - width / 2, top, width, pad.t + plotH - top);
		}
		ctx.globalAlpha = 1;
	} else {
		// The area, then the line over it: the filled shape is what carries
		// the spread at a glance, and the line is what carries the mode.
		ctx.beginPath();
		ctx.moveTo(sx(xs[0]), pad.t + plotH);
		for (let i = 0; i < xs.length; i++) ctx.lineTo(sx(xs[i]), sy(ys[i]));
		ctx.lineTo(sx(xs[xs.length - 1]), pad.t + plotH);
		ctx.closePath();
		ctx.globalAlpha = 0.18;
		ctx.fill();
		ctx.globalAlpha = 1;

		ctx.strokeStyle = accent;
		ctx.lineWidth = 2;
		ctx.lineJoin = 'round';
		ctx.beginPath();
		for (let i = 0; i < xs.length; i++) {
			const px = sx(xs[i]);
			const py = sy(ys[i]);
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.stroke();
	}

	// The value a deterministic run uses, over the shape a probabilistic one
	// would draw from: dashed, as a value marked on the sensitivity charts
	// is, with its number in the row kept for it above the curve. A list's
	// bars stand on bin centres, so its extremes are half a bin past the ends
	// and are drawn at them.
	const at = valueOnChart(spec, fixed);
	if (at != null) {
		const px = crisp(Math.min(pad.l + plotW, Math.max(pad.l, sx(at))));
		ctx.strokeStyle = strong;
		ctx.lineWidth = 1;
		ctx.globalAlpha = 0.7;
		ctx.setLineDash([3, 3]);
		ctx.beginPath();
		ctx.moveTo(px, pad.t - 6);
		ctx.lineTo(px, pad.t + plotH);
		ctx.stroke();
		ctx.setLineDash([]);
		ctx.globalAlpha = 1;
		const text = `value ${valueText(at)}`;
		const half = ctx.measureText(text).width / 2;
		ctx.fillStyle = strong;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'top';
		ctx.fillText(text, Math.min(w - pad.r - half, Math.max(pad.l + half, px)), 3);
	}
}

/**
 * Opens the editor.
 *
 * @param {object} opts
 * @param {object|null} opts.spec     the distribution as it stands, or null
 * @param {string} opts.title         what is being edited, for the heading
 * @param {string} [opts.subtitle]
 * @param {string} [opts.unit]        shown beside the numbers
 * @param {number|string} [opts.value] the constant a deterministic run uses,
 *                                   marked on the chart where it is a number
 * @param {string} [opts.where]      the list as a data file names its rows --
 *                                   `Kd [Cs-135]` -- for the row that holds it
 * @param {{own: boolean}|null} [opts.under]  for one index of a parameter that has
 *                                   a distribution of its own, which the index goes
 *                                   by where it has none: whether this one has
 * @param {(spec: object|null) => void} opts.onSave
 */
export function openPDFEditor({
	spec = null, title, subtitle = '', unit = '', value = null, where = '', under = null, onSave,
}) {
	// Edited on a copy: closing with Escape has to leave the model as it was,
	// and the live chart means every keystroke would otherwise be an edit.
	// A parameter with no distribution yet opens on the normal curve. It is the
	// shape somebody reaches for when they have a value and an uncertainty and
	// nothing more, and its two fields -- a mean and a standard deviation --
	// are the ones a reader can fill in without first deciding what kind of
	// spread this is. Log-triangular is the commonest in a finished assessment
	// and a poor thing to be handed before any numbers are typed: three fields,
	// all of them refused unless positive.
	// A spec of a kind this tool does not have -- one a file named, even
	// `constructor` -- opens as a new draft rather than a dialog with no
	// fields to draw, and what is there is said, since Done replaces it.
	const given = writtenSpec(spec);
	const readable = given && kindInfo(given.kind);
	const unknown = spec && !readable ? undrawable(spec)?.why ?? null : null;
	let draft = readable
		? JSON.parse(JSON.stringify(given))
		: {
			kind: 'norm', params: {}, values: null,
			trmin: null, trmax: null, pmin: null, pmax: null,
			inorder: true, pos: 0,
		};
	// What the model has as text where a number goes. One that the boxes here
	// can read, `1,5`, is shown as the number they read it as, which no run
	// does, and that is said; a word stands in its box, to be put right.
	const cuts = [...TRUNCATION, ...PERCENTILE_TRUNCATION];
	const respelt = [];
	const boxed = (v, say) => {
		const n = typeof v === 'string' ? typedNumber(v, null) : NaN;
		if (Number.isNaN(n)) return v;
		say(v);
		return n;
	};
	if (draft.kind !== 'pg') draft.params ??= {};
	for (const [holder, rows] of [[draft.params, kindInfo(draft.kind).params], [draft, cuts]]) {
		for (const { key, label } of rows) {
			if (holder[key] == null) continue;
			holder[key] = boxed(holder[key], (text) => respelt.push(
				`${label} is written ‘${text}’ in the model, which no run can read. Done writes the number in its box.`));
		}
	}
	if (Array.isArray(draft.values)) {
		const texts = [];
		draft.values = draft.values.map((v) => boxed(v, (text) => texts.push(text)));
		if (texts.length) {
			respelt.push(`${texts.length.toLocaleString('en-US')} of the values in its list ${texts.length === 1
				? `is written ‘${texts[0]}’` : `are written as ‘${texts[0]}’ is`}, which no run can read. Done writes the numbers in the box.`);
		}
	}
	// The draft with nothing where a word stands: the word is said at its box.
	const read = () => {
		const bare = (v) => (typeof v === 'string' ? null : v);
		const spec = { ...draft, params: Object.fromEntries(Object.entries(draft.params ?? {}).map(([key, v]) => [key, bare(v)])) };
		for (const { key } of cuts) spec[key] = bare(spec[key]);
		if (Array.isArray(spec.values)) spec.values = spec.values.map(bare);
		return spec;
	};
	// A list of values is kept in the model, written out, or in the model's
	// data file, which the model then names instead of holding the numbers
	// (../domain/datalinks.js): `keptIn`. From the file, `pick` is the link --
	// the dataset, its row, the part of it -- and `made` the same once the
	// file is found to hold it, `why` what is wrong where it does not. The
	// link the list was opened with goes back as it was while it is still the
	// one picked, and a list kept in a file the page does not hold is left as
	// it is: its values cannot be shown, nor another dataset picked.
	const link = spec?.kind === 'pg' && isLink(spec.values) ? spec.values : null;
	let keptIn = link ? 'file' : 'model';
	let access = dataFiles.current();
	let file = access.file;
	let pick = link ? { ...link } : null;
	let made = null;
	let why = null;
	let chooseFailed = null;
	// The row of the file that names this list, where the file names its
	// rows -- as a file the Python package writes does -- and else the first
	// dataset there is.
	const defaultPick = (f) => {
		const found = sourceOf(f.sources, where);
		if (found) return linkTo(found.source, { row: found.row });
		return f.sources.length ? linkTo(f.sources[0]) : null;
	};
	const readPick = () => {
		made = null;
		why = null;
		if (draft.kind !== 'pg' || keptIn !== 'file') return;
		if (!file) { draft.values = []; return; }
		pick ??= defaultPick(file);
		if (!pick) {
			draft.values = [];
			why = `${file.name} holds no dataset of numbers to take a list of values from.`;
			return;
		}
		try {
			draft.values = Array.from(file.read(pick, where || title));
			made = sameLink(pick, link) ? link : pick;
		} catch (e) {
			draft.values = [];
			why = e.message;
		}
	};
	readPick();
	const finished = (d) => {
		if (d?.kind !== 'pg') return d;
		// Into the model, the values in the box; but an empty box never takes
		// the place of a list kept in the file -- which is what a list whose
		// file is not open shows.
		if (keptIn !== 'file') return link && !d.values?.length ? { ...d, values: link } : d;
		if (made) return { ...d, values: made };
		if (link && !file) return { ...d, values: link };
		return d;
	};

	let canvas = null;
	// The boxes whose text is no number, and what is said of each.
	const misread = new Map();
	const fixed = deterministicValue(value);
	const redraw = () => { if (canvas) paint(canvas, read(), fixed); };

	/**
	 * A whole number of at least 0 typed into a box, handed on as it is typed
	 * (null for a box left empty) and the box left alone: rebuilt from what it
	 * was read as, it would lose what is half typed.
	 */
	const wholeField = (className, now, placeholder, onValue) => {
		const input = el('input', {
			type: 'text', className: `mono ${className}`, spellcheck: false,
			value: now == null ? '' : String(now), placeholder,
		});
		input.inputMode = 'numeric';
		input.addEventListener('input', () => {
			const text = input.value.trim();
			const n = typedNumber(text, null);
			const ok = n === null || (Number.isInteger(n) && n >= 0);
			if (ok) input.removeAttribute('aria-invalid');
			else input.setAttribute('aria-invalid', 'true');
			if (ok) onValue(n);
		});
		return input;
	};

	/**
	 * The rows of a list kept in the data file: the file, and the dataset, the
	 * row and the part of it the list is. `showValues` puts the values, the
	 * chart and the notes right after a row or a part is typed in, without
	 * building the form again.
	 */
	const pickRows = (body, showValues) => {
		const box = el('div', { className: 'pdf-file' });
		if (file) box.append(el('code', {}, file.name));
		else {
			box.append(el('span', { className: 'pdf-file-none' },
				access.wants ? `${access.wants} — not open here` : 'None chosen'));
		}
		// Another file only for a model that keeps no list in one: a model has
		// one data file, and the lists it keeps there are read from it.
		if (!file || !access.only) {
			const choose = el('button', { type: 'button', className: `pdf-choose ${file ? 'ghost' : 'primary'}` },
				file ? 'Choose another…' : `Choose ${access.wants ?? 'a data file'}…`);
			choose.addEventListener('click', async () => {
				chooseFailed = null;
				try {
					const got = await dataFiles.choose();
					if (!got) return;
					file = got;
					access = dataFiles.current();
					// What was picked stands where the new file has it too.
					if (pick && !file.sources.some((s) => s.path === normPath(pick.h5))) pick = null;
				} catch (e) {
					chooseFailed = e.message;
				}
				readPick();
				if (modal.dialog.open) modal.refresh();
			});
			box.append(choose);
		}
		body.append(el('div', { className: 'pdf-row pdf-row-wide' }, el('label', {}, 'File'), box));
		if (!file || !pick) return;

		// Which dataset, by its shape -- and by what its rows are, where the
		// file says.
		const at = normPath(pick.h5);
		const source = file.sources.find((s) => s.path === at) ?? null;
		const dsSel = el('select', { className: 'pdf-dataset' });
		if (!source) dsSel.append(el('option', { value: at, selected: true }, `${at} — not in ${file.name}`));
		for (const s of file.sources) {
			dsSel.append(el('option', { value: s.path, selected: s === source }, `${s.path} — ${shapeText(s)}`));
		}
		dsSel.addEventListener('change', () => {
			const s = file.sources.find((x) => x.path === dsSel.value);
			if (!s) return;
			const named = s.rows && where ? s.rows.indexOf(where) : -1;
			pick = linkTo(s, { row: Math.max(0, named) });
			readPick();
			modal.refresh();
		});
		body.append(el('div', { className: 'pdf-row pdf-row-wide' }, el('label', {}, 'Dataset'), dsSel));
		if (!source) return;

		if (source.dims.length === 2) {
			if (source.rows) {
				const rowSel = el('select', { className: 'pdf-pick-row' });
				source.rows.forEach((name, i) => rowSel.append(
					el('option', { value: String(i), selected: i === (pick.row ?? 0) }, `${i} — ${name}`)));
				rowSel.addEventListener('change', () => {
					pick = { ...pick, row: Number(rowSel.value) };
					readPick();
					showValues();
				});
				body.append(el('div', { className: 'pdf-row pdf-row-wide' }, el('label', {}, 'Row'), rowSel));
			} else {
				const rowIn = wholeField('pdf-pick-row', pick.row ?? 0, '0', (n) => {
					pick = { ...pick, row: n ?? 0 };
					readPick();
					showValues();
				});
				body.append(el('div', { className: 'pdf-row pdf-row-wide' }, el('label', {}, 'Row'),
					el('span', { className: 'pdf-pick' }, rowIn,
						`of ${source.dims[0].toLocaleString('en-US')}, counted from 0`)));
			}
		}

		// A part of it: the realisations after a deterministic value at the
		// head of a column that carries one, or a run of them.
		const width = source.dims.length === 2 ? source.dims[1] : source.dims[0];
		const some = !!pick.start || pick.count != null;
		const part = el('details', { className: 'pdf-trunc pdf-part', 'data-fold': 'part' });
		part.open = some;
		part.append(el('summary', {}, some ? 'Part of it' : 'Only part of it…'));
		const setPart = (key, n, none) => {
			const next = { ...pick };
			if (n == null || n === none) delete next[key];
			else next[key] = n;
			pick = next;
			readPick();
			showValues();
		};
		part.append(
			el('div', { className: 'pdf-row' }, el('label', {}, 'Start at'),
				wholeField('pdf-pick-start', pick.start ?? null, '0', (n) => setPart('start', n, 0))),
			el('div', { className: 'pdf-row' }, el('label', {}, 'How many'),
				wholeField('pdf-pick-count', pick.count ?? null, 'all', (n) => setPart('count', n, null))),
			el('p', { className: 'hint pdf-trunc-note' },
				`${width.toLocaleString('en-US')} values ${source.dims.length === 2 ? 'in a row' : 'in all'}, `
				+ 'counted from 0. Start at 1 leaves out a deterministic value at the head of a column that '
				+ 'carries one.'));
		body.append(part);
	};

	/** What the line over the values says of where they are kept. */
	const keptText = () => {
		if (draft.kind !== 'pg') return '';
		const n = (draft.values?.length ?? 0).toLocaleString('en-US');
		if (keptIn === 'model') {
			if (!link) return '';
			if (draft.values?.length) {
				return `Done writes these ${n} values into the model, which keeps them itself from then on.`;
			}
			return `The list is kept in the model's data file${file ? '' : ', which is not open here'}: `
				+ 'values typed here take its place.';
		}
		if (!file) {
			if (link) {
				return `Kept in the model's data file (${link.h5}${link.row != null ? `, row ${link.row}` : ''}), `
					+ 'which is not open: choose it to see the values.';
			}
			return access.wants
				? `The model keeps its lists in ${access.wants}, which is not open here: choose it to take a list from it.`
				: 'Choose the HDF5 file the list is in: the model then names it as its data file, and keeps where '
					+ 'the list is in it rather than its numbers.';
		}
		if (!made) return '';
		return file.theModels
			? `Kept in the model's data file, ${file.name}: the model holds where these ${n} values are, `
				+ 'and every run reads them from the file.'
			: `Kept in ${file.name}, which Done makes the model's data file: the model holds where these ${n} `
				+ 'values are, and every run reads them from the file. Keep it beside the model file, or save the '
				+ 'model as a .zip, which carries it.';
	};

	const modal = openModal({
		info: dialogInfo('distribution-editor'),
		title: `Distribution — ${title}`,
		subtitle: subtitle || (unit ? `Every number below is in ${unit}` : ''),
		build: (body) => {
			const meta = kindInfo(draft.kind);

			// --- which shape.
			const kindSel = el('select', { className: 'pdf-kind' });
			for (const id of PDF_KIND_IDS) {
				kindSel.append(el('option', {
					value: id, selected: id === draft.kind, title: PDF_KINDS[id].blurb,
				}, PDF_KINDS[id].label));
			}
			kindSel.addEventListener('change', () => {
				// The numbers do not carry across: `min` on a triangular and
				// `min` on a log-triangular mean the same thing, but `gm` and
				// `mean` do not, and silently reinterpreting one as the other
				// is how a distribution changes shape without anyone asking.
				const kept = {};
				const from = kindInfo(draft.kind).params.map((p) => p.key);
				for (const p of PDF_KINDS[kindSel.value].params) {
					if (from.includes(p.key)) kept[p.key] = draft.params[p.key];
				}
				draft = { ...draft, kind: kindSel.value, params: kept };
				respelt.length = 0;
				modal.refresh();
			});
			body.append(el('div', { className: 'pdf-row pdf-row-wide' },
				el('label', {}, 'Shape'), kindSel));
			body.append(el('p', { className: 'pdf-blurb' }, meta.blurb));

			// --- the chart, above the numbers: it is the thing being made.
			canvas = el('canvas', { className: 'pdf-canvas' });
			body.append(el('div', { className: 'pdf-chart' }, canvas));

			// --- its numbers.
			misread.clear();
			const isNone = (label, text) => `${label}: ‘${text}’ is not a number.`;
			const numberRow = (key, label, get, set, { placeholder = '' } = {}) => {
				const input = el('input', {
					type: 'text', className: 'mono', spellcheck: false,
					value: fmt(get()), placeholder,
				});
				input.dataset.pdf = key;
				if (typeof get() === 'string') {
					input.setAttribute('aria-invalid', 'true');
					misread.set(key, isNone(label, get()));
				}
				// What is no number is marked and holds Done back: the last text
				// that could be read, `1` of `1/2`, is not what was typed. Said
				// once the box is left, for one that may yet become a number.
				const commit = (ev) => {
					const n = typedNumber(input.value, null);
					if (Number.isNaN(n)) {
						input.setAttribute('aria-invalid', 'true');
						misread.set(key, ev.type === 'input' && HALF_TYPED.test(input.value.trim())
							? '' : isNone(label, input.value.trim()));
						notes();
						return;
					}
					input.removeAttribute('aria-invalid');
					misread.delete(key);
					set(n);
					// Only the chart and the notes: rebuilding the body would
					// take the caret out of the field being typed into.
					redraw();
					notes();
				};
				input.addEventListener('input', commit);
				input.addEventListener('change', commit);
				// No unit on the row: the subtitle says it once, and repeating it
				// nine times costs the labels the room they need -- `Most likely`
				// truncated to `Most likel…` to make space for a unit already on
				// screen.
				return el('div', { className: 'pdf-row' },
					el('label', { title: label }, label), input);
			};

			// The list's box and the line saying where it is kept, filled in
			// again as a dataset or a row is picked: see `showValues`.
			let area = null;
			// What was typed among the values and is no number: left out, and said so.
			let unread = [];
			let keptNote = null;
			let done = null;
			const showValues = () => {
				if (area) area.value = (draft.values ?? []).join('\n');
				redraw();
				notes();
			};

			if (draft.kind === 'pg') {
				// --- where the list is kept: written into the model, or in a
				// dataset of the model's data file.
				const keptSel = el('select', { className: 'pdf-kept' },
					el('option', { value: 'model', selected: keptIn === 'model' }, 'In the model'),
					el('option', { value: 'file', selected: keptIn === 'file' }, 'In the data file'));
				keptSel.addEventListener('change', () => {
					keptIn = keptSel.value;
					chooseFailed = null;
					// Into the model, a list read from the file keeps the values
					// it was read as: they are the model's own from then on. Into
					// the file: the model's own while it keeps lists in one, else
					// the one chosen here already, or the one the page holds.
					if (keptIn === 'file') {
						access = dataFiles.current();
						if (access.only || !file) file = access.file;
						readPick();
					}
					modal.refresh();
				});
				body.append(el('div', { className: 'pdf-row pdf-row-wide' },
					el('label', {}, 'Kept'), keptSel));
				if (keptIn === 'file') pickRows(body, showValues);

				// The list, which is text rather than a row of boxes: these come
				// from somewhere else -- an external sampler, a previous run --
				// and are pasted in hundreds at a time. Kept in the data file, it
				// is what the file holds: to read and copy, not to type into.
				keptNote = el('p', { className: 'hint pdf-linked' });
				body.append(keptNote);
				area = asTyped(el('textarea', {
					className: 'mono pdf-values', rows: rowsFor(draft.values?.length ?? 0, 5, 12), spellcheck: false,
					placeholder: keptIn === 'file' ? '' : 'One value per line, or separated by ; or spaces',
				}));
				area.value = (draft.values ?? []).join('\n');
				area.readOnly = keptIn === 'file';
				if (keptIn === 'file' && !file) area.disabled = true;
				area.addEventListener('input', () => {
					if (keptIn === 'file') return;
					const { values, bad } = readNumberList(area.value);
					draft.values = values;
					unread = bad;
					redraw();
					notes();
				});
				body.append(el('div', { className: 'pdf-row pdf-row-wide pdf-row-tall' },
					el('label', {}, 'Values'), area));
			} else {
				for (const p of meta.params) {
					body.append(numberRow(p.key, p.label,
						() => draft.params[p.key],
						(v) => { draft.params[p.key] = v; }));
				}
			}

			// --- truncation, which any curve may carry, in either of the two
			// ways it can be written: as the values it cuts at, or as the
			// percentiles of this curve's own shape. Both are offered together
			// because they answer the same question and a data set uses
			// whichever it quotes -- and both may be set, which means the part
			// inside all four. A list of values has none, and is not offered
			// one: what it carries all the same is there to be taken away.
			const cut = el('details', { className: 'pdf-trunc', 'data-fold': 'cut' });
			const anyCut = draft.trmin != null || draft.trmax != null
				|| draft.pmin != null || draft.pmax != null;
			if (anyCut) cut.open = true;
			cut.append(el('summary', {}, anyCut ? 'Truncation' : 'Truncate…'));
			for (const t of TRUNCATION) {
				cut.append(numberRow(t.key, t.label,
					() => draft[t.key],
					(v) => { draft[t.key] = v; },
					{ placeholder: 'none' }));
			}
			cut.append(el('p', { className: 'hint pdf-trunc-note' },
				'Or as percentiles of this curve — 0.05 for the 5th, which cuts wherever '
				+ 'the numbers above put it. A data set that fixes the same tail fraction '
				+ 'for a thousand distributions says it this way.'));
			for (const t of PERCENTILE_TRUNCATION) {
				cut.append(numberRow(t.key, t.label,
					() => draft[t.key],
					(v) => { draft[t.key] = v; },
					{ placeholder: 'none', step: 'any' }));
			}
			if (draft.kind !== 'pg' || anyCut) body.append(cut);

			// --- what is wrong with it, and what it comes to.
			const noteBox = el('div', { className: 'pdf-notes' });
			body.append(noteBox);
			const summary = el('p', { className: 'pdf-summary mono' });
			body.append(summary);

			function notes() {
				noteBox.replaceChildren();
				if (unknown) {
					noteBox.append(el('p', { className: 'pdf-warn' },
						`What the model has here cannot be drawn from: ${unknown}. Done puts the one above in its place.`));
				}
				// Why a list cannot be taken from the file as picked -- or the
				// file not at all -- first: until it can, Done waits.
				if (draft.kind === 'pg' && keptIn === 'file') {
					for (const m of [chooseFailed, why]) if (m) noteBox.append(el('p', { className: 'pdf-warn' }, m));
				}
				if (keptNote) {
					keptNote.textContent = keptText();
					keptNote.hidden = !keptNote.textContent;
				}
				if (done) {
					done.disabled = misread.size > 0 || (draft.kind === 'pg' && keptIn === 'file' && !made && !(link && !file));
				}
				for (const m of [...respelt, ...misread.values()]) if (m) noteBox.append(el('p', { className: 'pdf-warn' }, m));
				if (draft.kind === 'pg' && unread.length) {
					const some = unread.slice(0, 5).map((w) => `'${w}'`).join(', ');
					noteBox.append(el('p', { className: 'pdf-warn' }, unread.length === 1
						? `${some} is not a number, and is left out.`
						: `${unread.length} of these are not numbers, and are left out: ${some}${unread.length > 5 ? ' …' : ''}`));
				}
				const now = read();
				for (const m of pdfProblems(now)) {
					noteBox.append(el('p', { className: 'pdf-warn' }, m));
				}
				// Where the deterministic value sits in the shape, which is the
				// other question this dialog can answer: a value outside its own
				// distribution is a real mistake and an invisible one.
				const span = supportOf(now);
				if (fixed != null && span && (fixed < span[0] || fixed > span[1])) {
					noteBox.append(el('p', { className: 'pdf-warn' },
						`The parameter's value, ${fixed}, is outside this distribution. `
						+ 'A deterministic run uses that value; a probabilistic one would '
						+ 'never draw it.'));
				}
				// Kept in the data file, the list is where it is, not its numbers.
				summary.textContent = draft.kind === 'pg' && keptIn === 'file'
					? describePDF(finished(draft))
					: (complete(now) ? formatPDF(now) : describePDF(now));
			}

			// --- out.
			// What it goes back to, by its name: with none of its own an index of
			// a parameter that has one is not without a distribution.
			const clear = el('button', { type: 'button', className: 'ghost', disabled: !!under && !under.own },
				under ? 'Use the parameter’s own' : 'No distribution');
			clear.title = !under ? 'Takes it away. The value stays.'
				: under.own ? 'Takes away the one of this index, which then goes by the parameter’s own.'
					: 'This index goes by the parameter’s own already.';
			clear.addEventListener('click', () => { modal.close(); onSave(null); });
			done = el('button', { type: 'button', className: 'primary' }, 'Done');
			done.addEventListener('click', () => {
				const out = finished(draft);
				// A list taken from a file the model does not name yet makes it
				// the model's data file, in the same edit as the list -- so that
				// one undo takes back both.
				if (out?.kind === 'pg' && keptIn === 'file' && made && file && !file.theModels) dataFiles.adopt(file);
				modal.close();
				onSave(out);
			});
			notes();
			body.append(el('div', { className: 'pdf-foot' },
				el('span', { className: 'pdf-note' },
					'Stored on the model. Runs here are deterministic and use the '
					+ 'value beside it.'),
				clear, done));

			// The canvas has no size until it is in the document.
			requestAnimationFrame(redraw);
		},
	});
	return modal;
}
