/* ==========================================================================
   ENSDF.HTML: THE LINES OF A NUCLIDE DRAWN

   The chart of the Radiation tab: every gamma ray, or every alpha particle,
   a stick at its energy as high as its intensity, on a logarithmic or a
   linear axis. The strongest have their energies written over them, as many
   as there is room for. Pointing picks out the line nearest the pointer, a
   strong one before a weak one beside it, and the page is told which; a
   click is told as well. A drag across the chart shows that part of it
   alone. With the keyboard on the chart, the arrow keys go from line to line
   and to the stronger and the weaker, and + and - to a part and back. The
   lines can be of several kinds -- of a nuclide and its daughters, or of its
   ways of decay -- each in a colour of its own, and one kind can be picked
   out.

   SVG, drawn from the page's theme tokens when it is drawn. What only a
   pointer needs is marked data-screen, and is not in a saved picture.

   One global: KVOT_ENSDF_SPECTRUM.
   ========================================================================== */
/* global KVOT_ENSDF_DOM, KVOT_ENSDF_INVENTORY */
(function () {
  'use strict';

  const DOM = KVOT_ENSDF_DOM;
  const INV = KVOT_ENSDF_INVENTORY;
  const { el, richText, textWidth } = DOM;

  /* No more decades than this under the strongest line on a logarithmic axis: a weaker line is under it. */
  const DECADES = 6;
  const LABEL = 10;
  const f1 = (v) => Math.round(v * 10) / 10;

  function colours() {
    const v = DOM.cssVar;
    return {
      bg: v('--bg-surface', '#f8f9fb'), ink: v('--text-primary', '#161b22'), muted: v('--text-muted', '#5d6773'),
      grid: v('--border-color', '#dbe0e6'), axis: v('--text-secondary', '#454e59'), accent: v('--accent-line', '#b0682a'),
    };
  }

  /**
   * @param {HTMLElement} host - an empty element; the chart fills its width
   * @param {Object} [opt]
   * @param {function(Object|null, PointerEvent)} [opt.onPoint] - the line under
   *   the pointer, or null when there is none
   * @param {function(Object|null)} [opt.onPick] - a click on a line, or beside every line
   * @param {function(Array|null)} [opt.onRange] - the part shown, [from, to] in keV, or null for all of it
   * @param {number} [opt.width] - of a chart for a picture, which has no width to fill and no keys
   */
  function createSpectrum(host, opt = {}) {
    const svg = el('svg', opt.width ? { class: 'nz-spec-svg' } : { class: 'nz-spec-svg', role: 'application', 'aria-roledescription': 'chart', tabindex: 0 });
    if (!opt.width) svg.addEventListener('keydown', onKey);
    host.appendChild(svg);
    let data = null;
    let geo = null;
    let range = null;     // [from, to] keV, or null for all
    let hot = null;       // the line pointed at
    let picked = null;    // the line a click left marked
    let only = null;      // the kinds picked out, a Set of their keys, or null for all
    let marks = null;     // the group the marked line is drawn in
    let groups = new Map();

    /**
     * @param {Object} d - {lines: [{e, i, key, made}], in the order of their
     *   energy; kinds: [{key, color}]; log; close: whether the axis may
     *   begin near the lowest line, and not at nought; xTitle; yTitle;
     *   label: what the chart is, for a screen reader; what: what is drawn,
     *   so that a part shown and a line picked stay while the same is drawn
     *   again}
     */
    function render(d) {
      if (!data || !d || data.what !== d.what) { range = null; picked = null; }
      data = d;
      hot = null;
      draw();
    }

    function draw() {
      svg.replaceChildren();
      groups = new Map();
      const d = data;
      const col = colours();
      const W = opt.width || Math.max(260, Math.round(host.clientWidth || 400));
      const H = Math.round(Math.max(180, Math.min(320, W * 0.48)));
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('width', W);
      svg.setAttribute('height', H);
      svg.setAttribute('font-family', DOM.FONT);
      svg.setAttribute('aria-label', d.label);
      el('rect', { x: 0, y: 0, width: W, height: H, fill: col.bg }, svg);
      const m = { l: 44, r: 10, t: 24, b: 34 };
      const pw = W - m.l - m.r, ph = H - m.t - m.b;

      /* Across: from a little before nought, so that a line of a few keV
         stands clear of the axis's numbers, to a little past the highest
         line; or, for what lies all of it far up, as alpha particles do,
         about the lines; or the part the reader has dragged over. */
      const lo = d.lines[0].e, hi = d.lines[d.lines.length - 1].e;
      let x0 = -hi * 0.025, x1 = hi * 1.04;
      if (d.close && lo > 0.4 * hi) { const pad = Math.max((hi - lo) * 0.08, hi * 0.02); x0 = Math.max(0, lo - pad); x1 = hi + pad; }
      if (range) [x0, x1] = range;
      const seen = d.lines.filter((l) => l.e >= x0 && l.e <= x1);
      const top = Math.max(0, ...(seen.length ? seen : d.lines).map((l) => l.i));
      let y0, y1;
      if (d.log) {
        /* Room over the strongest for its energy, and under the weakest for a stick to be seen. */
        y1 = top * 2.5;
        const least = Math.min(...(seen.length ? seen : d.lines).map((l) => l.i));
        y0 = Math.min(y1 / 100, Math.max(least * 0.4, y1 * Math.pow(10, -DECADES)));
      } else { y0 = 0; y1 = top * 1.14; }
      const fx = (e) => m.l + (pw * (e - x0)) / (x1 - x0 || 1);
      const fy = d.log ? (v) => m.t + ph * (1 - Math.log10(Math.max(v, y0) / y0) / Math.log10(y1 / y0)) : (v) => m.t + ph * (1 - v / y1);
      const drawn = seen.filter((l) => l.i > y0);
      geo = { m, pw, ph, W, H, x0, x1, fx, fy, drawn, whole: !range };

      const grid = el('g', { stroke: col.grid, 'stroke-width': 1 }, svg);
      const labels = el('g', { 'font-size': LABEL, fill: col.muted }, svg);
      for (const v of d.log ? INV.logTicks(y0, y1) : INV.linTicks(0, y1)) {
        const y = f1(fy(v));
        el('line', { x1: m.l, y1: y, x2: m.l + pw, y2: y }, grid);
        richText(el('text', { x: m.l - 5, y: y + 3.5, 'text-anchor': 'end' }, labels), INV.numText(v), LABEL);
      }
      for (const e of INV.linTicks(x0, x1, Math.max(3, pw / 48))) {
        const x = f1(fx(e));
        el('line', { x1: x, y1: m.t + ph, x2: x, y2: m.t + ph + 4, stroke: col.axis }, grid);
        el('text', { x, y: m.t + ph + 15, 'text-anchor': 'middle' }, labels).textContent = String(+e.toPrecision(8));
      }
      el('path', { d: `M${m.l},${m.t + ph} H${m.l + pw}`, stroke: col.axis, 'stroke-width': 1 }, svg);
      richText(el('text', { x: m.l + pw / 2, y: H - 5, 'text-anchor': 'middle', 'font-size': 11, fill: col.axis }, svg), d.xTitle, 11);
      richText(el('text', { x: 6, y: 13, 'font-size': 11, fill: col.axis }, svg), d.yTitle, 11);

      /* The sticks, those of one kind in one path: a weak line under a strong one is drawn first. */
      const base = m.t + ph;
      const colour = new Map(d.kinds.map((k) => [k.key, k.color]));
      for (const k of d.kinds.slice().reverse()) {
        const own = drawn.filter((l) => l.key === k.key);
        if (!own.length) continue;
        const g = el('g', { class: 'nz-spec-kind', 'data-key': k.key, fill: 'none', stroke: k.color, 'stroke-width': 1.8 }, svg);
        const path = (ls, dash) => { if (ls.length) el('path', { d: ls.map((l) => `M${f1(fx(l.e))},${base}V${f1(fy(l.i))}`).join(''), 'stroke-dasharray': dash }, g); };
        path(own.filter((l) => !l.made), null);
        path(own.filter((l) => l.made), '3 2');
        groups.set(k.key, g);
      }

      /* The energies of the strongest, each over its stick where no stick or label is in its way. */
      const names = el('g', { 'font-size': LABEL, fill: col.ink, 'text-anchor': 'middle', stroke: col.bg, 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' }, svg);
      const boxes = [];
      for (const l of drawn.slice().sort((p, q) => q.i - p.i)) {
        if (boxes.length >= pw / 34) break;
        const t = l.e.toFixed(1);
        const w = textWidth(t, LABEL);
        const y = fy(l.i) - 4;
        if (y - LABEL < 14) continue;
        /* Over the stick, or, where that is taken, ending or beginning at it. */
        for (const shift of [0, -w / 2 + 1, w / 2 - 1]) {
          const x = Math.max(m.l + w / 2 + 1, Math.min(m.l + pw - w / 2 + 6, fx(l.e) + shift));
          const b = { x0: x - w / 2 - 2, x1: x + w / 2 + 2, y0: y - LABEL, y1: y + 2 };
          if (boxes.some((o) => o.x0 < b.x1 && o.x1 > b.x0 && o.y0 < b.y1 && o.y1 > b.y0)) continue;
          if (drawn.some((o) => o !== l && fx(o.e) > b.x0 && fx(o.e) < b.x1 && fy(o.i) < b.y1)) continue;
          boxes.push(b);
          el('text', { x: f1(x), y: f1(y), 'data-key': l.key }, names).textContent = t;
          break;
        }
      }
      groups.set('names', names);

      marks = el('g', { class: 'nz-spec-mark', 'pointer-events': 'none', 'data-screen': 1 }, svg);
      geo.colour = colour;
      geo.ink = col.ink;
      geo.bg = col.bg;
      const brush = el('rect', { class: 'nz-spec-brush', 'data-screen': 1, x: 0, y: m.t, width: 0, height: ph, fill: col.accent, 'fill-opacity': 0.18, visibility: 'hidden' }, svg);
      const hit = el('rect', { class: 'nz-spec-hit', 'data-screen': 1, x: m.l, y: 0, width: pw, height: base, fill: 'transparent' }, svg);
      listen(hit, brush);
      paintOnly();
      paintMark();
    }

    const at = (ev) => {
      const r = svg.getBoundingClientRect();
      return { x: (ev.clientX - r.left) * (geo.W / r.width), y: (ev.clientY - r.top) * (geo.H / r.height) };
    };

    /* The line meant by a place across: the strongest within a few pixels, else the nearest within reach. */
    function lineAt(x, reach) {
      let near = null, strong = null;
      for (const l of geo.drawn) {
        if (only && !only.has(l.key)) continue;
        const d = Math.abs(geo.fx(l.e) - x);
        if (d <= 3 && (!strong || l.i > strong.i)) strong = l;
        if (d <= reach && (!near || d < near.d)) near = { d, l };
      }
      return strong || (near && near.l);
    }

    function listen(hit, brush) {
      let from = null, drag = false, dropped = false;
      const clamp = (x) => Math.max(geo.m.l, Math.min(geo.m.l + geo.pw, x));
      hit.addEventListener('pointerdown', (ev) => {
        if (ev.button) return;
        from = clamp(at(ev).x);
        drag = false;
        dropped = false;
      });
      hit.addEventListener('pointermove', (ev) => {
        const x = clamp(at(ev).x);
        if (from !== null && !(ev.buttons & 1)) { from = null; drag = false; brush.setAttribute('visibility', 'hidden'); }
        if (from !== null && (drag || Math.abs(x - from) > 6)) {
          if (!drag) { drag = true; hit.setPointerCapture(ev.pointerId); point(null, ev); }
          brush.setAttribute('x', Math.min(x, from));
          brush.setAttribute('width', Math.abs(x - from));
          brush.setAttribute('visibility', 'visible');
          return;
        }
        if (ev.pointerType !== 'touch') point(lineAt(x, 14), ev);
      });
      const end = (ev, done) => {
        if (from !== null && drag && done) {
          const a = from, b = clamp(at(ev).x);
          dropped = true;
          from = null;
          drag = false;
          const e = (x) => Math.max(0, geo.x0 + ((x - geo.m.l) / geo.pw) * (geo.x1 - geo.x0));
          const to = [e(Math.min(a, b)), e(Math.max(a, b))];
          /* Of a part with no line in it there is nothing to show. */
          if (Math.abs(b - a) > 6 && data.lines.some((l) => l.e >= to[0] && l.e <= to[1])) setRange(to); else brush.setAttribute('visibility', 'hidden');
          return;
        }
        from = null;
        drag = false;
        brush.setAttribute('visibility', 'hidden');
      };
      hit.addEventListener('pointerup', (ev) => end(ev, true));
      hit.addEventListener('pointercancel', (ev) => end(ev, false));
      hit.addEventListener('pointerleave', (ev) => { if (!drag) point(null, ev); });
      hit.addEventListener('click', (ev) => {
        if (dropped) { dropped = false; return; }
        const l = lineAt(at(ev).x, ev.pointerType === 'touch' ? 22 : 14);
        picked = l && l !== picked ? l : null;
        paintMark();
        if (opt.onPick) opt.onPick(picked);
      });
    }

    function point(l, ev) {
      if (l !== hot) { hot = l; paintMark(); }
      if (opt.onPoint) opt.onPoint(l, ev);
    }

    /* The line pointed at, or the one picked, drawn once more over the rest with a dot at its top. */
    function paintMark() {
      if (!marks) return;
      marks.replaceChildren();
      const l = hot || picked;
      if (!l || !geo.drawn.includes(l)) return;
      const x = f1(geo.fx(l.e)), y = f1(geo.fy(l.i));
      el('path', { d: `M${x},${geo.m.t + geo.ph}V${y}`, stroke: geo.ink, 'stroke-width': 2.6, fill: 'none' }, marks);
      el('circle', { cx: x, cy: y, r: 4, fill: geo.colour.get(l.key), stroke: geo.bg, 'stroke-width': 2 }, marks);
    }

    function paintOnly() {
      for (const [key, g] of groups) {
        if (key === 'names') { for (const t of g.children) t.setAttribute('opacity', !only || only.has(t.dataset.key) ? 1 : 0.15); continue; }
        g.setAttribute('opacity', !only || only.has(key) ? 1 : 0.12);
      }
    }

    /** The part shown, [from, to] in keV, or null for all of it. */
    function setRange(to) {
      range = to;
      hot = null;
      draw();
      if (opt.onRange) opt.onRange(range);
    }

    /*
      The keyboard on the chart: to the next line up or down in energy with
      the arrow keys to the sides, to the next stronger or weaker with those
      up and down, Home and End to the first and the last, each picked as by
      a click. + shows the part about the line picked, - one twice as wide,
      and 0 all of it. Escape lets go of the line, and then of the part.
    */
    function onKey(ev) {
      if (!data || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const lines = geo.drawn.filter((l) => !only || only.has(l.key));
      const to = (l) => { if (l) { picked = l; hot = null; paintMark(); if (opt.onPick) opt.onPick(l); } };
      const on = lines.indexOf(picked);
      const byStrength = () => lines.slice().sort((p, q) => q.i - p.i || p.e - q.e);
      /* The strongest is where to begin. */
      const step = (list, by) => { const i = list.indexOf(picked); return i < 0 ? byStrength()[0] : list[i + by]; };
      const about = (f) => {
        const [lo, hi] = [data.lines[0].e, data.lines[data.lines.length - 1].e];
        const mid = on >= 0 ? picked.e : (geo.x0 + geo.x1) / 2, half = ((geo.x1 - geo.x0) / 2) * f;
        const next = [Math.max(0, mid - half), mid + half];
        if (next[0] <= lo && next[1] >= hi) setRange(null);
        else if (half > 0.5 && data.lines.some((l) => l.e >= next[0] && l.e <= next[1])) setRange(next);
      };
      if (ev.key === 'ArrowRight') to(step(lines, 1));
      else if (ev.key === 'ArrowLeft') to(step(lines, -1));
      else if (ev.key === 'ArrowUp') to(step(byStrength(), -1));
      else if (ev.key === 'ArrowDown') to(step(byStrength(), 1));
      else if (ev.key === 'Home') to(lines[0]);
      else if (ev.key === 'End') to(lines[lines.length - 1]);
      else if (ev.key === '+' || ev.key === '=') about(0.5);
      else if (ev.key === '-' || ev.key === '_') { if (range) about(2); }
      else if (ev.key === '0') setRange(null);
      else if (ev.key === 'Escape' && (picked || range)) { if (picked) { picked = null; paintMark(); if (opt.onPick) opt.onPick(null); } else setRange(null); }
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    }

    return {
      render,
      setRange,
      /** Drawn again at the width its host has now. */
      resize() { if (data) draw(); },
      /** One kind picked out, or several (a Set of their keys), the others faint; null for all. */
      setOnly(keys) { only = keys && keys.size ? keys : null; paintOnly(); },
      /** The line marked, or none. */
      pick(l) { picked = l || null; paintMark(); },
      get range() { return range; },
      get picked() { return picked; },
      /** How many lines are in the part shown, and how many of them stand over the foot of the axis. */
      get counts() { return { seen: data ? data.lines.filter((l) => l.e >= geo.x0 && l.e <= geo.x1).length : 0, drawn: geo ? geo.drawn.length : 0 }; },
      /** The keys of the kinds with a line drawn in the part shown. */
      get kinds() { return [...new Set(geo ? geo.drawn.map((l) => l.key) : [])]; },
      get svg() { return svg; },
    };
  }

  window.KVOT_ENSDF_SPECTRUM = { createSpectrum };
})();
