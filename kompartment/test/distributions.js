/**
 * What a distribution means to a run, where a file can say it in more than one
 * way or say what is none: shares in percent, a truncation with its ends the
 * wrong way round, a kind there is not, one written as text, one not filled in
 * (../src/domain/pdf.js, ../src/domain/sample.js, and `distributionFaults` in
 * ../src/domain/edit.js).
 *
 *   node test/run.js "^distributions"
 *
 * The densities, the quantiles and the kinds themselves are in run.js. The
 * window a probabilistic run is started from is in
 * resources/tests/site/test-chrome-kompartment-faults.py.
 */

import { readdirSync, readFileSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import * as P from '../src/domain/pdf.js';
import * as S from '../src/domain/sample.js';
import { importModelXML } from '../src/io/eco.js';
import { exportModelXML } from '../src/io/ecoexport.js';
import { shapeProblems } from '../src/domain/modelshape.js';
import { Project } from '../src/domain/project.js';
import { runProbabilistic, samplingPlan } from '../src/sim/probabilistic.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`distributions: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const same = (a, b, msg) => assert(json(a) === json(b), `${msg ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol * Math.max(Math.abs(b), Number.MIN_VALUE), `${msg ?? 'not near'}: ${a} where ${b} was expected`);

const spec = (kind, params, over = {}) => ({ kind, params, values: null, trmin: null, trmax: null, pmin: null, pmax: null, group: null, inorder: true, pos: 0, ...over });
const five = (p1, x1, p2, x2, over) => spec('logn5', { p1, x1, p2, x2 }, over);
const US = [0.001, 0.05, 0.25, 0.5, 0.6, 0.75, 0.95, 0.999];
const draws = (s) => US.map((u) => S.valueAtProbability(s, u));

/** A model with one decaying compartment and these parameters. */
const model = (parameters, over = {}) => ({
	name: 'M',
	simulation: { start_time: 0, end_time: 10, output_points: 5, spacing: 'linear' },
	index_lists: [],
	compartments: [{ name: 'A', index_lists: [], initial: '1' }],
	transfers: [{ name: 'T', index_lists: [], from: 'A', to: null, rate: 'k' }],
	parameters: parameters.map((p) => ({ index_lists: [], value: 1, ...p })),
	expressions: [],
	...over,
});

/** A project file with one parameter, its distribution written so. */
const projectFile = (fn, text) => `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="t"/>
	<block-model>
		<component name="k" type="parameter"><id>k</id>
			<entry type="parameter"><value><![CDATA[1.0]]></value>
				<pdf function="${fn}"><pdf-value><![CDATA[${text}]]></pdf-value></pdf>
			</entry>
		</component>
	</block-model>
	<simulation-settings><start-time>0</start-time><end-time>1</end-time></simulation-settings>
</data-model>`;
const readIn = (fn, text) => importModelXML(projectFile(fn, text)).project.parameters[0].pdf;
const writtenOut = (pdf) => /<pdf [^>]*>\s*<pdf-value><!\[CDATA\[(.*?)\]\]>/.exec(exportModelXML(model([{ name: 'k', pdf }])).xml)?.[1];

test('the two shares of a log-normal are percent in a project file, and probabilities in the model', () => {
	// 5% below 0.1 and 95% below 10, so half below 1: what the program that
	// writes these files draws from this text.
	const got = readIn('logn5', 'logn(p1=5,x1=0.1,p2=95,x2=10)');
	same(got.params, { p1: 0.05, x1: 0.1, p2: 0.95, x2: 10 }, 'as it is read');
	near(S.valueAtProbability(got, 0.5), 1, 1e-9, 'the median');
	near(S.valueAtProbability(got, 0.05), 0.1, 1e-8, 'the lower point');
	near(S.valueAtProbability(got, 0.95), 10, 1e-8, 'the upper point');
	// A share under one per cent is percent like any other, and one of a half
	// is not half of everything.
	same(readIn('logn5', 'logn(p1=0.5,x1=0.1,p2=0.9,x2=10)').params, { p1: 0.005, x1: 0.1, p2: 0.009, x2: 10 }, 'small ones');
	same(readIn('logn5', 'logn5(5,0.1,95,10)').params, { p1: 0.05, x1: 0.1, p2: 0.95, x2: 10 }, 'with its numbers in order, as an older file has them');
	// Chosen and not filled in: nothing to turn round.
	same(readIn('logn5', 'logn(p1,x1,p2,x2)').params, { p1: null, x1: null, p2: null, x2: null }, 'not filled in');
	// No other kind has shares.
	same(readIn('Logn4', 'logn(gm=5,gsd=95)').params, { gm: 5, gsd: 95 }, 'another kind');

	// And out again in percent, to the digits that are there.
	assert(writtenOut(got) === 'logn(p1=5.0,x1=0.1,p2=95.0,x2=10.0)', writtenOut(got));
	assert(writtenOut(five(0.07, 1, 0.29, 2)) === 'logn(p1=7.0,x1=1.0,p2=29.0,x2=2.0)', writtenOut(five(0.07, 1, 0.29, 2)));
	assert(writtenOut(five(5, 0.1, 95, 10)) === 'logn(p1=5.0,x1=0.1,p2=95.0,x2=10.0)', `a model that has percent: ${writtenOut(five(5, 0.1, 95, 10))}`);
	for (const [a, b] of [[0.001, 0.999], [0.005, 0.009], [0.123, 0.4567]]) {
		same(readIn('logn5', writtenOut(five(a, 1, b, 2))).params, { p1: a, x1: 1, p2: b, x2: 2 }, 'out and in');
	}
});

test('a truncation goes out to a project file as the range a run draws from', () => {
	const cut = (over) => spec('Logn4', { gm: 390, gsd: 7 }, over);
	for (const over of [{ pmin: 0.9, pmax: 0.2 }, { trmin: 100, trmax: 1, pmin: 0.05, pmax: 0.01 }, { trmin: 2, pmax: 0.3 }, { trmin: 10, pmin: 0.05, pmax: 0.01 },
		{ trmin: 900, trmax: 20, pmin: 0.6, pmax: 0.1 }, { trmin: 100, trmax: 1 }]) {
		const back = draws(readIn('Logn4', writtenOut(cut(over))));
		draws(cut(over)).forEach((v, i) => near(back[i], v, 1e-6, `${json(over)} at ${US[i]}`));
	}
	// Cut by values, they stand as they stood.
	assert(writtenOut(cut({ trmin: 7.1, trmax: 0.0096 })) === 'logn(gm=390.0,gsd=7.0,trmin=7.1,trmax=0.0096)', writtenOut(cut({ trmin: 7.1, trmax: 0.0096 })));
	// Two cuts that do not meet are none here, and their two numbers would be a
	// range there: neither is written, and the report says so.
	const apart = cut({ trmin: 500, trmax: 900, pmin: 0, pmax: 0.1 });
	assert(writtenOut(apart) === 'logn(gm=390.0,gsd=7.0)', writtenOut(apart));
	const said = json(exportModelXML(model([{ name: 'k', pdf: apart }])).report);
	assert(/its truncation leaves nothing of the curve, and a run then draws from the whole of it, so none is written/.test(said), said);
	// One the model has as text goes out as the distribution it is.
	assert(writtenOut('unif(min=1,max=3)') === 'unif(min=1.0,max=3.0)', writtenOut('unif(min=1,max=3)'));
	// A number that is none is one that is not filled in, as such a file has it.
	assert(writtenOut(spec('unif', { min: 1, max: '1,5' }, { trmin: 'x' })) === 'unif(min=1.0,max)', writtenOut(spec('unif', { min: 1, max: '1,5' }, { trmin: 'x' })));
});

test('a share of 1 or more can be no probability, so it is percent wherever it stands', () => {
	const shares = five(0.05, 0.1, 0.95, 10);
	const percent = five(5, 0.1, 95, 10);
	same(draws(percent), draws(shares), 'the draws');
	for (const x of [0.01, 0.1, 1, 7]) {
		near(P.densityAt(percent, x), P.densityAt(shares, x), 0, 'the density');
		near(P.cumulativeAt(percent, x), P.cumulativeAt(shares, x), 0, 'what is below');
	}
	same(P.supportOf(percent), P.supportOf(shares), 'what is drawn of it');
	// One of them is enough: with 95 the other is half a per cent, not a half.
	near(S.valueAtProbability(five(0.5, 0.1, 95, 10), 0.005), 0.1, 1e-8, 'half a per cent');
	near(S.valueAtProbability(five(1, 0.1, 50, 10), 0.01), 0.1, 1e-8, 'one per cent');
	const said = (s) => P.pdfProblems(s).join(' ');
	assert(!said(shares) && !said(percent), `${said(shares)} ${said(percent)}`);
	for (const s of [five(0, 1, 0.9, 9), five(-5, 1, 95, 9), five(5, 1, 100, 9), five(5, 1, 120, 9)]) {
		assert(/between 0 and 1, or between 0 and 100 in percent/.test(said(s)), `${json(s.params)}: ${said(s)}`);
	}
	assert(/have to be different/.test(said(five(5, 1, 5, 9))), said(five(5, 1, 5, 9)));
});

test('the two ends of a truncation are a range, whichever of them is the larger', () => {
	const cut = (over) => spec('Logn4', { gm: 390, gsd: 7 }, over);
	for (const [back, right] of [
		[{ trmin: 100, trmax: 1 }, { trmin: 1, trmax: 100 }],
		[{ pmin: 0.9, pmax: 0.2 }, { pmin: 0.2, pmax: 0.9 }],
		[{ trmin: 100, trmax: 1, pmin: 0.05, pmax: 0.01 }, { trmin: 1, trmax: 100, pmin: 0.01, pmax: 0.05 }],
	]) {
		same(draws(cut(back)), draws(cut(right)), json(back));
		same(P.probabilityCuts(cut(back)), P.probabilityCuts(cut(right)), 'where it is read');
		same(P.supportOf(cut(back)), P.supportOf(cut(right)), 'what is drawn of it');
		same(P.valueCuts(cut(back)), P.valueCuts(cut(right)), 'the values it cuts at');
		assert(P.pdfProblems(cut(back)).some((m) => /wrong way round. It is read as the range between the two/.test(m)), P.pdfProblems(cut(back)).join());
		assert(!P.pdfProblems(cut(right)).length, P.pdfProblems(cut(right)).join());
	}
	// The program that writes these files, asked for 400,000 draws of
	// logn(gm=390,gsd=7,trmin=100,trmax=1): its 0.1, 5, 25, 50, 60, 75, 95 and 99.9%.
	const theirs = [1.1271542962850436, 5.166639527828221, 19.349504141394426, 40.26310160977779, 50.06294284450273, 66.60946037526587, 92.66606706611573, 99.84954631284923];
	draws(cut({ trmin: 100, trmax: 1 })).forEach((v, i) => near(v, theirs[i], 3e-3, `at ${US[i]}`));
	// Nothing outside it, and nothing of the density.
	const s = cut({ trmin: 100, trmax: 1 });
	for (const u of [0, 1e-12, 1 - 1e-12, 1]) assert(S.valueAtProbability(s, u) >= 1 && S.valueAtProbability(s, u) <= 100, `at ${u}`);
	assert(P.densityAt(s, 0.99) === 0 && P.densityAt(s, 101) === 0 && P.densityAt(s, 50) > P.densityAt(cut({}), 50), 'the density');
	// One end alone is an end.
	near(S.valueAtProbability(cut({ trmin: 1000 }), 0), 1000, 1e-8, 'a lower end alone');
	near(S.valueAtProbability(cut({ trmax: 3 }), 1), 3, 1e-8, 'an upper end alone');
});

test('a truncation that leaves nothing of the curve is none, and is said', () => {
	const uncut = spec('unif', { min: 1, max: 4 });
	for (const over of [{ trmin: 10, trmax: 20 }, { trmin: 2, trmax: 2 }, { pmin: 0.5, pmax: 0.5 }, { trmin: -3, trmax: 0 }]) {
		const s = { ...uncut, ...over };
		same(draws(s), draws(uncut), json(over));
		same(P.supportOf(s), [1, 4], 'what is drawn of it');
		assert(P.probabilityCuts(s).empty && !P.probabilityCuts(s).cut, 'where it is read');
		assert(/leaves nothing of the curve, so a run draws from the whole of it/.test(P.nothingLeft(s)), P.nothingLeft(s));
	}
	const apart = { ...uncut, trmin: 1, trmax: 2, pmin: 0.6, pmax: 0.9 };
	assert(/do not overlap: nothing is left between them/.test(P.nothingLeft(apart)) && P.pdfProblems(apart).includes(P.nothingLeft(apart)), P.nothingLeft(apart));
	assert(!P.probabilityCuts(uncut).empty && P.nothingLeft(uncut) === null, 'a curve that is not cut');
	assert(P.nothingLeft({ ...uncut, trmin: 2, trmax: 3 }) === null, 'one that leaves something');
	// From a number to the same number is that number, cut there or not.
	const flat = spec('unif', { min: 2, max: 2 }, { trmin: 2, trmax: 2 });
	assert(S.valueAtProbability(flat, 0.3) === 2 && P.nothingLeft(flat) === null && S.undrawable(flat) === null, 'a range of no width');
});

test('why nothing can be drawn from a distribution is said, and that it is not filled in is told apart', () => {
	const why = (raw) => S.undrawable(raw)?.why ?? null;
	for (const ok of [null, undefined, '', 'unif(min=1,max=3)', spec('norm', { mean: 0, sd: 1 }), five(5, 1, 95, 9),
		spec('pg', {}, { values: [1, null, 3] }), spec('pg', {}, { values: { h5: '/a' } }), spec('triang', { min: 1, max: 2, mode: 9 })]) {
		assert(S.undrawable(ok) === null, `${json(ok)}: ${why(ok)}`);
	}
	assert(why('uniform(1 to 3)') === "'uniform(1 to 3)' is not a distribution", why('uniform(1 to 3)'));
	for (const junk of [5, true, [1, 2]]) assert(why(junk) === 'what is written there is not a distribution', `${json(junk)}: ${why(junk)}`);
	for (const kind of ['weibull', 'constructor', '__proto__']) assert(why({ kind, params: {} }) === `'${kind}' is not a kind of distribution`, why({ kind, params: {} }));
	assert(why({ params: { min: 1 } }) === 'it does not say which kind it is', why({ params: {} }));
	same(S.undrawable(spec('norm', { mean: 1 })), { open: true, why: 'it is not filled in' });
	same(S.undrawable('logn(gm,gsd)'), { open: true, why: 'it is not filled in' });
	same(S.undrawable(spec('pg', {}, { values: [] })), { open: true, why: 'it is not filled in' });
	for (const [s, re] of [
		[spec('Logn4', { gm: -1, gsd: 2 }), /^Geometric mean has to be more than zero\.$/],
		[spec('logu', { min: 0, max: 2 }), /^Minimum has to be more than zero\.$/],
		[five(0, 1, 0.9, 9), /between 0 and 1/],
		[five(5, 9, 95, 1), /^These numbers do not describe a distribution that can be drawn\.$/],
	]) {
		assert(re.test(why(s)) && S.undrawable(s).open === false, `${json(s.params)}: ${why(s)}`);
		assert(!Number.isFinite(S.valueAtProbability(s, 0.5)), 'and a number comes out');
	}
	// Described as what they are where a row shows them, and not by an empty button.
	assert(P.describePDF({ kind: 'weibull', params: {} }) === "Unknown kind 'weibull'" && P.describePDF({ params: {} }) === 'No kind given'
		&& P.describePDF('uniform(1 to 3)') === 'Cannot be read' && P.describePDF(null) === '' && P.describePDF('unif(min=1,max=3)') === 'Uniform: min 1, max 3', 'described');
});

const LISTS = [{ name: 'L', indices: ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name, enabled: name !== 'e' })) }];
const at = (L, pdf) => ({ index: { L }, value: 1, pdf });
const BAD = { kind: 'weibull', params: { k: 2 } };

