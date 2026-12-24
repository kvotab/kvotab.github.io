/* ==========================================================================
   EROSION_CORROSION.HTML: DISTRIBUTIONS

   The cumulative distributions over the deposition holes that the workbook
   plots, with its reference lines, and those of what goes in: the travel
   time, the transport resistance, the sulphide. Under the chart are the
   percentiles, and how many holes lie before or beyond each line.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, R, T, state, fmt, fmtYears, count } = F;

  const pct = (x) => T.pct(x);
  const isTime = (which) => which === 'tAdv' || which === 'tFail' || which === 'tw';
  /** A value in words: a time in whole years, but for the short ones among the travel times. */
  const words = (which, x) => (isTime(which) && x >= 100 ? fmtYears(x) : fmt(x));

  /** The realisations that are shown: all of them, or the one chosen. */
  function reals() {
    const real = F.realOf(state.view.distReal, true);
    return real === 'all' ? state.run.out.results.map((_, i) => i) : [Number(real)];
  }
  /** What is shown, { which, d, exceed }. */
  const shown = () => ({ which: state.view.distWhich, d: R.distributions(state.run, state.view.distWhich, reals()), exceed: state.view.distExceed });

  /* A colour for each quantity of the chart; the same after rejection is
     dashed in that colour. */
  function looks(series) {
    const names = [];
    return series.map((s) => {
      const base = s.name.replace(/, (all deposition holes|after rejection)$/, '');
      if (!names.includes(base)) names.push(base);
      return { color: F.color(names.indexOf(base)), dash: /, after rejection$/.test(s.name) ? 'dash' : 'solid' };
    });
  }

  function distFigure() {
    const none = F.nothing('the distributions over the deposition holes');
    if (none) return { empty: none };
    const { which, d, exceed } = shown();
    const logY = state.view.distLogY;
    const look = looks(d.series);
    const what = d.of || 'holes';
    const traces = [];
    let lo = Infinity;
    let hi = -Infinity;
    let least = 1;
    d.series.forEach((s, i) => {
      const e = R.curve(s.values, { exceed, none: d.none });
      if (!e.x.length) return;
      lo = Math.min(lo, e.x[0]);
      hi = Math.max(hi, e.x[e.x.length - 1]);
      least = Math.min(least, e.y[exceed ? e.y.length - 1 : 0]);
      traces.push(F.line({ x: e.x, y: e.y, name: F.plain(s.name), line: { color: look[i].color, dash: look[i].dash }, ...F.told(e.y.map((y, j) => `${pct(y)} at or ${exceed ? 'above' : 'below'} ${words(which, e.x[j])}`), d.series.length === 1) }));
    });
    if (!traces.length) return { empty: which === 'tw' || which === 'f' ? 'The hydro data have no numbers of this.' : 'No hole has a value of this above zero.' };
    // the lines are in sight, where that does not leave the curves in a corner
    for (const l of d.lines) { if (l.x < lo && l.x > lo / 1000) lo = l.x; if (l.x > hi && l.x < hi * 1000) hi = l.x; }
    const pad = 0.03 * Math.max(1, Math.log10(hi / lo));
    const range = [Math.log10(lo) - pad, Math.log10(hi) + pad];
    const down = d.lines.filter((l) => Math.log10(l.x) > range[0] && Math.log10(l.x) < range[1]).map((l) => ({ x: l.x, dash: l.dash === 'dash' ? 'dash' : 'dot', text: l.label }));
    const y = F.axis(`share of ${d.of ? `the ${what}` : d.none === 'out' ? 'the holes with one' : 'all holes'} at or ${exceed ? 'above' : 'below'}`, logY, logY ? [Math.log10(least) - 0.05, 0.02] : null, logY ? {} : { tickformat: '.0%', rangemode: exceed || d.none !== 'low' ? 'tozero' : 'normal' });
    return { traces, layout: F.layout({ x: F.axis(d.xLabel, true, range, isTime(which) ? { hoverformat: which === 'tw' ? ',.4~r' : ',.0f' } : {}), y, keep: `d|${which}|${exceed}|${logY}`, down, extra: { margin: { l: 70, r: 18, t: 30, b: 48 } } }) };
  }

  /** The percentiles of each curve, and what lies before or beyond the lines: { head, rows, about }. */
  function distRows() {
    const { which, d } = shown();
    const f = (x) => (x < 1e6 ? words(which, x) : fmt(Number(x.toPrecision(3)), 3));
    const some = (n, of) => `${n.toLocaleString('en')} (${pct(of ? n / of : 0)})`;
    const line = (l) => `${l.label.charAt(0).toLowerCase()}${l.label.slice(1).replace(/(: | \().*/, '')}`;      // without what explains it, which the chart has
    return {
      head: [d.of ? 'number' : 'holes with one', 'least', '5 %', 'median', '95 %', 'most', ...d.lines.map((l) => ({ text: `${d.none === 'never' ? 'before' : 'beyond'} ${line(l)}`, cls: 'wrap' }))],
      rows: d.series.map((s) => { const q = R.describe(s.values, d.lines); return { name: s.name, q, cells: [some(q.n, q.of), ...[q.min, q.p5, q.p50, q.p95, q.max].map((x) => (x === null ? '–' : f(x))), ...(d.none === 'never' ? q.before : q.beyond).map((n) => some(n, q.of))] }; }),
    };
  }

  function drawDist() {
    F.fillSelect($('ecDistWhich'), R.DISTRIBUTIONS, state.view.distWhich);
    const figure = distFigure();
    const some = !figure.empty;
    $('ecDistNote').textContent = '';
    if (state.run) {
      F.realChoice($('ecDistReal'), F.realOf(state.view.distReal, true), 'all, pooled');
      if (state.view.distWhich === 'hs') $('ecDistRealBox').hidden = true;     // the same in every one
    }
    if (some) {
      const { d } = shown();
      const look = looks(d.series);
      const { head, rows } = distRows();
      F.legend($('ecDistTable'), d.title, head, rows.map((r, i) => ({ id: `s${i}`, name: r.name, ...look[i], cells: r.cells })));
      const all = `all ${count(d.series[0].values.length, 'hole')}${reals().length > 1 ? ` of ${reals().length} realisations` : ''}`;
      if (!d.of) {
        $('ecDistNote').textContent = d.none === 'out' ? `Each curve is of the holes that have a value, of ${all}: the hydro data give none for the others.`
          : d.none === 'never' ? `The shares are of ${all}. One that is rejected, or that no flowing fracture cuts, never comes to this: the curve ends at the share of the others.`
            : `The shares are of ${all}. A hole without a flowing fracture has no value, nor has one in a deformation zone, nor a rejected one after rejection: a curve starts where those end.`;
      }
    } else $('ecDistTable').hidden = true;
    F.show('ecChartDist', figure);
  }

  /** The curves for a file, a pair of columns for each: every value, and its share. */
  function distFile() {
    const { d, exceed } = shown();
    const all = d.series.map((s) => R.curve(s.values, { exceed, none: d.none, most: Infinity }));
    const rows = [d.series.flatMap((s) => [`${s.name}: ${d.xLabel}`, `share at or ${exceed ? 'above' : 'below'}`])];
    for (let j = 0; j < Math.max(...all.map((e) => e.x.length)); j++) rows.push(all.flatMap((e) => (j < e.x.length ? [e.x[j], e.y[j]] : ['', ''])));
    return rows;
  }

  Object.assign(F, { drawDist, distFigure, distFile });
}(window.EC));
