/* ==========================================================================
   distributions.html: THE CHARTS

   Figures for Plotly from evaluated distributions: density (or
   probability), cumulative and exceedance probability, quantile function
   and hazard rate, for the Chart tab and for the Fit tab's diagnostics.

   A continuous curve is evaluated on a grid even across the axis and on a
   grid of quantiles, merged, so that the tails and the region where the
   probability is are both drawn finely, and a density that jumps at the end
   of its support is drawn with its edge. A discrete distribution is drawn
   as stems (its probabilities) or steps (its cumulative curves).

   On the curves, when asked for: the mean, the median, the mode and chosen
   percentiles of each distribution, and the area between two values under
   the selected one.

   Of data that are known in part only as limits (limits.js), a histogram has
   the values that are known, as shares of them all, and the cumulative curve
   is the one the limits leave them.

   Every point of a curve is drawn: Plotly otherwise leaves out those near a
   straight line, and in a wide chart the corners that makes are seen.

   Marks follow the page's chart rules: 2px lines, a 10 % wash under a
   density, hairline solid grid, the legend above the plot whenever there are
   two or more distributions, one tooltip listing every curve at the x under
   the pointer, value first. Names are escaped before they reach Plotly.

   No page in it but for theme() and colourKey(): plotter.js puts a figure in
   its place.
   ========================================================================== */

import { normQuantile, normCdf, LN10 } from './special.js';
import { escapeHtml, fmt, parseCount, parseNum } from './format.js';
import { binCount } from './empirical.js';
import { once } from './once.js';
import { countLimits, stepLine, positionsOf } from './limits.js';

export const FUNCTIONS = {
  pdf: { label: 'Density / probability', short: 'f(x)' },
  cdf: { label: 'Cumulative probability', short: 'F(x)' },
  sf: { label: 'Exceedance probability', short: '1 − F(x)' },
  quantile: { label: 'Quantile function', short: 'Q(p)' },
  hazard: { label: 'Hazard rate', short: 'h(x)' },
};

/* ---- theme ------------------------------------------------------------------------- */

/** The colours of the light theme, as distributions.css and kvot.css have them: what a saved picture is drawn in. */
export const LIGHT = {
  series: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948'],
  data: '#798490', bg: '#ffffff', text: '#161b22', text2: '#454e59', muted: '#5d6773', grid: '#dbe0e6',
};

/** The colours of the page's theme as it is drawn now. */
export function theme() {
  const root = document.querySelector('.ds') || document.documentElement;
  const cs = getComputedStyle(root);
  const doc = getComputedStyle(document.documentElement);
  const v = (name, fallback) => (cs.getPropertyValue(name) || doc.getPropertyValue(name) || fallback).trim() || fallback;
  return {
    series: LIGHT.series.map((c, i) => v(`--ds-c${i + 1}`, c)),
    data: v('--ds-data', LIGHT.data),
    bg: v('--bg-primary', LIGHT.bg),
    text: v('--text-primary', LIGHT.text),
    text2: v('--text-secondary', LIGHT.text2),
    muted: v('--text-muted', LIGHT.muted),
    grid: v('--border-color', LIGHT.grid),
  };
}

/** The colour and dash of a distribution's slot (0..15). */
export function slotStyle(slot, th) {
  return { colour: th.series[slot % 8], dash: slot >= 8 ? 'dash' : 'solid' };
}

/** The key of a slot's curve in a table or a list: a short line in its colour and dash, or dotted for its draws. */
export function colourKey(slot, th, dotted = false) {
  const { colour, dash } = slotStyle(slot, th);
  const key = document.createElement('span');
  key.className = dotted ? 'ds-key dotted' : dash === 'dash' ? 'ds-key dashed' : 'ds-key';
  key.style.setProperty('--ds-colour', colour);
  return key;
}

/** What a row or a column of a table is of: the key of the curve and the name, which takes several lines where it is long. */
export function keyed(slot, th, name, dotted = false) {
  const box = document.createElement('span');
  box.className = 'ds-named';
  box.append(colourKey(slot, th, dotted), name);
  return box;
}

/* A name in a chart so many pixels wide, cut where it would take more than a share of that. */
function nameFor(name, width, share) {
  const most = width > 0 ? Math.max(14, Math.floor((width - 70) * share / 6)) : Infinity;
  return name.length > most ? `${name.slice(0, most - 1).trimEnd()}…` : name;
}

