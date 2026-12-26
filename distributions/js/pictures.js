/* ==========================================================================
   distributions.html: THE CHARTS AS PICTURES

   Both charts of the Chart tab, one above the other, as one picture, and the
   plot of the Fit tab as another: PNG or SVG into a file, or PNG on the
   clipboard; and the same for the report. A picture is drawn anew, in the
   light theme's colours on white whatever theme the page has, as wide as the
   chart on the page (but no narrower than a small figure in a report), and
   with the legend once.

   Plotly draws each chart as SVG; the two are put into one here, and the
   PNG is that SVG drawn at twice its size.
   ========================================================================== */

import { LIGHT } from './chart.js';
import { picture } from './plotter.js';
import { download } from './format.js';

const SVG = 'http://www.w3.org/2000/svg';

/* One chart as an SVG element. Plotly cuts the legend off at the width its words have here: where the typeface is not
   to be had they are wider, and there is room. */
async function drawn(fig, width, height) {
  const svg = document.importNode(new DOMParser().parseFromString(await picture(fig, width, height), 'image/svg+xml').documentElement, true);
  for (const cut of svg.querySelectorAll('clipPath[id^="legend"] rect')) cut.setAttribute('width', String(width));
  return svg;
}

/**
 * Charts one above the other as an SVG element, with its size.
 *
 * @param {Array<{fig: Object, height: number}>} parts
 * @param {number} width
 */
export async function svgOf(parts, width) {
  const height = parts.reduce((a, p) => a + p.height, 0);
  const svg = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ width, height, viewBox: `0 0 ${width} ${height}` })) svg.setAttribute(k, v);
  const paper = document.createElementNS(SVG, 'rect');
  for (const [k, v] of Object.entries({ width, height, fill: LIGHT.bg })) paper.setAttribute(k, v);
  svg.append(paper);
  let y = 0;
  for (let i = 0; i < parts.length; i++) {
    const { fig, height: h } = parts[i];
    /* the second chart's curves are the first one's, by their colours */
    const one = await drawn(i ? { ...fig, layout: { ...fig.layout, showlegend: false, margin: { ...fig.layout.margin, t: 12 } } } : fig, width, h);
    one.setAttribute('x', '0');
    one.setAttribute('y', String(y));
    svg.append(one);
    y += h;
  }
  return { svg, width, height };
}

/** The charts of the Chart tab, as svgOf takes them; none where nothing is drawn. */
export const chartParts = (app) => app.figures(LIGHT).map(({ id, fig }) => ({ fig, height: id === 'dsPlotTop' ? 400 : 280 }));

/** The plot of the Fit tab; none where there is none. */
export function fitParts(app) {
  const got = app.fitPanel && app.fitPanel.figure(LIGHT);
  return got ? [{ fig: got.fig, height: 420 }] : [];
}

/* As wide as on the page, within what a picture is good for. */
const widthOf = (id) => Math.round(Math.min(1400, Math.max(640, document.getElementById(id).clientWidth || 0)));

/* As the text of an SVG file. */
async function asSvg(parts, width) {
  if (!parts.length) throw new Error('there is nothing in it');
  const made = await svgOf(parts, width);
  return { ...made, text: new XMLSerializer().serializeToString(made.svg) };
}

/* As a PNG file's bytes. */
async function asPng(parts, wide) {
  const { text, width, height } = await asSvg(parts, wide);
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
  /* the actions of an Export menu: their names, what the picture is of, and what it is made of and called */
  const offer = (action, what, parts, width, name) => {
    const said = (e) => app.status(`The ${what} could not be made a picture: ${e.message}.`, 'error');
    registerActions({
      [`ds:${action}Png`]: () => asPng(parts(app), width()).then((b) => download(name('png'), b)).catch(said),
      [`ds:${action}Svg`]: () => asSvg(parts(app), width()).then((s) => download(name('svg'), s.text, 'image/svg+xml')).catch(said),
      [`ds:${action}Copy`]: () => {
        if (!navigator.clipboard || typeof window.ClipboardItem !== 'function') { app.status('This browser does not let the page copy a picture; save it as one instead.', 'error'); return; }
        /* what is coming is announced at the press itself: Safari asks for it then. A picture that cannot be made is
           told as that, not as the browser's refusal, which is all the clipboard says of it. */
        let why = null;
        const png = asPng(parts(app), width());
        png.catch((e) => { why = e; });
        navigator.clipboard.write([new window.ClipboardItem({ 'image/png': png })])
          .then(() => app.status(`The ${what} is copied as a picture.`), () => (why ? said(why) : app.status('The browser did not let the page copy the picture; save it instead.', 'error')));
      },
    });
  };
  offer('chart', 'chart', chartParts, () => widthOf('dsPlotTop'), (ext) => app.fileName(`distributions.${ext}`, 'chart'));
  offer('fitPlot', 'plot', fitParts, () => Math.max(widthOf('dsFitPlot'), widthOf('dsPointsPlot')), (ext) => app.fileName(`distribution-fits.${ext}`, 'fits'));
}
