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
const CHART_MARGIN_WITH_LEGEND = Object.freeze({ t: 25, r: 150,  b: 60 });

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
 * @param {string} [message='Loading...'] - Message shown in the overlay
 */
function showChartLoading(container, message = 'Loading...') {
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
 * The time chart's row of controls shown and the data preview's hidden, as a
 * time chart needs them (the preview turns them the other way).
 */
function showTimeChartControls() {
  const controls = document.querySelector('#plotlyChartContainer .chart-controls');
  if (controls) controls.style.display = '';
  const histControls = document.getElementById('histControls');
  if (histControls) histControls.style.display = 'none';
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
 * Compute a compact diff label showing only the parts of secondName
 * that differ from firstName, with '...' replacing matching segments
 * longer than 3 characters. Short matching runs (1-3 chars) are kept.
 * Example: firstName='results_case1.h5', secondName='results_case2.h5'
 *          returns '...2'
 *
 * @param {string} firstName - The primary/reference filename
 * @param {string} secondName - The secondary filename to diff
 * @returns {string} Compact diff string
 */
function filenameDiff(firstName, secondName) {
  // Compared without the ending that says what kind of file each is
  const a = fileStem(firstName);
  const b = fileStem(secondName);
  
  // Build runs of same/diff segments
  const runs = []; // { same: bool, text: string (from b) }
  let i = 0;
  const len = Math.max(a.length, b.length);
  while (i < len) {
    const ca = i < a.length ? a[i] : '';
    const cb = i < b.length ? b[i] : '';
    const same = (ca === cb);
    let text = cb;
    let j = i + 1;
    while (j < len) {
      const na = j < a.length ? a[j] : '';
      const nb = j < b.length ? b[j] : '';
      if ((na === nb) !== same) break;
      text += nb;
      j++;
    }
    runs.push({ same, text });
    i = j;
  }
  
  // Build result: replace matching runs > 3 chars with '...'
  let result = '';
  for (const run of runs) {
    if (run.same) {
      result += run.text.length > 3 ? '...' : run.text;
    } else {
      result += run.text;
    }
  }
  
  // If result equals the stripped second name, files are identical
  if (result === b) return secondName;
  
  return result;
}

/**
 * Build a harmonized legend label for a dataset trace.
 *
 * Disambiguation rules:
 * 1. Start with the dataset leaf name.
 * 2. If other items in the selection share the same leaf name from a
 *    different HDF5 path, walk up the hierarchy and include the minimum
 *    number of trailing path segments needed to make each name unique.
 * 3. If multiple files are involved, append a compact file-diff suffix
 *    (via filenameDiff) so every file gets a short, distinguishing tag.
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

  // File disambiguation – append compact diff when multiple files are shown
  const uniqueFiles = [...new Set(allFileKeys)];
  if (uniqueFiles.length > 1) {
    // Pick a reference that is *different* from the current file so the
    // diff highlights what is unique about this file.
    const ref = (fileKey === uniqueFiles[0]) ? uniqueFiles[1] : uniqueFiles[0];
    name += ' (' + filenameDiff(ref, fileKey) + ')';
  }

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
 * Draws the selection's chart again with the axes as they are now, once the
 * handler that asked for it has returned.
 *
 * @param {Function} draw - createRadionuclidesChart or createPlotlyChart
 * @returns {void}
 */
function redrawKeepingAxes(draw) {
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
      ...CHART_YAXIS_EXPONENT
    },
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

// The theme has changed: whoever draws in its colours is told (EventBus 'theme:changed').
new MutationObserver((mutations) => {
  for (const m of mutations) {
    if (m.type === 'attributes' && m.attributeName === 'data-theme') {
      EventBus.emit('theme:changed', { isDark: isDarkTheme() });
    }
  }
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/**
 * Hide the chart container and clear chart data
 */
function hideChart() {
  const container = document.getElementById('plotlyChartContainer');
  if (container) container.classList.remove('visible');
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
 * @param {string} [options.name='chart'] - What its exports are named (getPlotlyConfig)
 * @param {Function} [options.afterRender] - Called once Plotly has drawn it
 */
function renderChart(traces, layout, kept, { name = 'chart', afterRender } = {}) {
  const container = document.getElementById('plotlyChartContainer');
  const config = getPlotlyConfig(name);

  // The controls as a time chart has them (the data preview may have hidden
  // them), no preview on the chart any more, and no background's tooltip of
  // the chart before (afterRender sets up this one's)
  showTimeChartControls();
  currentPdfHistogram = false;
  clearBackgroundOverlayTooltip();

  if (dynamicLegendEnabled) {
    assignLegendRanks(traces);
  }

  currentChartData = { traces, layout, ...kept };
  if (container) {
    container.classList.add('visible');
  }

  Plotly.newPlot('plotlyChart', traces, layout, config).then(() => {
    const pDiv = document.getElementById('plotlyChart');
    setupDynamicLegend(pDiv);
    setupPresetRelayoutSync(pDiv);
    refreshDynamicLegend();
    snapLogRangeToDecades(pDiv);
    if (typeof afterRender === 'function') {
      afterRender(pDiv);
    }
    hideChartLoading(container);
  });
}
