/* ==========================================================================
   distributions.html: EXPECTATIONS

   E[g(X)] of an evaluated continuous distribution (dist.js), over all of it
   or over a part, for any g the page needs: the moments between two bounds,
   a mean above a threshold, the probability that one distribution is above
   another, a divergence. How it is integrated follows what X is:

     a family          over its quantile function by tanh-sinh, with the
                       complement of the probability carried separately
                       (numeric.js), so that a far tail keeps its precision
                       and a heavy one its share
     data or a table   over the values, piece by piece between the places
                       where the density changes, and a mass wherever tied
                       values make one. Its quantile function jumps, or
                       nearly, over every gap in the data, and no fixed rule
                       of nodes follows a jump
     a mixture         part by part, each in its own way: over a gap between
                       two parts its quantile function jumps too

   What g does is split for as well. `cuts` are values at which g has a
   corner, a jump or a narrow rise: for a g made of another distribution's
   functions, cutsOf() that one.
   ========================================================================== */

import { integrate01Vec, integrateCutsVec } from './numeric.js';
import { normCdf } from './special.js';

const finite = (v) => Number.isFinite(v);
/** Numbers in increasing order, each once. */
export const increasing = (xs) => new Float64Array(xs).sort().filter((x, i, all) => x !== all[i - 1]);

/**
 * The values at which the functions of a distribution change their course:
 * the ends of its support, the corners of its density, and its quantiles at
 * normal scores one apart, between which its cumulative function is smooth.
 */
export function cutsOf(D) {
  if (D.parts) return D.parts.flatMap((p) => cutsOf(p.D));
  const xs = [...D.support];
  if (D.panels) for (const x of D.panels().xs) xs.push(x);
  else {
    for (const u of D.breaks || []) xs.push(D.quantile(u));
    for (let z = -6; z <= 6; z++) xs.push(D.at(normCdf(z), normCdf(-z)));
  }
  return xs.filter(finite);
}

/** The probability of the value x itself: a mass that tied values, or a jump in a cumulative table, make. */
export const massAt = (D, x) => (D.masses ? Math.max(0, D.cdf(x) - D.cdfLeft(x)) : 0);

/** The values that have one. */
export function massesOf(D) {
  if (!D.masses) return [];
  const xs = D.parts ? D.parts.flatMap((p) => massesOf(p.D)) : Array.from(D.panels().xs);
  return Array.from(increasing(xs)).filter((x) => x >= D.support[0] && x <= D.support[1] && massAt(D, x) > 0);
}

/**
 * E[g(X); lo < X <= hi], a vector of `dims`, of a continuous distribution.
 *
 * @param {Object} D
 * @param {(x: number, p: ?number) => number[]} g   a new array at every call;
 *   p is the density of the piece that x is in, where it is the same all over
 *   it (data joined by lines, a histogram, a table), and in a mixture that of
 *   the part
 * @param {number} dims
 * @param {Object} [opts]   lo, hi (no bound when left out); cuts, the values
 *   g is split at; atMass, what stands for g at a mass; rtol and scale, as in
 *   numeric.js; smooth, for a g with corners nobody knows the place of, which
 *   are then found
 */
export function expectation(D, g, dims, opts = {}) {
  if (D.parts) {
    const sum = new Array(dims).fill(0);
    for (const p of D.parts) expectation(p.D, g, dims, opts).forEach((v, i) => { sum[i] += p.w * v; });
    return sum;
  }
  return D.panels ? overValues(D, g, dims, opts) : overQuantiles(D, g, dims, opts);
}

function overQuantiles(D, g, dims, { lo = -Infinity, hi = Infinity, cuts = [], rtol, scale, smooth = false }) {
  const [u0, c0] = lo === -Infinity ? [0, 1] : [D.cdf(lo), D.sf(lo)];
  const [u1, c1] = hi === Infinity ? [1, 0] : [D.cdf(hi), D.sf(hi)];
  /* the length from whichever side keeps its digits */
  const len = u0 > 0.5 ? c0 - c1 : u1 - u0;
  if (!(len > 0)) return new Array(dims).fill(0);
  const breaks = [...(D.breaks || []), ...cuts.map((x) => D.cdf(x))].map((u) => (u - u0) / len);
  /* what is found by halving is found sooner where the pieces are small, and none but the two at the ends is without bound */
  if (smooth) for (let z = -5; z <= 5; z++) breaks.push(normCdf(z));
  /* corners that all but coincide are one */
  const apart = Array.from(increasing(breaks)).filter((b, i, all) => b > 1e-9 && b < 1 - 1e-9 && (i === 0 || b - all[i - 1] > 1e-14));
  /* u = u0 + len t, with the complement c1 + len (1 - t) */
  const r = integrate01Vec((t, tc) => g(D.at(u0 + len * t, c1 + len * tc)), dims, { rtol, scale, breaks: apart, smooth });
  return len === 1 ? r : r.map((v) => len * v);
}

