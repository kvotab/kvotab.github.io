/**
 * A parameter sweep: which values a row comes to and what is said of them, how
 * the runs lie along it, that each run is the model at its value, and that a
 * value taken from it is written where a run reads it (../src/domain/sweep.js,
 * `sweepDesignFor` in ../src/sim/probabilistic.js, the worker's answers and
 * `takeValues` in ../src/domain/edit.js).
 *
 *   node test/run.js "^sweep"      the part the suite runs
 *
 * The two windows, with real keys, are
 * resources/tests/site/test-chrome-kompartment-sweep.py.
 */

import { readdirSync, readFileSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import * as qa from '../src/domain/qa.js';
import { shapeProblems, unknownKeys } from '../src/domain/modelshape.js';
import { probabilisticLogLines } from '../src/domain/runlog.js';
import {
	LEVEL, MOST_SECOND, MOST_VALUES, POINTS, SWEEP_STATS, SWEEP_STAT_LABEL, amongIts, axisValues, curvesApart, everyKey, inText, layOut, opensOn,
	readingOf, recordOf, rowOf, runsOf, sameNumber, saysAgainst, saysAt, saysMany, saysRun, saysSweep, saysValues, settingsAt, setupFrom, spreadOf,
	suggestAxis, sweepCells, sweepInputs, unsureOf, valuesAt,
} from '../src/domain/sweep.js';
import { variablesOf } from '../src/sim/calibrate.js';
import { runProbabilistic } from '../src/sim/probabilistic.js';
import { run } from '../src/sim/runner.js';
import { slices, stitch } from '../src/worker/prob-pool.js';
import { readNumber, readNumberList } from '../src/ui/readnum.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';
import { TimeChart } from '../src/ui/chart.js';

/** [name, fn] for the suite, which lends the worker it holds (`simWorker` in ./run.js). */
const TESTS = [];
export const withWorker = (simWorker) => TESTS.map(([name, fn]) => [name, () => fn({ simWorker })]);
const test = (name, fn) => TESTS.push([`sweep: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const same = (a, b, msg) => assert(json(a) === json(b), `${msg ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b)), `${msg}: ${a} against ${b}`);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const EXAMPLES = readdirSync(new URL('../examples/', import.meta.url)).filter((f) => f.endsWith('.json')).sort();
/** A model as the page has it once it is opened. */
const opened = (file) => {
	const raw = ed.migrateKeys(file);
	ed.materialiseShorthand(raw);
	return raw;
};
const example = (file) => opened(JSON.parse(src(`../examples/${file}`)));
const how = { read: readNumber, readList: readNumberList };
const row = (over) => ({ key: 'k', spacing: 'even', from: '0', to: '1', points: '3', list: '', ...over });
const values = (over, more = {}) => axisValues(row(over), { ...how, ...more });
const variable = (key, value, more = {}) => ({ key, name: key.split('[')[0], value, unit: '', ...more });

test('a number is written as it would be typed, with a power of ten where that is shorter, and reads back as itself', () => {
	for (const [v, text] of [
		[0, '0'], [1, '1'], [0.001, '0.001'], [0.0277, '0.0277'], [0.0000277, '2.77e-5'], [0.0002, '2e-4'], [-0.0002, '-2e-4'],
		[0.0001345, '1.345e-4'], [99999, '99999'], [100000, '1e5'], [150000, '1.5e5'], [123456, '123456'], [1234567.5, '1234567.5'],
		[3e12, '3e12'], [-1e9, '-1e9'], [1e300, '1e300'], [NaN, 'NaN'], [Infinity, 'Infinity'],
	]) same(inText(v), text, `${v}`);
	let seed = 7;
	for (let i = 0; i < 4000; i++) {
		seed = (seed * 16807) % 2147483647;
		const v = Number(((seed / 2147483647) * 10 ** ((i % 40) - 20)).toPrecision(1 + (i % 17)));
		assert(Number(inText(v)) === v && readNumber(inText(v)) === v, `${v} is written ${inText(v)}`);
		assert(inText(v).length <= String(v).length, `${inText(v)} is longer than ${v}`);
	}
});

test('what can be swept: each value of each parameter, and before those of one with several all of them at once', () => {
	const inputs = sweepInputs([
		variable('porosity', 0.3, { unit: '-' }),
		variable('Kd[I-129]', 0.5, { unit: 'm3/kg', spec: { kind: 'unif' } }), variable('Kd[Cs-137]', -2, { unit: 'm3/kg' }),
		variable('none[a]', 0), variable('none[b]', 0),
		variable('share[a]', 0.25), variable('share[b]', 0.5, { unit: 'fraction' }),
	]);
	same(inputs.map((i) => [i.key, i.label, i.every, i.count, i.value, i.unit]), [
		['porosity', 'porosity', false, 1, 0.3, '-'],
		['every Kd', 'Kd, every index at once', true, 2, 1, ''],
		['Kd[I-129]', 'Kd[I-129]', false, 1, 0.5, 'm3/kg'], ['Kd[Cs-137]', 'Kd[Cs-137]', false, 1, -2, 'm3/kg'],
		// By a factor, nothing but zeros stays nothing but zeros.
		['none[a]', 'none[a]', false, 1, 0, ''], ['none[b]', 'none[b]', false, 1, 0, ''],
		['every share', 'share, every index at once', true, 2, 1, ''],
		['share[a]', 'share[a]', false, 1, 0.25, ''], ['share[b]', 'share[b]', false, 1, 0.5, 'fraction'],
	]);
	// A number of at most one without a unit may be a share, and goes no further than one; all of them at once until the largest is there.
	same(inputs.map((i) => (Number.isFinite(i.top) ? i.top : 'any')), [1, 'any', 'any', 'any', 1, 1, 2, 1, 1]);
	assert(inputs[2].spec?.kind === 'unif' && inputs[3].spec === null && inputs[1].spec === null, 'the distribution is not the input’s own');
	// Two that are the same number, in part or in whole, are not moved apart.
	const [porosity, all, one, other] = inputs;
	assert(!sameNumber(porosity, all) && !sameNumber(one, other) && sameNumber(one, one) && sameNumber(all, one) && sameNumber(other, all), 'the same number');
	for (const file of EXAMPLES) {
		const vars = variablesOf(example(file));
		const of = sweepInputs(vars);
		same(of.filter((i) => !i.every).map((i) => i.key), vars.map((v) => v.key), `${file}: not every value of every parameter`);
		assert(new Set(of.map((i) => i.key)).size === of.length && new Set(of.map((i) => i.label)).size === of.length, `${file}: two inputs have one name`);
		for (const i of of.filter((x) => x.every)) {
			assert(i.count === vars.filter((v) => v.name === i.name).length && i.count > 1, `${file}: ${i.label} is of ${i.count}`);
		}
	}
});

test('a row begins over the distribution, or with a decade either side of the model’s value', () => {
	const begun = (input) => { const a = suggestAxis(input); return [a.from, a.to, a.spacing]; };
	const of = (key, value, more) => sweepInputs([variable(key, value, more)])[0];
	const unif = (min, max) => ({ spec: { kind: 'unif', params: { min, max } } });
	same(begun(of('k', 2, { unit: 'm' })), ['0.2', '20', 'factor']);
	same(begun(of('k', 0.0002, { unit: '1/year' })), ['2e-5', '0.002', 'factor']);
	same(begun(of('k', 0.3, { unit: '-' })), ['0.03', '1', 'factor'], 'a share');
	same(begun(of('k', 0.3, { unit: 'm' })), ['0.03', '3', 'factor']);
	same(begun(of('k', -4, { unit: 'm' })), ['-8', '0', 'even']);
	same(begun(of('k', 0)), ['0', '1', 'even']);
	// The 1st and the 99th percentile: by factors where they are a decade apart or more.
	same(begun(of('k', 3, unif(1, 5))), ['1.04', '4.96', 'even']);
	same(begun(of('k', 3, unif(0, 100))), ['1', '99', 'factor']);
	same(begun(of('k', 3, unif(-100, 100))), ['-98', '98', 'even']);
	// A distribution that is one number spans nothing: the value's own decades.
	same(begun(of('k', 3, { unit: 'm', ...unif(3, 3) })), ['0.3', '30', 'factor']);
	same(begun(sweepInputs([variable('w[a]', 0.25), variable('w[b]', 0.5)])[0]), ['0.1', '2', 'factor'], 'shares at once');
	same(begun(sweepInputs([variable('w[a]', 40), variable('w[b]', 0.5)])[0]), ['0.1', '10', 'factor']);
	assert(suggestAxis(of('k', 2)).points === String(POINTS) && suggestAxis(of('k', 2), 3).points === '3', 'how many values');
	// Of every parameter there is in the examples, a row that can be run at once.
	let n = 0;
	for (const file of EXAMPLES) {
		const setup = { rows: [{}, {}] };
		for (const input of sweepInputs(variablesOf(example(file)))) {
			for (const [k, many, most] of [[0, 11, MOST_VALUES], [1, 3, MOST_SECOND]]) {
				const got = axisValues(rowOf(setup, k, input), { ...how, most });
				assert(got.why === '' && got.values.length === many, `${file}, ${input.label}: ${got.why || got.values.length}`);
				assert(got.values.every((v, i) => !i || v > got.values[i - 1]), `${file}, ${input.label}: not in order`);
			}
			n += 1;
		}
	}
	assert(n > 100, `${n} inputs were looked at`);
});

test('a row is by equal factors, evenly or as it was typed, smallest first, its ends what was typed and the rest rounded', () => {
	same(values({ from: '0', to: '1', points: '5' }).values, [0, 0.25, 0.5, 0.75, 1]);
	same(values({ spacing: 'factor', from: '0.1', to: '10', points: '5' }).values, [0.1, 0.316, 1, 3.16, 10]);
	same(values({ spacing: 'factor', from: '0.1', to: '10', points: '11' }).values, [0.1, 0.158, 0.251, 0.398, 0.631, 1, 1.58, 2.51, 3.98, 6.31, 10]);
	// From the larger end, both below zero, and typed with a comma.
	same(values({ from: '1', to: '0', points: '3' }).values, [0, 0.5, 1]);
	same(values({ spacing: 'factor', from: '-10', to: '-0,1', points: '3' }).values, [-10, -1, -0.1]);
	same(values({ spacing: 'list', list: '3; 0,5 20\n0.5\t1e-3 100 -7' }).values, [-7, 0.001, 0.5, 3, 20, 100], 'a list');
	// The ends keep every figure they were typed with, the others as many as tell them apart.
	const close = values({ from: '1.0000012345', to: '1.0000045678', points: '4' }).values;
	assert(close[0] === 1.0000012345 && close[3] === 1.0000045678 && new Set(close).size === 4, json(close));
	for (const [from, to, points] of [[0.0003, 17.25, 23], [1, 1.01, 40], [5e-9, 4e11, 200], [2, 3, 2]]) {
		for (const spacing of ['factor', 'even']) {
			const got = values({ spacing, from: String(from), to: String(to), points: String(points) }).values;
			assert(got.length === points && got[0] === from && got[points - 1] === to, `${spacing} ${from} to ${to}: ${got.length}`);
			for (let i = 1; i < points; i++) {
				const f = i / (points - 1);
				const exact = spacing === 'even' ? from + (to - from) * f : from * (to / from) ** f;
				const gap = got[i] - got[i - 1];
				assert(gap > 0 && Math.abs(got[i] - exact) <= 0.011 * gap, `${spacing} ${from} to ${to}, value ${i}: ${got[i]} for ${exact}`);
			}
		}
	}
});

test('a row that comes to nothing says why, in words, and one of too many does too', () => {
	const why = (over, more) => { const got = values(over, more); assert(!got.values.length, `${json(over)} has values`); return got.why; };
	same(why({ from: 'ten' }), '“ten” is not a number.');
	same(why({ to: '' }), 'Say where the values end.');
	same(why({ from: '  ' }), 'Say where the values begin.');
	same(why({ from: '1', to: '1.0' }), 'The values begin and end at the same place.');
	for (const points of ['1', '0', '2.5', '', 'many', '201', '-3']) same(why({ points }), 'From 2 to 200 values can be run.', points);
	same(why({ points: '9' }, { most: MOST_SECOND }), 'From 2 to 8 values can be run.');
	for (const [from, to] of [['0', '5'], ['-1', '5'], ['-5', '0']]) assert(/^Equal factors need both ends on the same side of zero/.test(why({ spacing: 'factor', from, to })), `${from} to ${to}`);
	same(why({ spacing: 'list', list: '1 two 3' }), '“two” is not a number.');
	same(why({ spacing: 'list', list: '' }), 'Type two values or more.');
	same(why({ spacing: 'list', list: '4 4,0 4e0' }), 'Type two values or more.', 'one value three times');
	same(why({ spacing: 'list', list: Array.from({ length: 1200 }, (_, i) => i).join(' ') }), 'At most 200 values can be run, and these are 1,200.');
	assert(values({ spacing: 'list', list: Array.from({ length: 200 }, (_, i) => i).join(' ') }).values.length === 200 && values({ points: '200' }).values.length === 200, 'as many as can be run');
});

test('the window begins with the parameter selected, or with what was swept last, and each input has its row as it was left', () => {
	const inputs = sweepInputs([variable('a', 1), variable('b[x]', 2), variable('b[y]', 3), variable('c', 4)]);
	const by = (key) => inputs.find((i) => i.key === key);
	same(setupFrom(inputs).keys, ['a'], 'the first there is');
	same(setupFrom(inputs, { prefer: 'c' }).keys, ['c']);
	same(setupFrom(inputs, { prefer: 'b' }).keys, ['every b'], 'one with several values');
	// As it was left, on this page: the other rows kept too, unless another parameter is meant.
	const last = setupFrom(inputs, { prefer: 'c' });
	rowOf(last, 0, by('c')).to = '77';
	last.keys.push('b[x]');
	rowOf(last, 1, by('b[x]')).points = '5';
	same(setupFrom(inputs, { last }).keys, ['c', 'b[x]']);
	same(setupFrom(inputs, { last, prefer: 'c' }).keys, ['c', 'b[x]'], 'the one selected is what it was over');
	same(setupFrom(inputs, { last, prefer: 'a' }).keys, ['a'], 'another is selected');
	assert(rowOf(last, 0, by('c')).to === '77' && rowOf(last, 1, by('b[x]')).points === '5', 'a row is not as it was left');
	assert(rowOf(last, 1, by('c')).to !== '77', 'the first input’s row is the second’s');
	// From the file: what it was over, how the row was typed, and nothing the model no longer has.
	const axes = [{ key: 'b[y]', spacing: 'factor', from: '0,03', to: '30', points: '7' }, { key: 'a', spacing: 'list', list: '1 2 4' }]
		.map((r) => { const typed = row(r); return { row: typed, values: axisValues(typed, how).values }; });
	const record = recordOf(axes, readNumber);
	same(record, { axes: [{ of: 'b[y]', spacing: 'factor', from: 0.03, to: 30, points: 7 }, { of: 'a', values: [1, 2, 4] }] });
	const back = setupFrom(inputs, { record: JSON.parse(json(record)) });
	same(back.keys, ['b[y]', 'a']);
	back.keys.forEach((key, n) => same(axisValues(rowOf(back, n, by(key)), how).values, axes[n].values, `${key} from the file`));
	same(setupFrom(inputs, { record: { axes: [{ of: 'gone', values: [1, 2] }, { of: 'c', from: 1 }] } }).keys, ['c'], 'a parameter the model no longer has');
	same(setupFrom(inputs, { record: { axes: [{ of: 'every b', values: [1, 2] }, { of: 'b[x]', values: [1, 2] }] } }).keys, ['every b'], 'the same number twice');
	for (const bad of [null, {}, { axes: 'a' }, { axes: [null, 3, {}] }, { axes: [] }]) same(setupFrom(inputs, { record: bad }).keys, ['a'], json(bad));
	// A record without an end is a row to be filled in, and no error.
	assert(axisValues(rowOf(setupFrom(inputs, { record: { axes: [{ of: 'c', from: 1 }] } }), 0, by('c')), how).why === 'Say where the values end.');
});

test('the runs go through the first input’s values at each of the second’s, after one of the model as it is', () => {
	const axes = [{ key: 'a', name: 'a', every: false, values: [1, 2, 3] }, { key: everyKey('b'), name: 'b', every: true, values: [0.5, 2] }];
	assert(runsOf([axes[0]]) === 4 && runsOf(axes) === 7);
	same(Array.from({ length: 7 }, (_, i) => valuesAt(axes, i)), [null, [1, 0.5], [2, 0.5], [3, 0.5], [1, 2], [2, 2], [3, 2]]);
	same(settingsAt(axes, [3, 0.5], [variable('a', 9), variable('b[x]', 4), variable('b[y]', 10), variable('c', 1)]),
		[{ key: 'a', value: 3 }, { key: 'b[x]', value: 2 }, { key: 'b[y]', value: 5 }], 'what a point is, written into the model');
	// And in words.
	same([0, 1, 6].map((i) => saysRun(axes, i)), ['the model’s own values', 'a = 1, b × 0.5', 'a = 3, b × 2']);
	same(saysAt({ key: 'Kd[I-129]', every: false }, 0.00002), 'Kd[I-129] = 2e-5');
	same([saysMany(axes[0]), saysMany(axes[1])], ['3 values of a', '2 factors on b']);
	same([saysSweep([axes[0]]), saysSweep(axes)], ['3 values of a', '3 values of a, for each of 2 factors on b']);
	same([saysAgainst([axes[0]]), saysAgainst(axes), saysAgainst([axes[1]])], ['a', 'a, for each of 2 factors on b', 'b, every index at once']);
	same(saysValues([1, 2, 3, 4, 5, 6, 7]), '1, 2, 3, 4, 5, 6, 7');
	same(saysValues([0.00001, 2, 3, 4, 5, 6, 7, 1e8]), '1e-5, 2, 3, 4 … 7, 1e8');
});

test('the model’s own value is a point of the line where it falls inside the row, and is not drawn beside a value it equals', () => {
	const one = (list, own) => layOut([{ values: list }], [own]);
	same(one([1, 2, 4], 3), { x: [1, 2, 3, 4], own: 2, lines: [{ value: null, runs: [1, 2, 0, 3] }] }, 'between two');
	same(one([1, 2, 4], 2), { x: [1, 2, 4], own: 1, lines: [{ value: null, runs: [1, 2, 3] }] }, 'at one');
	assert(one([0.1, 0.2, 0.3], 0.1 + 0.2).own === 2 && one([0.1, 0.2, 0.3], 0.1 + 0.2).x.length === 3, 'what arithmetic leaves makes a second point');
	for (const own of [0.5, 9]) same(one([1, 2, 4], own), { x: [1, 2, 4], own: -1, lines: [{ value: null, runs: [1, 2, 3] }] }, 'outside');
	same(one([0, 1], 0).own, 0, 'zero');
	// With a second input there is a line for each of its values, and no run 0 in any.
	same(layOut([{ values: [1, 2, 4] }, { values: [10, 20] }], [3, 10]),
		{ x: [1, 2, 4], own: -1, lines: [{ value: 10, runs: [1, 2, 3] }, { value: 20, runs: [4, 5, 6] }] });
	assert(layOut([{ values: [1, 2, 4] }, { values: [10, 20] }], [4, 10]).own === 2, 'the row of the model’s own value is not marked');
});

test('an output is drawn among the other indices of its material, or else of its longest list', () => {
	const outs = [];
	const add = (block, dims, index, nuclide = null) => outs.push({ block, dims, index, nuclide, label: `${block} [${index?.join(', ')}]` });
	for (const o of ['Lake', 'Mire', 'Forest']) for (const n of ['I-129', 'Cs-137']) add('Water', ['Radionuclides', 'Object'], [n, o], n);
	for (const n of ['I-129', 'Cs-137']) add('Dose', ['Radionuclides'], [n], n);
	add('Total', [], null);
	for (const o of ['Lake', 'Mire', 'Forest']) add('One', ['Radionuclides', 'Object'], ['I-129', o], 'I-129');
	add('Alone', ['Radionuclides'], ['I-129'], 'I-129');
	const at = (label) => outs.findIndex((o) => o.label === label);
	const names = (label) => { const got = amongIts(outs, at(label)); return got && [got.list, got.indices.map((i) => outs[i].index.join())]; };
	same(names('Water [Cs-137, Mire]'), ['Radionuclides', ['I-129,Mire', 'Cs-137,Mire']], 'the nuclides, at its object');
	same(names('Dose [I-129]'), ['Radionuclides', ['I-129', 'Cs-137']]);
	same(names('One [I-129, Mire]'), ['Object', ['I-129,Lake', 'I-129,Mire', 'I-129,Forest']], 'one nuclide: the other list');
	assert(amongIts(outs, at('Alone [I-129]')) === null && amongIts(outs, outs.findIndex((o) => o.block === 'Total')) === null, 'one beside nothing');
});

test('a run is read for its peak, when that came, its end, its lowest or a time', () => {
	const t = [0, 10, 20, 30];
	const curves = Float64Array.from([1, 5, 5, 2, 3, 2, 1, 0, NaN, NaN, NaN, NaN]);
	const read = (i) => Object.fromEntries(SWEEP_STATS.map((stat) => [stat, readingOf(curves, t, i, stat, 2)]));
	same(read(0), { max: 5, when: 10, final: 2, min: 1, at: 5 }, 'the first time it was at its peak');
	same(read(1), { max: 3, when: 0, final: 0, min: 0, at: 1 });
	assert(Object.values(read(2)).every(Number.isNaN), `a run that failed has numbers: ${json(read(2))}`);
	assert(SWEEP_STATS.every((s) => SWEEP_STAT_LABEL[s]) && SWEEP_STATS[0] === 'max', 'a reading has no name');
	same(sweepCells('k (1/year)', [0.00002, 1], [{ label: 'A, x', values: [1.5, NaN] }, { label: 'B', values: [1e-9, 3] }]),
		[['k (1/year)', 'A, x', 'B'], ['0.00002', '1.5', '1e-9'], ['1', '', '3']], 'for a file');
	// The curves over time are laid out by a run's own times, which are no list.
	same(sweepCells('Time (year)', Float64Array.of(0, 0.5), [{ label: 'A', values: Float64Array.of(1, 2) }]), [['Time (year)', 'A'], ['0', '1'], ['0.5', '2']], 'the curves for a file');
});

test('a line is level to five figures, and how far the curves of an output go is a share of its largest', () => {
	const level = (values) => spreadOf(values) <= LEVEL;
	assert(level([5, 5, 5]) && level([0, 0]) && level([3e12, 3e12 * (1 + 9e-6), NaN]) && level([-2, -2.00001]), 'level');
	assert(!level([3e12, 3e12 * (1 + 2e-5)]) && !level([0, 1e-30]) && !level([5]) && !level([NaN, 5]) && !level([-1, 1]), 'not level');
	near(spreadOf([4, 5, NaN, 2]), 0.6, 1e-12);
	near(spreadOf([-1, 1]), 2, 1e-12);
	// Three runs of four times each: 7 at the most, at its first time, and 3 apart at its second. The one that failed is no run.
	const curves = [7, 1, 0, 1e-9, 7, 4, 0, 3e-9, NaN, NaN, NaN, NaN];
	near(curvesApart(curves, 4), 3 / 7, 1e-12, 'as far as they go apart anywhere');
	near(curvesApart(Float64Array.from([-7, 1, -7, 1.7]), 2), 0.1, 1e-12, 'below zero');
	assert(curvesApart([0, 0, 0, 0], 2) === 0 && curvesApart([NaN, NaN], 1) === 0 && curvesApart([3, 1, NaN, NaN], 2) === 0, 'where there is nothing to go by');
	// The solver's own part of it.
	same([1e-3, 1e-6, 1e-8, undefined].map(unsureOf).map((v) => Number(v.toPrecision(3))), [0.01, 1e-5, LEVEL, LEVEL]);
});

test('an answer opens on what was meant where the input moves it, or else on another that it does', () => {
	const on = (apart, unsure = 1e-5, meant = 0) => opensOn(meant, (moves) => apart.map((_, k) => k).slice(1).find(moves), (k) => apart[k], unsure);
	const said = [
		on([0.5, 0.9]), on([0, 0.2, 0.9]),        // what was meant; the first of the others
		on([0.002, 0.004, 0.3]),                  // one that moves a little gives way to one that moves,
		on([0.002, 0.004]), on([0, 0, 0.002]),    // but not to another that moves as little, unless it does not move at all
		on([0, 0]), on([0.004, 0.005], 0.01),     // where nothing moves, or nothing that the solver could not have done
		on([0.02, 0, 0.3], 0.05), on([0.02, 0, 0.04], 0.05), // a loose one can do as much as this
	];
	same(said, [0, 1, 2, 0, 2, 0, 0, 2, 0]);
});

/** The axes of a sweep of a model, as the window makes them of the rows it begins with. */
function axesOf(raw, keys, list = null) {
	const inputs = sweepInputs(variablesOf(raw));
	return keys.map((key, n) => {
		const input = inputs.find((i) => i.key === key);
		assert(input, `no input ${key}`);
		return { key, name: input.name, every: input.every, unit: input.unit, spacing: 'factor', values: list?.[n] ?? axisValues(suggestAxis(input, 3), how).values };
	});
}

/** How far the runs of a sweep are from the model run on its own with each value written into it, as a share of each peak. */
function apart(raw, axes, swept) {
	const vars = variablesOf(raw);
	let worst = 0;
	for (let i = 0; i < swept.iterations; i++) {
		const copy = structuredClone(raw);
		const at = valuesAt(axes, i);
		if (at) ed.takeValues(copy, settingsAt(axes, at, vars));
		const alone = run(copy);
		const outs = new Map(alone.outputs().map((o) => [o.label, o]));
		swept.outputs.forEach((o, k) => {
			const one = alone.series(outs.get(o.label));
			const T = swept.t.length;
			let peak = 0;
			for (let j = 0; j < T; j++) peak = Math.max(peak, Math.abs(one[j]));
			for (let j = 0; j < T; j++) worst = Math.max(worst, Math.abs(swept.values[k][i * T + j] - one[j]) / (peak || 1));
		});
	}
	return worst;
}

test('each run of a sweep is the model run with the value written into it, and the first is the model as it is', () => {
	const bio = example('biosphere.json');
	const keep = (name) => name === 'Dose' || name === 'Well';
	for (const keys of [['geoTransit'], ['every Kd'], ['Kd[I-129]', 'every leachRate']]) {
		const axes = axesOf(bio, keys);
		const swept = runProbabilistic(structuredClone(bio), { sweep: { axes }, keep });
		assert(swept.iterations === runsOf(axes) && swept.stats.failed === 0 && swept.stats.sweep.axes.length === keys.length, json(swept.stats));
		const far = apart(bio, axes, swept);
		assert(far < 1e-9, `${keys.join(' and ')}: ${far.toExponential(2)} of a peak from the model at the values`);
	}
	// What the model has of each: the value, or a factor of one.
	const axes = axesOf(bio, ['Kd[I-129]', 'every leachRate']);
	const { own } = runProbabilistic(structuredClone(bio), { sweep: { axes }, keep }).stats.sweep;
	same(own, [variablesOf(bio).find((v) => v.key === 'Kd[I-129]').value, 1]);
	// One the model does not have is refused by name.
	let said = '';
	try { runProbabilistic(structuredClone(bio), { sweep: { axes: [{ key: 'Kd[X-1]', name: 'Kd', every: false, values: [1, 2] }] } }); } catch (e) { said = e.message; }
	same(said, 'The sweep is over Kd[X-1], and the model has no such parameter.');
	// A parameter with a value per scenario is moved in the scenario that runs.
	const sc = example('scenarios.json');
	for (const name of ed.scenarioNames(sc)) {
		ed.setScenario(sc, name);
		const several = variablesOf(sc);
		for (const v of several.slice(0, 3)) {
			const over = axesOf(sc, [v.key]);
			const far = apart(sc, over, runProbabilistic(structuredClone(sc), { sweep: { axes: over } }));
			assert(far < 1e-9, `${v.key} in ${name}: ${far.toExponential(2)} of a peak from the model at the values`);
		}
	}
});

test('a sweep shared out over workers is the same sweep, to the last bit', () => {
	const bio = example('biosphere.json');
	const opts = { sweep: { axes: axesOf(bio, ['geoTransit', 'every Kd']) }, keep: (name) => name === 'Dose' };
	const whole = runProbabilistic(structuredClone(bio), opts);
	const joined = stitch(slices(whole.iterations, 4).map((range) => runProbabilistic(structuredClone(bio), { ...opts, range })), whole.iterations);
	assert(whole.iterations === 10 && whole.values.every((v, s) => v.every((x, i) => Object.is(x, joined.values[s][i]))), 'four workers gave another answer');
});

/** A compartment emptied at a rate: a negative one of a thousand blows up, and the run fails. */
const emptying = (rate) => opened({
	name: 'Emptying',
	simulation: { start_time: 0, end_time: 50, output_points: 6, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12, time_unit: 'year' },
	parameters: [{ name: 'k', unit: '1/year', value: rate, index_lists: [] }, { name: 'idle', value: 1, index_lists: [] }],
	compartments: [{ name: 'A', initial: '1', unit: 'Bq', index_lists: [] }],
	transfers: [{ name: 'out', from: 'A', to: null, rate: 'k', index_lists: [] }],
	expressions: [{ name: 'Twice', equation: 'A * 2 * idle', unit: 'Bq', index_lists: [] }],
});

test('a run that does not finish is counted and called by its value, wherever in the row it is', () => {
	const m = emptying(0.03);
	const at = (list, more = {}) => runProbabilistic(structuredClone(m), { sweep: { axes: axesOf(m, ['k'], [list]) }, ...more });
	const swept = at([-3000, -2000, -1000, 0.02, 0.05]);
	assert(swept.iterations === 6 && swept.stats.failed === 3, json(swept.stats.failed));
	same([...swept.ran], [1, 0, 0, 0, 1, 1]);
	assert(/^at k = -3000: /.test(swept.stats.trouble[0]) && swept.stats.trouble.length === 3, json(swept.stats.trouble));
	const A = swept.outputs.findIndex((o) => o.block === 'A');
	const end = (i) => readingOf(swept.values[A], swept.t, i, 'final', 0);
	near(end(0), Math.exp(-0.03 * 50), 1e-6, 'the model’s own run');
	near(end(5), Math.exp(-0.05 * 50), 1e-6, 'the last');
	assert([1, 2, 3].every((i) => Number.isNaN(end(i))), 'a run that failed has numbers');
	// A slice of nothing but those that fail is an answer too: a sample gives the model up after three.
	const slice = at([-5000, -4000, -3000, -2000, -1000, 0.05], { range: { from: 1, to: 6 } });
	assert(slice.stats.failed === 5 && [...slice.ran].every((r) => !r), json([...slice.ran]));
});

test('a value is written where a run reads it, whatever the parameter is indexed by, and nothing else moves', () => {
	let n = 0;
	for (const file of EXAMPLES) {
		const raw = example(file);
		const names = ed.scenarioNames(raw);
		for (const name of names.length ? names : [null]) {
			if (name) ed.setScenario(raw, name);
			const before = variablesOf(raw);
			// Every other one, to a number of its own: the rest have to stay.
			const moved = before.filter((_, i) => i % 2 === 0).map((v, i) => ({ key: v.key, value: 3 + i / 1024 }));
			const want = new Map(moved.map((v) => [v.key, v.value]));
			const copy = structuredClone(raw);
			same(ed.takeValues(copy, moved), moved.length, `${file}: how many were written`);
			for (const v of variablesOf(copy)) {
				const should = want.get(v.key) ?? before.find((b) => b.key === v.key).value;
				assert(Object.is(v.value, should), `${file}${name ? `, ${name}` : ''}: a run reads ${v.value} of ${v.key}, and not ${should}`);
				n += 1;
			}
			// In another scenario nothing has moved but what is the same there: what is indexed by the scenarios keeps its own.
			const other = names.find((x) => x !== name);
			if (!other) continue;
			for (const p of [raw, copy]) ed.setScenario(p, other);
			const per = new Set((raw.parameters ?? []).filter((p) => ed.effectiveDims(raw, p).some((d) => ed.isScenarioDim(raw, d))).map((p) => p.name));
			const there = new Map(variablesOf(raw).map((v) => [v.key, v.value]));
			const byName = new Set(moved.map((v) => v.key.split('[')[0]).filter((x) => per.has(x)));
			assert(!per.size || byName.size, `${file}: no parameter by scenario was moved`);
			for (const v of variablesOf(copy)) if (byName.has(v.name)) assert(Object.is(v.value, there.get(v.key)), `${file}: ${v.key} moved in ${other} too`);
		}
	}
	assert(n > 100, `${n} values were looked at`);
	const m = emptying(0.03);
	// As a number, which is what a number typed into the model is: a text would be an edit of its form as well.
	const typed = structuredClone(m);
	ed.takeValues(typed, [{ key: 'k', value: 0.07 }]);
	assert(typed.parameters.find((p) => p.name === 'k').value === 0.07, json(typed.parameters));
	assert(ed.takeValues(m, [{ key: 'gone', value: 1 }, { key: 'k[I-129]', value: 1 }, { key: 'A', value: 1 }]) === 0 && variablesOf(m)[0].value === 0.03,
		'something was written for a parameter the model does not have');
});

test('the values of a sweep are refused whole where a parameter among them is locked', () => {
	const m = emptying(0.03);
	m.simulation.qa = true;
	qa.record(m.parameters[1], { status: 'approved', reviewer: 'A. Reviewer', at: '2026-12-25T00:00:00Z' });
	assert(qa.setLocked(m.parameters[1], true), 'it could not be locked');
	const before = json(m);
	let why = null;
	try { ed.takeValues(m, [{ key: 'k', value: 1 }, { key: 'idle', value: 2 }]); } catch (e) { why = e; }
	assert(why?.name === 'EditError' && /idle/.test(why.message), `${why}`);
	same(json(m), before, 'half of it was written');
	assert(ed.takeValues(m, [{ key: 'k', value: 1 }]) === 1, 'one that is not locked is refused with it');
});

test('what a file keeps of a sweep is known to the check of its form, and what a run log says of one is its values', () => {
	const m = emptying(0.03);
	m.simulation.sweep = recordOf([{ row: row({ spacing: 'factor', from: '0.01', to: '1', key: 'k' }), values: [0.01, 0.1, 1] }, { row: row({ spacing: 'list', key: 'idle' }), values: [1, 2] }], readNumber);
	same(shapeProblems(m), [], 'the form');
	same(unknownKeys(m).map((p) => p.key), [], 'the keys');
	assert(shapeProblems({ ...m, simulation: { sweep: { axes: 'k' } } }).length === 1, 'a sweep of another form is let through');
	const axes = [{ key: 'k', name: 'k', every: false, values: [0.01, 0.1, 1] }, { key: 'every b', name: 'b', every: true, values: [1, 2] }];
	const lines = probabilisticLogLines({ iterations: 7, stats: { sweep: { axes, own: [0.03, 1] }, ms: 1500, failed: 1, trouble: ['at k = 1, b × 2: the step size came to nothing'] } });
	same(lines, ['', 'parameter sweep', '  runs: 7', '  of: 3 values of k, for each of 2 factors on b', '  k: 0.01, 0.1, 1', '  factors on b: 1, 2',
		'  wall clock: 1.5 s', '  failed runs: 1', '    at k = 1, b × 2: the step size came to nothing']);
});

test('the worker answers for the output the chart is about, or for one the input reaches, and for others without running anything', async ({ simWorker }) => {
	const m = emptying(0.03);
	const worker = await simWorker();
	await worker.alone(async (ask) => {
		const swept = async (id, key, more = {}) => {
			const got = await ask({ type: 'sweep', id, project: structuredClone(m), sweep: { axes: axesOf(m, [key], [[0.01, 0.02, 0.05]]) }, stat: 'max', at: 0, wantLabel: null, ...more });
			return got.find((x) => x.type === 'sweep') ?? got.find((x) => x.type === 'error');
		};
		const one = await swept(7101, 'k');
		const label = (a) => one.outputs[a.indices[0]].label;
		assert(one.points === 4 && one.answer.y[0].length === 4 && label(one.answer) === 'A' && !('meant' in one.answer), json(one.answer));
		assert(label((await swept(7102, 'k', { wantLabel: 'Twice' })).answer) === 'Twice', 'not the line of the chart');
		assert(label((await swept(7103, 'k', { wantLabel: 'gone' })).answer) === 'A', 'a line the runs did not keep');
		// Nothing on the chart: what a chart of the model would open on, which is its endpoints.
		const named = structuredClone(m);
		named.simulation.endpoints = ['Twice'];
		assert(label((await swept(7106, 'k', { project: named })).answer) === 'Twice', 'not the endpoint');
		// `idle` reaches one output only, and that is not the one the chart is about.
		const idle = await swept(7104, 'idle');
		assert(label(idle.answer) === 'Twice' && one.outputs[idle.answer.meant.index].label === 'A' && idle.answer.meant.apart === 0, json(idle.answer));
		same([idle.stats.sweep.rtol, idle.stats.sweep.own], [m.simulation.rtol, [idle.stats.sweep.own[0]]], 'what the runs were held to');
		// Another output, another reading, and the curves themselves.
		const [twice, k] = ['Twice', 'A'].map((name) => idle.outputs.findIndex((o) => o.label === name));
		const [end] = await ask({ type: 'sweep-table', id: 7104, indices: [twice, k], stat: 'final', at: 0, curves: true });
		same([end.answer.indices, end.answer.stat, end.answer.curves.length], [[twice, k], 'final', 4 * idle.t.length]);
		near(end.answer.y[1][3], Math.exp(-0.03 * 50), 1e-6, 'the value at the end');
		near(end.answer.curves[idle.t.length - 1], 2 * Math.exp(-0.03 * 50), 1e-6, 'the curve of the first asked for');
		const [none] = await ask({ type: 'sweep-table', id: 7103, indices: [0], stat: 'max', at: 0 });
		assert(none.gone === true && !none.answer, 'a sweep that is no longer held is answered for');
		// Two that have nothing to do with each other, solved together: the steps are taken for both, so that a sweep of the one
		// moves the other in its last figures, and by more than five of them where the tolerance is a loose one.
		const two = structuredClone(m);
		two.simulation = { ...two.simulation, rtol: 1e-3, abstol: 1e-6 };
		two.parameters.push({ name: 'fast', value: 1, index_lists: [] });
		two.compartments.push({ name: 'B', initial: '1', index_lists: [] });
		two.transfers.push({ name: 'gone', from: 'B', to: null, rate: 'fast', index_lists: [] });
		const got = await ask({ type: 'sweep', id: 7107, project: two, sweep: { axes: axesOf(two, ['fast']) }, stat: 'final', at: 0, wantLabel: 'A' });
		const beside = got.find((x) => x.type === 'sweep');
		const { meant } = beside.answer;
		assert(beside.outputs[beside.answer.indices[0]].label === 'B' && beside.outputs[meant.index].label === 'A', json(beside.answer));
		assert(meant.apart > LEVEL && meant.apart < unsureOf(beside.stats.sweep.rtol), `A goes ${meant.apart}`);
		// Of a list longer than a chart opens on: the one that moves of what it is about, and not the flow out of it.
		const objects = Array.from({ length: 12 }, (_, i) => `o${i}`);
		const listed = opened({
			...structuredClone(m), index_lists: [{ name: 'Object', indices: objects.map((name) => ({ name })) }], expressions: [],
			parameters: [{ name: 'k', value: 0.03, index_lists: ['Object'] }], compartments: [{ name: 'A', initial: '1', index_lists: ['Object'] }],
			transfers: [{ name: 'out', from: 'A', to: null, rate: 'k', index_lists: ['Object'] }],
		});
		const of = (await swept(7108, 'k', { project: listed, sweep: { axes: axesOf(listed, ['k[o10]']) } }));
		same([of.answer.indices[0], of.answer.meant?.index].map((k) => of.outputs[k]?.label), ['A [o10]', 'A [o0]'], 'of twelve');
		// Not one run came through.
		const failing = await ask({ type: 'sweep', id: 7105, project: emptying(-1000), sweep: { axes: axesOf(m, ['k'], [[-3000, -2000]]) }, stat: 'max', at: 0 });
		const error = failing.find((x) => x.type === 'error');
		assert(error && !failing.some((x) => x.type === 'sweep'), json(failing.map((x) => x.type)));
	});
});

// --- what the windows draw with ------------------------------------------------------

/** A chart painted into a picture: its texts, and how many dots of the line's own size it has. */
function painted(data, more = {}, size = [600, 400]) {
	const chart = Object.create(TimeChart.prototype);
	Object.assign(chart, {
		xLog: false, yLog: false, hover: null, zoom: null, drag: null, draw: () => {},
		_colors: () => ({
			surface: '#fff', text: '#000', muted: '#555', faint: '#888', grid: '#eee', axis: '#999', accent: '#00f', band: '#00f2', series: Array(8).fill('#111'),
		}),
	}, more);
	chart.setData(Float64Array.from(data.t), data.series.map((s) => ({ ...s, values: Float64Array.from(s.values) })), { xLabel: 'k', yLabel: 'A', ...data.opts });
	const svg = new SvgCanvas(...size);
	chart._paint(svg, ...size, { hover: false, legend: !!data.band });
	const out = svg.toSVG();
	return { chart, texts: [...out.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]), dots: (out.match(/<(circle|path)[^>]*fill="#111"[^>]*>/g) ?? []).length };
}

