/**
 * What one index may have of its own: that the grid in a block's settings, the
 * form of a file and a run agree about it, for every kind of block, and that a
 * block's kind is called by a name and not by its key.
 *
 *   node test/run.js "^per index"
 *
 * The grid itself, in resources/tests/site/test-chrome-kompartment-windows.py.
 */

import { readFileSync, readdirSync } from 'node:fs';
import * as ed from '../src/domain/edit.js';
import { DIS_EQUATION_KEYS } from '../src/domain/disruption.js';
import { FARF_EQUATION_KEYS, FARF_NUCLIDE_KEYS } from '../src/domain/farfield.js';
import { unknownKeys } from '../src/domain/modelshape.js';
import { Project, VALUE_KEYS } from '../src/domain/project.js';
import { WASTE_EQUATION_KEYS, WASTE_NUCLIDE_KEYS } from '../src/domain/wastepackage.js';
import { outputsOf, run } from '../src/sim/runner.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`per index: ${name}`, fn]);
const assert = (ok, message) => { if (!ok) throw new Error(message ?? 'assertion failed'); };
const json = (v) => JSON.stringify(v);
const same = (a, b, what) => assert(json(a) === json(b), `${what ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
const without = (all, some) => all.filter((k) => !some.includes(k));

test('what the grid has a column for is what a run reads of an index', () => {
	same(Object.keys(VALUE_KEYS).sort(), ed.KINDS.map((k) => ed.SINGULAR[k]).sort(), 'the kinds');
	/** What a run reads and no column is for, and where it is given instead. */
	const elsewhere = {
		// The curves of a probabilistic run, which come with an imported project.
		lookup: ['realisations'],
		// Columns that the grid adds where the path is over something that is not the nuclides.
		farfield: without(FARF_EQUATION_KEYS, FARF_NUCLIDE_KEYS),
		// How packages fail, one value for all of them.
		waste_package: without(WASTE_EQUATION_KEYS, WASTE_NUCLIDE_KEYS),
		// An event has no index.
		event: without(DIS_EQUATION_KEYS, ['at']),
	};
	for (const [kind, read] of Object.entries(VALUE_KEYS)) {
		const offered = ed.entryKeys(kind);
		assert(ed.ENTRY_KEY[kind] && offered[0] === ed.ENTRY_KEY[kind], `a ${kind} has no value of its own to set for an index`);
		same(without(offered, read), [], `what is typed for an index of a ${kind} and no run reads`);
		same(without(read, offered).sort(), (elsewhere[kind] ?? []).toSorted(), `what a run reads of an index of a ${kind} and nobody can see`);
	}
});

test('the form of a file has the same keys for an index, and no others', () => {
	for (const many of ed.KINDS.filter((k) => k !== 'events')) {
		const kind = ed.SINGULAR[many];
		const odd = (entry) => unknownKeys({ [many]: [{ name: 'A', entries: [{ index: {}, ...entry }] }] }).map((r) => r.key);
		same(odd(Object.fromEntries(VALUE_KEYS[kind].map((k) => [k, null]))), [], `an entry of a ${kind}`);
		same(odd({ undefined: 1, spare: 2 }), ['undefined', 'spare'], `an entry of a ${kind}`);
	}
	// What a block says once for all of its indices, and an entry says to nobody.
	for (const [many, key] of [['min_maxes', 'operation'], ['farfields', 'n_f'], ['waste_packages', 'failure'], ['transfers', 'from'], ['lookups', 'interpolation']]) {
		const [row] = unknownKeys({ [many]: [{ name: 'A', [key]: 'x', entries: [{ index: {}, [key]: 'x' }] }] });
		assert(row?.key === key && /entry/.test(row.message), `${key} of an entry of ${many}: ${row?.message}`);
	}
});

const L = ['Rock'];
/** One of each of the blocks that remember, over two rocks, of quantities that are easy to follow by hand. */
const remembering = () => ed.migrateKeys({
	name: 'Remembering',
	simulation: { start_time: 0, end_time: 10, output_points: 11, spacing: 'linear', solver: 'ndf', rtol: 1e-9, abstol: 1e-12, time_unit: 'year' },
	index_lists: [{ name: 'Rock', indices: ['granite', 'gneiss'] }],
	compartments: [{ name: 'Tank', initial: '1', index_lists: [] }],
	expressions: [
		{ name: 'Once', equation: 'time', index_lists: L },
		{ name: 'Twice', equation: '2 * time', index_lists: L },
		{ name: 'Down', equation: '10 - time', index_lists: L },
	],
	triggers: [
		{ name: 'Passed', first: 'Once', second: '2', direction: 'rising', index_lists: L },
		{ name: 'Back', first: 'Down', second: '5', direction: 'rising', index_lists: L },
	],
	delays: [{ name: 'Late', target: 'Once', delay: '1', index_lists: L }],
	min_maxes: [{ name: 'Most', target: 'Once', operation: 'max', index_lists: L }],
	running_means: [{ name: 'Mean', target: 'Once', reset_trigger: 'Passed', index_lists: L }],
	snapshots: [
		{ name: 'Then', target: 'Once', trigger: 'Passed', initial: '-1', index_lists: L },
		{ name: 'Fell', target: 'Twice', trigger: 'Back', initial: '-1', index_lists: L },
	],
});

/** What a block is at the two rocks, at a time. */
function atRocks(raw, block, time) {
	const results = run(structuredClone(raw));
	const cols = results.seriesMany(outputsOf(results.system, results.project));
	const at = results.t.findLastIndex((t) => t === time);
	return ['granite', 'gneiss'].map((rock) => {
		const i = outputsOf(results.system, results.project).findIndex((o) => o.label === `${block} [${rock}]`);
		assert(i >= 0 && at >= 0, `no ${block} at ${rock}, ${time}`);
		return Number(cols[i][at].toFixed(5));
	});
}

test('what is set for one index of a block that remembers is what the run goes by there, and nowhere else', () => {
	const raw = remembering();
	same([atRocks(raw, 'Late', 10), atRocks(raw, 'Most', 10), atRocks(raw, 'Mean', 10), atRocks(raw, 'Then', 10), atRocks(raw, 'Then', 0), atRocks(raw, 'Fell', 10)],
		[[9, 9], [10, 10], [6, 6], [2, 2], [-1, -1], [-1, -1]], 'before anything is set');
	const gneiss = { Rock: 'gneiss' };
	const cases = [
		['Late', 'delay', '3', 10, [9, 7]],
		['Late', 'target', 'Twice', 10, [9, 18]],
		['Most', 'target', 'Twice', 10, [10, 20]],
		// Reset when it passes 2, but for the one that nothing resets.
		['Mean', 'reset_trigger', '', 10, [6, 5]],
		// Nothing recorded before it falls past 5, half way.
		['Mean', 'stop_trigger', 'Passed', 10, [6, 1]],
		['Passed', 'second', '4', 10, [2, 4], 'Then'],
		['Passed', 'first', 'Twice', 10, [2, 1], 'Then'],
		['Then', 'initial', '-7', 0, [-1, -7]],
		['Then', 'trigger', '', 10, [2, -1]],
		// The block's own waits for it to rise past 5, which it never does.
		['Back', 'direction', 'falling', 10, [-1, 10], 'Fell'],
	];
	for (const [name, key, value, time, want, seen = name] of cases) {
		const m = remembering();
		// Two things of one recording at once are another question: one that is reset and stopped by the same trigger.
		if (key === 'stop_trigger') ed.setEntryValue(m, name, gneiss, 'reset_trigger', '');
		assert(ed.entryKeys(ed.findBlock(m, name).kind).includes(key), `the grid has no ${key} for ${name}`);
		ed.setEntryValue(m, name, gneiss, key, value);
		same(atRocks(m, seen, time), want, `${name}, ${key} ${json(value)} at gneiss: ${seen} at ${time}`);
		ed.clearEntryValue(m, name, gneiss, key);
		if (key === 'stop_trigger') ed.clearEntryValue(m, name, gneiss, 'reset_trigger');
		same(m, { ...remembering(), ...m }, 'and taken back');
	}
});

test('which way a trigger fires at one index is read as the block’s own is, and an unknown word refused', () => {
	const read = (direction) => {
		const m = remembering();
		Object.assign(m.triggers[0], { direction: 'falling', entries: [{ index: { Rock: 'gneiss' }, direction }] });
		return new Project(m).triggers[0].entries[0].direction;
	};
	same([read('both'), read('RIGHT'), read(' left '), read('->')], ['both', 'rising', 'falling', 'rising'], 'the ways');
	// Left empty it is the block's, and not both ways.
	same([read(''), read(null)], [undefined, undefined], 'left empty');
	let said = null;
	try { read('up'); } catch (e) { said = `${e.block ?? ''}: ${e.message}`; }
	assert(/Passed: 'up' is not a crossing direction \(rising, falling, both\)/.test(said), `an unknown way: ${said}`);
});

test('what is to drive a recording and is no trigger is refused by what it was to do', () => {
	const said = (many, change) => {
		const m = remembering();
		Object.assign(m[many][0], change);
		try { run(m); } catch (e) { return e.message; }
		return 'nothing';
	};
	same([
		said('min_maxes', { reset_trigger: 'Once' }),
		said('running_means', { start_trigger: 'Once > 2' }),
		said('snapshots', { trigger: 'Passed +' }),
		said('min_maxes', { entries: [{ index: { Rock: 'gneiss' }, stop_trigger: 'Tank' }] }),
	], [
		"Most: 'Once' is not a trigger, so it cannot reset the recording.",
		"Mean: Only a trigger can start the recording, and 'Once > 2' is an expression.",
		"Then: 'Passed +' is not the name of a trigger.",
		"Most: 'Tank' is not a trigger, so it cannot stop the recording.",
	]);
});

test('an older name for a block’s own value is the value of every kind of block', () => {
	// But for a path, which is not one value.
	for (const many of ed.KINDS.filter((k) => k !== 'farfields')) {
		const kind = ed.SINGULAR[many];
		const raw = { [many]: [{ name: 'A', index_lists: [], default: '1' }] };
		ed.materialiseLegacyEntries(raw);
		same(raw[many][0], { name: 'A', index_lists: [], [VALUE_KEYS[kind][0]]: '1' }, `a ${kind}`);
	}
});

test('a kind of block is called by its name wherever one is spoken of, and never by its key', () => {
	const names = ed.KINDS.map((k) => ed.aKind(ed.SINGULAR[k]));
	same(names.filter((n) => !/^(a|an) [a-z]+([ /-][a-z]+)*$/.test(n) || /_|\bmin max\b|\bfarfield\b|reduction/.test(n)), [], 'not a name');
	same([ed.aKind('expression'), ed.aKind('inflow'), ed.aKind('min_max'), ed.aKind('waste_package'), ed.kindName('farfield'), ed.kindName('state_flux')],
		['an expression', 'an inflow', 'a min/max', 'a set of waste packages', 'far-field pathway', 'state flux']);
	const dir = new URL('../src/ui/', import.meta.url);
	for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		for (const line of readFileSync(new URL(f, dir), 'utf8').split('\n')) {
			assert(!/\bkind\)?\.replace\(\/_\/g/.test(line) || /KIND_LABEL/.test(line), `${f} says a kind by its key: ${line.trim()}`);
		}
	}
});
