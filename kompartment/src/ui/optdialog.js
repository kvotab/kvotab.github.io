/**
 * Solving for the inputs, rather than running with them.
 *
 * Two lists and a method. The first says what the answer has to be -- one or
 * more endpoints with the value each is supposed to come out at; the second
 * says what may move to get there, and between which bounds. Everything else
 * is a consequence of those two, including which algorithm is worth using.
 *
 * **The bounds are the important half and the easy one to leave out.** A
 * search told only "vary the leach rate" will put it at 1e40 if that fits the
 * numbers, and a model is a set of assumptions about what is physical. So a
 * variable arrives with the value it has, a range around it, and -- for
 * anything known to within orders of magnitude, which is most rate constants
 * here -- a logarithmic search, because stepping 5% of a range that spans six
 * decades spends every evaluation in the top one.
 *
 * **Nothing is changed until it is asked for.** A solved problem is a set of
 * numbers on screen; the model still holds what it held. Two buttons then:
 * run it at those values, which shows what they do without keeping them, and
 * update the parameters, which is the edit.
 */

import { asRead, el, rowNames } from './parts.js';
import { openModal } from './modal.js';
import { renderPicker, pickerState } from './pick.js';
import { METHODS, SCALES, SPACES, boundOf, entryOf } from '../domain/optimise.js';
import { targetsFrom } from '../domain/references.js';
import { WHENS } from '../sim/calibrate.js';
import { dialogInfo } from './dialoginfo.js';
import { typedText } from './readnum.js';

const fmt = (v) => {
	if (v == null || !Number.isFinite(v)) return '—';
	if (v === 0) return '0';
	return Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3 ? v.toExponential(4) : String(Number(v.toPrecision(6)));
};

/** Whether what a box holds is a number, and not empty. */
const isNumber = (v) => String(v ?? '').trim() !== '' && Number.isFinite(Number(v));

/** What keeps a search from being started, in words, or null when nothing does. */
export function setupProblem({ targets, variables }, timeUnit = 'year') {
	const bad = (v) => (isNumber(v) || String(v ?? '').trim() === '' ? null : `\u2018${v}\u2019 is not a number`);
	for (const t of targets) {
		const why = bad(t.value) ?? (t.when === 'at' ? bad(t.time) : null) ?? bad(t.weight ?? 1);
		if (why) return `${why}, at ${t.output}.`;
		if (t.when === 'at' && !isNumber(t.time)) return `Say at which ${timeUnit} ${t.output} is read.`;
		if (!(Number(t.weight ?? 1) > 0)) return `The weight of ${t.output} has to be above zero. Take its row away to leave it out.`;
	}
	for (const v of variables) {
		const why = bad(v.lower) ?? bad(v.upper);
		if (why) return `${why}, at ${v.key}.`;
		if (!isNumber(v.lower) || !isNumber(v.upper)) return `${v.key} needs both its bounds.`;
	}
	if (!targets.length || !variables.length || targets.some((t) => !isNumber(t.value))) {
		return 'Every endpoint needs a value, and something has to be allowed to vary.';
	}
	return null;
}

/**
 * The points of measured data a search does not aim at yet, as its targets:
 * those the run covers, and none twice.
 *
 * @param {{of: string, points: object[]}} set  see ../domain/references.js
 * @param {object[]} targets  what the search aims at already
 * @param {number[]} span     when the run starts and ends
 * @returns {{targets: object[], outside: number}}
 */
export function measuredTargets(set, targets, [start, end]) {
	const inside = set.points.filter((p) => p.t >= start && p.t <= end);
	const has = (t) => targets.some((o) => o.output === t.output && o.when === 'at' && Number(o.time) === t.time);
	return {
		targets: targetsFrom(set.of, inside).filter((t) => !has(t)),
		outside: set.points.length - inside.length,
	};
}

/** When a target is read, in the fewest words. */
const whenSays = (t, unit) => (t.when === 'peak' ? 'highest' : t.when === 'end' ? 'at the end' : `${fmt(Number(t.time))} ${unit}`);

/** A number box that reports what was typed and nothing else. */
function numberBox(value, onSet, { width = '7em', placeholder = '', label = '' } = {}) {
	const box = el('input', {
		type: 'text', value: value == null ? '' : String(value), placeholder,
		className: 'opt-num mono',
	});
	if (label) box.setAttribute('aria-label', label);
	box.style.width = width;
	box.addEventListener('change', () => onSet(typedText(box.value)));
	return box;
}

