/**
 * A parameter sweep: which values of what, and the outputs drawn against them.
 *
 * Two windows over ../domain/sweep.js, which is where a row of values is worked
 * out and where the runs are laid along it. The first asks for one input, or
 * two, with the values of each, and says what the runs will cost before any is
 * made. The second draws the answer two ways -- an output against the input it
 * was swept over, and its curves over time, one for each value -- beside a table
 * of the same numbers; and from either of them the model can be run at one of
 * the values, or be given it.
 *
 * The runs stay in the worker that made them. Another output, another reading
 * and the curves over time are asked for there, and nothing is run again.
 */

import { el } from './parts.js';
import { openModal } from './modal.js';
import { menuButton } from './menu.js';
import { oneOf } from './oneof.js';
import { coresRow } from './cores.js';
import { costLine } from './probdialog.js';
import { endpointsRow, questions, readingRows, runsFoot, setupFoot } from './sensdialog.js';
import { fmtStat } from './distdialog.js';
import { dialogInfo } from './dialoginfo.js';
import { commaNote, readNumber, readNumberList, typedText } from './readnum.js';
import { TimeChart, chartColours, lineLook, paintSwatch, pointSwatch } from './chart.js';
import { identityStyle, indexOrder } from './chartplan.js';
import { LINE_CONTRAST, contrast, luminance, parseColor } from './linestyles.js';
import { rampGradient, rampOf, tintAt } from './holdings.js';
import { PICTURE_KINDS, copyItem } from './picture.js';
import { csvCell } from '../io/csv.js';
import { toTSV } from './tableviews.js';
import {
	LEVEL, MOST_SECOND, MOST_VALUES, SPACINGS, SWEEP_STATS, SWEEP_STAT_LABEL, amongIts, axisValues, inText, layOut,
	recordOf, rowOf, runsOf, sameNumber, saysAgainst, saysAt, saysMany, saysValues, settingsAt, spanOf, spreadOf, sweepCells,
	unsureOf,
} from '../domain/sweep.js';

/** How many indices of a list are drawn beside each other: the largest of more. */
const MOST_BESIDE = 32;

/** How many curves are named one by one, on screen and in a picture; more are read off a scale. */
const NAMED = 8;

/** A number of the model's, as a sentence has it. */
const amount = (v, unit = '') => `${inText(Number(Number(v).toPrecision(6)))}${unit ? ` ${unit}` : ''}`;

// --- asking for one ------------------------------------------------------------

/** What the model has of an input, and where its distribution lies. */
function ownWords(input) {
	if (input.every) return `The model’s own ${input.count} values of ${input.name}, each times the same factor.`;
	const own = `The model has ${amount(input.value, input.unit)}.`;
	const [low, high] = spanOf(input.spec);
	return Number.isFinite(low) && Number.isFinite(high)
		? `${own} Its distribution has ${amount(Number(low.toPrecision(3)))} at its 1st percentile and ${
			amount(Number(high.toPrecision(3)))} at its 99th.` : own;
}

/**
 * @param {object} opts
 * @param {Array} opts.inputs   what can be swept, from `sweepInputs`
 * @param {{keys: string[], rows: object[]}} opts.setup  what is asked for, from
 *   `setupFrom`; changed in place, so that it is there the next time
 * @param {number|null} opts.lastSolveMs
 * @param {(runs: number) => number} opts.workers  how many cores the tool gives so many runs
 * @param {number|null} [opts.cores]  the reader's own number, or null for that
 * @param {string[]} opts.endpoints
 * @param {(choice: {axes: object[], record: object, blocks: string[]|null, cores: number|null}) => void} opts.onRun
 */
