/**
 * What names a block, a series or an index outside the blocks, followed
 * through a rename (../src/domain/mentions.js), and an index renamed and taken
 * away in every list that holds it.
 *
 *   node test/run.js "^names outside"      the part the suite runs
 *
 * An equation that reads a renamed block says so when it is wrong. A list of
 * names does not: a switch time that names nothing is a source stepped over,
 * and a sampled input that names nothing is held at its value. Both ran, and
 * both gave numbers. So the last test here is of the numbers.
 */

import * as ed from '../src/domain/edit.js';
import { followBeside, parted, indicesIn } from '../src/domain/mentions.js';
import { Project } from '../src/domain/project.js';
import { run } from '../src/sim/runner.js';
import { runProbabilistic } from '../src/sim/probabilistic.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`names outside: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}
const same = (got, want, what) => assert(JSON.stringify(got) === JSON.stringify(want),
	`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);

const unif = (min, max) => ({ kind: 'unif', params: { min, max }, values: null, trmin: null, trmax: null, inorder: true, pos: 0 });

/** A model with a name in every place there is one. */
const model = () => ({
	name: 'Names', nuclides: ['I-129', 'Tc-99'], systems: ['Near'],
	index_lists: [
		{ name: 'Radionuclides', for_nuclides: true, indices: [{ name: 'I-129' }, { name: 'Tc-99' }] },
		{ name: 'Soils', indices: [{ name: 'Clay' }, { name: 'Clay, dry' }, { name: 'Till [north]' }] },
	],
	simulation: {
		start_time: 0, end_time: 100, output_points: 11, spacing: 'linear', solver: 'ndf',
		endpoints: ['Near.Dose', 'Lake'], switch_times: ['Near.opens', 60],
		varied: ['Near.Kd[I-129][Clay, dry]', 'Near.opens'],
		correlations: [{ a: 'Near.Kd[I-129][Clay]', b: 'Near.Kd[I-129][Till [north]]', r: 0.5 }, { group: 'Near.Kd', r: 0.9 }],
		categories: [{ label: 'High', output: 'Near.Dose [Tc-99]', stat: 'max', op: '>', value: 1 }],
	},
	compartments: [{ name: 'Lake', index_lists: ['Radionuclides'], initial: '1' }],
	parameters: [
		{ name: 'opens', system: 'Near', index_lists: [], value: 30, pdf: unif(20, 40) },
		{ name: 'Kd', system: 'Near', index_lists: ['Radionuclides', 'Soils'], value: 1, pdf: unif(1, 2) },
	],
	expressions: [{ name: 'Dose', system: 'Near', index_lists: ['Radionuclides'], equation: 'Lake * 2' }],
	derived: [
		{ name: 'Dose peak', kind: 'max', of: 'Near.Dose [Tc-99]' },
		{ name: 'Top', kind: 'max', of: 'Dose peak' },
	],
	view: {
		chart_views: [{
			name: 'V', picks: [{ block: 'Near.Dose', labels: ['Near.Dose [Tc-99]'] }, { block: 'Dose peak' }],
			split: { 'Near.Kd': { lines: 'Radionuclides', others: { Soils: 'Clay, dry' } }, 'Near.Dose': { others: { Radionuclides: 'sum' } } },
		}],
	},
	app: { pages: [{ name: 'P', components: [{ id: 'c', type: 'chart', series: [{ block: 'Near.Dose', index: { Radionuclides: 'Tc-99' } }] }] }] },
});

/** Whether a text is written anywhere in a model but in the names of its blocks. */
const written = (m, text) => JSON.stringify(m).includes(text);

test('a label and a sampled input are read as a name and its brackets', () => {
	for (const [text, name, rest] of [
		['Dose', 'Dose', ''], ['Near.Dose [I-129, Clay]', 'Near.Dose', ' [I-129, Clay]'],
		['Near.Kd[I-129][Clay, dry]', 'Near.Kd', '[I-129][Clay, dry]'], ['Rock held [I-129]', 'Rock held', ' [I-129]'],
		['Till [north', 'Till [north', ''], ['[I-129]', '[I-129]', ''],
	]) same(parted(text), [name, rest], text);
	const lists = { A: ['Clay', 'Clay, dry'], B: ['Lake', 'dry'] };
	const read = (inner, dims) => indicesIn(inner, ', ', dims, (l) => lists[l]);
	same(read('Clay, dry, Lake', ['A', 'B']), { found: ['Clay, dry', 'Lake'], rest: null }, 'the longest name that fits');
	same(read('Clay, Lake, 100', ['A', 'B']), { found: ['Clay', 'Lake'], rest: '100' }, 'what stands after them');
	same(read('Clay', ['A', 'B']), null, 'one list short');
	same(read('Sand, Lake', ['A', 'B']), null, 'an index of no list');
});

test('a block renamed is renamed in every list of names', () => {
	const m = model();
	ed.renameBlock(m, 'Near.Dose', 'Dose_total');
	ed.renameBlock(m, 'Near.Kd', 'sorption');
	ed.renameBlock(m, 'Near.opens', 't_open');
	for (const gone of ['Near.Dose"', 'Near.Dose [', 'Near.Kd', 'Near.opens']) assert(!written(m, gone), `${gone} is still written: ${JSON.stringify(m)}`);
	const s = m.simulation;
	same(s.endpoints, ['Near.Dose_total', 'Lake'], 'the endpoints');
	same(s.switch_times, ['Near.t_open', 60], 'the switch times, a number left as one');
	same(s.varied, ['Near.sorption[I-129][Clay, dry]', 'Near.t_open'], 'what varies');
	same(s.correlations.map((c) => c.group ?? [c.a, c.b]), [['Near.sorption[I-129][Clay]', 'Near.sorption[I-129][Till [north]]'], 'Near.sorption'], 'the pairs');
	same(s.categories[0].output, 'Near.Dose_total [Tc-99]', 'the categories');
	same(m.derived.map((d) => d.of), ['Near.Dose_total [Tc-99]', 'Dose peak'], 'the peaks');
	same(m.view.chart_views[0].picks, [{ block: 'Near.Dose_total', labels: ['Near.Dose_total [Tc-99]'] }, { block: 'Dose peak' }], 'a saved view');
	same(Object.keys(m.view.chart_views[0].split), ['Near.sorption', 'Near.Dose_total'], 'and how it is cut');
});

test('a sub-system renamed, a block moved and a sub-system dissolved', () => {
	const m = model();
	ed.renameSystem(m, 'Near', 'Field');
	assert(!written(m, 'Near'), `Near is still written: ${JSON.stringify(m)}`);
	same(m.simulation.varied, ['Field.Kd[I-129][Clay, dry]', 'Field.opens'], 'renamed');
	ed.moveBlock(m, 'Field.Dose', '');
	same([m.simulation.endpoints, m.derived[0].of], [['Dose', 'Lake'], 'Dose [Tc-99]'], 'moved out');
	ed.deleteSystem(m, 'Field', { contents: 'move' });
	same(m.simulation.switch_times, ['opens', 60], 'dissolved');
	assert(!written(m, 'Field'), `Field is still written: ${JSON.stringify(m)}`);
});

test('a derived output called after a block keeps its name', () => {
	// `Dose peak` begins with a block's name, as a far-field path's `Rock held`
	// does, and is nobody's block.
	const m = model();
	ed.moveBlock(m, 'Near.Dose', '');
	ed.renameBlock(m, 'Dose', 'Sum');
	same([m.derived[1].of, m.view.chart_views[0].picks[1].block], ['Dose peak', 'Dose peak'], 'by its own name');
	same(m.derived[0].of, 'Sum [Tc-99]', 'and what it is of follows');
});

test('an index renamed is renamed in the labels, by the list it is of', () => {
	const m = model();
	ed.renameIndex(m, 'Radionuclides', 'Tc-99', 'Tc99');
	ed.renameIndex(m, 'Soils', 'Clay, dry', 'Dry clay');
	ed.renameIndex(m, 'Soils', 'Till [north]', 'Till, north');
	ed.renameIndexList(m, 'Soils', 'Ground');
	const s = m.simulation;
	same([m.derived[0].of, s.categories[0].output, m.view.chart_views[0].picks[0].labels], ['Near.Dose [Tc99]', 'Near.Dose [Tc99]', ['Near.Dose [Tc99]']], 'a series');
	same(s.varied, ['Near.Kd[I-129][Dry clay]', 'Near.opens'], 'a sampled input');
	same([s.correlations[0].a, s.correlations[0].b], ['Near.Kd[I-129][Clay]', 'Near.Kd[I-129][Till, north]'], 'and not the index beside it');
	same(m.view.chart_views[0].split, {
		'Near.Kd': { lines: 'Radionuclides', others: { Ground: 'Dry clay' } }, 'Near.Dose': { others: { Radionuclides: 'sum' } },
	}, 'how a view is cut: the list, the index of it, and a way of cutting left as it is');
	ed.renameIndex(m, 'Ground', 'Clay', 'sum');
	same(m.view.chart_views[0].split['Near.Dose'].others.Radionuclides, 'sum', 'a way of cutting is no index');
});

test('a compartment renamed is renamed as an index of the list made of them', () => {
	const m = model();
	m.parameters.push({ name: 'share', index_lists: ['Compartments'], value: 1 });
	m.derived.push({ name: 'Part', kind: 'max', of: 'share [Lake]' });
	ed.renameBlock(m, 'Lake', 'Tarn');
	same([m.derived[2].of, m.simulation.endpoints[1]], ['share [Tarn]', 'Tarn'], 'as an index and as a block');
	ed.addSystem(m, { name: 'Outer' });
	ed.moveBlock(m, 'Tarn', 'Outer');
	same([m.derived[2].of, m.simulation.endpoints[1]], ['share [Outer.Tarn]', 'Outer.Tarn'], 'and moved');
});

test('odd shapes in a file are left as they are', () => {
	const m = model();
	Object.assign(m.simulation, { endpoints: 'Near.Dose', switch_times: [7, null], varied: { a: 1 }, correlations: [null, 4, { a: 3 }], categories: [null] });
	m.derived = [null, 'x', { name: 4, of: 5 }, { of: '[I-129]' }];
	m.view = { chart_views: [null, { picks: 'x', split: 'y' }, { picks: [4], split: { 'Near.Dose': 3 } }] };
	const before = JSON.stringify([m.simulation, m.derived]);
	ed.renameBlock(m, 'Near.Dose', 'D');
	ed.renameIndex(m, 'Radionuclides', 'Tc-99', 'Tc99');
	same(JSON.stringify([m.simulation, m.derived]), before, 'nothing in them was touched');
	same(Object.keys(m.view.chart_views[2].split), ['Near.D'], 'and what can be read was followed');
});

test('labels a page keeps beside the model follow with the rest', () => {
	const m = model();
	const now = new Map();
	// Of several things, each with names of its own: a run's series, and the blocks its warnings are about.
	const blocks = new Map();
	followBeside(m, { labels: () => ['Near.Dose [Tc-99]', 'Lake [I-129]'], now }, { labels: () => ['Near.Dose'], now: blocks });
	ed.renameBlock(m, 'Near.Dose', 'Total');
	ed.renameIndex(m, 'Radionuclides', 'Tc-99', 'Tc99');
	ed.renameSystem(m, 'Near', 'Field');
	same([...now], [['Near.Dose [Tc-99]', 'Field.Total [Tc99]'], ['Lake [I-129]', 'Lake [I-129]']], 'each by the name it had first');
	same([...blocks], [['Near.Dose', 'Field.Total']], 'and in every one of them');
});

test('an index is renamed in every list that holds it', () => {
	const lists = () => ({
		name: 'Sub', simulation: { start_time: 0, end_time: 1, output_points: 2 },
		index_lists: [
			{ name: 'Objects', indices: ['Lake', 'Mire', 'Field'] },
			{ name: 'Wet', sub_set_of: 'Objects', indices: ['Lake', 'Mire'] },
			{ name: 'Open', sub_set_of: 'Objects', indices: ['Lake'] },
			{ name: 'Kind', indices: ['Water', 'Land'], mapping: { to: 'Objects', pairs: [{ from: 'Water', to: 'Lake' }, { from: 'Land', to: 'Field' }] } },
		],
		parameters: [
			{ name: 'depth', index_lists: ['Wet'], value: 1, entries: [{ index: { Wet: 'Lake' }, value: 5 }] },
			{ name: 'area', index_lists: ['Open'], value: 1, entries: [{ index: { Open: 'Lake' }, value: 9 }] },
		],
		expressions: [{ name: 'volume', index_lists: [], equation: 'depth[Lake] * area[Lake]' }], compartments: [],
	});
	const volume = (m) => { const r = run(new Project(structuredClone(m))); const o = r.outputs().find((x) => x.label === 'volume'); return r.seriesMany([o])[0][0]; };
	assert(volume(lists()) === 45, `as written it is ${volume(lists())}`);
	for (const list of ['Objects', 'Wet', 'Open']) {
		const m = lists();
		ed.renameIndex(m, list, 'Lake', 'Pond');
		same(m.index_lists.slice(0, 3).map((l) => l.indices.map((i) => i.name ?? i)), [['Pond', 'Mire', 'Field'], ['Pond', 'Mire'], ['Pond']], `renamed in ${list}`);
		same(m.index_lists[3].mapping.pairs[0], { from: 'Water', to: 'Pond' }, `and what is mapped onto it, renamed in ${list}`);
		assert(volume(m) === 45, `renamed in ${list} it is ${volume(m)}`);
		let refused = '';
		try { ed.renameIndex(m, list, 'Pond', 'Mire'); } catch (e) { refused = e.message; }
		assert(/already has an index called 'Mire'/.test(refused), `renamed in ${list} to a name another holds: ${refused || 'not refused'}`);
	}
	const m = lists();
	ed.removeIndex(m, 'Objects', 'Lake');
	same(m.index_lists.slice(1, 3).map((l) => l.indices.map((i) => i.name)), [['Mire'], []], 'taken away, it is gone from the sub-sets');
	same([m.parameters[0].entries, m.parameters[1].entries, m.index_lists[3].mapping.pairs.length], [[], [], 1], 'with the values and the pair keyed on it there');
	m.expressions = [];
	new Project(m);
});

test('a run gives what it gave: a switch time and a sampled input renamed', () => {
	// A source of five years between two times a parameter gives. Undeclared,
	// the solver steps over it, and the lake holds nothing at the end.
	const source = () => ({
		name: 'Source', simulation: { start_time: 0, end_time: 1000, output_points: 11, spacing: 'linear', solver: 'ndf', switch_times: ['t_on', 't_off'], varied: ['q'], iterations: 40, seed: 1 },
		parameters: [{ name: 't_on', value: 400 }, { name: 'q', value: 100, pdf: unif(50, 150) }, { name: 'V', value: 10, pdf: unif(5, 15) }],
		expressions: [{ name: 't_off', equation: 't_on + 5' }], compartments: [{ name: 'Lake', initial: '0' }],
		inflows: [{ name: 'Leak', to: 'Lake', rate: 'if(time > t_on, if(time <= t_off, q, 0), 0)' }],
		derived: [{ name: 'Peak', kind: 'max', of: 'Lake' }],
	});
	const peak = (m) => { const r = run(new Project(structuredClone(m))); const o = r.outputs().find((x) => x.label === 'Peak'); return o ? r.seriesMany([o])[0][0] : null; };
	const spread = (m) => runProbabilistic(structuredClone(m), { iterations: 40 }).inputs.map((i) => i.output.label);
	const m = source();
	const before = peak(m);
	assert(Math.abs(before - 500) < 0.5, `as written the lake peaks at ${before}`);
	same(spread(m), ['q'], 'as written, what varies');
	ed.renameBlock(m, 't_on', 'opens');
	ed.renameBlock(m, 't_off', 'shuts');
	ed.renameBlock(m, 'Lake', 'Tarn');
	ed.renameBlock(m, 'q', 'leak_rate');
	assert(peak(m) === before, `renamed it peaks at ${peak(m)}, not ${before}`);
	same(spread(m), ['leak_rate'], 'renamed, what varies');
});
