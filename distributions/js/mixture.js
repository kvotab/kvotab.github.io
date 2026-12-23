/* ==========================================================================
   distributions.html: A MIXTURE OF DISTRIBUTIONS

   A value that comes from one of several distributions, each with a
   probability of its own: two populations measured together, a normal
   behaviour with now and then another. Its density and both its cumulative
   functions are the parts' weighted sums, so they are as exact as the
   parts' own; its moments follow from the parts' without integration.

   What has no formula is worked out from the parts:

     quantiles   a root of the cumulative function between the smallest and
                 the largest of the parts' own quantiles at that
                 probability, where it always lies; over a gap between two
                 parts, the smaller end, as a quantile is defined
     entropy     the weighted mean over the parts of E[-ln f(X)] with X from
                 the part and f the mixture's density (expect.js), split
                 where another part begins or peaks
     mode        the highest point on a grid that is dense where each part is
     draws       the inverse of a table of the cumulative function at the
                 parts' own quantiles, so that a gap between parts is as
                 empty in the draws as in the distribution

   Between two bounds a mixture is the mixture of its parts between them,
   each weighted by how much of it lies there; moved, of its parts moved.

   The parts are evaluated distributions (dist.js), all continuous or all
   discrete.
   ========================================================================== */

import { brentRoot } from './numeric.js';
import { expectation, cutsOf } from './expect.js';
import { normCdf } from './special.js';
import { pointMasses } from './empirical.js';

/* ln of a sum of exponentials, from the largest of them */
function logSum(terms) {
  let top = -Infinity;
  for (const t of terms) if (t > top) top = t;
  if (!Number.isFinite(top)) return top;
  let s = 0;
  for (const t of terms) s += Math.exp(t - top);
  return top + Math.log(s);
}

const finite = (v) => Number.isFinite(v);

/**
 * The base object dist.js evaluates.
 *
 * @param {Array<{w: number, letter?: string, D: Object}>} given   weights above zero, scaled here to add up to 1
 */
export function mixture(given) {
  const used = given.filter((p) => p.w > 0);
  if (used.length < 1) throw new Error('A mixture needs a weight above zero.');
  const total = used.reduce((s, p) => s + p.w, 0);
  const parts = used.map((p) => ({ w: p.w / total, lw: Math.log(p.w / total), D: p.D, letter: p.letter || '' }));
  const kinds = new Set(parts.map((p) => p.D.kind));
  if (kinds.size > 1) {
    const of = (kind) => parts.filter((p) => p.D.kind === kind).map((p) => p.letter).join(', ');
    throw new Error(`The parts of a mixture must be all continuous or all discrete: ${of('continuous')} continuous, ${of('discrete')} discrete.`);
  }
  const sum = (f) => { let s = 0; for (const p of parts) s += p.w * f(p.D); return s; };
  const moments = momentsOf(parts);
  if (kinds.has('discrete') && !parts.every((p) => p.D.integer)) return points(parts, moments);

  const support = [Math.min(...parts.map((p) => p.D.support[0])), Math.max(...parts.map((p) => p.D.support[1]))];
  const base = {
    kind: parts[0].D.kind,
    integer: parts.every((p) => p.D.integer),
    support,
    logpdf: (x) => logSum(parts.map((p) => p.lw + p.D.logpdf(x))),
    cdf: (x) => Math.min(1, sum((D) => D.cdf(x))),
    sf: (x) => Math.min(1, sum((D) => D.sf(x))),
    logcdf: (x) => Math.min(0, logSum(parts.map((p) => p.lw + p.D.logcdf(x)))),
    logsf: (x) => Math.min(0, logSum(parts.map((p) => p.lw + p.D.logsf(x)))),
    /* a moment exists when it does for every part */
    tails: {
      left: Math.min(...parts.map((p) => (finite(p.D.support[0]) ? Infinity : p.D.tails.left))),
      right: Math.min(...parts.map((p) => (finite(p.D.support[1]) ? Infinity : p.D.tails.right))),
    },
    closed: closedOf(moments),
    parts,
  };
  base.within = (lo, hi) => {
    const cut = [];
    let why = null;
    for (const p of parts) {
      try {
        const D = p.D.within(lo, hi);
        cut.push({ w: p.w * D.truncated.mass, letter: p.letter, D });
      } catch (e) { why = why || e; /* nothing of it lies there */ }
    }
    if (!cut.length) throw why;
    const { lo: L, hi: H } = cut[0].D.truncated;
    return { ...mixture(cut), truncated: { lo: L, hi: H, mass: Math.min(1, cut.reduce((s, p) => s + p.w, 0)) } };
  };
  base.moved = (s) => mixture(parts.map((p) => ({ w: p.w, letter: p.letter, D: p.D.moved(s) })));
  if (base.kind === 'discrete') {
    base.quantile = (u) => firstWhole(parts.map((p) => p.D.quantile(u)), (x) => base.cdf(x) >= u - 1e-12 * Math.min(u, 1 - u));
    base.isf = (q) => firstWhole(parts.map((p) => p.D.isf(q)), (x) => base.sf(x) <= q * (1 + 1e-12));
    return base;
  }

  /* where a part ends inside the mixture: a corner, a jump or the edge of a gap */
  const ends = [...new Set(parts.flatMap((p) => p.D.support).filter(finite))].sort((a, b) => a - b);
  const atEnds = ends.map((x) => ({ x, F: base.cdf(x), S: base.sf(x) }));
  base.quantile = (u) => {
    if (u <= 0) return support[0];
    if (u >= 1) return support[1];
    return between(parts.map((p) => p.D.quantile(u)), atEnds.find((e) => e.F >= u), (x) => base.cdf(x) - u);
  };
  base.isf = (q) => {
    if (q <= 0) return support[1];
    if (q >= 1) return support[0];
    return between(parts.map((p) => p.D.isf(q)), atEnds.find((e) => e.S <= q), (x) => q - base.sf(x));
  };
  if (parts.some((p) => p.D.cdfLeft)) base.cdfLeft = (x) => Math.min(1, sum((D) => (D.cdfLeft || D.cdf)(x)));
  if (parts.some((p) => p.D.masses)) { base.masses = true; base.note = 'Tied values make steps (masses) in this distribution; the density leaves them out.'; }
  base.closed.entropy = () => (base.masses ? NaN : expectation(base, (x) => [-base.logpdf(x)], 1, { cuts: cutsOf(base), scale: [1], rtol: 1e-9 })[0]);
  base.closed.mode = () => modeOf(parts, base);
  base.fastAt = fastDraws(parts, base);
  return base;
}

