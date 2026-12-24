/**
 * The times a model changes at: found in its equations (../src/domain/corners.js),
 * declared for the solver (../src/domain/switchtimes.js), and followed by every
 * run that has other values than the model's.
 *
 *   node test/run.js "^corners"      the part the suite runs
 *
 * A source open for five years out of a thousand is what all of it is about:
 * undeclared, every solver steps over it and the run says nothing was released.
 */

import { readFileSync } from 'node:fs';
import { setSwitchTimes, switchTimesText, undeclaredCorners } from '../src/domain/corners.js';
import { switchTimeProblems, switchTimes } from '../src/domain/switchtimes.js';
import { leftOutOfRun, modelWarnings } from '../src/domain/edit.js';
import { readNamesOrNumbers } from '../src/ui/readnum.js';
import { run } from '../src/sim/runner.js';
import { runProbabilistic, runRealization } from '../src/sim/probabilistic.js';
import { calibrate } from '../src/sim/calibrate.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`corners: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const same = (got, want, what) => assert(json(got) === json(want), `${what}: ${json(got)}, not ${json(want)}`);

/** A lake with one inflow, whose rate is the equation asked about. */
const lake = (rate, more = {}) => ({
	name: 'lake',
	simulation: {
		time_unit: 'year', start_time: 0, end_time: 1000, output_points: 11, spacing: 'linear',
		solver: 'ndf', rtol: 1e-6, abstol: 1e-9, ...more.simulation,
	},
	index_lists: more.index_lists ?? [],
	nuclides: more.nuclides ?? [],
	...(more.scenario ? { scenario: more.scenario } : {}),
	parameters: more.parameters ?? [
		{ name: 't_on', value: 400, index_lists: [] }, { name: 't_off', value: 405, index_lists: [] },
	],
	expressions: more.expressions ?? [],
	lookups: more.lookups ?? [],
	compartments: [{ name: 'Lake', initial: '0', index_lists: more.dims ?? [] }],
	transfers: [],
	inflows: [{ name: 'Leak', to: 'Lake', rate, index_lists: more.dims ?? [] }],
});

const PULSE = 'if(time > t_on, if(time <= t_off, 100, 0), 0)';
const entries = (m, opts) => undeclaredCorners(m, opts).map((c) => c.entry);

test('a time the clock is compared with is one, however it is written', () => {
	same(entries(lake(PULSE)), ['t_on', 't_off'], 'by name');
	same(entries(lake('if(time() >= 700, 1, 0) + if(300 < time, 1, 0)')), [300, 700], 'by number, either side');
	same(entries(lake('if(time - t_on > 50, 1, 0)')), [450], 'after a parameter');
	same(entries(lake('if(2 * time + 100 < 900, 1, 0)')), [400], 'a line in the time');
	same(entries(lake('if(-time > -250, 1, 0)')), [250], 'turned round');
	same(entries(lake('rampUp(time, 700, 800) - rampDown(time, t_off, 900)')), ['t_off', 700, 800, 900], 'the ends of ramps');
	same(entries(lake('if(time > t_on && time <= 500, 1, 0)')), ['t_on', 500], 'both sides of an and');
	same(entries(lake('if(time > end_time - 100, 1, 0)')), [900], 'before the end');
});

test('what is no time known in advance is not one', () => {
	same(entries(lake('if(mod(time, 100) > 50, 1, 0)')), [], 'a period');
	same(entries(lake('if(time > Lake, 1, 0)')), [], 'the state');
	same(entries(lake('if(time * time > 100, 1, 0)')), [], 'a square');
	same(entries(lake('if(Lake > 5, 1, 0) + sin(time)')), [], 'no comparison with the clock');
	same(entries(lake('if(time > 0, 1, 0) + if(time < 1000, 1, 0) + if(time > 5000, 1, 0)')), [], 'the ends of the run, and past them');
	same(entries(lake('if(time > nowhere, 1, 0)')), [], 'a name of nothing');
	same(entries(lake('if(time > , 1')), [], 'an equation half typed');
});

test('each is found once, says who switches there, and is not found where it is declared', () => {
	const m = lake(PULSE, { expressions: [
		{ name: 'open', equation: 'if(time > 400, 1, 0)', index_lists: [] },
		{ name: 'late', equation: 'if(time > t_on + 300, 1, 0)', index_lists: [] },
	] });
	same(undeclaredCorners(m).map((c) => [c.at, c.entry, c.blocks.sort()]),
		[[400, 't_on', ['Leak', 'open']], [405, 't_off', ['Leak']], [700, 700, ['late']]], 'the three');
	m.simulation.switch_times = [400, 't_off'];
	same(entries(m), [700], 'the one left');
	// A block the run leaves out is met by no solver.
	const off = lake('1', { expressions: [{ name: 'unread', equation: 'if(time > 300, 1, 0)', index_lists: [], enabled: false }] });
	same(entries(off, { leftOut: leftOutOfRun(off) }), [], 'switched off');
	same(entries(off), [300], 'and on');
});

