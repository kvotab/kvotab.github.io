/* ==========================================================================
   distributions.html: THE CHARTS IN THEIR PLACES

   chart.js says what a chart has in it; here Plotly draws it in its place on
   the page. Plotly is a script of 3.6 MB, much the largest part of the page,
   so nothing waits for it: the page's head asks for it beside the rest, the
   lists, the statistics and the fits are there without it, and the charts
   come when it has. Where it does not come, it is asked for in a second
   place; where it does not come from there either, the places of the charts
   say so and offer to try again, and all the rest of the page goes on.

     plot(div, fig, opts)   a chart in its place, as large as that is
     unplot(div)            the place emptied
     picture(fig, w, h)     a chart as an SVG image, for a file or a report
     onPlotly(fn)           fn is called when Plotly has come

   A chart follows the size of its place: a window made smaller, a column
   drawn wider, a tablet turned.
   ========================================================================== */

import { onPaper } from './paper.js';
import { el, loadScript } from './dom.js';

/* The site's own copy, and the same file from Plotly's server, checked against its hash. */
const OWN = './vendors/js/plotly-2.27.0.min.js?v=20260911';
const OTHER = ['https://cdn.plot.ly/plotly-2.27.0.min.js', 'sha384-Hl48Kq2HifOWdXEjMsKo6qxqvRLTYqIGbvlENBmkHAxZKIGCXv43H6W1jA671RzC'];

const there = () => typeof window.Plotly !== 'undefined';
const waiting = new Set();      // the places whose charts have not been drawn
const callers = [];
let coming = null;
let failed = false;

/* The script of the page's head: here, on its way, or refused before this ran (the head marks it). */
function fromHead() {
  const tag = document.getElementById('dsPlotly');
  if (there()) return Promise.resolve();
  if (!tag || tag.dataset.failed) return Promise.reject(new Error('not there'));
  return new Promise((resolve, reject) => {
    tag.addEventListener('load', resolve, { once: true });
    tag.addEventListener('error', () => reject(new Error('not there')), { once: true });
  });
}

/** Plotly, when it has come; rejects when it comes from neither place. */
export function plotly({ again = false } = {}) {
  if (there()) return Promise.resolve(window.Plotly);
  if (!coming || again) {
    failed = false;
    coming = (async () => {
      for (const way of [() => (again ? loadScript(OWN) : fromHead()), () => loadScript(...OTHER)]) {
        try { await way(); } catch (e) { continue; }
        if (there()) return window.Plotly;
      }
      throw new Error('the script that draws the charts did not come');
    })();
    coming.then(() => { for (const fn of callers) fn(); }, () => { failed = true; for (const div of waiting) wait(div); });
  }
  return coming;
}

/** What is done when Plotly has come: the open tab drawn again. */
export function onPlotly(fn) { callers.push(fn); }

/* What stands in a chart's place until it can be drawn. */
function wait(div) {
  waiting.add(div);
  div.removeAttribute('role');
  let box = div.querySelector(':scope > .ds-plot-wait');
  if (!box) { box = el('div', { class: 'ds-plot-wait', role: 'status' }); div.append(box); }
  if (!failed) { box.replaceChildren(el('p', { text: 'The chart comes in a moment…' })); return; }
  box.replaceChildren(
    el('p', { text: 'The charts are drawn by Plotly, a script that did not come. Everything else on the page works without it.' }),
    el('button', { type: 'button', class: 'ds-btn small secondary', 'data-on-click': 'ds:plotAgain', text: 'Try again' }),
  );
}
function noWait(div) {
  waiting.delete(div);
  const box = div.querySelector(':scope > .ds-plot-wait');
  if (box) box.remove();
}

registerActions({
  'ds:plotAgain': () => { plotly({ again: true }).catch(() => {}); for (const div of waiting) wait(div); },
});

/* ---- drawing ---------------------------------------------------------------------------- */

/* A chart's own buttons stay out: Export has the pictures, and x is chosen in its boxes or by a drag. */
const CONFIG = { displayModeBar: false, displaylogo: false, responsive: false, doubleClick: false };

/* A finger on a chart scrolls the page; a mouse draws a range in it. */
const coarse = () => window.matchMedia('(hover: none) and (pointer: coarse)').matches;

/* The size is always said: left to find it, Plotly takes a moment, and paper does not wait. */
const sizeOf = (div) => ({ width: div.clientWidth, height: div.clientHeight });
const off = (a, b) => Math.abs(a - b) > 1;
const wrongSize = (div) => div.data && div._fullLayout && (off(div._fullLayout.width, div.clientWidth) || off(div._fullLayout.height, div.clientHeight));

/* In the next frame: a chart drawn while the browser is telling of sizes changes them again, which it takes for an error. */
const eye = typeof ResizeObserver === 'function' ? new ResizeObserver((seen) => { requestAnimationFrame(() => { for (const s of seen) follow(s.target); }); }) : null;

/* Plotly draws in several turns, and one that comes when its chart has been taken away, or given a new one, finds nothing
   of its own there: that is no fault of anybody's, and anything else is. */
function drawn(div, done) {
  const turn = div._dsTurn;
  done.catch((e) => { if (div._dsTurn === turn) throw e; });
}

