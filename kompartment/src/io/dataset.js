/**
 * A model and the run it produced, in one file.
 *
 * Saving a model saves what will be computed. This saves what *was*: the
 * trajectory, so that a result can be closed and opened again -- sent to
 * somebody, attached to a report, kept beside the model it came from -- without
 * the half-hour of solver that made it. On the largest assessment here a run is
 * sixteen minutes in the solver and forty-three end to end, which is the whole
 * argument for the format.
 *
 * **What is kept is the state vector, not the series.** Every other series this
 * tool shows is worked out from `(t, y)` on demand -- see `Results.seriesMany`
 * -- and that is the difference between a file of 80 MB and one of 2.8 GB for
 * the same information. It is also the difference between a picture of a run
 * and the run itself: a dataset opened this way answers every question a fresh
 * one does, because it *is* one. The chart, the table, the CSV and the HDF5
 * export all come off the same accessor and none of them knows where the
 * numbers came from.
 *
 * ## The archive
 *
 * A ZIP, and deliberately the same ZIP that Save writes -- the model sits at
 * the root as `<name>.json`, exactly where it does in a compressed save, with
 * the run beside it under `results/`:
 *
 *     <name>.json          the model
 *     results/meta.json    the run report, the run log, the layout signature, the lengths
 *     results/t.f64        the output times
 *     results/y.f64        the state vector at each of them, time-major
 *     results/held.i32     per state, how many steps the zero-floor moved it
 *     results/mem.f64      the histories of the blocks that remember
 *
 * So a reader that knows nothing about results opens the model and ignores the
 * rest, which is what `readModelFile` did before this file existed and still
 * does. Nothing had to be versioned to make that true.
 *
 * ## Why the layout signature
 *
 * A trajectory is a list of numbers whose meaning is entirely in the layout the
 * model builds: `y[i][2117]` is an inventory of one nuclide in one compartment
 * only because `buildSystem` put it there. Handing a stored `y` to a system
 * built from a *different* model is not an error anything downstream would
 * catch -- it is a chart of plausible numbers against the wrong labels.
 *
 * ../domain/fingerprint.js refuses exactly this across an edit, and its note is
 * worth repeating here: on `examples/recorders.json` a system handed somebody
 * else's trajectory reported the peak dose as 6.35 where the run recorded
 * 0.00057. Both are numbers and neither looks wrong.
 *
 * Here the model travels *in the same file* as the run, so the layouts agree by
 * construction -- and the signature is checked anyway, because "by
 * construction" stops being true the moment somebody edits the archive or opens
 * it against a build of this tool whose layout differs. It is cheap, it is
 * exact, and when it fails the model still opens: the results are what is
 * dropped, with the reason said out loud.
 *
 * ## And the histories
 *
 * The fingerprint's other refusal is the blocks that remember -- a peak, a
 * running mean, a snapshot, a delay. Their values are accumulated *during* the
 * integration, into histories the system carries, and a system built fresh has
 * none. That is why reuse-across-an-edit gives up on them.
 *
 * It is not a reason to give up here. Across an edit, carrying the histories
 * over would mean proving the new memory layout matches the old one; in one
 * archive there is nothing to prove, because the model that built the layout is
 * the model in the file. So the histories travel too, under the same signature
 * -- which covers the memory layout as well as the state layout -- and a
 * reopened dataset reports the peak the run recorded.
 *
 * ## And a probabilistic run
 *
 * A sample can go in beside the run, when it is a sample of the same model at
 * its own values -- every realisation of the series it kept, the value every
 * sampled input took, and which realisations integrated:
 *
 *     results/sample/meta.json    how many realisations and times, what each
 *                                 series is, the design, the run's statistics
 *     results/sample/t.f64        the times every realisation is reported at
 *     results/sample/series.f64   the kept series one after another, each one
 *                                 realisation after realisation (`series.f32`
 *                                 for a sample held in single precision)
 *     results/sample/draws.f64    the value each sampled input took, input
 *                                 after input
 *     results/sample/ran.u8       1 for a realisation that integrated, 0 for
 *                                 one that failed
 *
 * In the precision the run held it in, so the bands, the histograms and *What
 * drove it* come out of a reopened file exactly as they came out of the run. A
 * varied parameter is not written as a series: its values are its draws, which
 * are written, and it is put back from them as the run put it there (see
 * `sampleResult`).
 *
 * A sample is not checked against a layout. What its numbers are -- which
 * series, which realisation, which input -- it says itself, and it was made
 * from the model in the same file. It is opened only with the run beside it,
 * which is checked.
 *
 * ## And a run an engine holds
 *
 * An engine on this machine (see serve.py) can keep a run and answer for its
 * series as they are asked for, rather than hand over every state: then the
 * archive it sends has no `y.f64` and no `mem.f64`, and its meta says
 * `onEngine`, with the run's mass-balance audit worked out there and `page`,
 * what the page reads of a run besides its series, so that the worker need not
 * build the model to hold it -- its outputs a block at a time, where the worker
 * asks for them so (../sim/byblock.js). Read here
 * as any other, it is restored by the worker against an engine rather than by
 * `restoreResults`.
 *
 * A sample an engine holds comes the same way: no `series.f64`, and `onEngine`
 * in the sample's meta. The worker holds the rest of it -- the times, the draws,
 * which realisations ran -- and asks the engine for the realisations as it
 * needs them (../worker/engine-sample.js).
 *
 * ## And a file an engine opens
 *
 * A results file opened while such an engine is chosen is read here only as
 * far as `readHere` says -- the model, and what says what the run is -- and the
 * engine opens the run, and the sample beside it, where the file lies: it
 * reads them as `readDataset` and `restoreResults` read them, against its build
 * of the model, and sends them back as a run and a sample it holds
 * (`readDatasetAccount`, and `openOnEngine` in ../worker/sim-worker.js).
 */

