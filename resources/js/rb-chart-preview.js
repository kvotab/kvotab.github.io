/* ==========================================================================
   RB CHART - the data preview

   The chart of values that are not a time series: a sample of a
   distribution as a histogram with its density over it, a vector by its
   values or each against its place, a matrix as a heatmap, an array of more
   dimensions a slice at a time.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** The most series a matrix is drawn in as a scatter: a column (or row) each. */
const PREVIEW_MAX_SERIES = 100;
/** The most files whose matrices are drawn side by side as heatmaps. */
const PREVIEW_MAX_PANELS = 4;

/**
 * Whether the data preview draws a vector -- a sample among them -- or a
 * matrix: from one file, or from each file of a joined tree.
 *
 * @param {Object|null} data - pdfHistogramData object
 * @returns {'vector'|'matrix'}
 */
function previewKind(data) {
  if (!data) return 'vector';
  const matrix = data.type === 'lookup' ? data.matrix && data.entries.every(e => e.matrix) : data.matrix;
  return matrix ? 'matrix' : 'vector';
}

/**
 * How many slices the data preview's array has: the product of its
 * dimensions after the first two, the most of any file's. Zero for a vector
 * or a matrix.
 *
 * @param {Object} data - pdfHistogramData object
 * @returns {number}
 */
function previewPages(data) {
  const items = data.type === 'lookup' ? data.entries : [data];
  return items.reduce((n, d) => Math.max(n, d.pages ? d.pages.reduce((a, b) => a * b, 1) : 0), 0);
}

/**
 * The data preview's array at one slice: the matrix of its first two
 * dimensions at the place `page`, from 1, in the others, counted as MATLAB
 * counts its pages, the third dimension fastest. A file whose array has fewer
 * slices is drawn at its last.
 *
 * @param {Object} data - pdfHistogramData object
 * @param {number} page
 * @returns {Object} The data of that matrix, each item's `page` its place,
 *   from 1, in each dimension after the first two
 */
function previewSlice(data, page) {
  const one = (d) => {
    if (!d.pages) return d;
    const [rows, cols] = d.matrix;
    const block = d.pages.reduce((n, x) => n * x, 1);
    let rest = Math.min(page, block) - 1;
    const subs = d.pages.map(n => {
      const s = rest % n;
      rest = Math.floor(rest / n);
      return s;
    });
    // In the file's order the last dimension is the fastest: the slice is one
    // place in each block of the others' values.
    const offset = subs.reduce((o, s, i) => o * d.pages[i] + s, 0);
    const samples = new Array(rows * cols);
    for (let k = 0; k < rows * cols; k++) samples[k] = Number(d.samples[k * block + offset]);
    return { ...d, samples, pages: null, page: subs.map(s => s + 1) };
  };
  return data.type === 'lookup' ? { ...data, entries: data.entries.map(one) } : one(data);
}

/**
 * Render a PDF histogram in the main chart area (#plotlyChart).
 * Handles both single-distribution and lookup-table (multi-index) cases.
 * @param {Object} data - pdfHistogramData object
 */
