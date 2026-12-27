/**
 * Peaks and totals: the numbers a model reads off its finished curves.
 *
 * The largest dose, the year of it, what had arrived altogether, the yearly
 * mean. They are outputs of the run like any other (../domain/derived.js) and
 * were asked for by writing them into the file; this is the list of them, with
 * what each comes to now beside it.
 *
 * A number is read off the curves of the run on the screen by the same
 * arithmetic the run uses (`readPeaks` in ../domain/peaks.js), so one that has
 * just been asked for is there at once. The run itself has it the next time.
 */

import { openModal } from './modal.js';
import { asRead, choiceList, el, rowNames } from './parts.js';
import { dialogInfo } from './dialoginfo.js';
import { readNumber } from './readnum.js';
import { renderPicker, pickerState } from './pick.js';
import { fmtValue } from './chart.js';
import { fmtTime } from '../domain/timeseries.js';
import { derivedProblems, isSeries } from '../domain/derived.js';
import {
	PEAK_LABEL, addPeaks, peakNeeds, peaksOf, readPeaks, removePeak, updatePeak,
} from '../domain/peaks.js';

/** A choice of the lines on the chart, in place of a list of names. */
const CHARTED = 'charted';

/**
 * One series, or several, out of all there are: the picker of ./pick.js in a
 * window of its own. One closes it with the choice; several are ticked and
 * then taken.
 *
 * @param {Array<{label, kind, unit, count?}>} outputs
 * @param {object} opts
 * @param {string} [opts.topic]  what its (i) is about, by its key in ./dialoginfo.js
 * @param {string} [opts.noun]   what one of them is, for its counts
 */
export function chooseSeries(outputs, {
	title, one = false, chosen = [], onDone, topic = 'peaks-series', noun = 'series',
}) {
	const picked = new Set(chosen);
	const ui = pickerState();
	const items = outputs.map((o) => ({ key: o.label, name: o.label, kind: o.kind, unit: o.unit, count: o.count }));
	const modal = openModal({
		info: dialogInfo(topic),
		title,
		wide: true,
		form: true,
		build(body) {
			const box = el('div', {});
			const go = el('button', { type: 'button', className: 'primary' });
			const say = (n) => { go.disabled = !n; go.textContent = n ? `Take ${n.toLocaleString()}` : 'Take'; };
			renderPicker(box, {
				items,
				chosen: picked,
				ui,
				one,
				noun,
				onChange: () => modal.refresh(),
				onTick: (n, key) => {
					if (one) { modal.close(); onDone([key]); } else say(n);
				},
			});
			body.append(box);
			say(picked.size);
			go.addEventListener('click', () => { modal.close(); onDone([...picked]); });
			const cancel = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
			cancel.addEventListener('click', () => modal.close());
			body.append(el('div', { className: 'pdf-foot' },
				el('span', { className: 'pdf-note' }, one ? 'The one you press is taken.' : ''), cancel, one ? null : go));
		},
	});
	// The one chosen already, wherever in a long list it is.
	if (one) modal.body.querySelector('.pick-row input:checked')?.closest('.pick-row').scrollIntoView({ block: 'center' });
}

/**
 * @param {object} hooks
 * @param {string|null} [hooks.show]     the one to open at, by its name
 * @param {() => object} hooks.project   the raw model
 * @param {() => Array<{label, kind, unit, derived?}>|null} hooks.outputs  the
 *   series a run of the model has, or null where the model does not build
 * @param {() => string[]} hooks.charted  the lines on the chart, by label
 * @param {() => {t, column: (label: string) => ArrayLike<number>|null}|null} hooks.run
 *   the run on screen; `column` answers null for a series still on its way
 *   (the page has the window drawn again when it comes) and undefined for one
 *   the run has not got
 * @param {() => string[]} hooks.runLabels  the series that run has
 * @param {(series: string) => string|null} hooks.problemWith  why a run has no such series
 * @param {(name: string) => boolean} hooks.taken
 * @param {() => boolean} hooks.stale    whether the model has changed since that run
 * @param {(label: string) => void} hooks.onChange  after every edit, with what it did
 * @param {() => void} hooks.onRun
 * @param {(message: string, kind?: string) => void} hooks.onStatus
 * @param {() => void} [hooks.onClose]
 */