/** Bumped only for a change that an older reader could not make sense of. */
export const FORMAT = 1;

/** Where the run lives inside the archive. */
export const DIR = 'results/';
export const META = `${DIR}meta.json`;
const T = `${DIR}t.f64`;
const Y = `${DIR}y.f64`;
const HELD = `${DIR}held.i32`;
const MEM = `${DIR}mem.f64`;

/** Where a probabilistic run lives inside the archive, when it carries one. */
export const SAMPLE_DIR = `${DIR}sample/`;
const SAMPLE_META = `${SAMPLE_DIR}meta.json`;
const SAMPLE_T = `${SAMPLE_DIR}t.f64`;
const SAMPLE_DRAWS = `${SAMPLE_DIR}draws.f64`;
const SAMPLE_RAN = `${SAMPLE_DIR}ran.u8`;
const sampleSeries = (precision) => `${SAMPLE_DIR}series.${precision === 'float32' ? 'f32' : 'f64'}`;

/** The sample's own format, bumped only as `FORMAT` is. */
export const SAMPLE_FORMAT = 1;

/**
 * What the numbers mean, as one string.
 *
 * Every entry of the state vector and every recorder slot, by the name and
 * offset the builder gave it. Two models that produce this string produce the
 * same `y`, and two that do not cannot share one.
 *
 * Built from the layout rather than from the project so that it is a statement
 * about the vector itself: a model edit that does not move anything -- a
 * comment, a colour, a rate constant -- leaves it alone, and one that does
 * changes it.
 *
 * A saved run's signature carries the counts of algebraic slots and
 * parameters beside the states (`counts`, the default, and what every file
 * written so far holds). The re-evaluate path asks without them: an edit worked
 * out over the states may add an expression or a parameter, which is one slot
 * more of either, and the states are still the states.
 */
export function layoutSignature(system, { counts = true } = {}) {
	const L = system?.layout ?? {};
	const states = (L.states ?? [])
		.map((s) => `${s.kind}:${s.name}@${s.base}+${s.width}`)
		.join(',');
	const mem = (system?.recorders ?? [])
		.map((r) => `${r.kind}:${r.entry?.name ?? '?'}@${r.mem}+${r.width}`)
		.join(',');
	const n = counts ? `${L.nstate ?? 0},${L.nalg ?? 0},${L.nparam ?? 0}` : `${L.nstate ?? 0}`;
	return `v${FORMAT}|n=${n}|s=${states}|m=${mem}`;
}

