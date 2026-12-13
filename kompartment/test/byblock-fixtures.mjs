// Writes test/fixtures/byblock.json: a run's outputs as an engine that keeps the run sends them, a block at a time
// (`page.byBlock` in the archive's meta: `packOutputs` and `unpackOutputs` in ../src/sim/byblock.js), for the Python,
// Julia and C++ engines to send of the same models and compare with.
//
//     node test/byblock-fixtures.mjs
//
// For each case: the model, and its outputs a block at a time as `packOutputs` writes them from the application's own
// list of them (the one `donePayload` sends the page). run.js checks that the file is what this writes, and that each
// case reads back to that list.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Project } from '../src/domain/project.js';
import { migrateKeys, materialiseShorthand, syncDerivedUnits } from '../src/domain/edit.js';
import { run, donePayload } from '../src/sim/runner.js';
import { packOutputs } from '../src/sim/byblock.js';

const example = (name) => JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8'));

/**
 * What no example has: a catalogue that carries stable carbon in kgC beside C-14 in becquerels (a unit that changes
 * within a block), a block indexed by object and then nuclide (its nuclide second in its index), one indexed by
 * object alone (an index and no nuclide), parameters indexed and not, an expression that cannot change over the run,
 * and derived values, one a number and one a series.
 */
export const BY_BLOCK_MODEL = {
	name: 'by block',
	simulation: {
		start_time: 0, end_time: 10, output_points: 3, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12,
		time_unit: 'year', split: 'off',
	},
	index_lists: [
		{ name: 'Contaminants', for_contaminants: true, indices: [{ name: 'C-14' }, { name: 'Carbon_12', unit: 'kgC' }] },
		{ name: 'Radionuclides', for_nuclides: true, sub_set_of: 'Contaminants', indices: [{ name: 'C-14' }] },
		{ name: 'Objects', indices: [{ name: 'A' }, { name: 'B' }] },
	],
	parameters: [
		{ name: 'k', index_lists: ['Objects'], value: 0.25, unit: '1/year', entries: [{ index: { Objects: 'B' }, value: 0.5 }] },
		{ name: 'c', value: 3 },
	],
	compartments: [
		{ name: 'Pool', initial: '1', index_lists: ['Contaminants'] },
		{ name: 'Soil', initial: '1', index_lists: ['Objects', 'Contaminants'] },
		{ name: 'Cell', initial: '2', index_lists: ['Objects'], unit: 'kg' },
	],
	transfers: [],
	expressions: [
		{ name: 'Twice', equation: '2 * c' },
		{ name: 'Held', equation: 'Cell * k', index_lists: ['Objects'], unit: 'kg/year' },
	],
	derived: [
		{ name: 'Peak', kind: 'max', of: 'Pool [C-14]' },
		{ name: 'Total', kind: 'integral', of: 'Cell [A]' },
	],
};

/**
 * The cases, each model's outputs as the application lists them and a block at a time. Each model as the page holds
 * it once opened, and sends it to an engine (`setModel` in ../src/ui/app.js): a flux out of a set of waste packages,
 * whose unit follows from no compartment, has none written, and takes its material's.
 */
export function byBlockCases() {
	const models = [['by block', BY_BLOCK_MODEL], ...['landscape', 'recorders', 'waste-packages', 'farfield'].map((n) => [n, example(n)])];
	return models.map(([name, raw]) => {
		const model = migrateKeys(structuredClone(raw));
		materialiseShorthand(model);
		syncDerivedUnits(model);
		delete model.scenes;
		delete model.app;
		// The words about the model, which no output reads.
		const bare = (v) => {
			if (Array.isArray(v)) v.forEach(bare);
			else if (v && typeof v === 'object') {
				delete v.description;
				delete v.comment;
				Object.values(v).forEach(bare);
			}
		};
		bare(model);
		const results = run(new Project(structuredClone(model)));
		const outputs = donePayload(results, results.outputs()).outputs;
		return { name, model, outputs, byBlock: packOutputs(outputs) };
	});
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const cases = byBlockCases().map(({ name, model, byBlock }) => ({ name, model, byBlock }));
	for (const c of cases) if (!c.byBlock) throw new Error(`${c.name}: an output is not what its block and index make of it`);
	const path = new URL('./fixtures/byblock.json', import.meta.url);
	writeFileSync(path, `${JSON.stringify({ cases }, null, 1)}\n`);
	console.log(`wrote ${fileURLToPath(path)}: ${cases.map((c) => `${c.name} (${c.byBlock.count})`).join(', ')}`);
}
