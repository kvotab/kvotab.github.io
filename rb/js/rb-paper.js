/* ==========================================================================
   ON PAPER

   The browser's own Print, and its Save as PDF, take what the page shows of
   what is selected: the chart, what is said of it and its values, some of
   them where they are many, and the comparison where one is open. While the
   help is open it is the help they take. The tree, the controls and the
   buttons are not for paper.

   For as long as that takes the page is as on paper: the class rb-paper,
   whose rules are in section 24 of rb.css, and the light theme whatever the
   screen has. The chart is drawn anew at one size, from a phone's window as
   from a wide one, and the stylesheet makes it as wide as the sheet is.
   Nothing can be waited for: a browser prints when `beforeprint` has been
   heard.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** The size a chart is drawn at for a sheet, in px, each of its panels where it has several, and how high it may be for them and for its legend: more is not on one sheet with its heading. */
const PAPER_CHART = Object.freeze({ width: 780, height: 470, panel: 180, highest: 940 });

/** The width of what is on a sheet that stands, in px: tables are cut and set for it (rb.css has 2px more for the page). */
const PAPER_WIDTH = 690;

/** How the page was, while it is as on paper; null while it is not. */
let _offPaper = null;

/** The pictures in a chart: a heatmap is one. */
const picturesIn = (plotDiv) => [...plotDiv.querySelectorAll('.heatmaplayer image')];

/** The chart in the paper's colours, at its size and with all of its legend, which cannot be scrolled there. */
function chartToPaper(plotDiv) {
  const { width, panel, highest } = PAPER_CHART;
  let height = Math.min(highest, Math.max(PAPER_CHART.height, heightForPanels(plotDiv.layout, panel)));
  const pictures = picturesIn(plotDiv).map(picture => picture.cloneNode());
  EventBus.emit('theme:changed', { isDark: false });
  const draw = () => Plotly.relayout(plotDiv, { ...legendPlaced(plotDiv), width, height });
  _legendPlace.under = plotDiv.layout.showlegend !== false && legendGoesUnder(width);
  draw();
  let needed = heightForLegend(plotDiv);
  if (needed > highest && !_legendPlace.under) {
    // (under the lines it stands in columns, and takes less)
    _legendPlace.under = true;
    draw();
    needed = heightForLegend(plotDiv);
  }
  if (needed > height) {
    height = Math.min(highest, needed);
    draw();
  }
  // (a picture that is new takes a moment to be there, and Safari prints a white sheet until it is:
  // the one the screen had is, and goes into the room of the new one)
  picturesIn(plotDiv).forEach((picture, k) => { if (pictures[k]) picture.href.baseVal = pictures[k].href.baseVal; });
  for (const svg of plotDiv.querySelectorAll('.main-svg')) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  plotDiv.style.setProperty('--paper-shape', `${width} / ${height}`);
}

/** The chart as wide and as high as its box on the screen again. */
function chartFromPaper(plotDiv) {
  for (const svg of plotDiv.querySelectorAll('.main-svg')) svg.removeAttribute('viewBox');
  plotDiv.style.removeProperty('--paper-shape');
  _legendPlace.under = plotDiv.layout.showlegend !== false && legendGoesUnder(plotDiv.clientWidth);
  // (autosize puts the sheet's width and height away)
  Plotly.relayout(plotDiv, { ...legendPlaced(plotDiv), autosize: true });
}

/** A table that is wider than the sheet is set in smaller type, down to half of it. */
function fitToPaper(table) {
  // (once more where it is still too wide: not all of a table goes with its type)
  for (let fit = 1, k = 0; k < 3 && fit > 0.5 && table.offsetWidth > PAPER_WIDTH + 1; k++) {
    fit = Math.max(0.5, fit * PAPER_WIDTH / table.offsetWidth);
    table.style.setProperty('--paper-fit', fit.toFixed(3));
  }
}

/** What the fields of an array's view say (showViewFields), in words. @param {boolean} [places] - Only where in its other dimensions it is */
function viewInWords(host, places = false) {
  return [...host.querySelectorAll('.rb-view-field')].map((field, i) => {
    const [name, select, said] = [field.firstChild.textContent.trim(), field.querySelector('select'), field.querySelector('.rb-view-said')];
    if (select) return places ? '' : `${i ? name.toLowerCase() : name} ${select.selectedOptions[0].textContent}`;
    return `${name} ${host._view.at[Number(said.dataset.dim)] + 1}${said.textContent}`;
  }).filter(Boolean).join(', ');
}

