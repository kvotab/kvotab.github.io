/**
 * A chain by place: a run read slice by slice along a transport and cell by
 * cell along a far-field path (../src/sim/profiles.js), the arithmetic of the
 * two pictures drawn of it (../src/domain/profiles.js), the Profile part as
 * data and what keeps one from showing its chain (../src/domain/apps.js,
 * ../src/domain/appinputs.js), and the pictures as they are painted
 * (../src/ui/profilepaint.js).
 *
 * What is drawn on a page -- the part in the designer and in a running app,
 * its strip, the pointer over a cell, the files it saves -- is checked in a
 * browser: resources/tests/site/test-chrome-kompartment-profile.py.
 *
 *   node test/run.js "profiles:"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import { Project } from '../src/domain/project.js';
import { run } from '../src/sim/runner.js';
import { buildSystem } from '../src/sim/builder.js';
import { chainProfile, ProfileError, PROFILE_MOST } from '../src/sim/profiles.js';
import * as pf from '../src/domain/profiles.js';
import { layerDepths } from '../src/domain/farfield.js';
import * as apps from '../src/domain/apps.js';
import * as ai from '../src/domain/appinputs.js';
import * as ed from '../src/domain/edit.js';
import { ALL_NUCLIDES } from '../src/domain/scenevalues.js';
import { scaleFor, rampOf, tintAt, positionOn } from '../src/ui/holdings.js';
import { paintCurve, paintMap } from '../src/ui/profilepaint.js';
import { SvgCanvas } from '../src/ui/svgcanvas.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`profiles: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');

function close(a, b, rel, msg) {
	assert(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300), `${msg ?? 'not close'}: ${a} against ${b}`);
}

function throws(fn, pattern, msg) {
	try {
		fn();
	} catch (e) {
		assert(e instanceof ProfileError && pattern.test(e.message), `${msg ?? 'the wrong error'}: ${e.name}: ${e.message}`);
		return;
	}
	throw new Error(`${msg ?? 'nothing was refused'}: no error`);
}

/** The bundled far-field example, as the file has it. */
const farfield = () => JSON.parse(src('../examples/farfield.json'));

/** The example's run, made once: half a second of solving that five tests read. */
let farRun = null;
function far() {
	farRun ??= run(new Project(farfield()));
	return farRun;
}

/** One series of a run, by its label. */
function seriesOf(r, label) {
	const o = r.outputs().find((x) => x.label === label);
	assert(o, `the run has no series called ${label}`);
	return r.series(o);
}

/**
 * A column as a transport of `n` slices that leaks into a sink, with or
 * without nuclides, and an operation that adds the slices up. A compartment
 * outside it has the name the second slice has inside.
 */
