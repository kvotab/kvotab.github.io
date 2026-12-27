/**
 * Which of a run's outputs are shown before anybody has picked one: what a
 * chart opens on, and what the answer of a tornado, a sensitivity design or a
 * sweep is given for first.
 */

/**
 * How many of the model's endpoints: the first few blocks of the list, which
 * for most assessments is the whole of it.
 */
const ENDPOINT_BLOCKS = 3;

/**
 * The model's endpoints first, where it names any: the results it was set up to
 * keep are what its chart is about. An assessment of forty thousand series that
 * opened on its last compartment opened on nothing in particular, and the two
 * blocks the assessment reports were somewhere in a list of all of them.
 *
 * The first few of them, though, and not every one: an assessment's list can
 * name three hundred blocks over fifty nuclides, and a chart that opens on all
 * of them opens on a dozen panels nobody asked for.
 *
 * @param {Array<{kind?: string, block?: string, label?: string}>} outputs
 * @param {string[]} endpoints  the model's, in their order (`endpoints` in ./edit.js)
 * @param {object} [room]
 * @param {number} [room.few]   how many series where the model names no
 *   endpoints: one colour set, so that a chart opens with eight solid lines
 *   rather than with thirty-two in four styles
 * @param {number} [room.most]  how many of its endpoints'
 * @returns {number[]}  places in `outputs`
 */
export function outputsFirst(outputs, endpoints, { few = 8, most = 400 } = {}) {
	const all = outputs.map((o, i) => ({ o, i }));
	if (endpoints.length) {
		const rank = new Map(endpoints.map((n, k) => [n, k]));
		const mine = all.map(({ o, i }) => ({ i, k: rank.get(o.block ?? o.label ?? '') })).filter(({ k }) => k !== undefined);
		if (mine.length) {
			mine.sort((a, b) => a.k - b.k || a.i - b.i);
			const first = new Set([...new Set(mine.map(({ k }) => k))].slice(0, ENDPOINT_BLOCKS));
			return mine.filter(({ k }) => first.has(k)).slice(0, most).map(({ i }) => i);
		}
	}
	// Every compartment of a small model; of a larger one, the last of them.
	const compartments = all.filter(({ o }) => o.kind === 'compartment');
	if (compartments.length) {
		const last = compartments[compartments.length - 1].o.block;
		return (compartments.length <= few ? compartments : compartments.filter(({ o }) => o.block === last))
			.slice(0, few).map(({ i }) => i);
	}
	// A parameter is a flat line: worth being able to put on a chart, never
	// worth being what the chart opens on -- unless it is all this model has,
	// which is the case of a model still being built.
	const computed = all.filter(({ o }) => o.kind !== 'parameter');
	return (computed.length ? computed : all).slice(0, few).map(({ i }) => i);
}