test('a level line has an axis by its size, and a line of runs a dot for each where there is room for them', () => {
	const line = (v) => ({ t: [1, 2, 3], series: [{ label: 'A', values: [v, v, v] }] });
	const reach = (v, more) => { const { yMin, yMax } = painted(line(v), more).chart._range(); return [yMin, yMax]; };
	const [lo, hi] = reach(3e12);
	assert(lo > 2.6e12 && lo < 2.8e12 && hi > 3.2e12 && hi < 3.4e12, json([lo, hi]));
	const ticks = painted(line(3e12)).texts.filter((s) => /^\d/.test(s) && s.length > 1);
	assert(ticks.length > 2 && ticks.every((s) => s.length < 9), `the axis is lettered ${json(ticks)}`);
	assert(json(reach(0)) === json([-1.1, 1.1]), json(reach(0)));
	const [a, b] = reach(-4);
	assert(a < -4.3 && a > -4.6 && b > -3.7 && b < -3.4, json([a, b]));
	assert(reach(5, { yLog: true })[0] === 0.5 && reach(5, { yLog: true })[1] === 50, 'the logarithmic axis has another reach');
	// The dots: one for each value there is, none on a line without them, none so close that they are a band.
	const many = Array.from({ length: 40 }, (_, i) => i + 1);
	const dotted = (t, more = {}) => painted({ t, series: [{ label: 'A', values: t.map((x) => x * x), dots: true, ...more }] }).dots;
	const plain = dotted([1, 2, 3, 4], { dots: false });
	assert(dotted([1, 2, 3, 4]) - plain === 4, `${dotted([1, 2, 3, 4])} against ${plain}`);
	assert(dotted([1, 2, 3, 4], { values: [1, NaN, 3, 4] }) - plain === 3, 'a run that failed has a dot');
	const close = Array.from({ length: 200 }, (_, i) => i + 1);
	assert(dotted(many) - dotted(many, { dots: false }) === 40 && dotted(close) === dotted(close, { dots: false }), `${dotted(many)} of 40, ${dotted(close)} of 200 against ${dotted(close, { dots: false })}`);
});