/**
 * What a run's states are, for working an edit out over them: the layout's
 * signature without its counts, and the order of the values inside each
 * block -- the lists each block is indexed by, in its order, and the enabled
 * indices of each of those lists in theirs.
 *
 * Names, offsets and widths alone do not say it. A list whose indices were put
 * in another order, or a block whose dimensions were, lays out the same blocks
 * at the same offsets and widths with the values of each in another order, and
 * a state read at its old offset would be another index's. The page's own
 * test over the model text refuses both first (`integrationFingerprint`); this
 * is the check over what the model built into, which every engine makes of a
 * run it holds. Never written to a file, so it can grow without a saved run
 * failing to open.
 */
export function stateSignature(system) {
	const L = system?.layout ?? {};
	const space = L.indexSpace;
	const lists = [];
	const dims = (L.states ?? []).map((s) => {
		const own = s.dims ?? [];
		for (const d of own) if (!lists.includes(d)) lists.push(d);
		return own.join('*');
	}).join(',');
	const order = (d) => {
		try {
			return space.indexNames(d).join(',');
		} catch {
			return '?';
		}
	};
	return `${layoutSignature(system, { counts: false })}|d=${dims}|o=${lists.map((d) => `${d}:${order(d)}`).join(';')}`;
}

/** A Float64Array of everything in `rows`, one row after another. */
function flatten(rows, width) {
	const out = new Float64Array(rows.length * width);
	for (let i = 0; i < rows.length; i++) out.set(rows[i], i * width);
	return out;
}

/** The bytes of a typed array, exactly its own bytes and no more. */
const bytesOf = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/**
 * Reads a typed array back out of bytes that may not be aligned.
 *
 * A ZIP entry starts wherever the entry before it ended, so the eight-byte
 * alignment a `Float64Array` view needs is not something the archive can be
 * asked for. Copied when it is not aligned, which is the normal case, and
 * viewed in place when it happens to be.
 */
function readFloats(bytes, Kind = Float64Array) {
	if (!bytes) return new Kind(0);
	const per = Kind.BYTES_PER_ELEMENT;
	const n = Math.floor(bytes.byteLength / per);
	if (bytes.byteOffset % per === 0) {
		return new Kind(bytes.buffer, bytes.byteOffset, n);
	}
	const copy = bytes.slice(0, n * per);
	return new Kind(copy.buffer, copy.byteOffset, n);
}

/**
 * The entries a results archive holds, ready for `zip`.
 *
 * `inner` is what the model is called inside the archive, so that this writes
 * the same model entry a plain compressed save does.
 *
 * @param {object} opts
 * @param {object} opts.project    the model, as it will be saved
 * @param {object} opts.results    a `Results` from ../sim/runner.js
 * @param {string} opts.inner      the model entry's name, e.g. `biosphere.json`
 * @param {string} [opts.stamp]    when the run was made, ISO; the caller's clock
 * @returns {Array<{name: string, bytes: Uint8Array}>}
 */
export function datasetEntries({ project, results, inner, stamp = null, log = null }) {
	const enc = new TextEncoder();
	const t = Float64Array.from(results.t);
	const nstate = results.y[0]?.length ?? 0;
	const y = flatten(results.y, nstate);
	const held = Int32Array.from(results.stats?.held ?? []);

	// Every recorder's history end to end: its times, then its values. The
	// lengths are in the meta, so this is one entry rather than two per block.
	const memory = results.system?.memory ?? [];
	const lengths = memory.map((m) => m.history.t.length);
	const total = lengths.reduce((a, b) => a + b, 0);
	const mem = new Float64Array(total * 2);
	let at = 0;
	for (const m of memory) {
		mem.set(m.history.t, at);
		mem.set(m.history.v, at + m.history.t.length);
		at += m.history.t.length * 2;
	}

	// The scalars a recorder carries beside its history. A running mean's
	// integral is a state the solver holds, so what it needs back is where it
	// was told to measure from -- see `Recorder.mean`.
	const recorders = memory.map((m, i) => ({
		kind: m.kind,
		n: lengths[i],
		recording: !!m.recording,
		totalTime: m.totalTime,
		lastTime: m.lastTime,
		resetSum: m.resetSum,
	}));

	// Everything but the big arrays, so that a reader can say what the file
	// holds without decompressing megabytes of it.
	const { held: _held, ...stats } = results.stats ?? {};
	const meta = {
		format: FORMAT,
		kind: 'ecolego-results',
		model: inner,
		name: project?.name ?? '',
		stamp,
		times: t.length,
		states: nstate,
		outputs: results.outputs?.().length ?? null,
		signature: layoutSignature(results.system),
		stats,
		timing: results.timing ?? null,
		recorders,
		// The run log, as lines: the account of the run in words, so the
		// archive answers "which solver, which tolerance, what was held" on
		// its own. See ../domain/runlog.js.
		log: Array.isArray(log) ? log : null,
	};

	const out = [
		{ name: META, bytes: enc.encode(JSON.stringify(meta, null, 2)) },
		{ name: T, bytes: bytesOf(t) },
		{ name: Y, bytes: bytesOf(y) },
	];
	if (held.length) out.push({ name: HELD, bytes: bytesOf(held) });
	if (total) out.push({ name: MEM, bytes: bytesOf(mem) });
	return out;
}

