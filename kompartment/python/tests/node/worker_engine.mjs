// The page's own worker against a running serve.py and one of its engines, for the
// Python package's tests: every kind of work the page hands an engine, asked of the
// engine and of the worker itself, and what each came to.
//
//   node worker_engine.mjs <kompartment src directory> <server> <token> <engine> <examples directory>
//
// The worker module is loaded as a worker is (`self` its global scope) and sent the
// messages the page sends it; `fetch` goes to the server. One JSON object on stdout,
// a finding a key, each saying what it measured.

import { readFileSync } from 'node:fs';

const [src, base, token, engineName, examples] = process.argv.slice(2);
const messages = [];
// A run's outputs cross a block at a time, and are listed again as the page takes the message; how many crossed so.
const { unpackPayload } = await import(`${src}/sim/byblock.js`);
const crossed = { byBlock: 0, whole: 0 };
globalThis.self = globalThis;
globalThis.postMessage = (m) => {
	if (m?.type === 'done') {
		crossed[m.payload?.byBlock ? 'byBlock' : 'whole']++;
		messages.push({ ...m, payload: unpackPayload(m.payload) });
		return;
	}
	messages.push(m);
};
const realFetch = globalThis.fetch;
globalThis.fetch = (url, opts) => realFetch(new URL(url, base), opts);
await import(`${src}/worker/sim-worker.js`);
const { variablesOf } = await import(`${src}/sim/calibrate.js`);
const D = await import(`${src}/io/dataset.js`);
const { zip, unzip } = await import(`${src}/io/zip.js`);
const { quantiles, meanOf } = await import(`${src}/sim/spread.js`);
const { medianSpread } = await import(`${src}/sim/probabilistic.js`);
const { categoriesOf, classify, includeMask } = await import(`${src}/domain/categories.js`);
const send = async (data) => { messages.length = 0; await self.onmessage({ data }); return [...messages]; };
const engine = { name: engineName, token, client: `tests-${engineName}` };
const model = (name) => JSON.parse(readFileSync(`${examples}/${name}.json`, 'utf8'));
const close = (a, b, tol) => (Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b));
// The largest difference between two lists of series, each relative to its own largest value.
const worstOf = (as, bs) => {
	let worst = 0;
	as.forEach((a, k) => {
		const b = bs[k];
		const scale = Math.max(...Array.from(b, Math.abs).filter(Number.isFinite), 1e-300);
		for (let i = 0; i < a.length; i++) if (Number.isFinite(b[i])) worst = Math.max(worst, Math.abs(a[i] - b[i]) / scale);
	});
	return worst;
};
const out = {};
const bio = model('biosphere');

// The browser's own run, for what the engine says of its run to be compared with.
let got = await send({ type: 'run', id: 100, project: bio });
const own = got.find((m) => m.type === 'done').payload;

