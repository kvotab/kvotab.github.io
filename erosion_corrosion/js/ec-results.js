/* ==========================================================================
   EROSION_CORROSION.HTML: WHAT COMES OUT OF A RUN

   The engine (ec-model.js) gives every hole's numbers and the table of
   failure times. This file is what the page makes of them for the reader:

     KEY_OUTPUTS, keyTable   the key outputs, with least, mean and most
     funnel                  from all holes to the failures, step by step
     rejection               what each criterion rejects, and it alone
     history, atTimes        counts against time, as curves and as numbers
     explain, copper         one hole: the chain of its numbers, and its
                             copper against time
     fates, colourings       the holes of the map
     distributions           over the holes, with percentiles and the share
                             beyond each reference line
     FAILURE_COLUMNS, HOLE_COLUMNS, ...    the tables, for page and files
     workbook                the sheets of the Excel export

   A run is { out, tables, names, kase, sulphide, label }: what the engine's
   evaluateMany() gave, the hydro tables and their names, and the case and
   the distribution as they were when it was made -- so that what is shown
   and saved is of the run, and not of the panel's present settings.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: ECResults.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node
    ? factory(require('./ec-text.js'), require('./ec-model.js'), require('./ec-case.js'))
    : factory(root.ECText, root.ECModel, root.ECCase);
  if (node) module.exports = api;
  root.ECResults = api;
}(typeof self !== 'undefined' ? self : globalThis, function (ECText, ECModel, ECCase) {
  'use strict';

  const NEVER = ECModel.NEVER;
  const { fmt, fmtYears, count } = ECText;
  const years = (t) => `${fmtYears(t)} years`;
  const stats = ECModel.stats;

  /** The first index of an ascending array whose value is not below x, or with `through` the first above it. */
  function below(sorted, x, through) {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < x || (through && sorted[m] === x)) lo = m + 1; else hi = m; }
    return lo;
  }

  /** How many of n ordered values make the share p of them, one at least: the place of the percentile. */
  const place = (n, p) => Math.min(n, Math.max(1, Math.ceil(n * p - 1e-9)));

  /** How long the sulphide hs, the highest when not given, takes through the copper of hole i once the buffer is lost; NEVER without a flow. */
  const through = (res, i, hs = res.key.hsMax) => Math.min(NEVER, res.key.corrHoleFact / (res.columns.qeqEb[i] * hs));
  /** And when its canister fails then: NEVER where the buffer stays. */
  const failsAt = (res, i, hs) => Math.min(NEVER, res.columns.tAdv[i] + through(res, i, hs));

  /* ---------------------------------------------------------------------
     Key outputs
     --------------------------------------------------------------------- */

  const few = (x) => fmt(x, 5);

  /** The key outputs, in groups. `label` takes the assessment time as text. */
  const KEY_OUTPUTS = Object.freeze([
    { group: 'Failed canisters' },
    { key: 'meanFailedCorrected', label: (lim) => `Mean number at ${lim} years, corrected`, f: few, desc: 'Scaled by the canisters to normalise to over the accepted positions.' },
    { key: 'meanFailed1e5Corrected', label: () => 'Mean number at 100,000 years, corrected', f: few },
    { key: 'meanFailed', label: (lim) => `Mean number at ${lim} years`, f: few, desc: 'Failure times divided by the number of sulphide values: each hole gives the share of the distribution that fails it in time.' },
    { key: 'nFailedHighestHs', label: (lim) => `Number at ${lim} years, at the highest sulphide`, f: fmt, desc: 'Holes that fail in time when every hole sees the highest value of the distribution.' },
    { key: 'earliestFailure', label: () => 'Earliest failure time (years)', f: fmtYears },
    { key: 'nFailRows', label: () => 'Failure times in the table', f: fmt },
    { group: 'Advective positions' },
    { key: 'nAdvAtLim', label: (lim) => `Number at ${lim} years`, f: fmt },
    { key: 'nAdv1e5', label: () => 'Number at 100,000 years', f: fmt },
    { key: 'earliestAdvection', label: () => 'Earliest advective time (years)', f: fmtYears },
    { group: 'Positions' },
    { key: 'nTot', label: () => 'All positions', f: fmt },
    { key: 'nReject', label: () => 'Rejected', f: fmt, desc: 'By the criteria that are on.' },
    { key: 'nSkip', label: () => 'Left out of the failure table', f: fmt, desc: 'Rejected, unable to fail in time, or without a path to the surface.' },
    { key: 'anyEdge', label: () => 'EFPC edge positions among the failed?', f: fmt },
    { group: 'What they rest on' },
    { key: 'nHs', label: () => 'Sulphide values in the distribution', f: fmt },
    { key: 'hsMax', label: () => 'Highest sulphide concentration (M)', f: (x) => fmt(x, 4) },
    { key: 'hsMean', label: () => 'Mean sulphide concentration (M)', f: (x) => fmt(x, 4) },
    { key: 'qLim', label: () => 'qlim: flow above which Qeq goes as √q (m³/yr)', f: (x) => fmt(x, 4) },
    { key: 'corrHoleFact', label: () => 'CorrHoleFact: sulphide that corrodes through (kmol)', f: few },
    { key: 'checkSum', label: () => 'Check sum: rows less counted failures', f: fmt, desc: '0 when the two ways of counting agree.' },
  ]);

  /** The key outputs of a run: groups and rows { label, desc, values[], min, mean, max, one }, numbers as they are; no least, mean and most of a yes or no. */
  function keyTable(run) {
    const { results } = run.out;
    const lim = fmtYears(results[0].key.tLim);
    return KEY_OUTPUTS.map((k) => {
      if (k.group) return { group: k.group };
      const values = results.map((r) => r.key[k.key]);
      const { min, mean, max } = stats(values);
      // The same in every realisation, as constants of the case are: one number.
      const one = values.every((x) => x === values[0]);
      return { key: k.key, label: k.label(lim), desc: k.desc || '', f: k.f, values, one, min, mean, max };
    });
  }

  /* ---------------------------------------------------------------------
     From all holes to the failures
     --------------------------------------------------------------------- */

  /** One realisation's counts, each step among the holes of the step before. */
  function steps(res) {
    const c = res.columns;
    const p = res.params;
    const n = { all: res.n, accepted: 0, flowing: 0, advective: 0, able: 0, reached: 0 };
    for (let i = 0; i < res.n; i++) {
      if (c.reject[i]) continue;
      n.accepted++;
      if (!(c.v[i] > 0)) continue;
      n.flowing++;
      if (!(c.tAdv[i] < res.key.tLim)) continue;
      n.advective++;
      if (!(c.nHsPoints[i] > 0)) continue;
      n.able++;
      if (!(p.okFlagFiltering && c.okflag[i] > 0)) n.reached++;
    }
    n.mean = res.key.meanFailed;
    n.corrected = res.key.meanFailedCorrected;
    return n;
  }

  /**
   * The steps from all positions to the failed canisters: { id, label, why,
   * min, mean, max, share }, share being of the step before, of the means.
   */
  function funnel(run) {
    const { results } = run.out;
    const p = results[0].params;
    const lim = years(results[0].key.tLim);
    const each = results.map(steps);
    const rows = [
      ['all', 'All positions', 'in the layout'],
      ['accepted', 'Accepted', 'not rejected by a criterion that is on'],
      ['flowing', 'Cut by a flowing fracture', 'the others have no water to lose the buffer to'],
      ['advective', `Advective in ${lim}`, p.initialAdvection ? 'from the start, with initial advection' : `the buffer has lost ${fmt(p.mBuffAdv)} kg`],
      ['able', 'Can fail in time', 'at the highest sulphide concentration'],
      ...(p.okFlagFiltering ? [['reached', 'With a path to the surface', 'the others are left out (OKFLAG)']] : []),
      ['mean', 'Mean number of failed canisters', 'each hole by the share of the sulphide values that fail it'],
      ['corrected', 'Corrected', `scaled to ${fmt(p.nCanisters)} canisters over the accepted positions`],
    ];
    let before = null;
    return rows.map(([id, label, why]) => {
      const s = stats(each.map((e) => e[id]));
      const share = before && id !== 'corrected' ? s.mean / before : null;
      before = s.mean;
      return { id, label, why, min: s.min, mean: s.mean, max: s.max, share };
    });
  }

  /* ---------------------------------------------------------------------
     Rejection
     --------------------------------------------------------------------- */

  const CRITERIA = Object.freeze([
    { bit: 1, id: 'fpcFiltering', label: 'FPC', test: () => 'FPC is 1 or 2' },
    { bit: 2, id: 'efpcFiltering', label: 'EFPC', test: (p) => `EFPC is ${fmt(p.efpcNumber)} or more` },
    { bit: 4, id: 'fracLenFiltering', label: 'Fracture length', test: (p) => `FLEN is over ${fmt(p.fracLenFilteringLim)} m` },
    { bit: 8, id: 'transFiltering', label: 'T/L', test: (p) => `T is over ${fmt(p.transFilteringLim)} m²/s and FLEN over ${fmt(p.minFlenT)} m` },
    { bit: 16, id: 'highDarcyFiltering', label: 'Darcy flux', test: (p) => `U0 is over ${fmt(p.darcyFilterLim)} m/yr` },
    { bit: 32, id: 'highFlowFiltering', label: 'Inflow', test: () => 'the hole is in the inflow list' },
  ]);

  /** The criteria that hold for a hole, on or off, as the engine's bits. */
  function holds(res, table, i) {
    const c = res.columns;
    const p = res.params;
    let bits = 0;
    if (c.fpc[i] > 0) bits |= 1;
    if (c.efpc[i] > p.efpcNumber - 1) bits |= 2;
    if (c.flen[i] > p.fracLenFilteringLim) bits |= 4;
    if (c.transmissivity[i] > p.transFilteringLim && c.flen[i] > p.minFlenT) bits |= 8;
    if (c.u0[i] > p.darcyFilterLim) bits |= 16;
    if (table.inflowReject && table.inflowReject[i] > 0) bits |= 32;
    return bits;
  }

  /**
   * What each criterion does: { id, label, test, on, holes, alone, failing },
   * the counts as { min, mean, max }. For one that is on, `alone` is the
   * holes only it rejects; for one that is off, the holes it would reject
   * besides those rejected now. `failing` is how many of `alone` could fail
   * in time if they were accepted.
   */
  function rejection(run) {
    const { results } = run.out;
    const p = results[0].params;
    const able = results.map((res) => couldFail(res));
    return CRITERIA.map((cr) => {
      const on = p[cr.id];
      const each = results.map((res, ri) => {
        let holes = 0;
        let alone = 0;
        let failing = 0;
        for (let i = 0; i < res.n; i++) {
          if (!(holds(res, run.tables[ri], i) & cr.bit)) continue;
          holes++;
          const now = res.columns.rejectBits[i];
          if (on ? now === cr.bit : now === 0) { alone++; if (able[ri](i)) failing++; }
        }
        return { holes, alone, failing };
      });
      return { ...cr, test: cr.test(p), on, holes: stats(each.map((e) => e.holes)), alone: stats(each.map((e) => e.alone)), failing: stats(each.map((e) => e.failing)) };
    });
  }

  /** Whether hole i would fail in time at the highest sulphide if no criterion rejected it. */
  function couldFail(res) {
    const c = res.columns;
    const p = res.params;
    const { tLim } = res.key;
    return (i) => {
      if (p.okFlagFiltering && c.okflag[i] > 0) return false;
      const tAdv = p.initialAdvection ? 0 : p.mBuffAdv / (c.lossRate[i] * p.fTDilute);
      return through(res, i) < tLim - tAdv;   // never without a flow
    };
  }

  /* ---------------------------------------------------------------------
     Against time
     --------------------------------------------------------------------- */

  /** The times of one realisation, sorted: advection, the failure table, and failure at the highest sulphide. */
  function events(res) {
    const c = res.columns;
    const adv = Float64Array.from(c.tAdv).sort();
    const fail = Float64Array.from(res.failures, (f) => f.tFail).sort();
    const highest = [];
    for (let i = 0; i < res.n; i++) if (!c.skip[i] && c.nHsPoints[i] > 0) highest.push(failsAt(res, i));
    return { adv, fail, highest: Float64Array.from(highest).sort(), corr: res.params.nCanisters / res.key.nAccepted / res.key.nHs };
  }

  /**
   * Advective positions, the corrected mean number of failed canisters and
   * the number at the highest sulphide, at each time: least, mean and most
   * over the realisations. Counted as the key outputs are: a failure at the
   * time itself is in, a buffer lost at it is not. After the assessment time
   * the counts are those at it, since no failure after it is worked out.
   */
  function atTimes(run, times) {
    const each = run.out.results.map(events);
    return times.map((t) => {
      const end = Math.min(t, run.out.results[0].key.tLim);
      return { t, nAdv: stats(each.map((e) => below(e.adv, end))), nFail: stats(each.map((e) => below(e.fail, end, true) * e.corr)), nHighest: stats(each.map((e) => below(e.highest, end, true))) };
    });
  }

  /** The times a table against time starts from: each decade up to the assessment time, and that. */
  function usualTimes(tLim) {
    const out = [];
    for (let k = Math.ceil(Math.log10(tLim) - 1e-9) - 3; Number(`1e${k}`) < tLim * (1 - 1e-12); k++) out.push(Number(`1e${k}`));
    return [...out, ...(tLim > 2e5 ? [tLim / 2] : []), tLim].sort((a, b) => a - b);
  }

  /** At most `most` of the first n of sorted times, evenly among them, the last with them: enough of a staircase's steps to draw it by. */
  function thinned(times, n, most) {
    const k = Math.min(n, most);
    return Array.from({ length: k }, (_, j) => times[Math.round((j + 1) * n / k) - 1]);
  }

  /**
   * The same against time as staircases, from the decade before the first
   * thing that happens to the assessment time: { from, tLim, nAdv, nFail
   * (corrected), nHighest }, each { x, mean, min, max, each: [{ x, y }] },
   * the count from x[j] until x[j + 1]. Every step is there until there are
   * more than `most` in a realisation.
   */
  const history = (run, most = 800) => staircases(run.out.results.map(events), run.out.results[0].key.tLim, most);

  /** The staircases of `all`, what events() gives of each realisation. */
  function staircases(all, tLim, most) {
    const firsts = all.flatMap((e) => [e.adv.find((t) => t > 0), e.fail[0]]).filter((t) => t > 0 && t < tLim);
    const first = firsts.length ? Math.min(...firsts) : tLim / 100;
    const from = Number(`1e${Math.max(Math.floor(Math.log10(tLim)) - 6, Math.floor(Math.log10(first)))}`);
    const out = { from, tLim };
    for (const [name, list, by] of [['nAdv', 'adv', () => 1], ['nFail', 'fail', (e) => e.corr], ['nHighest', 'highest', () => 1]]) {
      const countAt = (e, t) => below(e[list], t, t < tLim || name !== 'nAdv') * by(e);   // a buffer lost at the assessment time itself is not lost in time
      const marks = all.map((e) => [from, ...thinned(e[list], below(e[list], tLim), most).filter((t) => t > from), tLim]);
      const x = Float64Array.from(new Set(marks.flat())).sort();
      const of = Array.from(x, (t) => stats(all.map((e) => countAt(e, t))));
      out[name] = { x: Array.from(x), mean: of.map((q) => q.mean), min: of.map((q) => q.min), max: of.map((q) => q.max), each: all.map((e, ri) => ({ x: marks[ri], y: marks[ri].map((t) => countAt(e, t)) })) };
    }
    return out;
  }

  /**
   * Where a chart's staircases are read off: at every step of theirs, and at
   * `points` places evenly along its axis, so that there is one wherever it
   * is pointed at. `lists` are their steps, `log` how the axis is.
   */
  function stops(lists, log, points = 240) {
    const from = Math.min(...lists.map((x) => x[0]));
    const to = Math.max(...lists.map((x) => x[x.length - 1]));
    const all = new Set(lists.flat());
    for (let j = 1; j < points; j++) all.add(log ? from * (to / from) ** (j / points) : from + (to - from) * j / points);
    return Array.from(Float64Array.from(all).sort());
  }

  /** Which step of a staircase, `x` its steps, each of the sorted `times` is on; -1 before the first. */
  function stepAt(x, times) {
    let j = -1;
    return times.map((t) => { while (j + 1 < x.length && x[j + 1] <= t) j += 1; return j; });
  }

  /* ---------------------------------------------------------------------
     One hole
     --------------------------------------------------------------------- */

  const MODELS = [['OldKTH', 'rErosion'], ['NewKTH', 'nErosion'], ['Sediment', 'nSed'], ['Ero+Sed', null], ['Amphos2023', 'aErosion23'], ['Amphos2025', 'aErosion25']];

  /** Levels of the sulphide table a hole is followed at: its highest, and percentiles, each { label, hs }. */
  function levels(hs) {
    const n = hs.length;
    const at = (p) => hs[n - place(n, p)];
    const list = [['highest', hs[0]], ['99th percentile', at(0.99)], ['95th percentile', at(0.95)], ['90th percentile', at(0.9)], ['median', at(0.5)]];
    const seen = new Set();
    return list.filter(([, x]) => !seen.has(x) && seen.add(x)).map(([label, x]) => ({ label, hs: x }));
  }

  /**
   * The chain of one hole's numbers, as sections of rows. A row is { label,
   * value, how }: what it is, its value with the unit, and what it comes
   * from. `verdict` in a few words, and `state` for its colour.
   */
  function explain(run, ri, i) {
    const res = run.out.results[ri];
    const table = run.tables[ri];
    const c = res.columns;
    const p = res.params;
    const k = res.derived;
    const lim = years(res.key.tLim);
    const num = (x, unit = '', sig = 4) => (Number.isNaN(x) ? 'not given' : x < NEVER ? `${fmt(x, sig)}${unit ? ` ${unit}` : ''}` : 'never');
    const time = (t) => (t < NEVER ? `${fmtYears(t)} yr` : 'never');
    const wet = c.v[i] > 0;
    const direct = table.velocityIsDirect;
    const bits = c.rejectBits[i];
    const all = holds(res, table, i);
    const rows = c.nHsPoints[i];
    const share = rows / res.key.nHs;
    const lost = p.okFlagFiltering && c.okflag[i] > 0;
    const sections = [];

    sections.push({ title: 'The fracture', rows: [
      { label: 'Transport aperture, δ', value: num(c.trapp[i], 'm'), how: p.pessAperture ? `TRAPP; ${num(c.aperture[i], 'm')} with the pessimistic aperture` : 'TRAPP' },
      direct ? { label: 'Water velocity, v', value: num(c.v[i], 'm/yr'), how: 'as in the table' }
        : { label: 'Darcy flux, U0', value: num(c.u0[i], 'm/yr'), how: 'as in the table' },
      ...(direct ? [] : [{ label: 'Water velocity, v', value: num(c.v[i], 'm/yr'), how: 'U0·w/δ' }]),
      { label: 'Transmissivity, T', value: num(c.transmissivity[i], 'm²/s'), how: p.transmissivityLaw === 'Cubic' ? '(δ/a)³' : '(δ/0.5)²' },
      { label: 'Length, FLEN', value: c.flen[i] > 0 ? num(c.flen[i], 'm') : 'not given', how: '' },
      ...(table.x && Number.isFinite(table.x[i]) ? [{ label: 'Position', value: `${fmt(table.x[i], 6)}, ${fmt(table.y[i], 6)}, ${fmt(table.z[i], 5)} m`, how: 'x, y, z' }] : []),
    ] });

    sections.push({ title: 'Rejection', rows: CRITERIA.filter((cr) => p[cr.id] || (all & cr.bit)).map((cr) => ({
      label: cr.label,
      value: !p[cr.id] ? 'off' : bits & cr.bit ? 'rejects' : 'passes',
      mark: bits & cr.bit ? 'bad' : '',
      how: `${{ 1: `FPC = ${fmt(c.fpc[i])}`, 2: `EFPC = ${fmt(c.efpc[i])}`, 4: `FLEN = ${fmt(c.flen[i])} m`, 8: `T = ${fmt(c.transmissivity[i], 3)} m²/s`, 16: `U0 = ${fmt(c.u0[i], 3)} m/yr`, 32: all & 32 ? 'in the list' : 'not in the list' }[cr.bit]}; rejects when ${cr.test(p)}`,
    })) });

    sections.push({ title: 'The buffer', models: MODELS.map(([name, col]) => {
      const rate = col ? c[col][i] : c.nErosion[i] + c.nSed[i];
      return { name, rate, after: time(!wet ? NEVER : p.initialAdvection ? 0 : p.mBuffAdv / (rate * p.fTDilute)), used: name === p.buffModel && !p.initialAdvection };
    }), rows: [
      { label: 'Time to advective conditions, tAdv', value: bits ? 'none: rejected' : time(c.tAdv[i]), how: p.initialAdvection ? 'initial advection' : `MBuffAdv/(loss rate · ftDilute) = ${fmt(p.mBuffAdv)}/(${fmt(c.lossRate[i], 3)} · ${fmt(p.fTDilute)})` },
    ] });

    sections.push({ title: 'Corrosion', rows: [
      { label: 'Flow through the eroded hole, q', value: num(c.qEb[i], 'm³/yr'), how: direct ? 'fconc·v·δ·2·rDepHole' : 'fconc·U0·w·2·rDepHole' },
      { label: 'Equivalent flow rate, Qeq', value: num(c.qeqEb[i], 'm³/yr'), how: c.qEb[i] < k.qLim ? `q itself, below qlim = ${fmt(k.qLim, 3)} m³/yr` : `1.13·√(q·Dw·Vzone)/dBuffer, above qlim = ${fmt(k.qLim, 3)} m³/yr` },
      { label: 'Time to corrode through, tCorr', value: time(through(res, i)), how: `CorrHoleFact/(Qeq·[HS⁻]) at the highest sulphide, ${fmt(res.key.hsMax, 3)} M` },
      { label: 'Failure time at the highest sulphide', value: bits ? 'none: rejected' : time(failsAt(res, i)), how: 'tAdv + tCorr' },
    ] });

    const part = rows && !lost ? rows * p.nCanisters / res.key.nAccepted / res.key.nHs : 0;
    const sum = res.key.meanFailedCorrected;
    sections.push({ title: 'The risk of failing', rows: [
      { label: 'Least sulphide that fails it in time, HSmin', value: num(c.hsMin[i], 'M', 3), how: `CorrHoleFact/(Qeq·(${fmtYears(res.key.tLim)} yr − tAdv))` },
      { label: 'Sulphide values above HSmin', value: `${fmt(rows)} of ${fmt(res.key.nHs)}`, how: `a chance of ${ECText.pct(share)} of failing in ${lim}` },
      { label: 'Its part of the corrected mean', value: num(part, '', 3), how: sum > 0 ? `${ECText.pct(part / sum)} of ${fmt(sum)}` : '' },
    ] });

    sections.push({ title: 'The path to the surface', rows: [
      { label: 'Particle', value: c.okflag[i] > 0 ? 'never reached the surface' : 'reached the surface', mark: lost ? 'bad' : '', how: `OKFLAG = ${fmt(c.okflag[i])}${c.okflag[i] > 0 && !p.okFlagFiltering ? ', and OKFLAG filtering is off' : ''}` },
      { label: 'Travel time, tw', value: num(c.tw[i], 'yr'), how: '' },
      { label: 'Transport resistance, F', value: num(c.f[i], 'yr/m'), how: '' },
      { label: 'Time for dilute water to get there', value: Number.isFinite(c.tFresh[i]) ? time(c.tFresh[i]) : 'not worked out', how: c.skip[i] ? 'only for holes that are not skipped' : Number.isFinite(c.tFresh[i]) ? 'tFreshWater' : 'tw or F is not given' },
    ] });

    let verdict;
    let state;
    if (bits) { verdict = `Rejected by ${ECText.listed(ECModel.rejectReasons(bits))}: it takes no part.`; state = 'rejected'; } else if (!wet) { verdict = 'No flowing fracture cuts it: the buffer stays, and the canister with it.'; state = 'dry'; } else if (!(c.tAdv[i] < res.key.tLim)) { verdict = `The buffer is not lost in ${lim}.`; state = 'flowing'; } else if (!rows) { verdict = `${c.tAdv[i] > 0 ? `The buffer is lost after ${time(c.tAdv[i])}` : 'The buffer is gone from the start'}, and no sulphide value of the distribution corrodes through in ${lim}.`; state = 'advective'; } else if (lost) { verdict = `It would fail for ${fmt(rows)} of ${count(res.key.nHs, 'sulphide value')}, but is left out: its particle never reached the surface.`; state = 'lost'; } else { verdict = `It fails for ${fmt(rows)} of ${count(res.key.nHs, 'sulphide value')}: a chance of ${ECText.pct(share)} in ${lim}.`; state = 'fails'; }
    return { id: res.id[i], verdict, state, sections };
  }

  /**
   * The copper left in one hole against time, for levels of the sulphide:
   * whole until the buffer is lost, then thinner at an even rate. In m, the
   * times on `points` even steps up to the assessment time with the two
   * corners among them. A rejected hole, or one never advective, keeps all.
   */
  function copper(run, ri, i, scale = 'linear', points = 160) {
    const res = run.out.results[ri];
    const p = res.params;
    const tLim = res.key.tLim;
    const tAdv = res.columns.tAdv[i];
    return levels(res.hs).map(({ label, hs }) => {
      const tCorr = through(res, i, hs);
      const tFail = failsAt(res, i, hs);
      const from = scale === 'log' ? tLim / 1e4 : 0;
      const t = Array.from({ length: points }, (_, j) => (scale === 'log' ? from * Math.pow(1e4, j / (points - 1)) : tLim * j / (points - 1)));
      for (const x of [tAdv, tFail]) if (x > from && x < tLim) t.push(x);
      t.sort((a, b) => a - b);
      return { label, hs, tFail, t, d: t.map((x) => p.dCan * Math.max(0, Math.min(1, 1 - (x - tAdv) / tCorr))) };
    });
  }

  /* ---------------------------------------------------------------------
     The map
     --------------------------------------------------------------------- */

  /** What becomes of a hole, the worst last: what is drawn later lies on top. */
  const FATES = Object.freeze([
    ['dry', 'No flowing fracture'],
    ['flowing', 'Flowing fracture, buffer kept'],
    ['rejected', 'Rejected'],
    ['advective', 'Buffer lost, canister whole'],
    ['lost', 'Would fail, left out: no path to the surface'],
    ['fails', 'Can fail'],
  ]);

  function fates(res) {
    const c = res.columns;
    const out = new Uint8Array(res.n);
    for (let i = 0; i < res.n; i++) {
      out[i] = c.reject[i] ? 2 : !(c.v[i] > 0) ? 0 : !(c.tAdv[i] < res.key.tLim) ? 1 : !(c.nHsPoints[i] > 0) ? 3 : res.params.okFlagFiltering && c.okflag[i] > 0 ? 4 : 5;
    }
    return out;
  }

  /** Numbers the map can be coloured by, each on a log scale: of a hole that has none it is 0 or NaN. */
  const COLOURINGS = Object.freeze([
    { id: 'chance', label: 'Chance of failing', unit: '% of the sulphide values', of: ({ columns: c, key }, i) => (c.skip[i] ? 0 : 100 * c.nHsPoints[i] / key.nHs) },
    { id: 'tAdv', label: 'Time to advective conditions', unit: 'yr', of: ({ columns: c }, i) => (c.tAdv[i] < NEVER ? c.tAdv[i] : 0) },
    { id: 'u0', label: 'Darcy flux U0, or velocity', unit: 'm/yr', of: ({ columns: c }, i) => c.u0[i] },
    { id: 'aperture', label: 'Transport aperture', unit: 'm', of: ({ columns: c }, i) => c.trapp[i] },
    { id: 'loss', label: 'Buffer loss rate', unit: 'kg/yr', of: ({ columns: c }, i) => (c.v[i] > 0 ? c.lossRate[i] : 0) },
  ]);

  /* ---------------------------------------------------------------------
     Distributions
     --------------------------------------------------------------------- */

  /** What can be drawn over the holes, or over the sulphide table: [id, label, group]. */
  const DISTRIBUTIONS = Object.freeze([
    ['tAdv', 'Time to advective conditions', 'What comes out'],
    ['tFail', 'Failure time at the highest sulphide', 'What comes out'],
    ['erosion', 'Buffer loss rate', 'What comes out'],
    ['corrAdv', 'Corrosion rate, eroded buffer', 'What comes out'],
    ['corrDiff', 'Corrosion rate, intact buffer', 'What comes out'],
    ['qeq', 'Equivalent flow rate Qeq', 'What goes in'],
    ['velocity', 'Water velocity', 'What goes in'],
    ['gradient', 'Hydraulic gradient', 'What goes in'],
    ['aperture', 'Transport aperture', 'What goes in'],
    ['tw', 'Travel time tw', 'What goes in'],
    ['f', 'Transport resistance F', 'What goes in'],
    ['hs', 'Sulphide concentration', 'What goes in'],
  ]);

  /**
   * One distribution of one realisation, as the engine gives them: { title,
   * xLabel, series, lines, none }. A hole without a value has 0 in a series,
   * and `none` is what that means in a curve: 'low', less than any value, as
   * a flow or a rate of 0 is; 'never', later than any time; 'out', not
   * known, and left out. Of a time it is what lies before a line that counts.
   */
  function distribution(res, which) {
    const c = res.columns;
    const lim = fmtYears(res.key.tLim);
    const ends = [{ label: `${lim} years`, x: res.key.tLim, dash: 'dash' }];
    if (which === 'tFail') {
      const values = Float64Array.from(c.tAdv, (_, i) => { const t = failsAt(res, i); return t < NEVER ? t : 0; });
      return { title: `Failure time at the highest sulphide, ${fmt(res.key.hsMax, 3)} M`, xLabel: 'tFail (years)', series: [{ name: 'Accepted holes with a flowing fracture', values }], lines: ends, none: 'never' };
    }
    if (which === 'tw' || which === 'f') {
      const given = (keep) => Float64Array.from(c[which], (x, i) => (x > 0 && keep(i) ? x : 0));
      return {
        title: which === 'tw' ? 'Advective travel time to the surface' : 'Flow-related transport resistance', xLabel: which === 'tw' ? 'tw (years)' : 'F (years/m)',
        series: [{ name: 'All deposition holes', values: given(() => true) }, { name: 'Holes in the failure table', values: given((i) => !c.skip[i] && c.nHsPoints[i] > 0) }], lines: [], none: 'out',
      };
    }
    if (which === 'hs') {
      let least = Infinity;
      for (let i = 0; i < res.n; i++) if (!c.skip[i] && c.nHsPoints[i] > 0 && c.hsMin[i] < least) least = c.hsMin[i];
      return {
        title: 'Sulphide concentration', xLabel: '[HS⁻] (M)', of: 'values', none: 'out',
        series: [{ name: 'Sulphide distribution', values: res.hs }],
        lines: Number.isFinite(least) ? [{ label: `${fmt(least, 3)} M: the least that fails a canister in ${lim} years`, x: least }] : [],
      };
    }
    const d = ECModel.distributions(res)[which];
    return { ...d, none: which === 'tAdv' ? 'never' : 'low' };
  }

  /** A distribution over the realisations given, their holes pooled; the sulphide is the same in each, and the least of it that fails a canister is the least of all. */
  function distributions(run, which, reals) {
    const list = reals.map((ri) => distribution(run.out.results[ri], which));
    if (which === 'hs') return { ...list[0], lines: list.flatMap((d) => d.lines).sort((x, y) => x.x - y.x).slice(0, 1) };
    return { ...list[0], series: list[0].series.map((s, j) => ({ name: s.name, values: Float64Array.from(list.flatMap((d) => Array.from(d.series[j].values))) })) };
  }

  /** The holes of one series above zero in numbers: how many, percentiles, and how many lie before and beyond each line. */
  function describe(values, lines = []) {
    const s = Float64Array.from(values).filter((x) => x > 0).sort();
    const at = (p) => (s.length ? s[place(s.length, p) - 1] : null);
    return { n: s.length, of: values.length, min: at(0), p5: at(0.05), p50: at(0.5), p95: at(0.95), max: at(1), before: lines.map((l) => below(s, l.x)), beyond: lines.map((l) => s.length - below(s, l.x, true)) };
  }

  /**
   * A curve of a series: the share of its values at or below x, or with
   * `exceed` at or above it. Zeros are not drawn; `none` says how they count,
   * see distribution(). Of more than `most` values the curve has every one of
   * the hundred lowest and highest, where the ends are read, and even steps
   * between.
   */
  function curve(values, { exceed = false, none = 'low', most = 700 } = {}) {
    const all = Float64Array.from(values).sort();
    const first = below(all, 0, true);
    const m = values.length - first;
    const n = none === 'out' ? m : values.length;
    const more = none === (exceed ? 'never' : 'low') ? first : 0;        // the zeros, on the side that is counted
    const x = [];
    const y = [];
    const every = Math.ceil(m / most);
    for (let j = 0; j < m; j++) {
      if (j % every && j >= 100 && j < m - 100) continue;
      x.push(all[first + j]);
      y.push((more + (exceed ? m - j : j + 1)) / n);
    }
    return { x, y };
  }

  /* ---------------------------------------------------------------------
     Tables
     --------------------------------------------------------------------- */

  const three = (x) => fmt(x, 3);
  const four = (x) => fmt(x, 4);

  const FAILURE_COLUMNS = Object.freeze([
    { key: 'index', label: 'Index', f: fmt },
    { key: 'dfn', label: 'Real.', f: fmt, many: true, about: 'Realisation' },
    { key: 'id', label: 'ID', f: String, text: true },
    { key: 'tFail', label: 'tFail', unit: 'yr', f: fmtYears },
    { key: 'tAdv', label: 'tAdv', unit: 'yr', f: fmtYears },
    { key: 'tCorr', label: 'tCorr', unit: 'yr', f: fmtYears },
    { key: 'hs', label: '[HS⁻]', unit: 'M', f: four },
    { key: 'hsIndex', label: 'HS #', f: fmt, about: 'Place in the sulphide table, highest first' },
    { key: 'f', label: 'F', unit: 'yr/m', f: four },
    { key: 'tw', label: 'tw', unit: 'yr', f: four },
    { key: 'q', label: 'q', unit: 'm³/yr', f: four },
    { key: 'edge', label: 'Edge', f: (x) => (x ? 'yes' : '') },
  ]);

  const HOLE_COLUMNS = Object.freeze([
    { key: 'id', label: 'ID', get: (r, i) => r.id[i], f: String, text: true },
    { key: 'okflag', label: 'OKFLAG', get: (r, i) => r.columns.okflag[i], f: fmt },
    { key: 'u0', label: 'U0', unit: 'm/yr', get: (r, i) => r.columns.u0[i], f: four },
    { key: 'trapp', label: 'δ', unit: 'm', get: (r, i) => r.columns.trapp[i], f: four },
    { key: 'flen', label: 'FLEN', unit: 'm', get: (r, i) => r.columns.flen[i], f: four },
    { key: 'fpc', label: 'FPC', get: (r, i) => r.columns.fpc[i], f: fmt },
    { key: 'efpc', label: 'EFPC', get: (r, i) => r.columns.efpc[i], f: fmt },
    { key: 'T', label: 'T', unit: 'm²/s', get: (r, i) => r.columns.transmissivity[i], f: three },
    { key: 'v', label: 'v', unit: 'm/yr', get: (r, i) => r.columns.v[i], f: four },
    { key: 'i', label: 'i', unit: 'm/m', get: (r, i) => r.columns.gradient[i], f: three },
    { key: 'q', label: 'q', unit: 'm³/yr', get: (r, i) => r.columns.qEb[i], f: four },
    { key: 'qeq', label: 'Qeq eroded', unit: 'm³/yr', get: (r, i) => r.columns.qeqEb[i], f: four },
    { key: 'qeqHydro', label: 'QEQ hydro', unit: 'm³/yr', get: (r, i) => r.columns.qeqHydro[i], f: four },
    { key: 'loss', label: 'Loss rate', unit: 'kg/yr', get: (r, i) => r.columns.lossRate[i], f: four },
    { key: 'tAdv', label: 'tAdv', unit: 'yr', get: (r, i) => r.columns.tAdv[i], f: fmtYears },
    { key: 'hsMin', label: 'HSmin', unit: 'M', get: (r, i) => r.columns.hsMin[i], f: three },
    { key: 'tFailMin', label: 'tFailMin', unit: 'yr', get: (r, i) => r.columns.tFailMin[i], f: fmtYears },
    { key: 'nHs', label: '# HS', get: (r, i) => r.columns.nHsPoints[i], f: fmt, about: 'Sulphide values that fail it in time' },
    { key: 'reject', label: 'Rejected by', get: (r, i) => ECModel.rejectReasons(r.columns.rejectBits[i]).join(', '), f: (x) => x, text: true, cls: 'flag' },
    { key: 'skip', label: 'Skipped', get: (r, i) => (r.columns.skip[i] ? 'yes' : ''), f: (x) => x, text: true, cls: 'dim' },
    { key: 'edge', label: 'Edge', get: (r, i) => (r.columns.edge[i] ? 'yes' : ''), f: (x) => x, text: true, cls: 'dim' },
    { key: 'tw', label: 'tw', unit: 'yr', get: (r, i) => r.columns.tw[i], f: four },
    { key: 'F', label: 'F', unit: 'yr/m', get: (r, i) => r.columns.f[i], f: four },
    { key: 'tFresh', label: 'tFreshWater', unit: 'yr', get: (r, i) => r.columns.tFresh[i], f: (x) => (Number.isNaN(x) ? '' : fmtYears(x)) },
  ]);

  const HOLE_FILTERS = Object.freeze({
    all: ['All holes', () => true],
    accepted: ['Accepted', (r, i) => !r.columns.reject[i]],
    rejected: ['Rejected', (r, i) => !!r.columns.reject[i]],
    flowing: ['With a flowing fracture', (r, i) => r.columns.v[i] > 0],
    advective: ['Advective in time', (r, i) => r.columns.tAdv[i] < r.key.tLim],
    failing: ['In the failure table', (r, i) => !r.columns.skip[i] && r.columns.nHsPoints[i] > 0],
    skipped: ['Left out of it', (r, i) => !!r.columns.skip[i]],
    edge: ['EFPC edge positions', (r, i) => !!r.columns.edge[i]],
  });

  /** The rows of one realisation's holes, filtered and searched, each { _i, ...columns }. */
  function holeRows(res, filter = 'all', search = '') {
    const keep = (HOLE_FILTERS[filter] || HOLE_FILTERS.all)[1];
    const words = String(search).trim().toLowerCase();
    const rows = [];
    for (let i = 0; i < res.n; i++) {
      if (!keep(res, i) || (words && !String(res.id[i]).toLowerCase().includes(words))) continue;
      const row = { _i: i };
      for (const c of HOLE_COLUMNS) row[c.key] = c.get(res, i);
      rows.push(row);
    }
    return rows;
  }

  /** Rows in the order of a column; numbers that are not given come last either way. */
  function sorted(rows, key, asc = true) {
    const out = rows.slice();
    const none = (x) => x === null || x === undefined || Number.isNaN(x);
    out.sort((a, b) => {
      const x = a[key];
      const y = b[key];
      if (none(x) || none(y)) return none(x) - none(y);
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : ECText.natural(x, y);
      return asc ? c : -c;
    });
    return out;
  }

  /* ---------------------------------------------------------------------
     The Excel workbook
     --------------------------------------------------------------------- */

  /** A value for a cell: blank for what is not given, 1E+99 for never, as the workbook has it. */
  function cell(x) {
    if (x === null || x === undefined || Number.isNaN(x)) return '';
    if (typeof x === 'number') return x >= 1e98 ? 1e99 : x;
    if (typeof x === 'boolean') return x ? 'yes' : 'no';
    return x;
  }

  /**
   * The sheet "Failure Data" as the Python model writes it, so that what
   * reads one reads the other: Index, ID, DFN, tFail, F, tw, q in columns A
   * to G, and beside them, in I and J, the settings and the counts, the
   * corrected mean at J6. Over several realisations the counts are means,
   * but for the one at the highest sulphide, which is their sum.
   */
  function failureSheet(run) {
    const { table, summary } = run.out;
    const lim = years(run.out.results[0].key.tLim);
    const side = [
      ['Parameter', 'Value'],
      ['Hydro data file', run.names.join('; ')],
      ['Sulfide data file', (run.kase.hs.table === 'file' && run.kase.hs.file && run.kase.hs.file.from) || 'this page'],
      ['Sulfide distribution', run.sulphide.name],
      [`Mean number of failed canisters at ${lim} post-closure`, cell(summary.meanFailed.mean)],
      [`Mean number of failed canisters at ${lim} post-closure, corrected`, cell(summary.meanFailedCorrected.mean)],
      [`Number of failed canisters at ${lim} post-closure for highest sulphide concentration`, summary.nFailedHighestHsTotal],
      ['Mean number of failed canisters at 100,000 years post-closure, corrected', cell(summary.meanFailed1e5Corrected.mean)],
    ];
    const rows = [['Index', 'ID', 'DFN', 'tFail', 'F', 'tw', 'q']];
    for (const r of table) rows.push([r.index, r.id, r.dfn, r.tFail, cell(r.f), cell(r.tw), r.q]);
    side.forEach((s, j) => { if (!rows[j]) rows[j] = ['', '', '', '', '', '', '']; rows[j].push('', ...s); });
    return rows;
  }

  /** The sheets of the Excel export of a run: [name, rows], the first row of each its heading. */
  function workbook(run) {
    const { results, table } = run.out;
    const p = run.kase.params;
    const many = results.length > 1;
    const out = [];
    const settings = [['Parameter', 'Value', 'Unit', 'Workbook name', 'Python name', 'Default', 'Description'],
      ['Case', run.label || '', '', '', '', '', ''],
      ['Hydro data', run.names.join('; '), '', 'HydroFileName', 'hydro_file_name', '', ''],
      ['Sulphide distribution', run.sulphide.name, '', 'HSTabName', 'hs_tab_name', 'HSForsmark', `${count(results[0].key.nHs, 'value')}, highest ${results[0].key.hsMax} M. ${run.sulphide.note || ''}`.trim()]];
    if (run.tables.some((t) => t.base)) settings.push(['Particles of a hole', ECCase.particlesText(run.kase.particles), '', '', '', '', 'Which of the particles of a DarcyTools table gives tw and F'], ['Holes in the layout', run.kase.totalHoles || 'as in the file', '', '', '', '', '']);
    if (run.kase.inflow) settings.push(['Inflow list', `${run.kase.inflow.name}: ${count(run.kase.inflow.ids.length, 'hole')}`, '', '', '', '', '']);
    for (const d of ECModel.PARAMS) settings.push([d.label, cell(p[d.key]), d.unit || '', d.xl || '', d.py || '', cell(d.def), d.desc || '']);
    out.push(['Case Settings', settings]);

    const key = [['Quantity', ...(many ? ['min', 'mean', 'max', ...run.names] : ['value'])]];
    for (const r of keyTable(run)) {
      if (r.group) key.push([r.group]);
      else if (!many) key.push([r.label, cell(r.values[0])]);
      else key.push([r.label, ...(r.min === null ? ['', '', ''] : [r.min, r.mean, r.max].map(cell)), ...r.values.map(cell)]);
    }
    out.push(['Key Outputs', key]);
    out.push(['Failure Data', failureSheet(run)]);
    const fresh = [['ID', 'F', 'tw', 'tFreshWater', 'DFN']];
    results.forEach((r, ri) => { for (let i = 0; i < r.n; i++) if (!r.columns.skip[i]) fresh.push([r.id[i], ...[r.columns.f[i], r.columns.tw[i], r.columns.tFresh[i]].map(cell), ri + 1]); });
    out.push(['FreshWater Times', fresh]);

    const from = [['Step', ...(many ? ['min', 'mean', 'max'] : ['positions']), 'Share of the step before', '']];
    for (const s of funnel(run)) from.push([s.label, ...(many ? [s.min, s.mean, s.max] : [s.mean]).map(cell), cell(s.share), s.why]);
    from.push([]);
    from.push(['Criterion', 'On', ...(many ? ['holes, min', 'holes, mean', 'holes, max', 'it alone, mean'] : ['holes', 'it alone']), 'Rejects when']);
    for (const c of rejection(run)) from.push([c.label, c.on ? 'on' : 'off', ...(many ? [c.holes.min, c.holes.mean, c.holes.max, c.alone.mean] : [c.holes.mean, c.alone.mean]).map(cell), c.test]);
    out.push(['Positions', from]);

    const times = atTimes(run, usualTimes(results[0].key.tLim));
    out.push(['Against Time', [['Time (yr)', 'Failed canisters, corrected mean', 'least', 'most', 'At the highest sulphide, mean', 'Advective positions, mean'],
      ...times.map((r) => [r.t, r.nFail.mean, r.nFail.min, r.nFail.max, r.nHighest.mean, r.nAdv.mean])]]);

    out.push(['Failure Times', [['Index', 'Realisation', 'ID', 'tFail (yr)', 'tAdv (yr)', 'tCorr (yr)', '[HS-] (M)', 'HS index', 'F (yr/m)', 'tw (yr)', 'q (m3/yr)', 'Edge'],
      ...table.map((r) => [r.index, run.names[r.dfn - 1], r.id, r.tFail, r.tAdv, r.tCorr, r.hs, r.hsIndex, cell(r.f), cell(r.tw), r.q, r.edge ? 'yes' : ''])]]);
    results.forEach((res, ri) => {
      const place = run.tables[ri].x ? run.tables[ri] : null;
      const rows = [[...HOLE_COLUMNS.map((c) => `${c.label}${c.unit ? ` (${c.unit})` : ''}`), ...(place ? ['x (m)', 'y (m)', 'z (m)'] : [])]];
      for (let i = 0; i < res.n; i++) rows.push([...HOLE_COLUMNS.map((c) => cell(c.get(res, i))), ...(place ? [place.x[i], place.y[i], place.z[i]].map(cell) : [])]);
      out.push([`Calc r${ri + 1}`, rows]);
    });
    out.push(['HSData', [['[HS-] (mol/L), descending'], ...Array.from(results[0].hs, (x) => [x])]]);
    return out;
  }

  return {
    KEY_OUTPUTS, keyTable, steps, funnel, CRITERIA, holds, rejection,
    usualTimes, atTimes, history, staircases, stops, stepAt, levels, explain, copper,
    FATES, fates, COLOURINGS, DISTRIBUTIONS, distributions, describe, curve,
    FAILURE_COLUMNS, HOLE_COLUMNS, HOLE_FILTERS, holeRows, sorted, cell, failureSheet, workbook,
  };
}));
