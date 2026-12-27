/**
 * Starting a probabilistic run.
 *
 * A run over a model's distributions is not something to begin by accident.
 * An imported assessment says `<no-simulations>1000</no-simulations>`, and
 * model B takes 50 seconds for one integration of its 23,436
 * states -- so a thousand of them is fourteen hours, and the one thing this
 * dialog must do is say so before anybody presses anything.
 *
 * It therefore leads with the arithmetic: how many values will be drawn, how
 * many realisations of what, how much memory the answer takes and roughly how
 * long it will run, measured from the deterministic run that has already
 * happened rather than guessed. Ecolego's own numbers -- the count, the
 * sampling method and the seed -- are the defaults, because they came from the
 * file.
 */

import { el } from './parts.js';
import { openModal } from './modal.js';
import { describePDF, kindInfo } from '../domain/pdf.js';
import { estimate, MOST_BYTES, MOST_BYTES_ASKED, holdPrecision, slotName } from '../sim/probabilistic.js';
import { describeCorrelation } from '../domain/correlate.js';
import { coresRow } from './cores.js';
import { dialogInfo } from './dialoginfo.js';
import { oneOf } from './oneof.js';
import { readRanges, typedNumber } from './readnum.js';
import { percentOf } from '../domain/distribution.js';

/** A duration a person would say out loud. */
export function howLong(ms) {
	if (!Number.isFinite(ms) || ms <= 0) return null;
	// Under a second, say so in milliseconds. Rounding a 19-millisecond
	// integration up to "1 second" is not a harmless simplification here: the
	// total beside it is that same figure times the realisation count, and a
	// reader who multiplies the two numbers on the screen has to get the third.
	if (ms < 1000) return `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
	const s = ms / 1000;
	const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
	if (s < 90) return plural(Math.round(s), 'second');
	const m = s / 60;
	if (m < 90) return plural(Math.round(m), 'minute');
	return `${(m / 60).toFixed(1)} hours`;
}

/** What so many runs will take over so many cores, from what one took: null where none has been made. */
export function costLine(lastSolveMs, runs, cores) {
	if (!lastSolveMs) return el('p', { className: 'hint' }, 'Run the model once first and this will say how long it is likely to take.');
	const on = Math.max(1, Math.min(cores, runs));
	const total = (lastSolveMs * runs) / on;
	return el('p', {}, 'One integration took ', el('b', {}, howLong(lastSolveMs)), ', so this is about ',
		el('b', { className: total > 30 * 60 * 1000 ? 'is-bad' : '' }, howLong(total)), on > 1 ? ` over ${on} cores.` : '.');
}

/**
 * @param {object} opts
 * @param {Array} opts.plan        what would be sampled, from `samplingPlan`
 * @param {object} opts.simulation the model's own settings, as the defaults
 * @param {number} opts.series     how many series a run produces
 * @param {number} opts.times      how many output times
 * @param {number|null} opts.lastSolveMs  what one integration took, if known
 * @param {string[]} opts.endpoints the model's endpoint list, if it has one
 * @param {number|null} [opts.endpointSeries] how many *series* those endpoints
 *   come to -- an endpoint is a block, and a block indexed by four nuclides is
 *   four series
 * @param {number} [opts.workers]  how many cores the run will be shared over
 *   when the tool decides
 * @param {number|null} [opts.cores] the reader's own number, or null for that
 * @param {((done: (names: string[]) => void) => void)|null} [opts.onChooseEndpoints]
 *   opens the picker that decides the list, and calls back with the new one
 * @param {(choice: object) => void} opts.onRun
 * @param {(() => void)|null} [opts.onDiscard] throws away the sample already
 *   held, where there is one. Null when there is not.
 * @param {Array<{name: string, kind?: string, what: string, drawn: boolean, rows?: number|null, pos?: number}>} [opts.implicit]
 *   what else varies, or could be taken to: the disruptive events that draw
 *   their occurrences, the lookup tables read whole per realisation, and the
 *   failure laws of waste packages, which do not -- see `implicitInputs` in
 *   ../domain/uncertainty.js
 * @param {Array<{name: string, at: string[], open: boolean}>} [opts.undrawn]  the
 *   inputs with a distribution nothing can be drawn from, which keep the
 *   model's value: `distributionFaults` in ../domain/edit.js
 * @param {{most: number, asked: number, engine: string|null, memory: number|null}} [opts.limits]
 *   what the sample may come to: a tab's (`MOST_BYTES`, `MOST_BYTES_ASKED`),
 *   or, where an engine on this machine will hold it, the machine's
 *   (`engineLimits`), with the engine's name and the machine's memory
 */
export function openProbabilisticDialog({
	plan, simulation, series, times, lastSolveMs = null, endpoints = [],
	endpointSeries = null, workers = 1, cores = null, onChooseEndpoints = null, onDiscard = null, onRun,
	implicit = [], undrawn = [], limits = { most: MOST_BYTES, asked: MOST_BYTES_ASKED, engine: null, memory: null },
}) {
	let chosenCores = cores;
	// A local copy of the list and of what it comes to in series, because the
	// picker below can change both while this dialog is open and the estimate
	// on screen has to follow. An endpoint is a block; a block indexed by four
	// nuclides is four series, which is why the count cannot be worked out
	// here from the names alone.
	let kept = [...endpoints];
	let keptSeries = endpointSeries;
	let iterations = Math.max(1, Math.round(simulation?.iterations ?? 1000));
	let seed = Math.round(simulation?.seed ?? 1);
	let latin = simulation?.sampling !== 'random';
	// Which of the sampled inputs actually vary. `null` is all of them, which
	// is the ordinary run; a set is a *partial* run -- see the note beside the
	// control below. Remembered on the model, the way the realisation count
	// and the seed are, so a comparison can be repeated. A lookup table read
	// whole per realisation is one by its name, held at its own curve when
	// it is not ticked.
	const everything = [...plan.map(slotName), ...implicit.filter((x) => x.kind === 'table').map((x) => x.name)];
	let varied = Array.isArray(simulation?.partial)
		? new Set(simulation.partial.filter((n) => everything.includes(n)))
		: null;
	let showPartial = varied != null;
	let partialQuery = '';
	// Keeping every series of every realisation is what makes this expensive,
	// and an assessment already says which series it is about. So the endpoint
	// list is the default where there is one.
	let onlyEndpoints = endpoints.length > 0;
	// The reader's go-ahead for a sample past what every machine can give a
	// tab -- or, held by an engine, past an eighth of this machine's memory:
	// see MOST_BYTES_ASKED and `engineLimits`. Asked only when it is needed,
	// and not remembered -- it is about this run on this machine.
	let large = false;
	// Who holds the realisations, in the words below: the tab, or the engine
	// with this machine's memory.
	const held = limits.engine;
	const memoryText = Number.isFinite(limits.memory) && limits.memory > 0
		? estimate({ series: 1, times: 1, iterations: limits.memory / 8 }).text : null;
	const mostText = estimate({ series: 1, times: 1, iterations: limits.most / 8 }).text;
	// Inputs that move together. The model's, edited here and saved with the
	// run's other settings; see ../domain/correlate.js for what a pair and a
	// group are.
	let correlations = (Array.isArray(simulation?.correlations) ? simulation.correlations : [])
		.map((c) => ({ ...c }));
	let showCorrelations = correlations.length > 0;
	// The parameters with more than one sampled index, which is what a group
	// correlates.
	const groupable = [...new Set(plan.filter((e) => Object.keys(e.index ?? {}).length).map((e) => e.name))]
		.filter((name) => plan.filter((e) => e.name === name).length > 1);

	const modal = openModal({
		info: dialogInfo('probabilistic'),
		wide: true,
		title: 'Probabilistic run',
		subtitle: 'The model integrated once per realisation, over its distributions',
		form: true,
		build: (body) => {
			// An endpoint is a *block*, and a block on the radionuclide list is
			// one series per nuclide -- so counting the endpoints counted
			// `Dose` as one where the run produces four. The dialog said 305 MB
			// and the run refused at 1.2 GB, which is a hard thing to act on
			// when the two numbers are four times apart and neither says why.
			const keeping = onlyEndpoints
				? (keptSeries ?? Math.min(series, kept.length))
				: series;
			// Held in double while that fits a tab -- or an eighth of the
			// machine's memory, where an engine holds it -- float32 past it:
			// see `holdPrecision`. What it would have been in double is said
			// too, since that is the number the reader was shown before.
			const precision = holdPrecision({ series: keeping, times, iterations }, limits.most);
			const size = estimate({ series: keeping, times, iterations, precision });
			const inDouble = estimate({ series: keeping, times, iterations });
			// What a *file* of it would be, which is the number that surprises
			// people: the realisations are written as float32, so half what
			// the run holds -- and still 2.8 GB for a large assessment.
			const asFile = estimate({ series: keeping, times, iterations, precision: 'float32' });
			// What asking for fewer costs later. A series the run did not keep
			// cannot be charted as a band, exported as realisations, or asked
			// about in *What drove it* -- so the trade is worth stating before
			// it is made rather than discovered afterwards.
			const dropped = Math.max(0, series - keeping);
			const perRun = lastSolveMs;
			// Over however many cores the run will actually use. Not a promise
			// -- the browser decides what it can start, and a machine with
			// other work on it will not give all of them -- but it is the
			// number the estimate is made with, so it is the number to show.
			const cores = Math.max(1, Math.min(chosenCores ?? workers, iterations));
			const total = perRun ? (perRun * iterations) / cores : null;
			// Past what every machine can give a tab, the reader may say to go
			// ahead; past what any machine should be asked for, not. Held by an
			// engine, the same two lines drawn in this machine's memory.
			const tooBig = size.bytes > limits.asked;
			const needsYes = !tooBig && size.bytes > limits.most;
			// What the browser says the machine has, where it says: Chrome
			// reports it rounded, and no more than 8 GB.
			const memory = typeof navigator !== 'undefined' ? navigator.deviceMemory ?? null : null;

			// --- what it would do, before what to set.
			const kinds = new Map();
			for (const e of plan) kinds.set(e.kind ?? e.spec?.kind, (kinds.get(e.kind ?? e.spec?.kind) ?? 0) + 1);
			// The inputs that vary, which the run keeps whatever else it keeps:
			// as the value each realisation drew rather than as curves, so they
			// cost next to nothing (see `inputs` in ../sim/probabilistic.js). A
			// lookup table is one at each of its points that varies, which the
			// plan names `Table@time`.
			const varying = plan.filter((e) => !varied || varied.has(slotName(e)));
			const tableOf = (name) => (String(name).includes('@')
				? String(name).slice(0, String(name).lastIndexOf('@')) : null);
			const inputParams = new Set(varying.filter((e) => !tableOf(e.name)).map((e) => e.name));
			const inputTables = new Set(varying.map((e) => tableOf(e.name)).filter(Boolean));
			const inputCount = inputParams.size + inputTables.size;
			const counted = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
			const inputWords = [
				inputParams.size ? counted(inputParams.size, 'parameter', 'parameters') : null,
				inputTables.size ? counted(inputTables.size, 'lookup table', 'lookup tables') : null,
			].filter(Boolean).join(' and ');
			// The disruptive events whose occurrences each realisation draws, and
			// the tables whose curves it takes whole.
			const drawnEvents = implicit.filter((x) => x.drawn && x.kind !== 'table').length;
			const curves = implicit.filter((x) => x.kind === 'table' && (!varied || varied.has(x.name)));
			// A table with fewer curves than the run has realisations, from where
			// it starts: the first come round again after the last.
			const round = curves.filter((x) => x.rows != null && (x.pos ?? 0) + iterations > x.rows);
			// With a distribution and all the same at the model's value, in every
			// realisation: not filled in, or one nothing can be drawn from, which
			// the list of problems names.
			const open = undrawn.filter((f) => f.open).reduce((n, f) => n + f.at.length, 0);
			const broken = undrawn.filter((f) => !f.open);
			const nothing = !varying.length && !curves.length && !drawnEvents;
			const summary = el('div', { className: 'prob-summary' },
				plan.length
					? el('p', {},
						el('b', {}, `${plan.length.toLocaleString()} value${plan.length === 1 ? '' : 's'}`),
						` drawn per realisation, from `,
						[...kinds].map(([k, v]) => `${v} ${(kindInfo(k)?.label ?? k).toLowerCase()}`).join(', '),
						drawnEvents
							? `, and the occurrences of ${counted(drawnEvents, 'disruptive event', 'disruptive events')}.`
							: '.')
					// A model whose only dice are its random events has no value
					// to draw, and said "0 values drawn … from ." for it.
					: el('p', {}, drawnEvents
						? 'No value is drawn from a distribution: each realisation draws the '
							+ `occurrences of ${counted(drawnEvents, 'disruptive event', 'disruptive events')}.`
						: 'No value is drawn from a distribution.'),
				open || broken.length
					? el('p', { className: 'prob-undrawn' }, [
						open ? `${counted(open, 'value has a distribution that is', 'values have a distribution that is')} not filled in` : null,
						broken.length ? `${open ? 'nothing' : 'Nothing'} can be drawn for ${broken.slice(0, 3).map((f) => f.name).join(', ')}`
							+ `${broken.length > 3 ? ` and ${(broken.length - 3).toLocaleString()} more` : ''}, as the list of problems says` : null,
					].filter(Boolean).join(', and ') + `: ${open + broken.length === 1 ? 'it keeps' : 'they keep'} the model’s value in every realisation.`)
					: null,
				curves.length
					? el('p', {},
						el('b', {}, counted(curves.length, 'lookup table', 'lookup tables')),
						` read whole per realisation: each realisation takes a curve of its own `
						+ `from ${curves.length === 1 ? 'it' : 'each'}, in order.`)
					: null,
				...round.map((x) => el('p', { className: 'hint' },
					`${x.name} has ${counted(x.rows, 'curve', 'curves')}${x.pos ? ` from curve ${x.pos + 1}` : ''} `
					+ `for ${counted(iterations, 'realisation', 'realisations')}: after the last, the first `
					+ 'come round again.')),
				el('p', {},
					el('b', {}, `${iterations.toLocaleString()} realisation${iterations === 1 ? '' : 's'}`),
					` of `,
					el('b', {}, `${keeping.toLocaleString()} series`),
					` over ${times.toLocaleString()} times — `,
					el('b', { className: tooBig || (needsYes && !large) ? 'is-bad' : '' }, size.text),
					' of results.'),
				precision === 'float32'
					? el('p', { className: 'hint' },
						`Held as float32: in double precision it would be ${inDouble.text}, more than `
						+ (held ? `an eighth of this machine's memory, which is what ${held} holds in double.`
							: 'every machine can give a tab.')
						+ ' Seven significant figures, which is what the '
						+ 'realisation files are written in anyway and far finer than a sample resolves — a '
						+ 'percentile read off a sample like this is uncertain in its second figure, not its '
						+ 'seventh. What reads it — the bands, the table, What drove it — works in double.')
					: null,
				el('p', { className: 'hint' },
					'Written out, every realisation of those is about ',
					el('b', {}, asFile.text),
					precision === 'float32'
						? ' — as float32, as the run holds them.'
						: ' — they are saved as float32, which is half what the run holds and '
							+ 'still finer than a sample of this size can justify.'),
				inputCount
					? el('p', { className: 'hint prob-inputs' },
						el('b', {}, `The ${inputWords} it varies`),
						`${inputCount === 1 ? ' is' : ' are'} kept whatever else is, as the value each `
						+ 'realisation drew'
						+ (inputTables.size ? ' — a table at each time point that varies, like an index —' : '')
						+ ' and can be charted, tabled and saved beside the series.')
					: null,
				// A model set to the solver's own points is the one case where
				// a sample cannot report what a single run reports, and it is
				// worth saying before the run rather than leaving the reader to
				// notice that the axis changed.
				simulation?.spacing === 'solver' || simulation?.spacing === 'both'
					? el('p', { className: 'hint' },
						'This model reports ',
						el('b', {}, simulation.spacing === 'solver'
							? 'the solver’s own points' : 'a grid and the solver’s own points'),
						'. A sample cannot: every realisation steps differently, so there '
						+ 'would be no shared time to take a percentile down. The '
						+ `realisations are reported on the grid — ${times.toLocaleString()} `
						+ 'times — and the solver is asked for exactly those, so they are as '
						+ 'accurate as any other run. Single runs are unaffected.')
					: null,
				dropped
					? el('p', { className: 'prob-warn' },
						el('b', {}, `${dropped.toLocaleString()} series`),
						' will not be kept. Those keep their single deterministic curve, '
						+ 'but they cannot be drawn as a band, exported as realisations, '
						+ 'or asked about under ',
						el('i', {}, 'What drove it'),
						' — running again is the only way back to them.')
					: null,
				total
					? el('p', {},
						'One integration took ',
						el('b', {}, howLong(perRun)),
						', so this is about ',
						el('b', { className: total > 30 * 60 * 1000 ? 'is-bad' : '' }, howLong(total)),
						cores > 1
							? ` of solving, over ${cores} cores.`
							: ' of solving.')
					: el('p', { className: 'hint' },
						'Run the model once first and this will say how long it is likely '
						+ 'to take.'),
			);
			body.append(summary);

			if (nothing) {
				body.append(el('p', { className: 'prob-warn' },
					'Nothing varies, so every realisation would be the same run.'));
			} else if (tooBig) {
				body.append(el('p', { className: 'prob-warn' },
					(held
						? `That is more than half of this machine's memory${memoryText ? ` (${memoryText})` : ''}, even `
							+ `as float32, which is as much as ${held} is asked to hold. `
						: 'That is more than a tab can hold, even as float32. ')
					+ `Keep fewer series — the model's endpoints rather than everything — or ask for fewer `
					+ 'realisations.'));
			} else if (needsYes && held) {
				// Held by the engine: the tab keeps the bands and the draws, and
				// the machine's memory is what the realisations take.
				const yes = el('input', { type: 'checkbox', checked: large });
				yes.addEventListener('change', () => { large = yes.checked; modal.refresh(); });
				body.append(el('div', { className: 'prob-warn prob-large' },
					el('p', {},
						el('b', {}, `${size.text} is more than an eighth of this machine's memory`
							+ `${memoryText ? ` (${memoryText})` : ''}.`),
						` ${held} holds the realisations, not this tab, and they fit in half of it; with other `
						+ 'large programs open the machine may slow down while the run holds them. '
						+ `Fewer series or fewer realisations bring it under ${mostText}.`),
					el('label', { className: 'prob-large-yes' }, yes,
						` Let ${held} hold ${size.text} — this machine has the memory for it`)));
			} else if (needsYes) {
				// Past what every machine can give a tab, and within what one
				// with the memory can: the reader knows which kind this is.
				const yes = el('input', { type: 'checkbox', checked: large });
				yes.addEventListener('change', () => { large = yes.checked; modal.refresh(); });
				body.append(el('div', { className: 'prob-warn prob-large' },
					el('p', {},
						el('b', {}, `${size.text} is more than every machine can give a tab.`),
						' On a computer with plenty of memory — 16 GB or more — it runs; on one without, '
						+ 'the browser may close the tab partway through, and the run with it. '
						+ (memory != null && memory < 8
							? `This browser says the machine has about ${memory} GB, which is not enough. `
							: '')
						+ 'Fewer series or fewer realisations bring it under 1 GB.'),
					el('label', { className: 'prob-large-yes' }, yes,
						` Hold ${size.text} in this tab — this machine has the memory for it`)));
			}

			// --- the numbers.
			const numberRow = (label, get, set, hint) => {
				const input = el('input', {
					type: 'text', className: 'mono', value: String(get()), spellcheck: false,
				});
				input.addEventListener('change', () => {
					const v = typedNumber(input.value, NaN);
					if (Number.isFinite(v)) { set(v); modal.refresh(); } else input.value = String(get());
				});
				return el('div', { className: 'pdf-row' },
					el('label', { title: hint }, label), input);
			};
			body.append(numberRow('Realisations', () => iterations,
				(v) => { iterations = Math.max(1, Math.round(v)); },
				'How many times the model is integrated.'));
			body.append(numberRow('Seed', () => seed, (v) => { seed = Math.round(v); },
				'The run is a function of this and nothing else: the same seed gives '
				+ 'the same realisations, which is what makes a result quotable.'));

			const how = el('select', {});
			for (const [v, text, why] of [
				['latin', 'Latin hypercube', 'One draw from each of N equal slices of every '
					+ 'distribution, shuffled — so the range is covered evenly instead of '
					+ 'clumping. What an assessment uses, and what the file says.'],
				['random', 'Independent draws', 'Each value drawn on its own. Simpler, and '
					+ 'needs more realisations to reach the same coverage.'],
			]) {
				how.append(el('option', { value: v, selected: latin === (v === 'latin'), title: why }, text));
			}
			how.addEventListener('change', () => { latin = how.value === 'latin'; });
			body.append(el('div', { className: 'pdf-row' }, el('label', {}, 'Sampling'), how));
			body.append(coresRow({
				auto: workers, value: chosenCores,
				onChange: (n) => { chosenCores = n; modal.refresh(); },
			}));

			// --- a partial run: vary some of them, hold the rest.
			//
			// Worth its own control because of what it answers. "How much of
			// this spread is that one parameter?" cannot be read off a
			// correlation -- a correlation ranks what the sample happens to
			// show. Run it twice, once with everything varying and once with
			// one input held at its value, and the difference between the two
			// bands *is* the answer.
			//
			// That only works because a parameter's draws do not depend on
			// which other parameters were sampled: the held ones are held, and
			// every other input takes exactly the numbers it took in the full
			// run. See `streamFor` in ../domain/sample.js, which is what makes
			// this a comparison rather than a second experiment.
			if (everything.length > 1) {
				const box = el('input', { type: 'checkbox', checked: showPartial });
				box.addEventListener('change', () => {
					showPartial = box.checked;
					if (showPartial && !varied) varied = new Set(everything);
					if (!showPartial) varied = null;
					modal.refresh();
				});
				body.append(el('div', { className: 'pdf-row' },
					el('label', { title: 'Hold some of the sampled inputs at the value the '
						+ 'model holds and vary the rest. Everything that does vary takes '
						+ 'exactly the numbers it takes in a full run, so the two are '
						+ 'comparable.' }, 'Vary only some'), box));

				if (showPartial) {
					const chosen = varied ?? new Set(everything);
					const q = partialQuery.trim().toLowerCase();
					const found = q ? everything.filter((n) => n.toLowerCase().includes(q)) : everything;
					const search = el('input', {
						type: 'search', className: 'ep-search', value: partialQuery,
						placeholder: `Search ${everything.length.toLocaleString()} sampled inputs`,
						'aria-label': 'Search the sampled inputs',
					});
					search.addEventListener('input', () => { partialQuery = search.value; modal.refresh(); });
					const all = el('button', { type: 'button', className: 'ghost' }, 'All');
					all.addEventListener('click', () => { varied = new Set(everything); modal.refresh(); });
					const none = el('button', { type: 'button', className: 'ghost' }, 'None');
					none.addEventListener('click', () => { varied = new Set(); modal.refresh(); });
					body.append(el('div', { className: 'pdf-row pdf-row-wide is-line' },
						el('label', {}, 'Varying'), search, all, none));

					const list = el('div', { className: 'prob-list' });
					for (const name of found.slice(0, 200)) {
						const tick = el('input', { type: 'checkbox', checked: chosen.has(name) });
						tick.addEventListener('change', () => {
							if (tick.checked) chosen.add(name); else chosen.delete(name);
							varied = chosen;
							modal.refresh();
						});
						list.append(el('label', { className: 'prob-item is-pick' },
							tick, el('code', {}, name)));
					}
					if (found.length > 200) {
						list.append(el('div', { className: 'prob-more' },
							`Showing 200 of ${found.length.toLocaleString()} — narrow the search.`));
					}
					body.append(list);
					body.append(el('p', { className: 'prob-more' },
						`${chosen.size.toLocaleString()} of ${everything.length.toLocaleString()} `
						+ 'varying; the rest stay at the value the model holds.'));
				}
			}

			// --- correlations: inputs the model says move together.
			//
			// A rank correlation between two sampled inputs, or across every
			// index of one parameter. Applied as a permutation of the draws
			// (Iman and Conover), so each input keeps exactly the values it
			// would have had and only which realisation gets which changes;
			// inputs outside a pair are untouched.
			if (plan.length > 1) {
				const box = el('input', { type: 'checkbox', checked: showCorrelations });
				box.addEventListener('change', () => { showCorrelations = box.checked; modal.refresh(); });
				body.append(el('div', { className: 'pdf-row' },
					el('label', { title: 'Make two sampled inputs, or every index of one '
						+ 'parameter, move together with a chosen rank correlation. The '
						+ 'sorption coefficients of one element in several compartments are '
						+ 'the usual case.' }, 'Correlate inputs'), box));
				if (showCorrelations) {
					const list = el('div', { className: 'prob-list' });
					const rInput = (c, i) => {
						const r = el('input', { type: 'text', className: 'mono corr-r', value: String(c.r ?? 0.8), 'aria-label': `Correlation of row ${i + 1}` });
						r.addEventListener('change', () => {
							const v = typedNumber(r.value, NaN);
							if (Number.isFinite(v) && v >= -1 && v <= 1) c.r = v; else r.value = String(c.r);
						});
						return r;
					};
					const pick = (value, options, onPick, label) => oneOf(value, options, (o) => { onPick(o); modal.refresh(); },
						{ label, className: 'corr-pick', title: 'Which input', noun: 'input' });
					correlations.forEach((c, i) => {
						const del = el('button', { type: 'button', className: 'ghost icon', title: 'Remove', 'aria-label': `Remove row ${i + 1}` }, '×');
						del.addEventListener('click', () => { correlations.splice(i, 1); modal.refresh(); });
						const row = el('div', { className: 'prob-item corr-row', title: describeCorrelation(c) });
						if (c.group != null) {
							row.append(el('span', { className: 'corr-kind' }, 'every index of'),
								pick(c.group, groupable, (v) => { c.group = v; }, `Parameter of row ${i + 1}`),
								el('span', { className: 'corr-kind' }, 'at r ='), rInput(c, i), del);
						} else {
							row.append(pick(c.a ?? '', everything, (v) => { c.a = v; }, `First input of row ${i + 1}`),
								el('span', { className: 'corr-kind' }, 'with'),
								pick(c.b ?? '', everything, (v) => { c.b = v; }, `Second input of row ${i + 1}`),
								el('span', { className: 'corr-kind' }, 'at r ='), rInput(c, i), del);
						}
						list.append(row);
					});
					const addPair = el('button', { type: 'button', className: 'ghost' }, 'Add a pair');
					addPair.addEventListener('click', () => {
						correlations.push({ a: everything[0], b: everything[Math.min(1, everything.length - 1)], r: 0.8 });
						modal.refresh();
					});
					const addGroup = el('button', { type: 'button', className: 'ghost', disabled: !groupable.length,
						title: groupable.length ? 'Every sampled index of one parameter, pairwise'
							: 'No parameter here has more than one sampled index.' }, 'Add a group');
					addGroup.addEventListener('click', () => {
						correlations.push({ group: groupable[0], r: 0.9 });
						modal.refresh();
					});
					body.append(list, el('div', { className: 'pdf-row is-line' }, addPair, addGroup));
					body.append(el('p', { className: 'prob-more' },
						'Rank (Spearman) correlations. A set that no real inputs could have — A with B '
						+ 'at 0.9, B with C at 0.9, A with C at −0.9 — is moved to the nearest one that '
						+ 'is possible, and the run says so.'));
				}
			}

			// What is kept, and where that is decided. The row is here even
			// with no endpoints chosen yet: the tick box alone said how many
			// there were and nothing said *which*, and the only other place
			// the list is chosen is Save → Model with results.
			{
				const box = el('input', {
					type: 'checkbox', checked: onlyEndpoints, disabled: !kept.length,
				});
				box.addEventListener('change', () => { onlyEndpoints = box.checked; modal.refresh(); });
				const row = el('div', { className: 'pdf-row prob-keep' },
					el('label', { title: kept.length
						? 'The blocks this model was saved as being about. Keeping every '
							+ 'series of every realisation is what makes a probabilistic '
							+ 'run expensive.'
						: 'This model has no endpoint list yet, so every series of every '
							+ 'realisation would be kept. Choose blocks… picks them.' },
					kept.length
						? `Keep only the ${kept.length} endpoint${kept.length === 1 ? '' : 's'}`
						: 'Keep only the endpoints'),
					box);
				if (onChooseEndpoints) {
					const pick = el('button', {
						type: 'button', className: 'ghost prob-endpoints',
						title: 'Pick which blocks the run keeps. A block brings every index '
							+ 'of it, and the choice is saved with the model.',
					}, 'Choose blocks\u2026');
					pick.addEventListener('click', () => onChooseEndpoints((names, count = null) => {
						kept = [...(names ?? [])];
						keptSeries = count;
						onlyEndpoints = kept.length > 0;
						modal.refresh();
					}));
					row.append(pick);
				}
				body.append(row);
			}

			// --- what will be sampled, so it can be checked.
			if (plan.length || implicit.length) {
				const list = el('div', { className: 'prob-list' });
				for (const e of plan.slice(0, 12)) {
					const where = Object.values(e.index ?? {});
					list.append(el('div', { className: 'prob-item' },
						el('code', {}, `${e.name}${where.length ? `[${where.join(' · ')}]` : ''}`),
						el('span', {}, e.spec ? describePDF(e.spec) : e.kind)));
				}
				if (plan.length > 12) {
					list.append(el('div', { className: 'prob-more' },
						`and ${(plan.length - 12).toLocaleString()} more`));
				}
				// And what is a distribution without being a parameter's: a
				// random event's occurrences, drawn for each realisation, and a
				// waste package's way of failing, which is not -- it is a spread
				// over the packages within one run, and every realisation follows
				// its expected curve. Listed so that a Weibull in a block's
				// settings is accounted for rather than looked for.
				for (const x of implicit) {
					list.append(el('div', { className: `prob-item prob-implicit${x.drawn ? '' : ' is-not-drawn'}` },
						el('code', {}, x.name),
						el('span', {}, x.kind === 'table'
							? `lookup table read whole — ${x.what}, a curve of its own in each realisation`
							: x.drawn
								? `${x.what} — its occurrences, drawn for each realisation`
								: `${x.what} — not drawn: every realisation follows the expected failure `
									+ 'curve. A spread on its scale or shape is a parameter that is.')));
				}
				body.append(el('details', { className: 'prob-plan', 'data-fold': 'plan' },
					el('summary', {}, 'What will be sampled'), list));
			}

			const go = el('button', {
				type: 'button', className: 'primary', disabled: nothing || tooBig || (needsYes && !large),
			}, 'Run');
			go.addEventListener('click', () => {
				modal.close();
				onRun({
					iterations, seed, latin,
					cores: chosenCores,
					blocks: onlyEndpoints && kept.length ? kept : null,
					varied: varied ? [...varied] : null,
					correlations: showCorrelations ? correlations.map((c) => ({ ...c })) : [],
					large: needsYes && large,
				});
			});
			const cancel = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
			cancel.addEventListener('click', () => modal.close());
			// The way out of a sample, beside the way into one. A reader who
			// opens this dialog is thinking about the realisations, which is
			// where "I am done with the last lot" is worth offering.
			const foot = el('div', { className: 'pdf-foot' },
				el('span', { className: 'pdf-note' },
					'Stop is available while it runs, and leaves the results from before.'));
			if (onDiscard) {
				const drop = el('button', { type: 'button', className: 'ghost' }, 'Discard sample');
				drop.title = 'Throw away the realisations already held, without running. '
					+ 'The model is not touched.';
				drop.addEventListener('click', () => { modal.close(); onDiscard(); });
				foot.append(drop);
			}
			foot.append(cancel, go);
			body.append(foot);
		},
	});
	return modal;
}

