/**
 * The parts of an app, drawn: one function per kind of component, each
 * returning the element and a way to bring it up to date.
 *
 * The same drawing serves the App designer and the running app, so what is
 * laid out is what is used. In the designer the component is drawn *inert* --
 * the frame round it takes the pointer, to move and resize it, and a slider
 * that moved under a drag would be the page arguing with the person placing it
 * -- and its results are whatever run the page holds. Running, it is live, and
 * its results are the run at the values its inputs hold.
 *
 * Everything comes out of a model file, so everything is built from elements
 * and text nodes: a label, a title, the text of a Text component. That last
 * one is Markdown, drawn by the Help tab's own renderer, which makes no markup
 * from strings either and makes a link only of a web address.
 *
 * A context carries what a component reads (see `AppContext`), so this file
 * knows nothing about runs, workers or the editor's state.
 */

import { el, svg, enterLeaves } from './parts.js';
import { TimeChart, MAX_SERIES, styleOf } from './chart.js';
import { renderMarkdown } from './markdown.js';
import { SceneView } from './sceneview.js';
import { ProfileView } from './profileview.js';
import { cssZoom } from './canvasparts.js';
import { readScenes, findScene } from '../domain/scenes.js';
import {
	COMPONENTS, STATISTICS, SINGLE_SERIES, CURVES, CONTAINER_TYPES, statistic, valueAt, tableTimes, tableRows, stackOrder,
	slotsOf,
} from '../domain/apps.js';
import {
	describeTarget, targetUnit, matchSeries, seriesLabel, chainOf,
} from '../domain/appinputs.js';

/**
 * @typedef {object} AppContext
 * @property {object} raw        the model
 * @property {boolean} live      the running app, rather than the designer
 * @property {(t: object) => *} valueOf  where an input stands: its value this
 *   session, or the model's
 * @property {(t: object, value: *, final: boolean, from: string) => void} set  an
 *   input moved; `final` once it has come to rest (a slider let go, a box left),
 *   and `from` the id of the component that moved it
 * @property {(action: string) => void} act  a button: `run` or `reset`
 * @property {{t: ArrayLike<number>, outputs: object[], column: (i: number) => ArrayLike<number>, ready?: (indices: number[]) => Promise<void>, profile?: (chain: string, nuclide: string|null, user: string) => object}|null} results
 *   `column` hands back a series that has not arrived yet as NaN and asks for
 *   it; `ready` resolves once every one of the series it is given is here;
 *   `profile` is a chain of the run read by place, for the part `user`:
 *   `{data, error, pending}`, `data` what `chainProfile` returns
 *   (../sim/profiles.js) once it is here
 * @property {string} timeUnit
 * @property {string[]} scenarios  the model's, for a scenario control
 * @property {(c: object) => string|null} problemOf  what keeps a component
 *   from working, or null
 * @property {(id: string) => object} [viewOf]  what the viewer has chosen on a
 *   part that has something to choose -- the time, the nuclide and the scale
 *   of a Scene -- kept for as long as the page is open, and written nowhere
 * @property {object|null} [clock]  the time on show, where the page the part
 *   is on has a Time slider (./appclock.js): `k`, the place among the run's
 *   output times it is at, -1 before a run; `time`; `times`, how many there
 *   are; `playing`; `set(k)` and `play(on)`. Null where the page has none,
 *   and every part is then read by its own settings alone. The same object
 *   for as long as the page is up: a part's `tick` is called when it moves
 * @property {object|null} sample  what a sampled run of the app made of each
 *   series, or null: `ready` (it is a sample at the controls as they stand),
 *   `iterations`, `t`, `curve(label, which)` on `t` -- `which` a key of
 *   `CURVES` other than `run` -- `onto(values)` from `t` onto the run's times,
 *   and `bands(label)`, the percentile bands on the run's times
 */

/** Puts an element on a grid at a box of cells. */
export function placeOnGrid(node, box) {
	node.style.gridColumn = `${box.x + 1} / span ${box.w}`;
	node.style.gridRow = `${box.y + 1} / span ${box.h}`;
}

/**
 * How many rows a part takes stacked in one column, as a phone shows the
 * page: its own height, or -- for a panel or a set of tabs -- the row of its
 * heading and what it holds, one part under another, for the tab that holds
 * the most. Every row of it is a row of the page's grid, so the gaps come out
 * as they do on the page.
 */
export function stackedRows(c) {
	if (!CONTAINER_TYPES.has(c.type)) return c.h;
	const inside = Math.max(0, ...slotsOf(c).map((list) => list.reduce((n, k) => n + stackedRows(k), 0)));
	return Math.max(COMPONENTS[c.type].minH, 1 + inside);
}

/** A grid's cell for a part: where it is, how tall it is, and how tall stacked. */
export function gridItem(c, node) {
	const item = el('div', { className: 'app-item' }, node);
	item.style.setProperty('--h', String(c.h));
	item.style.setProperty('--stack', String(stackedRows(c)));
	placeOnGrid(item, c);
	return item;
}

/**
 * A number for a label: four significant figures, and exponent notation below
 * a thousandth and from a hundred thousand -- the form the rest of the editor
 * writes times and values in.
 */
export function fmtNumber(v, digits = 4) {
	if (v == null || Number.isNaN(v)) return '—';
	if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
	if (v === 0) return '0';
	const n = Number(v.toPrecision(Math.min(12, Math.max(1, digits))));
	if (Math.abs(n) >= 1e5 || Math.abs(n) < 1e-3) return n.toExponential().replace('e+', 'e');
	return String(n);
}

/** A number typed into a box: plain or exponent notation; null for anything else. */
export function parseNumber(text) {
	const s = String(text ?? '').trim().replace(/−/g, '-');
	if (!s) return null;
	const n = Number(s);
	return Number.isFinite(n) ? n : null;
}

// --- slider arithmetic ----------------------------------------------------------------

/** How many positions a slider's track has, where no step says otherwise. */
export const SLIDER_STEPS = 1000;

/** Whether a slider's range can be drawn at all, and on the scale asked for. */
export function sliderScale(c) {
	const { min, max } = c;
	if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) return null;
	return c.scale === 'log' && min > 0 ? 'log' : 'linear';
}

/** A slider's position, `0..steps`, for a value -- clamped to the ends. */
export function sliderPosition(c, value, steps = sliderSteps(c)) {
	const scale = sliderScale(c);
	if (!scale || !Number.isFinite(value)) return 0;
	const f = scale === 'log'
		? (Math.log(Math.max(value, c.min)) - Math.log(c.min)) / (Math.log(c.max) - Math.log(c.min))
		: (value - c.min) / (c.max - c.min);
	return Math.round(Math.min(1, Math.max(0, f)) * steps);
}