/* A chart whose place has another size now is drawn in that. */
function follow(div) {
  if (!there() || !div.offsetParent || onPaper() || !wrongSize(div)) return;
  window.Plotly.relayout(div, sizeOf(div)).then(() => { if (div._dsOpts && div._dsOpts.onSize) div._dsOpts.onSize(); }, () => { /* the tab was left meanwhile */ });
}

/**
 * A chart put in its place on the page, as large as that is now. In a tab
 * that is not open a place has no size, and Plotly would take one of its own:
 * the chart waits until the tab is opened, which draws what is in it.
 *
 * @param {HTMLElement} div
 * @param {{data: Object[], layout: Object}} fig
 * @param {Object} [opts]
 * @param {string} [opts.label]      what it shows, for one who does not see it
 * @param {?function(?number[])} [opts.onRange]  given the range of x a drag in the chart has marked, or null for all of
 *                                   it; null for a chart that has one range. Without it a chart zooms by itself
 * @param {function(string)} [opts.onLegend]     given the group of the curve whose name was pressed
 * @param {function()} [opts.onSize]             after the chart has followed its place
 * @param {string} [opts.about]      what the chart is of: a zoom stays while this is the same
 */
export function plot(div, fig, opts = {}) {
  if (!div.offsetParent) return;
  if (!there()) { wait(div); plotly().catch(() => {}); return; }
  noWait(div);
  if (opts.label) { div.setAttribute('role', 'img'); div.setAttribute('aria-label', opts.label); }
  div._dsOpts = opts;
  const { onRange } = opts;
  const byItself = onRange === undefined;
  const { xaxis, yaxis } = fig.layout;
  const layout = {
    ...fig.layout, ...sizeOf(div), dragmode: coarse() ? false : 'zoom', uirevision: byItself ? opts.about : undefined,
    xaxis: onRange === null ? { ...xaxis, fixedrange: true } : xaxis,
    yaxis: byItself ? yaxis : { ...yaxis, fixedrange: true },
  };
  div._dsWhole = JSON.stringify(Object.fromEntries(Object.entries({ xaxis, yaxis }).map(([k, axis]) => (axis && axis.range ? [`${k}.range`, axis.range] : [`${k}.autorange`, true]))));
  div._dsTurn = {};
  drawn(div, window.Plotly.react(div, fig.data, layout, CONFIG));
  if (!pressed.has(div)) { pressed.add(div); div.addEventListener('mousedown', twice, true); }
  if (div._dsHeard) return;
  div._dsHeard = true;
  if (eye) eye.observe(div);
  div.on('plotly_legendclick', (ev) => {
    const trace = ev.data[ev.curveNumber];
    if (div._dsOpts.onLegend && trace) { div._dsOpts.onLegend(trace.legendgroup); return false; }
    return true;
  });
  div.on('plotly_legenddoubleclick', () => false);
  div.on('plotly_relayout', (ev) => {
    const to = [ev['xaxis.range[0]'], ev['xaxis.range[1]']];
    if (!div._dsOpts.onRange || !to.every((v) => typeof v === 'number' && Number.isFinite(v))) return;
    div._dsOpts.onRange(div._fullLayout.xaxis.type === 'log' ? to.map((v) => 10 ** v) : to);
  });
  div.on('plotly_doubleclick', () => { div._dsTwice = false; whole(div); });
}

/* All of a chart again, after a double press in it. The ranges it was drawn with are kept as text: Plotly takes an
   array it is given for its own, and writes the next zoom into it. */
function whole(div) {
  if (!div.data) return;
  if (div._dsOpts.onRange) div._dsOpts.onRange(null);
  else if (div._dsOpts.onRange === undefined) drawn(div, window.Plotly.relayout(div, JSON.parse(div._dsWhole)));
}

/* Plotly takes two presses for a double one when both are over within 0.3 s, which is faster than many a hand. The
   browser goes by how fast the visitor's mouse is set to be: a second press by its count is one here as well. */
const pressed = new WeakSet();  // the places that listen for it
function twice(ev) {
  const div = ev.currentTarget;
  div._dsTwice = ev.detail === 2 && !ev.button && !!ev.target.closest('.drag');
  if (!div._dsTwice) return;
  document.addEventListener('mouseup', (up) => {
    if (Math.hypot(up.clientX - ev.clientX, up.clientY - ev.clientY) > 5) div._dsTwice = false; // a range drawn, not a press
    /* after Plotly, which may have counted two as well */
    setTimeout(() => { if (div._dsTwice) { div._dsTwice = false; whole(div); } });
  }, { capture: true, once: true });
}

/** A chart's place emptied, of the chart or of what was said in the place of it. */
export function unplot(div) {
  noWait(div);
  if (div.data && there()) window.Plotly.purge(div);
  div._dsTurn = null;
  div._dsHeard = false;
  if (eye) eye.unobserve(div);
}

/** Every chart that is seen, in the size of its place. */
export function resizePlots() {
  for (const div of document.querySelectorAll('.ds-plot')) follow(div);
}

/** A chart as an SVG image, so wide and so high: the text of the image. */
export async function picture(fig, width, height) {
  const P = await plotly();
  const url = await P.toImage({ data: fig.data, layout: { ...fig.layout, width, height } }, { format: 'svg', width, height });
  return decodeURIComponent(url.slice(url.indexOf(',') + 1));
}
