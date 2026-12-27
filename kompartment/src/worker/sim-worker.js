/**
 * Simulation worker.
 *
 * A desktop application runs simulations on a pool of background threads. A
 * browser tab has one UI thread, so the equivalent move is to push the solve
 * into a Worker: the
 * page stays responsive and a long run can be cancelled.
 *
 * Protocol
 *   in   { type: 'run', id, project }
 *        { type: 'cancel' }
 *        { type: 'columns', id, indices }     the series of these outputs, please
 *   out  { type: 'loading', id, stage, detail }
 *        { type: 'progress', id, fraction }
 *        { type: 'done', id, payload }         every output described, no series
 *        { type: 'columns', id, indices, columns }
 *        { type: 'error', id, message, name, blockName, holds }   and which run is held here still
 *        { type: 'cancelled' }                 and, once what was going has ended,
 *        { type: 'settled', run, sample }      what is held here still
 *        { type: 'question-failed', question, id, key, message }
 *
 * The results stay here. A run keeps only its states, and every other series is
 * worked out from them when a chart or a table asks -- so what crosses to the
 * page on `done` is the list of outputs and nothing of their values, and the
 * values the page is showing come across on request, a handful at a time. The
 * alternative, a column for every output, was 800 MB on a landscape model
 * before the page had drawn a line. The list itself crosses a block at a time
 * (`postDone`): on the largest assessment it is 688,922 outputs.
 */

import { run, Results, donePayload, payloadOutput, outputBlocks } from '../sim/runner.js';
import { packPayload, outputPacker } from '../sim/byblock.js';
import { seriesOf, groupSums } from './runseries.js';
import { buildSystem } from '../sim/builder.js';
import { valuesAtStart } from '../sim/atstart.js';
import * as fdlibm from '../domain/fdlibm.js';
import { Project } from '../domain/project.js';
import { endpoints, stateCount } from '../domain/edit.js';
import { outputsFirst } from '../domain/outputs.js';
import { heldSums, sumsMissing } from '../domain/appinputs.js';
import {
	runProbabilistic, realisationOf, designFor, isSample, valueSet, quantiles, meanOf, medianSpread, timeMajor, sampleFrame,
	inputsOf,
} from '../sim/probabilistic.js';
import { openPart, runSplitRealisations } from '../sim/splitdesign.js';
import {
	percentilesFor, addSeries, overVolume, sampleStatistic, SPREAD_MOST, SPREAD_BATCH,
} from '../sim/spread.js';
import { runPool, workersFor, realisationBytes, engineWorkers } from './prob-pool.js';
import { ranked, overTime, regressionMeasures, firstOrderIndex } from '../domain/sensitivity.js';
import { categoriesOf, classify, includeMask, sortsBy, statisticOf } from '../domain/categories.js';
import {
	gsaTable, gsaMain, easi, deltaMoment, mutualInformation, rsa, normalScores, averageRanks,
} from '../domain/gsa.js';
import { streamFor, uniforms } from '../domain/sample.js';
import { curvesApart, opensOn, readingOf, unsureOf } from '../domain/sweep.js';
import { pawn, discrepancyShares, rankProbabilities } from '../domain/salib.js';
import {
	sortedColumn, describeSample, histogram, histogramTogether, cumulativePoints, probabilityOf,
} from '../domain/distribution.js';
import { calibrate, calibrationPrecision, variablesOf } from '../sim/calibrate.js';
import { checkRun } from '../sim/checkrun.js';
import { EVERY_SOLVER, solvedHere, verifyAll } from '../sim/verify.js';
import { flowAccount, heldAndCarried } from '../sim/flows.js';
import { chainProfile } from '../sim/profiles.js';
import { sceneFlows } from '../sim/sceneflows.js';
import { runSensitivity, elasticity } from '../sim/localsens.js';
import { checkJacobian, jacobianPattern } from '../sim/jaccheck.js';
import { isScipySolver, loadScipy, scipyReady } from '../ode/scipy.js';
import { SolverError } from '../ode/solvers/dormand-prince.js';
import {
	layoutSignature, stateSignature, datasetEntries, restoreResults, checkLayout, sampleEntries, sampleResult, readDataset,
	readSample,
} from '../io/dataset.js';
import { unzip } from '../io/zip.js';
import { solveSettingsKey } from '../domain/fingerprint.js';
import { engineFetch } from '../sim/engineserver.js';
import { inSeconds } from '../domain/runlog.js';
import { EngineResults } from './engine-results.js';
import { EngineSample, columnOf, rowOf } from './engine-sample.js';
import {
	planSplit, partModel, assembleParts, wholeSolveMs, buildPart, binJobs, partWorkerCap, codeChars,
	compiledChars, knownFrom, compareDue, behindSplit, timesAfter, readRecord, shortName,
	wholeLayers, partOutcome,
	MOST_PART_WORKERS, MOST_APART_WORKERS,
} from '../sim/split.js';

let cancelled = false;

/** The last run, kept to answer for its series. */
let last = null;

/**
 * Gives arrays' memory back to the tab at once: each one's buffer detached
 * (`transfer(0)`), which frees it then and there, where an array let go of is
 * freed only when a collection comes round. A tab holds about 15.5 GB of
 * such buffers across all its workers (Chrome's; a fourth worker found no room
 * past it), garbage not yet collected included, and a run of an assessment
 * solved in parts goes through several gigabytes of them. Only for arrays
 * nothing else reads: a browser without `transfer` leaves them to the
 * collector, as before.
 */
function giveBack(arrays) {
	for (const a of arrays ?? []) {
		const buffer = a?.buffer;
		if (buffer && typeof buffer.transfer === 'function' && !buffer.detached && buffer.byteLength > 0) buffer.transfer(0);
	}
}

/**
 * Lets go of the run before (`last`), which a run under way is about to
 * replace, and gives its states back (`giveBack`): before its merge, where it
 * is solved in parts -- until then this worker has nothing else to do, and
 * answers for the run before as the page asks -- and before its solve, where
 * it is solved whole, through which this worker could not answer anyway. Held
 * through the merge, the run before and this run's parts and rows were in
 * memory at once, and on an assessment run again in the same page the merge
 * found no room for its rows in three runs of six, and the model was solved
 * whole in nine times as long. Asked for after, the run before is answered
 * with nothing, as a run that has been replaced always was. A run an engine
 * holds keeps its states there.
 */
function letLastGo() {
	const held = last?.results;
	last = null;
	if (held && !held.onEngine && Array.isArray(held.y)) giveBack(held.y);
}

/**
 * A built system kept for the Jacobian views, keyed by the page's edit counter.
 *
 * Building one is seconds on a real assessment -- eight of them on
 * model F, which is 55,728 states -- and the two Jacobian messages
 * both want one for a model that has not changed. `rev` is the page's own
 * counter: it bumps on every edit and on nothing else, which is exactly when
 * the system stops being the model's.
 */
let lastJacobian = null;

function systemForJacobian(project, rev) {
	if (rev != null && lastJacobian?.rev === rev) return lastJacobian.system;
	// A run of the same model has already built one; there is no reason to
	// build a second.
	if (rev != null && last?.rev === rev && last.results?.system) {
		lastJacobian = { rev, system: last.results.system };
		return lastJacobian.system;
	}
	const system = buildSystem(project instanceof Project ? project : new Project(project));
	if (rev != null) lastJacobian = { rev, system };
	return system;
}

/**
 * The last probabilistic run, so its sample can be asked about later: `sample`
 * answers for its realisations, held here (`LocalSample`) or by an engine on
 * this machine (./engine-sample.js), and `result` is what is held here of it.
 */
let lastProb = null;

/**
 * The questions about the sample, answered one after another in the order they
 * came. A sample an engine holds answers over the network, and a question
 * waiting on it would otherwise let the next one past -- the histogram of a
 * time the reader has already moved off arriving after the one they moved to.
 */
let sampleTurn = Promise.resolve();

function inTurn(job) {
	const next = sampleTurn.then(job);
	sampleTurn = next.catch(() => {});
	return next;
}

/**
 * A question about the sample that could not be answered: `gone` (or `refused`,
 * for a reply that says so its own way) where the engine holding the sample has
 * let it go -- and it is let go of here too -- and otherwise a failure, after
 * which it can be asked again.
 */
function sampleFailed(type, msg, e, held, refused = { gone: true }) {
	if (e?.gone) {
		if (lastProb === held) lastProb = null;
		self.postMessage({ type, id: msg.id, key: msg.key ?? null, ...refused });
		return;
	}
	questionFailed(msg, e);
}

/**
 * A question that could not be answered -- about runs already made, which are
 * held all the same, or about the model: which question it was (`question`, its
 * message's type, and `key`, where it was asked under one), for the page to stop
 * whatever waits for the answer. Not an `error`, which is a run's: that one takes
 * the page out of the run it is in, and is dropped once another run has been
 * made, where whoever had asked waited on.
 */
function questionFailed(msg, e) {
	self.postMessage({ ...whatFailed(e), type: 'question-failed', question: msg.type, id: msg.id, key: msg.key ?? null });
}

/** What went wrong, as the page takes it (`showError` in ../ui/app.js). */
const whatFailed = (e) => ({
	name: e.name ?? 'Error', message: e.message ?? String(e), blockName: e.blockName ?? null, hint: e.hint ?? null, stack: e.stack ?? '',
});

/**
 * Tells the page that what it asked for under `id` failed: what went wrong,
 * the block it is about where the error names one, and what to try where it
 * says. And where in the program it was, which the page puts in its report when
 * the mistake is the program's own (../ui/faults.js). And which run is held here
 * still, if any (`holds`): the one before may have been let go (`letLastGo`).
 */
function postError(id, e, more = {}) {
	self.postMessage({ ...whatFailed(e), ...more, type: 'error', id, holds: last?.id ?? null });
}

/**
 * Tells the page a run is done, with its outputs a block at a time
 * (`packPayload` in ../sim/byblock.js), which the page reads back as it takes
 * the message (`unpackPayload`). On the largest assessment the list is 688,922
 * objects: cloned whole, 0.4 s here and then 0.7 s of rebuilding it on the
 * page's own thread, which can do nothing else meanwhile; a block at a time it
 * is a few megabytes, 0.2 s packed here and a tenth of a second read back
 * there. A run an engine holds hands on what the engine sent packed already.
 */
function postDone(message, results) {
	self.postMessage({ ...message, payload: packPayload(message.payload, results?.page?.byBlock ?? null) });
}

/**
 * Which output the answer of a design is for first: the line the chart shows,
 * where the runs kept it, or else what a chart of the model would open on. So a
 * window does not arrive on one output and move to another.
 */
function openedOn(result, { wantLabel, project }) {
	const shown = wantLabel == null ? -1 : result.outputs.findIndex((o) => o.label === wantLabel);
	return shown >= 0 ? shown : outputsFirst(result.outputs, endpoints(project))[0] ?? 0;
}

/** The last tornado, so its table can be read for another output. */
let lastTornado = null;

/** The last sensitivity design and its runs, likewise. */
let lastGsa = null;

/** And the last sweep. */
let lastSweep = null;

/**
 * The tornado read for one output: what each swung input did to it.
 *
 * Point 0 is everything at the model's values; point 2s+1 is input s at its
 * low, 2s+2 at its high. Sorted by the size of the swing, the way the chart
 * is drawn, with the inputs that moved nothing at the bottom rather than
 * dropped -- "this input does not reach this output" is an answer too. So a
 * row's place says nothing of its runs, and each names its own (`points`).
 */
function tornadoTable(result, index, stat, at) {
	const k = Math.min(result.values.length - 1, Math.max(0, Number(index) || 0));
	const values = result.values[k];
	const times = result.t.length;
	const central = statisticOf(values, times, 0, stat, at);
	const swung = result.stats.tornado?.swung ?? [];
	const rows = swung.map((plan, s2) => {
		const e = result.plan[plan];
		return {
			k: plan,
			name: e.name,
			where: Object.values(e.index ?? {}),
			low: statisticOf(values, times, 2 * s2 + 1, stat, at),
			high: statisticOf(values, times, 2 * s2 + 2, stat, at),
			lowInput: result.samples[plan][2 * s2 + 1],
			highInput: result.samples[plan][2 * s2 + 2],
			points: { low: 2 * s2 + 1, high: 2 * s2 + 2 },
		};
	});
	for (const r of rows) {
		r.swing = Number.isFinite(r.low) && Number.isFinite(r.high) ? Math.abs(r.high - r.low) : NaN;
	}
	rows.sort((a, b) => (Number.isNaN(b.swing) ? -1 : b.swing) - (Number.isNaN(a.swing) ? -1 : a.swing));
	return { index: k, stat, at, central, rows };
}

/**
 * A sweep read for some of its outputs: one number of each run, run 0 -- the
 * model at its own values -- first, and the curves of one output over time,
 * run after run, where they are asked for. Which value a run was at the page
 * knows: it laid the sweep out (../domain/sweep.js).
 *
 * @param {object} result
 * @param {{indices: number[], stat: string, at: number, curves?: boolean}} ask
 */
function sweepAnswer(result, { indices = [0], stat = 'max', at = 0, curves = false }) {
	const { values } = result;
	const asked = indices.filter((k) => k >= 0 && k < values.length);
	return {
		indices: asked, stat, at,
		y: asked.map((k) => sweepReadings(result, k, stat, at)),
		curves: curves && asked.length ? Float64Array.from(values[asked[0]]) : null,
	};
}

/** One output's number in each run of a sweep. */
const sweepReadings = ({ values, t, iterations }, k, stat, at) => (
	Float64Array.from({ length: iterations }, (_, i) => readingOf(values[k], t, i, stat, at)));

/** How many outputs are looked through for one that a sweep's inputs reach. */
const MOST_LOOKED_AT = 2000;

/**
 * The first answer of a sweep: for the output `openedOn` names, or, where the
 * inputs do not move that one, for one that they do -- and then `meant` is the
 * one it would have been, and how far that goes. A level line is an answer too,
 * but not the one that was hoped for by whoever moved an input to see what it
 * does.
 */
function firstSweepAnswer(result, msg) {
	const { outputs, values, t, stats } = result;
	const meant = openedOn(result, msg);
	const known = new Map();
	const apart = (k) => {
		if (!known.has(k)) known.set(k, curvesApart(values[k], t.length));
		return known.get(k);
	};
	const another = (moves) => {
		const first = outputsFirst(outputs, endpoints(msg.project)).find(moves);
		if (first !== undefined) return first;
		// From the end of the list, where what a model comes to stands, and
		// among its flows, which come after that, only where nothing else
		// moves: the first of the last block that does.
		const among = (one) => {
			const some = outputs.map((o, k) => ({ o, k })).filter(one).slice(-MOST_LOOKED_AT);
			const last = some.findLast(({ k }) => moves(k));
			return last && some.find(({ o, k }) => o.block === last.o.block && moves(k)).k;
		};
		return among(({ o }) => o.kind !== 'parameter' && o.kind !== 'transfer') ?? among(({ o }) => o.kind === 'transfer');
	};
	const shown = opensOn(meant, another, apart, unsureOf(stats.sweep.rtol));
	return {
		...sweepAnswer(result, { indices: [shown], stat: msg.stat, at: msg.at }),
		...(shown === meant ? {} : { meant: { index: meant, apart: apart(meant) } }),
	};
}

/**
 * The workers this one has started, so a Stop can reach them.
 *
 * A message cannot: a solve is one long synchronous call, so a `cancel` sits in
 * a worker's queue until the realisation it was meant to stop has finished
 * anyway. The page terminates this worker for exactly that reason, and the
 * same applies one level down -- except that a terminated coordinator leaves
 * its children running, holding a core each and a matrix each, with nothing
 * left that can talk to them. So they are held here and killed first.
 */
const pool = new Set();

/** Thrown into the slices when a Stop arrives, so the run stops waiting. */
const STOPPED = Symbol('stopped');

function closePool() {
	for (const member of pool) {
		try { member.worker.terminate(); } catch { /* already gone, which is the aim */ }
		// Terminating a worker does not settle the promise that was waiting on
		// it -- nothing arrives, ever -- so the run would sit on a
		// `Promise.all` that can no longer be answered.
		member.abort(STOPPED);
	}
	pool.clear();
}

/**
 * What the last build and the last realisation cost, for sizing the pool.
 *
 * Every worker rebuilds the model, so fanning out pays only when the solving
 * saved is worth more than the builds added. A previous run on this worker is
 * where those two numbers come from; with none, `workersFor` guesses, and the
 * guess is right for every model that builds in milliseconds.
 */
let lastCost = { buildMs: null, solveMs: null };

/**
 * Whether this browser lets a worker start a worker.
 *
 * Safari refused until 16.4 and some embeddings still do, so this is asked
 * once, by trying it: the answer is not something to infer from a version
 * string. A machine that says no runs the job the way it always did.
 */
let nesting = null;

function canNest() {
	if (nesting != null) return nesting;
	try {
		const probe = new Worker(new URL('./sim-worker.js', import.meta.url), { type: 'module' });
		probe.terminate();
		nesting = true;
	} catch {
		nesting = false;
	}
	return nesting;
}

/**
 * Which series of a run a sample keeps, from the blocks it was asked for
 * (`msg.blocks`): each of them. Null for every series, where none is named.
 * A name that is a sub-system's path is kept as sums instead (`heldSums`
 * in ../domain/appinputs.js).
 *
 * @returns {((name: string) => boolean)|null}
 */
function keepOf(blocks) {
	if (!Array.isArray(blocks) || !blocks.length) return null;
	const names = new Set(blocks);
	return (name) => names.has(name);
}

/**
 * How many workers this run should use, and why when it is fewer than asked.
 *
 * `msg.cores` is the reader's number from the dialog, `msg.workers` the
 * address's ceiling; with neither, the arithmetic in `workersFor` decides.
 * And the memory, which bounds them all: what each worker will hold of a
 * realisation (`each`, in bytes), from how many states the model has and
 * how many times it is reported at -- `msg.shape` where a design has built
 * the model already, else counted off the model (`modelShape`).
 */
