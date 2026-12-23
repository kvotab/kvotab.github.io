/* ==========================================================================
   distributions.html: THE JOBS THAT CAN TAKE SECONDS

   Fitting every family to a sample (fit.js) or to percentiles
   (pointfit.js), sampling a fit to see how good it is (bootstrap.js), the
   draws of a Monte Carlo expression (mc.js), the Sample tab's draws
   (sampling.js) and a comparison of two large sets of data (calcmath.js), by
   name: what the page's worker runs (worker.js), and what the page runs
   itself when it has no worker. One list, so the two cannot differ.
   ========================================================================== */

import { fitAll } from './fit.js';
import { runMonteCarlo } from './mc.js';
import { sampleJob } from './sampling.js';
import { bootstrapFit } from './bootstrap.js';
import { pointFitJob } from './pointfit.js';
import { makeDistribution } from './dist.js';
import { compare } from './calcmath.js';

/**
 * Run a job here and now.
 *
 * @param {'fit'|'points'|'bootstrap'|'mc'|'sample'|'compare'} type
 * @param {Object} payload
 * @param {function(number, number, string)} [progress]   (done, total, what), for all but an expression and a comparison
 */
export function runJobHere(type, payload, progress) {
  if (type === 'fit') return fitAll(payload.values, payload.opts, progress);
  if (type === 'mc') return runMonteCarlo(payload.specs, payload.expr, payload.n, payload.seed, payload.scheme, payload.pairs);
  if (type === 'sample') return sampleJob(payload, progress);
  if (type === 'points') return pointFitJob(payload, progress);
  if (type === 'bootstrap') return bootstrapFit(payload, progress);
  if (type === 'compare') return compare(makeDistribution(payload.x), makeDistribution(payload.y));
  throw new Error(`Unknown job ${type}`);
}

/** The buffers of a job's result that a worker hands over instead of copying. */
export function transferables(type, result) {
  if (type === 'mc') return [result.values.buffer];
  if (type === 'sample') return result.columns.filter((c) => c.values).map((c) => c.values.buffer);
  return [];
}
