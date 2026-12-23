/* ==========================================================================
   distributions.html: FITTING FAMILIES TO PERCENTILES

   Often all that is known of a quantity is a few percentiles: a table in a
   report, or what somebody who knows it was asked for ("one time in twenty
   it is above 50"). With as many of them as a family has parameters they
   fix it ("known values", solve.js); with more, no member of a family has
   them all, and the one that comes nearest is found: the least sum of
   squared differences between the probabilities given and the fitted
   distribution's at the same values, the measure of the Sheffield
   Elicitation Framework (Oakley and O'Hagan). Differences in probability
   weigh a value in the middle and one in a tail alike, whatever the
   quantity's unit.

   The search is Nelder-Mead over a family's free parameters, from several
   starts: the member with the mean and spread the percentiles suggest, the
   family's defaults moved to where they lie, and the members through as
   many of them as it can pass through.

   Runs in the page's worker (jobs.js).
   ========================================================================== */

import { FAMILIES, familyById, fixedKeys, reachOf } from './families.js';
import { makeDistribution } from './dist.js';
import { nelderMead } from './numeric.js';
import { normQuantile, withDeadline, TIME_UP } from './special.js';
import { solveKnown, matchFamily } from './solve.js';

/* Below one degree of freedom Student's t has tails so flat that a
   percentile far out costs next to nothing wherever it lies, and the search
   ends there with a spike and no spread: none of that is a fit. */
const LEAST = { studentt: { nu: 1 } };

/** Off by less than this is through the points: what is left is rounding. */
export const THROUGH = 1e-6;

/** The time one family's search gets, in milliseconds. */
const FAMILY_TIME_MS = 2500;

/** The families percentiles are fitted by: the continuous ones a search can move. */
export const pointFamilies = () => FAMILIES.filter((f) => f.kind === 'continuous' && f.free);

/**
 * '' or what is wrong with a list of percentiles, in words.
 * @param {number[][]} rows   [per cent, value]
 */
export function whyNotPoints(rows) {
  if (rows.length < 2) return 'Give at least two percentiles, one on a line: the per cent, then the value.';
  if (rows.some(([p]) => !(p > 0 && p < 100))) return 'Every percentile must lie between 0 and 100.';
  const s = sortPoints(rows);
  for (let i = 1; i < s.length; i++) {
    if (s[i][0] === s[i - 1][0]) return `The ${s[i][0]} % value is given twice.`;
    if (!(s[i][1] > s[i - 1][1])) return `The values must rise with the per cent: ${s[i][1]} at ${s[i][0]} % is not above ${s[i - 1][1]} at ${s[i - 1][0]} %.`;
  }
  return '';
}

export const sortPoints = (rows) => rows.slice().sort((a, b) => a[0] - b[0]);

/* The mean and SD of the normal nearest the points: a straight line through their normal scores. */
function normalThrough(pts) {
  const z = pts.map(([p]) => normQuantile(p / 100));
  const n = pts.length;
  const mz = z.reduce((a, b) => a + b, 0) / n;
  const mx = pts.reduce((a, r) => a + r[1], 0) / n;
  let szx = 0; let szz = 0;
  pts.forEach((r, i) => { szx += (z[i] - mz) * (r[1] - mx); szz += (z[i] - mz) ** 2; });
  const sd = szx / szz;
  return { mu: mx - sd * mz, sigma: sd };
}

/**
 * One family's member nearest the points.
 *
 * @param {Object} fam
 * @param {number[][]} pts   sorted [per cent, value]
 * @returns {Object} { family, label, k, params, rms, worst, at } or { family, label, why }
 */