/** What a row is about, and the unit its numbers are in. */
const about = (name, unit) => el('div', { className: 'opt-about' }, el('span', { className: 'opt-name', title: name }, name), unit ? el('span', { className: 'opt-unit' }, unit) : null);

/**
 * The words over the columns of a list. Not for a screen reader, to which each
 * box says in full what it is; and where there is no width for columns each
 * stands over its own box instead, from `data-head`.
 */
const heads = (...words) => el('div', { className: 'opt-heads', 'aria-hidden': 'true' }, ...words.map((w) => el('span', {}, w)));
const under = (head, ...what) => el('div', { className: 'opt-cell', 'data-head': head }, ...what);

/** The button that takes a row away. */
function dropButton(name, drop) {
	const b = el('button', { type: 'button', className: 'ghost icon', title: 'Remove', 'aria-label': `Remove ${name}` }, '×');
	b.addEventListener('click', drop);
	return b;
}

/** A number worked out here, without the digits its working out left at its end. */
const tidy = (v) => Number(v.toPrecision(12));

/** How many endpoints the window shows before the list of them scrolls by itself. */
const LONG_LIST = 12;

/** A sub-dialog of tick boxes, for adding rows to either list. */
function addFrom(items, { title, noun, chosen, onDone }) {
	const picked = new Set();
	const ui = pickerState();
	let handle = null;
	handle = openModal({
		info: dialogInfo('optimise-add'),
		title,
		wide: true,
		build(body) {
			body.replaceChildren();
			const box = el('div', {});
			const go = el('button', { type: 'button', className: 'primary' },
				picked.size ? `Add ${picked.size}` : 'Add');
			renderPicker(box, {
				items: items.filter((i) => !chosen.has(i.key)),
				chosen: picked,
				ui,
				onChange: () => handle.refresh(),
				// A tick has to reach the button, or the list says one is
				// chosen and the only way on stays greyed out.
				onTick: (n) => { go.disabled = !n; go.textContent = n ? `Add ${n}` : 'Add'; },
				noun,
			});
			body.append(box);
			go.disabled = !picked.size;
			go.addEventListener('click', () => { handle.close(); onDone([...picked]); });
			const cancel = el('button', { type: 'button', className: 'ghost' }, 'Cancel');
			cancel.addEventListener('click', () => handle.close());
			body.append(el('div', { className: 'pdf-foot' },
				el('span', { className: 'pdf-note' }, 'Ticked rows are added to the list.'),
				cancel, go));
		},
	});
}

/**
 * @param {object} opts
 * @param {Array} opts.outputs    pickable endpoints `{key, name, kind, unit}`
 * @param {Array} opts.variables  pickable parameters, with their values
 * @param {number[]} [opts.span]  when the run starts and ends
 * @param {string} [opts.timeUnit]
 * @param {Array<{name, of, points}>} [opts.measured]  the model's measured
 *   data that is of one of the endpoints
 * @param {number|null} [opts.fit]  which of them to aim at from the start
 * @param {object} opts.setup     what was set up last time, kept on the model
 * @param {(setup) => void} opts.onRun        start it
 * @param {() => void} opts.onStop
 * @param {(values) => void} opts.onApply     write the values into the model
 * @param {(values) => void} opts.onTry       run the model at them, no edit
 * @param {(setup, result) => void} [opts.onPrecision]  work out how well an
 *   answer that came without it is known -- one from an engine
 * @param {() => void} [opts.onClose]
 */