/** Whether an unzipped archive carries a run as well as a model. */
export function isDataset(entries) {
	return entries instanceof Map ? entries.has(META) : false;
}

/**
 * The run out of an archive, as plain arrays.
 *
 * Nothing is checked against a model here -- that is `restoreResults`, which
 * has one to check against. This only turns bytes back into numbers.
 *
 * @param {Map<string, Uint8Array>} entries  from `unzip`
 * @returns {object|null}
 */
export function readDataset(entries) {
	if (!isDataset(entries)) return null;
	const meta = JSON.parse(new TextDecoder().decode(entries.get(META)));
	if (meta.format > FORMAT) {
		throw new Error(`These results were written by a newer version of this `
			+ `editor (format ${meta.format}; this one reads ${FORMAT}). The model `
			+ 'in the file opens either way.');
	}
	const t = readFloats(entries.get(T));
	// A run an engine holds: everything but its states, which it answers for.
	const onEngine = meta.onEngine === true;
	const flat = onEngine ? null : readFloats(entries.get(Y));
	const nstate = meta.states ?? 0;
	const want = t.length * nstate;
	if (!onEngine && flat.length !== want) {
		throw new Error(`The trajectory is ${flat.length.toLocaleString()} numbers `
			+ `and the file says it should be ${want.toLocaleString()} `
			+ `(${t.length.toLocaleString()} times × ${nstate.toLocaleString()} `
			+ 'states). The archive is damaged.');
	}
	const held = entries.has(HELD) ? readFloats(entries.get(HELD), Int32Array) : null;

	const memBytes = entries.has(MEM) ? readFloats(entries.get(MEM)) : new Float64Array(0);
	const memory = [];
	let at = 0;
	for (const r of meta.recorders ?? []) {
		memory.push({
			...r,
			t: Array.from(memBytes.subarray(at, at + r.n)),
			v: Array.from(memBytes.subarray(at + r.n, at + r.n * 2)),
		});
		at += r.n * 2;
	}
	// A sample that will not read costs the run nothing: it is said, and the
	// run opens without it -- as a run that will not read costs the model
	// nothing.
	let sample = null;
	let sampleProblem = null;
	try {
		sample = readSample(entries);
	} catch (e) {
		sampleProblem = e.message ?? String(e);
	}
	// The trajectory stays flat. It crosses to the worker from here, and one
	// array of eighty megabytes clones as one thing; four hundred views into it
	// rely on the structured-clone memory map to stay one thing, which is true
	// and is not something worth depending on for the largest allocation the
	// program makes. `rowsOf` cuts it up on the other side.
	return { meta, t: Array.from(t), flat, held, memory, sample, sampleProblem };
}

/** The flat trajectory as one row per output time. */
export function rowsOf(flat, times, states) {
	const y = [];
	for (let i = 0; i < times; i++) y.push(flat.subarray(i * states, (i + 1) * states));
	return y;
}

/**
 * Puts a stored run back onto a freshly built system.
 *
 * The signature is the gate, and it is checked against the system built from
 * the model *in the same archive* -- so a mismatch means the file has been
 * edited or this build lays models out differently, not that somebody opened
 * the wrong pair. Either way the numbers no longer mean what they say, and a
 * chart of them would be the failure this whole file exists to prevent.
 *
 * @param {object} opts
 * @param {object} opts.project
 * @param {object} opts.system   from `buildSystem(project)`
 * @param {object} opts.data     from `readDataset`
 * @param {Function} opts.Results  the class, passed in so this module stays
 *   free of the runner -- which imports the solvers, the far-field and the
 *   whole of the builder.
 * @returns {object} a `Results`
 */