function poolSize(msg) {
	const iterations = Math.max(1, Math.round(msg.iterations ?? 100));
	const asked = msg.cores ?? null;
	if (msg.workers === 1) return { workers: 1, asked, why: 'address', each: null };
	if (!canNest()) return { workers: 1, asked, why: 'nesting', each: null };
	const counted = {
		iterations,
		cores: (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || null,
		buildMs: lastCost.buildMs,
		solveMs: lastCost.solveMs,
		want: msg.workers ?? null,
		exact: asked,
	};
	const unbounded = workersFor(counted);
	// Worked out only where it can matter: a pool of one is the run here,
	// which holds no more than a run does.
	const each = unbounded > 1 ? realisationBytes(msg.shape ?? modelShape(msg.project) ?? {}) : null;
	const deviceMemory = (typeof navigator !== 'undefined' && Number(navigator.deviceMemory)) || null;
	const workers = workersFor({ ...counted, bytesEach: each, deviceMemory });
	const why = workers < unbounded ? 'memory'
		: asked == null ? 'auto'
			: workers < asked ? (workers >= iterations ? 'work' : 'cap') : null;
	return { workers, asked, why, each };
}

/**
 * How many states a model has and how many times it is reported at: what a
 * worker of a pool holds of a realisation follows from the two. Counted off
 * the model as written, with no build (`stateCount`); null for a model that
 * will not read, which its realisations will say for themselves.
 */
function modelShape(project) {
	if (!project) return null;
	try {
		return { states: stateCount(project), times: new Project(project).timeGrid().length };
	} catch {
		return null;
	}
}

/**
 * Starts one worker on one slice and resolves with what it produced.
 *
 * This file is its own child: the slice handler above is in the same module, so
 * there is one build of the model's code and no second file to keep in step.
 * A browser that will not nest workers throws here, and the caller falls back
 * to running the whole job on this thread.
 */
function startSlice(msg, keep, slice, on) {
	return new Promise((resolve, reject) => {
		let worker;
		try {
			worker = new Worker(new URL('./sim-worker.js', import.meta.url), { type: 'module' });
		} catch (e) {
			reject(e);
			return;
		}
		const member = { worker, abort: reject };
		pool.add(member);
		const done = (fn, arg) => {
			pool.delete(member);
			try { worker.terminate(); } catch { /* it has answered; this is tidying */ }
			fn(arg);
		};
		worker.onmessage = (ev) => {
			const m = ev.data;
			if (m.type === 'prob-slice-progress') { on.progress?.(m.done, m.of, m.part ?? 0); return; }
			if (m.type === 'prob-slice-done') { done(resolve, m.part); return; }
			if (m.type === 'prob-slice-error') {
				done(reject, Object.assign(new Error(m.message), { name: m.name }));
			}
		};
		worker.onerror = (e) => done(reject, new Error(e.message ?? 'a worker failed'));
		worker.postMessage({
			type: 'prob-slice',
			id: msg.id,
			project: msg.project,
			iterations: msg.iterations,
			seed: msg.seed,
			latin: msg.latin,
			blocks: keep ? [...keep] : null,
			varied: msg.varied ?? null,
			tornado: msg.tornado ?? null,
			gsa: msg.gsa ?? null,
			sweep: msg.sweep ?? null,
			from: slice.from,
			to: slice.to,
			// The reader's go-ahead for a sample past what every machine can
			// give a tab: each slice checks the size of the whole design.
			large: msg.large === true,
		});
	});
}

/**
 * What the solves of each model have taken here, whole and in parts, for
 * deciding whether the next one is worth splitting: a model's layout and
 * simulation settings, by short name, -> its record (see *MEASURED* in
 * ../sim/split.js). The page keeps these between visits and sends its own
 * with every run; this is what a caller that sends none is answered from.
 */
const splitMemory = new Map();

/**
 * How many cores a run may use for its parts: the page's share for it where
 * it says -- several scenarios running at once divide the machine between
 * them -- otherwise every core but one, which this worker keeps; and never
 * more than `MOST_PART_WORKERS`, past which part workers slow each other down
 * more than they share out (see ../sim/split.js) -- or than `most`, which is
 * `MOST_APART_WORKERS` for parts solved apart.
 */
function splitWorkers(msg, most = MOST_PART_WORKERS) {
	if (msg.workers === 1) return 1;
	const machine = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2;
	const n = Number.isInteger(msg.cores) && msg.cores >= 1 ? msg.cores : Math.max(1, machine - 1);
	return Math.min(most, msg.workers ? Math.min(n, msg.workers) : n);
}

/**
 * A worker for a run's parts, which takes its jobs one after another: a part
 * built and solved (`part-run`), or a realisation of a part it keeps built
 * (`part-solve`, see `runSplitDesign`).
 *
 * Held in `pool` like a slice's, so a Stop terminates it and the job it was
 * doing is answered with STOPPED rather than waited on for ever.
 */
function partWorker() {
	const worker = new Worker(new URL('./sim-worker.js', import.meta.url), { type: 'module' });
	const member = { worker, abort: () => {} };
	pool.add(member);
	let waiting = null;
	// Said by a part started before the whole model is built, as soon as its
	// job reaches it: the worker is running (see `partsAhead`).
	let running;
	const started = new Promise((resolve) => { running = resolve; });
	worker.onmessage = (ev) => {
		if (ev.data?.type === 'part-started') { running(); return; }
		waiting?.(ev.data);
	};
	worker.onerror = (e) => waiting?.({ type: 'part-error', name: 'Error', message: e.message ?? 'a worker failed' });
	return {
		job: (payload, onProgress, type = 'part-run') => new Promise((resolve, reject) => {
			member.abort = reject;
			waiting = (m) => {
				if (m.type === 'part-progress') { onProgress?.(m.fraction, m.at); return; }
				waiting = null;
				if (m.type === 'part-done') resolve(m);
				else reject(Object.assign(new Error(m.message ?? 'a part failed'), { name: m.name ?? 'Error' }));
			};
			worker.postMessage({ type, ...payload });
		}),
		started,
		// Something to hear without answering: a part's layers, sent after its
		// job (`partsAhead`).
		tell: (message) => worker.postMessage(message),
		// Its job given up: the promise waiting on it rejects with `reason`.
		abort: (reason) => member.abort(reason),
		close: () => {
			pool.delete(member);
			try { worker.terminate(); } catch { /* done with it either way */ }
		},
	};
}

/**
 * A part of a probabilistic run solved in parts, kept built between its
 * realisations in the worker that solves them (`part-solve`).
 */
let heldPart = null;

/**
 * The layers a part started before the whole model was built waits for once
 * built (`part-layers`, see `partsAhead`), held where they come before it
 * asks: a worker solves one part at a time, and is told them once.
 */
let layersHeld;
let layersWaiting = null;

function layersSent() {
	if (layersHeld !== undefined) {
		const layers = layersHeld;
		layersHeld = undefined;
		return Promise.resolve(layers);
	}
	return new Promise((resolve) => { layersWaiting = resolve; });
}

function layersCame(layers) {
	if (layersWaiting) {
		const resolve = layersWaiting;
		layersWaiting = null;
		resolve(layers);
	} else {
		layersHeld = layers;
	}
}

/** A part's run, to the worker splitting the run: its arrays moved, not copied. */
function postPart(outcome) {
	const { t, y, held } = outcome;
	self.postMessage({ type: 'part-done', ...outcome }, [t.buffer, y.buffer, ...(held ? [held.buffer] : [])]);
}

/**
 * Whether a run of this model is solved in its parts here, and how
 * (`planSplit`): by the model's own **Split into parts**, on as many cores as
 * this run may have (`splitWorkers`) and the page's memory allows
 * (`partWorkerCap`), weighed by what this model's solves have taken here
 * under these simulation settings -- the page's record where it sends its
 * own, which it keeps between visits, and this worker's otherwise (see
 * *MEASURED* in ../sim/split.js). With the model's text the parts would be
 * sent, where it is to be split; and the record, under its key, for what the
 * run then times. A run of the model and a realisation replayed are weighed
 * alike.
 *
 * @returns {{plan: object, record: object|null, timesKey: string, text: string|null}}
 */
function runSplitPlan(msg, whole, system, buildMs) {
	const timesKey = `${shortName(layoutSignature(system))}.${shortName(solveSettingsKey(msg.project.simulation))}`;
	const record = readRecord(msg.splitTimes ? msg.splitTimes[timesKey] : splitMemory.get(timesKey));
	const splitOptions = {
		mode: whole.simulation.split ?? 'auto',
		workers: splitWorkers(msg),
		// Parts solved apart may have more (see `planSplit`).
		apartWorkers: splitWorkers(msg, MOST_APART_WORKERS),
		nest: canNest(),
		scipy: isScipySolver(whole.simulation.solver),
		buildMs,
	};
	// How the model would be divided if it were, asked before anything
	// measured is weighed: which measurement applies depends on how many
	// cores a split would have. And how many workers the memory allows:
	// every worker holds the model's text and a build of the whole
	// model's size, and they share the page's memory. Worked out from
	// the text the workers would be sent, so only for a model that can
	// be split.
	const would = splitOptions.mode === 'off' ? null : planSplit(system, whole, { ...splitOptions, mode: 'on' });
	let text = null;
	let memoryCap = Infinity;
	let apartCap = Infinity;
	if (would?.use) {
		text = JSON.stringify(whole.toJSON());
		const cap = partWorkerCap({
			modelChars: text.length,
			codeChars: codeChars(system),
			compiledChars: compiledChars(system),
			deviceMemory: typeof navigator !== 'undefined' ? navigator.deviceMemory ?? null : null,
			most: MOST_APART_WORKERS,
		});
		if (cap.workers < would.bins.length) memoryCap = cap.workers;
		apartCap = cap.workers;
	}
	// The cores the shares are planned on: what the record's timings are
	// filed by, however many workers parts solved apart then have.
	const cores = would?.use ? Math.min(would.bins.length, memoryCap) : 0;
	const plan = planSplit(system, whole, { ...splitOptions, memoryCap, apartCap, known: knownFrom(record, cores) });
	if (!plan.use) text = null;
	// Not "measured", where the whole solve it is weighed against was
	// given up before its end and is remembered by less than it took.
	if (record?.projected && plan.why.includes('measured at')) {
		plan.why = plan.why.replace('measured at', 'put at')
			+ (plan.use ? ', by a whole solve given up part of the way' : '');
	}
	return {
		plan, record, timesKey, text,
	};
}

/**
 * What a split's workers are given: each part on its own, where the plan
 * solves the parts apart (`apart`, see `planSplit`), else each worker's bin,
 * its parts' materials together (`binJobs`); and which job owns each of the
 * whole model's states.
 */
function splitWork(plan) {
	return plan.apart ? { jobs: plan.jobs, owner: plan.owner } : binJobs(plan);
}

/**
 * How long the run's list of outputs is worked on at a time while its parts
 * solve (`listMeanwhile`) before this worker gives way: long enough that
 * giving way costs little, short enough that a part back meanwhile is sent
 * its next job without waiting.
 */
const LIST_SLICE_MS = 10;

/**
 * A run's outputs listed (`outputsOf`) and packed for the page
 * (`packPayload`) while its parts solve, for the run to take them ready once
 * the last part is back: on an assessment the two were nearly 0.6 s after
 * it, and this worker has nothing else to do meanwhile. A block at a time
 * (`outputBlocks`), giving way every `LIST_SLICE_MS`, so that a part back
 * meanwhile is sent its next job without waiting. Of the run only
 * its system is read (`payloadOutput`), so the lists are those made after.
 *
 * `done()`, once every part is back, finishes without giving way, and
 * resolves with `{outputs, byBlock}` -- the list, and the page's packing of
 * it, null where it cannot be packed and goes whole -- or null where it
 * failed, for the run to list them as it did; `stop()` gives it up, for a
 * split that failed.
 */
function listMeanwhile(project, system) {
	let stopped = false;
	let hurried = false;
	const early = new Results({ project, system, solution: { t: null, y: null, stats: null }, timing: null });
	const listing = (async () => {
		const outputs = [];
		const packer = outputPacker();
		let packs = true;
		let since = Date.now();
		for (const block of outputBlocks(system, project)) {
			for (const o of block) {
				outputs.push(o);
				if (packs) packs = packer.add(payloadOutput(early, o));
			}
			if (!hurried && Date.now() - since >= LIST_SLICE_MS) {
				await new Promise((resolve) => { setTimeout(resolve, 0); });
				if (stopped) return null;
				since = Date.now();
			}
		}
		return { outputs, byBlock: packs ? packer.packed() : null };
	})().catch(() => null);
	return {
		stop: () => { stopped = true; },
		done: () => {
			hurried = true;
			return listing;
		},
	};
}

/**
 * A split's jobs, solved by as many part workers as the plan has bins, each
 * taking the next job as soon as it is free, the largest first: one each, for
 * bins, and one after another, for parts solved apart. `send(job, last)` is
 * what a job's worker is sent -- `last` for the last job sent -- and `type`
 * the message (`part-run`, or `part-solve` for a realisation replayed). A
 * worker is closed as soon as no job is left for it, which gives its memory
 * back to the page while the others finish (see *MEMORY* in
 * ../sim/split.js).
 *
 * How far along, to `onReport(fraction, at)` at most every 80 ms: the jobs'
 * fractions, each weighed by its states where the jobs outnumber the workers,
 * and the slowest job's clock, the run being as far along as its last part;
 * that is never finite before every job has said where it is.
 *
 * `hooks`, where given, is handed what can be done with the workers while
 * they work (see `partsAhead`): `started`, a promise that every worker started
 * so far is running, as each says once its first job reaches it;
 * `tell(message)`, to each of them; `abandon(reason)`, which gives their jobs
 * up, rejecting with the reason, and closes them; `more()`, which starts the
 * workers held back; and `workers()`, how many have been started. Where it
 * says `holdBack`, that many workers -- never all -- are held back at first,
 * until `more()` starts each that a job is still left for.
 *
 * Resolves with every job's outcome, by job; rejects with the first job that
 * fails, or STOPPED.
 */
async function solveInTurn(work, workerCount, send, type, onReport, hooks = null) {
	const outcome = new Array(work.length);
	const progress = work.map(() => ({ fraction: 0, at: -Infinity }));
	const weight = work.map((job) => (work.length > workerCount ? job.states : 1));
	const total = weight.reduce((sum, w) => sum + w, 0) || 1;
	let lastPost = 0;
	const report = () => {
		const now = Date.now();
		if (now - lastPost < 80) return;
		lastPost = now;
		const fraction = progress.reduce((sum, p, j) => sum + weight[j] * p.fraction, 0) / total;
		onReport(fraction, Math.min(...progress.map((p) => p.at)));
	};
	const order = work.map((_, j) => j).sort((a, b) => work[b].states - work[a].states || a - b);
	let next = 0;
	const most = Math.min(workerCount, work.length);
	const workers = [];
	// Over once every worker started has no job left, or at the first job
	// that fails: `Promise.all` over the workers, which `more()` may add to.
	let busy = 0;
	let over;
	let failed;
	const finished = new Promise((resolve, reject) => { over = resolve; failed = reject; });
	let ended = false;
	const start = () => {
		const worker = partWorker();
		workers.push(worker);
		busy += 1;
		(async () => {
			try {
				while (next < order.length) {
					if (cancelled) throw STOPPED;
					const j = order[next++];
					outcome[j] = await worker.job(send(work[j], next === order.length),
						(fraction, at) => { progress[j] = { fraction, at: at ?? progress[j].at }; report(); }, type);
					progress[j] = { fraction: 1, at: Infinity };
					report();
				}
			} finally {
				worker.close();
			}
		})().then(() => {
			busy -= 1;
			if (busy === 0) over();
		}, failed);
	};
	const first = most === 0 ? 0 : Math.max(1, most - (hooks?.holdBack ?? 0));
	for (let w = 0; w < first; w += 1) start();
	if (busy === 0) over();
	if (hooks) {
		hooks.started = Promise.all(workers.map((w) => w.started));
		hooks.tell = (message) => { for (const w of workers) w.tell(message); };
		hooks.abandon = (reason) => {
			for (const w of workers) {
				w.abort(reason);
				w.close();
			}
		};
		hooks.more = () => {
			while (!ended && workers.length < most && next < order.length) start();
		};
		hooks.workers = () => workers.length;
	}
	try {
		await finished;
	} finally {
		ended = true;
		for (const w of workers) w.close();
	}
	return outcome;
}

/** A split's progress, as the page reads it: the clock only where every job has one at once. */
function postSplitProgress(id, plan, fraction, at) {
	// Solved apart, the parts start one after another, and the clock of the
	// slowest would hold the page's bar at the start until the last of them
	// had: the fraction of the work says how far along instead.
	self.postMessage({ type: 'progress', id, fraction, ...(Number.isFinite(at) && !plan.apart ? { at } : {}) });
}

/**
 * How the last run split here was divided, for the next run of the model to
 * start its parts on while it is built (`partsAhead`): the model it was, by
 * what is read of it without a build (`divisionKey`), and the jobs and workers
 * `solveInTurn` was given. Null where the last run was not split, or its split
 * failed.
 */
let lastDivision = null;

/** Sent in place of a part's layers where it is started before the whole model is built: they follow (`part-layers`). */
const LAYERS_LATER = 'later';

/** Why parts started ahead are let go: the run does not go on with them. */
const ABANDONED = Symbol('abandoned');

/**
 * The longest a run waits for the parts it starts ahead to be running before
 * it builds the whole model (`partsAhead`). They start in a fifth of a second
 * or so; one that has not by this is left to start once the build is over.
 */
const AHEAD_START_MS = 1000;

/**
 * How many of a run's part workers are not started ahead but once the whole
 * model is built (`partsAhead`): the coordinator's build takes their place, so
 * that no more models are built at once than when every part starts after it.
 * On an assessment run again, that saved about as much time as starting every
 * worker ahead.
 */
const AHEAD_HELD_BACK = 1;

/**
 * What a model's division into parts is taken to follow before the model is
 * built: its name, its materials and which of them are on, its solve settings,
 * its split setting, and the cores the page gives the run. Two models alike in
 * these may still divide otherwise -- an equation that now reads one material
 * in another's -- which the plan made from the build finds out
 * (`sameDivision`).
 */
function divisionKey(msg, whole) {
	const materials = (whole.index_lists ?? []).filter((l) => l.for_contaminants || l.for_nuclides)
		.map((l) => (l.indices ?? []).map((i) => (typeof i === 'string' ? i : `${i?.name}${i?.enabled === false ? ' off' : ''}`)));
	return JSON.stringify([whole.name ?? null, whole.nuclides ?? [], materials, solveSettingsKey(whole.simulation),
		whole.simulation?.split ?? 'auto', splitWorkers(msg, MOST_APART_WORKERS)]);
}

/** A run's division, as the next run of the model may start its parts on (`lastDivision`). */
function divisionOf(msg, whole, plan) {
	const { jobs } = splitWork(plan);
	return {
		key: divisionKey(msg, whole),
		work: jobs.map((job) => ({ materials: [...job.materials], states: job.states })),
		workers: plan.workers ?? plan.bins.length,
	};
}

/**
 * A model's materials, in the order a division the browser keeps numbers them
 * (`divisionToKeep`): its nuclides, then the indices of its lists of
 * materials, each name once. The same for every model of one `divisionKey`,
 * which holds them all.
 */
function materialNames(whole) {
	const names = new Set(whole.nuclides ?? []);
	for (const list of whole.index_lists ?? []) {
		if (!(list.for_contaminants || list.for_nuclides)) continue;
		for (const i of list.indices ?? []) names.add(typeof i === 'string' ? i : i?.name);
	}
	return [...names];
}

/**
 * A division as the browser keeps it, for the model's first run in another
 * worker to start its parts on (`keptDivision`): each job's materials by
 * their number in `materialNames`, each job's states, and the workers; no
 * name of the model's. Null for none, or where a material has no number.
 */
function divisionToKeep(whole, division) {
	if (!division) return null;
	const at = new Map(materialNames(whole).map((name, i) => [name, i]));
	const jobs = division.work.map((job) => job.materials.map((m) => at.get(m) ?? -1));
	if (jobs.some((job) => job.some((i) => i < 0))) return null;
	return { jobs, states: division.work.map((job) => job.states), workers: division.workers };
}

/**
 * The division this browser kept from the last split of the model that
 * worked (`divisionToKeep`), sent with the run by the short name of its
 * `divisionKey` (`msg.divisions`), for a model's first run in a worker -- a
 * page opened again, or a run after a Stop -- to start its parts on, as a run
 * again does (`partsAhead`). Null where it kept none, or what it kept cannot
 * be this model's: a job with no materials, a number past them, a material in
 * two jobs, or workers fewer than one or more than the jobs.
 */
function keptDivision(divisions, whole, key) {
	const kept = divisions?.[shortName(key)];
	if (!Array.isArray(kept?.jobs) || !kept.jobs.length || !Array.isArray(kept.states)
		|| kept.states.length !== kept.jobs.length) return null;
	const names = materialNames(whole);
	const taken = new Set();
	const work = [];
	for (let j = 0; j < kept.jobs.length; j++) {
		const job = kept.jobs[j];
		const states = kept.states[j];
		if (!Array.isArray(job) || !job.length || !Number.isInteger(states) || states < 0) return null;
		for (const i of job) {
			if (!Number.isInteger(i) || i < 0 || i >= names.length || taken.has(i)) return null;
			taken.add(i);
		}
		work.push({ materials: job.map((i) => names[i]), states });
	}
	const { workers } = kept;
	if (!Number.isInteger(workers) || workers < 1 || workers > work.length) return null;
	return { key, work, workers, kept: true };
}

/**
 * A run's parts at work before its whole model is built, on the division the
 * last run of the model here took (`lastDivision`). Whether to split a run,
 * and how, is read off the whole model's build (`runSplitPlan`), and on an
 * assessment that build is a second and a half in which the part workers did
 * not exist; now they build their parts meanwhile, all but one
 * (`AHEAD_HELD_BACK`), which starts once the build is over and the run goes
 * on with the others, and takes the next job left. Each job goes as `runSplit`
 * sends it -- the model's text and the job's materials -- but without the
 * far-field layers, which are the whole model's: a part waits for them once
 * built (`part-layers`), and they are sent as soon as they are laid out
 * (`sendLayers`). Where the plan made from the build starts the same jobs on
 * as many workers with the same text (`sameDivision`), and the layers are the
 * build's (`sameLayers`), the run goes on with these (`take`, in `runSplit`):
 * they are the parts it would have started, and solve the same states to the
 * bit. Where not, they are let go (`abandon`) and the run goes on as it would
 * have.
 *
 * A worker's own workers start only while it waits -- not during a build,
 * which is one long synchronous call -- so the run waits until these say they
 * are running (`running`) before it builds.
 *
 * Null where there is nothing to go on: no split of the model that worked,
 * here or kept by the browser, another model, a worker that cannot start
 * workers. The page keeps one worker for its runs, so a model run again in it
 * starts its parts so; and the browser keeps the division of each model's last
 * split that worked (`keptDivision`), so a model's first run in a worker -- in
 * a page opened again, or after a Stop, which replaces the worker -- starts
 * them so too, where the browser has split it before. A Stop that comes during
 * the build reaches these workers only when the page ends this one, which ends
 * them -- Chrome within two seconds.
 */
function partsAhead(msg, whole) {
	const last = lastDivision;
	lastDivision = null;
	if ((!last && !msg.divisions) || msg.workers === 1 || !canNest()) return null;
	const key = divisionKey(msg, whole);
	const division = last?.key === key ? last : keptDivision(msg.divisions, whole, key);
	if (!division) return null;
	const ahead = {
		work: division.work, workers: division.workers, kept: division.kept === true,
		text: JSON.stringify(whole.toJSON()), layers: LAYERS_LATER,
		report: null, taken: false, sentAll: false, hooks: { holdBack: AHEAD_HELD_BACK },
	};
	ahead.solving = solveInTurn(ahead.work, ahead.workers, (job, lastJob) => {
		const payload = { id: msg.id, text: ahead.text, materials: job.materials, layers: ahead.layers };
		// Every job has its copy now, once the text has been checked.
		if (lastJob) {
			ahead.sentAll = true;
			if (ahead.taken) ahead.text = null;
		}
		return payload;
	}, 'part-run', (fraction, at) => ahead.report?.(fraction, at), ahead.hooks);
	// How many workers started now: all but those held back.
	ahead.early = ahead.hooks.workers();
	// Awaited where the run goes on with them, let go where not: never left to
	// fail unheard.
	ahead.solving.catch(() => {});
	/** Waited on before the build: every worker running, one of them failed, or `AHEAD_START_MS` gone. */
	ahead.running = () => Promise.race([
		ahead.hooks.started, ahead.solving.catch(() => {}), new Promise((resolve) => { setTimeout(resolve, AHEAD_START_MS); }),
	]);
	/** The whole model's layers: to every part waiting for them, and with every job not yet sent. */
	ahead.sendLayers = (layers) => {
		ahead.layers = layers;
		ahead.hooks.tell({ type: 'part-layers', layers });
	};
	/** The run goes on with them, and with the workers held back: how far along to say, and their outcome. */
	ahead.take = (report) => {
		ahead.taken = true;
		ahead.report = report;
		if (ahead.sentAll) ahead.text = null;
		ahead.hooks.more();
		return ahead.solving;
	};
	ahead.abandon = () => ahead.hooks.abandon?.(ABANDONED);
	return ahead;
}

/**
 * Whether the plan made from the build starts the parts started ahead: the
 * same jobs, each with the same materials in the same order, on as many
 * workers, sent the same text.
 */
function sameDivision(ahead, plan, text) {
	if (!plan.use || text !== ahead.text) return false;
	const { jobs } = splitWork(plan);
	return jobs.length === ahead.work.length && (plan.workers ?? plan.bins.length) === ahead.workers
		&& jobs.every((job, j) => job.materials.length === ahead.work[j].materials.length
			&& job.materials.every((m, k) => m === ahead.work[j].materials[k]));
}

/**
 * Whether the layers the parts started ahead were sent are the ones the
 * build lays out: the same paths, combinations and numbers.
 */
function sameLayers(sent, layers) {
	return sent !== LAYERS_LATER && JSON.stringify(sent ?? null) === JSON.stringify(layers ?? null);
}

/**
 * A realisation replayed, solved in the model's parts at once as a run of the
 * model is (`runSplit`): each part is sent the model with its materials, as
 * there, and the realisation's inputs by name with the seed and its number
 * for its events, as a part of a sample solved in parts is (`part-solve`, see
 * `runSplitDesign`); solved on the output grid with the whole model's
 * far-field layers for those inputs (`wholeLayers`), and its states filed
 * into one run of the whole model. Throws where the parts do not add up, and
 * the caller solves it whole instead.
 *
 * @param {number} id  the run, for its progress
 * @param {object} real  the realisation set into the whole model's build (`realisationOf`)
 * @param {object} plan  `runSplitPlan`'s
 * @param {string} text  the model, as the parts are sent it
 * @returns {Promise<{solution: object, wallMs: number, jobs: object[]}>}
 */
async function runReplaySplit(id, real, plan, text) {
	const { project, system, design, index } = real;
	const { jobs: work, owner } = splitWork(plan);
	const payload = {
		inputs: {
			...inputsOf(system, design), i: index, seed: design.seed ?? 1,
			// A tornado's points draw no events (`applyPoint`).
			sample: isSample(design),
		},
		layers: wholeLayers(system, project),
	};
	const started = Date.now();
	// How far along, as `runSplit` says a run's; and its outputs listed while
	// its parts solve, as a run's are (`listMeanwhile`).
	const solving = solveInTurn(work, plan.workers ?? plan.bins.length, (job) => ({ ...payload, text, materials: job.materials }),
		'part-solve', (fraction, at) => postSplitProgress(id, plan, fraction, at));
	const listing = listMeanwhile(project, system);
	let outcome;
	try {
		outcome = await solving;
	} catch (e) {
		listing.stop();
		throw e;
	}
	const wallMs = Date.now() - started;
	letLastGo();
	const { t, rows, stats } = assembleParts({ keys: plan.keys, owner }, outcome);
	// The parts' own states, filed into the run now, given back (`giveBack`).
	giveBack(outcome.flatMap((o) => [o.y, o.held]));
	const listed = await listing.done();
	return {
		solution: { t, y: rows, stats },
		wallMs,
		jobs: work.map((job, b) => ({
			materials: job.materials, states: job.states,
			nsteps: outcome[b].stats?.nsteps ?? null,
			buildMs: outcome[b].timing?.buildMs ?? null,
			solveMs: outcome[b].timing?.solveMs ?? null,
		})),
		listed,
	};
}

/**
 * The whole model, solved in its parts at once, as one run.
 *
 * Each job is the model with only its materials switched on (`partModel`):
 * each worker's bin, built once however many of the model's independent parts
 * it holds, or, where the plan solves the parts apart, each part, the workers
 * taking them one after another (`splitWork`, `solveInTurn`). What comes back
 * is the job's states on the output grid, named, and they are filed into the
 * whole model's vector by name -- the states each job *owns*, since a state
 * that is not per material is in every build and is taken from one. The
 * result is a `Results` of the whole model's own system, so every series is
 * worked out from it exactly as from a run that was not split.
 *
 * Throws if anything does not add up -- a part that failed, parts reported on
 * different times, a state no part owned -- and the caller solves the whole
 * model instead.
 *
 * `args.ahead` is the parts started before the whole model was built, on the
 * division this plan has made again (`partsAhead`): the run goes on with them
 * where the layers they were sent are those it lays out, and says so
 * (`ahead`); else they are let go and its parts started here.
 */
async function runSplit(args) {
	const { id, whole, system, plan } = args;
	// Taken out of `args`: this split's own from here, to go on with or let go.
	let { ahead } = args;
	args.ahead = null;
	// The model once, as text, for every job: a worker parses its own copy and
	// switches the other materials off in it. Copying the model per job here
	// instead was a second of a large assessment's run spent before the last
	// worker had anything to do. Taken out of `args`, so that dropping it
	// below lets it go.
	let modelText = args.text ?? JSON.stringify(whole.toJSON());
	args.text = null;
	const n = system.layout.nstate;
	const { jobs: work, owner } = splitWork(plan);
	// The pace the split keeps: how long it has been going each time its
	// slowest part is somewhere new. A whole solve of the model can be
	// watched against it (see `behindSplit` in ../sim/split.js).
	const pace = [];
	const started = Date.now();
	const report = (fraction, at) => {
		const now = Date.now();
		if (Number.isFinite(at)) pace.push([now - started, at]);
		postSplitProgress(id, plan, fraction, at);
	};
	let outcome;
	// The run's outputs, listed for the page while its parts solve (`listMeanwhile`).
	let listing = null;
	try {
		// The far-field paths' layers as the whole model lays them out, for every
		// part to hold: a part alone would size them by its own nuclides.
		const layers = wholeLayers(system, whole);
		// The parts started ahead were sent those laid out before the plan,
		// which are these: let go where they are not.
		if (ahead && !sameLayers(ahead.layers, layers)) {
			ahead.abandon();
			ahead = null;
		}
		let solving;
		if (ahead) {
			modelText = null;
			solving = ahead.take(report);
		} else {
			solving = solveInTurn(work, plan.workers ?? plan.bins.length, (job, last) => {
				const payload = { id, text: modelText, materials: job.materials, layers };
				// Every job has its copy now; the coordinator's is not needed again.
				if (last) modelText = null;
				return payload;
			}, 'part-run', report);
		}
		listing = listMeanwhile(whole, system);
		outcome = await solving;
	} catch (e) {
		// Never left at work for a split that has stopped.
		ahead?.abandon();
		listing?.stop();
		throw e;
	}
	const wallMs = Date.now() - started;
	pace.push([wallMs, Number(whole.simulation.end_time)]);
	// The run before, which this one replaces, let go before the merge needs
	// the room (`letLastGo`).
	letLastGo();
	const { t, rows, stats } = assembleParts({ keys: plan.keys, owner }, outcome);
	// The parts' own states, filed into the run now, given back (`giveBack`).
	giveBack(outcome.flatMap((o) => [o.y, o.held]));
	const listed = await listing.done();
	const jobs = work.map((job, b) => ({
		materials: job.materials, states: job.states,
		nsteps: outcome[b].stats?.nsteps ?? null,
		buildMs: outcome[b].timing?.buildMs ?? null,
		solveMs: outcome[b].timing?.solveMs ?? null,
	}));
	return {
		solution: { t, y: rows, stats },
		wallMs,
		jobs,
		// What one core would have taken for the whole model, worked out from
		// the bins (`wholeSolveMs`): an estimate, for sizing a pool of
		// realisations where no whole solve has been timed. Not what the
		// next run is decided by: see *MEASURED* in ../sim/split.js. None
		// from parts solved apart, which take fewer steps than the whole:
		// they are solved so only once a whole solve has been timed.
		wholeMs: plan.apart ? null : wholeSolveMs(jobs, n),
		pace,
		// Where its parts were those started ahead, how many workers started
		// them so, and how many solved them in all; and whether on the division
		// the browser kept rather than this worker's last run's.
		ahead: ahead ? { started: ahead.early, workers: ahead.hooks.workers(), ...(ahead.kept ? { kept: true } : {}) } : null,
		// Its outputs listed while the parts solved, and their packing for the
		// page (`listMeanwhile`); null for the run to list them.
		listed,
	};
}

// Async only because of the one thing that is: a SciPy run needs a Python
// runtime downloaded before it can start. `run()` and every solver stay
// synchronous -- solve_ivp is an ordinary blocking call once the interpreter is
// up -- so the wait happens here, outside the solve, and nothing else in the
// simulation stack had to learn about promises.
//
// The whole body is inside one try/catch for the same reason: in an async
// handler a rejection that escapes is not caught by the caller, so it would
// leave the page running with no error and no results.

/**
 * The varied parameters, put back beside the series the run kept.
 *
 * A parameter is one number per realisation -- the value the design set -- so
 * the run does not keep it as a curve (see `inputs` in ../sim/probabilistic.js).
 * It is added here as a series whose values are that column of draws:
 * `iterations` long rather than `iterations * times`, marked in `flat`, and
 * read at a single time by everything here that reads a series (`strideOf`).
 * A realisation that did not integrate is NaN in it, as it is in every kept
 * series, so the two are statistics over the same runs.
 *
 * After the kept series, so that their indices do not move: *What drove it*
 * and everything else that numbers them keeps its numbers.
 */
function withInputs(result) {
	const flat = new Array(result.outputs.length).fill(0);
	// Which column of the draws each series is, or -1 for a kept one: how the
	// Distribution summary finds the distribution a parameter was drawn from.
	const drawnFrom = new Array(result.outputs.length).fill(-1);
	const failed = result.ran && result.ran.includes(0);
	for (const { output, k } of result.inputs ?? []) {
		const drawn = failed ? Float64Array.from(result.samples[k]) : result.samples[k];
		if (failed) for (let i = 0; i < drawn.length; i++) if (!result.ran[i]) drawn[i] = NaN;
		result.outputs.push(output);
		result.values.push(drawn);
		flat.push(1);
		drawnFrom.push(k);
	}
	result.flat = Uint8Array.from(flat);
	result.drawnFrom = Int32Array.from(drawnFrom);
	return result;
}

/**
 * How far apart one realisation's values are in series `k`: a time's worth,
 * or one for a varied parameter, which has a single value per realisation.
 */
function strideOf(result, k) {
	return result.flat?.[k] ? 1 : result.t.length;
}

/** Which time to read series `k` at: the one asked, or its only one. */
function timeIn(result, k, at) {
	return result.flat?.[k] ? 0 : at;
}

/** One number per statistic, as a curve over `times`. */
function spread(v, times) {
	return v.length === times ? v : new Float64Array(times).fill(v[0]);
}

/**
 * A varied parameter's draws as a result file's matrix -- `timeMajor`'s shape,
 * a row per time with the realisations fastest, float32 -- which is the same
 * row at every time.
 */
function acrossTimes(values, times, iterations) {
	const row = Float32Array.from(values.subarray(0, iterations));
	const out = new Float32Array(times * iterations);
	for (let j = 0; j < times; j++) out.set(row, j * iterations);
	return out;
}

/**
 * The bands, the mean and the two spreads for every kept series, over the
 * realisations in `mask` -- all of them when it is null.
 *
 * Both lines the chart offers carry their own pair of intervals, because
 * neither's can be made out of the other's: `sd` is about the mean and
 * `med` about the median, and the chart draws whichever the reader's line is.
 *
 * A varied parameter's are one number each, marked `flat`, and are spread
 * across the times on the page when a series is drawn: a band per time for
 * it would be the same number at every time, for each of what can be a
 * thousand inputs.
 */
function bandsOf(result, percentiles, mask) {
	return result.values.map((v, k) => {
		const times = strideOf(result, k);
		const qs = quantiles(v, times, result.iterations, percentiles, mask);
		const mean = meanOf(v, times, result.iterations, mask);
		const band = {
			q: qs.map((b) => b.y),
			mean,
			sd: sdOf(v, times, result.iterations, mean, mask),
			// The same two intervals for the median, which cannot be made out of
			// the mean's: see `medianSpread`. The counts are not sent twice --
			// `sd.n` is the same set of realisations.
			med: medianSpread(v, times, result.iterations, 1.959964, mask),
		};
		if (result.flat?.[k]) band.flat = true;
		return band;
	});
}

/**
 * The spread of the realisations about their mean, at each time.
 *
 * Sent with the band because the two intervals a reader may want around a mean
 * are made of it: one standard deviation, which is where the realisations are,
 * and the standard error `sd/√n`, which is how well the mean itself is known.
 * They answer different questions and are easy to confuse, so the chart names
 * whichever it is drawing.
 *
 * The sample standard deviation, over the realisations the mask keeps and the
 * ones that are finite -- the same set `meanOf` averaged, or the two would not
 * belong to each other.
 */
function sdOf(values, times, iterations, mean, mask) {
	const out = new Float64Array(times);
	const n = new Int32Array(times);
	for (let i = 0; i < iterations; i++) {
		if (mask && !mask[i]) continue;
		const base = i * times;
		for (let j = 0; j < times; j++) {
			const v = values[base + j];
			if (!Number.isFinite(v)) continue;
			const d = v - mean[j];
			out[j] += d * d;
			n[j] += 1;
		}
	}
	for (let j = 0; j < times; j++) {
		out[j] = n[j] > 1 ? Math.sqrt(out[j] / (n[j] - 1)) : NaN;
	}
	// The count goes with it: the page turns a deviation into an error with
	// `sd/√n`, and n is not the same at every time when realisations failed.
	return { sd: out, n };
}

/** What a regression may be fitted to. Anything else is read as `none`. */
const TRANSLATIONS = new Set(['none', 'rank', 'log']);

/**
 * The output time where this series is largest on average.
 *
 * "At the peak" is the time a reader means and the one they cannot pick out of
 * a list of four hundred -- and it is not the same as the peak of any single
 * realisation, which is why it is the mean over them rather than the maximum
 * of anything. Realisations the categories have screened out are left out, as
 * they are everywhere else; a time where every realisation failed has no mean
 * and cannot be the answer.
 *
 * @param {Float64Array} values  `iterations * times`, realisation-major
 * @returns {number} an index into the output grid
 */
function peakTime(values, times, iterations, mask) {
	let best = 0;
	let most = -Infinity;
	for (let j = 0; j < times; j++) {
		let sum = 0;
		let n = 0;
		for (let i = 0; i < iterations; i++) {
			if (mask && !mask[i]) continue;
			const v = values[i * times + j];
			if (!Number.isFinite(v)) continue;
			sum += v;
			n++;
		}
		if (!n) continue;
		const mean = sum / n;
		if (mean > most) { most = mean; best = j; }
	}
	return best;
}

/**
 * Each realisation's own peak: the largest value it reaches, and the output
 * time at which it first reaches it.
 *
 * Not the same question as `peakTime`, which finds one time for all of them.
 * A dose that peaks at a thousand years in one realisation and at fifty
 * thousand in the next is compared here by how high each gets, which is what
 * a reader asking "what drives the peak dose" usually means. A realisation the
 * categories screen out, or with no finite value, has no peak: NaN, and -1 for
 * its time.
 *
 * @param {Float64Array} values  `iterations * times`, realisation-major
 * @returns {{max: Float64Array, when: Int32Array}}
 */
function ownPeaks(values, times, iterations, mask) {
	const max = new Float64Array(iterations).fill(NaN);
	const when = new Int32Array(iterations).fill(-1);
	for (let i = 0; i < iterations; i++) {
		if (mask && !mask[i]) continue;
		let best = -Infinity;
		let at = -1;
		for (let j = 0; j < times; j++) {
			const v = values[i * times + j];
			if (v > best) { best = v; at = j; }	// NaN compares false and is passed over
		}
		if (at >= 0) { max[i] = best; when[i] = at; }
	}
	return { max, when };
}

/**
 * Which sample columns an analysis is over: the ones asked for, in order and
 * once each, or every column when nothing usable was asked for.
 */
function chosenInputs(asked, count) {
	if (!Array.isArray(asked)) return Array.from({ length: count }, (_, c) => c);
	const seen = new Set();
	for (const c of asked) if (Number.isInteger(c) && c >= 0 && c < count) seen.add(c);
	return [...seen].sort((p, q) => p - q);
}

/** When the realisations peak: the median time and the 5th to 95th percentile. */
function peakTimes(t, when) {
	const at = [];
	for (const j of when) if (j >= 0) at.push(t[j]);
	if (!at.length) return null;
	at.sort((a, b) => a - b);
	const q = (p) => at[Math.min(at.length - 1, Math.max(0, Math.round(p * (at.length - 1))))];
	return { median: q(0.5), low: q(0.05), high: q(0.95), n: at.length };
}

/** How many realisations a mask keeps. */
function kept(mask, iterations) {
	if (!mask) return iterations;
	let n = 0;
	for (let i = 0; i < mask.length; i++) if (mask[i]) n++;
	return n;
}

/**
 * A sample held here, asked what an engine's is asked (./engine-sample.js), so
 * that every question below is written once for both. A series is the array
 * the run filled, never a copy; a column or a realisation is a new array.
 */
class LocalSample {
	constructor(result) { this.result = result; }

	get onEngine() { return false; }

	async series(ks) { return ks.map((k) => this.result.values[k]); }

	async columns(ks, at) {
		const r = this.result;
		return ks.map((k) => columnOf(r.values[k], strideOf(r, k), r.iterations, timeIn(r, k, at)));
	}

	async realisation(ks, i) {
		const r = this.result;
		return ks.map((k) => rowOf(r.values[k], strideOf(r, k), i));
	}

	async bands(percentiles, mask) {
		const { result } = this;
		return bandsOf(result, percentiles, mask);
	}

	// Copied out of the arrays the sample is held in, so they can be handed
	// over and the sample stays here to be asked about.
	async entries({ stamp = null, drawn = null } = {}) { return sampleEntries(this.result, { stamp, drawn }); }

	forget() {}
}

/**
 * The realisations sorted into categories (`classify`), the series the
 * categories read asked of the sample first -- a few, where an engine holds it.
 */
async function sortInto(categories, sample) {
	const r = sample.result;
	const ks = [...new Set(categories.map((c) => r.outputs.findIndex((o) => o.label === c.output)))]
		.filter((k) => k >= 0);
	const got = await sample.series(ks);
	const values = new Array(r.outputs.length).fill(null);
	ks.forEach((k, j) => { values[k] = got[j]; });
	return classify(categories, { ...r, values });
}

/** What one batch of whole series may come to, asked of an engine at once. */
const SERIES_BATCH = 64 * 1048576;

/** The series `ks`, in order, in batches of about `SERIES_BATCH` as doubles. */
function batchesOf(result, ks) {
	const out = [];
	let batch = [];
	let bytes = 0;
	for (const k of ks) {
		const size = result.iterations * strideOf(result, k) * 8;
		if (batch.length && bytes + size > SERIES_BATCH) {
			out.push(batch);
			batch = [];
			bytes = 0;
		}
		batch.push(k);
		bytes += size;
	}
	if (batch.length) out.push(batch);
	return out;
}

/**
 * A sample, as the one this worker answers questions about, and what the page
 * is told of it: the bands, not the matrix.
 *
 * The categories the model carries are applied at once, so a run lands already
 * sorted; the mask they make is what every later question -- bands,
 * sensitivity, summary -- is asked over. The same for a sample just run, one
 * an engine holds and one read back out of a file, which is what makes them the
 * same thing on the page. `keep` false describes it without holding it: a run
 * beside wants the bands and nothing else. The sample held before, where an
 * engine holds it, is let go of there.
 */
async function holdSample(id, sample, project, { keep = true } = {}) {
	const { result } = sample;
	const percentiles = percentilesFor(project?.simulation?.percentiles);
	const categories = categoriesOf(project);
	const sorted = categories.length ? await sortInto(categories, sample) : null;
	const mask = sorted ? includeMask(categories, sorted.member) : null;
	const bands = await sample.bands(percentiles, mask);
	if (keep) {
		if (lastProb && lastProb.sample !== sample) lastProb.sample.forget();
		lastProb = { id, result, sample, percentiles, categories, member: sorted?.member ?? null, mask };
	}
	return {
		t: result.t,
		quantiles: percentiles,
		outputs: describeOutputs(result),
		bands,
		iterations: result.iterations,
		// What the realisations are held in, for what saving them would cost.
		precision: result.precision ?? 'double',
		inputs: result.samples?.length ?? 0,
		stats: result.stats,
		// What it was drawn by, of one that a file brought with that in it.
		...(result.drawn ? { drawn: result.drawn } : {}),
		plan: result.plan.map((e) => ({
			name: e.name, index: e.index, kind: e.spec?.kind,
		})),
		screen: sorted ? {
			counts: sorted.counts, missing: sorted.missing, of: categories.map(sortsBy),
			kept: kept(mask, result.iterations),
		} : null,
	};
}

/**
 * Whether a run of many realisations that the memory holds to a few workers
 * is solved faster a realisation at a time, each in its model's independent
 * parts at once (see ../sim/splitdesign.js) -- and if so how.
 *
 * Only where the memory is what holds the pool back: with room for a worker
 * on every core, realisations side by side use them all with nothing to pay,
 * and a split pays for its parts' builds and its waits. Where it is, the
 * model is large, its few workers slow each other down by more than their
 * count suggests, and splitting is weighed as a run of the model is
 * (`planSplit`, from what this model's runs have taken here), and taken if it
 * puts more cores to work than the pool would. The model is built here to
 * plan it: seconds of a run of minutes, and what the parts are solved against.
 *
 * @param {object} msg  the run, as `runDesign` has it
 * @param {{workers: number, why: string|null}} pool  `poolSize`
 * @param {{project: Project, system: object, buildMs: number}|null} built
 *   the model, where the design has built it already
 * @returns {{built: object|null, split: {plan: object, text: string}|null}}
 *   the model, where it is built by now, and the split, where it is to be
 */
function splitDesignFor(msg, pool, built = null) {
	const no = { built, split: null };
	if (pool.why !== 'memory' || !canNest()) return no;
	const mode = msg.project?.simulation?.split ?? 'auto';
	if (mode === 'off' || isScipySolver(msg.project?.simulation?.solver)) return no;
	if (!built) {
		const started = Date.now();
		const p = new Project(msg.project);
		built = { project: p, system: buildSystem(p), buildMs: 0 };
		built.buildMs = Date.now() - started;
	}
	const { project, system, buildMs } = built;
	const none = { built, split: null };
	const options = {
		mode, workers: splitWorkers(msg), nest: true, scipy: false, buildMs,
	};
	const would = planSplit(system, project, { ...options, mode: 'on' });
	if (!would.use || would.bins.length <= pool.workers) return none;
	// As many part workers as the memory has room for, as a run of the
	// model has (`partWorkerCap`).
	const text = JSON.stringify(project.toJSON());
	const cap = partWorkerCap({
		modelChars: text.length,
		codeChars: codeChars(system),
		compiledChars: compiledChars(system),
		deviceMemory: typeof navigator !== 'undefined' ? navigator.deviceMemory ?? null : null,
	});
	const memoryCap = cap.workers < would.bins.length ? cap.workers : Infinity;
	const cores = Math.min(would.bins.length, memoryCap);
	const timesKey = `${shortName(layoutSignature(system))}.${shortName(solveSettingsKey(project.simulation))}`;
	const record = readRecord(msg.splitTimes ? msg.splitTimes[timesKey] : splitMemory.get(timesKey));
	// Its bins kept, whatever has been timed: a worker keeps its bin built for
	// every realisation it solves.
	const plan = planSplit(system, project, { ...options, memoryCap, known: knownFrom(record, cores), apart: false });
	if (!plan.use || plan.bins.length <= pool.workers) return none;
	return { built, split: { plan, text } };
}

/**
 * A design solved a realisation at a time, each in the model's parts at once
 * (`runSplitRealisations` in ../sim/splitdesign.js): a worker for each bin of
 * the plan, which builds its part with its first realisation and keeps it for
 * the rest. The workers are in `pool`, so a Stop ends them, and are closed
 * when the run is over, however it ends.
 *
 * @returns {Promise<object|null>} as `runProbabilistic`; null where stopped
 */
async function runSplitDesign(msg, { project, system }, split, onProgress) {
	const { plan } = split;
	// The model's text, for each worker's first realisation; let go of once
	// every worker has it.
	let text = split.text;
	split.text = null;
	const frame = sampleFrame(project, {
		iterations: msg.iterations,
		seed: msg.seed,
		latin: msg.latin !== false,
		large: msg.large === true,
		varied: msg.varied ?? null,
		tornado: msg.tornado ?? null,
		gsa: msg.gsa ?? null,
		sweep: msg.sweep ?? null,
		keep: msg.keep,
		sums: msg.sums,
		system,
	});
	const { jobs, owner } = binJobs(plan);
	const workers = jobs.map(() => partWorker());
	const opened = jobs.map(() => false);
	try {
		const parts = jobs.map((job, b) => ({
			solve: (payload, onPart) => {
				const sent = opened[b] ? payload : { ...payload, text, materials: job.materials };
				opened[b] = true;
				if (opened.every(Boolean)) text = null;
				return workers[b].job(sent, onPart, 'part-solve');
			},
		}));
		const result = await runSplitRealisations(frame, {
			keys: plan.keys,
			owner,
			parts,
			// The far-field paths' layers as the whole model lays them out
			// for this realisation's draws: see `wholeLayers`.
			layersOf: () => wholeLayers(system, project),
			stopped: () => cancelled,
			onProgress,
		});
		if (result) result.stats = { ...result.stats, workers: jobs.length, parts: jobs.length };
		return result;
	} finally {
		for (const w of workers) w.close();
	}
}

/**
 * Runs a design -- a sample, a tornado, a sweep -- over the pool, or here.
 *
 * The one launch for all, so a tornado gets the same cores, the same progress
 * reports and the same Stop as a probabilistic run: it is the same shape of
 * job, a set of independent integrations of one built model.
 */
async function runDesign(msg) {
	const { id, project } = msg;
	const keep = Array.isArray(msg.blocks) && msg.blocks.length ? new Set(msg.blocks) : null;
	const keeps = keepOf(msg.blocks);
	let lastPost = 0;
	// How many are in, and how far along the ones being solved are between
	// them (`part`, in realisations): the bar moves while a realisation of
	// minutes solves, and the count is what the time left is reckoned from.
	const onProgress = (done, total, part = 0) => {
		const now = Date.now();
		if (now - lastPost > 80 || done === total) {
			lastPost = now;
			self.postMessage({
				type: 'progress', id, fraction: Math.min(1, (done + part) / total), at: null,
				realisation: done, of: total,
			});
		}
	};
	// A tornado's size is decided by the plan, not by a count the page
	// could know, so the pool is sized for it once the plan is known: one
	// build here tells us how many points there are. A sensitivity design
	// likewise, and its design is kept: the analysis reads it, and it is the
	// one every slice draws for itself from the same seed.
	let iterations = msg.iterations;
	let gsaDesign = null;
	// How large the model is, for what each worker of a pool will hold: as
	// the page says, from the run it has, or from the build a design needs.
	let shape = msg.shape?.states > 0 && msg.shape?.times > 0 ? msg.shape : null;
	let built = null;
	if (msg.tornado || msg.gsa || msg.sweep) {
		const started = Date.now();
		const p = new Project(project);
		const system = buildSystem(p);
		built = { project: p, system, buildMs: Date.now() - started };
		const d = designFor(p, system, {
			tornado: msg.tornado ?? null, gsa: msg.gsa ?? null, sweep: msg.sweep ?? null,
			varied: msg.varied ?? null, seed: msg.seed,
		});
		iterations = d.iterations;
		gsaDesign = d.gsaDesign ?? null;
		shape ??= { states: system.layout.nstate, times: p.timeGrid().length };
	}
	const shaped = { ...msg, iterations, shape, keep: keeps, sums: heldSums(msg.blocks) };
	// Said before anything is built, so the footer can say how many cores the
	// run is on from its first moment rather than only once it has finished.
	const pool = poolSize(shaped);
	self.postMessage({ type: 'pool', id, ...pool, iterations });
	// A model the memory holds to a few workers, solved instead a
	// realisation at a time in its parts, where that is faster; and in the
	// pool after all where the parts do not add up, as a run of the model is
	// solved whole where its split does not.
	const look = splitDesignFor(shaped, pool, built);
	built = look.built;
	if (look.split) {
		self.postMessage({
			type: 'pool', id, workers: look.split.plan.bins.length, asked: pool.asked, why: 'split',
			each: pool.each, pool: pool.workers, iterations,
		});
		try {
			const result = await runSplitDesign(shaped, built, look.split, onProgress);
			if (result && gsaDesign) result.gsaDesign = gsaDesign;
			return result;
		} catch (e) {
			if (cancelled || e === STOPPED) return null;
			self.postMessage({ type: 'pool', id, ...pool, iterations });
		}
	}
	look.split = null;
	// The model built here is the run's own where it is run here, on one
	// core; a pool's workers build their own, and it is let go of.
	const ownBuild = pool.workers <= 1 ? built : null;
	built = null;
	look.built = null;
	return runPool(shaped, {
		workers: pool.workers,
		onProgress,
		signal: { get aborted() { return cancelled; } },
		runSlice: (slice, on) => startSlice(shaped, keep, slice, on),
		here: (only) => runProbabilistic(ownBuild?.project ?? project, {
			system: ownBuild?.system,
			iterations: only.iterations,
			seed: only.seed,
			latin: only.latin !== false,
			large: only.large === true,
			varied: only.varied ?? null,
			tornado: only.tornado ?? null,
			gsa: only.gsa ?? null,
			sweep: only.sweep ?? null,
			keep: only.keep,
			sums: only.sums,
			signal: only.signal,
			onProgress: only.onProgress,
		}),
	}).then((result) => {
		if (result && gsaDesign) result.gsaDesign = gsaDesign;
		return result;
	}, (e) => {
		// One slice failing fails the run, and the others are let go of now:
		// left alone they would go on integrating for nobody, each with a
		// core and its share of the tab's memory, until the page was closed.
		closePool();
		throw e;
	});
}

/* ==========================================================================
 * A RUN ON AN ENGINE ON THIS MACHINE
 *
 * Served by serve.py, the page can hand a run -- Run, and a probabilistic run
 * -- to the Python engine, the Julia one or the C++ one instead of solving it
 * here. The
 * page says which with `msg.engine` ({name, token, client}); everything after
 * the answer is as it would be had the run been made here, because what comes
 * back is the archive *Save with results* writes, and this worker reads it the
 * way it reads a file somebody opened: the run checked against the model's own
 * build and held for the page to ask about, the sample held as a sample. So
 * the chart, the table, the bands, *What drove it* and every export work on an
 * engine's run unchanged.
 * ======================================================================= */

/** How often the job is asked about: a few times a second, which the bar needs and the server barely notices. */
const ENGINE_POLL = 150;

/**
 * What a job whose run the engine keeps asks of it: to keep the run, and to
 * send its outputs a block at a time (../sim/byblock.js).
 * An engine from before that sends them whole, which is read as it always was.
 */
const KEPT = Object.freeze({ keep: true, outputs: 'by block' });

/**
 * What a job that opens a file's run, or its sample, beside the page's own run
 * (Open a run…) adds: that serve.py hold it beside the page's runs rather than
 * in place of the one on show -- asked only of a server whose `opens` says
 * `beside` (`openRunBeside` in ../ui/app.js).
 */
const besideOf = (msg) => (msg.beside === true ? { beside: true } : {});

/** The job on an engine, while there is one: what a Stop has to reach. */
let remote = null;

const engineLabel = (engine) => (
	engine?.name === 'julia' ? 'Julia' : engine?.name === 'python' ? 'Python' : engine?.name === 'cpp' ? 'C++' : 'the');

/** A fault of the engine or the server, rather than of the model. */
function engineFault(engine, text) {
	return Object.assign(new Error(`The ${engineLabel(engine)} engine ${text}.`), {
		name: 'Engine',
		hint: 'Is serve.py still running? Its window says what the engine printed; the browser '
			+ 'engine, chosen beside Run, needs neither.',
	});
}

/** What the engine said went wrong with the run, as the run's own error. */
function engineError(said) {
	return Object.assign(new Error(said?.message ?? 'The engine could not run the model.'), {
		name: said?.name ?? 'Error', blockName: said?.block ?? null, hint: said?.hint ?? null,
	});
}

/** Tells the server to stop the job, if there is one. Kept alive, since a Stop may be followed by this worker's end. */
function stopRemote() {
	if (!remote) return;
	engineFetch(`/engine/jobs/${remote.job}/cancel`, remote.token, { method: 'POST', keepalive: true }).catch(() => {});
}

/**
 * A job on an engine, from asking to the archive it wrote: posted to the
 * server, followed until it is done -- its stages and its progress said as a
 * run here says them -- and its archive fetched and opened. With the job's id,
 * under which an engine holding the run answers for it. `raw` takes what the
 * job wrote as it is, rather than as an archive; `onDetail` hears a job's own
 * account of how it is going (a calibration's best so far).
 */
async function engineArchive(msg, kind, options, { raw = false, onDetail = null } = {}) {
	const { id, engine } = msg;
	const say = (stage) => self.postMessage({ type: 'loading', id, stage, detail: engine.name });
	const aborted = () => new SolverError('Simulation aborted', 0);
	say('engine-sending');
	let res;
	try {
		res = await engineFetch('/engine/jobs', engine.token, {
			method: 'POST', large: true,
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ kind, engine: engine.name, client: engine.client, model: msg.project, options }),
		});
	} catch (e) {
		throw engineFault(engine, `could not be reached (${e.message ?? e})`);
	}
	const asked = await res.json().catch(() => ({}));
	if (!res.ok) {
		// With what the server answered: 410 is a run no engine holds for the page any more.
		throw Object.assign(engineFault(engine, `refused the run: ${asked.error ?? `the server answered ${res.status}`}`),
			{ status: res.status });
	}
	remote = { job: asked.id, token: engine.token };
	let stage = null;
	try {
		for (;;) {
			if (cancelled) throw aborted();
			await new Promise((r) => setTimeout(r, ENGINE_POLL));
			if (cancelled) throw aborted();
			let s;
			try {
				s = await (await engineFetch(`/engine/jobs/${asked.id}`, engine.token)).json();
			} catch (e) {
				throw engineFault(engine, `stopped answering (${e.message ?? e})`);
			}
			if (s.state === 'done') break;
			if (s.state === 'cancelled') {
				// Stopped by the server rather than by this page: it heard nothing
				// from the page for so long that it took it for closed (`why`). Not a
				// Stop of the reader's, and not said as one.
				if (!cancelled && s.why === 'unwatched') {
					throw Object.assign(new Error(`serve.py stopped the run on ${engineLabel(engine)}: it had heard nothing `
						+ 'from this page for two minutes, and took it for closed.'), { name: 'Engine', hint: 'Run it again.' });
				}
				throw aborted();
			}
			if (s.state === 'error') throw engineError(s.error);
			if (!s.state) throw engineFault(engine, `lost the run: ${s.error ?? 'the server no longer knows it'}`);
			const now = s.state !== 'queued' ? `engine-${s.stage ?? 'starting'}`
				: s.engineState === 'starting' || s.engineState === 'stopped' ? 'engine-starting' : 'engine-waiting';
			if (now !== stage) {
				stage = now;
				say(now);
			}
			if (s.detail && onDetail) {
				onDetail(s.detail);
			} else if (Number.isFinite(s.fraction)) {
				self.postMessage({ type: 'progress', id, fraction: s.fraction, at: s.at ?? null });
			} else if (s.total) {
				// How many realisations are in, and how far along the ones being
				// solved are between them (`part`, in realisations), as the pool
				// here says it: the bar moves while a realisation of minutes is
				// solved on the engine.
				const part = Number.isFinite(s.part) && s.part > 0 ? s.part : 0;
				self.postMessage({
					type: 'progress', id, fraction: Math.min(1, (s.done + part) / s.total), at: null,
					realisation: s.done, of: s.total,
				});
			}
		}
		say('engine-receiving');
		const got = await engineFetch(`/engine/jobs/${asked.id}/archive`, engine.token);
		if (!got.ok) throw engineFault(engine, `kept no archive of the run (the server answered ${got.status})`);
		const bytes = await got.arrayBuffer();
		return raw ? { bytes, job: asked.id } : { entries: await unzip(bytes), job: asked.id };
	} catch (e) {
		if (cancelled) stopRemote();
		throw e;
	} finally {
		remote = null;
	}
}

