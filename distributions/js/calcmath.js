/* ==========================================================================
   distributions.html: THE CALCULATIONS

   What the Calculate tab works out, as functions of evaluated
   distributions (dist.js), so that the tests can run them in Node:
   interval probabilities, central and shortest intervals, conditional
   expectations above and below a threshold, value at risk and the mean
   beyond it, and six comparisons of two distributions.

   Expectations of a continuous distribution are integrals (expect.js), a
   discrete one's sums over its probabilities.
   ========================================================================== */

import { integrate, integrateCutsVec, brentMin, brentRoot } from './numeric.js';
import { expectation, cutsOf, increasing, massAt, massesOf, tabulated } from './expect.js';

/* ---- probabilities ---------------------------------------------------------------- */

/** P(a <= X <= b), both ends with whatever probability they have; an infinite one is no bound. */
export function probBetween(D, a, b) {
  if (!(b >= a)) return 0;
  if (a === -Infinity) return D.cdf(b);
  /* the probability at a itself: a count's, or a step's of a distribution from data */
  const at = D.cdfLeft ? D.cdf(a) - D.cdfLeft(a) : D.kind === 'discrete' ? D.pdf(a) : 0;
  const Fa = D.cdf(a);
  const p = b === Infinity ? D.sf(a) + at : Fa > 0.5 ? D.sf(a) + at - D.sf(b) : D.cdf(b) - (Fa - at);
  return Math.min(1, Math.max(0, p));
}

/** P(X <= x), P(X > x), P(a < X <= b), an infinite end being no bound, the density (or probability) and hazard at x. */
export function probabilities(D, x, a, b) {
  const out = { cdf: NaN, sf: NaN, between: NaN, density: NaN, hazard: NaN };
  if (Number.isFinite(x)) {
    out.cdf = D.cdf(x);
    out.sf = D.sf(x);
    out.density = D.pdf(x);
    out.hazard = D.hazard(x);
  }
  if (!Number.isNaN(a) && !Number.isNaN(b)) {
    if (b < a) out.between = 0;
    else if (a === -Infinity) out.between = b === Infinity ? 1 : D.cdf(b);
    else if (b === Infinity) out.between = D.sf(a);
    else {
      /* from whichever side keeps the digits */
      const Fa = D.cdf(a);
      out.between = Fa > 0.5 ? D.sf(a) - D.sf(b) : D.cdf(b) - Fa;
      if (out.between < 0) out.between = 0;
    }
  }
  return out;
}

/* ---- intervals ------------------------------------------------------------------------ */

/** The central interval holding `cover` (0..1): equal probability left out on each side. */
export function centralInterval(D, cover) {
  const tail = (1 - cover) / 2;
  return [D.quantile(tail), D.isf(tail)];
}

/**
 * The shortest interval holding `cover`: of all [Q(u), Q(u + cover)], by a
 * scan over u refined with Brent's method, and of those that begin or end
 * where the density changes its course, which over a gap no u finds. For a
 * unimodal density it is the highest-density interval; when others are as
 * short as the central one, that one.
 */