export function openOptimiseDialog({
	outputs = [], variables = [], span = [0, Infinity], timeUnit = 'year', measured = [], fit = null, setup = null,
	onRun, onStop, onApply, onTry, onChange = null, onPrecision = null, onClose,
}) {
	const byVar = new Map(variables.map((v) => [v.key, v]));
	const units = new Map(outputs.map((o) => [o.key, o.unit]));
	const state = {
		targets: (setup?.targets ?? []).map((t) => ({ ...t })),
		variables: (setup?.variables ?? []).map((v) => ({ ...v })),
		method: setup?.method ?? 'lm',
		maxEvals: setup?.maxEvals ?? 300,
		// Set while it runs, and replaced by the answer: how far it has got,
		// or what it is doing before it has begun (`stage`).
		running: null,
		result: null,
		error: null,
		// Working out how well an answer from an engine is known, and why
		// that could not be done.
		precisionRunning: false,
		precisionError: null,
		// The setup the answer on screen is an answer *to*. Changing a bound
		// or a target makes it an answer to a different question, and the one
		// thing worse than no answer is one that quietly belongs to the
		// problem before the one being looked at.
		ranWith: null,
		// What was just added, until something else is changed.
		added: '',
	};

	let handle = null;
	const redraw = () => handle?.refresh();
	/** When the search that goes was started. */
	let began = 0;
	/** The line that says how far it has got. */
	let line = null;
	const changed = () => { state.added = ''; onChange?.(snapshot()); redraw(); };
	/** Takes the points of measured data for targets, and says what came of it. */
	const aimAt = (sets) => {
		const said = [];
		for (const set of sets) {
			const { targets, outside } = measuredTargets(set, state.targets, span);
			state.targets.push(...targets);
			said.push(`${targets.length ? `${targets.length.toLocaleString('en')} of ${set.name} added` : `No more of ${set.name} to add`}`
				+ (outside ? `, ${outside.toLocaleString('en')} left out: outside the run` : ''));
		}
		changed();
		state.added = `${said.join('. ')}.`;
		redraw();
	};
	const snapshot = () => ({
		targets: state.targets.map((t) => ({ ...t })),
		variables: state.variables.map((v) => ({ ...v })),
		method: state.method,
		maxEvals: state.maxEvals,
	});

	handle = openModal({
		info: dialogInfo('optimise'),
		title: 'Optimise',
		wide: true,
		onClose,
		build(body) {
			body.replaceChildren();

			// ---------------------------------------------------- the targets
			body.append(el('h3', { className: 'opt-head' }, 'What these should come to'));
			if (!state.targets.length) {
				body.append(el('p', { className: 'hint' },
					'Nothing yet. Add an endpoint and say what value it is supposed to have — '
					+ 'a measurement, a regulatory limit, a number from another assessment.'));
			}
			const tlist = el('div', { className: 'opt-list' });
			if (state.targets.length) tlist.append(heads('Endpoint', 'Read', 'Should be', 'Miss measured', 'Weight'));
			// Of one series there may be many: a row for each point measured of it.
			const names = rowNames(state.targets.map((t) => t.output));
			state.targets.forEach((t, i) => {
				const unit = units.get(t.output);
				const name = names[i];
				const when = el('select', { className: 'opt-when', 'aria-label': `When ${name} is read` });
				for (const [key, w] of Object.entries(WHENS)) {
					when.append(el('option', { value: key, selected: t.when === key }, w.label));
				}
				when.addEventListener('change', () => { t.when = when.value; changed(); });
				const read = under('Read', when);
				if (t.when === 'at') {
					// Any time of the run: a search has the model solved at
					// the times its endpoints name, saved ones or not.
					const at = numberBox(t.time, (v) => { t.time = isNumber(v) ? Number(v) : v; changed(); },
						{ width: '6em', label: `The time ${name} is read at, in ${timeUnit}` });
					at.classList.add('opt-at');
					read.append(at, el('span', { className: 'opt-eq' }, timeUnit));
				}

				const scale = el('select', { className: 'opt-scale', 'aria-label': `How the miss of ${name} is measured` });
				for (const [key, s] of Object.entries(SCALES)) {
					scale.append(el('option', {
						value: key, selected: t.scale === key, title: s.blurb,
					}, s.label));
				}
				scale.addEventListener('change', () => { t.scale = scale.value; changed(); });

				tlist.append(el('div', { className: 'opt-row' }, about(t.output, unit), read,
					under('Should be', numberBox(t.value, (v) => { t.value = v; changed(); },
						{ label: `What ${name} should be${unit ? `, in ${unit}` : ''}` })),
					under('Miss measured', scale),
					under('Weight', numberBox(t.weight ?? 1, (v) => { t.weight = isNumber(v) ? Number(v) : v; changed(); },
						{ width: '4em', label: `The weight of ${name}` })),
					dropButton(name, () => { state.targets.splice(i, 1); changed(); })));
			});
			tlist.classList.toggle('is-long', state.targets.length > LONG_LIST);
			body.append(tlist);
			const out = state.targets.filter((t) => t.when === 'at' && isNumber(t.time) && (Number(t.time) < span[0] || Number(t.time) > span[1]));
			if (out.length) {
				body.append(el('p', { className: 'prob-warn' },
					`The run is ${fmt(span[0])} to ${fmt(span[1])} ${timeUnit}, so ${out[0].output} at ${fmt(Number(out[0].time))} `
					+ `${out.length > 1 ? `and ${(out.length - 1).toLocaleString('en')} more are` : 'is'} read at the nearer end of it.`));
			}
			if (state.added) body.append(el('p', { className: 'hint', role: 'status' }, state.added));
			const addT = el('button', { type: 'button', className: 'ghost' }, 'Add endpoints…');
			addT.addEventListener('click', () => addFrom(outputs, {
				title: 'Which endpoints',
				noun: 'endpoint',
				chosen: new Set(state.targets.map((t) => t.output)),
				onDone: (keys) => {
					for (const k of keys) {
						state.targets.push({
							output: k, when: 'end', time: Number.isFinite(span[1]) ? span[1] : 0,
							value: '', scale: 'relative', weight: 1,
						});
					}
					changed();
				},
			}));
			const adds = el('div', { className: 'opt-adds' }, addT);
			if (measured.length) {
				const addM = el('button', { type: 'button', className: 'ghost' }, 'Add measured points…');
				addM.addEventListener('click', () => {
					if (measured.length === 1) { aimAt(measured); return; }
					addFrom(measured.map((m, i) => ({
						key: String(i), name: m.name.includes(m.of) ? m.name : `${m.name} — ${m.of}`,
						kind: 'measured data', unit: m.unit ?? '', count: m.points.length, system: '',
					})), {
						title: 'Which measurements', noun: 'set', chosen: new Set(),
						onDone: (keys) => aimAt(keys.map((k) => measured[Number(k)])),
					});
				});
				adds.append(addM);
			}
			body.append(adds);

			// -------------------------------------------------- the variables
			body.append(el('h3', { className: 'opt-head' }, 'What may vary'));
			if (!state.variables.length) {
				body.append(el('p', { className: 'hint' },
					'Nothing yet. Add a parameter and give it bounds — a search with no '
					+ 'bounds will happily put a rate at 1e40 if that fits the numbers.'));
			}
			const vlist = el('div', { className: 'opt-list' });
			if (state.variables.length) vlist.append(heads('Parameter', 'Now', 'From', 'To', 'Searched'));
			state.variables.forEach((v, i) => {
				const known = byVar.get(v.key);
				const unit = known?.unit;
				const bound = (key, word) => under(word, numberBox(v[key], (x) => { v[key] = x; changed(); },
					{ label: `${v.key} ${word.toLowerCase()}${unit ? `, in ${unit}` : ''}` }));

				const space = el('select', { className: 'opt-space', 'aria-label': `How ${v.key} is searched` });
				for (const [key, s] of Object.entries(SPACES)) {
					space.append(el('option', {
						value: key, selected: v.space === key, title: s.blurb ?? '',
					}, s.label));
				}
				space.addEventListener('change', () => { v.space = space.value; changed(); });

				vlist.append(el('div', { className: 'opt-row' }, about(v.key, unit),
					under('Now', el('span', { className: 'opt-now mono' }, fmt(known?.value))),
					bound('lower', 'From'), bound('upper', 'To'), under('Searched', space),
					dropButton(v.key, () => { state.variables.splice(i, 1); changed(); })));
			});
			body.append(vlist);
			const addV = el('button', { type: 'button', className: 'ghost' }, 'Add parameters…');
			addV.addEventListener('click', () => addFrom(variables, {
				title: 'Which parameters may vary',
				noun: 'parameter',
				chosen: new Set(state.variables.map((v) => v.key)),
				onDone: (keys) => {
					for (const k of keys) {
						const known = byVar.get(k);
						const at = Number(known?.value);
						// A decade either side of what it holds, in the
						// logarithm where that is possible -- which is the
						// range somebody would type, and the one they can then
						// argue with.
						const log = Number.isFinite(at) && at > 0;
						state.variables.push({
							key: k,
							// A tenth of 1e-5 is 1.0000000000000002e-6 to a computer.
							lower: tidy(log ? at / 10 : (Number.isFinite(at) ? at - Math.abs(at) - 1 : 0)),
							upper: tidy(log ? at * 10 : (Number.isFinite(at) ? at + Math.abs(at) + 1 : 1)),
							space: log ? 'log' : 'linear',
						});
					}
					changed();
				},
			}));
			body.append(addV);

			// ----------------------------------------------------- the method
			body.append(el('h3', { className: 'opt-head' }, 'How'));
			const how = el('div', { className: 'opt-how' });
			const sel = el('select', { 'aria-label': 'Method' });
			for (const [key, m] of Object.entries(METHODS)) {
				sel.append(el('option', { value: key, selected: state.method === key }, m.label));
			}
			sel.addEventListener('change', () => { state.method = sel.value; changed(); });
			how.append(sel, 'at most', numberBox(state.maxEvals, (v) => {
				state.maxEvals = Math.max(10, Math.round(Number(v) || 300));
				changed();
			}, { width: '5em', label: 'At most this many evaluations' }), 'evaluations');
			body.append(how);
			body.append(el('p', { className: 'hint' }, METHODS[state.method]?.blurb ?? ''));
			body.append(el('p', { className: 'hint' },
				'Each evaluation is a whole run of the model, so the count is the time this '
				+ 'takes. Stop is available while it goes.'));

			// ---------------------------------------------------- what it said
			//
			// An answer is about the setup it was asked of. Edit a bound and
			// it is still a real answer -- the values solved something -- but
			// not this problem, and saying so is the difference between a
			// stale number and a wrong one.
			const stale = !!state.result && state.ranWith !== JSON.stringify(snapshot());
			if (state.error) body.append(el('p', { className: 'prob-warn' }, asRead(state.error)));
			if (state.running) {
				line = el('p', { className: 'pdf-summary mono' }, soFar(state.running));
				body.append(line);
			}
			if (state.result) {
				body.append(resultBox(state.result, stale, {
					// What was asked, for when each endpoint was read.
					asked: (JSON.parse(state.ranWith)?.targets ?? []).filter((t) => t.output).map((t) => whenSays(t, timeUnit)),
					// An answer that came without its precision -- one an engine
					// found -- is offered it, worked out here at the values found.
					onPrecision: onPrecision && !stale ? () => {
						state.precisionRunning = true;
						state.precisionError = null;
						redraw();
						onPrecision(snapshot(), state.result);
					} : null,
					precisionRunning: state.precisionRunning,
					precisionError: state.precisionError,
				}));
			}

			// ------------------------------------------------------ the buttons
			const foot = el('div', { className: 'pdf-foot' });
			const why = setupProblem(state, timeUnit);
			const ready = !why;
			foot.append(el('span', { className: 'pdf-note' },
				state.running ? 'Running…'
					: why ? why
						: stale ? 'The setup has changed since that answer.'
							: 'Nothing is changed until you ask for it.'));
			if (state.running) {
				const stop = el('button', { type: 'button', className: 'ghost' }, 'Stop');
				stop.addEventListener('click', () => onStop());
				foot.append(stop);
			} else {
				// The answer, where there is one and it is worth using.
				if (state.result?.ok) {
					const tryIt = el('button', { type: 'button', className: 'ghost' },
						'Run at these values');
					tryIt.title = 'Runs the model with them without keeping them, so the whole '
						+ 'answer can be looked at before it is taken.';
					tryIt.addEventListener('click', () => { handle.close(); onTry(state.result.values); });
					const keep = el('button', {
						type: 'button', className: stale ? 'ghost' : 'primary',
					}, 'Update the parameters');
					keep.title = 'Writes them into the model as one edit, which one undo takes back.';
					keep.addEventListener('click', () => { handle.close(); onApply(state.result.values); });
					foot.append(tryIt, keep);
				}
				// **And always the way to ask again.** A setup is something
				// somebody argues with: widen a bound, add an endpoint, try
				// the global method because the local one sat down on a wall.
				// With the button gone after the first answer, every one of
				// those meant closing the dialog and building it all again.
				const go = el('button', {
					type: 'button',
					className: state.result?.ok && !stale ? 'ghost' : 'primary',
				}, state.result ? 'Optimise again' : 'Optimise');
				go.disabled = !ready;
				go.addEventListener('click', () => {
					state.result = null;
					state.error = null;
					state.precisionRunning = false;
					state.precisionError = null;
					state.running = { evals: 0, best: Infinity, values: null, stage: '' };
					state.ranWith = JSON.stringify(snapshot());
					began = performance.now();
					redraw();
					onRun(snapshot());
				});
				foot.append(go);
			}
			const close = el('button', { type: 'button', className: 'ghost' }, 'Close');
			close.addEventListener('click', () => handle.close());
			foot.append(close);
			body.append(foot);
		},
	});
	if (measured[fit]) aimAt([measured[fit]]);

	/** The search is over, with this to show for it. */
	const finished = (result) => {
		state.running = null;
		state.result = result;
		state.error = null;
		state.precisionRunning = false;
		state.precisionError = null;
		redraw();
	};
	/**
	 * Says how far it has got, in the line that says so and nowhere else. Told
	 * twelve times a second, the window was drawn again as often, and a Stop
	 * drawn anew between a press of it and its release was never pressed.
	 */
	const goesOn = (p) => {
		if (!state.running) return;
		state.running = p;
		if (line) line.textContent = soFar(p);
	};
	return {
		handle,
		progress: goesOn,
		/** What it is doing before its first evaluation: building the model, starting an engine. */
		stage(said) { goesOn({ ...state.running, stage: said }); },
		finished,
		/**
		 * It was stopped, and the best it had come to is what there is: the
		 * values, without what the endpoints come to at them, which a run at
		 * them shows.
		 */
		stopped() {
			const p = state.running;
			if (!p) return;
			const { variables: varied } = JSON.parse(state.ranWith);
			finished({
				ok: !!p.values && Number.isFinite(p.best), matched: false, reason: 'stopped',
				evals: p.evals, ms: performance.now() - began, objective: p.best, targets: [], precision: null,
				values: (p.values ?? []).map((value, i) => {
					const { key, lower, upper, space: named } = varied[i];
					const space = entryOf(SPACES, named) ?? SPACES.linear;
					return {
						key, value, was: Number(byVar.get(key)?.value),
						pinned: boundOf(space.to(value), space.to(Number(lower)), space.to(Number(upper))),
					};
				}),
			});
		},
		failed(message) {
			state.running = null;
			state.precisionRunning = false;
			state.error = message;
			redraw();
		},
		/** How well the answer on screen is known, worked out after it. */
		precision(m) {
			state.precisionRunning = false;
			if (m.ok && state.result) state.result = { ...state.result, precision: m.precision };
			else state.precisionError = m.message ?? 'It could not be worked out.';
			redraw();
		},
	};
}

