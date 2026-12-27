/**
 * A tornado: every uncertain input swung on its own.
 *
 * The probabilistic sensitivity asks the sample which inputs the output
 * followed. A tornado asks the model directly: hold everything at its value,
 * move one input to a low and a high probability of its distribution, and
 * see what the output does; then the next input, and the next. GoldSim's
 * "three simulations per variable", with the central one shared, so 2K+1
 * runs for K inputs. It needs no sample and finds no interactions -- it is the
 * chart to draw when the distributions are not yet trusted enough to sample
 * from, or when the question is which inputs to bother with at all.
 *
 * Two dialogs: one that prices the runs and starts them, one that draws the
 * bars. The bars are read out of the worker's result for whichever output,
 * statistic and time is asked for, without running anything again.
 */

import { el } from './parts.js';
import { openModal } from './modal.js';
import { costLine } from './probdialog.js';
import { inputName, questions, readingRows, runsFoot, endpointsRow, setupFoot } from './sensdialog.js';
import { fmtStat } from './distdialog.js';
import { coresRow } from './cores.js';
import { dialogInfo } from './dialoginfo.js';
import { typedNumber } from './readnum.js';
import { ordinal, percentOf } from '../domain/distribution.js';

/** The two probabilities a model's inputs are swung to: those written in it, or where there are none the usual ones. */
export const tornadoEnds = (simulation) => ({
	low: Number(simulation?.tornado_low ?? 0.05), high: Number(simulation?.tornado_high ?? 0.95),
});

/**
 * Prices the runs and asks which probabilities to swing to.
 *
 * @param {object} opts
 * @param {Array} opts.plan            what would be swung, from `samplingPlan`
 * @param {number} [opts.held]          how many more have a distribution, and are
 *   held by the choice made for the probabilistic run
 * @param {number|null} opts.lastSolveMs
 * @param {number} opts.workers          how many cores when the tool decides
 * @param {number|null} [opts.cores]     the reader's own number, or null for that
 * @param {string[]} opts.endpoints
 * @param {object} opts.simulation
 * @param {(choice: {low: number, high: number, blocks: string[]|null, cores: number|null}) => void} opts.onRun
 */
export function openTornadoSetup({
	plan, held = 0, lastSolveMs = null, workers = 1, cores: chosen = null, endpoints = [], simulation = {}, onRun,
}) {
	let chosenCores = chosen;
	let { low, high } = tornadoEnds(simulation);
	let onlyEndpoints = endpoints.length > 0;
	const modal = openModal({
		info: dialogInfo('tornado'),
		title: 'Tornado',
		subtitle: 'Each sampled input swung on its own, low and high, with the rest held',
		form: true,
		build: (body) => {
			const runs = 2 * plan.length + 1;
			body.append(el('div', { className: 'prob-summary' },
				el('p', {}, el('b', {}, `${runs.toLocaleString()} runs`),
					` — one with everything at the model’s values, then ${plan.length === 1 ? 'the one sampled input'
						: `each of the ${plan.length.toLocaleString()} sampled inputs`} at its ${ordinal(percentOf(low))} and `
					+ `${ordinal(percentOf(high))} percentile.`),
				held ? el('p', {}, `${held === 1 ? 'Another input has a distribution and is'
					: `Another ${held.toLocaleString()} inputs have distributions and are`} held at the model’s own value, by `,
				el('i', {}, 'Vary only some'), ' in the window of the probabilistic run.') : null,
				costLine(lastSolveMs, runs, chosenCores ?? workers)));
			const pctRow = (label, get, set) => {
				const input = el('input', { type: 'text', className: 'mono', value: String(percentOf(get())) });
				input.addEventListener('change', () => {
					const v = typedNumber(input.value) / 100;
					if (v > 0 && v < 1) { set(v); modal.refresh(); } else input.value = String(percentOf(get()));
				});
				return el('div', { className: 'pdf-row has-unit' }, el('label', {}, label), input, el('span', { className: 'unit' }, '%'));
			};
			body.append(pctRow('Low percentile', () => low, (v) => { low = v; }));
			body.append(pctRow('High percentile', () => high, (v) => { high = v; }));
			body.append(coresRow({
				auto: workers, value: chosenCores,
				onChange: (n) => { chosenCores = n; modal.refresh(); },
			}));
			if (endpoints.length) body.append(endpointsRow(endpoints, onlyEndpoints, (on) => { onlyEndpoints = on; }));
			const go = el('button', { type: 'button', className: 'primary', disabled: !(high > low) }, 'Run');
			go.addEventListener('click', () => {
				modal.close();
				onRun({ low, high, blocks: onlyEndpoints ? endpoints : null, cores: chosenCores });
			});
			body.append(setupFoot(go, () => modal.close()));
		},
	});
	return modal;
}

