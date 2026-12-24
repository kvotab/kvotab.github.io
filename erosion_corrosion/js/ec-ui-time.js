/* ==========================================================================
   EROSION_CORROSION.HTML: AGAINST TIME

   How the counts build up to the assessment time: the failed canisters, the
   canisters that fail at the highest sulphide, and the advective positions,
   each in a panel with a scale of its own over the one time axis. The steps
   are where they are; under the chart are the numbers at chosen times.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, R, T, state, fmt, fmtYears, table } = F;

  const PANELS = [
    ['nFail', 'Failed canisters, corrected mean'],
    ['nHighest', 'Canisters that fail at the highest sulphide'],
    ['nAdv', 'Advective positions'],
  ];
  const few = (x) => fmt(x, 4);

  let last = { run: null, history: null };
  const history = () => { if (last.run !== state.run) last = { run: state.run, history: R.history(state.run) }; return last.history; };

  function timeFigure() {
    const none = F.nothing('how the counts build up with time');
    if (none) return { empty: none };
    const h = history();
    const { run, view: v } = state;
    const many = run.out.results.length > 1;
    const traces = [];
    const own = {};
    const annotations = [];
    const n = PANELS.length;
    const high = (1 - 0.07 * n) / n;                 // the 0.07 over each panel is for what it is
    const step = (o) => F.line({ ...o, xaxis: 'x', line: { shape: 'hv', ...o.line } });
    PANELS.forEach(([key, title], p) => {
      const c = h[key];
      const axis = p ? `y${p + 1}` : 'y';
      const top = 1 - p * (high + 0.07) - 0.07;
      own[p ? `yaxis${p + 1}` : 'yaxis'] = F.axis('', false, null, { domain: [Math.max(0, top - high), top], anchor: 'x', rangemode: 'tozero', nticks: 5, title: { text: '' } });
      annotations.push({ xref: 'paper', yref: 'paper', x: 0, y: top, yshift: 5, xanchor: 'left', yanchor: 'bottom', text: title, showarrow: false, font: { size: 12.5, color: F.ink('--text-primary') } });
      if (many && v.timeEach) c.each.forEach((e, ri) => traces.push(step({ x: e.x, y: e.y, yaxis: axis, name: F.plain(run.names[ri]), showlegend: false, hoverinfo: 'skip', line: { color: F.neutral(), width: 1 } })));
      const x = R.stops([c.x], v.timeLogX);
      const on = R.stepAt(c.x, x);
      const text = c.x.map((t, j) => `${few(c.mean[j])}${many ? ` (${few(c.min[j])} to ${few(c.max[j])})` : ''} from ${fmtYears(t)} years`);
      traces.push(step({ x, y: on.map((j) => c.mean[j]), yaxis: axis, name: title, showlegend: false, line: { color: F.color(0), width: 2.4 }, ...F.told(on.map((j) => text[j]), true) }));
    });
    const lim = h.tLim;
    const range = v.timeLogX ? [Math.log10(h.from), Math.log10(lim)] : [0, lim];
    const layout = F.layout({ x: F.timeAxis(v.timeLogX, range, { anchor: `y${n}` }), keep: `t|${v.timeLogX}`, extra: { ...own, annotations, margin: { l: 60, r: 18, t: 6, b: 48 }, hovermode: 'x' } });
    return { traces, layout };
  }

  /* ----------------------------------------------------------------------
     The numbers at chosen times
     ---------------------------------------------------------------------- */

  const year = () => state.run.kase.params.secPerYear;
  /** The times asked for, those in the field or each decade. */
  function times() {
    const own = state.view.timeAt.trim() ? T.values(T.noThousands(state.view.timeAt), 'yr', 200, year()) : null;
    return own && !own.error ? Array.from(own.values).filter((t) => t > 0) : R.usualTimes(state.run.out.results[0].key.tLim);
  }

  function timeAt(input) {
    const text = input.value.trim();
    const got = text ? T.values(T.noThousands(text), 'yr', 200, state.kase.params.secPerYear) : { error: '' };
    if (!F.taken(input, got.error)) return;
    state.view.timeAt = text;
    F.save();
    F.draw();
  }

  const at = () => R.atTimes(state.run, times());
  /** The table for a file: the numbers as they are. */
  function timeRows() {
    const many = state.run.out.results.length > 1;
    const head = ['Time (yr)', ...PANELS.flatMap(([, title]) => (many ? [`${title}${/mean$/.test(title) ? '' : ', mean'}`, 'min', 'max'] : [title]))];
    return [head, ...at().map((r) => [r.t, ...PANELS.flatMap(([key]) => { const s = r[key]; return many ? [s.mean, s.min, s.max] : [s.mean]; })])];
  }

  function drawTime() {
    const figure = timeFigure();
    const some = !figure.empty;
    $('ecTimeAll').hidden = !some;
    if (some) {
      const rows = at();
      const lim = state.run.out.results[0].key.tLim;
      const cell = (s) => el('span', {}, few(s.mean), s.max > s.min ? el('small', { text: ` ${few(s.min)}–${few(s.max)}` }) : null);
      $('ecTimeTable').replaceChildren(table(['years', ...PANELS.map((p) => p[1].toLowerCase())], rows.map((r) => ({ cls: r.t === lim ? 'total' : null, cells: [fmtYears(r.t), ...PANELS.map(([key]) => cell(r[key]))] })), { caption: 'The counts at chosen times', text: [] }),
        ...(rows.some((r) => r.t > lim) ? [el('p', { class: 'ec-muted', text: `The run ends at ${fmtYears(lim)} years: the counts after that are those at its end.` })] : []));
    }
    F.show('ecChartTime', figure);
  }

  Object.assign(F, { drawTime, timeFigure, timeAt, timeRows });
}(window.EC));