/* ---- moments ------------------------------------------------------------------------- */

/* The mixture's mean and central moments, and the mean and variance of the
   logarithm, from the parts'. An infinite or undefined moment of a part is
   the mixture's too, by the arithmetic itself. */
function momentsOf(parts) {
  const st = parts.map((p) => ({ w: p.w, s: p.D.stats(), positive: p.D.support[0] >= 0 }));
  const mean = st.reduce((a, p) => a + p.w * p.s.mean, 0);
  let m2 = 0; let m3 = 0; let m4 = 0;
  for (const { w, s } of st) {
    const d = s.mean - mean;
    const v = s.variance;
    /* a part on one value has no shape, and central moments of 0 */
    const c3 = v === 0 ? 0 : s.skewness * Math.pow(v, 1.5);
    const c4 = v === 0 ? 0 : (s.kurtosis + 3) * v * v;
    m2 += w * (v + d * d);
    m3 += w * (c3 + 3 * d * v + d ** 3);
    /* a fourth moment that is infinite is so whatever a third one beside it is */
    m4 += c4 === Infinity ? Infinity : w * (c4 + 4 * d * c3 + 6 * d * d * v + d ** 4);
  }
  const out = { mean, variance: m2, skewness: m3 / Math.pow(m2, 1.5), kurtosis: m4 / (m2 * m2) - 3 };
  /* past an infinite variance there is no shape to speak of; an infinite
     kurtosis stays infinite */
  if (!finite(m2)) { out.skewness = NaN; out.kurtosis = NaN; }
  if (st.every((p) => p.positive && p.s.gm > 0)) {
    const el = st.reduce((a, p) => a + p.w * Math.log(p.s.gm), 0);
    out.logMoments = [el, st.reduce((a, p) => a + p.w * (Math.log(p.s.gsd) ** 2 + (Math.log(p.s.gm) - el) ** 2), 0)];
  }
  return out;
}

function closedOf(m) {
  const closed = { mean: () => m.mean, variance: () => m.variance, skewness: () => m.skewness, kurtosis: () => m.kurtosis };
  if (m.logMoments) closed.logMoments = () => m.logMoments;
  return closed;
}

/* ---- quantiles -------------------------------------------------------------------------- */

/* The root of an increasing f between the least and the greatest of the
   parts' quantiles, and no further than the first end that reaches it. */
function between(qs, end, f) {
  let a = Math.min(...qs);
  let b = Math.max(...qs);
  if (end && end.x < b) b = Math.max(a, end.x);
  if (!(b > a)) return a;
  const fa = f(a);
  if (fa >= 0) return a;
  const fb = f(b);
  if (fb <= 0) return b;
  return brentRoot(f, a, b, { fa, fb });
}

