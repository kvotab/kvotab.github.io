/**
 * Runs of an assessment's size, and what holds them: a run kept, or opened
 * with its model, handed to its worker rather than copied
 * (../src/io/dataset.js `datasetBuffers`, the posts in ../src/ui/app.js); a
 * pool of workers as large as the memory has room for as well as the cores
 * (../src/worker/prob-pool.js), let go of when a slice fails
 * (../src/worker/sim-worker.js); a slice that outlives its first realisation
 * failing and lets that run go (../src/sim/probabilistic.js); how far along a
 * sample is while its realisations solve; and what is said of realisations
 * that failed, and why. The keep list of an app's spread is the parts' that
 * read it (../src/domain/appinputs.js).
 *
 *   node test/run.js "large runs:"
 */

import { readFileSync } from 'node:fs';
import * as D from '../src/io/dataset.js';
import * as pool from '../src/worker/prob-pool.js';
import * as ai from '../src/domain/appinputs.js';
import * as apps from '../src/domain/apps.js';
import { parsePDF } from '../src/domain/pdf.js';
import { runProbabilistic, FIRST_TRIES } from '../src/sim/probabilistic.js';
import { run } from '../src/sim/runner.js';
import { poolNote } from '../src/ui/cores.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`large runs: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const same = (a, b) => a.length === b.length && Array.prototype.every.call(a, (x, k) => Object.is(x, b[k]));

// --- a run handed over ---------------------------------------------------------------------------

test('a run’s buffers are handed over: each once, a view into a larger buffer given one of its own, and the run whole on the other side', () => {
	// The states read in place from an archive: a view into the whole file's bytes.
	const file = new ArrayBuffer(8 + 6 * 8 + 16);
	const flat = new Float64Array(file, 8, 6);
	flat.set([1, 2, 3, 4, 5, 6]);
	const held = Int32Array.from([0, 3, 0]);
	const sample = {
		t: Float64Array.from([0, 1]), series: Float64Array.from([1, 2, 3, 4]), draws: Float64Array.from([0.5, 0.7]), ran: Uint8Array.from([1, 1]),
	};
	const data = { meta: { states: 3 }, t: [0, 1], flat, held, memory: [], sample, sampleProblem: null };
	const buffers = D.datasetBuffers(data);
	// The states got a buffer of their own, the same numbers in it; the file's bytes do not cross.
	assert(data.flat !== flat && data.flat.byteOffset === 0 && data.flat.byteLength === data.flat.buffer.byteLength, 'the view crosses with its file');
	assert(same(data.flat, flat) && !buffers.includes(file), json(buffers.map((b) => b.byteLength)));
	// Each buffer once: the states', the held steps', and the sample's four.
	const want = [data.flat.buffer, held.buffer, sample.t.buffer, sample.series.buffer, sample.draws.buffer, sample.ran.buffer];
	assert(buffers.length === want.length && want.every((b) => buffers.includes(b)), `${buffers.length} buffers`);
	// Through a message that hands them over: all there on the other side, gone from this one.
	const there = structuredClone({ data }, { transfer: buffers }).data;
	assert(same(there.flat, [1, 2, 3, 4, 5, 6]) && same(there.held, [0, 3, 0]) && same(there.sample.series, [1, 2, 3, 4]), json([...there.flat]));
	assert(data.flat.byteLength === 0 && held.byteLength === 0 && sample.series.byteLength === 0, 'a buffer was copied, not handed over');
	// Arrays that own their buffers stay as they are; and nothing for no run.
	const own = { flat: Float64Array.from([1, 2]), held: null, sample: null };
	const kept = own.flat;
	assert(D.datasetBuffers(own).length === 1 && own.flat === kept, 'an array was copied that owned its buffer');
	assert(D.datasetBuffers({}).length === 0 && D.datasetBuffers(null).length === 0);
});