export function shortestInterval(D, cover) {
  const rest = 1 - cover;
  if (!(rest > 0)) return [D.support[0], D.support[1]];
  /* a discrete one: the narrowest run of consecutive values holding the
     probability, by two pointers over its values */
  if (D.kind === 'discrete') {
    const at = D.atoms();
    if (at) {
      const [xs, ps] = at;
      let best = null;
      let mass = 0;
      let j = 0;
      for (let i = 0; i < xs.length; i++) {
        while (j < xs.length && mass < cover - 1e-12) { mass += ps[j]; j++; }
        if (mass < cover - 1e-12) break;
        if (!best || xs[j - 1] - xs[i] < best[1] - best[0]) best = [xs[i], xs[j - 1]];
        mass -= ps[i];
      }
      if (best) return best;
    }
  }
  const from = (u) => [D.quantile(u), D.at(u + cover, rest - u)];
  const width = (u) => { const [lo, hi] = from(u); return Number.isFinite(hi - lo) ? hi - lo : Infinity; };
  const eps = Math.min(1e-9, rest / 4);
  /* a coarse scan first, since a multimodal width has more than one valley */
  let best = eps;
  let bw = width(eps);
  const N = 200;
  for (let i = 0; i <= N; i++) {
    const u = eps + (rest - 2 * eps) * i / N;
    const w = width(u);
    if (w < bw) { bw = w; best = u; }
  }
  const step = (rest - 2 * eps) / N;
  const got = brentMin(width, Math.max(eps, best - step), Math.min(rest - eps, best + step), { tol: 1e-10 });
  let out = from(got.f <= bw ? got.x : best);
  const shorter = (lo, hi) => { if (hi - lo < (out[1] - out[0]) * (1 - 1e-12)) out = [lo, hi]; };
  /* a kernel density has no corner */
  const cuts = D.panels && D.panels().smooth ? [] : cutsOf(D);
  if (cuts.length <= 50000) {
    for (const x of cuts) {
      const F = D.cdf(x);
      const u = F - massAt(D, x);
      if (u <= rest) shorter(x, D.at(u + cover, rest - u));
      if (F >= cover) shorter(D.quantile(F - cover), x);
    }
  }
  /* with a symmetric hump the central one is it, and with a flat density as short as any */
  const mid = centralInterval(D, cover);
  return mid[1] - mid[0] <= (out[1] - out[0]) * (1 + 1e-9) ? mid : out;
}

/* ---- expectations over part of the distribution ------------------------------------------- */

/* E[X; lo < X <= hi] of a continuous distribution, without the bound that is left out. */
const partialMean = (D, { lo = -Infinity, hi = Infinity }) => (D.partOfMean ? D.partOfMean(lo, hi) : expectation(D, (x) => [x], 1, { lo, hi, rtol: 1e-11 })[0]);

/* Whether the mean of the right (or left) tail is finite. */
function tailMeanExists(D, side) {
  if (side === 'right') return Number.isFinite(D.support[1]) || D.tails.right > 1;
  return Number.isFinite(D.support[0]) || D.tails.left > 1;
}

/**
 * E[X | X > t], E[X | X <= t], E[(X - t)+], and at a level p the value at
 * risk Q(p) and the mean beyond it, E[X | X >= Q(p)].
 */
export function tailStats(D, t, level) {
  const out = { above: NaN, below: NaN, excess: NaN, pAbove: NaN, var: NaN, tvar: NaN };
  const rightOk = tailMeanExists(D, 'right');
  const leftOk = tailMeanExists(D, 'left');
  if (D.kind === 'discrete') {
    const at = D.atoms();
    if (at) {
      const [xs, ps] = at;
      let sa = 0; let pa = 0; let sb = 0; let pb = 0;
      for (let i = 0; i < xs.length; i++) {
        if (xs[i] > t) { sa += xs[i] * ps[i]; pa += ps[i]; } else { sb += xs[i] * ps[i]; pb += ps[i]; }
      }
      if (Number.isFinite(t)) {
        out.above = pa > 0 ? sa / pa : NaN;
        out.below = pb > 0 ? sb / pb : NaN;
        out.pAbove = pa;
        out.excess = pa > 0 ? sa - t * pa : 0;
      }
      if (level > 0 && level < 1) {
        out.var = D.quantile(level);
        let s = 0; let p = 0;
        for (let i = 0; i < xs.length; i++) if (xs[i] >= out.var) { s += xs[i] * ps[i]; p += ps[i]; }
        out.tvar = p > 0 ? s / p : NaN;
      }
    }
    return out;
  }
  if (Number.isFinite(t)) {
    const F = D.cdf(t);
    const S = D.sf(t);
    out.pAbove = S;
    if (S > 0) out.above = rightOk ? partialMean(D, { lo: t }) / S : Infinity;
    if (F > 0) out.below = leftOk ? partialMean(D, { hi: t }) / F : -Infinity;
    if (S > 0 && Number.isFinite(out.above)) out.excess = S * (out.above - t);
    else if (S === 0) out.excess = 0;
    else if (out.above === Infinity) out.excess = Infinity;
  }
  if (level > 0 && level < 1) {
    const v = D.quantile(level);
    out.var = v;
    /* with a mass at the value itself, the part of it that lies above the level */
    out.tvar = rightOk ? (partialMean(D, { lo: v }) + v * (1 - level - D.sf(v))) / (1 - level) : Infinity;
  }
  return out;
}

