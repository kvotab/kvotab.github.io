/* ==========================================================================
   distributions.html: VALUES KNOWN ONLY AS LIMITS

   What an instrument cannot see is reported as "<0.5", what is beyond its
   range as ">100". Such a value cannot be put in a mean, but it is not
   nothing either: it says on which side of the limit the true value lies.
   Here is what the fits and the charts need of them:

     readLimit(text)        '<0.5' as { sign, at }
     groupLimits(list)      the same, equal ones counted: [{ sign, at, n }]
     substitute(...)        half the limit written in the place of each value
     withLimits(s, limits)  a described sample (kit.js) that knows of them
     limitsLogLik(...)      their part of a log-likelihood
     stepsOf(...)           the cumulative curve of the data themselves, and
                            with it stepLine, positionsOf and ksOfSteps

   In a likelihood a value counts with its density, and a limit with the
   probability of lying beyond it: F(L) for "<L", 1 − F(R) for ">R". For
   counts it matters whether the limit itself is within: "<3" is at most 2,
   "≤3" at most 3.

   The curve of the data themselves is the one that makes them most likely
   without any family: Kaplan and Meier's where all the limits are on one
   side, Turnbull's (1976) where they are on both. It has steps at the
   values, and, where the smallest limit lies below every value, a share of
   the data below that limit of which no more is known.
   ========================================================================== */

import { describeSample } from './kit.js';

const SIGNS = { '<': '<', '≤': '≤', '<=': '≤', '=<': '≤', '>': '>', '≥': '≥', '>=': '≥', '=>': '≥' };
export const SIGNED = /^(<=|=<|>=|=>|[<>≤≥])\s*/;

export const isBelow = (l) => l.sign === '<' || l.sign === '≤';

/**
 * A limit as it is written ('<0.5', '≥ 100'), or null when it is none.
 *
 * @param {string} text
 * @param {function(string): number} read   the number after the sign
 */
export function readLimit(text, read) {
  const s = String(text).trim();
  const m = SIGNED.exec(s);
  if (!m) return null;
  const at = read(s.slice(m[0].length));
  return Number.isFinite(at) ? { sign: SIGNS[m[1]], at } : null;
}

/** Limits with the equal ones counted, those below first, in their order along x; null for none. */
export function groupLimits(list) {
  const seen = new Map();
  for (const l of list) {
    const key = `${l.sign}${l.at}`;
    const n = l.n ?? 1;
    if (seen.has(key)) seen.get(key).n += n; else seen.set(key, { sign: l.sign, at: l.at, n });
  }
  const out = [...seen.values()].sort((a, b) => isBelow(b) - isBelow(a) || a.at - b.at || (a.sign < b.sign ? -1 : 1));
  return out.length ? out : null;
}

export const countLimits = (limits) => (limits || []).reduce((n, l) => n + l.n, 0);

/** In words: '12 below 0.5, 3 above 100'; past `most` of them only how many on each side. */
export function limitWords(limits, fmt, most = 3) {
  const word = { '<': 'below', '≤': 'at most', '>': 'above', '≥': 'at least' };
  if (limits.length <= most) return limits.map((l) => `${l.n.toLocaleString('en')} ${word[l.sign]} ${fmt(l.at)}`).join(', ');
  const side = (which, w) => { const n = countLimits(limits.filter(which)); return n ? `${n.toLocaleString('en')} ${w}` : ''; };
  return [side(isBelow, 'below a limit'), side((l) => !isBelow(l), 'above one')].filter(Boolean).join(', ');
}

/** Written out again, one entry each, as they were read. */
export const limitEntries = (limits) => (limits || []).flatMap((l) => new Array(l.n).fill(`${l.sign}${l.at}`));

/**
 * The values with a number in the place of each limit: half of one that a
 * value lies below, and the limit itself of one it lies above. Whole
 * numbers stay whole.
 */
export function substitute(values, limits) {
  const whole = everyWhole(values, limits);
  const half = (at) => (at > 0 ? (whole ? Math.floor(at / 2) : at / 2) : at);
  const out = Array.from(values);
  for (const l of limits || []) for (let i = 0; i < l.n; i++) out.push(isBelow(l) ? half(l.at) : l.at);
  return out;
}

