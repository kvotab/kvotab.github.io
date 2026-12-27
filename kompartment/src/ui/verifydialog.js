/**
 * Verify the installation: the problems with known answers solved here, and
 * what came of each.
 *
 * The problems are listed from the start, group by group, so that the window
 * says what will be done before it is; as they are solved the outcomes are
 * filled in where they stand. Above them is one sentence -- how far it has
 * come, and then the verdict -- and each problem opens to what happens in it,
 * its closed form, where that is from, and every value that was compared.
 *
 * What is found is kept, one outcome for each thing that solves (the page's
 * doing, `kompartment.verified` in ./app.js), so that the window opened again
 * shows the last one, says when it was, and can still save its record; and so
 * that one made by another build, or in another version of the browser, is
 * said to be out of date and not taken for this one.
 *
 * See ../domain/verification.js for the problems, ../sim/verify.js for how
 * they are solved and ../domain/verificationreport.js for the record.
 */

import { PROBLEMS, VERIFICATION_GROUPS, problemOf } from '../domain/verification.js';
import { columnsOf, dateText, differenceRuns, lineName, sizeText, tookText, verdictOf, verdictText } from '../domain/verificationreport.js';
import { latex } from '../domain/mathtext.js';
import { howLongAgo } from './autosave.js';
import { dialogInfo } from './dialoginfo.js';
import { canSet, equationNode, fitEquations, runNodes } from './mathview.js';
import { menuButton } from './menu.js';
import { openModal } from './modal.js';
import { asRead, el } from './parts.js';

/** How long it takes, which is what somebody wants to know before pressing the button. */
const TAKES = {
	browser: 'It takes a second or so.',
	cpp: 'It takes some ten seconds.',
	julia: 'It takes about a quarter of a minute, and longer where Julia has to start first.',
	python: 'It takes a quarter of a minute, and a minute or two the first time, while Python compiles its solvers.',
};

/** What the record can be saved as, and the kind of file it is (`REPORT_FILES` in ./reportfile.js). */
const RECORDS = [['docx', 'Word document'], ['html', 'Web page'], ['tex', 'LaTeX']];

/** An outcome as it stands in its column: a sign and the words, so that neither the colour nor the sign says it alone. */
function outcomeNode(done, solving) {
	if (solving) return el('span', { className: 'verify-solving' }, 'solving…');
	if (!done) return el('span', {}, '');
	const [cls, sign, words] = done.held === null ? ['is-left', '–', 'left out'] : done.held ? ['is-good', '✓', 'held'] : ['is-wrong', '✗', 'did not hold'];
	return el('span', { className: `verify-outcome ${cls}` }, el('span', { 'aria-hidden': 'true' }, sign), ` ${words}`);
}

/** A closed form, or as LaTeX where the browser does not set mathematics. */
const formNode = (form) => (canSet() ? equationNode(form)
	: el('p', {}, el('code', {}, `${latex(form.left)} = ${latex(form.right)}`)));

/** What was compared, line by line, and what the difference is of. */
function linesTable(problem, done) {
	const { name, columns, of } = columnsOf(problem);
	const table = el('table', { className: 'verify-lines' },
		el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, name), ...columns.map((c) => el('th', { scope: 'col' }, c.head)))),
		el('tbody', {}, ...done.lines.map((line) => el('tr', { className: line.held ? '' : 'is-wrong' },
			el('th', { scope: 'row' }, line.held ? '' : '✗ ', lineName(problem, line),
				line.error ? el('span', { className: 'verify-why' }, asRead(line.error)) : null),
			...columns.map((c) => el('td', {}, ...runNodes(c.runs(line))))))));
	return [el('div', { className: 'verify-scroll' }, table), el('p', { className: 'hint' }, of)];
}

/**
 * @param {object} opts
 * @param {{value: string, label: string}[]} opts.solvers  what can solve them
 *   here: this browser, and the engines there are
 * @param {string} opts.chosen
 * @param {(by: string) => object|null} opts.keptOf  the last outcome of each
 * @param {(outcome: object) => string} opts.oldFor  why one says nothing of
 *   what is running now, or ''
 * @param {(by: string) => void} opts.onVerify
 * @param {() => void} opts.onStop
 * @param {(problem: object) => void} opts.onOpen  opens its model
 * @param {(outcome: object, format: string) => void} opts.onSave
 */
