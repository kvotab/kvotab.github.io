/* ==========================================================================
   SMUI.HTML: PLACES IN THE ORDER OF ALL DIFFERENCES

   The rank comparisons of a Oneway estimate the shift between two levels by
   the median of the differences of every value of the one and every value of
   the other, and its limits are two more of them, by their places in the
   order of size. Two levels of 300 rows have 90,000 differences, and 300
   levels make 44,850 pairs: with NumPy the browser needs 13 seconds for that,
   with this less than two. The engine's worker hands it to Python
   (smui/py/smui/multcomp.py).

   The differences are never all made. With both levels in order, one walk
   along the two counts those below a limit. So: guess where the place should
   lie, count what is below a small window about it, and keep what is in the
   window. The place is one of those kept, or the count tells where to look
   next. Only differences as they are computed are compared, so the answer
   is the one that sorting them all would give, to the last bit.
   ========================================================================== */

let box = new Float64Array(0);      // the differences kept of a window
let most = 0;                       // how many it may hold, for this pair
let under = 0, within = 0;          // how many lie below the window, and in it
export const work = { walks: 0 };   // (for the tests)

/* In X, from p on: the place of the first value whose difference from z is
   not below the limit, in leaps, for where it is far off. */
function leap(X, z, limit, p) {
  let step = 1;
  while (p + step <= X.length && X[p + step - 1] - z < limit) { p += step; step *= 2; }
  while (step > 1) {
    step /= 2;
    if (p + step <= X.length && X[p + step - 1] - z < limit) p += step;
  }
  return p;
}

/* How many differences lie below the limit. */
function below(X, Z, limit) {
  const a = X.length, b = Z.length, far = a > 16 * b;
  let p = 0, n = 0;
  for (let q = 0; q < b; q++) {
    const z = Z[q];
    if (far) p = leap(X, z, limit, p);
    while (p < a && X[p] - z < limit) p++;
    n += p;
  }
  work.walks++;
  return n;
}

/* Counts the differences below the window, from low to below high, and puts
   those within it into the box. False if they are more than it may hold. */
function collect(X, Z, low, high) {
  const a = X.length, b = Z.length, far = a > 16 * b;
  let p = 0, n = 0, e = 0;
  work.walks++;
  for (let q = 0; q < b; q++) {
    const z = Z[q];
    if (far) p = leap(X, z, low, p);
    while (p < a && X[p] - z < low) p++;
    n += p;
    for (let r = p; r < a; r++) {
      const d = X[r] - z;
      if (!(d < high)) break;
      if (e === most) return false;
      box[e++] = d;
    }
  }
  under = n;
  within = e;
  return true;
}

/* The one at the place k of the first n in the box. */
function select(k, n) {
  let first = 0, last = n - 1;
  while (first < last) {
    const v = box[(first + last) >> 1];
    let i = first, j = last;
    while (i <= j) {
      while (box[i] < v) i++;
      while (box[j] > v) j--;
      if (i <= j) { const w = box[i]; box[i++] = box[j]; box[j--] = w; }
    }
    if (k <= j) last = j; else if (k >= i) first = i; else break;
  }
  return box[k];
}

/* Every so many of the differences in a window, row by row: into the box, in
   order. How many they are. */
function sample(X, Z, low, high, every) {
  const a = X.length, b = Z.length;
  let e = 0, before = 0, next = every / 2;
  for (let q = 0, p = 0, r = 0; q < b; q++) {
    const z = Z[q];
    p = leap(X, z, low, p);
    r = leap(X, z, high, Math.max(p, r));
    for (; next < before + r - p; next += every) box[e++] = X[p + Math.floor(next - before)] - z;
    before += r - p;
  }
  work.walks += 2;
  box.subarray(0, e).sort();
  return e;
}

const number = new Float64Array(1), bits = new BigInt64Array(number.buffer);
function nextAfter(v) {
  if (v === 0) return Number.MIN_VALUE;
  number[0] = v;
  bits[0] += v > 0 ? 1n : -1n;
  return number[0];
}

/* For the pairs I, J of levels: of all differences of a value of I and one of
   J, in the order of size, those at four places. y: all values, none beyond
   4e307, level after level from start, size of each, in order. places: for
   every pair the first place, then for every pair the second, and so on; the
   middle two are the median's. The answers go to out in the same way. I should
   be the larger level of a pair, as the leaps are along it. */
