/**
 * Solving a model in its independent parts, at the same time.
 *
 * ./partition.js finds the parts of a model that cannot reach each other --
 * on an assessment, one per decay chain -- and INTERNALS.md (*Solving a large
 * model in sections*) measured what solving them one after another would buy:
 * nothing, because the algebra a derivative call runs does not shrink with the
 * part, so the parts together cost more arithmetic than the whole. That was
 * the right answer to the question it asked, which was about one core. On
 * several, what a run costs is the time until its *slowest* part is in, not
 * the sum of the parts: model A's largest chain is 18.5% of its states and
 * about 28% of a derivative call, so with a core per part the run waits for
 * roughly a quarter of the whole model's work, plus a build per part.
 *
 * This file decides whether that pays for the model in hand, and how. The
 * coordinator (../worker/sim-worker.js) builds the whole model -- it has to:
 * the parts are read off its Jacobian, and its system is what every series is
 * worked out from afterwards -- and hands each worker a *job*: the model with
 * every material switched off but the job's own, which builds into a system
 * whose derivative matches the whole model's on those states exactly (checked
 * in INTERNALS.md on a ten-nuclide chain of 4,230 states). The workers solve
 * on the model's output grid, each at its own steps, and the coordinator
 * files every state into the whole model's vector by name. What comes out is
 * an ordinary run of the whole model -- every series, the table, the exports,
 * the mass balance -- whose states were integrated in pieces.
 *
 * **Not bit for bit the whole model's.** Each part takes the steps its own
 * states need rather than the steps the stiffest state anywhere needs, which
 * is the point, and so agrees with the whole to within the tolerance rather
 * than to the last digit. The setting is therefore part of the model's
 * fingerprint, and a run says in the status line and the log when it was
 * split.
 *
 * **Refused, whatever the setting, where it would be wrong or cannot work:**
 * a model the partition declines (a delay, a snapshot or an event reaches
 * across parts without showing in the Jacobian); output at the solver's own
 * steps, which differ in every part; a SciPy solver, which each worker would
 * download a Python runtime for; a model with no materials to divide by; one
 * part holding everything; a browser that will not start a worker from a
 * worker; and one core.
 */

import { partitionOf } from './partition.js';
import { layerKey } from './farfield.js';
import { UNINDEXED } from '../domain/massbalance.js';
import { addMethodSteps } from '../ode/solvers.js';

/** The setting, as the Simulation section offers it. */
export const SPLIT_MODES = [
	['auto', 'auto', 'Split the model into its independent parts when that is expected to '
		+ 'be clearly faster on this machine: a large model that falls apart into several '
		+ 'decay chains of comparable size, with the cores to run them side by side.'],
	['on', 'always', 'Split whenever the model can be split: every part that cannot reach '
		+ 'another is solved in a worker of its own, at its own steps.'],
	['off', 'never', 'Solve the whole model as one system, as it always was.'],
];

/**
 * The share of a derivative call that every part pays whatever its size: the
 * algebra that is not per material. Measured on model A (INTERNALS.md): its
 * largest part, 18.5% of the states, cost 28% of a whole call, which is
 * `0.12 + 0.88 x 0.185`.
 */
export const SHARED_WORK = 0.12;

/** Auto splits a model it has not timed only from this many states up. */
export const AUTO_STATES = 2000;

/** Auto splits a model it has timed only when a whole solve took this long. */
export const AUTO_SOLVE_MS = 1500;

/**
 * How much faster auto wants the split to be expected, or measured, to be.
 * Modest because the expectation is modest: it assumes the largest part needs
 * every step the whole model takes, where a part usually needs markedly fewer
 * -- it answers to its own states, not to the stiffest one anywhere -- so a
 * split runs faster than this predicts, not slower.
 */
export const AUTO_GAIN = 1.2;

/**
 * The same, for a model whose solve time is not known yet: a larger margin,
 * because the estimate is then of the shape of the model alone.
 */
export const AUTO_GAIN_UNTIMED = 1.6;

/** What starting a worker and loading the engine into it costs, per worker. */
export const START_MS = 250;

/**
 * What building a part costs, as a share of building the whole model.
 *
 * Not the part's share of the states: switching materials off shortens the
 * loops the generated code runs, not the code, and the code is what a build
 * spends its time on. Measured on the largest imported assessment -- 798
 * compartments over 54 nuclides, 55,728 states -- a part of 1,032 states
 * generated 7.6 million characters of code against the whole model's 7.7
 * million, and built in 2.8 to 3.9 s against 6.9 to 7.1 s.
 */
export const PART_BUILD = 0.5;

/*
 * MEMORY. Every worker of a page runs in the page's process, and in Chromium
 * every JavaScript heap of one process shares one reservation of about 4 GB
 * -- whatever the machine has. Past it, the engine does not fail the one
 * allocation: it takes the whole tab down, page and workers with it, so
 * nothing here gets to fall back to a whole solve. Measured in Chrome 153 and
 * Edge 154 with workers doing nothing but hold memory: eight of 450 MB were
 * fine, ten crashed, and five of 800 MB crashed at about 3.6 GB between them.
 *
 * So how many workers a split starts is decided by what each will hold as well
 * as by the cores. A part's worker holds the model's text (parsed, and the
 * string it was parsed from) and the part's build, whose size follows the
 * generated code rather than the part: on that assessment 195 to 309 MB of
 * heap each, which is two bytes of heap per character of model text and about
 * 35 per character of code. Besides the heap, each compiles its own code, and
 * the optimising compilers held about 0.8 GB per worker there -- 100 bytes per
 * character of code -- which is the machine's memory rather than the tab's.
 * Nineteen workers (a 20-thread PC) took the tab down; nine needed 10 GB.
 */

/** The share of the tab's JavaScript memory a split may plan to fill. */
export const TAB_HEAP_BYTES = 3e9;

/** Heap per character of generated code, in a part's worker. */
export const HEAP_PER_CODE_CHAR = 35;

/** Memory outside the heap per character of compiled code: the compilers'. */
export const MEMORY_PER_CODE_CHAR = 100;

