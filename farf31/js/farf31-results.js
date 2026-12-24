/* ==========================================================================
   FARF31.HTML: WHAT IS READ OFF A RUN, THE RULES

     UNITS, scale          mol/a, Bq/a and Sv/a (Bq/a times the factor given
                           for the nuclide), and what a mol/a is in each
     valueAt, totalAt      the release of a nuclide, or of all, at any time:
                           the convolution itself, not a line between points
     column, total         the same at the run's own times
     totalPeak             the highest of the sum over the nuclides
     cumulative            what has been released up to each time
     against               a series from elsewhere (an out.ts, a table, another
                           run) against a run, at the series' own times
     responsesAgainst      an out.response against the run's unit responses
     nextTube              a run's output as the release into another tube
     table, csv, sheets    the numbers as rows: for the page's table, a text
                           file, the clipboard and an Excel workbook

   A run is what Farf31Model.run returned, with .series (the releases,
   normalised) and .input added by the page. `factors` is Sv/Bq per nuclide,
   null where there is none.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: Farf31Results.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./farf31-model.js') : root.Farf31Model, node ? require('./farf31-io.js') : root.Farf31IO);
  if (node) module.exports = api;
  root.Farf31Results = api;
}(typeof self !== 'undefined' ? self : this, function (M, IO) {
  'use strict';

  const UNITS = Object.freeze({
    mol: { rate: 'mol/a', amount: 'mol' },
    bq: { rate: 'Bq/a', amount: 'Bq' },
    sv: { rate: 'Sv/a', amount: 'Sv' },
  });

  /** What 1 mol/a of nuclide i is in a unit; null for Sv/a without a factor. */
  function scale(R, i, unit, factors) {
    if (unit === 'mol') return 1;
    const bq = M.bqPerMol(R.thalf[i]);
    if (unit === 'bq') return bq;
    const f = factors ? factors[i] : null;
    return f === null || f === undefined ? null : bq * f;
  }

  /** The release of nuclide i at time t, mol/a: the convolution, exactly. */
  function valueAt(R, i, t) {
    let s = 0;
    for (const r of R.responses) {
      if (r.i !== i || r.t.length < 2) continue;
      const ser = R.series[R.names[r.j]];   // none for a parent without a release
      if (ser) s += M.convolveAt(r, ser, t);
    }
    return Math.max(0, s);
  }

  function column(R, i, unit, factors) {
    const f = scale(R, i, unit, factors);
    if (f === null) return null;
    return unit === 'mol' ? R.out[i] : Float64Array.from(R.out[i], (v) => v * f);
  }

  /** The nuclides a sum in this unit is of: those with a number in it. */
  const inTotal = (R, unit, factors) => R.names.map((n, i) => i).filter((i) => scale(R, i, unit, factors) > 0);

  function totalAt(R, t, unit, factors) {
    let s = 0;
    for (const i of inTotal(R, unit, factors)) s += valueAt(R, i, t) * scale(R, i, unit, factors);
    return s;
  }

  function total(R, unit, factors) {
    const out = new Float64Array(R.times.length);
    for (const i of inTotal(R, unit, factors)) { const f = scale(R, i, unit, factors), o = R.out[i]; for (let k = 0; k < out.length; k++) out[k] += o[k] * f; }
    return out;
  }

  /** The highest of the sum, refined between the times beside it as the
      model refines a nuclide's peak. */
  function totalPeak(R, unit, factors) {
    const y = total(R, unit, factors), T = R.times;
    let k = -1, best = 0;
    for (let q = 0; q < y.length; q++) if (y[q] > best) { best = y[q]; k = q; }
    if (k < 0) return { t: NaN, rate: 0 };
    let a = Math.log(T[Math.max(0, k - 1)]), b = Math.log(T[Math.min(T.length - 1, k + 1)]);
    const g = (Math.sqrt(5) - 1) / 2, f = (x) => totalAt(R, Math.exp(x), unit, factors);
    let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
    for (let it = 0; it < 32; it++) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
    }
    const t = Math.exp(0.5 * (a + b)), v = totalAt(R, t, unit, factors);
    return v >= best ? { t, rate: v } : { t: T[k], rate: best };
  }

  /** The integral up to each time, of straight lines between the values. */
  function cumulative(times, values) {
    const out = new Float64Array(times.length);
    for (let k = 1; k < times.length; k++) out[k] = out[k - 1] + 0.5 * (times[k] - times[k - 1]) * (values[k] + values[k - 1]);
    return out;
  }

  /* ----------------------------------------------------------------------
     A run against numbers from elsewhere
     ---------------------------------------------------------------------- */

  /**
   * How far a function is from given points: the largest relative difference
   * over values above 1e-6 of the points' highest (w6, at t6) and above 1e-3
   * of it (w3), and the two peaks.
   * @param {Array<number[]>} pts  [[t, value], ...]
   * @param {function(number): number} ours
   */
  function against(pts, ours) {
    let pk = 0, tpk = NaN;
    for (const p of pts) if (p[1] > pk) { pk = p[1]; tpk = p[0]; }
    let w6 = 0, w3 = 0, t6 = NaN, used = 0;
    for (const [t, v] of pts) {
      if (!(v > 1e-6 * pk)) continue;
      const d = Math.abs(ours(t) - v) / v;
      used++;
      if (d > w6) { w6 = d; t6 = t; }
      if (v > 1e-3 * pk) w3 = Math.max(w3, d);
    }
    return { points: pts.length, used, w6, w3, t6, peak: pk, tPeak: tpk };
  }

  /** The nuclides of a file's data (their names in capitals) against a run. */
  function fileAgainst(R, data) {
    const rows = [];
    R.names.forEach((name, i) => {
      const pts = data[IO.plainName(name)] || data[name.toUpperCase()];
      if (!pts || !pts.length) return;
      rows.push({ name, i, ...against(pts, (t) => valueAt(R, i, t)) });
    });
    return rows;
  }

  /** The blocks of an out.response against the run's responses, which are
      numbered as the nuclides are; the values between two of the run's own
      times from its quintic interpolant. */
  function responsesAgainst(R, blocks) {
    const rows = [];
    for (const b of blocks) {
      const r = R.responses.find((q) => q.i === b.i && q.j === b.j);
      if (!r || r.t.length < 2 || b.pts.length < 3) continue;
      rows.push({ name: `${r.nameI} ← ${r.nameJ}`, i: r.i, j: r.j, integral: b.integral, ours: r.integral, ...against(b.pts, (t) => responseAt(r, t)) });
    }
    return rows;
  }

  function responseAt(r, t) {
    const n = r.t.length;
    if (!(t >= r.t[0]) || !(t <= r.t[n - 1])) return 0;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const c = (lo + hi) >> 1; if (r.t[c] <= t) lo = c; else hi = c; }
    const d = r.t[hi] - r.t[lo], u = (t - r.t[lo]) / d;
    const u2 = u * u, u3 = u2 * u, u4 = u3 * u, u5 = u4 * u;
    return r.h[lo] * (1 - 10 * u3 + 15 * u4 - 6 * u5) + r.h[hi] * (10 * u3 - 15 * u4 + 6 * u5)
      + d * (r.dh[lo] * (u - 6 * u3 + 8 * u4 - 3 * u5) + r.dh[hi] * (-4 * u3 + 7 * u4 - 3 * u5))
      + d * d * (r.d2h[lo] * (0.5 * u2 - 1.5 * u3 + 1.5 * u4 - 0.5 * u5) + r.d2h[hi] * (0.5 * u3 - u4 + 0.5 * u5));
  }

  /* ----------------------------------------------------------------------
     The output of one tube as the release into the next
     ---------------------------------------------------------------------- */

  /** Fewer points that say the same: as long a line as stays within `tol` of
      every point it passes (of the value, or of 1e-4 of the highest). */
  function thin(ts, vs, tol) {
    const n = ts.length, out = [[ts[0], vs[0]]];
    let peak = 0;
    for (const v of vs) if (v > peak) peak = v;
    const near = (a, b) => {
      for (let k = a + 1; k < b; k++) {
        const y = vs[a] + (vs[b] - vs[a]) * (ts[k] - ts[a]) / (ts[b] - ts[a]);
        if (Math.abs(y - vs[k]) > tol * Math.max(vs[k], 1e-4 * peak)) return false;
      }
      return true;
    };
    for (let a = 0; a < n - 1;) {
      let step = 1;
      while (a + 2 * step < n && near(a, a + 2 * step)) step *= 2;
      let b = Math.min(n - 1, a + step);
      for (let hop = step >> 1; hop >= 1; hop >>= 1) if (b + hop < n && near(a, b + hop)) b += hop;
      out.push([ts[b], vs[b]]);
      a = b;
    }
    return out;
  }

  /** { <name>: [[t, mol/a], ...] } of every nuclide that comes out, from
      where it is above 1e-9 of its peak. */
  function nextTube(R, tol = 1e-3) {
    const series = {};
    R.names.forEach((name, i) => {
      const o = R.out[i];
      let peak = 0, first = -1, last = -1;
      for (const v of o) if (v > peak) peak = v;
      for (let k = 0; k < o.length; k++) if (o[k] > 1e-9 * peak) { if (first < 0) first = k; last = k; }
      if (last > first) series[name] = thin(Array.from(R.times.subarray(first, last + 1)), Array.from(o.subarray(first, last + 1)), tol);
    });
    return series;
  }

  /* ----------------------------------------------------------------------
     The numbers as rows
     ---------------------------------------------------------------------- */

  /**
   * The release as a table.
   * @param {object} R
   * @param {{units: string[], times: ?number[], factors: ?Array, sum: boolean}} o
   *   `times` other than the run's own, `sum` a last column over all nuclides
   *   (in Bq/a and Sv/a; moles of different nuclides are not added)
   * @returns {{head: string[], rows: number[][]}}
   */
  function table(R, { units = ['mol', 'bq'], times = null, factors = null, sum = false } = {}) {
    const cols = [];
    R.names.forEach((name, i) => {
      for (const u of units) { const f = scale(R, i, u, factors); if (f !== null) cols.push({ head: `${name} (${UNITS[u].rate})`, i, f }); }
    });
    const sums = sum ? units.filter((u) => u !== 'mol' && inTotal(R, u, factors).length > 1) : [];
    const head = ['time (a)', ...cols.map((c) => c.head), ...sums.map((u) => `sum (${UNITS[u].rate})`)];
    const T = times || R.times, rows = [], of = {};
    for (const u of sums) of[u] = inTotal(R, u, factors).map((i) => [i, scale(R, i, u, factors)]);
    for (let k = 0; k < T.length; k++) {
      const v = times ? R.names.map((n, i) => valueAt(R, i, T[k])) : R.names.map((n, i) => R.out[i][k]);
      rows.push([T[k], ...cols.map((c) => v[c.i] * c.f), ...sums.map((u) => of[u].reduce((s, [i, f]) => s + v[i] * f, 0))]);
    }
    return { head, rows };
  }

  /** The case a run was made with, as comment rows. */
  function caseRows(input, casename) {
    if (!input || !input.params) return [];
    const p = input.params, inf = (v) => (v === Infinity ? 'inf' : v), rho = p.rho === undefined || p.rho === null ? 2700 : p.rho;
    const rows = casename ? [['# case', casename]] : [];
    rows.push(['# tw (a)', p.tw], ['# Pe', inf(p.Pe)], ['# aw (1/m)', p.aw], ['# eps', p.eps], ['# x0 (m)', inf(p.x0)], ['# rho (kg/m3)', rho]);
    rows.push(['# nuclide', 'T1/2 (a)', 'Kd (m3/kg)', 'Ka (m)', 'De (m2/a)', 'R', 'Rf', 'daughter next', 'source']);
    for (const n of input.nuclides || []) rows.push([`# ${n.name}`, inf(n.thalf), n.kd, n.ka || 0, n.de, p.eps + n.kd * rho, 1 + (n.ka || 0) * p.aw, n.daughter ? 1 : 0, n.source ? 1 : 0]);
    return rows;
  }

  /** Rows as text: commas between the cells, or, with decimal commas,
      semicolons (or tabs, for the clipboard). */
  function csv(rows, { comma = false, sep = null } = {}) {
    const between = sep || (comma ? ';' : ',');
    const cell = (x) => {
      if (typeof x === 'number') { const s = Number.isFinite(x) ? String(x) : x === Infinity ? 'inf' : ''; return comma ? s.replace('.', ',') : s; }
      const s = String(x === null || x === undefined ? '' : x);
      if (typeof kvotCsvCell === 'function' && between === ',') return kvotCsvCell(s);   // the site's formula-safe quoting
      const safe = /^[=+@\t]|^-(?![\d.])/.test(s) ? `'${s}` : s;
      return /["\n]/.test(safe) || safe.includes(between) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    return `${rows.map((r) => r.map(cell).join(between)).join('\n')}\n`;
  }

  const buildOf = (build) => (build ? `, build ${build}` : '');
  function releaseCsv(R, { build, casename, comma, ...o } = {}) {
    const t = table(R, o);
    return csv([[`# FARF31 model, kvotab.se/FARF31.html${buildOf(build)}`], ...caseRows(R.input, casename), t.head, ...t.rows], { comma });
  }

  function responsesCsv(R, { build, casename, comma } = {}) {
    const rows = [[`# FARF31 unit responses (1/a), kvotab.se/FARF31.html${buildOf(build)}`], ...caseRows(R.input, casename), ['response', 'from', 'time (a)', 'h (1/a)']];
    for (const r of R.responses) for (let k = 0; k < r.t.length; k++) rows.push([r.nameI, r.nameJ, r.t[k], r.h[k]]);
    return csv(rows, { comma });
  }

  /** What the Summary has of each nuclide: the peak, when, and the amounts. */
  function figures(R, factors) {
    return R.peaks.map((pk, i) => {
      const s = R.series[R.names[i]], c = cumulative(R.times, R.out[i]);
      const f = scale(R, i, 'sv', factors);
      return { name: pk.name, i, t: pk.t, mol: pk.rate, bq: pk.bq, sv: f === null ? null : pk.rate * f, released: c.length ? c[c.length - 1] : 0, entered: s ? s.mass : null };
    });
  }

  /** A run as the sheets of a workbook: [{ name, head, rows }]. */
  function sheets(R, kase, o = {}) {
    const inf = (v) => (v === Infinity ? 'inf' : v);
    const p = R.input.params, out = [];
    const t = table(R, o);
    out.push({ name: 'Release', head: t.head, rows: t.rows });
    const withSv = (o.factors || []).some((f) => f !== null && f !== undefined);
    out.push({
      name: 'Peaks',
      head: ['nuclide', 'peak at (a)', 'peak (mol/a)', 'peak (Bq/a)', ...(withSv ? ['peak (Sv/a)'] : []), 'released (mol)', 'entered (mol)'],
      rows: figures(R, o.factors).map((q) => [q.name, q.t, q.mol, q.bq, ...(withSv ? [q.sv] : []), q.released, q.entered]),
    });
    out.push({
      name: 'Case',
      head: ['input', 'value', 'unit'],
      rows: [['case', kase ? kase.casename : '', ''], ['tw', p.tw, 'a'], ['Pe', inf(p.Pe), ''], ['aw', p.aw, '1/m'], ['F = tw·aw', p.tw * p.aw, 'a/m'], ['eps', p.eps, ''], ['x0', inf(p.x0), 'm'], ['rho', p.rho, 'kg/m3']],
    });
    out.push({
      name: 'Nuclides',
      head: ['nuclide', 'half-life (a)', 'Kd (m3/kg)', 'Ka (m)', 'De (m2/a)', 'R', 'Rf', 'decays into', 'source', 'factor (Sv/Bq)'],
      rows: R.input.nuclides.map((n, i, all) => [n.name, inf(n.thalf), n.kd, n.ka || 0, n.de, p.eps + n.kd * p.rho, 1 + (n.ka || 0) * p.aw, n.daughter && all[i + 1] ? all[i + 1].name : '', n.source ? 'yes' : '', o.factors && o.factors[i] !== null && o.factors[i] !== undefined ? o.factors[i] : '']),
    });
    const into = [];
    for (const n of R.input.nuclides) if (n.source) for (const [x, y] of R.input.series[n.name]) into.push([n.name, x, y]);
    out.push({ name: 'Into the tube', head: ['nuclide', 'time (a)', 'rate (mol/a)'], rows: into });
    const resp = [];
    for (const r of R.responses) for (let k = 0; k < r.t.length; k++) resp.push([r.nameI, r.nameJ, r.t[k], r.h[k]]);
    out.push({ name: 'Unit responses', head: ['response of', 'to a pulse of', 'time (a)', 'h (1/a)'], rows: resp });
    return out;
  }

  return {
    UNITS, scale, valueAt, column, inTotal, totalAt, total, totalPeak, cumulative,
    against, fileAgainst, responsesAgainst, responseAt, thin, nextTube,
    table, caseRows, csv, releaseCsv, responsesCsv, figures, sheets,
  };
}));