test('Keep this run, a run opened beside and a model opened with its run hand their states over, and say a run that cannot be sent', () => {
	const app = src('../src/ui/app.js');
	// Beside: handed over, and a post that fails lets the run go, said, rather than keeping it with nothing in it.
	assert(/try \{\n\t\tw\.postMessage\(\{ type: 'open-dataset', id: run\.runId, project, data, keep: false \},\n\t\t\tdatasetBuffers\(data\)\);\n\t\} catch \(e\) \{\n\t\tfailBeside\(run, whyOf\(e, String\(e\)\)\);\n\t\}/.test(app),
		'a run beside is copied, or its failure is not said');
	// The page's own run from a file: handed over, and one that cannot be sent leaves the model open, said --
	// or, where it is still in its file for an engine to open, the file, which a message carries without its bytes.
	assert(/try \{\n\t\tensureWorker\(\)\.postMessage\(data\.file \? \{\n\t\t\ttype: 'open-file', id: state\.runId, project: engineRaw\(\), file: data\.file, engine,\n\t\t\tsample: !!data\.sample, handed: engine \? handed : null,\n\t\t\} : \{\n\t\t\ttype: 'open-dataset', id: state\.runId, project: engineRaw\(\), data,\n\t\t\}, data\.file \? \[\] : datasetBuffers\(data\)\);\n\t\} catch \(e\) \{\n\t\tsetRunning\(false\);/.test(app),
		'a saved run is copied, or its failure leaves the page running');
	assert(!/sampleBuffers\(data\.sample\)\)/.test(app), 'a post hands over the sample alone');
});

// --- a pool as large as the memory has room for --------------------------------------------------

test('a pool is as large as the memory has room for: a worker holds a whole realisation, and all of them share the tab', () => {
	// What one worker holds: the states at every output time, three times over, and the model besides.
	const each = pool.realisationBytes({ states: 315085, times: 428 });
	assert(each === pool.WORKER_BYTES + pool.BYTES_PER_STATE_TIME * 315085 * 428 && each > 3e9 && each < 3.6e9, String(each));
	assert(pool.realisationBytes({ states: 0, times: 428 }) === null && pool.realisationBytes({}) === null && pool.realisationBytes() === null);
	// Room for two of those in the share of a tab a pool plans to fill; one on a machine that says it has 8 GB.
	assert(pool.memoryRoom({ bytesEach: each }) === 2, String(pool.memoryRoom({ bytesEach: each })));
	assert(pool.memoryRoom({ bytesEach: each, deviceMemory: 8 }) === 1 && pool.memoryRoom({ bytesEach: each, deviceMemory: 32 }) === 2);
	assert(pool.memoryRoom({ bytesEach: 1e20 }) === 1, 'no room at all is still one, the run here');
	assert(pool.memoryRoom({}) === Infinity && pool.memoryRoom({ bytesEach: null }) === Infinity, 'nothing known bounds the pool');
	// Ten realisations on ten cores: five by the cores and the work, two by the memory -- the reader's eight too.
	assert(pool.workersFor({ iterations: 10, cores: 10 }) === 5, String(pool.workersFor({ iterations: 10, cores: 10 })));
	assert(pool.workersFor({ iterations: 10, cores: 10, bytesEach: each }) === 2);
	assert(pool.workersFor({ iterations: 10, cores: 10, exact: 8, bytesEach: each }) === 2);
	assert(pool.workersFor({ iterations: 10, cores: 10, exact: 8 }) === 8);
	// A model of a few hundred states is bounded by nothing but the cores and the work.
	const small = pool.realisationBytes({ states: 300, times: 200 });
	assert(pool.workersFor({ iterations: 1000, cores: 10, bytesEach: small }) === 9);
});