/* ---- two distributions ---------------------------------------------------------------------- */

/* P(Y < x). */
const below = (Y, x) => (Y.kind === 'discrete' ? Y.cdf(x) - Y.pdf(x) : Y.masses ? Y.cdfLeft(x) : Y.cdf(x));
/* the probability of a single value */
const probAt = (D, x) => (D.kind === 'discrete' ? D.pdf(x) : massAt(D, x));

/* P(X = Y): over the values that have a probability in both; ax and ay are
   the lists of values of the counts. */
function pTie(X, Y, ax, ay) {
  const xs = X.kind === 'continuous' ? massesOf(X) : Y.kind === 'continuous' ? massesOf(Y) : (ax || ay || [])[0];
  return xs ? xs.reduce((s, x) => s + probAt(X, x) * probAt(Y, x), 0) : NaN;
}

/* The x-range both live on, for integrals over x: all of a count, whose tails
   are not counted beyond it. */
function sharedRange(X, Y) {
  const eps = (D) => (D.kind === 'discrete' ? 1e-17 : 1e-12);
  return [Math.min(X.quantile(eps(X)), Y.quantile(eps(Y))), Math.max(X.isf(eps(X)), Y.isf(eps(Y)))];
}

/* ∫ |h(x)| dx over [lo, hi], cut where either changes its course, and where h
   goes through 0 from one of those to the next. */
function areaUnder(h, lo, hi, X, Y) {
  const at = [lo, hi];
  for (const D of [X, Y]) for (const v of cutsOf(D)) if (v > lo && v < hi) at.push(v);
  const cuts = increasing(at);
  for (let i = 0; i + 1 < cuts.length; i++) {
    /* just inside, since h may jump at a cut */
    const len = cuts[i + 1] - cuts[i];
    const [a, b] = [cuts[i] + 1e-9 * len, cuts[i + 1] - 1e-9 * len];
    const [fa, fb] = [h(a), h(b)];
    if (fa * fb < 0) at.push(brentRoot(h, a, b, { fa, fb, xtol: 1e-9 * len }));
  }
  return integrateCutsVec((x) => [Math.abs(h(x))], increasing(at), 1, { rtol: 1e-9, smooth: true })[0];
}

/**
 * About how many places compare() has to ask the two at, each value of a
 * count for twenty: its probability costs as much. Beyond COMPARE_LONG it
 * takes a good part of a second.
 */
export const COMPARE_LONG = 50000;
export function compareEffort(X, Y) {
  const of = (D) => {
    if (D.parts) return D.parts.reduce((s, p) => s + of(p.D), 0);
    if (D.kind === 'discrete') return D.points ? D.atoms()[0].length : 20 * (D.isf(1e-15) - D.quantile(1e-15));
    return D.panels ? D.panels().xs.length : 0;
  };
  return of(X) + of(Y);
}

/**
 * Six ways to compare X and Y (independent, for the first):
 * P(X > Y), P(X < Y), the overlap of the densities, the largest gap between
 * the CDFs (K–S), the Wasserstein-1 distance, the Hellinger distance and the
 * Kullback–Leibler divergence each way.
 */