test('the band under a picture names the lines it is told to, and every line where it is told none', () => {
	const series = Array.from({ length: 12 }, (_, i) => ({ label: `k = ${i}`, values: [i, i + 1, i + 2], style: { kind: 'named', color: '#111', dash: 'solid' } }));
	const names = (opts) => painted({ t: [1, 2, 3], series, opts, band: true }, {}, [900, 400]).texts.filter((s) => /^k = /.test(s));
	same(names({}).length, 12);
	same(names({ legend: [0, 5, 11] }), ['k = 0', 'k = 5', 'k = 11']);
});

test('the page keeps a sweep under its own id, forgets it with the model, and has one way of asking for each analysis', () => {
	const app = src('../src/ui/app.js');
	assert(/'sweep', 'sweep-table'/.test(app), 'its replies are dropped once another run starts');
	assert(/\n\tstate\.sweep = null;\n/.test(app), 'a new model keeps the old sweep');
	assert(/swept: !!state\.sweep,/.test(app), 'the menu does not know of it');
	assert((app.match(/openSweepResult\(/g) ?? []).length === 1 && /showAnswer\(`Sweep: [^;]*, showSweep\);/.test(app)
		&& /'sweep-result': \(\) => showSweep\(\),/.test(app), 'the first opening and a reopening are not the same code');
	assert((app.match(/wantLabel: chartedFirst\(\),/g) ?? []).length === 3, 'an analysis does not open on the line of the chart');
	const worker = src('../src/worker/sim-worker.js');
	assert((worker.match(/openedOn\(result, msg\)/g) ?? []).length === 3, 'an answer is given for another output first');
	// No engine on the machine has it.
	assert(/if \(msg\.sweep\) \{/.test(worker) && /limits: null, engine: null,/.test(app), 'a sweep is sent to an engine');
});
