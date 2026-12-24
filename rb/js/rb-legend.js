/* ==========================================================================
   DYNAMIC LEGEND
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why
/**
 * Toggle dynamic legend filtering on/off.
 * When enabled, only traces with a part of them in the current
 * viewport are shown in the legend. When disabled, all traces are shown.
 * 
 * @returns {void}
 */
function toggleDynamicLegend() {
  dynamicLegendEnabled = document.getElementById('dynamicLegend').checked;
  
  const plotDiv = document.getElementById('plotlyChart');
  if (!plotDiv || !plotDiv.data || !plotDiv.layout) {
    return;
  }
  
  if (!dynamicLegendEnabled) {
    // Show all legend items (except those explicitly hidden, e.g. by Show Ratio)
    const showlegendValues = plotDiv.data.map(trace => !trace._hiddenFromLegend);
    
    Plotly.restyle(plotDiv, { showlegend: showlegendValues }).then(() => {
      const statusEl = document.getElementById('legendStatus');
      if (statusEl) {
        statusEl.style.display = 'none';
      }
    });
  } else {
    refreshDynamicLegend();
  }
}

/**
 * What each pair of axes shows, as a function that says whether a line has
 * any of itself there. A chart of several panels has a pair for each
 * (layoutPanels), and a line is looked for on the axes it is drawn on:
 * becquerels held against an axis of sieverts are never in view.
 *
 * @param {HTMLElement} plotDiv
 * @returns {function(Object): (boolean|null)} Of a trace; null while its axes have no range yet
 */
function traceInViewOf(plotDiv) {
  const layouts = [plotDiv._fullLayout, plotDiv.layout];
  // 'x2' is laid out as xaxis2, and no axis named is the first
  const known = new Map();
  const axisOf = (axis) => {
    if (!known.has(axis)) {
      const name = axis.charAt(0) + 'axis' + axis.slice(1);
      const laid = layouts.map(l => l && l[name]).find(a => a && Array.isArray(a.range));
      known.set(axis, laid ? { log: laid.type === 'log', ends: laid.range.map(Number).sort((a, b) => a - b) } : null);
    }
    return known.get(axis);
  };
  return (trace) => {
    const x = axisOf(trace.xaxis || 'x'), y = axisOf(trace.yaxis || 'y');
    return x && y ? lineCrosses(trace, x, y) : null;
  };
}

/**
 * Whether any of a line is between the ends of its axes: a point of it, or
 * where it goes from one to the next, which is all there is to see of a
 * chart zoomed to a time between two time points. It goes straight as it is
 * drawn: on a log axis by the logarithms, where nothing is at 0 or below.
 *
 * @param {{x: ArrayLike, y: ArrayLike, mode: (string|undefined)}} trace
 * @param {{log: boolean, ends: number[]}} x - Its ends as the axis has them: of a log axis, powers of ten
 * @param {{log: boolean, ends: number[]}} y
 * @returns {boolean}
 */
function lineCrosses({ x: xs, y: ys, mode }, x, y) {
  const [left, right] = x.ends, [foot, top] = y.ends;
  const place = (v, log) => {
    const n = v === null ? NaN : Number(v);
    return log ? (n > 0 ? Math.log10(n) : NaN) : n;
  };
  const joined = !mode || mode.includes('lines');
  let px = NaN, py = NaN;   // the point before: one that is not drawn is NaN, and nothing is between its ends
  for (let i = 0; i < (xs && ys ? xs.length : 0); i++) {
    const qx = place(xs[i], x.log), qy = place(ys[i], y.log);
    if (qx >= left && qx <= right && qy >= foot && qy <= top) return true;
    if (joined) {
      const a = Math.max(left, Math.min(px, qx)), b = Math.min(right, Math.max(px, qx));
      if (a <= b) {
        const at = (s) => py + (qy - py) * ((s - px) / (qx - px));
        const [c, d] = px === qx ? [py, qy] : [at(a), at(b)];
        if (Math.max(c, d) >= foot && Math.min(c, d) <= top) return true;
      }
    }
    px = qx;
    py = qy;
  }
  return false;
}

