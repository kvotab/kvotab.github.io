/**
 * Limits and measured data (../src/domain/references.js): kept with the model
 * and read by no run, drawn on the chart (`refs` in ../src/ui/chart.js), said
 * something of beside the run in their window (../src/ui/refsdialog.js), and
 * taken for the targets of a search (../src/ui/optdialog.js).
 *
 *   node test/run.js "^limits and data"      the part the suite runs
 *
 * What it looks like with a pointer on it is
 * resources/tests/site/test-chrome-kompartment-references.py.
 */

import * as ed from '../src/domain/edit.js';
import {
	added, addReference, againstLimit, asPoints, compared, fitOf, indexOf, pointsOf, readPoint, readReferences,
	referenceName, referenceProblems, removeReference, seriesOf, targetsFrom, unsavedTimes, updateReference,
} from '../src/domain/references.js';
import { withTimes } from '../src/domain/timeseries.js';
import { modelChanges } from '../src/domain/changes.js';
import { integrationFingerprint } from '../src/domain/fingerprint.js';
import { exportEco } from '../src/io/ecoexport.js';
import { Project } from '../src/domain/project.js';
import { calibrate } from '../src/sim/calibrate.js';
import { run } from '../src/sim/runner.js';
import { everOver, sampleStatistic } from '../src/sim/spread.js';
import { panelRefs } from '../src/ui/chartplan.js';
import { linTicks, tickTexts, TimeChart } from '../src/ui/chart.js';
import { measuredTargets, setupProblem } from '../src/ui/optdialog.js';
import { readPoints } from '../src/ui/readnum.js';
import { fitSays, limitSays, pointsRead, pointsText, shareSays } from '../src/ui/refsdialog.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`limits and data: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}
const same = (got, want, what) => assert(JSON.stringify(got) === JSON.stringify(want),
	`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
const near = (got, want, by, what) => assert(Math.abs(got - want) <= by * Math.abs(want), `${what}: ${got}, not ${want}`);
const refused = (fn, what) => {
	try { fn(); } catch (e) { return e.message; }
	throw new Error(`${what} was allowed`);
};

/** A lake that settles to a level, in two nuclides, and a dose from it. */
const model = (references) => ({
	name: 'Lake', nuclides: ['Cs-137', 'I-129'], systems: ['Near'],
	simulation: { start_time: 0, end_time: 100, output_points: 11, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12, time_unit: 'year' },
	parameters: [{ name: 'k', value: 0.05, index_lists: [] }],
	compartments: [{ name: 'Lake', unit: 'Bq', initial: '1' }],
	transfers: [{ name: 'Out', from: 'Lake', to: null, rate: 'k' }],
	expressions: [{ name: 'Dose', system: 'Near', unit: 'Sv/year', equation: 'Lake * 2' }],
	...(references ? { references: structuredClone(references) } : {}),
});
const LIMIT = { kind: 'limit', of: 'Near.Dose', value: 1e-4 };
const DATA = { kind: 'data', name: 'Sampling', of: 'Lake [I-129]', points: [[20, 0.3], [5, 0.8, 0.7, 0.9]] };

// --- what is kept -----------------------------------------------------------------------

test('a point is a time and a value, with how far it reaches where both ends are said', () => {
	same(readPoint([5, 2, 1, 3]), { t: 5, v: 2, low: 1, high: 3 }, 'a point with a bar');
	for (const [p, low] of [[[5, 2], null], [[5, 2, 1], null], [[5, 2, 3, 1], null], [[5, 2, null, 3], null], [['5', '2', '1', '3'], 1]]) {
		const got = readPoint(p);
		assert(got.t === 5 && got.v === 2 && (low === null ? Number.isNaN(got.low) && Number.isNaN(got.high) : got.low === low),
			`${JSON.stringify(p)} was read as ${JSON.stringify(got)}`);
	}
	for (const bad of [null, 5, [5], [5, null], ['', 2], [5, 'x'], [Infinity, 1]]) assert(readPoint(bad) === null, JSON.stringify(bad));
	// In the order of time, whatever order a file has them in, and written as they came.
	same(asPoints(pointsOf(DATA)), [[5, 0.8, 0.7, 0.9], [20, 0.3]], 'the points in order');
});

test('one without a name is called after what it is of, and one that says nothing is passed over', () => {
	same([LIMIT, DATA, { ...DATA, name: ' ' }, { kind: 'limit' }].map(referenceName),
		['Limit on Near.Dose', 'Sampling', 'Measured Lake [I-129]', 'Limit on …'], 'the names');
	const read = readReferences(model([LIMIT, null, { ...LIMIT, value: 'x' }, { ...DATA, points: [] }, { ...LIMIT, value: '2' }, { ...DATA, of: '' }, DATA]));
	same(read.map((r) => [r.i, r.name, r.kind === 'limit' ? r.value : r.points.length]),
		[[0, 'Limit on Near.Dose', 1e-4], [4, 'Limit on Near.Dose', 2], [6, 'Sampling', 2]], 'what is read');
	same(readReferences({}), [], 'a model with none');
	same(readReferences({ references: 'soon' }), [], 'a list that is none');
});

test('what keeps one from being drawn is said on the problem strip, with a way to it', () => {
	const wrong = [
		LIMIT, 'x', { kind: 'line', of: 'Lake' }, { kind: 'limit', value: 1 }, { ...LIMIT, of: 'Near.Gone' }, { ...LIMIT, value: 'much' },
		{ ...DATA, points: [] }, { ...DATA, points: [[1, 2], ['x', 1], [3]] }, { ...DATA, of: 'Lake' }, DATA,
	];
	const raw = model(wrong);
	const said = ed.modelWarnings(raw).filter((w) => w.goto === 'references').map((w) => `${w.name}: ${w.message}`);
	const want = [
		/^Limit on …: It is neither a limit nor measured data\.$/, /^Limit on Lake: 'line' is not one of limit and data\.$/,
		/^Limit on …: It does not say what it is of\.$/, /^Limit on Near\.Gone: It is of 'Near\.Gone', which no run has\./,
		/^Limit on Near\.Dose: 'much' is not a number\.$/, /^Sampling: It has no points\.$/,
		/^Sampling: 2 of its 3 points are not a time and a value\.$/, /^Sampling: It is of 'Lake', which no run has\./,
	];
	assert(said.length === want.length && want.every((re, k) => re.test(said[k])), JSON.stringify(said, null, 1));
	// Every series and every block with results is one a run has.
	const p = new Project(structuredClone(model()));
	for (const o of run(p, {}).outputs()) {
		same(ed.modelWarnings(model([{ ...LIMIT, of: o.label }])).filter((w) => w.goto === 'references').map((w) => w.message), [], o.label);
	}
	// A number of the model's own reading is one too, and a block that has gone is not.
	const own = { ...model([{ ...LIMIT, of: 'Highest' }]), derived: [{ name: 'Highest', kind: 'peak', of: 'Lake [I-129]' }] };
	same(referenceProblems(own, () => 'gone'), [], 'a limit on a peak');
});

test('they are added, changed and taken away, and the list with the last of them', () => {
	const raw = model();
	addReference(raw, { kind: 'limit', of: ' Near.Dose ', value: '1e-4', name: ' ', comment: ' The permit ' });
	addReference(raw, { kind: 'data', of: 'Lake [I-129]', points: [{ t: 20, v: 0.3, low: NaN, high: NaN }, { t: 5, v: 0.8, low: 0.7, high: 0.9 }] });
	same(raw.references, [{ kind: 'limit', of: 'Near.Dose', value: 1e-4, comment: 'The permit' },
		{ kind: 'data', of: 'Lake [I-129]', points: [[5, 0.8, 0.7, 0.9], [20, 0.3]] }], 'as a file has them');
	updateReference(raw, 0, { name: 'The permit' });
	updateReference(raw, 0, { value: 2, comment: '' });
	same(raw.references[0], { kind: 'limit', name: 'The permit', of: 'Near.Dose', value: 2 }, 'changed');
	// An emptied name goes back to what it is of, and what a file has beside it stays.
	raw.references[0].colour = 'red';
	same(updateReference(raw, 0, { name: '' }), { kind: 'limit', of: 'Near.Dose', value: 2, colour: 'red' }, 'the name taken away');
	for (const [fn, why] of [
		[() => addReference(raw, { kind: 'line', of: 'Lake' }), /'line' is not one of/], [() => addReference(raw, { kind: 'limit', of: ' ' }), /what it is of/],
		[() => addReference(raw, { kind: 'limit', of: 'Lake', value: '' }), /is not a number/], [() => updateReference(raw, 0, { value: 'much' }), /'much' is not a number/],
		[() => addReference(raw, { kind: 'data', of: 'Lake', points: [] }), /at least one point/], [() => updateReference(raw, 1, { points: [[1]] }), /at least one point/],
	]) assert(why.test(refused(fn, String(why))), String(why));
	assert(raw.references.length === 2 && raw.references[0].value === 2, 'a refused edit left something behind');
	removeReference(raw, 0);
	removeReference(raw, 0);
	assert(!('references' in raw), 'an empty list was left in the model');
});

test('no run reads them: nothing is solved again for one, and no result is out of date', () => {
	const [bare, with_] = [model(), model([LIMIT, DATA])];
	assert(integrationFingerprint(bare) === integrationFingerprint(with_), 'a limit has the model solved again');
	const changes = modelChanges(bare, with_);
	assert(changes.length === 1 && changes[0].numeric === false && /limit|measured/i.test(JSON.stringify(changes[0])), JSON.stringify(changes));
	const [a, b] = [bare, with_].map((m) => run(new Project(structuredClone(m)), {}));
	same([...a.t], [...b.t], 'the times of the run');
	a.outputs().forEach((o, i) => same([...a.series(o)], [...b.series(b.outputs()[i])], o.label));
});

test('a rename and a move reach what they are of, and an .eco file says it leaves them out', async () => {
	const raw = model([LIMIT, { ...LIMIT, of: 'Near.Dose [Cs-137]' }, DATA]);
	ed.renameBlock(raw, 'Lake', 'Pond');
	ed.renameBlock(raw, 'Near.Dose', 'Exposure');
	same(raw.references.map((r) => r.of), ['Near.Exposure', 'Near.Exposure [Cs-137]', 'Pond [I-129]'], 'after two renames');
	assert(!ed.modelWarnings(raw).some((w) => w.goto === 'references'), 'a renamed one is on the problem strip');
	const { report } = await exportEco(structuredClone(raw), {});
	assert(/limits and measured data/i.test(JSON.stringify(report)), 'an .eco file leaves them out and does not say so');
});

// --- the results against them --------------------------------------------------------------

test('a limit is on every series of its block, and the results are told by the highest and by all together', () => {
	const outputs = run(new Project(model()), {}).outputs();
	same(seriesOf(outputs, LIMIT).map((i) => outputs[i].label), ['Near.Dose [Cs-137]', 'Near.Dose [I-129]'], 'a block');
	same(seriesOf(outputs, { ...LIMIT, of: 'Near.Dose [I-129]' }).length, 1, 'a series');
	same(seriesOf(outputs, { ...DATA, of: 'Near.Dose' }), [], 'measured data are of a series');
	assert(indexOf('Near.Dose [I-129]') === 'I-129' && indexOf('Flow [a, b]') === 'a, b' && indexOf('Dose') === 'Dose');
	const t = [0, 1, 2, 3];
	same(againstLimit(t, [1, 3, 5, 2], 2.5), { most: 5, when: 2, share: 2, over: 2, from: 1, to: 2 }, 'over it twice');
	same(againstLimit(t, [NaN, 2.5, 1], 2.5), { most: 2.5, when: 1, share: 1, over: 0, from: null, to: null }, 'at it is not over it');
	assert(againstLimit(t, [NaN, NaN], 1) === null && againstLimit([], [], 1) === null);
	same([...added([[1, 2], [3, 4]])], [4, 6], 'added up');
	const how = { timeUnit: 'year' };
	const one = limitSays(10, t, [{ label: 'Dose [a]', unit: 'Sv', values: [1, 3, 5, 2] }], how);
	same(one, { text: 'At most 5 Sv at 2 year: 50 % of the limit.', over: false }, 'one series');
	const two = [{ label: 'Dose [a]', unit: 'Sv', values: [1, 3, 5, 2] }, { label: 'Dose [b]', unit: 'Sv', values: [1, 1, 6, 9] }];
	same(limitSays(10, t, two, how), { text: 'Highest of 2 is b, 9 Sv at 3 year: 90 % of the limit. '
		+ 'Both together come to 1.1 times the limit. Over it from 2 to 3 year.', over: true }, 'two that pass it together');
	// Of a sample, in how many realisations; and nothing of series in units that cannot be added.
	const odd = limitSays(10, t, [two[0], { ...two[1], unit: 'Bq' }], { ...how, sample: { over: 1, of: 40 } });
	assert(!/together/.test(odd.text) && / 1 of 40 realisations go over it \(2\.5 %\)\.$/.test(odd.text) && odd.over, odd.text);
	assert(/ None of 40 realisations go over it\.$/.test(limitSays(10, t, [two[0]], { ...how, sample: { over: 0, of: 40 } }).text));
	same([0.5, 1, 1.001, 0.999, 2, 0.001, 0, NaN, 1234567].map(shareSays), ['50 % of the limit', 'the limit itself', 'just over the limit',
		'just under the limit', '2 times the limit', '1,000 times below the limit', null, null, '1.230e+6 times the limit'], 'the shares');
});

test('in how many realisations a limit is passed is counted a realisation at a time', () => {
	// Three realisations at two times: one over it, one at it, one that failed.
	const values = Float64Array.of(1, 5, 2, 4, NaN, NaN);
	same([...everOver(values, 2, 3, 4)], [1, 2], 'over it at some time, of those that ran');
	same([...everOver(values, 2, 3, 0, [false, true, true])], [1, 1], 'of the picked ones');
	same([...sampleStatistic(values, 2, 3, { which: 'ever', limit: 1.5 })], [2, 2], 'asked for by name');
});

test('a model is compared with what was measured as a factor, by the bars, and in the unit', () => {
	const t = [0, 10, 20];
	const rows = compared([{ t: 10, v: 2, low: 1, high: 3 }, { t: 15, v: 6, low: 1, high: 2 }, { t: 30, v: 1, low: NaN, high: NaN }], t, [8, 4, 2]);
	same(rows.map((r) => [r.model, r.between]), [[4, false], [3, true], [null, true]], 'at each time, between two of the run, and outside it');
	const fit = fitOf(rows);
	assert(fit.points === 3 && fit.used === 2 && fit.between === 1 && fit.bars === 2 && fit.inside === 0, JSON.stringify(fit));
	near(fit.factor, 1, 1e-12, 'twice too much and half of it');
	near(fit.spread, Math.exp(Math.SQRT2 * Math.log(2)), 1e-12, 'the spread');
	assert(fit.within === 2 && fit.factors === 2, 'a factor of two is within a factor of two');
	near(fit.rms, Math.sqrt((4 + 9) / 2), 1e-12, 'in the unit');
	const says = fitSays(fit, { unit: 'Bq' });
	assert(says === 'On average the model is 1 times what was measured, give or take a factor of 2.67: within a factor of two at all 2 points. '
		+ 'It is inside 0 of 2 bars. Root mean square of the differences: 2.5495 Bq. 1 of its points is outside the run.', says);
	assert(fitSays(fitOf(compared([{ t: 99, v: 1, low: NaN, high: NaN }], t, [8, 4, 2])), { unit: '' }) === 'None of its points are at a time the run covers.');
	// Where a value is not above zero there is no factor to speak of.
	assert(!/times what was measured/.test(fitSays(fitOf(compared([{ t: 0, v: -1, low: NaN, high: NaN }], t, [8, 4, 2])), { unit: 'Bq' })));
});

test('points are typed or pasted one a line: a time and a value, and how far off it may be', () => {
	const cases = [
		['10 5.2\n20 4.9 0.5\n30\t4.1\t3.6\t4.8', [[10, 5.2], [20, 4.9, 4.4, 5.4], [30, 4.1, 3.6, 4.8]]],
		['10;5,2\n20;4,9;0,5', [[10, 5.2], [20, 4.9, 4.4, 5.4]]],
		['Time\tMeasured\r\n1\t2\r\n', [[1, 2]]],
	];
	for (const [text, want] of cases) same(asPoints(readPoints(text).points).map((p) => p.map((x) => Number(x.toPrecision(12)))), want, JSON.stringify(text));
	const odd = readPoints('Year\tBq\n1 2\nsoon\n3 4 5 2\n5');
	same([odd.heading, odd.bad, odd.points.length], ['Year\tBq', ['soon', '3 4 5 2', '5'], 1], 'what is no point');
	assert(pointsRead(odd, 'year') === '1 point, at 1 year. ‘Year\tBq’ is taken for a heading. '
		+ '3 lines are not a time and a value: ‘soon’, ‘3 4 5 2’, ‘5’.', pointsRead(odd, 'year'));
	// What the window shows for them is read back as they were.
	same(asPoints(readPoints(pointsText(DATA)).points), asPoints(pointsOf(DATA)), 'there and back');
});

test('results are saved at the times that were measured, beside those the model has', () => {
	const points = pointsOf({ points: [[5, 1], [10, 1], [5, 2], [-1, 1], [200, 1], [10 + 1e-9, 3]] });
	same(unsavedTimes(points, [0, 10, 100], 0, 100), [5], 'inside the run, not saved, and once');
	for (const spacing of ['linear', 'log', 'solver']) {
		const raw = model();
		raw.simulation.spacing = spacing;
		const before = [...new Project(structuredClone(raw)).timeGrid()];
		ed.saveAtTimesToo(raw, [33, 5]);
		const after = [...new Project(structuredClone(raw)).timeGrid()];
		assert([5, 33].every((x) => after.includes(x)), `${spacing}: ${after}`);
		if (spacing !== 'solver') assert(before.every((x) => after.some((y) => Math.abs(x - y) <= 1e-9 * Math.max(1, x))), `${spacing} lost times it had: ${before} | ${after}`);
	}
});

// --- a search aimed at them ---------------------------------------------------------------

test('measured points are the targets of a search, each at its own time and weighed by its bar', () => {
	const set = { of: 'Lake [I-129]', points: pointsOf({ points: [[5, 1, 0.5, 2], [20, 4, 2, 8], [30, 3, 1.5, 24], [40, 2], [500, 1]] }) };
	const { targets, outside } = measuredTargets(set, [], [0, 100]);
	same(targets.map((t) => [t.output, t.when, t.time, t.value, t.scale]), [5, 20, 30, 40].map((x, k) => ['Lake [I-129]', 'at', x, [1, 4, 3, 2][k], 'log']), 'one a point');
	assert(outside === 1, 'the point outside the run is not counted');
	same(targets.map((t) => t.weight), [1, 1, 0.25, 1], 'twice as wide counts a quarter');
	// None twice, and what is there already keeps what somebody has made of it.
	const there = [{ output: 'Lake [I-129]', when: 'at', time: '20', value: 9 }, { output: 'Lake [I-129]', when: 'peak', time: 5 }];
	same(measuredTargets(set, there, [0, 100]).targets.map((t) => t.time), [5, 30, 40], 'one that is there already');
	// One value that is not above zero, and none is compared as a factor.
	same(targetsFrom('A', pointsOf({ points: [[1, 0], [2, 5]] })).map((t) => t.scale), ['relative', 'relative'], 'a zero');
});

test('a search says what it lacks before it can be started', () => {
	const target = { output: 'Lake', when: 'end', time: 0, value: '2', weight: 1 };
	const may = { key: 'k', lower: 0.1, upper: '1' };
	assert(setupProblem({ targets: [target], variables: [may] }) === null);
	for (const [targets, variables, why] of [
		[[], [may], /^Every endpoint needs a value/], [[target], [], /something has to be allowed to vary/], [[{ ...target, value: ' ' }], [may], /^Every endpoint needs/],
		[[{ ...target, value: 'two' }], [may], /^‘two’ is not a number, at Lake\.$/], [[{ ...target, when: 'at', time: 'soon' }], [may], /^‘soon’ is not a number, at Lake\.$/],
		[[{ ...target, when: 'at', time: '' }], [may], /^Say at which day Lake is read\.$/], [[target], [{ ...may, lower: '1e' }], /^‘1e’ is not a number, at k\.$/],
		[[target], [{ ...may, upper: '' }], /^k needs both its bounds\.$/],
	]) assert(why.test(String(setupProblem({ targets, variables }, 'day'))), `${why}: ${setupProblem({ targets, variables }, 'day')}`);
});

test('a grid takes some more times in, and its own stay to the last bit', () => {
	const grid = Float64Array.of(0, 0.1 + 0.2, 1, 10);
	for (const none of [[], [0, 10, 1], [0.3], [1 + 1e-10, -1, 11, NaN]]) assert(withTimes(grid, none) === grid, JSON.stringify(none));
	same([...withTimes(grid, [5, 0.5, 5, 5 + 1e-10, 9])], [0, 0.1 + 0.2, 0.5, 1, 5, 9, 10], 'in order, and each once');
	assert(grid.length === 4, 'the grid handed in was changed');
});

test('a search reads a target at the target’s own time, whatever times the model saves', () => {
	// The lake empties at 0.03 a year, measured at two times no grid has.
	const targets = [10.34, 59.57].map((time) => ({ output: 'Lake [I-129]', when: 'at', time, value: Math.exp(-0.03 * time), scale: 'log' }));
	const variables = [{ key: 'k', lower: 1e-3, upper: 1, space: 'log' }];
	for (const spacing of ['linear', 'log', 'solver', 'both']) {
		const raw = model();
		raw.simulation.spacing = spacing;
		const got = calibrate(new Project(structuredClone(raw)), { targets, variables, method: 'nelder', maxEvals: 120 });
		assert(got.ok && got.matched, `${spacing}: ${JSON.stringify(got.targets)}`);
		near(got.values[0].value, 0.03, 1e-4, spacing);
	}
	// The times a run reports besides, and nothing else about it.
	const own = run(new Project(model()), { onGrid: true });
	const more = run(new Project(model()), { onGrid: true, system: own.system, alsoAt: [33, 50, 500] });
	same([...more.t], [0, 10, 20, 30, 33, 40, 50, 60, 70, 80, 90, 100], 'one more time');
	const lake = (r) => r.series(r.outputs().find((o) => o.label === 'Lake [I-129]'));
	same([...lake(more)].filter((_, i) => i !== 4), [...lake(own)], 'the others as they were');
	near(lake(more)[4], Math.exp(-0.05 * 33), 1e-5, 'and it is the model’s value then');
});

// --- on the chart -------------------------------------------------------------------------

test('a panel has the limits of its blocks and the data of its lines', () => {
	const outputs = [{ label: 'Dose [a]', block: 'Dose' }, { label: 'Dose [b]', block: 'Dose' }, { label: 'Lake [a]', block: 'Lake' }];
	const refs = readReferences({ references: [{ kind: 'limit', of: 'Dose', value: 1 }, { kind: 'limit', of: 'Lake [a]', value: 2 },
		{ kind: 'data', of: 'Dose [b]', points: [[1, 1]] }, { kind: 'data', of: 'Lake [a]', points: [[1, 1]] }] });
	const dose = { blocks: ['Dose'], lines: [{ outputs: [0, 1] }, { outputs: [0] }, { outputs: [1] }] };
	const got = panelRefs(refs, dose, [{ label: 'Total', output: null }, { label: 'a', output: 0 }, { label: 'b', output: 1 }], outputs);
	same([got.limits.map((l) => l.name), got.data.map((d) => [d.name, d.si, d.mark])], [['Limit on Dose'], [['Measured Dose [b]', 2, 0]]], 'the dose');
	const lake = panelRefs(refs, { blocks: ['Lake'], lines: [{ outputs: [2] }] }, [{ label: 'a', output: 2 }], outputs);
	same([lake.limits.map((l) => l.name), lake.data.map((d) => [d.si, d.mark])], [['Limit on Lake [a]'], [[0, 1]]], 'the lake, its own mark');
});

const COLOURS = {
	surface: '#fff', text: '#010203', muted: '#555', faint: '#888', grid: '#eee', axis: '#999', accent: '#00f', band: '#00f2',
	series: ['#a00', '#0a0', '#00a', '#aa0', '#0aa', '#a0a', '#444', '#888'],
};
/** A chart as far as painting goes, of one line from 1 to 5 over ten years. */
function chartWith(refs, more = {}) {
	const chart = Object.create(TimeChart.prototype);
	Object.assign(chart, {
		data: { t: new Float64Array(0), series: [] }, xLog: false, yLog: false, xLabel: 't', yLabel: 'y', hover: null, zoom: null, drag: null,
		mark: null, near: [], emphasis: null, draw: () => {}, _colors: () => COLOURS, ...more,
	});
	const t = Float64Array.from({ length: 11 }, (_, i) => i);
	chart.setData(t, [{ label: 'Dose', values: Float64Array.from(t, (x) => 1 + x * 0.4) }], { refs });
	return chart;
}
const painted = (chart, opts = { hover: false }) => {
	const svg = new SvgCanvas(600, 300);
	chart._paint(svg, 600, 300, opts);
	return svg.toSVG();
};
const texts = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

test('a limit is a dashed line in ink with its name on it, and the axis runs out to it while the lines keep a tenth', () => {
	const limit = (value, name = 'The permit') => ({ i: 0, name, value });
	const close = chartWith({ limits: [limit(8)], data: [] });
	assert(chartWith(null).window().yMax < 6 && close.window().yMax > 8 && close.window().yMax < 9, JSON.stringify(close.window()));
	const svg = painted(close);
	assert(texts(svg).includes('The permit  8'), JSON.stringify(texts(svg)));
	assert(/<path [^>]*stroke="#010203"[^>]*stroke-dasharray="[^"]+"/.test(svg), 'no dashed line in ink');
	// One far above would leave the line lying along the foot: named at the edge instead.
	const far = chartWith({ limits: [limit(8), limit(1e6, 'Far off')], data: [] });
	assert(far.window().yMax === close.window().yMax, JSON.stringify(far.window()));
	assert(texts(painted(far)).includes('↑ Far off  1e+6'), JSON.stringify(texts(painted(far))));
	// On a logarithmic axis a tenth of the height is a tenth of the decades.
	const log = chartWith({ limits: [limit(100)], data: [] }, { yLog: true });
	assert(log.window().yMax > 100, JSON.stringify(log.window()));
	assert(chartWith({ limits: [limit(0)], data: [] }, { yLog: true }).window().yMin > 0, 'a limit of zero on a logarithmic axis');
	// The legend and a picture's band name it too.
	same(close.refEntries(), [{ label: 'The permit  8', limit: true }], 'in the legend');
	assert(/The permit  8/.test(painted(close, { hover: false, legend: true }).split('</g>').pop() ?? '') || texts(painted(close, { hover: false, legend: true })).filter((x) => x === 'The permit  8').length === 2,
		'a picture with a legend does not name the limit in it');
});

test('measured points are hollow marks in the colour of their line, with bars, and an arrow where one is outside', () => {
	const data = (points, more = {}) => ({ limits: [], data: [{ i: 0, name: 'Sampling', points: pointsOf({ points }), si: 0, mark: 0, ...more }] });
	const marks = (svg) => [...svg.matchAll(/<path [^>]*fill="#fff"[^>]*stroke="#a00"[^>]*\/>|<path [^>]*stroke="#a00"[^>]*fill="#fff"[^>]*\/>/g)].length;
	const plain = painted(chartWith(null));
	const three = painted(chartWith(data([[2, 2], [4, 3, 2.5, 3.5], [6, 4]])));
	const hollow = (svg) => (svg.match(/A 4(?:\.\d+)? 4(?:\.\d+)? /g) ?? []).length;
	assert(marks(three) >= 3 || hollow(three) > hollow(plain), 'no marks');
	// A bar is one more stroke than a point without one.
	const bars = (svg) => (svg.match(/stroke-width="1\.25"/g) ?? []).length;
	assert(bars(three) === bars(plain) + 1, `${bars(three)} bars`);
	// Zoomed past a point: an arrowhead at the edge it is beyond, filled.
	const zoomed = chartWith(data([[4, 3]]));
	const before = (painted(zoomed).match(/fill="#a00"/g) ?? []).length;
	zoomed.zoom = { xMin: 0, xMax: 10, yMin: 4, yMax: 5 };
	assert((painted(zoomed).match(/fill="#a00"/g) ?? []).length > before, 'a point outside the window is nowhere');
	const entry = zoomed.refEntries()[0];
	assert(entry.label === 'Sampling' && entry.si === 0 && typeof entry.mark === 'string', JSON.stringify(entry));
});

test('the numbers of an axis have the digits its steps need, and long ones their room', () => {
	const said = (a, b) => tickTexts(linTicks(a, b), false);
	for (const [a, b] of [[9.9e-5, 1.05e-4], [1e6, 1.02e6], [123456, 123457], [0.5, 0.50002], [5000, 5000.02], [99990, 100010]]) {
		const got = said(a, b);
		assert(new Set(got).size === got.length && got.length > 2, `${a} to ${b}: ${got.join(' ')}`);
	}
	// None that says nothing, and one more in all of them where one of them needs it.
	same(said(0, 1e-4), ['0', '2e-5', '4e-5', '6e-5', '8e-5', '1e-4'], 'no more than the steps need');
	same(said(0, 5e-4).slice(0, 3), ['0', '1e-4', '2e-4'], 'whole ones');
	same(tickTexts([1e-4, 1.5e-4, 2e-4], false), ['1.0e-4', '1.5e-4', '2.0e-4'], 'a half between them');
	same(said(0, 200), ['0', '50', '100', '150', '200'], 'plain numbers');
	same(tickTexts([1000, 2000], false, 3), ['1', '2'], 'in a prefix');
	// The plot starts where the numbers and the title beside them end.
	const left = (values, more) => {
		const chart = chartWith(null, more);
		chart.setData(Float64Array.of(0, 1), [{ label: 'A', values: Float64Array.from(values) }]);
		return chart.tickRoom(new SvgCanvas(600, 300));
	};
	assert(left([0, 5]) === 62, `an ordinary chart starts at ${left([0, 5])}`);
	assert(left([1.00001e-4, 1.00009e-4]) > 72, `long numbers have ${left([1.00001e-4, 1.00009e-4])}`);
});