/**
 * A run on an engine, held as a run made here: the archive's numbers read
 * against this worker's own build of the same model, which is the check every
 * opened archive gets, and posted as `done`. With the engine's own log, which
 * the page shows as the run's account; the timing is the engine's.
 *
 * The engine is asked to keep the run, and then sends it without its states:
 * its series are asked of it as the page asks for them (see
 * ./engine-results.js). An engine that sends the states anyway is read as
 * before.
 */
async function runOnEngine(msg) {
	const { id, project, engine } = msg;
	const { entries, job } = await engineArchive(msg, 'run', KEPT);
	const data = readDataset(entries);
	if (!data) throw engineFault(engine, 'sent back no run');
	self.postMessage({ type: 'loading', id, stage: 'engine-reading', detail: engine.name });
	const started = Date.now();
	const results = data.meta.onEngine ? restoreOnEngine(project, data, { engine, job }) : restoreRun(project, data);
	const timing = data.meta.timing ?? {};
	results.timing = {
		...timing,
		buildMs: Number.isFinite(timing.buildMs) ? timing.buildMs : 0,
		solveMs: Number.isFinite(timing.solveMs) ? timing.solveMs : 0,
		readMs: Date.now() - started,
		engine: engine.name,
	};
	const outputs = results.outputs();
	// Which engine made these states, for a re-evaluation over them to say.
	last = { id, results, outputs, rev: msg.rev ?? null, engine: engine.name };
	postDone({
		type: 'done', id,
		// With the job, where the engine holds the run: the page can let it go.
		payload: { ...donePayload(results, outputs), engine: engine.name, ...(results.onEngine ? { engineRun: job } : {}) },
		log: Array.isArray(data.meta.log) ? data.meta.log : null,
	}, results);
}

