/* ==========================================================================
   distributions.html: THE CHART AS A PICTURE

   Both charts of the Chart tab, one above the other, as one picture: PNG or
   SVG into a file, or PNG on the clipboard. It is drawn anew for that, in
   the light theme's colours on white whatever theme the page has, as wide
   as the chart on the page (but no narrower than a small figure in a
   report), and with the legend once.

   Plotly draws each chart as SVG; the two are put into one here, and the
   PNG is that SVG drawn at twice its size.
   ========================================================================== */

import { LIGHT } from './chart.js';
import { download } from './format.js';

const HEIGHTS = [400, 280];
const SVG = 'http://www.w3.org/2000/svg';

/* One chart as an SVG element. */
async function drawn(fig, width, height) {
  const url = await window.Plotly.toImage({ data: fig.data, layout: { ...fig.layout, width, height } }, { format: 'svg', width, height });
  const text = decodeURIComponent(url.slice(url.indexOf(',') + 1));
  return document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true);
}

/** The chart as the text of an SVG file, with its size. */
async function asSvg(app) {
  const figs = app.figures(LIGHT);
  if (!figs.length) throw new Error('there is nothing in the chart');
  const width = Math.round(Math.min(1400, Math.max(640, document.getElementById('dsPlotTop').clientWidth || 0)));
  const heights = figs.map((f) => (f.id === 'dsPlotTop' ? HEIGHTS[0] : HEIGHTS[1]));
  const height = heights.reduce((a, b) => a + b, 0);
  const out = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ width, height, viewBox: `0 0 ${width} ${height}` })) out.setAttribute(k, v);
  const paper = document.createElementNS(SVG, 'rect');
  for (const [k, v] of Object.entries({ width, height, fill: LIGHT.bg })) paper.setAttribute(k, v);
  out.append(paper);
  let y = 0;
  for (let i = 0; i < figs.length; i++) {
    /* the second chart's curves are the first one's, by their colours */
    const one = await drawn(i ? { ...figs[i].fig, layout: { ...figs[i].fig.layout, showlegend: false, margin: { ...figs[i].fig.layout.margin, t: 12 } } } : figs[i].fig, width, heights[i]);
    one.setAttribute('x', '0');
    one.setAttribute('y', String(y));
    out.append(one);
    y += heights[i];
  }
  return { text: new XMLSerializer().serializeToString(out), width, height };
}

/** The chart as a PNG file's bytes. */
async function asPng(app) {
  const { text, width, height } = await asSvg(app);
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('the browser could not draw it')); img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = 2 * width;
    canvas.height = 2 * height;
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
    if (!blob) throw new Error('the browser could not draw it');
    return blob;
  } finally { URL.revokeObjectURL(url); }
}

export function setupPictures(app) {
  const said = (what) => (e) => app.status(`The chart could not be ${what}: ${e.message}.`, 'error');
  registerActions({
    'ds:chartPng': () => asPng(app).then((b) => download('distributions.png', b)).catch(said('saved')),
    'ds:chartSvg': () => asSvg(app).then((s) => download('distributions.svg', s.text, 'image/svg+xml')).catch(said('saved')),
    'ds:chartCopy': () => {
      if (!navigator.clipboard || typeof window.ClipboardItem !== 'function') { app.status('This browser does not let the page copy a picture; save it as PNG instead.', 'error'); return; }
      /* what is coming is announced at the press itself: Safari asks for it then */
      navigator.clipboard.write([new window.ClipboardItem({ 'image/png': asPng(app) })])
        .then(() => app.status('The chart is copied as a picture.'), () => app.status('The browser did not let the page copy the picture; save it as PNG instead.', 'error'));
    },
  });
}
