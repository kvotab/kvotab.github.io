/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: WHAT A RUN SAYS

   From the realisations of a run to what the tabs show and the files hold:

     summarise(plan, res)       per element the percentiles with their
                                confidence limits, the mean and spread, how
                                often each solid controls, and 1001 quantiles
     sorted(res, e)             log10 S of one element in order, kept
     percentile, shareAbove, histogram, cdf      of such a sample
     inputsOf, sensitivity      the rank correlations of one element
     overview(run)              those of all elements, and between them, in
                                steps
     grid(plan, water, …)       log S and the controlling solid over two
                                properties of the water
     speciesSweep(…)            the aqueous species against one property
     keep(run, name)            a run made small enough to lay beside another
     settings, differences      how a run was made, and how two differ
     …Rows, csvParts, jsonParts what the files are written from

   A run here is {res, plan, waters, cfg, options, summary, table, notes,
   edits, made}: SFModel.run's result with what it was made from.

   No page in it: simplefunctions/tests/test-rules.js runs it under Node.
   One global, SFResults.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sf-model.js') : root.SFModel);
  if (node) module.exports = api;
  root.SFResults = api;
}(typeof self !== 'undefined' ? self : this, function (SFModel) {
  'use strict';

  /* ---------------------------------------------------------------------
     A sample in order
     --------------------------------------------------------------------- */
  /** How many of a sorted sample are at most x. */
  function atMost(s, x) {
    let lo = 0, hi = s.length;
    while (lo < hi) { const m = (lo + hi) >>> 1; if (s[m] <= x) lo = m + 1; else hi = m; }
    return lo;
  }
  /** How many are below x. */
  function below(s, x) {
    let lo = 0, hi = s.length;
    while (lo < hi) { const m = (lo + hi) >>> 1; if (s[m] < x) lo = m + 1; else hi = m; }
    return lo;
  }

  /** log10 of what is positive in `values`, in order. */
  function sortedLogs(values) {
    const out = new Float64Array(values.length);
    let n = 0;
    for (let i = 0; i < values.length; i++) if (values[i] > 0 && values[i] < Infinity) out[n++] = Math.log10(values[i]);
    return out.subarray(0, n).sort();
  }

  /** The samples in order are kept with the run they are of, as many as make up some 48 MB. */
  const KEPT = 6e6;
  const kept = new WeakMap();
  function sorted(res, e) {
    let have = kept.get(res);
    if (!have) kept.set(res, have = new Map());
    let s = have.get(e);
    if (s) { have.delete(e); have.set(e, s); return s; }
    s = sortedLogs(res.S[e]);
    let total = s.length;
    for (const x of have.values()) total += x.length;
    for (const k of have.keys()) { if (total <= KEPT) break; total -= have.get(k).length; have.delete(k); }
    have.set(e, s);
    return s;
  }

  const percentile = (s, p) => SFModel.quantileSorted(s, p);
  /** The share of a sorted sample above x. */
  const shareAbove = (s, x) => (s.length ? (s.length - atMost(s, x)) / s.length : 0);

  const PERCENTILES = [['p1', 0.01], ['p5', 0.05], ['p25', 0.25], ['p50', 0.5], ['p75', 0.75], ['p95', 0.95], ['p99', 0.99]];

  const lgamma = (x) => {
    // Lanczos, g = 7, nine terms: 15 digits for x >= 1.
    const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    let a = c[0];
    const t = x + 6.5;
    for (let i = 1; i < 9; i++) a += c[i] / (x - 1 + i);
    return 0.5 * Math.log(2 * Math.PI) + (x - 0.5) * Math.log(t) - t + Math.log(a);
  };
  const ranksKept = new Map();
  /**
   * The places in order, counted from 1, of the two values that hold the
   * p-quantile between them with the confidence asked for, whatever the
   * distribution (from the binomial distribution of how many lie below it).
   * A place is null where the sample is too small to have such a value.
   */
  function limitRanks(n, p, confidence = 0.95) {
    const key = `${n}|${p}|${confidence}`;
    if (ranksKept.has(key)) return ranksKept.get(key);
    const tail = (1 - confidence) / 2;
    const at = (k) => Math.exp(lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log1p(-p));
    // The sums start where nothing is left out that counts.
    const mid = n * p, wide = 12 * Math.sqrt(n * p * (1 - p)) + 40;
    const from = Math.max(0, Math.floor(mid - wide)), to = Math.min(n, Math.ceil(mid + wide));
    let sum = 0, lower = null, upper = null;
    // Lower: the largest l with P(count <= l − 1) <= tail.
    for (let k = from; k <= to; k++) { sum += at(k); if (sum > tail) break; lower = k + 1; }
    // Upper: the smallest u with P(count >= u) <= tail.
    sum = 0;
    for (let k = to; k >= from; k--) { sum += at(k); if (sum > tail) break; upper = k; }
    const out = [lower !== null && lower >= 1 ? lower : null, upper !== null && upper <= n && upper >= 1 ? upper : null];
    if (ranksKept.size > 400) ranksKept.clear();
    ranksKept.set(key, out);
    return out;
  }
  /** The confidence limits of a percentile of a sorted sample: [low, high], NaN where the sample is too small for one. */
  function limitsOf(s, p, confidence = 0.95) {
    const [l, u] = limitRanks(s.length, p, confidence);
    return [l ? s[l - 1] : NaN, u ? s[u - 1] : NaN];
  }

  /** The figures of a sorted sample: those of SFModel.describe, to the last digit, and the limits of the percentiles. */
  function describe(s) {
    const n = s.length;
    let mean = 0;
    for (let i = 0; i < n; i++) mean += s[i];
    mean /= n || 1;
    let m2 = 0;
    for (let i = 0; i < n; i++) m2 += (s[i] - mean) * (s[i] - mean);
    const out = { n, mean, sd: n > 1 ? Math.sqrt(m2 / (n - 1)) : 0, min: n ? s[0] : NaN, max: n ? s[n - 1] : NaN, limits: {} };
    for (const [k, p] of PERCENTILES) { out[k] = percentile(s, p); out.limits[k] = limitsOf(s, p); }
    return out;
  }

  const QUANTILES = 1001;
  /** The sample at `m` even steps of probability, from its least to its largest. */
  function quantiles(s, m = QUANTILES) {
    const out = new Float64Array(m);
    for (let k = 0; k < m; k++) out[k] = percentile(s, k / (m - 1));
    return out;
  }

  /** Of an element {el, stats, counts, q}: the figures, how often each solid controls, 1001 quantiles. */
  function summaryOf(plan, res, e) {
    const E = plan.elements[e];
    const s = sorted(res, e);
    const counts = new Array(E.solids.length).fill(0);
    const C = res.control[e];
    for (let i = 0; i < C.length; i++) if (C[i] < 255) counts[C[i]]++;
    return { el: E.el, stats: describe(s), counts, q: quantiles(s) };
  }
  /** The same of every element. */
  const summarise = (plan, res) => plan.elements.map((_, e) => summaryOf(plan, res, e));

  /** The share of the realisations of an element above a limit in mol/kg. */
  function shareOver(res, e, limit) {
    const S = res.S[e];
    let over = 0;
    for (let i = 0; i < S.length; i++) if (S[i] > limit) over++;
    return S.length ? over / S.length : 0;
  }

  /* ---------------------------------------------------------------------
     Histograms and cumulative curves
     --------------------------------------------------------------------- */
  /** Bin edges at whole multiples of the width, from below `lo` to above `hi`. */
  function edges(lo, hi, width = 0.1) {
    const first = Math.floor(lo / width + 1e-9), last = Math.max(first + 1, Math.floor(hi / width - 1e-9) + 1);
    return Array.from({ length: last - first + 1 }, (_, k) => Math.round((first + k) * width * 1e9) / 1e9);
  }
  /** A width that gives a sample some forty bins, a 1, 2 or 5 of a power of ten. */
  function widthFor(lo, hi) {
    const raw = (hi - lo) / 40;
    if (!(raw > 0)) return 0.1;
    const base = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 5, 10].map((m) => m * base).find((w) => w >= raw * 0.999) || 0.1;
  }
  /** How many of a sorted sample lie in each bin, the last one with its upper edge. */
  function histogram(s, e) {
    const out = new Array(e.length - 1);
    let before = below(s, e[0]);
    for (let k = 1; k < e.length; k++) {
      const upTo = k === e.length - 1 ? atMost(s, e[k]) : below(s, e[k]);
      out[k - 1] = upTo - before;
      before = upTo;
    }
    return out;
  }
  /** Points of the cumulative curve of a sorted sample: every value near the ends, and evenly between. */
  function cdf(s, points = 800) {
    const n = s.length;
    const x = [], y = [];
    if (!n) return { x, y };
    const ends = Math.min(100, Math.floor(n / 4));
    const step = Math.max(1, Math.floor((n - 2 * ends) / points));
    for (let i = 0; i < n;) {
      x.push(s[i]); y.push((i + 1) / n);
      if (i < ends || i >= n - ends) i++; else i = Math.min(i + step, n - ends);
    }
    return { x, y };
  }

  /* ---------------------------------------------------------------------
     What the solubility follows
     --------------------------------------------------------------------- */
  /** Ranks with ties averaged, as SFModel.ranks gives them, by sorting the numbers and not their places. */
  function ranks(a) {
    const s = Float64Array.from(a).sort();
    const out = new Float64Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = (below(s, a[i]) + atMost(s, a[i]) + 1) / 2;
    return out;
  }

  /** Whether there is more than one value in a sample: one that is the same throughout goes with nothing, nor against it. */
  const varies = (a) => a.some((x) => x !== a[0]);

  /** The properties of the water: [key, formula or symbol, how it is measured, value]. */
  const PROPERTIES = [
    ['pH', 'pH', '', (w) => w.pH],
    ['HCO3', 'HCO3-', 'log', (w) => Math.log10(w.HCO3)],
    ['SO4', 'SO4', 'log', (w) => Math.log10(w.SO4)],
    ['Cl', 'Cl', 'log', (w) => Math.log10(w.Cl)],
    ['Ca', 'Ca', 'log', (w) => Math.log10(w.Ca)],
    ['Na', 'Na', 'log', (w) => Math.log10(w.Na)],
    ['Si', 'Si', 'log', (w) => Math.log10(w.Si)],
    ['I', 'I', '', (w) => w.I],
    ['Eh', 'Eh', '', (w) => w.Eh],
    ['Fe', 'Fe', 'log', (w) => Math.log10(w.Fe)],
  ];
  const propertiesFor = (version) => PROPERTIES.filter(([k]) => version === 'A' || (k !== 'Eh' && k !== 'Fe'));

  /** The realisations a correlation is taken over: those whose constants were kept, and that could be calculated. */
  function rowsFor(run) {
    const { res } = run;
    const n = res.inputs ? res.inputs.n : Math.min(res.n, 20000);
    const rows = [];
    const S = res.S[0];
    for (let i = 0; i < n; i++) if (S[i] > 0) rows.push(i);
    return rows;
  }

  /**
   * What an element's solubility may follow: [{key, name, kind, group?,
   * param?, column}], `kind` 'constant' or 'water', `column(rows)` its
   * values in the realisations named.
   */
  function inputsOf(run, e) {
    const { res, plan, waters } = run;
    const out = [];
    if (res.inputs) {
      res.inputs.index.forEach((p, j) => {
        const par = plan.params[p];
        if (e !== undefined && par.group !== 'Major ions' && par.group !== plan.elements[e].el) return;
        const values = res.inputs.values[j];
        out.push({ key: par.key, name: par.id, kind: 'constant', group: par.group, param: p, column: (rows) => Float64Array.from(rows, (i) => values[i]) });
      });
    }
    for (const [key, name, , f] of propertiesFor(run.options.version)) {
      const of = Float64Array.from(waters, f);
      out.push({ key: `water:${key}`, name, kind: 'water', property: key, column: (rows) => Float64Array.from(rows, (i) => of[res.waterIndex[i]]) });
    }
    return out;
  }

  /** The rank correlations of one element with all it may follow, the strongest first: {rows: [{…input, rho}], n}. */
  function sensitivity(run, e) {
    const rows = rowsFor(run);
    const S = run.res.S[e];
    const y = ranks(rows.map((i) => Math.log10(S[i])));
    const out = inputsOf(run, e).map((x) => ({ ...x, rho: SFModel.pearson(ranks(x.column(rows)), y) || 0 }))
      .filter((x) => x.rho !== 0).sort((a, b) => Math.abs(b.rho) - Math.abs(a.rho));
    return { rows: out, n: rows.length };
  }

  /**
   * The same for every element at once, and between the elements, in steps:
   * {total, done, step(ms), result()}. The result is
   *   properties  [{property, name}]
   *   water       per element the correlation with each property, NaN for
   *               one that was the same in all of them
   *   constants   per element its strongest constants, [{key, name, group, rho}]
   *   between     per element the correlation with each element
   */
  function overview(run, most = 4) {
    const { plan, res } = run;
    const rows = rowsFor(run);
    const nE = plan.elements.length;
    const inputs = inputsOf(run);
    const total = nE + inputs.length;
    const y = [];
    const found = plan.elements.map(() => ({ water: [], constants: [] }));
    let at = 0;
    function one() {
      if (at < nE) { const S = res.S[at]; y.push(ranks(rows.map((i) => Math.log10(S[i])))); at++; return; }
      const x = inputs[at - nE];
      const r = ranks(x.column(rows));
      plan.elements.forEach((E, e) => {
        if (x.kind === 'constant' && x.group !== 'Major ions' && x.group !== E.el) return;
        const rho = SFModel.pearson(r, y[e]);
        if (x.kind === 'water') found[e].water.push(varies(r) && varies(y[e]) ? rho : NaN);
        else found[e].constants.push({ key: x.key, name: x.name, group: x.group, param: x.param, rho: rho || 0 });
      });
      at++;
    }
    return {
      total,
      get done() { return at; },
      step(ms) { const t = Date.now(); do { if (at < total) one(); } while (at < total && Date.now() - t < ms); return at >= total; },
      result: () => ({
        n: rows.length,
        elements: plan.elements.map((E) => E.el),
        properties: inputs.filter((x) => x.kind === 'water').map((x) => ({ property: x.property, name: x.name })),
        water: found.map((f) => f.water),
        constants: found.map((f) => f.constants.sort((a, b) => Math.abs(b.rho) - Math.abs(a.rho)).slice(0, most)),
        between: y.map((a, i) => y.map((b, j) => (i === j ? 1 : varies(a) && varies(b) ? SFModel.pearson(a, b) : NaN))),
      }),
    };
  }

  /* ---------------------------------------------------------------------
     The water varied
     --------------------------------------------------------------------- */
  const LOGGED = new Set(PROPERTIES.filter((p) => p[2] === 'log').map((p) => p[0]));
  const isLog = (key) => LOGGED.has(key);
  /** A water with one property set; for a concentration `x` is its log10. */
  const withProperty = (water, key, x) => ({ ...water, [key]: isLog(key) ? 10 ** x : x });
  const propertyOf = (water, key) => (isLog(key) ? Math.log10(water[key]) : water[key]);

  /** The least and the most a property may be given: an ionic strength is never below 0, a pH stays a pH. */
  const BOUNDS = { pH: [0, 14], I: [0, 30], Eh: [-1500, 1500], HCO3: [-20, 1], SO4: [-20, 1], Cl: [-20, 1], Ca: [-20, 1], Na: [-20, 1], Si: [-20, 1], Fe: [-20, 1] };
  /** The range a sweep starts with, around the water. */
  function usualRange(key, water) {
    const x = propertyOf(water, key);
    const round = (v) => Math.round(v * 100) / 100;
    if (key === 'I') return [0, Math.max(0.5, round(1.5 * (x > 0 ? x : 0)))];
    if (key === 'Eh') return [Math.min(-500, round(x) - 100), Math.max(300, round(x) + 100)];
    if (key === 'pH') return [Math.max(0, round(x - 2.5)), Math.min(14, round(x + 2.5))];
    return Number.isFinite(x) && x > -15 ? [round(x - 2.5), Math.min(1, round(x + 2.5))] : [-6, -1];
  }

  /**
   * log10 S and the controlling solid of one element over two properties:
   * {x, y, logS[j][i], control[j][i]}, j along y. Points that cannot be
   * calculated are NaN and -1.
   */
  function grid(plan, water, e, kx, ky, rx, ry, nx = 61, ny = 61) {
    const line = ([a, b], n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
    const x = line(rx, nx), y = line(ry, ny);
    const logS = [], control = [];
    for (const v of y) {
      const row = [], solid = [];
      const w = withProperty(water, ky, v);
      for (const u of x) {
        let r = null;
        try { r = SFModel.evaluateWater(plan, withProperty(w, kx, u), plan.nominal, false, e).elements[e]; } catch (err) { /* no such water */ }
        const ok = r && r.S > 0 && Number.isFinite(r.S);
        row.push(ok ? Math.log10(r.S) : NaN);
        solid.push(ok ? r.control : -1);
      }
      logS.push(row);
      control.push(solid);
    }
    return { x, y, logS, control };
  }

  /**
   * The aqueous species of an element against one property, at the solid that
   * controls at each point: {x, species: [{id, n, conc[], share[]}], control}.
   */
  function speciesSweep(plan, water, e, key, from, to, points = 121) {
    const E = plan.elements[e];
    const species = [{ id: E.master, n: 1 }, ...E.species.map((s) => ({ id: s.id, n: s.n }))].map((s) => ({ ...s, conc: [], share: [] }));
    const x = [], control = [];
    for (let i = 0; i < points; i++) {
      const v = from + (to - from) * i / (points - 1);
      let r = null;
      try { r = SFModel.evaluateWater(plan, withProperty(water, key, v), plan.nominal, true, e).elements[e]; } catch (err) { /* no such water */ }
      if (!r || !r.speciation) continue;
      x.push(v);
      control.push(r.control);
      r.speciation.forEach((s, k) => { species[k].conc.push(s.conc); species[k].share.push(s.frac); });
    }
    return { x, species, control };
  }

  /** The linearised 2σ of log S of one element along a sweep, for the points given. */
  function sigmaAlong(plan, water, e, key, xs) {
    return xs.map((v) => {
      try { return 2 * SFModel.analyse(plan, withProperty(water, key, v), 1e-4, e).elements[e].sigma; } catch (err) { return NaN; }
    });
  }

  /* ---------------------------------------------------------------------
     Runs beside each other
     --------------------------------------------------------------------- */
  const OPTION_NAMES = [
    ['version', 'Redox and iron', (v) => (v === 'A' ? 'Version A: Eh and [Fe]tot from the table' : 'Version B: magnetite/goethite')],
    ['reactionTerms', 'Every term from the reactions'], ['polyStoichiometry', 'Polynuclear complexes by metal atoms'],
    ['singleRaOH', 'Ra(OH)+ sampled once'], ['ehFactor', 'RT ln10/F in the Eh, V', String], ['analogueDraws', 'Cm drawn with the Am numbers'],
  ];
  const DRAWS = { randrep: 'at random, with replacement', randnorep: 'at random, without replacement', inorder: 'in table order', fixed: 'one water only' };
  const yesNo = (v) => (v ? 'yes' : 'no');

  /** How a run was made: [[what, value]], the same rows in the same order for every run. */
  function settings(run) {
    const { cfg, options } = run;
    const fixed = cfg.draw === 'fixed';
    const w = fixed ? run.waters[Math.min(run.waters.length - 1, cfg.fixedWater)] : null;
    return [
      ['Groundwater', run.table || ''], ['Waters', String(run.waters.length)],
      ['Mg added to Ca', yesNo(run.addMg !== false)],
      ...OPTION_NAMES.map(([k, name, say]) => [name, (say || yesNo)(options[k])]),
      ['Realisations', String(cfg.n)], ['Seed', String(cfg.seed)], ['Latin hypercube', yesNo(cfg.lhs)],
      ['Groundwater draw', DRAWS[cfg.draw] || cfg.draw], ['The one water', fixed ? (w && w.id ? w.id : `row ${cfg.fixedWater + 1}`) : ''],
      ['Constants sampled', yesNo(cfg.varyTD)],
      ['Thermodynamic data', run.edits && run.edits.length ? `SR-Site with ${run.edits.length} ${run.edits.length === 1 ? 'change' : 'changes'}` : 'SR-Site'],
    ];
  }

  /** What a change to the data (SFCase.changes) is a change of: "U Coffinite", "major ions HCO3-", or an element, "Sr". */
  const changeName = (c) => (c.kind === 'element' ? c.el : `${c.el === 'major' ? 'major ions' : c.el} ${c.id}`);

  /** What differs between two runs' settings: [[what, in the first, in the second]]. */
  function differences(a, b) {
    const x = a.settings || settings(a), y = b.settings || settings(b);
    const out = x.map(([k, v], i) => [k, v, y[i] ? y[i][1] : '']).filter(([, v, w]) => v !== w);
    const said = (run) => new Map((run.edits || []).map((c) => [changeName(c), c.text]));
    const ea = said(a), eb = said(b);
    for (const k of new Set([...ea.keys(), ...eb.keys()])) if (ea.get(k) !== eb.get(k)) out.push([k, ea.get(k) || 'as SR-Site', eb.get(k) || 'as SR-Site']);
    return out;
  }

  /** A run made small: what the comparisons draw and count, without its realisations. Past 20,001 values a sample is kept as its quantiles. */
  function keep(run, name) {
    return {
      name, made: run.made, n: run.res.n, table: run.table, settings: settings(run), edits: run.edits || [],
      elements: Object.fromEntries(run.plan.elements.map((E, e) => {
        const s = sorted(run.res, e);
        const u = run.summary[e];
        return [E.el, { values: s.length > 20001 ? quantiles(s, 20001) : Float64Array.from(s), n: s.length, stats: u.stats, q: u.q, counts: u.counts, solids: E.solids.map((x) => x.id) }];
      })),
    };
  }

  /** log10 of a reference's values in order, in mol/kg; `scale` turns its unit into mol/kg. */
  const referenceLogs = (values, scale = 1) => (scale === 1 ? sortedLogs(values) : sortedLogs(Float64Array.from(values, (x) => x * scale)));

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  const solidOf = (plan, e, k) => (k < 255 ? plan.elements[e].solids[k].id : '');

  function percentileRows(run) {
    const head = ['Element', 'min', 'P1', 'P5', 'P25', 'P50', 'P75', 'P95', 'P99', 'max', 'mean', 'sd', 'n', 'P5 from', 'P5 to', 'P50 from', 'P50 to', 'P95 from', 'P95 to', '(log10 mol/kg; from, to: 95 % confidence)'];
    return [head, ...run.summary.map(({ el, stats: d }) => [el, d.min, d.p1, d.p5, d.p25, d.p50, d.p75, d.p95, d.p99, d.max, d.mean, d.sd, d.n,
      ...['p5', 'p50', 'p95'].flatMap((k) => d.limits[k])])];
  }

  function solidRows(run) {
    const rows = [['Element', 'Solid', 'Realisations it controls', 'Share']];
    run.plan.elements.forEach((E, e) => {
      const { counts } = run.summary[e];
      const all = counts.reduce((a, b) => a + b, 0) || 1;
      E.solids.forEach((s, k) => rows.push([E.el, s.id, counts[k], counts[k] / all]));
    });
    return rows;
  }

  const realisationHead = (run) => ['realisation', 'water_row', 'water_id', ...run.plan.elements.map((E) => `${E.el} (mol/kg)`), ...run.plan.elements.map((E) => `${E.el} solid`)];
  function realisationRow(run, i) {
    const { res, plan, waters } = run;
    const w = res.waterIndex[i];
    const row = [i + 1, w + 1, waters[w].id || ''];
    for (let e = 0; e < plan.elements.length; e++) row.push(res.S[e][i]);
    for (let e = 0; e < plan.elements.length; e++) row.push(solidOf(plan, e, res.control[e][i]));
    return row;
  }
  /** The first `most` realisations as rows. */
  function realisationRows(run, most = Infinity) {
    const rows = [realisationHead(run)];
    for (let i = 0; i < Math.min(run.res.n, most); i++) rows.push(realisationRow(run, i));
    return rows;
  }

  /**
   * A table as text in pieces of 2000 rows, so that a million realisations
   * need not be one string. `row(i)` gives the cells of row i.
   */
  function* pieces(head, n, row, write) {
    let part = [write(head)];
    for (let i = 0; i < n; i++) {
      part.push(write(row(i)));
      if (part.length >= 2000) { yield `${part.join('\n')}\n`; part = []; }
    }
    if (part.length) yield part.join('\n');
  }
  const csvParts = (run, write) => pieces(realisationHead(run), run.res.n, (i) => realisationRow(run, i), write);
  /** The sampled constants of every realisation that has them kept. */
  function inputParts(run, write) {
    const { inputs, waterIndex } = run.res;
    return pieces(['realisation', 'water_row', ...inputs.index.map((p) => run.plan.params[p].key)], inputs.n, (i) => [i + 1, waterIndex[i] + 1, ...inputs.values.map((c) => c[i])], write);
  }

  /** The results as JSON in pieces: what this page reads back as a reference. */
  function* jsonParts(run, head) {
    const { res, plan } = run;
    const list = function* list(values, say) {
      for (let i = 0; i < values.length; i += 5000) yield (i ? ',' : '') + Array.from(values.subarray(i, i + 5000), say).join(',');
    };
    yield `${JSON.stringify({ ...head, units: 'mol/kg', n: res.n }).slice(0, -1)},"waterRow":[`;
    yield* list(res.waterIndex, (i) => i + 1);
    yield '],"S":{';
    for (let e = 0; e < plan.elements.length; e++) {
      yield `${e ? ',' : ''}${JSON.stringify(plan.elements[e].el)}:[`;
      yield* list(res.S[e], (x) => (Number.isFinite(x) ? String(x) : 'null'));
      yield ']';
    }
    yield '},"controllingSolid":{';
    for (let e = 0; e < plan.elements.length; e++) {
      yield `${e ? ',' : ''}${JSON.stringify(plan.elements[e].el)}:[`;
      yield* list(res.control[e], (k) => (k < 255 ? JSON.stringify(plan.elements[e].solids[k].id) : 'null'));
      yield ']';
    }
    yield '}}';
  }

  return Object.freeze({
    sortedLogs, sorted, percentile, shareAbove, shareOver, limitRanks, limitsOf, describe, quantiles, summarise, summaryOf,
    edges, widthFor, histogram, cdf, ranks, PROPERTIES, propertiesFor, inputsOf, rowsFor, sensitivity, overview,
    isLog, withProperty, propertyOf, BOUNDS, usualRange, grid, speciesSweep, sigmaAlong,
    settings, changeName, differences, keep, referenceLogs, DRAWS,
    percentileRows, solidRows, realisationHead, realisationRow, realisationRows, csvParts, inputParts, jsonParts,
  });
}));