export function compare(first, second) {
  const out = { pGreater: NaN, pLess: NaN, pEqual: NaN, overlap: NaN, ks: NaN, wasserstein: NaN, hellinger: NaN, klXY: NaN, klYX: NaN };
  const [ax, ay] = [first, second].map((D) => (D.kind === 'discrete' ? D.atoms() : null));
  /* each is asked some thousands of times, and at every place where the other changes its course */
  const places = (D, list) => 5000 + (list ? list[0].length : cutsOf(D).length);
  const [X, Y] = [tabulated(first, places(second, ay)), tabulated(second, places(first, ax))];
  /* P(X > Y) = E[P(Y < X)]: a sum over the values of a count, or an integral */
  if (ax || ay) {
    const [[xs, ps], B] = ax ? [ax, Y] : [ay, X];
    let more = 0; let less = 0;
    for (let i = 0; i < xs.length; i++) { more += ps[i] * below(B, xs[i]); less += ps[i] * B.sf(xs[i]); }
    [out.pGreater, out.pLess] = ax ? [more, less] : [less, more];
  } else if (X.kind === 'continuous' && Y.kind === 'continuous') Object.assign(out, byDensities(X, Y));
  else if (X.kind === 'continuous' || Y.kind === 'continuous') {
    /* the steps of a count without a list are too many and too small to go by: a line through the middle of each */
    const [C, K] = X.kind === 'continuous' ? [X, Y] : [Y, X];
    const r = expectation(C, (x) => [joined(K.cdf, x - 0.5), joined(K.sf, x - 0.5)], 2, { cuts: cutsOf(K), rtol: 1e-10, scale: [1, 1] });
    [out.pGreater, out.pLess] = C === X ? r : [r[1], r[0]];
  }
  out.pEqual = pTie(X, Y, ax, ay);
  const steps = byStairs(X, Y, ax, ay);
  const step = X.kind === 'discrete' || Y.kind === 'discrete' ? stepOf(X, Y) : null;
  out.ks = steps ? steps.ks : largestGap(X, Y, step);

  /* Wasserstein-1: the area between the CDFs (equally, between the quantile
     functions) */
  const meanOk = (D) => tailMeanExists(D, 'left') && tailMeanExists(D, 'right');
  if (!(meanOk(X) && meanOk(Y))) out.wasserstein = Infinity;
  else if (steps) out.wasserstein = steps.area;
  else if (out.ks === 0) out.wasserstein = 0;
  else {
    /* past the range one tail lies above the other, and the area between them
       is the difference of the means of what lies out there */
    let [lo, hi] = sharedRange(X, Y);
    if (step) [lo, hi] = [Math.floor(lo), Math.ceil(hi)];
    const over = (D) => (D.kind === 'discrete' ? 0 : partialMean(D, { lo: hi }) - hi * D.sf(hi));
    const under = (D) => (D.kind === 'discrete' ? 0 : lo * D.cdf(lo) - partialMean(D, { hi: lo }));
    /* the sum of the steps' areas is the integral of the line that joins them */
    const area = (k) => (k >= lo && k < hi ? step(k).area : 0);
    /* from the end that is nearer, where the difference has its digits */
    const middle = X.quantile(0.5);
    const between = (x) => (x > middle ? Y.sf(x) - X.sf(x) : X.cdf(x) - Y.cdf(x));
    out.wasserstein = (step ? areaUnder((x) => joined(area, x), lo - 1, hi, X, Y) : areaUnder(between, lo, hi, X, Y))
      + Math.abs(over(X) - over(Y)) + Math.abs(under(X) - under(Y));
  }

  if (ax && ay) {
    /* over the values of both, each probability evaluated directly: either
       list stops where its own tail is negligible, the other's need not, and
       one too small to be written still has its logarithm */
    const xs = increasing([...ax[0], ...ay[0]]);
    let ov = 0; let h2 = 0; let kxy = 0; let kyx = 0;
    for (const x of xs) {
      const [lp, lq] = [X.logpdf(x), Y.logpdf(x)];
      const [p, q] = [Math.exp(lp), Math.exp(lq)];
      ov += Math.min(p, q);
      h2 += (Math.sqrt(p) - Math.sqrt(q)) ** 2 / 2;
      if (p > 0) kxy += p * (lp - lq);
      if (q > 0) kyx += q * (lq - lp);
    }
    out.overlap = ov;
    out.hellinger = Math.sqrt(h2);
    out.klXY = Math.max(0, kxy);
    out.klYX = Math.max(0, kyx);
  }
  return out;
}