/**
 * The value at a slider position. On a step, where the slider has one and is
 * linear: a slider of whole years should say whole years.
 */
export function sliderValue(c, position, steps = sliderSteps(c)) {
	const scale = sliderScale(c);
	if (!scale) return NaN;
	const f = Math.min(1, Math.max(0, position / steps));
	if (scale === 'log') {
		const v = Math.exp(Math.log(c.min) + f * (Math.log(c.max) - Math.log(c.min)));
		// Four figures: a slider over six decades has no business reporting
		// the seventeenth digit of where the thumb happens to be.
		return Number(v.toPrecision(4));
	}
	let v = c.min + f * (c.max - c.min);
	if (c.step) v = c.min + Math.round((v - c.min) / c.step) * c.step;
	return Number(Math.min(c.max, Math.max(c.min, v)).toPrecision(10));
}

/** Positions along the track: one per step where a linear slider has few enough. */
export function sliderSteps(c) {
	if (sliderScale(c) === 'linear' && c.step) {
		const n = Math.round((c.max - c.min) / c.step);
		if (n >= 1 && n <= 10000) return n;
	}
	return SLIDER_STEPS;
}

// --- what an output reads ---------------------------------------------------------------

/**
 * The series an output draws, in the order its references name them and
 * without repeats, up to what a chart can hold.
 */
export function seriesOf(c, results) {
	if (!results?.outputs?.length) return [];
	const seen = new Set();
	const out = [];
	for (const ref of c.series ?? []) {
		for (const i of matchSeries(results.outputs, ref)) {
			if (seen.has(i)) continue;
			seen.add(i);
			out.push(i);
			if (out.length >= (SINGLE_SERIES.has(c.type) ? 1 : MAX_SERIES)) return out;
		}
	}
	return out;
}

/**
 * Labels without what every one of them says: the block's name where they all
 * share one -- `I-129` rather than `Dose [I-129]` -- and the index where they
 * all share that, `Soil` rather than `Soil [I-129]`. The title says the rest.
 */
export function shortLabels(outputs, indices) {
	const blocks = new Set(indices.map((i) => outputs[i].block));
	const tuples = new Set(indices.map((i) => (outputs[i].index ?? []).join('\u0000')));
	return indices.map((i) => {
		const o = outputs[i];
		if (blocks.size === 1 && indices.length > 1 && o.index?.length) return o.index.join(', ');
		if (tuples.size === 1 && blocks.size > 1 && o.block) return o.block;
		return o.label;
	});
}

/** The unit a set of series shares, or '' when they do not share one. */
function commonUnit(outputs, indices) {
	const units = new Set(indices.map((i) => outputs[i].unit ?? ''));
	return units.size === 1 ? [...units][0] : '';
}

/** The time on show, where the part's page has one and there is a run; else null. */
function shownTime(ctx) {
	const clock = ctx?.clock;
	return clock && clock.k >= 0 ? clock.time : null;
}

/**
 * The time a part that reads one number at a time reads it at: the time its
 * settings give, or the time on show -- and the end of the run where its page
 * has no Time slider to say another, which its problem says in the designer.
 */
function readAt(c, ctx) {
	if (c.statistic !== 'now') return c.at;
	const t = ctx.results?.t;
	return shownTime(ctx) ?? (t?.length ? t[t.length - 1] : null);
}

/** What a statistic is called on a caption: `peak`, `at 1000 year`. */
function statCaption(c, ctx) {
	if (c.statistic === 'at' || c.statistic === 'now') {
		const at = readAt(c, ctx);
		return at == null ? '' : `at ${fmtNumber(at)} ${ctx.timeUnit}`;
	}
	return STATISTICS[c.statistic]?.toLowerCase() ?? '';
}

// --- the frame every component shares ---------------------------------------------------

/**
 * A component's box and heading. The heading is its label or title as typed,
 * and what it is about when that is empty -- a slider over `Kd [I-129]` that
 * nobody has named is still better called that than nothing.
 */
function frame(c, ctx, heading, ...body) {
	const node = el('div', { className: `app-part app-${c.type}` });
	node.dataset.type = c.type;
	if (heading) node.append(el('div', { className: 'app-part-head' }, heading));
	node.append(...body);
	showProblem(node, c, ctx);
	return node;
}

/**
 * What keeps a part from working, under it -- said again on every update,
 * since what the model reports changes with a run: a series named before the
 * model could build is found once it has.
 */
function showProblem(node, c, ctx) {
	const problem = ctx?.problemOf?.(c) ?? null;
	node.classList.toggle('has-problem', !!problem);
	let p = node.querySelector(':scope > .app-part-problem');
	if (!problem) { p?.remove(); return; }
	if (!p) {
		p = el('p', { className: 'app-part-problem' });
		node.append(p);
	}
	p.textContent = ctx.live ? 'This part of the app is not connected to the model.' : problem;
}

/** Where an input stands, as a number: NaN where the model holds none -- an equation. */
function numberOf(ctx, target) {
	const v = ctx.valueOf(target);
	return v == null || v === '' ? NaN : Number(v);
}

function inputHeading(c, ctx) {
	const name = c.label || (c.target ? describeTarget(c.target) : COMPONENTS[c.type].name);
	return el('span', { className: 'app-part-label' }, name);
}

function outputHeading(c, ctx, what) {
	if (c.title) return el('span', { className: 'app-part-label' }, c.title);
	return el('span', { className: 'app-part-label' }, what || COMPONENTS[c.type].name);
}

// --- inputs -------------------------------------------------------------------------

