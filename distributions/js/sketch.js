/* ==========================================================================
   distributions.html: SMALL PICTURES

   A distribution, or several on one scale, as a small SVG with no axes: the
   shape of a family on its card in the family picker, and on a phone the
   distributions above their editor, where the charts are out of sight.
   ========================================================================== */

import { axisRange } from './chart.js';

const NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/**
 * @param {Array<{D: Object, colour: string, dash?: string, strong?: boolean}>} list   the last on top
 * @param {{width?: number, height?: number, pmin?: number, pmax?: number, logx?: boolean}} [opts]
 * @returns {SVGElement}
 */
export function sketch(list, { width = 120, height = 46, pmin = 1, pmax = 99, logx = false } = {}) {
  const out = svg('svg', { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'ds-sketch' });
  const base = height - 1.5;
  out.append(svg('line', { x1: 0, x2: width, y1: base, y2: base, class: 'ds-sketch-axis' }));
  if (!list.length) return out;
  const s = { logx, showData: false, pmin, pmax, xmin: NaN, xmax: NaN };
  const [lo, hi] = axisRange(list, s);
  const at = logx ? (t) => lo * (hi / lo) ** t : (t) => lo + (hi - lo) * t;
  const place = logx ? (x) => (width * Math.log(x / lo)) / Math.log(hi / lo) : (x) => (width * (x - lo)) / (hi - lo);
  const heightOf = (D, x) => { const f = D.pdf(x); return logx ? f * x : f; };
  /* the highest that the middle nine tenths of any of them reach: a peak without end is cut there */
  let top = 0;
  for (const { D } of list) {
    if (D.kind === 'discrete') { for (const p of D.atoms()[1]) top = Math.max(top, p); continue; }
    for (let i = 0; i <= 36; i++) { const f = heightOf(D, D.quantile(0.05 + 0.025 * i)); if (Number.isFinite(f)) top = Math.max(top, f); }
  }
  if (!(top > 0)) return out;
  const y = (f) => Math.max(-height, base - ((height - 6) * f) / top);
  const n = Math.min(240, Math.max(80, Math.round(width / 1.5)));
  for (const { D, colour, dash, strong } of list) {
    const pen = { stroke: colour, 'stroke-width': strong ? 2.2 : 1.6, fill: 'none', 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round', ...(dash === 'dash' ? { 'stroke-dasharray': '5 3' } : {}) };
    if (D.kind === 'discrete') {
      const [xs, ps] = D.atoms();
      let d = '';
      for (let i = 0; i < xs.length; i++) if (xs[i] >= lo && xs[i] <= hi) d += `M${place(xs[i]).toFixed(1)} ${base}V${y(ps[i]).toFixed(1)}`;
      out.append(svg('path', { ...pen, d, 'stroke-width': xs.length > 60 ? 1 : 2.4 }));
      continue;
    }
    let d = '';
    const xs = Array.from({ length: n + 1 }, (_, i) => at(i / n));
    /* where the values begin or end the curve may stand straight up: a point on either side of it */
    for (const e of D.support) if (e > lo && e < hi) xs.push(e - 1e-6 * (hi - lo), e + 1e-6 * (hi - lo));
    xs.sort((a, b) => a - b);
    for (const x of xs) {
      const f = heightOf(D, x);
      d += `${d ? 'L' : 'M'}${place(x).toFixed(1)} ${(f === Infinity ? -height : y(Number.isFinite(f) ? f : 0)).toFixed(1)}`;
    }
    out.append(svg('path', { d: `${d}L${width} ${base}L0 ${base}Z`, fill: colour, 'fill-opacity': 0.12, stroke: 'none' }), svg('path', { ...pen, d }));
  }
  return out;
}