/* f, known at the whole numbers, at any x: on the line between the two next to it */
const joined = (f, x) => { const k = Math.floor(x); return f(k) + (x - k) * (f(k + 1) - f(k)); };

/* The area between the two CDFs from k to k + 1, and the largest gap there,
   when either is a count with too many values to list. */
function stepOf(X, Y) {
  if (X.kind === Y.kind) return (k) => { const d = Math.abs(X.cdf(k) - Y.cdf(k)); return { area: d, gap: d }; };
  const [K, C] = X.kind === 'discrete' ? [X, Y] : [Y, X];
  return (k) => {
    const c = K.cdf(k);
    const [a, b] = [C.cdf(k) - c, below(C, k + 1) - c];
    return { area: areaToLevel(C, c, k, k + 1, a, b), gap: Math.max(Math.abs(a), Math.abs(b)) };
  };
}

/* The largest gap between the two CDFs and the area between them when either
   is a count, as the stairs its CDF is: its values, and the probability up to
   and with each, added up from their own, which cost far less than the CDF.
   Null for two continuous ones, and for a count without a list. */
function byStairs(X, Y, ax, ay) {
  const [P, Q] = [ax, ay].map((at) => {
    if (!at) return null;
    const up = Float64Array.from(at[1]);
    for (let i = 1; i < up.length; i++) up[i] += up[i - 1];
    return { xs: at[0], up };
  });
  if (P && Q) return stairsAndStairs(P, Q);
  if (P && Y.kind === 'continuous') return stairsAndCurve(P, Y);
  if (Q && X.kind === 'continuous') return stairsAndCurve(Q, X);
  return null;
}

function stairsAndStairs(P, Q) {
  let i = 0; let j = 0;
  let a = 0; let b = 0;
  let ks = 0; let area = 0;
  let x = 0;
  while (i < P.xs.length || j < Q.xs.length) {
    const next = Math.min(i < P.xs.length ? P.xs[i] : Infinity, j < Q.xs.length ? Q.xs[j] : Infinity);
    if (a !== b) area += Math.abs(a - b) * (next - x);
    if (P.xs[i] === next) a = P.up[i++];
    if (Q.xs[j] === next) b = Q.up[j++];
    ks = Math.max(ks, Math.abs(a - b));
    x = next;
  }
  return { ks, area };
}

/* Between two values the stairs are level, and the curve rises through that
   level at most once: the gap is largest at a value or just below one. */
function stairsAndCurve({ xs, up }, C) {
  const left = C.masses ? C.cdfLeft : C.cdf;
  const last = xs.length - 1;
  const turns = Float64Array.from(cutsOf(C)).sort();
  let j = 0;
  let from = C.cdf(xs[0]);
  let ks = left(xs[0]);
  /* beyond the values, all there is of the curve */
  let area = expectation(C, (x) => [xs[0] - x], 1, { hi: xs[0], rtol: 1e-11 })[0] + expectation(C, (x) => [x - xs[last]], 1, { lo: xs[last], rtol: 1e-11 })[0];
  for (let i = 0; i <= last; i++) {
    const c = up[i];
    ks = Math.max(ks, Math.abs(from - c));
    if (i === last) break;
    for (let a = xs[i]; a < xs[i + 1];) {
      while (j < turns.length && turns[j] <= a) j++;
      const b = j < turns.length && turns[j] < xs[i + 1] ? turns[j] : xs[i + 1];
      const to = left(b);
      area += areaToLevel(C, c, a, b, from - c, to - c);
      if (b === xs[i + 1]) ks = Math.max(ks, Math.abs(to - c));
      from = C.masses ? C.cdf(b) : to;
      a = b;
    }
  }
  return { ks, area };
}

