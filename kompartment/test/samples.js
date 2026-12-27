/**
 * What a sample is drawn from and what is read off it: a list of values, a
 * share, a cut and a number written as text; the runs of a tornado and of the
 * sensitivity designs; how well a median is known, what an output followed,
 * and which realisations a category takes. And what is said of a value that is
 * no number before a run is made with it.
 *
 *   node test/run.js "^samples: "
 *
 * Each is held to something that is not the code's own: a count, an area added
 * up, a coefficient worked out the long way, the draws of the run itself. Where
 * chance finds more than thought does, the numbers are by chance, from the same
 * seeds every time.
 *
 * What a truncation and a share are in a project file is in ./distributions.js,
 * the row of a sweep in ./sweep.js, and the windows, with real keys, are in
 * resources/tests/site/test-chrome-kompartment-answers.py.
 */

import { Worker } from 'node:worker_threads';
import * as cat from '../src/domain/categories.js';
import { sampleModel, scalePdf } from '../src/domain/appinputs.js';
import * as ed from '../src/domain/edit.js';
import * as gsa from '../src/domain/gsa.js';
import * as pdf from '../src/domain/pdf.js';
import * as sample from '../src/domain/sample.js';
import * as sweep from '../src/domain/sweep.js';
import { Project } from '../src/domain/project.js';
import { reportOf } from '../src/domain/report.js';
import { atTime, overTime, ranked, spearman } from '../src/domain/sensitivity.js';
import { plainly } from '../src/io/reportparts.js';
import { valuesAtStart } from '../src/sim/atstart.js';
import { buildSystem } from '../src/sim/builder.js';
import { variablesOf } from '../src/sim/calibrate.js';
import { designFor, medianSpread, runProbabilistic, valueSet } from '../src/sim/probabilistic.js';
import { run } from '../src/sim/runner.js';
import { openPDFEditor } from '../src/ui/pdfeditor.js';
import { openTornadoResult } from '../src/ui/tornadodialog.js';
import { onPage, Part } from './asking.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`samples: ${name}`, fn]);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const json = (v) => JSON.stringify(v);
const same = (a, b, what) => assert(json(a) === json(b), `${what ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
const near = (a, b, tol, what) => assert(Math.abs(a - b) <= tol, `${what}: ${a} where ${b} was expected`);

/** Chance, the same for the same seed. */
function chance(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6D2B79F5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const list = (values, more = {}) => ({ kind: 'pg', params: {}, values, inorder: true, pos: 0, ...more });
const unif = (min, max, more = {}) => ({ kind: 'unif', params: { min, max }, ...more });

/** As much of an element as the windows here are made of. */
class Box extends Part {
	constructor(tag) { super(tag); Object.assign(this.classList, { remove() {}, toggle() {}, contains: () => false }); }

	prepend(...kids) { this.kids.unshift(...kids); }

	getContext() { return null; }
}
const inWindows = (use) => onPage(use, { make: (tag) => new Box(tag) });

/** A model whose inputs have these distributions, each held at 50 where it is not drawn, and Y, which is all of them added up. */
function model(inputs, simulation = {}) {
	const m = ed.migrateKeys({
		name: 'Sampled',
		simulation: { start_time: 0, end_time: 1, output_points: 2, spacing: 'linear', time_unit: 'year', ...simulation },
		parameters: Object.entries(inputs).map(([name, spread]) => ({ name, value: 50, pdf: spread, index_lists: [] })),
		compartments: [{ name: 'A', initial: '1', index_lists: [] }],
		expressions: [{ name: 'Y', equation: Object.keys(inputs).join(' + '), index_lists: [] }],
	});
	ed.materialiseShorthand(m);
	return m;
}
const designOf = (m, opts) => { const p = new Project(structuredClone(m)); return designFor(p, buildSystem(p), opts); };
/** What an input is run with in each run of a design. */
const column = (design, name) => Array.from({ length: design.iterations }, (_, i) => valueSet(design, design.names.indexOf(name), i));

// --- a list of values -------------------------------------------------------------------

const N = 100;
const COUNTED = Array.from({ length: N }, (_, i) => i + 1);
/** The same numbers in no order, and with places in between that hold none. */
const MIXED = COUNTED.map((_, i) => ((i * 37) % N) + 1);
const HOLED = [null, ...MIXED.slice(0, 40), 'none', ...MIXED.slice(40)];

test('a list of values is swung, and varied by every sensitivity method, by the size of its values, in whatever order they stand', () => {
	const lists = { 'in no order': list(MIXED), 'drawn at random': list(MIXED, { inorder: false }), 'with gaps': list(HOLED), 'begun half way': list(MIXED, { pos: 50 }) };
	const beside = unif(0.5, N + 0.5);
	const ends = (k, low = 0.05) => column(designOf(model({ k, j: beside }), { tornado: { low, high: 0.95 } }), 'k');
	same(ends(list(COUNTED)), [50, 5, 95, 50, 50], 'a tornado of one that is in order');
	for (const [what, k] of Object.entries(lists)) same(ends(k), ends(list(COUNTED)), `a tornado of one ${what}`);
	const thousand = Array.from({ length: 1000 }, (_, i) => ((i * 617) % 1000) + 1);
	same(ends(list(thousand)).slice(1, 3), [50, 950], 'the 5th percentile and the 95th of a thousand');
	same([0.07, 0.29, 0.58].map((low) => ends(list(MIXED), low)[1]), [7, 29, 58], 'shares whose product with a hundred is not quite a whole number');

	// Y = k + j, whose spread is half k's and half j's.
	const methods = gsa.GSA_METHOD_IDS.map((method) => ({ method, options: {} }));
	assert(['ff', 'efast', 'sobol'].every((id) => gsa.GSA_METHOD_IDS.includes(id)), gsa.GSA_METHOD_IDS.join());
	methods.push({ method: 'morris', options: { design: 'trajectories' } });
	for (const { method, options } of methods) {
		const answer = (k) => {
			const design = designOf(model({ k, j: beside }), { gsa: { method, options }, seed: 7 });
			const [ks, js] = ['k', 'j'].map((name) => column(design, name));
			const { rows, rank } = gsa.gsaTable(design.gsaDesign, Float64Array.from(ks, (v, i) => v + js[i]), { intervals: false });
			return { rows, k: rows.find((r) => r.k === 0).values[rank], j: rows.find((r) => r.k === 1).values[rank] };
		};
		const counted = answer(list(COUNTED));
		for (const [what, k] of Object.entries(lists)) same(answer(k).rows, counted.rows, `${method} over one ${what}`);
		// As an input that is spread evenly over the same numbers.
		const even = answer(beside);
		near(counted.k / even.k, 1, 0.02, `${method}, k against an even spread`);
		near(counted.j / even.j, 1, 0.02, `${method}, j beside the one and the other`);
	}
});

test('a derivative over a list of values goes a whole number of them, however few they are', () => {
	// Y = k + j, the two spread alike. The curve of a list goes from one value to the next at once, and a step that is a
	// part of the way between two finds the whole of it now and then: too steep by as many times.
	const steepness = (inputs, y, options) => {
		const design = designOf(model(inputs), { gsa: { method: 'dgsm', options: { samples: 60, ...options } }, seed: 11 });
		const by = Object.fromEntries(Object.keys(inputs).map((name) => [name, column(design, name)]));
		const { rows, rank } = gsa.gsaTable(design.gsaDesign, Float64Array.from(by.j, (_, i) => y(by, i)), { intervals: false });
		return rows.sort((a, b) => a.k - b.k).map((r) => r.values[rank]);
	};
	const values = (n) => Array.from({ length: n }, (_, i) => ((i * 617) % n) + 1);
	for (const n of [2, 3, 7, 40, 100, 999, 1000, 1500, 2500]) {
		for (const options of [{}, { step: 0.01 }, { step: 0.01, crossed: true }, { step: 0.3 }]) {
			for (const k of [list(values(n)), list([...values(n), null, 'none'], { inorder: false })]) {
				const [a, b] = steepness({ k, j: unif(0.5, n + 0.5) }, (by, i) => by.k[i] + by.j[i], options);
				near(a / b, 1, 1e-9, `a list of ${n}, ${json(options)}`);
			}
		}
	}
	// Lists that go together, and a curve with them, are one input: the shortest has the longest way to its next value.
	for (const [n, m] of [[40, 1000], [1000, 40], [7, 7]]) {
		const G = { group: 'G' };
		const inputs = { k: list(values(n), G), l: list(values(m).map((v) => (v * n) / m), G), c: unif(0, n, G), j: unif(0, 3 * n) };
		const [a, b] = steepness(inputs, (by, i) => by.k[i] + by.l[i] + by.c[i] + by.j[i], {});
		near(a / b, 1, 1e-9, `lists of ${n} and ${m} in a group`);
	}
	// The fewest values that the step asked for does not pass, and along a curve the step itself.
	same([[1e-3, 7], [1e-3, 1000], [1e-3, 2500], [0.01, 40], [0.3, 7], [0.3, 1]].map(([step, n]) => Math.round(gsa.overList(step, n) * n)), [1, 1, 3, 1, 3, 1]);
	const { h } = gsa.dgsmDesign(3, [[0.25], [0.25], [0.9]], { step: 0.01, listed: [null, 4, 4] });
	same([...h], [0.01, 0.25, -0.25]);
});

test('a sweep begins with the percentiles of a list of values, in whatever order they stand', () => {
	for (const k of [list(COUNTED), list(MIXED), list(MIXED, { inorder: false }), list(HOLED)]) {
		same(sweep.spanOf(k), [1, 99], 'the 1st percentile and the 99th');
		const { from, to, spacing } = sweep.suggestAxis({ key: 'k', spec: k, value: 50, top: Infinity });
		same([from, to, spacing], ['1', '99', 'factor'], 'the row');
	}
});

test('a list drawn on its own gives its values by their places, and one that moves with another input by their size', () => {
	const n = 240;
	const drawn = (inputs, simulation, more = {}) => designOf(model(inputs, simulation), { iterations: n, seed: 3, ...more });
	const j = unif(0, 1);
	const placed = { group: 'G' };
	// By the realisation's number, the first again after the last; at random by the place a uniform falls on.
	same(column(drawn({ k: list(MIXED, { pos: 30 }), j }), 'k'), Array.from({ length: n }, (_, i) => MIXED[(30 + i) % N]), 'read in order');
	const at = column(drawn({ k: unif(0, 1), j }), 'k');
	same(column(drawn({ k: list(MIXED, { inorder: false }), j }), 'k'), at.map((u) => MIXED[Math.floor(u * N)]), 'drawn at random');

	const random = list(MIXED, { inorder: false });
	const pair = (r) => ({ correlations: [{ a: 'k', b: 'j', r }] });
	const moves = (design) => spearman(column(design, 'k'), column(design, 'j'));
	const [up, down] = [0.9, -0.6].map((r) => drawn({ k: random, j }, pair(r)));
	near(moves(up), 0.9, 0.03, 'a rank correlation of 0.9');
	near(moves(down), -0.6, 0.04, 'one of -0.6');
	near(moves(drawn({ k: { ...random, ...placed }, j: { ...j, ...placed } })), 1, 1e-3, 'in one group');
	same([up.stats.correlated, up.stats.correlationProblems], [2, []], 'what is said of it');
	// The values are the list's all the same, each as often as the next.
	const often = (values) => COUNTED.map((v) => values.filter((x) => x === v).length);
	assert(often(column(up, 'k')).every((c) => c >= 1 && c <= 4), `each value of the list drawn ${often(column(up, 'k'))} times`);
});

test('a list read in order moves with nothing, and a run says so of a correlation and of a group with others in it', () => {
	const j = unif(0, 1);
	const drawn = (inputs, simulation, more = {}) => designOf(model(inputs, simulation), { iterations: 50, seed: 3, ...more });
	const inOrder = MIXED.slice(0, 50);
	const said = (design) => design.stats.correlationProblems;
	const pair = drawn({ k: list(MIXED), j }, { correlations: [{ a: 'k', b: 'j', r: 0.9 }] });
	same(column(pair, 'k'), inOrder, 'its values');
	same(column(pair, 'j'), column(drawn({ k: list(MIXED), j }), 'j'), 'those of the other input');
	same([pair.stats.correlated, said(pair)], [0, ['k and j: k is a list of values read in order, which already fixes its sample. The correlation was ignored.']], 'a pair');

	const G = { group: 'G' };
	const group = drawn({ k: list(MIXED, G), j: { ...j, ...G }, i: unif(5, 6, G) });
	same(column(group, 'k'), inOrder, 'its values in a group');
	near(spearman(column(group, 'i'), column(group, 'j')), 1, 1e-9, 'the others of the group');
	same(said(group), ['k and the rest of the group G: k is a list of values read in order, which already fixes its sample. The correlation was ignored.'], 'a group');
	// Such lists and no others go together by their places, and one that is held is asked nothing of.
	const both = drawn({ k: list(MIXED, G), j: list(COUNTED, G) });
	same([column(both, 'k'), column(both, 'j'), said(both)], [inOrder, COUNTED.slice(0, 50), []], 'a group of nothing else');
	same(said(drawn({ k: list(MIXED, G), j: { ...j, ...G } }, {}, { varied: ['j'] })), [], 'where it is held');
});

test('a list of values is drawn whole whatever truncation a file gives it, and that is said wherever a truncation is', () => {
	for (const cut of [{ trmin: 80 }, { trmax: 20 }, { trmin: 40, trmax: 60 }, { pmin: 0.1 }, { pmin: 0.4, pmax: 0.6 }]) {
		const spec = list(MIXED, cut);
		same(column(designOf(model({ k: spec }), { iterations: N }), 'k'), MIXED, `${json(cut)}: what is drawn`);
		same(pdf.supportOf(spec), [1, N], `${json(cut)}: where the picture goes`);
		const said = 'A list of values is not truncated: a run draws every value in it. Take those that are not wanted out of the list instead.';
		same([pdf.pdfProblems(spec), pdf.nothingLeft(spec)], [[said], said], json(cut));
		same(pdf.describePDF(spec), 'List of values: 100 values', `${json(cut)}: in one line`);
	}
	same([pdf.pdfProblems(list(MIXED)), pdf.nothingLeft(list(MIXED))], [[], null], 'one with no truncation');
	// Its window has a truncation for a curve, and for a list only one that a file gave it, to be taken away.
	inWindows((windows) => {
		const offered = (spec) => { openPDFEditor({ title: 'k', spec, onSave() {} }); return windows.at(-1).all('pdf-trunc').length; };
		same([unif(1, 2), list(MIXED), list(MIXED, { trmax: 20 })].map(offered), [1, 0, 1], 'where a truncation can be set');
	});
});

test('a gap in a list is no value of it: not when an app has a factor on it, nor in its picture, and it is said how many there are', () => {
	const spec = list([5, null, 7, 6, null, 9]);
	const m = model({ k: spec });
	const as = (raw) => column(designOf(raw, { iterations: 12 }), 'k');
	same(as(m).slice(0, 6), [5, 5, 7, 6, 6, 9], 'what is drawn: the value before a gap again');
	for (const c of [2, 0.5]) {
		const app = sampleModel(m, [{ target: { kind: 'value', block: 'k', index: {}, factor: true }, value: c }]);
		same(as(app), as(m).map((v) => v * c), `drawn at a factor of ${c}`);
	}
	same(pdf.supportOf(spec), [5, 9], 'where its picture goes');
	const { xs, ys } = pdf.curveOf(spec, { bins: 4 });
	same([xs, ys], [[5.5, 6.5, 7.5, 8.5], [0.25, 0.25, 0.25, 0.25]], 'a bar for each of the four there are');
	const said = (inputs) => ed.distributionWarnings(model(inputs)).map((w) => `${w.name}: ${w.message}`);
	same(said({ k: spec, whole: list([5, 7]) }), ['k: 2 of the 6 values in its list are not numbers, and each gives its realisation the value of the one before it.'], 'what is said of it');
	same(pdf.pdfProblems(list([...COUNTED, null])), ['1 of the 101 values in its list is not a number, and gives its realisation the value of the one before it.'], 'and in its window');
	// Where none of them is a number nothing is drawn at all.
	const none = list([null, 'none']);
	same([as(model({ k: none })).slice(0, 3), pdf.supportOf(none), pdf.curveOf(none)], [[50, 50, 50], null, null], 'a list of nothing');
	same(said({ k: none }), ["k: Is not sampled: a probabilistic run keeps the model's value, because none of the values in its list is a number."], 'what is said of that');
	// A number that is not filled in is none either, at a factor.
	for (const params of [{ min: null, max: 3 }, { min: ' ', max: 3 }, { max: 3 }]) same(pdf.complete(scalePdf({ kind: 'unif', params }, 2)), false, json(params));
	same(scalePdf({ kind: 'unif', params: { min: '1', max: 3 }, trmin: null, trmax: '2' }, 2), { kind: 'unif', params: { min: 2, max: 6 }, trmin: null, trmax: 4 }, 'one written as text');
});

// --- shares, texts and cuts --------------------------------------------------------------

/** One of every kind of curve. */
const CURVES = {
	unif: { min: 9, max: 30 }, triang: { min: 9, max: 100, mode: 20 }, dtriang: { min: 9, max: 100, mode: 20 }, norm: { mean: 20, sd: 9 },
	logu: { min: 9, max: 30000 }, logt: { min: 9, max: 30000, mode: 100 }, logdt: { min: 9, max: 30000, mode: 100 },
	Logn4: { gm: 20, gsd: 9 }, logn: { mean: 100, sd: 20 }, logn5: { p1: 0.05, x1: 9, p2: 0.95, x2: 100 },
};
const US = [0, 0.001, 0.03, 0.2, 0.5, 0.77, 0.98, 1];
const draws = (spec) => US.map((u) => sample.valueAtProbability(spec, u));

test('a share of 100 percent is no share, as one of 1 is none, and 1 beside 99 is one percent', () => {
	const two = (p1, p2) => ({ kind: 'logn5', params: { p1, x1: 0.1, p2, x2: 10 } });
	for (const [a, b] of [[0.05, 1], [1, 0.05], [0.5, 1], [1, 1], [5, 100], [100, 50], [1, 100], ['0.05', '1'], ['5', '100']]) {
		const why = sample.undrawable(two(a, b))?.why;
		assert(/between 0 and 1, or between 0 and 100 in percent|have to be different/.test(why), `${a} and ${b}: ${why}`);
	}
	const parts = two(0.01, 0.99);
	same([draws(two(1, 99)), sample.undrawable(two(1, 99))], [draws(parts), null], '1 and 99');
	near(sample.valueAtProbability(parts, 0.99), 10, 1e-8, 'the upper of its two points');
	// A project file has them in percent, and what it says of one that is no share is kept as it is.
	for (const [a, b] of [[1, 99], [5, 100], [0.5, 1], [0.05, 0.95]]) same(pdf.toPercent(pdf.fromPercent(two(a, b))).params, two(a, b).params, 'read from a file and written to one');
});

test('a number written as text is that number in every distribution, and an empty text is one that is not filled in', () => {
	same(Object.keys(CURVES).sort(), pdf.PDF_KIND_IDS.filter((k) => !pdf.PDF_KINDS[k].list).sort(), 'the kinds of distribution');
	const cuts = [{}, { trmin: 11 }, { trmax: 90 }, { trmin: 11, trmax: 90 }, { trmin: 90, trmax: 11 }, { pmin: 0.1 }, { pmin: 0.05, pmax: 0.9 }, { pmin: 0.9, pmax: 0.05, trmin: 11 }];
	const text = (o) => Object.fromEntries(Object.entries(o).map(([key, v], i) => [key, [String(v), ` ${v} `, v.toExponential()][i % 3]]));
	const run = (k) => column(designOf(model({ k, j: unif(0, 1) }), { iterations: 40, seed: 5 }), 'k');
	const read = (raw) => { const spec = pdf.specOf(raw); return [sample.undrawable(raw), pdf.describePDF(raw), pdf.pdfProblems(spec), pdf.supportOf(spec)]; };
	for (const [kind, params] of Object.entries(CURVES)) {
		for (const cut of cuts) {
			const numbers = { kind, params, ...cut };
			for (const texts of [{ kind, params: text(params), ...text(cut) }, { kind, params, ...text(cut) }]) {
				same(run(texts), run(numbers), `${json(texts)}, drawn`);
				same(read(texts), read(numbers), `${json(texts)}, read`);
			}
		}
		// Left empty, one of its own numbers leaves it out of the sample, and a cut is none.
		for (const key of Object.keys(params)) {
			const empty = { kind, params: { ...params, [key]: ' ' } };
			same(sample.undrawable(empty), { open: true, why: 'it is not filled in' }, `${json(empty)}`);
			same(designOf(model({ k: empty, j: unif(0, 1) }), { iterations: 2 }).names, ['j'], `${json(empty)}: what is drawn`);
			assert(/not filled in/.test(pdf.describePDF(empty)), pdf.describePDF(empty));
		}
		const [first] = Object.keys(params);
		const word = { kind, params: { ...params, [first]: 'much' } };
		assert(sample.undrawable(word)?.open === false || sample.drawnInPart(pdf.specOf(word)), `${kind} with a word for its ${first}: nothing is said`);
		same(run({ kind, params, trmin: '', trmax: ' ', pmin: '' }), run({ kind, params }), `${kind}, cut nowhere`);
	}
	// So are those of a list, where an empty text is a gap.
	for (const more of [{}, { inorder: false }]) {
		const texts = list(['3', ' 4.5 ', '1e-3', 7, '', '-2'], more);
		const numbers = list([3, 4.5, 0.001, 7, null, -2], more);
		same(run(texts), run(numbers), `a list ${json(more)}, drawn`);
		same(read(texts), read(numbers), `a list ${json(more)}, read`);
		assert(new Set(run(texts)).size === 5, json(run(texts)));
	}
});

test('a curve with a word for one of its numbers is said to be drawn for none of the realisations, or for some of them, as it is', () => {
	const N1 = 400;
	const seen = { none: 0, some: 0 };
	for (const [kind, params] of Object.entries(CURVES)) {
		for (const key of Object.keys(params)) {
			const spec = { kind, params: { ...params, [key]: 'much' } };
			const m = model({ k: spec });
			const design = designOf(m, { iterations: N1, seed: 3 });
			const drawn = Array.from({ length: N1 }, (_, i) => design.valueFor(0, i)).filter((v) => Number.isFinite(v)).length;
			const [fault, ...more] = ed.distributionFaults(m);
			same(more, [], `${json(spec)}: more is said than one thing`);
			assert(fault && fault.held === (drawn === 0) && !fault.open, `${json(spec)}: ${drawn} of ${N1} are drawn, and it is said that ${json(fault)}`);
			seen[drawn ? 'some' : 'none'] += 1;
			const { label } = pdf.PDF_KINDS[kind].params.find((p) => p.key === key);
			assert(fault.why.startsWith(`${label} is not a number.`), `${json(spec)}: ${fault.why}`);
			same(/is given the value of the one before it\.$/.test(fault.why), drawn > 0, `${json(spec)}, ${drawn} drawn: ${fault.why}`);
			assert(drawn < N1, `${json(spec)} is drawn whole`);
			// A word makes no range: nothing is said of one that is empty.
			assert(!pdf.pdfProblems(pdf.specOf(spec)).some((said) => /range is empty/.test(said)), `${json(spec)}: what its window says`);
			const described = pdf.describePDF(spec);
			assert(described.includes(`${key} not a number`) && !/NaN/.test(described), `${json(spec)} is described as ${described}`);
		}
		same(ed.distributionFaults(model({ k: { kind, params } })), [], `${kind} as it is`);
	}
	assert(seen.none > 10 && seen.some >= 2, `${json(seen)}: both sorts are to be there`);
});

test('a cut so far out that many of the draws are one number is said to be, and no other', () => {
	const curve = { kind: 'norm', params: { mean: 0, sd: 1 } };
	for (const [a, b, far] of [[3, 4, false], [5, 9, false], [6, 6.5, false], [6.5, 9, false], [6.9, 9, true], [7, 8, true], [7.2, 8, true], [8, 8.2, true]]) {
		for (const spec of [{ ...curve, trmin: a, trmax: b }, { ...curve, trmin: -b, trmax: -a }]) {
			const m = model({ k: spec });
			const got = column(designOf(m, { iterations: 1000, seed: 4 }), 'k');
			const same0 = Math.max(...[...Map.groupBy(got, (v) => v).values()].map((g) => g.length)) / got.length;
			assert(same0 > 0.1 === far, `${json(spec)}: ${same0} of the draws are one number`);
			const said = ed.distributionWarnings(m).map((w) => w.message);
			same([said.length, /so far out in the tail/.test(said[0] ?? '')], far ? [1, true] : [0, false], `${json(spec)}: ${json(said)}`);
			same(pdf.pdfProblems(spec), said, `${json(spec)}, in its window`);
		}
	}
});

/** The area of the standard normal curve from a to x, against its height at a: added up, since a difference of two shares has no digits in a tail. */
function areaFrom(a, x) {
	const [n, h] = [400, (x - a) / 400];
	let sum = 0;
	for (let i = 0; i <= n; i++) { const z = a + i * h; sum += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * Math.exp((a * a - z * z) / 2); }
	return (sum * h) / 3;
}

test('a curve cut far out in its tail is drawn and pictured as what is left of it there', () => {
	const random = chance(17);
	const between = (a, b) => a + (b - a) * random();
	// A log-normal in its three ways: the two shares are those one deviation either side of the middle.
	const [P, Q] = [0.15865525393145707, 0.8413447460685429];
	const logs = (mu, sd) => [
		{ kind: 'Logn4', params: { gm: Math.exp(mu), gsd: Math.exp(sd) } },
		{ kind: 'logn5', params: { p1: P, x1: Math.exp(mu - sd), p2: Q, x2: Math.exp(mu + sd) } },
		{ kind: 'logn', params: { mean: Math.exp(mu + sd * sd / 2), sd: Math.exp(mu + sd * sd / 2) * Math.sqrt(Math.expm1(sd * sd)) } },
	];
	for (let round = 0; round < 60; round++) {
		const [mu, sd] = [between(-5, 5), between(0.2, 2)];
		const log = round % 4 > 0;
		const curve = log ? logs(mu, sd)[round % 4 - 1] : { kind: 'norm', params: { mean: mu, sd } };
		const at = (z) => (log ? Math.exp(mu + sd * z) : mu + sd * z);
		const z = (x) => ((log ? Math.log(x) : x) - mu) / sd;
		// Cut between a and b deviations out, on either side; every third at one end alone.
		const side = random() < 0.5 ? 1 : -1;
		const a = between(3, 6);
		const b = round % 3 ? a + between(0.1, 1.5) : Infinity;
		const [near0, far] = [at(side * a), Number.isFinite(b) ? at(side * b) : null];
		const spec = side > 0 ? { ...curve, trmin: near0, trmax: far } : { ...curve, trmin: far, trmax: near0 };
		const what = json(spec);
		same([pdf.pdfProblems(spec), sample.undrawable(spec)], [[], null], what);

		const left = areaFrom(a, Math.min(b, a + 5));
		/** What share of what is left lies below x. */
		const below = (x) => { const part = areaFrom(a, side * z(x)) / left; return side > 0 ? part : 1 - part; };
		for (const u of [0.01, 0.3, 0.5, 0.9, 0.99]) near(below(sample.valueAtProbability(spec, u)), u, 1e-3, `${what}: what is below the draw at ${u}`);
		const [from, to] = pdf.supportOf(spec);
		assert(from >= (spec.trmin ?? -Infinity) && to <= (spec.trmax ?? Infinity), `${what} is drawn from ${from} to ${to}`);
		near(below(from), 0, 0.01, `${what}: what the picture leaves out below`);
		near(below(to), 1, 0.01, `${what}: what it has at its end`);
		near(pdf.cumulativeAt(spec, sample.valueAtProbability(spec, 0.3)), 0.3, 1e-3, `${what}: what the picture says is below`);
	}
	// The same said as percentiles: 0.0001 of it is beyond 3.719016 deviations, and 0.00001 beyond 4.264891.
	const last = { kind: 'norm', params: { mean: 0, sd: 1 }, pmin: 0.9999, pmax: 1 };
	near(sample.valueAtProbability(last, 0.9), 4.264890793922825, 1e-6, 'nine tenths of the last ten-thousandth');
	const [from, to] = pdf.supportOf(last);
	near(from, 3.719016485455709, 1e-6, 'where its picture begins');
	assert(to > 5 && to < 7, `its picture goes to ${to}`);
});

// --- how well a median is known, and what an output followed ------------------------------

test('the 95 % interval of a median covers it 95 times in a hundred at least, whatever the number of realisations', () => {
	const random = chance(5);
	const counts = [...Array.from({ length: 160 }, (_, i) => i + 1), 199, 200, 333, 500, 999, 1000];
	/** The realisations of one time each: the numbers 0 to n - 1 shuffled, among failed ones, and ones that are left out. */
	const rows = counts.map((n) => {
		const row = Array.from({ length: n }, (_, i) => i);
		for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [row[i], row[j]] = [row[j], row[i]]; }
		return row;
	});
	const runs = 1100;
	const [T, values, mask] = [counts.length, new Float64Array(counts.length * runs).fill(NaN), new Uint8Array(runs)];
	for (let i = 0; i < runs; i++) mask[i] = i % 11 ? 1 : 0;
	const kept = [...mask.keys()].filter((i) => mask[i]);
	rows.forEach((row, j) => {
		for (let i = 0; i < runs; i++) if (!mask[i]) values[i * T + j] = 1e6 * random();
		row.forEach((v, at) => { values[kept[at] * T + j] = v; });
	});
	const { errLo, errHi } = medianSpread(values, T, runs, undefined, mask);
	counts.forEach((n, j) => {
		// The median lies between the values at places a and b, counted from nought, where more than a and at most b of the n are below it.
		const covered = (a, b) => {
			let [sum, one] = [0, 1];
			for (let k = 1; k <= n; k++) one /= 2;
			for (let k = 0; k <= b; k++) { if (k > a) sum += one; one *= (n - k) / (k + 1); }
			return sum;
		};
		const [a, b] = [errLo[j], errHi[j]];
		same(a + b, n - 1, `${n} realisations: ${a} and ${b}, as far from either end`);
		if (n < 6) return same([a, b], [0, n - 1], `${n} realisations, all of which are too few`);
		assert(covered(a, b) >= 0.95, `${n} realisations: places ${a} to ${b} cover the median ${covered(a, b)} of the time`);
		assert(covered(a + 2, b - 2) < 0.95, `${n} realisations: places ${a} to ${b} are two too wide at either end`);
	});
});

test('a rank correlation is among the realisations that are compared, at one time and over time', () => {
	const random = chance(23);
	/** Spearman's coefficient the long way: each place counted, halves for equals, and Pearson's of the places. */
	const byHand = (x, y, keep) => {
		const at = keep.flatMap((k, i) => (k && Number.isFinite(y[i]) ? [i] : []));
		const place = (v) => at.map((i) => at.reduce((s, k) => s + (v[k] < v[i] ? 1 : v[k] === v[i] ? 0.5 : 0), 0));
		const [a, b] = [place(x), place(y)];
		const mean = at.length / 2;
		const sum = (f) => at.reduce((s, _, i) => s + f(i), 0);
		const over = Math.sqrt(sum((i) => (a[i] - mean) ** 2) * sum((i) => (b[i] - mean) ** 2));
		return at.length < 3 || !over ? NaN : sum((i) => (a[i] - mean) * (b[i] - mean)) / over;
	};
	const equal = (got, want, what) => assert(Number.isNaN(want) ? Number.isNaN(got) : Math.abs(got - want) < 1e-9, `${what}: ${got} where ${want} was expected`);
	for (let round = 0; round < 40; round++) {
		const [n, T, K] = [4 + Math.floor(40 * random()), 6, 3];
		const coarse = random() < 0.5 ? 4 : 1e6;
		const some = () => Math.round(random() * coarse) / coarse;
		const inputs = Array.from({ length: K }, () => Float64Array.from({ length: n }, some));
		// Holes where a realisation failed, some times the same ones as at the time before, and those a category leaves out.
		let gone = [];
		const values = new Float64Array(n * T);
		for (let j = 0; j < T; j++) {
			if (random() < 0.6) gone = Array.from({ length: n }, () => random() < 0.3 * (j % 3));
			for (let i = 0; i < n; i++) values[i * T + j] = gone[i] ? [NaN, Infinity][i % 2] : inputs[0][i] - 0.5 * inputs[1][i] + 0.4 * some();
		}
		const mask = round % 2 ? Uint8Array.from({ length: n }, () => (random() < 0.7 ? 1 : 0)) : null;
		const keep = mask ? [...mask] : Array(n).fill(1);
		const curves = inputs.map((x) => overTime(x, values, T, n, { mask }));
		for (let j = 0; j < T; j++) {
			const y = Float64Array.from({ length: n }, (_, i) => values[i * T + j]);
			const want = inputs.map((x) => byHand(x, y, keep));
			const what = `${n} realisations, round ${round}, time ${j}`;
			const one = atTime(inputs, values, T, n, j, null, mask).spearman;
			for (let k = 0; k < K; k++) {
				equal(one[k], want[k], `${what}, at one time`);
				equal(curves[k][j], want[k], `${what}, over time`);
				equal(spearman(inputs[k], y.map((v, i) => (keep[i] ? v : NaN))), want[k], `${what}, of the two alone`);
			}
			const rows = ranked(inputs, values, T, n, j, { mask });
			for (const { k, spearman: r } of rows) equal(r, want[k], `${what}, in the list`);
			assert(rows.every((r, i) => !i || Math.abs(r.spearman) <= Math.abs(rows[i - 1].spearman)), `${what}: ${json(rows)} is not from the largest down`);
		}
	}
});

// --- the categories of realisations -------------------------------------------------------

test('a category that reads the value at a time reads it at that time, whatever the output times are', () => {
	const category = { label: 'High', output: 'A', stat: 'at', time: 5, op: '>', value: 0.4 };
	const decays = (simulation, categories) => {
		const m = model({ k: unif(0.05, 0.4) }, { end_time: 10, categories, ...simulation });
		m.transfers = [{ name: 'Out', from: 'A', to: null, rate: 'k' }];
		return m;
	};
	/** How many of 60 it takes in, and how many there are by the decay itself. */
	const counted = (m) => {
		const result = runProbabilistic(new Project(structuredClone(m)), { iterations: 60, seed: 4 });
		return cat.classify(cat.categoriesOf(m), result).counts[0];
	};
	const design = designOf(decays({}, []), { iterations: 60, seed: 4 });
	const those = (t) => column(design, 'k').filter((k) => Math.exp(-k * t) > 0.4).length;
	assert(those(5) > 10 && those(5) < 50 && those(10) !== those(5) && those(0.5) !== those(5), `${those(5)}, ${those(10)} and ${those(0.5)} would tell no time from another`);
	const grids = { 'eleven times': { output_points: 11 }, 'a hundred and one': { output_points: 101 }, three: { output_points: 3 }, 'the end alone further out': { output_points: 5, end_time: 20 } };
	for (const [what, grid] of Object.entries(grids)) same(counted(decays(grid, [category])), those(5), `with ${what}, those over 0.4 at 5 years`);
	// With no output time there it is read at the nearest.
	same(counted(decays({ output_points: 6 }, [{ ...category, time: 5.2 }])), those(6), 'read at 5.2 of 0, 2, 4, 6, 8 and 10');
	same([cat.placeOf(category, [0, 4, 7]), cat.placeOf(category, [0, 1, 4, 5.5])], [1, 3], 'the nearest of others');

	same(cat.describeCategory(cat.categoriesOf(decays({}, [category]))[0], 'year'), 'A: value at 5 year > 0.4', 'in one line');
	assert(cat.sortsBy(category) !== cat.sortsBy({ ...category, time: 6 }), 'another time is taken for the same sorting');
});

test('an older category, with the number of an output time, is given that time as the model is opened', () => {
	const older = (at) => ({ label: 'Old', output: 'A', stat: 'at', at, op: '>', value: 0.4 });
	const raw = { simulation: { categories: [older(5), { ...older(5), stat: 'max' }, older(40), { ...older(1), at: undefined, time: 7 }] } };
	let asked = 0;
	const grid = () => { asked++; return [0, 1, 2, 3, 4, 5, 6]; };
	cat.sayTimes(raw, grid);
	same(raw.simulation.categories.map((c) => [c.at, c.time]), [[undefined, 5], [5, undefined], [undefined, 6], [undefined, 7]], 'their numbers and times');
	cat.sayTimes(raw, grid);
	cat.sayTimes({}, grid);
	same(asked, 1, 'how often the output times are worked out');
	// A model whose output times cannot be read keeps what it has, and says it as that number.
	const kept = { simulation: { categories: [older(5)] } };
	cat.sayTimes(kept, () => { throw new Error('no times'); });
	same(kept.simulation.categories, [older(5)], 'with no output times');
	same(cat.describeCategory(cat.categoriesOf(kept)[0], 'year'), 'A: value at time #6 > 0.4', 'in one line');
});

test('the count beside a category is of what it sorts by, and is left empty until it is known', () => {
	const random = chance(31);
	const pick = (list) => list[Math.floor(random() * list.length)];
	const [n, t] = [50, [0, 1, 2, 3]];
	const run = { outputs: [{ label: 'A' }, { label: 'k' }], values: [Float64Array.from({ length: n * 4 }, random), Float64Array.from({ length: n }, random)], flat: [false, true], t, iterations: n };
	const tenth = () => Math.round(random() * 10) / 10;
	const anew = () => ({
		label: pick(['High', 'Low', 'Mid']), output: pick(['A', 'A', 'k', 'gone']), stat: pick(cat.STATS), time: pick(t),
		op: pick(cat.OPS), value: tenth(), value2: tenth(), include: random() < 0.7,
	});
	const read = (all) => cat.categoriesOf({ simulation: { categories: all } });
	let known = 0;
	for (let round = 0; round < 300; round++) {
		const before = read(Array.from({ length: 1 + Math.floor(random() * 4) }, anew));
		const screen = { counts: cat.classify(before, run).counts, of: before.map(cat.sortsBy) };
		const all = structuredClone(before);
		const at = Math.floor(random() * all.length);
		const change = round % 6;
		if (change === 0) all.forEach((c) => { c.label += '!'; c.include = !c.include; });
		else if (change === 1) all.splice(at, 1);
		else if (change === 2) all.splice(at, 0, ...read([anew()]));
		else if (change === 3) all.reverse();
		else { const [key, of] = [pick(['output', 'stat', 'time', 'op', 'value', 'value2']), read([anew()])[0]]; all[at][key] = of[key]; }
		const said = cat.countsNow(all, screen);
		const { counts } = cat.classify(all, run);
		same(said.length, counts.length, 'a count for each category and one for the rest');
		said.forEach((v, i) => assert(v === null || v === counts[i], `${json(before)} made ${json(all)}: ${v} beside number ${i + 1}, which takes ${counts[i]}`));
		if (change === 0) same(said, counts, 'called something else, and shown or not');
		if (change > 3) same(said.slice(0, at), counts.slice(0, at), 'those above the one that is changed');
		known += said.filter((v) => v !== null).length;
	}
	assert(known > 300, `only ${known} counts were known`);
	const two = read([anew(), anew()]);
	same([cat.countsNow(two, null), cat.countsNow(two, { counts: [1, 2] })], [[null, null, null], [null, null, null]], 'before any sorting, and by one of fewer categories');
});

// --- which inputs, and which runs of them ---------------------------------------------------

test('inputs that are renamed go on being those a sample varies, moves together and is swept over', () => {
	const at = [{ index: { Nuclides: 'I-129' }, value: 1, pdf: unif(0, 1) }, { index: { Nuclides: 'Cs-137' }, value: 1, pdf: unif(0, 1) }];
	const m = ed.migrateKeys({
		name: 'Renamed', nuclides: ['I-129', 'Cs-137'], index_lists: [{ name: 'Nuclides', for_nuclides: true, indices: ['I-129', 'Cs-137'] }],
		simulation: {
			start_time: 0, end_time: 1, output_points: 2, partial: ['Kd[I-129]', 'flow'], correlations: [{ a: 'Kd[I-129]', b: 'flow', r: 0.9 }],
			sweep: { axes: [{ of: 'every Kd', from: 0.5, to: 2, points: 3 }, { of: 'flow', from: 1, to: 9, points: 5 }] },
		},
		parameters: [{ name: 'Kd', value: 1, index_lists: ['Nuclides'], entries: at }, ...['flow', 'depth'].map((name) => ({ name, value: 1, pdf: unif(0, 1), index_lists: [] }))],
		compartments: [{ name: 'A', initial: '1', index_lists: [] }], expressions: [],
	});
	ed.materialiseShorthand(m);
	// What the sweep's window was left on is remembered beside the model, by the names there were.
	const last = { keys: ['every Kd', 'flow'], rows: [{}, {}] };
	const holds = (inputs, axes, what) => {
		const design = designOf(m, { iterations: 200, varied: m.simulation.partial });
		same(design.names.filter((_, k) => design.varies(design.plan[k])).sort(), inputs, `${what}: the inputs varied`);
		same([design.stats.correlated, design.stats.correlationProblems], [2, []], `${what}: those that move together`);
		near(spearman(...inputs.map((name) => column(design, name))), 0.9, 0.03, `${what}: their rank correlation`);
		const swept = sweep.setupFrom(sweep.sweepInputs(variablesOf(new Project(structuredClone(m)))), { last: structuredClone(last), record: m.simulation.sweep });
		same(swept.keys, axes, `${what}: what the sweep is over`);
	};
	holds(['Kd[I-129]', 'flow'], ['every Kd', 'flow'], 'as they are');
	ed.renameBlock(m, 'Kd', 'sorption');
	holds(['flow', 'sorption[I-129]'], ['every sorption', 'flow'], 'a parameter renamed');
	ed.renameIndex(m, 'Nuclides', 'I-129', 'I-131');
	ed.renameBlock(m, 'flow', 'Q');
	holds(['Q', 'sorption[I-131]'], ['every sorption', 'Q'], 'an index and the other parameter');
	ed.moveIntoNewSystem(m, ['sorption', 'Q'], 'Rock');
	holds(['Rock.Q', 'Rock.sorption[I-131]'], ['every Rock.sorption', 'Rock.Q'], 'both moved');
});

/** What a page's worker answers, from one of its own that is stopped afterwards. */
async function withWorker(use) {
	const worker = new Worker(`
		const { parentPort, workerData } = require('node:worker_threads');
		const early = [];
		globalThis.self = { postMessage: (m) => parentPort.postMessage(m) };
		parentPort.on('message', (data) => { if (self.onmessage) self.onmessage({ data }); else early.push(data); });
		import(workerData).then(() => { for (const data of early) self.onmessage({ data }); });
	`, { eval: true, workerData: new URL('../src/worker/sim-worker.js', import.meta.url).href });
	let asked = 0;
	const ask = (type, msg) => new Promise((resolve, reject) => {
		const id = ++asked;
		const heard = (m) => {
			if (m.id !== id || !['done', 'tornado', 'error'].includes(m.type)) return;
			worker.off('message', heard);
			if (m.type === 'error') reject(new Error(m.message)); else resolve(m);
		};
		worker.on('message', heard);
		worker.once('error', reject);
		worker.postMessage({ type, id, ...msg });
	});
	try { return await use(ask); } finally { await worker.terminate(); }
}

test('a row of a tornado is run again with its own input at the end that is asked for, wherever the row stands', async () => {
	// In the plan by their names' order and in the table by how far Y goes, which is the other way round but for the list.
	const project = model({ a: unif(0, 2), b: unif(0, 20), c: list(MIXED.map((v) => v / 10)), d: unif(0, 2000) });
	const tornado = { low: 0.05, high: 0.95 };
	const design = designOf(project, { tornado });
	/** The runs of the plan with an input at the lower and the upper of its two ends, all others at the model's own. */
	const runsOf = (name) => ['low', 'high'].map((_, n) => {
		const moved = column(design, name).flatMap((v, i) => (v === 50 ? [] : [[v, i]])).sort(([v], [w]) => v - w);
		assert(moved.length === 2, `${name} is moved in ${moved.length} runs`);
		return moved[n][1];
	});
	await withWorker(async (ask) => {
		const { table, points, outputs, t } = await ask('tornado', { project, tornado, stat: 'final', wantLabel: 'Y' });
		same(table.rows.map((r) => r.name), ['d', 'b', 'c', 'a'], 'the rows, from the widest swing down');
		for (const r of table.rows) same([r.points?.low, r.points?.high], runsOf(r.name), `the two runs of ${r.name}`);

		inWindows((windows) => {
			const asked = [];
			openTornadoResult({ outputs, t, table, points, swing: tornado, onAsk() {}, onReplay: (...of) => { asked.push(of); return false; } });
			const [low, high] = windows[0].all('sweep-pick')[0]?.all('ghost') ?? [];
			table.rows.forEach((r, i) => {
				const row = windows[0].all('tor-row')[i];
				row.fire('click');
				row.fire('dblclick');
				low?.fire('click');
				high?.fire('click');
				const [first, last] = runsOf(r.name);
				same(asked.splice(0).map(([point]) => point), [last, first, last], `${r.name} pressed twice, and its two buttons`);
			});
		});

		const { points: of } = table.rows[1];
		const again = await ask('replay', { project, tornado, index: of.high, iterations: points, seed: 0, of: 'b at its 95th percentile' });
		same(again.replayed.values.map((v) => [v.name, Number(v.value.toPrecision(12)), v.held]), [['a', 50, true], ['b', 19, false], ['c', 50, true], ['d', 50, true]], 'what it is run again with');
		same([again.replayed.of, again.replayed.index], ['b at its 95th percentile', of.high], 'what it is said to be');
	});
});

// --- a value that is no number, before a run is made ------------------------------------------

test('of a value that is no number it is said whether the run reads it or results alone, and whether the run stops at once', () => {
	const random = chance(41);
	const pick = (items) => items[Math.floor(random() * items.length)];
	const wrong = ['1/zero', 'zero/zero', 'ln(zero - 1)', 'sqrt(-1 - zero)'];
	// What reads another without always being no number for it, and what is one wherever that is.
	const reads = [(e) => `min(${e}, 0.1)`, (e) => `if(${e} > 5, 0.1, 0.2)`, (e) => `if(time > 50, ${e}, 0.1)`, (e) => `0.1 + 1/${e}`, (e) => `0.1 + ${e}*k`];
	const count = { read: 0, unread: 0, stops: 0, goes: 0 };
	for (let round = 0; round < 80; round++) {
		const texts = {};
		for (let i = 1; i <= 6; i++) texts[`E${i}`] = random() < 0.35 ? pick(wrong) : i > 1 && random() < 0.8 ? pick(reads)(`E${1 + Math.floor(random() * (i - 1))}`) : '0.1*k';
		const rates = [`E${4 + Math.floor(random() * 3)}`, pick(['k', `min(E${1 + Math.floor(random() * 6)}, 0.2)`])];
		const m = ed.migrateKeys({
			name: 'No numbers', simulation: { start_time: 0, end_time: 100, output_points: 3, spacing: 'linear', solver: 'ndf', rtol: 1e-4, abstol: 1e-6, time_unit: 'year' },
			parameters: [{ name: 'k', value: 0.1 }, { name: 'zero', value: 0 }], compartments: [{ name: 'A', initial: '1' }, { name: 'B', initial: '1' }],
			expressions: Object.entries(texts).map(([name, equation]) => ({ name, equation })),
			transfers: rates.map((rate, i) => ({ name: `T${i}`, from: 'AB'[i], to: 'BA'[i], rate })),
		});
		ed.materialiseShorthand(m);
		// What the flows read, one text after another.
		const read = new Set(rates.join().match(/E\d/g));
		for (const name of read) for (const other of texts[name].match(/E\d/g) ?? []) read.add(other);
		const said = valuesAtStart(new Project(structuredClone(m))).warnings;
		const what = `${json(texts)}, flows ${rates.join(' and ')}`;
		const none = Object.keys(texts).filter((name) => wrong.includes(texts[name]));
		same(said.map((w) => w.block).filter((name) => none.includes(name)).sort(), none, `${what}: what is told of`);
		for (const w of said) {
			assert(/The run reads it/.test(w.message) === read.has(w.block) && /Only results read it/.test(w.message) !== read.has(w.block), `${what}: ${w.block} ${w.message}`);
			count[read.has(w.block) ? 'read' : 'unread'] += 1;
		}
		let stopped = null;
		try { run(new Project(structuredClone(m))); } catch (e) { stopped = e.t ?? e; }
		same(said.some((w) => w.stops), stopped === 0, `${what}: a run stops at ${stopped}, and is said to stop at once`);
		count[stopped === 0 ? 'stops' : 'goes'] += 1;
	}
	assert(Object.values(count).every((n) => n >= 15), `the models are of one kind: ${json(count)}`);
});

// --- a distribution in the report ----------------------------------------------------------------

test('the report says of a distribution what its draws are: the shares below two points, and the two ends it is cut at', () => {
	const inputs = {
		shares: { kind: 'logn5', params: { p1: 0.05, x1: 0.1, p2: 0.95, x2: 10 } }, percent: { kind: 'logn5', params: { p1: 5, x1: 0.1, p2: 95, x2: 10 } },
		small: { kind: 'logn5', params: { p1: 0.5, x1: 2, p2: 99.5, x2: 7 } },
		one: { kind: 'logn5', params: { p1: 1, x1: 3, p2: 30, x2: 7 } },
		texts: { kind: 'logn5', params: { p1: '10', x1: '2', p2: '90', x2: '7' } },
		cut: { kind: 'norm', params: { mean: 10, sd: 5 }, trmin: 4, trmax: 20 }, crossed: { kind: 'norm', params: { mean: 10, sd: 5 }, trmin: 20, trmax: 4 },
		below: { kind: 'unif', params: { min: 1, max: 9 }, trmin: 3 }, above: { kind: 'logu', params: { min: 1, max: 9 }, trmax: '3' },
	};
	const m = model(inputs);
	const design = designOf(m, { iterations: 4000, seed: 2 });
	const cells = reportOf(m).body.filter((n) => n.k === 'table').flatMap((n) => n.rows.map((row) => row.map((c) => plainly(c))));
	for (const name of Object.keys(inputs)) {
		const says = cells.find(([first]) => first === name)?.find((c) => /^(Log-normal|Normal|Uniform|Log-uniform), /.test(c));
		assert(says, `nothing is said of the distribution of ${name}`);
		const drawn = column(design, name);
		const points = [...says.matchAll(/([\d.]+)\s%(?: of it)? below ([\d.]+)/g)];
		for (const [, percent, x] of points) near(Number(percent), 100 * drawn.filter((v) => v < Number(x)).length / drawn.length, 0.06, `${name}, "${says}": below ${x}`);
		const ends = ['below', 'above'].map((side) => new RegExp(`cut off.* ?${side} ([\\d.]+)`).exec(says)?.[1]);
		if ('p1' in inputs[name].params) same(points.length, 2, `${name}, "${says}": the shares it tells`);
		else assert(ends.some(Boolean), `${name}, "${says}": no end is told`);
		const [least, most] = [Math.min(...drawn), Math.max(...drawn)];
		if (ends[0]) assert(least >= Number(ends[0]) && least < Number(ends[0]) + 0.05, `${name}, "${says}": the least of the draws is ${least}`);
		if (ends[1]) assert(most <= Number(ends[1]) && most > Number(ends[1]) - 0.05, `${name}, "${says}": the largest is ${most}`);
	}
});