test('the pool is sized by the model it runs, says when the memory decided, and is let go of when a slice fails', () => {
	const worker = src('../src/worker/sim-worker.js');
	// The states counted off the model as written, or a design's build; the memory's bound said as the reason.
	assert(/const each = unbounded > 1 \? realisationBytes\(msg\.shape \?\? modelShape\(msg\.project\) \?\? \{\}\) : null;/.test(worker), 'the pool is not sized by the model');
	assert(/return \{ states: stateCount\(project\), times: new Project\(project\)\.timeGrid\(\)\.length \};/.test(worker), 'the model is not counted as written');
	assert(/shape \?\?= \{ states: system\.layout\.nstate, times: p\.timeGrid\(\)\.length \};/.test(worker), 'a design’s build is not used');
	assert(/const why = workers < unbounded \? 'memory'/.test(worker), 'the memory is not said as the reason');
	// A slice that fails fails the run, and the others are let go.
	assert(/\}, \(e\) => \{\n(?:\t+\/\/[^\n]*\n)+\t\tclosePool\(\);\n\t\tthrow e;\n\t\}\);/.test(worker), 'a failed slice leaves the others running');
	// The footer says what a worker holds where the memory decided.
	const note = poolNote({ workers: 2, asked: null, why: 'memory', each: 3.4e9 });
	assert(note.text === '2 cores' && /the memory of the tab has room for/.test(note.title) && /about 3\.4 GB of this model/.test(note.title), note.title);
	assert(!/about/.test(poolNote({ workers: 2, asked: null, why: 'memory', each: null }).title));
});

// --- realisations that fail ----------------------------------------------------------------------

/** A compartment emptying at a rate drawn in order from a list: a negative one blows up, and that realisation fails. */
function failing(values) {
	return {
		name: 'some fail',
		simulation: {
			start_time: 0, end_time: 50, output_points: 6, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12, time_unit: 'year',
		},
		parameters: [{ name: 'k', unit: '1/year', value: 0.03, index_lists: [], pdf: parsePDF(`pg(values=${values.join(';')},inorder=true,pos=0)`, 'pg') }],
		compartments: [{ name: 'A', initial: '1', index_lists: [] }],
		transfers: [{ name: 'out', from: 'A', to: null, rate: 'k' }],
	};
}

test('a slice whose first realisations fail counts them and goes on from the first that runs; one where none of the first three does is the model’s', () => {
	const r = runProbabilistic(failing([-1000, -1000, 0.03, 0.05, 0.02, -1000, 0.04]), { iterations: 7, seed: 1, latin: false });
	assert(r.stats.failed === 3 && same(r.ran, [0, 0, 1, 1, 1, 0, 1]), `${r.stats.failed} ${json([...r.ran])}`);
	assert(r.stats.trouble.length === 3 && /^realisation 1: /.test(r.stats.trouble[0]) && /^realisation 6: /.test(r.stats.trouble[2]), json(r.stats.trouble));
	// The ones that ran are what they would be alone; the ones that failed are no numbers.
	const k = r.outputs.findIndex((o) => o.block === 'A');
	const T = r.t.length;
	const end = (i) => r.values[k][i * T + T - 1];
	assert(Number.isNaN(end(0)) && Number.isNaN(end(1)) && Number.isNaN(end(5)), 'a failed realisation has numbers');
	for (const [i, rate] of [[2, 0.03], [3, 0.05], [4, 0.02], [6, 0.04]]) {
		assert(Math.abs(end(i) - Math.exp(-rate * 50)) < 1e-6, `realisation ${i + 1}: ${end(i)} against ${Math.exp(-rate * 50)}`);
	}
	// A slice of them alone, started on a failure, the same.
	const slice = runProbabilistic(failing([-1000, -1000, 0.03, 0.05, 0.02, -1000, 0.04]), { iterations: 7, seed: 1, latin: false, range: { from: 1, to: 4 } });
	assert(slice.stats.failed === 1 && same(slice.ran, [0, 1, 1]), json([...slice.ran]));
	// As many failing as a slice tries for its first: the model will not solve, and the run says why.
	assert(FIRST_TRIES === 3);
	let said = '';
	try {
		runProbabilistic(failing([-1000, -1000, -1000, 0.03]), { iterations: 4, seed: 1, latin: false });
	} catch (e) {
		said = e.message;
	}
	assert(/not a number/.test(said), `three failures did not fail the run: ${said}`);
	// Two failing, the third runs.
	assert(runProbabilistic(failing([-1000, -1000, 0.03, 0.04]), { iterations: 4, seed: 1, latin: false }).stats.failed === 2);
});

