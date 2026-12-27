/**
 * Verifying the installation: that the problems hold, that a fault in what
 * solves them is told, that their closed forms use nothing of the tool, and
 * what the window and the record say of the outcome
 * (../src/domain/verification.js, ../src/sim/verify.js,
 * ../src/domain/verificationreport.js and ../src/ui/thismachine.js); and what
 * About Kompartment says beside it (../src/ui/aboutdialog.js).
 *
 *   node test/run.js "^verification"      the part the suite runs
 *
 * The window itself, the engines beside it and the saved record are
 * resources/tests/site/test-chrome-kompartment-verify.py.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import { latex, mathmlText, omml } from '../src/domain/mathtext.js';
import { shapeProblems, unknownKeys } from '../src/domain/modelshape.js';
import { Project } from '../src/domain/project.js';
import { FLOOR, FUNCTIONS_AT, PROBLEMS, VERIFICATION_GROUPS, holds, modelToOpen, problemOf, sampleAgainst, setAgainst, timesGiven } from '../src/domain/verification.js';
import {
	columnsOf, dateText, differenceRuns, lineName, outOfDate, packOutcome, sizeText, tookText, unpackOutcome, verdictOf, verdictText, verificationReport,
} from '../src/domain/verificationreport.js';
import { reportDocx } from '../src/io/reportdocx.js';
import { reportHtml } from '../src/io/reporthtml.js';
import { reportTex } from '../src/io/reporttex.js';
import { parseXML } from '../src/io/xml.js';
import { unzip } from '../src/io/zip.js';
import { SOLVERS_HERE, solvedHere, verifyAll, verifyProblem } from '../src/sim/verify.js';
import { valuesAtStart } from '../src/sim/atstart.js';
import { run } from '../src/sim/runner.js';
import { BUILT_ON, citation, factLines, verifiedLines } from '../src/ui/aboutdialog.js';
import { machineLine, thisMachine } from '../src/ui/thismachine.js';

/** [name, fn] for the suite, which lends the worker it holds (`simWorker` in ./run.js). */
const TESTS = [];
export const withWorker = (simWorker) => TESTS.map(([name, fn]) => [name, () => fn({ simWorker })]);
const test = (name, fn) => TESTS.push([`verification: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const same = (a, b, msg) => assert(json(a) === json(b), `${msg ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
/** Runs as they read. */
const flat = (runs) => runs.map((r) => (typeof r === 'string' ? r : r.up ?? (r.math ? latex(r.math) : flat(r.b ?? r.i ?? r.under ?? [r.code ?? ''])))).join('');

/** All of them solved once here, for every test that reads what came of it. */
let solved = null;
const here = () => (solved ??= verifyAll());
const outcomeOf = async (more = {}) => ({
	when: Date.UTC(2026, 11, 25, 11, 5), build: '2026-12-25', by: 'browser', with: 'the browser',
	machine: { browser: 'Chrome 147', system: 'macOS', cores: 10, memory: 8 }, ms: 812, problems: structuredClone(await here()), ...more,
});
/** The same with one problem that did not hold, one line of it without a value, and one that was left out. */
const spoilt = async () => {
	const outcome = await outcomeOf({ by: 'cpp', with: 'the C++ engine 0.1.0' });
	const of = (id) => outcome.problems.find((p) => p.id === id);
	const s = of('solvers');
	s.held = false;
	s.lines[1] = { ...s.lines[1], held: false, worst: 0.031 };
	s.lines[2] = { ...s.lines[2], held: false, worst: Infinity, at: null, got: NaN, exact: NaN, points: 0, error: 'It took too many steps.' };
	s.worst = s.lines[2];
	s.left = ['auto', 'radau5'];
	Object.assign(of('rock'), { held: null, error: 'This engine has no such path.', lines: [], worst: null });
	return outcome;
};

test('every problem holds in this engine, with room to spare', async () => {
	const told = [];
	const out = await verifyAll({ onStart: (p, k, n) => told.push(`${k} of ${n} ${p.id}`), onProblem: (d, k) => told.push(`${k} ${d.id} ${d.held}`) });
	solved = Promise.resolve(out);
	same(out.map((p) => p.id), PROBLEMS.map((p) => p.id), 'the problems');
	same(told, PROBLEMS.flatMap((p, k) => [`${k} of ${PROBLEMS.length} ${p.id}`, `${k} ${p.id} true`]), 'what is told on the way');
	for (const p of out) {
		assert(p.held === true, `${p.id}: ${p.error ?? json(p.lines.filter((l) => !l.held))}`);
		assert(p.lines.length > 0 && p.lines.every((l) => l.points > 0), `${p.id}: nothing was compared`);
		assert(p.worst && p.lines.includes(p.worst), `${p.id}: the worst is none of its lines`);
		// What is let differ is ten times more than what the steps leave, or another machine's last digits would decide it.
		// A sample's distance is its own theory's, and the shares of a variance are a sample's too.
		if (!p.runs && p.worst.within > 1e-14) assert(p.worst.worst < 0.2 * p.worst.within, `${p.id}: ${p.worst.of} is ${p.worst.worst} off, of ${p.worst.within}`);
	}
	same(out.find((p) => p.id === 'solvers').lines.map((l) => l.of), SOLVERS_HERE, 'the solvers');
	assert(SOLVERS_HERE.length === 15, `${SOLVERS_HERE.length} solvers are here`);
});

test('the exact values read nothing of the tool, and no problem is without a group, a source or a full stop', () => {
	const text = src('../src/domain/verification.js');
	// How a form is printed and how a distribution is written in a model: neither works out a value.
	same([...text.matchAll(/^import .* from '(.+)';$/gm)].map((m) => m[1]), ['./formula.js', './pdf.js'], 'what it imports');
	const groups = VERIFICATION_GROUPS.map(([id]) => id);
	same([...new Set(PROBLEMS.map((p) => p.group))], groups, 'the groups, in the order of the problems');
	same(new Set(PROBLEMS.map((p) => p.id)).size, PROBLEMS.length, 'an id twice');
	for (const p of PROBLEMS) {
		assert(problemOf(p.id) === p, p.id);
		for (const key of ['title', 'says', 'source']) assert(typeof p[key] === 'string' && p[key].trim() === p[key] && !/ {2}|\u2014/.test(p[key]), `${p.id}: ${key}`);
		assert(/[.!?]$/.test(p.says) && /[.!?]$/.test(p.source) && /[.!?]$/.test(flat(p.where)) && !/[.]$/.test(p.title), `${p.id}: a sentence without its end`);
		assert(p.within >= 0, `${p.id}: nothing says how much it is let differ`);
	}
	same(PROBLEMS.filter((p) => !p.forms).map((p) => p.id), ['functions', 'file'], 'those without a closed form');
	assert(FLOOR === 1e-3 && /a thousandth of the most the series reaches/.test(src('../src/domain/verificationreport.js')), 'the words for what a small value is measured against');
	assert(FUNCTIONS_AT.length >= 30, `${FUNCTIONS_AT.length} functions`);
});

test('a closed form is set the same in all three, and every letter in it is told of', () => {
	const letters = (layout, found = new Set()) => {
		if (!layout || typeof layout !== 'object') return found;
		if (Array.isArray(layout)) { for (const x of layout) letters(x, found); return found; }
		if (layout.k === 'name') { found.add(latex(layout)); return found; }
		if (layout.k === 'letter') { found.add(layout.text); return found; }
		for (const v of Object.values(layout)) letters(v, found);
		return found;
	};
	// What any reader knows: the time, what a sum runs over, what there was at the beginning, and how fast a ball falls.
	// A letter that is told of with one thing below it is known with another. In the rock, g has an equation of its own.
	const known = new Set(['t', 'i', 'j', 'k', 'm', 'π', 'g', 'A_{0}', 'y_{0}', 'm_{0}']);
	for (const p of PROBLEMS.filter((q) => q.forms)) {
		const told = letters(p.where);
		const base = new Set([...told].map((s) => s.replace(/_\{.*/, '')));
		for (const { left, right } of p.forms()) {
			for (const text of [latex(left), latex(right), mathmlText([left, right]), omml(right)]) assert(text && !/undefined|\[object|NaN/.test(text), `${p.id}: ${text}`);
			parseXML(mathmlText(right));
			for (const s of [...letters(left), ...letters(right)]) assert(known.has(s) || told.has(s) || base.has(s.replace(/_\{.*/, '')), `${p.id}: nothing says what ${s} is`);
		}
	}
});

test('a value that is not there, not a number or not let be is told from one that is', () => {
	const line = (is, got, floor) => setAgainst([0, 1, 2], got, is, floor);
	same(line(() => 5, [5, 5, 5]), { worst: 0, at: 0, got: 5, exact: 5, points: 3 }, 'all the same');
	const off = line((t) => 10 - t, [10, 9.09, 8]);
	assert(Math.abs(off.worst - 0.01) < 1e-12 && off.at === 1 && off.points === 3, json(off));
	assert(line(() => 5, [5, NaN, 5]).worst === Infinity, 'no number is as far off as can be');
	assert(line(() => 0, [0, 1e-300, 0]).worst === Infinity, 'something where there is nothing');
	same(line((t) => (t === 1 ? null : 1), [1, 99, 1]), { worst: 0, at: 0, got: 1, exact: 1, points: 2 }, 'a time that is not compared');
	// A value far down the tail is measured against a thousandth of the most there is.
	assert(Math.abs(line((t) => [1000, 1, 1e-6][t], [1000, 1, 2e-6]).worst - 1e-6) < 1e-12, 'the tail');
	const let1 = (worst, within = 1, points = 1) => holds({ worst, within, points });
	assert(let1(1e-3, 1e-3) && !let1(1.001e-3, 1e-3) && !let1(Infinity) && !let1(NaN), 'what is let be');
	assert(!let1(0, 1, 0), 'nothing was compared, and it held');
	const even = Float64Array.from({ length: 1000 }, (_, i) => (i + 0.5) / 1000);
	assert(Math.abs(sampleAgainst(even, (x) => x).worst - 5e-4) < 1e-12, 'an even sample');
	assert(sampleAgainst(even, (x) => x * x).worst > 0.24, 'of another distribution');
	assert(sampleAgainst(even, () => NaN).worst === Infinity, 'no probability');
});

/** Some of the problems, solved by what `spoil` makes of the honest way. */
const spoiled = (ids, spoil) => verifyAll({ problems: ids.map(problemOf), how: { ...solvedHere(), ...spoil(solvedHere()) } });
const RUNS = PROBLEMS.filter((p) => !p.kind && p.id !== 'functions').map((p) => p.id);

test('a fault in what solves them is told: a loose tolerance, no decay, a series late by a step', async () => {
	const failed = async (ids, spoil) => (await spoiled(ids, spoil)).filter((p) => p.held === false).map((p) => p.id);
	const loose = await failed(RUNS, (how) => ({ run: (m, labels) => how.run({ ...m, simulation: { ...m.simulation, rtol: 1e-3, abstol: 1e-6 } }, labels) }));
	const apart = RUNS.filter((id) => !loose.includes(id));
	assert(loose.length >= RUNS.length - 2, `a tolerance of 1e-3 passes for ${apart}`);
	const still = await failed(['decay', 'chain-activity', 'chain-amounts', 'row', 'inflow'], (how) => ({
		run: (m, labels) => how.run({ ...m, compartments: m.compartments.map((c) => ({ ...c, handle_decay: false })) }, labels),
	}));
	same(still, ['decay', 'chain-activity', 'chain-amounts', 'row', 'inflow'], 'without decay');
	// Moved by one output, and by the hundred-thousandth part of its size: neither can be seen on a chart.
	const late = await failed(RUNS, (how) => ({ run: async (m, labels) => { const r = await how.run(m, labels); return { ...r, series: r.series.map((s) => Float64Array.from(s, (v, i) => s[Math.max(0, i - 1)])) }; } }));
	same(late, RUNS, 'late by an output');
	const more = await failed(RUNS, (how) => ({ run: async (m, labels) => { const r = await how.run(m, labels); return { ...r, series: r.series.map((s) => Float64Array.from(s, (v) => v * (1 + 2e-3))) }; } }));
	same(more, RUNS, 'two thousandths too much');
});

test('and so is one in the sampling, the shares, the rates of change, one solver of many, and a function of an equation', async () => {
	const worse = (values) => Float64Array.from(values, (v) => v * 1.02);
	const [sample] = await spoiled(['sample'], (how) => ({ sample: async (...o) => { const r = await how.sample(...o); return { ...r, samples: r.samples.map((s) => s && worse(s)) }; } }));
	assert(sample.held === false && sample.lines.filter((l) => !l.held).length >= 8, `every value drawn two hundredths too large: ${sample.lines.filter((l) => l.held).map((l) => l.of)}`);
	const [shares] = await spoiled(['shares'], (how) => ({ sample: async (...o) => { const r = await how.sample(...o); return { ...r, values: r.values.map((s) => Float64Array.from(s, (v, i) => v + (i % 7))) }; } }));
	assert(shares.held === false, 'the outputs of other runs');
	const [rates] = await spoiled(['rates'], (how) => ({ rates: async (...o) => { const r = await how.rates(...o); return { t: r.t, of: (s, by) => r.of(s, by)?.map((v) => v * 1.001) ?? null }; } }));
	assert(rates.held === false && rates.lines.every((l) => !l.held || l.exact === 0), json(rates.lines));
	const [solvers] = await spoiled(['solvers'], (how) => ({
		run: (m, labels) => { if (m.simulation.solver === 'tsit5') throw new Error('Too many steps.'); return how.run(m.simulation.solver === 'ros23' ? { ...m, simulation: { ...m.simulation, rtol: 1e-2, abstol: 1 } } : m, labels); },
	}));
	same(solvers.lines.filter((l) => !l.held).map((l) => [l.of, l.error ?? null]), [['ros23', null], ['tsit5', 'Too many steps.']], 'the solvers that did not');
	const [functions] = await spoiled(['functions'], (how) => ({ run: async (m, labels) => { const r = await how.run(m, labels); return { ...r, series: r.series.map((s, k) => (k === 4 ? s.map((v) => v * (1 + 1e-13)) : s)) }; } }));
	same(functions.lines.filter((l) => !l.held).length, 1, 'the functions that are off in the thirteenth digit');
});

test('a run that comes back without some of its times has not held, nor a sample without some of its realisations', async () => {
	const grid = [0, 1, 2, 3, 4];
	same([timesGiven(grid, grid), timesGiven(grid, [0, 1, 2]), timesGiven(grid, []), timesGiven(grid, [0, 2, 3, 4])], [5, 3, 0, 4], 'the times that are there');
	same([timesGiven(grid, [0, 0.5, 1, 2, 2, 3, 4]), timesGiven(grid, [0, 1 + 1e-10, 2 - 1e-10, 3, 4]), timesGiven(grid, [0, 1.1, 2, 3, 4]), timesGiven(grid, [NaN, 0, 1, 2, 3, 4])], [5, 5, 4, 5], 'times of its own, and the rounding of one');
	const cut = (r, keep) => { const n = keep(r.t.length); return { ...r, t: r.t.slice(0, n), series: r.series.map((s) => s && s.slice(0, n)) }; };
	const both = (keep) => (how) => ({
		run: async (m, labels) => cut(await how.run(m, labels), keep),
		rates: async (...o) => { const r = await how.rates(...o); return { t: r.t.slice(0, keep(r.t.length)), of: r.of }; },
	});
	const timed = [...RUNS, 'functions', 'rates', 'solvers'];
	for (const [says, keep] of [['none of its times', () => 0], ['the first of them alone', () => 1], ['half of them', (n) => n >> 1], ['all but the last', (n) => n - 1]]) {
		const done = await spoiled(timed, both(keep));
		same(done.filter((p) => p.held !== false).map((p) => p.id), [], `held with ${says}`);
		assert(done.every((p) => p.worst.worst === Infinity && p.lines.every((l) => !l.held && /^Only \d+ of the \d+ output times came back\.$/.test(l.error))), `${says}: ${json(done.find((p) => p.lines.some((l) => !l.error))?.lines)}`);
	}
	const fewer = (n) => (how) => ({ sample: async (m, o) => { const r = await how.sample(m, o); return { ...r, samples: r.samples.map((s) => s && s.filter((_, i) => i % Math.round(1 / n) === 0)) }; } });
	for (const [says, n] of [['none', 0], ['half', 0.5]]) {
		const [sample] = await spoiled(['sample'], n ? fewer(n) : (how) => ({ sample: async (m, o) => { const r = await how.sample(m, o); return { ...r, iterations: 0, samples: r.samples.map((s) => s && s.slice(0, 0)) }; } }));
		assert(sample.held === false && sample.lines.some((l) => l.error === `Only ${1000 * n} of the 1000 realisations came back.`), `${says} of the realisations: ${json(sample.lines.slice(0, 2))}`);
	}
	// And the design of the shares of a variance, one output short.
	const [shares] = await spoiled(['shares'], (how) => ({ sample: async (...o) => { const r = await how.sample(...o); return { ...r, iterations: r.iterations - 1 }; } }));
	assert(shares.held === false, 'the shares of a design one run short');
	// Said in the window and in the record.
	const [decay] = await spoiled(['decay'], both((n) => n >> 1));
	const report = verificationReport({ ...await outcomeOf(), problems: [decay] });
	assert(json(report.body).includes('Only 60 of the 121 output times came back.'), 'the record does not say it');
});

test('one that cannot be solved has not held, one that is not done there is left out, and an engine that has gone ends it', async () => {
	const saying = (name, message) => () => { throw Object.assign(new Error(message), { name }); };
	const decay = problemOf('decay');
	const broken = await verifyProblem(decay, { ...solvedHere(), run: saying('Error', 'No.') });
	same([broken.held, broken.error, broken.lines, broken.worst], [false, 'No.', [], null], 'it broke');
	const left = await verifyProblem(decay, { ...solvedHere(), run: saying('NotOnThisEngine', 'Not here.') });
	same([left.held, left.error], [null, 'Not here.'], 'it is not done there');
	const gone = await verifyProblem(decay, { ...solvedHere(), run: saying('Engine', 'The engine stopped.'), lost: (e) => e.name === 'Engine' }).catch((e) => e);
	assert(gone instanceof Error && gone.message === 'The engine stopped.', 'an engine that has gone is taken for a problem that failed');
	const stopped = await verifyProblem(decay, { ...solvedHere(), run: saying('Error', 'cancelled'), stopped: () => true }).catch((e) => e);
	assert(stopped instanceof Error, 'a stop is taken for a problem that failed');
	const nothing = await verifyProblem(decay, { ...solvedHere(), run: async (m, labels) => ({ t: [0], series: labels.map(() => null), states: 1, steps: 1 }) });
	assert(nothing.held === false && nothing.worst.worst === Infinity, 'series that are not there');
	const solvers = await verifyProblem(problemOf('solvers'), {
		...solvedHere(), solvers: ['ndf', 'radau5', 'ros23'],
		run: async (m, labels) => {
			if (m.simulation.solver === 'radau5') saying('NotOnThisEngine', 'Not here.')();
			return { ...await solvedHere().run({ ...m, simulation: { ...m.simulation, solver: 'ndf' } }, labels), solver: 'ndf' };
		},
	});
	same([solvers.held, solvers.left, solvers.lines.map((l) => l.says)], [true, ['radau5'], ['ndf (stiff, NDF)', 'ros23 (stiff, low order, Rosenbrock 2-3), solved with ndf']], 'the solvers of an engine');
});

test('no problem, opened as a model, is warned about before it is run', () => {
	for (const p of PROBLEMS.filter((q) => q.model)) {
		const said = valuesAtStart(new Project(p.model())).warnings;
		assert(said.length === 0, `${p.title}: ${said.map((w) => `${w.block}: ${w.message}`).join('; ')}`);
	}
});

test('a problem opens as a model like any other, with the exact values where its series are', () => {
	for (const p of PROBLEMS) {
		const raw = ed.migrateKeys(modelToOpen(p, new Project(p.model()).timeGrid()));
		ed.materialiseShorthand(raw);
		same(shapeProblems(raw), [], `${p.id}: the form of it`);
		same(unknownKeys(raw), [], `${p.id}: settings nothing reads`);
		assert(raw.name === p.title && raw.description.startsWith(p.says), p.id);
		const results = run(new Project(structuredClone(raw)));
		const labels = results.outputs().map((o) => o.label);
		for (const ref of raw.references ?? []) {
			assert(labels.includes(ref.of), `${p.id}: ${ref.of} is no output`);
			assert(ref.points.length > 1 && ref.points.length <= 26, `${p.id}: ${ref.points.length} points`);
			const y = results.series(results.outputs().find((o) => o.label === ref.of));
			const most = Math.max(...ref.points.map(([, v]) => Math.abs(v)));
			for (const [t, v] of ref.points) {
				const i = Array.from(results.t).indexOf(t);
				assert(i >= 0 && Math.abs(y[i] - v) <= 2e-3 * most, `${p.id}: ${ref.of} at ${t} is ${y[i]}, and the point ${v}`);
			}
		}
		assert(!!raw.references === !['sample', 'shares', 'rates', 'file'].includes(p.id) && raw.description.includes('points on the chart') === !!raw.references, `${p.id}: the points`);
	}
});

test('the verdict counts those that were put to it, and an outcome is the same once it has been kept', async () => {
	const good = await outcomeOf();
	same([verdictText(good), verdictOf(good).ok, verdictOf(good).left.length], ['All 22 problems held.', true, 0]);
	const bad = await spoilt();
	same([verdictText(bad), verdictOf(bad).ok, verdictOf(bad).not.map((p) => p.id), verdictOf(bad).left.map((p) => p.id)], ['1 of 21 problems did not hold.', false, ['solvers'], ['rock']]);
	const none = await outcomeOf({ problems: [{ id: 'decay', held: null, lines: [] }] });
	same([verdictOf(none).ok, verdictText(none)], [false, 'No problem held.'], 'one that was only left out is no proof');
	const back = unpackOutcome(packOutcome(bad));
	const line = back.problems.find((p) => p.id === 'solvers').lines[2];
	assert(line.worst === Infinity && Number.isNaN(line.got) && line.at === null, json(line));
	same(verificationReport(back), verificationReport(bad), 'the record of one that was kept');
	for (const text of [null, '', '{', '[]', '{"problems":[]}', '{"when":1,"build":"x","problems":[{}]}', 'null']) same(unpackOutcome(text), null, `taken for an outcome: ${text}`);
	const now = { build: '2026-12-25', browser: 'Chrome 147' };
	same(outOfDate(good, now), '', 'of this build in this browser');
	assert(/2026-12-25.*2027-01-02/.test(outOfDate(good, { ...now, build: '2027-01-02' })), 'of another build');
	assert(/Chrome 147.*Chrome 148/.test(outOfDate(good, { ...now, browser: 'Chrome 148' })), 'of another browser');
});

test('what is said of a time, a size, a difference and a day', () => {
	same([0, 0.2, 37.4, 999, 1234, 9950, 86_000].map(tookText), ['1 ms', '1 ms', '37 ms', '999 ms', '1.2 s', '9.9 s', '86 s']);
	same(sizeText({ states: 1, steps: 412, ms: 9 }), '1 state, 412 steps, 9 ms');
	same(sizeText({ runs: 20000, ms: 1500 }), '20\u2009000 runs, 1.5 s');
	same([1.234e-9, 1e-6, 0.05, 0, Infinity, NaN].map((v) => flat(differenceRuns(v))), ['1.2\u2009×\u200910−9', '10−6', '0.05', '0', 'no value', 'no value']);
	same(dateText(new Date(2026, 11, 5, 7, 4)), '5 December 2026, 07:04');
	for (const p of PROBLEMS) {
		const { columns, name, of } = columnsOf(p);
		assert(name && /\.$/.test(of) && columns.length >= 4, p.id);
		same(columns.slice(0, 2).map((c) => c.head), ['Largest difference', 'Let differ'], p.id);
	}
	assert(columnsOf(problemOf('robertson')).columns.some((c) => c.head === 'At (second)') && columnsOf(problemOf('decay')).columns.some((c) => c.head === 'At (year)'), 'the time axis');
	same(lineName(problemOf('rates'), { of: 'Lake', says: 'd Lake / d k1' }), 'd Lake / d k1');
	same(lineName(problemOf('decay'), { of: 'Inventory [H-3]' }), 'Inventory [H-3]');
});

test('the record says every problem and every line of it, in all three forms, and what it does not show', async () => {
	for (const [which, outcome] of [['good', await outcomeOf()], ['spoilt', await spoilt()]]) {
		const report = verificationReport(outcome);
		const heads = report.body.filter((n) => n.k === 'head');
		same(heads.filter((h) => h.level === 2).map((h) => flat(h.say)), PROBLEMS.map((p) => p.title), `${which}: the problems`);
		same(new Set(report.body.filter((n) => n.id).map((n) => n.id)).size, report.body.filter((n) => n.id).length, `${which}: a number twice`);
		const tables = report.body.filter((n) => n.k === 'table');
		same(tables[0].rows.length, PROBLEMS.length, `${which}: the table of all`);
		same(tables.slice(1).map((t) => t.rows.length), outcome.problems.filter((p) => p.lines.length).map((p) => p.lines.length), `${which}: the lines`);
		for (const t of tables) for (const row of t.rows) same(row.length, t.head.length, `${which}: a row of ${flat(t.say)}`);
		const all = report.body.flatMap((n) => (n.k === 'para' ? [flat(n.say)] : [])).join('\n');
		assert(/does not show that a model is right/.test(all), `${which}: what it does not show`);
		same((all.match(/A difference is a share of the exact value/g) ?? []).length, 1, `${which}: what a difference is of is said once`);
		assert(!/undefined|NaN|Infinity|\[object/.test(`${all}${json(report.lead)}${json(tables)}`), `${which}: a hole in the text`);

		const page = reportHtml(report);
		assert(!/<script|<link|@import|url\((?!data:)|src="(?!data:)/.test(page) && page.includes('Kompartment, build 2026-12-25'), `${which}: the page`);
		const files = await unzip(await reportDocx(report));
		for (const [name, bytes] of files) if (/\.(xml|rels)$/.test(name)) parseXML(new TextDecoder().decode(bytes));
		const tex = reportTex(report);
		const bare = tex.replace(/\\[\\{}]/g, '');
		same((bare.match(/\{/g) ?? []).length, (bare.match(/\}/g) ?? []).length, `${which}: braces`);
		// A sign LaTeX's own fonts have not is a box on the paper.
		same([...new Set(tex.match(/[₀-₎ₐ-ₜⱼ⁰-⁾ⁿⁱ⋯]/gu) ?? [])], [], `${which}: signs LaTeX has not`);
	}
	const bad = verificationReport(await spoilt());
	const text = bad.body.flatMap((n) => (n.k === 'para' ? [flat(n.say)] : [])).join('\n');
	assert(text.includes('One problem, every solver: see below. Until it is known why, no result from here should be relied on.'), 'what to do');
	assert(text.includes('Left out: This engine has no such path.') && text.includes('left to the browser: auto and radau5.') && text.includes('the C++ engine 0.1.0 does not do it'), text);
	const table = bad.body.find((n) => n.k === 'table' && flat(n.say).startsWith('One problem, every solver'));
	same(table.rows.slice(0, 3).map((r) => flat([r.at(-1)].flat())), ['held', 'did not hold', 'did not hold'], 'line by line');
	assert(flat(table.rows[2][0]).includes('It took too many steps.') && flat(table.rows[2][1]) === 'no value', json(table.rows[2]));
	assert(!bad.body.some((n) => n.k === 'table' && flat(n.say).startsWith('A path through rock')), 'a table of nothing');
	same(bad.lead.find(([what]) => what === 'Solved by')[1], ['The C++ engine 0.1.0'], 'who solved it');
});

test('a browser and a system are named from what they say, each of which says that it is several others', () => {
	const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)';
	for (const [says, line, more] of [
		[`${MAC} Chrome/147.0.0.0 Safari/537.36`, 'Chrome 147 on macOS'],
		[`${MAC} HeadlessChrome/147.0.0.0 Safari/537.36`, 'Chrome 147 on macOS'],
		['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 Edg/147.0.0.0', 'Edge 147 on Windows'],
		['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36 OPR/131.0.0.0', 'Opera 131 on Linux'],
		['Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:148.0) Gecko/20100101 Firefox/148.0', 'Firefox 148 on macOS'],
		['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15', 'Safari 27.2 on macOS', { maxTouchPoints: 0 }],
		['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15', 'Safari 27.2 on iPadOS', { maxTouchPoints: 5 }],
		['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1', 'Safari 27.2 on iOS', { maxTouchPoints: 5 }],
		['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/147.0.7000.1 Mobile/15E148 Safari/604.1', 'Chrome 147 on iOS'],
		['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36', 'Samsung Internet 29 on Android'],
		['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)', 'WebKit 605.1.15 on macOS'],
		['', 'A browser that does not say which'],
	]) same(machineLine(thisMachine({ userAgent: says, ...more })), line, says);
	same(thisMachine({ userAgent: '', hardwareConcurrency: 10, deviceMemory: 8 }), { browser: 'A browser that does not say which', system: '', cores: 10, memory: 8 });
	same(thisMachine({}).cores, null, 'a browser that keeps its cores to itself');
});

test('the worker tells of each problem as it is begun and as it is done, and at the end that it is over', async ({ simWorker }) => {
	const worker = await simWorker();
	await worker.alone(async (ask) => {
		const got = (await ask({ type: 'verify', id: 9001, engine: null })).filter((m) => m.type.startsWith('verify'));
		same(got.length, 2 * PROBLEMS.length + 1, 'the messages');
		same(got.at(-1), { type: 'verify', id: 9001, ok: true }, 'the last');
		PROBLEMS.forEach((p, k) => {
			same([got[2 * k].begun, got[2 * k].k, got[2 * k].n], [p.id, k, PROBLEMS.length], 'begun');
			const { done } = got[2 * k + 1];
			assert(done.id === p.id && done.held === true && got[2 * k + 1].k === k + 1, `${p.id}: ${json(done).slice(0, 200)}`);
		});
	});
});

test('About names every notice there is in the sources, and none that is not there', () => {
	const root = new URL('../', import.meta.url);
	const files = readdirSync(new URL('src/', root), { recursive: true }).map((f) => `src/${f}`);
	const notices = files.filter((f) => /(^|[/.])(LICEN[CS]E|NOTICE|COPYING)(\.\w+)?$/i.test(f)).sort();
	assert(notices.length >= 3, `only ${notices.length} notices found: is the search right?`);
	same([...new Set(BUILT_ON.map((b) => b.file).filter(Boolean))].sort(), notices, 'the notices');
	assert(existsSync(new URL('LICENSE', root)), 'the tool\u2019s own licence is gone');
	for (const b of BUILT_ON) {
		assert(b.part && b.from && b.terms, `${b.part}: something of it is not said`);
		assert(!b.file || src(`../${b.file}`).includes(b.terms === 'MIT' ? 'MIT' : 'Mozilla Public License 2.0'), `${b.part}: ${b.file} does not say ${b.terms}`);
	}
	// A file that says on its own that it is under other terms than the rest is
	// one of the parts told of.
	const other = files.filter((f) => f.endsWith('.js') && /Mozilla Public\s+License|GNU (Lesser )?General Public|Apache License/.test(src(`../${f}`)) && f !== 'src/ui/aboutdialog.js');
	same(other, ['src/ode/julia/core/krylov.js'], 'files under other terms');
	assert(BUILT_ON.some((b) => /Krylov/.test(b.from) && b.terms === 'MPL 2.0'), 'Krylov.jl is not named');
});

test('how it is cited says whose it is, the year, the build and where', () => {
	same(citation('2026-12-25'), 'Kvot AB (2026). Kompartment, build 2026-12-25 [Computer program]. https://kvotab.se/kompartment.html');
	assert(/Copyright \(c\) 2026 Kvot AB/.test(src('../LICENSE')), 'the licence names somebody else');
});

test('About says what came of the last verification by each, and marks one that is out of date or did not hold', async () => {
	const now = Date.now();
	const good = await outcomeOf({ when: now - 3 * 60e3 });
	const bad = await outcomeOf({ when: now - 26 * 3600e3, by: 'cpp', with: 'the C++ engine 0.1.0' });
	bad.problems[0].held = false;
	const lines = verifiedLines([good, bad], () => '');
	same(lines.map((l) => l.ok), [true, false]);
	assert(/^All 22 problems held\. Solved by the browser, .+ \(\d+ \w+ \d{4}.*\)\.$/.test(lines[0].text), lines[0].text);
	assert(/^1 of 22 problems did not hold\. Solved by the C\+\+ engine 0\.1\.0, /.test(lines[1].text), lines[1].text);
	const [old] = verifiedLines([good], () => 'Made with build 2026-11-01');
	assert(!old.ok && old.text.endsWith(' Made with build 2026-11-01.'), old.text);
	same(verifiedLines([], () => ''), []);
});

test('the facts for a report leave out what there is nothing to say of', () => {
	same(factLines({ Build: '2026-12-25', Window: '', Tab: null, Machine: undefined, Model: 0, Solved: 'in the browser' }), 'Build: 2026-12-25\nModel: 0\nSolved: in the browser');
});

test('the Guide says how many problems there are and names every group of them', () => {
	const guide = src('../GUIDE.md');
	const words = { 20: 'twenty', 21: 'twenty-one', 22: 'twenty-two', 23: 'twenty-three', 24: 'twenty-four', 25: 'twenty-five' };
	const at = guide.indexOf('\n## Verifying the installation\n');
	assert(at > 0, 'the section is not there');
	const section = guide.slice(at, guide.indexOf('\n## ', at + 5)).replace(/\s+/g, ' ');
	assert(section.includes(`solves ${words[PROBLEMS.length]} problems`), `the Guide does not say ${words[PROBLEMS.length]} problems`);
	for (const [, title] of VERIFICATION_GROUPS) assert(section.includes(`| **${title}** |`), `the Guide does not name ${title}`);
	for (const word of ['Solved by', 'Let differ', 'Save the record', 'Open as a model']) assert(new RegExp(`[*]{1,2}${word}[*]{1,2}`).test(section), `the Guide does not say ${word}`);
	assert(/a thousandth of the largest on its line/.test(section), 'nor what a small value is measured against');
});
