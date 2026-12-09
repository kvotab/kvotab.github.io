/* ==========================================================================
   distributions.html: THE JOBS THAT CAN TAKE SECONDS

   Fitting every family to a sample (fit.js), the draws of a Monte Carlo
   expression (mc.js) and the Sample tab's draws (sampling.js), by name:
   what the page's worker runs (worker.js), and what the page runs itself
   when it has no worker. One list, so the two cannot differ.
   ========================================================================== */

import { fitAll } from './fit.js';
import { runMonteCarlo } from './mc.js';
import { sampleJob } from './sampling.js';

/**
 * Run a job here and now.
 *
 * @param {'fit'|'mc'|'sample'} type
 * @param {Object} payload
 * @param {function(number, number, string)} [progress]   (done, total, what) for a fit and for samples
 */
export function runJobHere(type, payload, progress) {
  if (type === 'fit') return fitAll(payload.values, payload.opts, progress);
  if (type === 'mc') return runMonteCarlo(payload.specs, payload.expr, payload.n, payload.seed, payload.scheme);
  if (type === 'sample') return sampleJob(payload, progress);
  throw new Error(`Unknown job ${type}`);
}

/** The buffers of a job's result that a worker hands over instead of copying. */
export function transferables(type, result) {
  if (type === 'mc') return [result.values.buffer];
  if (type === 'sample') return result.columns.filter((c) => c.values).map((c) => c.values.buffer);
  return [];
}