/** How often the model has been worked out: `1 evaluation`, `1,204 evaluations`. */
const tried = (n) => `${n.toLocaleString()} ${n === 1 ? 'evaluation' : 'evaluations'}`;

/** How far a search has got: what it is doing, until it has tried its first values. */
function soFar({ evals, best, values, stage }) {
	if (!evals) return stage || 'Starting…';
	return `${tried(evals)} · best ${fmt(best)}${values ? ` · ${values.map(fmt).join(', ')}` : ''}`;
}

/** What a search came to, in a few words. */
function headline(r) {
	if (r.reason === 'stopped') return r.ok ? 'The best found before it was stopped' : 'Stopped before anything had been found';
	if (!r.ok) return 'Did not solve';
	return r.matched ? 'Every endpoint matched, to within 1%' : 'The closest it could get';
}

/** What the answer was, in the words a reader can check it in. */
function resultBox(r, stale = false, { onPrecision = null, precisionRunning = false, precisionError = null, asked = [] } = {}) {
	const box = el('div', { className: `opt-result${stale ? ' is-stale' : ''}` });
	if (stale) {
		box.append(el('p', { className: 'prob-warn' },
			'This answer is to the setup as it was — something has changed since. '
			+ 'The values below still solved that problem; Optimise again for this one.'));
	}
	const pinned = r.values.filter((v) => v.pinned);
	const ended = { budget: ', stopped at the evaluation limit', stopped: '' }[r.reason] ?? ', nothing improved it further';
	box.append(el('p', {}, el('b', {}, headline(r)),
		` — ${tried(r.evals)} in ${(r.ms / 1000).toFixed(1)} s${ended}.`
		+ (r.ok || r.reason !== 'stopped' ? ` Objective ${fmt(r.objective)}.` : '')));
	if (r.ok && pinned.length) {
		// The first thing to check, and the one a number on its own does not
		// say: the search was still going when it ran out of room.
		box.append(el('p', { className: 'prob-warn' },
			`${pinned.map((v) => v.key).join(', ')} came out on `
			+ `${pinned.length === 1 ? 'a bound' : 'bounds'}, so the search wanted to go `
			+ 'further and was not allowed. Widen that range, or take it that the model '
			+ 'cannot reach the target from inside it.'));
	}

	const table = el('table', { className: 'opt-table' });
	table.append(el('thead', {}, el('tr', {}, el('th', {}, 'Endpoint'), el('th', {}, 'Read'),
		el('th', {}, 'Wanted'), el('th', {}, 'Got'), el('th', {}, 'Out by'))));
	const tb = el('tbody');
	for (const [i, t] of r.targets.entries()) {
		// In the terms the target was set in: a log-scaled endpoint is argued
		// about in factors, and `8301%` says less than `×84` does.
		const off = !Number.isFinite(t.got) || !Number.isFinite(t.want) || t.want === 0 ? '—'
			: t.scale === 'log' && t.got > 0 && t.want > 0
				? `×${(t.got / t.want).toPrecision(3)}`
				: `${(((t.got - t.want) / Math.abs(t.want)) * 100).toFixed(2)}%`;
		tb.append(el('tr', {},
			el('td', { title: t.output }, t.output),
			el('td', {}, asked[i] ?? ''),
			el('td', { className: 'mono' }, fmt(t.want)),
			el('td', { className: 'mono' }, fmt(t.got)),
			el('td', { className: 'mono' }, off)));
	}
	table.append(tb);
	if (r.targets.length) box.append(table);
	else if (r.ok) box.append(el('p', { className: 'hint' }, 'What the endpoints come to at these values is seen by running the model at them.'));
	if (!r.values.length) return box;

	const vt = el('table', { className: 'opt-table' });
	vt.append(el('thead', {}, el('tr', {},
		el('th', {}, 'Parameter'), el('th', {}, 'Was'), el('th', {}, 'Becomes'), el('th', {}, 'Factor'))));
	const vb = el('tbody');
	for (const v of r.values) {
		const factor = Number.isFinite(v.was) && v.was !== 0 && Number.isFinite(v.value)
			? `×${(v.value / v.was).toPrecision(3)}` : '—';
		// The bound is a mark rather than a sentence: the sentence is in the
		// warning above, which names the parameter, and a cell that carries
		// it is four times the width of every other cell in the column.
		const value = el('td', { className: 'mono' }, fmt(v.value));
		if (v.pinned) {
			value.append(el('span', {
				className: 'opt-bound',
				title: `On its ${v.pinned} bound — the search wanted to go further.`,
			}, v.pinned === 'upper' ? '\u2191' : '\u2193'));
		}
		vb.append(el('tr', { className: v.pinned ? 'is-pinned' : '' },
			el('td', { title: v.key }, v.key),
			el('td', { className: 'mono' }, fmt(v.was)),
			value,
			el('td', { className: 'mono' }, factor)));
	}
	vt.append(vb);
	box.append(vt);
	if (r.ok) box.append(precisionBox(r, { onPrecision, precisionRunning, precisionError }));
	return box;
}

