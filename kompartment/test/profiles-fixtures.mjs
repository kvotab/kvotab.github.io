// Writes test/fixtures/profiles.json: what a Profile part reads of a run -- a far-field path cell by cell, a
// transport slice by slice -- as the application works it out (`chainProfile` in ../src/sim/profiles.js), for the
// Python, Julia and C++ engines to work out from the same states and compare with: an engine that holds a run
// answers this itself rather than sending the run over.
//
//     node test/profiles-fixtures.mjs
//
// For each case: the model, the run's output times and its states at them (`t`, `y`, a row per time), as the
// application solved it; and what each chain asked of that run comes to, or the words it is refused in. A number
// that is not finite is written as null. The models and the questions are the ones test/profiles.js asks of the
// application itself, each solved at a few output times, which is all a reading needs and keeps the file small.

import { readFileSync, writeFileSync } from 'node:fs';
import { Project } from '../src/domain/project.js';
import { run } from '../src/sim/runner.js';
import { chainProfile, ProfileError } from '../src/sim/profiles.js';
import { ALL_NUCLIDES } from '../src/domain/scenevalues.js';

const example = (name) => JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8'));
const numbers = (a) => Array.from(a, (v) => (Number.isFinite(v) ? v : null));

/** The bundled far-field example at a few output times, spread evenly, as one run with no split. */
function farfield(points = 6) {
	const raw = example('farfield');
	raw.simulation = { ...raw.simulation, output_times: [], output_points: points, spacing: 'linear', split: 'off' };
	delete raw.app;
	delete raw.scenes;
	return raw;
}

/**
 * A column as a transport of `n` slices that leaks into a sink, with or without nuclides, and an operation that adds
 * the slices up; a compartment outside it has the name the second slice has inside. test/profiles.js's `column`.
 */
function column(n, nuclides = null) {
	const by = nuclides ? { index_lists: ['Radionuclides'] } : {};
	return {
		name: 'Column',
		...(nuclides ? { nuclides } : {}),
		simulation: { start_time: 0, end_time: 10, output_points: 6, spacing: 'linear', solver: 'ndf', rtol: 1e-10, abstol: 1e-14, time_unit: 'year', split: 'off' },
		parameters: [{ name: 'k', value: 0.2, index_lists: [] }],
		transports: ['Col'],
		compartments: [
			{ name: 'Top', system: 'Col', transport: 'begin', initial: 'if(i == 1, 10, 0)', unit: 'mol', ...by },
			{ name: 'Foot', system: 'Col', transport: 'end', initial: '0', unit: 'mol', ...by },
			{ name: 'Sink', initial: '0', ...by },
			{ name: 'Top_2', initial: '0' },
		],
		expressions: [
			{ name: 'N', system: 'Col', transport: 'number', equation: String(n), index_lists: [] },
			{ name: 'i', system: 'Col', transport: 'counter', index_lists: [] },
			{ name: 'Total', system: 'Col', transport: 'operation', operation: 'sum', argument: 'all', ...by },
		],
		transfers: [
			{ name: 'Down', system: 'Col', from: 'Col.Top', to: 'Col.Foot', rate: 'k', ...by },
			{ name: 'Out', system: 'Col', from: 'Col.Foot', to: 'Sink', rate: 'k', ...by },
		],
	};
}

const cases = [];
/** One model solved, and the chains asked of its run: `[chain, nuclide]` pairs. */
function add(name, raw, asked) {
	const model = structuredClone(raw);
	const project = new Project(structuredClone(model));
	const results = run(project);
	const r = { project, system: results.system, t: results.t, y: results.y };
	cases.push({
		name,
		model,
		t: numbers(results.t),
		y: Array.from(results.y, (row) => numbers(row)),
		profiles: asked.map(([chain, nuclide]) => {
			try {
				const p = chainProfile(r, { chain, nuclide });
				const { values, depth, ...rest } = p;
				return { chain, nuclide, expected: { ...rest, depth: depth ? numbers(depth) : null, values: numbers(values) } };
			} catch (e) {
				if (!(e instanceof ProfileError)) throw e;
				return { chain, nuclide, error: e.message };
			}
		}),
	});
}

// A far-field path on matched layers: each nuclide, none, one it does not have, all of them; and a block that is no chain.
add('the far field', farfield(), [['Rock', 'U-234'], ['Rock', null], ['Rock', 'Pu-239'], ['Rock', ALL_NUCLIDES], ['Vault', null]]);

// Layers that are not matched to the path: the reference ones, a first layer shared out to the penetration depth.
const reference = farfield(5);
Object.assign(reference.farfields[0], { grid: 'reference', n_f: 4, n_m: 5, o_b: 1, n_b: '' });
add('reference layers', reference, [['Rock', null], ['Rock', ALL_NUCLIDES]]);

// Extra cells at an outlet that is not the rock going on: the path's own, none past the release point.
const outlet = structuredClone(reference);
Object.assign(outlet.farfields[0], { o_b: 2, n_b: '2' });
add('cells of its own at the outlet', outlet, [['Rock', 'Th-230']]);