test('what a probabilistic run leaves at its value is on the list of problems, with the indices it holds for', () => {
	const of = (parameters, over) => ed.distributionWarnings(model(parameters, { index_lists: LISTS, ...over })).map((w) => `${w.name} ${w.field}: ${w.message}`);
	const KEEPS = "a probabilistic run keeps the model's value, because 'weibull' is not a kind of distribution.";
	same(of([{ name: 'k', pdf: BAD, system: 'S' }]), [`S.k distribution: Is not sampled: ${KEEPS}`], 'one with no list');
	same(of([{ name: 'k', pdf: 'about 3' }]), ["k distribution: Is not sampled: a probabilistic run keeps the model's value, because 'about 3' is not a distribution."]);
	same(of([{ name: 'k', pdf: spec('Logn4', { gm: -1, gsd: 2 }) }]), ["k distribution: Is not sampled: a probabilistic run keeps the model's value, because geometric mean has to be more than zero."]);
	const q = (over) => ({ name: 'q', index_lists: ['L'], ...over });
	const GOOD = spec('unif', { min: 1, max: 2 });
	same(of([q({ pdf: BAD })]), [`q distribution: Is not sampled: ${KEEPS}`], 'all of its indices');
	same(of([q({ pdf: BAD, entries: [at('a', GOOD)] })]), [`q distribution: Is not sampled for b, c, d: ${KEEPS}`], 'the rest of them');
	same(of([q({ pdf: GOOD, entries: [at('b', BAD)] })]), [`q distribution: Is not sampled for b: ${KEEPS}`], 'one of them');
	// Not at an index that is off, nor a default that every index has its own in place of.
	same(of([q({ pdf: GOOD, entries: [at('e', BAD)] })]), [], 'an index that is off');
	same(of([q({ pdf: BAD, entries: ['a', 'b', 'c', 'd'].map((i) => at(i, GOOD)) })]), [], 'a default nothing reads');
	const six = [{ name: 'L', indices: 'abcdef'.split('').map((name) => ({ name })) }];
	same(of([q({ pdf: BAD, entries: [at('a', GOOD)] })], { index_lists: six }), [`q distribution: Is not sampled for b, c, d and 2 more: ${KEEPS}`], 'more than three');
	// Two reasons in one block are two rows.
	assert(of([q({ pdf: GOOD, entries: [at('a', BAD), at('b', 'x')] })]).length === 2, 'two reasons');
	// Drawn, and not as it is written.
	same(of([{ name: 'k', pdf: spec('unif', { min: 1, max: 2 }, { trmin: 5, trmax: 9 }) }]), ['k distribution: The truncation leaves nothing of the curve, so a run draws from the whole of it.']);
	same(of([q({ pdf: GOOD, entries: [at('b', spec('triang', { min: 1, max: 2, mode: 9 }))] })]),
		['q distribution: For b: The most likely value is above the maximum. A probabilistic run then draws values outside the range.']);
	const out = draws(spec('triang', { min: 1, max: 2, mode: 9 }));
	assert(Math.max(...out) > 2, `and it does: ${out}`);
	// Neither one that is only not filled in, nor a truncation the wrong way round.
	same(of([{ name: 'k', pdf: spec('norm', { mean: null, sd: null }) }, { name: 'r', pdf: spec('unif', { min: 1, max: 5 }, { trmin: 4, trmax: 2 }) }]), [], 'nobody’s mistake');
	// A table's points, by where they are; and not of a table that is read whole.
	const table = (over) => of([], { lookups: [{ name: 'T', index_lists: [], points: [[0, 1], [10, 2, BAD], [20, 3, GOOD]], ...over }] });
	same(table(), [`T distribution: Is not sampled for the point at 10: ${KEEPS}`], 'a point');
	same(table({ index_lists: ['L'], entries: ['a', 'b', 'c'].map((L) => ({ index: { L }, points: [[0, 1]] })) }), [`T distribution: Is not sampled for the point at 10 of d: ${KEEPS}`], 'a point of one index');
	same(table({ realisations: { values: [[1, 2, 3]] } }), [], 'one read whole');
	// With the others on the strip, and not for a block that is out of the run.
	const strip = (enabled) => ed.modelWarnings(model([{ name: 'k', pdf: BAD, enabled }]), { unitProblems: [] }).filter((w) => w.field === 'distribution').length;
	assert(strip(true) === 1 && strip(false) === 0, 'on the strip, and not where it is switched off');
});

