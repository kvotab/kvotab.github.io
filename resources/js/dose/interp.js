/*
  Interpolation in a table, for the engines and the page: linear, and the
  monotone cubic (PCHIP) with its slopes, its value and its integral.

  The transfer coefficients and the tissue masses are linear in age between
  the reference ages (solve.js, dose60.js, the Model tab); the ICRP 60
  system's absorbed fractions are linear in energy (see60.js). The ICRP 103
  system's specific absorbed fractions and its S coefficients in age are
  PCHIPs (see103.js, solve.js), and so are the coefficients of external
  exposure in energy (external.js).
*/

/** Linear interpolation in x over a table, held flat beyond its ends. */
export function lerp(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  const n = xs.length;
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
  return ys[lo] + (ys[hi] - ys[lo]) * (x - xs[lo]) / (xs[hi] - xs[lo]);
}

/**
 * PCHIP slopes at the nodes: Fritsch and Carlson's monotone cubic with the
 * weighted harmonic mean inside and the three-point ends of SLATEC's PCHIM
 * (as SciPy's PchipInterpolator).
 */
export function pchipSlopes(x, y, out = new Float64Array(x.length), off = 0, n = x.length) {
  // x and y are read from position off on, n points; out receives n slopes.
  if (n === 1) { out[0] = 0; return out; }
  const h = (k) => x[off + k + 1] - x[off + k];
  const m = (k) => (y[k + 1] - y[k]) / h(k);
  if (n === 2) { out[0] = out[1] = m(0); return out; }
  for (let k = 1; k < n - 1; k++) {
    const m0 = m(k - 1), m1 = m(k);
    if (m0 === 0 || m1 === 0 || (m0 > 0) !== (m1 > 0)) { out[k] = 0; continue; }
    const h0 = h(k - 1), h1 = h(k);
    const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    out[k] = (w1 + w2) / (w1 / m0 + w2 / m1);
  }
  out[0] = pchipEdge(h(0), h(1), m(0), m(1));
  out[n - 1] = pchipEdge(h(n - 2), h(n - 3), m(n - 2), m(n - 3));
  return out;
}

/** The slope at an end of a PCHIP: the three-point formula, kept to the shape of the data. */
function pchipEdge(h0, h1, m0, m1) {
  let d = ((2 * h0 + h1) * m0 - h0 * m1) / (h0 + h1);
  if (Math.sign(d) !== Math.sign(m0)) d = 0;
  else if (Math.sign(m0) !== Math.sign(m1) && Math.abs(d) > Math.abs(3 * m0)) d = 3 * m0;
  return d;
}

/**
 * Integral of the monotone cubic (PCHIP, with the slopes of pchipSlopes)
 * through n points: x read from position off on, g from its start. In one
 * pass, the slopes as it goes: it runs for every pair of regions of a nuclide.
 */
export function pchipIntegral(x, g, n = x.length, off = 0) {
  if (n < 2) return 0;
  let h0 = x[off + 1] - x[off], m0 = (g[1] - g[0]) / h0;
  if (n === 2) return h0 * (g[0] + g[1]) / 2;
  let h1 = x[off + 2] - x[off + 1], m1 = (g[2] - g[1]) / h1;
  let dLeft = pchipEdge(h0, h1, m0, m1);
  let sum = 0;
  for (let k = 1; ; k++) {
    // h0, m0: the interval before node k; h1, m1: the one after; dLeft: the slope at node k - 1.
    let d = 0;
    if (!(m0 === 0 || m1 === 0 || (m0 > 0) !== (m1 > 0))) {
      const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      d = (w1 + w2) / (w1 / m0 + w2 / m1);
    }
    sum += h0 * (g[k - 1] + g[k]) / 2 + h0 * h0 * (dLeft - d) / 12;
    dLeft = d;
    if (k === n - 2) break;
    h0 = h1; m0 = m1;
    h1 = x[off + k + 2] - x[off + k + 1]; m1 = (g[k + 2] - g[k + 1]) / h1;
  }
  return sum + h1 * (g[n - 2] + g[n - 1]) / 2 + h1 * h1 * (dLeft - pchipEdge(h1, h0, m1, m0)) / 12;
}

/** PCHIP value at xi from nodes x, values y and slopes d, held flat beyond the ends. */
export function pchipEval(x, y, d, xi) {
  const n = x.length;
  if (xi <= x[0]) return y[0];
  if (xi >= x[n - 1]) return y[n - 1];
  let k = 0;
  while (xi > x[k + 1]) k++;
  const h = x[k + 1] - x[k], t = (xi - x[k]) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y[k] + (t3 - 2 * t2 + t) * h * d[k] + (-2 * t3 + 3 * t2) * y[k + 1] + (t3 - t2) * h * d[k + 1];
}