export function restoreResults({ project, system, data, Results }) {
	if (!data.flat) throw new Error('The run is held by an engine, and the archive has no states to restore.');
	checkLayout(system, data.meta);
	const stats = { ...data.meta.stats };
	if (data.held) stats.held = data.held;

	// Back into the histories the blocks read. `History` holds plain arrays and
	// pushes onto them, so plain arrays are what go back -- a typed array here
	// would work until something recorded one more point.
	const memory = system.memory ?? [];
	for (let i = 0; i < memory.length; i++) {
		const saved = data.memory[i];
		if (!saved) continue;
		const m = memory[i];
		m.history.t = saved.t;
		m.history.v = saved.v;
		m.recording = saved.recording;
		m.totalTime = saved.totalTime;
		m.lastTime = saved.lastTime;
		m.resetSum = saved.resetSum;
	}

	// The rows share the one buffer: `Results` reads them and never writes
	// them, and copying the trajectory to hand back the same numbers would be
	// the most expensive thing opening a file does.
	const y = rowsOf(data.flat, data.t.length, data.meta.states ?? 0);
	return new Results({
		project,
		system,
		solution: { t: data.t, y, stats },
		timing: data.meta.timing ?? null,
	});
}

/**
 * Refuses a stored run whose numbers do not describe this system's state
 * vector -- the gate `restoreResults` keeps, and a run an engine holds goes
 * through it too.
 */
export function checkLayout(system, meta) {
	if (layoutSignature(system) !== meta.signature) {
		throw new Error('The stored run does not describe this model’s state '
			+ 'vector, so the numbers in it cannot be read against it.');
	}
}

/**
 * One line saying what is in the file, for the notice after opening it. It
 * began with a space, with a stamp or without, from the join of its two parts.
 */
export function describeDataset(meta) {
	if (!meta) return '';
	const when = meta.stamp ? new Date(meta.stamp) : null;
	const ran = when && !Number.isNaN(when.getTime())
		? `run ${when.toLocaleString()}, `
		: '';
	return `${ran}${meta.times.toLocaleString()} output time`
		+ `${meta.times === 1 ? '' : 's'} over `
		+ `${meta.states.toLocaleString()} state${meta.states === 1 ? '' : 's'}`
		+ (meta.stats?.solver ? `, ${meta.stats.solver}` : '');
}

// --- a probabilistic run ---------------------------------------------------------

/**
 * The most a sample may come to and still go into an archive.
 *
 * The archive is put together in one piece before it is written, so a sample
 * is held twice while it is saved -- once by the run, once in the file -- and
 * opening the file holds it twice again, the file and the numbers read out of
 * it. A gigabyte is what every machine can be relied on to give a tab (see
 * `MOST_BYTES` in ../sim/probabilistic.js), and past it a sample is better
 * written as HDF5 with Save → Realisations.
 */
export const MOST_SAMPLE_BYTES = 1073741824;

/**
 * What a sample comes to in an archive: its kept series in the precision they
 * are held in, and the draws, which are always double.
 *
 * @param {{kept: number, times: number, iterations: number, inputs: number, precision?: string}} shape
 *   `kept` series over `times`; `inputs` sampled inputs (the draws)
 */
export function sampleBytes({ kept, times, iterations, inputs, precision = 'double' }) {
	const per = precision === 'float32' ? 4 : 8;
	return kept * times * iterations * per + inputs * iterations * 8 + times * 8 + iterations;
}

/** Plain data only: nothing a typed array or a function could hide in the meta. */
const plainOnly = (key, v) => (typeof v === 'function' || ArrayBuffer.isView(v) ? undefined : v);