test('the inputs that keep their value are counted for the window, the ones not filled in among them', () => {
	const open = spec('norm', { mean: 1, sd: null });
	const got = ed.distributionFaults(model([
		{ name: 'k', pdf: open }, { name: 'q', index_lists: ['L'], pdf: open, entries: [at('b', BAD)] }, { name: 'r', pdf: spec('unif', { min: 1, max: 2 }) },
	], { index_lists: LISTS })).map((f) => [f.name, f.open, f.held, f.at.join()]);
	same(got, [['k', true, true, ''], ['q', true, true, 'a,c,d'], ['q', false, true, 'b']]);
	// None of the examples has one: read as the page reads them.
	for (const file of readdirSync(new URL('../examples', import.meta.url)).filter((f) => f.endsWith('.json'))) {
		const raw = ed.migrateKeys(JSON.parse(readFileSync(new URL(`../examples/${file}`, import.meta.url), 'utf8')));
		if (!raw.compartments) continue;
		ed.materialiseShorthand(raw);
		same(ed.distributionFaults(raw), [], file);
	}
});

test('a distribution written as text is the one it spells, for a run and in the editor', () => {
	const parameters = [
		{ name: 'k', value: 0.1, pdf: 'unif(min=0.1,max=0.3)' },
		{ name: 'q', index_lists: ['L'], pdf: 'norm(mean=1,sd=0.1)', entries: [at('b', 'logn(gm=1,gsd=2)')] },
		{ name: 'odd', pdf: 'about 3' },
	];
	const lookups = [{ name: 'G', index_lists: [], points: [[0, 1], [10, 2, 'unif(min=1,max=3)']] }];
	const written = model(parameters, { index_lists: LISTS, lookups });
	// Which is one of the forms a file may have; a list, or a number, is not.
	same(shapeProblems(written), [], 'the form of the file');
	for (const pdf of [['unif', 1, 2], { kind: 'unif', params: 'min=1' }]) {
		assert(shapeProblems(model([{ name: 'k', pdf }])).length === 1, `${json(pdf)} is taken for one`);
	}
	// Straight from the file, as a script runs it.
	const plan = samplingPlan(new Project(structuredClone(written)));
	same(plan.map((e) => [e.name, Object.values(e.index).join(), e.spec.kind]),
		[['G@10', '', 'unif'], ['k', '', 'unif'], ['q', 'a', 'norm'], ['q', 'b', 'Logn4'], ['q', 'c', 'norm'], ['q', 'd', 'norm']], 'what is drawn');
	const run = runProbabilistic(structuredClone(written), { iterations: 40, seed: 3 });
	const k = run.inputs.find((i) => i.output.label === 'k');
	const drawn = [...run.samples[k.k]];
	assert(drawn.every((v) => v >= 0.1 && v <= 0.3) && new Set(drawn).size === 40, `the draws of k: ${drawn.slice(0, 5)}`);
	// And opened on the page: an object, which its editor and its rows read.
	const raw = structuredClone(written);
	ed.materialiseShorthand(raw);
	same([raw.parameters[0].pdf, raw.parameters[1].pdf, raw.parameters[1].entries[0].pdf, raw.lookups[0].points[1][2]].map((s) => s.kind), ['unif', 'norm', 'Logn4', 'unif'], 'as it is opened');
	assert(raw.parameters[2].pdf === 'about 3', 'text that is none is thrown away');
	const both = (m) => runProbabilistic(structuredClone(m), { iterations: 10, seed: 3 }).values.map((v) => [...v]);
	same(both(raw), both(written), 'the two runs');
});