/* The smallest whole number between the parts' quantiles at which reached(x) holds (0 and never -0). */
function firstWhole(qs, reached) {
  let a = Math.min(...qs) + 0;
  let b = Math.max(...qs) + 0;
  if (!finite(a) || !finite(b)) return reached(a) ? a : b;
  if (reached(a)) return a;
  while (b - a > 1) { const m = Math.floor((a + b) / 2); if (reached(m)) b = m; else a = m; }
  return b;
}

/* ---- the mode ------------------------------------------------------------------------------ */

/* The highest density on a grid over each part's middle (99.8 % of it) and
   over the whole, refined. */
function modeOf(parts, base) {
  const xs = [];
  const grid = (a, b, n) => { for (let i = 0; i <= n; i++) xs.push(a + (b - a) * i / n); };
  const ranges = parts.map((p) => [p.D.quantile(0.001), p.D.isf(0.001)]);
  for (const [a, b] of ranges) grid(a, b, 200);
  grid(Math.min(...ranges.map((r) => r[0])), Math.max(...ranges.map((r) => r[1])), 200);
  for (const p of parts) { const m = p.D.stats().mode; if (finite(m)) xs.push(m); }
  xs.sort((a, b) => a - b);
  let best = 0;
  let bestF = -Infinity;
  xs.forEach((x, i) => { const f = base.logpdf(x); if (f > bestF) { bestF = f; best = i; } });
  for (const x of parts.flatMap((p) => p.D.support)) if (finite(x) && base.logpdf(x) >= bestF) return x;
  let a = xs[Math.max(0, best - 1)];
  let b = xs[Math.min(xs.length - 1, best + 1)];
  const at = xs[best];
  for (let i = 0; i < 90; i++) {
    const m1 = a + (b - a) / 3;
    const m2 = b - (b - a) / 3;
    if (base.logpdf(m1) < base.logpdf(m2)) a = m1; else b = m2;
  }
  /* a jump beside the peak can lead the search off it */
  const m = (a + b) / 2;
  return base.logpdf(m) >= bestF ? m : at;
}

/* ---- draws ------------------------------------------------------------------------------------- */

/* The value at probability u from a table: the mixture's cumulative
   function at each part's own quantiles from 1e-12 to 1 - 1e-12, linear
   between them. A draw costs a binary search, not a root over every part. */
function fastDraws(parts, base) {
  let table = null;
  const build = () => {
    const each = Math.max(400, Math.floor(8192 / parts.length));
    const xs = [];
    for (const { D } of parts) {
      for (let i = 0; i <= each; i++) {
        const z = -7 + 14 * i / each;
        const u = normCdf(z);
        const x = D.fastAt ? D.fastAt(u) : D.at(u, normCdf(-z));
        if (finite(x)) xs.push(x);
      }
      for (const e of D.support) if (finite(e)) xs.push(e);
    }
    xs.sort((a, b) => a - b);
    const x = xs.filter((v, i) => i === 0 || v > xs[i - 1]);
    return { x, F: x.map((v) => base.cdf(v)) };
  };
  return (u) => {
    if (!table) table = build();
    const { x, F } = table;
    const n = F.length;
    if (!(u > F[0]) || !(u < F[n - 1])) return u <= 0.5 ? base.quantile(u) : base.isf(1 - u);
    let a = 0;
    let b = n - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (F[m] < u) a = m; else b = m; }
    const dF = F[b] - F[a];
    return dF > 0 ? x[a] + (x[b] - x[a]) * (u - F[a]) / dF : x[b];
  };
}

/* ---- values that are not whole numbers ------------------------------------------------------------ */

/* Discrete parts of which some are tables or samples: their values put together. */
function points(parts, moments) {
  const p = new Map();
  for (const part of parts) {
    const at = part.D.atoms();
    if (!at) throw new Error(`${part.letter || 'A part'} has too many values for a mixture.`);
    at[0].forEach((x, i) => p.set(x, (p.get(x) || 0) + part.w * at[1][i]));
  }
  const xs = [...p.keys()].sort((a, b) => a - b);
  const e = pointMasses(xs, xs.map((x) => p.get(x)));
  return {
    kind: 'discrete', integer: false, points: true, support: e.support,
    logpdf: e.logpdf, cdf: e.cdf, sf: e.sf, quantile: e.quantile, isf: e.isf,
    tails: { left: Infinity, right: Infinity },
    closed: { ...closedOf(moments), entropy: () => e.entropy, mode: () => e.mode },
    atomsExact: e.atoms,
  };
}