/**
 * The bars.
 *
 * @param {object} opts
 * @param {string[]} opts.outputs   the series the tornado kept
 * @param {Float64Array} opts.t
 * @param {object} opts.table       from the worker: index, stat, at, central, rows
 * @param {number} opts.points      how many runs it was
 * @param {string} opts.timeUnit
 * @param {{low: number, high: number}} opts.swing
 * @param {(ask: {index: number, stat: string, at: number}) => void} opts.onAsk
 * @param {(point: number, of: string) => boolean} [opts.onReplay]  run one of
 *   them again, in full: which run it is, and what it is of in words. Whether it goes
 */
export function openTornadoResult({
	outputs = [], t, table, points, timeUnit = 'year', swing, stale = false, onAsk, onReplay, onClose,
}) {
	let view = { outputs, t, table, points };
	let now = { index: table.index, stat: table.stat, at: table.at };
	const asked = questions(onAsk);
	const ask = (next) => { now = { ...now, ...next }; asked.ask(now); };
	// The input that is pressed, by its place in the plan: another reading ranks
	// the rows anew.
	let pick = null;
	const modal = openModal({
		info: dialogInfo('tornado-result'),
		wide: true,
		title: () => `Tornado for ${view.outputs[view.table.index] ?? ''}`,
		subtitle: () => `${view.points.toLocaleString()} runs — each input at its `
			+ `${ordinal(percentOf(swing.low))} and ${ordinal(percentOf(swing.high))} percentile, the rest held`
			+ (stale ? ' — of the model as it was before the latest edits' : ''),
		onClose,
		build: (body) => {
			const { table: tb } = view;
			body.append(...readingRows(view, now, { timeUnit, ask }));

			// The bars. One axis for all rows, from the smallest low/high to the
			// largest, with the central value marked -- so a row's bar is where
			// the output went when that input alone moved.
			const finite = tb.rows.filter((r) => Number.isFinite(r.low) && Number.isFinite(r.high));
			const lo = Math.min(tb.central, ...finite.map((r) => Math.min(r.low, r.high)));
			const hi = Math.max(tb.central, ...finite.map((r) => Math.max(r.low, r.high)));
			const span = hi - lo || 1;
			const x = (v) => `${(100 * (v - lo)) / span}%`;
			const box = el('div', { className: 'tor-table' });
			box.append(el('div', { className: 'tor-head' },
				el('span', {}, 'Input'), el('span', {}, `at ${Math.round(swing.low * 100)}%`),
				el('span', {}, 'swing'), el('span', {}, `at ${Math.round(swing.high * 100)}%`)));
			const rows = tb.rows.slice(0, 40);
			const drawn = rows.map((r) => {
				const bar = el('div', { className: 'tor-bar' });
				if (Number.isFinite(r.low) && Number.isFinite(r.high)) {
					const a = Math.min(r.low, r.high);
					const b = Math.max(r.low, r.high);
					const fill = el('div', { className: `tor-fill${r.high < r.low ? ' is-down' : ''}` });
					fill.style.left = x(a);
					fill.style.width = `calc(${(100 * (b - a)) / span}% + 1px)`;
					fill.title = `${inputName(r)}: ${fmtStat(r.low)} at the low input (${fmtStat(r.lowInput)}), `
						+ `${fmtStat(r.high)} at the high (${fmtStat(r.highInput)}); the rest held.`;
					bar.append(fill);
				}
				const mark = el('div', { className: 'tor-central' });
				mark.style.left = x(tb.central);
				bar.append(mark);
				const radio = el('input', { type: 'radio', name: 'tor-pick', 'aria-label': inputName(r) });
				const row = el('div', { className: 'tor-row' },
					el('label', { className: 'tor-name' }, radio, el('code', { title: inputName(r) }, inputName(r))),
					el('span', { className: 'mono tor-num' }, fmtStat(r.low)),
					bar,
					el('span', { className: 'mono tor-num' }, fmtStat(r.high)));
				// By its button, which the arrow keys move between, or by a press
				// anywhere on the row.
				radio.addEventListener('change', () => pressed(r));
				row.addEventListener('click', () => { radio.focus({ preventScroll: true }); pressed(r); });
				row.addEventListener('dblclick', () => again('high'));
				box.append(row);
				return { r, row, radio };
			});
			if (tb.rows.length > 40) box.append(el('div', { className: 'prob-more' }, `and ${tb.rows.length - 40} more, all smaller`));
			body.append(box);

			// What the one pressed did, in numbers, and its two runs again.
			const said = el('p', { role: 'status' });
			const runs = ['low', 'high'].map((end) => {
				const button = el('button', { type: 'button', className: 'ghost' }, `Run at its ${end} value`);
				button.addEventListener('click', () => again(end));
				return button;
			});
			const picked = () => rows.find((r) => r.k === pick) ?? null;
			const again = (end) => {
				const r = picked();
				if (r && !stale && onReplay?.(r.points[end], `${inputName(r)} at its ${ordinal(percentOf(swing[end]))} percentile`)) modal.close();
			};
			const mark = () => {
				const r = picked();
				for (const one of drawn) {
					one.row.classList.toggle('is-on', one.r === r);
					one.radio.checked = one.r === r;
				}
				for (const button of runs) button.disabled = !r || stale;
				said.textContent = (r
					? `${inputName(r)}: ${fmtStat(r.low)} with it at ${fmtStat(r.lowInput)}, ${fmtStat(r.high)} at ${fmtStat(r.highInput)}, and `
						+ `${fmtStat(tb.central)} at the model’s own value.`
					: 'Press an input for what it did in numbers, and to run the model again with it at either end.')
					+ (stale ? ' The model has changed since, so these runs cannot be made again as they were.' : '');
			};
			const pressed = (r) => { pick = r.k; mark(); };
			mark();
			body.append(el('div', { className: 'sweep-pick' }, said, ...runs));
			body.append(el('p', { className: 'sens-note' },
				`With everything at the model’s values the output is ${fmtStat(tb.central)} (the mark). `
				+ 'A bar to the right of it means the high input raised the output; red means the high '
				+ 'input lowered it. Ranked by the size of the swing. One input at a time, so what two '
				+ 'inputs do together is not here — that is what the probabilistic run is for.'));
			body.append(runsFoot(asked.note, () => modal.close()));
		},
	});
	/** Draws what there is, with the lists saying what that is. */
	const draw = () => {
		now = { index: view.table.index, stat: view.table.stat, at: view.table.at };
		modal.refresh();
	};
	return {
		close: () => modal.close(),
		update(next) {
			if (!asked.answered()) return;
			view = { ...view, ...next };
			draw();
		},
		/** No answer: the bars stay, the lists go back to what they are of, and the foot says why. */
		failed(why) { if (asked.failed(why)) draw(); },
	};
}