// A path indexed by another list as well: that many paths added up, with no one depth.
const legs = farfield(6);
legs.index_lists = [{ name: 'Leg', indices: [{ name: 'North', enabled: true }, { name: 'South', enabled: true }] }];
legs.parameters.push({ name: 'tw_leg', value: 50, index_lists: ['Leg'], entries: [{ index: { Leg: 'South' }, value: 200 }] });
Object.assign(legs.farfields[0], { index_lists: ['Radionuclides', 'Leg'], tw: 'tw_leg', n_f: 4, n_m: 3, o_b: 4, n_b: '2', report_cells: true });
legs.compartments = legs.compartments.filter((c) => c.name === 'Vault').map((c) => ({ ...c, index_lists: ['Radionuclides', 'Leg'] }));
legs.transfers = legs.transfers.filter((x) => x.name === 'Leach').map((x) => ({ ...x, index_lists: ['Radionuclides', 'Leg'] }));
legs.expressions = [];
add('a path of two legs', legs, [['Rock', 'U-238'], ['Rock', 'U-234'], ['Rock', 'Th-230'], ['Rock', ALL_NUCLIDES]]);

// A path worked out semi-analytically has no cells.
const semi = farfield(4);
semi.farfields[0].method = 'semi-analytical';
add('a path worked out semi-analytically', semi, [['Rock', null]]);

// Transports, by each of their names: of one slice, of two, of five; by nuclide and not.
for (const [n, nuclides] of [[5, null], [5, ['Cs-137', 'Sr-90']], [1, null], [2, ['Cs-137']]]) {
	const asked = [];
	for (const chain of ['Col', 'Col.Top', 'Col.Foot']) {
		for (const nuclide of nuclides ? [null, nuclides.at(-1), ALL_NUCLIDES] : [null]) asked.push([chain, nuclide]);
	}
	add(`a transport of ${n} slice${n === 1 ? '' : 's'}${nuclides ? ` of ${nuclides.join(' and ')}` : ''}`, column(n, nuclides), asked);
}
// The unit of the run's own series of Begin: the model's for an inventory, where Begin has none of its own.
const plain = column(3, ['Cs-137']);
for (const c of plain.compartments) delete c.unit;
add('a transport in the model’s unit', plain, [['Col', null]]);
// Stable carbon beside C-14: each nuclide's own unit, and the two added up in no one unit.
const carbon = column(3);
carbon.index_lists = [
	{ name: 'Contaminants', for_contaminants: true, indices: [{ name: 'C-14' }, { name: 'Carbon_12', unit: 'kgC' }] },
	{ name: 'Radionuclides', for_nuclides: true, sub_set_of: 'Contaminants', indices: [{ name: 'C-14' }] },
];
for (const b of [...carbon.compartments, ...carbon.transfers, ...carbon.expressions.filter((e) => e.name === 'Total')]) {
	if (b.name === 'Top_2') continue;
	b.index_lists = ['Contaminants'];
	delete b.unit;
}
add('a transport of carbon', carbon, [['Col', 'Carbon_12'], ['Col', 'C-14'], ['Col', ALL_NUCLIDES]]);

// What is refused: a block, a name that is nothing, no name at all.
add('names that are no chain', column(3), [['Sink', null], ['Nowhere', null], ['', null], [null, null]]);
// A compartment in a transport's sub-system that is not its Begin or its End.
const beside = column(3);
beside.compartments.push({ name: 'Extra', system: 'Col', initial: '0' });
add('a compartment beside a transport', beside, [['Col.Extra', null], ['Col', null]]);
// A transport switched off, by whichever of its names; a name in it that is not in the model.
const off = column(3);
off.compartments[0].enabled = false;
off.transfers = off.transfers.filter((x) => x.name !== 'Out');
add('a transport switched off', off, [['Col', null], ['Col.Top', null], ['Col.Foot', null], ['Col.Nowhere', null]]);
// Something else switched off in a transport that runs does not name it.
const spare = column(3);
spare.compartments.push({ name: 'Extra', system: 'Col', initial: '0', enabled: false });
add('a block switched off inside a transport that runs', spare, [['Col.Extra', null]]);
// Nor is a block switched off anywhere else: beside the model's blocks, or in a sub-system that is no transport.
const lone = column(3);
lone.compartments.push({ name: 'Away', initial: '0', enabled: false }, { name: 'Away', system: 'Sub', initial: '0', enabled: false });
add('blocks switched off elsewhere', lone, [['Away', null], ['Sub.Away', null]]);

writeFileSync(new URL('./fixtures/profiles.json', import.meta.url), `${JSON.stringify({
	note: 'Written by test/profiles-fixtures.mjs: what a Profile part reads of a run, as the application works it out, '
		+ 'for the engines to work out from the same states.',
	all_nuclides: ALL_NUCLIDES,
	cases,
})}\n`);
console.log(cases.map((c) => `${c.name}: ${c.y.length} times x ${c.y[0]?.length ?? 0} states, `
	+ `${c.profiles.filter((p) => p.expected).length} read, ${c.profiles.filter((p) => p.error).length} refused`).join('\n'));