export function openPeaksDialog(hooks) {
	const { project } = hooks;
	// What the row at the bottom adds: of the lines on the chart where there
	// are any, which is what somebody looking at a chart means.
	const next = { kind: 'max', of: CHARTED, at: null, period: null };
	let bottom = false;
	let show = hooks.show ?? null;

	const edit = (label, fn) => {
		try {
			fn();
		} catch (e) {
			hooks.onStatus?.(e, 'warn');
			modal.refresh();
			return;
		}
		hooks.onChange(label);
		modal.refresh();
	};

	/** What a control is called: by its row, `The largest dose: what to read off it`; one of the row that adds is of none. */
	const called = (row, what) => (row ? `${row}: ${what}` : what[0].toUpperCase() + what.slice(1));

	/** The box a kind's time or period is typed in, with its unit. */
	const needsBox = (d, onSet, of = '') => {
		const key = peakNeeds(d.kind);
		if (!key) return null;
		const input = el('input', {
			type: 'text', className: 'mono peak-num', value: fmtTime(Number(d[key])), spellcheck: false,
			'aria-label': called(of, key === 'at' ? 'the time it is read at' : 'how long a period is'),
		});
		input.addEventListener('change', () => {
			const v = readNumber(input.value);
			onSet(key, Number.isFinite(v) ? v : input.value);
		});
		return el('label', { className: 'peak-need' }, key === 'at' ? 'at' : 'every', input,
			el('span', { className: 'unit' }, project().simulation?.time_unit ?? 'year'));
	};

	const kindBox = (kind, onSet, of = '') => {
		const sel = el('select', { className: 'peak-kind', 'aria-label': called(of, 'what to read off it') }, choiceList(Object.entries(PEAK_LABEL), kind));
		sel.addEventListener('change', () => onSet(sel.value));
		return sel;
	};

	/** What one comes to, as its row says it. */
	const reading = (d, got) => {
		if (!got) return null;
		const unit = got.unit ? ` ${got.unit}` : '';
		if (d.kind === 'time_of_max') return `${fmtTime(got.value)}${unit}`;
		if (!isSeries(d.kind)) return `${fmtValue(got.value)}${unit}`;
		if (d.kind === 'integral') return `${fmtValue(got.values[got.values.length - 1])}${unit} at the end`;
		let most = NaN;
		for (const v of got.values) if (Number.isFinite(v) && !(Math.abs(v) <= Math.abs(most))) most = v;
		return `at most ${fmtValue(most)}${unit}`;
	};

	/** A row: its name, what it comes to, and under them what it is of. */
	const row = (d, i, { label, got, why, waiting }) => {
		const name = el('input', { type: 'text', className: 'peak-name', value: String(d.name ?? ''), spellcheck: false, 'aria-label': called(label, 'what it is called') });
		name.addEventListener('change', () => edit('Rename a peak or total', () => updatePeak(project(), i, { name: name.value })));
		const ofNow = String(d.of ?? '') || 'Choose a series…';
		const of = el('button', { type: 'button', className: 'ghost peak-of', 'aria-haspopup': 'dialog', 'aria-label': called(label, `of ${ofNow}`) },
			el('span', { className: 'peak-of-name' }, ofNow), el('span', { 'aria-hidden': 'true' }, '▾'));
		of.addEventListener('click', () => {
			const outputs = series(d);
			if (!outputs) { hooks.onStatus?.('The series to choose from come from the model, and this one does not build.', 'warn'); return; }
			chooseSeries(outputs, {
				title: `${PEAK_LABEL[d.kind] ?? 'Read off'} of`,
				one: true,
				chosen: [String(d.of ?? '')],
				onDone: ([one]) => edit('Change a peak or total', () => updatePeak(project(), i, { of: one })),
			});
		});
		const x = el('button', { type: 'button', className: 'ghost icon', 'aria-label': `Remove ${label}` }, '×');
		x.addEventListener('click', () => edit('Remove a peak or total', () => removePeak(project(), i)));
		const says = reading(d, got);
		return el('div', { className: `peak-row${why ? ' is-wrong' : ''}` },
			name,
			el('div', { className: 'peak-what' },
				kindBox(d.kind, (kind) => edit('Change a peak or total', () => updatePeak(project(), i, { kind })), label),
				el('span', { className: 'peak-word' }, 'of'), of,
				needsBox(d, (key, v) => edit('Change a peak or total', () => updatePeak(project(), i, { [key]: v })), label)),
			el('output', { className: 'peak-value mono' }, says ?? (waiting && !why ? '…' : '')),
			x,
			why ? el('p', { className: 'peak-why' }, why) : null);
	};

	/** What one may be of: every series that moves with time, and the rest of the list. */
	const series = (self = null) => {
		const outputs = hooks.outputs();
		if (!outputs) return null;
		const own = new Set(peaksOf(project()).map((d) => String(d?.name ?? '')));
		return [
			...outputs.filter((o) => o.timeDependent !== false && !own.has(o.label) && o.kind !== 'derived'),
			...peaksOf(project()).filter((d) => d && d !== self && isSeries(d.kind))
				.map((d) => ({ label: String(d.name), kind: 'peak or total', unit: '' })),
		];
	};

	const modal = openModal({
		info: dialogInfo('peaks'),
		title: 'Peaks and totals',
		subtitle: 'Numbers read off the finished curves: each is one more line for the chart and one more column in a table',
		wide: true,
		className: 'peaks',
		onClose: hooks.onClose,
		build(body) {
			const raw = project();
			const list = peaksOf(raw);
			const run = hooks.run();
			const wrong = new Map();
			for (const p of derivedProblems(raw, hooks.problemWith, hooks.taken)) if (!wrong.has(p.i)) wrong.set(p.i, asRead(p.message));
			// Read off the run on screen, asking for what is not here yet.
			let waiting = false;
			const units = new Map((run ? hooks.outputs() ?? [] : []).map((o) => [o.label, o.unit]));
			const got = run ? readPeaks(raw, run.t, (label) => {
				const c = run.column(label);
				if (c === null) waiting = true;
				return c || null;
			}, (label) => units.get(label) ?? '') : new Map();

			if (list.length) {
				const box = el('div', { className: 'peak-list' });
				let at = null;
				const names = rowNames(list.map((d) => d?.name));
				list.forEach((d, i) => {
					if (!d || typeof d !== 'object') return;
					const why = wrong.get(i) ?? null;
					const one = row(d, i, { label: names[i], got: why ? null : got.get(String(d.name).trim()), why, waiting });
					if (show !== null && String(d.name) === show && (!at || why)) at = one;
					box.append(one);
				});
				body.append(box);
				if (at) requestAnimationFrame(() => { at.scrollIntoView({ block: 'nearest' }); at.querySelector('.peak-of').focus(); });
				show = null;
				// What was just added is at the end of it.
				if (bottom) requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
				bottom = false;
			} else {
				body.append(el('p', { className: 'hint peak-none' },
					'None yet. The largest value of a curve and when it was reached are where most people start.'));
			}

			// --- one more of them
			const charted = hooks.charted();
			if (next.of === CHARTED && !charted.length) next.of = [];
			const chosen = next.of === CHARTED ? charted : next.of;
			const ofWhat = el('button', { type: 'button', className: 'ghost peak-of', 'aria-haspopup': 'dialog' },
				el('span', { className: 'peak-of-name' }, next.of === CHARTED
					? (charted.length === 1 ? charted[0] : `the ${charted.length.toLocaleString()} lines on the chart`)
					: chosen.length === 1 ? chosen[0] : chosen.length ? `${chosen.length.toLocaleString()} series` : 'Choose series…'),
				el('span', { 'aria-hidden': 'true' }, '▾'));
			ofWhat.addEventListener('click', () => {
				const outputs = series();
				if (!outputs) { hooks.onStatus?.('The series to choose from come from the model, and this one does not build.', 'warn'); return; }
				chooseSeries(outputs, {
					title: `${PEAK_LABEL[next.kind]} of`,
					chosen,
					onDone: (labels) => { next.of = labels; modal.refresh(); },
				});
			});
			const add = el('button', { type: 'button', className: 'primary', disabled: !chosen.length },
				chosen.length > 1 ? `Add ${chosen.length.toLocaleString()}` : 'Add');
			add.addEventListener('click', () => edit('Add a peak or total', () => {
				const how = {};
				if (next.at !== null) how.at = next.at;
				if (next.period !== null) how.period = next.period;
				const names = addPeaks(raw, next.kind, chosen, how);
				if (!names.length) throw new Error('The model asks for that already.');
				bottom = true;
			}));
			const shown = { kind: next.kind, at: next.at ?? Number(raw.simulation?.end_time ?? 0), period: next.period ?? 1 };
			body.append(el('div', { className: 'peak-add' },
				kindBox(next.kind, (kind) => { next.kind = kind; modal.refresh(); }),
				el('span', { className: 'peak-word' }, 'of'), ofWhat,
				needsBox(shown, (key, v) => {
					if (Number.isFinite(v) && (key === 'at' || v > 0)) next[key] = v;
					else hooks.onStatus?.(`'${v}' is not ${key === 'at' ? 'a time' : 'a length of time above zero'}.`, 'warn');
					modal.refresh();
				}), add));

			// --- where the numbers are from, and what is still to come
			const has = new Set((hooks.runLabels?.() ?? []));
			const missing = run ? list.filter((d, i) => d && !wrong.has(i) && !has.has(String(d.name))).length : 0;
			const says = !list.length ? '' : !run
				? 'The numbers are here once the model has been run.'
				: `Read off the run on screen${hooks.stale() ? ', which is older than the model' : ''}.${missing
					? ` The next run puts ${missing < list.length ? missing.toLocaleString() : missing === 1 ? 'it' : 'them'} on the chart and in the tables.` : ''}`;
			const done = el('button', { type: 'button', className: 'ghost' }, 'Close');
			done.addEventListener('click', () => modal.close());
			const go = list.length && (!run || missing || hooks.stale()) ? el('button', { type: 'button', className: 'primary' }, 'Run') : null;
			go?.addEventListener('click', () => { hooks.onRun(); });
			body.append(el('div', { className: 'pdf-foot' }, el('span', { className: 'pdf-note' }, says), done, go));
		},
	});
	return { refresh: () => modal.refresh(), close: () => modal.close() };
}