test('a parameter with a time for each index is as many, and is declared by number', () => {
	const RN = { name: 'RN', for_contaminants: true, indices: [{ name: 'Cs-137' }, { name: 'Sr-90' }, { name: 'Tc-99', enabled: false }] };
	const per = (t_on, expressions = []) => lake(PULSE, {
		nuclides: ['Cs-137', 'Sr-90', 'Tc-99'], index_lists: [RN], dims: ['RN'], expressions,
		parameters: [t_on, { name: 't_off', value: 900, index_lists: [] }],
	});
	const t_on = { name: 't_on', value: 400, index_lists: ['RN'] };
	same(entries(per(t_on)), [400, 't_off'], 'the same at every index');
	same(entries(per({ ...t_on, entries: [{ index: { RN: 'Sr-90' }, value: 250 }, { index: { RN: 'Tc-99' }, value: 77 }] })),
		[250, 400, 't_off'], 'different ones, and none of an index switched off');
	same(entries(per({ ...t_on, entries: [{ index: { RN: 'Sr-90' }, value: 250 }, { index: { RN: 'Cs-137' }, value: 260 }] })),
		[250, 260, 't_off'], 'and not the value no index has');
	// Declared by the numbers, the list means what was found: by the name it is refused.
	const m = per(t_on);
	setSwitchTimes(m, entries(m));
	same([switchTimes(m), switchTimeProblems(m).length, entries(m)], [[400, 900], 0, []], 'after adding them');
	m.simulation.switch_times = ['t_on'];
	const [said] = switchTimeProblems(m);
	assert(/holds a value for each of RN/.test(said.message) && !/state/.test(said.message), said.message);
	// An expression made in a model with radionuclides is one a nuclide, and the same at each.
	const made = per({ name: 't_on', value: 400, index_lists: [] }, [{ name: 'shut', equation: 't_on + 5', index_lists: ['RN'] }]);
	made.inflows[0].rate = 'if(time > shut, 1, 0)';
	same(entries(made), [405], 'an expression, the same at every index');
	// Two of them in one comparison: which goes with which is the index's to say.
	const two = per(t_on);
	two.parameters[0].entries = [{ index: { RN: 'Sr-90' }, value: 250 }];
	two.parameters.push({ name: 'wait', value: 10, index_lists: ['RN'], entries: [{ index: { RN: 'Sr-90' }, value: 20 }] });
	two.inflows[0].rate = 'if(time > t_on + wait, 1, 0)';
	same(entries(two), [], 'two at once');
});

test('of a value a scenario, the one that runs', () => {
	const m = (scenario) => lake(PULSE, {
		scenario,
		index_lists: [{ name: 'Case', for_scenarios: true, indices: [{ name: 'Early' }, { name: 'Late' }] }],
		parameters: [
			{ name: 't_on', value: 1, index_lists: ['Case'], entries: [{ index: { Case: 'Early' }, value: 100 }, { index: { Case: 'Late' }, value: 800 }] },
			{ name: 't_off', value: 900, index_lists: [] },
		],
	});
	for (const [name, at] of [['Early', 100], ['Late', 800]]) {
		same(undeclaredCorners(m(name)).map((c) => [c.at, c.entry]), [[at, 't_on'], [900, 't_off']], name);
	}
});

test('the box reads names and numbers, and an empty one leaves nothing in the file', () => {
	same(readNamesOrNumbers('t_on, 1000; NearField.t_off'), ['t_on', 1000, 'NearField.t_off'], 'commas and semicolons');
	same(readNamesOrNumbers('400,5 1e3'), [400.5, 1000], 'a decimal comma');
	same(readNamesOrNumbers('400, 500'), [400, 500], 'a comma and a space');
	same(readNamesOrNumbers('t_1,t_2'), ['t_1', 't_2'], 'a comma after a digit in a name');
	same(readNamesOrNumbers('  '), [], 'nothing');
	const m = lake(PULSE);
	const before = json(m);
	setSwitchTimes(m, ['t_on', 1.5]);
	same([switchTimesText(m), m.simulation.switch_times], ['t_on, 1.5', ['t_on', 1.5]], 'written');
	same(readNamesOrNumbers(switchTimesText(m)), ['t_on', 1.5], 'and read back');
	setSwitchTimes(m, []);
	same(m, JSON.parse(before), 'emptied');
	assert(!('switch_times' in m.simulation), 'an empty list was left in the file');
});

// 100 a year for five years, and nothing leaves.
const HELD = 500;

