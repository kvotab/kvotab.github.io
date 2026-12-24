/**
 * Peaks and totals: the numbers a model reads off its finished curves
 * (../src/domain/derived.js), asked for and changed in a window
 * (../src/domain/peaks.js) and drawn over the curve they were read off
 * (`over` in ../src/ui/chartplan.js).
 *
 *   node test/run.js "^peaks"      the part the suite runs
 *
 * A run leaves out one it cannot work out, and says nothing. So most of this
 * holds two things together that are told apart in the code: what the page
 * says is wrong with one, and whether a run has it; what the window says a
 * number is, and what the run says.
 */

import { readdirSync, readFileSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import { DERIVED_KINDS, derivedProblems, peakName } from '../src/domain/derived.js';
import {
	PEAK_LABEL, addPeaks, peakNameProblem, peakNeeds, peakRoots, peaksOf, readPeaks, removePeak, updatePeak,
} from '../src/domain/peaks.js';
import { Project } from '../src/domain/project.js';
import { buildSystem } from '../src/sim/builder.js';
import { outputsOf, run } from '../src/sim/runner.js';
import { planChart } from '../src/ui/chartplan.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`peaks: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}
const same = (got, want, what) => assert(JSON.stringify(got) === JSON.stringify(want),
	`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
const refused = (fn, what) => {
	try { fn(); } catch (e) { return e.message; }
	throw new Error(`${what} was allowed`);
};

/** Two nuclides going from one box to another, over three soils, with what a file may say of them. */
const model = (more = {}) => ({
	name: 'Peaks', nuclides: ['I-129', 'Tc-99'], systems: ['Near'],
	index_lists: [
		{ name: 'Radionuclides', for_nuclides: true, indices: [{ name: 'I-129' }, { name: 'Tc-99' }] },
		{ name: 'Soils', indices: [{ name: 'Clay' }, { name: 'Clay, dry' }, { name: 'Till', enabled: false }] },
	],
	simulation: { start_time: 0, end_time: 200, output_points: 41, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-10, time_unit: 'year' },
	parameters: [{ name: 'k', index_lists: ['Radionuclides'], value: 0.1, entries: [{ index: { Radionuclides: 'Tc-99' }, value: 0.02 }] }],
	compartments: [
		{ name: 'Src', unit: 'Bq', index_lists: ['Radionuclides'], initial: '100' },
		{ name: 'Lake', unit: 'Bq', index_lists: ['Radionuclides'], initial: '0' },
		{ name: 'Old', unit: 'Bq', index_lists: [], initial: '1', enabled: false },
	],
	transfers: [
		{ name: 'In', from: 'Src', to: 'Lake', index_lists: ['Radionuclides'], rate: 'k' },
		{ name: 'Out', from: 'Lake', to: null, index_lists: ['Radionuclides'], rate: '0.03' },
	],
	expressions: [
		{ name: 'Dose', system: 'Near', unit: 'Sv/year', index_lists: ['Radionuclides', 'Soils'], equation: 'Lake * 2' },
		{ name: 'All', unit: 'Bq', index_lists: [], equation: 'Lake[I-129] + Lake[Tc-99]' },
	],
	functions: [{ name: 'twice', parameters: ['x'], equation: 'x * 2' }],
	...more,
});

/** The labels a run of a model has, without solving it. */
function labelsOf(raw) {
	const p = new Project(structuredClone(raw));
	return outputsOf(buildSystem(p), p).map((o) => o.label);
}

test('every series a run has is found by its name, in every example', () => {
	const dir = new URL('../examples/', import.meta.url);
	let n = 0;
	for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
		const raw = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
		const index = ed.blockIndex(raw);
		const own = new Set(peaksOf(raw).map((d) => d.name));
		for (const label of labelsOf(raw)) {
			if (own.has(label)) continue;
			const why = ed.seriesProblem(raw, label, { index });
			assert(!why, `${f}: a run has ${label}, and it is said that ${why}`);
			n++;
		}
	}
	assert(n > 400, `only ${n} series looked at`);
});

test('what no run has is told why', () => {
	const m = model();
	const has = new Set(labelsOf(m));
	for (const [label, says] of [
		['Lake', /has a series for each index of Radionuclides, so say which, as in 'Lake \[I-129\]'/],
		['Lake [I-130]', /not an index of Radionuclides, as in 'Lake \[I-129\]'/],
		['Lake[I-129]', /not an index of Radionuclides/],
		['Near.Dose [I-129]', /not an index of Radionuclides and one of Soils, as in 'Near\.Dose \[I-129, Clay\]'/],
		['Near.Dose [I-129, Till]', /The index 'Till' is switched off/],
		['Dose [I-129, Clay]', /There is no block called 'Dose'/],
		['All [I-129]', /'All' is one series, without an index/],
		['Old', /'Old' is switched off/],
		['twice', /'twice' is a function/],
		['Rock held', /There is no block called 'Rock held'/],
	]) {
		assert(!has.has(label), `a run has ${label} after all`);
		const why = ed.seriesProblem(m, label);
		assert(why && says.test(why), `${label}: ${why}`);
	}
	for (const label of ['Lake [Tc-99]', 'Near.Dose [I-129, Clay, dry]', 'All', 'In [I-129]', 'k [Tc-99]']) {
		assert(has.has(label), `no run has ${label}`);
		assert(ed.seriesProblem(m, label) === null, `${label}: ${ed.seriesProblem(m, label)}`);
	}
});

test('what is said to be wrong with one is what a run leaves out', () => {
	const derived = [
		{ name: 'Good', kind: 'max', of: 'Lake [I-129]' },
		{ name: 'Before it is there', kind: 'max', of: 'Yearly' },
		{ name: 'Yearly', kind: 'period_mean', of: 'Near.Dose [I-129, Clay, dry]', period: 10 },
		{ name: 'No such block', kind: 'max', of: 'Lakes [I-129]' },
		{ name: 'No such index', kind: 'max', of: 'Lake [I-130]' },
		{ name: 'Of nothing', kind: 'max', of: '' },
		{ name: 'Mistyped', kind: 'maximum', of: 'Lake [I-129]' },
		{ name: 'One', kind: 'max', of: 'Two' }, { name: 'Two', kind: 'min', of: 'One' },
		{ name: 'Itself', kind: 'integral', of: 'Itself' },
		{ name: 'After one that is not', kind: 'max', of: 'No such block' },
	];
	const m = model({ derived });
	const said = ed.modelWarnings(m).filter((w) => w.goto === 'peaks');
	const wrong = new Set(said.map((w) => w.name));
	const r = run(new Project(structuredClone(m)));
	const has = new Set(r.outputs().map((o) => o.label));
	for (const d of derived) {
		// One read off another is told of only at the other: put that right and
		// both are.
		if (d.name === 'After one that is not') { assert(!has.has(d.name) && !wrong.has(d.name), 'told of twice'); continue; }
		assert(has.has(d.name) !== wrong.has(d.name),
			`${d.name}: a run ${has.has(d.name) ? 'has it' : 'has it not'}, and the page says ${said.find((w) => w.name === d.name)?.message ?? 'nothing'}`);
	}
	assert(said.every((w) => w.field === 'peaks and totals'), 'a problem does not say where it is');
	// Two of one name, and one with a block's: the run has the first, or cannot
	// be told which it has.
	const problems = derivedProblems({ derived: [{ name: 'A', kind: 'max', of: 'x' }, { name: 'A', kind: 'min', of: 'x' }, { name: 'B', kind: 'max', of: 'x' }] },
		() => null, (n) => n === 'B');
	same(problems.map((p) => [p.i, p.field]), [[1, 'name'], [2, 'name']], 'names that are not its own');
	// Times and periods that are neither.
	same(derivedProblems({ derived: [{ name: 'A', kind: 'at_time', of: 'x', at: 'soon' }, { name: 'B', kind: 'period_sum', of: 'x', period: -1 }] })
		.map((p) => p.field), ['at', 'period'], 'a time and a period that are none');
});

test('one that is asked for is called what it is, and asked for once', () => {
	const m = model();
	same(addPeaks(m, 'max', ['Near.Dose [I-129, Clay, dry]', 'Lake [Tc-99]']), ['Peak of Near.Dose I-129 Clay dry', 'Peak of Lake Tc-99'], 'the largest');
	same(addPeaks(m, 'max', ['Lake [Tc-99]', 'All']), ['Peak of All'], 'one that is there already is passed over');
	same(addPeaks(m, 'at_time', ['All'], { at: 1e5 }), ['All at 1e5'], 'at a time');
	same(addPeaks(m, 'at_time', ['All']), ['All at 200'], 'at the end, where nothing is said');
	same(addPeaks(m, 'period_mean', ['All']), ['Mean of All, each year'], 'a mean of each year');
	same(addPeaks(m, 'period_mean', ['All'], { period: 50 }), ['Mean of All, each 50 years'], 'of fifty');
	same(addPeaks(m, 'max', ['Mean of All, each year']), ['Peak of Mean of All, each year'], 'the peak of the yearly mean');
	assert(!Object.hasOwn(m.derived[0], 'at') && !Object.hasOwn(m.derived[0], 'period'), 'a peak was given a time');
	assert(m.derived.every((d) => d.kind !== 'period_mean' || d.period > 0), 'a mean was given no period');
	refused(() => addPeaks(m, 'median', ['All']), 'a kind there is not');
	// Every kind has a name and a line in the list, and a run has all of them.
	same(Object.keys(PEAK_LABEL).sort(), [...DERIVED_KINDS].sort(), 'the kinds that are offered');
	same(DERIVED_KINDS.filter(peakNeeds), ['at_time', 'period_mean', 'period_sum', 'period_change', 'period_rate'], 'what has to be told more');
	const every = model();
	for (const kind of DERIVED_KINDS) addPeaks(every, kind, ['Lake [I-129]']);
	const has = new Set(labelsOf(every));
	assert(every.derived.length === DERIVED_KINDS.length && every.derived.every((d) => has.has(d.name)), 'a run lacks one of a kind');
	assert(new Set(every.derived.map((d) => d.name)).size === DERIVED_KINDS.length, 'two kinds have one name');
	assert(!ed.modelWarnings(every).some((w) => w.goto === 'peaks'), 'one that was just added is wrong');
	// Another by a name that is taken has a number.
	const two = model({ derived: [{ name: 'Peak of All', kind: 'min', of: 'All' }] });
	same(addPeaks(two, 'max', ['All']), ['Peak of All (2)'], 'a name that is taken');
	// A unit that is no word takes no plural.
	const days = model(); days.simulation.time_unit = 'd';
	same(addPeaks(days, 'period_sum', ['All'], { period: 30 }), ['Total of All, each 30 d'], 'a unit by its sign');
});

test('one that is changed is called what it is now, unless somebody named it', () => {
	const m = model();
	addPeaks(m, 'max', ['Lake [I-129]', 'All']);
	addPeaks(m, 'time_of_max', ['Peak of All']);
	updatePeak(m, 0, { of: 'Lake [Tc-99]' });
	same(m.derived[0], { name: 'Peak of Lake Tc-99', kind: 'max', of: 'Lake [Tc-99]' }, 'of another series');
	updatePeak(m, 1, { kind: 'at_time' });
	same(m.derived[1], { name: 'All at 200', kind: 'at_time', of: 'All', at: 200 }, 'of another kind');
	same(m.derived[2], { name: 'Peak time of All at 200', kind: 'time_of_max', of: 'All at 200' }, 'the one that is of it');
	updatePeak(m, 1, { at: 50 });
	updatePeak(m, 1, { kind: 'period_change' });
	same(m.derived[1], { name: 'Change of All, each year', kind: 'period_change', of: 'All', period: 1 }, 'what a kind needs, and no more');
	updatePeak(m, 1, { name: '  The change ' });
	updatePeak(m, 1, { period: 25 });
	same(m.derived[1], { name: 'The change', kind: 'period_change', of: 'All', period: 25 }, 'a name somebody typed');
	same(m.derived[2].of, 'The change', 'what is of it');
	const was = JSON.stringify(m);
	for (const [i, patch, says] of [
		[0, { name: ' ' }, /needs a name/], [0, { name: 'Lake' }, /name of a block/], [0, { name: 'Near.Dose' }, /name of a block/],
		[0, { name: 'The change' }, /called 'The change' already/], [0, { name: 'a<b' }, /angle bracket/],
		[1, { period: 0 }, /above zero/], [1, { period: 'long' }, /'long' is not a length of time/], [1, { period: '' }, /not a length/],
	]) {
		const why = refused(() => updatePeak(m, i, patch), JSON.stringify(patch));
		assert(says.test(why), `${JSON.stringify(patch)}: ${why}`);
		assert(JSON.stringify(m) === was, `${JSON.stringify(patch)} was refused, and changed the model`);
	}
	assert(peakNameProblem(m, 'The change', m.derived[1]) === null, 'one may not keep its own name');
	removePeak(m, 0); removePeak(m, 0); removePeak(m, 0);
	assert(!Object.hasOwn(m, 'derived'), 'an empty list was left in the file');
	assert(updatePeak(m, 4, { kind: 'max' }) === null, 'one that is not there was changed');
});

test('a name nobody typed follows the block and the index in it, everywhere', () => {
	const m = model({
		view: { chart_views: [{ name: 'V', picks: [{ block: 'Peak of Near.Dose I-129 Clay' }], split: {} }] },
		app: { pages: [{ name: 'P', components: [{ id: 'c', type: 'chart', series: [
			{ block: 'Peak of Near.Dose I-129 Clay' }, { block: 'Near.Dose peak' }, { block: 'Near.Dose' }] }] }] },
	});
	m.simulation.endpoints = ['Peak of Near.Dose I-129 Clay'];
	addPeaks(m, 'max', ['Near.Dose [I-129, Clay]']);
	addPeaks(m, 'time_of_max', ['Peak of Near.Dose I-129 Clay']);
	m.derived.push({ name: 'Near.Dose peak', kind: 'max', of: 'Near.Dose [I-129, Clay]' });
	const shown = () => [m.derived.map((d) => d.name), m.simulation.endpoints, m.view.chart_views[0].picks.map((p) => p.block),
		m.app.pages[0].components[0].series.map((s) => s.block)];
	ed.renameBlock(m, 'Near.Dose', 'Uptake');
	same(shown(), [['Peak of Near.Uptake I-129 Clay', 'Peak time of Peak of Near.Uptake I-129 Clay', 'Near.Dose peak'],
		['Peak of Near.Uptake I-129 Clay'], ['Peak of Near.Uptake I-129 Clay'],
		['Peak of Near.Uptake I-129 Clay', 'Near.Dose peak', 'Near.Uptake']], 'after the block');
	ed.renameIndex(m, 'Soils', 'Clay', 'Boulder clay');
	ed.renameSystem(m, 'Near', 'Far');
	const now = 'Peak of Far.Uptake I-129 Boulder clay';
	same(shown(), [[now, `Peak time of ${now}`, 'Near.Dose peak'], [now], [now], [now, 'Near.Dose peak', 'Far.Uptake']], 'after an index and a sub-system');
	assert(!ed.modelWarnings(m).some((w) => w.goto === 'peaks'), 'one of them was lost');
	// What is renamed beside it leaves it alone, a number after its name with it.
	const two = model({ derived: [{ name: 'Peak of All (2)', kind: 'max', of: 'All' }] });
	ed.renameBlock(two, 'Src', 'Source');
	same(two.derived[0].name, 'Peak of All (2)', 'after something it is not of');
});

test('what the window says a number is, is what the run says', () => {
	const m = model();
	for (const kind of DERIVED_KINDS) addPeaks(m, kind, ['Lake [I-129]', 'Near.Dose [Tc-99, Clay]'], { at: 33.3, period: 30 });
	addPeaks(m, 'max', ['Mean of Lake I-129, each 30 years']);
	addPeaks(m, 'integral', ['Rate of change of Lake I-129, each 30 years']);
	m.derived.push({ name: 'Round', kind: 'max', of: 'About' }, { name: 'About', kind: 'max', of: 'Round' });
	const r = run(new Project(structuredClone(m)));
	const outs = r.outputs();
	const by = new Map(outs.map((o) => [o.label, o]));
	const own = new Set(m.derived.map((d) => d.name));
	const got = readPeaks(m, r.t, (l) => { assert(!own.has(l), `${l} was asked of the run`); return by.has(l) ? r.series(by.get(l)) : null; }, (l) => by.get(l)?.unit ?? '');
	assert(got.size === m.derived.length - 2, `${got.size} of ${m.derived.length - 2}`);
	for (const [name, it] of got) {
		const o = by.get(name);
		assert(o, `the run has no ${name}`);
		assert(it.unit === o.unit, `${name}: ${it.unit}, not ${o.unit}`);
		const v = r.series(o);
		assert(v.length === it.values.length && v.every((x, i) => Object.is(x, it.values[i])), `${name}: ${it.values[7]}, not ${v[7]}`);
		if (it.value !== null) assert(it.value === v[0], `${name}: ${it.value}, not ${v[0]}`);
	}
	// A curve that is not at hand yet leaves out what is read off it, and no more.
	const some = readPeaks(m, r.t, (l) => (l === 'Lake [I-129]' ? r.series(by.get(l)) : null), () => '');
	assert(some.has('Peak of Lake I-129') && some.has('Peak of Mean of Lake I-129, each 30 years') && !some.has('Peak of Near.Dose Tc-99 Clay'), [...some.keys()].join());
});

test('a peak is drawn over the curve it was read off', () => {
	const m = model();
	addPeaks(m, 'max', ['Lake [I-129]', 'Lake [Tc-99]']);
	addPeaks(m, 'time_of_max', ['Lake [I-129]']);
	addPeaks(m, 'period_mean', ['Lake [I-129]'], { period: 20 });
	addPeaks(m, 'max', ['Mean of Lake I-129, each 20 years']);
	m.derived.push({ name: 'Round', kind: 'max', of: 'About' }, { name: 'About', kind: 'max', of: 'Round' });
	const over = peakRoots(m);
	same([...over], [['Peak of Lake I-129', 'Lake [I-129]'], ['Peak of Lake Tc-99', 'Lake [Tc-99]'], ['Peak time of Lake I-129', 'Lake [I-129]'],
		['Mean of Lake I-129, each 20 years', 'Lake [I-129]'], ['Peak of Mean of Lake I-129, each 20 years', 'Lake [I-129]']], 'the curve of each');
	const p = new Project(structuredClone(m));
	const outs = outputsOf(buildSystem(p), p);
	const at = (...labels) => labels.map((l) => { const i = outs.findIndex((o) => o.label === l); assert(i >= 0, `no ${l}`); return i; });
	const lines = (plan) => plan.panels.map((q) => q.lines.map((l) => l.label));
	const curves = ['Lake [I-129]', 'Lake [Tc-99]'];
	const plan = planChart(outs, at(...curves, 'Peak of Lake I-129', 'Peak time of Lake I-129', 'Peak of Mean of Lake I-129, each 20 years'), { over });
	same(lines(plan), [['Total', 'I-129', 'Tc-99', 'Peak of Lake I-129', 'Peak of Mean of Lake I-129, each 20 years'], ['Peak time of Lake I-129']], 'a time of year is on no axis of Bq');
	const [, i129, tc99, peak] = plan.panels[0].lines;
	assert(peak.style.color === i129.style.color && peak.style.kind === i129.style.kind, 'not in the colour of its curve');
	assert(peak.style.guise === 1 && i129.style.guise === undefined && tc99.style.guise === undefined, 'nothing tells a peak from a curve');
	// Without the curve, or without being told, it is a line like any other.
	same(lines(planChart(outs, at('Peak of Lake I-129', 'All'), { over })), [['All', 'Peak of Lake I-129']], 'without its curve');
	same(lines(planChart(outs, at(...curves, 'Peak of Lake I-129'), {})), [['Total', 'I-129', 'Tc-99'], ['Peak of Lake I-129']], 'without being told');
	// Two curves in a panel each, one of them picked by itself.
	same(lines(planChart(outs, at('Lake [I-129]', 'Peak of Lake I-129', 'Peak of Lake Tc-99'), { over, layout: 'same' })),
		[['Lake [I-129]', 'Peak of Lake I-129', 'Peak of Lake Tc-99']], 'in one chart');
});

test('a name says the numbers as a chart writes a time', () => {
	const at = (v) => peakName({}, { kind: 'at_time', of: 'X', at: v });
	for (const [v, says] of [[0, '0'], [10000, '10000'], [1e5, '1e5'], [123456, '1.235e5'], [12345.25, '12345.3'], [0.001, '0.001'], [0.00098765, '9.877e-4'], ['1e4', '10000']]) {
		same(at(v), `X at ${says}`, String(v));
	}
	const each = (unit, period) => peakName({ simulation: { time_unit: unit } }, { kind: 'period_rate', of: 'X [A, B]', period });
	same([each('year', 1), each('year', 2), each('day', 0.5), each('kyr', 2), each('d', 7)],
		['Rate of change of X A B, each year', 'Rate of change of X A B, each 2 years', 'Rate of change of X A B, each 0.5 days',
			'Rate of change of X A B, each 2 kyr', 'Rate of change of X A B, each 7 d'], 'the periods');
});