/**
 * Which realisation to run again in full.
 *
 * GoldSim's "Run the following Realization only". A number rather than a
 * pick from a list: the reader has one in mind, from a table or a category,
 * and a list of a thousand is not a way to say it.
 */
export function openReplayDialog({ iterations, seed, suggested = 1, onRun }) {
	let which = Math.min(iterations, Math.max(1, Math.round(suggested)));
	const modal = openModal({
		info: dialogInfo('replay'),
		title: 'Replay a realisation',
		subtitle: `One of the ${iterations.toLocaleString()} realisations of seed ${seed}, `
			+ 'run again as an ordinary run — every series of it, not only the ones the band kept',
		form: true,
		build: (body) => {
			const input = el('input', { type: 'text', className: 'mono', value: String(which) });
			input.addEventListener('change', () => {
				const v = Math.round(typedNumber(input.value));
				if (Number.isFinite(v) && v >= 1 && v <= iterations) which = v; else input.value = String(which);
			});
			body.append(el('div', { className: 'pdf-row' },
				// Joined on both sides, so that the two of a range stay on one line.
				el('label', {}, `Realisation (1\u2060–\u2060${iterations.toLocaleString()})`), input));
			body.append(el('p', { className: 'hint' },
				'Rebuilt from the seed and the input names, not read back from the run: the same '
				+ 'settings give the same draws, so this is that realisation to the last digit, and '
				+ 'the values it used are listed with the result.'));
			const go = el('button', { type: 'button', className: 'primary' }, 'Run');
			go.addEventListener('click', () => { modal.close(); onRun(which - 1); });
			const cancel = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
			cancel.addEventListener('click', () => modal.close());
			body.append(el('div', { className: 'pdf-foot' }, el('span', { className: 'pdf-note' }, ''), cancel, go));
		},
	});
	return modal;
}