test('a sample says how far along the realisation being solved is, and lets each run go once its series are taken', () => {
	const calls = [];
	runProbabilistic(failing([0.3, 0.5, 0.2]), { iterations: 3, seed: 1, latin: false, onProgress: (done, of, part) => calls.push([done, of, part]) });
	// While a realisation solves: how many are in, and how far along the one solving is, between nought and one -- each of the three.
	const along = calls.filter(([, , p]) => p > 0 && p < 1);
	assert(along.every(([d, of]) => d >= 0 && d < 3 && of === 3), json(along));
	assert([0, 1, 2].every((i) => along.some(([d]) => d === i)), json(calls));
	// Each realisation in, said with nothing along; and the last of all.
	assert(json(calls.filter(([, , p]) => p === 0).map(([d]) => d)) === json([1, 2, 3]), json(calls.filter(([, , p]) => p === 0)));
	// Its share never goes back within a realisation.
	for (let i = 1; i < calls.length; i++) {
		if (calls[i][0] === calls[i - 1][0] && calls[i][2] !== 0) assert(calls[i][2] >= calls[i - 1][2], `back at ${i}`);
	}
	const code = src('../src/sim/probabilistic.js');
	assert(/take\(start, first\);\n(?:\t+\/\/[^\n]*\n)+\tfirst = null;/.test(code), 'the first run is held through the slice');
});

test('what is said of realisations that failed: how many, and why -- the browser’s memory, where that is what they said', () => {
	const memory = ['realisation 3: Array buffer allocation failed', 'realisation 7: Array buffer allocation failed'];
	assert(json(D.whyFailed(memory)) === json({ memory: true, text: 'the browser had no more memory to give them' }));
	assert(D.whyFailed(['realisation 2: Data cannot be cloned, out of memory.']).memory && D.whyFailed(['realisation 2: Invalid typed array length: 9e99']).memory);
	assert(json(D.whyFailed(['realisation 34: stiff'])) === json({ memory: false, text: 'realisation 34: stiff' }));
	assert(json(D.whyFailed([])) === json({ memory: false, text: '' }) && D.whyFailed(null).text === '');
	assert(D.failedText({ failed: 2, trouble: memory }) === ', 2 of them failed: the browser had no more memory to give them');
	assert(D.failedText({ failed: 1, trouble: ['realisation 34: stiff'] }) === ', 1 of them failed (realisation 34: stiff)');
	assert(D.failedText({ failed: 3, trouble: [] }) === ', 3 of them failed' && D.failedText({ failed: 0 }) === '' && D.failedText(null) === '');
	// The notice at the end says it, and warns; and the app's parts are told.
	const app = src('../src/ui/app.js');
	assert(/\+ `\$\{failedText\(stats\)\}\.\$\{moved\}`, stats\.failed \|\| moved \? 'warn' : 'info'\);/.test(app), 'the notice does not say why, or does not warn');
	assert(/failed: p\.stats\?\.failed \?\? 0,\n\t\ttrouble: p\.stats\?\.trouble \?\? \[\],/.test(app), 'the parts are not told what failed');
});

// --- an app's spread keeps what reads it ---------------------------------------------------------