test('undeclared, the source is stepped over; declared, it is all there', () => {
	const end = (m) => run(m).y.at(-1)[0];
	for (const solver of ['ndf', 'ros23', 'dp45', 'auto']) {
		const m = lake(PULSE, { simulation: { solver } });
		assert(end(m) === 0, `${solver} met the source by itself, which this test is no test of`);
		setSwitchTimes(m, entries(m));
		const held = end(m);
		assert(Math.abs(held / HELD - 1) < 1e-4, `${solver}: ${held} of ${HELD}`);
	}
});

const spread = (min, max) => ({ kind: 'unif', params: { min, max }, values: null, trmin: null, trmax: null, inorder: true, pos: 0 });

test('a realisation is restarted at the times it drew, not at the model’s', () => {
	const m = lake(PULSE, {
		simulation: { switch_times: ['t_on', 't_off'] },
		parameters: [{ name: 't_on', value: 400, index_lists: [], pdf: spread(100, 900) }],
		expressions: [{ name: 't_off', equation: 't_on + 5', index_lists: [] }],
	});
	const opts = { iterations: 6, seed: 3 };
	for (let i = 0; i < opts.iterations; i++) {
		const { results, values } = runRealization(structuredClone(m), opts, i);
		const held = results.y.at(-1)[0];
		assert(Math.abs(values[0].value - 400) > 5, 'the draw is the model’s own, which this test is no test of');
		assert(Math.abs(held / HELD - 1) < 1e-4, `opened at ${values[0].value}: ${held} of ${HELD}`);
	}
	// And so the sample as a whole, and a tornado's two ends.
	for (const more of [{}, { tornado: { low: 0.1, high: 0.9 } }]) {
		const r = runProbabilistic(structuredClone(m), { ...opts, ...more });
		const k = r.outputs.findIndex((o) => o.block === 'Lake');
		const n = r.t.length;
		const ends = Array.from({ length: r.iterations }, (_, i) => r.values[k][i * n + n - 1]);
		assert(ends.length > 1 && ends.every((v) => Math.abs(v / HELD - 1) < 1e-4), `${json(more)}: ${ends.join(' ')}`);
	}
	// The model's own values are its own again afterwards.
	same(switchTimes(m), [400, 405], 'the model');
});

test('waste packages failing over some years, and an optimiser moving the year, follow too', () => {
	const m = lake('0', { parameters: [{ name: 't_fail', value: 400, index_lists: [], pdf: spread(100, 900) }] });
	m.waste_packages = [{ name: 'Can', to: 'Lake', packages: '1', initial: '1000', failure: 'uniform', fail_from: 't_fail', fail_to: 't_fail + 2', index_lists: [] }];
	assert(switchTimes(m).includes(400), 'the year they start failing is no corner of the model');
	const moved = switchTimes(m, (name) => (name === 't_fail' ? 700 : null));
	assert(moved.includes(700) && !moved.includes(400), json(moved));
	// A name a run does not answer for is the model's.
	assert(switchTimes(m, () => null).includes(400), 'a run that says nothing about a parameter');

	// The year of opening from what the lake holds at 700, when it is 5 a year
	// from then on: an amount that is only there once the solver has met it.
	const c = lake('if(time > t_on, 5, 0)', { simulation: { switch_times: ['t_on'] }, parameters: [{ name: 't_on', value: 400, index_lists: [] }] });
	const out = calibrate(c, {
		targets: [{ output: 'Lake', when: 'end', value: 1250, scale: 'relative', weight: 1 }],
		variables: [{ key: 't_on', lower: 100, upper: 900, space: 'linear' }], method: 'lm', maxEvals: 60,
	});
	const at = out.values[0].value;
	assert(out.matched && Math.abs(at - 750) < 0.5, `opened at ${at}, not 750`);
});

test('the Simulation section offers what is found, under the box it goes in', () => {
	const app = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
	assert(/const missing = undeclaredCorners\(raw, \{ leftOut: state\.leftOut \}\);/.test(app), 'the row asks for the corners');
	assert(/setSwitchTimes\(raw, \[\.\.\.declaredSwitchTimes\(raw\), \.\.\.missing\.map\(\(c\) => c\.entry\)\]\);/.test(app), 'and adds them to what is there');
	assert(/setSwitchTimes\(raw, readNamesOrNumbers\(input\.value\)\);/.test(app), 'and the box is read by names and numbers');
	// A name in it that is no time is said on the strip, which leads to the box.
	const [said] = modelWarnings(lake(PULSE, { simulation: { switch_times: ['nobody'] } })).filter((w) => w.field === 'switch times');
	assert(said?.goto === 'switch-times' && /'switch-times': \(\) => \{/.test(app), 'the strip has no way to the box');
});
