/* ==========================================================================
   RB CHART - what every chart shares

   The layout and its colours, the loading overlay, the names of the lines,
   the axes as they are and as they are put back, the controls beside the
   chart, and the drawing of a time chart (renderChart). The builders are in
   rb-chart.js, and the data preview in rb-chart-preview.js.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * Standard legend positioning for Plotly charts.
 * Places legend to the right of the chart area.
 * @constant {Object}
 */
const CHART_LEGEND_CONFIG = {
  x: 1.02,      // Slightly right of chart area
  y: 1,         // Top aligned
  xanchor: 'left',
  yanchor: 'top'
};

/**
 * Y-axis exponent display settings for scientific notation.
 * Shows all exponents in power format (e.g., 10^6 instead of 1e6).
 * @constant {Object}
 */
const CHART_YAXIS_EXPONENT = {
  showexponent: 'all',
  exponentformat: 'power'
};

/**
 * Chart margins with extra right padding for legend. Each layout gets a copy
 * (createBaseLayout): a builder widens its own for the names in its legend.
 * @constant {Object}
 */
const CHART_MARGIN_WITH_LEGEND = Object.freeze({ t: 25, r: 150, b: 60, l: 80 });

/**
 * The name of a y axis keeps this far from the numbers beside it, however
 * long they are: with automargin the margin on the left grows for them.
 * Given as a template, so that a title can go on being its text alone.
 */
const CHART_TITLE_STANDOFF = Object.freeze({ layout: { yaxis: { title: { standoff: 8 } } } });

/**
 * A name from a file in a chart's text: what it has of Plotly's own mark-up
 * (<b>, <br>) and of a hover label's places for values (%{x}) is shown as it
 * is written. Not escapeHtml: Plotly does not know &quot;.
 *
 * @param {string} text
 * @returns {string}
 */
function chartText(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/%\{/g, '%&#123;');
}

/**
 * Return the CSS panel-background colour for Plotly chart backgrounds.
 * Reads --color-panel-bg from the document root; falls back to a hard-coded
 * value when the property is absent (e.g. before stylesheets have loaded).
 *
 * @returns {string} CSS colour string
 */
function getPanelBgColor() {
  try {
    const val = getComputedStyle(document.documentElement).getPropertyValue('--color-panel-bg').trim();
    if (val) return val;
  } catch (_) { ignoreFailure('getPanelBgColor', _); }
  return isDarkTheme() ? '#151a20' : '#f8f9fb';
}

/**
 * The colours a chart is drawn in on the page's theme: its text and axis
 * numbers, its grid and axis lines, the plot area and the panel around it.
 *
 * @param {boolean} [isDark] - The theme; the page's own when left out
 * @returns {{textColor: string, gridColor: string, minorGridColor: string, bgColor: string, panelBg: string}}
 */
function chartThemeColors(isDark = isDarkTheme()) {
  return {
    textColor: isDark ? '#e4e8ec' : '#161b22',
    gridColor: isDark ? '#2c343d' : '#dbe0e6',
    minorGridColor: isDark ? '#20262d' : '#eef1f4',
    bgColor: isDark ? '#151a20' : '#ffffff',
    panelBg: getPanelBgColor(),
  };
}

/**
 * Show the loading overlay on the chart container, with its message (the
 * box is styled by .plotly-loading in rb.css, for both themes).
 *
 * @param {HTMLElement} container - The #plotlyChartContainer element
 * @param {string} [message='Loading…'] - Message shown in the overlay
 */
function showChartLoading(container, message = 'Loading…') {
  if (!container) return;
  container.style.display = '';
  container.classList.add('visible');
  let loadingDiv = container.querySelector('.plotly-loading');
  if (!loadingDiv) {
    loadingDiv = document.createElement('div');
    loadingDiv.className = 'plotly-loading';
    container.appendChild(loadingDiv);
  }
  const spinner = document.createElement('span');
  spinner.className = 'spinner';
  loadingDiv.replaceChildren(spinner, ' ' + message);
  loadingDiv.style.display = '';
}

/**
 * Hide the loading overlay on the chart container.
 * @param {HTMLElement} container - The #plotlyChartContainer element
 */
function hideChartLoading(container) {
  if (!container) return;
  const loadingDiv = container.querySelector('.plotly-loading');
  if (loadingDiv) loadingDiv.style.display = 'none';
}

/*
  The controls beside the chart. Each is shown where the chart drawn has a use
  for it, by the label it sits in:

    Show Total       a group's members summed
    Same chart       several groups selected together in one chart, not a panel
                     each (renderRadionuclidePanels); only while no files are
                     combined, see createRadionuclidesChart
    Show Ratio       two files ticked: the second against the first
    Show Max         any time chart
    CI (5-95%)       probabilistic data in a time chart
    SDOM             where it can be worked out for a line drawn
    Iteration        one realisation of a probabilistic time chart
    Background       what a group chart is drawn over
*/
function setChartControlVisible(labelId, show) {
  const label = document.getElementById(labelId);
  if (label) label.style.display = show ? '' : 'none';
}
function setShowTotalVisible(show) { setChartControlVisible('showTotalLabel', show); }
function setOverlayGroupsVisible(show) { setChartControlVisible('overlayGroupsLabel', show); }
function setShowRatioVisible(show) { setChartControlVisible('showRatioLabel', show); }
function setShowMaxVisible(show) { setChartControlVisible('showMaxLabel', show); }
function setShowCIVisible(show) { setChartControlVisible('showCILabel', show); }
function setShowSDOMVisible(show) { setChartControlVisible('showSDOMLabel', show); }
function setIterationSelectorVisible(show) { setChartControlVisible('showIterLabel', show); }
function setBackgroundSelectorVisible(show) { setChartControlVisible('backgroundSourceLabel', show); }