/**
 * A probabilistic run as the entries of `results/sample/`.
 *
 * `result` is what the worker keeps of a sample (`lastProb.result` in
 * ../worker/sim-worker.js): every series it kept, realisation-major, with the
 * varied parameters after them as their draws (`flat`). Only the kept series
 * are written as series; the varied ones come back from `draws`.
 *
 * Every entry is a new buffer, so the caller may hand them over to another
 * thread without taking the run's own arrays with them.
 *
 * `series: false` leaves the series out -- their entry has no bytes, and
 * `size` says what they come to -- for a save that serve.py puts together
 * where an engine holds the sample, which takes them from the engine's own
 * archive of it (`fromSample`, see ../ui/app.js `frameSave`): a sample's
 * realisations are not brought here to be sent back.
 *
 * `drawn` is what the sample was drawn by besides the model, `{varied,
 * correlations}`: the model it is saved with remembers those of the last one
 * asked for, which may have been stopped.
 *
 * @param {object} result
 * @param {{stamp?: string, series?: boolean, drawn?: object|null}} [opts]
 * @returns {Array<{name: string, bytes: Uint8Array|null, size?: number}>}
 */
export function sampleEntries(result, { stamp = null, series: withSeries = true, drawn = null } = {}) {
	const n = result.iterations;
	const times = result.t.length;
	const each = n * times;
	const flat = result.flat ?? new Uint8Array(result.values.length);
	const kept = [];
	for (let k = 0; k < result.values.length; k++) if (!flat[k]) kept.push(k);
	const precision = result.precision === 'float32' ? 'float32' : 'double';
	const Held = precision === 'float32' ? Float32Array : Float64Array;
	let series = null;
	if (withSeries) {
		series = new Held(kept.length * each);
		kept.forEach((k, j) => series.set(result.values[k].subarray(0, each), j * each));
	}
	const draws = new Float64Array(result.samples.length * n);
	result.samples.forEach((s, k) => draws.set(s.subarray(0, n), k * n));
	const ran = result.ran ? Uint8Array.from(result.ran) : new Uint8Array(n).fill(1);
	const meta = {
		format: SAMPLE_FORMAT,
		kind: 'kompartment-sample',
		stamp,
		iterations: n,
		times,
		precision,
		kept: kept.length,
		outputs: result.outputs,
		flat: Array.from(flat),
		drawnFrom: Array.from(result.drawnFrom ?? new Array(flat.length).fill(-1)),
		plan: result.plan,
		stats: result.stats ?? {},
		...(drawn ? { drawn } : {}),
	};
	return [
		{ name: SAMPLE_META, bytes: new TextEncoder().encode(JSON.stringify(meta, plainOnly, 1)) },
		{ name: SAMPLE_T, bytes: bytesOf(Float64Array.from(result.t)) },
		series ? { name: sampleSeries(precision), bytes: bytesOf(series) }
			: { name: sampleSeries(precision), bytes: null, size: kept.length * each * Held.BYTES_PER_ELEMENT },
		{ name: SAMPLE_DRAWS, bytes: bytesOf(draws) },
		{ name: SAMPLE_RAN, bytes: ran },
	];
}

/** A typed array of the bytes, always a copy of its own: see `readSample`. */
function ownFloats(bytes, Kind = Float64Array) {
	const per = Kind.BYTES_PER_ELEMENT;
	const n = bytes ? Math.floor(bytes.byteLength / per) : 0;
	const out = new Kind(n);
	if (n) new Uint8Array(out.buffer).set(bytes.subarray(0, n * per));
	return out;
}

/**
 * The probabilistic run out of an archive, or null when it carries none.
 *
 * Everything read into arrays of its own, never views into the file: they go
 * to the worker handed over rather than copied (`sampleBuffers`), and handing
 * over a view would take the whole file's buffer with it.
 *
 * @param {Map<string, Uint8Array>} entries  from `unzip`
 * @returns {{meta: object, t: Float64Array, series: Float64Array|Float32Array|null,
 *   draws: Float64Array, ran: Uint8Array}|null}  `series` null for a sample an
 *   engine holds (`meta.onEngine`)
 */
