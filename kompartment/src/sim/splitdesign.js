/**
 * A probabilistic run whose realisations are each solved in the model's
 * independent parts at once, one realisation after another.
 *
 * A pool of workers solves realisations side by side, each whole on a core of
 * its own (../worker/prob-pool.js), and each holds a whole realisation as it
 * solves it -- on an assessment, gigabytes -- so the memory of the tab, which
 * they all share, can leave room for only two or three of them on a machine of
 * ten cores. And those few slow each other down far more than their count
 * suggests: they share the tab's memory and its room for compiled code, and
 * on a model of three hundred thousand states two at once took five minutes
 * each where the model's run split into its parts took little more than one.
 * A model that falls apart into independent decay chains is solved faster in
 * its parts at once (./split.js) than whole on one core; one realisation at a
 * time, so solved, is then faster than the few the memory has room for side
 * by side, and holds one realisation, not several.
 *
 * The run is set out as any is (`sampleFrame` in ./probabilistic.js): the
 * design drawn, what is kept. Each realisation's inputs are applied to the
 * whole model here, and sent to every part by name (`inputsOf`), which sets
 * them in its own build (`setInputs`) and draws the realisation's events from
 * the same seed; the parts' states come back named, and are filed into one run
 * of the whole model (`assembleParts`), whose series are taken as those of a
 * run solved whole are. Not bit for bit a whole solve's, as a split run is
 * not: each part takes the steps its own states need.
 *
 * Each part is built once, for the whole run (`openPart`): by a worker of its
 * own (../worker/sim-worker.js), or anything else that answers the same way,
 * as a test does on one thread.
 */

import { assembleParts, buildPart, partOutcome, stateKeys } from './split.js';
import {
	inputsOf, isSample, namedInputs, setInputs, drawDisruptions, gridShare, FIRST_TRIES,
} from './probabilistic.js';
import { run, Results } from './runner.js';
import { buildSystem } from './builder.js';
import { Project } from '../domain/project.js';

/**
 * One part of a model, built to solve realisation after realisation.
 *
 * @param {object} model  the part's model, from `partModel` in ./split.js
 * @returns {{project: Project, system: object,
 *   solve: (payload: {inputs: object, layers?: object|null},
 *     opts?: {signal?: {aborted: boolean}, onProgress?: (fraction: number, at: number) => void}) => object}}
 *   where `solve` sets a realisation's inputs (`inputsOf`, with `i`, `seed`
 *   and `sample`), solves the part on the output grid with the whole model's
 *   far-field layers, and answers with its run as `assembleParts` takes it
 */
export function openPart(model) {
	const { project, system } = buildPart(model, { Project, buildSystem });
	// The generated code's text is for the page's Code tab, which a part
	// never shows.
	system.source = null;
	const named = namedInputs(project, system);
	// The same for every realisation: worked out once.
	const keys = stateKeys(system.layout);
	if (!keys) throw new Error('two states of this part share a name');
	return {
		project,
		system,
		solve({ inputs, layers = null }, { signal, onProgress } = {}) {
			setInputs(system, named, inputs);
			drawDisruptions(system, inputs?.seed ?? 1, inputs?.i ?? 0, { sample: inputs?.sample !== false });
			// `onGrid`, as every realisation is solved: see `runProbabilistic`.
			const results = run(project, {
				system, onGrid: true, layers, signal, onProgress,
			});
			return partOutcome(results, { keys });
		},
	};
}

/**
 * The realisations of a run set out (`frame`), each solved in its parts.
 *
 * @param {object} frame  `sampleFrame`, of the whole model
 * @param {object} how
 * @param {string[]} how.keys  the whole model's state names (`planSplit`'s `keys`)
 * @param {Int32Array} how.owner  which part owns each state (`binJobs`)
 * @param {Array<{solve: (payload: object, onProgress?: (fraction: number, at: number) => void) => Promise<object>}>} how.parts
 *   each solves a realisation of its part, given its inputs and the whole
 *   model's far-field layers (`openPart`'s `solve`), and answers with its run
 * @param {() => object|null} [how.layersOf]  the whole model's far-field
 *   layers for the realisation applied (`wholeLayers` in ./split.js): a
 *   path's layers are laid out by what its realisation draws
 * @param {() => boolean} [how.stopped]  whether the run has been stopped
 * @param {(done: number, total: number, part: number) => void} [how.onProgress]
 *   how many realisations are in, and how far along the one solving is
 * @returns {Promise<object|null>} what the run came to, as
 *   `runProbabilistic`'s; null where it was stopped
 */
export async function runSplitRealisations(frame, {
	keys, owner, parts, layersOf = null, stopped = () => false, onProgress = null,
}) {
	const {
		project, system, design, from, to, span, grid, apply, take, fail,
	} = frame;
	// A tornado's points and a sensitivity design's are not realisations of
	// anything, and draw no events (`applyPoint`).
	const sample = isSample(design);
	let solved = 0;
	let early = 0;
	for (let i = from; i < to; i++) {
		if (stopped()) return null;
		apply(i);
		const payload = {
			inputs: { ...inputsOf(system, design), i, seed: design.seed ?? 1, sample },
			layers: layersOf ? layersOf() : null,
		};
		// How far along it is: as far as its parts are, on average -- the
		// slowest of them is what it waits for, but one part's clock alone
		// would stand still while the others finish.
		const along = parts.map(() => 0);
		// Every part's answer waited for, failed or not, before the next
		// realisation is sent: a worker still on this one would take the
		// next one's inputs only after it.
		const settled = await Promise.allSettled(parts.map((part, b) => part.solve(payload, (_fraction, at) => {
			if (!Number.isFinite(at)) return;
			along[b] = gridShare(grid, at);
			onProgress?.(i - from, span, along.reduce((sum, f) => sum + f, 0) / along.length);
		})));
		if (stopped()) return null;
		try {
			const wrong = settled.find((s) => s.status === 'rejected');
			if (wrong) throw wrong.reason;
			const { t, rows, stats } = assembleParts({ keys, owner }, settled.map((s) => s.value));
			take(i, new Results({ project, system, solution: { t, y: rows, stats } }));
			solved += 1;
		} catch (e) {
			// The first ones failing, as many as a slice tries, is the model
			// that will not solve, not a draw -- or the last of the run with
			// none solved; a realisation that fails after one has run is
			// counted and the run goes on, as one solved whole is. A sweep's
			// first is the model at its own values: that one failing is the
			// model, or the parts, and any other is only that value.
			if (!solved && (design.stats.sweep ? i === 0 : ++early >= FIRST_TRIES || i + 1 >= to)) throw e;
			fail(i, e);
		}
		onProgress?.(i - from + 1, span, 0);
	}
	return frame.finish();
}
