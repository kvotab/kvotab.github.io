/**
 * When a run may keep the states it has, and when it has to solve again
 * (../src/domain/fingerprint.js).
 *
 *   node test/run.js "^kept states"      the part the suite runs
 *
 * The page asks `integrationFingerprint` whether an edit can have moved the
 * states. Wrong one way costs a solve nobody needed. Wrong the other way leaves
 * a wrong curve on screen under "the states were already right": another
 * scenario chosen in the Simulation section showed the last one's numbers, and
 * a half-life or a switch time changed nothing. So this edits a model in every
 * way a file can differ, runs both, and holds the answer to what the runs say.
 */

import { Project } from '../src/domain/project.js';
import { integrationFingerprint } from '../src/domain/fingerprint.js';
import { run } from '../src/sim/runner.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`kept states: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const NUCLIDES = ['U-238', 'Th-230', 'Ra-226'];

const model = () => ({
	name: 'kept', nuclides: [...NUCLIDES], scenario: 'Wet', systems: ['Sub'],
	simulation: {
		time_unit: 'year', start_time: 0, end_time: 1000, output_points: 11, spacing: 'linear',
		solver: 'ndf', rtol: 1e-6, abstol: 1e-9,
	},
	index_lists: [
		{ name: 'RN', for_contaminants: true, indices: NUCLIDES.map((name) => ({ name })) },
		{ name: 'Case', for_scenarios: true, indices: [{ name: 'Wet' }, { name: 'Dry' }] },
	],
	functions: [{ name: 'Twice', parameters: ['x'], equation: '2 * x' }],
	parameters: [
		{ name: 'k', value: 0.01, index_lists: ['RN'], entries: [{ index: { RN: 'Th-230' }, value: 0.02 }] },
		{ name: 'rain', value: 1, index_lists: ['Case'], entries: [{ index: { Case: 'Dry' }, value: 0.25 }] },
		{ name: 'dose', value: 3, index_lists: [] },
		{ name: 't_well', value: 333, index_lists: [] },
	],
	lookups: [{ name: 'Season', index_lists: [], interpolation: 'linear', points: [[0, 1], [500, 2], [1000, 1]] }],
	compartments: [
		{ name: 'Lake', index_lists: ['RN'], initial: '1000' },
		{ name: 'Sediment', index_lists: ['RN'], initial: '0' },
		{ name: 'Deep', system: 'Sub', index_lists: ['RN'], initial: '1' },
	],
	expressions: [
		{ name: 'share', index_lists: ['RN'], equation: 'Twice(k) * Season * rain' },
		{ name: 'Dose', index_lists: ['RN'], equation: 'Lake * dose' },
	],
	transfers: [
		{ name: 'Settle', from: 'Lake', to: 'Sediment', rate: 'share' },
		{ name: 'Down', from: 'Sediment', to: 'Sub.Deep', rate: '0.001' },
	],
	inflows: [{ name: 'Source', to: 'Lake', rate: '10', index_lists: ['RN'] }],
});

/** Each edit, and whether the states are to be worked out again after it. */
const EDITS = {
	'another scenario': [(m) => { m.scenario = 'Dry'; }, true],
	'a half-life': [(m) => { m.half_lives = { 'Ra-226': 10 }; }, true],
	'a nuclide made stable': [(m) => { m.half_lives = { 'Ra-226': 'stable' }; }, true],
	'the decay pairs': [(m) => { m.chains = [['U-238', 'Th-230', 0.5]]; }, true],
	'where a chain ends': [(m) => { m.simulation.decay_ceiling = 1000; }, true],
	'what an inventory is counted in': [(m) => { m.decay_unit = 'mol'; }, true],
	'a switch time': [(m) => { m.simulation.switch_times = [333]; }, true],
	'a switch time by name': [(m) => { m.simulation.switch_times = ['t_well']; }, true],
	'how often rates are worked out': [(m) => { m.simulation.min_change_time = 50; }, true],
	'a tolerance': [(m) => { m.simulation.rtol = 1e-3; }, true],
	'the solver': [(m) => { m.simulation.solver = 'ros23'; }, true],
	'the end of the run': [(m) => { m.simulation.end_time = 900; }, true],
	'the output times': [(m) => { m.simulation.output_points = 21; }, true],
	'the audit': [(m) => { m.simulation.mass_balance = true; }, true],
	'a function': [(m) => { m.functions[0].equation = '3 * x'; }, true],
	'a point of a table': [(m) => { m.lookups[0].points[1][1] = 3; }, true],
	'how a table is read': [(m) => { m.lookups[0].interpolation = 'below'; }, true],
	'a value of one index': [(m) => { m.parameters[0].entries[0].value = 0.03; }, true],
	'what a compartment starts with': [(m) => { m.compartments[0].initial = '900'; }, true],
	'a source switched off': [(m) => { m.inflows[0].enabled = false; }, true],
	'a sub-system switched off': [(m) => { m.disabled_systems = ['Sub']; }, true],
	'nothing': [() => {}, false],
	'the name': [(m) => { m.name = 'other'; }, false],
	'the comment of a block': [(m) => { m.compartments[0].comment = 'by the mill'; }, false],
	'a value only the dose reads': [(m) => { m.parameters[2].value = 4; }, false],
	'the seed': [(m) => { m.simulation.seed = 99; }, false],
};

const states = (m) => {
	const r = run(m);
	return JSON.stringify([Array.from(r.t), r.y.map((row) => Array.from(row))]);
};
const key = (m) => integrationFingerprint(new Project(m));

test('every edit that moves the states has them solved again, and one that cannot does not', () => {
	const was = { key: key(model()), states: states(model()) };
	assert(was.key, 'the model is never reused, which this test is no test of');
	for (const [name, [edit, again]] of Object.entries(EDITS)) {
		const m = model();
		edit(m);
		const moved = states(m) !== was.states;
		const solved = key(m) !== was.key;
		assert(solved || !moved, `${name}: the states moved, and the last run's were kept`);
		assert(solved === again, `${name}: ${solved ? 'solved again for nothing' : 'kept'}`);
		assert(moved === again, `${name}: the run is ${moved ? 'another' : 'the same'}, so the table above is wrong`);
	}
});

test('a switch time by name is the year it comes to', () => {
	const at = (year) => {
		const m = model();
		m.simulation.switch_times = ['t_well'];
		m.parameters[3].value = year;
		return m;
	};
	// No rate reads the parameter: only the list does.
	assert(states(at(333)) !== states(at(600)), 'the runs are the same, which this test is no test of');
	assert(key(at(333)) !== key(at(600)), 'the year moved, and the states were kept');
});
