/**
 * The index lists a block has from other blocks -- a flux from its two ends, a
 * transport from what it is connected to, an operation from its chain -- and
 * what becomes of the values set per index when any of them change.
 *
 *   node test/run.js "^lists: "
 *
 * The boxes they are chosen by, in
 * resources/tests/site/test-chrome-kompartment-windows.py.
 */

import * as ed from '../src/domain/edit.js';
import { targetProblem, inputChoices } from '../src/domain/appinputs.js';
import * as im from '../src/domain/import.js';
import { IndexSpace, listKin, unitedDims } from '../src/domain/indexlists.js';
import { mathOf } from '../src/domain/mathmodel.js';
import { latex } from '../src/domain/mathtext.js';
import { Project } from '../src/domain/project.js';
import { record } from '../src/domain/qa.js';
import { constantValue, scenarioDims } from '../src/domain/transport.js';
import { buildSystem } from '../src/sim/builder.js';
import { run } from '../src/sim/runner.js';
import { describeGiven, describeValuesGone, summarise } from '../src/ui/summary.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`lists: ${name}`, fn]);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const json = (v) => JSON.stringify(v);
const same = (a, b, what) => assert(json(a) === json(b), `${what ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
const refusal = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };

const LISTS = [
	{ name: 'Object', indices: ['a', 'b', 'c'] },
	{ name: 'Wet', sub_set_of: 'Object', indices: ['a', 'b'] },
	{ name: 'Dry', sub_set_of: 'Object', indices: ['c'] },
	{ name: 'Site', indices: ['x', 'y'] },
	{ name: 'Climate', for_scenarios: true, indices: ['warm', 'cold'] },
];
const box = (name, ...dims) => ({ name, initial: '1', index_lists: dims });
const at = (list, index, values) => ({ index: { [list]: index }, ...values });

/** A model of these parts, with every shorthand of a file written out as the editor has it. */
function model(parts, lists = LISTS) {
	const m = {
		name: 'Lists', index_lists: structuredClone(lists), ...structuredClone(parts),
		simulation: { start_time: 0, end_time: 4, output_points: 3, spacing: 'linear', solver: 'dp45', rtol: 1e-9, abstol: 1e-12 },
	};
	ed.materialiseShorthand(m);
	return m;
}

/** A → B over the objects, with a rate of its own at a and at c. */
const twoEnds = () => model({
	compartments: [box('A', 'Object'), box('B', 'Object'), box('C'), box('D'), box('W', 'Wet')],
	transfers: [{ name: 'T', from: 'A', to: 'B', rate: '1', index_lists: ['Object'], entries: [at('Object', 'a', { rate: '2' }), at('Object', 'c', { rate: '3' })] }],
	parameters: [{ name: 'k', value: 1, index_lists: ['Object'], entries: [at('Object', 'b', { value: 7 }), at('Object', 'c', { value: 8 })] }],
});
const block = (m, name) => ed.findBlock(m, name).block;
const kindOf = (m, name) => ed.findBlock(m, name).kind;
const has = (m, name) => [block(m, name).index_lists, (block(m, name).entries ?? []).map((e) => [...Object.entries(e.index).flat(), e.rate ?? e.value ?? e.initial])];
const builds = (m) => { buildSystem(new Project(structuredClone(m))); };
const press = (m, name, list, on) => ed.dimensionsWith(m, block(m, name), kindOf(m, name), list, on);

test('a flux keeps the values of the indices it still has when an end of it moves, and what is gone is counted', () => {
	const m = twoEnds();
	ed.setConnectionEnd(m, 'T', 'to', 'W');
	same(has(m, 'T'), [['Wet'], [['Wet', 'a', '2']]], 'an end that is over the wet ones');
	same(ed.takeValuesGone(m), [{ name: 'T', values: 1 }], 'gone');
	same(ed.takeValuesGone(m), [], 'told once');
	builds(m);
	ed.setConnectionEnd(m, 'T', 'to', 'B');
	same(has(m, 'T'), [['Object'], [['Object', 'a', '2']]], 'and back');
	builds(m);
	ed.setConnectionEnd(m, 'T', 'from', 'C');
	same(has(m, 'T'), [['Object'], [['Object', 'a', '2']]], 'one end over nothing');
	ed.setConnectionEnd(m, 'T', 'to', 'D');
	same(has(m, 'T'), [[], []], 'both ends over nothing');
	same(ed.takeValuesGone(m), [{ name: 'T', values: 1 }], 'gone with the list');
	builds(m);
});

test('narrowing a compartment narrows the fluxes at it, and each keeps what it has of the rest', () => {
	const m = twoEnds();
	const followed = [];
	ed.setBlockDimensions(m, 'B', ['Wet'], { followed });
	same([followed, ...has(m, 'T')], [['T'], ['Wet'], [['Wet', 'a', '2']]]);
	builds(m);
	// A list of its own that takes the place of the one there, one press.
	const n = twoEnds();
	same(press(n, 'k', 'Wet', true), { dims: ['Wet'] });
	ed.setBlockDimensions(n, 'k', ['Wet']);
	same(has(n, 'k'), [['Wet'], [['Wet', 'b', 7]]], 'a parameter kept to the wet ones');
	same(press(n, 'k', 'Wet', false), { dims: [] }, 'nothing gives a parameter its lists');
	same(ed.takeValuesGone(n), [{ name: 'k', values: 1 }]);
});

test('a part of what its ends share takes its place by one press, and the whole comes back by the next', () => {
	const m = twoEnds();
	same(press(m, 'T', 'Wet', true), { dims: ['Wet'] });
	ed.setBlockDimensions(m, 'T', ['Wet']);
	ed.syncDerivedUnits(m);
	same(has(m, 'T'), [['Wet'], [['Wet', 'a', '2']]]);
	builds(m);
	assert(/Kept to Wet, a sub-set of Object\.$/.test(describeGiven(m, block(m, 'T'))), describeGiven(m, block(m, 'T')));
	same(press(m, 'T', 'Wet', false), { dims: ['Object'] });
	same(press(m, 'T', 'Object', true), { dims: ['Object'] }, 'or by a press on the whole');
	same(press(m, 'T', 'Dry', true), { dims: ['Dry'] }, 'or another part');
});

test('what a flux has from its ends is not to be taken from it, and it is said why', () => {
	const m = twoEnds();
	const why = {
		unticked: "'T' is indexed by 'Object' because 'A' and 'B' are. Only a sub-set of it can take its place, such as 'Wet'.",
		odd: "Neither 'A' nor 'B' is indexed by 'Site', so 'T' cannot be.",
	};
	same(press(m, 'T', 'Object', false), { why: why.unticked });
	same(press(m, 'T', 'Site', true), { why: why.odd });
	const was = json(m.transfers);
	same(refusal(() => ed.setBlockDimensions(m, 'T', [])), why.unticked);
	same(refusal(() => ed.setBlockDimensions(m, 'T', ['Object', 'Site'])), why.odd);
	same(json(m.transfers), was, 'a refusal leaves the model as it was');
	// Of one end, the other outside the model.
	const n = model({ compartments: [box('A', 'Site')], inflows: [{ name: 'Rain', to: 'A', rate: '1', index_lists: ['Site'] }] });
	same(press(n, 'Rain', 'Site', false), { why: "'Rain' is indexed by 'Site' because 'A' is." }, 'a list with no part');
	same(press(n, 'Rain', 'Object', true), { why: "'A' is not indexed by 'Object', so 'Rain' cannot be." });
});

test('the lists that are a flux’s own stay when its ends are given others, and those it had from them go', () => {
	const m = model({
		compartments: [box('A', 'Object'), box('B', 'Object'), box('W', 'Wet'), box('V', 'Wet')],
		transfers: [
			{ name: 'Kept', from: 'A', to: 'B', rate: '1', index_lists: ['Wet'] },
			{ name: 'Turns', from: 'A', to: 'B', rate: '1', index_lists: ['Object', 'Climate'], entries: [at('Climate', 'cold', { rate: '9' })] },
			{ name: 'Sums', from: 'A', to: 'B', rate: '1', index_lists: ['Object', 'Site'], sum_extra_indices: true },
			{ name: 'Theirs', from: 'W', to: 'V', rate: '1', index_lists: ['Wet'] },
		],
	});
	ed.syncDerivedUnits(m);
	const lists = () => ['Kept', 'Turns', 'Sums', 'Theirs'].map((n) => block(m, n).index_lists.join(' '));
	same(lists(), ['Wet', 'Object Climate', 'Object Site', 'Wet'], 'as they are written');
	builds(m);
	for (const n of ['A', 'B']) ed.setBlockDimensions(m, n, ['Object', 'Site']);
	same(lists().slice(0, 3).map((l) => l.split(' ').toSorted().join(' ')), ['Site Wet', 'Climate Object Site', 'Object Site'], 'the ends over the sites too');
	builds(m);
	// It was over the wet ones because both its ends were, and moves for all of them when they are over all.
	for (const n of ['W', 'V']) ed.setBlockDimensions(m, n, ['Object']);
	same(lists()[3], 'Object');
	builds(m);
	same(has(m, 'Turns')[1], [['Climate', 'cold', '9']], 'what is set for a scenario stays all the way');
});

test('a flux that sums over a list may be given any and taken from none it adds up', () => {
	const m = model({ compartments: [box('A'), box('B')], transfers: [{ name: 'T', from: 'A', to: 'B', rate: '1', index_lists: ['Site'], sum_extra_indices: true }] });
	same(press(m, 'T', 'Site', false), { dims: [] });
	same(press(m, 'T', 'Object', true), { dims: ['Site', 'Object'] });
	same(describeGiven(m, block(m, 'T')), 'Inherited from A and B: nothing. Also indexed by Site, which it is added up over.');
	ed.setBlockDimensions(m, 'T', []);
	delete block(m, 'T').sum_extra_indices;
	same(press(m, 'T', 'Site', true).why, "Neither 'A' nor 'B' is indexed by 'Site', so 'T' cannot be.");
	same(press(m, 'T', 'Climate', true), { dims: ['Climate'] }, 'the scenarios are for any of them');
});

/** What a run of it ends at. */
function ends(raw) {
	const r = run(new Project(structuredClone(raw)));
	return [...r.y[r.y.length - 1]].map((v) => Number(v.toPrecision(8)));
}

test('a model as it is opened is the one that is in its file', () => {
	const files = {
		'an inflow per site into one compartment, added up': { compartments: [box('B')], inflows: [{ name: 'In', to: 'B', rate: '1', index_lists: ['Site'], sum_extra_indices: true, entries: [at('Site', 'y', { rate: '5' })] }] },
		'an inflow per object and site into one per object': { compartments: [box('B', 'Object')], inflows: [{ name: 'In', to: 'B', rate: '1', index_lists: ['Object', 'Site'], sum_extra_indices: true, entries: [at('Site', 'x', { rate: '3' })] }] },
		'a flux for the wet ones only': { compartments: [box('A', 'Object'), box('B', 'Object')], transfers: [{ name: 'T', from: 'A', to: 'B', rate: '0.1', index_lists: ['Wet'], entries: [at('Wet', 'b', { rate: '0.2' })] }] },
		'a flux with a value per scenario': { compartments: [box('A'), box('B')], transfers: [{ name: 'T', from: 'A', to: 'B', rate: '0.1', index_lists: ['Climate'], entries: [at('Climate', 'warm', { rate: '0.3' })] }] },
	};
	for (const [what, parts] of Object.entries(files)) {
		const file = model(parts);
		const opened = structuredClone(file);
		ed.syncDerivedUnits(opened);
		const flux = (m) => { const { index_lists: lists, entries } = (m.transfers ?? m.inflows)[0]; return { lists, entries }; };
		same(flux(opened), flux(file), what);
		same(ends(opened), ends(file), `${what}, run`);
		same(ed.takeValuesGone(opened), [], `${what}, values gone`);
	}
	// A model's own selection of the nuclides is one of them, though both are out of the catalogue.
	const nuclides = [
		{ name: 'Contaminants', for_contaminants: true, indices: ['C-14', 'I-129', 'Cs-137'] },
		{ name: 'Radionuclides', for_nuclides: true, sub_set_of: 'Contaminants', indices: ['C-14', 'I-129', 'Cs-137'] },
		{ name: 'Mobile', sub_set_of: 'Contaminants', indices: ['C-14', 'I-129'] },
	];
	const m = model({ compartments: [box('A', 'Radionuclides'), box('B', 'Radionuclides')], transfers: [{ name: 'T', from: 'A', to: 'B', rate: '0.1', index_lists: ['Mobile'] }] }, nuclides);
	ed.syncDerivedUnits(m);
	same(block(m, 'T').index_lists, ['Mobile']);
	builds(m);
	// What no rule can keep is told of: a value for a list that neither end has, and that is not added up over.
	const odd = model({ compartments: [box('A', 'Object'), box('B', 'Object')], transfers: [{ name: 'T', from: 'A', to: 'B', rate: '1', index_lists: ['Object', 'Site'], entries: [at('Site', 'x', { rate: '4' }), at('Object', 'b', { rate: '6' })] }] });
	ed.syncDerivedUnits(odd);
	same(has(odd, 'T'), [['Object'], [['Object', 'b', '6']]]);
	same(ed.takeValuesGone(odd), [{ name: 'T', values: 1 }]);
});

test('two lists of one family are one dimension, and only one of them is ever given', () => {
	const kin = listKin(LISTS);
	same([kin.within('Wet', 'Object'), kin.within('Object', 'Wet'), kin.within('Wet', 'Dry'), kin.within('Site', 'Object')], [true, false, false, false]);
	same(unitedDims(LISTS, [['Object', 'Site'], ['Wet']]), ['Wet', 'Site'], 'the narrower');
	// Ends that do not correspond: a flux over what either has.
	const m = model({ compartments: [box('A', 'Object', 'Site'), box('W', 'Wet')], transfers: [] });
	ed.addTransfer(m, 'A', 'W', { name: 'T', rate: '1' });
	same(block(m, 'T').index_lists.toSorted(), ['Site', 'Wet']);
	// An aggregate over a list and a part of it.
	ed.addAggregate(m, { name: 'Both', targets: ['A', 'W'] });
	same(block(m, 'Both').index_lists.toSorted(), ['Site', 'Wet']);
	builds(m.transfers.length ? { ...m, transfers: [] } : m);
});

/** Up → a transport of three → Out, all over the objects, with an operation over it. */
function chain({ connected = true } = {}) {
	const m = model({ compartments: [box('Up', 'Object'), box('Out', 'Object')], parameters: [{ name: 'k', value: 0.1, index_lists: [] }] });
	const path = ed.addTransport(m, { name: 'Soil' });
	ed.setBlockDimensions(m, 'Soil.Begin', ['Object']);
	ed.addTransfer(m, 'Soil.Begin', 'Soil.End', { name: 'Down', rate: 'k * i' });
	ed.addTransportOperation(m, { system: path, name: 'Depth', operation: 'mean' });
	if (connected) {
		ed.addTransfer(m, 'Up', 'Soil', { name: 'In', rate: 'k' });
		ed.addTransfer(m, 'Soil', 'Out', { name: 'Fl', rate: 'k' });
	}
	ed.syncDerivedUnits(m);
	return m;
}

test('a run, an edit and what is worked out before a run all take their scenarios from one list', () => {
	const over = [...LISTS.map(({ for_scenarios: _, ...l }) => l),
		{ name: 'Class', indices: ['i', 'ii'], mapping: { to: 'Object', pairs: [{ from: 'i', to: 'a' }, { from: 'i', to: 'b' }, { from: 'ii', to: 'c' }] } }];
	const names = over.map((l) => l.name);
	const m = (flagged) => model({
		compartments: [box('Lake', 'Object')],
		parameters: [{ name: 'k', value: 1, index_lists: ['Object'], entries: [at('Object', 'b', { value: 7 }), at('Object', 'c', { value: 8 })] }],
	}, over.map((l) => (flagged.includes(l.name) ? { ...l, for_scenarios: true } : l)));
	// Every list that can say so, by itself and beside another: a sub-set and a grouping as well.
	for (const flagged of [[], ...names.map((n) => [n]), ...names.flatMap((n) => names.filter((o) => o !== n).map((o) => [n, o]))]) {
		const it = m(flagged);
		const space = new IndexSpace(ed.indexLists(it));
		same(ed.scenarioNames(it), space.scenarios(), `the scenarios, marked ${flagged}`);
		same(scenarioDims(it), names.filter((n) => space.isScenarioDim(n)), `their lists, marked ${flagged}`);
		same(names.filter((n) => ed.isScenarioDim(it, n)), scenarioDims(it), `and to an edit, marked ${flagged}`);
	}
	// A lake over the objects is one lake to a run where a part of those is marked, and any of the objects is run.
	const it = m(['Wet']);
	const labels = () => run(new Project(structuredClone(it))).outputs().map((o) => o.label);
	const seen = [];
	for (const scenario of ['a', 'b', 'c']) {
		ed.setScenario(it, scenario);
		seen.push([ed.activeScenario(it), constantValue(it, block(it, 'k'), 'parameter')]);
		assert(labels().includes('Lake'), labels().join());
	}
	same(seen, [['a', 1], ['b', 7], ['c', 8]]);
	same(ed.seriesProblem(it, 'Lake'), null, 'the one series of it');
});

test('the parts of a transport are over what it is connected to, and its two numbers over nothing', () => {
	const m = chain();
	const part = "'Soil.Begin' is indexed by 'Object' because 'Up' and 'Out' are. Only a sub-set of it can take its place, such as 'Wet'.";
	same(press(m, 'Soil.Begin', 'Object', false), { why: part });
	same(press(m, 'Soil.Begin', 'Site', true), { why: "'Soil.Begin' is indexed by what its transport is connected to, and 'Up' and 'Out' do not share 'Site'." });
	same(press(m, 'Soil.Depth', 'Object', false), { why: "An operation over a transport is indexed as the transport is, and 'Soil' is indexed by 'Object'." });
	same(press(m, 'Soil.N', 'Object', true), { why: "'Soil.N' is how many compartments 'Soil' has, which is one number for the whole of it: only the scenarios can index it." });
	same(press(m, 'Soil.N', 'Climate', true), { dims: ['Climate'] });
	same(press(m, 'Soil.i', 'Object', true), { why: "'Soil.i' tells which compartment of 'Soil' an equation is worked out for, and is indexed by nothing." });
	same(['Soil.Begin', 'Soil.Depth', 'Soil.N', 'k'].map((n) => describeGiven(m, block(m, n))),
		['Inherited from Up and Out: Object.', 'As Soil is, the transport it is over: Object.', '', '']);
	// The whole chain goes with a press on one part of it, and its operation with that.
	ed.setBlockDimensions(m, 'Soil.Begin', ['Wet']);
	ed.syncDerivedUnits(m);
	same(['Begin', 'End', 'Down', 'Depth', 'Fl'].map((n) => block(m, `Soil.${n}`).index_lists[0]), ['Wet', 'Wet', 'Wet', 'Wet', 'Wet']);
	same(block(m, 'In').index_lists, ['Wet']);
	builds(m);
	// Connected to nothing, Begin is anybody's to index.
	same(press(chain({ connected: false }), 'Soil.Begin', 'Site', true), { dims: ['Object', 'Site'] });
});

test('a transport goes over to what it is connected to anew, and one more connection narrows it', () => {
	const m = chain();
	m.compartments.push(box('Spring', 'Wet'));
	const over = () => ['Soil.Begin', 'Soil.Down', 'Soil.Depth', 'In', 'Soil.Fl'].map((n) => block(m, n).index_lists.join(' '));
	block(m, 'Soil.Down').entries = [at('Object', 'b', { rate: '2' }), at('Object', 'c', { rate: '3' })];
	ed.setConnectionEnd(m, 'In', 'from', 'Spring');
	same(over(), ['Wet', 'Wet', 'Wet', 'Wet', 'Wet'], 'from a spring that is over the wet ones');
	same(block(m, 'Soil.Down').entries, [at('Wet', 'b', { rate: '2' })]);
	same(ed.takeValuesGone(m), [{ name: 'Soil.Down', values: 1 }]);
	builds(m);
	ed.setConnectionEnd(m, 'In', 'from', 'Up');
	same(over(), ['Object', 'Object', 'Object', 'Object', 'Object'], 'and back');
	builds(m);
	// So with what it is connected to being given other lists where it stands.
	ed.setBlockDimensions(m, 'Up', ['Wet']);
	same(over(), ['Wet', 'Wet', 'Wet', 'Wet', 'Wet'], 'fed by one that is narrowed');
	ed.setBlockDimensions(m, 'Up', ['Object']);
	same(over(), ['Object', 'Object', 'Object', 'Object', 'Object'], 'and widened');
});

test('an import that leaves nothing in a list takes it off the fluxes that have it, whatever they have from their ends', () => {
	// `Fast` holds one transfer, which a copy of A and B carries where it goes from the one to the other.
	const into = (end) => {
		const donor = model({
			compartments: [box('A'), box('B'), box('D')],
			transfers: [
				{ name: 'Flow', from: 'A', to: end, rate: '1', index_lists: [] },
				{ name: 'Leach', from: 'A', to: 'B', rate: 'perFast', index_lists: ['Fast'], sum_extra_indices: true },
			],
			parameters: [{ name: 'perFast', value: 1, index_lists: ['Fast'] }],
		}, [...LISTS, { name: 'Fast', sub_set_of: 'Transfers', indices: ['Flow'] }]);
		const host = model({ compartments: [box('C')] });
		const survey = im.surveyImport(host, donor, ['A', 'B', 'Leach', 'perFast']);
		const done = im.applyImport(host, donor, survey, im.defaultChoices(survey));
		builds(host);
		return [done.dimensionsDropped, block(host, 'Leach').index_lists, block(host, 'perFast').index_lists, host.transfers.map((t) => t.name).sort()];
	};
	same(into('D'), [['Fast'], [], [], ['Leach']], 'the transfer it holds stays behind');
	same(into('B'), [[], ['Fast'], ['Fast'], ['Flow', 'Leach']], 'the transfer it holds comes along');
});

test('of an index of a transport’s last compartment a run reads all but the start, and of an operation nothing', () => {
	const m = chain();
	const read = (name) => ed.entryKeysOf(m, block(m, name), kindOf(m, name));
	same([read('Soil.Begin'), read('Soil.End'), read('Soil.Depth'), read('Soil.i'), read('Up')],
		[['initial', 'dydt', 'abstol', 'non_negative'], ['dydt', 'abstol', 'non_negative'], [], [], ['initial', 'dydt', 'abstol', 'non_negative']]);
	const was = ends(m);
	block(m, 'Soil.Depth').entries = [at('Object', 'a', { equation: '5' })];
	Object.assign(block(m, 'Soil.End'), { initial: '77', entries: [at('Object', 'a', { initial: '88' })] });
	same(ends(m), was, 'a value that no run reads');
	same([ed.entryCounts(m, block(m, 'Soil.End'), 'compartment', ['Object']).set, ed.entryCounts(m, block(m, 'Soil.Depth'), 'expression', ['Object']).set], [0, 0], 'nor is one counted');
	for (const [name, entry] of [['Soil.Begin', { initial: '5' }], ['Soil.End', { dydt: '3' }]]) {
		const n = chain();
		block(n, name).entries = [at('Object', 'a', entry)];
		assert(json(ends(n)) !== json(was), `${json(entry)} of ${name} changes nothing`);
	}
});

test('the last compartment of a transport starts as the first one says, wherever its start is told', () => {
	const m = chain();
	block(m, 'Soil.Begin').initial = '4 + i';
	block(m, 'Soil.End').initial = '77';
	same(ed.startsAs(m, block(m, 'Soil.End')).name, 'Begin');
	same(ed.startsAs(m, block(m, 'Up')).name, 'Up');
	same(mathOf(m).definitions('Soil.End').map((d) => latex(d.right)), ['4 + i'], 'in mathematics');
	same(summarise('compartments', { ...block(m, 'Soil.End'), index_lists: [] }), 'starts as the chain does');
	same(targetProblem(m, { kind: 'value', block: 'Soil.End', index: { Object: 'a' } }, 'slider'), "'Soil.End' starts as 'Soil.Begin' does: set that one.");
	same(targetProblem(m, { kind: 'value', block: 'Soil.Begin', index: { Object: 'a' } }, 'slider'), null);
	same(inputChoices(m).values.map((v) => v.block).filter((n) => n.startsWith('Soil')), ['Soil.Begin'], 'what a slider is offered');
});

test('an operation over a transport varies as the chain does, and so does what reads it', () => {
	const m = chain();
	ed.addExpression(m, { name: 'Twice', equation: '2 * Soil.Depth' });
	const how = (name) => { const a = ed.constancy(m, name); return `${a.constant}: ${ed.constancyText(a)}`; };
	same(how('Soil.Depth'), 'false: it is worked out from what the chain holds, which the solver integrates');
	same(how('Twice'), 'false: it reads Depth, which is worked out from what a chain holds');
	same(how('Soil.i'), 'true: everything it reads is constant too');
});

test('a compartment is not given other lists over the head of a flux that is locked', () => {
	const m = twoEnds();
	m.simulation.qa = true;
	record(block(m, 'T'), { status: 'approved', locked: true, at: '2026-12-26T00:00:00Z' });
	const was = json([m.compartments, m.transfers]);
	same(refusal(() => ed.setBlockDimensions(m, 'B', ['Wet'])), "'T' is locked, and this would change it. Unlock it in its settings first.");
	same(json([m.compartments, m.transfers]), was);
	same(ed.takeValuesGone(m), [], 'an edit that is refused takes nothing away');
});

test('what went with a list is said in a sentence, with what brings it back', () => {
	same([
		describeValuesGone([]),
		describeValuesGone([{ name: 'T', values: 1 }]),
		describeValuesGone([{ name: 'T', values: 3 }], 'What it was opened from still has them.'),
		describeValuesGone([{ name: 'T', values: 3 }, { name: 'U', values: 1 }]),
		describeValuesGone(['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ name, values: 2 }))),
	], [
		'',
		'A value set per index in T went with the list it was for. Undo brings it back.',
		'3 values set per index in T went with the lists they were for. What it was opened from still has them.',
		'4 values set per index went with the lists they were for: 3 of T and 1 of U. Undo brings them back.',
		'12 values set per index went with the lists they were for: 2 of A, 2 of B, 2 of C and 6 of 3 other blocks. Undo brings them back.',
	]);
});