/*
 * MACHINE CODE. Besides the heap, every worker turns the code it runs into
 * machine code of its own, and a browser has only so much room for that in
 * one process, shared by the page and all its workers -- with no word to say
 * when it is full. What happens instead is that the workers stop getting on.
 * Measured on an Apple M1 Max, on an assessment model of 315,085 states whose
 * build generated 5.4 million characters for the passes a part runs, a
 * 300-year solve that took 15.5 s whole in Chrome and 15.6 s in Safari:
 *
 *     part workers        Chrome 158       Safari 27.2
 *     2                   12.8 s           87 s
 *     3                   18.3 s           60 s
 *     4                   34 to 46 s       76 s
 *
 * Chrome's workers were running full collections one after another -- some
 * seven hundred each in forty seconds, each asked for by a compiler thread
 * that found no room and each freeing nothing -- and Safari's ran their code
 * many times slower than a worker alone runs it. V8 held 55 MB of machine
 * code per worker (Node, which gives every worker room of its own, ran the
 * same four parts side by side in 6.8 s each, against 4.2 to 5.3 s alone).
 *
 * What is compiled is no longer what is generated: the statements that repeat
 * are written as loops (foldBody in ../parser/compile.js), and that model's 5.4
 * million characters are compiled from 0.3 million, 6 MB of machine code a
 * worker. Its four workers then take 7.0 s in Chrome, and over 3,000 years
 * 30 s against 116 s whole (Safari: 29 s against 95 s). The limit below is
 * for the model whose code does not fold: its workers are counted by what
 * each compiles.
 */

/**
 * How many characters of compiled code a page's part workers may come to
 * between them. From the table above: 2 x 5.4 million were too many for
 * Safari, 3 x 5.4 million for Chrome; 4 x 2.3 million (the same model with
 * its tangent function left unfolded) ran as they should in Chrome and 2 x
 * 2.3 million in Safari.
 */
export const CODE_AREA_CHARS = 6e6;

/**
 * However many cores and however much memory: past this, workers slow each
 * other down more than they share out. The parts' sparse solves are bound by
 * the machine's memory system rather than its cores, and every worker carries
 * its own copy of the generated code. On a ten-core Apple M1 Max, one part of a
 * made-up model of 16 independent chains (28,800 states, 0.16 million
 * characters of code) took 1.2x as long when four processes solved it at once
 * and 1.7x when eight did; a large imported assessment's part, with thirty
 * times the code, took several times as long on eight, and its split ran
 * slower on eight workers in Chrome than its whole solve did, where four were
 * quickest. Nothing measured gained more than a tenth from eight over four.
 */
export const MOST_PART_WORKERS = 4;

/**
 * The same ceiling where a timed model's parts are solved apart (`planSplit`):
 * a worker holds one part at a time, and the parts are taken as workers come
 * free, so the work spreads over more of them before they get in each other's
 * way. On an assessment of 32 parts in Chrome, on a ten-core Apple M1 Max with
 * other programs busy on two to three cores, the split took 33.6 and 34.1 s on
 * four workers, 26.4 and 28.9 s on six and 29.8 and 30.6 s on eight: from six
 * to eight its parts' solves, summed, grew from 119-128 s to 142-152 s, and
 * its largest part's from 25-27 s to 28 s, which on six is already most of the
 * split.
 */
export const MOST_APART_WORKERS = 6;

/**
 * The most parts a worker takes one after another, where a timed model's parts
 * are solved apart (`planSplit`); past it, the parts are packed by their
 * states, a share per worker. The C++ engine's `part_bins`, for a thread.
 */
export const PARTS_A_WORKER = 16;

/**
 * How many workers a split may start without running the tab, or the machine,
 * out of memory.
 *
 * The page and the coordinator hold about three parts' worth between them --
 * the page's copies of the model and the coordinator's whole build, which
 * carries the Jacobian -- and the rest of `TAB_HEAP_BYTES` is shared out. The
 * machine's memory, where the browser says (`navigator.deviceMemory`, in GB,
 * which Chromium rounds down to a power of two: 8 at most in older versions,
 * 32 from a 64 GB Mac in Chrome 154), is given half to the workers.
 *
 * @param {object} p
 * @param {number} p.modelChars  the length of the model's text, as the workers receive it
 * @param {number} p.codeChars   the length of the code the whole model generated
 * @param {number|null} [p.deviceMemory]  the machine's memory in GB, where known
 *
 * And the room for machine code, which every worker fills with its own (see
 * *MACHINE CODE* above): the workers' compiled code together may come to
 * `CODE_AREA_CHARS`. `compiledChars` is what one worker compiles; where it is
 * not given, everything generated is taken to be compiled.
 *
 * `most` is the ceiling the room is counted up to: `MOST_PART_WORKERS`, or
 * `MOST_APART_WORKERS` for a split that may solve its parts apart.
 *
 * @returns {{workers: number, heapEach: number, memoryEach: number}}
 */
export function partWorkerCap({ modelChars = 0, codeChars = 0, compiledChars = null, deviceMemory = null, most = MOST_PART_WORKERS } = {}) {
	const compiled = Number.isFinite(compiledChars) && compiledChars >= 0 ? compiledChars : Math.max(0, codeChars);
	const heapEach = 2 * Math.max(0, modelChars) + HEAP_PER_CODE_CHAR * Math.max(0, codeChars);
	const memoryEach = heapEach + MEMORY_PER_CODE_CHAR * compiled;
	let workers = most;
	if (heapEach > 0) workers = Math.min(workers, Math.floor(TAB_HEAP_BYTES / heapEach) - 3);
	if (Number.isFinite(deviceMemory) && deviceMemory > 0 && memoryEach > 0) {
		workers = Math.min(workers, Math.floor((0.5 * deviceMemory * 1e9) / memoryEach));
	}
	if (compiled > 0) workers = Math.min(workers, Math.floor(CODE_AREA_CHARS / compiled));
	return { workers: Math.max(1, workers), heapEach, memoryEach };
}

/**
 * The length of the code a built system generated: how large the model is to
 * build, and what a worker's heap holds of it, follows this.
 */
export function codeChars(system) {
	const src = system?.source ?? {};
	let n = 0;
	for (const key of ['dydt', 'invariant', 'atInstant', 'moving', 'jacobian']) {
		if (typeof src[key] === 'string') n += src[key].length;
	}
	return n;
}

/**
 * The length of the code a part's worker compiles and runs: the passes a
 * solve calls -- the derivative, the two that open it and the tangent -- as
 * they were compiled, their repeated statements written as loops. The pass
 * that works results out is not among them: a part is asked for its states.
 */
export function compiledChars(system) {
	const made = system?.compiled;
	if (!made) return codeChars(system);
	let n = 0;
	for (const key of ['dydt', 'invariant', 'atInstant', 'jacobian']) {
		if (Number.isFinite(made[key])) n += made[key];
	}
	return n;
}

/**
 * A name for each state that is the same for the same state in any build of
 * the model, whichever materials that build has: the block, its index, and for
 * a far-field path the cell. The mass-balance budgets are named by the term and
 * the family they count, since their positions depend on how many families the
 * build has.
 *
 * @returns {string[]|null} null when two states come out with one name, which
 *   would make filing them back by name unsafe
 */