/**
 * The time chart's controls shown and the data preview's hidden, as a time
 * chart needs them; or the other way round.
 *
 * @param {boolean} [preview]
 */
function showTimeChartControls(preview = false) {
  document.getElementById('timeControls').style.display = preview ? 'none' : '';
  document.getElementById('histControls').style.display = preview ? '' : 'none';
  document.getElementById('linesTableBtn').hidden = preview;
  // (its (i) opens the help at the part on charts of its kind)
  document.getElementById('chartHelp').dataset.topic = preview ? 'values-charts' : 'charts';
}

/** How many names the chart's heading has before it says how many more there are. */
const CHART_NAMES_SHOWN = 3;

/** What the chart on the page is of: the paths, datasets' or groups' (mode), and the files they are drawn from. */
function drawnNow() {
  const { mode, items, ticked } = selectionShown();
  return {
    mode,
    paths: [...new Set(items.map(({ path }) => path))],
    files: [...new Set(items.flatMap(({ path, fileKey }) => (fileKey ? [fileKey]
      : ticked.filter(key => loadedFiles[key] && checkDatasetExistsInFile(loadedFiles[key], path)))))]
  };
}

/**
 * What a file made of the chart is called: by what is drawn, the last two
 * names of its path, and the file that is in; several, by how many they are.
 *
 * @param {string} ending - '.png', or '_lines.csv' for one of two of a kind
 * @param {{mode: string, paths: string[], files: string[]}} [of] - What is drawn
 * @returns {string}
 */
function chartFileName(ending, { mode, paths, files } = drawnNow()) {
  const what = paths.length === 1 ? paths[0].split('/').filter(Boolean).slice(-2).join('_')
    : paths.length ? `${paths.length}_${mode === 'groups' ? 'groups' : 'datasets'}` : 'chart';
  return `${fileNameOf([what, files.length === 1 ? fileStem(files[0]) : ''])}${ending}`;
}

/** The chart's heading: what is drawn by its name, and after that where it is, in the tree and in which files. */
function nameChart() {
  const heading = document.getElementById('chartTitle');
  const { paths, files } = drawnNow();
  if (!heading || !paths.length) return;
  const listed = (names) => (names.length > CHART_NAMES_SHOWN + 1
    ? `${names.slice(0, CHART_NAMES_SHOWN).join(', ')} and ${names.length - CHART_NAMES_SHOWN} more` : names.join(', '));
  // (a whole file, by the file's name; else what it is called, the group it is in where that is one, and the files)
  const whole = paths.length === 1 && paths[0] === '/';
  const names = whole ? files : [...new Set(paths.map(path => path.split('/').pop() || '/'))];
  const above = [...new Set(paths.map(rbLazyDirname))];
  const where = whole ? '' : [above.length === 1 && above[0] !== '/' ? above[0] : '', listed(files)].filter(Boolean).join(' in ');
  heading.replaceChildren(_el('span', 'chart-name', listed(names)), ' ', _el('span', 'chart-where', where));
  heading.title = paths.length > 1 || files.length > 1 ? [...paths, ...files].slice(0, 30).join('\n') : '';
}

/**
 * Set the maximum valid iteration on the time-series iteration input.
 * @param {number} max
 */
function setIterationSelectorMax(max) {
  const input = document.getElementById('showIterNum');
  if (input) input.max = max;
}

/**
 * Populate the special-chart background source selector.
 * @param {{value:string,label:string}[]} options
 * @param {string} selectedValue
 */
function populateBackgroundSelector(options, selectedValue) {
  const select = document.getElementById('backgroundSourceSelect');
  if (!select) return;
  const items = Array.isArray(options) ? options : [];
  select.innerHTML = items.map(option =>
    `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`
  ).join('');
  select.value = items.some(option => option.value === selectedValue) ? selectedValue : '__none__';
  selectedBackgroundOverlaySource = select.value || '__none__';
}

/**
 * What tells one of several files from the others in a legend: the words of
 * its name, without its ending, that are not the same in all of them.
 *
 *   results_case1.h5, results_case2.h5                   case1, case2
 *   site_old_long_name_A.h5, site_newer_long_name_B.h5   old…A, newer…B
 *   run_1.h5, run_2.h5                                   run_1, run_2
 *   results.h5, results (2).h5                           results, results (2)
 *   results.h5, results.mat                              results.h5, results.mat
 *
 * @param {string} fileKey
 * @param {string[]} files - All of them, this one among them or not
 * @returns {string}
 */