export function readSample(entries) {
	if (!(entries instanceof Map) || !entries.has(SAMPLE_META)) return null;
	const meta = sampleMetaOf(entries);
	const { iterations: n, times, precision, kept } = meta;
	const plan = Array.isArray(meta.plan) ? meta.plan : [];
	const Held = precision === 'float32' ? Float32Array : Float64Array;
	const named = sampleSeries(precision);
	// An engine holding the sample sends it without its series.
	const onEngine = meta.onEngine === true;
	for (const name of [SAMPLE_T, ...(onEngine ? [] : [named]), SAMPLE_DRAWS, SAMPLE_RAN]) {
		if (!entries.has(name)) throw new Error(`the probabilistic run has no ${name.slice(SAMPLE_DIR.length)}`);
	}
	const t = ownFloats(entries.get(SAMPLE_T));
	const series = onEngine ? null : ownFloats(entries.get(named), Held);
	const draws = ownFloats(entries.get(SAMPLE_DRAWS));
	const ran = Uint8Array.from(entries.get(SAMPLE_RAN));
	const sizes = [
		[t.length, times, 'times'],
		...(series ? [[series.length, kept * n * times, 'numbers in its series']] : []),
		[draws.length, plan.length * n, 'draws'],
		[ran.length, n, 'realisations'],
	];
	for (const [got, want, what] of sizes) {
		if (got !== want) {
			throw new Error(`the probabilistic run has ${got.toLocaleString()} ${what} where it says `
				+ `${want.toLocaleString()}; the archive is damaged`);
		}
	}
	return { meta, t, series, draws, ran };
}

/**
 * A sample's meta, as `readSample` reads it: refused from a newer version, or
 * where it does not say what it holds; its counts whole numbers, its precision
 * and how many series it keeps said.
 */
function sampleMetaOf(entries) {
	const meta = JSON.parse(new TextDecoder().decode(entries.get(SAMPLE_META)));
	if (meta.format > SAMPLE_FORMAT) {
		throw new Error(`the probabilistic run was written by a newer version of this editor `
			+ `(format ${meta.format}; this one reads ${SAMPLE_FORMAT})`);
	}
	const n = Math.round(Number(meta.iterations));
	const times = Math.round(Number(meta.times));
	const outputs = Array.isArray(meta.outputs) ? meta.outputs : [];
	const flat = Array.isArray(meta.flat) ? meta.flat : [];
	if (!(n >= 1) || !(times >= 1) || flat.length !== outputs.length) {
		throw new Error('the probabilistic run does not say what it holds');
	}
	const precision = meta.precision === 'float32' ? 'float32' : 'double';
	return { ...meta, iterations: n, times, precision, kept: flat.filter((f) => !f).length };
}

/**
 * Whether opening a results file whose run an engine opens reads `name` here:
 * the model and all beside it, and of the run only what says what it is --
 * its meta, and its probabilistic run's -- never its numbers, which the engine
 * reads where the file lies.
 */
export function readHere(name) {
	return !name.startsWith(DIR) || name === META || name === SAMPLE_META;
}

/**
 * What a results file says of the run in it, read without the run
 * (`readHere`): what `readDataset` gives but the numbers, for a file whose run
 * an engine opens where it lies (`file`). A probabilistic run whose meta will
 * not read is `sampleProblem`, as one that will not read is there.
 *
 * @param {Map<string, Uint8Array>} entries  from `unzipFile`
 * @param {Blob} file
 * @returns {{meta: object, file: Blob, sample: {meta: object}|null, sampleProblem: string|null}|null}
 */
export function readDatasetAccount(entries, file) {
	if (!isDataset(entries)) return null;
	const meta = JSON.parse(new TextDecoder().decode(entries.get(META)));
	if (meta.format > FORMAT) {
		throw new Error(`These results were written by a newer version of this `
			+ `editor (format ${meta.format}; this one reads ${FORMAT}). The model `
			+ 'in the file opens either way.');
	}
	let sample = null;
	let sampleProblem = null;
	try {
		sample = entries.has(SAMPLE_META) ? { meta: sampleMetaOf(entries) } : null;
	} catch (e) {
		sampleProblem = e.message ?? String(e);
	}
	return { meta, file, sample, sampleProblem };
}

/** The buffers of a sample read by `readSample`, to hand over rather than copy. */
export function sampleBuffers(sample) {
	if (!sample) return [];
	return [sample.t, sample.series, sample.draws, sample.ran].filter(Boolean).map((a) => a.buffer);
}

/**
 * Every buffer a run read by `readDataset` holds -- its states, the steps
 * held at zero, its sample -- to hand over to a worker rather than copy.
 *
 * A browser copies a message whole before it crosses, and the states of an
 * assessment's run are a gigabyte (315,085 states at 428 times): a copy that
 * size is refused as out of memory, where a hand-over costs nothing. A view
 * into a larger buffer -- an entry of an archive read in place -- is given a
 * buffer of its own first, so that what crosses takes nothing else with it;
 * `data` is changed to hold the copy.
 *
 * @param {object} data  from `readDataset`
 * @returns {ArrayBuffer[]} each once
 */