export function fitPoints(fam, pts) {
  const base = { family: fam.id, label: fam.label, k: fam.free.keys.length };
  if (base.k > pts.length) return { ...base, why: `has ${base.k} parameters to find; give at least ${base.k} percentiles` };
  const [lo, hi] = reachOf(fam, fam.defaults);
  if (pts[0][1] <= lo || pts[pts.length - 1][1] >= hi) return { ...base, why: `lies ${Number.isFinite(hi) ? `between ${lo} and ${hi}` : `above ${lo}`} only` };
  const p0 = { ...fam.defaults };
  const least = Object.entries(LEAST[fam.id] || {});
  const u = pts.map(([p]) => p / 100);
  const x = pts.map((r) => r[1]);
  const gaps = (z) => {
    let params;
    try { params = { ...p0, ...fam.free.from(z, p0) }; } catch (e) { return null; }
    if ((fam.validate && fam.validate(params)) || least.some(([k, v]) => params[k] < v)) return null;
    const out = x.map((v, i) => fam.cdf(v, params) - u[i]);
    return out.every(Number.isFinite) ? out : null;
  };
  const cost = (z) => { const g = gaps(z); return g ? g.reduce((a, b) => a + b * b, 0) : Infinity; };
  const starts = [];
  const add = (make) => {
    try {
      const params = { ...p0, ...make() };
      if (fam.validate && fam.validate(params)) return;
      const z = fam.free.to(params);
      if (z.every(Number.isFinite) && Number.isFinite(cost(z))) starts.push(z);
    } catch (e) { /* not a start */ }
  };
  const { mu, sigma } = normalThrough(pts);
  const timeUp = performance.now() + FAMILY_TIME_MS;
  let best = null;
  try {
    withDeadline(timeUp, () => {
      add(() => matchFamily(fam, makeDistribution({ family: 'normal', params: { mu, sigma } }), 0, { timeMs: 400 }));
      /* through as many of the points as it has parameters, spread over them */
      const pick = Array.from({ length: base.k }, (_, i) => pts[base.k === 1 ? Math.floor((pts.length - 1) / 2) : Math.round(i * (pts.length - 1) / (base.k - 1))]);
      const rows = [...new Set(pick)].map(([p, value]) => ({ prop: 'q', p, value }));
      if (rows.length === base.k) add(() => { try { return solveKnown(fam, rows, p0, 0, { timeMs: 600 }); } catch (e) { if (e.closest) return e.closest; throw e; } });
      add(() => p0);
      for (const z0 of starts) {
        const got = nelderMead(cost, z0, { maxIter: 500 * base.k, ftol: 1e-22, xtol: 1e-10, stall: 80 * base.k });
        if (!best || got.f < best.f) best = got;
      }
    });
  } catch (e) {
    if (e !== TIME_UP) return { ...base, why: 'could not be fitted to these percentiles' };
  }
  if (!best || !Number.isFinite(best.f)) return { ...base, why: 'could not be fitted to these percentiles' };
  const g = gaps(best.x);
  let params = { ...p0, ...fam.free.from(best.x, p0) };
  for (const key of fixedKeys(fam)) params[key] = p0[key];
  try { makeDistribution({ family: fam.id, params }); } catch (e) { return { ...base, why: 'could not be fitted to these percentiles' }; }
  return { ...base, params, rms: Math.sqrt(best.f / pts.length), worst: Math.max(...g.map(Math.abs)), at: g };
}

/**
 * The job the worker runs: every family asked for, nearest first; those
 * that go through all the points by how few parameters they have.
 *
 * @param {{rows: number[][], families?: string[]}} job
 * @param {function(number, number, string)} [progress]
 */
export function pointFitJob({ rows, families }, progress = null) {
  const why = whyNotPoints(rows);
  if (why) throw new Error(why);
  const pts = sortPoints(rows);
  const fams = families ? families.map(familyById).filter((f) => f && f.kind === 'continuous' && f.free) : pointFamilies();
  const results = fams.map((fam, i) => {
    if (progress) progress(i, fams.length, fam.label);
    return fitPoints(fam, pts);
  });
  if (progress) progress(fams.length, fams.length, '');
  const off = (r) => (r.rms < THROUGH ? 0 : r.rms);
  const ok = results.filter((r) => !r.why).sort((a, b) => off(a) - off(b) || a.k - b.k);
  return { points: pts, results: [...ok, ...results.filter((r) => r.why)] };
}