/**
 * The percentiles the bands are drawn at, as pairs.
 *
 * Typed as "5–95, 25–75": a band is two percentiles, and asking for them as a
 * pair is asking for what will be drawn. Parsed to the sorted list of
 * probabilities the worker wants; the median is always in it.
 */
export function parseBands(text) {
	const out = new Set([0.5]);
	for (const v of readRanges(text).pairs.flat()) {
		if (v > 0 && v < 100) out.add(v / 100);
	}
	return [...out].sort((a, b) => a - b);
}

/**
 * What the bands typed come to, in words: the ones that will be drawn, and why
 * not the others. A band leaves as much out above as below, so of `10–80` there
 * is nothing to draw, and that was nowhere said.
 */
export function describeBands(text) {
	const { pairs, bad } = readRanges(text);
	const drawn = bandPairs(parseBands(text)).map((pair) => pair.map(percentOf));
	const has = (pair) => drawn.some((d) => d[0] === Math.min(...pair) && d[1] === Math.max(...pair));
	const out = [drawn.length
		? `Drawn: ${drawn.map((d) => d.join('–')).join(', ')} and the median.`
		: 'No band to draw. Write them as pairs of percentages, 5–95, 25–75.'];
	const uneven = pairs.filter((pair) => !has(pair)).map((pair) => pair.join('–'));
	if (uneven.length) {
		out.push(`${uneven.join(', ')} ${uneven.length > 1 ? 'are no bands' : 'is no band'}: `
			+ 'one leaves as much out above as below, and more than nothing, as 5–95 does.');
	}
	if (bad.length) out.push(`${bad.map((w) => `'${w}'`).join(', ')} ${bad.length > 1 ? 'are not pairs' : 'is not a pair'}.`);
	return out.join(' ');
}