export function differencesAt(y, start, size, I, J, places, out) {
  const pairs = I.length, level = Array.from(size, (n, g) => y.slice(start[g], start[g] + n));
  // How many differences there are to a unit, as a part of all of them times
  // the spread: 0.54 in normal samples, then as the pairs so far have it.
  const shape = new Float64Array(4).fill(0.54);
  for (let r = 0; r < pairs; r++) {
    const X = level[I[r]], Z = level[J[r]], a = X.length, b = Z.length, m = a * b;
    most = 2 * (Math.min(a, 16 * b) + b) + 200;             // (what takes as long as a walk)
    if (box.length < most) box = new Float64Array(2 * most);
    if (m <= most) {                            // few enough to make them all
      collect(X, Z, -Infinity, Infinity);
      for (let w = 0; w < 4; w++) out[w * pairs + r] = select(places[w * pairs + r], m);
      continue;
    }
    const wide = Math.hypot(X[(3 * a) >> 2] - X[a >> 2], Z[(3 * b) >> 2] - Z[b >> 2]) || X[a - 1] - X[0] + Z[b - 1] - Z[0] || 1;
    const root = Math.sqrt(Math.min(a, b));     // (the more rows, the better the guesses)
    const middle = X[a >> 1] - Z[b >> 1], lower = below(X, Z, middle);
    let from = middle, was = lower;             // the nearest difference known so far, and its place
    let n = 0, e = 0, same = NaN;               // the last window held e of them, from the place n on; their one value, if it was one
    for (const w of [1, 2, 0, 3]) {
      const k = places[w * pairs + r];
      let v = NaN;
      if (k >= n && k < n + e) v = same === same ? same : select(k - n, e);
      else {
        let low = -Infinity, high = Infinity, cl = 0, ch = m;       // v lies from low to below high; below them lie cl and ch
        if (lower <= k) { low = middle; cl = lower; } else { high = middle; ch = lower; }
        if (Math.abs(k - lower) < Math.abs(k - was)) { from = middle; was = lower; }
        let f = shape[w] * m / wide, t = from + (k - was) / f, off = Math.abs(k - was), guesses = 4;
        while (v !== v) {
          const about = Math.min(0.45 * most, 2 * root + off / root);
          t = Math.max(low, Math.min(high, t));
          const guess = guesses-- > 0 && ch - cl > most && Number.isFinite(t);
          let L = guess ? Math.max(low, t - about / f) : low, H = guess ? Math.min(high, t + about / f) : high;
          if ((ch - cl <= most || guess) && collect(X, Z, L, H)) {
            if (k < under) { high = L; ch = under; off = under - k; }
            else if (k >= under + within) { low = H; cl = under + within; off = k - cl; }
            else { n = under; e = within; same = NaN; v = select(k - n, e); break; }
            if (within < about / 2) guesses = 0;            // it is another shape than thought
            else f = within / (H - L);
            t = k < under ? L - off / f : H + off / f;
            continue;
          }
          // Too many. Those left are cut down to a few about the place, by a sample of them;
          // after a guess it is often a heap of equal ones, and one of them tells
          L = box[most >> 1];
          H = nextAfter(L);
          if (!guess) {
            const s = sample(X, Z, low, high, (ch - cl) / 128), i = Math.floor((k + 0.5 - cl) / (ch - cl) * s);
            L = i > 5 ? box[i - 5] : low;
            H = i + 5 < s ? nextAfter(box[i + 5]) : high;
            if (L === low && H === high) { L = box[i]; H = nextAfter(L); }
          }
          guesses = 0;
          const c = L > low ? below(X, Z, L) : cl, c2 = k < c ? c : H < high ? below(X, Z, H) : ch;
          if (k < c) { high = L; ch = c; }
          else if (k >= c2) { low = H; cl = c2; }
          else if (nextAfter(L) === H) { n = c; e = c2 - c; same = v = L; }
          else { low = L; cl = c; high = H; ch = c2; }
        }
      }
      out[w * pairs + r] = v;
      if (w === 1 || w === 2) { from = v; was = k; }
      else { const d = (k - was) / (v - from) * wide / m; if (d > 0 && d < Infinity) shape[w] += (d - shape[w]) / 4; }
    }
    shape[1] = shape[2] = (shape[0] + shape[3]) / 2;
  }
}
