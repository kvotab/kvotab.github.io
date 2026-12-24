/* ==========================================================================
   FARF31.HTML: MANY RUNS, THE RULES

   The Variations tab runs the case again and again with other inputs:

     range     one input over a range
     each      every input up and down by a factor, one at a time
     random    inputs drawn from distributions, all at once
     table     one run per row of a table, a stream tube each

     inputs      what can be varied in a case, and what it is now
     plan, jobs  a study as the page keeps it, and the runs it asks for
     lattice     the times every run is given at, so that runs can be put
                 together
     figure      what is read off a run: its peak, when, the release at a
                 time, the amount
     bands, standing, percentile, summary, correlation, weighted
                 what is said of all of them together
     rows        a study as a table

   The runs themselves are Farf31Model.runLean's, made by the page.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: Farf31Vary.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./farf31-text.js') : root.Farf31Text, node ? require('./farf31-case.js') : root.Farf31Case, node ? require('./farf31-model.js') : root.Farf31Model);
  if (node) module.exports = api;
  root.Farf31Vary = api;
}(typeof self !== 'undefined' ? self : this, function (T, C, M) {
  'use strict';

  const MAX_RUNS = 10000;
  const fmt = T.fmt;

  /* ----------------------------------------------------------------------
     What can be varied
     ---------------------------------------------------------------------- */

  const scaled = (s, f) => s.map(([t, v]) => [t, v * f]);

  /**
   * The inputs of a case that a study can vary: { key, short, label, unit,
   * kind, base, set }. `kind` is what farf31-text.js reads its values as;
   * `base` what the case has; one that is a factor on several inputs has
   * base 1. `short` is its name on an axis, `label` in a list.
   */
  function inputs(k) {
    const p = k.params, out = [];
    const add = (key, label, unit, kind, base, set, short) => out.push({ key, short: short || label.split(',')[0], label, unit, kind, base, set });
    add('tw', 'tw, the travel time', 'a', 'time', p.tw, (q, x) => { q.params.tw = x; });
    add('Pe', 'Pe, the Peclet number', '', 'number', p.Pe, (q, x) => { q.params.Pe = x; });
    add('F', 'F, the F-factor', 'a/m', 'F', C.fFactor(k), (q, x) => { q.params.awMode = 'F'; q.params.F = x; });
    add('aw', 'aw, the flow-wetted surface', '1/m', 'aw', C.effectiveAw(k), (q, x) => { q.params.awMode = 'aw'; q.params.aw = x; });
    add('length', 'the tube’s length (tw, Pe and F by one factor)', '×', 'number', 1, (q, x) => { q.params.tw *= x; q.params.Pe *= x; q.params.F *= x; }, 'the length');
    add('eps', 'ε, the porosity', '', 'fraction', p.eps, (q, x) => { q.params.eps = x; });
    if (k.diffusivity === 'SINGLE') add('de', 'De, the diffusivity', 'm²/a', 'De', p.de, (q, x) => { q.params.de = x; });
    add('x0', 'x0, the penetration depth', 'm', 'length', p.x0, (q, x) => { q.params.x0 = x; });
    add('rho', 'ρ, the rock density', 'kg/m³', 'rho', p.rho, (q, x) => { q.params.rho = x; });
    const elements = new Map();
    for (const n of k.nuclides) { const key = C.keyOf(n.name); if (!elements.has(key)) elements.set(key, []); elements.get(key).push(n); }
    const each = (field, key, x) => (q) => { for (const n of q.nuclides) if (C.keyOf(n.name) === key) n[field] = x; };
    for (const [key, list] of elements) add(`kd:${key}`, `Kd of ${list.map((n) => n.name).join(', ')}`, 'm³/kg', 'Kd', list[0].kd, (q, x) => each('kd', key, x)(q), `Kd ${list.map((n) => n.name).join(', ')}`);
    if (elements.size > 1) add('kd*', 'every Kd by one factor', '×', 'number', 1, (q, x) => { for (const n of q.nuclides) n.kd *= x; }, 'every Kd');
    for (const [key, list] of elements) add(`ka:${key}`, `Ka of ${list.map((n) => n.name).join(', ')}`, 'm', 'Ka', list[0].ka || 0, (q, x) => each('ka', key, x)(q), `Ka ${list.map((n) => n.name).join(', ')}`);
    if (k.diffusivity !== 'SINGLE') for (const [key, list] of elements) add(`de:${key}`, `De of ${list.map((n) => n.name).join(', ')}`, 'm²/a', 'De', list[0].de, (q, x) => each('de', key, x)(q), `De ${list.map((n) => n.name).join(', ')}`);
    const src = k.nuclides.filter((n) => n.source);
    if (src.length > 1) add('release*', 'every release by one factor', '×', 'number', 1, (q, x) => { for (const n of src) q.series[n.name] = scaled(q.series[n.name] || [], x); }, 'every release');
    for (const n of src) add(`release:${n.name}`, `the release of ${n.name}, by a factor`, '×', 'number', 1, (q, x) => { q.series[n.name] = scaled(q.series[n.name] || [], x); }, `release ${n.name}`);
    return out;
  }

  const isFactor = (inp) => inp.unit === '×';

  /** The case with some of its inputs set: {key: value}. The case itself is
      left as it is. */
  function withValues(k, values, list = inputs(k)) {
    const q = { ...k, params: { ...k.params }, nuclides: k.nuclides.map((n) => ({ ...n })), series: { ...k.series } };
    // the factors last: on what is given as well
    for (const factor of [false, true]) for (const inp of list) if (values[inp.key] !== undefined && isFactor(inp) === factor) inp.set(q, values[inp.key]);
    return q;
  }

  /** Why a value cannot be this input's, or ''. */
  function valueError(key, x) {
    if (!Number.isFinite(x)) return 'it is not a number';
    if (key === 'tw' || key === 'Pe' || key === 'x0' || key === 'length') return x > 0 ? '' : 'it must be above 0';
    if (key === 'eps' && x > 1) return 'a porosity is 1 at most';
    return x >= 0 ? '' : 'it must not be below 0';
  }

  /* ----------------------------------------------------------------------
     Distributions, and draws from them
     ---------------------------------------------------------------------- */

  /** The inverse of the normal distribution function: Acklam's rational
      approximation and one step of Halley's method on it. */
  function normalQuantile(p) {
    if (!(p > 0)) return -Infinity;
    if (!(p < 1)) return Infinity;
    const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
    const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
    const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
    const tail = (q) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    let x;
    if (p < 0.02425) x = tail(Math.sqrt(-2 * Math.log(p)));
    else if (p > 1 - 0.02425) x = -tail(Math.sqrt(-2 * Math.log(1 - p)));
    else { const q = p - 0.5, r = q * q; x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    const e = normalCdf(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
    return x - u / (1 + x * u / 2);
  }

  /** The normal distribution function, by a series near the middle and a
      continued fraction in the tails (relative error about 1e-14). */
  function normalCdf(x) {
    const z = Math.abs(x), f = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
    if (z < 3) {
      let term = z, sum = z;
      for (let n = 1; n < 120 && term > 1e-17 * sum; n++) { term *= z * z / (2 * n + 1); sum += term; }
      return x < 0 ? 0.5 - f * sum : 0.5 + f * sum;
    }
    let c = 0;
    for (let n = 60; n > 0; n--) c = n / (z + c);
    const q = f / (z + c);
    return x < 0 ? q : 1 - q;
  }

  const triangle = (u, a, c, b) => { const s = (c - a) / (b - a); return u < s ? a + Math.sqrt(u * (b - a) * (c - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - c)); };
  const inOrder = (names) => (...v) => (v.every((x, q) => !q || x >= v[q - 1]) && v[v.length - 1] > v[0] ? '' : `${names} must be in rising order`);
  const above0 = (f) => (...v) => (v[0] > 0 ? f(...v) : 'must be above 0 for a distribution of the logarithm');

  /* name, what its numbers are, the value at a share u, why the numbers will
     not do, and numbers to start from around the case's value */
  const FAMILIES = Object.freeze({
    loguniform: { label: 'log-uniform', of: ['from', 'to'], at: (u, a, b) => a * (b / a) ** u, error: above0(inOrder('from and to')), start: (x) => [x / 3, x * 3] },
    uniform: { label: 'uniform', of: ['from', 'to'], at: (u, a, b) => a + (b - a) * u, error: inOrder('from and to'), start: (x) => [x / 2, x * 1.5] },
    logtriangular: { label: 'log-triangular', of: ['from', 'most likely', 'to'], at: (u, a, c, b) => 10 ** triangle(u, Math.log10(a), Math.log10(c), Math.log10(b)), error: above0(inOrder('the three')), start: (x) => [x / 3, x, x * 3] },
    triangular: { label: 'triangular', of: ['from', 'most likely', 'to'], at: (u, a, c, b) => triangle(u, a, c, b), error: inOrder('the three'), start: (x) => [x / 2, x, x * 1.5] },
    lognormal: { label: 'log-normal', of: ['median', 'σ of log₁₀'], at: (u, m, s) => m * 10 ** (s * normalQuantile(u)), error: (m, s) => (m > 0 ? s > 0 ? '' : 'σ must be above 0' : 'the median must be above 0'), start: (x) => [x, 0.3] },
    normal: { label: 'normal', of: ['mean', 'σ'], at: (u, m, s) => { const lo = normalCdf(-m / s); return m + s * normalQuantile(lo + (1 - lo) * u); }, error: (m, s) => (s > 0 ? m > 0 ? '' : 'the mean must be above 0' : 'σ must be above 0'), start: (x) => [x, x / 5] },
  });

  /** Even draws in (0, 1), the same for the same seed and name: a study with
      one more input draws the others as before. */
  function stream(seed, name) {
    let s = 2166136261;
    for (const c of `${seed}|${name}`) s = Math.imul(s ^ c.codePointAt(0), 16777619);   // where to begin: FNV-1a
    const next = () => {   // mulberry32
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return () => { let u; do { u = (Math.floor(next() * 67108864) + next()) / 67108864; } while (!(u > 0 && u < 1)); return u; };
  }

  /** n draws in (0, 1); `lhs` puts one in each n-th of the range, in a
      random order. */
  function draws(n, seed, name, lhs) {
    const next = stream(seed, name), u = Array.from({ length: n }, next);
    if (!lhs) return u;
    const order = Array.from({ length: n }, (_, q) => q);
    for (let q = n - 1; q > 0; q--) { const j = Math.floor(next() * (q + 1)); [order[q], order[j]] = [order[j], order[q]]; }
    return u.map((v, q) => (order[q] + v) / n);
  }

  /* ----------------------------------------------------------------------
     A study
     ---------------------------------------------------------------------- */

  /** A study as the page starts with, and one read from anywhere put right. */
  function plan(o) {
    const s = o && typeof o === 'object' ? o : {}, r = s.range || {}, e = s.each || {}, d = s.random || {}, t = s.table || {};
    const text = (v, def) => (typeof v === 'string' ? v.slice(0, 200) : def);
    const int = (v, def, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, x)) : def; };
    return {
      kind: ['range', 'each', 'random', 'table'].includes(s.kind) ? s.kind : 'range',
      range: { input: text(r.input, 'F'), values: text(r.values, '') },
      each: { by: Number(e.by) > 1 ? Number(e.by) : 2, off: Array.isArray(e.off) ? e.off.filter((q) => typeof q === 'string') : [] },
      random: {
        n: int(d.n, 200, 2, MAX_RUNS), seed: int(d.seed, 1, 0, 4294967295), lhs: d.lhs !== false,
        rows: (Array.isArray(d.rows) ? d.rows : []).filter((q) => q && typeof q.input === 'string' && FAMILIES[q.family]).map((q) => ({ input: q.input, family: q.family, p: FAMILIES[q.family].of.map((_, i) => (Number.isFinite(Number((q.p || [])[i])) && (q.p || [])[i] !== null ? Number(q.p[i]) : NaN)) })),
      },
      table: { text: typeof t.text === 'string' ? t.text : '', use: Array.isArray(t.use) ? t.use.map((q) => (typeof q === 'string' ? q : '')) : null },
    };
  }

  /** The values of a range as typed: "0.1 1 10", "1e4..1e6/3", "10..100:10". */
  function rangeValues(text) {
    const { times, error } = T.times(text, 500);
    return { values: times, error: error.replace('is not a time', 'is not a number').replace('a time to a later one', 'a value to a larger one').replace(/\btimes\b/g, 'values') };
  }

  /** A range around what the case has, to start from. */
  function startRange(inp) {
    const x = inp.base;
    if (!(x > 0) || !Number.isFinite(x)) return inp.key === 'x0' ? '0.01..10/3' : inp.kind === 'Kd' ? '1e-4..1/2' : inp.key === 'Pe' ? '2..50/4' : inp.kind === 'Ka' ? '1e-4..1e-2/3' : '';
    const [a, b] = inp.key === 'eps' ? [x / 5, Math.min(1, x * 5)] : [x / 10, x * 10];
    return `${T.numberText(Number(a.toPrecision(3)))}..${T.numberText(Number(b.toPrecision(3)))}/4`;
  }

  /* what a heading of a table of stream tubes may call an input */
  const CALLED = [
    ['name', /^(name|tube|id|nr|no|path|hole|canister|position|label|namn)$/i], ['weight', /^(w|weight|prob|probability|share|vikt)$/i],
    ['tw', /^(tw|t_w|traveltime|travel time|tr|time|tau|t)$/i], ['Pe', /^(pe|peclet)$/i], ['F', /^(f|f-factor|ffactor|fr|wl\/q|beta)$/i], ['aw', /^(aw|a_w|aspec|surface)$/i],
    ['length', /^(length factor)$/i], ['eps', /^(eps|ε|porosity|epsilon)$/i], ['x0', /^(x0|x_0|pendep|depth)$/i], ['rho', /^(rho|ρ|rhop|density)$/i], ['de', /^(de|d_e|diffusivity)$/i],
    ['release*', /^(release|scale|factor|q)$/i],
  ];

  /**
   * What a column of a table of tubes is: { key, log } with key an input's,
   * 'name', 'weight' or '' for none of them. log: the column has log10 of it.
   */
  function columnIs(headingText, list) {
    const m = String(headingText).trim().match(/^(?:log10|10log|log|lg)(?:[\s_(]+|(?=[A-Z]))(.+)$/i), log = !!m;
    const h = T.heading(m ? m[1].replace(/^([^(]*)\)/, '$1') : headingText), name = h.name.trim();
    const keys = new Set(list.map((i) => i.key));
    const el = name.match(/^(?:kdr?|kd)[\s_:]+(.+)$/i) || null, ka = name.match(/^ka[\s_:]+(.+)$/i), de = name.match(/^de[\s_:]+(.+)$/i);
    const ofElement = (pre, w) => { const key = `${pre}:${C.keyOf(w[1])}`; return keys.has(key) ? key : ''; };
    if (el) return { key: ofElement('kd', el), log, unit: h.unit };
    if (ka) return { key: ofElement('ka', ka), log, unit: h.unit };
    if (de) return { key: ofElement('de', de), log, unit: h.unit };
    const row = CALLED.find(([key, re]) => re.test(name) && (key === 'name' || key === 'weight' || keys.has(key) || key === 'release*'));
    let key = row ? row[0] : '';
    if (key === 'release*' && !keys.has(key)) { const one = list.find((i) => i.key.startsWith('release:')); key = one ? one.key : ''; }
    return { key, log, unit: h.unit };
  }

  /**
   * The runs of a study: { jobs: [{ label, values, weight, input }], base,
   * notes, error }. `base` is the case itself, run beside them.
   */
  function jobs(k, s) {
    const list = inputs(k), notes = [], out = [], first = C.modelInput(k);
    const fail = (error) => ({ jobs: [], base: null, notes, error });
    if (first.error) return fail(first.error);
    const add = (label, values, weight = 1) => {
      for (const [key, x] of Object.entries(values)) { const why = valueError(key, x); if (why) return `${(list.find((i) => i.key === key) || {}).short || key} = ${fmt(x)}: ${why}`; }
      const m = C.modelInput(withValues(k, values, list));
      if (m.error) return `${label}: ${m.error.replace(/\.$/, '')}`;
      out.push({ label, values, weight, input: m.input });
      return '';
    };
    let error = '';
    if (s.kind === 'range') {
      const inp = list.find((i) => i.key === s.range.input) || list[0], { values, error: why } = rangeValues(s.range.values || startRange(inp));
      if (why) return fail(`The values of ${inp.label}: ${why}.`);
      for (const x of values) { error = add(`${fmt(x)}${inp.unit ? ` ${inp.unit}` : ''}`, { [inp.key]: x }); if (error) return fail(`${error}.`); }
    } else if (s.kind === 'each') {
      const by = s.each.by, off = new Set(s.each.off);
      for (const inp of eachInputs(list).filter(canScale)) {
        if (off.has(inp.key)) continue;
        const hi = inp.key === 'eps' ? Math.min(1, inp.base * by) : inp.base * by;
        for (const [side, x] of [['÷', inp.base / by], ['×', hi]]) { error = add(`${inp.label} ${side} ${fmt(by)}`, { [inp.key]: x }); if (error) return fail(`${error}.`); }
      }
      if (!out.length) return fail('No input is ticked.');
    } else if (s.kind === 'random') {
      const { rows, n, seed, lhs } = s.random;
      if (!rows.length) return fail('Give at least one input a distribution.');
      const twice = rows.find((r, i) => rows.findIndex((q) => q.input === r.input) !== i);
      if (twice) return fail(`${(list.find((i) => i.key === twice.input) || {}).label || twice.input} is drawn twice.`);
      const cols = [];
      for (const r of rows) {
        const inp = list.find((i) => i.key === r.input), f = FAMILIES[r.family];
        if (!inp) { notes.push(`${r.input} is not an input of this case; left out.`); continue; }
        if (r.p.some((x) => !Number.isFinite(x))) return fail(`${inp.label}: ${f.of[r.p.findIndex((x) => !Number.isFinite(x))]} is not a number.`);
        const why = f.error(...r.p);
        if (why) return fail(`${inp.label}: ${why}.`);
        cols.push({ inp, u: draws(n, seed, r.input, lhs), f, p: r.p });
      }
      if (!cols.length) return fail('None of the inputs with a distribution is in this case.');
      if (cols.some((c) => c.inp.key === 'F') && cols.some((c) => c.inp.key === 'aw')) return fail('F and aw are both drawn, but F = tw·aw: draw one of them.');
      for (let q = 0; q < n; q++) {
        const values = {};
        for (const c of cols) { let x = c.f.at(c.u[q], ...c.p); if (c.inp.key === 'eps') x = Math.min(1, x); values[c.inp.key] = x; }
        error = add(`run ${q + 1}`, values);
        if (error) return fail(`${error}.`);
      }
    } else {
      if (!s.table.text.trim()) return fail('Paste or open a table with one row per stream tube: a heading such as “tw (a), F (a/m)” and the numbers under it.');
      const tab = readTubes(s.table.text, k, s.table.use, list);
      if (tab.error) return fail(tab.error);
      const used = tab.columns.filter((c) => c.key && c.key !== 'name' && c.key !== 'weight');
      if (!used.length) return fail('No column of the table is an input: choose what each is in the row above the numbers.');
      const dup = used.find((c, i) => used.findIndex((q) => q.key === c.key) !== i);
      if (dup) return fail(`Two columns are ${(list.find((i) => i.key === dup.key) || {}).label}.`);
      if (used.some((c) => c.key === 'F') && used.some((c) => c.key === 'aw')) return fail('F and aw are both in the table, but F = tw·aw: use one of them.');
      if (tab.rows.length > MAX_RUNS) notes.push(`The table has ${tab.rows.length.toLocaleString('en')} rows; the first ${MAX_RUNS.toLocaleString('en')} are run.`);
      const name = tab.columns.find((c) => c.key === 'name'), weight = tab.columns.find((c) => c.key === 'weight');
      let below = 0;
      for (const r of tab.rows.slice(0, MAX_RUNS)) {
        const values = {};
        for (const c of used) values[c.key] = c.value(r.x[c.col]);
        const w = weight ? weight.value(r.x[weight.col]) : 1;
        if (!(w >= 0)) return fail(`Line ${r.line}: the weight is not a number of 0 or more.`);
        const label = name ? String(r.cells[name.col]) : `row ${out.length + 1}`;
        // a tube that is not there in a realisation has a travel time below 0
        if (values.tw < 0) { below++; out.push({ label, values, weight: w, input: { ...first.input, params: { ...first.input.params, tw: values.tw } } }); continue; }
        error = add(label, values, w);
        if (error) return fail(`Line ${r.line} of the table, ${error}.`);
      }
      if (below) notes.push(`${below === 1 ? 'One tube has' : `${below} tubes have`} a travel time below 0: nothing comes out of ${below === 1 ? 'it' : 'them'}.`);
      if (!out.length) return fail('There is no tube to run.');
    }
    return { jobs: out, base: { label: 'the case', values: {}, weight: 1, input: first.input }, notes, error: '' };
  }

  /** The inputs “each, up and down” offers: every input but the factors that
      stand for several of the others, and not both F and aw. */
  const eachInputs = (list) => list.filter((i) => i.key !== 'length' && i.key !== 'kd*' && i.key !== 'aw' && !i.key.startsWith('release'));
  /** Whether a factor changes an input: not one that is 0 or infinite. */
  const canScale = (inp) => inp.base > 0 && Number.isFinite(inp.base);

  const listed = (a, n = 6) => (a.length > n ? `${a.slice(0, n).join(', ')} and ${a.length - n} more` : a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '');

  /** A table of stream tubes: { columns: [{ col, head, key, log, value }],
      rows, error }; `use` what the page has chosen for each column. */
  function readTubes(text, k, use, list = inputs(k)) {
    let g;
    try { g = T.grid(text); } catch (e) { return { columns: [], rows: [], error: `The table, ${e.message}.` }; }
    const seen = new Set(), columns = [];
    for (let col = 0; col < g.columns; col++) {
      const head = g.head ? g.head[col] : '';
      const guess = head ? columnIs(head, list) : { key: '', log: false, unit: '' };
      let key = use && use[col] !== undefined && use[col] !== null && use.length === g.columns ? use[col] : guess.key;
      if (!(use && use.length === g.columns) && key && seen.has(key)) key = '';
      if (key) seen.add(key);
      const inp = list.find((i) => i.key === key);
      let f = 1, error = '';
      if (inp && guess.unit) { f = T.unitFactor(guess.unit, inp.kind); if (Number.isNaN(f)) { error = `“${guess.unit}” is not a unit of ${inp.label}`; f = 1; } }
      const log = guess.log;
      columns.push({ col, head, key, log, unit: guess.unit, error, value: (x) => (log ? 10 ** x : x) * f });
    }
    const wrong = columns.find((c) => c.error);
    if (wrong) return { columns, rows: g.rows, error: `The column “${wrong.head}”: ${wrong.error}.` };
    for (const c of columns) {
      if (!c.key || c.key === 'name') continue;
      const bad = g.rows.find((r) => Number.isNaN(r.x[c.col]));
      if (bad) return { columns, rows: g.rows, error: `Line ${bad.line}: “${T.clip(bad.cells[c.col])}” in the column ${c.head || c.col + 1} is not a number.` };
    }
    return { columns, rows: g.rows, error: '' };
  }

  /* ----------------------------------------------------------------------
     Runs together
     ---------------------------------------------------------------------- */

  const PER_DECADE = 25;
  /** The times every run of a study is given at: 25 to the decade, over as
      much as a case can take. A run is 0 outside its own times. */
  function lattice(k) {
    const last = Math.max(1, ...k.nuclides.filter((n) => n.source && k.series[n.name]).map((n) => k.series[n.name][k.series[n.name].length - 1][0]));
    const lo = Math.floor(Math.log10(Math.min(1, k.params.tw > 0 ? k.params.tw / 1e3 : 1))) - 1, hi = Math.min(12, Math.ceil(Math.log10(last)) + 6);
    const out = [];
    for (let q = lo * PER_DECADE; q <= hi * PER_DECADE; q++) out.push(10 ** (q / PER_DECADE));
    return out;
  }

  /** What 1 mol/a of nuclide i is in a unit (0 where there is no factor). */
  function per(nuclides, i, unit) {
    if (unit === 'mol') return 1;
    const bq = M.bqPerMol(nuclides[i].thalf);
    return unit === 'bq' ? bq : bq * (nuclides[i].factor || 0);
  }

  /** The release of a run on the lattice: of nuclide `of`, or 'sum'. */
  function curve(run, nuclides, of, unit) {
    if (of !== 'sum') { const f = per(nuclides, of, unit), a = run.at[of]; return Float64Array.from(a, (v) => v * f); }
    const out = new Float64Array(run.at[0].length);
    for (let i = 0; i < run.at.length; i++) { const f = per(nuclides, i, unit); if (f) for (let q = 0; q < out.length; q++) out[q] += run.at[i][q] * f; }
    return out;
  }

  /**
   * What is read off a run: `look.what` 'peak', 'when' (the time of the
   * peak), 'at' (the release at look.t) or 'released' (the amount), of the
   * nuclide look.of or the 'sum' of all, in look.unit. NaN for a release at
   * another time than the one the runs were made with (jobs' `t`).
   */
  function figure(run, nuclides, look) {
    const { what, of, unit } = look;
    if (!run || run.error) return NaN;
    const then = (i) => (run.then && run.then.t === look.t ? run.then.rate[i] : NaN);
    if (of === 'sum') {
      if (what === 'peak' || what === 'when') { const s = run.sum[unit === 'sv' ? 'sv' : 'bq']; return !s ? NaN : what === 'peak' ? s.rate : s.t; }
      if (what === 'released') return run.released.reduce((s, v, i) => s + v * per(nuclides, i, unit), 0);
      return nuclides.reduce((s, n, i) => { const f = per(nuclides, i, unit); return f ? s + then(i) * f : s; }, 0);
    }
    if (what === 'when') return run.peaks[of].t;
    const f = per(nuclides, of, unit);
    if (what === 'peak') return run.peaks[of].rate * f;
    if (what === 'released') return run.released[of] * f;
    return then(of) * f;
  }

  const uneven = (weights) => !!weights && weights.some((w) => w !== weights[0]);

  /**
   * Values in rising order, and where each stands among them: from 0, the
   * lowest, to 1, the highest, as far from each other as a spreadsheet's
   * PERCENTILE has them; with weights, further the more they weigh. A value
   * that weighs nothing is left out.
   * @returns {{y: Float64Array, at: Float64Array}}
   */
  function standing(values, weights) {
    const by = uneven(weights), y = Float64Array.from(by ? values.filter((v, i) => weights[i] > 0) : values).sort(), n = y.length, at = new Float64Array(n);
    if (!by) { for (let k = 1; k < n; k++) at[k] = k / (n - 1); return { y, at }; }
    const w = new Float64Array(n), taken = new Uint32Array(n);
    values.forEach((v, i) => {   // the weights in the order of the values
      if (!(weights[i] > 0)) return;
      let lo = 0, hi = n - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (y[m] < v) lo = m + 1; else hi = m; }
      w[lo + taken[lo]++] = weights[i];
    });
    let sum = 0;
    for (let k = 0; k < n; k++) { at[k] = k * w[k] + (n - 1) * sum; sum += w[k]; }
    for (let k = 0; k < n; k++) at[k] = n > 1 ? at[k] / ((n - 1) * sum) : 0;
    return { y, at };
  }

  /** The value that a share p of a standing lies below, straight between
      its values. */
  function percentile({ y, at }, p) {
    if (!y.length) return NaN;
    let lo = 0, hi = y.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= p) lo = m; else hi = m; }
    return at[hi] > at[lo] ? y[lo] + (p - at[lo]) / (at[hi] - at[lo]) * (y[hi] - y[lo]) : y[hi];
  }

  /** What is said of the figures of many runs: { n, mean, sd, min, max, p },
      by weight where they have weights; null when there are none. */
  function summary(values, weights, ps) {
    const q = Array.from(values.keys()).filter((i) => Number.isFinite(values[i]) && (!weights || weights[i] > 0)), n = q.length;
    if (!n) return null;
    const v = q.map((i) => values[i]), w = q.map((i) => (weights ? weights[i] : 1)), all = w.reduce((s, x) => s + x, 0);
    const mean = v.reduce((s, x, i) => s + w[i] * x, 0) / all, sd = n > 1 ? Math.sqrt(v.reduce((s, x, i) => s + w[i] * (x - mean) ** 2, 0) / all * n / (n - 1)) : 0, s = standing(v, w);
    return { n, mean, sd, min: s.y[0], max: s.y[n - 1], p: ps.map((x) => percentile(s, x)) };
  }

  /** At each time of the lattice, the percentiles of the runs and their mean,
      by weight where they have weights: { mean, p: [Float64Array for each of
      ps] }. */
  function bands(curves, ps, weights) {
    const n = curves.length, m = n ? curves[0].length : 0, mean = new Float64Array(m), p = ps.map(() => new Float64Array(m));
    const w = weights || new Array(n).fill(1), all = w.reduce((s, x) => s + x, 0), col = new Array(n).fill(0);
    for (let q = 0; q < m; q++) {
      let s = 0;
      for (let r = 0; r < n; r++) { col[r] = curves[r][q]; s += w[r] * col[r]; }
      mean[q] = all > 0 ? s / all : 0;
      if (!ps.length) continue;
      const order = standing(col, weights);
      ps.forEach((x, i) => { p[i][q] = percentile(order, x); });
    }
    return { mean, p };
  }

  /** The runs' curves added, each by its weight: what comes out of all tubes. */
  function weighted(curves, weights) {
    const out = new Float64Array(curves.length ? curves[0].length : 0);
    curves.forEach((c, r) => { for (let q = 0; q < out.length; q++) out[q] += weights[r] * c[q]; });
    return out;
  }

  /** Ranks 1…n, equal values sharing the mean of theirs. */
  function ranked(x) {
    const order = Array.from(x, (v, i) => i).sort((a, b) => x[a] - x[b]), r = new Float64Array(x.length);
    for (let a = 0; a < order.length;) { let b = a; while (b + 1 < order.length && x[order[b + 1]] === x[order[a]]) b++; for (let q = a; q <= b; q++) r[order[q]] = (a + b) / 2 + 1; a = b + 1; }
    return r;
  }

  /** Spearman's rank correlation: 1 when one always rises with the other. */
  function correlation(x, y) {
    const a = ranked(x), b = ranked(y), n = a.length, m = (n + 1) / 2;
    let ab = 0, aa = 0, bb = 0;
    for (let q = 0; q < n; q++) { ab += (a[q] - m) * (b[q] - m); aa += (a[q] - m) ** 2; bb += (b[q] - m) ** 2; }
    return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : NaN;
  }

  /**
   * A study as a table, one row per run: what was varied, then per nuclide
   * the peak, its time and the amount, in the unit chosen; in Sv the
   * nuclides without a factor are left out.
   * @param {{jobs, runs, nuclides, inputs}} st
   */
  function rows(st, unit) {
    const keys = [...new Set(st.jobs.flatMap((j) => Object.keys(j.values)))], of = keys.map((key) => st.inputs.find((i) => i.key === key)).filter(Boolean);
    const rate = { mol: 'mol/a', bq: 'Bq/a', sv: 'Sv/a' }[unit], amount = { mol: 'mol', bq: 'Bq', sv: 'Sv' }[unit];
    const shown = [...st.nuclides.keys()].filter((i) => unit !== 'sv' || st.nuclides[i].factor !== null), sums = unit !== 'mol' && shown.length > 1;
    const heavy = st.jobs.some((j) => j.weight !== 1);
    const head = ['run', ...of.map((i) => `${i.label}${i.unit ? ` (${i.unit})` : ''}`), ...(heavy ? ['weight'] : []),
      ...shown.map((i) => st.nuclides[i].name).flatMap((name) => [`peak ${name} (${rate})`, `peak ${name} at (a)`, `released ${name} (${amount})`]), ...(sums ? [`peak of the sum (${rate})`, 'peak of the sum at (a)'] : [])];
    const line = (j, r) => [j.label, ...of.map((i) => (j.values[i.key] === undefined ? i.base : j.values[i.key])), ...(heavy ? [j.weight] : []),
      ...(r && !r.error ? [...shown.flatMap((i) => ['peak', 'when', 'released'].map((what) => figure(r, st.nuclides, { what, of: i, unit }))), ...(sums ? ['peak', 'when'].map((what) => figure(r, st.nuclides, { what, of: 'sum', unit })) : [])] : [r ? r.error : 'not run'])];
    return { head, rows: st.jobs.map((j, q) => line(j, st.runs[q])) };
  }

  return {
    MAX_RUNS, FAMILIES, inputs, eachInputs, canScale, isFactor, withValues, valueError, normalQuantile, normalCdf, draws,
    plan, rangeValues, startRange, columnIs, jobs, readTubes, listed,
    lattice, per, curve, figure, uneven, standing, percentile, summary, bands, weighted, correlation, rows,
  };
}));