function slider(c, ctx) {
	const scale = sliderScale(c);
	const steps = sliderSteps(c);
	const unit = c.target ? targetUnit(ctx.raw, c.target) : '';
	const range = el('input', {
		type: 'range', min: '0', max: String(steps), step: '1', className: 'app-range',
		'aria-label': c.label || describeTarget(c.target),
	});
	const box = el('input', {
		type: 'text', className: 'app-box', spellcheck: false, inputMode: 'decimal',
		'aria-label': `${c.label || describeTarget(c.target)}, value`,
	});
	const ends = el('div', { className: 'app-range-ends' },
		el('span', {}, scale ? fmtNumber(c.min) : ''), el('span', {}, scale ? fmtNumber(c.max) : ''));
	range.disabled = !scale || !c.target || !ctx.live;
	box.disabled = !c.target || !ctx.live;
	const node = frame(c, ctx,
		el('span', { className: 'app-part-row' }, inputHeading(c, ctx),
			el('span', { className: 'app-box-wrap' }, box, unit ? el('span', { className: 'app-unit' }, unit) : null)),
		range, ends);
	const show = (next) => {
		ctx = next ?? ctx;
		const v = numberOf(ctx, c.target);
		// Not while the box is being typed into: the value it would write is
		// the one being replaced.
		if (document.activeElement !== box) box.value = Number.isFinite(v) ? fmtNumber(v, 6) : '';
		range.value = String(sliderPosition(c, Number.isFinite(v) ? v : c.min, steps));
		range.style.setProperty('--fill', `${(100 * Number(range.value)) / steps}%`);
	};
	range.addEventListener('input', () => {
		const v = sliderValue(c, Number(range.value), steps);
		box.value = fmtNumber(v, 6);
		range.style.setProperty('--fill', `${(100 * Number(range.value)) / steps}%`);
		ctx.set(c.target, v, false, c.id);
	});
	range.addEventListener('change', () => ctx.set(c.target, sliderValue(c, Number(range.value), steps), true, c.id));
	box.addEventListener('change', () => {
		const v = parseNumber(box.value);
		if (v == null) { show(); return; }
		ctx.set(c.target, v, true, c.id);
		show();
	});
	box.addEventListener('keydown', (ev) => enterLeaves(ev, box));
	show();
	return { node, update: show };
}

function numberField(c, ctx) {
	const unit = c.target ? targetUnit(ctx.raw, c.target) : '';
	const box = el('input', {
		type: 'text', className: 'app-box app-box-wide', spellcheck: false, inputMode: 'decimal',
		'aria-label': c.label || describeTarget(c.target),
	});
	box.disabled = !c.target || !ctx.live;
	const bounds = [c.min != null ? `from ${fmtNumber(c.min)}` : null, c.max != null ? `to ${fmtNumber(c.max)}` : null]
		.filter(Boolean).join(' ');
	// The bounds beside the box rather than under it: a number field two rows
	// tall has room for one line under its name.
	const node = frame(c, ctx, inputHeading(c, ctx),
		el('span', { className: 'app-box-wrap' }, box, unit ? el('span', { className: 'app-unit' }, unit) : null,
			bounds ? el('span', { className: 'app-part-note' }, bounds) : null));
	const show = (next) => {
		ctx = next ?? ctx;
		const v = numberOf(ctx, c.target);
		if (document.activeElement !== box) box.value = Number.isFinite(v) ? fmtNumber(v, 8) : '';
	};
	box.addEventListener('change', () => {
		let v = parseNumber(box.value);
		if (v == null) { show(); return; }
		if (c.min != null) v = Math.max(c.min, v);
		if (c.max != null) v = Math.min(c.max, v);
		ctx.set(c.target, v, true, c.id);
		show();
	});
	box.addEventListener('keydown', (ev) => enterLeaves(ev, box));
	show();
	return { node, update: show };
}

/** What a drop-down or a set of option buttons offers: `[label, value]`. */
function choicesOf(c, ctx) {
	if (c.target?.kind === 'scenario') return (ctx.scenarios ?? []).map((s) => [s, s]);
	return (c.options ?? []).map((o) => [o.label || fmtNumber(o.value), o.value]);
}

function dropdown(c, ctx) {
	const select = el('select', { className: 'app-select', 'aria-label': c.label || describeTarget(c.target) });
	select.disabled = !c.target || !ctx.live;
	const node = frame(c, ctx, inputHeading(c, ctx), select);
	const show = (next) => {
		ctx = next ?? ctx;
		const choices = choicesOf(c, ctx);
		const now = ctx.valueOf(c.target);
		select.replaceChildren();
		let found = false;
		choices.forEach(([label, value], k) => {
			const on = value === now;
			found ||= on;
			select.append(el('option', { value: String(k), selected: on }, label));
		});
		// The model holds something none of the choices is: said, rather than
		// shown as the first choice, which it is not.
		if (!found) {
			select.prepend(el('option', { value: '', selected: true, disabled: true },
				now == null ? 'Choose…' : `${typeof now === 'number' ? fmtNumber(now) : now} (the model's)`));
		}
	};
	select.addEventListener('change', () => {
		const pick = choicesOf(c, ctx)[Number(select.value)];
		if (pick) ctx.set(c.target, pick[1], true, c.id);
	});
	show();
	return { node, update: show };
}

let radioGroups = 0;

function radio(c, ctx) {
	const group = el('div', { className: 'app-radios', role: 'radiogroup', 'aria-label': c.label || describeTarget(c.target) });
	const name = `app-radio-${++radioGroups}`;
	const node = frame(c, ctx, inputHeading(c, ctx), group);
	const show = (next) => {
		ctx = next ?? ctx;
		const now = ctx.valueOf(c.target);
		group.replaceChildren(...choicesOf(c, ctx).map(([label, value]) => {
			const input = el('input', { type: 'radio', name, checked: value === now });
			input.disabled = !c.target || !ctx.live;
			input.addEventListener('change', () => { if (input.checked) ctx.set(c.target, value, true, c.id); });
			return el('label', { className: 'app-radio-choice' }, input, el('span', {}, label));
		}));
	};
	show();
	return { node, update: show };
}

function toggle(c, ctx) {
	const input = el('input', { type: 'checkbox', className: 'app-switch-box', role: 'switch' });
	input.disabled = !c.target || !ctx.live;
	const label = el('label', { className: 'app-switch-row' }, input,
		el('span', { className: 'app-switch-track', 'aria-hidden': 'true' }), inputHeading(c, ctx));
	const node = frame(c, ctx, null, label);
	const onValue = () => (c.target?.kind === 'enabled' ? true : c.on);
	const offValue = () => (c.target?.kind === 'enabled' ? false : c.off);
	const show = (next) => {
		ctx = next ?? ctx;
		input.checked = ctx.valueOf(c.target) === onValue();
	};
	input.addEventListener('change', () => ctx.set(c.target, input.checked ? onValue() : offValue(), true, c.id));
	show();
	return { node, update: show };
}

const BUTTON_LABEL = { run: 'Run', sample: 'Run the spread', reset: 'Reset', keep: 'Keep this run' };
const BUTTON_TITLE = {
	run: 'Run the model at the values the controls hold',
	sample: 'Run the model many times at the controls, drawing the inputs that are uncertain, to see the spread of the results',
	reset: 'Put every control back to the value the model holds',
	keep: 'Keep the run on show, to set the next ones against it',
};

function button(c, ctx) {
	const label = c.label || BUTTON_LABEL[c.action];
	const b = el('button', { type: 'button', className: c.action === 'run' ? 'primary app-go' : 'app-go' }, label);
	b.disabled = !ctx.live;
	b.addEventListener('click', () => ctx.act(c.action));
	b.title = BUTTON_TITLE[c.action];
	return { node: frame(c, ctx, null, b), update: (next) => { ctx = next ?? ctx; } };
}