function fileTag(fileKey, files) {
  const all = [...new Set([...files, fileKey])];
  const stems = all.map(fileStem);
  const mine = all.indexOf(fileKey);
  if (all.length < 2) return stems[mine];
  if (stems.indexOf(stems[mine]) !== stems.lastIndexOf(stems[mine])) return fileKey;

  // Each word with what parts it from the one before: 'a_b-c' is a, _b, -c
  const words = stems.map(stem => stem.match(/[_\-. ]*[^_\-. ]+|[_\-. ]+$/g) || ['']);
  const shortest = Math.min(...words.map(w => w.length));
  const alike = (word) => words.every(w => word(w) === word(words[0]));
  let head = 0;
  while (head < shortest && alike(w => w[head])) head++;
  let tail = 0;
  while (tail < shortest - head && alike(w => w[w.length - 1 - tail])) tail++;
  // A word before it stays where one would have none of its own, or a number alone
  const left = (w) => w.slice(head, w.length - tail).join('');
  while (head > 0 && words.some(w => !/\p{L}/u.test(left(w)) || /^ ?\(/.test(left(w)))) head--;

  let tag = '';
  let same = '';
  const flush = () => { tag += same.length > 3 ? '…' : same; same = ''; };
  const aligned = words.every(w => w.length === words[0].length);
  words[mine].slice(head, words[mine].length - tail).forEach((word, i) => {
    // (words alike in the middle are left out where every name has as many;
    // the one kept before the others is not of those)
    if (aligned && tag && alike(w => w[head + i])) { same += word; return; }
    flush();
    // (what parts it from the words left out goes with them)
    tag += tag.endsWith('…') || !tag ? word.replace(/^[_\-. ]+/, '') : word;
  });
  flush();
  return tag || stems[mine];
}

/**
 * Build a harmonized legend label for a dataset trace.
 *
 * Disambiguation rules:
 * 1. Start with the dataset leaf name.
 * 2. If other items in the selection share the same leaf name from a
 *    different HDF5 path, walk up the hierarchy and include the minimum
 *    number of trailing path segments needed to make each name unique.
 * 3. If multiple files are involved, append what tells the file from the
 *    others (fileTag).
 *
 * @param {string} datasetName - Leaf name (path.split('/').pop())
 * @param {string} path        - Full HDF5 path to the dataset
 * @param {string} fileKey     - File key for this trace
 * @param {string[]} allPaths    - All HDF5 paths in the current selection
 * @param {string[]} allFileKeys - All file keys in the current selection
 * @returns {string} Harmonized legend label
 */
function buildTraceName(datasetName, path, fileKey, allPaths, allFileKeys) {
  let name = datasetName;

  // Path disambiguation – walk up the hierarchy until this path's trailing
  // segments are unique among all selected paths sharing the same leaf name.
  const uniquePaths = [...new Set(allPaths)];
  const sameLeaf = uniquePaths.filter(p => p !== path && p.split('/').pop() === datasetName);

  if (sameLeaf.length > 0) {
    const allSameLeaf = [path, ...sameLeaf];
    const allSegments = allSameLeaf.map(p => p.split('/').filter(Boolean));
    const thisSegments = path.split('/').filter(Boolean);
    const maxDepth = Math.max(...allSegments.map(s => s.length));

    let depth = 2; // start with parent + leaf
    while (depth <= maxDepth) {
      const thisSuffix = thisSegments.slice(-depth).join('/');
      const duplicates = allSegments.filter(segs => segs.slice(-depth).join('/') === thisSuffix);
      if (duplicates.length <= 1) break;
      depth++;
    }

    // Clamp to available depth
    depth = Math.min(depth, thisSegments.length);
    name = thisSegments.slice(-depth).join('/');
  }

  if (new Set(allFileKeys).size > 1) name += ` (${fileTag(fileKey, allFileKeys)})`;

  return name;
}

/**
 * Get current axis scale values from UI
 * @returns {{xScale: string, yScale: string}}
 */
function getChartScales() {
  return {
    xScale: getScaleValue('x'),
    yScale: getScaleValue('y')
  };
}

/**
 * Capture the current Plotly axis state (ranges and autorange flags)
 * so it can be restored after a chart rebuild.
 * @returns {Object|null} Saved axis state, or null if no chart exists
 */
function captureAxisState() {
  const plotDiv = document.getElementById('plotlyChart');
  if (!plotDiv || !plotDiv.layout) return null;
  const xaxis = plotDiv.layout.xaxis || {};
  const yaxis = plotDiv.layout.yaxis || {};
  return {
    xRange: xaxis.range ? [...xaxis.range] : null,
    yRange: yaxis.range ? [...yaxis.range] : null,
    xAutorange: xaxis.autorange,
    // A log y axis the snap has set is still on auto range, and a redraw
    // (Show Total, say) should fit what it then draws, not the old range.
    yAutorange: isAutoLogY(plotDiv) ? true : yaxis.autorange,
    // The scales and the prefixes the ranges are in (changeAxisPrefix).
    xType: xaxis.type,
    yType: yaxis.type,
    exp: chartExponents()
  };
}

/**
 * The axes the next chart is to have, where it is the chart of the same
 * selection drawn again because its files changed (settleSelection). Set
 * with every selection (applySelection), so that no other chart takes them.
 */
let _axesToKeep = null;

/**
 * @param {Object|null} [given] - The axes the caller has for the chart
 * @returns {Object|null} Those, or the ones kept for it; a chart takes them once
 */
function axesToKeep(given) {
  const axes = given || _axesToKeep;
  _axesToKeep = null;
  return axes;
}

/**
 * Draws the selection's chart again with the axes as they are now, once the
 * handler that asked for it has returned. Not while what is selected is being
 * read: it is drawn when it has come, by the switches as they then stand.
 *
 * @param {Function} draw - createRadionuclidesChart or createPlotlyChart
 * @returns {void}
 */
function redrawKeepingAxes(draw) {
  if (_selectionWaits) return;
  const savedAxis = captureAxisState();
  Promise.resolve().then(() => draw(selectedDatasetPath, savedAxis));
}

/**
 * Apply a previously captured axis state to a Plotly layout object.
 * Only overrides ranges when the user had manually zoomed/panned (autorange=false).
 *
 * A range is put in the scale and the prefix the new chart is drawn in,
 * should either have changed since it was captured. The x scale does when
 * its lin/log rebuilds a group chart with a background (updateChartScales),
 * and the range then moves as Plotly moves it when the scale changes without
 * a rebuild: to log, the log of each end, an end at or below zero becoming a
 * millionth of the other, and auto range when both are; to lin, ten to the
 * power of each. It used to be applied as it was, so a zoom on 2000 to 6000
 * years became an axis from 10^2000.
 *
 * @param {Object} layout - Plotly layout to modify in-place
 * @param {Object} savedState - State from captureAxisState()
 */
function applyAxisState(layout, savedState) {
  if (!savedState) return;
  const now = axisExponents();
  const was = savedState.exp || now;
  const inNow = (range, axis) => {
    const type = layout[axis + 'axis'].type;
    const typeWas = savedState[axis + 'Type'] || type;
    let r = range.map(Number);
    if (typeWas !== type) {
      if (type === 'log') {
        let [a, b] = r;
        if (a <= 0 && b <= 0) return null;
        if (a <= 0) a = b / 1e6;
        else if (b <= 0) b = a / 1e6;
        r = [Math.log10(a), Math.log10(b)];
      } else {
        r = r.map(v => Math.pow(10, v));
      }
    }
    const shift = was[axis] - now[axis];
    if (!shift) return r;
    return type === 'log' ? r.map(v => v + shift) : r.map(v => shiftDecimal(v, shift));
  };
  for (const axis of ['x', 'y']) {
    const range = savedState[axis + 'Range'];
    if (!range || savedState[axis + 'Autorange'] !== false) continue;
    const r = inNow(range, axis);
    if (!r) continue;   // nothing of it on a log axis: auto range
    layout[axis + 'axis'].range = r;
    layout[axis + 'axis'].autorange = false;
  }
}

/**
 * Create base layout configuration for Plotly charts
 * @param {Object} options - Layout options
 * @param {string} options.xAxisTitle - X axis title
 * @param {string} options.yAxisTitle - Y axis title
 * @param {string} [options.xScale='linear'] - X axis scale type
 * @param {string} [options.yScale='linear'] - Y axis scale type
 * @returns {Object} Plotly layout configuration
 */
function createBaseLayout({ xAxisTitle, yAxisTitle, xScale = 'linear', yScale = 'linear' }) {
  const { textColor, gridColor, minorGridColor, bgColor, panelBg } = chartThemeColors();
  // An axis: boxed, ticks outside, and on a log scale a tick and a faint grid line for each decade's digits
  const minorTicks = { ticks: 'outside', ticklen: 3, tickwidth: 1, tickcolor: gridColor };
  const axis = (title, scale, extra = {}) => ({
    title,
    type: scale,
    gridcolor: gridColor,
    zerolinecolor: gridColor,
    color: textColor,
    ...extra,
    showline: true, linecolor: gridColor, linewidth: 1, mirror: true,
    ticks: 'outside', ticklen: 5, tickwidth: 1, tickcolor: gridColor,
    ...(scale === 'log' ? { dtick: 1, minor: { ...minorTicks, showgrid: true, gridcolor: minorGridColor, gridwidth: 1 } }
                        : { minor: minorTicks }),
  });

  return {
    title: {
      text: '',
      font: { size: 14, color: textColor },
      xanchor: 'left',
      x: 0
    },
    paper_bgcolor: panelBg,
    plot_bgcolor: bgColor,
    font: { color: textColor },
    xaxis: axis(xAxisTitle, xScale),
    yaxis: {
      ...axis(yAxisTitle, yScale, { rangemode: yScale === 'linear' ? 'tozero' : undefined }),
      ...CHART_YAXIS_EXPONENT,
      automargin: 'left'
    },
    template: CHART_TITLE_STANDOFF,
    hovermode: 'closest',
    showlegend: true,
    legend: { ...CHART_LEGEND_CONFIG, font: { color: textColor } },
    margin: { ...CHART_MARGIN_WITH_LEGEND }
  };
}

// ChartService: factories for traces and theme relayout helpers
window.ChartService = {
  createBaseLayout,

  timeSeriesTrace({ x, y, name, line = {}, hovertemplate = undefined, showlegend = true, ...extra }) {
    const trace = { x, y, mode: 'lines', type: 'scatter', name, line, showlegend, ...extra };
    if (hovertemplate) trace.hovertemplate = hovertemplate;
    return trace;
  },

  histogramTrace({ samples, name = 'Samples', color, lineColor, opacity = 0.85, histnorm = 'probability density' }) {
    return {
      x: samples,
      type: 'histogram',
      histnorm,
      marker: { color, line: { color: lineColor, width: 1 } },
      opacity,
      name
    };
  },

  pdfOverlayTrace({ x, y, color, width = 2.5, name = 'PDF', showlegend = true }) {
    return { x, y, type: 'scatter', mode: 'lines', line: { color, width }, name, showlegend };
  },

  /** What a chart drawn by createBaseLayout is relaid out with when the theme changes. */
  relayoutForTheme(isDark) {
    const { textColor, gridColor, minorGridColor, bgColor, panelBg } = chartThemeColors(isDark);
    const update = {
      paper_bgcolor: panelBg,
      plot_bgcolor: bgColor,
      'font.color': textColor,
    };
    for (const axis of ['xaxis', 'yaxis']) {
      update[axis + '.gridcolor'] = gridColor;
      update[axis + '.zerolinecolor'] = gridColor;
      update[axis + '.color'] = textColor;
      update[axis + '.linecolor'] = gridColor;
      update[axis + '.tickcolor'] = gridColor;
      update[axis + '.minor.tickcolor'] = gridColor;
      update[axis + '.minor.gridcolor'] = minorGridColor;
    }
    update['legend.font.color'] = textColor;
    return update;
  }
};

/** Whether the page is as on paper (rb-paper.js): the chart is drawn for the sheet, and nothing else draws it meanwhile. */
function onPaper() {
  return document.documentElement.classList.contains('rb-paper');
}

// The theme has changed: whoever draws in its colours is told (EventBus 'theme:changed').
new MutationObserver((mutations) => {
  if (onPaper()) return;
  for (const m of mutations) {
    if (m.type === 'attributes' && m.attributeName === 'data-theme') {
      EventBus.emit('theme:changed', { isDark: isDarkTheme() });
    }
  }
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/** How many times a chart has been begun, or taken away. */
let _chartsBegun = 0;
/** What the one begun last leaves out, since it cannot be read (leftOutOfChart). */
let _leftOut = [];

/**
 * A chart is begun, or taken away: whatever was still being prepared or drawn
 * is overtaken. A group's chart is prepared in steps, with a frame painted
 * between them, and a selection made meanwhile was drawn over by it.
 *
 * @returns {function(): boolean} Whether this one has been overtaken since
 */
function chartBegins() {
  _chartsBegun++;
  _leftOut = [];
  sayLeftOut();
  return chartAsItIs();
}

/**
 * What the chart begun last cannot read and leaves out, for its preparation
 * to add to: one that is overtaken goes on adding to its own.
 *
 * @returns {{what: string, path: string, fileKey: string, why: string, rest?: boolean}[]}
 *   what: 'dataset'; 'list', what a group holds, or with `rest` what else than
 *   can be listed; 'pdf', a dataset's distribution (pdfNotDrawn); 'time',
 *   the time points of what is drawn of a file: `why` is '' where the file has
 *   none (whyUnread); or 'realisations', `count` values of a dataset's that
 *   are no numbers
 */
function leftOutOfChart() {
  return _leftOut;
}

/**
 * What a chart leaves out in words, or why there is no chart.
 *
 * @param {Object[]} list - leftOutOfChart's
 * @param {Object[]} [traces] - The lines drawn
 * @returns {string} '' where nothing is left out
 */
function leftOutText(list, traces = []) {
  if (!list.length) return '';
  const several = new Set([...list, ...traces.map(t => ({ fileKey: t._fileKey }))].map(it => it.fileKey).filter(Boolean)).size > 1;
  const inFile = (it) => (several ? ` in ${it.fileKey}` : '');
  const which = traces.length ? ', which' : '';
  const leaf = (path) => path.split('/').pop() || path;
  // A dataset by its name, or with its group's where the chart is of more groups than one
  const groups = new Set([...list.filter(it => it.what === 'dataset' || it.what === 'realisations').map(it => it.path), ...traces.map(t => t._path).filter(Boolean)].map(rbLazyDirname));
  const named = (path) => (groups.size > 1 ? path.split('/').slice(-2).join('/') : leaf(path));
  const clauses = [];
  const missing = traces.length ? list.filter(it => it.what === 'realisations') : [];
  const alike = new Map();   // the datasets left out for the same reason are named together
  for (const it of list) {
    if (it.what === 'list') clauses.push(`${it.rest ? 'what else' : 'what'} ${leaf(it.path)}${inFile(it)} holds${which} cannot be listed: ${it.why}`);
    else if (it.what === 'realisations') continue;
    else if (it.what === 'pdf') clauses.push(`the distribution of ${leaf(it.path)}${inFile(it)} cannot be drawn: ${it.why}`);
    else if (it.what === 'time' && traces.length) clauses.push(`${it.fileKey}, ${it.why ? `whose time points (${it.path}) cannot be read: ${it.why}` : `which has no time points (${it.path})`}`);
    else if (it.what === 'time') clauses.push(it.why ? `the time points (${it.path})${inFile(it)} cannot be read: ${it.why}` : `${several ? it.fileKey : 'the file'} has no time points (${it.path})`);
    else if (alike.has(it.why)) alike.get(it.why).push(it);
    else alike.set(it.why, [it]);
  }
  const together = (items) => {
    const alone = new Set(items.map(it => `${named(it.path)}|${it.fileKey}`)).size === items.length;
    const names = items.map(it => `${alone ? named(it.path) : it.path}${inFile(it)}`);
    const shown = names.length > 8 ? [...names.slice(0, 7), `${names.length - 7} more`] : names;
    return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0];
  };
  for (const [why, items] of alike) clauses.unshift(`${together(items)}${which} cannot be read: ${why}`);
  const unread = clauses.length > 0;
  if (missing.length) {
    const count = missing.reduce((n, it) => n + it.count, 0);
    clauses.push(`${valuesCount(count)} value${count === 1 ? '' : 's'} among the realisations of ${together(missing)}, which ${count === 1 ? 'is no number' : 'are no numbers'}`);
  }
  if (!clauses.length) return '';
  return `${traces.length ? 'Not in the chart' : 'No chart'}: ${clauses.join('; ')}.`
    + (unread && traces.some(t => t._summed) ? ' The Total is the sum of the others.' : '')
    + (missing.length ? ' Each mean and band is of the others.' : '');
}

/** The note above the chart of what it leaves out, or of why there is none; without any, none. */
function sayLeftOut(list = [], traces = []) {
  const note = document.getElementById('chartLeftOut');
  if (!note) return;
  note.textContent = leftOutText(list, traces);
  note.hidden = !note.textContent;
  note.classList.remove('plain');
}

/** A word on the chart that is no failing of it, where what it leaves out would be said; '' takes it away again. */
function sayOfChart(text) {
  const note = document.getElementById('chartLeftOut');
  if (!note) return;
  if (!text) { if (note.classList.contains('plain')) note.hidden = true; return; }
  note.textContent = text;
  note.hidden = false;
  note.classList.add('plain');
}

/**
 * A chart that should be there could not be drawn: said where it would have
 * stood, with a button for another try.
 *
 * @param {string} context - What was being drawn, for the log
 * @param {Error} error
 * @param {Function} again - Draws it anew
 */
function sayChartFailed(context, error, again) {
  reportFailure(context, error);
  hideChart();
  const note = document.getElementById('chartLeftOut');
  if (!note) return;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'rb-btn';
  retry.textContent = 'Try again';
  retry.addEventListener('click', () => { sayLeftOut(); again(); });
  note.replaceChildren(hdf5Reason(error) ? `${unreadText('The chart could not be drawn', error)} ` : `The chart could not be drawn: ${(error && error.message) || error} `, retry);
  note.hidden = false;
}

/** For what is added to the chart there is, in steps. @returns {function(): boolean} Whether another has taken its place since */
function chartAsItIs() {
  const number = _chartsBegun;
  return () => number !== _chartsBegun;
}

/** What is selected has no chart: the last one goes, and its switches stay as they are for the next. */
function showNoChart() {
  chartBegins();
  document.getElementById('plotlyChartContainer').classList.remove('visible');
  currentPdfHistogram = false;
  currentPdfHistogramData = null;
  currentChartData = null;
  _presetPanelSync();
  refreshLinesTable();
}

/**
 * Hide the chart container and clear chart data
 */
function hideChart() {
  chartBegins();
  const container = document.getElementById('plotlyChartContainer');
  if (container) container.classList.remove('visible');
  hideChartLoading(container);
  // The controls as a time chart has them (the data preview may have hidden them)
  showTimeChartControls();
  clearBackgroundOverlayTooltip();
  currentChartData = null;
  currentPdfHistogram = false;
  currentPdfHistogramData = null;
  selectedBackgroundOverlaySource = '__none__';
  setBackgroundSelectorVisible(false);
  populateBackgroundSelector([{ value: '__none__', label: 'No background' }], '__none__');
  setIterationSelectorVisible(false);
  _presetPanelSync();   // no chart for the presets window to show
  refreshLinesTable();   // nor lines for their table
}

/** There is nothing to draw of what is selected: no chart, and a note of why, where it is that it cannot be read. */
function hideChartSaying(leftOut = leftOutOfChart()) {
  hideChart();
  sayLeftOut(leftOut);
}

/**
 * Listen for a Plotly event on the chart in place of the listener registered
 * before under the same `key`, so that setting a chart up twice leaves one.
 *
 * Every chart builder sets the chart up once Plotly.newPlot has finished, and
 * newPlot drops the last chart's listeners. But a click that lands before the
 * drawing has finished starts the next drawing, and the earlier one, finishing
 * late, then sets up the chart that has already replaced it. With a plain `on`
 * each of those added its listeners again: fifteen quick ctrl-clicks left
 * thirty on plotly_relayout, and Plotly warned of a leak.
 *
 * @param {HTMLElement} plotDiv - The Plotly chart DOM element
 * @param {string} event - The Plotly event, e.g. 'plotly_relayout'
 * @param {string} key - Who listens; one listener per key
 * @param {Function} handler
 */
function onPlotEvent(plotDiv, event, key, handler) {
  const held = plotDiv.__listeners || (plotDiv.__listeners = {});
  const previous = held[key];
  // newPlot may have dropped it already; removing it again does nothing.
  if (previous && typeof plotDiv.removeListener === 'function') {
    plotDiv.removeListener(previous.event, previous.handler);
  }
  held[key] = { event, handler };
  plotDiv.on(event, handler);
}

/**
 * Assign legendrank to traces so that in the legend they are grouped by
 * line width (thick first, thin second) and within each group sorted by
 * the maximum Y value in descending order.
 * @param {Array} traces - Array of Plotly trace objects
 */
function assignLegendRanks(traces) {
  // Classify traces into groups by line width (thick = first file, thin = secondary files)
  const thick = [];
  const thin = [];
  for (let i = 0; i < traces.length; i++) {
    const w = traces[i].line?.width || 2;
    const maxY = (traces[i].y || []).reduce((m, v) => (v != null && isFinite(v) && v > m) ? v : m, -Infinity);
    const entry = { index: i, maxY: isFinite(maxY) ? maxY : 0 };
    if (w >= 2) {
      thick.push(entry);
    } else {
      thin.push(entry);
    }
  }
  // Sort each group by maxY descending
  thick.sort((a, b) => b.maxY - a.maxY);
  thin.sort((a, b) => b.maxY - a.maxY);
  // Assign legendrank: thick group first, then thin group
  let rank = 0;
  for (const entry of thick) {
    traces[entry.index].legendrank = rank++;
  }
  for (const entry of thin) {
    traces[entry.index].legendrank = rank++;
  }
}

/* ── where the legend stands ──────────────────────────────────────────────

   Beside the lines, at their right; and under them where that would leave them
   too little, as on a phone, whose chart was a strip of a hundred pixels with
   its legend beside it. Under them the legend's place is a share of the plot's
   height, which the legend's own height takes from: it is settled once both are
   known (settleLegend). Plotly lets it take half the chart, and scrolls it from
   there.
*/

/** The least of a chart's width its lines have, in px; and of its height, where the chart is made as high as its legend needs. */
const LINES_LEAST_WIDTH = 240, LINES_LEAST_HEIGHT = 280;
/** With the legend under them: the margin at the lines' right, and what the x axis's numbers and name take, in px. */
const UNDER_RIGHT = 14, UNDER_AXIS = 58;

/** Of the chart on screen: its margin at the right with the legend beside the lines, the room that takes, and whether it is under them. */
const _legendPlace = { right: 0, room: 0, under: false };

/** Whether the legend beside the lines leaves them too little of a chart so wide. */
function legendGoesUnder(width) {
  return width > 0 && width - CHART_MARGIN_WITH_LEGEND.l - _legendPlace.room < LINES_LEAST_WIDTH;
}

/** What puts the legend under the lines, or beside them, as Plotly.relayout takes it. */
function legendMove(under) {
  const { x, y, yanchor } = CHART_LEGEND_CONFIG;
  return under
    ? { 'margin.r': UNDER_RIGHT, 'legend.orientation': 'h', 'legend.x': 0, 'legend.y': -0.2, 'legend.yanchor': 'top' }
    : { 'margin.r': _legendPlace.right, 'legend.orientation': 'v', 'legend.x': x, 'legend.y': y, 'legend.yanchor': yanchor };
}

/**
 * A chart is about to be drawn, with its legend beside the lines in its
 * layout: that is changed where they are to have the width.
 *
 * @param {Object} layout - Plotly layout, with a margin and a legend
 */
function placeLegend(layout) {
  _legendPlace.right = layout.margin.r;
  _legendPlace.room = Math.max(layout.margin.r, CHART_MARGIN_WITH_LEGEND.r);
  _legendPlace.under = layout.showlegend !== false && legendGoesUnder(document.getElementById('plotlyChart').clientWidth);
  if (_legendPlace.under) withLegend(layout, true);
}

/** A layout with its legend under the lines, or beside them. @returns {Object} The layout, whose margin and legend are others */
function withLegend(layout, under) {
  if (layout.showlegend === false) return layout;
  for (const [key, value] of Object.entries(legendMove(under))) {
    const [part, name] = key.split('.');
    layout[part] = { ...layout[part], [name]: value };
  }
  return layout;
}

/** The chart is drawn: a legend under the lines is put just below the x axis's name, now and whenever it is drawn again. */
function legendFollows(plotDiv) {
  settleLegend(plotDiv);
  onPlotEvent(plotDiv, 'plotly_afterplot', 'legend', () => settleLegend(plotDiv));
}

function settleLegend(plotDiv) {
  const { legend, height, margin, _size } = plotDiv._fullLayout || {};
  if (!_legendPlace.under || !legend || !legend._effHeight) return;
  const y = -UNDER_AXIS / Math.max(60, height - margin.t - UNDER_AXIS - legend._effHeight);
  if (Math.abs(y - legend.y) * _size.h > 3) Plotly.relayout(plotDiv, { 'legend.y': y });
}

/** Where the legend of a chart stands (_legendPlace), as Plotly.relayout takes it: nothing of a chart that has none. */
function legendPlaced(plotDiv) {
  return plotDiv.layout.showlegend === false ? {} : legendMove(_legendPlace.under);
}

/** What a line of the legend takes of its height, and its ends, in px. */
const LEGEND_LINE = 19, LEGEND_ENDS = 10;

/**
 * How high a chart has to be for all of its legend to be seen, in a drawing
 * of it that nobody can scroll.
 *
 * @param {HTMLElement} plotDiv
 * @param {boolean} [under] - Whether the legend is under the lines there; as it is now where not given
 * @returns {number} px; 0 where the chart has no legend
 */
function heightForLegend(plotDiv, under = _legendPlace.under) {
  const { legend, height, margin, _size, showlegend } = plotDiv._fullLayout || {};
  if (!showlegend || !legend || !legend._height) return 0;
  // (under the lines now, in columns: beside them it has a line for each name)
  if (!under && _legendPlace.under) return margin.t + margin.b + LEGEND_ENDS + LEGEND_LINE * plotDiv.querySelectorAll('.legend .traces').length;
  // (under the lines it is given half the chart at the most)
  return Math.ceil(under ? Math.max(2 * legend._height, legend._height + margin.t + UNDER_AXIS + LINES_LEAST_HEIGHT) : height - _size.h + legend._height);
}

/** The least height of a panel, where a chart has several under each other, and what there is around them, in px. */
const PANEL_LEAST_HEIGHT = 130, AROUND_PANELS = 90;

/**
 * How high a chart has to be for its panels.
 *
 * @param {Object} layout
 * @param {number} [each] - The height each is to have, in px
 * @returns {number} px; 0 where it has one, or several beside each other
 */
function heightForPanels(layout, each = PANEL_LEAST_HEIGHT) {
  const rows = new Set(Object.keys(layout).filter(key => /^yaxis\d*$/.test(key)).map(key => String(layout[key].domain)));
  return rows.size > 1 ? AROUND_PANELS + each * rows.size : 0;
}

/** The chart's box has another size: the chart is drawn for it, the legend where there is room for it now. */
function chartHasNewSize(plotDiv) {
  if (onPaper()) return;
  const under = plotDiv.layout.showlegend !== false && legendGoesUnder(plotDiv.clientWidth);
  if (under === _legendPlace.under) {
    Plotly.Plots.resize(plotDiv);
    return;
  }
  _legendPlace.under = under;
  Plotly.relayout(plotDiv, { ...legendMove(under), autosize: true });
}

/**
 * The chart's size and its margin at the right as they are with the legend
 * beside the lines: what is made from the chart, a workbook or a script, has
 * it there.
 *
 * @param {Object} fl - The chart's _fullLayout
 * @returns {{width: number, height: number, right: number}} px
 */
function sizeWithLegendBeside(fl) {
  const width = fl.width || 960, height = fl.height || 500, margin = fl.margin || {};
  if (!_legendPlace.under) return { width, height, right: margin.r || CHART_MARGIN_WITH_LEGEND.r };
  return { width: width - margin.r + _legendPlace.room, height: height - (fl._size.b - margin.b), right: _legendPlace.room };
}

/**
 * Draw a time chart: the traces in the layout, beside the controls a time
 * chart has. Once Plotly has drawn it the legend, the presets' follow-up and
 * a log axis's range are set up as every time chart has them, and then
 * whatever the chart drawn adds (afterRender).
 *
 * @param {Array} traces - Plotly trace data
 * @param {Object} layout - Plotly layout configuration
 * @param {Object} kept - What currentChartData keeps of the chart beside
 *   those two: its path or paths, and axisUnits, {exp, titles}: the prefixes
 *   the axes are drawn in and what their titles are made of (see changeAxisPrefix)
 * @param {Object} [options]
 * @param {Function} [options.afterRender] - Called once Plotly has drawn it
 */
function renderChart(traces, layout, kept, { afterRender } = {}) {
  const container = document.getElementById('plotlyChartContainer');

  // The controls as a time chart has them (the data preview may have hidden
  // them), no preview on the chart any more, and no background's tooltip of
  // the chart before (afterRender sets up this one's)
  showTimeChartControls();
  currentPdfHistogram = false;
  clearBackgroundOverlayTooltip();

  if (dynamicLegendEnabled) {
    assignLegendRanks(traces);
  }
  const lines = referenceShapes(kept.axisUnits, { x: layout.xaxis.type, y: layout.yaxis.type }, traces);
  if (lines.length) layout.shapes = [...(layout.shapes || []), ...lines];

  currentChartData = { traces, layout, ...kept };
  nameChart();
  if (container) {
    container.classList.add('visible');
  }
  placeLegend(layout);
  sayLeftOut(_leftOut, traces);

  plotChart(traces, layout, () => renderChart(traces, layout, kept, { afterRender })).then((pDiv) => {
    if (!pDiv) return;
    legendFollows(pDiv);
    setupDynamicLegend(pDiv);
    setupPresetRelayoutSync(pDiv);
    refreshDynamicLegend();
    snapLogRangeToDecades(pDiv);
    if (typeof afterRender === 'function') {
      afterRender(pDiv);
    }
    linesTableFollows(pDiv);
    hideChartLoading(container);
  });
}

/**
 * Plotly draws a chart, once it is there: it comes from another server, and
 * a file can be open before it has (rb-libs.js).
 *
 * @param {Array} traces
 * @param {Object} layout
 * @param {Function} again - Draws the same chart anew, should Plotly not be had, or stop on it
 * @returns {Promise<HTMLElement|null>} Where it is drawn; null where it is
 *   not, which the reader is told, or where another chart has taken its
 *   place meanwhile, which is set up when it is drawn
 */
async function plotChart(traces, layout, again) {
  const overtaken = chartAsItIs();
  try {
    if (!window.Plotly) {
      showChartLoading(document.getElementById('plotlyChartContainer'), 'Loading the chart library…');
      await waitForLibrary('plotly');
      if (overtaken()) return null;
    }
    const plotDiv = document.getElementById('plotlyChart');
    const panels = heightForPanels(layout);
    if (panels) plotDiv.style.setProperty('--plotly-chart-min-height', `${panels}px`);
    else plotDiv.style.removeProperty('--plotly-chart-min-height');
    await Plotly.newPlot(plotDiv, traces, layout, getPlotlyConfig());
    return overtaken() ? null : plotDiv;
  } catch (err) {
    if (!overtaken()) sayChartFailed('plotChart', err, again);
    return null;
  }
}