/**
 * A results file opened on an engine rather than here: the file handed to
 * serve.py as it lies (`/engine/files`), then the engine asked to open the run
 * in it and the probabilistic run beside it (`open` jobs) -- read against its
 * build of the model, as `restoreRun` reads one here -- and each held here as
 * a run and a sample the engine made are held: without their states and
 * realisations, which are asked of it as they are shown. On an assessment the
 * file is a gigabyte, all of which was read into the tab.
 *
 * False where the server takes no file or the engine opens none (one from
 * before this): the caller reads the file here. A sample that will not open
 * costs the run nothing, as it costs it nothing here. Opened beside the page's
 * own run (`beside`, by a worker of its own: Open a run…), the run is held
 * beside it on the engine, and the sample only until its bands are read.
 */
async function openOnEngine(msg) {
	const { id, project, engine, file } = msg;
	// Handed over by the page already, as it read the model (`handOver`), or here.
	const handed = { file: msg.handed ?? null };
	if (!handed.file) {
		self.postMessage({ type: 'loading', id, stage: 'engine-handing', detail: engine.name });
		let res;
		try {
			res = await engineFetch(`/engine/files?client=${encodeURIComponent(engine.client)}`, engine.token, {
				method: 'POST', large: true, headers: { 'Content-Type': 'application/zip' }, body: file,
			});
		} catch (e) {
			throw engineFault(engine, `could not be handed the file (${e.message ?? e})`);
		}
		// A server that takes no file, or none this large, or has no room for it.
		if ([404, 405, 413, 507].includes(res.status)) return false;
		const said = await res.json().catch(() => ({}));
		if (!res.ok || !said.file) {
			throw engineFault(engine, `refused the file: ${said.error ?? `the server answered ${res.status}`}`);
		}
		handed.file = said.file;
	}
	try {
		let opened;
		try {
			// One opened beside the page's own run (Open a run…) is held beside it, not in its place.
			opened = await engineArchive(msg, 'open', { file: handed.file, part: 'run', ...KEPT, ...besideOf(msg) });
		} catch (e) {
			if (!cancelled && /is not a kind of job/.test(e.message ?? '')) return false;
			throw e;
		}
		const data = readDataset(opened.entries);
		if (!data?.meta.onEngine) throw engineFault(engine, 'sent back no run of the file that it holds');
		self.postMessage({ type: 'loading', id, stage: 'engine-reading', detail: engine.name });
		const results = restoreOnEngine(project, data, { engine, job: opened.job });
		results.timing = { ...(data.meta.timing ?? {}), opened: true, engine: engine.name };
		const outputs = results.outputs();
		last = { id, results, outputs, rev: msg.rev ?? null, engine: engine.name };
		postDone({
			type: 'done', id, opened: true,
			payload: { ...donePayload(results, outputs), engine: engine.name, engineRun: opened.job },
			// The account the file carries of the run that made it.
			log: Array.isArray(data.meta.log) ? data.meta.log : null,
		}, results);
		if (msg.sample) await openSampleOnEngine(msg, handed.file);
	} finally {
		engineFetch(`/engine/files/${handed.file}/forget`, engine.token, { method: 'POST' }).catch(() => {});
	}
	return true;
}

/** The probabilistic run in a file handed over, opened by the engine after the run beside it. */
async function openSampleOnEngine(msg, file) {
	const { id, project, engine } = msg;
	let job = null;
	let payload = null;
	try {
		const opened = await engineArchive(msg, 'open', { file, part: 'sample', keep: true, ...besideOf(msg) });
		job = opened.job;
		const sample = readSample(opened.entries);
		if (!sample?.meta.onEngine) throw new Error('the engine sent back no probabilistic run it holds');
		const held = new EngineSample(sampleResult(sample), { engine, job });
		payload = await holdSample(id, held, project, { keep: msg.keep !== false });
		// A run beside wants the bands and nothing else: the engine need not keep its sample either.
		if (msg.keep === false) held.forget();
	} catch (e) {
		if (job) new EngineSample(null, { engine, job }).forget();
		if (cancelled) throw e;
		self.postMessage({ type: 'sample-refused', id, message: e.message ?? String(e) });
		return;
	}
	self.postMessage({ type: 'probabilistic-done', id, opened: true, payload: { ...payload, engine: engine.name } });
}

/**
 * An edit worked out over the states an engine holds, on that engine: it
 * builds the edited model, checks that its states are laid out as the run's
 * and that nothing in it remembers the path of the run, and holds the run
 * again with the edit's algebra over the same states -- sent back as a kept
 * run is, without them, and held in place of the one it replaces. Worked out
 * here, every state came over first, 137 MB on a 55,728-state assessment, for
 * an edit that moves none of them.
 *
 * The engine's refusal -- the states moved, or the model remembers -- and a
 * run it no longer holds are a `reused` that is not, and the page solves the
 * model; false where the engine or the server does not know the job, and the
 * edit is worked out here.
 */
async function reevaluateOnEngine(msg, held) {
	const { id, project } = msg;
	const { engine, job: run } = held.results.handle;
	let got;
	try {
		got = await engineArchive({ ...msg, engine }, 're-evaluate', { ...KEPT, run });
	} catch (e) {
		if (cancelled) throw e;
		if (e.name === 'NotReused' || e.status === 410) {
			self.postMessage({ type: 'reused', id, ok: false, why: e.status === 410 ? 'nothing kept' : e.message });
			return true;
		}
		if (e.status === 400 || /is not a kind of job/.test(e.message ?? '')) return false;
		throw e;
	}
	const data = readDataset(got.entries);
	if (!data) throw engineFault(engine, 'sent back no run');
	self.postMessage({ type: 'loading', id, stage: 'engine-reading', detail: engine.name });
	const results = data.meta.onEngine ? restoreOnEngine(project, data, { engine, job: got.job }) : restoreRun(project, data);
	results.timing = { ...(data.meta.timing ?? {}), reused: true, engine: engine.name };
	const outputs = results.outputs();
	last = { id, results, outputs, rev: msg.rev ?? null, engine: engine.name };
	postDone({
		type: 'done', id, reused: true,
		payload: { ...donePayload(results, outputs), engine: engine.name, ...(results.onEngine ? { engineRun: got.job } : {}) },
	}, results);
	return true;
}

/**
 * One realisation replayed on an engine, as an ordinary run there: held as
 * `runOnEngine` holds a run, with which realisation it was and what its inputs
 * were, as a replay here says them.
 */
async function replayOnEngine(msg) {
	const { id, project, engine } = msg;
	const { entries, job } = await engineArchive(msg, 'replay', {
		...KEPT, index: msg.index, seed: msg.seed, iterations: msg.iterations, latin: msg.latin !== false,
		varied: msg.varied ?? null, tornado: msg.tornado ?? null,
	});
	const data = readDataset(entries);
	if (!data?.meta.replayed) throw engineFault(engine, 'sent back no replayed realisation');
	self.postMessage({ type: 'loading', id, stage: 'engine-reading', detail: engine.name });
	const results = data.meta.onEngine ? restoreOnEngine(project, data, { engine, job }) : restoreRun(project, data);
	results.timing = { ...(data.meta.timing ?? {}), engine: engine.name };
	const outputs = results.outputs();
	last = { id, results, outputs, rev: msg.rev ?? null, engine: engine.name };
	const { index, iterations, values } = data.meta.replayed;
	postDone({
		type: 'done', id,
		replayed: { index, iterations, seed: msg.seed, tornado: !!msg.tornado, of: msg.of ?? null, values },
		payload: { ...donePayload(results, outputs), engine: engine.name },
		log: Array.isArray(data.meta.log) ? data.meta.log : null,
	}, results);
}

/**
 * A calibration on an engine: its best so far said to the page as a search here
 * says it, and its result, which is a calibration here's.
 */
async function calibrateOnEngine(msg) {
	let lastPost = 0;
	const { bytes } = await engineArchive(msg, 'calibrate', {
		targets: msg.targets, variables: msg.variables, method: msg.method, maxEvals: msg.maxEvals, seed: msg.seed,
	}, {
		raw: true,
		onDetail: (p) => {
			const now = Date.now();
			if (now - lastPost < 80) return;
			lastPost = now;
			self.postMessage({ type: 'optimise-progress', id: msg.id, ...p });
		},
	});
	return JSON.parse(new TextDecoder().decode(bytes));
}

/**
 * dy/dp on an engine: the times, the parameters, the run's statistics and every
 * state the page shows with its derivatives -- the elasticities worked out here,
 * as for a solve here.
 */
async function sensitivityOnEngine(msg) {
	const { bytes } = await engineArchive(msg, 'local-sensitivity', { parameters: msg.parameters }, { raw: true });
	const r = JSON.parse(new TextDecoder().decode(bytes));
	const which = r.states.filter((s) => !msg.states?.length || msg.states.includes(s.name));
	// A number that was not finite came across as null.
	const numbers = (a) => Float64Array.from(a, (v) => (v === null ? NaN : v));
	return {
		type: 'local-sensitivity', id: msg.id, t: r.t, chosen: r.chosen, stats: r.stats,
		states: which.map((s) => {
			const y = numbers(s.y);
			const sens = s.sens.map(numbers);
			return {
				name: s.name, y, sens,
				elasticity: sens.map((row, j) => elasticity(y, row, r.chosen[j].value)),
			};
		}),
	};
}

/**
 * How many realisations an engine is to solve at once for this run (its
 * `workers`): the reader's number, or the engine's own, and no more than this
 * machine's memory has room for (`engineWorkers`), from the model's size
 * and the memory serve.py says the machine has. Said to the footer where the
 * memory decided, as a pool here says it.
 */