export function openSweepSetup({
	inputs, setup, lastSolveMs = null, workers = () => 1, cores: chosen = null, endpoints = [], onRun,
}) {
	const by = new Map(inputs.map((i) => [i.key, i]));
	const keyOf = new Map(inputs.map((i) => [i.label, i.key]));
	let chosenCores = chosen;
	let onlyEndpoints = endpoints.length > 0;

	/** Each input with its row, and the values that comes to or why it has none. */
	const axesNow = () => setup.keys.map((key, n) => {
		const input = by.get(key);
		const row = rowOf(setup, n, input);
		return {
			input, row,
			...axisValues(row, { read: readNumber, readList: readNumberList, most: n ? MOST_SECOND : MOST_VALUES }),
		};
	});

	/** One input's part of the form, and `say`, which puts right what it says of the values as they are typed. */
	const axisBox = ({ input, row }, n, changed) => {
		const two = setup.keys.length > 1;
		const name = two ? (n ? 'Second input' : 'First input') : 'Input';
		const other = by.get(setup.keys[1 - n]);
		const free = inputs.filter((i) => i.key === input.key || !other || !sameNumber(i, other));
		const pick = oneOf(input.label, free.map((i) => i.label), (label) => {
			setup.keys[n] = keyOf.get(label);
			modal.refresh();
		}, {
			label: name, title: 'Which input', noun: 'input',
			about: free.map((i) => ({
				label: i.label, kind: i.every ? 'every index' : 'one value',
				unit: i.every ? `${i.count} values` : amount(i.value, i.unit),
			})),
		});

		const how = el('select', { 'aria-label': `${name}: values` },
			...Object.entries(SPACINGS).map(([id, text]) => el('option', { value: id, selected: id === row.spacing }, text)));
		how.addEventListener('change', () => {
			// A list begins as the row it takes the place of.
			if (how.value === 'list' && !row.list.trim()) row.list = axesNow()[n].values.map(inText).join(', ');
			row.spacing = how.value;
			modal.refresh();
		});

		const said = el('p', { className: 'sweep-said', 'aria-live': 'polite' });
		const comma = el('p', { className: 'hint sweep-comma', hidden: true });
		const typed = (field, what, props = {}) => {
			const box = el(props.rows ? 'textarea' : 'input', {
				...(props.rows ? {} : { type: 'text' }), value: row[field], spellcheck: false, 'aria-label': `${name}: ${what}`,
				...props, className: `mono ${props.className ?? ''}`,
			});
			box.addEventListener('input', () => { row[field] = box.value; changed(); });
			box.addEventListener('change', () => {
				const note = field === 'list' ? null : commaNote(box.value);
				comma.textContent = note ?? '';
				comma.hidden = !note;
				if (field !== 'list') { box.value = typedText(box.value); row[field] = box.value; changed(); }
			});
			return box;
		};
		const unit = input.every ? 'times the model’s own' : input.unit;
		const values = row.spacing === 'list'
			? el('div', { className: 'pdf-row pdf-row-wide pdf-row-tall' }, el('label', {}, 'Which'),
				el('div', { className: 'sweep-list' }, typed('list', 'the list of values', { rows: 2 }),
					unit ? el('span', { className: 'unit' }, unit) : null))
			: el('div', { className: 'pdf-row pdf-row-wide is-line sweep-row' }, el('label', {}, 'From'),
				typed('from', 'from'), el('span', {}, 'to'), typed('to', 'to'),
				unit ? el('span', { className: 'unit' }, unit) : null,
				el('span', { className: 'sweep-many' }, 'in', typed('points', 'how many values', { className: 'sweep-n' }), 'values'));

		const drop = el('button', { type: 'button', className: 'ghost', hidden: !n }, 'Remove');
		drop.addEventListener('click', () => { setup.keys.length = 1; modal.refresh(); });
		const node = el('div', { className: 'sweep-axis', role: 'group', 'aria-label': `${name} and its values` },
			two ? el('div', { className: 'sweep-head' },
				el('b', {}, n ? 'A line for each value of' : 'Along the axis'), drop) : null,
			el('div', { className: 'pdf-row pdf-row-wide' }, el('label', {}, 'Input'), pick),
			el('p', { className: 'hint sweep-own' }, ownWords(input)),
			el('div', { className: 'pdf-row pdf-row-wide' }, el('label', {}, 'Values'), how),
			values, said, comma);
		const say = (a) => {
			said.textContent = a.why || saysValues(a.values);
			said.classList.toggle('is-wrong', !!a.why);
		};
		return { node, say };
	};

	const modal = openModal({
		info: dialogInfo('sweep'),
		title: 'Parameter sweep',
		subtitle: 'The model run at each of a row of values, the rest of it held at its own',
		form: true,
		build: (body) => {
			const axes = axesNow();
			const boxes = axes.map((a, n) => axisBox(a, n, () => say()));
			body.append(...boxes.map((b) => b.node));
			if (axes.length < 2 && inputs.some((i) => !sameNumber(i, axes[0].input))) {
				const more = el('button', { type: 'button', className: 'ghost' }, 'Vary a second input with it');
				more.addEventListener('click', () => {
					// The one there was, or the next in the list that is another number.
					const at = inputs.indexOf(axes[0].input);
					const last = Object.keys(setup.rows[1]).map((key) => by.get(key)).filter(Boolean);
					const next = [...last.reverse(), ...inputs.slice(at), ...inputs].find((i) => !sameNumber(i, axes[0].input));
					setup.keys[1] = next.key;
					modal.refresh();
				});
				body.append(el('div', { className: 'pdf-row pdf-row-wide is-line sweep-more' }, more));
			}

			const summary = el('div', { className: 'prob-summary' });
			const go = el('button', { type: 'button', className: 'primary' }, 'Run');
			function say() {
				const now = axesNow();
				now.forEach((a, n) => boxes[n].say(a));
				const ready = now.every((a) => a.values.length);
				go.disabled = !ready;
				if (!ready) {
					summary.replaceChildren(el('p', { className: 'hint' }, 'What it comes to is said here when there are values to run.'));
					return;
				}
				const runs = runsOf(now);
				const [a, b] = now.map(({ input, values }) => saysMany({ ...input, values }));
				summary.replaceChildren(
					el('p', {}, el('b', {}, `${runs.toLocaleString('en')} runs`), ' — one with everything at the model’s own values, then ',
						b ? `each of the ${a} at each of the ${b}.` : 'one for each value.'),
					costLine(lastSolveMs, runs, chosenCores ?? workers(runs)));
			}
			say();

			body.append(coresRow({
				auto: workers(Math.max(2, runsOf(axes))), value: chosenCores,
				onChange: (n) => { chosenCores = n; modal.refresh(); },
			}));
			if (endpoints.length) body.append(endpointsRow(endpoints, onlyEndpoints, (on) => { onlyEndpoints = on; }));
			body.append(summary);
			go.addEventListener('click', () => {
				const now = axesNow();
				if (!now.every((a) => a.values.length)) return;
				modal.close();
				onRun({
					axes: now.map(({ input, row, values }) => ({
						key: input.key, name: input.name, every: input.every, unit: input.unit, spacing: row.spacing, values,
					})),
					record: recordOf(now, readNumber),
					blocks: onlyEndpoints ? endpoints : null, cores: chosenCores,
				});
			});
			body.append(setupFoot(go, () => modal.close()));
		},
	});
	return modal;
}