/* ∫ |F(x) - c| dx from a to b, F the cumulative function of C and smooth in
   between, fa and fb the differences at the two ends: to where it crosses the
   level and on from there, by Simpson's rule where it is next to straight (a
   count of thousands has thousands of steps). */
function areaToLevel(C, c, a, b, fa, fb) {
  if (fb - fa < 1e-13) return ((b - a) * Math.abs(fa + fb)) / 2;
  const f = (x) => C.cdf(x) - c;
  const part = (u, v, fu, fv) => {
    const fm = f((u + v) / 2);
    const rise = fv - fu;
    if (rise < 0.01 && Math.abs(fu - 2 * fm + fv) < 0.02 * rise) return ((v - u) * Math.abs(fu + 4 * fm + fv)) / 6;
    return Math.abs(integrate(f, u, v, { rtol: 1e-10, atol: 1e-15 * (v - u) }));
  };
  if (!(fa < 0 && fb > 0)) return part(a, b, fa, fb);
  const x = brentRoot(f, a, b, { fa, fb, xtol: 1e-7 * (b - a) });
  return part(a, x, fa, 0) + part(x, b, 0, fb);
}

/* The largest gap between the two CDFs: where either changes its course (just
   below a mass too), and at the top of every rise in which it may be larger
   than that. step is what gives the gap by whole numbers, if either is a
   count. */
function largestGap(X, Y, step) {
  const gap = (x) => {
    if (step) return step(Math.floor(x)).gap;
    const d = Math.abs(X.cdf(x) - Y.cdf(x));
    return X.masses || Y.masses ? Math.max(d, Math.abs(below(X, x) - below(Y, x))) : d;
  };
  const at = increasing([...cutsOf(X), ...cutsOf(Y)]);
  const d = at.map(gap);
  const [F, G] = [X, Y].map((D) => at.map((x) => D.cdf(x)));
  /* between two of them, no more than where the one has come to less where the other was */
  const between = (i) => Math.max(F[i + 1] - G[i], G[i + 1] - F[i]);
  const most = (i) => Math.max(between(i - 1), between(i));
  let best = 0;
  for (const v of d) if (v > best) best = v;
  /* the rounding of two that are the same, or next to it */
  if (best < 1e-10) return best < 1e-14 ? 0 : best;
  const tops = [];
  for (let i = 1; i + 1 < at.length; i++) if (d[i] >= d[i - 1] && d[i] >= d[i + 1] && most(i) > best) tops.push(i);
  for (const i of tops.sort((a, b) => d[b] - d[a])) {
    if (most(i) > best) best = Math.max(best, -brentMin((x) => -gap(x), at[i - 1], at[i + 1], { x0: at[i], tol: 1e-9, maxIter: 60 }).f);
  }
  return best;
}

/* What two continuous distributions have between them that their densities p
   and q say, and P(X > Y) and P(X < Y) by the way.

   Over x a density may have no bound, or be narrow beyond finding. So each is
   an expectation over X and one over Y, of what a value adds for every unit
   of p + q: the smaller of the two densities, half the square of what their
   roots are apart, and p ln(p/q) - p + q and the same the other way round,
   whose integrals are the divergences. None of that is ever below 0, so two
   that are nearly alike keep their digits, and no more of it than a logarithm
   has no bound. A divergence is infinite where the first has probability that
   the second has none, a value with a probability of its own needs one in
   both, and where the tail of the second falls too fast for that of the first. */