/**
 * Re-apply dynamic legend filtering based on the current viewport.
 * Reads axis ranges from the live Plotly layout and shows only traces
 * that have a part of them inside the visible area of their own axes.
 *
 * Call this after any programmatic Plotly.relayout() that changes axes
 * (scale type, range, preset views, etc.).
 *
 * @returns {void}
 */
function refreshDynamicLegend() {
  if (!dynamicLegendEnabled) return;

  const plotDiv = document.getElementById('plotlyChart');
  if (!plotDiv || !plotDiv.data || !plotDiv.layout) return;

  const inView = traceInViewOf(plotDiv);
  if (inView({}) === null) return;

  // Re-apply legend sorting by max Y value
  const ranksBefore = plotDiv.data.map(t => t.legendrank);
  assignLegendRanks(plotDiv.data);

  let visibleCount = 0;

  // First pass: determine which traces are in the viewport
  const traceInView = plotDiv.data.map(trace => inView(trace) !== false);

  // Build set of _datasetKey values that have any trace in view,
  // so hidden companion traces (secondary file) can contribute visibility.
  const visibleKeys = new Set();
  plotDiv.data.forEach((trace, i) => {
    if (traceInView[i] && trace._datasetKey) visibleKeys.add(trace._datasetKey);
  });

  const showlegendValues = plotDiv.data.map((trace, i) => {
    // A trace is visible if it is in view itself OR a companion trace
    // sharing the same _datasetKey is.
    const isVisible = traceInView[i] ||
      !!(trace._datasetKey && visibleKeys.has(trace._datasetKey));

    const legendVisible = trace._hiddenFromLegend ? false : isVisible;
    if (legendVisible) visibleCount++;

    return legendVisible;
  });

  const showStatus = () => {
    // What could be listed: not a band, and not a panel's copy of a line the
    // legend lists once (renderRadionuclidePanels), which would make it read
    // "Showing 3/6" with nothing hidden at all.
    const totalCount = plotDiv.data.filter(t => !t._hiddenFromLegend).length;
    const statusEl = document.getElementById('legendStatus');

    if (statusEl) {
      if (visibleCount < totalCount) {
        statusEl.textContent = `Showing ${visibleCount}/${totalCount} traces`;
        statusEl.style.display = 'block';
      } else {
        statusEl.style.display = 'none';
      }
    }
  };

  // The same lines in the same order as the legend has them: nothing to draw again
  const legendrankValues = plotDiv.data.map(t => t.legendrank);
  const same = plotDiv.data.every((t, i) => (t.showlegend !== false) === showlegendValues[i]
    && ranksBefore[i] === legendrankValues[i]);
  if (same) {
    showStatus();
    return;
  }
  window._dynamicLegendUpdating = true;
  Plotly.restyle(plotDiv, { showlegend: showlegendValues, legendrank: legendrankValues }).then(() => {
    window._dynamicLegendUpdating = false;
    showStatus();
  }).catch(() => { window._dynamicLegendUpdating = false; });
}

/**
 * Set up dynamic legend filtering on zoom/pan events.
 * Attaches a plotly_relayout listener that updates legend visibility
 * based on which traces are in the current viewport, and only
 * one however often the chart is set up (see onPlotEvent). Any axis that is
 * given another range counts: the values' as well as the times', and those
 * of any panel.
 *
 * This helps reduce legend clutter when zoomed in on charts with many traces.
 * A status indicator shows "Showing X/Y traces" when filtering is active.
 *
 * @param {HTMLElement} plotDiv - The Plotly chart DOM element
 * @returns {void}
 */
function setupDynamicLegend(plotDiv) {
  onPlotEvent(plotDiv, 'plotly_relayout', 'dynamicLegend', function(eventData) {
    if (!dynamicLegendEnabled) return;
    if (window._dynamicLegendUpdating) return;
    if (!eventData || !Object.keys(eventData).some(k => /^[xy]axis\d*\.(range|autorange)/.test(k))) return;
    refreshDynamicLegend();
  });
}