function column(n, nuclides = null) {
	const by = nuclides ? { index_lists: ['Radionuclides'] } : {};
	return {
		name: 'Column',
		...(nuclides ? { nuclides } : {}),
		simulation: { start_time: 0, end_time: 10, output_points: 6, spacing: 'linear', solver: 'ndf', rtol: 1e-10, abstol: 1e-14, time_unit: 'year' },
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

/** A reading made up: `times` output times, `along` places, `layers` behind each, the value of a cell its own number. */
function reading({ times = 2, along = 3, layers = 2, depth = null, release = along, names = null } = {}) {
	const rows = layers + 1;
	const values = new Float64Array(times * along * rows);
	for (let i = 0; i < values.length; i++) values[i] = i + 1;
	return {
		chain: 'P', kind: layers ? 'farfield' : 'transport', nuclide: 'A', nuclides: ['A'], unit: 'Bq',
		along, release, layers, depth: depth ? Float64Array.from(depth) : null, times, values, ...(names ? { names } : {}),
	};
}

// --- the run, read by place ----------------------------------------------------------------

test('a far-field path is read cell by cell: its fracture cells and the layers behind each, at every output time', () => {
	const r = far();
	const p = chainProfile(r, { chain: 'Rock', nuclide: 'U-234' });
	const { values, depth, ...rest } = p;
	assert(json(rest) === json({
		chain: 'Rock', kind: 'farfield', nuclide: 'U-234', nuclides: ['U-238', 'U-234', 'Th-230'], unit: 'Bq',
		along: 25, release: 20, layers: 20, times: r.t.length,
	}), json(rest));
	assert(values instanceof Float64Array && values.length === r.t.length * 25 * 21, `${values.length} values`);
	// What the cells this side of the release point hold is what the path holds, which the run reports.
	for (const nuclide of p.nuclides) {
		const q = chainProfile(r, { chain: 'Rock', nuclide });
		const held = seriesOf(r, `Rock held [${nuclide}]`);
		for (const k of [0, 1, 700, 2000, 3500, r.t.length - 1]) {
			let sum = 0;
			for (let i = 0; i < q.release; i++) for (let j = 0; j <= q.layers; j++) sum += q.values[(k * q.along + i) * 21 + j];
			close(sum, held[k], 1e-12, `${nuclide} at ${r.t[k]}`);
		}
	}
	// A path starts empty, and while it fills there is more at the inlet than at the far end, where there is some.
	assert(values.slice(0, 25 * 21).every((v) => v === 0), 'something is in the path before the run starts');
	const along = pf.alongOf(p);
	const mid = pf.nearestTime(r.t, 1e4) * 25;
	assert(along[mid] > 100 * along[mid + 24] && along[mid + 24] > 0, `the inlet is not where there is most: ${along[mid]} against ${along[mid + 24]}`);
});

test('the cells of a path are of the nuclide asked for: its first where it has none of that name, and all of them added up', () => {
	const r = far();
	const [a, b, c] = ['U-238', 'U-234', 'Th-230'].map((nuclide) => chainProfile(r, { chain: 'Rock', nuclide }));
	const none = chainProfile(r, { chain: 'Rock' });
	const odd = chainProfile(r, { chain: 'Rock', nuclide: 'Pu-239' });
	assert(none.nuclide === 'U-238' && odd.nuclide === 'U-238', `${none.nuclide}, ${odd.nuclide}`);
	const all = chainProfile(r, { chain: 'Rock', nuclide: ALL_NUCLIDES });
	assert(all.nuclide === ALL_NUCLIDES && json(all.nuclides) === json(a.nuclides));
	let differ = false;
	for (let i = 0; i < a.values.length; i += 977) {
		assert(none.values[i] === a.values[i] && odd.values[i] === a.values[i], 'the first nuclide is not the one read');
		close(all.values[i], a.values[i] + b.values[i] + c.values[i], 1e-12, `all together at ${i}`);
		if (a.values[i] !== b.values[i]) differ = true;
	}
	assert(differ, 'two nuclides read alike');
});

test('a path’s rows are given their depths: the water’s own in front of the layers, as the run lays them out', () => {
	const r = far();
	const { depth } = chainProfile(r, { chain: 'Rock' });
	assert(depth instanceof Float64Array && depth.length === 21);
	// F = 1e5 over TW = 50 is a wetted surface of 2000 a metre, so the water is half a millimetre deep.
	close(depth[0], 5e-4, 1e-12, 'half the aperture');
	// The Guide's own numbers for this example: 3.6 mm, growing by 1.44, to 12.5 m in all.
	assert(Math.abs(depth[1] - 0.0036) < 5e-5, `the first layer is ${depth[1]} m`);
	for (let j = 2; j <= 20; j++) assert(Math.abs(depth[j] / depth[j - 1] - 1.44) < 0.005, `layer ${j} is ${depth[j] / depth[j - 1]} times the one before`);
	close(depth.slice(1).reduce((s, d) => s + d, 0), 12.5, 1e-9, 'the layers together');
	// The path says so itself, at the model's values as the run starts.
	const path = r.system.paths[0];
	const geo = path.geometryAt(r.system.evaluateAlgebraic(r.t[0], r.y[0]), 0);
	assert(geo.aw === 2000 && json([...geo.d]) === json([...depth.slice(1)]), `${geo.aw}`);

	// Layers that are not matched to the path are the reference ones: PENDEP shared out from a first layer.
	const raw = farfield();
	Object.assign(raw.farfields[0], { grid: 'reference', n_f: 4, n_m: 5, o_b: 1, n_b: '' });
	raw.simulation.output_times = [];
	raw.simulation.output_points = 5;
	raw.simulation.spacing = 'linear';
	const q = chainProfile(run(new Project(raw)), { chain: 'Rock' });
	assert(q.along === 4 && q.release === 4 && q.layers === 5 && q.depth.length === 6, json([q.along, q.release, q.layers]));
	close(q.depth[0], 5e-4, 1e-12);
	close(q.depth.slice(1).reduce((s, d) => s + d, 0), 12.5, 1e-9, 'the reference layers together');
	assert(q.depth.slice(1).every((d, j, all) => d > 0 && (j === 0 || d >= all[j - 1])), json([...q.depth]));
	assert(json([...q.depth.slice(1)]) === json([...layerDepths(12.5, 5, 2000, '')]), json([...q.depth]));

	// Extra cells at an outlet that is not the rock going on are the path's own: none of them is past the release point.
	Object.assign(raw.farfields[0], { o_b: 2, n_b: '2' });
	const own = run(new Project(raw));
	const o = chainProfile(own, { chain: 'Rock' });
	assert(o.along === 6 && o.release === 6, json([o.along, o.release]));
	const held = seriesOf(own, 'Rock held [U-238]');
	const last = own.t.length - 1;
	let sum = 0;
	for (let i = 0; i < 6; i++) for (let j = 0; j <= 5; j++) sum += o.values[(last * 6 + i) * 6 + j];
	close(sum, held[last], 1e-12, 'a path with cells of its own at the outlet');
});

test('each cell read is the cell the run lists under that name, and a path indexed by another list as well is that many paths added up, with no one depth', () => {
	const raw = farfield();
	raw.index_lists = [{ name: 'Leg', indices: [{ name: 'North', enabled: true }, { name: 'South', enabled: true }] }];
	raw.parameters.push({ name: 'tw_leg', value: 50, index_lists: ['Leg'], entries: [{ index: { Leg: 'South' }, value: 200 }] });
	Object.assign(raw.farfields[0], {
		index_lists: ['Radionuclides', 'Leg'], tw: 'tw_leg', n_f: 4, n_m: 3, o_b: 4, n_b: '2', report_cells: true,
	});
	raw.compartments = raw.compartments.filter((c) => c.name === 'Vault').map((c) => ({ ...c, index_lists: ['Radionuclides', 'Leg'] }));
	raw.transfers = raw.transfers.filter((x) => x.name === 'Leach').map((x) => ({ ...x, index_lists: ['Radionuclides', 'Leg'] }));
	raw.expressions = [];
	raw.simulation.output_times = [];
	raw.simulation.output_points = 6;
	raw.simulation.spacing = 'linear';
	delete raw.app;
	const r = run(new Project(raw));
	const last = r.t.length - 1;
	const all = chainProfile(r, { chain: 'Rock', nuclide: ALL_NUCLIDES });
	const together = new Float64Array(all.values.length);
	for (const nuclide of ['U-238', 'U-234', 'Th-230']) {
		const p = chainProfile(r, { chain: 'Rock', nuclide });
		assert(p.along === 6 && p.release === 4 && p.layers === 3 && p.times === r.t.length, json([p.along, p.release, p.layers, p.times]));
		assert(p.depth === null, 'two paths side by side were given one depth');
		let some = 0;
		for (let i = 0; i < p.along; i++) {
			for (let j = 0; j <= p.layers; j++) {
				const name = `Rock.${pf.cellName(p, i, j)}`;
				const north = seriesOf(r, `${name} [${nuclide}, North]`);
				const south = seriesOf(r, `${name} [${nuclide}, South]`);
				for (const k of [0, 1, 3, last]) {
					const at = (k * p.along + i) * (p.layers + 1) + j;
					assert(p.values[at] === north[k] + south[k], `${name} of ${nuclide} at ${r.t[k]}: ${p.values[at]} against ${north[k]} + ${south[k]}`);
					together[at] += p.values[at];
				}
				// The legs differ, so a cell read twice from one of them would show.
				if (north[last] !== south[last] && north[last] > 0) some++;
			}
		}
		assert(some > (nuclide === 'U-238' ? 20 : 0), `the two legs hold the same of ${nuclide} in all but ${some} cells`);
	}
	for (let i = 0; i < together.length; i++) if (together[i]) close(all.values[i], together[i], 1e-12, `all together at ${i}`);
	assert(all.depth === null && all.nuclide === ALL_NUCLIDES);
});

test('a transport is read slice by slice, the ones between Begin and End included, by whichever of its names it is asked for', () => {
	for (const [n, nuclides] of [[5, null], [5, ['Cs-137', 'Sr-90']], [1, null], [2, ['Cs-137']]]) {
		const r = run(new Project(column(n, nuclides)));
		// The chain as the run was built with it, first to last: Begin, the slices between named after it, and End.
		const elements = r.system.builtFrom.transportElements;
		assert(elements instanceof Map && json([...elements.keys()]) === '["Col"]');
		const want = n === 1 ? ['Col.Top'] : ['Col.Top', ...Array.from({ length: n - 2 }, (_, e) => `Col.Top_${e + 2}`), 'Col.Foot'];
		assert(json(elements.get('Col')) === json(want), json(elements.get('Col')));
		for (const chain of ['Col', 'Col.Top', 'Col.Foot']) {
			for (const nuclide of nuclides ? [null, nuclides.at(-1), ALL_NUCLIDES] : [null]) {
				const p = chainProfile(r, { chain, nuclide });
				const { values, ...rest } = p;
				const of = !nuclides ? null : nuclide === ALL_NUCLIDES && nuclides.length > 1 ? ALL_NUCLIDES : (nuclides.includes(nuclide) ? nuclide : nuclides[0]);
				assert(json(rest) === json({
					chain: 'Col', kind: 'transport', nuclide: of, nuclides: nuclides ?? [], unit: 'mol',
					along: n, release: n, layers: 0, depth: null, names: want.map((q) => q.slice(4)), times: r.t.length,
				}), `${n} by ${chain}: ${json(rest)}`);
				// Every slice starts as Begin says: ten in the first, nothing in the rest.
				assert(values[0] === (of === ALL_NUCLIDES ? 20 : 10) && values.slice(1, n).every((v) => v === 0), json([...values.slice(0, n)]));
				// What the slices hold together is what the chain's own operation adds up to.
				const labels = !nuclides ? ['Col.Total'] : (of === ALL_NUCLIDES ? nuclides : [of]).map((x) => `Col.Total [${x}]`);
				const totals = labels.map((label) => seriesOf(r, label));
				for (let k = 0; k < r.t.length; k++) {
					let sum = 0;
					for (let i = 0; i < n; i++) sum += values[k * n + i];
					close(sum, totals.reduce((s, col) => s + col[k], 0), 1e-9, `${n} slices at ${r.t[k]}`);
				}
				// Down the column as the run goes: the second slice has taken some up by the end.
				if (n > 2) assert(values[(r.t.length - 1) * n + 1] > 0.5, 'nothing has moved down the column');
			}
		}
	}
	// The unit is the one the run's own series of Begin are in: the model's for an inventory, where Begin has none of its own.
	const plain = column(3, ['Cs-137']);
	for (const c of plain.compartments) delete c.unit;
	assert(chainProfile(run(new Project(plain)), { chain: 'Col' }).unit === 'Bq');
	// And on a catalogue that carries stable carbon beside C-14, each nuclide's own, as Begin's series of it say:
	// kgC, and Bq; the two added up are in no one unit.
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
	const kr = run(new Project(carbon));
	for (const [nuclide, want] of [['Carbon_12', 'kgC'], ['C-14', 'Bq'], [ALL_NUCLIDES, null]]) {
		const p = chainProfile(kr, { chain: 'Col', nuclide });
		const said = kr.outputs().find((o) => o.block === 'Col.Top' && o.nuclide === nuclide)?.unit;
		assert(p.nuclide === nuclide && p.unit === want && (nuclide === ALL_NUCLIDES || said === want), `${nuclide}: ${p.unit}, its series ${said}`);
	}
});

test('a name that is no chain of the run is refused, with what is wrong: a block, nothing, a path with no cells, a reading too large', () => {
	const r = run(new Project(column(3)));
	throws(() => chainProfile(r, { chain: 'Sink' }), /^'Sink' is no far-field path and no transport of this run\.$/);
	throws(() => chainProfile(r, { chain: 'Nowhere' }), /^'Nowhere' is no far-field path and no transport of this run\.$/);
	throws(() => chainProfile(r, { chain: '' }), /^No chain is named\.$/);
	throws(() => chainProfile(r, {}), /^No chain is named\.$/);
	// Nor is a block beside a path the path.
	throws(() => chainProfile(far(), { chain: 'Vault' }), /^'Vault' is no far-field path and no transport of this run\.$/);
	// Nor a compartment that stands in a transport's sub-system without being its Begin or its End.
	const beside = column(3);
	beside.compartments.push({ name: 'Extra', system: 'Col', initial: '0' });
	assert(ai.chainOf(beside, 'Col.Extra') === null, json(ai.chainOf(beside, 'Col.Extra')));
	throws(() => chainProfile(run(new Project(beside)), { chain: 'Col.Extra' }), /^'Col\.Extra' is no far-field path and no transport of this run\.$/);
	// A transport that is switched off is not in the run.
	const off = column(3);
	off.compartments[0].enabled = false;
	off.transfers = off.transfers.filter((x) => x.name !== 'Out');
	// By whichever of its names it is asked for: a part names it by its Begin, which is the block that is switched off.
	const offRun = run(new Project(off));
	for (const chain of ['Col', 'Col.Top', 'Col.Foot']) {
		throws(() => chainProfile(offRun, { chain }), /^'Col' is switched off, or is no chain in this run: it has no compartments to show\.$/, chain);
	}
	// A name that is not in the model is no chain, where it would stand in a transport that is switched off too.
	throws(() => chainProfile(offRun, { chain: 'Col.Nowhere' }), /^'Col\.Nowhere' is no far-field path and no transport of this run\.$/);
	// Something else switched off in a transport that runs does not name it.
	const spare = column(3);
	spare.compartments.push({ name: 'Extra', system: 'Col', initial: '0', enabled: false });
	throws(() => chainProfile(run(new Project(spare)), { chain: 'Col.Extra' }), /^'Col\.Extra' is no far-field path and no transport of this run\.$/);
	// Nor is a block that is switched off anywhere else a chain: beside the model's blocks, or in a sub-system that is no transport.
	const lone = column(3);
	lone.compartments.push({ name: 'Away', initial: '0', enabled: false }, { name: 'Away', system: 'Sub', initial: '0', enabled: false });
	const loneRun = run(new Project(lone));
	for (const chain of ['Away', 'Sub.Away']) {
		throws(() => chainProfile(loneRun, { chain }), new RegExp(`^'${chain.replace('.', '\\.')}' is no far-field path and no transport of this run\\.$`), chain);
	}
	// A path worked out semi-analytically has a state a nuclide for what it holds, and no cells.
	const raw = farfield();
	raw.farfields[0].method = 'semi-analytical';
	const project = new Project(raw);
	const system = buildSystem(project);
	throws(() => chainProfile({ project, system, t: [0], y: [new Float64Array(system.layout.size ?? 64)] }, { chain: 'Rock' }),
		/^'Rock' is worked out semi-analytically and has no cells to show: a path worked out on cells has\.$/);
	// A run reported at more times than can be handed over is refused before anything is read.
	const f = far();
	const many = Math.floor(PROFILE_MOST / (25 * 21)) + 1;
	throws(() => chainProfile({ project: f.project, system: f.system, t: { length: many }, y: [] }, { chain: 'Rock' }),
		/^'Rock' is 525 places at 60,953 output times, which is more than can be drawn: report the run at fewer times\.$/);
	assert(PROFILE_MOST === 32e6);
});

test('the run is read where it is held, for the page that asks: the worker’s answer hands the numbers over, and a part lets go of what it read before', () => {
	const worker = src('../src/worker/sim-worker.js');
	// Asked of the engine that holds the run, where one does; brought over and read here where it does not answer (`readHeld`).
	assert(/if \(msg\.type === 'profile'\) \{\s+try \{\s+if \(!last \|\| last\.id !== msg\.id\) throw new Error\('The run on show is no longer held here: run it again\.'\);\s+(?:\/\/[^\n]*\s+)*const asked = \{ chain: msg\.chain \?\? null, nuclide: msg\.nuclide \?\? null \};\s+const profile = await readHeld\(last, 'profile', asked, \(r\) => chainProfile\(r, asked\)\);/.test(worker),
		'the worker does not read the run it holds');
	assert(/const buffers = \[profile\.values\.buffer, \.\.\.\(profile\.depth \? \[profile\.depth\.buffer\] : \[\]\)\];\s+self\.postMessage\(\{ type: 'profile', id: msg\.id, key: msg\.key, ok: true, profile \}, buffers\);/.test(worker),
		'the numbers are copied across');
	assert(/self\.postMessage\(\{ type: 'profile', id: msg\.id, key: msg\.key, ok: false, message: e\.message \?\? String\(e\) \}\);/.test(worker));
	const app = src('../src/ui/app.js');
	const at = (name) => app.slice(app.indexOf(`\nfunction ${name}(`), app.indexOf('\n}\n', app.indexOf(`\nfunction ${name}(`)));
	assert(/profile: \(chain, nuclide, user\) => readingOf\(r, 'profile', \{ chain, nuclide: nuclide \?\? null \}, user\),/.test(at('appResults')), 'a part cannot ask');
	assert(/if \(m\.type === 'profile' \|\| m\.type === 'scene-flows'\) \{ acceptReading\(m\); return; \}/.test(app) && /\|\| m\.type === 'profile'\n/.test(app), 'the answer does not reach the page');
	// A profile is read where the run is, carried in the answer's `profile`, and filed under the nuclide it turned out to be of too.
	assert(/profile: \{\s+work: chainProfile,\s+field: 'profile',[\s\S]*?also: \(question, data\) => \(\{ chain: question\.chain, nuclide: data\.nuclide \?\? null \}\),\s+failed: 'The chain could not be read\.',/.test(app),
		'a profile is not read as a profile');
	// One reading a question, shared by the parts that read it; what a part read before goes when nobody reads it.
	const of = at('readingOf');
	assert(/const key = `\$\{kind\}\\u0000\$\{JSON\.stringify\(question\)\}`;/.test(of), 'two questions are filed as one');
	assert(/const was = store\.ofUser\.get\(user\);\s+if \(was && was !== entry\) \{\s+was\.users\.delete\(user\);\s+if \(!was\.users\.size\) for \(const k of was\.keys\) store\.byKey\.delete\(k\);/.test(of), 'a reading nobody reads is kept');
	assert(/if \(!entry\) \{[\s\S]*?askReading\(r, entry, key, kind, question\);\s+\}\s+entry\.users\.add\(user\);/.test(of), 'a reading is asked for twice');
	const ask = at('askReading');
	assert(/if \(r\.local && READINGS\[kind\]\.work\) \{[\s\S]*?const \{ work, field \} = READINGS\[kind\];[\s\S]*?\[field\]: work\(r\.local\.results, question\)/.test(ask), 'a run in this thread is not read here');
	assert(/if \(!worker \|\| r\.detached\) \{\s+failed\(READINGS\[kind\]\.gone\);/.test(ask), 'a run nobody holds is asked for');
	assert(/failed: 'The chain could not be read\.',\s+gone: RUN_NOT_HELD,/.test(app)
		&& /const RUN_NOT_HELD = 'The run on show is no longer held: run the model again to see it here\.';/.test(app), 'a chain nobody holds is not said to be gone');
	assert(/ensureWorker\(\)\.postMessage\(\{ type: kind, id: r\.runId, key, \.\.\.question \}\);/.test(ask));
	// An answer for the run it was asked of, filed under whatever else its kind says it answers.
	const accept = at('acceptReading');
	assert(/if \(!r \|\| m\.id !== r\.runId\) return;/.test(accept) && /if \(!entry \|\| !entry\.pending \|\| !kind\) return;/.test(accept), 'an old answer is drawn');
	assert(/const named = also \? `\$\{m\.type\}\\u0000\$\{JSON\.stringify\(also\)\}` : null;\s+if \(named && !store\.byKey\.has\(named\)\) \{\s+store\.byKey\.set\(named, entry\);\s+entry\.keys\.push\(named\);/.test(accept));
	assert(/entry\.settle\(\);\s+if \(r === state\.results \|\| r === state\.prob\) renderAppResults\(\);/.test(accept));
});

// --- the arithmetic of the pictures --------------------------------------------------------

test('a curve along a path is of everything at each place, of the fracture or of the rock beside it; a chain with no layers holds one thing a place', () => {
	const p = reading({ times: 2, along: 3, layers: 2 });
	// Values 1..18: at time 0 place 0 holds 1, 2, 3 down its rows.
	assert(json([...pf.alongOf(p)]) === '[6,15,24,33,42,51]' && json([...pf.alongOf(p, 'all')]) === '[6,15,24,33,42,51]');
	assert(json([...pf.alongOf(p, 'fracture')]) === '[1,4,7,10,13,16]');
	assert(json([...pf.alongOf(p, 'matrix')]) === '[5,11,17,23,29,35]');
	const flat = reading({ times: 2, along: 3, layers: 0 });
	assert(pf.alongOf(flat, 'matrix') === flat.values, 'a chain with no layers is added up');
	assert(pf.cellName(p, 2, 0) === 'F3' && pf.cellName(p, 2, 2) === 'M3_2' && pf.placeName(p, 0) === 'F1');
	const named = reading({ along: 2, layers: 0, names: ['Top', 'Foot'] });
	assert(pf.cellName(named, 1) === 'Foot' && pf.placeName(named, 0) === 'Top' && pf.placeName(named, 5) === '');
});

test('a map is by amount or over each cell’s depth, and a picture’s scale runs to the most there is by size', () => {
	const p = reading({ times: 1, along: 2, layers: 2, depth: [0.5, 2, 4] });
	assert(json([...pf.overDepth(p)]) === json([1 / 0.5, 2 / 2, 3 / 4, 4 / 0.5, 5 / 2, 6 / 4]));
	assert(pf.overDepth(reading({ layers: 2 })) === null, 'a reading with no depths is divided by something');
	assert(pf.topOf(Float64Array.from([1, -7, 3])) === 7 && pf.topOf(Float64Array.from([NaN, 2, Infinity, -Infinity])) === 2 && pf.topOf(new Float64Array(3)) === 0);
});

test('places fall along the axis by number, or with a length as equal stretches of it to the release point and beyond', () => {
	const p = reading({ along: 5, release: 4, layers: 1 });
	const n = pf.placesAlong(p);
	assert(json([...n.x]) === '[1,2,3,4,5]' && json([...n.edges]) === '[0.5,1.5,2.5,3.5,4.5,5.5]' && n.release === 4.5 && n.measured === false, json(n));
	const m = pf.placesAlong(p, 200);
	assert(json([...m.x]) === '[25,75,125,175,225]' && json([...m.edges]) === '[0,50,100,150,200,250]' && m.release === 200 && m.measured === true, json(m));
	// No cells past the release point: no rule to draw.
	const whole = pf.placesAlong(reading({ along: 3, layers: 0 }), 6);
	assert(whole.release === null && json([...whole.x]) === '[1,3,5]');
	// A length that is none leaves the places numbered.
	for (const length of [0, -3, NaN, Infinity, null, undefined]) assert(pf.placesAlong(p, length).measured === false, String(length));
});

test('layers fall down a map by depth, evenly or by the logarithm, and by number where they have no one depth', () => {
	// Layers of 1, 2, 4 and 8 mm: 15 mm in all.
	const p = reading({ along: 1, layers: 4, depth: [5e-4, 0.001, 0.002, 0.004, 0.008] });
	const lin = pf.depthRows(p, 'linear');
	assert(lin.log === false && Math.abs(lin.total - 0.015) < 1e-15, json(lin));
	assert(json([...lin.edges].map((v) => Number(v.toFixed(6)))) === json([0, 1 / 15, 3 / 15, 7 / 15, 1].map((v) => Number(v.toFixed(6)))));
	assert(json(lin.ticks.map((t) => t.depth)) === '[0.005,0.01,0.015]' && lin.ticks.every((t) => t.layer === null && Math.abs(t.at - t.depth / 0.015) < 1e-12));
	const log = pf.depthRows(p, 'log');
	assert(log.log === true && log.edges[0] === 0 && log.edges[4] === 1 && [1, 2, 3, 4].every((j) => log.edges[j] > log.edges[j - 1]), json([...log.edges]));
	// Each doubling of depth is as far down as the last, and the first layer stands as tall as the second.
	const step = [1, 2, 3, 4].map((j) => log.edges[j] - log.edges[j - 1]);
	close(step[0], Math.log(3) / Math.log(45), 1e-12, 'the first layer');
	close(log.edges[2] - log.edges[1], Math.log(3) / Math.log(45), 1e-12, 'the second layer');
	close(log.edges[3] - log.edges[2], Math.log(7 / 3) / Math.log(45), 1e-12, 'the third layer');
	// Lettered at the whole powers of ten there are: here one centimetre.
	assert(log.ticks.length === 2 && log.ticks.map((t) => Number(t.depth.toPrecision(6))).join() === '0.001,0.01', json(log.ticks));
	close(log.ticks[0].at, log.edges[1], 1e-9, 'a millimetre is where the first layer ends');
	// Rock that is all within one decade has no round depth in it: its deepest is lettered instead.
	const shallow = pf.depthRows(reading({ along: 1, layers: 2, depth: [1e-3, 4, 5] }), 'log');
	assert(shallow.log === true && json(shallow.ticks) === json([{ at: 1, depth: 9, layer: null }]), json(shallow.ticks));
	// The default is the logarithm; one layer, or none, has no logarithm to speak of.
	assert(pf.depthRows(p).log === true && pf.depthRows(reading({ along: 1, layers: 1, depth: [1e-3, 2] }), 'log').log === false);
	// No depths: equal rows, lettered by layer.
	const rows = pf.depthRows(reading({ along: 1, layers: 20 }), 'log');
	assert(rows.total === null && rows.log === false && json([...rows.edges].map((v) => Number(v.toFixed(4)))) === json(Array.from({ length: 21 }, (_, j) => j / 20)));
	assert(json(rows.ticks.map((t) => t.layer)) === '[4,8,12,16,20]' && rows.ticks.every((t) => t.depth === null) && Math.abs(rows.ticks[0].at - 3.5 / 20) < 1e-12);
});

test('a time named is the output time nearest it, and the first where none is', () => {
	const t = [0, 1, 10, 100, 1000];
	assert(pf.nearestTime(t, 9) === 2 && pf.nearestTime(t, 0.4) === 0 && pf.nearestTime(t, 5e5) === 4 && pf.nearestTime(t, 55) === 2 && pf.nearestTime(t, 56) === 3);
	assert(pf.nearestTime(t, null) === 0 && pf.nearestTime(t, NaN) === 0 && pf.nearestTime([], 3) === 0 && pf.nearestTime(null, 3) === 0);
});

test('blocks listed in order are a chain read off the run’s series: a place each, of the nuclide asked for, and waiting while a series is', () => {
	const r = run(new Project(column(4, ['Cs-137', 'Sr-90'])));
	const outputs = r.outputs();
	const columnOf = (i) => r.series(outputs[i]);
	const series = [{ block: 'Col.Top' }, { block: 'Col.Foot', index: { Radionuclides: 'Sr-90' } }, { block: 'Sink' }];
	const p = pf.listedProfile(outputs, series, 'Sr-90', columnOf, r.t.length);
	const { values, ...rest } = p;
	assert(json(rest) === json({
		chain: null, kind: 'listed', nuclide: 'Sr-90', nuclides: ['Cs-137', 'Sr-90'], unit: null, along: 3, release: 3, layers: 0, depth: null,
		names: ['Top', 'Foot [Sr-90]', 'Sink'], times: r.t.length, waiting: false,
	}), json(rest));
	// The column is in moles and the sink in the model's unit: no one unit says all three, and the two of the column have theirs.
	assert(pf.listedProfile(outputs, series.slice(0, 2), 'Sr-90', columnOf, r.t.length).unit === 'mol');
	const want = ['Col.Top [Sr-90]', 'Col.Foot [Sr-90]', 'Sink [Sr-90]'].map((label) => seriesOf(r, label));
	for (let k = 0; k < r.t.length; k++) for (let i = 0; i < 3; i++) assert(values[k * 3 + i] === want[i][k], `place ${i} at ${r.t[k]}`);
	// All together: the nuclides of a place added up; a place that is of one nuclide holds that one.
	const all = pf.listedProfile(outputs, series, ALL_NUCLIDES, columnOf, r.t.length);
	const k = r.t.length - 1;
	assert(all.nuclide === ALL_NUCLIDES);
	close(all.values[k * 3], seriesOf(r, 'Col.Top [Cs-137]')[k] + seriesOf(r, 'Col.Top [Sr-90]')[k], 1e-12);
	close(all.values[k * 3 + 1], seriesOf(r, 'Col.Foot [Sr-90]')[k], 1e-12);
	// All of one nuclide is that nuclide.
	assert(pf.listedProfile(outputs, series.slice(1, 2), ALL_NUCLIDES, columnOf, r.t.length).nuclide === 'Sr-90');
	// A nuclide the blocks are not of is their first; a place of another nuclide than the one on show holds none of it.
	const first = pf.listedProfile(outputs, series, 'Pu-239', columnOf, r.t.length);
	assert(first.nuclide === 'Cs-137' && first.values[k * 3 + 1] === 0 && first.values[k * 3] === seriesOf(r, 'Col.Top [Cs-137]')[k]);
	// Series that have not arrived are NaN: the reading says it is waiting.
	const late = pf.listedProfile(outputs, series, 'Sr-90', () => new Float64Array(r.t.length).fill(NaN), r.t.length);
	assert(late.waiting === true && Number.isNaN(late.values[0]));
	// Nothing listed: no places, and no nuclide to choose.
	const none = pf.listedProfile(outputs, [], null, columnOf, r.t.length);
	assert(none.along === 0 && none.nuclide === null && none.values.length === 0 && none.waiting === false);
	// Blocks that are not by nuclide: one number a place, and nothing to choose.
	const plain = run(new Project(column(3)));
	const outs = plain.outputs();
	const q = pf.listedProfile(outs, [{ block: 'Col.Top' }, { block: 'Col.Total' }], null, (i) => plain.series(outs[i]), plain.t.length);
	assert(q.nuclide === null && json(q.nuclides) === '[]' && q.values[1] === seriesOf(plain, 'Col.Total')[0], json([q.nuclide, q.nuclides]));
});

// --- the part, as data ---------------------------------------------------------------------

test('a Profile is a result of the palette: a chain or a list of blocks, a picture, and how the run is read onto it', () => {
	const spec = apps.COMPONENTS.profile;
	assert(spec && spec.group === 'output' && spec.name === 'Profile' && apps.OUTPUT_TYPES.has('profile'), json(spec));
	assert(!apps.SINGLE_SERIES.has('profile') && !apps.CURVE_TYPES.has('profile') && !apps.INPUT_TYPES.has('profile'));
	const c = apps.readComponent({ type: 'profile' });
	assert(json(Object.keys(c)) === json(['id', 'type', 'x', 'y', 'w', 'h', 'title', 'chain', 'series', 'view', 'what', 'per', 'scale', 'colour_scale',
		'depth_scale', 'length', 'length_unit', 'times', 'nuclide', 'at']), json(Object.keys(c)));
	assert(json({ ...c, id: 0, x: 0, y: 0, w: 0, h: 0 }) === json({
		id: 0, type: 'profile', x: 0, y: 0, w: 0, h: 0, title: '', chain: null, series: [], view: 'curve', what: 'all', per: 'depth', scale: 'log6',
		colour_scale: 'blue', depth_scale: 'log', length: null, length_unit: 'm', times: [], nuclide: '', at: null,
	}), json(c));
	// Its map in a colour scale of its own, as a Scene part's is; one it does not know, the blue one.
	assert(apps.readComponent({ type: 'profile', colour_scale: 'orange' }).colour_scale === 'orange'
		&& apps.readComponent({ type: 'profile', colour_scale: 'violet' }).colour_scale === 'blue');
	assert(c.w === 8 && c.h === 8, 'the size it arrives at');
	assert(json(apps.PROFILE_VIEWS) === '["curve","map"]' && json(apps.PROFILE_WHAT) === '["all","fracture","matrix"]' && json(apps.PROFILE_PER) === '["depth","amount"]'
		&& apps.MAX_PROFILE_TIMES === 8);
	// Read as any part is: what it does not know is dropped, and what is out of range is put right.
	const read = apps.readComponent({
		type: 'profile', title: 'T', chain: { block: 'Rock', index: { a: 'b' }, extra: 1 }, series: [{ block: 'A' }, 'no'], view: 'heat', what: 'matrix', per: 'amount',
		scale: 'log3', depth_scale: 'linear', length: '250', length_unit: ' km ', times: [1, 'two', '30', null, 4, 5, 6, 7, 8, 9, 10], nuclide: 'I-129', at: '1e3',
		statistic: 'now', target: { kind: 'value', block: 'k' },
	});
	assert(json(read.chain) === '{"block":"Rock"}' && json(read.series) === '[{"block":"A"}]' && read.view === 'curve' && read.what === 'matrix' && read.per === 'amount'
		&& read.scale === 'log3' && read.depth_scale === 'linear' && read.length === 250 && read.length_unit === 'km' && read.nuclide === 'I-129' && read.at === 1000, json(read));
	assert(json(read.times) === '[1,30,4,5,6,7,8,9]' && !('statistic' in read) && !('target' in read), json(read.times));
	// A chain is named by a block: written as a name it is read as one, and anything else is no chain.
	assert(json(apps.readChain('Col.Top')) === '{"block":"Col.Top"}' && json(apps.readChain({ block: ' Rock ' })?.block?.trim()) === '"Rock"');
	for (const no of [null, '', {}, { block: '' }, 7, []]) assert(apps.readChain(no) === null, json(no));
	for (const length of [0, -5, 'far', null]) assert(apps.readComponent({ type: 'profile', length }).length === null, json(length));
	assert(apps.readComponent({ type: 'profile', length_unit: '' }).length_unit === 'm');
	// Added, set and stored like any part: the app is stored as it is read.
	const raw = farfield();
	delete raw.app;
	const id = apps.addComponent(raw, 0, 'profile', { props: { chain: 'Rock', view: 'map' } });
	apps.updateComponent(raw, id, { times: [10, 100], scale: 'linear' });
	const stored = raw.app.pages[0].components[0];
	assert(stored.id === id && json(stored.chain) === '{"block":"Rock"}' && stored.view === 'map' && json(stored.times) === '[10,100]' && stored.scale === 'linear', json(stored));
	assert(json(apps.readApp(raw)) === json(raw.app), 'the app is not stored as it is read');
	assert(apps.countAppParts(raw) === 1);
});

test('the chain a Profile is along follows a rename, a move and a sub-system’s rename, as the series of any part do', () => {
	const raw = farfield();
	const chains = () => apps.allComponents(apps.readApp(raw)).map((x) => x.component).filter((c) => c.type === 'profile').map((c) => c.chain.block);
	assert(json(chains()) === '["Rock","Rock"]', json(chains()));
	ed.renameBlock(raw, 'Rock', 'Path');
	assert(json(chains()) === '["Path","Path"]', `after a rename: ${json(chains())}`);
	ed.addSystem(raw, { name: 'Sub' });
	ed.moveBlock(raw, 'Path', 'Sub');
	assert(json(chains()) === '["Sub.Path","Sub.Path"]', `after a move: ${json(chains())}`);
	ed.renameSystem(raw, 'Sub', 'Geosphere');
	assert(json(chains()) === '["Geosphere.Path","Geosphere.Path"]', `after the sub-system’s rename: ${json(chains())}`);
	for (const { component: c } of apps.allComponents(apps.readApp(raw))) assert(ai.componentProblem(raw, c, null) === null, `${c.id}: ${ai.componentProblem(raw, c, null)}`);
	// A transport is named by its Begin, which is a block like any other.
	const col = column(4, ['Cs-137']);
	apps.addComponent(col, 0, 'profile', { props: { chain: { block: 'Col.Top' } } });
	ed.renameBlock(col, 'Col.Top', 'Head');
	assert(col.app.pages[0].components[0].chain.block === 'Col.Head', json(col.app.pages[0].components[0].chain));
	ed.renameSystem(col, 'Col', 'Soil');
	assert(col.app.pages[0].components[0].chain.block === 'Soil.Head', json(col.app.pages[0].components[0].chain));
	assert(json(ai.chainChoices(col)) === '[{"block":"Soil.Head","kind":"transport","label":"Soil"}]', json(ai.chainChoices(col)));
});

test('what a block is as a chain, the chains a model has to choose from, and what keeps a Profile from showing one', () => {
	const far0 = farfield();
	assert(json(ai.chainOf(far0, 'Rock')) === '{"kind":"farfield","block":"Rock","cells":true}' && ai.chainOf(far0, 'Vault') === null && ai.chainOf(far0, 'Nowhere') === null
		&& ai.chainOf(far0, '') === null && ai.chainOf(far0, null) === null);
	assert(json(ai.chainChoices(far0)) === '[{"block":"Rock","kind":"farfield","label":"Rock"}]');
	const col = column(4, ['Cs-137', 'Sr-90']);
	assert(json(ai.chainOf(col, 'Col.Top')) === '{"kind":"transport","block":"Col.Top","path":"Col"}' && json(ai.chainOf(col, 'Col.Foot')) === '{"kind":"transport","block":"Col.Foot","path":"Col"}');
	// Not the transport's other parts, nor the sub-system itself, nor a compartment outside it.
	for (const no of ['Col', 'Col.N', 'Col.i', 'Col.Total', 'Col.Down', 'Sink', 'Top_2']) assert(ai.chainOf(col, no) === null, no);
	assert(json(ai.chainChoices(col)) === '[{"block":"Col.Top","kind":"transport","label":"Col"}]' && json(ai.chainChoices({})) === '[]' && json(ai.chainChoices(null)) === '[]');

	const problem = (raw, props) => ai.componentProblem(raw, apps.readComponent({ type: 'profile', ...props }), null);
	assert(problem(far0, { chain: 'Rock' }) === null && problem(far0, { chain: 'Rock', view: 'map' }) === null);
	assert(problem(col, { chain: 'Col.Top' }) === null && problem(col, { chain: 'Col.Foot' }) === null);
	assert(problem(far0, {}) === 'Choose the chain it shows, or list the blocks along it.');
	assert(problem(far0, { chain: 'Nowhere' }) === '\'Nowhere\' is not in the model.');
	assert(problem(far0, { chain: 'Vault' }) === '\'Vault\' is no far-field path and no Begin or End of a transport.');
	assert(problem(col, { chain: 'Col.Total' }) === '\'Col.Total\' is no far-field path and no Begin or End of a transport.');
	assert(problem(col, { chain: 'Col.Top', view: 'map' }) === 'A map is of a far-field path, along it and into the rock: show a curve of this chain, or name a path.');
	assert(problem(col, { series: [{ block: 'Sink' }], view: 'map' }) === 'A map is of a far-field path, along it and into the rock: name a path, or show a curve of the blocks listed.');
	// A path worked out semi-analytically has no cells: it is not offered, and a part that names it says why it is empty.
	const semi = farfield();
	semi.farfields[0].method = 'semi-analytical';
	assert(json(ai.chainOf(semi, 'Rock')) === '{"kind":"farfield","block":"Rock","cells":false}' && json(ai.chainChoices(semi)) === '[]');
	assert(problem(semi, { chain: 'Rock' }) === '\'Rock\' is worked out semi-analytically and has no cells to show: a path worked out on cells has.');
	// Blocks listed are checked as a chart's series are: each is in the model.
	assert(problem(col, { series: [{ block: 'Col.Top' }, { block: 'Sink' }] }) === null);
	const gone = problem(col, { series: [{ block: 'Col.Top' }, { block: 'Gone' }] });
	assert(typeof gone === 'string' && /Gone/.test(gone), json(gone));
});

test('the bundled far-field example has an app that draws its path by place: a map and a curve of it, following one time', () => {
	const raw = farfield();
	const app = apps.readApp(raw);
	assert(app && json(app) === json(raw.app), 'the example’s app is not stored as it is read');
	assert(app.pages.length === 1 && apps.timeParts(app.pages[0].components).length === 1, 'no page that follows one time');
	const parts = app.pages[0].components;
	const profiles = parts.filter((c) => c.type === 'profile');
	assert(json(profiles.map((c) => [c.chain?.block, c.view, c.nuclide])) === '[["Rock","map","U-238"],["Rock","curve","U-238"]]', json(profiles.map((c) => [c.chain, c.view])));
	assert(profiles[1].times.length === 3 && profiles[0].per === 'depth' && profiles[0].depth_scale === 'log');
	for (const c of parts) assert(ai.componentProblem(raw, c, null) === null, `${c.id}: ${ai.componentProblem(raw, c, null)}`);
	// The model itself opens in the editor, as it did: the app is beside it.
	assert(app.open === 'editor' && /Run app draws the rock at one time of the run/.test(raw.description));
});

// --- the pictures, painted -----------------------------------------------------------------

const COLOURS = {
	surface: '#ffffff', text: '#111111', muted: '#555555', faint: '#999999', grid: '#eeeeee', axis: '#bbbbbb', select: '#2a78d6',
	series: ['#10a0e0', '#e06010', '#10a060', '#e0a010', '#8050d0', '#d04080', '#509090', '#907050'],
	ramp: rampOf(['#e6f0ff', '#96bef0', '#508cdc', '#1e5ab4', '#0a3278']),
	font: 'sans-serif',
};

/** Every text a picture of lines holds, and every path's data. */
function drawn(svg) {
	const text = svg.toSVG({ background: '#fff', title: 'T' });
	return {
		text,
		words: [...text.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]),
		paths: [...text.matchAll(/<path[^>]* d="([^"]*)"/g)].map((m) => m[1]),
		els: [...text.matchAll(/<path[^>]*>/g)].map((m) => m[0]),
	};
}

/** An attribute of an element of a picture of lines, or null. */
const attr = (elm, name) => new RegExp(` ${name}="([^"]*)"`).exec(elm)?.[1] ?? null;

test('a curve is painted with a mark a place and a line through them, the time on show over the others, and a line cut at the foot of a logarithmic plot', () => {
	const p = reading({ times: 1, along: 5, release: 4, layers: 0 });
	const places = pf.placesAlong(p);
	const curves = [
		{ label: '10 year (on show)', values: Float64Array.from([1000, 100, 10, 1, 0.1]), now: true },
		{ label: '2 year', values: Float64Array.from([500, 5, 0.0005, 0, 2]) },
	];
	const svg = new SvgCanvas(420, 300);
	const model = {
		colours: COLOURS, places, names: null, xTitle: 'Fracture cell', yTitle: 'U-238 · Bq', scale: scaleFor(1000, 'log3'), curves, hover: null, caption: 'A caption',
	};
	const out = paintCurve(svg, 420, 300, model);
	const d = drawn(svg);
	for (const word of ['A caption', 'Fracture cell', 'U-238 · Bq', 'release point', '10 year (on show)', '2 year', '1000', '1']) {
		assert(d.words.includes(word), `the picture does not say ${word}: ${json(d.words)}`);
	}
	// The places are numbered where they have no names.
	assert(['1', '2', '3', '4', '5'].every((n) => d.words.includes(n)));
	const { plot } = out;
	const foot = plot.y + plot.h;
	assert(plot.w > 250 && plot.h > 120 && plot.x > 30, json(plot));
	// Where a point is: across by its place, up by its logarithm between the floor and twice the most.
	const X = (i) => plot.x + ((places.x[i] - 0.5) / 5) * plot.w;
	const Y = (v) => foot - (Math.log(v / 1) / Math.log(2000 / 1)) * plot.h;
	const numbers = (path) => path.match(/-?\d+(\.\d+)?(e-?\d+)?/g).map(Number);
	const lines = d.paths.filter((path) => (path.match(/L/g) ?? []).length >= 2 && !/Z/i.test(path)).map(numbers);
	const near = (a, b) => Math.abs(a - b) < 0.02;
	// The curve on show: 1000, 100, 10 and 1 are on the plot, and 0.1 is under its foot -- the line goes to the foot between the last two places and stops.
	const now = lines.find((n) => near(n[0], X(0)) && near(n[1], Y(1000)));
	assert(now && now.length === 10, `the curve on show: ${json(lines)}`);
	assert(near(now[2], X(1)) && near(now[3], Y(100)) && near(now[6], X(3)) && near(now[7], foot), json(now));
	assert(near(now[9], foot) && now[8] >= X(3) - 0.02 && now[8] < X(4), `where it leaves the plot: ${json(now.slice(6))}`);
	// The other: 500 and 5 are on it; 0.0005 is under the foot, crossed 0.575 of the way from 5 to it; nothing is drawn to a nought; and 2 stands alone.
	const other = lines.find((n) => near(n[0], X(0)) && near(n[1], Y(500)));
	assert(other && other.length === 8 && near(other[6], X(4)) && near(other[7], Y(2)), `the other curve: ${json(lines)}`);
	const cross = Math.log(5) / Math.log(5 / 0.0005);
	assert(near(other[4], X(1) + cross * (X(2) - X(1))) && near(other[5], foot), json(other));
	// A mark for every place a curve has a number at on the plot, and none for one under its foot: four of the
	// time on show, which are the larger, and three of the other.
	const marks = (radius) => d.paths.filter((path) => path.includes(` A ${radius} ${radius} `)).length;
	assert(marks(3) === 4 && marks(2) === 3, `${marks(3)} marks of the time on show and ${marks(2)} of the other`);
	// The other curve is drawn first and the time on show over it, with the wider line.
	const strokes = d.els.filter((elm) => (attr(elm, 'd').match(/L/g) ?? []).length >= 2 && !/Z/i.test(attr(elm, 'd')))
		.map((elm) => [numbers(attr(elm, 'd')).length, attr(elm, 'stroke-width')]);
	assert(json(strokes) === json([[8, '1.5'], [10, '2']]), json(strokes));
	// Every tick of the value axis is lettered where there is the room, the ones between the decades too.
	assert(['2', '20', '50', '200', '500', '2000'].every((word) => d.words.includes(word)), json(d.words));
	// The release point is a dashed rule, and with no pointer over the picture nothing is marked.
	assert(d.els.filter((elm) => attr(elm, 'stroke-dasharray') === '3 3').length === 1, 'the release point is not one dashed rule');
	assert(!d.els.some((elm) => attr(elm, 'stroke') === COLOURS.faint) && !d.text.includes(' A 5 5 '), 'a place is marked that no pointer is over');
	// The curve on show is drawn last, over the others.
	const all = d.paths.map(numbers);
	assert(all.findIndex((n) => n === undefined) < 0 && d.paths.findIndex((path) => numbers(path).length === 10 && near(numbers(path)[1], Y(1000)))
		> d.paths.findIndex((path) => numbers(path).length === 8 && near(numbers(path)[1], Y(500))), 'the time on show is under another');
	// Which place the pointer is over: by the stretch it is in, and none outside the plot.
	assert(out.placeAt(X(0), plot.y + 10) === 0 && out.placeAt(X(3) + 2, foot - 5) === 3 && out.placeAt(plot.x + plot.w - 1, plot.y + 10) === 4);
	assert(out.placeAt(plot.x - 6, plot.y + 10) === null && out.placeAt(X(2), foot + 30) === null);

	// Linear: from nought, nothing cut; one curve has no legend; names along the axis where they fit.
	const one = new SvgCanvas(420, 300);
	const named = reading({ times: 1, along: 3, layers: 0, names: ['Top', 'Top_2', 'Foot'] });
	const lin = paintCurve(one, 420, 300, {
		colours: COLOURS, places: pf.placesAlong(named), names: named.names, xTitle: 'Slice', yTitle: 'Bq', scale: scaleFor(8, 'linear'),
		curves: [{ label: '5 year', values: Float64Array.from([8, 4, 0]), now: true }], hover: 1, caption: '',
	});
	const e = drawn(one);
	assert(['Top', 'Top_2', 'Foot', 'Slice', 'Bq', '0'].every((word) => e.words.includes(word)) && !e.words.includes('5 year') && !e.words.includes('release point'), json(e.words));
	assert(lin.plot.h > plot.h, 'a picture with no legend gives its room to the plot');
	const line = e.paths.map(numbers).find((n) => n.length === 6 && near(n[5], lin.plot.y + lin.plot.h));
	assert(line && near(line[1], lin.plot.y + lin.plot.h - (8 / (8 * 1.06)) * lin.plot.h), `a linear curve: ${json(e.paths.map(numbers).filter((n) => n.length === 6))}`);
	// The place under the pointer: a rule down the plot at it, and its mark ringed.
	const rule = e.els.find((elm) => attr(elm, 'stroke') === COLOURS.faint);
	assert(rule && Math.abs(numbers(attr(rule, 'd'))[0] - (lin.plot.x + lin.plot.w / 2)) < 1 && e.text.includes(' A 5 5 '), 'the place under the pointer is not marked');
	// Along a measured axis the places are at their distances, not under their names; and names with no room are numbers.
	const linModel = {
		colours: COLOURS, places: pf.placesAlong(named, 30), names: named.names, xTitle: 'Distance along it (m)', yTitle: 'Bq', scale: scaleFor(8, 'linear'),
		curves: [{ label: '5 year', values: Float64Array.from([8, 4, 0]), now: true }], hover: null, caption: '',
	};
	const measured = new SvgCanvas(420, 300);
	paintCurve(measured, 420, 300, linModel);
	const f = drawn(measured).words;
	assert(!f.includes('Top') && !f.includes('Foot') && f.includes('10') && f.includes('20'), json(f));
	const long = ['The first slice of the column', 'The second slice of the column', 'The last slice of the column'];
	const crowded = new SvgCanvas(420, 300);
	paintCurve(crowded, 420, 300, { ...linModel, places: pf.placesAlong(named), names: long });
	const g = drawn(crowded).words;
	assert(!long.some((name) => g.includes(name)) && g.includes('1') && g.includes('3'), json(g));

	// A line that starts under the foot of a logarithmic plot is taken up where it crosses it: from 0.001 to 100 that is
	// at 1, three fifths of the way from the one place to the next.
	const up = new SvgCanvas(420, 300);
	const rise = paintCurve(up, 420, 300, {
		...model, places: pf.placesAlong(reading({ times: 1, along: 2, layers: 0 })), caption: '', curves: [{ label: 'x', values: Float64Array.from([0.001, 100]), now: true }],
	});
	const below = rise.plot.y + rise.plot.h;
	const x0 = rise.plot.x + 0.25 * rise.plot.w;
	const x1 = rise.plot.x + 0.75 * rise.plot.w;
	const risen = drawn(up).paths.map(numbers).find((n) => n.length === 4 && near(n[1], below) && near(n[2], x1));
	assert(risen && near(risen[0], x0 + 0.6 * (x1 - x0)) && near(risen[3], below - (Math.log(100) / Math.log(2000)) * rise.plot.h), `a line from under the foot: ${json(drawn(up).paths)}`);

	// A plot with little room letters fewer decades, the most among them, and no minor ones.
	const small = new SvgCanvas(300, 150);
	paintCurve(small, 300, 150, { ...model, scale: scaleFor(1e11, 'log12'), caption: '', curves: curves.slice(0, 1) });
	const ticks = drawn(small).words.filter((w) => /^1e-?\d+$|^1$|^10+$/.test(w));
	assert(ticks.length >= 2 && ticks.length <= 5 && ticks.includes('1e11'), json(ticks));
	// With room for two, they are the most there is and one under it: counted from the top, not from the foot.
	const tiny = new SvgCanvas(300, 96);
	paintCurve(tiny, 300, 96, { ...model, scale: scaleFor(1e11, 'log12'), caption: '', curves: curves.slice(0, 1) });
	const two = drawn(tiny).words.filter((w) => /^1e-?\d+$|^0\.1$|^10+$/.test(w));
	assert(json(two.slice().sort()) === json(['1000', '1e11']), json(two));
});

test('a map is painted a cell a rectangle: the fracture a band over the rock, each layer at its depth, a key to the colours, and the cell under the pointer found', () => {
	const depth = [5e-4, 0.01, 0.03, 0.09, 0.27];
	const p = reading({ times: 1, along: 6, release: 4, layers: 4, depth });
	const places = pf.placesAlong(p);
	const rows = pf.depthRows(p, 'log');
	const cells = pf.overDepth(p);
	const scale = scaleFor(pf.topOf(cells), 'log3');
	const svg = new SvgCanvas(500, 340);
	const out = paintMap(svg, 500, 340, {
		colours: COLOURS, places, xTitle: 'Fracture cell', rows, layers: 4, cells, scale, keyTitle: 'U-238 · Bq/m', hover: { place: 2, row: 3 }, caption: 'Rock · along it and into the rock',
	});
	const d = drawn(svg);
	for (const word of ['Rock · along it and into the rock', 'Fracture', 'Depth into the rock', 'Fracture cell', 'release point', 'U-238 · Bq/m', '1 cm', '10 cm']) {
		assert(d.words.includes(word), `the map does not say ${word}: ${json(d.words)}`);
	}
	// The key says the least and the most the colours stand for.
	assert(d.words.some((w) => w.startsWith('≤ ')) && d.words.length >= 12, json(d.words));
	const { plot } = out;
	// Thirty cells, each a closed path filled in a colour of the ramp; forty steps of the key; and outlines.
	const closed = d.paths.filter((path) => /Z/i.test(path));
	assert(closed.length >= 30 + 40, `${closed.length} closed paths`);
	const fills = new Set([...d.text.matchAll(/fill="(rgb\([^"]*\)|#[0-9a-f]{6})"/g)].map((m) => m[1]));
	assert(fills.size > 8, `the cells are in ${fills.size} colours`);
	const X = (i) => plot.x + ((i + 0.5) / 6) * plot.w;
	const rockTop = plot.y + 18;
	const rockH = plot.h - 18;
	// Each cell is where its place and its row are -- the fracture a band of fourteen pixels, a layer from its near edge
	// to its far one -- with a hair of the ground beside it and under it, in the colour of what it holds.
	const numbers = (path) => path.match(/-?\d+(\.\d+)?(e-?\d+)?/g).map(Number);
	const boxes = d.els.filter((elm) => / Z"/.test(elm)).map((elm) => {
		const n = numbers(attr(elm, 'd'));
		return { x: n[0], y: n[1], w: n[2] - n[0], h: n[5] - n[1], fill: attr(elm, 'fill'), stroke: attr(elm, 'stroke'), width: attr(elm, 'stroke-width') };
	});
	const near = (a, b, by = 0.03) => Math.abs(a - b) < by;
	const top = (j) => (j === 0 ? plot.y : rockTop + rows.edges[j - 1] * rockH);
	const tall = (j) => (j === 0 ? 14 : (rows.edges[j] - rows.edges[j - 1]) * rockH - 1);
	for (let i = 0; i < 6; i++) {
		for (let j = 0; j <= 4; j++) {
			const box = boxes.find((b) => b.fill !== 'none' && near(b.x, plot.x + (i / 6) * plot.w) && near(b.y, top(j)));
			assert(box, `no cell is drawn at place ${i}, row ${j}`);
			assert(near(box.w, plot.w / 6 - 1) && near(box.h, tall(j)), `the cell at place ${i}, row ${j} is ${box.w} by ${box.h}, not ${plot.w / 6 - 1} by ${tall(j)}`);
			const want = tintAt(COLOURS.ramp, positionOn(scale, cells[i * 5 + j])).fill;
			assert(box.fill === want, `the cell at place ${i}, row ${j} is ${box.fill}, not ${want}`);
		}
	}
	// The cell the pointer is over is boxed, and the release point is a dashed rule.
	const ring = boxes.filter((b) => b.fill === 'none' && b.stroke === COLOURS.text && b.width === '1.5');
	assert(ring.length === 1 && near(ring[0].x, plot.x + (2 / 6) * plot.w - 0.5) && near(ring[0].y, top(3) - 0.5), json(ring));
	assert(d.els.filter((elm) => attr(elm, 'stroke-dasharray') === '3 3').length === 1, 'the release point is not one dashed rule');
	// The cell under the pointer: across by place, the band at the top for the fracture, then the layers by their edges.
	const Y = (j) => rockTop + ((rows.edges[j - 1] + rows.edges[j]) / 2) * rockH;
	assert(json(out.cellAt(X(0), plot.y + 5)) === '{"place":0,"row":0}' && json(out.cellAt(X(5), plot.y + 13)) === '{"place":5,"row":0}');
	for (let j = 1; j <= 4; j++) assert(json(out.cellAt(X(2), Y(j))) === json({ place: 2, row: j }), `layer ${j}: ${json(out.cellAt(X(2), Y(j)))}`);
	assert(out.cellAt(plot.x - 3, Y(1)) === null && out.cellAt(X(1), plot.y + plot.h + 4) === null && out.cellAt(X(1), plot.y - 2) === null);
	// By the logarithm the first layer stands as tall as the second; evenly, it is a thirtieth of the last.
	const share = (r, j) => (r.edges[j] - r.edges[j - 1]);
	assert(Math.abs(share(rows, 1) / share(rows, 2) - 1) < 1e-9 && Math.abs(share(pf.depthRows(p, 'linear'), 1) / share(pf.depthRows(p, 'linear'), 4) - 1 / 27) < 1e-9);
	// A depth that would be lettered on the fracture's name is left out: a centimetre, here, a hair under the fracture.
	const close2 = reading({ times: 1, along: 6, release: 4, layers: 4, depth: [5e-4, 0.0199, 0.0199, 0.2, 0.7602] });
	const crowded = new SvgCanvas(500, 340);
	paintMap(crowded, 500, 340, {
		colours: COLOURS, places, xTitle: 'Fracture cell', rows: pf.depthRows(close2, 'log'), layers: 4, cells: close2.values, scale: scaleFor(30, 'linear'), keyTitle: 'Bq', hover: null, caption: '',
	});
	const lettered = drawn(crowded);
	assert(lettered.words.includes('10 cm') && lettered.words.includes('1 m') && !lettered.words.includes('1 cm'), json(lettered.words));
	// And with no pointer over the map no cell is boxed.
	assert(!lettered.els.some((elm) => / Z"/.test(elm) && attr(elm, 'fill') === 'none' && attr(elm, 'stroke') === COLOURS.text), 'a cell is boxed that no pointer is over');

	// No depths: the axis is the layers by number, and says so; no cells past the release point, no rule.
	const flat = reading({ times: 1, along: 3, layers: 6 });
	const other = new SvgCanvas(400, 300);
	// A cell with no number -- a series that has not arrived -- is the ground's colour, not the least of the ramp's.
	const holed = Float64Array.from(flat.values);
	holed[0] = NaN;
	const there = paintMap(other, 400, 300, {
		colours: COLOURS, places: pf.placesAlong(flat, 30), xTitle: 'Distance along it (m)', rows: pf.depthRows(flat), layers: 6, cells: holed,
		scale: scaleFor(pf.topOf(flat.values), 'linear'), keyTitle: 'Bq', hover: null, caption: '',
	});
	const e = drawn(other);
	const corner = e.els.filter((elm) => / Z"/.test(elm)).map((elm) => [numbers(attr(elm, 'd')), attr(elm, 'fill')])
		.filter(([n]) => near(n[0], there.plot.x) && near(n[1], there.plot.y));
	assert(corner.length === 1 && corner[0][1] === COLOURS.surface, json(corner));
	assert(!e.els.some((elm) => attr(elm, 'stroke-dasharray')), 'a rule is dashed on a path with no cells past its release point');
	assert(['Matrix layer', 'layer 1', 'layer 6', 'Distance along it (m)', 'Bq', '0'].every((word) => e.words.includes(word)) && !e.words.includes('release point')
		&& !e.words.includes('Depth into the rock'), json(e.words));
	// Nothing above nought: no key, and the picture is still drawn.
	const empty = new SvgCanvas(400, 300);
	paintMap(empty, 400, 300, {
		colours: COLOURS, places: pf.placesAlong(flat), xTitle: 'Fracture cell', rows: pf.depthRows(flat), layers: 6, cells: new Float64Array(flat.values.length),
		scale: scaleFor(0, 'log6'), keyTitle: 'Bq', hover: null, caption: '',
	});
	assert(!drawn(empty).words.includes('Bq') && drawn(empty).words.includes('Fracture cell'));
});

test('the view between a reading and its pictures: one scale over the whole run, the page’s time where the page has one, and a reading on its way leaving the last one up', () => {
	const view = src('../src/ui/profileview.js');
	// The page's time where there is one, else the strip's own; never past the reading's last.
	assert(/get k\(\) \{\s+const clock = this\.cfg\?\.clock;\s+const most = Math\.max\(0, \(this\.reading\?\.times \?\? this\.times\) - 1\);\s+if \(clock && clock\.k >= 0\) return Math\.min\(most, clock\.k\);\s+return Math\.min\(most, Math\.max\(0, this\.state\.k \?\? 0\)\);/.test(view));
	assert(/const timed = !!cfg\?\.clock;\s+for \(const part of \[this\.play, this\.range\]\) \{\s+part\.disabled = !ready \|\| this\.times < 2;\s+part\.hidden = timed;/.test(view));
	assert(/tick\(\) \{\s+if \(!this\.cfg\) return;\s+this\.sync\(\);\s+this\.draw\(\);/.test(view));
	// The scale is of every time of the run, so a colour is one amount throughout.
	assert(/scale: scaleFor\(topOf\(values\), state\.scale \?\? cfg\.scale\),/.test(view));
	// A map only of a reading with layers; per depth only where it has depths, and then the unit says so.
	assert(/return this\.cfg\?\.view === 'map' && this\.reading\?\.layers > 0 \? 'map' : 'curve';/.test(view));
	assert(/const over = cfg\.per === 'depth' \? overDepth\(reading\) : null;\s+values = over \?\? reading\.values;\s+if \(over && unit != null\) unit = `\$\{unit \|\| '1'\}\/m`;/.test(view));
	// One on its way leaves the last one of this chain up; one that cannot be had takes it down.
	assert(/if \(next\) this\.reading = next;\s+else if \(!this\.waiting \|\| this\.readingOf !== of\) this\.reading = null;/.test(view));
	assert(/const got = r\.profile\?\.\(cfg\.chain, asked, cfg\.user\) \?\? \{ error: 'This run cannot be read by place\.' \};/.test(view));
	// The times named besides, each at the output time nearest it; the one on show says that it is.
	assert(/const j = Math\.min\(reading\.times - 1, nearestTime\(t, time\)\);/.test(view) && /\$\{others\.length \? ' \(on show\)' : ''\}/.test(view));
	// One pace wherever a run is played, and a saved picture is the painter run again.
	assert(/import \{ PLAY_MS, PLAY_STEPS \} from '\.\/appclock\.js';/.test(view) && /paint: \(ctx\) => \{ if \(this\.reading\) this\.paintOn\(ctx, w, h, \{ print: true \}\); \},/.test(view));
	// The painters keep to the calls a picture of lines takes.
	const paint = src('../src/ui/profilepaint.js');
	for (const call of ['fillRect', 'strokeRect', 'clearRect', '.rect(', '.clip(', 'createLinearGradient', 'drawImage', 'quadraticCurveTo', 'bezierCurveTo']) {
		assert(!paint.includes(call), `the painter calls ${call}, which a picture saved as lines cannot take`);
	}
	const parts = src('../src/ui/appwidgets.js');
	assert(/profile: profilePart,/.test(parts) && /user: c\.id,/.test(parts)
		&& /return \{ node, update: draw, tick: \(\) => view\.tick\(\), destroy: \(\) => view\.destroy\(\), redraw: \(\) => view\.redraw\(\) \};/.test(parts));
	const css = src('../css/app.css');
	for (const rule of ['.profile-view {', '.profile-wrap {', '.profile-canvas {', '.profile-view .scene-readout {']) assert(css.includes(`\n${rule}`), `the stylesheet has no ${rule}`);
	// The readout's own rule comes first, where the scene's test reads it.
	assert(css.indexOf('\n.scene-readout {') < css.indexOf('\n.profile-view .scene-readout {'));
});

test('the Guide says what a Profile draws and of which chains, and the designer’s (i) says it too', async () => {
	const guide = src('../GUIDE.md');
	const at = guide.indexOf('\n### A profile on an app\n');
	assert(at > guide.indexOf('\n### One time for a page\n') && at < guide.indexOf('\n### The spread of the results\n'), 'the section is not among the app’s results');
	const section = guide.slice(at, guide.indexOf('\n### ', at + 5));
	for (const said of ['**A far-field path**', '**A transport**', '**The blocks listed below**', '| **Picture** |', '| **Of** |', '| **Colours** |', '| **Depth** |', '| **Scale** |',
		'| **Length**, **Unit** |', '| **Also at** |', '| **Opens on**, **Opens at** |', '*Per metre of depth*', '**Past the release point.**', 'half its aperture', 'Table', 'CSV',
		'`F3`', '`M3_2`', 'semi-analytically', 'Nothing is run again', 'up to eight times', 'saved nowhere', 'examples/farfield.json']) {
		assert(section.includes(said), `the section does not say: ${said}`);
	}
	assert(String(apps.MAX_PROFILE_TIMES) === '8');
	assert(/\| \*\*Profile\*\* \|[^\n]*\[A profile on an app\]\(#a-profile-on-an-app\)/.test(guide), 'the table of parts has no Profile');
	const time = guide.slice(guide.indexOf('\n### One time for a page\n'), at);
	assert(/\| \*\*Profile\*\* \| Drawn at the time on show/.test(time) && /scene or a profile has its own slider/.test(time), 'what a Time slider does to a Profile is not said');
	// The two chapters whose chains it draws point to it.
	assert((guide.match(/\[A profile on an app\]\(#a-profile-on-an-app\)/g) ?? []).length >= 3);
	const { appTopic, APP_TOPICS } = await import('../src/ui/appinfo.js');
	assert(APP_TOPICS.includes('profile') && APP_TOPICS.includes('profile-view') && APP_TOPICS.includes('part:profile'));
	const part = appTopic('part:profile');
	assert(part && part.title === 'Profile' && /Time slider/.test(json(part)) && /Along/.test(json(part)), json(part?.title));
	for (const key of ['profile', 'profile-view']) assert(appTopic(key)?.more === 'A profile on an app', key);
	assert(/semi-analytically/.test(json(appTopic('profile'))) && /half the aperture/.test(json(appTopic('profile-view'))));
	// The designer offers the part, with an icon, and sets it up row by row.
	const designer = src('../src/ui/appdesigner.js');
	assert(/profile: 'M[^']+',/.test(designer.slice(designer.indexOf('const ICON_PATHS'), designer.indexOf('function partIcon'))), 'the Profile has no icon');
	for (const rowName of ['Along', 'Picture', 'Of', 'Colours', 'Depth', 'Scale', 'Length', 'Unit', 'Also at', 'Opens on', 'Opens at']) {
		assert(designer.slice(designer.indexOf('\nfunction profileRows(c) {')).includes(`row('${rowName}', `), `the settings have no ${rowName}`);
	}
	// A chain that is no far-field path is drawn as a curve: choosing one puts a map away.
	assert(/patch\(c, \{ chain: v \? \{ block: v \} : null, \.\.\.\(path \? \{\} : \{ view: 'curve' \}\) \}, 'choose a chain'\);/.test(designer));
});
