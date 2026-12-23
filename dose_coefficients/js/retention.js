/*
  dose_coefficients.html: reading the curves of the Retention tab.

  A calculation gives the activities in the body, the rates of excretion and
  the dose received at ten times to a decade. Here: a curve's value between
  them, the activity of a day's urine or faeces, when a curve passes a level,
  and what a measurement says of the intake.

  Measured quantities are as Publication 130 defines its bioassay functions
  m(t): the activity in the body or a part of it at the time t after the
  intake, and for excreta the activity in a sample of 24 hours that ends at
  t, at the end of its collection, its decay meanwhile counted.

  Times are in days, activities in Bq per Bq taken in. Pure (no page):
  dose_coefficients/tests/test-retention.mjs runs it in Node.
*/

/* The index i with ts[i] <= t < ts[i + 1]; the first or last interval outside them. */
function intervalOf(ts, t) {
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid; }
  return lo;
}

/**
 * A curve's value at t. Between its points a curve follows the cubic through
 * the four nearest of them, of ln y against ln t, once the exponential that
 * falls as it does between the two beside t is taken off, to be put back
 * after: an exponential comes out as it is, and so does a power that rises; one
 * that falls, nearly. From the intake itself (a first time of nought, which has
 * no logarithm) to the time after it, and where the curve is nought nearby, it
 * goes in a straight line. Before the first time and after the last it is
 * what it is there.
 */
export function valueAt(ts, ys, t) {
  const n = ts.length;
  if (!n || !(t >= 0)) return NaN;
  if (t <= ts[0]) return ys[0];
  if (t >= ts[n - 1]) return ys[n - 1];
  const i = intervalOf(ts, t);
  if (t === ts[i]) return ys[i];
  const first = ts[0] > 0 ? 0 : 1, from = Math.max(first, Math.min(i - 1, n - 4)), at = [];
  for (let k = from; k < Math.min(n, from + 4); k++) at.push(k);
  if (i < first || at.some((k) => !(ys[k] > 0))) return ys[i] + (ys[i + 1] - ys[i]) * (t - ts[i]) / (ts[i + 1] - ts[i]);
  const x = Math.log(t), xs = at.map((k) => Math.log(ts[k]));
  const lambda = Math.max(0, Math.log(ys[i] / ys[i + 1]) / (ts[i + 1] - ts[i]));
  let sum = 0;
  at.forEach((k, a) => {
    let w = 1;
    xs.forEach((xb, b) => { if (b !== a) w *= (x - xb) / (xs[a] - xb); });
    sum += w * (Math.log(ys[k]) + lambda * ts[k]);
  });
  return Math.exp(sum - lambda * t);
}

// Gauss-Legendre on [-1, 1], five points.
const GAUSS = [[0, 128 / 225], ...[[1 / 3 * Math.sqrt(5 - 2 * Math.sqrt(10 / 7)), (322 + 13 * Math.sqrt(70)) / 900], [1 / 3 * Math.sqrt(5 + 2 * Math.sqrt(10 / 7)), (322 - 13 * Math.sqrt(70)) / 900]].flatMap(([x, w]) => [[x, w], [-x, w]])];
/**
 * The activity in the excreta collected over the `days` that end at t (from
 * the intake, where that is less), at the end of the collection, from the
 * rate of excretion per day; `lambda` the radioactive decay per day.
 */
export function sampleAt(ts, rates, t, lambda = 0, days = 1) {
  const start = Math.max(0, t - days);
  if (!(t > start)) return 0;
  const cuts = [start, ...ts.filter((x) => x > start && x < t), t];
  let sum = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]], half = (b - a) / 2, mid = (a + b) / 2;
    for (const [x, w] of GAUSS) { const s = mid + half * x; sum += half * w * valueAt(ts, rates, s) * Math.exp(-lambda * (t - s)); }
  }
  return sum;
}

/* Where a curve is at a level between two of its times, by halving. */
function crossing(ts, ys, i, level) {
  let a = ts[i], b = ts[i + 1];
  const above = valueAt(ts, ys, a) > level;
  for (let k = 0; k < 60 && b - a > 1e-9 * b; k++) { const m = (a + b) / 2; if ((valueAt(ts, ys, m) > level) === above) a = m; else b = m; }
  return (a + b) / 2;
}
/** When a curve that rises (the dose received) comes to a level: null if it never does. */
export function whenReached(ts, ys, level) {
  if (ys[0] >= level) return ts[0];
  const i = ys.findIndex((y) => y >= level);
  return i < 0 ? null : crossing(ts, ys, i - 1, level);
}
/** The time after which a curve stays under a level: null if it does not come under it for good. */
export function whenBelow(ts, ys, level) {
  let i = ys.length - 1;
  if (!(ys[i] < level)) return null;
  while (i >= 0 && ys[i] < level) i--;
  return i < 0 ? ts[0] : crossing(ts, ys, i, level);
}

/** The intake a measurement M tells of, where 1 Bq taken in would have given m, and the dose of it with the coefficient e: { intake, dose }, or null where nothing would be there to measure. */
export const fromMeasurement = (M, m, e) => (M >= 0 && m > 0 ? { intake: M / m, dose: M / m * e } : null);
