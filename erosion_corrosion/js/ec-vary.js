/* ==========================================================================
   EROSION_CORROSION.HTML: VARIATIONS

   The same case run many times with something changed, to see what the
   answer hangs on:

     range    one input over several values, with a line for each value of
              another if wanted
     each     every uncertain input in turn, a little lower and higher
     usual    the variants such a case is commonly run with: a criterion
              off, a pessimistic assumption on, another model, less copper

   A plan is a list of runs, each a whole case with a label; execute() works
   through them and gives the key outputs of each. The page draws them.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: ECVary.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node
    ? factory(require('./ec-text.js'), require('./ec-model.js'), require('./ec-hydro.js'), require('./ec-hsdata.js'), require('./ec-case.js'))
    : factory(root.ECText, root.ECModel, root.ECHydro, root.ECHS, root.ECCase);
  if (node) module.exports = api;
  root.ECVary = api;
}(typeof self !== 'undefined' ? self : globalThis, function (ECText, ECModel, ECHydro, ECHS, ECCase) {
  'use strict';

  const { fmt } = ECText;
  const MOST_RUNS = 1000;
  const MOST_LINES = 8;

  /** What the variations can show, of the key outputs: [key, label, f, unit, 'time' when never is a value]. */
  const OUTPUTS = Object.freeze([
    { key: 'meanFailedCorrected', label: 'Failed canisters, corrected mean', short: 'Failed, corrected mean', f: (x) => fmt(x) },
    { key: 'meanFailed1e5Corrected', label: 'Failed canisters at 100,000 years, corrected mean', short: 'Failed at 100,000 years', f: (x) => fmt(x) },
    { key: 'nFailedHighestHs', label: 'Failed canisters at the highest sulphide', short: 'Failed at the highest sulphide', f: (x) => fmt(x) },
    { key: 'earliestFailure', label: 'Earliest failure time', short: 'Earliest failure', unit: 'years', time: true, f: ECText.fmtYears },
    { key: 'nAdvAtLim', label: 'Advective positions', short: 'Advective positions', f: (x) => fmt(x) },
    { key: 'earliestAdvection', label: 'Earliest advective time', short: 'Earliest advection', unit: 'years', time: true, f: ECText.fmtYears },
    { key: 'nReject', label: 'Rejected positions', short: 'Rejected positions', f: (x) => fmt(x) },
  ]);

  /* ---------------------------------------------------------------------
     What can be varied
     --------------------------------------------------------------------- */

  /** These change plots and dilute-water times, and none of the outputs above; and nobody varies a constant of nature. */
  const NO_OUTPUT = new Set(['diffusive', 'freshwater', 'hCan', 'tFailFiltering', 'g', 'moMassCu', 'rhoCu', 'rhoW', 'secPerYear']);
  const PARAMS = ECModel.PARAMS.filter((d) => !NO_OUTPUT.has(d.group) && !NO_OUTPUT.has(d.key));

  /** The inputs that can be varied: the parameters, the sulphide distribution, and the particles of DarcyTools tables. */
  function inputs(tables = [], series = []) {
    const out = [{ key: 'hs', label: 'Sulphide distribution', type: 'choice', group: 'Data', options: sulphideChoices(series) }];
    if (tables.some((t) => t.base)) out.push({ key: 'particles', label: 'Particle of a hole', type: 'choice', group: 'Data', options: ECHydro.PARTICLES.map(([v, label]) => ({ value: v, label })) });
    for (const d of PARAMS) {
      const group = ECModel.GROUPS.find((g) => g.id === d.group).label;
      if (d.type === 'bool') out.push({ key: d.key, label: d.label, type: 'choice', group, options: [{ value: true, label: 'on' }, { value: false, label: 'off' }] });
      else if (d.type === 'select') out.push({ key: d.key, label: d.label, type: 'choice', group, options: d.options.map(([v]) => ({ value: v, label: v })) });
      else out.push({ key: d.key, label: d.label, type: 'number', group, unit: d.unit || '' });
    }
    return out;
  }

  const sulphideChoices = (series) => [...Object.keys(ECHS.TABLES).map((t) => ({ value: `table:${t}`, label: t })), ...series.map((s, j) => ({ value: `series:${j}`, label: s.name }))];

  /** The case with one input at another value. */
  function withInput(kase, key, value, series = []) {
    const k = { ...kase, params: { ...kase.params }, hs: { ...kase.hs } };
    if (key === 'particles') { k.particles = value; return k; }
    if (key === 'hs') {
      const [kind, name] = String(value).split(/:(.*)/s);
      if (kind === 'table') k.hs.table = name;
      else { const s = series[Number(name)]; k.hs.table = 'file'; k.hs.file = { name: s.name, from: s.from, values: s.values }; }
      return k;
    }
    k.params[key] = value;
    return k;
  }

  /** What an input is in the case, as withInput() takes it. */
  function present(kase, key, series = []) {
    if (key === 'particles') return kase.particles;
    if (key !== 'hs') return kase.params[key];
    if (ECHS.TABLES[kase.hs.table]) return `table:${kase.hs.table}`;
    if (kase.hs.table === 'file') { const j = series.findIndex((s) => s.name === kase.hs.file.name); if (j >= 0) return `series:${j}`; }
    return null;
  }

  /** Values to start from where a decade either way of the input's own would be nonsense, or not what is asked. */
  const START = {
    efpcNumber: '2..8:1', fracLenFilteringLim: '250 500 999 2000', minFlenT: '100 200 443 1000', transFilteringLim: '1e-7..1e-5/3', cubicRefAperture: '0.01 0.032',
    mBuffAdv: '600 1200 2400', fTDilute: '0.25 0.5 0.75 1', cIon: '0.1 0.2 0.5 1 2 4', cIonTemp: '0.5 1 2 3 4', cIonGlac: '0.1 0.2 0.5 1', fracTemp: '0..1:0.1', fracGlac: '0..1:0.1',
    phiI: '0.2..0.6:0.1', phiR: '0.005..0.03:0.005', rhoS: '2650 2700 2750 2800', jExp: '30 850 1000 1550', alphaDeg: '15..90:15', muAgg: '5e-4 1e-3 2e-3', rhoAgg: '1005 1010 1017 1025',
    tFailFilteringLim: '1e5..1e6:1e5', dCan: '25 37 47 100 mm', rCan: '0.4..0.6:0.05', rDepHole: '0.7..1.2:0.1', w: '2..8:1', flowConcFact: '1..4:0.5', fHS: '1 2', averageFlowFactor: '1..4:0.5', nCanisters: '4000 5000 6000 7000',
  };

  /** A few values of an input that is a number, to start from: text for a field. */
  function suggestion(kase, key) {
    if (START[key]) return START[key];
    const n = (v) => ECText.numberText(Number(v.toPrecision(2)));
    return `${n(kase.params[key] / 10)}..${n(kase.params[key] * 10)}/4`;
  }

  /** The values of one input, out of a field's text or a list of choices: { values: [{ value, label }], error }. */
  function valuesOf(input, wanted, year) {
    if (input.type === 'choice') {
      const values = input.options.filter((o) => wanted.includes(String(o.value)));
      return values.length ? { values, error: '' } : { values: [], error: 'Tick at least one.' };
    }
    const d = ECModel.PARAM_BY_KEY[input.key];
    const { values, error } = ECText.values(d.def >= 100 ? ECText.noThousands(wanted) : wanted, input.unit, 200, year);
    if (error) return { values: [], error };
    const own = [...new Set(values.map((x) => (d.type === 'int' ? Math.round(x) : x)))];
    for (const x of own) { const why = ECCase.check(input.key, x); if (why) return { values: [], error: `${fmt(x)}: ${why}` }; }
    return { values: own.map((x) => ({ value: x, label: `${fmt(x)}${input.unit && input.unit !== '−' ? ` ${input.unit}` : ''}` })), error: '' };
  }

  /* ---------------------------------------------------------------------
     Plans
     --------------------------------------------------------------------- */

  /**
   * One input over its values, `x`, and a line for each value of another,
   * `line`, if there is one; both as { input, values } of valuesOf().
   */
  function range(kase, x, line, series) {
    const runs = [];
    const lines = line ? line.values : [null];
    if (lines.length > MOST_LINES) return { runs: [], error: `At most ${MOST_LINES} lines can be told apart: ${lines.length} are asked for.` };
    if (x.values.length * lines.length > MOST_RUNS) return { runs: [], error: `That is ${(x.values.length * lines.length).toLocaleString('en')} runs; ${MOST_RUNS.toLocaleString('en')} at most.` };
    lines.forEach((l, li) => {
      const base = l ? withInput(kase, line.input.key, l.value, series) : kase;
      for (const v of x.values) runs.push({ label: v.label, x: v.value, line: li, kase: withInput(base, x.input.key, v.value, series) });
    });
    return { kind: 'range', x, line, runs, error: '' };
  }

  /** Not for `each`: what is known well, the question itself, and what follows another. */
  const FIXED = new Set(['rhoS', 'fHS', 'tFailFilteringLim', 'nCanisters', 'fracGlac']);

  /** How far `each` goes: a factor down and up, as text, and in words. */
  const STEPS = Object.freeze([['1.1', '10 % lower and higher'], ['1.5', 'by a factor of 1.5'], ['2', 'by a factor of 2'], ['10', 'by a factor of 10']]);

  /** Every uncertain input that is a number, lower and higher by a factor, the others as they are. */
  function each(kase, step) {
    const by = Number(step);
    const runs = [];
    for (const d of PARAMS) {
      if (d.type === 'bool' || d.type === 'select' || FIXED.has(d.key)) continue;
      const x = kase.params[d.key];
      const ends = d.type === 'int' ? [Math.min(x - 1, Math.round(x / by)), Math.max(x + 1, Math.round(x * by))] : [Number((x / by).toPrecision(12)), Number((x * by).toPrecision(12))];
      ends.forEach((v0, side) => {
        let v = v0;
        if (ECCase.check(d.key, v)) { if (side === 0) return; v = ({ alphaDeg: 90 })[d.key] || 1; }          // a share ends at 1, a slope at 90°
        const k = withInput(kase, d.key, v);
        if (d.key === 'fracTemp') k.params.fracGlac = Number((1 - v).toPrecision(12));
        if (v === x || ECCase.impossible(k)) return;
        runs.push({ key: d.key, label: d.key === 'fracTemp' ? 'Share of dilute time, temperate against glacial' : d.label, side, value: v, x: `${fmt(v, 4)}${d.unit && d.unit !== '−' ? ` ${d.unit}` : ''}`, kase: k });
      });
    }
    return { kind: 'each', runs, error: '' };
  }

  /** The variants a case is commonly run with, without those it already is: [{ id, label, why, kase }]. */
  function usual(kase, tables = [], series = []) {
    const p = kase.params;
    const list = [];
    const add = (group, label, set, why = '') => {
      const k = { ...kase, params: { ...p, ...set } };
      if (Object.keys(set).some((key) => p[key] !== set[key])) list.push({ id: `p:${JSON.stringify(set)}`, group, label, why, kase: k });
    };
    add('Rejection', 'No EFPC rejection', { efpcFiltering: false });
    add('Rejection', 'No FPC or EFPC rejection', { fpcFiltering: false, efpcFiltering: false });
    add('Rejection', 'No T/L rejection', { transFiltering: false });
    add('Rejection', 'Nothing rejected', { fpcFiltering: false, efpcFiltering: false, fracLenFiltering: false, transFiltering: false, highDarcyFiltering: false, highFlowFiltering: false });
    add('Rejection', p.okFlagFiltering ? 'Holes without a path to the surface kept' : 'Holes without a path to the surface left out', { okFlagFiltering: !p.okFlagFiltering });
    add('Buffer', 'No buffer from the start', { initialAdvection: true }, 'initial advection');
    if (!p.initialAdvection) {
      for (const [m, label] of ECModel.PARAM_BY_KEY.buffModel.options) add('Buffer', m, { buffModel: m }, label.replace(/^[^:]*:\s*/, ''));
      add('Buffer', 'Always dilute water', { fTDilute: 1 });
      add('Buffer', 'Dilute water a quarter of the time', { fTDilute: 0.25 });
      add('Buffer', '600 kg lost is enough', { mBuffAdv: 600 });
      add('Buffer', '2,400 kg have to be lost', { mBuffAdv: 2400 });
      add('Buffer', 'Pessimistic aperture', { pessAperture: true });
    }
    add('Copper', 'Pessimistic corrosion geometry', { pessCorrGeo: true });
    for (const mm of [25, 37, 100]) add('Copper', `${mm} mm of copper`, { dCan: mm / 1000 });
    let now = [];
    try { now = ECCase.sulphide(kase).values; } catch (e) { /* the case's own list is empty */ }
    const sulphur = (label, values, why) => { list.push({ id: `s:${label}`, group: 'Sulphide', label, why, kase: { ...kase, hs: { ...kase.hs, table: 'file', file: { name: label, from: '', values } } } }); };
    if (now.length > 1) {
      sulphur('The mean in every hole', Float64Array.of(now.reduce((s, x) => s + x, 0) / now.length), 'one value for all');
      const less = now.filter((x) => x < now[0]);
      if (less.length) sulphur('Without the highest value', less, `${fmt(now[0], 3)} M left out`);
    }
    for (const t of ['HSForsmark', 'HSLaxemar']) if (kase.hs.table !== t) list.push({ id: `t:${t}`, group: 'Sulphide', label: t, why: '', kase: withInput(kase, 'hs', `table:${t}`) });
    series.forEach((s, j) => { if (!(kase.hs.table === 'file' && kase.hs.file.name === s.name)) list.push({ id: `f:${s.name}`, group: 'Sulphide', label: s.name, why: s.from, kase: withInput(kase, 'hs', `series:${j}`, series) }); });
    if (tables.some((t) => t.base && t.base.hasPath)) for (const [v, label] of ECHydro.PARTICLES) if (v !== kase.particles) list.push({ id: `q:${v}`, group: 'Particles', label: ECText.capital(label), why: '', kase: { ...kase, particles: v } });
    return list;
  }

  /** What is ticked of usual() before anybody has ticked anything. */
  const USUAL_FIRST = new Set(['No EFPC rejection', 'No T/L rejection', 'No buffer from the start', 'Always dilute water', '600 kg lost is enough', 'Pessimistic aperture', 'Pessimistic corrosion geometry', 'OldKTH', 'Amphos2025', '25 mm of copper', '100 mm of copper', 'The mean in every hole', 'Without the highest value']);

  /* ---------------------------------------------------------------------
     Running
     --------------------------------------------------------------------- */

  /** The key outputs of one case with the hydro tables, each as { min, mean, max, n }. */
  function measure(kase, tables) {
    const p = kase.params;
    const own = tables.map((t) => ECHydro.arrange(t, { totalHoles: ECCase.readCount(kase.totalHoles).value, particles: kase.particles, w: p.w }));
    if (kase.inflow) own.forEach((t, j) => { if (t !== tables[j]) ECHydro.applyInflowList(t, new Set(kase.inflow.ids)); });          // the page's own have it
    const out = ECModel.evaluateMany(own, ECCase.sulphide(kase).values, p, true);
    const m = {};
    for (const o of OUTPUTS) m[o.key] = out.summary[o.key];
    return m;
  }

  /**
   * Work through a plan's runs: each gets `out`, its key outputs, or `error`.
   * `opts.pause` is awaited between slices of opts.slice ms, so that the page
   * can draw and be pressed; opts.progress(done, all) is told before it and
   * opts.stopped() asked after it: none of the three, or all of them. Returns
   * false when it was stopped.
   */
  async function execute(plan, tables, opts = {}) {
    const { pause, slice = 25 } = opts;
    let since = Date.now();
    for (let j = 0; j < plan.runs.length; j++) {
      const r = plan.runs[j];
      const why = ECCase.impossible(r.kase);
      try { if (why) r.error = why; else r.out = measure(r.kase, tables); } catch (e) { r.error = e.message; }
      if (pause && Date.now() - since > slice) {
        opts.progress(j + 1, plan.runs.length);
        await pause();
        since = Date.now();
        if (opts.stopped()) return false;
      }
    }
    return true;
  }

  /**
   * The runs of `each` as one row an input: { key, label, low, high, change },
   * the largest change of the output first. An output that is a time counts
   * by its logarithm, and one that never happens as later than anything.
   */
  function ranked(plan, base, outKey) {
    const o = OUTPUTS.find((x) => x.key === outKey);
    const of = (m) => { const x = m && m[outKey] ? m[outKey].mean : null; return x === null && o.time ? Infinity : x; };
    const was = of(base);
    const far = (x) => {
      if (x === was) return 0;
      if (o.time) return x === Infinity || was === Infinity ? 1e3 : Math.abs(Math.log(x / was));
      return Math.abs(x - was);
    };
    const rows = new Map();
    for (const r of plan.runs) {
      if (!r.out) continue;
      const row = rows.get(r.key) || { key: r.key, label: r.label, low: null, high: null, change: 0 };
      const end = { text: r.x, value: of(r.out), run: r };
      if (r.side) row.high = end; else row.low = end;
      row.change = Math.max(row.change, far(end.value));
      rows.set(r.key, row);
    }
    return [...rows.values()].sort((a, b) => b.change - a.change);
  }

  return {
    OUTPUTS, STEPS, MOST_LINES, MOST_RUNS, USUAL_FIRST,
    inputs, withInput, present, suggestion, valuesOf, range, each, usual, measure, execute, ranked,
  };
}));
