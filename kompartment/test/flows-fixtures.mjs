// Writes test/fixtures/flows.json: what a scene's arrows, the diagram's holdings and *Where it goes* read of a run,
// as the application works them out (`sceneFlows` in ../src/sim/sceneflows.js, `heldAndCarried` and `flowAccount`
// in ../src/sim/flows.js), for the Python, Julia and C++ engines to work out from the same states and compare with:
// an engine that holds a run answers these itself rather than sending the run over.
//
//     node test/flows-fixtures.mjs
//
// For each case: the model, the run's output times and its states at them (`t`, `y`, a row per time), as the
// application solved it; and what each question asked of that run comes to. A series' NaN is written as null.
// Every case is solved at a few output times, which is all the readings need and keeps the file small.

import { readFileSync, writeFileSync } from 'node:fs';
import { Project } from '../src/domain/project.js';
import { run } from '../src/sim/runner.js';
import { heldAndCarried, flowAccount } from '../src/sim/flows.js';
import { sceneFlows } from '../src/sim/sceneflows.js';
import { ALL_NUCLIDES } from '../src/domain/scenevalues.js';

const example = (name) => JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8'));
const atFew = (raw, points) => {
	const m = structuredClone(raw);
	m.simulation = { ...m.simulation, output_points: points, split: 'off' };
	if (m.simulation.spacing === 'series' || m.simulation.spacing === 'both') {
		m.simulation.spacing = 'log';
		delete m.simulation.output_times;
	}
	return m;
};
const numbers = (a) => Array.from(a, (v) => (Number.isFinite(v) ? v : null));
// Every shape of every scene the model's app draws, as far as what each shows.
const sceneShapes = (raw) => (raw.scenes ?? []).flatMap((s) => (s.shapes ?? []).map((sh) => ({
	id: `${s.name ?? 'scene'}/${sh.id}`, series: sh.series ?? [],
})));

/**
 * The biosphere with its soil and its well in a sub-system: qualified names, and a shape that is a sub-system. The
 * transfers name them as they are now; the expressions, which read the well by its old name, are not needed here.
 */
function surfaced() {
	const m = example('biosphere');
	const inside = new Set(['Soil', 'Well']);
	for (const c of m.compartments) if (inside.has(c.name)) c.system = 'Surface';
	const q = (name) => (inside.has(name) ? `Surface.${name}` : name);
	for (const t of m.transfers) { t.from = t.from && q(t.from); t.to = t.to && q(t.to); }
	m.expressions = [];
	delete m.scenes;
	delete m.app;
	return m;
}

const cases = [];
function add(name, raw, { points = 25, families = [null], flows = [] } = {}) {
	const model = atFew(raw, points);
	const project = new Project(structuredClone(model));
	const results = run(project);
	const r = { project, system: results.system, t: results.t, y: results.y };
	cases.push({
		name,
		model,
		t: numbers(results.t),
		y: Array.from(results.y, (row) => numbers(row)),
		holdings: families.map((family) => {
			const h = heldAndCarried(r, { family });
			return {
				family,
				expected: {
					family: h.family, families: h.families, unit: h.unit,
					held: h.held.map((x) => ({ name: x.name, series: numbers(x.series) })),
					carried: h.carried.map((x) => ({ name: x.name, series: numbers(x.series) })),
				},
			};
		}),
		// The account of each family the holdings are asked of: what each place held, and every route's total.
		accounts: families.map((family) => {
			const a = flowAccount(r, { family });
			return {
				family,
				expected: {
					family: a.family, families: a.families, ...('unit' in a ? { unit: a.unit } : {}), t: numbers(a.t),
					places: a.places.map((x) => ({ key: x.key, label: x.label, block: x.block, series: numbers(x.series) })),
					links: a.links.map((l) => ({ kind: l.kind, name: l.name, from: l.from, to: l.to, cum: numbers(l.cum) })),
					...('held' in a ? { held: a.held } : {}),
				},
			};
		}),
		flows: flows.map(({ shapes, nuclide }) => {
			const f = sceneFlows(r, { shapes, nuclide });
			return {
				shapes, nuclide,
				expected: {
					nuclide: f.nuclide, unit: f.unit,
					arrows: f.arrows.map((a) => ({
						from: a.from, to: a.to, series: numbers(a.series), lines: a.lines, others: a.others,
					})),
				},
			};
		}),
	});
}

const bio = example('biosphere');
const bioShapes = [
	...sceneShapes(bio),
	{ id: 'soil I-129', series: [{ block: 'Soil', index: { Radionuclides: 'I-129' } }] },
	{ id: 'well', series: [{ block: 'Well' }] },
];
add('the biosphere', bio, {
	families: [null, 'Cl-36'],
	flows: [{ shapes: bioShapes, nuclide: 'I-129' }, { shapes: bioShapes, nuclide: ALL_NUCLIDES }, { shapes: bioShapes, nuclide: null }],
});
// A shape that is a sub-system: what moves inside it is no arrow, what crosses its edge is.
const surface = surfaced();
add('the biosphere in a sub-system', surface, {
	families: ['Se-79'],
	flows: [{ shapes: [{ id: 'surface', series: [{ block: 'Surface' }] }, { id: 'soil', series: [{ block: 'Surface.Soil' }] }],
		nuclide: 'Se-79' }],
});
const land = example('landscape');
add('the landscape', land, { families: [null], flows: [{ shapes: sceneShapes(land), nuclide: ALL_NUCLIDES }] });
const wp = example('waste-packages');
add('the waste packages', wp, {
	families: [null],
	flows: [{ shapes: wp.compartments.map((c) => ({ id: c.name, series: [{ block: c.name }] })), nuclide: ALL_NUCLIDES }],
});
const ff = example('farfield');
add('the far field', ff, {
	points: 12,
	families: [null],
	flows: [{ shapes: [...ff.compartments.map((c) => ({ id: c.name, series: [{ block: c.name }] })),
		...(ff.farfields ?? []).map((p) => ({ id: p.name, series: [{ block: p.name }] }))], nuclide: ALL_NUCLIDES }],
});
const rec = example('recorders');
add('a source and a running mean', rec, {
	families: [null],
	flows: [{ shapes: rec.compartments.map((c) => ({ id: c.name, series: [{ block: c.name }] })), nuclide: 'Cs-137' }],
});
add('a decay chain', example('decay-chain'), { families: [null, 'Np-237'] });

writeFileSync(new URL('./fixtures/flows.json', import.meta.url), `${JSON.stringify({
	note: 'Written by test/flows-fixtures.mjs: the readings a scene, the diagram and Where it goes ask of a run, as the '
		+ 'application works them out, for the engines to work out from the same states.',
	all_nuclides: ALL_NUCLIDES,
	cases,
})}\n`);
console.log(cases.map((c) => `${c.name}: ${c.y.length} times x ${c.y[0]?.length ?? 0} states, `
	+ `${c.holdings.length} holdings, ${c.accounts.length} accounts `
	+ `(${c.accounts.map((a) => `${a.expected.places.length} places, ${a.expected.links.length} links`).join('; ')}), `
	+ `${c.flows.length} flows`).join('\n'));
