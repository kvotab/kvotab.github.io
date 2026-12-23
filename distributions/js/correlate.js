/* ==========================================================================
   distributions.html: DRAWS THAT GO TOGETHER

   Two distributions drawn one after the other are independent. Where a high
   value of one goes with a high value of another, a rank correlation is
   asked for between them, and the draws of each are put in an order that
   has it, by the method of Iman and Conover (1982): which values are drawn
   does not change, only which of them stand in the same row, so every
   distribution, and every scheme's even spread over it, stays as it is.

   For the letters tied to one another by the pairs asked for:

     1. each letter's n uniforms become normal scores by their ranks
        (van der Waerden's, z of i/(n + 1));
     2. the scores are multiplied by P Q^-1, where P P' is the correlation
        wanted and Q Q' the one the scores happen to have, so that they get
        the wanted one exactly;
     3. each letter's uniforms are put in the order of its new scores.

   The first letter keeps its order, and letters in no pair are not touched.
   What is asked for is Spearman's rank correlation r; the scores, which are
   normal, are given the 2 sin(pi r / 6) that has it (Pearson 1907).

   A set of pairs can contradict itself (A with B, B with C strongly, and A
   against C): then no draws have it. The nearest correlations that can be
   are used (Higham 2002, by alternating projections), and how far they are
   from the ones asked for is told. A pair that is not asked for counts as
   0, which can be what stands in the way of the others (A with B and A with
   C strongly, and nothing said of B and C): then the numbers that would let
   them hold are told as well (Dempster 1972).

   Also here: the rank correlation of a result with each distribution it was
   worked out from, which says which of them matters.
   ========================================================================== */

import { normQuantile } from './special.js';
import { parseNum } from './format.js';

/* ---- ranks --------------------------------------------------------------------------- */

/* The number of values below v in a sorted list, and with `orAt` the number not above it. */
function below(sorted, v, orAt = false) {
  let a = 0; let b = sorted.length;
  while (a < b) { const m = (a + b) >> 1; if (orAt ? sorted[m] <= v : sorted[m] < v) a = m + 1; else b = m; }
  return a;
}

/** The ranks 1 to n of a list of numbers, equal values sharing the mean of theirs. */
export function ranks(values) {
  const n = values.length;
  const sorted = Float64Array.from(values).sort();
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = below(sorted, values[i]);
    out[i] = a + 1 < n && sorted[a + 1] === values[i] ? (a + 1 + below(sorted, values[i], true)) / 2 : a + 1;
  }
  return out;
}

/* The places 0 to n - 1 of a list's values in their sorted order, equal values in turn. */
function places(values, sorted) {
  const n = values.length;
  const out = new Uint32Array(n);
  const met = new Map();
  for (let i = 0; i < n; i++) {
    const v = values[i];
    const a = below(sorted, v);
    if (a + 1 < n && sorted[a + 1] === v) { const c = met.get(v) || 0; met.set(v, c + 1); out[i] = a + c; } else out[i] = a;
  }
  return out;
}

function pearson(x, y) {
  const n = x.length;
  let mx = 0; let my = 0;
  for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxy = 0; let sxx = 0; let syy = 0;
  for (let i = 0; i < n; i++) { const a = x[i] - mx; const b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
}

/** Spearman's rank correlation of two lists of numbers, row by row; NaN when one of them does not vary. */
export function rankCorrelation(x, y) { return pearson(ranks(x), ranks(y)); }

/**
 * How strongly each input goes with a result: the rank correlation of each
 * with it, over the rows where the result is a number (at most the first
 * `most` rows, which settles it to a few thousandths).
 *
 * @param {Object<string, ArrayLike<number>>} inputs   by letter
 * @param {ArrayLike<number>} result
 */
export function inputRanks(inputs, result, most = 100000) {
  const n = Math.min(result.length, most);
  const rows = [];
  for (let i = 0; i < n; i++) if (Number.isFinite(result[i])) rows.push(i);
  const y = ranks(rows.map((i) => result[i]));
  return Object.entries(inputs).map(([letter, x]) => ({ letter, rho: pearson(ranks(rows.map((i) => x[i])), y) }));
}

/* ---- small matrices --------------------------------------------------------------------- */

const zeros = (k) => Array.from({ length: k }, () => new Array(k).fill(0));
const identity = (k) => { const m = zeros(k); for (let i = 0; i < k; i++) m[i][i] = 1; return m; };

/* The eigenvalues and vectors (columns of V) of a symmetric matrix, by Jacobi's rotations. */
function eigen(A) {
  const k = A.length;
  const a = A.map((r) => r.slice());
  const V = identity(k);
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) off += a[i][j] * a[i][j];
    if (off < 1e-30) break;
    for (let p = 0; p < k; p++) {
      for (let q = p + 1; q < k; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let i = 0; i < k; i++) { const x = a[i][p]; const y = a[i][q]; a[i][p] = c * x - s * y; a[i][q] = s * x + c * y; }
        for (let i = 0; i < k; i++) { const x = a[p][i]; const y = a[q][i]; a[p][i] = c * x - s * y; a[q][i] = s * x + c * y; }
        for (let i = 0; i < k; i++) { const x = V[i][p]; const y = V[i][q]; V[i][p] = c * x - s * y; V[i][q] = s * x + c * y; }
      }
    }
  }
  return { values: a.map((r, i) => r[i]), V };
}

