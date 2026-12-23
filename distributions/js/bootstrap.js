/* ==========================================================================
   distributions.html: HOW GOOD A FIT IS, BY SAMPLING IT

   The tables that turn a distance between data and a distribution into a
   p-value are for a distribution fixed before the data were seen. One fitted
   to the data lies closer to them than that, so the p-values the tables give
   are too large. The parametric bootstrap needs no table: samples as large
   as the data are drawn from the fitted distribution, each is fitted by the
   same family and method and measured against its own fit, and the p-value
   is the share of them that lie as far from their fits as the data do
   (Stute, Gonzalez Manteiga and Presedo Quindimil 1993; Davison and Hinkley
   1997, with one added above and below, so that it is never 0).

   The same fits show how far the parameters and the percentiles would move
   with another sample: the 2.5th and 97.5th percentiles of what they give
   are an interval of about 95 % for each.

   Runs in the page's worker (jobs.js).
   ========================================================================== */

import { familyById } from './families.js';
import { describeSample, sampleQuantile } from './kit.js';
import { makeDistribution } from './dist.js';
import { fitFamily } from './fit.js';
import { makeRng, streamSeed } from './rng.js';

export const BOOT_MIN = 99;
export const BOOT_MAX = 9999;
/** The most draws a run may take: samples times their size. */
export const BOOT_DRAWS_MAX = 5e7;

/** The probabilities at which the fitted cumulative curve gets its band. */
export const BAND_AT = [0.005, 0.01, 0.02, 0.03, 0.05, 0.075, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.925, 0.95, 0.97, 0.98, 0.99, 0.995];
/** The percentiles whose intervals are listed. */
export const LISTED = [1, 5, 50, 95, 99];

const interval = (list) => {
  const s = Float64Array.from(list).sort();
  return [sampleQuantile(s, 0.025), sampleQuantile(s, 0.975)];
};

/* An estimate with the spread of what the samples gave for it. */
function spread(estimate, list) {
  const good = list.filter(Number.isFinite);
  if (good.length < 20) return { estimate, se: NaN, lo: NaN, hi: NaN };
  const mean = good.reduce((a, b) => a + b, 0) / good.length;
  const se = Math.sqrt(good.reduce((a, b) => a + (b - mean) ** 2, 0) / (good.length - 1));
  const [lo, hi] = interval(good);
  return { estimate, se, lo, hi };
}

/**
 * @param {Object} job
 * @param {string} job.family    a family's id
 * @param {'mle'|'mom'} job.method
 * @param {number[]} job.values  the data
 * @param {number} job.samples   how many samples are drawn from the fit
 * @param {number} job.seed
 * @param {number} [job.trials]  the binomial's and beta-binomial's, when given
 * @param {function(number, number, string)} [progress]
 */
export function bootstrapFit({ family, method, values, samples, seed, trials }, progress = null) {
  const fam = familyById(family);
  if (!fam) throw new Error('Unknown family.');
  if (!(Number.isInteger(samples) && samples >= BOOT_MIN && samples <= BOOT_MAX)) throw new Error(`The number of samples must be a whole number from ${BOOT_MIN} to ${BOOT_MAX.toLocaleString('en')}.`);
  const data = describeSample(values);
  if (samples * data.n > BOOT_DRAWS_MAX) throw new Error(`${samples.toLocaleString('en')} samples of ${data.n.toLocaleString('en')} values are more than the ${BOOT_DRAWS_MAX.toLocaleString('en')} draws one run may take.`);
  const opts = { errors: false, trials };
  const fit = fitFamily(fam, data, method, opts);
  if (fit.why) throw new Error(`The ${fam.label.toLowerCase()} ${fit.why}.`);
  const D = makeDistribution({ family: fam.id, params: fit.params });
  const rng = makeRng(streamSeed(seed, 'bootstrap'));
  const n = data.n;
  /* of the samples that have the test, those that lie as far from their fit as the data do */
  const tests = { ks: { of: 0, farther: 0 }, ad: { of: 0, farther: 0 }, cvm: { of: 0, farther: 0 }, chi2: { of: 0, farther: 0 } };
  const count = (test, has, farther) => { if (!has) return; test.of++; if (farther) test.farther++; };
  const params = fam.params.map((p) => ({ key: p.key, got: [] }));
  const quantiles = BAND_AT.map(() => []);
  const listed = LISTED.map(() => []);
  let done = 0;
  let failed = 0;
  let last = 0;
  const x = new Float64Array(n);
  for (let b = 0; b < samples; b++) {
    if (progress && b - last >= samples / 200) { last = b; progress(b, samples, fam.label); }
    for (let i = 0; i < n; i++) { const u = rng(); x[i] = D.at(u, 1 - u); }
    const s = describeSample(x);
    const f = fitFamily(fam, s, method, opts);
    if (f.why) { failed++; continue; }
    done++;
    for (const k of ['ks', 'ad', 'cvm']) count(tests[k], !Number.isNaN(f[k]), f[k] >= fit[k]);
    /* the cells of a chi-square differ from sample to sample: by its own p-value */
    count(tests.chi2, !Number.isNaN(f.chi2p), f.chi2p <= fit.chi2p);
    for (const p of params) p.got.push(f.params[p.key]);
    const F = makeDistribution({ family: fam.id, params: f.params });
    BAND_AT.forEach((p, j) => quantiles[j].push(F.at(p, 1 - p)));
    LISTED.forEach((p, j) => listed[j].push(F.at(p / 100, 1 - p / 100)));
  }
  if (progress) progress(samples, samples, '');
  if (done < BOOT_MIN / 2) throw new Error(`Only ${done} of ${samples} samples of the fitted distribution could be fitted again.`);
  const pOf = (name) => (Number.isNaN(fit[name]) || !tests[name].of ? NaN : (1 + tests[name].farther) / (1 + tests[name].of));
  return {
    family, method, n, samples, done, failed, seed,
    fit: { params: fit.params, ks: fit.ks, ksP: fit.ksP, ad: fit.ad, adP: fit.adP, cvm: fit.cvm, chi2: fit.chi2, chi2df: fit.chi2df, chi2p: fit.chi2p },
    p: { ks: pOf('ks'), ad: pOf('ad'), cvm: pOf('cvm'), chi2: pOf('chi2') },
    params: Object.fromEntries(params.map((p) => [p.key, spread(fit.params[p.key], p.got)])),
    percentiles: LISTED.map((p, j) => ({ p, ...spread(D.at(p / 100, 1 - p / 100), listed[j]) })),
    band: BAND_AT.map((p, j) => { const [lo, hi] = interval(quantiles[j].filter(Number.isFinite)); return { p, lo, hi }; }),
  };
}