export function openVerifyDialog({ solvers, chosen, keptOf, oldFor, onVerify, onStop, onOpen, onSave }) {
	const state = { by: chosen, running: null, outcome: keptOf(chosen), failed: '', open: new Set() };
	/** The parts that change while it runs, found again after each rebuild. */
	let parts = null;
	let handle = null;

	const doneOf = (id) => (state.running ? state.running.done.get(id) : state.outcome?.problems.find((p) => p.id === id)) ?? null;

	const detail = (problem, done) => {
		const open = el('button', { type: 'button', className: 'ghost' }, 'Open as a model');
		open.addEventListener('click', () => { handle.close(); onOpen(problem); });
		return el('div', { className: 'verify-detail' },
			el('p', {}, problem.says),
			...(problem.forms?.() ?? []).map(formNode),
			problem.where ? el('p', { className: 'verify-where' }, ...runNodes(problem.where)) : null,
			el('p', { className: 'hint' }, `Source: ${problem.source}`),
			done?.error ? el('p', { className: 'prob-warn' }, `${done.held === null ? 'Left out' : 'It could not be solved'}: ${asRead(done.error)}`) : null,
			...(done?.lines.length ? linesTable(problem, done) : []),
			done?.left?.length ? el('p', { className: 'hint' }, `Not among this engine’s solvers, and left to the browser: ${done.left.join(', ')}.`) : null,
			el('div', { className: 'verify-end' }, el('span', { className: 'hint' }, done ? sizeText(done) : ''), open));
	};

	/** One problem's row, with what is known of it now, and below it what it opens to. */
	const fill = (id) => {
		const row = parts.rows.get(id);
		const done = doneOf(id);
		const problem = problemOf(id);
		row.cells.outcome.replaceChildren(outcomeNode(done, state.running?.now === id));
		row.cells.worst.replaceChildren(...(done?.worst ? runNodes(differenceRuns(done.worst.worst)) : []));
		row.cells.within.replaceChildren(...(done?.worst ? runNodes(differenceRuns(done.worst.within)) : []));
		row.cells.ms.textContent = done ? tookText(done.ms) : '';
		const on = state.open.has(id);
		row.press.setAttribute('aria-expanded', String(on));
		row.under.hidden = !on;
		row.under.firstChild.replaceChildren(...(on ? [detail(problem, done)] : []));
		if (on) fitEquations(row.under.firstChild.firstChild);
	};

	const problemRow = (problem) => {
		const press = el('button', { type: 'button', className: 'verify-press', 'aria-expanded': 'false', 'aria-controls': `verify-${problem.id}` },
			el('span', { className: 'verify-mark', 'aria-hidden': 'true' }), problem.title);
		const cells = { outcome: el('td', { className: 'verify-word' }), worst: el('td'), within: el('td', { className: 'verify-aside' }), ms: el('td', { className: 'verify-aside' }) };
		const under = el('tr', { className: 'verify-under', id: `verify-${problem.id}`, hidden: true }, el('td', { colSpan: 5 }));
		parts.rows.set(problem.id, { press, cells, under });
		const row = el('tr', { className: 'verify-row' }, el('th', { scope: 'row' }, press), ...Object.values(cells));
		// Anywhere on the row, which is as wide as the window, and the button's own press among them.
		row.addEventListener('click', () => {
			if (!state.open.delete(problem.id)) state.open.add(problem.id);
			fill(problem.id);
		});
		return [row, under];
	};

	/** How far it has come, in the words and the bar. */
	const come = () => {
		const { k, n, now, stage } = state.running;
		parts.words.textContent = stage || (now ? `Solving ${k + 1} of ${n}: ${problemOf(now)?.title ?? now}` : 'Starting…');
		parts.bar.style.width = `${Math.round((k / n) * 100)}%`;
	};

	const status = () => {
		if (state.running) {
			parts.words = el('p', { className: 'verify-busy' });
			parts.bar = el('div', { className: 'jac-bar-fill' });
			return el('div', { className: 'verify-status' }, parts.words, el('div', { className: 'jac-bar' }, parts.bar));
		}
		const box = el('div', { className: 'verify-status' });
		if (state.failed) box.append(el('p', { className: 'prob-warn', role: 'alert' }, asRead(state.failed)));
		const { outcome } = state;
		if (outcome) {
			const { ok, not, left } = verdictOf(outcome);
			const old = oldFor(outcome);
			// Which did not, each a way to its row: it may be far down the list.
			const named = not.map(({ id }) => {
				const go = el('button', { type: 'button', className: 'link-btn' }, problemOf(id)?.title ?? id);
				go.addEventListener('click', () => {
					state.open.add(id);
					fill(id);
					parts.rows.get(id).press.focus();
					parts.rows.get(id).press.scrollIntoView({ block: 'center' });
				});
				return go;
			});
			box.append(el('div', { className: `jac-verdict ${ok ? 'is-ok' : 'is-bad'}`, role: 'status' },
				el('b', {}, verdictText(outcome)),
				...(ok ? [] : [' ', ...named.flatMap((node, i) => (i ? [', ', node] : [node])),
					'. Rely on no result from here until it is known why, and save the record.']),
				left.length ? ` ${left.length === 1 ? 'One was' : `${left.length} were`} left out, which this engine leaves to the browser.` : '',
				el('span', { className: 'verify-when' }, `Solved by ${outcome.by === 'browser' ? outcome.machine?.browser ?? outcome.with : outcome.with} in ${tookText(outcome.ms)}, ${howLongAgo(outcome.when)} (${dateText(new Date(outcome.when))}).`),
				old ? el('span', { className: 'verify-old' }, `${old}: verify again.`) : ''));
		} else if (!state.failed) {
			box.append(el('p', { className: 'hint' }, `Models whose answers are known without the tool are solved by the parts every run is solved by, and what comes out is set against the exact values. ${TAKES[state.by] ?? ''}`));
		}
		return box;
	};

	const redraw = () => handle?.refresh();

	handle = openModal({
		info: dialogInfo('verify'),
		title: 'Verify the installation',
		subtitle: `${PROBLEMS.length} problems with known answers, solved here`,
		wide: true,
		form: true,
		className: 'verify-modal',
		onClose: () => { if (state.running) onStop(); },
		build(body) {
			parts = { rows: new Map(), words: null, bar: null };
			if (solvers.length > 1) {
				const pick = el('select', { className: 'verify-by' }, ...solvers.map(({ value, label }) => el('option', { value }, label)));
				pick.value = state.by;
				pick.disabled = !!state.running;
				pick.addEventListener('change', () => {
					state.by = pick.value;
					state.outcome = keptOf(state.by);
					state.failed = '';
					redraw();
				});
				body.append(el('div', { className: 'pdf-row' }, el('label', {}, 'Solved by'), pick));
			}
			body.append(status());

			const table = el('table', { className: 'verify-table' },
				el('thead', {}, el('tr', {}, ...['Problem', 'Outcome', 'Largest difference', 'Let differ', 'Time']
					.map((head, i) => el('th', { scope: 'col', className: i > 2 ? 'verify-aside' : i === 1 ? 'verify-word' : '' }, head)))),
				...VERIFICATION_GROUPS.map(([group, title]) => el('tbody', {},
					el('tr', { className: 'verify-group' }, el('th', { scope: 'rowgroup', colSpan: 5 }, title)),
					...PROBLEMS.filter((p) => p.group === group).flatMap(problemRow))));
			const list = el('div', { className: 'verify-list' }, table);
			body.append(list);
			for (const { id } of PROBLEMS) fill(id);

			const foot = el('div', { className: 'pdf-foot' });
			foot.append(el('span', { className: 'pdf-note' }, 'The model that is open and its results are left as they are.'));
			if (state.outcome && !state.running) {
				const { outcome } = state;
				const save = el('button', { type: 'button', className: 'ghost' }, 'Save the record ▾');
				menuButton(save, () => ({ items: RECORDS.map(([format, label]) => ({ label, onPick: () => onSave(outcome, format) })) }));
				foot.append(save);
			}
			const close = el('button', { type: 'button', className: 'ghost' }, 'Close');
			close.addEventListener('click', () => handle.close());
			// By its own id, so that the keyboard is on it still when what it says has changed.
			const main = el('button', { type: 'button', id: 'verify-main', className: state.running ? 'ghost' : 'primary' },
				state.running ? 'Stop' : state.outcome ? 'Verify again' : 'Verify');
			main.addEventListener('click', () => {
				if (state.running) { onStop(); return; }
				state.running = { k: 0, n: PROBLEMS.length, now: null, stage: '', done: new Map() };
				state.failed = '';
				redraw();
				onVerify(state.by);
			});
			foot.append(close, main);
			body.append(foot);
			if (state.running) come();
		},
	});
	// Nothing to choose: Enter verifies.
	if (solvers.length < 2 && document.activeElement !== handle.body.querySelector('.primary')) handle.body.querySelector('.primary').focus({ preventScroll: true });

	const ended = () => { state.running = null; };
	return {
		handle,
		/** Another problem is begun, or something is waited for first, in words. */
		begun(k, n, id) {
			if (!state.running) return;
			const before = state.running.now;
			Object.assign(state.running, { k, n, now: id, stage: '' });
			if (before) fill(before);
			fill(id);
			come();
		},
		stage(words) { if (state.running) { state.running.stage = words; come(); } },
		problem(done) {
			if (!state.running) return;
			state.running.done.set(done.id, done);
			if (state.running.now === done.id) state.running.now = null;
			fill(done.id);
		},
		finished(outcome) { ended(); state.outcome = outcome; redraw(); },
		/** Stopped, or it could not be done: why, in place of a verdict; what was known before stands. */
		failed(why) { ended(); state.failed = why; redraw(); },
		get open() { return !!handle?.dialog?.open; },
	};
}