export function withAlpha(colour, alpha) {
  const hex = String(colour).replace('#', '');
  const n = parseInt(hex.length === 3 ? hex.replace(/./g, (c) => c + c) : hex, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/* ---- the x-axis ------------------------------------------------------------------------ */

/* The percentiles asked for as probabilities: pmin below a half, pmax above it, both clear of 0 and 1. */
function probRange(s) {
  return [Math.min(Math.max(s.pmin / 100, 1e-12), 0.49), Math.max(Math.min(s.pmax / 100, 1 - 1e-12), 0.51)];
}

/* The least and the largest of what is known of some data, sorted: their values and their limits. */
function endsOf(data, limits) {
  let [a, b] = [data[0], data[data.length - 1]];
  for (const { at } of limits || []) { a = Math.min(a, at); b = Math.max(b, at); }
  return [a, b];
}

/**
 * The x-range covering every item's [Q(pmin), Q(pmax)] (and its data, when
 * shown), or the values given. For a log axis, positive.
 */
export function axisRange(items, s) {
  let lo = Infinity;
  let hi = -Infinity;
  const [pmin, pmax] = probRange(s);
  for (const it of items) {
    const D = it.D;
    let [a, b] = once(D, `ends ${pmin} ${pmax}`, () => [D.quantile(pmin), D.isf(1 - pmax)]);
    if (s.logx) {
      if (!(b > 0)) continue;
      if (!(a > 0)) a = Math.max(D.quantile(0.5) > 0 ? D.quantile(0.5) / 1e3 : b / 1e6, Number.MIN_VALUE);
    }
    if (D.kind === 'discrete') { a -= 0.5; b += 0.5; }
    if (Number.isFinite(a)) lo = Math.min(lo, a);
    if (Number.isFinite(b)) hi = Math.max(hi, b);
    if (s.showData && it.data && it.data.length) {
      const [d0, d1] = endsOf(it.data, it.limits);
      if (!s.logx || d0 > 0) lo = Math.min(lo, d0);
      hi = Math.max(hi, d1);
    }
  }
  if (!(hi > lo)) {
    if (Number.isFinite(lo)) { const w = Math.abs(lo) || 1; lo -= w / 2; hi = lo + w; } else { lo = 0; hi = 1; }
  }
  /* a support end just outside the range is brought in, so a uniform shows its edges */
  if (!s.logx) {
    const pad = (hi - lo) * 0.04;
    for (const it of items) {
      const [s0, s1] = it.D.support;
      if (Number.isFinite(s0) && s0 < lo && lo - s0 < 4 * pad) lo = s0;
      if (Number.isFinite(s1) && s1 > hi && s1 - hi < 4 * pad) hi = s1;
      if (Number.isFinite(s0) && Math.abs(s0 - lo) < 1e-9 * (hi - lo) + 1e-300) lo = s0 - pad / 2;
      if (Number.isFinite(s1) && Math.abs(s1 - hi) < 1e-9 * (hi - lo) + 1e-300) hi = s1 + pad / 2;
    }
  }
  if (Number.isFinite(s.xmin) && (!s.logx || s.xmin > 0)) lo = s.xmin;
  if (Number.isFinite(s.xmax)) hi = s.xmax;
  if (!(hi > lo)) hi = lo + (Math.abs(lo) || 1);
  if (s.logx && !(lo > 0)) lo = hi / 1e6;
  return [lo, hi];
}

/* ---- sampling a curve --------------------------------------------------------------------- */

function valueGrid(D, lo, hi, s) {
  const xs = [];
  const N = 360;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    xs.push(s.logx ? Math.exp(Math.log(lo) + t * (Math.log(hi) - Math.log(lo))) : lo + t * (hi - lo));
  }
  /* quantiles evenly spread in normal scores, for the tails */
  const [pmin, pmax] = probRange(s);
  const spread = once(D, `spread ${pmin} ${pmax}`, () => {
    const z0 = normQuantile(pmin);
    const z1 = normQuantile(pmax);
    const M = 160;
    return Array.from({ length: M + 1 }, (_, i) => { const z = z0 + (z1 - z0) * i / M; return D.at(normCdf(z), normCdf(-z)); });
  });
  for (const x of spread) if (x > lo && x < hi) xs.push(x);
  /* the support ends, with a point just outside, so a jump is drawn as an edge */
  for (const e of D.support) {
    if (!Number.isFinite(e) || e < lo || e > hi) continue;
    const eps = Math.max(Math.abs(e), (hi - lo) * 1e-6) * 1e-9;
    xs.push(e, e - eps, e + eps);
  }
  const sorted = xs.filter((x) => x >= lo && x <= hi && (!s.logx || x > 0)).sort((a, b) => a - b);
  const out = [];
  for (const x of sorted) if (!out.length || x > out[out.length - 1]) out.push(x);
  return out;
}

function clean(v) { return Number.isFinite(v) ? v : null; }

/* A discrete curve's stems, from 0 up to each probability and moved along x by off: one line with gaps. */
function stemLines(c, off) {
  const x = [];
  const y = [];
  for (let i = 0; i < c.x.length; i++) { x.push(c.x[i] + off, c.x[i] + off, null); y.push(0, c.y[i], null); }
  return { x, y };
}

/**
 * One distribution's curve of function fn over [lo, hi]: { x, y, stems }
 * where stems marks a discrete distribution drawn as stems.
 */
export function curve(D, fn, lo, hi, s) {
  return once(D, [fn, lo, hi, !!s.logx, ...probRange(s)].join(' '), () => {
    if (fn === 'quantile') return quantileCurve(D, s);
    return D.kind === 'discrete' ? discreteCurve(D, fn, lo, hi) : smoothCurve(D, fn, lo, hi, s);
  });
}

function smoothCurve(D, fn, lo, hi, s) {
  const xs = valueGrid(D, lo, hi, s);
  const y = xs.map((x) => {
    if (fn === 'pdf') { const f = D.pdf(x); return clean(s.logx ? f * x * LN10 : f); }
    if (fn === 'cdf') return clean(D.cdf(x));
    if (fn === 'sf') return clean(D.sf(x));
    return clean(D.hazard(x));
  });
  return { x: xs, y, stems: false };
}

function discreteCurve(D, fn, lo, hi) {
  const at = D.atoms();
  if (!at) return { x: [], y: [], stems: fn === 'pdf' || fn === 'hazard' };
  const xs = [];
  const ps = [];
  for (let i = 0; i < at[0].length; i++) if (at[0][i] >= lo && at[0][i] <= hi) { xs.push(at[0][i]); ps.push(at[1][i]); }
  if (fn === 'pdf') return { x: xs, y: ps, stems: true };
  /* P(X <= x) summed from the left and P(X > x) from the right, from one
     value of each: not one CDF per value, which for a family whose CDF is
     itself a sum is a sum over the support every time */
  const m = xs.length;
  const below = new Array(m);
  const above = new Array(m);
  if (m) {
    below[0] = D.cdf(xs[0]);
    for (let i = 1; i < m; i++) below[i] = below[i - 1] + ps[i];
    above[m - 1] = D.sf(xs[m - 1]);
    for (let i = m - 2; i >= 0; i--) above[i] = above[i + 1] + ps[i + 1];
  }
  if (fn === 'hazard') return { x: xs, y: xs.map((x, i) => clean(ps[i] / (ps[i] + above[i]))), stems: true };
  /* steps: right-continuous, drawn with shape 'hv' */
  const x = [lo, ...xs, hi];
  const y = fn === 'cdf' ? [D.cdf(lo), ...below.map((v) => Math.min(1, v)), D.cdf(hi)] : [D.sf(lo), ...above.map((v) => Math.min(1, v)), D.sf(hi)];
  return { x, y: y.map(clean), stems: false, step: true };
}

function quantileCurve(D, s) {
  const [pmin, pmax] = probRange(s);
  const us = [];
  const N = 300;
  for (let i = 0; i <= N; i++) us.push(pmin + (pmax - pmin) * i / N);
  const z0 = normQuantile(pmin);
  const z1 = normQuantile(pmax);
  for (let i = 0; i <= 80; i++) us.push(normCdf(z0 + (z1 - z0) * i / 80));
  us.sort((a, b) => a - b);
  const u = us.filter((v, i) => i === 0 || v > us[i - 1]);
  return { x: u, y: u.map((p) => clean(D.at(p, 1 - p))), stems: false, step: D.kind === 'discrete' };
}

/* ---- data overlays ------------------------------------------------------------------------------ */

/* The data a distribution carries and the draws of the Sample tab look
   alike, the draws with dotted outlines. */
const overlayLine = (what) => (what === 'sample' ? 'dot' : 'solid');

/* How the histograms are binned: a rule, a number of bins or a width (in
   decades on a log axis), [key, label]. */
export const HIST_BINS = [
  ['fd', 'Freedman–Diaconis'],
  ['scott', 'Scott'],
  ['sturges', 'Sturges'],
  ['sqrt', 'square root'],
  ['rice', 'Rice'],
  ['count', 'number of bins'],
  ['width', 'bin width'],
];
const MAX_RULE_BINS = 500;
const MAX_BINS = 2000;

/**
 * The bins of a histogram over sorted values: the left edge, the width and
 * the number. A rule's bins span the values; a given width puts the edges
 * at its multiples, so that histograms side by side share them.
 *
 * @param {ArrayLike<number>} vals   sorted
 * @param {{rule: string, value: *}} [bins]
 */
export function histogramBins(vals, bins) {
  const n = vals.length;
  const a = vals[0];
  const b = vals[n - 1];
  const rule = (bins && bins.rule) || 'fd';
  const v = bins ? (rule === 'count' ? parseCount : parseNum)(bins.value) : NaN;
  if (rule === 'width' && v > 0 && Number.isFinite(v)) {
    const a0 = Math.floor(a / v) * v;
    const k = Math.min(MAX_BINS, Math.max(1, Math.ceil((b - a0) / v)));
    return { a: a0, width: Math.max(v, (b - a0) / k), k };
  }
  let k;
  if (rule === 'count' && v >= 1) k = Math.min(MAX_BINS, Math.round(v));
  else if (rule === 'rice') k = Math.min(MAX_RULE_BINS, Math.ceil(2 * Math.cbrt(n)));
  else k = Math.min(MAX_RULE_BINS, binCount(vals, ['scott', 'sturges', 'sqrt'].includes(rule) ? rule : 'fd'));
  k = Math.max(1, k);
  return { a, width: (b - a) / k, k };
}

/** The bins setting put into its select and field (the chart's and the Fit tab's): the choices, the rule and the value. */
export function fillBins(sel, input, bins) {
  if (!sel.options.length) for (const [k, label] of HIST_BINS) sel.append(new Option(label, k));
  sel.value = bins.rule;
  input.value = bins.value;
  syncBinsField(sel, input, bins);
}

/** The field shows only for a number of bins or a width, and is marked when it is not one. */
export function syncBinsField(sel, input, bins) {
  const needs = bins.rule === 'count' || bins.rule === 'width';
  input.hidden = !needs;
  input.placeholder = bins.rule === 'count' ? 'bins' : 'width';
  input.setAttribute('aria-label', bins.rule === 'count' ? 'Number of bins' : 'Bin width (in decades on a logarithmic x-axis)');
  const v = (bins.rule === 'count' ? parseCount : parseNum)(bins.value);
  const ok = !needs || String(bins.value).trim() === '' || (bins.rule === 'count' ? Number.isInteger(v) && v >= 1 && v <= MAX_BINS : v > 0 && Number.isFinite(v));
  input.setAttribute('aria-invalid', String(!ok));
}

/* A histogram of the data as a stepped area: density (per decade on a log axis), of `total` values where some are not among them. */
function histogramTrace(data, lo, hi, s, colour, key, what = 'data', total = data.length) {
  const vals = s.logx ? data.filter((v) => v > 0).map(Math.log10) : Array.from(data);
  const n = vals.length;
  if (n < 2) return null;
  if (!(vals[n - 1] > vals[0])) return null;
  const { a, width, k } = histogramBins(vals, s.bins);
  const counts = new Array(k).fill(0);
  for (const v of vals) counts[Math.min(k - 1, Math.floor((v - a) / width))]++;
  const xs = [];
  const ys = [];
  for (let i = 0; i < k; i++) {
    const e0 = a + i * width;
    const e1 = a + (i + 1) * width;
    const h = counts[i] / (total * width);   // density of log10 x, per decade, or of x
    const X0 = s.logx ? Math.pow(10, e0) : e0;
    const X1 = s.logx ? Math.pow(10, e1) : e1;
    if (i === 0) { xs.push(X0); ys.push(0); }
    xs.push(X0, X1);
    ys.push(h, h);
    if (i === k - 1) { xs.push(X1); ys.push(0); }
  }
  return {
    type: 'scatter', mode: 'lines', x: xs, y: ys, fill: 'tozeroy',
    fillcolor: withAlpha(colour, what === 'sample' ? 0.12 : 0.16), line: { color: withAlpha(colour, 0.6), width: 1, dash: overlayLine(what) },
    hoverinfo: 'skip', showlegend: false, legendgroup: key, name: what,
  };
}

/* The empirical CDF as the corners of its steps; past 4,000 values at 2,000
   evenly spaced ranks, which a screen cannot tell from every step. */
function ecdfLine(data, lo, hi) {
  const n = data.length;
  const x = [lo];
  const y = [0];
  const step = (i) => { x.push(data[i]); y.push((i + 1) / n); };
  if (n > 4000) {
    const m = 2000;
    let last = -1;
    for (let j = 0; j <= m; j++) {
      let i = Math.round((j * (n - 1)) / m);
      while (i + 1 < n && data[i + 1] === data[i]) i++;
      if (i > last) { step(i); last = i; }
    }
  } else {
    for (let i = 0; i < n; i++) if (i + 1 >= n || data[i + 1] !== data[i]) step(i);
  }
  x.push(hi);
  y.push(y[y.length - 1]);
  return { x, y };
}

/* The same for data with limits among them, whose steps are given (limits.js). */
function stepsLine(steps, lo, hi) {
  const { x, y } = stepLine(steps, lo, hi);
  const every = Math.ceil(x.length / 4000);
  const kept = (v, i) => i % every === 0 || i === x.length - 1;
  return every > 1 ? { x: x.filter(kept), y: y.filter(kept) } : { x, y };
}

function ecdfTrace(data, lo, hi, fn, colour, key, what = 'data', steps = null) {
  const { x, y } = steps ? stepsLine(steps, lo, hi) : ecdfLine(data, lo, hi);
  return {
    type: 'scatter', mode: 'lines', x, y: fn === 'cdf' ? y : y.map((v) => 1 - v), line: { color: withAlpha(colour, 0.6), width: 1.5, shape: 'hv', dash: overlayLine(what) },
    hoverinfo: 'skip', showlegend: false, legendgroup: key, name: what,
  };
}

function frequencyTrace(data, colour, key, what = 'data', total = data.length) {
  const counts = new Map();
  for (const v of data) counts.set(v, (counts.get(v) || 0) + 1);
  const xs = [...counts.keys()].sort((a, b) => a - b);
  return {
    type: 'scatter', mode: 'markers', x: xs, y: xs.map((x) => counts.get(x) / total),
    marker: { symbol: what === 'sample' ? 'diamond-open' : 'circle-open', size: 9, color: colour, line: { width: 2 } },
    hoverinfo: 'skip', showlegend: false, legendgroup: key, name: what,
  };
}

/* Each value with its plotting position: the middle of its own step. */
const positions = (data, steps) => (steps ? positionsOf(steps) : { x: data, p: Float64Array.from(data, (_, i) => (i + 0.5) / data.length) });

/* Sorted values against their plotting positions, at most 400 of them. */
function quantileMarkers(data, colour, key, what, steps = null) {
  const at = positions(data, steps);
  const n = at.x.length;
  const step = Math.max(1, Math.floor(n / 400));
  const px = [];
  const py = [];
  for (let i = 0; i < n; i += step) { px.push(at.p[i]); py.push(at.x[i]); }
  return { type: 'scatter', mode: 'markers', x: px, y: py, marker: { size: 4, color: withAlpha(colour, 0.5), symbol: what === 'sample' ? 'diamond' : 'circle' }, hoverinfo: 'skip', showlegend: false, legendgroup: key, name: what };
}

/* ---- what every chart shares ------------------------------------------------------------------------- */

const FONT = '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif';

/* An axis in the theme's colours. */
const axisBase = (th) => ({ gridcolor: th.grid, linecolor: th.grid, zeroline: false, color: th.text2, tickfont: { size: 11, color: th.text2 }, automargin: true });

/* A layout in the theme's colours and the site's font, with the legend above the plot; b is the bottom margin. */
function layoutBase(th, several, b) {
  return {
    paper_bgcolor: th.bg, plot_bgcolor: th.bg,
    font: { family: FONT, size: 11, color: th.text2 },
    margin: { l: 58, r: 14, t: several ? 34 : 12, b },
    legend: { orientation: 'h', traceorder: 'normal', x: 0, xanchor: 'left', y: 1.01, yanchor: 'bottom', font: { size: 11, color: th.text }, bgcolor: 'rgba(0,0,0,0)' },
    hoverlabel: { bgcolor: th.bg, bordercolor: th.grid, font: { color: th.text, size: 12, family: FONT } },
  };
}

/* ---- marks on the curves ------------------------------------------------------------------------------- */

/** The marks asked for that a distribution has, along x: [{ label, x }]. */
export function marksOf(D, m) {
  const out = [];
  const add = (label, x) => { if (Number.isFinite(x)) out.push({ label, x }); };
  const st = D.stats();
  if (m.mean) add('mean', st.mean);
  if (m.median) add('median', st.median);
  if (m.mode) add('mode', st.mode);
  for (const p of m.pcts || []) add(`P${+p}`, p <= 50 ? D.quantile(p / 100) : D.isf(1 - p / 100));
  return out.sort((a, b) => a.x - b.x);
}

/* The height of a curve at x, as it is drawn; a mark between two values of a count stands on the lower. */
function heightAt(D, fn, x, logx) {
  if (fn === 'cdf') return D.cdf(x);
  if (fn === 'sf') return D.sf(x);
  const f = fn === 'hazard' ? (v) => D.hazard(v) : (v) => D.pdf(v);
  if (D.kind === 'discrete') return f(D.pdf(x) > 0 ? x : D.quantile(D.cdf(x)));
  return logx && fn === 'pdf' ? f(x) * x * LN10 : f(x);
}

/* Where the word of a mark may stand, the first choice first: before a curve that rises, after one that falls, over a
   top. Never right under the mark, where its hairline is. */
const PLACES = {
  1: ['top left', 'bottom right', 'middle left', 'top center', 'middle right'],
  0: ['top center', 'bottom right', 'bottom left', 'top right', 'top left'],
  '-1': ['top right', 'bottom left', 'middle right', 'top center', 'middle left'],
};

/* The room a word takes in a place, in pixels from its mark, as Plotly sets it: left, top, right, bottom. */
function roomOf(place, text) {
  const [w, h, off] = [6.2 * text.length, 11, 5.5];
  const x = place.endsWith('left') ? -off - w : place.endsWith('right') ? off : -w / 2;
  const y = place.startsWith('top') ? -off - h : place.startsWith('bottom') ? off : -h / 2;
  return [x, y, x + w, y + h];
}

/**
 * A place for each word: the first of those it may have where no mark is and
 * no word before it, inside the chart; the first of all where there is none.
 *
 * @param {Array<{x, y, text, places}>} words   in pixels, y downwards
 * @param {Array<{x, y}>} dots                  every mark in the chart, the words' own among them
 * @param {number} width                        of the chart
 */
export function placeWords(words, dots, width) {
  const taken = [];
  return words.map(({ x, y, text, places }) => {
    const box = (place) => roomOf(place, text).map((v, i) => v + (i % 2 ? y : x));
    const free = ([l, t, r, b]) => l >= 0 && r <= width
      && !dots.some((d) => d.x > l - 4 && d.x < r + 4 && d.y > t - 4 && d.y < b + 4)
      && !taken.some((o) => o[0] < r && o[2] > l && o[1] < b && o[3] > t);
    const place = places.find((p) => free(box(p))) || places[0];
    taken.push(box(place));
    return place;
  });
}

/* One distribution's marks: a hairline from the axis to the curve, a dot on
   it and, on the distribution that is named, words, each with the places it
   may have. */
function markTraces(D, marks, fn, { lo, hi, logx, logy, pRange, colour, key, name, th, named }) {
  const pts = marks.map((m) => (fn === 'quantile' ? { ...m, px: D.cdf(m.x), py: m.x } : { ...m, px: m.x, py: heightAt(D, fn, m.x, logx) }))
    .filter((p) => Number.isFinite(p.py) && (!logy || p.py > 0) && (fn === 'quantile' ? p.px >= pRange[0] && p.px <= pRange[1] : p.px >= lo && p.px <= hi && (!logx || p.px > 0)));
  if (!pts.length) return { traces: [], pts };
  const traces = [];
  if (!logy && fn !== 'quantile') {
    const x = [];
    const y = [];
    for (const p of pts) { x.push(p.px, p.px, null); y.push(0, p.py, null); }
    traces.push({ type: 'scatter', mode: 'lines', x, y, line: { color: colour, width: 1, dash: 'dot' }, hoverinfo: 'skip', showlegend: false, legendgroup: key });
  }
  const near = (x, way) => (logx ? x * (hi / lo) ** (way / 100) : x + (way * (hi - lo)) / 100);
  const lean = (p) => {
    if (fn === 'cdf' || fn === 'quantile') return 1;
    if (fn === 'sf') return -1;
    if (D.kind === 'discrete') return 0;
    const d = heightAt(D, fn, near(p.px, 1), logx) - heightAt(D, fn, near(p.px, -1), logx);
    return Math.abs(d) < 0.02 * p.py || Number.isNaN(d) ? 0 : Math.sign(d);
  };
  for (const p of pts) p.places = PLACES[lean(p)];
  traces.push({
    type: 'scatter', mode: named ? 'markers+text' : 'markers', x: pts.map((p) => p.px), y: pts.map((p) => p.py),
    text: pts.map((p) => p.label), textposition: pts.map((p) => p.places[0]), textfont: { size: 10.5, color: th.text2 }, cliponaxis: false,
    marker: { size: 7, color: colour, line: { color: th.bg, width: 1.5 } }, customdata: pts.map((p) => fmt(p.x, 5)),
    hovertemplate: `<b>%{customdata}</b>  %{text}, ${name}<extra></extra>`, showlegend: false, legendgroup: key, name: `${name}, marks`,
  });
  return { traces, pts };
}

/* Where a point of a chart is, in pixels, y downwards: the axes from the first value to the last, or their logarithms. */
function toPixels([w, h], [x0, x1], [y0, y1], logx, logy) {
  const along = (v, a, b, log) => (log ? Math.log(v / a) / Math.log(b / a) : (v - a) / (b - a));
  return (p) => ({ ...p, text: p.label, x: w * along(p.px, x0, x1, logx), y: h * (1 - along(p.py, y0, y1, logy)) });
}

/* The least and the largest of what some traces draw; above zero, for a logarithmic axis. */
function heights(traces, above = -Infinity) {
  let [least, most] = [Infinity, -Infinity];
  for (const { y } of traces) for (const v of y) if (v !== null && v > above && Number.isFinite(v)) { least = Math.min(least, v); most = Math.max(most, v); }
  return [least, most];
}

/* ---- one figure --------------------------------------------------------------------------------------- */

/**
 * The traces and layout of one chart.
 *
 * @param {Array<{key, name, slot, D, data, limits, steps, visible}>} items   limits and steps: of data known in part only as limits
 * @param {string} fn         one of FUNCTIONS
 * @param {Object} s          { logx, logy, showData, showSamples, pmin, pmax, xmin, xmax }
 * @param {Object} th         theme()
 * @param {Object} [opts]     { shade: {key, a, b}: an infinite one is no bound,
 *                            marks: {mean, median, mode, pcts}, named: the key of the
 *                            distribution whose marks have words, xname: the x-axis' title,
 *                            size: [width, height] of the chart in pixels }
 */
export function figure(items, fn, s, th, opts = {}) {
  const shown = items.filter((it) => it.visible && it.D);
  const logx = s.logx && fn !== 'quantile';
  const sx = { ...s, logx };
  const [lo, hi] = shown.length ? axisRange(shown, sx) : [0, 1];
  const traces = [];
  const fills = [];
  const several = items.length > 1;
  /* Several discrete distributions on a short axis stand side by side at
     each value, a little apart, so that one does not hide another; the
     tooltip keeps the true value. */
  const stemmed = (fn === 'pdf' || fn === 'hazard') ? shown.filter((it) => it.D.kind === 'discrete') : [];
  const marks = opts.marks && (opts.marks.mean || opts.marks.median || opts.marks.mode || (opts.marks.pcts || []).length) ? opts.marks : null;
  const onTop = [];
  const dots = [];
  let worded = null;
  const markWith = (it, colour, name) => {
    if (!marks) return;
    const named = shown.length === 1 || opts.named === it.key;
    const made = markTraces(it.D, marksOf(it.D, marks), fn, { lo, hi, logx, logy: s.logy, pRange: probRange(s), colour, key: it.key, name, th, named });
    dots.push(...made.pts);
    if (named && made.pts.length) worded = made;
    else onTop.push(...made.traces);
  };
  const dodge = stemmed.length > 1 && hi - lo < 300 ? Math.min(0.12, 0.36 / stemmed.length) : 0;
  const offsetOf = (it) => (dodge ? (stemmed.indexOf(it) - (stemmed.length - 1) / 2) * dodge : 0);
  for (const it of items) {
    const { colour, dash } = slotStyle(it.slot, th);
    const wide = opts.size && opts.size[0];
    const name = escapeHtml(nameFor(it.name, wide, 1));
    const brief = escapeHtml(nameFor(it.name, wide, 0.6)); /* beside its value, in the box under the pointer */
    const key = it.key;
    if (!it.visible || !it.D) {
      traces.push({ type: 'scatter', mode: 'lines', x: [], y: [], name, legendgroup: key, visible: 'legendonly', showlegend: several, line: { color: colour, width: 2, dash } });
      continue;
    }
    const D = it.D;
    const c = curve(D, fn, lo, hi, sx);
    const hover = `<b>%{y:.4~g}</b>  ${brief}<extra></extra>`;
    for (const [what, on, values] of [['data', s.showData, it.data], ['sample', s.showSamples, it.sample]]) {
      if (!on || !values || values.length < 2 || fn === 'hazard') continue;
      let t = null;
      const steps = what === 'data' && it.limits ? it.steps : null;
      const total = values.length + (steps ? countLimits(it.limits) : 0);
      if (fn === 'pdf') t = D.kind === 'discrete' ? frequencyTrace(values, colour, key, what, total) : histogramTrace(values, lo, hi, sx, colour, key, what, total);
      else if (fn === 'cdf' || fn === 'sf') t = ecdfTrace(values, lo, hi, fn, colour, key, what, steps);
      else if (fn === 'quantile') t = quantileMarkers(values, colour, key, what, steps);
      if (t) fills.push(t);
    }
    markWith(it, colour, brief);
    if (c.stems) {
      const off = offsetOf(it);
      if (fn === 'pdf' && opts.shade && opts.shade.key === key) {
        const inside = c.x.map((x, i) => i).filter((i) => c.x[i] >= opts.shade.a && c.x[i] <= opts.shade.b);
        if (inside.length) fills.push({ type: 'scatter', mode: 'lines', ...stemLines({ x: inside.map((i) => c.x[i]), y: inside.map((i) => c.y[i]) }, off), line: { color: withAlpha(colour, 0.38), width: c.x.length > 300 ? 3 : 10 }, hoverinfo: 'skip', showlegend: false, legendgroup: key });
      }
      traces.push({ type: 'scatter', mode: 'lines', ...stemLines(c, off), line: { color: colour, width: c.x.length > 300 ? 1 : 2, dash }, hoverinfo: 'skip', name, legendgroup: key, showlegend: several });
      traces.push({
        type: 'scatter', mode: 'markers', x: off ? c.x.map((v) => v + off) : c.x, y: c.y, customdata: c.x, name, legendgroup: key, showlegend: false,
        marker: c.x.length <= 80 ? { size: 9, color: colour, line: { color: th.bg, width: 2 } } : { size: 6, color: colour, opacity: 0 },
        hovertemplate: off ? `<b>%{y:.4~g}</b>  ${brief} at %{customdata}<extra></extra>` : hover,
      });
      continue;
    }
    const line = { color: colour, width: 2, dash, shape: c.step ? 'hv' : 'linear', simplify: false };
    const isDensity = fn === 'pdf';
    traces.push({
      type: 'scatter', mode: 'lines', x: c.x, y: c.y, name, legendgroup: key, showlegend: several, line,
      fill: isDensity && !s.logy ? 'tozeroy' : 'none', fillcolor: withAlpha(colour, 0.1), hovertemplate: hover, connectgaps: false,
    });
    if (isDensity && opts.shade && opts.shade.key === key) {
      const { a, b } = opts.shade;
      const xs = [];
      const ys = [];
      const at = (x) => { const f = D.pdf(x); return s.logx ? f * x * LN10 : f; };
      if (b > a) {
        /* an open end goes as far as the curve is drawn */
        if (Number.isFinite(a)) { xs.push(a); ys.push(at(a)); }
        for (let i = 0; i < c.x.length; i++) if (c.x[i] > a && c.x[i] < b) { xs.push(c.x[i]); ys.push(c.y[i]); }
        if (Number.isFinite(b)) { xs.push(b); ys.push(at(b)); }
        fills.push({ type: 'scatter', mode: 'lines', x: xs, y: ys.map(clean), fill: 'tozeroy', fillcolor: withAlpha(colour, 0.38), line: { width: 0, color: colour }, hoverinfo: 'skip', showlegend: false, legendgroup: key });
      }
    }
  }
  const anyContinuous = shown.some((it) => it.D.kind === 'continuous');
  const anyDiscrete = shown.some((it) => it.D.kind === 'discrete');
  const ytitle = {
    pdf: anyDiscrete && anyContinuous ? (logx ? 'Density per decade / probability' : 'Density / probability') : anyDiscrete ? 'Probability' : logx ? 'Density per decade, x·f(x)·ln 10' : 'Density',
    cdf: 'P(X ≤ x)', sf: 'P(X > x)', quantile: escapeHtml(String(opts.xname ?? '').trim()) || 'Value', hazard: 'Hazard rate',
  }[fn];
  const axis = { ...axisBase(th), showspikes: false };
  const xname = escapeHtml(String(opts.xname ?? '').trim());
  const xaxis = {
    ...axis,
    title: { text: fn === 'quantile' ? 'Cumulative probability p' : xname || 'x', font: { size: 12, color: th.text2 }, standoff: 6 },
    type: logx ? 'log' : 'linear',
    range: fn === 'quantile' ? undefined : (logx ? [Math.log10(lo), Math.log10(hi)] : [lo, hi]),
    hoverformat: '.5~g',
    showspikes: true, spikemode: 'across', spikesnap: 'cursor', spikethickness: 1, spikecolor: th.muted, spikedash: 'solid',
  };
  const yaxis = {
    ...axis,
    title: { text: ytitle, font: { size: 12, color: th.text2 }, standoff: 6 },
    type: s.logy ? 'log' : 'linear',
    rangemode: s.logy ? undefined : (fn === 'quantile' ? 'normal' : 'tozero'),
    exponentformat: 'e',
  };
  if (fn === 'cdf' && !s.logy) yaxis.range = [0, 1.02];
  const base = layoutBase(th, several, 40);
  if (worded) {
    /* beside the others' marks, and drawn over them */
    const { l, r, t, b } = base.margin;
    const size = opts.size && opts.size[0] > 200 ? [opts.size[0] - l - r, opts.size[1] - t - b] : [900, 300];
    const [least, most] = heights([...fills, ...traces], s.logy ? 0 : -Infinity);
    const at = toPixels(size, fn === 'quantile' ? probRange(s) : [lo, hi], fn === 'cdf' && !s.logy ? [0, 1.02] : [s.logy || fn === 'quantile' ? least : 0, most], logx, s.logy);
    worded.traces[worded.traces.length - 1].textposition = placeWords(worded.pts.map(at), dots.map(at), size[0]);
    onTop.push(...worded.traces);
  }
  const layout = {
    ...base,
    showlegend: several,
    legend: { ...base.legend, itemclick: 'toggle', itemdoubleclick: false },
    hovermode: 'x unified',
    xaxis, yaxis,
  };
  return { data: [...fills, ...traces, ...onTop], layout, range: [lo, hi] };
}

/* ---- the fit diagnostics ------------------------------------------------------------------------------- */

/**
 * The fits against the data: density over a histogram, CDF over the
 * empirical one, P-P or Q-Q.
 *
 * @param {Float64Array} data sorted
 * @param {Array<{key, name, colour, D, band}>} fits   band: [{p, lo, hi}], where samples of
 *   the fit put its percentiles, drawn in the cumulative plot
 * @param {Object} [opts]   { limits, steps: of data known in part only as limits, xname: what the values are }
 */
export function fitFigure(data, fits, kind, th, logx, bins, { limits = null, steps = null, xname = '' } = {}) {
  const total = data.length + countLimits(limits);
  const traces = [];
  const name = (f) => escapeHtml(f.name);
  const [first, last] = endsOf(data, limits);
  const s = { logx: logx && first > 0, logy: false, showData: true, pmin: 0.1, pmax: 99.9, bins };
  let lo = first;
  let hi = last;
  const pad = (hi - lo) * 0.05 || Math.abs(lo) * 0.1 || 1;
  if (!s.logx) { lo -= pad; hi += pad; } else { lo /= 1.2; hi *= 1.2; }
  const discrete = fits.length && fits.every((f) => f.D.kind === 'discrete');
  const several = fits.length > 1;
  let xtitle = escapeHtml(String(xname ?? '').trim()) || 'x';
  let ytitle = '';
  if (kind === 'pdf') {
    if (discrete) traces.push(frequencyTrace(data, th.data, 'data', 'data', total));
    else { const h = histogramTrace(data, lo, hi, s, th.data, 'data', 'data', total); if (h) traces.push(h); }
    const dodge = discrete && fits.length > 1 && hi - lo < 300 ? Math.min(0.14, 0.42 / fits.length) : 0;
    fits.forEach((f, j) => {
      const c = curve(f.D, 'pdf', lo, hi, s);
      if (c.stems) {
        const off = dodge ? (j - (fits.length - 1) / 2) * dodge : 0;
        traces.push({ type: 'scatter', mode: 'lines', ...stemLines(c, off), name: name(f), legendgroup: f.key, line: { color: f.colour, width: 2, simplify: false }, hoverinfo: 'skip' });
        traces.push({ type: 'scatter', mode: 'markers', x: c.x.map((v) => v + off), y: c.y, customdata: c.x, name: name(f), legendgroup: f.key, showlegend: false, marker: { size: 8, color: f.colour, line: { color: th.bg, width: 2 } }, hovertemplate: `<b>%{y:.4~g}</b>  ${name(f)} at %{customdata}<extra></extra>` });
      } else {
        traces.push({ type: 'scatter', mode: 'lines', x: c.x, y: c.y, name: name(f), line: { color: f.colour, width: 2, simplify: false }, hovertemplate: `<b>%{y:.4~g}</b>  ${name(f)}<extra></extra>` });
      }
    });
    const what = limits ? 'the values that are known' : 'the data';
    ytitle = discrete ? `Probability (circles: ${what})` : `${s.logx ? 'Density per decade' : 'Density'} (shaded: ${what})`;
  } else if (kind === 'cdf') {
    for (const f of fits.filter((x) => x.band)) {
      const there = f.band.filter((b) => Number.isFinite(b.lo) && Number.isFinite(b.hi) && (!s.logx || b.lo > 0));
      traces.push({
        type: 'scatter', mode: 'lines', x: [...there.map((b) => b.lo), ...there.map((b) => b.hi).reverse()], y: [...there.map((b) => b.p), ...there.map((b) => b.p).reverse()],
        fill: 'toself', fillcolor: withAlpha(f.colour, 0.18), line: { width: 0, color: f.colour }, hoverinfo: 'skip', name: '95 % band',
      });
    }
    traces.push({ ...ecdfTrace(data, lo, hi, 'cdf', th.data, 'data', 'data', limits ? steps : null), name: 'data', line: { color: th.data, width: 2, shape: 'hv' } });
    for (const f of fits) {
      const c = curve(f.D, 'cdf', lo, hi, s);
      traces.push({ type: 'scatter', mode: 'lines', x: c.x, y: c.y, name: name(f), line: { color: f.colour, width: 2, shape: c.step ? 'hv' : 'linear', simplify: false }, hovertemplate: `<b>%{y:.4~g}</b>  ${name(f)}<extra></extra>` });
    }
    ytitle = 'P(X ≤ x) (grey steps: the data)';
  } else if (kind === 'pp') {
    traces.push({ type: 'scatter', mode: 'lines', x: [0, 1], y: [0, 1], line: { color: th.muted, width: 1 }, hoverinfo: 'skip', showlegend: false });
    const at = positions(data, limits ? steps : null);
    const n = at.x.length;
    const step = Math.max(1, Math.floor(n / 1000));
    for (const f of fits) {
      const px = [];
      const py = [];
      for (let i = 0; i < n; i += step) { px.push(at.p[i]); py.push(f.D.cdf(at.x[i])); }
      traces.push({ type: 'scatter', mode: n <= 60 ? 'lines+markers' : 'lines', x: px, y: py, name: name(f), line: { color: f.colour, width: 2, simplify: false }, marker: { size: 8, color: f.colour, line: { color: th.bg, width: 2 } }, hovertemplate: `<b>%{y:.4~g}</b>  ${name(f)}<extra></extra>` });
    }
    xtitle = limits ? 'Empirical probability, with what the limits tell' : 'Empirical probability (i − ½)/n';
    ytitle = 'Fitted probability F(xᵢ)';
  } else {
    const at = positions(data, limits ? steps : null);
    const n = at.x.length;
    const step = Math.max(1, Math.floor(n / 1000));
    let qlo = Infinity;
    let qhi = -Infinity;
    for (const f of fits) {
      const px = [];
      const py = [];
      for (let i = 0; i < n; i += step) {
        const u = at.p[i];
        const q = f.D.at(u, 1 - u);
        px.push(q);
        py.push(at.x[i]);
        if (Number.isFinite(q)) { qlo = Math.min(qlo, q); qhi = Math.max(qhi, q); }
      }
      traces.push({ type: 'scatter', mode: n <= 60 ? 'lines+markers' : 'lines', x: px, y: py, name: name(f), line: { color: f.colour, width: 2, simplify: false }, marker: { size: 8, color: f.colour, line: { color: th.bg, width: 2 } }, hovertemplate: `<b>%{y:.4~g}</b>  ${name(f)}<extra></extra>` });
    }
    const a = Math.min(qlo, data[0]);
    const b = Math.max(qhi, data[data.length - 1]);
    traces.unshift({ type: 'scatter', mode: 'lines', x: [a, b], y: [a, b], line: { color: th.muted, width: 1 }, hoverinfo: 'skip', showlegend: false });
    xtitle = limits ? 'Fitted quantile at the data’s empirical probability' : 'Fitted quantile Q((i − ½)/n)';
    ytitle = 'Data, sorted';
  }
  const axis = axisBase(th);
  const logAxes = s.logx && (kind === 'pdf' || kind === 'cdf' || kind === 'qq');
  return {
    data: traces,
    layout: {
      ...layoutBase(th, several, 42),
      showlegend: true,
      hovermode: kind === 'pp' || kind === 'qq' ? 'closest' : 'x unified',
      xaxis: { ...axis, title: { text: xtitle, font: { size: 12, color: th.text2 } }, type: logAxes ? 'log' : 'linear', range: kind === 'pdf' || kind === 'cdf' ? (logAxes ? [Math.log10(lo), Math.log10(hi)] : [lo, hi]) : undefined, hoverformat: '.5~g' },
      yaxis: { ...axis, title: { text: ytitle, font: { size: 12, color: th.text2 } }, type: kind === 'qq' && logAxes ? 'log' : 'linear', rangemode: kind === 'pdf' ? 'tozero' : 'normal' },
    },
  };
}

/**
 * Percentiles given, as points, and the cumulative curves fitted to them.
 *
 * @param {number[][]} rows   [percentile, value]
 * @param {Array<{key, name, colour, D}>} fits
 */
export function pointFigure(rows, fits, th, logx) {
  const pts = rows.slice().sort((a, b) => a[0] - b[0]);
  const [x0, x1] = [pts[0][1], pts[pts.length - 1][1]];
  const s = { logx: logx && x0 > 0, showData: false, pmin: 0.5, pmax: 99.5, xmin: NaN, xmax: NaN };
  /* as far as the curves go, but the points keep the middle of the chart: a heavy tail runs out of it */
  const [a, b] = fits.length ? axisRange(fits, s) : [x0, x1];
  const [lo, hi] = s.logx
    ? [Math.max(a, x0 / (x1 / x0) ** 0.6), Math.min(b, x1 * (x1 / x0) ** 0.6)]
    : [Math.max(a, x0 - 0.6 * (x1 - x0)), Math.min(b, x1 + 0.6 * (x1 - x0))];
  const range = s.logx ? [Math.min(lo, x0 / 1.1), Math.max(hi, x1 * 1.1)] : [Math.min(lo, x0 - 0.05 * (x1 - x0)), Math.max(hi, x1 + 0.05 * (x1 - x0))];
  const traces = fits.map((f) => {
    const c = curve(f.D, 'cdf', range[0], range[1], s);
    return { type: 'scatter', mode: 'lines', x: c.x, y: c.y, name: escapeHtml(f.name), line: { color: f.colour, width: 2, simplify: false }, hovertemplate: `<b>%{y:.4~g}</b>  ${escapeHtml(f.name)}<extra></extra>` };
  });
  traces.push({ type: 'scatter', mode: 'markers', x: pts.map((p) => p[1]), y: pts.map((p) => p[0] / 100), name: 'the percentiles given', marker: { size: 10, color: th.data, line: { color: th.bg, width: 2 } }, hovertemplate: 'P%{customdata} is %{x}<extra></extra>', customdata: pts.map((p) => p[0]) });
  const axis = axisBase(th);
  return {
    data: traces,
    layout: {
      ...layoutBase(th, true, 42), showlegend: true, hovermode: 'x unified',
      xaxis: { ...axis, title: { text: 'x', font: { size: 12, color: th.text2 } }, type: s.logx ? 'log' : 'linear', range: s.logx ? range.map(Math.log10) : range, hoverformat: '.5~g' },
      yaxis: { ...axis, title: { text: 'P(X ≤ x)', font: { size: 12, color: th.text2 } }, range: [0, 1.02] },
    },
  };
}

/* ---- the curves as a table ----------------------------------------------------------------------------- */

/** The values a chart draws, as rows for a CSV file: distribution, x (or p), value. */
export function curveRows(items, fn, s) {
  const shown = items.filter((it) => it.visible && it.D);
  const logx = s.logx && fn !== 'quantile';
  const sx = { ...s, logx };
  const [lo, hi] = shown.length ? axisRange(shown, sx) : [0, 1];
  const rows = [['Distribution', fn === 'quantile' ? 'p' : 'x', FUNCTIONS[fn].short + (fn === 'pdf' && logx ? ' (per decade: x·f(x)·ln 10)' : '')]];
  for (const it of shown) {
    const c = curve(it.D, fn, lo, hi, sx);
    for (let i = 0; i < c.x.length; i++) if (c.x[i] !== null && c.y[i] !== null) rows.push([it.name, String(c.x[i]), String(c.y[i])]);
  }
  return rows;
}