test('an app’s spread keeps what the parts that read it show, and every result’s where none does', () => {
	const part = (type, more) => ({ type, ...more });
	const appOf = (...components) => ({ app: { pages: [{ components }] } });
	// A chart of the run, a value at its own curve and a scene of the run read no realisation; bands, a mean, a percentile do.
	assert(!ai.readsSpread(part('chart', { spread: 'none' })) && ai.readsSpread(part('chart', { spread: 'bands' })) && ai.readsSpread(part('chart', { mean: true })));
	assert(!ai.readsSpread(part('value', { curve: 'run' })) && ai.readsSpread(part('value', { curve: 'p95' })) && ai.readsSpread(part('scene', { curve: 'over' })));
	const raw = {
		...appOf(
			part('chart', { series: [{ block: 'Run only' }], spread: 'none' }),
			part('chart', { series: [{ block: 'Banded' }], spread: 'bands' }),
			part('value', { series: [{ block: 'Median' }], curve: 'p50' }),
			part('scene', { scene: 'Of the run' }),
			part('scene', { scene: 'Of the spread', curve: 'p50' }),
		),
		scenes: [
			{ name: 'Of the run', shapes: [{ form: 'box', at: [0, 0, 0], size: [1, 1, 1], series: [{ block: 'Hundreds' }] }] },
			{ name: 'Of the spread', shapes: [{ form: 'box', at: [0, 0, 0], size: [1, 1, 1], series: [{ block: 'Vault' }] }] },
		],
	};
	assert(json(ai.appOutputBlocks(raw).sort()) === json(['Banded', 'Median', 'Vault']), json(ai.appOutputBlocks(raw)));
	// Nothing reading it: what every result shows, an empty list being every series of the model.
	const none = { ...appOf(part('chart', { series: [{ block: 'Run only' }] }), part('scene', { scene: 'Of the run' })), scenes: raw.scenes };
	assert(json(ai.appOutputBlocks(none).sort()) === json(['Hundreds', 'Run only']), json(ai.appOutputBlocks(none)));
	// A chart with its mean alone reads the spread, and an app with one has the spread's button.
	assert(ai.usesSpread(apps.readApp(appOf(part('chart', { series: [{ block: 'A' }], mean: true })))));
	// The worker keeps a block it is asked for as itself, and a sub-system as the sums of what it holds: the
	// coordinator, its serial path and its slices alike.
	const worker = src('../src/worker/sim-worker.js');
	assert(/function keepOf\(blocks\) \{\n(?:\t[^\n]*\n)+?\treturn \(name\) => names\.has\(name\);\n\}/.test(worker), 'a block is not kept as itself');
	assert((worker.match(/keepOf\(msg\.blocks\)/g) ?? []).length === 2, 'the coordinator and its slices keep differently');
	assert((worker.match(/heldSums\(msg\.blocks\)/g) ?? []).length === 2 && /\tsums: only\.sums,\n/.test(worker), 'the coordinator and its slices sum differently');
});

/** A vault of two compartments in a sub-system, over two indices, leaching at a rate drawn from a distribution, into the rock. */
function vaultSample(points = 6) {
	return {
		name: 'vault sample',
		simulation: {
			start_time: 0, end_time: 50, output_points: points, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12, time_unit: 'year',
		},
		index_lists: [{ name: 'N', indices: [{ name: 'a' }, { name: 'b' }] }],
		systems: ['Vault'],
		parameters: [{ name: 'k', value: 0.05, unit: '1/year', pdf: { kind: 'logu', params: { min: 0.01, max: 0.2 } } }],
		compartments: [
			{ name: 'Waste', system: 'Vault', initial: '1', index_lists: ['N'] },
			{ name: 'Buffer', system: 'Vault', initial: '0', index_lists: ['N'] },
			{ name: 'Rock', initial: '0', index_lists: ['N'] },
		],
		transfers: [
			{ name: 'leach', from: 'Vault.Waste', to: 'Vault.Buffer', rate: 'k' },
			{ name: 'escape', from: 'Vault.Buffer', to: 'Rock', rate: '0.5' },
		],
	};
}