test('a number in a distribution that is none stays as the file has it, and is the same to a run', () => {
	const unif = (params, more) => ({ kind: 'unif', params, ...more });
	const list = (values) => ({ kind: 'pg', values });
	const parameters = [
		{ name: 'k', value: 0.1 },
		{ name: 'comma', value: 1, pdf: unif({ min: 0.5, max: '1,5' }) },
		{ name: 'cut', value: 1, pdf: unif({ min: '0.5', max: ' 1.5 ' }, { trmin: 'x', pmax: 'Infinity' }) },
		{ name: 'list', value: 1, pdf: list([1, '2', '2,5', '', 'none', 3]) },
		{ name: 'text', value: 1, pdf: 'unif(min=1,max=much)' },
		{ name: 'pieces', value: 1, pdf: 'pg(values=1;x;3)' },
		{ name: 'q', index_lists: ['L'], value: 1, entries: [at('b', unif({ min: 1, max: 'two' }))] },
	];
	const lookups = [{ name: 'G', index_lists: [], points: [[0, 1], [10, 2, unif({ min: 1, max: 'ten' })]] }];
	const written = model(parameters, { index_lists: LISTS, lookups });
	const raw = structuredClone(written);
	ed.materialiseShorthand(raw);
	const pdf = (name) => raw.parameters.find((p) => p.name === name).pdf;
	const kept = [
		[pdf('comma'), unif({ min: 0.5, max: '1,5' })],
		// What is a number is one, and what has nothing in it is nothing.
		[pdf('cut'), unif({ min: 0.5, max: 1.5 }, { trmin: 'x', pmax: 'Infinity' })],
		[pdf('list').values, [1, 2, '2,5', null, 'none', 3]],
		[pdf('text'), 'unif(min=1,max=much)'],
		[pdf('pieces'), 'pg(values=1;x;3)'],
		[raw.parameters.at(-1).entries[0].pdf, unif({ min: 1, max: 'two' })],
		[raw.lookups[0].points[1][2], unif({ min: 1, max: 'ten' })],
	];
	for (const [is, was] of kept) same(is, was, 'as it is opened');
	// Saved and opened again it says the same, and a run of the file as it was
	// written is a run of the one that was opened.
	const again = structuredClone(JSON.parse(JSON.stringify(raw)));
	ed.materialiseShorthand(again);
	same(again, raw, 'opened a second time');
	const run = (m) => {
		const r = runProbabilistic(structuredClone(m), { iterations: 12, seed: 3 });
		return Object.fromEntries(r.inputs.map((i) => [i.output.label, [...r.samples[i.k]]]));
	};
	const drawn = run(raw);
	same(drawn, run(written), 'the two runs');
	// Held at their own value but for the lists, and the one whose cut is none.
	same(Object.keys(drawn).filter((name) => new Set(drawn[name]).size > 1).sort(), ['cut', 'list', 'pieces'], 'what varies');
	same([drawn.list, drawn.pieces], [[1, 2, 2, 2, 2, 3, 1, 2, 2, 2, 2, 3], [1, 3, 1, 3, 1, 3, 1, 3, 1, 3, 1, 3]], 'the lists');
	const said = (m) => ed.distributionFaults(m).map((f) => json(f));
	same(said(raw), said(written), 'what is said');
	assert(said(raw).some((s) => s.includes('comma') && s.includes('Maximum is not a number')), said(raw).join(' '));
});