const everyWhole = (values, limits) => Array.prototype.every.call(values, Number.isInteger) && (limits || []).every((l) => Number.isInteger(l.at));

/**
 * A described sample that knows its limits: `limits`; `total`, the values and
 * the limits together; `filled`, the sample with the limits substituted, which
 * a family's conditions are asked of and a search starts from; `steps`.
 */
export function withLimits(s, limits) {
  if (!limits) return { ...s, limits: null, total: s.n };
  const filled = describeSample(substitute(s.x, limits));
  return { ...s, limits, total: s.n + countLimits(limits), filled, allInteger: filled.allInteger, nonneg: filled.nonneg, positive: filled.positive, steps: stepsOf(s.x, limits) };
}

/**
 * The limits' part of a log-likelihood.
 *
 * @param {{logcdf: function(number): number, logsf: function(number): number, discrete: boolean}} F
 * @param {Array<{sign, at, n}>} limits
 */
export function limitsLogLik(F, limits) {
  let ll = 0;
  for (const { sign, at, n } of limits) {
    if (sign === '<') ll += n * F.logcdf(F.discrete ? Math.ceil(at) - 1 : at);
    else if (sign === '≤') ll += n * F.logcdf(F.discrete ? Math.floor(at) : at);
    else if (sign === '>') ll += n * F.logsf(F.discrete ? Math.floor(at) : at);
    else ll += n * F.logsf(F.discrete ? Math.ceil(at) - 1 : at);
  }
  return ll;
}

/* ---- the curve of the data themselves --------------------------------------------------- */

/**
 * Where the probability of the data lies, from the left: [{ lo, hi, loSide,
 * hiSide, mass, n }]. A side is -1 just below the number, 0 at it and 1 just
 * above. A value of the data has lo = hi, and n of them; the others are the
 * stretches of which only limits tell, the first of them open to the left
 * (lo = -Infinity), the last to the right.
 *
 * @param {ArrayLike<number>} sorted   the values, sorted
 * @param {?Array<{sign, at, n}>} limits
 */
export function stepsOf(sorted, limits) {
  const total = sorted.length + countLimits(limits);
  const points = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j < sorted.length && sorted[j] === sorted[i]) j++;
    points.push({ lo: sorted[i], hi: sorted[i], loSide: 0, hiSide: 0, n: j - i, mass: (j - i) / total });
    i = j;
  }
  if (!limits || !limits.length) return points;

  /* Turnbull's stretches: a left end with a right end next after it */
  const ends = [];
  for (const p of points) ends.push({ x: p.lo, side: 0, right: 0, p }, { x: p.lo, side: 0, right: 1, p });
  const spans = limits.map((l) => {
    const left = isBelow(l) ? { x: -Infinity, side: 0, right: 0 } : { x: l.at, side: l.sign === '>' ? 1 : 0, right: 0 };
    const right = isBelow(l) ? { x: l.at, side: l.sign === '<' ? -1 : 0, right: 1 } : { x: Infinity, side: 0, right: 1 };
    ends.push(left, right);
    return { left, right, n: l.n };
  });
  ends.sort((a, b) => (a.x === b.x ? 0 : a.x < b.x ? -1 : 1) || a.side - b.side || a.right - b.right);
  const steps = [];
  for (let i = 0; i + 1 < ends.length; i++) {
    const [a, b] = [ends[i], ends[i + 1]];
    if (a.right || !b.right) continue;
    const value = a.x === b.x && a.side === b.side ? a.p || b.p : null;
    steps.push(value ? { ...value } : { lo: a.x, hi: b.x, loSide: a.side, hiSide: b.side, n: 0, mass: 0 });
  }

  /* the stretches each limit can be about: from the first to one, or from one to the last */
  const m = steps.length;
  const [toRight, toLeft] = [[], []];
  /* the first of the steps, which are in order, of which `is` holds; m where it holds of none */
  const first = (is) => { let [a, b] = [0, m]; while (a < b) { const c = (a + b) >> 1; if (is(steps[c])) b = c; else a = c + 1; } return a; };
  for (const { left, right, n } of spans) {
    if (left.x === -Infinity) toRight.push({ k: Math.max(0, first((s) => (s.hi - right.x || s.hiSide - right.side) > 0) - 1), n });
    else toLeft.push({ k: Math.min(m - 1, first((s) => (s.lo - left.x || s.loSide - left.side) >= 0)), n });
  }

  /* self-consistency: a limit is shared among the stretches it can be about as their probabilities are. A stretch that
     ends with none can take long to lose the last of it: the rounds have an end, with a millionth left at the most */
  let p = new Float64Array(m).fill(1 / m);
  const most = Math.max(500, Math.floor(4e6 / (m + spans.length)));
  for (let round = 0; round < most; round++) {
    const share = new Float64Array(m + 1);   // what the limits give for each unit of a stretch's probability, as differences
    let sum = 0;
    const upTo = new Float64Array(m);
    for (let j = 0; j < m; j++) { sum += p[j]; upTo[j] = sum; }
    for (const { k, n } of toRight) { const w = n / upTo[k]; share[0] += w; share[k + 1] -= w; }
    for (const { k, n } of toLeft) { const w = n / (sum - (k ? upTo[k - 1] : 0)); share[k] += w; }
    const next = new Float64Array(m);
    let s = 0;
    let change = 0;
    for (let j = 0; j < m; j++) {
      s += share[j];
      next[j] = (steps[j].n + p[j] * Math.max(s, 0)) / total;
      change = Math.max(change, Math.abs(next[j] - p[j]));
    }
    p = next;
    if (change < 1e-13) break;
  }
  for (let j = 0; j < m; j++) steps[j].mass = p[j];
  return steps.filter((x) => x.n || x.mass > 1e-10);
}