export function datasetBuffers(data) {
	const out = new Set(sampleBuffers(data?.sample));
	for (const key of ['flat', 'held']) {
		const a = data?.[key];
		if (!a?.buffer) continue;
		if (a.byteOffset !== 0 || a.byteLength !== a.buffer.byteLength) data[key] = a.slice();
		out.add(data[key].buffer);
	}
	return [...out];
}

/**
 * A sample read from an archive, as the result a probabilistic run hands
 * back: the kept series as views into the one array they came in, and each
 * varied parameter put back from its draws, NaN where a realisation failed --
 * which is what the run did with them (`withInputs` in ../worker/sim-worker.js).
 * A kept series is null where an engine holds the sample.
 */
export function sampleResult(sample) {
	const { meta } = sample;
	const n = meta.iterations;
	const each = n * meta.times;
	const flat = Uint8Array.from(meta.flat);
	const drawnFrom = Int32Array.from(meta.drawnFrom ?? []);
	const plan = meta.plan ?? [];
	const samples = plan.map((_, k) => sample.draws.subarray(k * n, (k + 1) * n));
	const failed = sample.ran.includes(0);
	const values = [];
	let j = 0;
	for (let k = 0; k < meta.outputs.length; k++) {
		if (!flat[k]) {
			values.push(sample.series ? sample.series.subarray(j * each, (j + 1) * each) : null);
			j++;
			continue;
		}
		const from = samples[drawnFrom[k]];
		const drawn = from ? Float64Array.from(from) : new Float64Array(n).fill(NaN);
		if (failed) for (let i = 0; i < n; i++) if (!sample.ran[i]) drawn[i] = NaN;
		values.push(drawn);
	}
	return {
		t: sample.t,
		outputs: meta.outputs,
		values,
		plan,
		samples,
		inputs: [],
		ran: sample.ran,
		iterations: n,
		precision: meta.precision,
		stats: meta.stats ?? {},
		flat,
		drawnFrom,
		...(meta.drawn && typeof meta.drawn === 'object' ? { drawn: meta.drawn } : {}),
	};
}

/** What a sample in a file is, in a few words: `1,000 realisations of 12 series`. */
export function describeSampleMeta(meta) {
	if (!meta) return '';
	const n = meta.iterations ?? 0;
	const k = meta.kept ?? 0;
	return `${n.toLocaleString()} realisation${n === 1 ? '' : 's'} of ${k.toLocaleString()} `
		+ `series${failedText(meta.stats)}`;
}

/** What a browser says of an allocation it would not make, in any of its words for it. */
const NO_MEMORY = /allocation failed|out of memory|invalid (typed )?array length/i;

/**
 * Why runs of a sample failed, as a reader is told it: that the browser had
 * no more memory for them, where that is what any of them said -- which is
 * the machine, not the model, and fewer cores at once would have room -- and
 * otherwise what the first of them said. Empty where none said why.
 *
 * @param {string[]} [trouble]  `stats.trouble`: `realisation 3: …`, the first few
 * @returns {{memory: boolean, text: string}}
 */
export function whyFailed(trouble = []) {
	const said = (trouble ?? []).filter((t) => typeof t === 'string' && t);
	if (!said.length) return { memory: false, text: '' };
	if (said.some((t) => NO_MEMORY.test(t))) return { memory: true, text: 'the browser had no more memory to give them' };
	return { memory: false, text: said[0] };
}

/**
 * How many of a sample's runs failed and why, to follow a count of them:
 * `, 2 of them failed: the browser had no more memory to give them`, or
 * `, 1 of them failed (realisation 34: …)`. Empty where none failed.
 *
 * @param {{failed?: number, trouble?: string[]}|null} stats
 */
export function failedText(stats) {
	const n = stats?.failed ?? 0;
	if (!n) return '';
	const why = whyFailed(stats.trouble);
	return `, ${n.toLocaleString()} of them failed${why.memory ? `: ${why.text}` : why.text ? ` (${why.text})` : ''}`;
}
