/* ==========================================================================
   FARF31.HTML: THE CHARTS

   What every chart of the page shares (a colour for each nuclide, the axes,
   the range a log axis starts with, a chart that fills its place, a legend
   that is a table), and the three charts of the case itself: the release,
   the unit responses, and what enters the tube.

   A figure is made by a function that returns { traces, layout }, or
   { empty } with the words to show in its place, so that the same function
   makes the picture that is saved.
   ========================================================================== */
/* global Plotly */
(function (F) {
  'use strict';

  const { $, el, M, C, R: RES, T, state, fmt } = F;

  /* ----------------------------------------------------------------------
     A colour for each nuclide: it keeps the one it has got for as long as it
     is in the case, whatever is added, moved or taken out around it. One that
     is only in the run before has a colour of its own too, but gives it up
     where the case would else need dashes
     ---------------------------------------------------------------------- */

  const slots = new Map();
  function giveColors() {
    const kase = state.kase.nuclides.map((n) => n.name.toUpperCase()), drawn = (state.result ? state.result.names : []).map((n) => n.toUpperCase());
    const free = (names) => { const used = new Set([...names].map((n) => slots.get(n))); let q = 0; while (used.has(q)) q++; return q; };
    for (const name of [...slots.keys()]) if (!kase.includes(name) && !drawn.includes(name)) slots.delete(name);
    for (const name of kase) {
      if (slots.has(name)) continue;
      let q = free(slots.keys());
      if (F.beyond(q)) {
        q = free(kase);
        for (const n of drawn) if (slots.get(n) === q) slots.delete(n);
      }
      slots.set(name, q);
    }
    for (const name of drawn) if (!slots.has(name)) slots.set(name, free(slots.keys()));
  }
  const slotOf = (name) => slots.get(String(name).toUpperCase()) || 0;
  const colorOf = (name) => F.color(slotOf(name));
  /** The dashes of a nuclide's line: none for the first eight. */
  const dashOf = (name) => (F.beyond(slotOf(name)) ? 'longdash' : 'solid');
  const sumColor = () => F.ink('--text-primary');

  /* ----------------------------------------------------------------------
     What the charts have in common
     ---------------------------------------------------------------------- */

  const touch = window.matchMedia('(pointer: coarse)');
  const NO_PLOTLY = 'The chart library (Plotly) did not load; the Table and the Summary have the numbers.';
  const have = () => typeof Plotly !== 'undefined';
  const plain = (s) => String(s).replace(/[<>&"]/g, '');
  const rate = (u) => RES.UNITS[u].rate;

  /* A chart fills its place, whatever changes the size of that. */
  const fit = (box) => { if (box.data && box.offsetParent) Plotly.Plots.resize(box); };   // and mark() with it, by plotly_relayout
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver((all) => requestAnimationFrame(() => { for (const e of all) fit(e.target); })) : null;
  const watched = new WeakSet();

  /* ----------------------------------------------------------------------
     What is written along a log axis: powers of ten where it spans many,
     1, 2 and 5 of each where it spans few, plain steps where it is within
     one. The part that is looked at decides, so a chart that is zoomed gets
     them anew.
     ---------------------------------------------------------------------- */

  const power = (q) => (q === 0 ? '1' : q === 1 ? '10' : `10<sup>${q < 0 ? '−' : ''}${Math.abs(q)}</sup>`);
  function inWords(v) {
    const q = Math.floor(Math.log10(v) + 1e-9), m = Number((v / 10 ** q).toPrecision(5));
    return q >= -3 && q < 5 ? String(Number(v.toPrecision(5))) : m === 1 ? power(q) : `${m}·${power(q)}`;
  }

  /** The marks from 10^a to 10^b, `most` of them at the most. */
  function logTicks(a, b, most = 10) {
    const span = b - a, vals = [], small = [], inside = (v) => { const x = Math.log10(v); return x >= a - 1e-9 && x <= b + 1e-9; };
    if (span > 2.3) {
      const step = Math.ceil(span / most);
      for (let q = Math.ceil(a / step - 1e-9) * step; q <= b + 1e-9; q += step) vals.push(q);
      for (let q = Math.floor(a); q <= b; q++) if (step > 1) { if (q % step) small.push(10 ** q); } else if (span < 7) for (let m = 2; m < 10; m++) small.push(m * 10 ** q);
      return { tickvals: vals.map((q) => 10 ** q), ticktext: vals.map(power), small: small.filter(inside) };
    }
    if (span > 0.8) {
      const each = span * 3 > most ? [1, 3] : [1, 2, 5];
      for (let q = Math.floor(a); q <= b; q++) for (let m = 1; m < 10; m++) (each.includes(m) ? vals : small).push(m * 10 ** q);
    } else {
      const lo = 10 ** a, hi = 10 ** b, rough = (hi - lo) / Math.min(most, 6), p = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 5, 10].find((m) => m * p >= rough) * p;
      for (let k = Math.ceil(lo / step); k * step <= hi; k++) vals.push(k * step);
    }
    const got = vals.filter(inside);
    return { tickvals: got, ticktext: got.map(inWords), small: small.filter(inside) };
  }

  /** The marks of a chart's log axes, for what is seen of them now. */
  function mark(box) {
    const change = {};
    for (const [name, px] of [['xaxis', 78], ['yaxis', 34]]) {
      const ax = box.layout[name];
      if (!ax || ax.type !== 'log' || !ax.range) continue;
      const long = name === 'xaxis' ? box.clientWidth - 82 : box.clientHeight - 70, t = logTicks(...ax.range.slice().sort((p, q) => p - q), Math.max(3, Math.floor(long / px)));
      if (JSON.stringify(ax.tickvals) === JSON.stringify(t.tickvals)) continue;
      Object.assign(change, { [`${name}.tickmode`]: 'array', [`${name}.tickvals`]: t.tickvals, [`${name}.ticktext`]: t.ticktext, [`${name}.minor.tickmode`]: 'array', [`${name}.minor.tickvals`]: t.small });
    }
    if (Object.keys(change).length) Plotly.relayout(box, change);
  }

  /* ----------------------------------------------------------------------
     A chart that is zoomed stays so while the case is changed: what was
     dragged up is kept here and put into the next figure, for as long as
     that shows the same thing (layout.uirevision). A double-click goes back
     to the whole, and so does the button that stands in it until then.
     ---------------------------------------------------------------------- */

  const AXES = ['xaxis', 'yaxis'];

  function zoomed(box, change) {
    for (const name of AXES) if (`${name}.range[0]` in change) box.zoom = { ...(box.zoom || {}), keep: box.layout.uirevision, [name]: box.layout[name].range.slice() };
    wayBack(box);
    mark(box);
  }
  function wayBack(box) {
    let b = box.querySelector('.f31-whole');
    if (!b) box.append(b = el('button', { type: 'button', class: 'f31-btn secondary small f31-whole', text: 'Whole chart', on: { click: () => whole(box) } }));
    b.hidden = !box.zoom;
  }
  function whole(box) {
    box.zoom = null;
    wayBack(box);
    const change = {};
    for (const name of AXES) if (box.whole[name]) change[`${name}.range`] = box.whole[name].slice(); else change[`${name}.autorange`] = true;
    Plotly.relayout(box, change).then(() => mark(box));
  }

  let config = null;
  const configOf = () => config || (config = {
    displaylogo: false, doubleClick: false, showTips: false, modeBarButtonsToRemove: ['toImage', 'select2d', 'lasso2d', 'autoScale2d', 'resetScale2d'],
    modeBarButtonsToAdd: [{ name: 'whole', title: 'The whole chart', icon: Plotly.Icons.home, click: whole }],
  });

  /** Draw a figure in the chart `id`, or its words where it has none. The
      chart takes the height that is left, and measures it as it is drawn: so
      what stands under it comes first, or it lies over that for a moment. */
  function show(id, figure) {
    const box = $(id), words = $(`${id}Empty`), empty = have() ? figure.empty : NO_PLOTLY;
    box.hidden = !!empty;
    words.hidden = !empty;
    if (empty) { words.replaceChildren(...[].concat(empty)); return false; }
    const to = figure.layout, zoom = box.zoom && box.zoom.keep === to.uirevision ? box.zoom : null;
    box.whole = Object.fromEntries(AXES.map((name) => [name, to[name].range && to[name].range.slice()]));   // copies: a zoom is written into the figure's own
    box.zoom = zoom;
    if (zoom) for (const name of AXES) if (zoom[name]) { to[name].range = zoom[name].slice(); to[name].autorange = false; }
    F.settle();
    if (F.forPaper()) { to.width = box.clientWidth; to.height = box.clientHeight; } else to.autosize = true;   // without either it keeps the size it had
    Plotly.react(box, figure.traces, to, configOf());
    if (!watched.has(box)) {
      watched.add(box);
      box.on('plotly_relayout', (change) => zoomed(box, change || {}));
      box.on('plotly_doubleclick', () => whole(box));
      if (sizes) sizes.observe(box);
    }
    wayBack(box);
    mark(box);
    return true;
  }

  /** What is said of the points under the pointer: their values, written as
      the tables write them, or what `say(value, q)` makes of them. `alone`:
      without the name of the line beside it. */
  const told = (values, say = (v) => fmt(v), alone = false) => ({ text: values.map((v, q) => say(v, q)), hovertemplate: alone ? '%{text}<extra></extra>' : '%{text}' });

  /** The points of a line that its axes can show. */
  function xy(ts, vs, logX, logY) {
    const x = [], y = [];
    for (let k = 0; k < ts.length; k++) if ((!logX || ts[k] > 0) && (!logY || vs[k] > 0)) { x.push(ts[k]); y.push(vs[k]); }
    return { x, y };
  }

  /** Where a log axis of rates begins and ends, in powers of ten: from half a
      decade above the highest of the lines' tops to three decades under the
      lowest of them, but never less than six decades nor more than twelve. */
  function logSpan(tops) {
    const t = tops.filter((v) => v > 0 && Number.isFinite(v));
    if (!t.length) return null;
    const top = Math.ceil(Math.log10(Math.max(...t)) + 0.3);
    return [Math.max(top - 12, Math.min(top - 6, Math.floor(Math.log10(Math.min(...t))) - 3)), top];
  }

  /** The times between which some line is seen above `floor`. */
  function seen(lines, floor) {
    let lo = Infinity, hi = -Infinity;
    for (const { x, y } of lines) for (let k = 0; k < x.length; k++) if (y[k] >= floor) { if (x[k] < lo) lo = x[k]; if (x[k] > hi) hi = x[k]; }
    return lo < hi ? [lo, hi] : null;
  }

  /** An axis. The marks of a log one with a range are given with it, for a
      picture; on the page mark() sees to them. */
  function axis(title, log, range) {
    const grid = F.ink('--border-color'), t = log && range ? logTicks(range[0], range[1]) : null;
    return {
      title: { text: title, font: { size: 12 }, standoff: 10 }, type: log ? 'log' : 'linear', exponentformat: 'power', showexponent: 'all', hoverformat: '.4~g',
      gridcolor: grid, linecolor: grid, tickcolor: grid, zeroline: false, automargin: true,
      ...(range ? { range } : { autorange: true }),
      ...(log ? { minor: { ticks: 'outside', ticklen: 3, tickcolor: grid, ...(t ? { tickmode: 'array', tickvals: t.small } : {}) }, ...(t ? { tickmode: 'array', tickvals: t.tickvals, ticktext: t.ticktext } : {}) } : {}),
    };
  }

  /**
   * A layout. A line across or down the chart is { x or y, text }, on the
   * axis given; `keep` is what must be the same for a zoom to be kept.
   */
  function layout({ x, y, keep, across = null, down = null, extra = {} }) {
    const ink = F.ink('--text-primary'), soft = F.ink('--text-secondary'), at = (v, log) => (log ? Math.log10(v) : v);
    const shapes = [], annotations = [];
    const line = (o) => shapes.push({ type: 'line', layer: 'below', line: { color: soft, width: 1.5, dash: 'dash' }, ...o });
    if (across) {
      line({ xref: 'paper', x0: 0, x1: 1, y0: across.y, y1: across.y });
      annotations.push({ xref: 'paper', x: 1, xanchor: 'right', y: at(across.y, y.type === 'log'), yanchor: 'bottom', text: plain(across.text), showarrow: false, font: { size: 11, color: soft } });
    }
    if (down) {
      line({ yref: 'paper', y0: 0, y1: 1, x0: down.x, x1: down.x, line: { color: soft, width: 1.5, dash: 'dot' } });
      annotations.push({ yref: 'paper', y: 1, yanchor: 'bottom', x: at(down.x, x.type === 'log'), text: plain(down.text), showarrow: false, font: { size: 11, color: soft } });
    }
    return {
      margin: { l: 64, r: 18, t: 22, b: 48 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: ink, size: 12, family: '"IBM Plex Sans", system-ui, sans-serif' }, showlegend: false, hovermode: 'x unified',
      // a finger on a chart scrolls the page, until the magnifying glass is pressed
      dragmode: touch.matches ? false : 'zoom', modebar: { bgcolor: 'rgba(0,0,0,0)', color: F.ink('--text-muted'), activecolor: ink },
      hoverlabel: { bgcolor: F.ink('--bg-surface'), bordercolor: F.ink('--border-color'), font: { color: ink, size: 12 } },
      xaxis: x, yaxis: y, shapes, annotations, uirevision: keep, ...extra,
    };
  }

  /* A line has all its points: Plotly leaves out the ones it thinks are not
     seen, which shows when the chart is zoomed or made larger. */
  const line = (o) => ({ type: 'scatter', mode: 'lines', ...o, line: { width: 2, simplify: false, ...o.line } });

  /**
   * A release series as a log time axis can draw it. The axis cannot reach
   * t = 0, so the part of the series before `x0` is not dropped (which left a
   * release starting at 0 as nothing but its last step) but replaced by the
   * series' own value at x0, where the line then starts. That added point is
   * flagged, third element true. Points at or after x0 are kept as they are.
   */
  function fromLeftEdge(s, x0) {
    const out = [];
    let prev = null;
    for (const p of s) {
      if (p[0] < x0) { prev = p; continue; }
      if (prev && !out.length && p[0] > x0) {
        const [t0, v0] = prev, [t1, v1] = p;
        out.push([x0, v0 + (v1 - v0) * (x0 - t0) / (t1 - t0), true]);
      }
      out.push(p);
    }
    return out;
  }

  /** Where a log time axis starts for release series: the earliest time drawn
      otherwise, or two decades before the series' first time after 0. */
  function leftEdge(series, others = Infinity) {
    let first = Infinity;
    for (const s of series) for (const [t] of s) if (t > 0 && t < first) first = t;
    return Math.min(others, first / 100);
  }

  /* What is said of a line whose top lies under the end of a log axis. That end goes with the highest line that is ticked,
     but no line is ever under it that would not be with all of them ticked. Those lines have the room for the words at all
     times, said or not, so that nothing in a list moves at a tick. */
  const BELOW = ' (below the chart)';
  function sayBelow(small, said, room) {
    small.textContent = said ? BELOW : '';
    if (room) small.dataset.room = BELOW; else delete small.dataset.room;
  }
  /** What lies below the chart that `figure` makes, and what would with nothing `hidden`. */
  function belowOf(fig, figure, hidden) {
    const below = fig.below || [];
    return { below, room: Object.keys(hidden).length ? figure(() => true).below || [] : below };
  }

  /* ----------------------------------------------------------------------
     A legend that is a table: which line is which, what is read off it, and
     a tick to draw it or not
     ---------------------------------------------------------------------- */

  /**
   * @param {Element} box
   * @param {Array<string|{text, title}>} head  of the columns after the name
   * @param {Array<{id, name, below, room, color, dash, on, set, cells}>} rows
   *   `set(on)` is called when the tick is changed; without it there is
   *   none. `below` and `room`: see sayBelow
   */
  function legend(box, caption, head, rows) {
    box.hidden = !rows.length;
    const shape = JSON.stringify([caption, head.map((h) => h.text || h), rows.map((r) => [r.id, !!r.set, r.name])]);
    if (box.dataset.shape !== shape) {   // else only what is in the cells changes, and nothing is redrawn under a press
      box.dataset.shape = shape;
      box.replaceChildren(F.table([caption, ...head], rows.map((r) => {
        const box1 = r.set ? el('input', { type: 'checkbox', on: { change: (ev) => r.set(ev.target.checked) } }) : null;
        const name = el('span', {}, r.name, el('small'));
        return { cells: [r.set ? el('label', { class: 'f31-key' }, box1, el('i'), name) : el('span', { class: 'f31-key' }, el('i'), name), ...r.cells.map(() => '')] };
      }), { caption: 'The lines of the chart, and what is read off them' }));
    }
    box.querySelectorAll('tbody tr').forEach((tr, q) => {
      const r = rows[q], tick = tr.querySelector('th input');
      if (tick) tick.checked = r.on;
      tr.classList.toggle('off', !!r.set && !r.on);
      tr.querySelector('i').replaceChildren(F.key(r.color, r.dash));
      sayBelow(tr.querySelector('small'), r.below, r.room);
      tr.querySelectorAll('td').forEach((td, c) => { const v = r.cells[c]; if (v instanceof Node) { if (td.firstChild !== v) td.replaceChildren(v); } else if (td.textContent !== v) td.textContent = v; });
    });
  }

  /* ----------------------------------------------------------------------
     The release
     ---------------------------------------------------------------------- */

  /** Sv/Bq for each nuclide of a run, null where none is given. */
  const factorsOf = (R) => R.kase.nuclides.map((n) => n.factor);   // null where there is none
  const LINE = { mol: 'lineMol', bq: 'lineBq', sv: 'lineSv' };

  /** "1,4e-5 the limit" is a line at 1.4e-5 with that name. */
  function lineOf(text) {
    const m = String(text).trim().match(/^(\S+)\s*(.*)$/), y = m ? T.number(m[1]) : NaN;
    return y > 0 ? { y, text: m[2] || fmt(y) } : null;
  }
  const readAt = () => { const q = T.quantity(state.view.readAt, 'time'); return q.value > 0 ? q.value : null; };

  const noFactor = () => ['No nuclide of the case has a factor (Sv/Bq). ', el('button', { type: 'button', class: 'f31-btn secondary small', text: 'Give them on the Input tab', on: { click: () => F.showTab('input') } })];

  function releaseFigure(ticked = (name) => !state.hiddenNuclides[name]) {
    const R = state.result, v = state.view, u = v.units, all = v.amounts === 'released', sum = v.sum && u !== 'mol';
    if (!R) return { empty: C.modelInput(state.kase).error || 'Run the model to draw the release from the stream tube.' };
    if (R.empty) return { empty: 'The output is empty: the travel time is negative.' };
    const factors = factorsOf(R);
    if (u === 'sv' && !RES.inTotal(R, 'sv', factors).length) return { empty: noFactor() };
    const unit = all ? RES.UNITS[u].amount : rate(u), traces = [], lines = [], tops = [], topOf = new Map();
    const add = (Q, f, name, o, count) => {   // a run's line of one nuclide, or of the sum
      const y0 = name === '*sum' ? RES.total(Q, u, f) : RES.column(Q, Q.names.indexOf(name), u, f);
      if (!y0) return;
      const p = xy(Q.times, all ? RES.cumulative(Q.times, y0) : y0, v.logX, v.logY);
      if (!p.x.length) return;
      if (count) { const top = p.y.reduce((a, b) => Math.max(a, b), 0); lines.push(p); tops.push(top); topOf.set(name, top); }
      traces.push(line({ ...p, ...(count ? told(p.y) : {}), ...o }));
    };
    const drawn = R.names.filter(ticked);
    const before = v.showPrev ? state.previous : null;
    if (before) {
      const f = factorsOf(before);
      for (const name of drawn) if (before.names.includes(name)) add(before, f, name, { name: `${plain(name)}, the run before`, showlegend: false, hoverinfo: 'skip', opacity: 0.4, line: { color: colorOf(name), width: 1.4, dash: dashOf(name) } });
      if (sum) add(before, f, '*sum', { name: 'sum, the run before', showlegend: false, hoverinfo: 'skip', opacity: 0.4, line: { color: sumColor(), width: 1.4 } });
    }
    for (const name of drawn) add(R, factors, name, { name: plain(name), line: { color: colorOf(name), dash: dashOf(name) } }, true);
    if (sum && ticked('*sum')) add(R, factors, '*sum', { name: 'sum', line: { color: sumColor(), width: 2.4 } }, true);

    // The files read and the releases into the tube are on the chart too, so
    // its axes are laid out from their values as well as from the release.
    const marks = [], into = [], per = (i) => RES.scale(R, i, u, factors);
    const refs = v.showRef && !all ? state.refs.filter((r) => r.kind === 'release') : [];
    refs.forEach((ref, q) => R.names.forEach((name, i) => {
      const pts = ref.data[F.IO.plainName(name)], f = per(i);
      if (!pts || f === null || !ticked(name)) return;
      const p = xy(pts.map((a) => a[0]), pts.map((a) => (u === 'bq' && a[2] !== undefined ? a[2] : a[1] * f)), v.logX, v.logY);
      if (!p.x.length) return;
      lines.push(p); tops.push(p.y.reduce((a, b) => Math.max(a, b), 0));
      marks.push({ type: 'scatter', mode: 'markers', ...p, name: `${plain(name)}, ${plain(ref.name)}`, marker: { color: colorOf(name), size: 6, symbol: ['circle-open', 'square-open', 'diamond-open', 'triangle-up-open'][q % 4] }, ...told(p.y) });
    }));
    if (v.showInput && !all) {
      let first = Infinity;
      for (const p of lines) for (const t of p.x) if (t > 0 && t < first) first = t;
      const x0 = v.logX ? leftEdge(drawn.map((name) => R.input.series[name] || []), first) : 0;
      for (const name of drawn) {
        const s = R.input.series[name], f = per(R.names.indexOf(name));
        if (!s || !(f > 0)) continue;
        const pts = (v.logX ? fromLeftEdge(s, x0) : s).map(([t, y]) => [t, y * f]);
        if (!pts.some(([, y]) => y > 0)) continue;
        tops.push(pts.reduce((a, p) => Math.max(a, p[1]), 0));
        into.push({ name, pts });
      }
    }
    if (!lines.length && !into.length) {
      if (!drawn.length) return { empty: 'No nuclide is ticked in the table below.' };
      // in Bq/a a stable nuclide has no activity: say so rather than 'zero'
      const stable = u !== 'mol' && R.thalf.some((th) => !Number.isFinite(th)) && R.out.some((o) => o.some((y) => y > 0));
      return { empty: stable ? `Every release is zero in ${rate(u)}: a stable nuclide has no activity. Choose mol/a to see it.` : 'Every release is zero.' };
    }
    const span = v.logY ? logSpan(tops) : null, floor = span ? 10 ** span[0] : 1e-3 * Math.max(...tops);
    // A log axis has no zero: a release into the tube that steps to or from
    // zero is drawn a decade below the axis, so its edges run off the bottom
    // rather than the pulse floating; hovering still reads the value itself.
    for (const { name, pts } of into) {
      const p = { x: pts.map((a) => a[0]), y: pts.map((a) => (v.logY && !(a[1] > 0) ? 10 ** (span[0] - 1) : a[1])) };
      lines.push(p);
      traces.push(line({ ...p, ...told(pts.map((a) => a[1])), name: `${plain(name)} into the tube`, line: { color: colorOf(name), width: 1.5, dash: '7px,4px' } }));
    }
    traces.push(...marks);
    let xr = seen(lines, floor);
    if (xr) { const pad = v.logX ? 0.02 * Math.log10(xr[1] / xr[0]) : 0.02 * (xr[1] - xr[0]); xr = v.logX ? [Math.log10(xr[0]) - pad, Math.log10(xr[1]) + pad] : [Math.min(0, xr[0]), xr[1] + pad]; }
    const t = readAt(), limit = all ? null : lineOf(v[LINE[u]]);
    if (span && limit) { const q = Math.log10(limit.y); if (q > span[1] - 0.3) span[1] = Math.ceil(q + 0.3); else if (q < span[0]) span[0] = Math.max(span[1] - 14, Math.floor(q)); }
    const y = axis(all ? `released until then (${unit})` : `release (${unit})`, v.logY, span);
    if (!v.logY) y.rangemode = 'tozero';
    const below = span ? [...topOf].filter(([, top]) => top < 10 ** span[0]).map(([name]) => name) : [];
    return { below, traces, layout: layout({ x: axis('time (a)', v.logX, xr), y, keep: `${u}|${v.amounts}|${v.logX}|${v.logY}|${F.caseNo()}`, across: limit, down: t === null ? null : { x: t, text: `${fmt(t)} a` } }) };
  }

  function drawRelease() {
    const R = state.result, v = state.view, u = v.units, box = $('f31Line');
    F.putField(box, v[LINE[u]], box.dataset.unit !== u);   // each unit has a line of its own
    box.dataset.unit = u;
    box.disabled = v.amounts === 'released';
    $('f31LineUnit').textContent = rate(u);
    F.fieldError(box, v[LINE[u]].trim() && !lineOf(v[LINE[u]]) ? 'A number above 0, and a name after it if it is to have one' : '');
    F.fieldError($('f31ReadAt'), v.readAt.trim() && readAt() === null ? 'A time above 0, in years or with its unit (“100 ka”)' : '');
    $('f31Sum').disabled = u === 'mol';
    const refs = state.refs.filter((r) => r.kind === 'release');
    $('f31RefToggle').hidden = !refs.length;
    $('f31RefName').textContent = refs.length === 1 ? refs[0].name : `${refs.length} files`;
    $('f31PrevToggle').hidden = !state.previous;
    const fig = releaseFigure();
    drawReleaseLegend(R, u, belowOf(fig, releaseFigure, state.hiddenNuclides));
    drawRefNote(refs);
    show('f31ChartRelease', fig);
  }

  function drawReleaseLegend(R, u, { below, room }) {
    const box = $('f31Figures');
    if (!R || R.empty) { legend(box, 'nuclide', [], []); return; }
    const factors = factorsOf(R), v = state.view, t = readAt(), sum = v.sum && u !== 'mol', amount = RES.UNITS[u].amount;
    const prev = v.showPrev ? state.previous : null, pf = prev ? factorsOf(prev) : null;
    const rows = RES.figures(R, factors).map((q) => {
      const f = RES.scale(R, q.i, u, factors), was = prev && !prev.empty ? prev.names.indexOf(q.name) : -1, pw = was >= 0 ? RES.scale(prev, was, u, pf) : null;
      const cell = (x) => (f === null ? '–' : fmt(x * f));
      return {
        id: q.name, name: q.name, below: below.includes(q.name), room: room.includes(q.name), color: colorOf(q.name), dash: dashOf(q.name), on: !state.hiddenNuclides[q.name], set: (on) => hide(q.name, on),
        cells: [cell(q.mol), fmt(q.t), cell(q.released), q.entered === null ? '–' : cell(q.entered), ...(t === null ? [] : [cell(RES.valueAt(R, q.i, t))]),
          ...(prev ? [was < 0 || !(prev.peaks[was].rate * pw > 0) || f === null ? '–' : `× ${fmt((q.mol * f) / (prev.peaks[was].rate * pw), 3)}`] : [])],
      };
    });
    if (sum && RES.inTotal(R, u, factors).length) {
      const pk = RES.totalPeak(R, u, factors), y = RES.total(R, u, factors), c = RES.cumulative(R.times, y), was = prev ? RES.totalPeak(prev, u, pf) : null;
      const came = RES.figures(R, factors).reduce((s, q) => s + (q.entered || 0) * (RES.scale(R, q.i, u, factors) || 0), 0);
      rows.push({
        id: '*sum', name: 'sum', color: sumColor(), dash: 'solid', on: !state.hiddenNuclides['*sum'], set: (on) => hide('*sum', on),
        cells: [fmt(pk.rate), fmt(pk.t), fmt(c[c.length - 1]), fmt(came), ...(t === null ? [] : [fmt(RES.totalAt(R, t, u, factors))]), ...(prev ? [was && was.rate > 0 ? `× ${fmt(pk.rate / was.rate, 3)}` : '–'] : [])],
      });
    }
    legend(box, 'nuclide', [`peak (${rate(u)})`, 'peak at (a)', { text: `released (${amount})`, title: 'All that leaves the tube until the last output time' }, { text: `entered (${amount})`, title: 'All that enters the tube' },
      ...(t === null ? [] : [`at ${fmt(t)} a (${rate(u)})`]), ...(prev ? [{ text: 'peak now / before', title: 'The peak over the peak of the run before' }] : [])], rows);
  }

  function hide(name, on) {
    if (on) delete state.hiddenNuclides[name]; else state.hiddenNuclides[name] = true;
    F.save();
    F.draw();
  }

  /** How far the files read are from the release, a line each. */
  function drawRefNote(refs) {
    $('f31RefNote').replaceChildren(...refs.filter((r) => r.comparison).map((r) => {
      const rows = r.comparison, some = rows.filter((q) => q.used);
      if (!rows.length) return el('li', { text: `${r.name} has no nuclide of this case.` });
      return el('li', { text: `Against ${r.name}, the largest relative difference over values above 1e-6 of each peak: ${some.map((q) => `${q.name} ${fmt(q.w6, 3)} (at ${fmt(q.t6)} a)`).join(', ') || 'nothing above zero to compare'}.` });
    }));
  }

  /* ----------------------------------------------------------------------
     The unit responses
     ---------------------------------------------------------------------- */

  const DASH = ['solid', 'dash', 'dot', 'dashdot', 'longdash', 'longdashdot'];
  const pairKey = (r) => `${r.nameI}<${r.nameJ}`;
  const pairName = (r) => (r.i === r.j ? `${r.nameI} (own)` : `${r.nameI} ← ${r.nameJ}`);

  function responsesFigure(ticked = (r) => !state.hiddenPairs[pairKey(r)]) {
    const R = state.result, v = state.view;
    if (!R || !R.responses.length) return { empty: R && R.empty ? 'There are none: the travel time is negative.' : 'Run the model to draw the unit response functions.' };
    const traces = [], lines = [], tops = [], keys = [];
    const files = state.refs.filter((r) => r.kind === 'responses');
    for (const r of R.responses) {
      if (!ticked(r)) continue;
      const p = xy(r.t, r.h, v.rLogX, v.rLogY);
      if (!p.x.length) continue;
      lines.push(p); tops.push(p.y.reduce((a, b) => Math.max(a, b), 0)); keys.push(pairKey(r));
      traces.push(line({ ...p, name: plain(pairName(r)), line: { color: colorOf(r.nameI), dash: DASH[Math.min(DASH.length - 1, r.i - r.j)] }, ...told(p.y) }));
      for (const f of files) {
        const b = f.blocks.find((q) => q.i === r.i && q.j === r.j);
        if (!b) continue;
        const m = xy(b.pts.map((a) => a[0]), b.pts.map((a) => a[1]), v.rLogX, v.rLogY);
        if (m.x.length) traces.push({ type: 'scatter', mode: 'markers', ...m, name: `${plain(pairName(r))}, ${plain(f.name)}`, marker: { color: colorOf(r.nameI), size: 6, symbol: 'circle-open' }, ...told(m.y) });
      }
    }
    if (!traces.length) return { empty: 'The responses ticked are all zero, or none is ticked.' };
    const span = v.rLogY ? logSpan(tops) : null;
    let xr = seen(lines, span ? 10 ** span[0] : 1e-3 * Math.max(...tops));
    if (xr) { const pad = v.rLogX ? 0.02 * Math.log10(xr[1] / xr[0]) : 0.02 * (xr[1] - xr[0]); xr = v.rLogX ? [Math.log10(xr[0]) - pad, Math.log10(xr[1]) + pad] : [Math.min(0, xr[0]), xr[1] + pad]; }
    return { below: span ? keys.filter((k, q) => tops[q] < 10 ** span[0]) : [], traces, layout: layout({ x: axis('time since the pulse entered (a)', v.rLogX, xr), y: axis('unit response (1/a)', v.rLogY, span), keep: `r|${v.rLogX}|${v.rLogY}|${F.caseNo()}` }) };
  }

  function drawResponses() {
    const R = state.result, box = $('f31Pairs'), list = R ? R.responses : [], fig = responsesFigure(), { below, room } = belowOf(fig, responsesFigure, state.hiddenPairs);
    $('f31PairsTools').hidden = list.length < 3;
    const shape = list.map(pairKey).join('|');
    if (box.dataset.shape !== shape) {
      box.dataset.shape = shape;
      box.replaceChildren(...list.map((r) => el('label', {}, el('input', { type: 'checkbox', on: { change: (ev) => { if (ev.target.checked) delete state.hiddenPairs[pairKey(r)]; else state.hiddenPairs[pairKey(r)] = true; F.save(); F.draw(); } } }), el('i'), el('span', {}, pairName(r), el('small')))));
    }
    [...box.children].forEach((label, q) => {
      const r = list[q];
      label.querySelector('input').checked = !state.hiddenPairs[pairKey(r)];
      label.querySelector('i').replaceChildren(F.key(colorOf(r.nameI), DASH[Math.min(DASH.length - 1, r.i - r.j)]));
      sayBelow(label.querySelector('small'), below.includes(pairKey(r)), room.includes(pairKey(r)));
    });
    $('f31RespNote').replaceChildren(...state.refs.filter((r) => r.kind === 'responses' && r.comparison).map((r) => el('li', { text: r.comparison.length
      ? `Against ${r.name}, the largest relative difference over values above 1e-3 of each peak: ${r.comparison.map((q) => `${q.name} ${fmt(q.w3, 3)}`).join(', ')}.`
      : `${r.name} has no response of this case’s chains: it numbers the nuclides as in.dat has them.` })));
    show('f31ChartResp', fig);
  }

  function tickPairs(on) {
    for (const r of state.result ? state.result.responses : []) if (on) delete state.hiddenPairs[pairKey(r)]; else state.hiddenPairs[pairKey(r)] = true;
    F.save();
    F.draw();
  }

  /* ----------------------------------------------------------------------
     What enters the tube (Input tab)
     ---------------------------------------------------------------------- */

  /** What a mole of a nuclide of the case is in the unit its release is
      shown in: null for a stable nuclide in Bq/a, or a name with no mass. */
  function perMole(n, unit) {
    if (unit === 'Bq/a') { const f = M.bqPerMol(n.thalf); return f > 0 ? f : null; }
    if (unit === 'g/a') { const m = F.IO.massNumber(n.name); return m > 0 ? m : null; }
    return 1;
  }

  function inputFigure() {
    const k = state.kase, v = state.view, src = k.nuclides.filter((n) => n.source && k.series[n.name] && perMole(n, v.seriesUnit) !== null);
    if (!src.length) return { empty: k.nuclides.some((n) => n.source) ? `None of the releases can be given in ${v.seriesUnit}.` : 'No nuclide is marked as a source.' };
    // on log time a series starting at t <= 0 is drawn from the left edge,
    // two decades before the first time after 0, with no marker there
    const x0 = v.inLogX ? leftEdge(src.map((n) => k.series[n.name])) : 0;
    const traces = src.map((n) => {
      const f = perMole(n, v.seriesUnit), s = v.inLogX ? fromLeftEdge(k.series[n.name], x0) : k.series[n.name], many = s.length > 60;
      return line({ x: s.map((p) => p[0]), y: s.map((p) => p[1] * f), mode: many ? 'lines' : 'lines+markers', name: plain(n.name), line: { color: colorOf(n.name), width: n.name === state.srcSel ? 2.6 : 1.3, dash: dashOf(n.name) }, marker: { size: many ? 0 : s.map((p) => (p[2] ? 0 : 5)) }, ...told(s.map((p) => p[1] * f)) });
    });
    const y = axis(`into the tube (${v.seriesUnit})`, false);
    y.rangemode = 'tozero';
    return { traces, layout: layout({ x: axis('time (a)', v.inLogX), y, keep: `i|${v.inLogX}|${v.seriesUnit}|${F.caseNo()}`, extra: { margin: { l: 60, r: 12, t: 10, b: 44 }, showlegend: src.length > 1, legend: { orientation: 'h', y: -0.24, font: { size: 11 } } } }) };
  }

  /* ----------------------------------------------------------------------
     Pictures: the chart as a file, in light colours whatever the page's are,
     with the legend in it
     ---------------------------------------------------------------------- */

  /** @returns {Promise<string>} a data address of the picture */
  function picture(make, format, { width = 1000, height = 600, scale = 2 } = {}) {
    if (!have()) return Promise.reject(new Error('the chart library did not load'));
    const f = F.onPaper(() => {
      const g = make();
      return g.empty ? g : { traces: g.traces, layout: { ...g.layout, paper_bgcolor: '#ffffff', showlegend: g.traces.filter((t) => t.showlegend !== false).length > 1, legend: { orientation: 'h', x: 0, y: -0.16, font: { size: 12 }, traceorder: 'normal', ...(g.layout.legend || {}) } } };
    });
    if (f.empty) return Promise.reject(new Error('there is nothing to draw'));
    return Plotly.toImage({ data: f.traces, layout: f.layout }, { format, width, height, scale: format === 'svg' ? 1 : scale });
  }

  async function savePicture(make, name, format, size) {
    try {
      const url = await picture(make, format, size), blob = await (await fetch(url)).blob();
      F.saveFile(`${name}.${format}`, blob);
    } catch (e) { F.say(`No picture was made: ${e.message}.`); }
  }

  /** The line across the release, as typed: kept for the unit it is in. */
  const setLine = (text) => { state.view[LINE[state.view.units]] = text; };

  Object.assign(F, {
    setLine, giveColors, forgetColors: () => slots.clear(), colorOf, sumColor, plain, factorsOf, perMole, pairName,
    showFigure: show, figureAxis: axis, figureLayout: layout, figureLine: line, told, logSpan, xy, seen,
    releaseFigure, responsesFigure, inputFigure, drawRelease, drawResponses, tickPairs, picture, savePicture,
  });
}(window.F31));