function createPdfHistogram(data) {
  const isDark = isDarkTheme();
  const { textColor, bgColor, panelBg } = chartThemeColors(isDark);
  const container = document.getElementById('plotlyChartContainer');
  if (!container) return;

  // Store data globally for re-rendering on theme / log toggle
  currentPdfHistogramData = data;

  // An array of three dimensions or more is drawn a slice at a time: the one
  // the Slice field asks for, from 1 again for each array, or selection,
  // clicked.
  const pages = previewPages(data);
  const sliceLabel = document.getElementById('histSliceLabel');
  const sliceInput = document.getElementById('histSliceNum');
  if (sliceLabel) sliceLabel.style.display = pages ? '' : 'none';
  if (pages) {
    let page = 1;
    if (sliceInput) {
      const key = String(data.key || data.path);
      if (sliceInput.dataset.path !== key) {
        sliceInput.dataset.path = key;
        sliceInput.value = '1';
      }
      sliceInput.max = String(pages);
      page = Math.min(Math.max(parseInt(sliceInput.value, 10) || 1, 1), pages);
    }
    data = previewSlice(data, page);
    const first = data.type === 'lookup' ? data.entries[0] : data;
    const sliceText = document.getElementById('histSliceText');
    if (sliceText) sliceText.textContent = `of ${pages.toLocaleString('en-US')} \u00b7 (:, :, ${first.page.join(', ')})`;
  }
  /** A slice's place, after its name: (:, :, 5) */
  const at = (d) => (d.page ? ` (:, :, ${d.page.join(', ')})` : '');

  // Hide time-series controls, show histogram controls when applicable
  const controls = container.querySelector('.chart-controls');
  if (controls) controls.style.display = 'none';
  const histControls = document.getElementById('histControls');

  // How it is drawn (histogramMode): a vector -- a sample among them -- as a
  // histogram of its values or each against its place; a matrix as a
  // heatmap besides, or with each column, or each row when it is wider than
  // it is tall, against its place. A mode that would make no chart of these
  // values -- a scatter of more series than a legend holds, heatmaps of more
  // files than fit side by side -- is offered disabled, and says why.
  const kind = previewKind(data);
  const modes = kind === 'matrix' ? ['heatmap', 'histogram', 'scatter'] : ['histogram', 'scatter'];
  const matrices = kind === 'matrix' ? (data.type === 'single' ? [data.matrix] : data.entries.map(e => e.matrix)) : [];
  const unusable = {
    scatter: matrices.reduce((n, [rows, cols]) => n + Math.min(rows, cols), 0) > PREVIEW_MAX_SERIES
      ? `More than ${PREVIEW_MAX_SERIES} columns or rows to draw` : '',
    heatmap: data.type === 'lookup' && data.entries.length > PREVIEW_MAX_PANELS
      ? `More than ${PREVIEW_MAX_PANELS} files to draw side by side` : '',
  };
  let mode = histogramMode[kind];
  if (!modes.includes(mode) || unusable[mode]) mode = 'histogram';
  const scatter = mode === 'scatter';
  const heatmap = mode === 'heatmap';
  document.querySelectorAll('#histModeToggle button').forEach(b => {
    const m = b.dataset.mode;
    if (b.dataset.title === undefined) b.dataset.title = b.title;
    b.hidden = !modes.includes(m);
    b.disabled = !!unusable[m];
    b.title = unusable[m] || b.dataset.title;
    b.classList.toggle('active', m === mode);
    b.setAttribute('aria-pressed', String(m === mode));
  });
  // What a histogram and its statistics are made of: NaN and the infinities
  // fall in no bin. A scatter keeps every place, with a gap for each.
  const finite = (samples) => Array.prototype.filter.call(samples, Number.isFinite);
  // A sample is drawn as 'Samples'; a vector by its own name, its values
  // counted as MATLAB counts them, from 1. A distribution with a saved random
  // state gives the samples of the simulations, iteration by iteration.
  const asSimulated = PDFSampler.isExact(data.spec) || (data.entries || []).some(e => PDFSampler.isExact(e.spec));
  const valuesName = data.vector ? ((data.path || '').split('/').pop() || 'Values') : (asSimulated ? 'Samples (as simulated)' : 'Samples');
  const placeName = data.vector ? 'Element' : 'Iteration';

  // Several vectors of one length: one of them can be the scatter's x axis,
  // the others of its length drawn against it. Offered while the selection
  // lasts; a new one starts against the place again.
  const xLabel = document.getElementById('histXLabel');
  const xSelect = document.getElementById('histXSelect');
  const xChoices = [];
  if (data.type === 'lookup' && kind === 'vector') {
    const lengths = new Map();
    for (const e of data.entries) lengths.set(e.samples.length, (lengths.get(e.samples.length) || 0) + 1);
    data.entries.forEach((e, i) => { if (lengths.get(e.samples.length) > 1) xChoices.push(i); });
  }
  let xIndex = null;
  if (xLabel) xLabel.style.display = scatter && xChoices.length ? '' : 'none';
  if (scatter && xChoices.length && xSelect) {
    const key = String(data.key || data.path);
    if (xSelect.dataset.key !== key) {
      xSelect.dataset.key = key;
      xSelect.replaceChildren(new Option(placeName, ''), ...xChoices.map(i => new Option(data.entries[i].label, String(i))));
      xSelect.value = '';
    }
    xIndex = xSelect.value === '' ? null : Number(xSelect.value);
  }

  // Determine if all sample values are strictly positive (log10 is only meaningful then)
  const positive = (samples) => {
    const values = finite(samples);
    return values.length > 0 && values.every(v => v > 0);
  };
  let allPositive = true;
  if (data.type === 'single') {
    allPositive = positive(data.samples);
  } else if (xIndex !== null) {
    // Against a vector, only it and the others of its length are drawn.
    const n = data.entries[xIndex].samples.length;
    allPositive = data.entries.every(e => e.samples.length !== n || positive(e.samples));
  } else if (data.type === 'lookup') {
    allPositive = data.entries.every(e => positive(e.samples));
  }

  // Always show the Data preview header when a histogram is rendered.
  // Show/hide only the Log10 checkbox based on positivity and clear it when hidden.
  if (histControls) {
    histControls.style.display = ''; // show Data preview area for any histogram
    const logLabel = document.getElementById('histLogLabel');
    const logCheckbox = document.getElementById('histLogScale');
    if (logLabel) logLabel.style.display = allPositive ? '' : 'none';
    if (!allPositive && logCheckbox) logCheckbox.checked = false;
  }
  

  const useLog = allPositive && document.getElementById('histLogScale') && document.getElementById('histLogScale').checked;

  const barColor  = isDark ? 'rgba(243,184,123,0.45)' : 'rgba(187,108,93,0.45)';
  const barLine   = isDark ? 'rgba(243,184,123,0.8)'  : 'rgba(187,108,93,0.8)';
  const pdfLineColor = isDark ? 'rgba(255,220,160,1)' : 'rgba(140,60,45,1)';
  const detColor  = isDark ? '#ff6b6b' : '#d63031';
  const iterColor  = isDark ? '#74b9ff' : '#0984e3';

  const palette = [
    { bar: isDark ? 'rgba(243,184,123,0.35)' : 'rgba(187,108,93,0.35)', line: isDark ? 'rgba(243,184,123,0.8)' : 'rgba(187,108,93,0.8)', pdf: isDark ? 'rgba(255,220,160,1)' : 'rgba(140,60,45,1)' },
    { bar: isDark ? 'rgba(123,198,243,0.35)' : 'rgba(65,131,196,0.35)',  line: isDark ? 'rgba(123,198,243,0.8)' : 'rgba(65,131,196,0.8)',  pdf: isDark ? 'rgba(160,220,255,1)' : 'rgba(30,90,160,1)' },
    { bar: isDark ? 'rgba(168,230,160,0.35)' : 'rgba(80,160,72,0.35)',   line: isDark ? 'rgba(168,230,160,0.8)' : 'rgba(80,160,72,0.8)',   pdf: isDark ? 'rgba(190,255,185,1)' : 'rgba(40,120,35,1)' },
    { bar: isDark ? 'rgba(230,168,230,0.35)' : 'rgba(170,80,170,0.35)',  line: isDark ? 'rgba(230,168,230,0.8)' : 'rgba(170,80,170,0.8)',  pdf: isDark ? 'rgba(250,200,250,1)' : 'rgba(130,40,130,1)' },
    { bar: isDark ? 'rgba(243,210,123,0.35)' : 'rgba(200,150,50,0.35)',  line: isDark ? 'rgba(243,210,123,0.8)' : 'rgba(200,150,50,0.8)',  pdf: isDark ? 'rgba(255,230,160,1)' : 'rgba(160,110,20,1)' },
    { bar: isDark ? 'rgba(243,150,150,0.35)' : 'rgba(200,80,80,0.35)',   line: isDark ? 'rgba(243,150,150,0.8)' : 'rgba(200,80,80,0.8)',   pdf: isDark ? 'rgba(255,185,185,1)' : 'rgba(160,40,40,1)' },
  ];

  /** Transform value into display-space (identity or log10) */
  const xform = useLog ? v => Math.log10(v) : v => v;

  // Read checkbox states
  const showDet = !!(document.getElementById('histDet') && document.getElementById('histDet').checked);
  const showStats = !!(document.getElementById('histStats') && document.getElementById('histStats').checked);
  const showPdf = !!(document.getElementById('histPdf') && document.getElementById('histPdf').checked);

  // Iteration selector: determine max valid iteration and read current value
  const iterInput = document.getElementById('histIterNum');
  const iterNumRaw = iterInput ? parseInt(iterInput.value, 10) : NaN;
  let maxIterCount = 0;
  if (data.type === 'single') {
    maxIterCount = data.samples.length;
  } else if (data.type === 'lookup') {
    data.entries.forEach(e => { if (e.samples.length > maxIterCount) maxIterCount = e.samples.length; });
  }
  const iterLabel = document.getElementById('histIterLabel');
  if (iterLabel) iterLabel.style.display = maxIterCount > 0 && kind === 'vector' ? '' : 'none';
  const iterText = document.getElementById('histIterText');
  if (iterText) iterText.textContent = placeName + ':';
  if (iterInput) iterInput.max = maxIterCount;
  const iterNum = (kind === 'vector' && isFinite(iterNumRaw) && iterNumRaw >= 1 && iterNumRaw <= maxIterCount) ? iterNumRaw : null;
  const statsLabel = document.getElementById('histStatsLabel');
  if (statsLabel) statsLabel.style.display = heatmap ? 'none' : '';

  // Detect whether any deterministic values exist and show/hide the checkbox
  // Detect whether any PDF overlays can be drawn (not raw/empirical)
  const _canDrawPdf = (spec) => spec && spec.type && !['raw','emp','empirical'].includes(spec.type.toLowerCase());
  let hasDet = false;
  let hasPdf = false;
  if (data.type === 'single') {
    hasDet = data.deterministicValue != null && isFinite(data.deterministicValue);
    hasPdf = _canDrawPdf(data.spec);
  } else if (data.type === 'lookup') {
    hasDet = data.entries.some(e => e.deterministicValue != null && isFinite(e.deterministicValue));
    hasPdf = data.entries.some(e => _canDrawPdf(e.spec));
  }
  const detLabel = document.getElementById('histDetLabel');
  if (detLabel) detLabel.style.display = hasDet && !heatmap ? '' : 'none';
  const pdfLabel = document.getElementById('histPdfLabel');
  if (pdfLabel) pdfLabel.style.display = hasPdf && mode === 'histogram' ? '' : 'none';

  let traces = [];
  let shapes = [];
  const annotations = [];
  const heatAxes = {};
  const axisStyle = {
    showgrid: false,
    zeroline: false,
    color: textColor,
    showline: true, linecolor: textColor, linewidth: 1,
    ticks: 'outside', ticklen: 5, tickwidth: 1, tickcolor: textColor,
  };
  // What is drawn: the one item, or one from each file, with a matrix's rows
  // and columns.
  const panels = data.type === 'single'
    ? [{ label: valuesName + at(data), samples: data.samples, dims: data.matrix || null, deterministicValue: data.deterministicValue,
         color: barLine, mark: null }]
    : data.entries.map((e, i) => ({ label: e.label + at(e), samples: e.samples, dims: e.matrix || null,
                                    deterministicValue: e.deterministicValue,
                                    color: palette[i % palette.length].line, mark: palette[i % palette.length].pdf }));
  let placeTitle = placeName;
  let xyTitle = 'Value';


  /** Interpolate the PDF overlay y-value at a given display-space x. Returns null if not possible. */
  function _pdfYAt(pdfXArr, pdfYArr, xVal) {
    if (!pdfXArr || !pdfYArr || pdfXArr.length < 2) return null;
    // Find bracketing segment
    for (let k = 0; k < pdfXArr.length - 1; k++) {
      if ((pdfXArr[k] <= xVal && xVal <= pdfXArr[k + 1]) ||
          (pdfXArr[k] >= xVal && xVal >= pdfXArr[k + 1])) {
        const t = (xVal - pdfXArr[k]) / (pdfXArr[k + 1] - pdfXArr[k]);
        return pdfYArr[k] + t * (pdfYArr[k + 1] - pdfYArr[k]);
      }
    }
    return null;
  }

  /** Mean, geometric mean and three percentiles of samples, with how each is drawn. */
  function _statistics(samples) {
    if (!samples || samples.length === 0) return [];
    const sorted = [...samples].sort((a, b) => a - b);
    const n = sorted.length;
    const arithMean = samples.reduce((s, v) => s + v, 0) / n;
    const positiveSamples = samples.filter(v => v > 0);
    const geoMean = positiveSamples.length > 0
      ? Math.exp(positiveSamples.reduce((s, v) => s + Math.log(v), 0) / positiveSamples.length)
      : null;
    const percentile = (p) => {
      const idx = (p / 100) * (n - 1);
      const lo = Math.floor(idx), hi = Math.ceil(idx);
      return lo === hi ? sorted[lo] : sorted[lo] + (idx - lo) * (sorted[hi] - sorted[lo]);
    };
    const p5 = percentile(5);
    const p50 = percentile(50);
    const p95 = percentile(95);

    return [
      { val: arithMean, label: 'Mean', dash: 'solid' },
      { val: geoMean, label: 'Geo. Mean', dash: 'dot' },
      { val: p5, label: 'P5', dash: 'dash' },
      { val: p50, label: 'P50 (median)', dash: 'longdash' },
      { val: p95, label: 'P95', dash: 'dash' },
    ];
  }

  /** Compute statistics from samples and add vertical line traces/shapes. */
  function _addStatLines(samples, pdfXArr, pdfYArr, lineColor) {
    const statsColor = lineColor || (isDark ? '#80cbc4' : '#00897b');

    _statistics(samples).forEach(st => {
      if (st.val == null || !isFinite(st.val)) return;
      if (useLog && st.val <= 0) return;
      const xVal = xform(st.val);
      const pdfY = _pdfYAt(pdfXArr, pdfYArr, xVal);
      const line = () => ({ color: statsColor, width: 1.5, dash: st.dash });
      // The legend's entry: a line up to the density where there is one, and
      // otherwise an empty one beside a shape the height of the chart.
      const height = pdfY != null ? { x: [xVal, xVal], y: [0, pdfY] } : { x: [null], y: [null] };
      if (pdfY == null) {
        shapes.push({ type: 'line', x0: xVal, x1: xVal, y0: 0, y1: 1, yref: 'paper', line: line() });
      }
      traces.push({
        ...height, type: 'scatter', mode: 'lines',
        line: line(),
        name: st.label + ' (' + Number(st.val.toPrecision(4)) + ')',
        showlegend: true,
      });
    });
  }

  /**
   * A level across a scatter, from its first place to its last: a line
   * trace, not a shape, which a log axis would place by the log of its value.
   * Drawn as its points are: WebGL draws over everything else, so a level
   * among a WebGL cloud of points is drawn with WebGL too, after them.
   */
  function _level(n, val, name, line, type, span = [1, Math.max(n, 1)]) {
    traces.push({ x: span, y: [val, val], type, mode: 'lines', line, name, showlegend: true });
  }

  if (heatmap) {
    // A cell for each value, the first row at the top, as a matrix is read; a
    // panel for each file, side by side, all on one colour scale. A value the
    // scale cannot place -- NaN, an infinity, zero or less on a log scale --
    // leaves its cell blank.
    const cell = (v) => (Number.isFinite(v) && (!useLog || v > 0) ? (useLog ? Math.log10(v) : v) : null);
    let lo = Infinity;
    let hi = -Infinity;
    const grids = panels.map(({ samples, dims: [rows, cols] }) => {
      const z = new Array(rows);
      for (let i = 0; i < rows; i++) {
        const row = new Array(cols);
        for (let j = 0; j < cols; j++) {
          const v = cell(samples[i * cols + j]);
          row[j] = v;
          if (v !== null) {
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        }
        z[i] = row;
      }
      return z;
    });
    const gap = 0.06;
    const width = (1 - gap * (panels.length - 1)) / panels.length;
    const valueTitle = useLog ? 'log\u2081\u2080(Value)' : 'Value';
    panels.forEach((p, k) => {
      const n = k ? String(k + 1) : '';
      const [rows, cols] = p.dims;
      const left = k * (width + gap);
      traces.push({
        type: 'heatmap', z: grids[k], name: p.label, xaxis: 'x' + n, yaxis: 'y' + n,
        _matrix: { values: p.samples, rows, cols },
        x: Array.from({ length: cols }, (_, j) => j + 1), y: Array.from({ length: rows }, (_, i) => i + 1),
        colorscale: 'Viridis', zmin: lo <= hi ? lo : undefined, zmax: lo <= hi ? hi : undefined,
        showscale: k === panels.length - 1,
        colorbar: { title: { text: valueTitle, font: { color: textColor } }, tickfont: { color: textColor }, outlinewidth: 0 },
        hovertemplate: `Row %{y}, column %{x}: %{z}${useLog ? ' (log\u2081\u2080)' : ''}<extra>${escapeHtml(p.label)}</extra>`,
      });
      heatAxes['xaxis' + n] = { ...axisStyle, title: 'Column', domain: [left, left + width], anchor: 'y' + n };
      heatAxes['yaxis' + n] = { ...axisStyle, title: k ? '' : 'Row', autorange: 'reversed', anchor: 'x' + n };
      if (panels.length > 1) {
        annotations.push({ text: escapeHtml(p.label), xref: 'paper', yref: 'paper', x: left + width / 2, y: 1,
                           xanchor: 'center', yanchor: 'bottom', showarrow: false, font: { color: textColor } });
      }
    });

  } else if (scatter && xIndex !== null) {
    // The others of its length against the vector chosen, element by element:
    // a level for each statistic of each across that vector's range, a ring
    // round the element asked for. Log₁₀ makes both axes logarithmic.
    const along = data.entries[xIndex];
    const n = along.samples.length;
    const xs = Array.from(along.samples, Number);
    const finiteX = finite(xs);
    // its range by a loop: a value an element, spread into one call, ran past the stack at some 125,000
    const span = finiteX.length ? [Infinity, -Infinity] : [0, 1];
    for (const v of finiteX) { if (v < span[0]) span[0] = v; if (v > span[1]) span[1] = v; }
    const others = data.entries.map((e, i) => ({ e, i })).filter(({ e, i }) => i !== xIndex && e.samples.length === n);
    const type = n * others.length > 10000 ? 'scattergl' : 'scatter';
    const element = Array.from({ length: n }, (_, k) => k + 1);
    for (const { e, i } of others) {
      const c = palette[i % palette.length];
      const ys = Array.from(e.samples, Number);
      traces.push({
        x: xs, y: ys, type, mode: 'markers', name: e.label, customdata: element,
        marker: { color: c.line, size: n > 2000 ? 3 : 6 },
        hovertemplate: `${placeName} %{customdata}<br>${escapeHtml(along.label)}: %{x}<br>${escapeHtml(e.label)}: %{y}<extra></extra>`,
      });
      if (showStats) {
        for (const st of _statistics(finite(ys))) {
          if (st.val == null || !isFinite(st.val) || (useLog && st.val <= 0)) continue;
          _level(n, st.val, st.label + (others.length > 1 ? ' \u2013 ' + e.label : '') + ' (' + Number(st.val.toPrecision(4)) + ')',
                 { color: c.pdf, width: 1.5, dash: st.dash }, type, span);
        }
      }
      if (iterNum !== null && iterNum <= n && isFinite(xs[iterNum - 1]) && isFinite(ys[iterNum - 1])
          && (!useLog || (xs[iterNum - 1] > 0 && ys[iterNum - 1] > 0))) {
        traces.push({
          x: [xs[iterNum - 1]], y: [ys[iterNum - 1]], type, mode: 'markers',
          marker: { color: c.pdf, size: 14, symbol: 'circle-open', line: { width: 2 } },
          name: placeName + ' ' + iterNum + (others.length > 1 ? ' \u2013 ' + e.label : '')
            + ' (' + Number(xs[iterNum - 1].toPrecision(4)) + ', ' + Number(ys[iterNum - 1].toPrecision(4)) + ')',
          showlegend: true,
        });
      }
    }
    placeTitle = along.label;
    xyTitle = others.length === 1 ? others[0].e.label : 'Value';

  } else if (scatter) {
    // Each value against its place: a matrix's in a series for each column --
    // or each row, when it is wider than it is tall -- with a level for each
    // statistic of all its values. A vector's with a level for each of its
    // statistics and for the deterministic value, and a ring round the one
    // asked for.
    const series = [];
    const matrixLevels = [];
    for (const p of panels) {
      if (!p.dims) {
        series.push(p);
        continue;
      }
      const [rows, cols] = p.dims;
      const down = rows >= cols;
      const count = down ? cols : rows;
      const length = down ? rows : cols;
      placeTitle = down ? 'Row' : 'Column';
      for (let k = 0; k < count; k++) {
        const values = new Array(length);
        for (let i = 0; i < length; i++) values[i] = p.samples[down ? i * cols + k : k * cols + i];
        series.push({ label: `${down ? 'Column' : 'Row'} ${k + 1}${panels.length > 1 ? ' \u2013 ' + p.label : ''}`,
                      samples: values, color: undefined, mark: null, deterministicValue: null, inMatrix: true });
      }
      if (showStats) matrixLevels.push({ panel: p, length });
    }
    // Ten thousand points and more are drawn with WebGL, which SVG cannot keep up with.
    const type = series.reduce((n, s) => n + s.samples.length, 0) > 10000 ? 'scattergl' : 'scatter';
    for (const s of series) {
      const n = s.samples.length;
      traces.push({
        x: Array.from({ length: n }, (_, k) => k + 1), y: Array.from(s.samples, Number),
        type, mode: 'markers', name: s.label,
        marker: { color: s.color, size: n > 2000 ? 3 : 6 },
      });
      if (s.inMatrix) continue;
      if (showStats) {
        const statsColor = s.mark || (isDark ? '#80cbc4' : '#00897b');
        for (const st of _statistics(finite(s.samples))) {
          if (st.val == null || !isFinite(st.val) || (useLog && st.val <= 0)) continue;
          _level(n, st.val, st.label + ' (' + Number(st.val.toPrecision(4)) + ')', { color: statsColor, width: 1.5, dash: st.dash }, type);
        }
      }
      const det = s.deterministicValue;
      if (showDet && det !== null && det !== undefined && isFinite(det) && (!useLog || det > 0)) {
        _level(n, det, 'Deterministic (' + Number(det.toPrecision(4)) + ')', { color: s.mark ? s.color : detColor, width: 2, dash: 'dashdot' }, type);
      }
      if (iterNum !== null && iterNum <= n) {
        const v = s.samples[iterNum - 1];
        if (v != null && isFinite(v) && (!useLog || v > 0)) {
          traces.push({
            x: [iterNum], y: [v], type, mode: 'markers',
            marker: { color: s.mark || iterColor, size: 14, symbol: 'circle-open', line: { width: 2 } },
            name: placeName + ' ' + iterNum + (series.length > 1 ? ' – ' + s.label : '') + ' (' + Number(v.toPrecision(4)) + ')',
            showlegend: true,
          });
        }
      }
    }
    for (const { panel, length } of matrixLevels) {
      const statsColor = panel.mark || (isDark ? '#80cbc4' : '#00897b');
      const of = panels.length > 1 ? ' \u2013 ' + panel.label : '';
      for (const st of _statistics(finite(panel.samples))) {
        if (st.val == null || !isFinite(st.val) || (useLog && st.val <= 0)) continue;
        _level(length, st.val, st.label + of + ' (' + Number(st.val.toPrecision(4)) + ')', { color: statsColor, width: 1.5, dash: st.dash }, type);
      }
    }

  } else if (data.type === 'single') {
    const label = data.spec ? PDFSampler.pdfLabel(data.spec) : 'raw';

    // Histogram trace (probability density)
    traces.push(ChartService.histogramTrace({ samples: finite(data.samples).map(xform), name: valuesName + at(data), color: barColor, lineColor: barLine, opacity: 0.85 }));

    // Analytical PDF overlay line (always compute for stat line heights)
    const overlay = data.spec ? computePdfOverlay(data.spec) : null;
    let pdfXArr = null, pdfYArr = null;
    if (overlay) {
      if (useLog) {
        const xLog = [], yLog = [];
        for (let k = 0; k < overlay.x.length; k++) {
          const xv = overlay.x[k];
          if (xv > 0) {
            xLog.push(Math.log10(xv));
            yLog.push(overlay.y[k] * xv * Math.LN10);
          }
        }
        pdfXArr = xLog; pdfYArr = yLog;
        if (showPdf) traces.push(ChartService.pdfOverlayTrace({ x: xLog, y: yLog, color: pdfLineColor, width: 2.5, name: `PDF (${label})` }));
      } else {
        pdfXArr = overlay.x; pdfYArr = overlay.y;
        if (showPdf) traces.push(ChartService.pdfOverlayTrace({ x: overlay.x, y: overlay.y, color: pdfLineColor, width: 2.5, name: `PDF (${label})` }));
      }
    }

    // Deterministic value vertical line
    if (showDet && data.deterministicValue !== null && data.deterministicValue !== undefined && isFinite(data.deterministicValue)) {
      const detX = xform(data.deterministicValue);
      shapes.push({
        type: 'line', x0: detX, x1: detX, y0: 0, y1: 1, yref: 'paper',
        line: { color: detColor, width: 2, dash: 'dashdot' },
      });
      traces.push({
        x: [detX], y: [0], type: 'scatter', mode: 'markers',
        marker: { color: detColor, size: 10, symbol: 'line-ns-open', line: { width: 2, color: detColor } },
        name: 'Deterministic (' + Number(data.deterministicValue.toPrecision(4)) + ')',
        showlegend: true,
      });
    }

    // Iteration vertical line
    if (iterNum !== null) {
      const iterVal = data.samples[iterNum - 1];
      if (iterVal != null && isFinite(iterVal) && (!useLog || iterVal > 0)) {
        const iterX = xform(iterVal);
        shapes.push({
          type: 'line', x0: iterX, x1: iterX, y0: 0, y1: 1, yref: 'paper',
          line: { color: iterColor, width: 1.5, dash: 'dot' },
        });
        traces.push({
          x: [iterX], y: [0], type: 'scatter', mode: 'markers',
          marker: { color: iterColor, size: 10, symbol: 'line-ns-open', line: { width: 2, color: iterColor } },
          name: 'Iteration ' + iterNum + ' (' + Number(iterVal.toPrecision(4)) + ')',
          showlegend: true,
        });
      }
    }

    // Statistics lines
    if (showStats) _addStatLines(finite(data.samples), pdfXArr, pdfYArr, null);

  } else if (data.type === 'lookup') {
    data.entries.forEach((entry, i) => {
      const c = palette[i % palette.length];
      const pdfSuffix = entry.spec ? ' (' + PDFSampler.pdfLabel(entry.spec) + ')' : '';
      const label = ((pdfSuffix && entry.label.includes(pdfSuffix)) ? entry.label : entry.label + pdfSuffix) + at(entry);

      traces.push(ChartService.histogramTrace({ samples: finite(entry.samples).map(xform), name: label, color: c.bar, lineColor: c.line, opacity: 0.7 }));

      const overlay = entry.spec ? computePdfOverlay(entry.spec) : null;
      let pdfXArr = null, pdfYArr = null;
      if (overlay) {
        if (useLog) {
          const xLog = [], yLog = [];
          for (let k = 0; k < overlay.x.length; k++) {
            const xv = overlay.x[k];
            if (xv > 0) { xLog.push(Math.log10(xv)); yLog.push(overlay.y[k] * xv * Math.LN10); }
          }
          pdfXArr = xLog; pdfYArr = yLog;
          if (showPdf) traces.push(ChartService.pdfOverlayTrace({ x: xLog, y: yLog, color: c.pdf, width: 2, name: 'PDF ' + entry.label, showlegend: false }));
        } else {
          pdfXArr = overlay.x; pdfYArr = overlay.y;
          if (showPdf) traces.push(ChartService.pdfOverlayTrace({ x: overlay.x, y: overlay.y, color: c.pdf, width: 2, name: 'PDF ' + entry.label, showlegend: false }));
        }
      }

      if (showDet && entry.deterministicValue !== null && entry.deterministicValue !== undefined && isFinite(entry.deterministicValue)) {
        const detX = xform(entry.deterministicValue);
        shapes.push({
          type: 'line', x0: detX, x1: detX, y0: 0, y1: 1, yref: 'paper',
          line: { color: c.line, width: 1.5, dash: 'dashdot' },
        });
        traces.push({
          x: [detX], y: [0], type: 'scatter', mode: 'markers',
          marker: { color: c.line, size: 10, symbol: 'line-ns-open', line: { width: 1.5, color: c.line } },
          name: 'Det. ' + entry.label + ' (' + Number(entry.deterministicValue.toPrecision(4)) + ')',
          showlegend: true,
        });
      }

      // Iteration vertical line (per entry)
      if (iterNum !== null && iterNum <= entry.samples.length) {
        const iterVal = entry.samples[iterNum - 1];
        if (iterVal != null && isFinite(iterVal) && (!useLog || iterVal > 0)) {
          const iterX = xform(iterVal);
          shapes.push({
            type: 'line', x0: iterX, x1: iterX, y0: 0, y1: 1, yref: 'paper',
            line: { color: c.line, width: 1.5, dash: 'dot' },
          });
          traces.push({
            x: [iterX], y: [0], type: 'scatter', mode: 'markers',
            marker: { color: c.line, size: 10, symbol: 'line-ns-open', line: { width: 1.5, color: c.line } },
            name: 'Iter. ' + iterNum + ' – ' + entry.label + ' (' + Number(iterVal.toPrecision(4)) + ')',
            showlegend: true,
          });
        }
      }

      // Statistics lines (per entry)
      if (showStats) _addStatLines(finite(entry.samples), pdfXArr, pdfYArr, c.pdf);
    });
  }


  const layout = {
    barmode: mode === 'histogram' && data.type === 'lookup' ? 'overlay' : undefined,
    paper_bgcolor: panelBg,
    plot_bgcolor: bgColor,
    font: { color: textColor },
    xaxis: scatter
      ? { ...axisStyle, title: placeTitle, type: xIndex !== null && useLog ? 'log' : 'linear' }
      : { ...axisStyle, title: useLog ? 'log\u2081\u2080(Value)' : 'Value' },
    yaxis: scatter
      ? { ...axisStyle, title: xyTitle, type: useLog ? 'log' : 'linear' }
      : { ...axisStyle, title: 'Probability Density', rangemode: 'tozero' },
    ...heatAxes,
    margin: { t: annotations.length ? 30 : 20, r: 30, b: 60, l: 60 },
    showlegend: !heatmap,
    legend: { font: { color: textColor } },
    shapes: shapes,
    annotations,
  };

  const config = getPlotlyConfig('pdf_histogram');

  currentPdfHistogram = true;
  currentChartData = { traces, layout, path: null };
  container.classList.add('visible');
  clearBackgroundOverlayTooltip();

  showChartLoading(container);
  Plotly.newPlot('plotlyChart', traces, layout, config).then(() => {
    hideChartLoading(container);
    _presetPanelSync();   // a histogram's axes are not the presets window's
  });
}

/**
 * Draw the data preview as a histogram, a scatter or a heatmap; the switch
 * says which when it is drawn. The choice holds for the next vector, or the
 * next matrix, drawn, until changed: each kind keeps its own.
 *
 * @param {'histogram'|'scatter'} mode
 */
function setHistogramMode(mode) {
  if (['heatmap', 'histogram', 'scatter'].includes(mode)) histogramMode[previewKind(currentPdfHistogramData)] = mode;
  redrawHistogram();
}

/**
 * Re-render the PDF histogram from stored data.
 * Called when any histogram checkbox changes.
 */
function redrawHistogram() {
  if (currentPdfHistogramData) {
    createPdfHistogram(currentPdfHistogramData);
  }
}

/**
 * Compute analytical PDF curve points for a given distribution spec.
 * Accounts for truncation (trmin/trmax/pmin/pmax) and shift.
 * @param {Object} spec - PDF specification object
 * @param {number} [nPoints=200] - Number of points to evaluate
 * @returns {{x:number[], y:number[]}|null} Points for the line overlay
 */
function computePdfOverlay(spec, nPoints = 200) { return window.PDFSampler.computePdfOverlay(spec, nPoints); }