/** The comparison's head in words: its fields are for a hand. @returns {HTMLElement} */
function comparisonForPaper(panel) {
  const value = (id) => panel.querySelector(id).value.trim();
  const [paths, least] = [value('#compareFilter'), value('#compareUnder')];
  const of = panel.querySelector('#compareOf').selectedOptions[0];
  const said = _el('div', 'rb-paper-compared');
  said.append(_el('p', 'rb-paper-files', `${value('#compareFirst')} and ${value('#compareSecond')}`));
  const left = [paths && `Only paths with “${paths}”.`, least && `What differs by less than ${least} % of ${of ? of.textContent : ''} is left out.`].filter(Boolean).join(' ');
  if (left) said.append(_el('p', '', left));
  return said;
}

function toPaper() {
  const help = document.getElementById('rbHelpPanel');
  const inHelp = !!help && !help.hidden;
  if (_offPaper || (!inHelp && !fileOrder.length)) return;
  const html = document.documentElement;
  const panel = document.querySelector('.right-panel-content');
  // (while the tables stand as they do on the screen: which part of them is in view)
  const parts = inHelp ? [] : [...panel.querySelectorAll('.rb-values-box')].map(box => [box, valuesForPaper(box)]).filter(([, part]) => part);
  _offPaper = {
    theme: html.getAttribute('data-theme'), title: document.title, at: document.activeElement, put: [], fitted: [], chart: null,
  };
  html.classList.add('rb-paper');
  html.classList.toggle('rb-paper-help', inHelp);
  html.setAttribute('data-theme', 'light');
  const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const head = _el('p', 'rb-paper-head', `Data Browser${inHelp ? `, help · version ${pageVersion()}` : ''} · ${day}`);
  _offPaper.put.push(head);
  // (a PDF is offered under the page's title)
  if (inHelp) {
    document.title = 'Data Browser, help';
    help.querySelector('.rb-help-body').prepend(head);
    return;
  }
  panel.prepend(head);
  if (drawnNow().paths.length) document.title = chartFileName('');

  const plotDiv = document.getElementById('plotlyChart');
  if ((currentChartData || currentPdfHistogram) && window.Plotly && plotDiv._fullLayout && plotDiv.getClientRects().length) {
    _offPaper.chart = plotDiv;
    chartToPaper(plotDiv);
    const view = document.getElementById('histView');
    const place = currentPdfHistogram && view.style.display !== 'none' ? viewInWords(view, true) : '';
    if (place) {
      const said = _el('span', '', `, ${place}`);
      document.querySelector('#chartTitle .chart-where').append(said);
      _offPaper.put.push(said);
    }
  }
  for (const host of panel.querySelectorAll('.rb-values-view')) {
    const said = _el('p', 'rb-paper-view', viewInWords(host));
    host.after(said);
    _offPaper.put.push(said);
  }
  const compared = document.querySelector('.container > .rb-compare');
  if (compared && !compared.hidden) {
    const said = comparisonForPaper(compared);
    compared.querySelector('.rb-help-head').after(said);
    _offPaper.put.push(said);
  }
  // (as wide as a sheet while the tables are measured: until the browser lays it out the page is as wide as the window)
  document.body.style.width = `${PAPER_WIDTH + 2}px`;
  for (const [box, { element, fit }] of parts) {
    box.after(element);
    fit(PAPER_WIDTH);
    _offPaper.put.push(element);
  }
  for (const table of document.querySelectorAll('.rb-lines-table, .rb-stats-table, .rb-compare-table, .attrs-table')) {
    if (!table.getClientRects().length) continue;
    fitToPaper(table);
    _offPaper.fitted.push(table);
  }
  document.body.style.width = '';
}

function toScreen() {
  if (!_offPaper) return;
  const { theme, title, at, put, fitted, chart } = _offPaper;
  _offPaper = null;
  const html = document.documentElement;
  for (const el of put) el.remove();
  for (const table of fitted) table.style.removeProperty('--paper-fit');
  document.title = title;
  if (theme === null) html.removeAttribute('data-theme');
  else html.setAttribute('data-theme', theme);
  html.classList.add('rb-still');
  html.classList.remove('rb-paper', 'rb-paper-help');
  if (chart && chart._fullLayout) {
    chartFromPaper(chart);
    // (in the dark theme the chart hears of the change by itself)
    if (!isDarkTheme()) EventBus.emit('theme:changed', { isDark: false });
  }
  // The screen's colours at once, not faded back to. (How far things are scrolled the browser keeps.)
  void html.offsetWidth;
  html.classList.remove('rb-still');
  // What is not on paper has lost the keyboard to it
  if (at && at !== document.activeElement && at.isConnected) at.focus({ preventScroll: true });
}

window.addEventListener('beforeprint', toPaper);
window.addEventListener('afterprint', toScreen);
