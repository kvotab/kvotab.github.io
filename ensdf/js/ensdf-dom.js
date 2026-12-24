/* ==========================================================================
   ENSDF.HTML: WHAT THE DRAWINGS SHARE

   The chart of nuclides (ensdf-chart.js), the chain drawing
   (ensdf-chain.js), the decay scheme (ensdf-scheme-svg.js), the spectrum
   (ensdf-spectrum.js), the inventory chart (ensdf-inventory.js) and the
   page around them set their text in one face, take their colours from the
   page's theme tokens and set the superscripts ensdf-core.js hands out in
   the same way. Those few things are here, once.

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

  /**
   * An energy as the file writes it, "1332.508" or "108+X", without a power
   * of ten that only moves its point: "8355734E-9", the isomer of 229Th, is
   * 0.008355734, to the same last figure, which an uncertainty beside it is
   * one of. "3.1E3" by itself is 3100, and stays as it is beside one.
   */
  function energyText(text, unc) {
    const t = String(text === undefined || text === null ? '' : text).trim();
    const m = /^(\d+)(?:\.(\d*))?E([+-]?\d+)$/i.exec(t);
    if (!m) return t;
    const digits = m[1] + (m[2] || ''), at = m[1].length + Number(m[3]);
    if (at < -5 || (unc && Number(m[3]) > 0)) return t;
    if (at <= 0) return `0.${'0'.repeat(-at)}${digits}`;
    return at < digits.length ? `${digits.slice(0, at)}.${digits.slice(at)}` : digits.padEnd(at, '0');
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

  /** An <svg> as a stand-alone SVG file: a copy, which tidy(copy) may change first. */
  function svgFile(svg, tidy) {
    const copy = svg.cloneNode(true);
    copy.setAttribute('xmlns', NS);
    if (tidy) tidy(copy);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(copy);
  }

  /** A drawing's own size, from its viewBox, however it is zoomed on screen; null while nothing is drawn. */
  function drawnSize(svg) {
    const vb = (svg.getAttribute('viewBox') || '').split(' ').map(Number);
    return vb.length === 4 ? { width: vb[2], height: vb[3] } : null;
  }

  /** A drawing as a stand-alone SVG file, at its own size however it is zoomed on screen, with nothing in it to press. */
  function drawingFile(svg) {
    return svgFile(svg, (copy) => {
      const size = drawnSize(svg);
      if (size) { copy.setAttribute('width', size.width); copy.setAttribute('height', size.height); }
      copy.querySelectorAll('[tabindex],[role]').forEach((e) => { e.removeAttribute('tabindex'); e.removeAttribute('role'); });
    });
  }

  window.KVOT_ENSDF_DOM = { FONT, el, richText, supNodes, energyText, textWidth, cssVar, theme, svgFile, drawnSize, drawingFile };
})();
