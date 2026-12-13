/**
 * A run's series as a worker reads them for the page: some of them, in their
 * order (`seriesOf`), or groups of them added up (`groupSums`) -- from the
 * engine where it holds the run, or worked out from the states here. Apart
 * from ./sim-worker.js so that what is read at once can be tested as it is.
 */

/**
 * The series of these outputs of a run held here, in their order: from the
 * engine where it holds the run, or worked out here. A run brought here whole
 * while they were being fetched -- the engine let go of it then -- answers for
 * them here, by the same numbers.
 *
 * @param {{results: object, outputs: {at: (k: number) => object}}} held  the
 *   run as the worker holds it: its results and its list of outputs
 * @param {number[]} indices  outputs, by number in that list
 * @returns {Promise<Float64Array[]>}
 */
export async function seriesOf(held, indices) {
	const results = held.results;
	// Read an output at a time where the list is an engine's (`PackedOutputs`).
	const outputs = indices.map((i) => held.outputs.at(i));
	if (!results.onEngine) return results.seriesMany(outputs);
	try {
		return await results.fetchSeries(outputs);
	} catch (e) {
		if (held.results === results || held.results.onEngine) throw e;
		// As the run here lists them: the same series, by the same numbers.
		return held.results.seriesMany(indices.map((i) => held.outputs.at(i)));
	}
}

/** How many series a sum reads of an engine at once: 28 MB of them at 429 output times. */
export const ENGINE_SUMS_AT_ONCE = 8192;

/**
 * Groups of a run's series, each added up in the order it lists them -- as a
 * scene adds up a shape's (`shapeValues` in ../domain/scenevalues.js), so the
 * same to the bit. What a picture of the run reads: on an assessment its
 * shapes' series are every compartment's of every nuclide, 72,800 of them and
 * a quarter of a gigabyte, which the page kept for as long as it kept the
 * run, where their sums are a hundred kilobytes. Read from the engine holding
 * the run `ENGINE_SUMS_AT_ONCE` at a time and let go of as each batch is added
 * in; worked out here in one pass over the rows, which costs what it costs
 * however many are read out of it (`seriesMany`).
 *
 * @param {object} held  as `seriesOf` takes it
 * @param {number[][]} groups  each a list of outputs, by number
 * @param {number} [most]  how many series are read at once
 * @returns {Promise<Float64Array[]>} a sum a group, over the run's times
 */
export async function groupSums(held, groups, most = held.results.onEngine ? ENGINE_SUMS_AT_ONCE : Infinity) {
	const times = held.results.t.length;
	const out = groups.map(() => new Float64Array(times));
	// Pieces of groups, [group, from, to], up to `most` series between them.
	let batch = [];
	let size = 0;
	const add = async () => {
		if (!batch.length) return;
		const wanted = [...new Set(batch.flatMap(([g, a, b]) => groups[g].slice(a, b)))];
		const read = await seriesOf(held, wanted);
		const col = new Map(wanted.map((i, j) => [i, read[j]]));
		for (const [g, a, b] of batch) {
			const o = out[g];
			for (let p = a; p < b; p++) {
				const c = col.get(groups[g][p]);
				for (let k = 0; k < times; k++) o[k] += c[k];
			}
		}
		batch = [];
		size = 0;
	};
	for (let g = 0; g < groups.length; g++) {
		for (let a = 0; a < groups[g].length;) {
			const b = Math.min(groups[g].length, a + (most - size));
			batch.push([g, a, b]);
			size += b - a;
			a = b;
			if (size >= most) await add();
		}
	}
	await add();
	return out;
}