export function stateKeys(layout) {
	const keys = new Array(layout.nstate);
	const space = layout.indexSpace;
	for (const entry of layout.states ?? []) {
		if (entry.kind === 'farfield' && entry.farf) {
			const { nnuc, otherDims, otherWidth, ncells, listName } = entry.farf;
			const names = listName ? space.indexNames(listName) : [null];
			for (let o = 0; o < otherWidth; o++) {
				const others = otherDims.length ? space.tupleAt(otherDims, o) : [];
				const base = entry.base + o * ncells * nnuc;
				for (let m = 0; m < nnuc; m++) {
					const index = [];
					let k = 0;
					for (const dim of entry.dims) index.push(dim === listName ? names[m] : others[k++]);
					for (let cell = 0; cell < ncells; cell++) {
						keys[base + cell * nnuc + m] = `${entry.kind}:${entry.name}[${index.join(',')}]#${cell}`;
					}
				}
			}
			continue;
		}
		if (entry.kind === 'budget' && entry.budget) {
			const { nfam, families, terms } = entry.budget;
			terms.forEach((term, t) => {
				for (let f = 0; f < nfam; f++) keys[entry.base + t * nfam + f] = `budget:${term}:${families[f]}`;
			});
			continue;
		}
		const dims = entry.dims ?? [];
		for (let off = 0; off < entry.width; off++) {
			const index = dims.length ? space.tupleAt(dims, off) : [];
			keys[entry.base + off] = `${entry.kind}:${entry.name}[${index.join(',')}]`;
		}
	}
	const seen = new Set();
	for (let i = 0; i < keys.length; i++) {
		if (keys[i] == null || seen.has(keys[i])) return null;
		seen.add(keys[i]);
	}
	return keys;
}

/**
 * The material each state belongs to, or null for one that is not per
 * material -- a compartment of water, say, or the budget of the compartments
 * that are not indexed by one.
 */
export function stateMaterials(layout) {
	const out = new Array(layout.nstate).fill(null);
	const space = layout.indexSpace;
	const materialList = layout.materialList ? space.get(layout.materialList) : null;
	const root = materialList ? materialList.rootName : null;
	// The dimension of a block that is its material, as ./runner.js reads it:
	// a list whose root is the material catalogue and that is not a mapping
	// onto it.
	const materialDimOf = (dims) => (root ? dims.findIndex((d) => {
		if (!space.has(d)) return false;
		const l = space.get(d);
		return !l.mapping && l.rootName === root;
	}) : -1);
	for (const entry of layout.states ?? []) {
		if (entry.kind === 'farfield' && entry.farf) {
			const { nnuc, otherWidth, ncells, listName } = entry.farf;
			if (!listName) continue;
			const names = space.indexNames(listName);
			for (let o = 0; o < otherWidth; o++) {
				const base = entry.base + o * ncells * nnuc;
				for (let m = 0; m < nnuc; m++) {
					for (let cell = 0; cell < ncells; cell++) out[base + cell * nnuc + m] = names[m];
				}
			}
			continue;
		}
		if (entry.kind === 'budget' && entry.budget) {
			const { nfam, families, terms } = entry.budget;
			for (let t = 0; t < terms.length; t++) {
				for (let f = 0; f < nfam; f++) {
					out[entry.base + t * nfam + f] = families[f] === UNINDEXED ? null : families[f];
				}
			}
			continue;
		}
		const dims = entry.dims ?? [];
		const md = materialDimOf(dims);
		if (md < 0) continue;
		for (let off = 0; off < entry.width; off++) out[entry.base + off] = space.tupleAt(dims, off)[md];
	}
	return out;
}

/**
 * The jobs a model's parts make: sets of materials, each with the states it
 * owns.
 *
 * A job is built by switching every other material off, so parts that share a
 * material cannot be in different jobs and are merged. A part with no
 * material at all -- a water balance that nothing radioactive reads -- is in
 * every job's build, since switching materials off does not remove it, and is
 * taken from whichever job is smallest. Its values are the same in all of
 * them: nothing in it depends on the materials that are off.
 *
 * @returns {{ok: true, jobs: Array<{materials: string[], states: number}>,
 *   owner: Int32Array, keys: string[], parts: number}|{ok: false, why: string}}
 */
export function splitJobs(system) {
	// Asked more than once of one system -- how it would be divided, then
	// whether to -- and worked out once: on a large assessment it is a sixth
	// of a second each time.
	const known = JOBS.get(system);
	if (known) return known;
	const found = findJobs(system);
	if (system && typeof system === 'object') JOBS.set(system, found);
	return found;
}

/** What `splitJobs` found for each system it has been asked about. */
const JOBS = new WeakMap();

function findJobs(system) {
	const part = partitionOf(system);
	if (!part.ok) return { ok: false, why: part.refusal };
	const layout = system.layout;
	if (!layout.materialList) return { ok: false, why: 'the model has no materials to divide it by' };
	if (part.count < 2) return { ok: false, why: 'the model is one part: every state can reach every other' };
	const keys = stateKeys(layout);
	if (!keys) return { ok: false, why: 'two states of the model share a name, so a part could not be filed back by it' };
	const materials = stateMaterials(layout);

	// Parts that share a material are one job.
	const parent = Int32Array.from({ length: part.count }, (_, i) => i);
	const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
	const firstPart = new Map();
	for (let i = 0; i < layout.nstate; i++) {
		const m = materials[i];
		if (m == null) continue;
		const p = part.of[i];
		const was = firstPart.get(m);
		if (was === undefined) firstPart.set(m, p);
		else if (find(was) !== find(p)) parent[find(p)] = find(was);
	}
	// The groups with a material, numbered in the order they first appear.
	const jobOf = new Int32Array(part.count).fill(-1);
	const jobs = [];
	const carries = new Uint8Array(part.count);
	for (let i = 0; i < layout.nstate; i++) if (materials[i] != null) carries[part.of[i]] = 1;
	for (let p = 0; p < part.count; p++) {
		if (!carries[p]) continue;
		const r = find(p);
		if (jobOf[r] < 0) { jobOf[r] = jobs.length; jobs.push({ materials: new Set(), states: 0 }); }
		jobOf[p] = jobOf[r];
	}
	if (jobs.length < 2) {
		return { ok: false, why: 'every part shares a material with another, so the model builds as one job' };
	}
	const owner = new Int32Array(layout.nstate);
	for (let i = 0; i < layout.nstate; i++) {
		const j = jobOf[find(part.of[i])];
		owner[i] = j;
		if (j >= 0) {
			jobs[j].states++;
			if (materials[i] != null) jobs[j].materials.add(materials[i]);
		}
	}
	// The parts with no material go to the smallest job, which every build
	// holds them anyway.
	const smallest = jobs.reduce((k, j, i) => (j.states < jobs[k].states ? i : k), 0);
	for (let i = 0; i < layout.nstate; i++) {
		if (owner[i] < 0) { owner[i] = smallest; jobs[smallest].states++; }
	}
	// A material the model has but no state carries -- a nuclide nothing is
	// indexed by -- rides with the smallest job, so that every material is
	// switched on somewhere and the builds see what the whole model sees.
	const placed = new Set(jobs.flatMap((j) => [...j.materials]));
	for (const m of layout.indexSpace.indexNames(layout.materialList)) {
		if (!placed.has(m)) jobs[smallest].materials.add(m);
	}
	return {
		ok: true,
		jobs: jobs.map((j) => ({ materials: [...j.materials], states: j.states })),
		owner, keys, parts: part.count,
	};
}