function overValues(D, g, dims, { lo = -Infinity, hi = Infinity, cuts = [], atMass = g, rtol, scale, smooth = false }) {
  const { xs, smooth: kernels = false } = D.panels();
  const a = Math.max(lo, D.support[0], xs[0]);
  const b = Math.min(hi, D.support[1], xs[xs.length - 1]);
  const none = new Array(dims).fill(0);
  let out = none.slice();
  if (b > a) {
    const inside = [a, b];
    for (const from of [xs, cuts]) for (const x of from) if (x > a && x < b) inside.push(x);
    const at = increasing(inside);
    if (kernels) {
      const f = (x) => {
        const p = D.pdf(x);
        if (!(p > 0)) return none;
        const vals = g(x);
        for (let i = 0; i < dims; i++) vals[i] *= p;
        return vals;
      };
      out = integrateCutsVec(f, at, dims, { rtol, scale, smooth: true });
    } else {
      /* the same density all over a piece, that at its lower end: a value next to the upper one may be that end but for
         the rounding, and have the density of the piece beside */
      const weights = Array.from(at, (x, i) => (i + 1 < at.length ? D.pdf(x) : 0));
      out = integrateCutsVec((x, rest, p) => g(x, p), at, dims, { rtol, scale, smooth, weights });
    }
  }
  /* the masses in (lo, hi]; with no lower bound, one at the lower end is in */
  for (const x of massesOf(D)) {
    if (!(x > lo && x <= hi)) continue;
    const m = massAt(D, x);
    atMass(x).forEach((v, i) => { if (finite(v)) out[i] += m * v; });
  }
  return out;
}

/* ---- a kernel density that is asked very often --------------------------------- */

/* The nodes in (-1, 1) of the polynomial through seventeen values, with their weights in it. */
const NODES = Array.from({ length: 17 }, (_, j) => { const a = Math.PI * (j + 0.5) / 17; return [Math.cos(a), (j % 2 ? -1 : 1) * Math.sin(a)]; });
function through(values, s) {
  let above = 0;
  let below = 0;
  for (let j = 0; j < NODES.length; j++) {
    const [t, w] = NODES[j];
    if (s === t) return values[j];
    const c = w / (s - t);
    above += c * values[j];
    below += c;
  }
  return above / below;
}

/* f, smooth between any two of the cuts, from its values at the nodes of a
   piece, which are found when the first value in it is asked for. In a piece
   that the polynomial misses f in, and outside them all, f itself. */
function fromTable(f, cuts) {
  const pieces = new Array(cuts.length - 1);
  const make = (i) => {
    const [mid, half] = [(cuts[i] + cuts[i + 1]) / 2, (cuts[i + 1] - cuts[i]) / 2];
    const values = NODES.map(([s]) => f(mid + half * s));
    const most = 1e-11 * Math.max(...values.map(Math.abs));
    return [-0.97, -0.31, 0.62].every((s) => Math.abs(through(values, s) - f(mid + half * s)) <= most) ? { mid, half, values } : null;
  };
  return (x) => {
    let a = 0;
    let b = cuts.length - 1;
    if (!(x >= cuts[a] && x <= cuts[b])) return f(x);
    while (b - a > 1) { const m = (a + b) >> 1; if (cuts[m] <= x) a = m; else b = m; }
    if (pieces[a] === undefined) pieces[a] = make(a);
    const p = pieces[a];
    return p ? through(p.values, (x - p.mid) / p.half) : f(x);
  };
}

/**
 * The same distribution for one who will ask for n values of it. Each value
 * of a kernel density is a sum over thousands of kernels; asked for many more
 * than it has panels, it is given a table of its density and its cumulative
 * functions, which keeps eleven digits.
 */
export function tabulated(D, n) {
  if (D.parts) {
    const parts = D.parts.map((p) => ({ ...p, D: tabulated(p.D, n) }));
    if (parts.every((p, i) => p.D === D.parts[i].D)) return D;
    const sum = (name) => (x) => parts.reduce((s, p) => s + p.w * p.D[name](x), 0);
    const pdf = sum('pdf');
    return { ...D, parts, pdf, cdf: sum('cdf'), sf: sum('sf'), logpdf: (x) => { const p = pdf(x); return p > 1e-290 ? Math.log(p) : D.logpdf(x); } };
  }
  const { xs, smooth } = D.panels ? D.panels() : {};
  if (!smooth || n < 8 * xs.length) return D;
  const [lo, hi] = D.support;
  const cuts = increasing([...xs, lo, hi].filter((x) => finite(x) && x >= lo && x <= hi));
  const table = (f) => fromTable(f, cuts);
  return { ...D, pdf: table(D.pdf), logpdf: table(D.logpdf), cdf: table(D.cdf), sf: table(D.sf) };
}