// --- the answer ----------------------------------------------------------------

/** Whether positive numbers span a factor of ten, which a logarithmic axis is for. */
function wantsLog(values) {
	let [lo, hi] = [Infinity, -Infinity];
	for (const v of values) {
		if (!Number.isFinite(v)) continue;
		lo = Math.min(lo, v);
		hi = Math.max(hi, v);
	}
	return lo > 0 && hi / lo >= 10;
}

/**
 * The colours of values in order: one hue, the larger the further from the
 * surface it is drawn on. The ramp begins where a line of it can be seen there.
 */
function shades() {
	const c = chartColours(document.documentElement);
	const style = getComputedStyle(document.documentElement);
	const ramp = rampOf([1, 2, 3, 4, 5].map((i) => style.getPropertyValue(`--held-${i}`).trim()));
	const under = parseColor(c.surface);
	const floor = under && luminance(under) < 0.2 ? LINE_CONTRAST.dark : LINE_CONTRAST.light;
	const seen = under ? ramp.findIndex(({ fill }) => contrast(parseColor(fill), under) >= floor) : 0;
	const used = ramp.slice(Math.max(0, seen));
	return { colours: c, ramp: used, of: (n, many) => tintAt(used, many > 1 ? n / (many - 1) : 0.7).fill };
}

/** Every `n`th of so many, the first and the last among them, for no more than `most` names. */
function fewOf(many, most) {
	if (many <= most) return Array.from({ length: many }, (_, i) => i);
	return Array.from({ length: most }, (_, i) => Math.round((i * (many - 1)) / (most - 1)));
}

/**
 * @param {object} opts
 * @param {object[]} opts.outputs   the series the runs kept, as the worker describes them
 * @param {Array<{key: string, name: string, value: number}>} opts.variables  the
 *   parameters' values as the model had them when it was swept
 * @param {Float64Array} opts.t
 * @param {number} opts.points      how many runs it was
 * @param {object} opts.stats       the runs' statistics, `sweep` among them
 * @param {object} opts.answer      from the worker: `{indices, stat, at, y, curves}`
 * @param {object} opts.look        what is shown and how, changed in place, so
 *   that the window opens again as it was left
 * @param {string} opts.timeUnit
 * @param {{xLog: boolean, yLog: boolean}} opts.logs  the scales the page's chart has
 * @param {string} opts.name        the model's, for a file's
 * @param {boolean} [opts.stale]    the model has changed since the runs were made
 * @param {(ask: {indices: number[], stat: string, at: number, curves: boolean}) => void} opts.onAsk
 * @param {(settings: Array<{key: string, value: number}>) => void} opts.onTry   run the model at these
 * @param {(settings: Array, label: string) => void} opts.onTake  and give them to it
 * @param {(chart: TimeChart, kind: string, name: string) => void} opts.onPicture
 * @param {(name: string, text: string) => void} opts.onSave   a CSV file
 * @param {(text: string, what: string) => void} opts.onCopy
 * @param {() => void} [opts.onClose]
 */
