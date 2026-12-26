/* ==========================================================================
   CLIPBOARD & EXPORT
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why
/* ── the chart as a picture ───────────────────────────────────────────────

   Plotly measures a chart's words on the page, where they are in the page's
   type (kvot.css), and writes another in the drawing, wider: a long name in
   the legend lost its last letters in a picture. So the drawing has the
   page's own type with it, those parts of it that have its letters, and what
   is measured is what is drawn. Where that cannot be had, and in a program
   that takes no type from a drawing, Arial stands in, which is not wider.
*/

/** The highest a picture of a chart is made for its legend, and how high each of its panels is in it, in px. */
const PICTURE_HIGHEST = 4000, PICTURE_PANEL = 200;
/** The type of the page and of its charts, and what stands in for it. */
const PICTURE_TYPE = 'IBM Plex Sans', PICTURE_TYPE_ELSE = 'Arial, Helvetica, sans-serif';

/** @typedef {{url: string, style: string, weight: string, range: string, has: function(number): boolean}} TypePart */

/** The parts of the page's type, from its stylesheet; asked for once. @type {Promise<TypePart[]>|null} */
let _typeParts = null;

/** @returns {Promise<TypePart[]>} */
async function readTypeParts() {
  const { href } = document.querySelector('link[rel="stylesheet"][href*="kvot.css"]');
  const css = await fetch(href).then(answer => (answer.ok ? answer.text() : ''));
  const parts = [];
  for (const [, rule] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const say = (name) => (new RegExp(`(?:^|[;\\s])${name}:\\s*([^;]+)`).exec(rule) || ['', ''])[1].trim();
    const address = /url\(["']?([^"')]+)/.exec(say('src'));
    if (!address || say('font-family').replace(/["']/g, '') !== PICTURE_TYPE) continue;
    const range = say('unicode-range');
    const spans = range.split(',').map(span => span.trim().replace(/^U\+/i, '').split('-').map(code => parseInt(code, 16)));
    parts.push({ url: new URL(address[1], href).href, style: say('font-style'), weight: say('font-weight'), range,
      has: (code) => spans.some(([from, to = from]) => code >= from && code <= to) });
  }
  return parts;
}

/** A file as a data URL. @returns {Promise<string>} */
async function asDataUrl(address) {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`${address}: ${answer.status}`);
  const blob = await answer.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;,]*/, 'data:font/woff2'));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * A drawing in the page's type, with the parts of that in it which it has
 * letters of.
 *
 * @param {string} svg - Plotly's
 * @returns {Promise<string>}
 */
async function withPageType(svg) {
  const drawing = svg.replace(/font-family:\s*[^;"]*/g, `font-family: '${PICTURE_TYPE}', ${PICTURE_TYPE_ELSE}`);
  try {
    _typeParts ||= readTypeParts();
    const words = [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('text')].map(text => text.textContent).join('');
    // (Plotly has a space of no width before an exponent, which needs no letter)
    const codes = [...new Set(words)].map(letter => letter.codePointAt(0)).filter(code => code !== 0x200B);
    const faces = [['normal', '400'], /font-weight:\s*(?:bold|[6-9]00)/.test(svg) && ['normal', '600 700'], /font-style:\s*italic/.test(svg) && ['italic', '400']].filter(Boolean);
    const parts = (await _typeParts).filter(part => faces.some(([style, weight]) => part.style === style && part.weight === weight) && codes.some(part.has));
    const rules = await Promise.all(parts.map(async ({ url, style, weight, range }) =>
      `@font-face{font-family:'${PICTURE_TYPE}';font-style:${style};font-weight:${weight};src:url(${await asDataUrl(url)}) format('woff2');unicode-range:${range}}`));
    return drawing.replace(/<svg[^>]*>/, (tag) => `${tag}<defs><style>${rules.join('')}</style></defs>`);
  } catch (e) {
    ignoreFailure('withPageType', e);
    _typeParts = null;   // (asked for again the next time)
    return drawing;
  }
}

/** A drawing as a PNG with `scale` dots to a px, a data URL. @returns {Promise<string>} */
async function drawingAsPng(svg, width, height, scale) {
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/**
 * The chart as a picture, a data URL: a PNG at twice 1200 by 800, or an SVG
 * drawing of 800 by 600; higher where its panels need it, or the whole of its
 * legend, which cannot be scrolled there. That is beside the lines, also where the
 * window is too narrow for that. On a light page the PNG is on white paper
 * and the SVG on none.
 *
 * @param {HTMLElement} gd - The chart
 * @param {string} format - 'png' or 'svg'
 * @returns {Promise<string>}
 */
async function chartPicture(gd, format) {
  const png = format === 'png';
  const [width, least] = png ? [1200, 800] : [800, 600];
  const height = Math.min(PICTURE_HIGHEST, Math.max(least, heightForPanels(gd.layout, PICTURE_PANEL), heightForLegend(gd, false)));
  const ground = png ? '#ffffff' : 'rgba(0,0,0,0)';
  const layout = withLegend({ ...gd.layout, ...(isDarkTheme() ? {} : { paper_bgcolor: ground, plot_bgcolor: ground }) }, false);
  // (the chart on the page is left as it is: its lines and its layout are lent, not handed over)
  const drawn = await Plotly.toImage({ data: gd.data.map(line => ({ ...line })), layout, config: gd._context }, { format: 'svg', width, height, scale: 1 });
  const svg = await withPageType(decodeURIComponent(drawn.slice(drawn.indexOf(',') + 1)));
  return png ? drawingAsPng(svg, width, height, 2) : `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Copy the chart as a picture. Where the page may not write to the clipboard,
 * or there is none, the picture is saved as a file instead.
 *
 * @returns {Promise<void>}
 */
async function copyChartToClipboard() {
  if (!currentChartData) {
    notifyUser('There is no chart to copy yet.');
    return;
  }
  const name = chartFileName('.png');
  const picture = chartPicture(document.getElementById('plotlyChart'), 'png');
  try {
    if (!navigator.clipboard || !navigator.clipboard.write) throw new Error('Clipboard API not supported');
    // (the clipboard is asked at once, and waits for the picture: Safari gives it only to the press itself)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture.then(url => fetch(url)).then(answer => answer.blob()) })]);
    sayBriefly('The chart is copied.');
  } catch (err) {
    console.error('Clipboard copy failed:', err);
    try {
      saveFileAs(await picture, name);
      notifyUser('The clipboard cannot be written to here, so the chart was saved as a file instead.');
    } catch (saveErr) {
      reportFailure('copyChartToClipboard', saveErr, { userMessage: 'The chart could not be copied or saved' });
    }
  }
}

/**
 * Save the chart as a picture file (chartPicture).
 *
 * @param {string} format - 'png' or 'svg'
 * @returns {Promise<void>}
 */
async function saveChartPicture(format) {
  const gd = document.getElementById('plotlyChart');
  if (!gd || !gd.data || !gd.layout) {
    notifyUser('There is no chart to save yet.');
    return;
  }
  try {
    const name = chartFileName(format === 'svg' ? '.svg' : '.png');   // (before the picture is made: another may be selected by then)
    saveFileAs(await chartPicture(gd, format), name);
  } catch (err) {
    reportFailure('saveChartPicture', err, { userMessage: 'The chart could not be saved as a picture' });
  }
}

/** What can be made of the chart: a picture, copied or saved, its data as a file, and for a time chart a script that draws it. */
function chartExportItems() {
  const items = [
    { text: 'Copy the chart', title: 'The chart as a picture, on the clipboard', action: () => { copyChartToClipboard(); } },
    { text: 'Save as PNG', title: 'The chart as a picture file', action: () => { saveChartPicture('png'); } },
    { text: 'Save as SVG', title: 'The chart as a drawing that can be scaled and edited', action: () => { saveChartPicture('svg'); } }
  ];
  if (currentChartData) {
    items.push(null);
    items.push({ text: 'Download the data as CSV', action: () => { downloadChartData(); } });
    const [{ path, fileKey } = {}, ...others] = selectionShown().items;
    if (excelDrawsChart()) items.push({ text: 'Download the data and the chart as Excel', action: () => { downloadChartDataAsExcel(); } });
    else if (fileKey && !others.length) items.push({ text: 'Download the values as Excel', action: () => { downloadDatasetAsExcel(path, fileKey); } });
  }
  if (_timeChartOnScreen()) {
    items.push(null);
    items.push({ text: 'Python for this chart…', title: 'A script that draws it with matplotlib, from the HDF5 files', action: () => { openPythonDialog(); } });
  }
  // (a page inside VS Code cannot print)
  if (!rbInVsCode()) {
    items.push(null);
    items.push({ text: 'Print, or save as PDF…', title: 'The chart with what is said of it under it, on paper', action: () => { window.print(); } });
  }
  return items;
}

/** The Export button's menu, under it; a second press shuts it. */
function openChartExport(button) {
  if (button.getAttribute('aria-expanded') === 'true') { closeMenuAt(true); return; }
  const { left, bottom, right } = button.getBoundingClientRect();
  openMenuAt({ label: 'Export', head: 'Export the chart', items: chartExportItems(), x: left, y: bottom + 4, right, back: button, over: button.closest('.right-panel-content') });
}

/**
 * The chart's menu, at a right-click on it: what can be made of it, as in the
 * Export button's, and for a time chart a line to compare with.
 */
(function installChartMenu() {
  const chart = document.getElementById('plotlyChart');
  if (!chart) return;
  chart.addEventListener('contextmenu', (event) => {
    // Nothing drawn: the browser's own menu
    if (!chart.data || !chart.data.length) return;
    // (text being typed in the chart, a title or a legend's name, keeps the browser's menu)
    if (event.target && event.target.isContentEditable) return;
    event.preventDefault();
    const items = chartExportItems();
    if (_timeChartOnScreen()) {
      const at = chartValueAt(chart, event.clientY);
      items.push(null);
      items.push({ text: 'Reference line…', title: 'A line to compare with, a dose limit say, on every chart with an axis in its unit',
        action: () => { openReferenceLines(at); } });
    }
    openMenuAt({ label: 'The chart', head: 'The chart', items, x: event.clientX, y: event.clientY, back: null, over: chart.closest('.right-panel-content') });
  });
})();