test('what a semicolon leaves empty in the text of a list is no value of it', () => {
	const values = (text) => P.parsePDF(`pg(values=${text},inorder=true,pos=0)`, 'pg').values;
	same([values('1;2;3;'), values('1;;3'), values(';'), values(''), values(' 1 ; 0 ')], [[1, 2, 3], [1, 3], [], [], [1, 0]]);
});

test('a run draws from a log-normal in percent and between the ends of a reversed cut', () => {
	const raw = model([
		{ name: 'k', value: 0.02, pdf: five(5, 0.01, 95, 0.04) },
		{ name: 'c', value: 390, pdf: spec('Logn4', { gm: 390, gsd: 7 }, { trmin: 7.1, trmax: 0.0096 }) },
	]);
	const run = runProbabilistic(raw, { iterations: 200, seed: 5 });
	const of = (name) => [...run.samples[run.inputs.find((i) => i.output.label === name).k]].sort((a, b) => a - b);
	const k = of('k');
	assert(k.filter((v) => v < 0.01).length === 10 && k.filter((v) => v > 0.04).length === 10, `${k.filter((v) => v < 0.01).length} below and ${k.filter((v) => v > 0.04).length} above of 200`);
	near((k[99] + k[100]) / 2, 0.02, 1e-2, 'the median');
	const c = of('c');
	assert(c[0] >= 0.0096 && c[199] <= 7.1, `from ${c[0]} to ${c[199]}`);
	near((c[99] + c[100]) / 2, 4.18, 2e-2, 'the median of the cut one');
});