function engineAtOnce(msg, iterations = null) {
	const sized = engineWorkers({
		engine: msg.engine?.name,
		shape: msg.shape?.states > 0 && msg.shape?.times > 0 ? msg.shape : modelShape(msg.project),
		memory: Number.isFinite(msg.limits?.memory) ? msg.limits.memory : null,
		cores: (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || null,
		asked: Number.isFinite(msg.cores) ? msg.cores : null,
	});
	if (sized.why === 'memory') {
		self.postMessage({
			type: 'pool', id: msg.id, workers: sized.workers, asked: Number.isFinite(msg.cores) ? msg.cores : null,
			why: 'engine-memory', each: sized.each, iterations,
		});
	}
	return sized.workers;
}

/**
 * How many threads an engine may use in all for this run (its `threads`): the
 * reader's own number of cores, or every core (0). Said apart from how many
 * realisations at once (`engineAtOnce`), which the memory bounds: the C++
 * engine splits each realisation it solves in the model's parts over all of
 * them, however few at once the memory has room for. The Julia and Python
 * engines take `workers` for both.
 */
function engineThreads(msg) {
	return Number.isFinite(msg.cores) && msg.cores >= 1 ? Math.round(msg.cores) : 0;
}

/**
 * A probabilistic run on an engine, held as one made here -- by the engine,
 * which keeps the realisations and answers for them as they are asked for (see
 * ./engine-sample.js). An engine that sends the series anyway is held here.
 */
async function probabilisticOnEngine(msg) {
	const { id, project, engine } = msg;
	const { entries, job } = await engineArchive(msg, 'probabilistic', {
		iterations: msg.iterations,
		seed: msg.seed,
		latin: msg.latin !== false,
		blocks: Array.isArray(msg.blocks) && msg.blocks.length ? msg.blocks : null,
		varied: msg.varied ?? null,
		large: msg.large === true,
		// The reader's own number of cores, where they chose one; otherwise
		// the engine's -- either no more than the memory has room for.
		workers: engineAtOnce(msg, msg.iterations ?? null),
		threads: engineThreads(msg),
		keep: true,
		// What the engine may hold, which the page drew from this machine's
		// memory (`engineLimits`): the tab's limits are not the engine's.
		most: Number.isFinite(msg.limits?.most) ? msg.limits.most : null,
		asked: Number.isFinite(msg.limits?.asked) ? msg.limits.asked : null,
	});
	let payload;
	try {
		const sample = readSample(entries);
		if (!sample) throw engineFault(engine, 'sent back no sample');
		self.postMessage({ type: 'loading', id, stage: 'engine-reading', detail: engine.name });
		const result = sampleResult(sample);
		// An engine started before the engines kept a sub-system's sums keeps
		// nothing of one, and the pictures of its shapes would be blank: the
		// sample is drawn here instead, as for any model that engine does not
		// run (`NotOnThisEngine`).
		const missing = sumsMissing(project, msg.blocks, result.outputs);
		if (missing.length) {
			throw Object.assign(new Error(`The ${engineLabel(engine)} engine kept no sums of ${missing.join(', ')}.`),
				{ name: 'NotOnThisEngine' });
		}
		const held = sample.meta.onEngine ? new EngineSample(result, { engine, job }) : new LocalSample(result);
		payload = await holdSample(id, held, project);
	} catch (e) {
		// Not held here, so not to be held there either.
		new EngineSample(null, { engine, job }).forget();
		throw e;
	}
	self.postMessage({ type: 'probabilistic-done', id, payload: { ...payload, engine: engine.name } });
}

/**
 * A tornado's or a sensitivity design's runs: on the engine the page chose, or
 * here -- also where that engine does not run such a design, which the bar says.
 * No engine runs a sweep.
 */
async function designHere(msg) {
	if (!msg.engine) return runDesign(msg);
	if (msg.sweep) {
		self.postMessage({ type: 'loading', id: msg.id, stage: 'engine-elsewhere', detail: msg.engine.name });
		return runDesign({ ...msg, engine: null });
	}
	try {
		return await designOnEngine(msg);
	} catch (e) {
		if (e.name !== 'NotOnThisEngine' || cancelled) throw e;
		self.postMessage({ type: 'loading', id: msg.id, stage: 'engine-elsewhere', detail: msg.engine.name });
		return runDesign(msg);
	}
}

/**
 * A tornado or a sensitivity design on an engine: run there, then drawn here as
 * `runDesign` draws it -- the plan, the points, and the design a sensitivity's
 * analysis reads -- and checked against what the engine ran. The analysis pairs
 * each point's outputs with the inputs the design here says it had, so every
 * input the engine set must be the design's, to rounding, or nothing is shown.
 * Held as `runDesign` holds its result: the kept series without the varied
 * parameters beside them.
 */
async function designOnEngine(msg) {
	const { id, engine } = msg;
	const { entries } = await engineArchive(msg, 'probabilistic', {
		seed: msg.seed,
		latin: msg.latin !== false,
		blocks: Array.isArray(msg.blocks) && msg.blocks.length ? msg.blocks : null,
		varied: msg.varied ?? null,
		large: msg.large === true,
		workers: engineAtOnce(msg),
		threads: engineThreads(msg),
		tornado: msg.tornado ?? null,
		gsa: msg.gsa ?? null,
	});
	const sample = readSample(entries);
	if (!sample) throw engineFault(engine, 'sent back no runs');
	self.postMessage({ type: 'loading', id, stage: 'engine-reading', detail: engine.name });
	const p = new Project(msg.project);
	const d = designFor(p, buildSystem(p), {
		tornado: msg.tornado ?? null, gsa: msg.gsa ?? null, varied: msg.varied ?? null, seed: msg.seed,
	});
	const full = sampleResult(sample);
	const ran = otherDesign(d, full);
	if (ran) {
		throw Object.assign(new Error(`The ${engineLabel(engine)} engine ran other inputs than the design here: `
			+ `${ran}. Its outputs cannot be paired with the inputs that made them.`), {
			name: 'Engine', hint: 'The browser engine, chosen beside Run, runs the same design.',
		});
	}
	const kept = [];
	full.flat.forEach((f, k) => { if (!f) kept.push(k); });
	return {
		...full,
		outputs: kept.map((k) => full.outputs[k]),
		values: kept.map((k) => full.values[k]),
		flat: undefined,
		drawnFrom: undefined,
		...(d.gsaDesign ? { gsaDesign: d.gsaDesign } : {}),
	};
}

/**
 * How an engine solves the problems an installation is verified with: the `how`
 * of ../sim/verify.js, from the jobs the page asks for a run, a sample, a
 * sensitivity design and dy/dp. A run is kept there and its series asked for by
 * name, so that what is set against the exact values is what a chart would have
 * drawn.
 *
 * Asked as a page of its own (`client`): the run the engine keeps for this page
 * is not a problem's to replace. Each is let go of as soon as it is read.
 */
function solvedOnEngine(msg) {
	const engine = { ...msg.engine, client: `${msg.engine.client}#verify#` };
	const asked = (project) => ({ id: msg.id, engine, project, limits: msg.limits ?? null, cores: msg.cores ?? null });
	return {
		run: async (model, labels) => {
			const { entries, job } = await engineArchive(asked(model), 'run', KEPT);
			const data = readDataset(entries);
			if (!data) throw engineFault(engine, 'sent back no run');
			const results = data.meta.onEngine ? restoreOnEngine(model, data, { engine, job }) : restoreRun(model, data);
			try {
				const outputs = results.outputs();
				const place = new Map(Array.from({ length: outputs.length }, (_, i) => [outputs.at(i).label, i]));
				const there = labels.filter((label) => place.has(label));
				const read = await seriesOf({ results, outputs }, there.map((label) => place.get(label)));
				return {
					t: results.t,
					series: labels.map((label) => read[there.indexOf(label)] ?? null),
					states: results.onEngine ? results.stateCount : results.system.layout.nstate,
					steps: results.stats?.nsteps ?? null,
					solver: results.stats?.solver ?? null,
				};
			} finally {
				if (results.onEngine) results.forget();
			}
		},
		sample: async (model, { iterations = null, seed = 1, gsa = null }) => {
			const its = asked(model);
			if (gsa) return designOnEngine({ ...its, seed, gsa });
			const { entries } = await engineArchive(its, 'probabilistic', {
				iterations, seed, latin: true, blocks: null, varied: null, large: false, workers: engineAtOnce(its, iterations), threads: engineThreads(its),
			});
			const sample = readSample(entries);
			if (!sample) throw engineFault(engine, 'sent back no sample');
			const r = sampleResult(sample);
			// The parameters that were drawn, told apart from what was solved, as a sample made here has them.
			const drawn = r.outputs.flatMap((output, k) => (r.flat[k] && r.samples[r.drawnFrom[k]] ? [{ output, k: r.drawnFrom[k] }] : []));
			return { ...r, inputs: drawn };
		},
		rates: async (model, parameters) => {
			const r = await sensitivityOnEngine({ ...asked(model), parameters });
			return { t: r.t, of: (state, by) => r.states.find((s) => s.name === state)?.sens[parameters.indexOf(by)] ?? null };
		},
		solvers: EVERY_SOLVER,
		stopped: () => cancelled,
		// The server gone, or the engine: nothing is known of the problems, and none of them has failed.
		lost: (e) => e?.name === 'Engine',
	};
}

/** What differs between a design here and the runs an engine made of it, or null. */
function otherDesign(d, result) {
	if (result.iterations !== d.iterations) return `${result.iterations} points, not ${d.iterations}`;
	if (result.plan.length !== d.plan.length
		|| result.plan.some((e, k) => e.slot !== d.plan[k].slot || e.name !== d.plan[k].name)) {
		return 'another list of inputs';
	}
	for (let k = 0; k < d.plan.length; k++) {
		for (let i = 0; i < d.iterations; i++) {
			const want = valueSet(d, k, i);
			const got = result.samples[k][i];
			if (Object.is(want, got)) continue;
			const scale = Math.max(Math.abs(want), Math.abs(got));
			if (!(Math.abs(want - got) <= 1e-9 * scale)) return `${d.names[k]} at point ${i + 1} is ${got}, not ${want}`;
		}
	}
	return null;
}

/**
 * A stored run read against the model it says it is of: built here, then
 * checked against what the archive says its numbers mean. `restoreResults` is
 * where the refusal lives; see ../io/dataset.js for why it is not optional.
 */
function restoreRun(project, data) {
	const system = buildSystem(new Project(project));
	return restoreResults({ project: new Project(project), system, data, Results });
}

/**
 * A stored run opened here, as a run just made is posted: built from the model
 * and checked against what the archive says its numbers mean (`restoreRun`).
 * With the probabilistic run the archive carries beside it, under the same id,
 * after the run it is drawn over: held, as one just run is held, so everything
 * asked of a sample is answered of this one -- unless `keep` is false, for a
 * run beside, which is only ever drawn. A sample that cannot be read back
 * costs the run nothing: it is said, and the run stands.
 */
async function openHere(msg, data) {
	const { id, project } = msg;
	try {
		self.postMessage({ type: 'loading', id, stage: 'building' });
		const started = Date.now();
		const results = restoreRun(project, data);
		results.timing = {
			...(data.meta.timing ?? {}), buildMs: Date.now() - started, opened: true,
		};
		const outputs = results.outputs();
		last = { id, results, outputs, rev: msg.rev ?? null };
		postDone({
			type: 'done', id, opened: true, payload: donePayload(results, outputs),
			// The account the archive carries of the run that made it.
			log: Array.isArray(data.meta.log) ? data.meta.log : null,
		}, results);
		if (data.sample) {
			let payload = null;
			try {
				payload = await holdSample(id, new LocalSample(sampleResult(data.sample)), project,
					{ keep: msg.keep !== false });
			} catch (e) {
				self.postMessage({ type: 'sample-refused', id, message: e.message ?? String(e) });
			}
			if (payload) self.postMessage({ type: 'probabilistic-done', id, opened: true, payload });
		}
	} catch (e) {
		postOpenFailed(id, e);
	}
}

/** A run in a file that would not open, said as such: the model in the file is open all the same. */
function postOpenFailed(id, e) {
	postError(id, e, {
		name: e.name ?? 'Results', blockName: null,
		hint: e.hint ?? 'The model in the file opens on its own — press Open again '
			+ 'and it will load without the stored run.',
	});
}

/**
 * A run an engine holds, without its states. With what the page reads of a run
 * (`page`), worked out by the engine, the model is not built here at all -- on
 * the largest assessment that is five seconds and some hundreds of megabytes; it
 * is built when the whole run is brought here (`materialize`), and the run is
 * checked against it then. An engine that sends no `page` has the run checked
 * against a build here now, as `restoreRun` checks a stored one.
 */
function restoreOnEngine(project, data, handle) {
	const stats = { ...data.meta.stats };
	if (data.held) stats.held = data.held;
	const common = {
		solution: { t: data.t, y: null, stats }, timing: data.meta.timing ?? null, handle,
		massBalance: data.meta.massBalance ?? null, raw: project,
	};
	// What a worker beside this one needs to hold the same run: all the archive
	// held but the states, which it did not hold.
	const engineData = { meta: data.meta, t: data.t, held: data.held ?? null };
	if (data.meta.page) {
		return Object.assign(new EngineResults({ ...common, project: null, system: null, page: data.meta.page }), { engineData });
	}
	const built = new Project(project);
	const system = buildSystem(built);
	checkLayout(system, data.meta);
	return Object.assign(new EngineResults({ ...common, project: built, system }), { engineData });
}

/**
 * The run in `held` brought here whole, when an engine holds it: its archive
 * fetched and restored over the same build, as an opened file is, for what
 * needs every state -- saving it, keeping it beside, working an edit out over
 * it. The engine is then told it may let go of it.
 */
async function materialize(held) {
	const was = held.results;
	if (!was?.onEngine) return was;
	// Asked for twice at once -- a save while an edit is being worked out --
	// it is fetched once.
	held.materializing ??= (async () => {
		const data = readDataset(await unzip(await was.fetchArchive()));
		if (!data || data.meta.onEngine) throw new Error('The engine sent back the run without its states.');
		// Built now, where the engine said what the page reads of the run.
		const project = was.project ?? new Project(was.raw);
		const results = restoreResults({ project, system: was.system ?? buildSystem(project), data, Results });
		// The page numbers the series as the engine listed them, so the list
		// here has to be the same one.
		const outputs = results.outputs();
		const listed = held.outputs ?? outputs;
		// The engine's list read an output at a time (`PackedOutputs`), or one made whole.
		const labelOf = (i) => (listed.labelAt ? listed.labelAt(i) : listed[i].label);
		let differs = outputs.length !== listed.length;
		for (let i = 0; !differs && i < outputs.length; i++) differs = outputs[i].label !== labelOf(i);
		if (differs) {
			throw new Error(`The engine listed ${listed.length} series and this build of the model ${outputs.length}, `
				+ 'or in another order: the run cannot be read here.');
		}
		results.timing = was.timing;
		held.results = results;
		held.outputs = outputs;
		was.forget();
		// Held here from now on, and let go of by the engine: the page checks
		// it here, and has nothing to fetch for it.
		self.postMessage({ type: 'materialized', id: held.id });
		return results;
	})().finally(() => { held.materializing = null; });
	return held.materializing;
}

/**
 * A reading of the run `held` holds -- what the diagram shows of it
 * (`holdings`), what a scene's arrows carry (`scene-flows`), a chain read by
 * place for a Profile part (`profile`) or one nuclide's account for *Where it
 * goes* (`account`) -- worked out
 * where the run is: by the engine that holds it, which sends only the reading
 * (`EngineResults.reading`), or by `here` over the states. A run brought here
 * whole while the engine was being asked -- the engine let go of it then -- is
 * read here, as a series fetch caught so is (`columns`); so is one held by an
 * engine that does not know the question, brought over first.
 */
async function readHeld(held, op, asked, here) {
	const results = held.results;
	if (results.onEngine) {
		let got;
		try {
			got = await results.reading(op, asked);
		} catch (e) {
			if (held.results === results || held.results.onEngine) throw e;
			return here(held.results);
		}
		if (got) return got;
	}
	return here(await materialize(held));
}

/**
 * One sensitivity method's table for one output, and the ranking index over
 * time for the inputs that lead it.
 *
 * The output at a design point is the same statistic a tornado reads -- the
 * peak, the final value, the lowest, or the value at a time -- and the table is
 * of that; the curves are of the value at every output time, which is what
 * says that an input governs the first century and not the rest.
 */
function gsaAnswer(result, index, stat, at) {
	const k = Math.min(result.values.length - 1, Math.max(0, Number(index) || 0));
	const values = result.values[k];
	const times = result.t.length;
	const n = result.iterations;
	const design = result.gsaDesign;
	const y = new Float64Array(n);
	for (let i = 0; i < n; i++) y[i] = statisticOf(values, times, i, stat, at);
	// The intervals SALib adds are bootstraps, drawn from a stream of the
	// run's seed: the same question asked again gets the same interval.
	const table = gsaTable(design, y, { next: streamFor(result.stats?.seed ?? 1, '#gsa#bootstrap') });
	const factors = result.stats.gsa?.factors ?? [];
	const name = (f) => {
		const e = result.plan[factors[f]?.members?.[0]];
		const group = factors[f]?.group;
		return group
			? { name: group, where: [], members: factors[f].members.map((m) => result.plan[m]?.name) }
			: { name: e?.name ?? `input ${f + 1}`, where: Object.values(e?.index ?? {}) };
	};
	const rows = table.rows.map((r) => ({ ...r, ...name(r.k) }));
	const lead = rows.filter((r) => Number.isFinite(r.values[table.rank])).slice(0, 6).map((r) => r.k);
	let curves = [];
	if (!table.failed && !table.flat && lead.length) {
		const series = lead.map(() => new Float64Array(times).fill(NaN));
		const yt = new Float64Array(n);
		for (let j = 0; j < times; j++) {
			let spread = false;
			for (let i = 0; i < n; i++) {
				yt[i] = values[i * times + j];
				if (i && yt[i] !== yt[0]) spread = true;
			}
			// A time at which nothing has reached the output yet has nothing
			// to attribute, and every index there would be 0/0.
			if (!spread) continue;
			const main = gsaMain(design, yt);
			lead.forEach((f, s) => { series[s][j] = main[f]; });
		}
		curves = lead.map((f, s) => ({ k: f, y: series[s] }));
	}
	return {
		index: k, stat, at,
		method: table.method, columns: table.columns, rank: table.rank,
		rows, pairs: table.pairs?.slice(0, 20).map((p) => ({ ...p, a: name(p.a), b: name(p.b) })) ?? null,
		failed: table.failed, flat: table.flat, curves,
	};
}

/**
 * The measures from GlobalSensitivity.jl that read any sample, for the inputs
 * a *What drove it* table lists: EASI's first-order index, Borgonovo's δ,
 * mutual information and RSA's Kolmogorov-Smirnov distance, with ten dummy
 * inputs for how large a distance chance alone gives. The same realisations as
 * the rest of the table -- the categories shown, the ones that ran.
 *
 * **δ and mutual information are read on scores, not values.** Neither
 * changes under a strictly monotone transformation -- δ of the output, mutual
 * information of either side -- so they are estimated where their estimators
 * work: δ on the output's normal scores, mutual information on ranks. On the
 * values themselves they do not: a dose that spans thirty decades across the
 * realisations has no kernel density estimate on a linear grid of 2048 points
 * (one class of them was a spike a millionth of the grid's spacing wide, and
 * δ came out at 449,816), and equal-width bins put nearly all of it in the
 * first. GlobalSensitivity.jl reads the values, and gives those numbers. EASI
 * is a share of the variance, which is not invariant, and reads the values;
 * RSA reads only the inputs' order.
 *
 * Their random numbers -- δ's bootstrap, the shuffles behind the chance level
 * of mutual information, the dummies -- come from streams of the run's seed,
 * so asking twice gives the same answer.
 */
function distributionMeasures(r, values, times, at, rows, mask, { translate = 'none', use: inputs = null } = {}) {
	let use = [];
	for (let i = 0; i < r.iterations; i++) {
		if (mask && !mask[i]) continue;
		if (Number.isFinite(values[i * times + at])) use.push(i);
	}
	// What the output is read as. Only two of these measures see the
	// difference: EASI, a share of the variance, and RSA, which splits the
	// realisations at the output's mean -- so at the geometric mean on
	// logarithms and at the median on ranks. δ, mutual information, PAWN and
	// discrepancy depend on order alone and give the same numbers, except that
	// a logarithm has to leave out a realisation that is not positive.
	let dropped = 0;
	if (translate === 'log') {
		const before = use.length;
		use = use.filter((i) => values[i * times + at] > 0);
		dropped = before - use.length;
	}
	const raw = Float64Array.from(use, (i) => values[i * times + at]);
	const y = translate === 'log' ? raw.map((v) => fdlibm.log(v))
		: translate === 'rank' ? averageRanks(raw) : raw;
	const n = y.length;
	if (n < 20) return { ok: false, used: n, dropped, translate, rows: [] };
	let flat = true;
	for (let i = 1; i < n && flat; i++) if (y[i] !== y[0]) flat = false;
	if (flat) return { ok: false, used: n, flat: true, rows: [] };
	const seed = r.stats?.seed ?? 1;
	const dummies = Array.from({ length: 10 }, (_, d) => uniforms(n, streamFor(seed, `#rsa#dummy#${d}`)));
	const columns = rows.map((row) => Float64Array.from(use, (i) => r.samples[row.k][i]));
	const split = rsa(columns, y, { dummies });
	const scores = normalScores(y);
	const yRanks = averageRanks(y);
	// SALib's two that read any sample. PAWN is per input. Discrepancy is a
	// share, of the total over every input that varies -- which costs the
	// square of the sample for each of them, so past a budget it is the share
	// among the inputs listed instead, and says so. Both of its axes are
	// ranks: the output scaled onto [0, 1] by its extremes, as SALib scales
	// it, puts a dose that spans decades at the bottom of the square for
	// nearly every realisation, and every input's share came out the same.
	const varying = (col) => { for (let i = 1; i < col.length; i++) if (col[i] !== col[0]) return true; return false; };
	const chosen = inputs ?? r.samples.map((_, k) => k);
	const everyInput = chosen.length * n * n <= 4e8;
	const pool = everyInput
		? chosen.map((k) => ({ k, x: Float64Array.from(use, (i) => r.samples[k][i]) }))
		: rows.map((row, j) => ({ k: row.k, x: columns[j] }));
	const spread = pool.filter((c) => varying(c.x));
	const shares = spread.length
		? discrepancyShares(spread.map((c) => rankProbabilities(c.x)), rankProbabilities(y), 'WD').shares : [];
	const shareOf = new Map(spread.map((c, j) => [c.k, shares[j]]));
	const out = rows.map((row, j) => {
		const x = columns[j];
		let varies = false;
		for (let i = 1; i < n && !varies; i++) if (x[i] !== x[0]) varies = true;
		if (!varies) return null;
		const name = r.plan[row.k] ? `${r.plan[row.k].name}#${row.k}` : String(row.k);
		const d = deltaMoment(x, scores, { boots: 100, next: streamFor(seed, `${name}#delta`) });
		const m = mutualInformation(averageRanks(x), yRanks, { boots: 100, next: streamFor(seed, `${name}#mi`) });
		const pw = pawn(x, y, { slides: 10 });
		return {
			easi: easi(x, y).s1c,
			delta: d.adjusted, deltaLow: d.low, deltaHigh: d.high,
			mi: m.mi, miBound: m.bound, miS: m.s,
			ks: split.scores[j],
			pawn: pw.median, pawnMax: pw.maximum,
			discrepancy: shareOf.get(row.k) ?? NaN,
		};
	});
	// Where RSA split, in the output's own units rather than in logs or ranks.
	const sorted = Float64Array.from(raw).sort();
	const threshold = translate === 'log' ? fdlibm.exp(split.threshold)
		: translate === 'rank' ? (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2
			: split.threshold;
	return {
		ok: true, used: n, rows: out, translate, dropped,
		splitAt: translate === 'log' ? 'geometric mean' : translate === 'rank' ? 'median' : 'mean',
		threshold, behavioural: split.behavioural,
		ksDummyMean: split.dummyMean, ksDummySd: split.dummySd,
		discrepancyOver: everyInput ? 'all' : 'listed',
	};
}

/**
 * The outputs of a design result, as the page wants them described. `varied`
 * marks a parameter the run varied, which is read from the draws (see
 * `withInputs`), from a series the run kept.
 */
function describeOutputs(result) {
	return result.outputs.map((o, k) => ({
		kind: o.kind, block: o.block, nuclide: o.nuclide,
		dims: o.dims ?? [], index: o.index ?? null,
		label: o.label, unit: o.unit,
		...(result.flat?.[k] ? { varied: true } : {}),
		...(o.timeDependent === false ? { timeDependent: false } : {}),
	}));
}

/**
 * What the model's equations come to at the start, for the editor: built and
 * evaluated here rather than on the page, so that opening a large model does
 * not stop the page while it builds -- two seconds on the largest imported
 * assessment, several on a slower machine. The page asks for the blocks it is
 * showing (`start-of`), and they are read out of this. See `valuesAtStart` in
 * ../sim/atstart.js.
 */
let preview = null;

/** The messages being answered now, a promise for each: what a Stop waits for the end of. */
const under = new Set();

self.onmessage = (ev) => {
	const job = answer(ev);
	under.add(job);
	job.then(() => under.delete(job), (e) => { under.delete(job); throw e; });
	return job;
};

async function answer(ev) {
	const msg = ev.data;

	if (msg.type === 'start-values') {
		// The last model's first: it is the one being replaced, and a large
		// build is the memory the next one needs.
		preview = null;
		const started = Date.now();
		let fault = null;
		try {
			const project = new Project(typeof msg.text === 'string' ? JSON.parse(msg.text) : msg.project);
			msg.text = null;
			preview = { id: msg.id, at: valuesAtStart(project) };
		} catch (e) {
			fault = { name: e?.name ?? 'Error', message: e?.message ?? String(e), blockName: e?.blockName ?? null };
		}
		// A few lines, sent with the answer rather than asked for: what a run
		// would be warned about at its start -- the far-field paths' layers, and
		// a value that is not a number (see `startWarnings` in ../sim/nonfinite.js).
		self.postMessage({
			type: 'start-values', id: msg.id, ms: Date.now() - started, fault,
			layers: preview?.at?.layers ?? [], warnings: preview?.at?.warnings ?? [],
		});
		return;
	}

	if (msg.type === 'start-of') {
		const at = preview?.id === msg.id ? preview.at : null;
		const answers = at ? (Array.isArray(msg.names) ? msg.names : []).map((n) => [n, at.of(String(n))]) : null;
		self.postMessage({ type: 'start-of', id: msg.id, answers });
		return;
	}

	if (msg.type === 'cancel') {
		cancelled = true;
		// A run on an engine is a job on the server, which is told now: this
		// worker may be ended before the poll that would have told it.
		stopRemote();
		// The workers this one started, if any. A `cancel` reaches *this*
		// worker while a pool is running -- it is awaiting messages, not
		// solving -- which is the one moment it can do something about them.
		// Left alone they would keep a core each and a matrix each with
		// nothing able to talk to them, because the page's next move is to
		// terminate this worker.
		closePool();
		// Said so the page knows the children are gone and it is safe to
		// terminate. A deterministic run never answers this, because it is one
		// long synchronous call -- which is why terminating exists.
		self.postMessage({ type: 'cancelled' });
		// And once what was going has come to its end, that too, with what is
		// held here still: the run and the sample from before it, which this
		// worker goes on answering for if the page keeps it (`cancelSimulation`
		// in ../ui/app.js).
		await Promise.allSettled([...under]);
		self.postMessage({ type: 'settled', run: last?.id ?? null, sample: lastProb?.id ?? null });
		return;
	}

	if (msg.type === 'columns') {
		// For the run the page is looking at, and no other: a request that
		// outlived its run is answered with nothing, and the page ignores it.
		if (!last || last.id !== msg.id) return;
		// Inside a try, like the run itself: an index past the outputs, or a
		// series that will not evaluate, used to escape as `worker.onerror`
		// and put the page into its failed-run state with no run in flight.
		try {
			const indices = (Array.isArray(msg.indices) ? msg.indices : [])
				.filter((i) => Number.isInteger(i) && i >= 0 && i < last.outputs.length);
			// The answer goes to the run it was asked for, which the page drops if it has moved on.
			const columns = await seriesOf(last, indices);
			self.postMessage({ type: 'columns', id: msg.id, indices, columns },
				columns.map((c) => c.buffer));
		} catch (e) {
			// The run is as it was, and they are asked for again the next time
			// they are drawn -- but not where the engine holding it has let it go
			// (`gone`).
			const indices = (Array.isArray(msg.indices) ? msg.indices : []).filter((i) => Number.isInteger(i));
			self.postMessage({ ...whatFailed(e), type: 'columns-failed', id: msg.id, indices, gone: !!e.gone });
		}
		return;
	}

	if (msg.type === 'sums') {
		// As `columns`: for the run the page is looking at, and no other.
		if (!last || last.id !== msg.id) return;
		try {
			const n = last.outputs.length;
			const groups = (Array.isArray(msg.groups) ? msg.groups : [])
				.map((g) => (Array.isArray(g) ? g.filter((i) => Number.isInteger(i) && i >= 0 && i < n) : []));
			const values = await groupSums(last, groups);
			self.postMessage({ type: 'sums', id: msg.id, key: msg.key, values }, values.map((v) => v.buffer));
		} catch (e) {
			self.postMessage({ ...whatFailed(e), type: 'sums-failed', id: msg.id, key: msg.key, gone: !!e.gone });
		}
		return;
	}

	// A probabilistic run: the same solve, many times over the model's
	// distributions. It lives here for the reason every run does -- a thousand
	// integrations on the page's own thread is a page that has stopped
	// answering -- and it reports realisations rather than a fraction of one,
	// because that is the thing that is happening.
	// One slice of a probabilistic run, for a worker this worker started.
	//
	// The same runner, told which realisations are its own. It draws the whole
	// design from the seed and integrates only its range, so what comes back is
	// bit for bit what a serial run would have put at those positions -- see
	// ./prob-pool.js.
	if (msg.type === 'prob-slice') {
		cancelled = false;
		const { id } = msg;
		try {
			const keeps = keepOf(msg.blocks);
			let lastPost = 0;
			const r = runProbabilistic(msg.project, {
				iterations: msg.iterations,
				seed: msg.seed,
				latin: msg.latin !== false,
				varied: msg.varied ?? null,
				tornado: msg.tornado ?? null,
				gsa: msg.gsa ?? null,
				sweep: msg.sweep ?? null,
				keep: keeps,
				sums: heldSums(msg.blocks),
				large: msg.large === true,
				range: { from: msg.from, to: msg.to },
				signal: { get aborted() { return cancelled; } },
				onProgress: (done, total, part = 0) => {
					const now = Date.now();
					if (now - lastPost > 80 || done === total) {
						lastPost = now;
						self.postMessage({ type: 'prob-slice-progress', id, done, of: total, part });
					}
				},
			});
			// Transferred, not copied: a slice is the matrix this worker holds
			// and there is no reason for two of it to exist while it crosses.
			const buffers = [...r.values, ...r.samples, r.ran].map((a) => a.buffer);
			self.postMessage({
				type: 'prob-slice-done',
				id,
				part: {
					t: r.t,
					outputs: r.outputs,
					values: r.values,
					samples: r.samples,
					inputs: r.inputs,
					ran: r.ran,
					plan: r.plan,
					from: r.from,
					to: r.to,
					stats: r.stats,
				},
			}, buffers);
		} catch (e) {
			self.postMessage({
				type: 'prob-slice-error', id,
				name: e.name ?? 'Error', message: e.message ?? String(e),
			});
		}
		return;
	}

	if (msg.type === 'probabilistic') {
		cancelled = false;
		const { id, project } = msg;
		try {
			// A sample on an engine, where the page asked for one -- a
			// sub-system among what it keeps kept there as here, as sums of
			// what it holds (`heldSums`). A tornado or a sensitivity design is
			// drawn here: their analyses live here. Where that engine does not
			// draw samples, or kept no sums, here, which the bar says.
			if (msg.engine && !msg.tornado && !msg.gsa) {
				try {
					await probabilisticOnEngine(msg);
					return;
				} catch (e) {
					if (e.name !== 'NotOnThisEngine' || cancelled) throw e;
					self.postMessage({ type: 'loading', id, stage: 'engine-elsewhere', detail: msg.engine.name });
					msg.engine = null;
				}
			}
			self.postMessage({ type: 'loading', id, stage: 'building' });
			const designed = await runDesign(msg);
			if (!designed) return;
			// The varied parameters with the kept series, whatever was kept.
			const result = withInputs(designed);

			// The bands, not the matrix: a thousand realisations of a hundred
			// series is 280 MB and the page draws five curves from it. The
			// matrix stays here, and `prob-matrix` fetches what an export or
			// a sensitivity needs out of it -- transposed, and narrowed to
			// float32, so what crosses is the answer rather than the sample.
			self.postMessage({
				type: 'probabilistic-done',
				id,
				payload: await holdSample(id, new LocalSample(result), project),
			});
		} catch (e) {
			// A Stop is not a fault. `closePool` rejects the slices that are
			// still waiting so the run stops waiting on workers that are gone,
			// and what arrives here is that rejection rather than anything
			// wrong with the model.
			if (e === STOPPED || cancelled) return;
			postError(id, e);
		}
		return;
	}

	// The bands again, at other percentiles or over other categories. Cheap:
	// a sort per time per series over a matrix that is already here -- or a
	// question to the engine that holds it, which does the same there.
	if (msg.type === 'prob-bands') {
		await inTurn(async () => {
			if (!lastProb || lastProb.id !== msg.id) {
				self.postMessage({ type: 'prob-bands', id: msg.id, gone: true });
				return;
			}
			const held = lastProb;
			try {
				const percentiles = percentilesFor(msg.percentiles);
				const bands = await held.sample.bands(percentiles, held.mask);
				if (lastProb !== held) {
					self.postMessage({ type: 'prob-bands', id: msg.id, gone: true });
					return;
				}
				held.percentiles = percentiles;
				self.postMessage({ type: 'prob-bands', id: msg.id, quantiles: percentiles, bands });
			} catch (e) {
				sampleFailed('prob-bands', msg, e, held);
			}
		});
		return;
	}

	// Done with them. The reader has said so, and a sample is the one large
	// thing this worker keeps between runs: dropping the reference here is
	// what actually returns the memory, since the page's own copy is only the
	// bands and every question about the realisations is answered from here.
	// An engine holding them is told it may let go of them too.
	if (msg.type === 'prob-forget') {
		lastProb?.sample.forget();
		lastProb = null;
		return;
	}

	// The realisations sorted into categories, and everything redrawn over
	// the ones that are kept. See ../domain/categories.js.
	if (msg.type === 'prob-categories') {
		await inTurn(async () => {
			if (!lastProb || lastProb.id !== msg.id) {
				self.postMessage({ type: 'prob-categories', id: msg.id, gone: true });
				return;
			}
			const held = lastProb;
			try {
				const categories = categoriesOf({ simulation: { categories: msg.categories } });
				const { result } = held;
				const sorted = categories.length ? await sortInto(categories, held.sample) : null;
				const mask = sorted ? includeMask(categories, sorted.member) : null;
				const bands = await held.sample.bands(held.percentiles, mask);
				if (lastProb !== held) {
					self.postMessage({ type: 'prob-categories', id: msg.id, gone: true });
					return;
				}
				held.categories = categories;
				held.member = sorted?.member ?? null;
				held.mask = mask;
				self.postMessage({
					type: 'prob-categories', id: msg.id,
					screen: sorted ? {
						counts: sorted.counts, missing: sorted.missing, of: categories.map(sortsBy),
						kept: kept(mask, result.iterations),
					} : null,
					quantiles: held.percentiles,
					bands,
				});
			} catch (e) {
				sampleFailed('prob-categories', msg, e, held);
			}
		});
		return;
	}

	// One output at one time, as a distribution: the sorted column, so the
	// page can answer value-to-probability and back without asking again, and
	// the summary statistics over it. See ../domain/distribution.js.
	if (msg.type === 'prob-summary') {
		await inTurn(async () => {
			if (!lastProb || lastProb.id !== msg.id) {
				self.postMessage({ type: 'prob-summary', id: msg.id, gone: true });
				return;
			}
			const held = lastProb;
			try {
				const { result, mask } = held;
				const k = Number(msg.index);
				if (!result.outputs[k]) return;
				const times = result.t.length;
				const stride = strideOf(result, k);
				// The same three questions as What drove it: a time, where the
				// output peaks on average (`peak`), or each realisation's own peak
				// (`max`), which is no one time -- `at` is null then, and `peaks`
				// says when they fell. The two peaks read every realisation's
				// curve; a time reads one column.
				let at = null;
				let peaks = null;
				let sorted;
				if (msg.at === 'max') {
					const [values] = await held.sample.series([k]);
					const found = ownPeaks(values, stride, result.iterations, mask);
					sorted = sortedColumn(found.max, 1, result.iterations, 0);
					if (stride > 1) peaks = peakTimes(result.t, found.when);
				} else {
					if (msg.at === 'peak') {
						const [values] = await held.sample.series([k]);
						at = peakTime(values, stride, result.iterations, mask);
					} else {
						at = Math.min(times - 1, Math.max(0, Number(msg.at ?? times - 1)));
					}
					const [column] = await held.sample.columns([k], at);
					sorted = sortedColumn(column, 1, result.iterations, 0, mask);
				}
				if (lastProb !== held) {
					self.postMessage({ type: 'prob-summary', id: msg.id, gone: true });
					return;
				}
				const column = Float64Array.from(sorted);
				// A varied parameter carries the distribution it was drawn from,
				// so the dialog can lay that curve over the histogram. `screened`
				// says the categories have narrowed the realisations, which a
				// sample need not follow the curve through.
				const from = result.drawnFrom?.[k] ?? -1;
				self.postMessage({
					type: 'prob-summary', id: msg.id, index: k, at, peaks, t: result.t,
					summary: describeSample(sorted),
					column,
					of: result.iterations,
					spec: from >= 0 ? result.plan[from]?.spec ?? null : null,
					screened: !!mask,
				}, [column.buffer]);
			} catch (e) {
				sampleFailed('prob-summary', msg, e, held);
			}
		});
		return;
	}

	// What a Scene part colours its shapes by when it is drawn by the spread
	// (../ui/sceneview.js): each shape's series added up in every realisation,
	// over its volume for a picture of concentrations, and one statistic of
	// that sum at each time -- the mean, a percentile, or the chance of being
	// over a limit -- over the realisations the categories keep, as the bands
	// are. A shape is its own sum first and a statistic after: the median of a
	// shape is not the sum of its series' medians. Answered under the page's
	// `key` whatever happens, ok or not, as a reading is (`readingOf` in
	// ../ui/app.js).
	if (msg.type === 'scene-spread') {
		await inTurn(async () => {
			const refuse = (message) => self.postMessage({ type: 'scene-spread', id: msg.id, key: msg.key, ok: false, message });
			const gone = 'The realisations are no longer held: sample the spread again.';
			if (!lastProb || lastProb.id !== msg.id) {
				refuse(gone);
				return;
			}
			const held = lastProb;
			try {
				const { result, mask } = held;
				const times = result.t.length;
				const n = result.iterations;
				const shapes = (msg.shapes ?? []).map((s) => ({ ...s, ks: (s.ks ?? []).filter((k) => result.outputs[k]) }));
				const reads = shapes.reduce((sum, s) => sum + s.ks.length, 0) * n * times;
				if (reads > SPREAD_MOST) {
					throw new Error(`The spread on these shapes reads ${reads.toLocaleString('en')} numbers, more than `
						+ `${SPREAD_MOST.toLocaleString('en')}: choose one nuclide rather than all of them, or sample fewer realisations.`);
				}
				const values = [];
				for (const shape of shapes) {
					if (!shape.ks.length) continue;
					const sum = new Float64Array(n * times);
					for (let at = 0; at < shape.ks.length; at += SPREAD_BATCH) {
						const batch = shape.ks.slice(at, at + SPREAD_BATCH);
						const got = await held.sample.series(batch);
						if (lastProb !== held) {
							refuse(gone);
							return;
						}
						got.forEach((v, j) => addSeries(sum, v, n, times, strideOf(result, batch[j])));
					}
					overVolume(sum, shape.volume ?? null);
					values.push([shape.id, sampleStatistic(sum, times, n, msg, mask)]);
				}
				// Handed over, not copied: a curve a shape.
				self.postMessage({ type: 'scene-spread', id: msg.id, key: msg.key, ok: true, spread: { values } },
					values.map(([, v]) => v.buffer));
			} catch (e) {
				if (e?.gone && lastProb === held) lastProb = null;
				refuse(e?.gone ? gone : (e?.message ?? String(e)));
			}
		});
		return;
	}

	// Several outputs at one time, each as a histogram: what the Chart tab
	// draws in its distribution mode.
	//
	// `prob-summary` above answers the same question for *one* output and
	// carries the sorted column with it, because that dialog answers
	// value-to-probability from it without asking again. This one is for a
	// picture of several at once, so it sends the bins and not the column --
	// twelve columns of a thousand realisations is 96 kB of numbers nothing on
	// the page would read.
	if (msg.type === 'prob-hist') {
		await inTurn(async () => {
			if (!lastProb || lastProb.id !== msg.id) {
				self.postMessage({ type: 'prob-hist', id: msg.id, key: msg.key, gone: true });
				return;
			}
			const held = lastProb;
			try {
				const { result, mask } = held;
				const times = result.t.length;
				// "At the peak" is the peak of a curve, and a varied parameter has
				// none: it is the first series asked about that has one.
				const curve = (msg.indices ?? [0]).map(Number)
					.find((k) => result.outputs[k] && !result.flat?.[k]);
				let at;
				if (msg.at === 'peak') {
					if (curve === undefined) {
						at = times - 1;
					} else {
						const [values] = await held.sample.series([curve]);
						at = peakTime(values, times, result.iterations, mask);
					}
				} else {
					at = Math.min(times - 1, Math.max(0, Number(msg.at ?? times - 1)));
				}
				const ks = (msg.indices ?? []).map(Number).filter((k) => result.outputs[k]);
				const columns = await held.sample.columns(ks, at);
				if (lastProb !== held) {
					self.postMessage({ type: 'prob-hist', id: msg.id, key: msg.key, gone: true });
					return;
				}
				const samples = columns.map((c) => sortedColumn(c, 1, result.iterations, 0, mask));
				const items = ks.map((k, j) => {
					const sorted = samples[j];
					return {
						index: k,
						summary: describeSample(sorted),
						// How many bins and what they are spaced by are the
						// reader's, not this function's: the shape a sample
						// appears to have depends on both, and neither can be
						// guessed well for every output at once.
						histogram: histogram(sorted, msg.bins ?? null, msg.scale ?? 'auto'),
						curve: cumulativePoints(sorted),
						// How many of the sample are over each of the limits on it.
						over: (msg.limits?.[k] ?? []).map((v) => sorted.length - Math.round(probabilityOf(sorted, v) * sorted.length)),
					};
				});
				self.postMessage({
					type: 'prob-hist', id: msg.id, key: msg.key, at, t: result.t, items, of: result.iterations,
					// All of them in the same bins, for one picture of them together.
					together: samples.length > 1 ? histogramTogether(samples, msg.bins ?? null, msg.scale ?? 'auto') : null,
				});
			} catch (e) {
				sampleFailed('prob-hist', msg, e, held);
			}
		});
		return;
	}

	// The realisations themselves, paired: what a scatter plot is made of.
	//
	// `prob-summary` and `prob-hist` both answer with the column *sorted*,
	// because a distribution is a shape and the order is not part of it. A
	// scatter is the opposite: a point is one realisation's x against the same
	// realisation's y, and sorting either column destroys exactly the thing
	// being looked at. So this sends them in realisation order, screened the
	// same way everything else is, and the page pairs them by position.
	if (msg.type === 'prob-points') {
		await inTurn(async () => {
			if (!lastProb || lastProb.id !== msg.id) {
				self.postMessage({ type: 'prob-points', id: msg.id, key: msg.key, gone: true });
				return;
			}
			const held = lastProb;
			try {
				const { result, mask } = held;
				const times = result.t.length;
				const at = Math.min(times - 1, Math.max(0, Number(msg.at ?? times - 1)));
				// Which realisations every column agrees on, once: a point needs
				// both halves, so a realisation missing either is missing from all
				// of the series rather than from some.
				const rows = [];
				for (let i = 0; i < result.iterations; i++) {
					if (mask && !mask[i]) continue;
					rows.push(i);
				}
				const asked = [...new Set([msg.x, ...(msg.ys ?? [])].map(Number))].filter((k) => result.outputs[k]);
				const got = new Map();
				(await held.sample.columns(asked, at)).forEach((column, j) => got.set(asked[j], column));
				if (lastProb !== held) {
					self.postMessage({ type: 'prob-points', id: msg.id, key: msg.key, gone: true });
					return;
				}
				const take = (raw) => {
					const column = got.get(Number(raw));
					if (!column) return null;
					const out = new Float64Array(rows.length);
					for (let j = 0; j < rows.length; j++) out[j] = column[rows[j]];
					return out;
				};
				const x = take(msg.x);
				if (!x) { self.postMessage({ type: 'prob-points', id: msg.id, key: msg.key, gone: true }); return; }
				const ys = [];
				const move = [x.buffer];
				for (const k of msg.ys ?? []) {
					const v = take(k);
					if (!v) continue;
					ys.push({ index: Number(k), values: v });
					move.push(v.buffer);
				}
				// Which realisation each of them is: with some left out by a category
				// the third point need not be the third realisation.
				const realisations = Int32Array.from(rows);
				self.postMessage({
					type: 'prob-points', id: msg.id, key: msg.key, at, t: result.t, realisations,
					x: { index: Number(msg.x), values: x }, ys, of: result.iterations,
				}, [...move, realisations.buffer]);
			} catch (e) {
				sampleFailed('prob-points', msg, e, held);
			}
		});
		return;
	}

	// One realisation, run again as an ordinary run -- every series of it,
	// not only the ones the band kept. See `realisationOf`; solved in its
	// parts where a run of the model would be (`runReplaySplit`).
	if (msg.type === 'replay') {
		cancelled = false;
		const { id, project } = msg;
		try {
			// On the engine the page chose, held there as a run is.
			if (msg.engine) {
				try {
					await replayOnEngine(msg);
					return;
				} catch (e) {
					if (e.name !== 'NotOnThisEngine' || cancelled) throw e;
					self.postMessage({ type: 'loading', id, stage: 'engine-elsewhere', detail: msg.engine.name });
					msg.engine = null;
				}
			}
			self.postMessage({ type: 'loading', id, stage: 'building' });
			const started = Date.now();
			const r = realisationOf(project, {
				seed: msg.seed, iterations: msg.iterations, latin: msg.latin !== false,
				varied: msg.varied ?? null, tornado: msg.tornado ?? null,
			}, msg.index);
			const buildMs = Date.now() - started;
			// Solved in its parts at once where a run of the model would be
			// (`runSplitPlan`): on an assessment, about a minute where whole
			// it is several. Nothing it takes is kept as the model's timing:
			// its inputs are one realisation's, not the model's.
			const { plan, text } = runSplitPlan(msg, r.project, r.system, buildMs);
			let results = null;
			// Its outputs, listed and packed while its parts solved (`listMeanwhile`).
			let listed = null;
			if (plan.use) {
				self.postMessage({ type: 'loading', id, stage: 'solving' });
				try {
					const split = await runReplaySplit(id, r, plan, text);
					results = new Results({
						project: r.project, system: r.system, solution: split.solution,
						timing: { buildMs, solveMs: split.wallMs, totalMs: Date.now() - started },
					});
					listed = split.listed;
					plan.jobs = split.jobs;
					plan.wallMs = split.wallMs;
				} catch (e) {
					// Stopped is stopped; a split that did not add up is solved
					// whole instead, as a run's is.
					if (cancelled || e === STOPPED) throw new SolverError('Simulation aborted', 0);
					plan.use = false;
					plan.why = `tried, and solved whole instead: ${e.message ?? e}`;
				}
			}
			if (!results) {
				let lastPost = 0;
				letLastGo();
				results = run(r.project, {
					system: r.system,
					signal: { get aborted() { return cancelled; } },
					onStage: (stage) => self.postMessage({ type: 'loading', id, stage }),
					onProgress: (fraction, at) => {
						const now = Date.now();
						if (now - lastPost > 80) {
							lastPost = now;
							self.postMessage({ type: 'progress', id, fraction, at });
						}
					},
				});
				results.timing = { ...results.timing, buildMs, totalMs: Date.now() - started };
			}
			// Split or not, and why, for the status line and the log, as a run says it.
			results.stats = {
				...results.stats,
				split: {
					used: !!plan.use, mode: plan.mode, why: plan.why, predicted: plan.predicted ?? null,
					...(plan.use ? {
						parts: plan.parts, workers: plan.workers ?? plan.bins.length, jobs: plan.jobs, wallMs: plan.wallMs,
						...(plan.apart ? { apart: true } : {}),
					} : {}),
				},
			};
			const outputs = listed?.outputs ?? results.outputs();
			last = { id, results, outputs, rev: msg.rev ?? null };
			postDone({
				type: 'done', id,
				replayed: {
					index: r.index, iterations: r.iterations, seed: msg.seed,
					tornado: !!msg.tornado,
					// Which input was where, of a tornado's: the page's own words.
					of: msg.of ?? null,
					values: r.values,
				},
				payload: donePayload(results, outputs, listed?.byBlock ?? null),
			}, results);
		} catch (e) {
			if (cancelled) return;
			postError(id, e);
		}
		return;
	}

	// A tornado: every varying input swung on its own, low and high, with the
	// rest held. The same pool, the same Stop, and the table is read out of
	// the result the way a category reads a series -- so it can be asked again
	// for another output or another time without running anything.
	if (msg.type === 'tornado') {
		cancelled = false;
		const { id } = msg;
		try {
			self.postMessage({ type: 'loading', id, stage: 'building' });
			const result = await designHere({ ...msg, tornado: msg.tornado ?? { low: 0.05, high: 0.95 } });
			if (!result) return;
			lastTornado = { id, result };
			self.postMessage({
				type: 'tornado', id,
				outputs: describeOutputs(result),
				t: result.t,
				points: result.iterations,
				stats: result.stats,
				table: tornadoTable(result, openedOn(result, msg), msg.stat ?? 'max', msg.at ?? 0),
			});
		} catch (e) {
			if (e === STOPPED || cancelled) return;
			postError(id, e);
		}
		return;
	}

	// A global sensitivity design: the same pool and the same Stop as a
	// tornado, and a table read out of the runs, which can be asked again for
	// another output or another reading without running anything.
	if (msg.type === 'gsa') {
		cancelled = false;
		const { id } = msg;
		try {
			self.postMessage({ type: 'loading', id, stage: 'building' });
			const result = await designHere({ ...msg });
			if (!result) return;
			lastGsa = { id, result };
			self.postMessage({
				type: 'gsa', id,
				outputs: describeOutputs(result),
				t: result.t,
				points: result.iterations,
				stats: result.stats,
				answer: gsaAnswer(result, openedOn(result, msg), msg.stat ?? 'max', msg.at ?? 0),
			});
		} catch (e) {
			if (e === STOPPED || cancelled) return;
			postError(id, e);
		}
		return;
	}

	// A sweep: one or two parameters, each at a row of values. The same pool
	// and the same Stop again, and the answer for another output, another
	// reading or the curves themselves is read out of the runs.
	if (msg.type === 'sweep') {
		cancelled = false;
		const { id } = msg;
		try {
			self.postMessage({ type: 'loading', id, stage: 'building' });
			const result = await designHere(msg);
			if (!result) return;
			// Not one run came through, the model at its own values among them.
			if (result.stats.failed >= result.iterations) {
				throw new Error(`None of the ${result.iterations} runs finished. The first of them, ${result.stats.trouble[0] ?? ''}`);
			}
			lastSweep = { id, result };
			self.postMessage({
				type: 'sweep', id,
				outputs: describeOutputs(result),
				t: result.t,
				points: result.iterations,
				stats: result.stats,
				answer: firstSweepAnswer(result, msg),
			});
		} catch (e) {
			if (e === STOPPED || cancelled) return;
			postError(id, e);
		}
		return;
	}

	if (msg.type === 'sweep-table') {
		if (!lastSweep || lastSweep.id !== msg.id) {
			self.postMessage({ type: 'sweep-table', id: msg.id, gone: true });
			return;
		}
		try {
			self.postMessage({ type: 'sweep-table', id: msg.id, answer: sweepAnswer(lastSweep.result, msg) });
		} catch (e) {
			questionFailed(msg, e);
		}
		return;
	}

	if (msg.type === 'gsa-table') {
		if (!lastGsa || lastGsa.id !== msg.id) {
			self.postMessage({ type: 'gsa-table', id: msg.id, gone: true });
			return;
		}
		try {
			self.postMessage({
				type: 'gsa-table', id: msg.id,
				answer: gsaAnswer(lastGsa.result, msg.index ?? 0, msg.stat ?? 'max', msg.at ?? 0),
			});
		} catch (e) {
			questionFailed(msg, e);
		}
		return;
	}

	if (msg.type === 'tornado-table') {
		if (!lastTornado || lastTornado.id !== msg.id) {
			self.postMessage({ type: 'tornado-table', id: msg.id, gone: true });
			return;
		}
		try {
			self.postMessage({
				type: 'tornado-table', id: msg.id,
				table: tornadoTable(lastTornado.result, msg.index ?? 0, msg.stat ?? 'max', msg.at ?? 0),
			});
		} catch (e) {
			questionFailed(msg, e);
		}
		return;
	}

	// dy/dp: the states and their sensitivities in one solve. Here rather than
	// on the page for the reason every solve is -- it augments the state vector
	// by one copy per parameter, so it is the largest integration the model
	// ever does.
	// The generated Jacobian against finite differences of the generated
	// derivative. Here rather than on the page because it is two evaluations of
	// the whole model per column: nothing on a bundled example, and minutes on
	// an assessment, which is exactly the model somebody wants to check.
	// The picture: the sparsity pattern, which is structural and costs the
	// build and nothing else. Separate from the check below because it is the
	// half somebody opening the view wants immediately.
	if (msg.type === 'jacobian-pattern') {
		const { id, project } = msg;
		try {
			const system = systemForJacobian(project, msg.rev);
			self.postMessage({ type: 'jacobian-pattern', id, report: jacobianPattern(project, { system }) });
		} catch (e) {
			questionFailed(msg, e);
		}
		return;
	}

	// The check: an evaluation of the whole model per colour group and per
	// sampled column, at four states. Seconds on an assessment, so it reports
	// how far along it is.
	if (msg.type === 'jacobian-check') {
		const { id, project } = msg;
		try {
			const system = systemForJacobian(project, msg.rev);
			let lastPost = 0;
			const report = checkJacobian(project, {
				system,
				onProgress: (done, total) => {
					const now = Date.now();
					if (now - lastPost > 100) {
						lastPost = now;
						self.postMessage({ type: 'jacobian-progress', id, fraction: done / total });
					}
				},
			});
			self.postMessage({ type: 'jacobian-check', id, report });
		} catch (e) {
			questionFailed(msg, e);
		}
		return;
	}

	// Where the inventory went: one nuclide's account over the run this worker
	// holds -- what each compartment held and what each route carried -- worked
	// out from its states by the derivative's own arithmetic. See
	// ../sim/flows.js. For the run on show and no other, as `columns` is.
	if (msg.type === 'flows') {
		try {
			if (!last || last.id !== msg.id) throw new Error('The run on show is no longer held here: run it again.');
			// Worked out where the run is held, as the holdings are.
			const family = msg.family ?? null;
			const account = await readHeld(last, 'account', { family }, (r) => flowAccount(r, { family }));
			// Handed over rather than copied: on an assessment the account is a
			// thousand places and five thousand routes over every output time,
			// tens of megabytes, built here a moment ago and not kept.
			const buffers = [...account.places.map((p) => p.series.buffer), ...account.links.map((l) => l.cum.buffer)];
			self.postMessage({ type: 'flows', id: msg.id, seq: msg.seq ?? null, ok: true, account }, buffers);
		} catch (e) {
			self.postMessage({ type: 'flows', id: msg.id, seq: msg.seq ?? null, ok: false, message: e.message ?? String(e) });
		}
		return;
	}

	// The run on the diagram: what every block holds of one nuclide and what
	// every line carries of it, at each output time of the run this worker
	// holds, by the reading of the model the account above is made from. See
	// `heldAndCarried` in ../sim/flows.js. For the run on show and no other.
	if (msg.type === 'holdings') {
		try {
			if (!last || last.id !== msg.id) throw new Error('The run on show is no longer held here: run it again.');
			// Worked out where the run is held: an engine that holds it answers, and
			// only what the diagram reads comes over, not every state of the run.
			const family = msg.family ?? null;
			const holdings = await readHeld(last, 'holdings', { family }, (r) => heldAndCarried(r, { family }));
			// Handed over, as the account is: a series for each of an
			// assessment's thousand blocks and its thousands of lines.
			const buffers = [...holdings.held, ...holdings.carried].map((e) => e.series.buffer);
			self.postMessage({ type: 'holdings', id: msg.id, seq: msg.seq ?? null, ok: true, holdings }, buffers);
		} catch (e) {
			self.postMessage({ type: 'holdings', id: msg.id, seq: msg.seq ?? null, ok: false, message: e.message ?? String(e) });
		}
		return;
	}

	// A chain by place: what each compartment of a transport, or each cell of
	// a far-field path, holds of one nuclide at each output time of the run
	// this worker holds. See `chainProfile` in ../sim/profiles.js. For the run
	// on show and no other; `key` is the asker's own name for the question.
	if (msg.type === 'profile') {
		try {
			if (!last || last.id !== msg.id) throw new Error('The run on show is no longer held here: run it again.');
			// Worked out where the run is held, as the holdings are.
			const asked = { chain: msg.chain ?? null, nuclide: msg.nuclide ?? null };
			const profile = await readHeld(last, 'profile', asked, (r) => chainProfile(r, asked));
			// Handed over, not copied: megabytes for a path of many cells.
			const buffers = [profile.values.buffer, ...(profile.depth ? [profile.depth.buffer] : [])];
			self.postMessage({ type: 'profile', id: msg.id, key: msg.key, ok: true, profile }, buffers);
		} catch (e) {
			self.postMessage({ type: 'profile', id: msg.id, key: msg.key, ok: false, message: e.message ?? String(e) });
		}
		return;
	}

	// What moves between the shapes of a scene: for one nuclide, or all of
	// them, what the model's transfers carry from what one shape shows to what
	// another does, at each output time of the run this worker holds. See
	// ../sim/sceneflows.js. For the run on show and no other, as `profile` is.
	if (msg.type === 'scene-flows') {
		try {
			if (!last || last.id !== msg.id) throw new Error('The run on show is no longer held here: run it again.');
			// Worked out where the run is held, as the holdings are.
			const asked = { shapes: msg.shapes ?? [], nuclide: msg.nuclide ?? null };
			const flows = await readHeld(last, 'scene-flows', asked, (r) => sceneFlows(r, asked));
			// Handed over, not copied: an arrow a pair of shapes at every output time.
			const buffers = flows.arrows.map((a) => a.series.buffer);
			self.postMessage({ type: 'scene-flows', id: msg.id, key: msg.key, ok: true, flows }, buffers);
		} catch (e) {
			self.postMessage({ type: 'scene-flows', id: msg.id, key: msg.key, ok: false, message: e.message ?? String(e) });
		}
		return;
	}

	// Is the run on show resolved? The run, handed here as the archive a save
	// writes of it, solved again with its tolerances a hundred times tighter
	// at its own output times and set against itself state by state: see
	// ../sim/checkrun.js. In a worker of its own, which Stop terminates
	// without touching the one that holds the run on show.
	if (msg.type === 'check-run') {
		cancelled = false;
		const { id } = msg;
		try {
			self.postMessage({ type: 'check-run-progress', id, stage: 'building', fraction: 0 });
			const held = restoreRun(msg.project, msg.data);
			msg.data = null;
			if (isScipySolver(held.project.simulation.solver) && !scipyReady()) {
				await loadScipy({
					onProgress: (stage) => self.postMessage({ type: 'check-run-progress', id, stage, fraction: 0 }),
				});
			}
			let lastPost = 0;
			const report = checkRun(held, (model) => run(model, {
				signal: { get aborted() { return cancelled; } },
				onStage: (stage) => self.postMessage({ type: 'check-run-progress', id, stage, fraction: 0 }),
				onProgress: (fraction, at) => {
					const now = Date.now();
					if (now - lastPost > 80) {
						lastPost = now;
						self.postMessage({ type: 'check-run-progress', id, stage: 'solving', fraction, at });
					}
				},
			}));
			self.postMessage({ type: 'check-run', id, ok: true, report });
		} catch (e) {
			self.postMessage({
				type: 'check-run', id, ok: false,
				name: e.name ?? 'Error', message: e.message ?? String(e),
			});
		}
		return;
	}

	// The problems the installation is verified with (../domain/verification.js),
	// solved here or by the engine the window named, each told of as it is begun
	// and as it is done. In a worker of its own, as the careful run above.
	if (msg.type === 'verify') {
		cancelled = false;
		const { id } = msg;
		const tell = (what) => self.postMessage({ type: 'verify-progress', id, ...what });
		try {
			await verifyAll({
				how: msg.engine ? solvedOnEngine(msg) : solvedHere(),
				onStart: (problem, k, n) => tell({ k, n, begun: problem.id }),
				onProblem: (done, k, n) => tell({ k: k + 1, n, done }),
			});
			self.postMessage({ type: 'verify', id, ok: true });
		} catch (e) {
			self.postMessage({ type: 'verify', id, ok: false, name: e.name ?? 'Error', message: e.message ?? String(e), hint: e.hint ?? null });
		}
		return;
	}

	// How well the values a calibration on an engine found are known: the
	// engine reports the values, and the precision is worked out here, at
	// them, as a calibration here works it out after its search.
	if (msg.type === 'calibration-precision') {
		cancelled = false;
		const { id, project } = msg;
		try {
			self.postMessage({ type: 'loading', id, stage: 'building' });
			const precision = calibrationPrecision(project, {
				targets: msg.targets,
				variables: msg.variables,
				values: msg.values,
				signal: { get aborted() { return cancelled; } },
			});
			if (cancelled) throw Object.assign(new Error('Stopped.'), { name: 'Cancelled' });
			if (!precision) throw new Error('The model did not run at the values found.');
			self.postMessage({ type: 'calibration-precision', id, ok: true, precision });
		} catch (e) {
			self.postMessage({
				type: 'calibration-precision', id, ok: false,
				name: e.name ?? 'Error', message: e.message ?? String(e),
			});
		}
		return;
	}

	// Solving for the parameter values that put the endpoints where somebody
	// says they should be. Every evaluation is a whole integration, so this is
	// the one question that can take minutes -- it reports after each one and
	// stops on the same flag every run does.
	if (msg.type === 'optimise') {
		cancelled = false;
		const { id, project } = msg;
		try {
			// On the engine the page chose -- or here, where that engine does
			// not calibrate.
			if (msg.engine) {
				try {
					const result = await calibrateOnEngine(msg);
					self.postMessage({ type: 'optimise', id, ok: true, result });
					return;
				} catch (e) {
					if (e.name !== 'NotOnThisEngine' || cancelled) throw e;
					self.postMessage({ type: 'loading', id, stage: 'engine-elsewhere', detail: msg.engine.name });
				}
			}
			self.postMessage({ type: 'loading', id, stage: 'building' });
			let lastPost = 0;
			const result = calibrate(project, {
				targets: msg.targets,
				variables: msg.variables,
				method: msg.method,
				maxEvals: msg.maxEvals,
				seed: msg.seed,
				signal: { get aborted() { return cancelled; } },
				onProgress: (p) => {
					const now = Date.now();
					// Every evaluation is reported, but not every one is sent:
					// a fast model is thousands a second and the page can draw
					// twelve. The *best* is carried on each one that goes, so
					// nothing that matters is thinned away.
					if (now - lastPost < 80) return;
					lastPost = now;
					self.postMessage({ type: 'optimise-progress', id, ...p });
				},
			});
			self.postMessage({ type: 'optimise', id, ok: true, result });
		} catch (e) {
			self.postMessage({
				type: 'optimise', id, ok: false,
				name: e.name ?? 'Error', message: e.message ?? String(e),
			});
		}
		return;
	}

	// What a model can be asked to vary: every parameter slot, whether or not
	// it carries a distribution.
	if (msg.type === 'variables') {
		try {
			self.postMessage({ type: 'variables', id: msg.id, ok: true,
				variables: variablesOf(msg.project) });
		} catch (e) {
			self.postMessage({ type: 'variables', id: msg.id, ok: false,
				name: e.name ?? 'Error', message: e.message ?? String(e) });
		}
		return;
	}

	if (msg.type === 'local-sensitivity') {
		cancelled = false;
		const { id, project } = msg;
		try {
			// On the engine the page chose -- or here, where that engine does
			// not integrate dy/dp, which the bar says.
			if (msg.engine) {
				try {
					self.postMessage(await sensitivityOnEngine(msg));
					return;
				} catch (e) {
					if (e.name !== 'NotOnThisEngine' || cancelled) throw e;
					self.postMessage({ type: 'loading', id, stage: 'engine-elsewhere', detail: msg.engine.name });
				}
			}
			self.postMessage({ type: 'loading', id, stage: 'building' });
			let lastPost = 0;
			const r = runSensitivity(project, {
				parameters: msg.parameters,
				signal: { get aborted() { return cancelled; } },
				// The run's clock comes with the fraction now that the solve is a
				// run: see `equations` in ../sim/runner.js.
				onProgress: (fraction, at) => {
					const now = Date.now();
					if (now - lastPost > 80) {
						lastPost = now;
						self.postMessage({ type: 'progress', id, fraction, at: at ?? null });
					}
				},
			});
			// Elasticities rather than raw derivatives: `dy/dp` carries the
			// units of both and cannot be compared between two parameters, and
			// comparing them is the whole question.
			//
			// One per state, named as the chart names it. `r.y` and each block
			// of `r.sens` are per *state* -- a row per nuclide of a compartment
			// -- and this used to walk `r.states`, which is per *block*: on a
			// model indexed by nuclide the Geosphere label went on the
			// Repository's second nuclide, and most states were never shown.
			// Machinery (a far-field path's cells, a running mean's integral,
			// the mass balance) is left out, as the chart leaves it out.
			const which = r.series.filter((s) => !s.hidden
				&& (!msg.states?.length || msg.states.includes(s.label) || msg.states.includes(s.block)));
			self.postMessage({
				type: 'local-sensitivity',
				id,
				t: r.t,
				chosen: r.chosen,
				stats: r.stats,
				states: which.map((s) => ({
					name: s.label,
					y: r.y[s.offset],
					sens: r.sens.map((block) => block[s.offset]),
					elasticity: r.sens.map((block, j) => elasticity(r.y[s.offset], block[s.offset], r.chosen[j].value)),
				})),
			});
		} catch (e) {
			postError(id, e);
		}
		return;
	}

	// Which inputs drove one output, from the sample the last probabilistic run
	// drew. Computed here and on request rather than with the run: it is a pass
	// per output time over every input, and the page asks about one series at a
	// time.
	if (msg.type === 'sensitivity') {
		// Answered, even when the answer is "that sample is gone". A silent
		// `return` here left the page waiting for a reply it had no way to
		// know would never come, and the button that asked did nothing at
		// all -- the same shape as the export that used to sit on a
		// `columns` batch nobody was going to send.
		await inTurn(async () => {
			if (!lastProb || lastProb.id !== msg.id) {
				self.postMessage({ type: 'sensitivity', id: msg.id, gone: true });
				return;
			}
			const held = lastProb;
			try {
				const r = held.result;
				const k = Number(msg.index);
				if (!r.outputs[k]) return;
				// Every realisation's curve of it: the peaks and the shapes over
				// time read them, as well as the column at the time asked.
				const [values] = await held.sample.series([k]);
				if (lastProb !== held) {
					self.postMessage({ type: 'sensitivity', id: msg.id, gone: true });
					return;
				}
				const times = r.t.length;
				// A varied parameter is read at its one time, and its curves are
				// that one number across the times. The page does not ask about
				// one -- they are not in the dialog's list -- but a stale index can.
				const stride = strideOf(r, k);
				const { mask } = held;
				// `at: 'peak'` is "wherever this output is largest on average",
				// which is the time a reader means by "at the peak" and could not
				// pick out of a list of four hundred. Worked out here, from every
				// realisation of this one series: the mean over the realisations
				// at each time, and the time that maximises it.
				//
				// `at: 'max'` is each realisation's own peak instead: not a time of
				// the matrix at all but a column of its own, one number per
				// realisation, which every measure below reads in place of a time's
				// column. `at` is then null, and `peaks` says when they fell.
				const own = msg.at === 'max';
				const at = own ? null
					: msg.at === 'peak'
						? peakTime(values, stride, r.iterations, mask)
						: Math.min(times - 1, Math.max(0, Number(msg.at ?? times - 1)));
				// What the table reads: `read[i * across + a]` for realisation i.
				let read = values;
				let across = stride;
				let a = own ? 0 : timeIn(r, k, at);
				let peaks = null;
				if (own) {
					const found = ownPeaks(values, stride, r.iterations, mask);
					read = found.max;
					across = 1;
					a = 0;
					// A varied parameter is one number, and "when" it peaks means nothing.
					if (stride > 1) peaks = peakTimes(r.t, found.when);
				}
				// Which sampled inputs the analysis is over: those the reader chose,
				// or all of them. The table ranks only these, the regression is
				// fitted to only these, and the distribution measures are of these.
				// `use[j]` is the sample column of the j-th, and the rows keep the
				// sample's own numbering.
				const use = chosenInputs(msg.inputs, r.samples.length);
				const pool = use.map((c) => r.samples[c]);
				const rows = ranked(pool, read, across, r.iterations, a,
					{ most: msg.most ?? 20, mask }).map((row) => ({ ...row, k: use[row.k] }));
				const posOf = new Map(use.map((c, j) => [c, j]));
				// The over-time shape for the few that matter, which is the chart
				// Ecolego draws: an input that governs the first century and not
				// the next ten thousand years is a thing one number cannot say.
				const curves = rows.slice(0, 6).map((row) => ({
					k: row.k,
					y: spread(overTime(r.samples[row.k], values, stride, r.iterations, { mask }), times),
				}));
				// The regression family and the first-order index, at this time.
				// One inverse of a (K+1)-wide matrix; on the largest sample here
				// (617 inputs) that is under a second, and it is done for the time
				// on screen rather than for all of them. Past a few thousand
				// inputs it is declined rather than attempted.
				let measures = null;
				const translate = TRANSLATIONS.has(msg.translate) ? msg.translate : 'none';
				if (pool.length <= 3000 && pool.length) {
					const y = new Float64Array(r.iterations);
					for (let i = 0; i < r.iterations; i++) y[i] = read[i * across + a];
					const reg = regressionMeasures(pool, y, { translate, mask });
					measures = {
						ok: reg.ok, used: reg.used, r2: reg.r2, translate,
						dropped: reg.dropped ?? 0,
						src: rows.map((row) => reg.src[posOf.get(row.k)]),
						b: rows.map((row) => reg.b[posOf.get(row.k)]),
						pcc: rows.map((row) => reg.pcc[posOf.get(row.k)]),
						s1: rows.map((row) => firstOrderIndex(r.samples[row.k], y, { mask })),
					};
				}
				const distribution = msg.family === 'distribution'
					? distributionMeasures(r, read, across, a, rows, mask, { translate, use }) : null;
				self.postMessage({
					type: 'sensitivity',
					id: msg.id,
					index: k,
					at,
					peaks,
					t: r.t,
					rows: rows.map((row) => ({
						...row,
						name: r.plan[row.k].name,
						where: Object.values(r.plan[row.k].index ?? {}),
					})),
					curves,
					measures,
					distribution,
					kept: kept(mask, r.iterations),
					// Every input the sample varies, for the dialog to choose from,
					// and how many of them this answer is over.
					sampled: r.plan.map((e, c) => ({ k: c, name: e.name, where: Object.values(e.index ?? {}) })),
					using: use.length,
				});
			} catch (e) {
				sampleFailed('sensitivity', msg, e, held);
			}
		});
		return;
	}

	// What a probabilistic result holds, for several series at once, in the
	// shape a result file wants: every run of them, their mean, or one named
	// run.
	//
	// Answered here rather than on the page because of what it saves. The mean
	// of fifty series over a thousand realisations is fifty columns of four
	// hundred numbers; the matrix those came from is fifty thousand of them.
	// Sending the matrix so the page could average it would move a thousand
	// times what the answer weighs.
	//
	// For the matrix itself there are two changes, both also about size. It is
	// stored one iteration at a time -- `v[i * times + j]` -- and a result file
	// stores it one *time* at a time, realisations fastest, so it is
	// transposed; and it is narrowed to float32, which halves what crosses and
	// what is then held while the file is built. Doing either after the copy
	// would mean holding both.
	if (msg.type === 'prob-matrix') {
		await inTurn(async () => {
			if (!lastProb || lastProb.id !== msg.id) {
				self.postMessage({ type: 'prob-matrix', id: msg.id, key: msg.key, indices: [], matrices: [],
					gone: true });
				return;
			}
			const held = lastProb;
			try {
				const { result } = held;
				const times = result.t.length;
				const iterations = result.iterations;
				const indices = (Array.isArray(msg.indices) ? msg.indices : [])
					.filter((k) => Number.isInteger(k) && k >= 0 && k < result.outputs.length);
				const want = msg.want ?? 'all';
				// Clamped rather than refused: a realisation number is a thing
				// somebody typed, and the run it names either exists or the nearest
				// one that does is what they meant.
				const one = want === 'all' || want === 'mean'
					? -1
					: Math.min(iterations - 1, Math.max(0, Math.round(Number(want)) || 0));
				// A varied parameter goes out in the shape every other series does,
				// its one value per realisation at every time: the table of every
				// realisation reads it so. A file does not want that for anything
				// that cannot change over the run (`compact`): one row, the value
				// each realisation had, which is what it writes -- see
				// ../io/resultfile.js.
				const flat = (k) => !!result.flat?.[k];
				const still = (k) => flat(k) || result.outputs[k]?.timeDependent === false;
				const row = (k, v) => {
					const stride = strideOf(result, k);
					const out = new Float32Array(iterations);
					for (let i = 0; i < iterations; i++) out[i] = v[i * stride];
					return out;
				};
				let matrices;
				if (want === 'all' || want === 'mean') {
					// Every realisation of each series, a batch at a time where an
					// engine holds them, so that what is fetched and not yet
					// narrowed stays a fraction of the answer.
					matrices = [];
					for (const batch of batchesOf(result, indices)) {
						const got = await held.sample.series(batch);
						batch.forEach((k, j) => {
							const v = got[j];
							if (want === 'mean') {
								matrices.push(flat(k) ? spread(meanOf(v, 1, iterations), times) : meanOf(v, times, iterations));
							} else {
								matrices.push(msg.compact && still(k) ? row(k, v)
									: flat(k) ? acrossTimes(v, times, iterations)
										: timeMajor(v, times, iterations));
							}
						});
					}
				} else {
					const got = await held.sample.realisation(indices, one);
					matrices = indices.map((k, j) => (flat(k) ? new Float64Array(times).fill(got[j][0]) : got[j]));
				}
				if (lastProb !== held) {
					self.postMessage({ type: 'prob-matrix', id: msg.id, key: msg.key, indices: [], matrices: [], gone: true });
					return;
				}
				self.postMessage(
					{ type: 'prob-matrix', id: msg.id, key: msg.key, indices, matrices, times, iterations,
						want, realisation: one },
					matrices.map((m) => m.buffer),
				);
			} catch (e) {
				sampleFailed('prob-matrix', msg, e, held, { indices: [], matrices: [], gone: true });
			}
		});
		return;
	}

	// The same model solved again, when the part of it that decides the states
	// has not changed.
	//
	// `Results` keeps the trajectory and nothing else: every expression, flux
	// and parameter series is worked out from `(t, y)` when the page asks for
	// it. So an edit that cannot move `y(t)` -- a dose read off a well
	// concentration, a parameter only that dose reads -- needs the system
	// rebuilt, because the generated code has changed, and does not need a
	// single step taken. The page decides whether that holds; see
	// `integrationFingerprint`. Here the check is structural and hard: if the
	// state layout has moved at all, the old rows are not rows of this system
	// and the answer is a full run.
	// --- saving a run to a file, and reading one back ----------------------
	//
	// The states live here, not on the page: a run keeps `(t, y)` and the page
	// holds only the columns it has asked for. So the file is written from
	// here, and opening one restores it here -- which is also what makes the
	// reopened run a *live* one, answering for any series later, exactly as a
	// fresh solve does.

	if (msg.type === 'dataset') {
		// For the run the page is looking at, and no other -- the same rule
		// `columns` follows, and for the same reason.
		if (!last || last.id !== msg.id) {
			self.postMessage({ type: 'dataset', id: msg.id, ok: false, gone: true });
			return;
		}
		try {
			// Every state goes into the archive: one an engine holds comes here
			// first.
			const held = last;
			if (held.results.onEngine) await materialize(held);
			if (last !== held) {
				self.postMessage({ type: 'dataset', id: msg.id, ok: false, gone: true });
				return;
			}
			// The page sends the model, and refuses to ask at all unless it is
			// the model this run was made from -- so what goes into the archive
			// is the editor's own text, layout and colours included, rather
			// than the normalised `Project` this worker happens to hold.
			const parts = datasetEntries({
				project: msg.project,
				results: held.results,
				inner: msg.inner ?? 'model.json',
				stamp: msg.stamp ?? null,
				log: Array.isArray(msg.log) ? msg.log : null,
			});
			// Handed over rather than copied: the trajectory of a large model
			// is eighty megabytes, and structured-cloning it to the page only
			// to write it into a file would double that for no reason. The
			// buffers are this worker's own -- built a line ago by
			// `datasetEntries` -- so nothing here is left detached.
			self.postMessage({ type: 'dataset', id: msg.id, ok: true, parts },
				parts.map((e) => e.bytes.buffer));
		} catch (e) {
			self.postMessage({
				type: 'dataset', id: msg.id, ok: false,
				why: e.message ?? String(e),
			});
		}
		return;
	}

	// The probabilistic run as the entries of an archive, for Save → Model with
	// results: the sample this worker holds, by its id, or a refusal rather
	// than a file quietly missing what it was saved for. Asked apart from the
	// run beside it, which may have been solved on the page.
	if (msg.type === 'sample-entries') {
		await inTurn(async () => {
			const gone = 'The probabilistic run is no longer held. Run it again, or save without it.';
			if (!lastProb || lastProb.id !== msg.id) {
				self.postMessage({ type: 'sample-entries', id: msg.id, ok: false, why: gone });
				return;
			}
			const held = lastProb;
			try {
				// Without its series where an engine holds the sample and the
				// page has serve.py take them from there (`series: false`): its
				// realisations not brought here to be sent back. Otherwise every
				// buffer a new one, so they can be handed over and the sample
				// stays to be asked about -- fetched first, where an engine holds it.
				const there = msg.series === false && held.sample.onEngine;
				const parts = await held.sample.entries({
					stamp: msg.stamp ?? null, drawn: msg.drawn ?? null, ...(there ? { series: false } : {}),
				});
				self.postMessage({
					type: 'sample-entries', id: msg.id, ok: true, parts, engine: there ? held.sample.handle.job : null,
				}, parts.filter((e) => e.bytes).map((e) => e.bytes.buffer));
			} catch (e) {
				if (e.gone && lastProb === held) lastProb = null;
				self.postMessage({ type: 'sample-entries', id: msg.id, ok: false, why: e.gone ? gone : e.message ?? String(e) });
			}
		});
		return;
	}

	// The run on show kept beside the next ones where its engine holds it: the
	// engine keeps it under an id of its own, and a worker beside this one holds
	// it as this one does -- its series asked of the engine -- so nothing of it
	// comes over. A run no engine holds, or a server from before this, answers
	// `here`, and the page writes the run out instead, as Save with results does.
	if (msg.type === 'keep-on-engine') {
		const { id } = msg;
		try {
			if (!last || last.id !== id) throw new Error('The run on show is no longer held here: run it again.');
			const results = last.results;
			const kept = results.onEngine && results.engineData ? await results.keepBeside() : null;
			if (!kept) {
				self.postMessage({ type: 'keep-on-engine', id, ok: false, here: true });
				return;
			}
			self.postMessage({
				type: 'keep-on-engine', id, ok: true, handle: { ...results.handle, job: kept }, data: results.engineData,
			});
		} catch (e) {
			self.postMessage({ type: 'keep-on-engine', id, ok: false, message: e.message ?? String(e) });
		}
		return;
	}

	// A run an engine keeps beside the run on show, held here as the page's own
	// worker holds one: without its states, its series asked of the engine.
	if (msg.type === 'open-engine-run') {
		cancelled = false;
		const { id, project, data, handle } = msg;
		try {
			const results = restoreOnEngine(project, data, handle);
			results.timing = { ...(data.meta.timing ?? {}), opened: true, engine: handle.engine.name };
			const outputs = results.outputs();
			last = { id, results, outputs, rev: null, engine: handle.engine.name };
			postDone({
				type: 'done', id, opened: true,
				payload: { ...donePayload(results, outputs), engine: handle.engine.name, engineRun: handle.job },
				log: Array.isArray(data.meta.log) ? data.meta.log : null,
			}, results);
		} catch (e) {
			postError(id, e);
		}
		return;
	}

	if (msg.type === 'open-dataset') {
		cancelled = false;
		await openHere(msg, msg.data);
		return;
	}

	// A results file whose model the page has opened, and whose run, and the
	// sample beside it, the page did not read: opened by the engine the page
	// chose, where it can, and read here where it cannot.
	if (msg.type === 'open-file') {
		cancelled = false;
		try {
			if (msg.engine && await openOnEngine(msg)) return;
		} catch (e) {
			postOpenFailed(msg.id, e);
			return;
		}
		let data;
		try {
			self.postMessage({ type: 'loading', id: msg.id, stage: 'building' });
			data = readDataset(await unzip(await msg.file.arrayBuffer()));
			if (!data) throw new Error('The file holds a model and no run.');
		} catch (e) {
			postOpenFailed(msg.id, e);
			return;
		}
		await openHere(msg, data);
		return;
	}

	if (msg.type === 're-evaluate') {
		cancelled = false;
		const { id, project } = msg;
		try {
			// Those of the run it was asked over, and no other's: one that the
			// page has turned its back on may be what is held here.
			if (!last || last.id !== msg.of) { self.postMessage({ type: 'reused', id, ok: false, why: 'nothing kept' }); return; }
			// An edit is worked out over the states where they are: an engine
			// holding the run works it out there. One that cannot sends the
			// states, and it is worked out here.
			if (last.results.onEngine) {
				const held = last;
				if (await reevaluateOnEngine(msg, held)) return;
				if (last !== held) { self.postMessage({ type: 'reused', id, ok: false, why: 'nothing kept' }); return; }
				self.postMessage({ type: 'loading', id, stage: 'engine-receiving', detail: held.engine });
				await materialize(held);
				if (last !== held) { self.postMessage({ type: 'reused', id, ok: false, why: 'nothing kept' }); return; }
			}
			self.postMessage({ type: 'loading', id, stage: 'building' });
			const started = Date.now();
			const kept = last.results;
			const system = buildSystem(new Project(project));
			// The same refusal the page makes, from the other side. A block that
			// remembers accumulates its history *during* the integration, and a
			// system built fresh has none -- so its peak, its mean-from-a-year
			// and its value-a-century-ago would all be answered from an empty
			// history. Checked against what was built rather than what the
			// model said, which is the point of doing it again here.
			if (system.memory?.length || kept.system.memory?.length) {
				self.postMessage({ type: 'reused', id, ok: false, why: 'the model remembers' });
				return;
			}
			const was = stateSignature(kept.system);
			const now = stateSignature(system);
			if (was !== now) {
				// Not an error: the page's test is over the model and this one
				// is over what the model built into, and the second is the one
				// that decides. Reported so the page can run properly instead.
				self.postMessage({ type: 'reused', id, ok: false, why: 'the states moved' });
				return;
			}
			const results = new Results({
				project: new Project(project),
				system,
				solution: { t: kept.t, y: kept.y, stats: kept.stats },
				timing: { ...kept.timing, buildMs: Date.now() - started, reused: true },
			});
			const outputs = results.outputs();
			// The states are still whichever engine's solved them, and the
			// footer says so: only the algebra over them was worked out here.
			const engine = last.engine ?? null;
			last = { id, results, outputs, rev: msg.rev ?? null, engine };
			postDone({
				type: 'done', id, reused: true,
				payload: { ...donePayload(results, outputs), ...(engine ? { engine } : {}) },
			}, results);
		} catch (e) {
			// A model that will not build is a model that will not build --
			// reported as it would be from a run, since that is what the page
			// would have got had it not tried to save the solve.
			postError(id, e);
		}
		return;
	}

	// The far-field layers of a part started before the whole model was built,
	// which it waits for once built (`partsAhead`).
	if (msg.type === 'part-layers') {
		layersCame(msg.layers ?? null);
		return;
	}

	// One part of a run another worker is splitting: the model with only this
	// job's materials switched on, solved on the output grid. What goes back
	// is its states, named, for the other worker to file into the whole.
	if (msg.type === 'part-run') {
		cancelled = false;
		try {
			// Started before the whole model was built, a part says so at once,
			// for the worker that started it to go on, and waits, built, for
			// the whole model's layers (`partsAhead`).
			const later = msg.layers === LAYERS_LATER;
			if (later) self.postMessage({ type: 'part-started' });
			let lastPost = 0;
			// Built with any material its equations pin switched back on; see
			// `buildPart`.
			const built = Date.now();
			let model = msg.text != null
				? partModel(JSON.parse(msg.text), msg.materials ?? [], { copy: false })
				: msg.project;
			// Neither is needed once it has been read, and a part's worker
			// shares the page's memory with every other: the text is the size
			// of the model, and the model's build does not keep the parse.
			msg.text = null;
			msg.project = null;
			const { project: part, system: partSystem } = buildPart(model, { Project, buildSystem });
			model = null;
			// The generated code's text is for the page's Code tab, which a
			// part never shows.
			partSystem.source = null;
			const buildMs = Date.now() - built;
			const layers = later ? await layersSent() : msg.layers ?? null;
			const results = run(part, {
				system: partSystem,
				onGrid: true,
				// The whole model's far-field layers, not this part's own.
				layers,
				signal: { get aborted() { return cancelled; } },
				onProgress: (fraction, at) => {
					const now = Date.now();
					if (now - lastPost > 80) {
						lastPost = now;
						self.postMessage({ type: 'part-progress', fraction, at });
					}
				},
			});
			postPart(partOutcome(results, { timing: { buildMs } }));
		} catch (e) {
			self.postMessage({ type: 'part-error', name: e.name ?? 'Error', message: e.message ?? String(e) });
		}
		return;
	}

	// One realisation of a part of a probabilistic run another worker is
	// solving in parts (`runSplitDesign`): the part built with the first --
	// which brings the model's text -- and kept for the rest, each of which
	// brings only what its realisation sets.
	if (msg.type === 'part-solve') {
		cancelled = false;
		try {
			if (msg.text != null) {
				heldPart = null;
				const built = Date.now();
				let model = partModel(JSON.parse(msg.text), msg.materials ?? [], { copy: false });
				msg.text = null;
				heldPart = openPart(model);
				model = null;
				heldPart.buildMs = Date.now() - built;
			}
			if (!heldPart) throw new Error('this part was not built');
			let lastPost = 0;
			const outcome = heldPart.solve({ inputs: msg.inputs, layers: msg.layers ?? null }, {
				signal: { get aborted() { return cancelled; } },
				onProgress: (fraction, at) => {
					const now = Date.now();
					if (now - lastPost > 80) {
						lastPost = now;
						self.postMessage({ type: 'part-progress', fraction, at });
					}
				},
			});
			outcome.timing.buildMs = heldPart.buildMs;
			postPart(outcome);
		} catch (e) {
			self.postMessage({ type: 'part-error', name: e.name ?? 'Error', message: e.message ?? String(e) });
		}
		return;
	}

	if (msg.type !== 'run') return;

	cancelled = false;
	const { id, project } = msg;
	// Parts started before the whole model is built, while they are this run's
	// to let go of (`partsAhead`).
	let ahead = null;

	try {
		// On an engine on this machine, where the page asked for one: see
		// `runOnEngine`.
		// A model that engine does not build -- it says which of its blocks -- is
		// solved here, which the bar says.
		if (msg.engine) {
			try {
				await runOnEngine(msg);
				return;
			} catch (e) {
				if (e.name !== 'NotOnThisEngine' || cancelled) throw e;
				self.postMessage({ type: 'loading', id, stage: 'engine-elsewhere', detail: msg.engine.name });
				msg.engine = null;
			}
		}
		if (isScipySolver(project?.simulation?.solver) && !scipyReady()) {
			await loadScipy({
				onProgress: (stage, detail) => self.postMessage({
					type: 'loading', id, stage, detail,
				}),
			});
			// Cancelling during a 22 MB download should not then run the model.
			// Reported in the solvers' own words, so that Stop reads the same
			// whether it was pressed during the download or during the solve.
			if (cancelled) throw new SolverError('Simulation aborted', 0);
		}

		// Building the system -- generating the derivative, the tangent
		// function and the sparsity pattern -- happens inside `run` before a
		// single step is taken, and on a large model that is seconds. Said,
		// because a bar at 0% and a page that has gone quiet look the same
		// from the outside. The first progress report clears it.
		self.postMessage({ type: 'loading', id, stage: 'building' });
		// Built here rather than inside `run`, because whether to solve it in
		// parts is read off the built system: its Jacobian says where the
		// parts are. A run that is not split is handed the same system, so
		// nothing is built twice.
		const buildStarted = Date.now();
		const whole = new Project(project);
		// The parts of the division the last run of this model here took, at
		// work while the whole model is built (`partsAhead`); kept below only
		// where the plan made from the build divides the model so again.
		ahead = partsAhead(msg, whole);
		let aheadMs = 0;
		if (ahead) {
			const began = Date.now();
			await ahead.running();
			if (cancelled) throw new SolverError('Simulation aborted', 0);
			aheadMs = Date.now() - began;
		}
		// Their far-field layers, which a part waits for once built, sent from
		// inside the build as soon as the model can be worked out at its start,
		// before df/dy is made (`beforeJacobian`), which on an assessment is
		// more than half of the build; else once it is over, before the plan.
		let layersMs = 0;
		const sendLayers = (model) => {
			const began = Date.now();
			try {
				ahead.sendLayers(wholeLayers(model, whole));
			} catch {
				// Whatever stops it is met again below, where a run meets it.
				ahead.abandon();
				ahead = null;
			}
			layersMs += Date.now() - began;
		};
		let system = buildSystem(whole, ahead ? { beforeJacobian: sendLayers } : {});
		// The model's own build, as a run not started ahead takes it.
		const buildMs = Date.now() - buildStarted - aheadMs - layersMs;
		if (ahead?.layers === LAYERS_LATER) sendLayers(system);
		// Whether to solve it in parts, and how: see `runSplitPlan`.
		const planned = runSplitPlan(msg, whole, system, buildMs);
		const { timesKey } = planned;
		let { record, plan } = planned;
		let splitText = planned.text;
		planned.text = null;
		// A whole solve tried first, to compare (below), or a plan that divides
		// the model otherwise: the parts started ahead are let go.
		const compareFirst = plan.use && plan.mode === 'auto' && msg.hidden !== true && compareDue(record, plan.bins.length);
		if (ahead && (compareFirst || !sameDivision(ahead, plan, splitText))) {
			ahead.abandon();
			ahead = null;
		}

		/** The whole model solved here; `watch` may ask for it to be given up. */
		const solveWhole = (watch = null) => {
			let lastPost = 0;
			letLastGo();
			const solved = run(whole, {
				system,
				signal: { get aborted() { return cancelled || watch?.givenUp() === true; } },
				// The build is over and the solver has begun. Until the first
				// step lands there is still nothing to put a number on -- on a
				// stiff model of ten thousand states that can be another few
				// seconds -- so the bar stays indeterminate and only the word
				// changes.
				onStage: (stage) => self.postMessage({ type: 'loading', id, stage: watch && stage === 'solving' ? 'comparing' : stage }),
				onProgress: (fraction, at) => {
					watch?.see(at);
					const now = Date.now();
					if (now - lastPost > 80) {
						lastPost = now;
						self.postMessage({ type: 'progress', id, fraction, at });
					}
				},
			});
			// `run` timed a build it did not do: the system was handed in.
			solved.timing = { ...solved.timing, buildMs, totalMs: (solved.timing?.totalMs ?? 0) + buildMs };
			return solved;
		};

		let results = null;
		// What a whole solve tried beside the split came to, where one was.
		let compared = null;
		if (compareFirst) {
			// The split has been timed here and the whole never has, so this
			// run starts whole, and is given up for the split only once it
			// has cost what starting over in parts would (`behindSplit`).
			const beside = { pace: record.pace, splitMs: record.splitMs, buildMs };
			const began = Date.now();
			let onCourse = null;
			let failed = null;
			try {
				results = solveWhole({
					see: (at) => { onCourse ??= behindSplit(beside, Date.now() - began, at); },
					givenUp: () => onCourse != null,
				});
			} catch (e) {
				if (cancelled) throw e;
				// Given up, or a model that does not solve whole here though
				// it solves in parts: the parts are what there is, then, and
				// the whole is not tried again.
				if (onCourse == null) failed = e;
			}
			if (results) {
				record = timesAfter(record, { kind: 'whole', ms: results.timing.solveMs });
				compared = { wholeMs: record.wholeMs, splitMs: record.splitMs, workers: record.workers };
				plan = {
					use: false, mode: plan.mode, predicted: plan.predicted ?? null,
					why: `solved whole this once, to compare: ${inSeconds(record.wholeMs)}, against `
						+ `${inSeconds(record.splitMs)} in parts on ${record.workers} cores`,
				};
				splitText = null;
			} else {
				const stoppedMs = Date.now() - began;
				record = timesAfter(record, failed ? { kind: 'whole', failed: true } : { kind: 'whole', ms: onCourse, projected: true });
				compared = failed ? { failed: true, stoppedMs } : { wholeMs: record.wholeMs, projected: true, stoppedMs };
				// A solve leaves its mark on the system it ran in -- a
				// far-field path's history, the slots the clock fills -- and
				// that is not what a split's results are to be worked out
				// from: built again.
				system = buildSystem(whole);
				plan.why = `${plan.why}; a whole solve tried first, to compare, `
					+ (failed ? `failed (${failed.message ?? failed})` : `was given up after ${inSeconds(stoppedMs)}`);
			}
		}
		// What the whole model's solve is taken to cost where none has been
		// timed: the split's own estimate, good enough to size a pool by.
		let estimatedWholeMs = null;
		// Its outputs, listed and packed while its parts solved (`listMeanwhile`).
		let listed = null;
		// Its division, where its split worked, for the browser to keep.
		let worked = null;
		if (!results && plan.use) {
			self.postMessage({ type: 'loading', id, stage: 'solving' });
			try {
				// The division, for the next run of the model to start its parts
				// on once this one has worked (`lastDivision`).
				const division = divisionOf(msg, whole, plan);
				// Handed over rather than kept: runSplit lets the text go once
				// every worker has its copy, and goes on with the parts started
				// ahead or lets them go.
				const args = { id, whole, system, plan, text: splitText, ahead };
				splitText = null;
				ahead = null;
				const split = await runSplit(args);
				lastDivision = division;
				worked = division;
				results = new Results({
					project: whole, system, solution: split.solution,
					timing: { buildMs, solveMs: split.wallMs, totalMs: Date.now() - buildStarted },
				});
				plan.jobs = split.jobs;
				plan.wallMs = split.wallMs;
				if (split.ahead) plan.ahead = split.ahead;
				estimatedWholeMs = split.wholeMs;
				listed = split.listed;
				record = timesAfter(record, { kind: 'split', ms: split.wallMs, workers: plan.bins.length, pace: split.pace });
			} catch (e) {
				// Stopped is stopped; anything else is a split that did not add
				// up, and the whole model is solved instead -- the answer
				// matters more than the route to it.
				if (cancelled || e === STOPPED) throw new SolverError('Simulation aborted', 0);
				plan.use = false;
				plan.why = `tried, and solved whole instead: ${e.message ?? e}`;
			}
		}
		if (!results) {
			results = solveWhole();
			record = timesAfter(record, { kind: 'whole', ms: results.timing.solveMs });
		}
		splitMemory.set(timesKey, record);
		// The split against the whole solve, where both have been timed here:
		// never against an estimate made from the split's own parts.
		const timedWhole = plan.use && Number.isFinite(record.wholeMs) && plan.wallMs > 0
			? { wholeMs: record.wholeMs, gain: record.wholeMs / plan.wallMs, ...(record.projected ? { projected: true } : {}) }
			: null;
		// What the run was, split or not and why, for the status line and the
		// log. Not the plan's arrays: the page needs the account, not the
		// bookkeeping.
		results.stats = {
			...results.stats,
			split: {
				used: !!plan.use, mode: plan.mode, why: plan.why,
				predicted: plan.predicted ?? null,
				...(plan.use ? {
					parts: plan.parts, workers: plan.workers ?? plan.bins.length, jobs: plan.jobs,
					wallMs: plan.wallMs, ...(timedWhole ?? {}),
					...(plan.apart ? { apart: true } : {}),
					...(plan.ahead ? { ahead: plan.ahead } : {}),
				} : {}),
				...(compared ? { compared } : {}),
			},
		};

		// What crosses to the page is the list of outputs, not their series:
		// those are worked out here when the page asks for the ones it is
		// showing (`columns`, above). A constant -- a parameter -- travels
		// as its one value, and the page fills a column from it if and when
		// it charts it.
		const outputs = listed?.outputs ?? results.outputs();
		last = { id, results, outputs, rev: msg.rev ?? null };

		const payload = {
			...donePayload(results, outputs, listed?.byBlock ?? null),
			// What this run timed, for the page to keep and hand back with
			// the model's next: see *MEASURED* in ../sim/split.js.
			splitTimes: { key: timesKey, record },
			// Its division, where its split worked, for the browser to keep and
			// hand back with the model's first run in another worker; else
			// none, and the browser lets go of the one it kept, as this worker
			// has of its own (`keptDivision`).
			division: { name: shortName(divisionKey(msg, whole)), kept: divisionToKeep(whole, worked) },
		};

		// What that run cost, for sizing a pool later. Every worker in a pool
		// rebuilds the model, so whether fanning out pays is arithmetic over
		// these two -- and a deterministic run has just measured both. See
		// `workersFor`.
		lastCost = {
			buildMs: results.timing?.buildMs ?? null,
			// A realisation is solved whole, so a split run's own time is not
			// what one costs: the whole model's estimate is.
			solveMs: plan.use ? record.wholeMs ?? estimatedWholeMs ?? null : results.timing?.solveMs ?? null,
		};

		postDone({ type: 'done', id, payload }, results);
	} catch (e) {
		ahead?.abandon();
		postError(id, e);
	}
}