/**
 * The time on show, and the hand on it: a button that plays the run, a
 * slider over its output times by their order, and the time in words. The
 * slider of a page: what follows it is said under `clock` in `AppContext`.
 */
function timePart(c, ctx) {
	const name = c.label || 'Time';
	const play = el('button', { type: 'button', className: 'ghost app-time-play' });
	const range = el('input', {
		type: 'range', min: '0', max: '0', step: '1', value: '0', className: 'app-range app-time-range', 'aria-label': name,
	});
	// No live region: a run being played would be read out eleven times a second.
	const when = el('span', { className: 'app-time-when' });
	const node = frame(c, ctx,
		el('span', { className: 'app-part-row' }, el('span', { className: 'app-part-label' }, name), when),
		el('div', { className: 'app-time-row' }, play, range));
	const show = (next) => {
		ctx = next ?? ctx;
		const clock = ctx.clock;
		const ready = !!clock && clock.k >= 0;
		const last = ready ? clock.times - 1 : 0;
		range.disabled = !ctx.live || !ready || last < 1;
		play.disabled = range.disabled;
		if (range.max !== String(last)) range.max = String(last);
		const at = String(ready ? clock.k : 0);
		if (range.value !== at) range.value = at;
		range.style.setProperty('--fill', `${last ? (100 * Number(at)) / last : 0}%`);
		const said = ready ? `${fmtNumber(clock.time)} ${ctx.timeUnit}` : (ctx.results ? '' : 'after a run');
		if (when.textContent !== said) when.textContent = said;
		if (ready) range.setAttribute('aria-valuetext', said);
		else range.removeAttribute('aria-valuetext');
		const on = ready && clock.playing;
		play.textContent = on ? '❚❚' : '▶';
		// Named for a screen reader, and with no tooltip: what the part does is in the designer's (i).
		play.setAttribute('aria-label', on ? 'Pause' : 'Play');
		node.classList.toggle('is-waiting', !ready);
	};
	range.addEventListener('input', () => {
		ctx.clock?.set(Number(range.value));
		// Where the page had nothing to tell, the slider still says where it is.
		show();
	});
	play.addEventListener('click', () => ctx.clock?.play());
	show();
	return { node, update: show, tick: () => show() };
}

// --- outputs ---------------------------------------------------------------------------

/** What an output says in place of a picture it has nothing to draw with. */
function waiting(ctx, what = 'Results appear here once the model has run.') {
	return el('p', { className: 'app-part-empty' }, ctx.results ? 'Nothing to show.' : what);
}

function chartPart(c, ctx) {
	const host = el('div', { className: 'app-chart-host' });
	const legend = el('div', { className: 'app-legend legend' });
	const empty = el('p', { className: 'app-part-empty', hidden: true });
	const heading = outputHeading(c, ctx, c.series?.length ? c.series.map(seriesLabel).join(', ') : '');
	const note = el('span', { className: 'app-chart-note', hidden: true });
	const node = frame(c, ctx, heading, el('div', { className: 'app-chart-body' }, host, empty), note, legend);
	const chart = new TimeChart(host);
	chart.setDragPans(false);
	// A click on the plot, where the page has a time on show, takes it there.
	chart.onPick = (k) => { if (ctx.live) ctx.clock?.set(k); };
	const mark = () => chart.setMark(ctx.clock && ctx.clock.k >= 0 ? ctx.clock.k : null);
	const draw = (next) => {
		ctx = next ?? ctx;
		const r = ctx.results;
		const idx = seriesOf(c, r);
		empty.hidden = !!idx.length;
		empty.textContent = r ? 'Nothing to show.' : 'Results appear here once the model has run.';
		host.hidden = !idx.length;
		legend.replaceChildren();
		note.hidden = true;
		if (!idx.length) return;
		const labels = shortLabels(r.outputs, idx);
		// The spread, where the chart asks for it and there is a sample of the
		// app at the controls as they stand: the percentile bands behind each
		// line, and the realisations' mean as a line of its own beside it, in
		// the same colour and another pattern. Otherwise the chart says why
		// there is none rather than drawing lines that look like the whole of it.
		const wantSpread = c.spread === 'bands' || c.mean;
		const sample = wantSpread && ctx.sample?.ready ? ctx.sample : null;
		const series = [];
		idx.forEach((i, k) => {
			const label = r.outputs[i].label;
			series.push({
				label: labels[k], values: r.column(i), unit: r.outputs[i].unit ?? '', slot: k,
				bands: sample && c.spread === 'bands' ? sample.bands(label) : undefined,
			});
			const mean = sample && c.mean ? sample.curve(label, 'mean') : null;
			if (mean) series.push({ label: `${labels[k]} (mean)`, values: sample.onto(mean), unit: r.outputs[i].unit ?? '', slot: k, set: 1 });
		});
		if (wantSpread && !sample) {
			note.hidden = false;
			note.textContent = ctx.sample
				? 'The spread is of the controls as they were: run it again for these.'
				: 'The spread appears once it has been run: Run the spread.';
		} else if (sample) {
			note.hidden = false;
			note.textContent = `Spread of ${sample.iterations.toLocaleString()} realisations`
				+ (c.spread === 'bands' ? ': 5–95 and 25–75 percentiles behind each line' : '');
		}
		chart.setScales({ xLog: c.x_scale === 'log', yLog: c.y_scale === 'log' });
		chart.setData(r.t, series.slice(0, MAX_SERIES), { xLabel: `Time (${ctx.timeUnit})`, yLabel: commonUnit(r.outputs, idx) });
		mark();
		legend.hidden = !c.legend || series.length < 2;
		if (!legend.hidden) {
			series.forEach((s, k) => {
				const { color, set } = styleOf(s, k);
				const sw = el('span', { className: 'series-swatch legend-swatch' });
				sw.dataset.set = String(set);
				sw.style.setProperty('--swatch', `var(--series-${color + 1})`);
				legend.append(el('span', { className: 'legend-item' }, sw, s.label));
			});
		}
		// Drawn once the layout has settled too: a chart built into a box
		// that is not on the page yet has no size to draw at.
		if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => chart.draw());
	};
	draw();
	return { node, update: draw, tick: mark, destroy: () => chart.destroy(), redraw: () => chart.draw() };
}

/**
 * The curve a result reads of series `i`, and the times it is on: the run at
 * the controls, or -- where the part asks for one -- what the app's sample
 * made of it. Null where the part asks for a sample and there is none at the
 * controls as they stand: a percentile that showed the run's own number
 * instead would be a different number under the same name.
 */