/* V diag(f(values)) V' */
function rebuild({ values, V }, f) {
  const k = values.length;
  const out = zeros(k);
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { let s = 0; for (let l = 0; l < k; l++) s += V[i][l] * f(values[l]) * V[j][l]; out[i][j] = s; }
  return out;
}

/* The lower triangle L with L L' = A, or null where A is not positive definite. */
function cholesky(A) {
  const k = A.length;
  const L = zeros(k);
  for (let i = 0; i < k; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let l = 0; l < j; l++) s -= L[i][l] * L[j][l];
      if (i === j) { if (!(s > 1e-14)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
  }
  return L;
}

/* L^-1 of a lower triangle */
function inverseLower(L) {
  const k = L.length;
  const X = zeros(k);
  for (let j = 0; j < k; j++) {
    X[j][j] = 1 / L[j][j];
    for (let i = j + 1; i < k; i++) { let s = 0; for (let l = j; l < i; l++) s -= L[i][l] * X[l][j]; X[i][j] = s / L[i][i]; }
  }
  return X;
}

const FLOOR = 1e-6;   // the least eigenvalue kept: a correlation of 1 becomes one short of it by a millionth

/**
 * The correlation matrix nearest a symmetric one with a unit diagonal, with
 * no eigenvalue below FLOOR: itself where it already is one.
 */
export function nearestCorrelation(A) {
  const k = A.length;
  if (Math.min(...eigen(A).values) >= FLOOR) return A.map((r) => r.slice());
  /* Higham's alternating projections, with Dykstra's correction for the one onto the positive matrices */
  let X = A.map((r) => r.slice());
  let S = zeros(k);
  for (let it = 0; it < 500; it++) {
    const R = X.map((r, i) => r.map((v, j) => v - S[i][j]));
    const P = rebuild(eigen(R), (v) => Math.max(v, FLOOR));
    S = P.map((r, i) => r.map((v, j) => v - R[i][j]));
    const next = P.map((r, i) => r.map((v, j) => (i === j ? 1 : (v + P[j][i]) / 2)));
    const moved = Math.max(...next.flatMap((r, i) => r.map((v, j) => Math.abs(v - X[i][j]))));
    X = next;
    if (moved < 1e-10) break;
  }
  /* the unit diagonal can leave the least eigenvalue a hair under the floor */
  const least = Math.min(...eigen(X).values);
  const d = least < FLOOR ? (FLOOR - least) / (1 - least) : 0;
  return X.map((r, i) => r.map((v, j) => (i === j ? 1 : (1 - d) * v)));
}

/* ---- the pairs asked for -------------------------------------------------------------------- */

const toScores = (r) => 2 * Math.sin(Math.PI * r / 6);
const toRanks = (c) => (6 / Math.PI) * Math.asin(Math.max(-1, Math.min(1, c / 2)));

/**
 * The letters tied together by the pairs, group by group, with the
 * correlation matrix each group's scores are to have.
 *
 * @param {Array<{a: string, b: string, r: number}>} pairs   r from -1 to 1, each pair of letters once
 * @returns {Array<{letters: string[], C: number[][], pairs: Array<{a, b, asked, used}>, moved: Array<{a, b, asked, used}>}>}
 *   pairs: the group's, with the rank correlation each gets; moved: those that get another than the one asked for,
 *   as they could not all be had together
 */
export function groupsOf(pairs) {
  const next = new Map();
  const tie = (a, b) => { if (!next.has(a)) next.set(a, new Set()); next.get(a).add(b); };
  for (const { a, b } of pairs) { tie(a, b); tie(b, a); }
  const seen = new Set();
  const groups = [];
  for (const start of [...next.keys()].sort()) {
    if (seen.has(start)) continue;
    const letters = [];
    const queue = [start];
    seen.add(start);
    while (queue.length) { const l = queue.shift(); letters.push(l); for (const m of next.get(l)) if (!seen.has(m)) { seen.add(m); queue.push(m); } }
    letters.sort();
    const at = new Map(letters.map((l, i) => [l, i]));
    const A = identity(letters.length);
    const own = pairs.filter((p) => at.has(p.a));
    for (const { a, b, r } of own) { const c = toScores(r); A[at.get(a)][at.get(b)] = c; A[at.get(b)][at.get(a)] = c; }
    const C = nearestCorrelation(A);
    const usedOf = (a, b) => toRanks(C[at.get(a)][at.get(b)]);
    const got = own.map(({ a, b, r }) => ({ a, b, asked: r, used: usedOf(a, b) }));
    groups.push({ letters, C, pairs: got, moved: got.filter((m) => Math.abs(m.used - m.asked) > 5e-4) });
  }
  return groups;
}

/*
 * Of the correlation matrices that have S's entries but for the free ones, the
 * one with the largest determinant: there two letters of a free pair go
 * together only through the others (Dempster 1972). By Newton's method on the
 * free entries, from S; null where S is no correlation matrix itself.
 */
function centred(S, free) {
  let L = cholesky(S);
  if (!L) return null;
  const size = (T) => T.reduce((t, r, i) => t + Math.log(r[i]), 0);
  for (let it = 0; it < 60; it++) {
    const X = inverseLower(L);
    const K = L.map((_, i) => L.map((__, j) => X.reduce((t, r) => t + r[i] * r[j], 0)));
    const R = cholesky(free.map(([i, j]) => free.map(([u, v]) => K[i][u] * K[j][v] + K[i][v] * K[j][u])));
    if (!R) return S;
    const Y = inverseLower(R);
    const half = Y.map((r) => r.reduce((t, y, f) => t + y * K[free[f][0]][free[f][1]], 0));
    const step = free.map((_, f) => Y.reduce((t, r, l) => t + r[f] * half[l], 0));
    let part = 1;
    for (;; part /= 2) {
      const next = S.map((r) => r.slice());
      free.forEach(([i, j], f) => { next[i][j] += part * step[f]; next[j][i] = next[i][j]; });
      const to = cholesky(next);
      if (to && size(to) >= size(L)) { S = next; L = to; break; }
      if (part < 1e-9) return S;
    }
    if (part * Math.max(...step.map(Math.abs)) < 1e-10) return S;
  }
  return S;
}

/*
 * A's given entries completed to a correlation matrix, the centred one; null
 * where there is none. The given entries grow from 0 to what they are, by steps
 * as long as a correlation matrix can follow.
 */
function completed(A, given, free) {
  let S = identity(A.length);
  for (let t = 0, step = 1; step > 1e-8;) {
    const to = Math.min(1, t + step);
    const next = S.map((r) => r.slice());
    for (const [i, j] of given) { next[i][j] = to * Math.max(FLOOR - 1, Math.min(1 - FLOOR, A[i][j])); next[j][i] = next[i][j]; }
    const got = centred(next, free);
    if (!got) { step /= 2; continue; }
    if (to === 1) return got;
    S = got;
    t = to;
    step *= 2;
  }
  return null;
}

/**
 * What would let the pairs of a group hold that cannot: numbers for its
 * pairs that have none and count as 0. Empty where nothing would, the given
 * ones contradicting one another by themselves.
 *
 * @param {{letters: string[], pairs: Array<{a, b, asked: number}>}} group   one of groupsOf()
 * @returns {Array<{a: string, b: string, r: number}>}   with as few digits as do
 */
export function lettingHold({ letters, pairs }) {
  const k = letters.length;
  const A = identity(k);
  const given = pairs.map(({ a, b, asked }) => { const i = letters.indexOf(a); const j = letters.indexOf(b); A[i][j] = toScores(asked); A[j][i] = A[i][j]; return [i, j]; });
  const free = [];
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) if (!given.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) free.push([i, j]);
  const S = free.length ? completed(A, given, free) : null;
  if (!S) return [];
  const own = pairs.map(({ a, b, asked }) => ({ a, b, r: asked }));
  for (const digits of [2, 3, 4, 6]) {
    const more = free.map(([i, j]) => ({ a: letters[i], b: letters[j], r: +toRanks(S[i][j]).toFixed(digits) }));
    if (!groupsOf([...own, ...more]).some((g) => g.moved.length)) return more;
  }
  return [];
}