/** A job's share of a whole derivative call, from its share of the states. */
export function jobCost(states, total) {
	return SHARED_WORK + (1 - SHARED_WORK) * (total > 0 ? states / total : 1);
}

/**
 * What one core would have taken to solve the whole model, from a split's
 * bins: each one's states, steps and solve. Kept for deciding the next run,
 * as the whole solve the split is weighed against.
 *
 * Two estimates, each of which errs high in a way of its own; the smaller is
 * taken.
 *
 * - The slowest bin stretched to the whole by its share of a derivative call
 *   (`jobCost`). That takes a bin's cost per step to follow its states, and a
 *   bin of nuclides that decay into each other, whose Jacobian is the denser,
 *   costs more per state than one of nuclides that do not: stretched, it
 *   overstates the whole.
 * - Every bin's cost per step summed, the work each repeats every step counted
 *   once (`SHARED_WORK`), over as many steps as the most any bin took. That
 *   weighs each bin as it was measured. It errs high where a worker repeats
 *   more than `SHARED_WORK` of the whole's work each step -- a small model --
 *   and low in its steps, since the whole takes at least the steps its most
 *   demanding part takes, and usually more.
 *
 * @param {Array<{states: number, nsteps: number|null, solveMs: number|null}>} jobs
 * @param {number} total  the whole model's states
 * @returns {number}
 */
export function wholeSolveMs(jobs, total) {
	const stretched = Math.max(...jobs.map((j) => (j.solveMs ?? 0) / jobCost(j.states, total)));
	if (!jobs.every((j) => Number.isFinite(j.nsteps) && j.nsteps > 0)) return stretched;
	const perStep = jobs.reduce((sum, j) => sum + (j.solveMs ?? 0) / j.nsteps, 0);
	const summed = (perStep / (SHARED_WORK * jobs.length + 1 - SHARED_WORK)) * Math.max(...jobs.map((j) => j.nsteps));
	return Math.min(stretched, summed);
}

/*
 * MEASURED. What decides whether the next run is split is what the two ways
 * of solving this model have taken *here*, each timed for real.
 *
 * It used to be an estimate: a split's parts were stretched to a whole
 * solve by `wholeSolveMs`, and the split was weighed against that. The
 * estimate takes the parts' own times at face value, and they are not the
 * times of a model solved alone when the parts are in each other's way: on
 * an assessment model whose four workers were starved of room for their
 * machine code (see *MACHINE CODE* above), a split that took 990 s in a
 * browser was put at "2.3x a whole solve" -- of a model Node solves whole in
 * 286 s -- and so the next run was split again, and the one after. An
 * estimate made from the thing it is judging cannot find that out.
 *
 * So a model is remembered, under the simulation settings a solve's cost
 * follows (`solveSettingsKey` in ../domain/fingerprint.js: a run of 300 years
 * says little about one of 100,000), by what was timed:
 *
 *   wholeMs   its whole solve, where one has run;
 *   splitMs   its split, on `workers` cores, and the `pace` it kept: how
 *             long it had been going when the slowest of its parts reached
 *             each of a few dozen points of the time span.
 *
 * With both, `planSplit` is told the gain that was measured, and decides by
 * it. With the whole alone it predicts, as it always did. With the split
 * alone there is nothing to compare it with, so the next run finds out: it
 * starts whole, and is watched against the split (`behindSplit`).
 *
 * How long to let it run is the old question of renting or buying. A whole
 * solve that finishes has cost its own time; one given up has cost that and
 * then the model's build and the split besides. Giving it up when it has
 * cost exactly what starting over in parts costs is the rule that can never
 * be worse than twice the better choice, whichever that turns out to be --
 * and it needs nothing to be guessed. The one refinement is not to stop a
 * solve that is nearly there: where the split, from the point the whole has
 * reached, had under a sixth of that cost left, the whole is let finish.
 *
 * What it does *not* do is work out from the pace so far how long the whole
 * will take. That was tried first, and a stiff solve's pace is no guide: on
 * the assessment model above the whole solve stood still for its first 3.6 s
 * and was put at 162 s when it takes 14; and over 3,000 years its time
 * against the split's, between the same two points of the span, ran from
 * twice to thirty times within the one run. So a solve given up is
 * remembered by a figure that is deliberately modest: its time so far,
 * scaled by how much of the split's own time lay beyond the point it reached.
 *
 * The page keeps these between visits and hands them to the worker with each
 * run (see `splitTimes` in ../ui/app.js); a run during which its tab was in
 * the background is not kept, since a browser holds such a tab back and
 * neither way of solving is then itself.
 */

/** How many points of a split's pace are kept. */
export const PACE_POINTS = 32;

/**
 * A whole solve tried for comparison is let finish while the split, from
 * where the whole has got to, had less than one part in this many of the cost
 * of starting over left...
 */
export const COMPARE_LAST = 6;

/** ...and is given up all the same once it has cost this many times that. */
export const COMPARE_MOST = 2;

/**
 * A split's pace, thinned: `[ms, at]` pairs, the time on the clock that the
 * slowest part had reached `ms` after the split began. Only points further
 * along than the one before are kept, and of those `PACE_POINTS`.
 */
export function thinPace(points, most = PACE_POINTS) {
	const kept = [];
	for (const point of points ?? []) {
		const ms = Number(point?.[0]);
		const at = Number(point?.[1]);
		if (!Number.isFinite(ms) || !Number.isFinite(at)) continue;
		const last = kept[kept.length - 1];
		if (last && (at <= last[1] || ms < last[0])) continue;
		kept.push([Math.round(ms), at]);
	}
	if (kept.length <= most) return kept;
	const out = [];
	for (let k = 0; k < most; k++) out.push(kept[Math.round((k * (kept.length - 1)) / (most - 1))]);
	return out;
}