function byDensities(X, Y) {
  const infinite = [withoutEnd(X, Y), withoutEnd(Y, X)];
  const both = [[X, Y], [Y, X]].map(([P, Q], i) => {
    const cuts = cutsOf(Q);
    /* a density may be zero at one of these alone, or at an end that both have but for the rounding */
    const corners = new Set(cuts);
    const ends = Q.support.filter(Number.isFinite);
    const alone = (x) => corners.has(x) || ends.some((e) => Math.abs(x - e) <= 1e-13 * Math.abs(e)) || Math.abs(x) > 1e150;
    const parts = (x, d) => {
      const r = shares(i ? -d : d);
      return [i ? 0 : below(Q, x), i ? 0 : Q.sf(x), r[0], r[1], infinite[0] ? 0 : r[2], infinite[1] ? 0 : r[3]];
    };
    const f = (x, p) => {
      let at = x;
      /* the density of the piece, where there is one, and not a mixture's part's */
      let lp = p > 1e-290 && !P.parts ? Math.log(p) : P.logpdf(at);
      /* a value that rounding has put on an end where the density has no bound stands for those beside it */
      if (lp === Infinity) { at = beside(x, P.support); lp = P.logpdf(at); }
      const lq = Q.logpdf(at);
      if (lq === -Infinity && lp > -Infinity && !alone(x)) infinite[i] = true;
      return parts(x, lq - lp);
    };
    const atMass = (x) => {
      const q = massAt(Q, x);
      if (!(q > 0)) infinite[i] = true;
      return parts(x, Math.log(q / massAt(P, x)));
    };
    return expectation(P, f, 6, { cuts, atMass, rtol: 1e-10, scale: [1, 1, 1, 1e-6, 1e-6, 1e-6], smooth: true });
  });
  const [pGreater, pLess, overlap, h2, klXY, klYX] = both[0].map((v, k) => v + both[1][k]);
  return { pGreater, pLess, overlap, hellinger: Math.sqrt(h2), klXY: infinite[0] ? Infinity : klXY, klYX: infinite[1] ? Infinity : klYX };
}

/* What a value at which ln(q / p) is d adds, for every unit of p + q, to the
   overlap, to the squared Hellinger distance and to the two divergences, of
   the first from the second and of the second from the first. */
function shares(d) {
  if (Number.isNaN(d)) return [0, 0, 0, 0];
  const a = Math.abs(d);
  if (a < 1e-11) return [0.5, 0, 0, 0];         // the rounding of two that are the same
  const e = Math.exp(-a);                       // the smaller of the two over the larger
  const less = -Math.expm1(-a);                 // and what it is short of it
  const roots = a < 1 ? Math.sinh(a / 4) ** 2 / Math.cosh(a / 2) : 0.5 - Math.sqrt(e) / (1 + e);
  const from = (a - less) / (1 + e);            // the divergence of the one that is larger there
  const to = a === Infinity ? 1 : (less - a * e) / (1 + e);
  return [e / (1 + e), roots, d < 0 ? from : to, d < 0 ? to : from];
}

/* The value next to x, which is at an end of the support, on the inside of it. */
function beside(x, [lo]) {
  if (x === 0) return x <= lo ? Number.MIN_VALUE : -Number.MIN_VALUE;
  return x * (1 + ((x <= lo) === (x > 0) ? 2 ** -52 : -(2 ** -53)));
}

/* Whether the mean of -ln q(X) over a tail of P, or up to an end, is without
   end: it has one if -ln q, at the value that P has the probability u beyond,
   grows slower than 1/u as u goes to 0. */
function withoutEnd(P, Q) {
  if (P.parts) return P.parts.some((p) => withoutEnd(p.D, Q));
  return [(u) => P.at(u, 1), (u) => P.at(1, u)].some((beyond) => {
    /* u times it, as logarithms, at the two smallest u for which it is a number and not past the largest there is */
    const grown = [];
    for (const k of [280, 240, 200, 160, 120, 80, 60, 40, 30, 20, 10, 5]) {
      const v = Math.log(Math.abs(Q.logpdf(beyond(10 ** -k)))) - k * Math.LN10;
      if (Number.isFinite(v) && grown.push(v) === 2) break;
    }
    return grown.length === 2 && grown[0] > grown[1] - 1e-4;
  });
}