// A run the engine holds: its series fetched, then the whole run brought here for a save.
got = await send({ type: 'run', id: 1, project: bio, engine });
const done = got.find((m) => m.type === 'done');
const indices = done.payload.outputs.map((_, i) => i).slice(0, 24);
got = await send({ type: 'columns', id: 1, indices });
const fetched = got.find((m) => m.type === 'columns').columns;
// What the diagram and a scene's arrows read of the run, asked of the engine that holds it -- the run
// not brought over for them -- and then, once it has been brought over for a save, worked out here.
const bioShapes = bio.compartments.map((c) => ({ id: c.name, series: [{ block: c.name }] }));
const readings = async () => {
	const h = await send({ type: 'holdings', id: 1, seq: 1, family: null });
	const f = await send({ type: 'scene-flows', id: 1, key: 'k', shapes: bioShapes, nuclide: '*' });
	const a = await send({ type: 'flows', id: 1, seq: 1, family: null });
	return {
		holdings: h.find((m) => m.type === 'holdings')?.holdings ?? null,
		flows: f.find((m) => m.type === 'scene-flows')?.flows ?? null,
		account: a.find((m) => m.type === 'flows')?.account ?? null,
		brought: [...h, ...f, ...a].some((m) => m.type === 'materialized'),
	};
};
const there = await readings();
// Save -> Model with results of the run its engine holds, put together by serve.py where it is held and fetched
// once as a download fetches it -- set against what the page itself writes of the same run, brought over (below).
const enc = new TextEncoder();
const saveMeta = { model: 'model.json', name: bio.name ?? '', stamp: null, timing: done.payload.timing ?? null, log: null };
const modelBytes = enc.encode(JSON.stringify(bio, null, 2));
const saveHeader = enc.encode(JSON.stringify({
	file: 'bio.zip', meta: saveMeta, entries: [{ name: 'model.json', size: modelBytes.length, after: false }],
}));
const saveLength = new Uint8Array(4);
new DataView(saveLength.buffer).setUint32(0, saveHeader.length, true);
const asked = await realFetch(new URL(`/engine/runs/${done.payload.engineRun}/save`, base), {
	method: 'POST', headers: { 'X-Kompartment-Token': token, 'Content-Type': 'application/octet-stream' },
	body: new Blob([saveLength, saveHeader, modelBytes]),
});
const saveTicket = asked.ok ? (await asked.json()).ticket : null;
const savedFile = await realFetch(new URL(`/engine/saves/${saveTicket}`, base));
const savedZip = savedFile.ok ? await unzip(new Uint8Array(await savedFile.arrayBuffer())) : new Map();
const savedAgain = await realFetch(new URL(`/engine/saves/${saveTicket}`, base));
got = await send({ type: 'dataset', id: 1, project: bio, inner: 'model.json' });
const saved = got.find((m) => m.type === 'dataset');
const here = await readings();
const sameSeries = (a, b) => a.length === b.length && Array.prototype.every.call(a, (v, i) => Object.is(v, b[i]));
{
	const pageParts = new Map((saved?.parts ?? []).map((p) => [p.name, p.bytes]));
	const sameBytes = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
	const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
		? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
	const metaOf = (bytes) => (bytes ? sorted(JSON.parse(new TextDecoder().decode(bytes))) : null);
	out.save = {
		asked: asked.status,
		again: savedAgain.status,
		model: sameBytes(savedZip.get('model.json'), modelBytes),
		entries: pageParts.size > 0 && [...pageParts.keys()].join() === [...savedZip.keys()].filter((n) => n !== 'model.json').join(),
		arrays: [...pageParts.keys()].filter((n) => n !== 'results/meta.json').every((n) => sameBytes(pageParts.get(n), savedZip.get(n))),
		meta: JSON.stringify(metaOf(pageParts.get('results/meta.json'))) === JSON.stringify(metaOf(savedZip.get('results/meta.json'))),
	};
}
const sameNamed = (a, b) => a.length === b.length && a.every((x, i) => x.name === b[i].name && sameSeries(x.series, b[i].series));
// Where it goes: the same family, places and routes, every series and total to the bit.
const sameAccount = (a, b) => !!a && !!b && a.family === b.family && a.unit === b.unit
	&& JSON.stringify(a.families) === JSON.stringify(b.families) && sameSeries(a.t, b.t)
	&& a.places.length === b.places.length && a.links.length === b.links.length && a.places.length > 0
	&& a.places.every((p, i) => p.key === b.places[i].key && p.label === b.places[i].label && p.block === b.places[i].block
		&& sameSeries(p.series, b.places[i].series))
	&& a.links.every((l, i) => l.kind === b.links[i].kind && l.name === b.links[i].name && l.from === b.links[i].from
		&& l.to === b.links[i].to && sameSeries(l.cum, b.links[i].cum));
out.readings = {
	fromEngine: !!there.holdings && !!there.flows && !!there.account && !there.brought,
	account: sameAccount(there.account, here.account),
	holdings: !!there.holdings && !!here.holdings && there.holdings.family === here.holdings.family
		&& there.holdings.unit === here.holdings.unit && there.holdings.held.length > 0
		&& sameNamed(there.holdings.held, here.holdings.held) && sameNamed(there.holdings.carried, here.holdings.carried),
	arrows: there.flows?.arrows.length ?? 0,
	flows: !!there.flows && !!here.flows && there.flows.unit === here.flows.unit
		&& there.flows.arrows.length === here.flows.arrows.length
		&& there.flows.arrows.every((a, i) => a.from === here.flows.arrows[i].from && a.to === here.flows.arrows[i].to
			&& JSON.stringify(a.lines) === JSON.stringify(here.flows.arrows[i].lines)
			&& JSON.stringify(a.others) === JSON.stringify(here.flows.arrows[i].others)
			&& sameSeries(a.series, here.flows.arrows[i].series)),
};
got = await send({ type: 'columns', id: 1, indices });
// What the page reads of the run besides its series, as the engine said it,
// against what the browser's own run of the model says.
const pick = (p) => JSON.stringify({
	outputs: p.outputs.map((o) => [o.kind, o.block, o.nuclide, o.dims, o.index, o.label, o.unit, o.constant, o.timeDependent ?? true]),
	nuclides: p.nuclides, stateCount: p.stateCount, heldAtZero: p.heldAtZero,
	jacobian: p.jacobian && [p.jacobian.available, p.jacobian.colours, p.jacobian.nnz, p.jacobian.constant ?? null],
});
const differ = [];
for (const key of ['outputs', 'nuclides', 'stateCount', 'heldAtZero', 'jacobian']) {
	if (JSON.stringify(JSON.parse(pick(done.payload))[key]) !== JSON.stringify(JSON.parse(pick(own))[key])) differ.push(key);
}
out.summary = { differ, code: done.payload.generatedSource === null };
// The same of the model test/fixtures/byblock.json carries -- a unit that changes within a block, a nuclide second in
// its index, an index without one, values for the run, derived values -- its outputs sent a block at a time.
{
	const byBlockModel = JSON.parse(readFileSync(new URL('../../../test/fixtures/byblock.json', import.meta.url), 'utf8')).cases[0].model;
	const there = (await send({ type: 'run', id: 40, project: byBlockModel, engine })).find((m) => m.type === 'done')?.payload;
	const here = (await send({ type: 'run', id: 41, project: byBlockModel })).find((m) => m.type === 'done')?.payload;
	const outputsOf = (p) => JSON.parse(pick(p)).outputs;
	out.byBlock = {
		engine: there?.engine ?? null,
		outputs: there?.outputs.length ?? null,
		same: !!there && !!here && JSON.stringify(outputsOf(there)) === JSON.stringify(outputsOf(here)),
	};
}
out.run = {
	engine: done.payload.engine,
	saved: !!saved?.ok && saved.parts.some((e) => e.name === 'results/y.f64'),
	worst: worstOf(fetched, got.find((m) => m.type === 'columns').columns),
};