/** What a held value is said to be, in a cell or a sentence. */
const HELD = {
	lower: 'on its lower bound',
	upper: 'on its upper bound',
	'no effect': 'moves no endpoint',
	'did not run': 'the model did not run around it',
};

/**
 * How well each value is known, a row each: its standard error and its range,
 * in the space it was searched in -- a factor either way for a value searched
 * in its logarithm, `\u00d7 1.84`, and a plus-or-minus otherwise.
 */
function rangesTable(pr) {
	const table = el('table', { className: 'opt-table opt-ranges' });
	table.append(el('thead', {}, el('tr', {},
		el('th', {}, 'Known to'), el('th', {}, 'Standard error'), el('th', {}, 'Either way'),
		el('th', {}, `About ${Math.round(pr.level * 100)} % between`))));
	const tb = el('tbody');
	for (const p of pr.values) {
		if (p.held) {
			tb.append(el('tr', { className: 'is-held' },
				el('td', { title: p.key }, p.key),
				el('td', { colSpan: 3, className: 'opt-held' }, HELD[p.held] ?? p.held)));
			continue;
		}
		const either = p.factor != null
			? `\u00d7 ${p.factor.toPrecision(3)}`
			: `\u00b1 ${fmt((p.high - p.low) / 2)}`;
		tb.append(el('tr', {},
			el('td', { title: p.key }, p.key),
			el('td', { className: 'mono' }, fmt(p.se)),
			el('td', { className: 'mono' }, either),
			el('td', { className: 'mono' }, `${fmt(p.low)} to ${fmt(p.high)}`)));
	}
	table.append(tb);
	return table;
}

