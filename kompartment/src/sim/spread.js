/**
 * The spread of a set of realisations at each time: the statistics a sample is
 * drawn with.
 *
 * A probabilistic run here is summarised by these (see ./probabilistic.js),
 * and so is a probabilistic run another tool stored (../io/ecoruns.js) -- one
 * definition, so a band beside a band is the same statistic of both.
 *
 * Both read a series realisation-major: `values[i * times + j]` is
 * realisation i at time j.
 */

/** The band a probabilistic result is drawn as, unless the model says otherwise. */
const QUANTILES = [0.05, 0.25, 0.5, 0.75, 0.95];

/**
 * The percentiles a run's bands are drawn at.
 *
 * The model's own list where it has one -- GoldSim keeps the percentile pairs
 * with the model, and so does this -- else the default. Always with the median,
 * because the line through the band is the median and a band with no line is
 * a cloud. Sorted and deduplicated, so a pair typed twice is one pair.
 */
export function percentilesFor(list) {
	const want = new Set([0.5]);
	for (const p of Array.isArray(list) ? list : QUANTILES) {
		const v = Number(p);
		if (Number.isFinite(v) && v > 0 && v < 1) want.add(v);
	}
	return [...want].sort((a, b) => a - b);
}

/**
 * The band at each time: the quantiles asked for, across realisations.
 *
 * Sorted per time rather than interpolated between order statistics, which is
 * the definition anyone checking this by hand would use. Realisations that
 * failed are NaN and are left out, so a band is over what actually ran and the
 * count says how many that was. A `mask` -- 1 to use a realisation, 0 not to
 * -- leaves out the rest, which is how a band is drawn over the categories of
 * realisation a reader has chosen to keep.
 *
 * @returns {{q: number, y: Float64Array}[]} in the order asked for
 */
export function quantiles(values, times, iterations, qs = [0.05, 0.5, 0.95], mask = null) {
	const out = qs.map((q) => ({ q, y: new Float64Array(times) }));
	const column = new Float64Array(iterations);
	for (let j = 0; j < times; j++) {
		let n = 0;
		for (let i = 0; i < iterations; i++) {
			if (mask && !mask[i]) continue;
			const v = values[i * times + j];
			if (Number.isFinite(v)) column[n++] = v;
		}
		const slice = column.subarray(0, n);
		slice.sort();
		for (let k = 0; k < qs.length; k++) {
			out[k].y[j] = n ? slice[Math.min(n - 1, Math.max(0, Math.round(qs[k] * (n - 1))))] : NaN;
		}
	}
	return out;
}

/** The mean at each time, over the realisations that ran. */
export function meanOf(values, times, iterations, mask = null) {
	const out = new Float64Array(times);
	for (let j = 0; j < times; j++) {
		let sum = 0;
		let n = 0;
		for (let i = 0; i < iterations; i++) {
			if (mask && !mask[i]) continue;
			const v = values[i * times + j];
			if (Number.isFinite(v)) { sum += v; n++; }
		}
		out[j] = n ? sum / n : NaN;
	}
	return out;
}

/**
 * The chance at each time that a realisation is over a limit: of those that
 * ran, the share above it -- above, not at it. NaN at a time none ran at.
 */
export function chanceOver(values, times, iterations, limit, mask = null) {
	const out = new Float64Array(times);
	for (let j = 0; j < times; j++) {
		let over = 0;
		let n = 0;
		for (let i = 0; i < iterations; i++) {
			if (mask && !mask[i]) continue;
			const v = values[i * times + j];
			if (!Number.isFinite(v)) continue;
			n++;
			if (v > limit) over++;
		}
		out[j] = n ? over / n : NaN;
	}
	return out;
}

/**
 * How many realisations are over a limit at some time, and of how many: those
 * that ran, as in `chanceOver`.
 *
 * @returns {Float64Array} `[over, of]`
 */
export function everOver(values, times, iterations, limit, mask = null) {
	let over = 0;
	let ran = 0;
	for (let i = 0; i < iterations; i++) {
		if (mask && !mask[i]) continue;
		let has = false;
		let goes = false;
		for (let j = 0; j < times && !goes; j++) {
			const v = values[i * times + j];
			if (!Number.isFinite(v)) continue;
			has = true;
			goes = v > limit;
		}
		if (has) ran++;
		if (goes) over++;
	}
	return Float64Array.of(over, ran);
}

/**
 * One series of a sample added into a running sum, realisation by realisation
 * and time by time: what a shape of a scene holds in each realisation is the
 * sum of its series, as it is in a run (`shapeValues` in
 * ../domain/scenevalues.js). A varied parameter, one number a realisation
 * (`stride` 1), counts that number at every time. A realisation that failed is
 * NaN in every series, and so in the sum.
 *
 * @param {Float64Array} sum  `iterations * times`, realisation-major
 * @param {ArrayLike<number>} values  `iterations * stride`
 */
export function addSeries(sum, values, iterations, times, stride = times) {
	if (stride === times) {
		for (let x = 0; x < sum.length; x++) sum[x] += values[x];
		return sum;
	}
	for (let i = 0; i < iterations; i++) {
		const v = values[i * stride];
		for (let j = 0; j < times; j++) sum[i * times + j] += v;
	}
	return sum;
}

/** A sum over a shape's volume, for a picture of concentrations: divided, as a run's is. */
export function overVolume(sum, volume) {
	if (volume != null) for (let x = 0; x < sum.length; x++) sum[x] /= volume;
	return sum;
}

/**
 * One statistic of a series of a sample at each time, by name: the `mean`, the
 * percentile `q` (`quantiles`), or the chance of being `over` the `limit`. And
 * one that is of no one time: how many are `ever` over it, and of how many.
 */
export function sampleStatistic(values, times, iterations, { which, q, limit }, mask = null) {
	if (which === 'mean') return meanOf(values, times, iterations, mask);
	if (which === 'over') return chanceOver(values, times, iterations, Number(limit), mask);
	if (which === 'ever') return everOver(values, times, iterations, Number(limit), mask);
	return quantiles(values, times, iterations, [Number.isFinite(q) ? q : 0.5], mask)[0].y;
}

/**
 * The most numbers a reading of the spread on a scene reads -- every series of
 * every shape, at every realisation and output time -- before it is refused:
 * two hundred million is 1.6 GB read, which a sample an engine holds sends
 * over the network, and some seconds of adding up.
 */
export const SPREAD_MOST = 2e8;

/** How many series of a shape are read at once: memory held a shape, not the whole of its nuclides. */
export const SPREAD_BATCH = 8;