/**
 * The pairs as they were typed, read.
 *
 * @param {Array<{a: string, b: string, r: string}>} rows
 * @param {function(string): boolean} [has]   whether there is a distribution of a letter
 * @returns {{pairs: Array<{a, b, r: number}>, why: string[]}}   why: for each row, what is wrong with it, or ''
 */
export function readPairs(rows, has = () => true) {
  const pairs = [];
  const seen = new Set();
  const why = rows.map(({ a, b, r: typed }) => {
    const r = parseNum(typed);
    const key = a < b ? a + b : b + a;
    if (a === b) return 'choose two different ones';
    for (const l of [a, b]) if (!has(l)) return `there is no distribution ${l}`;
    if (String(typed ?? '').trim() === '') return 'give a number from −1 to 1';
    if (!(r >= -1 && r <= 1)) return 'must be a number from −1 to 1';
    if (seen.has(key)) return 'this pair is given above';
    seen.add(key);
    pairs.push({ a, b, r });
    return '';
  });
  return { pairs, why };
}

/** The pairs that any of these letters is tied by, directly or through other letters. */
export function pairsTouching(pairs, letters) {
  const tied = new Set(letters);
  for (let grew = true; grew;) {
    grew = false;
    for (const { a, b } of pairs) if (tied.has(a) !== tied.has(b)) { tied.add(a); tied.add(b); grew = true; }
  }
  return pairs.filter((p) => tied.has(p.a));
}

