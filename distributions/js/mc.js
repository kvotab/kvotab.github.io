/* ==========================================================================
   distributions.html: MONTE CARLO OF AN EXPRESSION

   The draws behind a Monte Carlo distribution: each distribution the
   expression names is drawn n times by a sampling scheme (sampling.js:
   simple random, Latin hypercube, centred Latin hypercube, Sobol, Halton)
   from a stream of its own (the seed and the distribution's letter make the
   stream, so changing one distribution leaves the others' draws as they
   were; in the sequences the letter is the dimension, so the draws of the
   letters fill their joint probabilities evenly), in an order that has the
   rank correlations asked for between them (correlate.js), the expression
   is evaluated draw by draw, and the results that are not finite numbers
   are counted and left out. Each distribution's rank correlation with the
   result comes with them. Runs in the page's worker, or in the page when
   there is none.
   ========================================================================== */

import { makeDistribution } from './dist.js';
import { parseExpression, evaluateExpression } from './expr.js';
import { uniformsFor, drawAt, SCHEMES } from './sampling.js';
import { inputRanks } from './correlate.js';

export const MC_MAX = 1000000;

/** What is wrong with a number of draws, or with a seed; '' for nothing. */
export const wrongDraws = (n) => (Number.isInteger(n) && n >= 2 && n <= MC_MAX ? '' : `The number of draws must be a whole number from 2 to ${MC_MAX.toLocaleString('en')}.`);
export const wrongSeed = (seed) => (Number.isInteger(seed) ? '' : 'The seed must be a whole number.');

/**
 * @param {Object<string, Object>} specs  the spec of each letter the expression may name
 * @param {string} expr
 * @param {number} n
 * @param {number} seed
 * @param {string} [scheme]   one of sampling.js's SCHEMES
 * @param {Array<{a: string, b: string, r: number}>} [pairs]   the rank correlations asked for
 * @returns {{values: Float64Array, dropped: number, inputs: Array<{letter: string, rho: number}>}}
 */
export function runMonteCarlo(specs, expr, n, seed, scheme = 'random', pairs = []) {
  if (!SCHEMES.some(([k]) => k === scheme)) throw new Error(`Unknown sampling scheme ${scheme}.`);
  if (wrongDraws(n)) throw new Error(wrongDraws(n));
  const { tree, variables } = parseExpression(expr, (name) => Object.prototype.hasOwnProperty.call(specs, name));
  if (!variables.length) throw new Error('The expression names no distribution.');
  const env = {};
  const drawn = uniformsFor(scheme, n, seed, pairs);
  for (const letter of variables) env[letter] = drawAt(makeDistribution(specs[letter]), drawn(letter)).values;
  const raw = evaluateExpression(tree, env, n);
  /* the expression of one letter alone is its draws themselves, which are still wanted below */
  const all = typeof raw === 'number' ? new Float64Array(n).fill(raw) : Float64Array.from(raw);
  const inputs = inputRanks(env, all);
  let kept = 0;
  for (let i = 0; i < n; i++) if (Number.isFinite(all[i])) all[kept++] = all[i];
  return { values: all.slice(0, kept), dropped: n - kept, inputs };
}