test('a sample keeps a sub-system as what it holds, added up in each realisation -- a series an index, none of its parts -- and a block as itself', () => {
	const model = vaultSample();
	const r = runProbabilistic(model, { iterations: 5, seed: 3, keep: (name) => name === 'Rock', sums: ai.heldSums(['Vault', 'Rock']) });
	assert(json(r.outputs.map((o) => [o.kind, o.block, o.index, o.label])) === json([
		['compartment', 'Rock', ['a'], 'Rock [a]'], ['compartment', 'Rock', ['b'], 'Rock [b]'],
		['system', 'Vault', ['a'], 'Vault [a]'], ['system', 'Vault', ['b'], 'Vault [b]'],
	]), json(r.outputs));
	// Each realisation's sum is its parts' in the same realisation: what has not reached the rock, which the draw moves.
	const parts = runProbabilistic(model, { iterations: 5, seed: 3, keep: (name) => name.startsWith('Vault.') });
	const T = r.t.length;
	for (const x of ['a', 'b']) {
		const k = r.outputs.findIndex((o) => o.kind === 'system' && o.index[0] === x);
		const of = parts.outputs.map((o, j) => j).filter((j) => parts.outputs[j].index?.[0] === x);
		assert(of.length === 2, json(parts.outputs));
		for (let j = 0; j < 5 * T; j++) {
			const want = parts.values[of[0]][j] + parts.values[of[1]][j];
			assert(Math.abs(r.values[k][j] - want) <= 1e-12 * Math.max(1, Math.abs(want)), `${x} at ${j}: ${r.values[k][j]} against ${want}`);
		}
		const ends = [0, 1, 2, 3, 4].map((i) => r.values[k][i * T + T - 1]);
		assert(new Set(ends).size === 5, `the realisations are all the same: ${json(ends)}`);
	}
	// A name that is a block's is the block, kept as itself and never summed; a path nothing is in, nothing.
	const outputs = run(model).outputs();
	assert(ai.heldSums(['Rock', 'Nowhere'])(outputs).length === 0 && ai.heldSums(['Vault'])(outputs).every((g) => g.members.length === 2));
});