// A tornado: its table on the engine and here.
const tor = { type: 'tornado', project: bio, tornado: { low: 0.05, high: 0.95 }, index: 0, stat: 'max', at: 0, workers: 1 };
got = await send({ ...tor, id: 2, engine });
const torThere = got.find((m) => m.type === 'tornado');
const torStages = got.filter((m) => m.type === 'loading').map((m) => m.stage);
got = await send({ ...tor, id: 3 });
const torHere = got.find((m) => m.type === 'tornado');
out.tornado = {
	onEngine: torStages.includes('engine-sending') && !torStages.includes('engine-elsewhere'),
	points: torThere?.points ?? null,
	same: !!torThere && torThere.table.rows.length === torHere.table.rows.length
		&& close(torThere.table.central, torHere.table.central, 1e-9)
		&& torThere.table.rows.every((r) => {
			const h = torHere.table.rows.find((x) => x.k === r.k);
			return h && close(r.low, h.low, 1e-9) && close(r.high, h.high, 1e-9) && r.lowInput === h.lowInput && r.highInput === h.highInput;
		}),
	outputs: [torThere?.outputs.length ?? null, torHere.outputs.length],
};

// A sensitivity design: on an engine that runs it, or here where it does not.
const gsa = { type: 'gsa', project: bio, gsa: { method: 'morris', options: { trajectories: 6, levels: 4 } }, seed: 7, index: 0, stat: 'max', at: 0, workers: 1 };
got = await send({ ...gsa, id: 4, engine });
const gsaThere = got.find((m) => m.type === 'gsa');
const gsaStages = got.filter((m) => m.type === 'loading').map((m) => m.stage);
got = await send({ ...gsa, id: 5 });
const gsaHere = got.find((m) => m.type === 'gsa');
const values = (x) => (Array.isArray(x) || ArrayBuffer.isView(x) ? Array.from(x) : Object.values(x ?? {}));
out.gsa = {
	onEngine: gsaStages.includes('engine-sending') && !gsaStages.includes('engine-elsewhere'),
	elsewhere: gsaStages.includes('engine-elsewhere'),
	same: !!gsaThere && gsaThere.answer.rows.length === gsaHere.answer.rows.length
		&& gsaThere.answer.rows.every((r) => {
			const h = gsaHere.answer.rows.find((x) => x.k === r.k);
			return h && values(r.values).every((v, j) => close(v, values(h.values)[j], 1e-9));
		}),
};

// One realisation replayed.
const replay = { type: 'replay', project: bio, index: 5, seed: 11, iterations: 20, latin: true, varied: null };
got = await send({ ...replay, id: 6, engine });
const rThere = got.find((m) => m.type === 'done');
got = await send({ type: 'columns', id: 6, indices });
const rColsThere = got.find((m) => m.type === 'columns')?.columns ?? [];
got = await send({ ...replay, id: 7 });
const rHere = got.find((m) => m.type === 'done');
got = await send({ type: 'columns', id: 7, indices });
out.replay = {
	engine: rThere?.payload?.engine ?? null,
	index: rThere?.replayed?.index ?? null,
	inputs: !!rThere && rThere.replayed.values.every((v, k) => v.name === rHere.replayed.values[k].name
		&& close(v.value, rHere.replayed.values[k].value, 1e-12)),
	worst: rColsThere.length ? worstOf(rColsThere, got.find((m) => m.type === 'columns').columns) : null,
};