function curveOf(c, ctx, i) {
	const r = ctx.results;
	const which = c.curve ?? 'run';
	if (which === 'run') return { t: r.t, values: r.column(i) };
	const s = ctx.sample;
	if (!s?.ready) return null;
	const values = s.curve(r.outputs[i].label, which);
	return values ? { t: s.t, values } : null;
}

/** The one number a value, a gauge or a bar reads off series `i`, or NaN. */
function oneNumber(c, ctx, i) {
	const cur = curveOf(c, ctx, i);
	return cur ? statistic(cur.t, cur.values, c.statistic, readAt(c, ctx)) : NaN;
}

/** A part that reads one number is read again when the time on show moves, where that is the time it reads at. */
const tickOf = (c, draw) => () => { if (c.statistic === 'now') draw(); };

/** Which curve a part reads, as a caption says it: nothing for the run itself. */
function curveCaption(c, ctx) {
	if ((c.curve ?? 'run') === 'run') return null;
	if (!ctx.sample?.ready) return ctx.sample ? 'the spread is of the controls as they were — run it again' : 'run the spread to see it';
	return `${CURVES[c.curve].toLowerCase()} of ${ctx.sample.iterations.toLocaleString()}`;
}

/** Whether a value is over a limit, which is what a limit is for. */
function overLimit(c, v) {
	return c.limit != null && Number.isFinite(v) && v > c.limit;
}

function valuePart(c, ctx) {
	const number = el('span', { className: 'app-value-number' });
	const unit = el('span', { className: 'app-value-unit' });
	const caption = el('span', { className: 'app-value-caption' });
	const node = frame(c, ctx, outputHeading(c, ctx, ''), el('div', { className: 'app-value-line' }, number, unit), caption);
	const head = node.querySelector('.app-part-label');
	const draw = (next) => {
		ctx = next ?? ctx;
		const r = ctx.results;
		const [i] = seriesOf(c, r);
		const o = i != null ? r.outputs[i] : null;
		if (!c.title) {
			head.textContent = o ? `${STATISTICS[c.statistic]} · ${o.label}`
				: (c.series?.[0] ? seriesLabel(c.series[0]) : COMPONENTS.value.name);
		}
		node.classList.remove('is-over', 'is-under');
		if (!o) {
			number.textContent = '—';
			unit.textContent = '';
			caption.textContent = r ? 'Nothing to show.' : 'Appears once the model has run.';
			return;
		}
		const v = oneNumber(c, ctx, i);
		number.textContent = fmtNumber(v, c.digits);
		unit.textContent = c.statistic === 'max_time' ? ctx.timeUnit : (o.unit ?? '');
		const parts = [];
		const cur = curveOf(c, ctx, i);
		if (c.statistic === 'max' && cur) {
			const when = statistic(cur.t, cur.values, 'max_time');
			if (Number.isFinite(when)) parts.push(`at ${fmtNumber(when)} ${ctx.timeUnit}`);
		} else if (c.statistic !== 'max_time') {
			parts.push(statCaption(c, ctx));
		}
		const which = curveCaption(c, ctx);
		if (which) parts.push(which);
		if (c.limit != null && c.statistic !== 'max_time' && Number.isFinite(v)) {
			const over = overLimit(c, v);
			node.classList.add(over ? 'is-over' : 'is-under');
			parts.push(`${over ? 'above' : 'below'} the limit of ${fmtNumber(c.limit)}`);
		}
		caption.textContent = parts.join(' · ');
	};
	draw();
	return { node, update: draw, tick: tickOf(c, draw) };
}

/** A round number at or above `v`: 1, 2 or 5 times a power of ten. */
function niceAbove(v) {
	if (!(v > 0)) return 1;
	const p = 10 ** Math.floor(Math.log10(v));
	for (const m of [1, 2, 5, 10]) if (m * p >= v) return m * p;
	return 10 * p;
}

/** Where a gauge's needle sits for a value, `0..1`, on its scale. */
export function gaugeFraction(v, lo, hi, scale) {
	if (!Number.isFinite(v)) return 0;
	if (scale === 'log' && lo > 0 && hi > lo) {
		if (!(v > 0)) return 0;
		return Math.min(1, Math.max(0, (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))));
	}
	if (!(hi > lo)) return 0;
	return Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
}

/** The span a gauge is drawn over: the one set, or one that holds the value and the limit. */
function gaugeSpan(c, v) {
	const top = Math.max(Number.isFinite(v) ? v : 0, c.limit ?? 0);
	let hi = c.max ?? niceAbove(top * (c.limit != null && top === c.limit ? 1.5 : 1.1));
	// On a logarithmic dial, three decades under the top -- or a decade under
	// the value or the limit, where either is further down, so that neither
	// sits on the end of the dial.
	const floor = () => {
		const low = [v, c.limit].filter((x) => Number.isFinite(x) && x > 0 && x < hi);
		return Math.min(hi / 1e3, ...low.map((x) => x / 10));
	};
	let lo = c.min ?? (c.scale === 'log' ? floor() : 0);
	if (!(hi > lo)) hi = lo + 1;
	if (c.scale === 'log' && !(lo > 0)) lo = floor();
	return { lo, hi };
}

/** Where a dial is drawn, in the units of its picture: 120 across and 70 down. */
export const GAUGE_DIAL = { W: 120, H: 70, R: 50, cx: 60, cy: 58 };

/**
 * The stretch of a dial from `f0` to `f1` of the way round, as an SVG path:
 * clockwise over the top of the circle about the dial's centre, from the left
 * end at 0 to the right end at 1.
 *
 * Half a circle at most, so never the *large* arc. An arc is given by its two
 * ends and its radius, which two circles pass through, and the large-arc flag
 * chooses between them. It was set for any stretch over half the dial, and
 * that drew a value past the middle on the other circle -- the long way round
 * from the left end, bulging out below and beside the track it was meant to
 * fill.
 */
export function gaugeArc(f0, f1, { R, cx, cy } = GAUGE_DIAL) {
	const p = (f) => {
		const a = Math.PI * (1 - f);
		return `${(cx + R * Math.cos(a)).toFixed(2)} ${(cy - R * Math.sin(a)).toFixed(2)}`;
	};
	return `M ${p(f0)} A ${R} ${R} 0 0 1 ${p(f1)}`;
}

