/* ==========================================================================
   ENSDF.HTML: WHAT THE DRAWINGS SHARE

   The chart of nuclides (ensdf-chart.js), the chain drawing
   (ensdf-chain.js), the decay scheme (ensdf-scheme-svg.js), the spectrum
   (ensdf-spectrum.js), the inventory chart (ensdf-inventory.js), a line of
   the chart followed (ensdf-trends-svg.js) and the page around them set
   their text in one face, take their colours from the page's theme tokens
   and set the superscripts ensdf-core.js hands out in the same way. Those
   few things are here, once, and with them what makes a drawing a picture
   that stands by itself: its heading, its key and its source.

   One global: KVOT_ENSDF_DOM.
   ========================================================================== */
/* global KVOT_ENSDF_CORE */
(function () {
  'use strict';

  const C = KVOT_ENSDF_CORE;
  const NS = 'http://www.w3.org/2000/svg';

  /* The face a drawing sets its text in, written out: a canvas and a saved
     SVG file take no CSS variable. IBM Plex Sans is the site's (kvot.css
     --font-sans); Verdana stands in where it has not loaded. */
  const FONT = '"IBM Plex Sans", verdana, sans-serif';

  /** An SVG element with these attributes -- those null, undefined or '' left off -- put in parent, if one is given. */
  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null && v !== '') e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  }

  /*
    SVG text with its superscripts raised by dy and set smaller, rather than
    drawn as the Unicode superscript characters ensdf-core.js hands out (why
    not, its supRuns() says), or with baseline-shift, which Firefox ignores.
    The <text> is given its runs as tspans, and returned.
  */
  function richText(textEl, text, size) {
    const rise = Math.round(size * 0.4);
    let up = false;
    for (const r of C.supRuns(text)) {
      const t = el('tspan', {}, textEl);
      if (r.sup) { t.setAttribute('font-size', Math.round(size * 0.72)); t.setAttribute('dy', up ? 0 : -rise); up = true; }
      else if (up) { t.setAttribute('dy', rise); up = false; }
      t.textContent = r.t;
    }
    return textEl;
  }

  /** The same for HTML built without markup -- a hover card, a tooltip: text nodes, the superscripts as <sup>. */
  function supNodes(text) {
    const frag = document.createDocumentFragment();
    for (const r of C.supRuns(text)) {
      if (r.sup) { const s = document.createElement('sup'); s.textContent = r.t; frag.appendChild(s); }
      else frag.appendChild(document.createTextNode(r.t));
    }
    return frag;
  }

  /** How wide a text comes out in a drawing's face at `size` px, superscripts and all. */
  let measurer;
  function textWidth(text, size, bold) {
    if (measurer === undefined) {
      try { measurer = document.createElement('canvas').getContext('2d'); } catch (err) { measurer = null; }
    }
    let w = 0;
    for (const r of C.supRuns(text)) {
      const px = r.sup ? Math.round(size * 0.72) : size;
      if (measurer) { measurer.font = `${bold ? 'bold ' : ''}${px}px ${FONT}`; w += measurer.measureText(r.t).width; }
      else w += r.t.length * px * (bold ? 0.7 : 0.62);
    }
    return w;
  }

  /** A theme token of the page (a CSS custom property), or the fallback where it has none. Read when drawn, so that a saved copy carries plain colours. */
  function cssVar(name, fallback) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }

  /** 'dark' or 'light': the theme the page is in. */
  const theme = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

  /** A drawing's own size, from its viewBox, however it is zoomed on screen; null while nothing is drawn. */
  function drawnSize(svg) {
    const vb = (svg.getAttribute('viewBox') || '').split(' ').map(Number);
    return vb.length === 4 ? { width: vb[2], height: vb[3] } : null;
  }

  /* ---------------------------------------------------------------------
     Pictures
     --------------------------------------------------------------------- */
  /**
   * What fn draws, in the light theme's colours whatever the page is in: a
   * picture is for paper and for slides. The page itself is not drawn
   * meanwhile, and is back in its own theme before it is.
   */
  function inLight(fn, grounds = '') {
    const root = document.documentElement, was = root.getAttribute('data-theme');
    if (grounds) for (const p of GROUNDS) root.style.setProperty(p, grounds);
    if (was === 'dark') root.setAttribute('data-theme', 'light');
    try { return fn(); } finally {
      if (was === 'dark') root.setAttribute('data-theme', was);
      if (grounds) for (const p of GROUNDS) root.style.removeProperty(p);
    }
  }
  /* What the drawings stand on: of one colour, the paper's, where that is asked for. */
  const GROUNDS = ['--nz-chart-bg', '--bg-primary', '--bg-surface'];

  /* A text broken into lines no wider than `width`, at its blanks. */
  function wrapped(text, size, width) {
    const out = [];
    let line = '';
    for (const word of String(text).split(' ')) {
      const more = line ? `${line} ${word}` : word;
      if (line && textWidth(more, size) > width) { out.push(line); line = word; } else line = more;
    }
    if (line) out.push(line);
    return out;
  }

  /** An <svg> as a stand-alone SVG file. */
  const svgFile = (svg) => { svg.setAttribute('xmlns', NS); return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(svg)}`; };

  /**
   * A drawing with what a picture of it needs by itself: a heading, what it
   * shows and by which settings, a key to its colours and lines, and where
   * the data are from.
   *
   * @param {Object} p
   * @param {string} [p.title] - "Decay chain of ²³⁸U"
   * @param {string[]} [p.lines] - under it
   * @param {SVGSVGElement} p.drawing - with a viewBox; copied
   * @param {Array<{text: string, colour?: string, edge?: string, line?: {width: number, dash?: string}, mark?: SVGElement}>} [p.keys]
   *   each a patch of a colour, or a piece of a line of it, or a mark drawn
   *   round the middle of 14 by 14
   * @param {string} [p.keysTitle]
   * @param {string} [p.source] - "ENSDF 2026-09-01"
   * @returns {{svg: string, width: number, height: number}} a file by itself
   */
  function framed(p) {
    const M = 18;
    const size = drawnSize(p.drawing) || { width: +p.drawing.getAttribute('width') || 600, height: +p.drawing.getAttribute('height') || 400 };
    const inner = Math.max(size.width, 520), width = Math.ceil(inner + 2 * M);
    const ink = cssVar('--text-primary', '#161b22'), muted = cssVar('--text-muted', '#5d6773'), bg = cssVar('--nz-chart-bg', '#ffffff');
    const svg = el('svg', { 'font-family': FONT });
    const paper = el('rect', { x: 0, y: 0, width, fill: bg }, svg);
    let y = p.title ? M + 14 : p.lines && p.lines.length ? M + 9 : M + 4;
    for (const t of p.title ? wrapped(p.title, 17, inner) : []) { richText(el('text', { x: M, y, fill: ink, 'font-size': 17, 'font-weight': 600 }, svg), t, 17); y += 22; }
    y -= 4;
    for (const l of p.lines || []) for (const t of wrapped(l, 12, inner)) { richText(el('text', { x: M, y, fill: muted, 'font-size': 12 }, svg), t, 12); y += 16; }
    const at = el('svg', { x: M, y, width: size.width, height: size.height, viewBox: `0 0 ${size.width} ${size.height}` }, svg);
    const copy = p.drawing.cloneNode(true);
    if (copy.getAttribute('font-size')) at.setAttribute('font-size', copy.getAttribute('font-size'));
    copy.querySelectorAll('[tabindex],[role]').forEach((e) => { for (const a of ['tabindex', 'role', 'aria-label', 'aria-pressed', 'aria-current']) e.removeAttribute(a); });
    copy.querySelectorAll('[data-screen]').forEach((e) => e.remove());   // what only the pointer needs
    at.append(...copy.childNodes);
    y += size.height + 8;
    if (p.keys && p.keys.length) {
      if (p.keysTitle) { richText(el('text', { x: M, y: y + 12, fill: ink, 'font-size': 12, 'font-weight': 600 }, svg), p.keysTitle, 12); y += 18; }
      let x = M;
      for (const k of p.keys) {
        const w = 24 + textWidth(k.text, 12) + 16;
        if (x > M && x + w - 16 > M + inner) { x = M; y += 18; }
        if (k.mark) el('g', { transform: `translate(${x + 7} ${y + 8})` }, svg).append(k.mark);
        else if (k.line) el('line', { x1: x, y1: y + 8, x2: x + 18, y2: y + 8, stroke: k.colour, 'stroke-width': k.line.width || 2, 'stroke-dasharray': k.line.dash }, svg);
        else el('rect', { x, y: y + 2, width: 14, height: 12, rx: 2, fill: k.colour, stroke: k.edge }, svg);
        richText(el('text', { x: x + 24, y: y + 12, fill: ink, 'font-size': 12 }, svg), k.text, 12);
        x += w;
      }
      y += 26;
    }
    for (const t of p.source ? wrapped(p.source, 11, inner) : []) { el('text', { x: M, y: y + 10, fill: muted, 'font-size': 11 }, svg).textContent = t; y += 15; }
    const height = Math.ceil(y + M - 4);
    paper.setAttribute('height', height);
    for (const [k, v] of [['viewBox', `0 0 ${width} ${height}`], ['width', width], ['height', height]]) svg.setAttribute(k, v);
    return { svg: svgFile(svg), width, height };
  }

  /**
   * A drawing board that writes down what is drawn on it as SVG, for what is
   * drawn on a canvas on the page: the few things of a canvas's context that
   * the chart of nuclides uses.
   */
  function svgBoard(width, height) {
    const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, width, height, 'font-family': FONT });
    const f = (v) => +v.toFixed(2);
    let now = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, font: `10px ${FONT}`, textAlign: 'left', textBaseline: 'alphabetic', lineCap: 'butt', dash: [] };
    const kept = [];
    let path = '';
    const board = {
      get svg() { return svg; },
      setTransform() { /* drawn at its own size */ },
      save() { kept.push({ ...now, dash: now.dash.slice() }); },
      restore() { if (kept.length) now = kept.pop(); },
      setLineDash(d) { now.dash = d.slice(); },
      beginPath() { path = ''; },
      moveTo(x, y) { path += `M${f(x)},${f(y)}`; },
      lineTo(x, y) { path += `L${f(x)},${f(y)}`; },
      closePath() { path += 'z'; },
      rect(x, y, w, h) { path += `M${f(x)},${f(y)}h${f(w)}v${f(h)}h${f(-w)}z`; },
      roundRect(x, y, w, h, r) { path += `M${f(x + r)},${f(y)}h${f(w - 2 * r)}a${f(r)},${f(r)} 0 0 1 ${f(r)},${f(r)}v${f(h - 2 * r)}a${f(r)},${f(r)} 0 0 1 ${f(-r)},${f(r)}h${f(2 * r - w)}a${f(r)},${f(r)} 0 0 1 ${f(-r)},${f(-r)}v${f(2 * r - h)}a${f(r)},${f(r)} 0 0 1 ${f(r)},${f(-r)}z`; },
      /* Whole circles are all that is drawn. */
      arc(x, y, r) { path += `M${f(x - r)},${f(y)}a${f(r)},${f(r)} 0 1 0 ${f(2 * r)},0a${f(r)},${f(r)} 0 1 0 ${f(-2 * r)},0`; },
      fill() { el('path', { d: path, fill: now.fillStyle, 'fill-opacity': now.globalAlpha < 1 ? now.globalAlpha : null }, svg); },
      stroke() { el('path', { d: path, fill: 'none', stroke: now.strokeStyle, 'stroke-width': now.lineWidth, 'stroke-opacity': now.globalAlpha < 1 ? now.globalAlpha : null, 'stroke-linecap': now.lineCap === 'butt' ? null : now.lineCap, 'stroke-dasharray': now.dash.join(' ') }, svg); },
      fillRect(x, y, w, h) { el('rect', { x: f(x), y: f(y), width: f(w), height: f(h), fill: now.fillStyle, 'fill-opacity': now.globalAlpha < 1 ? now.globalAlpha : null }, svg); },
      strokeRect(x, y, w, h) { el('rect', { x: f(x), y: f(y), width: f(w), height: f(h), fill: 'none', stroke: now.strokeStyle, 'stroke-width': now.lineWidth }, svg); },
      measureText(t) { const m = /^(?:(\d+|bold) )?([\d.]+)px/.exec(now.font); return { width: textWidth(t, +m[2], !!m[1]) }; },
      fillText(t, x, y) {
        const m = /^(?:(\d+|bold) )?([\d.]+)px/.exec(now.font), size = +m[2];
        /* The middle of small letters and figures, by hand: not every program that opens the file knows dominant-baseline. */
        const down = now.textBaseline === 'middle' ? size * 0.35 : 0;
        el('text', { x: f(x), y: f(y + down), 'font-size': f(size), 'font-weight': m[1], 'text-anchor': { center: 'middle', right: 'end' }[now.textAlign], fill: now.fillStyle }, svg).textContent = t;
      },
    };
    for (const k of Object.keys(now)) if (k !== 'dash') Object.defineProperty(board, k, { get: () => now[k], set: (v) => { now[k] = v; } });
    return board;
  }

  window.KVOT_ENSDF_DOM = { FONT, el, richText, supNodes, energyText: C.energyText, textWidth, cssVar, theme, drawnSize, inLight, framed, svgBoard };
})();