export function openSweepResult({
	outputs = [], variables = [], t, points, stats, answer, look, timeUnit = 'year', logs = { xLog: true, yLog: true },
	name = '', stale = false, onAsk, onTry, onTake, onPicture, onSave, onCopy, onClose,
}) {
	const { axes, own, rtol } = stats.sweep;
	const unsure = unsureOf(rtol);
	const [first, second] = axes;
	const lay = layOut(axes, own);
	const order = indexOrder(outputs);
	const labels = outputs.map((o) => o.label);
	const inRow = own[0] >= lay.x[0] && own[0] <= lay.x[lay.x.length - 1];
	const what = first.every ? `factor on ${first.name}` : `${first.key}${first.unit ? ` (${first.unit})` : ''}`;
	// What is asked about, which the controls show, and the answer there is,
	// which is what is drawn: the two are apart for as long as one is on its way.
	let now = { index: answer.indices[0], stat: answer.stat, at: answer.at };
	let got = answer;
	let gone = false;
	Object.assign(look, {
		over: 'input', every: false, line: 0, x: null, y: null, tx: logs.xLog, ty: logs.yLog, pick: null, ...look,
	});
	// The value picked: its place along the row, and its line.
	let { pick } = look;

	const host = el('div', { className: 'sweep-chart' });
	const chart = new TimeChart(host);
	chart.canvas.setAttribute('role', 'img');
	// The lines are named under it too, so a narrow one keeps its width for them.
	chart.hasLegend = true;
	const asked = questions(onAsk);

	const wanted = () => {
		const among = look.every && !second && look.over === 'input' ? amongIts(outputs, now.index) : null;
		return { indices: among?.indices ?? [now.index], stat: now.stat, at: now.at, curves: look.over === 'time' };
	};
	const inHand = (w) => got.stat === w.stat && (w.stat !== 'at' || got.at === w.at)
		&& w.indices.every((i) => got.indices.includes(i)) && (!w.curves || (!!got.curves && got.indices[0] === w.indices[0]));
	/** Something else is to be shown: at once, or when it has been read off the runs. */
	const show = (change = {}) => {
		now = { ...now, ...change };
		const w = wanted();
		if (inHand(w)) draw(); else if (!gone) asked.ask(w);
	};

	/** The lines there are to draw, whichever way they are drawn: each with a value for every place along the row. */
	const linesNow = () => {
		const w = wanted();
		const indices = inHand(w) ? w.indices : got.indices;
		const read = (i, run) => got.y[got.indices.indexOf(i)][run];
		if (second) {
			const [i] = indices;
			return {
				indices, list: null,
				lines: lay.lines.map((l) => ({ label: saysAt(second, l.value), values: l.runs.map((run) => read(i, run)), own: read(i, 0) })),
			};
		}
		const { runs } = lay.lines[0];
		const lines = indices.map((i) => ({ i, label: labels[i], values: runs.map((run) => read(i, run)), own: read(i, 0) }));
		const top = (l) => l.values.reduce((m, v) => (v > m ? v : m), -Infinity);
		const kept = lines.length > MOST_BESIDE
			? new Set([...lines].sort((a, b) => top(b) - top(a)).slice(0, MOST_BESIDE)) : null;
		return { indices, list: amongIts(outputs, indices[0])?.list ?? null, lines: kept ? lines.filter((l) => kept.has(l)) : lines };
	};

	const unitNow = (i) => (got.stat === 'when' ? timeUnit : outputs[i]?.unit ?? '');
	const readingNow = () => (got.stat === 'at' ? `at ${amount(t[got.at], timeUnit)}` : SWEEP_STAT_LABEL[got.stat]);

	// --- the pictures

	// Each says how it is drawn, and what stands under it and beside it; `paint`
	// puts it on the chart, which has to be on the page by then to have a size.

	/** An output against the input: a line, or one for each value of the second input or each index of a list. */
	const planResponse = ({ indices, list, lines }) => {
		const { colours, of } = shades();
		const styles = lines.map((l, n) => {
			if (second) return { kind: 'named', color: of(n, lines.length), dash: 'solid' };
			const o = outputs[l.i];
			return list ? identityStyle(list, o.index[o.dims.indexOf(list)], order) : { kind: 'palette', color: 0, set: 0 };
		});
		const all = lines.flatMap((l) => l.values);
		const xLog = look.x ?? (first.spacing !== 'even' && wantsLog(lay.x));
		const yLog = look.y ?? wantsLog(all);
		const unit = unitNow(indices[0]);
		// What there is one line of is said up the axis: the line is named for
		// the reading it is.
		const series = lines.map((l, n) => ({
			label: lines.length > 1 ? l.label : readingNow(), values: Float64Array.from(l.values), unit, style: styles[n], dots: true,
		}));
		const refs = {
			limits: [],
			data: inRow ? [{
				name: 'the model’s own', si: 0, mark: 2, line: { style: { kind: 'total' } },
				points: (second ? lines.slice(0, 1) : lines).map((l) => ({ t: own[0], v: l.own })),
			}] : [],
		};
		// A level line is drawn as one, and not as the figures runs differ in
		// that have taken other steps to the same number.
		const [level] = all.filter(Number.isFinite);
		const fixed = level && spreadOf([...all, ...lines.map((l) => l.own)]) <= unsure ? { yMin: Math.min(0.9 * level, 1.1 * level), yMax: Math.max(0.9 * level, 1.1 * level) } : null;
		const paint = () => {
			Object.assign(chart, { xLog, yLog, fixed });
			chart.setData(Float64Array.from(lay.x), series, {
				xLabel: what, yLabel: `${lines.length > 1 && !second ? outputs[indices[0]].block : labels[indices[0]]}, ${readingNow()}${
					unit ? ` (${unit})` : ''}`, refs,
			});
			chart.canvas.setAttribute('aria-label', `${labels[indices[0]]}, ${readingNow()}, against ${what}. Its numbers are in the table.`);
		};
		const key = el('div', { className: 'legend' });
		if (series.length > 1) {
			for (const [si, s] of series.entries()) {
				key.append(el('span', { className: 'legend-item' },
					paintSwatch(el('span', { className: 'series-swatch legend-swatch' }), lineLook(s, si, colours)), s.label));
			}
		}
		if (inRow) key.append(el('span', { className: 'legend-item' }, pointSwatch('diamond', colours.text), 'the model’s own'));
		return { xLog, yLog, key, styles, paint };
	};

	/** Its curves over time, one for each value of the first input, and the model's own over them. */
	const planCurves = ({ indices: [i] }) => {
		const { colours, ramp, of } = shades();
		const many = t.length;
		const curve = (run) => got.curves.subarray(run * many, (run + 1) * many);
		const rows = lay.lines[second ? look.line : 0].runs.map((run, k) => ({ run, k })).filter(({ run }) => run > 0);
		const unit = outputs[i].unit ?? '';
		const styles = new Map(rows.map(({ k }, n) => [k, { kind: 'named', color: of(n, rows.length), dash: 'solid', width: 1.75 }]));
		const series = [
			...rows.map(({ run, k }) => ({ label: saysAt(first, lay.x[k]), values: curve(run), unit, style: styles.get(k) })),
			// In another pattern, and not only another colour: the ramp ends near it.
			{ label: 'the model’s own values', values: curve(0), unit, style: { kind: 'total', guise: 1 } },
		];
		const paint = () => {
			Object.assign(chart, { xLog: look.tx, yLog: look.ty, fixed: null });
			chart.setData(t, series, {
				xLabel: `Time (${timeUnit})`, yLabel: `${labels[i]}${unit ? ` (${unit})` : ''}`,
				legend: [...fewOf(rows.length, NAMED), rows.length],
			});
			chart.canvas.setAttribute('aria-label', `${labels[i]} over time, a curve for each ${first.every ? '' : 'value of '}${what}.`);
		};
		const swatch = (s, si) => paintSwatch(el('span', { className: 'series-swatch legend-swatch' }), lineLook(s, si, colours));
		const key = el('div', { className: 'legend' });
		if (rows.length > NAMED) {
			const bar = el('span', { className: 'sweep-ramp' });
			bar.style.setProperty('--ramp', rampGradient(ramp));
			const end = (row) => el('span', {}, inText(lay.x[row.k]));
			key.append(el('span', { className: 'legend-item' }, el('span', {}, what), end(rows[0]), bar, end(rows[rows.length - 1])));
		} else {
			for (const [si, s] of series.slice(0, -1).entries()) key.append(el('span', { className: 'legend-item' }, swatch(s, si), s.label));
		}
		key.append(el('span', { className: 'legend-item is-total' }, swatch(series[series.length - 1], rows.length), 'the model’s own values'));
		return { xLog: look.tx, yLog: look.ty, key, styles, paint, at: rows.map(({ k }) => k) };
	};

	// --- picking a value

	/** Marks what is picked, on the chart and in the table, and says what it came to. */
	let paintPick = () => {};
	const pickAt = (k, line = pick?.line ?? look.line) => {
		pick = { k, line: second ? line : 0 };
		look.pick = pick;
		if (second && look.line !== pick.line && look.over === 'time') { look.line = pick.line; draw(); return; }
		look.line = pick.line;
		paintPick();
	};
	chart.onPick = (i) => (look.over === 'time' ? show({ stat: 'at', at: i }) : pickAt(i));

	const settingsNow = () => settingsAt(axes, [lay.x[pick.k], ...(second ? [second.values[pick.line]] : [])], variables);
	const saysPick = () => [saysAt(first, lay.x[pick.k]), ...(second ? [saysAt(second, second.values[pick.line])] : [])].join(', ');

	// --- the window

	const cellsNow = () => {
		const { lines } = linesNow();
		return sweepCells(what, lay.x, lines.map((l) => ({ ...l, label: second || lines.length > 1 ? l.label : `${l.label}, ${readingNow()}` })));
	};
	const curveCells = () => sweepCells(chart.xLabel, t, chart.data.series);
	const saveItems = () => {
		const title = [name, `sweep of ${axes.map((a) => (a.every ? a.name : a.key)).join(' and ')}`].filter(Boolean).join(' - ');
		const save = (cells, of) => onSave(`${title} - ${of}`, cells().map((row) => row.map(csvCell).join(',')).join('\n'));
		const numbers = (heading, cells, of) => [
			{ heading },
			{ label: 'Save as CSV…', onPick: () => save(cells, of) },
			{ label: 'Copy', title: 'With tabs between the columns, for a spreadsheet', onPick: () => onCopy(toTSV(cells()), `the ${of}`) },
		];
		const picture = (kind) => onPicture(chart, kind, title);
		return [
			{ heading: 'The chart' },
			...Object.entries(PICTURE_KINDS).map(([kind, { label }]) => ({ label: `Save as ${label}`, onPick: () => picture(kind) })),
			copyItem(picture),
			...numbers('The table', cellsNow, 'table'),
			...(look.over === 'time' && got.curves ? numbers('The curves over time', curveCells, 'curves') : []),
		];
	};

	const draw = () => modal.refresh();

	const modal = openModal({
		info: dialogInfo('sweep-result'),
		wide: true,
		title: () => `${labels[linesNow().indices[0]] ?? ''} against ${saysAgainst(axes)}`,
		subtitle: () => `${points.toLocaleString('en')} runs — the rest of the model at its own values`
			+ (stale ? ' — of the model as it was before the latest edits' : ''),
		onClose: () => { chart.destroy(); onClose?.(); },
		build: (body) => {
			const drawn = linesNow();
			const { indices, lines } = drawn;
			const over = look.over === 'time' && got.curves ? 'time' : 'input';
			body.append(...readingRows({ outputs: labels, t, series: outputs }, now, {
				off: gone, timeUnit, ask: show, stats: SWEEP_STATS, labels: SWEEP_STAT_LABEL,
			}));

			// How it is drawn: which picture, of what, on which scales.
			const kinds = el('div', { className: 'seg', role: 'group', 'aria-label': 'What is drawn' });
			for (const [id, text] of [['input', 'Against the input'], ['time', 'Over time']]) {
				const button = el('button', {
					type: 'button', className: `seg-btn${over === id ? ' is-on' : ''}`, 'aria-pressed': String(over === id),
					disabled: gone && id === 'time' && !got.curves,
				}, text);
				button.addEventListener('click', () => {
					if (look.over === id) return;
					look.over = id;
					chart.zoom = null;
					show();
				});
				kinds.append(button);
			}
			const tick = (text, on, change, label = text) => {
				const box = el('input', { type: 'checkbox', checked: on, 'aria-label': label });
				box.addEventListener('change', () => change(box.checked));
				return el('label', { className: 'cs-tick' }, box, text);
			};
			const picture = over === 'time' ? planCurves(drawn) : planResponse(drawn);
			const among = second || over === 'time' ? null : amongIts(outputs, now.index);
			const setLog = (axis) => (on) => { look[over === 'time' ? `t${axis}` : axis] = on; chart.zoom = null; draw(); };
			const save = el('button', { type: 'button', className: 'ghost' }, 'Save ▾');
			menuButton(save, () => ({ items: saveItems() }));
			body.append(el('div', { className: 'sweep-bar' }, kinds,
				second && over === 'time' ? el('label', { className: 'cs-tick' }, 'at',
					oneOf(saysAt(second, second.values[look.line]), second.values.map((v) => saysAt(second, v)), (label) => {
						look.line = second.values.findIndex((v) => saysAt(second, v) === label);
						if (pick) pick.line = look.line;
						draw();
					}, { label: 'The second input’s value' })) : null,
				among ? tick(`every index of ${among.list}`, look.every, (on) => { look.every = on; show(); }) : null,
				tick('log x', picture.xLog, setLog('x'), 'Logarithmic axis along'),
				tick('log y', picture.yLog, setLog('y'), 'Logarithmic axis up'),
				el('span', { className: 'sweep-gap' }), save));

			// The picture and what is picked in it, and the numbers beside them.
			const said = el('p', { role: 'status' });
			const tryIt = el('button', { type: 'button', className: 'ghost' }, second ? 'Run at these values' : 'Run at this value');
			const takeIt = el('button', { type: 'button', className: 'ghost' }, second ? 'Use these values' : 'Use this value');
			tryIt.addEventListener('click', () => { const at = settingsNow(); modal.close(); onTry(at); });
			takeIt.addEventListener('click', () => { const at = settingsNow(); const label = `Take ${saysPick()} from the sweep`; modal.close(); onTake(at, label); });
			const table = sweepTable({
				first, what, lay, lines, picture, over, ratio: lines.length === 1 && got.stat !== 'when', second: !!second, onPick: pickAt,
			});
			body.append(el('div', { className: `sweep-body${lines.length > 1 ? '' : ' is-beside'}` },
				el('div', { className: 'sweep-picture' }, host, picture.key,
					el('div', { className: 'sweep-pick' }, said, tryIt, takeIt)),
				table.node));
			picture.paint();

			paintPick = () => {
				const isOwn = pick && pick.k === lay.own && (!second || second.values[pick.line] === own[1]);
				// What it was swept from, which it may no longer be: the way back then.
				const asItIs = isOwn && !stale;
				const line = pick && (second ? lines[pick.line] : lines.find((l) => l.i === now.index) ?? lines[0]);
				const v = line?.values[pick.k];
				const unit = unitNow(indices[0]);
				tryIt.disabled = takeIt.disabled = !pick || asItIs;
				said.textContent = !pick ? 'Press a value in the table, or a place on the chart, to run the model at it or to give it to the model.'
					: `${saysPick()}: ${!Number.isFinite(v) ? 'the run did not finish'
						: `${fmtStat(v)}${unit ? ` ${unit}` : ''}${isOwn ? `, which is what the model ${stale ? 'had' : 'has'}` : ratioWords(v, line.own, got.stat)}`}.`;
				table.mark(pick);
				if (over === 'time') {
					chart.setMark(got.stat === 'at' ? got.at : null);
					const at = pick ? picture.at.indexOf(pick.k) : -1;
					chart.setEmphasis(pick ? [at < 0 ? picture.at.length : at] : null);
				} else {
					chart.setMark(pick ? pick.k : null);
				}
			};
			paintPick();

			// What there is to be said of it.
			if (gone) {
				body.append(el('p', { className: 'prob-warn' }, 'The runs are no longer held, so another output or reading cannot be '
					+ 'read off them: sweep it again for that. What is here can still be saved, and used.'));
			}
			if (stats.failed) {
				body.append(el('p', { className: 'prob-warn' }, `${stats.failed.toLocaleString('en')} of the ${points.toLocaleString('en')} runs did not `
					+ `finish and have no point here${stats.trouble?.length ? `: ${stats.trouble[0]}` : ''}${
						stats.trouble?.length > 1 ? ' The run log has the rest.' : ''}`));
			}
			const it = lines.length > 1 && !second ? outputs[indices[0]].block : labels[indices[0]];
			const nameOf = (a) => (a.every ? a.name : a.key);
			// How far it goes along the axis, and from line to line.
			const along = Math.max(...lines.map((l) => spreadOf(l.values)));
			const across = second ? Math.max(...lay.x.map((_, k) => spreadOf(lines.map((l) => l.values[k])))) : NaN;
			const little = (apart) => apart > LEVEL && apart <= unsure && got.stat !== 'when';
			const notes = [
				// An input that does nothing here.
				along <= LEVEL ? `${it} is the same at every ${first.every ? 'factor on' : 'value of'} ${nameOf(first)}, to five `
					+ `figures: ${nameOf(first)} does not reach it, or not at this reading.` : null,
				little(along) ? `${it} moves by ${atMost(along)} at the most, and as much can be the solver’s own steps: the runs are held to a `
					+ `relative tolerance of ${rtol}. A sweep with a smaller one shows whether ${nameOf(first)} reaches it.` : null,
				across <= LEVEL ? `The lines lie on each other: ${nameOf(second)} does not reach ${it}, or not at this reading.` : null,
				little(across) ? `The lines are ${atMost(across)} apart at the most, and as much can be the solver’s own steps.` : null,
				!got.meant ? null : `${labels[got.meant.index]} would have been shown first, but it ${got.meant.apart <= LEVEL
					? 'is the same at every value' : `moves by no more than ${atMost(got.meant.apart)} of its largest`}.`,
				`With everything at the model’s own values it is ${fmtStat(got.y[0][0])}${
					unitNow(indices[0]) ? ` ${unitNow(indices[0])}` : ''}${got.indices[0] === now.index ? '' : ` (${labels[got.indices[0]]})`}.`,
				inRow ? null : first.every ? 'The model’s own values, a factor of 1, are outside the row.'
					: `The model’s own ${first.key}, ${amount(own[0], first.unit)}, is outside the row.`,
				lines.length < indices.length ? `The ${MOST_BESIDE} largest of the ${indices.length} are drawn.` : null,
				second && inRow && over === 'input' ? `The point marked is the model’s own, with ${second.every ? `${second.name} at its own values`
					: `${second.key} = ${amount(own[1], second.unit)}`}.` : null,
			];
			body.append(el('p', { className: 'sens-note' }, notes.filter(Boolean).join(' ')));
			body.append(runsFoot(asked.note, () => modal.close()));
		},
	});

	/** The lists back to what is drawn, where what they were set to has no answer. */
	const asDrawn = () => {
		now = { index: got.indices.includes(now.index) ? now.index : got.indices[0], stat: got.stat, at: got.at };
		if (!got.curves) look.over = 'input';
		if (!inHand(wanted())) look.every = false;
		draw();
	};
	return {
		close: () => modal.close(),
		update(next) { got = next; if (asked.answered()) draw(); },
		/** No answer: what is drawn stays, the lists go back to it, and the foot says why. */
		failed(why) { if (asked.failed(why)) asDrawn(); },
		/** The worker has let go of the runs: what is drawn stays, and no more can be asked. */
		letGo() { gone = true; asked.drop(); asDrawn(); },
	};
}