function gauge(c, ctx) {
	const { W, H, R, cx, cy } = GAUGE_DIAL;
	const pic = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'app-gauge-pic', role: 'img' });
	const arc = (f0, f1) => gaugeArc(f0, f1);
	const track = svg('path', { d: arc(0, 1), class: 'app-gauge-track' });
	const fill = svg('path', { d: arc(0, 0.001), class: 'app-gauge-fill' });
	const tick = svg('line', { class: 'app-gauge-limit' });
	const text = svg('text', { x: cx, y: cy - 8, class: 'app-gauge-value', 'text-anchor': 'middle' });
	const lo = svg('text', { x: cx - R, y: cy + 11, class: 'app-gauge-end', 'text-anchor': 'middle' });
	const hi = svg('text', { x: cx + R, y: cy + 11, class: 'app-gauge-end', 'text-anchor': 'middle' });
	pic.append(track, fill, tick, text, lo, hi);
	const caption = el('span', { className: 'app-value-caption' });
	const node = frame(c, ctx, outputHeading(c, ctx, ''), pic, caption);
	const head = node.querySelector('.app-part-label');
	const draw = (next) => {
		ctx = next ?? ctx;
		const r = ctx.results;
		const [i] = seriesOf(c, r);
		const o = i != null ? r.outputs[i] : null;
		if (!c.title) head.textContent = o ? `${STATISTICS[c.statistic]} · ${o.label}` : (c.series?.[0] ? seriesLabel(c.series[0]) : COMPONENTS.gauge.name);
		const v = o ? oneNumber(c, ctx, i) : NaN;
		const span = gaugeSpan(c, v);
		const f = gaugeFraction(v, span.lo, span.hi, c.scale);
		fill.setAttribute('d', arc(0, Math.max(0.001, f)));
		node.classList.toggle('is-over', overLimit(c, v));
		text.textContent = o ? fmtNumber(v, 3) : '—';
		lo.textContent = fmtNumber(span.lo, 3);
		hi.textContent = fmtNumber(span.hi, 3);
		const lf = c.limit != null ? gaugeFraction(c.limit, span.lo, span.hi, c.scale) : null;
		tick.style.display = lf == null ? 'none' : '';
		if (lf != null) {
			const a = Math.PI * (1 - lf);
			tick.setAttribute('x1', (cx + (R - 9) * Math.cos(a)).toFixed(2));
			tick.setAttribute('y1', (cy - (R - 9) * Math.sin(a)).toFixed(2));
			tick.setAttribute('x2', (cx + (R + 7) * Math.cos(a)).toFixed(2));
			tick.setAttribute('y2', (cy - (R + 7) * Math.sin(a)).toFixed(2));
		}
		pic.setAttribute('aria-label', o ? `${o.label}: ${fmtNumber(v)} ${c.statistic === 'max_time' ? ctx.timeUnit : o.unit ?? ''}` : 'No value yet');
		const unit = c.statistic === 'max_time' ? ctx.timeUnit : o?.unit;
		caption.textContent = o
			? [unit, statCaption(c, ctx), curveCaption(c, ctx), c.limit != null ? `limit ${fmtNumber(c.limit)}` : null].filter(Boolean).join(' · ')
			: (r ? 'Nothing to show.' : 'Appears once the model has run.');
	};
	draw();
	return { node, update: draw, tick: tickOf(c, draw) };
}

function bars(c, ctx) {
	const list = el('div', { className: 'app-bars-list', role: 'list' });
	const foot = el('span', { className: 'app-value-caption' });
	const node = frame(c, ctx, outputHeading(c, ctx, ''), list, foot);
	const head = node.querySelector('.app-part-label');
	const draw = (next) => {
		ctx = next ?? ctx;
		const r = ctx.results;
		const idx = seriesOf(c, r);
		if (!c.title) head.textContent = c.series?.length ? `${STATISTICS[c.statistic]} · ${c.series.map(seriesLabel).join(', ')}` : COMPONENTS.bars.name;
		list.replaceChildren();
		if (!idx.length) { list.append(waiting(ctx)); foot.textContent = ''; return; }
		const labels = shortLabels(r.outputs, idx);
		let rows = idx.map((i, k) => ({ i, k, label: labels[k], v: oneNumber(c, ctx, i) }));
		if (c.sort) rows = [...rows].sort((a, b) => (Number.isFinite(b.v) ? b.v : -Infinity) - (Number.isFinite(a.v) ? a.v : -Infinity));
		const finite = rows.map((x) => x.v).filter((v) => Number.isFinite(v));
		const top = finite.length ? Math.max(...finite.map(Math.abs)) : 0;
		const logFloor = (() => {
			const pos = finite.filter((v) => v > 0);
			if (!pos.length) return 0;
			// Six decades under the largest at most, or the bars of a model
			// whose smallest result is 1e-30 would all be the same length.
			return Math.max(Math.log10(Math.min(...pos)), Math.log10(Math.max(...pos)) - 6) - 0.5;
		})();
		const share = (v) => {
			if (!Number.isFinite(v) || !top) return 0;
			if (c.scale === 'log') {
				if (!(v > 0)) return 0;
				const hiL = Math.log10(top);
				return Math.max(0.02, (Math.log10(v) - logFloor) / (hiL - logFloor || 1));
			}
			return Math.abs(v) / top;
		};
		for (const row of rows) {
			const { color } = styleOf({}, row.k);
			const bar = el('span', { className: 'app-bar' });
			bar.style.setProperty('--bar', `${(100 * Math.min(1, share(row.v))).toFixed(2)}%`);
			bar.style.setProperty('--swatch', `var(--series-${color + 1})`);
			list.append(el('div', { className: 'app-bar-row', role: 'listitem' },
				el('span', { className: 'app-bar-label', title: r.outputs[row.i].label }, row.label),
				el('span', { className: 'app-bar-track' }, bar),
				el('span', { className: 'app-bar-value' }, fmtNumber(row.v, 3))));
		}
		const unit = c.statistic === 'max_time' ? ctx.timeUnit : commonUnit(r.outputs, idx);
		foot.textContent = [unit, c.statistic === 'at' || c.statistic === 'now' ? statCaption(c, ctx) : null,
			curveCaption(c, ctx), c.scale === 'log' ? 'logarithmic' : null].filter(Boolean).join(' · ');
	};
	draw();
	return { node, update: draw, tick: tickOf(c, draw) };
}

