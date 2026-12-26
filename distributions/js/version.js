/* ==========================================================================
   distributions.html: WHICH VERSION THIS IS

   For the foot of the Help and for a report, so that a number can be traced
   to the code that made it: the day the page's modules were last changed, and
   a stamp made from what is in all of them. And the files of the page's
   worker, which are asked for again when the version is a new one (crew.js).
   All of it is written by tests/stamp.mjs.
   ========================================================================== */

export const DAY = '2026-12-26';
export const BUILD = '3bcc4277';

/** The version in words, as a report has it. */
export const VERSION = `${DAY} (${BUILD})`;

/** The worker and every module it brings with it. */
export const WORKER_FILES = [
  './special.js',
  './numeric.js',
  './kit.js',
  './shapes.js',
  './continuous.js',
  './discrete.js',
  './families.js',
  './expect.js',
  './empirical.js',
  './mixture.js',
  './dist.js',
  './limits.js',
  './fit.js',
  './expr.js',
  './rng.js',
  './format.js',
  './correlate.js',
  './sampling.js',
  './mc.js',
  './bootstrap.js',
  './solve.js',
  './pointfit.js',
  './calcmath.js',
  './jobs.js',
  './worker.js',
];