/**
 * How well the answer is known, under it: the correlations between the values
 * found, a sentence on what the ranges rest on, or why there are none -- and,
 * for an answer that came without any, the way to have them worked out.
 */
function precisionBox(r, { onPrecision, precisionRunning, precisionError }) {
	const box = el('div', { className: 'opt-precision' });
	const pr = r.precision;
	if (pr === undefined) {
		// From an engine, which reports the values and not how well they are
		// known: worked out here, at the values it found, on request.
		const free = r.values.filter((v) => !v.pinned).length;
		if (precisionRunning) {
			box.append(el('p', { className: 'hint' }, 'Working out how well they are known\u2026'));
		} else if (onPrecision) {
			const go = el('button', { type: 'button', className: 'ghost' }, 'How well are they known?');
			go.addEventListener('click', () => onPrecision());
			box.append(el('p', { className: 'hint' },
				'The engine found the values and not how well they are known. ', go,
				` runs the model ${(2 * free + 1).toLocaleString()} times more, in this tab.`));
		}
		if (precisionError) box.append(el('p', { className: 'prob-warn' }, precisionError));
		return box;
	}
	if (pr === null) return box;
	const n = pr.targets;
	if (pr.reason === 'no spare targets') {
		box.append(el('p', { className: 'hint' },
			`With ${n} endpoint${n === 1 ? '' : 's'} and ${pr.free} value${pr.free === 1 ? '' : 's'} found, `
			+ 'no misfit is left over to judge how well they are known. More endpoints \u2014 another '
			+ 'time, the peak \u2014 give each value a range.'));
	} else if (pr.reason === 'cannot tell apart') {
		box.append(el('p', { className: 'prob-warn' },
			'The endpoints do not tell these values apart: they move the endpoints in the same '
			+ 'proportions, so only a combination of them is fixed. Hold one of them, or give an '
			+ 'endpoint that answers to one and not the other.'));
	} else if (pr.reason === 'nothing free') {
		box.append(el('p', { className: 'hint' },
			'Every value came out on a bound or moves no endpoint, so none of them has a range.'));
	}
	if (pr.dof > 0 && !pr.reason) box.append(rangesTable(pr));
	const c = pr.correlations;
	if (c && c.keys.length > 1) {
		const table = el('table', { className: 'opt-table opt-corr' });
		table.append(el('thead', {}, el('tr', {}, el('th', {}, 'Correlation'),
			...c.keys.map((k) => el('th', { title: k }, k)))));
		const tb = el('tbody');
		c.matrix.forEach((row, a) => {
			tb.append(el('tr', {}, el('td', { title: c.keys[a] }, c.keys[a]),
				...row.map((v, b) => el('td', {
					className: `mono${a !== b && Math.abs(v) >= 0.9 ? ' is-strong' : ''}`,
				}, a === b ? '1' : (Number.isFinite(v) ? v.toFixed(2) : '\u2014')))));
		});
		table.append(tb);
		box.append(table);
	}
	if (pr.dof > 0 && !pr.reason) {
		const strong = c ? c.matrix.some((row, a) => row.some((v, b) => a !== b && Math.abs(v) >= 0.9)) : false;
		box.append(el('p', { className: 'hint' },
			`About ${Math.round(pr.level * 100)} %, from the misfit left at the answer \u2014 a spread of `
			+ `${fmt(pr.spread)} in the endpoints\u2019 own terms over ${pr.dof} degree${pr.dof === 1 ? '' : 's'} `
			+ 'of freedom \u2014 and how each endpoint moves with each value there. They hold as far as the '
			+ 'model is straight in the values over each range and the misfit is scatter of one size; '
			+ 'a value searched in its logarithm has a factor either way.'
			+ (strong ? ' Values correlated by 0.9 or more move together: the endpoints fix their '
				+ 'combination better than either of them.' : '')));
	}
	return box;
}