test('a scenario the model has not got is said, and which one a run takes', () => {
	const of = (scenario, indices) => ed.scenarioWarnings(model([], { scenario, index_lists: [{ name: 'S', for_scenarios: true, indices }] }));
	const two = [{ name: 'Base' }, { name: 'Dry', enabled: false }];
	same(of('Wet', two).map((w) => [w.name, w.field, w.goto, w.key, w.message]),
		[[null, 'scenario', 'setting', 'scenario', "The model has no scenario called 'Wet', so a run uses the first it has, 'Base'."]]);
	assert(of('Dry', two)[0].message === "'Dry' is switched off, so a run uses the first it has, 'Base'.", of('Dry', two)[0].message);
	for (const [scenario, indices] of [['Base', two], [undefined, two], [null, two], ['', two], ['Wet', []], ['Base', ['Base', 'Wet']]]) same(of(scenario, indices), [], json([scenario, indices]));
	same(ed.scenarioWarnings(model([], { scenario: 'Wet' })), [], 'a model with none');
	assert(ed.modelWarnings(model([], { scenario: 'Wet', index_lists: [{ name: 'S', for_scenarios: true, indices: two }] }), { unitProblems: [] })
		.some((w) => w.field === 'scenario'), 'it is not on the strip');
});

test('a series of saved times with none of its own is not said to be outside the run', () => {
	const of = (...output_times) => ed.savedTimeWarnings({ simulation: { spacing: 'series', start_time: 0, end_time: 100, output_times } }).map((w) => w.message);
	same(of({ kind: 'times', times: [] }), ['Series 1 has no times, so it saves nothing.']);
	same(of({ kind: 'times', times: ['x', null] }).length, 0, 'null is a time of 0');
	same(of({ kind: 'log', points: 1 }), ['Series 1 has fewer than two points, so it saves nothing.']);
	same(of({ kind: 'linear' }), ['Series 1 has fewer than two points, so it saves nothing.']);
	same(of({ kind: 'linear', points: 5, from: 50, to: 10 }), ['Series 1 ends before it begins, so it saves nothing.']);
	same(of({ kind: 'log', points: 5, from: 0, to: 0.5 }), ['Series 1 ends before 1, where a logarithmic series that starts at 0 begins, so it saves nothing.']);
	assert(/^Series 1 \(5 even points, 500 to 900\) is entirely outside the run/.test(of({ kind: 'linear', points: 5, from: 500, to: 900 })[0]), 'one that is');
	assert(/^Series 1 \(2 times\) is entirely outside the run/.test(of({ kind: 'times', times: [500, 900] })[0]), 'written out');
});