// An edit that moves no state, worked out over the states the engine holds, there:
// the run held again in place of the old one, nothing brought here, its series the
// edit's; an edit that moves the states refused, for the page to solve the model.
const four = model('four-compartment');
got = await send({ type: 'run', id: 20, project: four, engine });
const fourDone = got.find((m) => m.type === 'done');
const outflow = fourDone.payload.outputs.findIndex((o) => o.label === 'Outflow [Fo-42]');
got = await send({ type: 'columns', id: 20, indices: [outflow] });
const before = got.find((m) => m.type === 'columns').columns[0];
const edited = structuredClone(four);
const edOut = edited.expressions.find((e) => e.name === 'Outflow');
const edKey = 'equation' in edOut ? 'equation' : 'value';
edOut[edKey] = `(${edOut[edKey]})*2`;
got = await send({ type: 're-evaluate', id: 21, of: 20, project: edited, rev: 2 });
const reDone = got.find((m) => m.type === 'done');
const reStages = got.filter((m) => m.type === 'loading').map((m) => m.stage);
const broughtHere = got.some((m) => m.type === 'materialized');
got = await send({ type: 'columns', id: 21, indices: [outflow] });
const after = got.find((m) => m.type === 'columns')?.columns?.[0] ?? [];
const moved = structuredClone(edited);
moved.compartments.push({ name: 'C5', initial: '0', unit: 'Bq', index_lists: ['Radionuclides'] });
got = await send({ type: 're-evaluate', id: 22, of: 21, project: moved, rev: 3 });
const refusedReuse = got.find((m) => m.type === 'reused');
out.reevaluate = {
	onEngine: reStages.includes('engine-sending') && !broughtHere && !!reDone?.reused
		&& !!reDone.payload.engineRun && reDone.payload.engineRun !== fourDone.payload.engineRun,
	doubled: after.length === before.length && Array.from(after).every((v, i) => v === 2 * before[i]),
	refused: refusedReuse ? [refusedReuse.ok, refusedReuse.why] : null,
};

// A calibration with a known answer.
const cal = {
	name: 'cal',
	simulation: { start_time: 0, end_time: 100, output_points: 101, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12, time_unit: 'year' },
	parameters: [{ name: 'k', value: '0.05', unit: '1/year' }, { name: 'A0', value: '1', unit: 'Bq' }],
	compartments: [{ name: 'A', initial: 'A0', unit: 'Bq', dydt: '-k*A' }],
};
const opt = {
	type: 'optimise', project: cal, method: 'nelder', maxEvals: 400, seed: 1,
	targets: [20, 80].map((time) => ({ output: 'A', when: 'at', time, scale: 'log', weight: 1, value: 5 * Math.exp(-0.03 * time) })),
	variables: [{ key: 'k', lower: 1e-3, upper: 1, space: 'log' }, { key: 'A0', lower: 0.1, upper: 100, space: 'log' }],
};
got = await send({ ...opt, id: 8, engine });
const cThere = got.find((m) => m.type === 'optimise');
const cStages = got.filter((m) => m.type === 'loading').map((m) => m.stage);
got = await send({ ...opt, id: 9 });
const cHere = got.find((m) => m.type === 'optimise');
const fit = (r) => Object.fromEntries((r?.result?.values ?? []).map((x) => [x.key, x.value]));
out.calibrate = {
	onEngine: cStages.includes('engine-sending') && !cStages.includes('engine-elsewhere'),
	elsewhere: cStages.includes('engine-elsewhere'),
	matched: !!cThere?.ok && cThere.result.matched,
	k: fit(cThere).k ?? null,
	same: !!cThere?.ok && close(fit(cThere).k, fit(cHere).k, 1e-6) && close(fit(cThere).A0, fit(cHere).A0, 1e-6)
		&& cThere.result.evals === cHere.result.evals,
	// How well the values are known comes back from the engine too, worked out
	// there as here: two endpoints for two values, so no ranges -- the reason,
	// the runs it took and the correlation, which is two runs' difference over a
	// thousandth of each value (the runs' margin, 10 x rtol, a thousand times over).
	precise: !!cThere?.ok && !!cThere.result.precision && !!cHere.result.precision
		&& cThere.result.precision.reason === 'no spare targets'
		&& cThere.result.precision.reason === cHere.result.precision.reason
		&& cThere.result.precision.runs === cHere.result.precision.runs
		&& close(cThere.result.precision.correlations.matrix[0][1], cHere.result.precision.correlations.matrix[0][1], 1e-4),
};