/**
 * How long the split had been going when its slowest part was at `at` or
 * past it: the first point of its pace that far along. Later than the truth,
 * if anything, by less than the gap between two points.
 */
export function paceAt(pace, at) {
	let lo = 0;
	let hi = pace.length - 1;
	if (!(at > pace[0][1])) return pace[0][0];
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (pace[mid][1] >= at) hi = mid;
		else lo = mid + 1;
	}
	return pace[lo][0];
}

/**
 * Whether a whole solve tried for comparison should be given up: null to
 * carry on, or the time it is remembered by.
 *
 * The whole has run `elapsedMs` and reached `at`. It is let run until it has
 * cost what starting over in parts would -- the model's build again and the
 * split -- and given up then, unless the split had so little left from `at`
 * that the whole is nearly there; and given up whatever it has left at
 * `COMPARE_MOST` times that cost. See *MEASURED* above for why this, and not
 * its pace, decides.
 *
 * @param {{pace: number[][], splitMs: number, buildMs?: number}} beside  the split it is compared with
 * @returns {number|null}
 */
export function behindSplit({ pace, splitMs, buildMs = 0 } = {}, elapsedMs, at) {
	if (!Array.isArray(pace) || pace.length < 2 || !(splitMs > 0)) return null;
	const again = splitMs + Math.max(0, buildMs);
	if (!(elapsedMs >= again)) return null;
	const there = Math.min(splitMs, Number.isFinite(at) ? paceAt(pace, at) : pace[0][0]);
	if (COMPARE_LAST * (splitMs - there) < again && elapsedMs < COMPARE_MOST * again) return null;
	return elapsedMs * (splitMs / there);
}

/**
 * A model's record after a run of it: `{kind: 'whole', ms}` -- `projected`
 * where it was given up and `ms` is what it is remembered by, `failed` where
 * it did not solve at all -- or `{kind: 'split', ms, workers, pace}`.
 */
export function timesAfter(record, run) {
	const out = { ...(record ?? {}) };
	if (run?.kind === 'whole' && run.failed) {
		// It does not solve whole here: not to be tried for comparison again.
		out.wholeFailed = true;
	} else if (run?.kind === 'whole' && Number.isFinite(run.ms)) {
		out.wholeMs = Math.round(run.ms);
		delete out.wholeFailed;
		if (run.projected) out.projected = true;
		else delete out.projected;
	} else if (run?.kind === 'split' && Number.isFinite(run.ms)) {
		out.splitMs = Math.round(run.ms);
		out.workers = run.workers;
		out.pace = thinPace(run.pace);
	}
	return out;
}

/** A number of milliseconds a record holds, or null. */
const timed = (v) => (Number.isFinite(v) && v > 0 ? v : null);

/**
 * A record as it is safe to use, or null: what the page hands in has been in
 * a browser's storage, where anything may have happened to it.
 */
export function readRecord(raw) {
	if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const out = {};
	if (timed(raw.wholeMs) != null) {
		out.wholeMs = raw.wholeMs;
		if (raw.projected === true) out.projected = true;
	}
	if (raw.wholeFailed === true) out.wholeFailed = true;
	if (timed(raw.splitMs) != null && Number.isInteger(raw.workers) && raw.workers >= 2) {
		out.splitMs = raw.splitMs;
		out.workers = raw.workers;
		out.pace = thinPace(Array.isArray(raw.pace) ? raw.pace : []);
	}
	return Object.keys(out).length ? out : null;
}

/**
 * What `planSplit` is to know of a model from its record, for a split on
 * `workers` cores: its whole solve where one was timed, and the gain where a
 * split on as many cores was too.
 *
 * @returns {{solveMs: number, gain?: number}|null}
 */
export function knownFrom(record, workers) {
	const whole = timed(record?.wholeMs);
	if (whole == null) return null;
	const split = record.workers === workers ? timed(record.splitMs) : null;
	return split == null ? { solveMs: whole } : { solveMs: whole, gain: whole / split };
}

/**
 * Whether the next run of a model should start whole, to be compared with
 * its split: a split on as many cores has been timed, with its pace, and a
 * whole solve never has -- nor been tried and failed.
 */
export function compareDue(record, workers) {
	return timed(record?.wholeMs) == null && record?.wholeFailed !== true
		&& timed(record?.splitMs) != null && record.workers === workers
		&& Array.isArray(record.pace) && record.pace.length >= 2;
}

/**
 * A short name for a long text -- a layout's signature, a set of settings --
 * to keep a record under: 53 bits of it, in base 36. Not a secret and not a
 * proof: two models under one name would be weighed by each other's timings,
 * which costs a slower run and no wrong number.
 */