/** The pairs a percentile list draws, outermost first: (p, 1−p) for each p below the median. */
export function bandPairs(percentiles) {
	const ps = [...new Set(percentiles)].filter((p) => p > 0 && p < 1).sort((a, b) => a - b);
	const pairs = [];
	for (const p of ps) {
		if (p >= 0.5) break;
		const mirror = ps.find((q) => Math.abs(q - (1 - p)) < 1e-9);
		if (mirror != null) pairs.push([p, mirror]);
	}
	return pairs;
}

/** The pairs as text, for the field. */
export function bandsText(percentiles) {
	return bandPairs(percentiles).map(([a, b]) => `${percentOf(a)}–${percentOf(b)}`).join(', ');
}

export function openBandsDialog({ percentiles, showMean = false, onApply }) {
	let text = bandsText(percentiles) || '5–95, 25–75';
	let mean = !!showMean;
	const modal = openModal({
		info: dialogInfo('bands'),
		title: 'Bands',
		subtitle: 'Which percentiles the probabilistic bands are drawn at',
		form: true,
		build: (body) => {
			const input = el('input', { type: 'text', className: 'mono', value: text, placeholder: '5–95, 25–75' });
			const said = el('p', { className: 'hint', role: 'status' }, describeBands(text));
			input.addEventListener('input', () => {
				text = input.value;
				said.textContent = describeBands(text);
			});
			body.append(el('div', { className: 'pdf-row pdf-row-wide' }, el('label', {}, 'Pairs'), input), said);
			const box = el('input', { type: 'checkbox', checked: mean });
			box.addEventListener('change', () => { mean = box.checked; });
			body.append(el('div', { className: 'pdf-row' },
				el('label', { title: 'Draw the mean of the realisations as a dashed line beside the '
					+ 'median. For a skewed output the two are far apart, and which one a '
					+ 'reader means is worth seeing.' }, 'Show the mean'), box));
			body.append(el('p', { className: 'hint' },
				'Outermost pair first is the convention, but any order works; the median is '
				+ 'always drawn as the line. GoldSim’s default set is 1–99, 5–95, 15–85, 25–75, 35–65, 45–55.'));
			const go = el('button', { type: 'button', className: 'primary' }, 'Apply');
			go.addEventListener('click', () => {
				const list = parseBands(text);
				if (list.length < 3) return;
				modal.close();
				onApply({ percentiles: list, showMean: mean });
			});
			const cancel = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
			cancel.addEventListener('click', () => modal.close());
			body.append(el('div', { className: 'pdf-foot' },
				el('span', { className: 'pdf-note' }, 'Saved with the model; redrawn at once when a run stands.'),
				cancel, go));
		},
	});
	return modal;
}