// dy/dp for two of the model's parameters.
const parameters = variablesOf(bio).map((x) => x.key).slice(0, 2);
got = await send({ type: 'local-sensitivity', id: 10, project: bio, parameters, engine });
const sThere = got.find((m) => m.type === 'local-sensitivity');
const sStages = got.filter((m) => m.type === 'loading').map((m) => m.stage);
got = await send({ type: 'local-sensitivity', id: 11, project: bio, parameters });
const sHere = got.find((m) => m.type === 'local-sensitivity');
const rows = (r) => r.states.flatMap((s) => [s.y, ...s.sens, ...s.elasticity]);
out.sensitivity = {
	onEngine: sStages.includes('engine-sending') && !sStages.includes('engine-elsewhere'),
	elsewhere: sStages.includes('engine-elsewhere'),
	states: sThere?.states.length ?? null,
	same: !!sThere && sThere.states.map((s) => s.name).join('|') === sHere.states.map((s) => s.name).join('|'),
	worst: sThere ? worstOf(rows(sThere), rows(sHere)) : null,
};

// A probabilistic run the engine holds: the bands the engine worked out, against
// the page's own formulas over the same realisations, and every question asked of
// it against the same sample held here.
const identical = (a, b) => a?.length === b?.length && Array.from(a).every((v, i) => Object.is(v, b[i]));
const sameDeep = (a, b) => {
	if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) return identical(a, b);
	if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameDeep(v, b[i]));
	if (a && typeof a === 'object') {
		const ka = Object.keys(a).filter((k) => k !== 'id');
		return ka.length === Object.keys(b ?? {}).filter((k) => k !== 'id').length && ka.every((k) => sameDeep(a[k], b[k]));
	}
	return Object.is(a, b);
};
const sdOf = (v, times, n, mean, mask) => {
	const sd = new Float64Array(times);
	const count = new Int32Array(times);
	for (let i = 0; i < n; i++) {
		if (mask && !mask[i]) continue;
		for (let j = 0; j < times; j++) {
			const x = v[i * times + j];
			if (!Number.isFinite(x)) continue;
			sd[j] += (x - mean[j]) ** 2;
			count[j] += 1;
		}
	}
	for (let j = 0; j < times; j++) sd[j] = count[j] > 1 ? Math.sqrt(sd[j] / (count[j] - 1)) : NaN;
	return { sd, n: count };
};
const bandsHere = (r, percentiles, mask) => r.values.map((v, k) => {
	const s = r.flat[k] ? 1 : r.t.length;
	const mean = meanOf(v, s, r.iterations, mask);
	const band = {
		q: quantiles(v, s, r.iterations, percentiles, mask).map((b) => b.y), mean,
		sd: sdOf(v, s, r.iterations, mean, mask), med: medianSpread(v, s, r.iterations, 1.959964, mask),
	};
	if (r.flat[k]) band.flat = true;
	return band;
});
got = await send({ type: 'probabilistic', id: 12, project: bio, iterations: 20, seed: 3, engine });
const held = got.find((m) => m.type === 'probabilistic-done');
out.sample = { engine: held?.payload.engine ?? null, error: got.find((m) => m.type === 'error')?.message ?? null };
if (held) {
	const p = held.payload;
	const ks = p.outputs.map((o, k) => (o.varied ? -1 : k)).filter((k) => k >= 0);
	const varied = p.outputs.findIndex((o) => o.varied);
	const [a, b, c] = ks;
	const saved = (await send({ type: 'sample-entries', id: 12, stamp: 'S' })).find((m) => m.type === 'sample-entries');
	const r = D.sampleResult(D.readSample(new Map(saved.parts.map((e) => [e.name, e.bytes]))));
	// The same sample saved with a run its engine holds, put together by serve.py: the sample's own entries
	// from here without its series -- serve.py takes them from the engine's archive of the sample -- and the
	// file's sample what the page writes of it, entry for entry.
	got = await send({ type: 'run', id: 30, project: bio, engine });
	const sampleRun = got.find((m) => m.type === 'done');
	const lean = (await send({ type: 'sample-entries', id: 12, stamp: 'S', series: false })).find((m) => m.type === 'sample-entries');
	const leanParts = lean?.parts ?? [];
	const leanHeader = enc.encode(JSON.stringify({
		file: 'm.zip', meta: saveMeta, sample: lean?.engine,
		entries: [{ name: 'model.json', size: modelBytes.byteLength, after: false },
			...leanParts.map((e) => (e.bytes ? { name: e.name, size: e.bytes.byteLength, after: true }
				: { name: e.name, size: 0, after: true, fromSample: e.size }))],
	}));
	const leanLength = new Uint8Array(4);
	new DataView(leanLength.buffer).setUint32(0, leanHeader.length, true);
	const leanAsked = await realFetch(new URL(`/engine/runs/${sampleRun?.payload.engineRun}/save`, base), {
		method: 'POST', headers: { 'X-Kompartment-Token': token },
		body: new Blob([leanLength, leanHeader, modelBytes, ...leanParts.filter((e) => e.bytes).map((e) => e.bytes)]),
	});
	const leanTicket = leanAsked.ok ? (await leanAsked.json()).ticket : null;
	const leanFile = await realFetch(new URL(`/engine/saves/${leanTicket}`, base));
	const leanZip = leanFile.ok ? await unzip(new Uint8Array(await leanFile.arrayBuffer())) : new Map();
	const sameBytes = (a, b) => !!a && !!b && a.byteLength === b.byteLength && a.every((v, i) => v === b[i]);
	out.saveSample = {
		asked: leanAsked.status,
		lean: leanParts.filter((e) => !e.bytes).length === 1 && typeof lean?.engine === 'string',
		entries: saved.parts.every((e) => sameBytes(leanZip.get(e.name), e.bytes)),
		order: JSON.stringify([...leanZip.keys()].filter((n) => n.startsWith('results/sample/')))
			=== JSON.stringify(saved.parts.map((e) => e.name)),
	};
	const finals = Array.from({ length: r.iterations }, (_, i) => r.values[a][(i + 1) * r.t.length - 1])
		.filter(Number.isFinite).sort((x, y) => x - y);
	const categories = [{ label: 'High', output: p.outputs[a].label, stat: 'final', op: '>',
		value: finals[Math.floor(finals.length / 2)], include: false }];
	const cats = categoriesOf({ simulation: { categories } });
	const mask = includeMask(cats, classify(cats, r).member);
	const questions = async (id) => {
		const one = async (msg) => (await send({ ...msg, id })).find((m) => m.type === msg.type || m.type === 'error');
		return {
			bands: await one({ type: 'prob-bands', percentiles: [0.1, 0.5, 0.9] }),
			atTime: await one({ type: 'prob-summary', index: a, at: 3 }),
			ownPeak: await one({ type: 'prob-summary', index: a, at: 'max' }),
			hist: await one({ type: 'prob-hist', indices: [b, a, varied], at: 'peak' }),
			points: await one({ type: 'prob-points', x: varied, ys: [a, b], at: 4 }),
			drove: await one({ type: 'sensitivity', index: a, at: 'peak' }),
			one: await one({ type: 'prob-matrix', indices: [c, varied], want: '7' }),
			mean: await one({ type: 'prob-matrix', indices: [b, varied], want: 'mean' }),
			screened: await one({ type: 'prob-categories', categories }),
		};
	};
	const there = await questions(12);
	// The same sample held here: the archive Save with results writes, opened.
	got = await send({ type: 'run', id: 13, project: bio });
	const runParts = (await send({ type: 'dataset', id: 13, project: bio, inner: 'model.json' }))
		.find((m) => m.type === 'dataset').parts;
	const fileBytes = await zip([
		{ name: 'model.json', bytes: new TextEncoder().encode(JSON.stringify(bio)) }, ...runParts, ...saved.parts,
	]);
	const data = D.readDataset(await unzip(fileBytes));
	got = await send({ type: 'open-dataset', id: 14, project: bio, data });
	const opened = got.find((m) => m.type === 'probabilistic-done');
	const here = await questions(14);
	got = await send({ type: 'columns', id: 14, indices });
	const openedCols = got.find((m) => m.type === 'columns')?.columns ?? [];
	// The same file opened on the engine: handed over as it lies, its run and its sample opened there and held as
	// the engine holds what it made -- nothing of either brought here -- and all asked of them what the file opened
	// here answers. A file whose run is not of the model the page opened is refused there as here; and with no
	// engine chosen, the worker reads the file itself.
	const file = new Blob([fileBytes]);
	got = await send({ type: 'open-file', id: 15, project: bio, file, engine, sample: true });
	const fileStages = got.filter((m) => m.type === 'loading').map((m) => m.stage);
	const fileDone = got.find((m) => m.type === 'done');
	const fileSample = got.find((m) => m.type === 'probabilistic-done');
	const fileBrought = got.some((m) => m.type === 'materialized');
	const fileError = got.find((m) => m.type === 'error' || m.type === 'sample-refused');
	const fileThere = await questions(15);
	got = await send({ type: 'columns', id: 15, indices });
	const fileCols = got.find((m) => m.type === 'columns')?.columns ?? [];
	// Handed over by the page already, as it read the model: opened without handing it over again.
	const pageHanded = await realFetch(new URL(`/engine/files?client=${encodeURIComponent(engine.client)}`, base), {
		method: 'POST', headers: { 'X-Kompartment-Token': token }, body: file,
	});
	const handedId = pageHanded.ok ? (await pageHanded.json()).file : null;
	got = await send({ type: 'open-file', id: 18, project: bio, file, engine, sample: false, handed: handedId });
	const handedStages = got.filter((m) => m.type === 'loading').map((m) => m.stage);
	const handedDone = got.find((m) => m.type === 'done');
	got = await send({ type: 'columns', id: 18, indices });
	const handedCols = got.find((m) => m.type === 'columns')?.columns ?? [];
	// Opened beside the run on show (Open a run…, by a worker of its own in the page): held beside it, replacing
	// neither it nor the page's sample, the bands of its sample sent and the sample not kept.
	const heldNow = async () => (await (await realFetch(new URL('/engine/info', base),
		{ headers: { 'X-Kompartment-Token': token } })).json()).held;
	const heldBefore = await heldNow();
	got = await send({ type: 'open-file', id: 19, project: bio, file, engine, sample: true, beside: true, keep: false });
	const besideDone = got.find((m) => m.type === 'done');
	const besideSample = got.find((m) => m.type === 'probabilistic-done');
	got = await send({ type: 'columns', id: 19, indices });
	const besideCols = got.find((m) => m.type === 'columns')?.columns ?? [];
	// Its sample let go of without waiting on: settled first.
	let heldAfter = await heldNow();
	for (let i = 0; i < 40 && heldAfter !== heldBefore + 1; i++) {
		await new Promise((r) => setTimeout(r, 50));
		heldAfter = await heldNow();
	}
	const shownAsked = await realFetch(new URL(`/engine/runs/${handedDone?.payload.engineRun}/series`, base), {
		method: 'POST', headers: { 'X-Kompartment-Token': token, 'Content-Type': 'application/json' },
		body: JSON.stringify({ labels: [handedDone?.payload.outputs[0].label] }),
	});
	got = await send({ type: 'open-file', id: 16, project: model('four-compartment'), file, engine, sample: false });
	const refusedFile = got.find((m) => m.type === 'error');
	got = await send({ type: 'open-file', id: 17, project: bio, file, engine: null, sample: true });
	const readHereDone = got.find((m) => m.type === 'done');
	const readHereSample = got.find((m) => m.type === 'probabilistic-done');
	got = await send({ type: 'columns', id: 17, indices });
	const readHereCols = got.find((m) => m.type === 'columns')?.columns ?? [];
	const sameColumns = (a, b) => a.length === b.length && a.length > 0 && a.every((c, i) => sameSeries(c, b[i]));
	out.openFile = {
		error: fileError?.message ?? null,
		handed: fileStages.includes('engine-handing') && fileStages.includes('engine-sending'),
		held: !!fileDone?.opened && typeof fileDone.payload.engineRun === 'string' && fileDone.payload.timing?.opened === true,
		brought: fileBrought,
		columns: sameColumns(fileCols, openedCols),
		sample: !!fileSample?.opened && sameDeep({ ...fileSample.payload, engine: undefined }, { ...opened.payload, engine: undefined }),
		questions: Object.keys(here).filter((k) => !fileThere[k] || fileThere[k].gone || fileThere[k].type === 'error'
			|| !sameDeep(fileThere[k], here[k])),
		refused: refusedFile?.message ?? null,
		here: !!readHereDone && !readHereDone.payload.engineRun && !!readHereSample && sameColumns(readHereCols, openedCols),
		handedFirst: typeof handedId === 'string' && !handedStages.includes('engine-handing')
			&& typeof handedDone?.payload.engineRun === 'string' && sameColumns(handedCols, openedCols),
		beside: {
			held: typeof besideDone?.payload.engineRun === 'string' && besideDone.payload.engineRun !== handedDone?.payload.engineRun,
			count: heldAfter - heldBefore,
			shown: shownAsked.status,
			columns: sameColumns(besideCols, openedCols),
			bands: !!besideSample?.opened && sameDeep(besideSample.payload.bands, opened.payload.bands),
		},
	};
	const differ = Object.keys(there).filter((k) => !there[k] || there[k].gone || there[k].type === 'error'
		|| !sameDeep(there[k], here[k]));
	out.sample = {
		...out.sample,
		bands: sameDeep(p.bands, bandsHere(r, p.quantiles, null)),
		screenedBands: !!there.screened?.bands && sameDeep(there.screened.bands, bandsHere(r, there.screened.quantiles, mask)),
		payload: !!opened && sameDeep({ ...p, engine: undefined }, { ...opened.payload, engine: undefined }),
		kept: there.screened?.screen?.kept ?? null,
		iterations: p.iterations,
		differ,
	};
}
// A sample the machine's memory holds to fewer realisations at once than were asked for: the engine is
// sent no more (`engineWorkers`), and the footer is told why. Six tenths of 8 GB is room for two of the
// Python engine's processes, each reckoned at two gigabytes with its own build of the model.
got = await send({
	type: 'probabilistic', id: 101, project: bio, iterations: 6, seed: 3, engine, cores: 4,
	limits: { most: 2 ** 30, asked: 2 ** 32, memory: 8e9 },
});
const capped = got.find((m) => m.type === 'probabilistic-done');
const told = got.find((m) => m.type === 'pool');
out.capped = {
	workers: capped?.payload.stats?.workers ?? null,
	pool: told ? { workers: told.workers, why: told.why, asked: told.asked } : null,
	error: got.find((m) => m.type === 'error')?.message ?? null,
};
// A run kept beside the next ones where its engine holds it: kept there under an id of its own, the page's next run
// taking its place, and the run kept opened beside, as the page opens it in a worker of its own -- here in place of the
// run on show -- its series asked of the engine, and the same as the run's own.
got = await send({ type: 'run', id: 6, project: bio, engine });
const keptRun = got.find((m) => m.type === 'done');
const keptIdx = (keptRun?.payload.outputs ?? []).map((_, i) => i).slice(0, 12);
got = await send({ type: 'columns', id: 6, indices: keptIdx });
const keptCols = got.find((m) => m.type === 'columns')?.columns ?? [];
got = await send({ type: 'keep-on-engine', id: 6 });
const keep = got.find((m) => m.type === 'keep-on-engine');
got = await send({ type: 'run', id: 7, project: bio, engine });
got = await send({ type: 'open-engine-run', id: 8, project: bio, data: keep?.data, handle: keep?.handle });
const besideDone = got.find((m) => m.type === 'done');
got = await send({ type: 'columns', id: 8, indices: keptIdx });
const besideCols = got.find((m) => m.type === 'columns')?.columns ?? [];
out.keep = {
	kept: !!keep?.ok && typeof keep.handle?.job === 'string' && keep.handle.job !== keptRun?.payload.engineRun,
	opened: !!besideDone && besideDone.payload.engineRun === keep?.handle?.job,
	same: keptCols.length === keptIdx.length && keptIdx.length > 0 && besideCols.length === keptCols.length
		&& besideCols.every((c, i) => sameSeries(c, keptCols[i])),
};
// A chain read by place, for a Profile part, asked of the engine that holds a run of the far-field example -- the run
// not brought over for it -- and read here once it has been brought over for a save: the same numbers, to the bit,
// and the same depths. Last, since the worker holds one run and this one replaces the biosphere's.
const far = model('farfield');
far.simulation = { ...far.simulation, output_times: [], output_points: 6, spacing: 'linear' };
delete far.app;
delete far.scenes;
got = await send({ type: 'run', id: 5, project: far, engine });
const farRan = got.find((m) => m.type === 'done');
const chainRead = async () => {
	const p = await send({ type: 'profile', id: 5, key: 'p', chain: 'Rock', nuclide: 'U-234' });
	return { profile: p.find((m) => m.type === 'profile')?.profile ?? null, brought: p.some((m) => m.type === 'materialized') };
};
const farThere = await chainRead();
await send({ type: 'dataset', id: 5, project: far, inner: 'model.json' });
const farHere = await chainRead();
const fields = (p) => p && JSON.stringify({ ...p, values: null, depth: null });
out.profile = {
	engine: farRan?.payload.engine ?? null,
	fromEngine: !!farThere.profile && !farThere.brought,
	same: !!farThere.profile && !!farHere.profile && fields(farThere.profile) === fields(farHere.profile)
		&& sameSeries(farThere.profile.values, farHere.profile.values) && !!farThere.profile.depth
		&& sameSeries(farThere.profile.depth, farHere.profile.depth),
	values: farThere.profile?.values.length ?? 0,
};
out.crossed = crossed;
process.stdout.write(JSON.stringify(out));
process.exit(0);