/**
 * The steps as a line, each point the height from its x on: { x, y }. It
 * starts where the data first tell something: at the smallest value, or at
 * the smallest limit with the share below it; and ends in the same way.
 */
export function stepLine(steps, lo, hi) {
  const x = [];
  const y = [];
  let c = 0;
  if (steps.length && steps[0].lo !== -Infinity) { x.push(lo); y.push(0); }
  for (const s of steps) {
    if (s.hi === Infinity) { x.push(s.lo); y.push(c); return { x, y }; }
    c += s.mass;
    x.push(s.hi);
    y.push(Math.min(1, c));
  }
  x.push(hi);
  y.push(1);
  return { x, y };
}

/** Each value with its plotting position, the middle of its own step: { x, p }; for data without limits, (i − ½)/n. */
export function positionsOf(steps) {
  const x = [];
  const p = [];
  let c = 0;
  for (const s of steps) {
    for (let r = 0; r < s.n; r++) { x.push(s.lo); p.push(c + (s.mass * (r + 0.5)) / s.n); }
    c += s.mass;
  }
  return { x, p };
}

/** The smallest value at which the steps reach u; NaN where only a limit tells. */
export function stepQuantile(steps, u) {
  let c = 0;
  for (const s of steps) { c += s.mass; if (c >= u - 1e-12) return s.lo === s.hi ? s.lo : NaN; }
  return NaN;
}

/** Kolmogorov and Smirnov's D of the steps against a distribution: the largest gap between the two curves where the data's is known. */
export function ksOfSteps(D, steps) {
  /* P(X < x) and P(X <= x): the same for a continuous distribution */
  const upTo = (x, side) => (side < 0 && D.kind === 'discrete' ? D.cdf(x) - D.pdf(x) : D.cdf(x));
  let d = 0;
  let c = 0;
  for (const s of steps) {
    const was = c;
    c += s.mass;
    if (Number.isFinite(s.lo)) d = Math.max(d, Math.abs(was - upTo(s.lo, s.loSide > 0 ? 0 : -1)));
    if (Number.isFinite(s.hi)) d = Math.max(d, Math.abs(c - upTo(s.hi, s.hiSide)));
  }
  return d;
}