test('a sample that keeps a sub-system goes to an engine, which keeps it as sums too; one that came back without them is drawn here', () => {
	const model = vaultSample();
	assert(ai.namesSubSystem(model, ['Vault', 'Rock']) && !ai.namesSubSystem(model, ['Rock', 'Vault.Waste']));
	assert(!ai.namesSubSystem(model, []) && !ai.namesSubSystem(model, null));
	// What a sample without the sums looks like: the sub-system named, something in it holding, no sum of it.
	const rock = [{ kind: 'compartment', block: 'Rock', index: ['a'] }];
	const summed = [...rock, { kind: 'system', block: 'Vault', index: ['a'] }];
	assert(json(ai.sumsMissing(model, ['Vault', 'Rock'], rock)) === '["Vault"]', json(ai.sumsMissing(model, ['Vault', 'Rock'], rock)));
	assert(!ai.sumsMissing(model, ['Vault', 'Rock'], summed).length && !ai.sumsMissing(model, ['Rock'], rock).length
		&& !ai.sumsMissing(model, null, rock).length, 'a sample with its sums, or none asked for, is said to lack them');
	// A sub-system with nothing switched on in it has no sum to lack; nor has a name that is a block's.
	const off = { ...model, compartments: model.compartments.map((c) => (c.system === 'Vault' ? { ...c, enabled: false } : c)) };
	assert(!ai.sumsMissing(off, ['Vault'], rock).length, 'an empty sub-system lacks a sum');
	const nested = { ...model, systems: ['Vault', 'Vault.Inner'], compartments: model.compartments.map((c) => (c.name === 'Waste' ? { ...c, system: 'Vault.Inner' } : c)) };
	assert(json(ai.sumsMissing(nested, ['Vault.Inner', 'Vault'], summed)) === '["Vault.Inner"]', json(ai.sumsMissing(nested, ['Vault.Inner', 'Vault'], summed)));
	const both = { ...model, compartments: [...model.compartments, { name: 'Vault', initial: '0' }] };
	assert(!ai.sumsMissing(both, ['Vault'], rock).length, 'a block named as a sub-system is said to lack a sum');
	// The worker no longer keeps such a sample from an engine, and draws one here that came back without its sums.
	const worker = src('../src/worker/sim-worker.js');
	assert(!/namesSubSystem/.test(worker) && /if \(msg\.engine && !msg\.tornado && !msg\.gsa\) \{/.test(worker), 'a sample keeping a sub-system is kept from an engine');
	assert(/const missing = sumsMissing\(project, msg\.blocks, result\.outputs\);\n\t\tif \(missing\.length\) \{\n\t\t\tthrow Object\.assign\(new Error\(`The \$\{engineLabel\(engine\)\} engine kept no sums of \$\{missing\.join\(', '\)\}\.`\),\n\t\t\t\t\{ name: 'NotOnThisEngine' \}\);/.test(worker),
		'a sample without its sums is held as it came');
});

test('an engine is sent no more realisations at once than the machine’s memory has room for', () => {
	// What one realisation in flight holds on each engine, as the browser's pool reckons it -- above the 2.9 GB
	// (C++) and 1.9 GB (Julia) measured on an assessment -- and a Python process's build of the model besides.
	const assessment = { states: 315085, times: 429 };
	const each = 24 * 315085 * 429 + 2e8;
	assert(pool.engineRealisationBytes('cpp', assessment) === each && pool.realisationBytes(assessment) === each
		&& pool.engineRealisationBytes('julia', assessment) === each
		&& pool.engineRealisationBytes('python', assessment) === 24 * 315085 * 429 + 2e9, 'not the pool’s reckoning');
	assert(pool.engineRealisationBytes('cpp', {}) === null && pool.engineRealisationBytes('cpp', { states: 5 }) === null);
	const gb = 2 ** 30;
	// On this machine (64 GB, ten cores) every core: nothing sent, nothing said.
	assert(json(pool.engineWorkers({ engine: 'cpp', shape: assessment, memory: 64 * gb, cores: 10 })) === json({ workers: null, why: null, each }));
	// On a laptop of sixteen gigabytes and ten cores, two at once (7.5 GB measured) -- no more though eight were
	// asked for, and one where one was; on thirty-two, five.
	const laptop = { engine: 'cpp', shape: assessment, memory: 16 * gb, cores: 10 };
	assert(json(pool.engineWorkers(laptop)) === json({ workers: 2, why: 'memory', each }), json(pool.engineWorkers(laptop)));
	assert(pool.engineWorkers({ ...laptop, asked: 8 }).workers === 2 && pool.engineWorkers({ ...laptop, asked: 1 }).workers === 1
		&& pool.engineWorkers({ ...laptop, asked: 1 }).why === null, 'the reader’s number is not bounded, or is when it fits');
	assert(pool.engineWorkers({ ...laptop, memory: 32 * gb }).workers === 5);
	// One at least, however little room.
	assert(pool.engineWorkers({ ...laptop, memory: gb }).workers === 1);
	// The Python engine runs one process unless asked: nothing to bound then; asked for four, as many as fit.
	assert(pool.engineWorkers({ ...laptop, engine: 'python' }).workers === null
		&& pool.engineWorkers({ ...laptop, engine: 'python', asked: 4, memory: 8e9, shape: { states: 16, times: 400 } }).workers === 2);
	// Where the memory or the model's size is not known, the reader's number or the engine's own.
	assert(pool.engineWorkers({ ...laptop, memory: null, asked: 6 }).workers === 6 && pool.engineWorkers({ ...laptop, shape: null }).workers === null);
	// The worker asks it for every run of many on an engine, and the footer says why where the memory decided.
	const worker = src('../src/worker/sim-worker.js');
	assert((worker.match(/workers: engineAtOnce\(msg/g) ?? []).length === 2, 'a sample or a design goes to an engine unbounded');
	assert(/why: 'engine-memory', each: sized\.each, iterations,/.test(worker), 'the footer is not told why');
	// And beside it every core it may use -- the reader's number, or 0 for every core -- since the C++ engine
	// splits each realisation it solves in its parts over all of them, however few at once the memory has room for.
	assert((worker.match(/workers: engineAtOnce\(msg(?:, msg\.iterations \?\? null)?\),\n\t+threads: engineThreads\(msg\),/g) ?? []).length === 2,
		'a sample or a design goes to an engine without its threads');
	assert(/return Number\.isFinite\(msg\.cores\) && msg\.cores >= 1 \? Math\.round\(msg\.cores\) : 0;/.test(worker),
		'the threads are not the reader’s number, or every core');
	// What the memory bounds is how many at once, not the cores, and the footer says that.
	const note = poolNote({ workers: 2, asked: 8, why: 'engine-memory', each });
	assert(note.text === '2 at a time' && note.title === 'The runs are done 2 at a time — no more than this machine’s memory '
		+ 'has room for: the engine holds each realisation as it solves it, about 3.4 GB of this model.', JSON.stringify(note));
	assert(poolNote({ workers: 1, asked: null, why: 'engine-memory', each }).text === 'one at a time', 'one at a time');
	// The page sends the machine's memory with a tornado and a sensitivity design too.
	assert((src('../src/ui/app.js').match(/limits: engineFor\(\) \? sampleLimits\(\) : null,/g) ?? []).length === 4, 'a design goes without the memory');
});

test('an engine says how far along the realisations it is solving are, and the bar moves with them', () => {
	// The page reads the share beside the count, as the pool here says it: (done + part) / total.
	const worker = src('../src/worker/sim-worker.js');
	assert(/const part = Number\.isFinite\(s\.part\) && s\.part > 0 \? s\.part : 0;\n\t+self\.postMessage\(\{\n\t+type: 'progress', id, fraction: Math\.min\(1, \(s\.done \+ part\) \/ s\.total\), at: null,\n\t+realisation: s\.done, of: s\.total,/.test(worker),
		'the page does not read how far along an engine is');
	// serve.py passes it on, and each engine's service says it.
	assert(/\("fraction", "at", "done", "total", "part", "detail"\)/.test(src('../serve.py')), 'serve.py drops the share');
	assert(/on_part=lambda done, total, part: throttled\(done=int\(done\), total=int\(total\), part=float\(part\)\),/.test(src('../python/kompartment/service.py')),
		'the Python engine does not say it');
	assert(/on_part=\(done, total, part\) -> tell\("done" => Int\(done\), "total" => Int\(total\), "part" => Float64\(part\)\)/.test(src('../julia/src/service.jl')),
		'the Julia engine does not say it');
	assert(/po\.on_part = \[&\]\(long long done, long long total, double part\) \{/.test(src('../cpp/src/service.cpp'))
		&& /\{"part", Json\(part\)\}/.test(src('../cpp/src/service.cpp')), 'the C++ engine does not say it');
});

test('a sample too large for a tab is refused before anything is solved, with the sums counted', () => {
	let progressed = 0;
	let said = '';
	try {
		runProbabilistic(vaultSample(1000), { iterations: 100000, seed: 1, sums: ai.heldSums(['Vault']), onProgress: () => { progressed += 1; } });
	} catch (e) {
		said = e.message;
	}
	assert(/^100000 realisations of [\d,]+ series over 1000 times is /.test(said) && progressed === 0, `${progressed} reports: ${said}`);
	const counted = Number(/of ([\d,]+) series/.exec(said)[1].replace(/,/g, ''));
	const kept = runProbabilistic(vaultSample(1000), { iterations: 1, seed: 1, sums: ai.heldSums(['Vault']) }).outputs.length;
	assert(counted === kept, `${counted} counted, ${kept} kept`);
	// The probe: the same model, small enough, says how far along its first realisation is while it is solved -- so
	// had that been solved before the size was asked about, there would have been reports above.
	const along = [];
	runProbabilistic(vaultSample(1000), { iterations: 1, seed: 1, onProgress: (done, of, part) => along.push(part) });
	assert(along.some((part) => part > 0 && part < 1), json(along.slice(0, 5)));
});
