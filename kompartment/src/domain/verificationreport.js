/**
 * What came of a verification, in words: the verdict, the columns a problem's
 * lines are shown in, and the record of it as a report.
 *
 * The record is what a quality system asks for: which program it was, what
 * solved the problems and on what, what each was set against and where that is
 * from, how far off every value was and how far it might have been, and what
 * none of it shows. It is made in the form of a model's report (./report.js),
 * so the writers in ../io set it as a Word document, a web page or LaTeX.
 *
 * What it is made of, the *outcome*:
 *
 *   when       when it was done, in milliseconds
 *   build      the build of the tool
 *   by         what solved them: `browser`, or an engine's name
 *   with       the same in words, with its version: `C++ engine 0.1.0`
 *   machine    `{browser, system, cores}` (../ui/thismachine.js)
 *   ms         how long it took
 *   problems   what `verifyAll` gave (../sim/verify.js)
 */

import { numberRuns } from './report.js';
import { VERIFICATION_GROUPS, problemOf } from './verification.js';

/** A number of things, its digits in threes where there are many: `1 problem`, `20 000 runs`. */
const plural = (n, one, many = `${one}s`) => `${numberRuns(n).join('')} ${n === 1 ? one : many}`;

/** Names one after another, the last with an "and": `a, b and c`. */
export const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** How long something took: `37 ms`, `1.2 s`, `86 s`. */
export function tookText(ms) {
	if (!(ms >= 0)) return '';
	if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
	const s = ms / 1000;
	return `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
}

/** A value at so many figures, as runs of text. */
export const valueRuns = (v, figures = 10) => (typeof v === 'number' && !Number.isNaN(v) ? numberRuns(Number.isFinite(v) ? Number(v.toPrecision(figures)) : v) : ['—']);

/** A difference, or what is let differ, as runs: two figures of it, and in words where there is no number. */
export const differenceRuns = (v) => (Number.isFinite(v) ? valueRuns(v, 2) : ['no value']);

/**
 * How it went: how many held, and which did not or were left out.
 *
 * @param {object} outcome
 * @returns {{all: number, held: number, not: object[], left: object[], ok: boolean}}
 *   `all` is of those that were put to it: one that is left out is not among them
 */
export function verdictOf({ problems }) {
	const not = problems.filter((p) => p.held === false);
	const left = problems.filter((p) => p.held === null);
	const held = problems.length - not.length - left.length;
	return { all: held + not.length, held, not, left, ok: held > 0 && !not.length };
}

/** The verdict as a sentence. */
export function verdictText(outcome) {
	const { all, held, ok } = verdictOf(outcome);
	if (ok) return `All ${all} problems held.`;
	return held ? `${all - held} of ${all} problems did not hold.` : 'No problem held.';
}

/** What the time axis of a problem is in. */
const unitOf = (problem) => problem.model().simulation?.time_unit ?? 'year';

/**
 * The columns the lines of a problem are shown in, and how each is filled.
 *
 * What a difference is of depends on what is compared: a value of a series at
 * a time, the shares of a sample below a value, an index of an analysis, or
 * how many numbers came back out of a file.
 *
 * @param {object} problem
 * @returns {{name: string, of: string, columns: {head: string, runs: (line: object) => any[], right?: boolean}[]}}
 *   `name`: what the first column has; `of`: what the difference is of, as a sentence
 */
export function columnsOf(problem) {
	const difference = { head: 'Largest difference', right: true, runs: (l) => differenceRuns(l.worst) };
	const within = { head: 'Let differ', right: true, runs: (l) => differenceRuns(l.within) };
	const value = (head, read, figures = 10) => ({ head, right: true, runs: (l) => valueRuns(read(l), figures) });
	switch (problem.kind) {
		case 'sample': return {
			name: 'Drawn from',
			of: 'A difference is the largest distance between the share of the sample at or below a value and the probability of it.',
			columns: [difference, within, value('At the value', (l) => l.at, 6), value('Share', (l) => l.got, 6), value('Probability', (l) => l.exact, 6)],
		};
		case 'shares': return {
			name: 'Input',
			of: 'A difference is between two shares of the variance, as they are.',
			columns: [difference, within, value('Here', (l) => l.got, 4), value('Exact', (l) => l.exact, 4)],
		};
		case 'file': return {
			name: 'Compared',
			of: 'What differs is the share of the numbers that did not come back as they were, to the last bit.',
			columns: [difference, within, value('As they were', (l) => l.got), value('Of', (l) => l.exact)],
		};
		default: {
			const times = value(`At (${unitOf(problem)})`, (l) => l.at, 6);
			return {
				name: problem.kind === 'solvers' ? 'Solver' : problem.id === 'functions' ? 'Equation' : 'Series',
				of: OF_VALUES,
				// What does not change with time has no time it was furthest off at.
				columns: [difference, within, ...(problem.id === 'functions' ? [] : [times]), value('Here', (l) => l.got), value('Exact', (l) => l.exact)],
			};
		}
	}
}

/** What the difference of most problems is of: said once in the record, and beside each problem in the window. */
const OF_VALUES = 'A difference is a share of the exact value, or of a thousandth of the most the series reaches where the exact value is smaller than that.';

/** What a line is called: what is said of it where it has a name of its own, or its series. */
export function lineName(problem, line) {
	if (problem.kind === 'solvers' || problem.kind === 'rates' || problem.kind === 'shares' || problem.id === 'functions') return line.says ?? line.of;
	return line.says ? `${line.of}: ${line.says}` : line.of;
}

/** What it took to solve a problem: `5 states, 412 steps`. */
export function sizeText({ states, steps, runs, ms }) {
	return [
		Number.isFinite(states) ? plural(states, 'state') : '',
		Number.isFinite(steps) ? plural(steps, 'step') : '',
		Number.isFinite(runs) ? plural(runs, 'run') : '',
		tookText(ms),
	].filter(Boolean).join(', ');
}

/** What a verification does not show, which its record has to say as plainly as what it does. */
export const NOT_SHOWN = 'That the problems hold shows that this copy of the program solves the equations it is given. '
	+ 'It does not show that a model is right for what it is used for: that its equations describe the place, that its '
	+ 'parameters are well chosen, or that its tolerances and output times suit it. That is for those who made the model to show.';

/**
 * The record.
 *
 * @param {object} outcome
 * @returns {{title: string, lead: Array, body: object[], at: Date}}  a report for the writers in ../io
 */
export function verificationReport(outcome) {
	const body = [];
	const counts = { eq: 0, table: 0, head: 0 };
	const place = [];
	const head = (level, ...say) => {
		place.length = level;
		place[level - 1] = (place[level - 1] ?? 0) + 1;
		body.push({ k: 'head', level, say, id: `head_${++counts.head}`, n: place.join('.') });
	};
	const para = (say, as = null) => { if (say.length) body.push({ k: 'para', say, as }); };
	const numbered = (k, node) => {
		const n = ++counts[k];
		const it = { k, n, id: `${k}_${n}`, ...node };
		body.push(it);
		return it;
	};

	const verdict = verdictOf(outcome);
	const known = outcome.problems.map((done) => ({ done, problem: problemOf(done.id) })).filter(({ problem }) => problem);
	const titles = (list) => listed(list.map((done) => problemOf(done.id)?.title ?? done.id));
	const word = (done) => (done.held === null ? 'left out' : done.held ? 'held' : 'did not hold');
	const machine = outcome.machine ?? {};
	const at = new Date(outcome.when);

	head(1, 'Outcome');
	para([{ b: [verdictText(outcome)] }, ' ', verdict.ok
		? 'Every value compared was as near the exact one as the problem asks.'
		: `${titles(verdict.not)}: see below. Until it is known why, no result from here should be relied on.`]);
	if (verdict.left.length) para([`Left out, since ${outcome.with} does not do it and the browser does it in its place: ${titles(verdict.left)}.`]);
	numbered('table', {
		say: ['The problems, and the line of each that came nearest to what it is let differ'],
		head: [['Problem'], ['Outcome'], ['Largest difference'], ['Let differ'], ['Time']],
		rows: known.map(({ done, problem }) => [
			[problem.title], [word(done)],
			done.worst ? differenceRuns(done.worst.worst) : ['—'], done.worst ? differenceRuns(done.worst.within) : ['—'], [tookText(done.ms)],
		]),
		align: ['l', 'l', 'r', 'r', 'r'],
	});

	head(1, 'What was done');
	para(['Each problem is a model whose answer is known without the program: from a closed form, worked out beside it, or from the literature. '
		+ 'The model is read, built and solved by the parts every run is solved by, and what comes out is set against the exact value '
		+ 'at every time the run is saved at. The problems were solved by ', `${outcome.with}; the exact values are worked out with the browser’s own arithmetic, and with nothing of the program.`]);
	para([`${OF_VALUES} Where a problem compares something else, it says what. How much is let differ is part of the problem, and the same wherever it is solved.`]);
	para([NOT_SHOWN]);

	for (const [group, title] of VERIFICATION_GROUPS) {
		const here = known.filter(({ problem }) => problem.group === group);
		if (!here.length) continue;
		head(1, title);
		for (const { done, problem } of here) {
			head(2, problem.title);
			para([problem.says]);
			for (const { left, right } of problem.forms?.() ?? []) numbered('eq', { left, right });
			para(problem.where ?? [], problem.forms ? 'where' : null);
			para(['Source: ', problem.source], 'note');
			if (done.error) para([{ b: [done.held === null ? 'Left out: ' : 'It could not be solved: '] }, done.error]);
			if (done.lines.length) {
				const { name, of, columns } = columnsOf(problem);
				const failed = done.lines.some((l) => !l.held);
				numbered('table', {
					say: [`${problem.title}: what was compared`],
					head: [[name], ...columns.map((c) => [c.head]), ...(failed ? [['Outcome']] : [])],
					rows: done.lines.map((l) => [
						[lineName(problem, l), ...(l.error ? [{ under: [l.error] }] : [])],
						...columns.map((c) => c.runs(l)), ...(failed ? [[l.held ? 'held' : { b: ['did not hold'] }]] : []),
					]),
					align: ['l', ...columns.map((c) => (c.right ? 'r' : 'l')), ...(failed ? ['l'] : [])],
				});
				if (of !== OF_VALUES) para([of], 'note');
			}
			if (done.left?.length) para([`Not among the solvers of ${outcome.with}, and left to the browser: ${listed(done.left)}.`], 'note');
			para([sizeText(done), '.'], 'note');
		}
	}

	return {
		title: 'Verification of the installation',
		at,
		lead: [
			['Outcome', [verdictText(outcome), ...(verdict.left.length ? [` ${plural(verdict.left.length, 'problem')} left out.`] : [])]],
			['Program', [`Kompartment, build ${outcome.build}`]],
			['Solved by', [outcome.with.replace(/^./, (c) => c.toUpperCase())]],
			['Browser', [[machine.browser, machine.system].filter(Boolean).join(', ')]],
			...(machine.cores ? [['Computer', [plural(machine.cores, 'core')]]] : []),
			['Date', [dateText(at)]],
			['Time taken', [tookText(outcome.ms)]],
		],
		body,
	};
}

/** A day and a time of it, the same for every reader: `25 December 2026, 17:26`. */
export function dateText(at) {
	const two = (n) => String(n).padStart(2, '0');
	const month = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][at.getMonth()];
	return `${at.getDate()} ${month} ${at.getFullYear()}, ${two(at.getHours())}:${two(at.getMinutes())}`;
}

/* --- kept from one visit to the next ---------------------------------------------- */

/** An outcome as text to keep. JSON has no word for infinity, nor for what is no number. */
export const packOutcome = (outcome) => JSON.stringify(outcome, (key, v) => (typeof v === 'number' && !Number.isFinite(v) ? { number: String(v) } : v));

/**
 * And read back; null for a text that is no outcome.
 *
 * @param {string|null} text
 * @returns {object|null}
 */
export function unpackOutcome(text) {
	try {
		const out = JSON.parse(text, (key, v) => (v && typeof v === 'object' && typeof v.number === 'string' ? Number(v.number) : v));
		const whole = out && Array.isArray(out.problems) && Number.isFinite(out.when) && typeof out.build === 'string'
			&& out.problems.every((p) => typeof p?.id === 'string' && Array.isArray(p.lines));
		return whole ? out : null;
	} catch {
		return null;
	}
}

/**
 * Why a verification no longer says anything of what is running, or ''.
 *
 * It is of one build in one browser: the numbers are that browser's arithmetic
 * and that build's equations.
 */
export function outOfDate(outcome, { build, browser }) {
	const [then, now] = [outcome.machine?.browser, browser];
	if (outcome.build !== build) return `That was build ${outcome.build}, and this is build ${build}`;
	if (then && now && then !== now) return `That was in ${then}, and this is ${now}`;
	return '';
}
