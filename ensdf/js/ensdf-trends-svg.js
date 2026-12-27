/* ==========================================================================
   ENSDF.HTML: A QUANTITY ALONG A LINE OF THE CHART, DRAWN

   The chart of the Trends tab: each nuclide of a line (ensdf-trends.js) a
   mark at its place and its value, joined to the next one. The nuclide
   selected has a ring and its name. The lines beside it are drawn thin and
   grey, and then each line has its name at its end; a dashed line stands at
   each full shell.
   Pointing goes to the nearest place across, and the page is told which and
   which nuclide there is meant; a click chooses that one, and with the
   keyboard on the chart the arrow keys go along the line and to the next.

   SVG, drawn from the page's theme tokens when it is drawn. What only a
   pointer needs is marked data-screen, and is not in a saved picture.

   One global: KVOT_ENSDF_TRENDS_SVG.
   ========================================================================== */
/* global KVOT_ENSDF_CORE, KVOT_ENSDF_DOM */
(function () {
  'use strict';

  const C = KVOT_ENSDF_CORE;
  const DOM = KVOT_ENSDF_DOM;
  const { el, richText, textWidth } = DOM;

  const LABEL = 10;
  /* The band over the axis that the stable nuclides stand in, where the values are half-lives. */
  const BAND = 18;
  const f1 = (v) => Math.round(v * 10) / 10;

  function colours() {
    const v = DOM.cssVar;
    return {
      bg: v('--bg-surface', '#f8f9fb'), ink: v('--text-primary', '#161b22'), muted: v('--text-muted', '#5d6773'),
      grid: v('--border-color', '#dbe0e6'), axis: v('--text-secondary', '#454e59'), line: v('--accent-line', '#b0682a'),
    };
  }

  /* Which way from its mark a value that is only a limit may be: -1 up, 1 down, 0 for one that is a value. */
  const wayOf = (v) => (/[>≥]/.test(v.sign) ? -1 : /[<≤]/.test(v.sign) ? 1 : 0);

  /* A nuclide's mark: a square for a stable one, a circle for the others, open where the value is an estimate, with an arrow
     where it is only a limit. */
  function mark(x, y, r, { stable, est, way }, col) {
    const ink = stable ? col.ink : col.line, look = { fill: est ? col.bg : ink, stroke: est ? ink : col.bg, 'stroke-width': est ? 1.5 : 1, 'paint-order': 'stroke' };
    const out = [stable ? el('rect', { x: f1(x - r * 0.9), y: f1(y - r * 0.9), width: f1(r * 1.8), height: f1(r * 1.8), ...look }) : el('circle', { cx: f1(x), cy: f1(y), r: f1(r), ...look })];
    if (way) out.push(el('path', { d: `M${f1(x)},${f1(y + way * r)}v${way * 7}m-2.6,${-way * 3}l2.6,${way * 3}l2.6,${-way * 3}`, fill: 'none', stroke: ink, 'stroke-width': 1.4 }));
    return out;
  }

  /**
   * @param {HTMLElement} host - an empty element; the chart fills its width
   * @param {Object} [opt]
   * @param {function(Object|null, PointerEvent)} [opt.onPoint] - the place
   *   pointed at, {at, near}, near the nuclide meant there; null for none
   * @param {function({z: number, a: number})} [opt.onGo] - a nuclide pressed
   * @param {function(string)} [opt.onStep] - an arrow key on the chart:
   *   'next', 'before', 'first' or 'last' along the line, 'over' or 'under'
   *   to the line beside it
   * @param {number} [opt.width] - of a chart for a picture, which has no width to fill and no keys
   */
  function createTrend(host, opt = {}) {
    const svg = el('svg', opt.width ? { class: 'nz-trend-svg' } : { class: 'nz-trend-svg', role: 'application', 'aria-roledescription': 'chart', tabindex: 0 });
    if (!opt.width) svg.addEventListener('keydown', onKey);
    host.appendChild(svg);
    let data = null;
    let geo = null;
    let marks = null;     // the group that what is pointed at is drawn in
    let hot = null;       // the place pointed at

    /**
     * @param {Object} d - {points: along()'s, name: the line's, lines: those
     *   beside it, [{name, points}], axis: axis()'s, step: how far apart two
     *   may be that are joined, magic: magic()'s, here: the point of the
     *   nuclide selected or null, rows: what stands under the axis, [{name,
     *   of(point)}], every: whether each place is to be named, title: of the
     *   values, label: what the chart is, for a screen reader}
     */
    function render(d) {
      data = d;
      hot = null;
      draw();
    }

    function draw() {
      svg.replaceChildren();
      const d = data, { axis } = d, col = colours();
      const W = opt.width || Math.max(260, Math.round(host.clientWidth || 400));
      const H = Math.round(Math.max(220, Math.min(360, W * 0.62)));
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('width', W);
      svg.setAttribute('height', H);
      svg.setAttribute('font-family', DOM.FONT);
      svg.setAttribute('aria-label', d.label);
      el('rect', { x: 0, y: 0, width: W, height: H, fill: col.bg }, svg);

      const wide = (list) => Math.max(0, ...list.map((t) => textWidth(t, LABEL)));
      const m = { l: Math.ceil(Math.max(26, wide(axis.ticks.map((t) => t.text).concat(axis.stable ? ['stable'] : [])) + 12)), r: d.lines.length ? Math.ceil(Math.max(wide(d.lines.map((l) => l.name)), textWidth(d.name, LABEL, true)) + 12) : 12, t: 24, b: 36 };
      const pw = W - m.l - m.r, ph = H - m.t - m.b, base = m.t + ph;
      const first = d.points[0].at, last = d.points[d.points.length - 1].at;
      const step = pw / (last - first + 1.2);
      const fx = (at) => m.l + step * (at - first + 0.6);
      const top = m.t + (axis.stable ? BAND : 0);
      const scale = axis.log ? Math.log10 : (v) => v, lo = scale(axis.lo), hi = scale(axis.hi);
      const inside = (v) => Math.max(axis.lo, Math.min(axis.hi, v));
      const fy = (v) => (v === Infinity ? m.t + BAND / 2 : top + (base - top) * (1 - (scale(inside(v)) - lo) / (hi - lo)));
      const shown = (points) => points.filter((p) => p.value && !p.value.doubt).map((p) => ({ ...p, x: fx(p.at), y: fy(p.value.v) }));
      const main = shown(d.points), others = d.lines.map((l) => ({ name: l.name, points: shown(l.points) }));
      geo = { W, H, m, base, first, step, fx, main, others, col };

      /* The grid, and what stands at the axes. */
      const grid = el('g', { stroke: col.grid, 'stroke-width': 1 }, svg);
      const labels = el('g', { 'font-size': LABEL, fill: col.muted }, svg);
      const tick = (y, text) => { richText(el('text', { x: m.l - 5, y: f1(y + 3.5), 'text-anchor': 'end' }, labels), text, LABEL); };
      for (const t of axis.ticks) {
        const y = f1(fy(t.v));
        /* Not one whose name would run into the band's. */
        if (axis.stable && y < m.t + BAND / 2 + LABEL + 3) continue;
        el('line', { x1: m.l, y1: y, x2: m.l + pw, y2: y }, grid);
        tick(y, t.text);
      }
      if (axis.stable) { el('line', { x1: m.l, y1: top, x2: m.l + pw, y2: top }, grid); tick(m.t + BAND / 2, 'stable'); }
      if (!axis.log && axis.lo < 0 && axis.hi > 0) el('line', { x1: m.l, y1: f1(fy(0)), x2: m.l + pw, y2: f1(fy(0)), stroke: col.axis, 'stroke-width': 1 }, svg);
      el('path', { d: `M${m.l},${base} H${m.l + pw}`, stroke: col.axis, 'stroke-width': 1 }, svg);
      richText(el('text', { x: 6, y: 13, 'font-size': 11, fill: col.axis }, svg), d.title, 11);
      /* Every place named where there is room for that, or at round numbers; of isotopes by fives, but for a short row. */
      const need = Math.max(...d.rows.map((r) => wide(d.points.map((p) => r.of(p))))) + 6;
      const every = (d.every || last - first < 15 ? [1, 2, 5, 10, 20] : [5, 10, 20, 50]).find((n) => n * step >= need) || 50;
      const round = d.every ? (p) => p.at : (p) => p.a;
      d.rows.forEach((r, i) => {
        const y = base + 15 + 13 * i;
        el('text', { x: m.l - 5, y, 'text-anchor': 'end' }, labels).textContent = r.name;
        for (const p of d.points) if (round(p) % every === 0) el('text', { x: f1(fx(p.at)), y, 'text-anchor': 'middle' }, labels).textContent = r.of(p);
      });
      for (const p of d.points) if (round(p) % every === 0) el('line', { x1: f1(fx(p.at)), y1: base, x2: f1(fx(p.at)), y2: base + 4, stroke: col.axis }, grid);

      /* A name goes where the least is under it: no other name, then no mark of the line itself, then none of those beside it. */
      const taken = [], r = geo.r = Math.max(2.6, Math.min(4, step * 0.36)), ring = r + 3.5;
      const under = (b) => {
        const on = (points) => points.filter((p) => p.x > b.x0 - 4 && p.x < b.x1 + 4 && p.y > b.y0 - 4 && p.y < b.y1 + 4).length;
        return 1e4 * taken.filter((o) => o.x0 < b.x1 && o.x1 > b.x0 && o.y0 < b.y1 && o.y1 > b.y0).length + 100 * on(main) + on(others.flatMap((l) => l.points));
      };
      const place = (spots) => { const b = spots.map((s) => ({ ...s, n: under(s) })).sort((p, q) => p.n - q.n)[0]; taken.push(b); return b; };
      /* First the one selected, by its ring, or by the axis where it has no value. */
      const { here } = d, on = here && main.find((p) => p.at === here.at), who = here && { x: fx(here.at), y: on ? on.y : base - 6, name: C.plainName(here.z, here.a, 0) };
      if (here) {
        if (on) taken.push({ x0: on.x - ring - 2, x1: on.x + ring + 2, y0: on.y - ring - 2, y1: on.y + ring + 2 });
        const w = textWidth(who.name, 12, true);
        /* Over it, under it, to the right or the left of it, or a little farther over it. */
        who.at = place([[-w / 2, -r - 9], [-w / 2, r + 19], [r + 8, 4], [-w - r - 8, 4], [-w / 2, -r - 24]].map(([dx, dy]) => { const x0 = Math.max(m.l + 2, Math.min(m.l + pw - w - 2, who.x + dx)), y1 = who.y + dy; return { x0, x1: x0 + w, y0: y1 - 13, y1: y1 + 1 }; }).filter((b) => b.y0 >= m.t - 9 && b.y1 <= base - 1));
      }
      /* The full shells: under the values. */
      const halo = { stroke: col.bg, 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' };
      for (const s of d.magic) {
        const x = f1(fx(s.at)), w = textWidth(s.name, LABEL);
        el('line', { x1: x, y1: m.t, x2: x, y2: base, stroke: col.muted, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, svg);
        const spots = [];
        for (const y of [top + 11, base - 6, top + 26]) for (const side of [1, -1]) { const x0 = side > 0 ? x + 4 : x - 4 - w; if (x0 >= m.l && x0 + w <= m.l + pw) spots.push({ x0, x1: x0 + w, y0: y - LABEL + 1, y1: y + 2 }); }
        const b = place(spots);
        el('text', { x: f1(b.x0), y: b.y1 - 2, 'font-size': LABEL, fill: col.axis, ...halo }, svg).textContent = s.name;
      }

      /* The lines beside it. */
      const joined = (points) => points.map((p, i) => `${i && p.at - points[i - 1].at <= d.step && p.value.v !== Infinity && points[i - 1].value.v !== Infinity ? 'L' : 'M'}${f1(p.x)},${f1(p.y)}`).join('');
      const beside = el('g', { class: 'nz-trend-beside', fill: 'none', stroke: col.muted, 'stroke-width': 1, 'stroke-opacity': 0.75 }, svg);
      for (const l of others) {
        el('path', { d: joined(l.points), 'stroke-linejoin': 'round' }, beside);
        el('path', { d: l.points.map((p) => `M${f1(p.x - 1.3)},${f1(p.y)}a1.3,1.3 0 1 0 2.6,0a1.3,1.3 0 1 0 -2.6,0`).join(''), fill: col.muted, stroke: 'none', 'fill-opacity': 0.75 }, beside);
      }

      /* The line itself: first what joins its marks, then how far each may be off, then the marks. */
      el('path', { class: 'nz-trend-line', d: joined(main), fill: 'none', stroke: col.line, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
      const wrong = main.filter((p) => Math.abs(fy(p.value.lo) - fy(p.value.hi)) > 2 * r + 3);
      if (wrong.length) el('path', { class: 'nz-trend-off', d: wrong.map((p) => `M${f1(p.x)},${f1(fy(p.value.lo))}V${f1(fy(p.value.hi))}`).join(''), fill: 'none', stroke: col.line, 'stroke-width': 1.2 }, svg);
      for (const p of main) el('g', { class: 'nz-trend-mark', 'data-key': `${p.z},${p.a}` }, svg).append(...mark(p.x, p.y, r, { stable: p.stable, est: p.value.est, way: wayOf(p.value) }, col));

      /* The one selected: its ring and its name; one without a value has a mark at the axis. */
      if (here) {
        if (on) el('circle', { class: 'nz-trend-here', cx: f1(who.x), cy: f1(on.y), r: ring, fill: 'none', stroke: col.ink, 'stroke-width': 2 }, svg);
        else el('path', { class: 'nz-trend-here', d: `M${f1(who.x)},${base - 1}l-4,-7h8z`, fill: col.ink }, svg);
        richText(el('text', { x: f1(who.at.x0), y: f1(who.at.y1 - 1), 'font-size': 12, 'font-weight': 600, fill: col.ink, ...halo }, svg), who.name, 12);
      }

      /* With several lines, the name of each at its end, and set apart where two would touch. */
      const ends = !others.length ? [] : [{ name: d.name, points: main, own: true }, ...others].filter((l) => l.points.length).map((l) => { const p = l.points[l.points.length - 1]; return { name: l.name, own: l.own, x: p.x, y: p.y }; }).sort((p, q) => p.y - q.y);
      ends.forEach((e, i) => { e.at = Math.max(e.y, i ? ends[i - 1].at + LABEL + 1 : m.t + 4); });
      for (let i = ends.length - 1, under = base - 2; i >= 0; i--) { ends[i].at = Math.min(ends[i].at, under); under = ends[i].at - LABEL - 1; }
      const names = el('g', { class: 'nz-trend-names', 'font-size': LABEL, fill: col.axis }, svg);
      for (const e of ends) {
        const x = m.l + pw + 7;
        el('path', { d: `M${f1(e.x + (e.own ? r + 2 : 3))},${f1(e.y)}L${x - 2},${f1(e.at)}`, stroke: e.own ? col.line : col.muted, 'stroke-width': 1, 'stroke-dasharray': '1 2', fill: 'none' }, names);
        el('text', { x, y: f1(e.at + 3.5), ...(e.own ? { 'font-weight': 600, fill: col.ink } : {}) }, names).textContent = e.name;
      }

      marks = el('g', { 'pointer-events': 'none', 'data-screen': 1 }, svg);
      listen(el('rect', { class: 'nz-trend-hit', 'data-screen': 1, x: m.l, y: 0, width: pw, height: H, fill: 'transparent' }, svg));
    }

    const at = (ev) => {
      const r = svg.getBoundingClientRect();
      return { x: (ev.clientX - r.left) * (geo.W / r.width), y: (ev.clientY - r.top) * (geo.H / r.height) };
    };

    /* What a place on the chart means: the nearest place across, and of the nuclides there the one whose mark is nearest,
       the line's own before one beside it that is hardly nearer. */
    function meant(ev) {
      const { x, y } = at(ev), place = Math.round((x - geo.m.l) / geo.step + geo.first - 0.6);
      const own = geo.main.find((p) => p.at === place) || data.points.find((p) => p.at === place) || null;
      let near = own, least = own && own.y !== undefined ? Math.abs(own.y - y) - 4 : 60;
      for (const l of geo.others) for (const p of l.points) if (p.at === place && Math.abs(p.y - y) < least) { near = p; least = Math.abs(p.y - y); }
      return own || near ? { at: place, near } : null;
    }

    function listen(hit) {
      hit.addEventListener('pointermove', (ev) => { if (ev.pointerType !== 'touch') point(meant(ev), ev); });
      hit.addEventListener('pointerleave', (ev) => point(null, ev));
      hit.addEventListener('click', (ev) => { const p = meant(ev); if (p && p.near && opt.onGo) opt.onGo({ z: p.near.z, a: p.near.a }); });
    }

    /* The place pointed at has a line down it, and the nuclide meant there a larger mark. */
    function point(p, ev) {
      if (!p !== !hot || (p && (p.at !== hot.at || p.near !== hot.near))) {
        hot = p;
        marks.replaceChildren();
        if (p) {
          const { col, m, base, fx } = geo, x = f1(fx(p.at));
          el('line', { x1: x, y1: m.t, x2: x, y2: base, stroke: col.axis, 'stroke-width': 1 }, marks);
          if (p.near && p.near.y !== undefined) el('circle', { cx: x, cy: f1(p.near.y), r: geo.r + 1.5, fill: geo.main.includes(p.near) ? col.line : col.muted, stroke: col.bg, 'stroke-width': 2 }, marks);
        }
      }
      if (opt.onPoint) opt.onPoint(p, ev);
    }

    const STEPS = { ArrowRight: 'next', ArrowLeft: 'before', Home: 'first', End: 'last', ArrowUp: 'over', ArrowDown: 'under' };
    function onKey(ev) {
      if (!data || !STEPS[ev.key] || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      ev.preventDefault();
      if (opt.onStep) opt.onStep(STEPS[ev.key]);
    }

    return {
      render,
      /** Drawn again at the width its host has now. */
      resize() { if (data) draw(); },
      /** The kinds of mark on the line, in the order a key has them: 'stable', 'radioactive', 'estimated', 'limit'. */
      get kinds() {
        const has = (f) => geo.main.some(f);
        return [['stable', (p) => p.stable], ['radioactive', (p) => !p.stable && !p.value.est], ['estimated', (p) => p.value.est], ['limit', (p) => wayOf(p.value)]].filter(([, f]) => has(f)).map(([k]) => k);
      },
      get svg() { return svg; },
    };
  }

  /* A mark of the key by itself, round 0,0; and as a small drawing for the page. */
  const keyMark = (kind) => { const g = el('g', {}); g.append(...mark(0, kind === 'limit' ? 3 : 0, 4, { stable: kind === 'stable', est: kind === 'estimated', way: kind === 'limit' ? -1 : 0 }, colours())); return g; };
  const keySvg = (kind) => { const svg = el('svg', { viewBox: '-7 -7 14 14', width: 14, height: 14, 'aria-hidden': 'true' }); svg.append(keyMark(kind)); return svg.outerHTML; };

  window.KVOT_ENSDF_TRENDS_SVG = { createTrend, keyMark, keySvg };
})();
