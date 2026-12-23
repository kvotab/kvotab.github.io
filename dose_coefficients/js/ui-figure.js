/*
  dose_coefficients.html: a drawing of the page saved as a picture.

  The Model tab's drawing is SVG that the page's stylesheet paints. To stand
  by itself it takes with it what the stylesheet gives each of its elements,
  the ground it stands on, and the faces of the page's font that its text
  uses, the files whole: then any program shows it as the page does. A PNG is
  the browser's own picture of that, twice as large.
*/
import { h, download } from './ui-base.js';
import { menuSaid, whyNot } from './ui-menu.js';

// What an element takes from its parent, and what it does not (with the value it has where none is given).
const INHERITED = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'font-family', 'font-size', 'font-weight', 'font-style',
  'letter-spacing', 'text-anchor', 'dominant-baseline', 'paint-order', 'marker-end'];
const OWN = { opacity: '1' };
/* A colour mixed in the stylesheet is computed as color(srgb ...), which few drawing programs read. */
const colour = (v) => v.replace(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/g, (_, r, g, b, a) => {
  const c = [r, g, b].map((x) => Math.round(255 * Math.min(1, Math.max(0, Number(x))))).join(', ');
  return a === undefined ? `rgb(${c})` : `rgba(${c}, ${a})`;
});

/* The clone given what the original has from the stylesheet; what only the page uses of it, its marks for the pointer and what does not show, is left out. */
function dress(from, to, above) {
  const css = getComputedStyle(from);
  const style = [...INHERITED.filter((p) => !above || css.getPropertyValue(p) !== above.getPropertyValue(p)), ...Object.keys(OWN).filter((p) => css.getPropertyValue(p) !== OWN[p])]
    .map((p) => `${p}:${colour(css.getPropertyValue(p))}`);
  for (const a of [...to.attributes]) if (/^(data-|aria-|class$|tabindex$|role$|style$)/.test(a.name)) to.removeAttribute(a.name);
  if (style.length) to.setAttribute('style', style.join(';'));
  const upper = css.textTransform === 'uppercase';
  const kids = [...to.childNodes];
  [...from.childNodes].forEach((f, i) => {
    if (f.nodeType === Node.TEXT_NODE) { if (upper) kids[i].textContent = f.textContent.toUpperCase(); return; }
    if (f.nodeType !== Node.ELEMENT_NODE) return;
    if (f.classList.contains('hit') || (getComputedStyle(f).display === 'none' && !f.closest('defs'))) { kids[i].remove(); return; }
    dress(f, kids[i], css);
  });
}

/* The page's own faces that the text of a drawing is written with, their files in them. */
const inRange = (range, points) => !range || range.split(',').some((r) => {
  const [a, b] = r.trim().replace(/^U\+/i, '').split('-').map((x) => parseInt(x, 16));
  return points.some((p) => p >= a && p <= (Number.isFinite(b) ? b : a));
});
async function facesOf(svg) {
  const texts = [...svg.querySelectorAll('text, tspan')].filter((t) => t.textContent.trim() && t.getClientRects().length).map((t) => {
    const s = getComputedStyle(t);
    return { family: s.fontFamily.split(',')[0].replace(/["']/g, '').trim(), weight: Number(s.fontWeight), style: s.fontStyle, text: t.textContent };
  });
  const out = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = [...sheet.cssRules]; } catch { continue; } // another site's: not read
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const get = (p) => r.style.getPropertyValue(p), family = get('font-family').replace(/["']/g, '').trim();
      const [low, high = low] = get('font-weight').split(/\s+/).map(Number);
      const points = [...new Set(texts.filter((t) => t.family === family && t.style === (get('font-style') || 'normal') && t.weight >= (low || 400) && t.weight <= (high || 400)).flatMap((t) => [...t.text].map((c) => c.codePointAt(0))))];
      if (!points.length || !inRange(get('unicode-range'), points)) continue;
      const url = /url\(["']?([^"')]+)["']?\)/.exec(get('src'))?.[1];
      if (!url) continue;
      const file = await fetch(new URL(url, sheet.href || location.href)).then((x) => { if (!x.ok) throw new Error(`the font did not load (${x.status})`); return x.arrayBuffer(); });
      let bytes = '';
      for (const b of new Uint8Array(file)) bytes += String.fromCharCode(b);
      out.push(`@font-face{font-family:"${family}";font-style:${get('font-style') || 'normal'};font-weight:${get('font-weight')};src:url(data:font/woff2;base64,${btoa(bytes)}) format("woff2");unicode-range:${get('unicode-range')}}`);
    }
  }
  return out.join('\n');
}

/** A drawing of the page as the text of an SVG file, with its size: { text, width, height }. */
async function drawingText(svg) {
  const width = Math.ceil(svg.viewBox.baseVal?.width || svg.clientWidth), height = Math.ceil(svg.viewBox.baseVal?.height || svg.clientHeight);
  const ground = colour(getComputedStyle(svg.parentElement).backgroundColor);
  const copy = svg.cloneNode(true);
  document.createDocumentFragment().append(copy);
  dress(svg, copy, null);
  const faces = await facesOf(svg);
  const el = (tag, attrs, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text) e.textContent = text; return e; };
  copy.prepend(el('style', {}, faces), el('rect', { width, height, style: `fill:${ground};stroke:none` }));
  return { text: `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(copy)}`, width, height };
}
async function picture({ text, width, height }, scale = 2) {
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(scale, 16000 / Math.max(width, height)), canvas = h('canvas', { width: Math.round(width * k), height: Math.round(height * k) });
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => { canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('the browser made no picture'))), 'image/png'); });
  } finally { URL.revokeObjectURL(url); }
}

/** A drawing saved under a name, `as` 'svg' or 'png'; el is the menu's item. */
export async function saveDrawing(svg, name, as, el) {
  if (!svg) { menuSaid(el, 'There is no drawing to save.', true); return; }
  try {
    menuSaid(el, 'Making the picture…');
    const drawn = await drawingText(svg);
    download(as === 'svg' ? new Blob([drawn.text], { type: 'image/svg+xml' }) : await picture(drawn), `${name}.${as}`);
    menuSaid(el, `Saved: ${name}.${as}`);
  } catch (err) { menuSaid(el, `Not saved: ${whyNot(err)}.`, true); }
}