export function shortName(text) {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ c, 2654435761);
		h2 = Math.imul(h2 ^ c, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Jobs into `workers` bins, largest first into the least loaded: the classic
 * longest-processing-time rule, which is within a third of the best packing
 * and exact when there are no more jobs than workers.
 *
 * @param {number[]} costs
 * @returns {number[][]} the jobs of each bin, by index
 */
export function packJobs(costs, workers) {
	const n = Math.max(1, Math.min(workers, costs.length));
	const bins = Array.from({ length: n }, () => ({ load: 0, jobs: [] }));
	const order = costs.map((c, i) => i).sort((a, b) => costs[b] - costs[a] || a - b);
	for (const j of order) {
		let k = 0;
		for (let b = 1; b < n; b++) if (bins[b].load < bins[k].load) k = b;
		bins[k].load += costs[j];
		bins[k].jobs.push(j);
	}
	return bins.map((b) => b.jobs.sort((x, y) => x - y));
}

/**
 * Whether to split this run, and how.
 *
 * The jobs are packed by their states into one bin per worker, each bin's
 * materials together one model, built once (`planByStates`). Then, once a
 * whole solve of the model has been timed here and the split is **auto**'s,
 * each part is solved apart instead (`apart`): the workers take the parts one
 * after another, the largest first, `PARTS_A_WORKER` a worker at most, on as
 * many as `MOST_APART_WORKERS` workers where a share per core stops at
 * `MOST_PART_WORKERS`. A bin
 * takes at least the steps its stiffest part needs, and often more, and every
 * part in it takes them all: on an assessment of 32 parts on four workers the
 * slowest worker's work fell a fifth, solved apart, though every part is
 * built on its own. Not before a whole solve is timed: a split's own times are
 * what the whole is estimated from until then (`wholeSolveMs`), and parts
 * solved apart take fewer steps than the whole does. Asked for (**always**),
 * the split keeps its bins. The C++ engine decides alike (`plan_split`), and
 * the Python and Julia engines where the parts' builds are expected to pay for
 * themselves.
 *
 * Solved apart, a part's small states are held to the tolerances at the steps
 * that part alone needs: on the same assessment a compartment that holds at
 * most 0.23 Bq, and empties within a few years, came out 30 % of that off at
 * one output time, where solved whole or in a bin it is stepped by stiffer
 * states. See *The parts agree with a whole solve to within the tolerance* in
 * GUIDE.md.
 *
 * Takes what `planByStates` takes, and `apart: false` for a plan whose bins
 * are kept whatever has been timed: a sample's workers keep their bin built
 * from one realisation to the next (`runSplitDesign` in
 * ../worker/sim-worker.js). `apartWorkers` and `apartCap` are the cores and
 * the memory's count of workers for parts solved apart, which may come to
 * `MOST_APART_WORKERS` where a share per core stops at `MOST_PART_WORKERS`.
 * Returns its plan with `apart` set where the parts are solved apart, and
 * `workers`, how many workers solve them.
 */
export function planSplit(system, project, opts = {}) {
	const plan = planByStates(system, project, opts);
	if (opts.apart === false || !plan.use || plan.mode !== 'auto' || !Number.isFinite(opts.known?.solveMs)) return plan;
	const parts = plan.jobs.length;
	const shares = plan.bins.length;
	// As many workers as the cores and the memory allow, up to
	// MOST_APART_WORKERS, and never fewer than the shares would have had.
	const room = Math.min(opts.apartWorkers ?? shares, opts.apartCap ?? Infinity, MOST_APART_WORKERS);
	const workers = Math.max(shares, Math.min(Math.floor(room), parts));
	if (parts <= shares || parts > PARTS_A_WORKER * workers) return plan;
	plan.apart = true;
	plan.workers = workers;
	const memory = opts.apartCap != null && workers === opts.apartCap && workers < (opts.apartWorkers ?? workers)
		? ', as many as the page’s memory allows for a model this size' : '';
	plan.why = `${plan.why.replace(/,? on \d+ cores(, as many as the page’s memory allows for a model this size)?$/, '')}`
		+ `; each of its ${parts} parts solved apart, on ${workers} cores${memory}`;
	return plan;
}

/**
 * The split by states: whether to, and how many bins.
 *
 * The prediction is the cost model above: each bin costs a part's build and its
 * share of the solve -- the shared work once, and its states' share of the
 * rest -- the bins run side by side, and each worker costs a start. The whole
 * model's solve time comes from `known` -- a previous run of this same layout
 * on this worker -- and where there is none the ratio is judged on the model's
 * shape alone, with a larger margin and only for a large model. The shape is
 * the part that is certain; the step counts are not, since a part may need
 * fewer steps than the whole and never more than the whole's worst part, which
 * is what this assumes.
 *
 * How many bins is the cores this run may use, and no more than the memory
 * allows (`memoryCap`, from `partWorkerCap`): a split that would take the tab
 * down is not a faster run.
 *
 * @param {object} system  the whole model, built
 * @param {object} project the `Project`
 * @param {object} opts
 * @param {'auto'|'on'|'off'} [opts.mode]
 * @param {number} opts.workers  cores this run may use for parts
 * @param {number} [opts.memoryCap]  workers the memory allows (`partWorkerCap`)
 * @param {boolean} opts.nest    whether a worker can be started from here
 * @param {boolean} [opts.scipy] the solver is one of the SciPy ones
 * @param {number} [opts.buildMs]  what building the whole model just took
 * @param {{solveMs: number, gain?: number}|null} [opts.known]  the whole
 *   model's solve time from an earlier run, and -- when that run was split --
 *   what the split was measured to gain
 * @returns {{use: boolean, mode: string, why: string, jobs?: Array, owner?: Int32Array,
 *   keys?: string[], bins?: number[][], parts?: number, predicted?: number|null}}
 */
function planByStates(system, project, {
	mode = 'auto', workers = 1, memoryCap = Infinity, nest = true, scipy = false, buildMs = 0, known = null,
} = {}) {
	const m = mode === 'on' || mode === 'off' ? mode : 'auto';
	const no = (why) => ({ use: false, mode: m, why });
	if (m === 'off') return no('switched off');
	if (!system?.layout?.nstate) return no('the model has nothing to integrate');
	if (project?.outputMode && project.outputMode !== 'grid') {
		return no('the results are reported at the solver’s own steps, which would be different in every part');
	}
	if (scipy) return no('the SciPy solvers run in a Python runtime every part would have to download');
	if (!nest) return no('this browser cannot start a worker from a worker');
	const found = splitJobs(system);
	if (!found.ok) return no(found.why);
	const n = system.layout.nstate;
	const allowed = Math.max(1, Math.floor(Math.min(workers, memoryCap)));
	const capped = memoryCap < workers;
	if (allowed < 2) {
		return no(capped
			? 'a model this size leaves room for one worker in the page’s memory'
			: 'there is one core to run on');
	}
	// Packed by states: a bin is one build, so the work every part repeats is
	// paid once per bin whatever it holds.
	const bins = packJobs(found.jobs.map((j) => j.states), allowed);
	const binStates = bins.map((b) => b.reduce((s, j) => s + found.jobs[j].states, 0));
	const load = Math.max(...binStates.map((s) => jobCost(s, n)));
	const plan = {
		use: true, mode: m, jobs: found.jobs, owner: found.owner, keys: found.keys, bins,
		parts: found.parts, predicted: null,
		why: '',
	};
	const size = `${found.jobs.length} parts, the largest ${Math.round(100 * Math.max(...found.jobs.map((j) => j.states)) / n)}% of the states`;
	const on = `on ${bins.length} cores${capped && bins.length === allowed ? ', as many as the page’s memory allows for a model this size' : ''}`;
	if (m === 'on') {
		plan.why = `asked for: ${size}, ${on}`;
		return plan;
	}
	// Auto. A split this model has had, measured, decides: it is the answer
	// the prediction is an estimate of.
	if (known?.gain != null) {
		if (known.gain < AUTO_GAIN) {
			return no(`split, it was measured at ${known.gain.toFixed(1)}×, which is not enough to be worth it`);
		}
		plan.predicted = known.gain;
		plan.why = `${size}; measured at ${known.gain.toFixed(1)}× the last time, ${on}`;
		return plan;
	}
	if (known?.solveMs != null && Number.isFinite(known.solveMs)) {
		const S = known.solveMs;
		const B = Math.max(0, buildMs);
		const predicted = S / (PART_BUILD * B + load * S + START_MS);
		if (S < AUTO_SOLVE_MS) {
			return { ...no(`a whole solve takes ${Math.round(S)} ms, too short to be worth dividing`), predicted };
		}
		if (predicted < AUTO_GAIN) {
			return { ...no(`${size}; expected ${predicted.toFixed(1)}× ${on}, not enough`), predicted };
		}
		plan.predicted = predicted;
		plan.why = `${size}; expected ${predicted.toFixed(1)}× faster ${on}`;
		return plan;
	}
	const shape = 1 / load;
	if (n < AUTO_STATES) {
		return { ...no(`${n.toLocaleString('en')} states, too few to be worth dividing before a run has been timed`), predicted: shape };
	}
	if (shape < AUTO_GAIN_UNTIMED) {
		return { ...no(`${size}; at most ${shape.toFixed(1)}× ${on}, not enough`), predicted: shape };
	}
	plan.predicted = shape;
	plan.why = `${size}; up to ${shape.toFixed(1)}× faster ${on}`;
	return plan;
}

/**
 * The plan's bins as the jobs the workers are given: one per bin, its jobs'
 * materials together, and which of the whole model's states each files.
 *
 * @returns {{jobs: Array<{materials: string[], states: number}>, owner: Int32Array}}
 */
export function binJobs(plan) {
	const binOf = new Int32Array(plan.jobs.length);
	plan.bins.forEach((bin, b) => { for (const j of bin) binOf[j] = b; });
	const jobs = plan.bins.map((bin) => ({
		materials: bin.flatMap((j) => plan.jobs[j].materials),
		states: bin.reduce((s, j) => s + plan.jobs[j].states, 0),
	}));
	const owner = Int32Array.from(plan.owner, (j) => binOf[j]);
	return { jobs, owner };
}

/**
 * The model as one job builds it: every material switched off but its own.
 *
 * Switched off rather than removed, which is what the Index lists tab does and
 * what the builder already honours: an index that is off takes no part in the
 * run, every block indexed by its list is that much narrower, and the entries
 * that name it lie dormant. A sub-set of the catalogue follows it on its own.
 *
 * @param {object} json   the model, as `Project.toJSON` writes it
 * @param {Iterable<string>} keep  the job's materials
 * @param {{copy?: boolean}} [opts]  `copy: false` switches them off in `json`
 *   itself, for a worker that parsed its own copy of the model and has no use
 *   for a second
 */
export function partModel(json, keep, { copy: cloned = true } = {}) {
	const copy = cloned ? structuredClone(json) : json;
	const want = new Set(keep);
	for (const list of copy.index_lists ?? []) {
		if (!(list.for_contaminants || list.for_nuclides)) continue;
		list.indices = (list.indices ?? []).map((i) => {
			const idx = typeof i === 'string' ? { name: i, enabled: true } : { ...i };
			if (!want.has(idx.name)) idx.enabled = false;
			return idx;
		});
	}
	if (Array.isArray(copy.nuclides)) copy.nuclides = copy.nuclides.filter((n) => want.has(n));
	return copy;
}

/**
 * Where a job's states go in the whole model's vector: the pairs (index in the
 * job's build, index in the whole) for the states the job owns.
 *
 * @param {Map<string, number>} whole  the whole model's state keys, to index
 * @param {string[]} keys   the job's build's state keys
 * @param {Int32Array} owner  which job owns each of the whole model's states
 * @param {number} job
 * @returns {{from: Int32Array, to: Int32Array}}
 */
export function placeStates(whole, keys, owner, job) {
	const from = [];
	const to = [];
	for (let k = 0; k < keys.length; k++) {
		const i = whole.get(keys[k]);
		if (i === undefined || owner[i] !== job) continue;
		from.push(k);
		to.push(i);
	}
	return { from: Int32Array.from(from), to: Int32Array.from(to) };
}

/**
 * The far-field paths' matched layers as a run of the whole model lays them
 * out at its first instant, for a split run's parts to hold (`pinLayers`):
 * by path name, then by combination of the path's other dimensions
 * (`layerKey`), each `{d, h, q}`. Null for a model with no matched layers.
 *
 * A path's matched layers are sized by every nuclide on it at once -- the
 * shallowest penetration, or the fastest decay -- and a part holds only its
 * own materials. Left to itself a part would lay out other layers than the
 * whole model's (an independent tracer beside a sorbing chain, a first layer
 * three times thicker) and solve another path. Laid out here from the whole
 * model's settings at the start, as `FarfPath` lays them out when a run
 * starts, and handed to every part, the parts solve the whole model's path.
 *
 * Evaluates the whole system at the start: the initial state, the recorders
 * primed and the algebraic values once, as a run does before its first step.
 * A path whose settings cannot be laid out there is left to each part, which
 * says why when it runs.
 */
export function wholeLayers(system, project) {
	const paths = (system?.layout?.farfields ?? [])
		.filter((p) => typeof system.paths?.[p.farfIndex]?._layOut === 'function'
			&& system.paths[p.farfIndex].grid === 'matched');
	if (!paths.length) return null;
	const t0 = Number(project?.simulation?.start_time ?? 0);
	const y = system.initialState();
	system.primeRecorders?.(t0, y);
	const X = system.evaluateAlgebraic(t0, y);
	const space = system.layout.indexSpace;
	const out = {};
	for (const p of paths) {
		const F = system.paths[p.farfIndex];
		const combos = {};
		for (let o = 0; o < p.farf.otherWidth; o++) {
			let g;
			try { g = F._layOut(X, o); } catch { continue; }
			combos[layerKey(space, p.farf.otherDims, o)] = { d: Array.from(g.d), h: Array.from(g.h), q: g.q };
		}
		out[p.name] = combos;
	}
	return out;
}

/**
 * The parts, back into one run of the whole model.
 *
 * `outcomes[j]` is job `j`'s run: its times `t`, its states `y` flattened row
 * by row (`np` to a row), their names `keys`, the solver's `stats` and its
 * per-state held-at-zero tally `held`. Every state of the whole model is filed
 * from the job that owns it, by name: where each job's states go is worked out
 * first, and the run is filled a row at a time, every job into the row while
 * the row is in the cache. A job at a time, each job went over every row, and
 * the largest assessment's 32 parts went over its run of 1.1 GB 32 times.
 *
 * One time axis for the whole run, every part's and the same: a part that
 * took a corner the others did not -- a switch time only its blocks carry --
 * would leave a row the others have no state for. That, and a state no part
 * carried, throw; the caller solves the whole model instead.
 *
 * The counts are summed, since the parts' steps are all work the run did. The
 * held-at-zero tally is kept as a share of the state's *own* part's steps --
 * the footer divides it by the run's steps, and a state held in every step of
 * a short part is held throughout, not for a sliver of the sum.
 *
 * @param {{keys: string[], owner: Int32Array}} plan
 * @param {Array<{t: ArrayLike<number>, y: Float64Array, np: number, keys: string[],
 *   stats?: object, held?: ArrayLike<number>|null}>} outcomes
 * @returns {{t: Float64Array, rows: Float64Array[], stats: object}}
 */
export function assembleParts({ keys, owner }, outcomes) {
	const n = keys.length;
	const whole = new Map(keys.map((k, i) => [k, i]));
	const t = Float64Array.from(outcomes[0].t);
	for (const o of outcomes) {
		if (o.t.length !== t.length || Array.prototype.some.call(o.t, (v, i) => v !== t[i])) {
			throw new Error('the parts came back on different output times');
		}
	}
	const placed = outcomes.map((o, j) => placeStates(whole, o.keys, owner, j));
	const rows = new Array(t.length);
	for (let i = 0; i < t.length; i++) {
		const row = rows[i] = new Float64Array(n);
		for (let j = 0; j < outcomes.length; j++) {
			const { from, to } = placed[j];
			const y = outcomes[j].y;
			const at = i * outcomes[j].np;
			for (let k = 0; k < from.length; k++) row[to[k]] = y[at + from[k]];
		}
	}
	const filled = new Uint8Array(n);
	const share = new Float64Array(n);
	let heldAny = false;
	const stats = { nsteps: 0, nfailed: 0, nfevals: 0 };
	outcomes.forEach((o, j) => {
		const { from, to } = placed[j];
		for (let k = 0; k < to.length; k++) filled[to[k]] = 1;
		for (const key of ['nsteps', 'nfailed', 'nfevals', 'npds', 'ndecomps', 'restarts', 'breaks',
			'events', 'jumps', 'nbelowtol', 'negative']) {
			if (Number.isFinite(o.stats?.[key])) stats[key] = (stats[key] ?? 0) + o.stats[key];
		}
		if (!stats.solver && o.stats?.solver) stats.solver = o.stats.solver;
		if (o.stats?.sparse !== undefined) stats.sparse = o.stats.sparse;
		// What a part said about a far-field path's layers, once however many
		// parts the path is in.
		for (const w of o.stats?.layers ?? []) {
			stats.layers ??= [];
			if (!stats.layers.some((x) => x.block === w.block && x.message === w.message)) stats.layers.push(w);
		}
		addMethodSteps(stats, o.stats);
		if (o.held) {
			const steps = Math.max(1, o.stats?.nsteps ?? 1);
			for (let k = 0; k < from.length; k++) {
				const v = o.held[from[k]];
				if (v) { share[to[k]] = v / steps; heldAny = true; }
			}
		}
	});
	for (let i = 0; i < n; i++) {
		if (!filled[i]) throw new Error(`no part carried the state '${keys[i]}'`);
	}
	if (heldAny) {
		const held = new Int32Array(n);
		for (let i = 0; i < n; i++) held[i] = Math.round(share[i] * stats.nsteps);
		stats.held = held;
	}
	return { t, rows, stats };
}

/**
 * A part's run as the coordinator takes it back (`assembleParts`): its times,
 * its states row after row, their names, the solver's account and its tally of
 * states held at nought, and what it took. The names may be handed in, worked
 * out once for a part solved many times.
 */
export function partOutcome(results, { keys = null, timing = {} } = {}) {
	const layout = results.system.layout;
	const named = keys ?? stateKeys(layout);
	if (!named) throw new Error('two states of this part share a name');
	const np = layout.nstate;
	const T = results.t.length;
	const y = new Float64Array(T * np);
	for (let i = 0; i < T; i++) y.set(results.y[i], i * np);
	const t = Float64Array.from(results.t);
	const held = results.stats.held ? Float64Array.from(results.stats.held) : null;
	const { held: _held, ...stats } = results.stats;
	return {
		t, y, np, keys: named, held, stats, timing: { ...results.timing, ...timing },
	};
}

/**
 * A job's model, built -- switching back on any material its equations name
 * outright.
 *
 * An equation may pin one material by name: `k[C-14]`, a coefficient read at
 * carbon-14 for every nuclide. The builder refuses a
 * pin to an index that is off, and a job has every material but its own off.
 * The pin is safe to honour: what it reads cannot depend on a state, since a
 * state read that way would have put the two jobs' states in one part. So the
 * material is switched on in this job's build -- its states come along, are
 * integrated for nothing, and are not the ones kept, which come from the job
 * that owns them -- and the build is tried again.
 *
 * @param {object} json  the job's model, from `partModel`
 * @param {{Project: Function, buildSystem: Function}} engine  passed in so this
 *   module stays free of the builder
 * @returns {{project: object, system: object, pinned: string[]}}
 */
export function buildPart(json, { Project, buildSystem }) {
	let model = json;
	const pinned = [];
	for (;;) {
		try {
			const project = new Project(model);
			return { project, system: buildSystem(project), pinned };
		} catch (e) {
			const m = /'([^']+)' is disabled in '([^']+)'/.exec(e?.message ?? '');
			if (!m || pinned.includes(m[1]) || !isMaterialIndex(model, m[1])) throw e;
			pinned.push(m[1]);
			model = switchOn(model, m[1]);
		}
	}
}

/** Whether `name` is an index of the model's material lists, on or off. */
function isMaterialIndex(json, name) {
	return (json.index_lists ?? []).some((l) => (l.for_contaminants || l.for_nuclides)
		&& (l.indices ?? []).some((i) => (typeof i === 'string' ? i : i?.name) === name));
}

/** The model with material `name` switched back on. */
function switchOn(json, name) {
	const copy = structuredClone(json);
	for (const list of copy.index_lists ?? []) {
		if (!(list.for_contaminants || list.for_nuclides)) continue;
		for (const i of list.indices ?? []) if (i && typeof i === 'object' && i.name === name) i.enabled = true;
	}
	if (Array.isArray(copy.nuclides) && !copy.nuclides.includes(name)) {
		// In the catalogue's order, which is the order the shorthand keeps.
		const order = (copy.index_lists ?? []).find((l) => l.for_contaminants)?.indices ?? [];
		const on = new Set([...copy.nuclides, name]);
		copy.nuclides = order.map((i) => (typeof i === 'string' ? i : i.name)).filter((n) => on.has(n));
	}
	return copy;
}