/** A share as a percentage, to two figures and never less than it is. */
function atMost(share) {
	const last = 10 ** (Math.floor(Math.log10(100 * share)) - 1);
	return `${Number((Math.ceil((100 * share) / last) * last).toPrecision(2))}%`;
}

/** How a number compares with the model's own, in words. */
function ratioWords(v, own, stat) {
	if (stat === 'when' || !Number.isFinite(own) || !(own * v > 0)) return '';
	const r = Number((v / own).toPrecision(3));
	return r === 1 ? ', as at the model’s own' : `, ${r} times what it is at the model’s own`;
}

/**
 * The numbers: a row for each value, a column for each line. A row is picked by
 * its button, which the arrow keys move between, or by a press on any of its
 * cells, which picks the line it is under as well. The arrow keys go on from
 * the row that is pressed: the keyboard is given to its button, which a press
 * does by itself in no cell, and in Safari not on the button either.
 */
function sweepTable({ first, what, lay, lines, picture, over, ratio, second, onPick }) {
	const { colours } = shades();
	const swatch = (style, n) => paintSwatch(el('span', { className: 'series-swatch' }), lineLook({ style }, n, colours));
	const heads = lines.map((l, n) => el('th', { scope: 'col' },
		over === 'input' && lines.length > 1 ? swatch(picture.styles[n], n) : null, ...unbroken(l.label)));
	const rows = lay.x.map((x, k) => {
		const radio = el('input', { type: 'radio', name: 'sweep-pick', value: String(k), 'aria-label': saysAt(first, x) });
		const picked = (n) => { radio.focus({ preventScroll: true }); onPick(k, n); };
		radio.addEventListener('change', () => picked());
		const isOwn = k === lay.own;
		const style = over === 'time' ? picture.styles.get(k) ?? { kind: 'total', guise: 1 } : null;
		return el('tr', { className: isOwn ? 'is-own' : '' },
			el('th', { scope: 'row' }, el('label', {}, radio, style ? swatch(style, k) : null, el('span', { className: 'mono' }, inText(x)),
				isOwn ? el('span', { className: 'sweep-tag' }, 'the model’s own') : null)),
			...lines.map((l, n) => {
				const cell = el('td', { className: 'mono' }, fmtStat(l.values[k]));
				cell.addEventListener('click', () => picked(n));
				return cell;
			}),
			ratio ? el('td', { className: 'mono' }, ratioText(lines[0].values[k], lines[0].own)) : null);
	});
	const node = el('div', { className: 'sweep-table' }, el('table', {},
		el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, what), ...heads, ratio ? el('th', { scope: 'col' }, '× the model’s own') : null)),
		el('tbody', {}, ...rows)));
	const mark = (pick) => rows.forEach((tr, k) => {
		const on = pick?.k === k;
		tr.classList.toggle('is-on', on);
		// Tab stops at the one picked, or at the first: a set of radio buttons has one stop.
		const radio = tr.querySelector('input');
		radio.checked = on;
		if (second) lines.forEach((_, n) => tr.children[n + 1].classList.toggle('is-on', on && pick.line === n));
		if (on && document.activeElement === radio) tr.scrollIntoView({ block: 'nearest' });
	});
	return { node, mark };
}

/** A name that may go on to another line between its words, and not at the hyphen of an I-129. */
const unbroken = (name) => name.split(' ').flatMap((word, k) => [k ? ' ' : '', el('span', { className: 'sweep-word' }, word)]);

const ratioText = (v, own) => (Number.isFinite(v) && own * v > 0 ? String(Number((v / own).toPrecision(3))) : '—');