function table(c, ctx) {
	const wrap = el('div', { className: 'app-table-wrap' });
	const node = frame(c, ctx, outputHeading(c, ctx, c.series?.length ? c.series.map(seriesLabel).join(', ') : ''), wrap);
	/** What is drawn: the table's own times, its columns, the body they are rows of, and the row of the time on show. */
	let drawn = null;
	const rowAt = (time, cols) => el('tr', {},
		el('th', { scope: 'row' }, fmtNumber(time)),
		...cols.map((col) => el('td', {}, col ? fmtNumber(valueAt(col.t, col.values, time), 4) : '—')));
	/**
	 * The time on show, among the rows: the row at it marked, or a row put
	 * in for it (`tableRows`). The table's own rows stay as they are, so a
	 * step of the time is one row changed, however long the table.
	 */
	const mark = (follow = false) => {
		if (!drawn) return;
		const { times, cols, body } = drawn;
		if (drawn.now) {
			if (drawn.put) drawn.now.remove();
			else {
				drawn.now.classList.remove('is-now');
				drawn.now.removeAttribute('aria-current');
			}
			drawn.now = null;
		}
		const rows = tableRows(times, shownTime(ctx));
		const at = rows.findIndex((row) => row.now);
		if (at < 0) return;
		drawn.put = rows.length > times.length;
		if (drawn.put) {
			drawn.now = rowAt(rows[at].time, cols);
			body.insertBefore(drawn.now, body.children[at] ?? null);
		} else drawn.now = body.children[at];
		drawn.now.classList.add('is-now');
		drawn.now.setAttribute('aria-current', 'true');
		if (follow) inSight();
	};
	/**
	 * The row of the time on show, kept in sight in the table's own box, which
	 * scrolls: never by scrolling the page. Measured in the window's pixels and
	 * scrolled in the box's own, which on a page drawn larger are fewer; and
	 * inside the box's scrollbars, since a table wider than its part scrolls
	 * across too, and a row over the bar along its foot is not in sight.
	 */
	const inSight = () => {
		if (!drawn?.now || !wrap.isConnected) return;
		const box = wrap.getBoundingClientRect();
		const row = drawn.now.getBoundingClientRect();
		const head = drawn.body.parentNode.tHead?.getBoundingClientRect().height ?? 0;
		const z = cssZoom(wrap);
		const top = box.top + wrap.clientTop * z + head;
		const bottom = box.top + (wrap.clientTop + wrap.clientHeight) * z;
		if (row.top < top) wrap.scrollTop -= (top - row.top) / z;
		else if (row.bottom > bottom) wrap.scrollTop += (row.bottom - bottom) / z;
	};
	const draw = (next) => {
		ctx = next ?? ctx;
		const r = ctx.results;
		const idx = seriesOf(c, r);
		wrap.replaceChildren();
		drawn = null;
		if (!idx.length) { wrap.append(waiting(ctx)); return; }
		const times = c.times?.length ? c.times : tableTimes(r.t, c.rows);
		// Each column the curve the table reads, on its own times; none where
		// it asks for a sample there is not.
		const cols = idx.map((i) => curveOf(c, ctx, i));
		const which = curveCaption(c, ctx);
		const labels = shortLabels(r.outputs, idx);
		const t = el('table', { className: 'app-table-grid' });
		t.append(el('thead', {}, el('tr', {},
			el('th', { scope: 'col' }, `Time (${ctx.timeUnit})`),
			...idx.map((i, k) => el('th', { scope: 'col', title: r.outputs[i].label }, labels[k],
				r.outputs[i].unit ? el('span', { className: 'app-unit' }, ` ${r.outputs[i].unit}`) : null)))));
		const body = el('tbody');
		for (const time of times) body.append(rowAt(time, cols));
		t.append(body);
		wrap.append(t);
		if (which) wrap.append(el('p', { className: 'app-value-caption app-table-note' }, which));
		drawn = { times, cols, body, now: null, put: false };
		mark();
		// A table drawn again starts at its head, and the first time it is drawn it is on no page yet.
		if (wrap.isConnected) inSight();
		else requestAnimationFrame(inSight);
	};
	draw();
	return { node, update: draw, tick: () => mark(true) };
}

function text(c, ctx) {
	const body = el('div', { className: `app-textbody is-${c.style} is-${c.align}` });
	// Read here, so that nothing drawn keeps the context: see `buildComponent`.
	const live = !!ctx.live;
	const fill = () => {
		body.replaceChildren(renderMarkdown(c.text || (live ? '' : 'Text — write it under Properties.')));
		// The Help tab's headings carry ids to be linked to; here they would
		// only be ids a model file chose, on a page that has its own.
		for (const n of body.querySelectorAll('[id]')) n.removeAttribute('id');
	};
	fill();
	return { node: frame(c, ctx, null, body), update: () => {} };
}

// --- parts that hold parts, and pictures --------------------------------------------------

/**
 * The parts of one grid of a container, drawn into `grid` in the order the
 * page is read in (see `stackOrder`), each a widget of its own.
 */
function childWidgets(list, ctx, grid) {
	const out = [];
	for (const child of stackOrder(list)) {
		const w = buildComponent(child, ctx);
		grid.append(gridItem(child, w.node));
		out.push(w);
	}
	return out;
}

/** A container's grid: one row under its title or its tabs, the rest its own. */
function innerGrid(c) {
	const grid = el('div', { className: 'app-grid app-inner-grid' });
	grid.style.setProperty('--rows', String(Math.max(1, c.h - 1)));
	return grid;
}

/** What a container gives the page: its parts brought up to date, redrawn and let go together. */
function containerWidget(node, kids) {
	return {
		node,
		update: (next) => { for (const k of kids()) k.update?.(next); },
		tick: () => { for (const k of kids()) k.tick?.(); },
		destroy: () => { for (const k of kids()) k.destroy?.(); },
		redraw: () => { for (const k of kids()) k.redraw?.(); },
	};
}

function panelPart(c, ctx) {
	const grid = innerGrid(c);
	const kids = childWidgets(c.components, ctx, grid);
	const head = el('div', { className: 'app-part-head app-container-head' },
		c.title ? el('span', { className: 'app-part-label' }, c.title) : null);
	const node = frame(c, ctx, null, head, grid);
	return containerWidget(node, () => kids);
}

/** Which tab of each set is showing, for as long as the page is open. */
const shownTab = new Map();

function tabsPart(c, ctx) {
	const strip = el('div', { className: 'app-tab-strip', role: 'tablist' });
	const grid = innerGrid(c);
	let kids = [];
	let cur = ctx;
	const show = () => {
		const at = Math.min(shownTab.get(c.id) ?? 0, c.tabs.length - 1);
		for (const k of kids) k.destroy?.();
		grid.replaceChildren();
		strip.replaceChildren(...c.tabs.map((t, i) => {
			const b = el('button', {
				type: 'button', role: 'tab', className: `app-tab${i === at ? ' is-on' : ''}`, 'aria-selected': String(i === at),
			}, t.name);
			b.addEventListener('click', () => {
				if (i === at) return;
				shownTab.set(c.id, i);
				show();
			});
			return b;
		}));
		kids = childWidgets(c.tabs[at].components, cur, grid);
	};
	show();
	const node = frame(c, ctx, null, strip, grid);
	const w = containerWidget(node, () => kids);
	const update = w.update;
	w.update = (next) => { cur = next ?? cur; update(next); };
	return w;
}

