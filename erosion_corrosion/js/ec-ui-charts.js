/* ==========================================================================
   EROSION_CORROSION.HTML: WHAT THE CHARTS HAVE IN COMMON

   The axes and what is written along them, a chart that fills its place and
   keeps its zoom while the case is changed, a legend that is a table, and
   pictures as files.

   A figure is made by a function that returns { traces, layout }, or
   { empty } with the words to show in its place, so that the same function
   makes the picture that is saved.
   ========================================================================== */
/* global Plotly */
(function (F) {
  'use strict';

  const { $, el } = F;
  const { logTicks } = F.T;

  const touch = window.matchMedia('(pointer: coarse)');
  const NO_PLOTLY = 'The chart library (Plotly) did not load; the tables have the numbers.';
  const have = () => typeof Plotly !== 'undefined';
  const plain = (s) => String(s).replace(/[<>&"]/g, '');

  /* A chart fills its place, whatever changes the size of that. */
  const fit = (box) => { if (box.data && box.offsetParent) Plotly.Plots.resize(box); };   // and mark() with it, by plotly_relayout
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver((all) => requestAnimationFrame(() => { for (const e of all) fit(e.target); })) : null;
  const watched = new WeakSet();

  const axesOf = (layout) => Object.keys(layout).filter((k) => /^[xy]axis\d*$/.test(k));

  /* The names over the lines down a chart, of which there are one or two: each over its line, as near to its middle as the edges and the
     other one let it be; and the second a row higher, with its line, where one row cannot hold both. */
  const pen = document.createElement('canvas').getContext('2d');
  const ROW = 14;             // px, as the rest here
  const APART = 10;
  /** Where they stand on a plot this wide and high, for what is seen of it: [{ j, xshift, yshift, y1 }] for the j-th annotation, and the shape under it. */
  function namesOf(layout, wide, high) {
    const all = (layout.annotations || []).map((n, j) => ({ n, j })).filter(({ n }) => n.name === 'line').map(({ n, j }) => {
      const [a, b] = layout.xaxis.range;
      pen.font = `${n.font.size}px ${layout.font.family}`;
      return { j, at: (wide * (n.x - a)) / (b - a), long: pen.measureText(n.text).width + 4, row: 0 };
    }).filter((n) => n.at >= 0 && n.at <= wide).sort((p, q) => p.at - q.at);
    const inside = (n, from) => Math.max(4 - layout.margin.l, Math.min(wide + layout.margin.r - 4 - n.long, from));
    for (const n of all) n.from = inside(n, n.at - n.long / 2);
    const [p, q] = all;
    const next = p && p.long + APART;                                   // from the start of the first to that of the second in one row
    const over = q ? p.from + next - q.from : 0;
    if (over > 0) {
      const [first, last] = [inside(p, p.at - p.long), inside(q, q.at)];      // as far as they can go to either side and touch their lines
      if (first + next <= last) {
        p.from = Math.max(first, p.from - over / 2);
        q.from = Math.min(last, Math.max(q.from, p.from + next));
        p.from = Math.min(p.from, q.from - next);
      } else {
        q.row = 1;
        p.from = inside(p, Math.min(p.from, q.at - 5 - p.long));        // clear of the other's line
      }
    }
    return all.map((n) => ({ j: n.j, xshift: Math.round(n.from - n.at), yshift: ROW * n.row, y1: 1 + (ROW * n.row) / high }));
  }

  /** The marks of a chart's log axes, for what is seen of them now: a chart that is zoomed gets them anew. And how many a linear one
      across may have where there is little room: what is written along an axis is level. An axis with marks of its own (`figure.own`)
      keeps those; one of `figure.tens` holds the logarithms of what is written along it, as an axis under bars has to. */
  function mark(box) {
    const change = {};
    for (const name of axesOf(box.layout)) {
      const ax = box.layout[name];
      const tens = (box.tens || []).includes(name);
      if (!ax.range || (box.own || []).includes(name)) continue;
      const across = name[0] === 'x';
      const share = ax.domain ? ax.domain[1] - ax.domain[0] : 1;
      const long = (across ? box.clientWidth - 82 : box.clientHeight - 70) * share;
      if (ax.type !== 'log' && !tens) {
        const few = across && ax.tickmode !== 'array' && long < 480 ? Math.max(2, Math.floor(long / 78)) : 0;
        if (across && (ax.nticks || 0) !== few) change[`${name}.nticks`] = few;
        continue;
      }
      const t = logTicks(...ax.range.slice().sort((p, q) => p - q), Math.max(3, Math.floor(long / (across ? 78 : 34))));
      const at = (vs) => (tens ? vs.map(Math.log10) : vs);
      if (JSON.stringify(ax.tickvals) === JSON.stringify(at(t.tickvals))) continue;
      Object.assign(change, { [`${name}.tickmode`]: 'array', [`${name}.tickvals`]: at(t.tickvals), [`${name}.ticktext`]: t.ticktext, [`${name}.minor.tickmode`]: 'array', [`${name}.minor.tickvals`]: at(t.small) });
    }
    const { w, h } = box._fullLayout._size;
    for (const { j, y1, ...to } of namesOf(box.layout, w, h)) {
      const was = box.layout.annotations[j];
      if (Object.keys(to).every((k) => was[k] === to[k])) continue;
      for (const k of Object.keys(to)) change[`annotations[${j}].${k}`] = to[k];
      change[`shapes[${j}].y1`] = y1;
    }
    if (Object.keys(change).length) Plotly.relayout(box, change);
  }

  /* ----------------------------------------------------------------------
     A chart that is zoomed stays so while the case is changed: what was
     dragged up is kept here and put into the next figure, for as long as
     that shows the same thing (layout.uirevision). A double-click goes back
     to the whole, and so does the button that stands in it until then.
     ---------------------------------------------------------------------- */

  function zoomed(box, change) {
    for (const name of axesOf(box.layout)) if (`${name}.range[0]` in change) box.zoom = { ...(box.zoom || {}), keep: box.layout.uirevision, [name]: box.layout[name].range.slice() };
    wayBack(box);
    mark(box);
  }
  function wayBack(box) {
    let b = box.querySelector('.ec-whole');
    if (!b) box.append(b = el('button', { type: 'button', class: 'ec-btn secondary small ec-whole', text: 'Whole chart', on: { click: () => whole(box) } }));
    b.hidden = !box.zoom;
    if (!b.hidden) b.style.bottom = `${Math.round(box._fullLayout._size.b - 36 - b.offsetHeight / 2)}px`;      // in the corner, at the level of the axis's name
  }
  function whole(box) {
    box.zoom = null;
    wayBack(box);
    const change = {};
    for (const name of axesOf(box.layout)) if (box.whole[name]) change[`${name}.range`] = box.whole[name].slice(); else change[`${name}.autorange`] = true;
    Plotly.relayout(box, change).then(() => mark(box));
  }

  let config = null;
  const configOf = () => config || (config = {
    displaylogo: false, doubleClick: false, showTips: false, modeBarButtonsToRemove: ['toImage', 'select2d', 'lasso2d', 'autoScale2d', 'resetScale2d'],
    modeBarButtonsToAdd: [{ name: 'whole', title: 'The whole chart', icon: Plotly.Icons.home, click: whole }],
  });

  /**
   * Draw a figure in the chart `id`, or its words where it has none. The
   * chart takes the height that is left, and measures it as it is drawn: so
   * what stands under it comes first, or it lies over that for a moment.
   * @param {{traces, layout, own: ?string[], tens: ?string[], empty}} figure
   * @param {object} [on]  what a press on a point, and other events, do
   */
  function show(id, figure, on = {}) {
    const box = $(id);
    const words = $(`${id}Empty`);
    const empty = have() ? figure.empty : NO_PLOTLY;
    box.hidden = !!empty;
    words.hidden = !empty;
    if (empty) { words.replaceChildren(...[].concat(empty)); return false; }
    const to = figure.layout;
    const zoom = box.zoom && box.zoom.keep === to.uirevision ? box.zoom : null;
    const axes = axesOf(to);
    box.whole = Object.fromEntries(axes.map((name) => [name, to[name].range && to[name].range.slice()]));   // copies: a zoom is written into the figure's own
    box.zoom = zoom;
    box.own = figure.own;
    box.tens = figure.tens;
    if (zoom) for (const name of axes) if (zoom[name]) { to[name].range = zoom[name].slice(); to[name].autorange = false; }
    F.settle();
    if (F.forPaper()) { to.width = box.clientWidth; to.height = box.clientHeight; } else to.autosize = true;   // without either it keeps the size it had
    Plotly.react(box, figure.traces, to, configOf());
    if (!watched.has(box)) {
      watched.add(box);
      box.on('plotly_relayout', (change) => zoomed(box, change || {}));
      box.on('plotly_doubleclick', () => whole(box));
      for (const [event, does] of Object.entries(on)) box.on(event, does);
      if (sizes) sizes.observe(box);
    }
    wayBack(box);
    mark(box);
    return true;
  }

  /** What is said of the points under the pointer, a text for each. `alone`: without the name of the line beside it. */
  const told = (texts, alone = false) => ({ text: texts, hovertemplate: alone ? '%{text}<extra></extra>' : '%{text}' });

  /** An axis. The marks of a log one with a range (powers of ten) are given with it, for a picture; on the page mark() sees to them.
      `log` 'tens': an axis that holds logarithms, see mark(). */
  function axis(title, log, range, more = {}) {
    const grid = F.ink('--border-color');
    const tens = log === 'tens';
    const t = log && range ? logTicks(range[0], range[1], more.most) : null;
    const at = (vs) => (tens ? vs.map(Math.log10) : vs);
    delete more.most;
    return {
      title: { text: title, font: { size: 12 }, standoff: 10 }, type: log && !tens ? 'log' : 'linear', exponentformat: 'power', showexponent: 'all', hoverformat: log && range && range[1] < -3 ? '.4~e' : '.4~g', separatethousands: true, tickangle: 0,
      gridcolor: grid, linecolor: grid, tickcolor: grid, zeroline: false, automargin: true,
      ...(range ? { range } : { autorange: true }),
      ...(log ? { minor: { ticks: 'outside', ticklen: 3, tickcolor: grid, ...(t ? { tickmode: 'array', tickvals: at(t.small) } : {}) }, ...(t ? { tickmode: 'array', tickvals: at(t.tickvals), ticktext: t.ticktext } : {}) } : {}),
      ...more,
    };
  }

  /** The axis of time: in full, 200,000 and not 0.2·10⁶. */
  const timeAxis = (log, range, more) => axis('time (years)', log, range, { hoverformat: ',.0f', ...(log ? {} : { tickformat: ',' }), ...more });

  /**
   * A layout. `down` are lines down the chart, one or two, { x, text, dash },
   * with what they are above them (see namesOf()); `keep` is what must be the
   * same for a zoom to be kept; `extra` goes over the rest.
   */
  function layout({ x, y, keep, down = [], extra = {} }) {
    const ink = F.ink('--text-primary');
    const soft = F.ink('--text-secondary');
    const at = (v) => (x.type === 'log' ? Math.log10(v) : v);
    const shapes = down.map((d) => ({ type: 'line', layer: 'below', yref: 'paper', y0: 0, y1: 1, x0: d.x, x1: d.x, line: { color: soft, width: 1.4, dash: d.dash || 'dot' } }));
    const annotations = down.map((d) => ({ name: 'line', yref: 'paper', y: 1, yanchor: 'bottom', x: at(d.x), xanchor: 'left', text: plain(d.text), showarrow: false, font: { size: 11, color: soft } }));
    const over = { hovermode: 'x unified', ...extra };
    const along = over.hovermode !== 'closest';                // a line, which is read off wherever it is pointed at
    return {
      margin: { l: 64, r: 18, t: 30, b: 48 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: ink, size: 12, family: '"IBM Plex Sans", system-ui, sans-serif' }, showlegend: false, hoverdistance: along ? 1e4 : 20,
      // a finger on a chart scrolls the page, until the magnifying glass is pressed
      dragmode: touch.matches ? false : 'zoom', modebar: { bgcolor: 'rgba(0,0,0,0)', color: F.ink('--text-muted'), activecolor: ink },
      hoverlabel: { bgcolor: F.ink('--bg-surface'), bordercolor: F.ink('--border-color'), font: { color: ink, size: 12 }, align: 'left' },
      xaxis: { ...x, ...(along ? { showspikes: true, spikemode: 'across', spikesnap: 'hovered data', spikecolor: F.ink('--text-muted'), spikethickness: 1, spikedash: 'solid' } : {}) }, ...(y ? { yaxis: y } : {}), shapes, annotations, uirevision: keep, ...over,
    };
  }

  /* A line has all its points: Plotly leaves out the ones it thinks are not
     seen, which shows when the chart is zoomed or made larger. */
  const line = (o) => ({ type: 'scatter', mode: 'lines', ...o, line: { width: 2, simplify: false, ...o.line } });

  /* ----------------------------------------------------------------------
     A legend that is a table: which line is which, what is read off it, and
     a tick to draw it or not
     ---------------------------------------------------------------------- */

  /**
   * @param {Element} box
   * @param {string} caption  the heading of the names
   * @param {string[]} head  of the columns after the name
   * @param {Array<{id, name, note, color, dash, mark, on, set, cells}>} rows
   *   `set(on)` is called when the tick is changed; without it there is
   *   none. `note` is said after the name, `mark` makes the key a point:
   *   'round', 'diamond' or 'cross'
   */
  function legend(box, caption, head, rows) {
    box.hidden = !rows.length;
    const shape = JSON.stringify([caption, head, rows.map((r) => [r.id, !!r.set, r.name, r.note])]);
    if (box.dataset.shape !== shape) {   // else only what is in the cells changes, and nothing is redrawn under a press
      box.dataset.shape = shape;
      box.replaceChildren(F.table([caption, ...head], rows.map((r) => {
        const name = el('span', {}, r.name, r.note && el('small', { text: ` ${r.note}` }));
        return { cells: [r.set ? el('label', { class: 'ec-key' }, el('input', { type: 'checkbox', on: { change: (ev) => box.set[r.id](ev.target.checked) } }), el('i'), name) : el('span', { class: 'ec-key' }, el('i'), name), ...r.cells.map(() => '')] };
      }), { caption: 'What is drawn, and what is read off it' }));
    }
    box.set = Object.fromEntries(rows.filter((r) => r.set).map((r) => [r.id, r.set]));
    box.querySelectorAll('tbody tr').forEach((tr, q) => {
      const r = rows[q];
      const tick = tr.querySelector('th input');
      if (tick) tick.checked = r.on;
      tr.classList.toggle('off', !!r.set && !r.on);
      tr.querySelector('i').replaceChildren(r.mark ? F.keyFill(r.color, r.mark) : F.key(r.color, r.dash));
      tr.querySelectorAll('td').forEach((td, c) => { const v = r.cells[c]; if (td.textContent !== v) td.textContent = v; });
    });
  }

  /* ----------------------------------------------------------------------
     Pictures: the chart as a file, in light colours whatever the page's are,
     with the legend in it
     ---------------------------------------------------------------------- */

  /**
   * A figure with `high`, a row for each of many things, is as high as it
   * needs; one with `tall`, a function of the width, as that says.
   * @returns {Promise<string>} a data address of the picture
   */
  function picture(make, format, { width = 1000, height = 600, scale = 2 } = {}) {
    if (!have()) return Promise.reject(new Error('the chart library did not load'));
    const f = F.onPaper(() => {
      const g = make(true);
      if (g.empty) return g;
      const own = g.layout.showlegend;
      const tall = Math.round(g.high ? Math.max(height, g.high + 90) : g.tall ? g.tall(width) : height);
      // the names under the title of the axis, 60 px below the plot, whatever its height
      const legend = { orientation: 'h', x: 0, y: -60 / (tall - g.layout.margin.t - 90), yanchor: 'top', font: { size: 12 }, traceorder: 'normal' };
      // a picture has none of the page's fonts: measured in one of them, its words would be cut
      const font = { ...g.layout.font, family: 'system-ui, "Segoe UI", Arial, sans-serif' };
      // and with a little room after each name, of which the key would cut the last pixel
      const traces = g.traces.map((t) => (t.name ? { ...t, name: `${t.name}&nbsp;` } : t));
      const layout = { ...g.layout, font, paper_bgcolor: '#ffffff', ...(own ? {} : { showlegend: g.traces.filter((t) => t.showlegend !== false && t.name).length > 1, legend }) };
      const m = layout.margin;
      for (const { j, y1, ...to } of namesOf(layout, width - m.l - m.r, tall - m.t - m.b)) { Object.assign(layout.annotations[j], to); layout.shapes[j].y1 = y1; }
      return { traces, tall, layout };
    });
    if (f.empty) return Promise.reject(new Error('there is nothing to draw'));
    return Plotly.toImage({ data: f.traces, layout: f.layout }, { format, width, height: f.tall, scale: format === 'svg' ? 1 : scale });
  }

  async function savePicture(make, name, format, size) {
    try {
      const url = await picture(make, format, size);
      const blob = await (await fetch(url)).blob();
      F.saveFile(`${name}.${format}`, blob);
    } catch (e) { F.say(`No picture was made: ${e.message}.`); }
  }
  /** The entries of an Export menu for a chart. */
  const pictures = (make, name, off, size) => [
    { text: 'Picture (PNG)', off, run: () => savePicture(make, name(), 'png', size) },
    { text: 'Drawing (SVG)', off, run: () => savePicture(make, name(), 'svg', size) },
  ];

  Object.assign(F, { have, plain, show, told, axis, timeAxis, layout, line, legend, picture, savePicture, pictures });
}(window.EC));