/* ---- the draws' order ------------------------------------------------------------------------- */

/* The uniforms of a group's letters in the order that has its correlations. */
function reorder({ letters, C }, draw) {
  const k = letters.length;
  const cols = letters.map((letter) => {
    const { u, uc } = draw(letter);
    return { own: u, u: Float64Array.from(u).sort(), uc: Float64Array.from(uc).sort() };
  });
  const n = cols[0].u.length;
  /* the normal scores by rank, and each letter's own */
  const z = Float64Array.from({ length: n }, (_, i) => normQuantile((i + 1) / (n + 1)));
  const M = cols.map((c) => Float64Array.from(places(c.own, c.u), (at) => z[at]));
  const T = identity(k);
  for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) { const r = pearson(M[i], M[j]); T[i][j] = r; T[j][i] = r; }
  const P = cholesky(C);
  /* with no more draws than letters there is no chance correlation to take out */
  const Q = cholesky(T);
  const Qi = Q ? inverseLower(Q) : identity(k);
  return new Map(letters.map((letter, i) => {
    /* row i of P Q^-1 times the scores */
    const s = new Float64Array(n);
    for (let j = 0; j <= i; j++) {
      let w = 0;
      for (let l = j; l <= i; l++) w += P[i][l] * Qi[l][j];
      const m = M[j];
      for (let r = 0; r < n; r++) s[r] += w * m[r];
    }
    const at = places(s, Float64Array.from(s).sort());
    const { u, uc } = cols[i];
    return [letter, { u: Float64Array.from(at, (a) => u[a]), uc: Float64Array.from(at, (a) => uc[n - 1 - a]) }];
  }));
}

/**
 * Uniforms by letter, those of the letters in a pair in the order that has
 * the correlations.
 *
 * @param {Array<{a, b, r}>} pairs
 * @param {function(string): {u: Float64Array, uc: Float64Array}} draw   a letter's own uniforms
 */
export function correlated(pairs, draw) {
  if (!pairs || !pairs.length) return draw;
  const groups = groupsOf(pairs);
  const done = new Map();
  return (letter) => {
    if (done.has(letter)) return done.get(letter);
    const group = groups.find((g) => g.letters.includes(letter));
    if (!group) return draw(letter);
    for (const [l, u] of reorder(group, draw)) done.set(l, u);
    return done.get(letter);
  };
}