/**
 * A scene of the model with the run on it (./sceneview.js): the shapes of
 * the scene the part names, in the view it names, and the strip the time is
 * moved from. Before a run it is the scene alone, which is how it is placed.
 */
function scenePart(c, ctx) {
	const view = new SceneView({ state: ctx.viewOf?.(c.id) ?? {} });
	const node = frame(c, ctx, outputHeading(c, ctx, c.scene), view.el);
	const draw = (next) => {
		ctx = next ?? ctx;
		const scene = c.scene ? findScene(readScenes(ctx.raw), c.scene) : null;
		view.show({
			shapes: scene?.shapes ?? [],
			// Under the plan, where the scene has a map.
			map: scene?.map ?? null,
			view: c.view,
			from: c.from,
			// The shapes a picture in three dimensions opens without, and those it opens seen through.
			hidden: c.hidden ?? [],
			through: c.see_through ?? null,
			cut: c.cut,
			cutAxis: c.cut_axis,
			per: c.per,
			scale: c.scale,
			// The hue what is held is drawn in.
			colourScale: c.colour_scale ?? 'blue',
			nuclide: c.nuclide,
			at: c.at,
			labels: c.labels,
			key: c.key,
			// Its heights drawn so many times as long as its lengths across.
			stretch: c.stretch ?? 1,
			// All its arrows, or only the largest so many.
			arrowsMost: c.arrows_most ?? 0,
			arrows: c.arrows,
			// At the time on show, at several times side by side, or the peaks.
			shows: c.shows,
			times: c.times,
			// Of the run, or of the app's sample of the spread.
			curve: c.curve,
			limit: c.limit,
			sample: ctx.sample ?? null,
			// Or of the difference from a run kept beside it.
			against: c.against,
			beside: ctx.beside ?? [],
			results: ctx.results,
			timeUnit: ctx.timeUnit,
			name: c.title || c.scene,
			// Whose reading of what moves between the shapes it is: see `readingOf` in ./app.js.
			user: c.id,
			// The time of its page, where the page has one: the picture is at
			// it, and its own slider is put away.
			clock: ctx.clock ?? null,
		});
	};
	draw();
	return { node, update: draw, tick: () => view.tick(), destroy: () => view.destroy(), redraw: () => view.redraw() };
}

/** What a Profile part is called where it has no title: its chain, or the blocks it lists. */
function profileName(c, ctx) {
	if (c.chain) {
		const chain = chainOf(ctx.raw, c.chain.block);
		return chain?.kind === 'transport' ? chain.path : c.chain.block;
	}
	return (c.series ?? []).map(seriesLabel).join(', ');
}

/**
 * A chain of the model by place with the run on it (./profileview.js): the
 * curve of what each place along it holds, or the map of a far-field path,
 * and the strip the time is moved from. Before a run it is an empty picture.
 */
function profilePart(c, ctx) {
	const view = new ProfileView({ state: ctx.viewOf?.(c.id) ?? {} });
	const node = frame(c, ctx, outputHeading(c, ctx, profileName(c, ctx)), view.el);
	const head = node.querySelector('.app-part-label');
	const draw = (next) => {
		ctx = next ?? ctx;
		const name = c.title || profileName(c, ctx) || COMPONENTS.profile.name;
		if (!c.title) head.textContent = name;
		view.show({
			chain: c.chain?.block ?? null,
			series: c.series,
			view: c.view,
			what: c.what,
			per: c.per,
			scale: c.scale,
			// The hue what is held is drawn in.
			colourScale: c.colour_scale ?? 'blue',
			depthScale: c.depth_scale,
			length: c.length,
			lengthUnit: c.length_unit,
			times: c.times,
			nuclide: c.nuclide,
			at: c.at,
			results: ctx.results,
			timeUnit: ctx.timeUnit,
			name,
			user: c.id,
			// The time of its page, where the page has one: the picture is at
			// it, and its own slider is put away.
			clock: ctx.clock ?? null,
		});
	};
	draw();
	return { node, update: draw, tick: () => view.tick(), destroy: () => view.destroy(), redraw: () => view.redraw() };
}

function image(c, ctx) {
	const pic = c.src
		? el('img', { className: `app-image is-${c.fit}`, src: c.src, alt: c.alt || '', decoding: 'async', draggable: false })
		: el('div', { className: 'app-image-empty' }, ctx.live ? '' : 'No picture yet: choose one in its settings, or drop one here.');
	return {
		node: frame(c, ctx, null, pic, c.caption ? el('span', { className: 'app-image-caption' }, c.caption) : null),
		update: () => {},
	};
}

const BUILDERS = {
	slider, number: numberField, dropdown, radio, switch: toggle, button, time: timePart,
	chart: chartPart, value: valuePart, gauge, bars, table, scene: scenePart, profile: profilePart,
	panel: panelPart, tabs: tabsPart, text, image,
};

/** An update that changes nothing, and keeps nothing of where it was made. */
const NO_UPDATE = () => {};

/**
 * Draws one component.
 *
 * What a part is handed holds the run on show, the runs beside it and the
 * app's sample of the spread, so each of its closures takes the context each
 * update hands it (`ctx = next ?? ctx`), and none keeps the one it was drawn
 * with: one that did kept that run whole after the page had moved on to the
 * next -- on an assessment, a quarter of a gigabyte of series read.
 *
 * @param {object} c  the component, as ../domain/apps.js reads it
 * @param {AppContext} ctx
 * @returns {{node: HTMLElement, update: (ctx?: AppContext) => void, tick?: () => void, destroy?: () => void, redraw?: () => void}}
 *   `tick` where the part follows the time on show: called when that moves
 */
export function buildComponent(c, ctx) {
	const make = BUILDERS[c.type];
	let out;
	try {
		out = make ? make(c, ctx) : { node: el('div', { className: 'app-part' }), update: () => {} };
	} catch (e) {
		// One part that cannot be drawn is said, where it would have been,
		// and the rest of the page is drawn around it: thrown on, it left the
		// running app a blank window.
		return {
			node: el('div', { className: `app-part app-${c.type} has-problem`, 'data-id': c.id },
				el('p', { className: 'app-part-problem' }, `This part could not be drawn: ${e?.message ?? e}`)),
			update: NO_UPDATE,
		};
	}
	out.node.dataset.id = c.id;
	const draw = out.update;
	out.update = (next) => {
		ctx = next ?? ctx;
		draw(next);
		showProblem(out.node, c, ctx);
	};
	return out;
}
