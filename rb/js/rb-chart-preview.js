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
/** The most rows or columns of a heatmap painted as a picture with a dot for each cell: see createPdfHistogram. */
const PREVIEW_MAX_DOTS = 16384;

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
  const overtaken = chartBegins();
  const isDark = isDarkTheme();
  const { textColor, gridColor, bgColor, panelBg } = chartThemeColors(isDark);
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
  const modes = kind === 'matrix' ? ['heatmap', 'histogram', 'scatter', 'line'] : ['histogram', 'scatter', 'line'];
  const matrices = kind === 'matrix' ? (data.type === 'single' ? [data.matrix] : data.entries.map(e => e.matrix)) : [];
  const tooMany = matrices.reduce((n, [rows, cols]) => n + Math.min(rows, cols), 0) > PREVIEW_MAX_SERIES
    ? `More than ${PREVIEW_MAX_SERIES} columns or rows to draw` : '';
  const unusable = {
    scatter: tooMany,
    line: tooMany,
    heatmap: data.type === 'lookup' && data.entries.length > PREVIEW_MAX_PANELS
      ? `More than ${PREVIEW_MAX_PANELS} files to draw side by side` : '',
  };
  let mode = histogramMode[kind];
  if (!modes.includes(mode) || unusable[mode]) mode = 'histogram';
  // (a line is a scatter whose points are joined, in their order)
  const lines = mode === 'line';
  const scatter = mode === 'scatter' || lines;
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

  // Against their place, or another dataset as long as they are (rb-chart-against.js)
  const against = previewAgainst(currentPdfHistogramData, { shown: data, offered: scatter, lines, placeName });

  // A log axis: of a histogram, or a heatmap's colours, where every value is
  // above zero. A scatter's and a line's where none is below it: zeros are left
  // out, as by the axes of a time chart -- a series over time often begins with one.
  const positive = (samples) => {
    const values = finite(samples);
    return values.length > 0 && values.every(v => v > 0);
  };
  const noneBelowZero = (samples) => {
    const values = finite(samples);
    return values.every(v => v >= 0) && values.some(v => v > 0);
  };
  const drawn = data.type === 'single' ? [data]
    : data.entries.filter((e, i) => !against || (i !== against.index && against.of(e)));
  const logOffered = drawn.length > 0 && drawn.every(d => (scatter ? noneBelowZero : positive)(d.samples));
  const logXOffered = !!against && drawn.length > 0 && drawn.every(d => noneBelowZero(against.of(d)));

  // Always show the Data preview header when a histogram is rendered.
  // Show/hide only the Log10 checkboxes based on positivity.
  const ticked = (id) => !!(document.getElementById(id) && document.getElementById(id).checked);
  if (histControls) {
    histControls.style.display = ''; // show Data preview area for any histogram
    setChartControlVisible('histLogLabel', logOffered);
    setChartControlVisible('histLogXLabel', logXOffered);
    const logText = document.getElementById('histLogText');
    if (logText) logText.textContent = against ? 'Log\u2081\u2080 y' : 'Log\u2081\u2080 scale';
    // (a scale taken off a chart that cannot have it is not on again in the next)
    if (!logOffered && ticked('histLogScale')) document.getElementById('histLogScale').checked = false;
  }

  const useLog = logOffered && ticked('histLogScale');
  const useLogX = logXOffered && ticked('histLogX');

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
  const showDet = ticked('histDet');
  const showStats = ticked('histStats');
  const showPdf = ticked('histPdf');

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
    showgrid: scatter, gridcolor: gridColor,
    zeroline: false,
    color: textColor,
    showline: true, linecolor: textColor, linewidth: 1,
    ticks: 'outside', ticklen: 5, tickwidth: 1, tickcolor: textColor,
  };
  // What is drawn: the one item, or one from each file, with a matrix's rows
  // and columns.
  const panels = data.type === 'single'
    ? [{ label: valuesName + at(data), samples: data.samples, dims: data.matrix || null, deterministicValue: data.deterministicValue,
         from: data.from, color: barLine, mark: null }]
    : data.entries.map((e, i) => ({ label: e.label + at(e), samples: e.samples, dims: e.matrix || null, from: e.from,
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
        hovertemplate: `Row %{y}, column %{x}: %{z}${useLog ? ' (log\u2081\u2080)' : ''}<extra>${chartText(p.label)}</extra>`,
        // Plotly paints a picture with a dot for each cell and stretches it, but a
        // browser makes none of 70,000 dots a side, and the chart was blank. Where
        // cells have a gap between them, be it none that is seen, it paints each
        // where it stands instead.
        ...(Math.max(rows, cols) > PREVIEW_MAX_DOTS ? { xgap: 1e-6, ygap: 1e-6 } : {}),
      });
      heatAxes['xaxis' + n] = { ...axisStyle, title: 'Column', domain: [left, left + width], anchor: 'y' + n };
      heatAxes['yaxis' + n] = { ...axisStyle, title: k ? '' : 'Row', autorange: 'reversed', anchor: 'x' + n, ...(k ? {} : { automargin: 'left' }) };
      if (panels.length > 1) {
        annotations.push({ text: chartText(p.label), xref: 'paper', yref: 'paper', x: left + width / 2, y: 1,
                           xanchor: 'center', yanchor: 'bottom', showarrow: false, font: { color: textColor } });
      }
    });

  } else if (scatter) {
    // A vector's values in a series of their own; a matrix's in a series for
    // each column -- or each row, when it is wider than it is tall, or what it
    // is drawn against is as long as its rows. Each against its place or
    // against that, with a level for each statistic of its values (of all of a
    // matrix's) and for the deterministic value, and a ring round the one
    // asked for.
    const series = [];
    const matrixLevels = [];
    panels.forEach((p, i) => {
      const x = against && i !== against.index ? against.of(p) : null;
      if (against && !x) return;   // the one the others are against, and those of another length
      if (!p.dims) {
        series.push({ ...p, x });
        return;
      }
      const [rows, cols] = p.dims;
      const down = x && rows !== cols ? x.length === rows : rows >= cols;
      const count = down ? cols : rows;
      const length = down ? rows : cols;
      if (count > PREVIEW_MAX_SERIES) return;
      placeTitle = down ? 'Row' : 'Column';
      for (let k = 0; k < count; k++) {
        const values = new Array(length);
        for (let j = 0; j < length; j++) values[j] = p.samples[down ? j * cols + k : k * cols + j];
        series.push({ label: `${down ? 'Column' : 'Row'} ${k + 1}${panels.length > 1 ? ' \u2013 ' + p.label : ''}`,
                      samples: values, x, from: p.from, color: undefined, mark: null, deterministicValue: null, inMatrix: true });
      }
      if (showStats) matrixLevels.push({ panel: p, length, x });
    });
    // Ten thousand points and more are drawn with WebGL, which SVG cannot keep up with.
    const type = series.reduce((n, s) => n + s.samples.length, 0) > 10000 ? 'scattergl' : 'scatter';
    const place = placeTitle;
    const several = series.length > 1;
    // From the first place to the last, or the least to the greatest of what it is against
    const spanOf = (x) => {
      if (!x) return undefined;
      const span = [Infinity, -Infinity];
      for (const v of x) {
        if (!Number.isFinite(v) || (useLogX && v <= 0)) continue;
        if (v < span[0]) span[0] = v;
        if (v > span[1]) span[1] = v;
      }
      return span[0] <= span[1] ? span : [0, 1];
    };
    const short = (v) => Number(v.toPrecision(4));
    const statistics = (samples) => _statistics(finite(samples)).filter(st => st.val != null && isFinite(st.val) && !(useLog && st.val <= 0));
    for (const s of series) {
      const n = s.samples.length;
      const places = Array.from({ length: n }, (_, k) => k + 1);
      traces.push({
        x: s.x || places, y: Array.from(s.samples, Number), type, name: s.label,
        mode: !lines ? 'markers' : n > 100 ? 'lines' : 'lines+markers',
        marker: { color: s.color, size: lines ? 4 : n > 2000 ? 3 : 6 },
        ...(lines ? { line: { color: s.color, width: 1.5 } } : {}),
        ...(s.x ? { customdata: places, hovertemplate:
          `${place} %{customdata}<br>${against.label}: %{x}<br>${chartText(s.label)}: %{y}<extra></extra>` } : {}),
      });
      if (s.inMatrix) continue;
      const of = against && several ? ' \u2013 ' + s.label : '';
      if (showStats) {
        const statsColor = s.mark || (isDark ? '#80cbc4' : '#00897b');
        for (const st of statistics(s.samples)) {
          _level(n, st.val, `${st.label}${of} (${short(st.val)})`, { color: statsColor, width: 1.5, dash: st.dash }, type, spanOf(s.x));
        }
      }
      const det = s.deterministicValue;
      if (showDet && det !== null && det !== undefined && isFinite(det) && (!useLog || det > 0)) {
        _level(n, det, `Deterministic${of} (${short(det)})`, { color: s.mark ? s.color : detColor, width: 2, dash: 'dashdot' }, type, spanOf(s.x));
      }
      if (iterNum !== null && iterNum <= n) {
        const u = s.x ? s.x[iterNum - 1] : iterNum;
        const v = Number(s.samples[iterNum - 1]);
        if (isFinite(u) && isFinite(v) && (!useLog || v > 0) && (!useLogX || u > 0)) {
          traces.push({
            x: [u], y: [v], type, mode: 'markers',
            marker: { color: s.mark || iterColor, size: 14, symbol: 'circle-open', line: { width: 2 } },
            name: `${placeName} ${iterNum}${several ? ' \u2013 ' + s.label : ''} (${s.x ? short(u) + ', ' : ''}${short(v)})`,
            showlegend: true,
          });
        }
      }
    }
    for (const { panel, length, x } of matrixLevels) {
      const statsColor = panel.mark || (isDark ? '#80cbc4' : '#00897b');
      const of = panels.length > 1 ? ' \u2013 ' + panel.label : '';
      for (const st of statistics(panel.samples)) {
        _level(length, st.val, `${st.label}${of} (${short(st.val)})`, { color: statsColor, width: 1.5, dash: st.dash }, type, spanOf(x));
      }
    }
    if (against) placeTitle = against.label;
    // Named by the one drawn; of several, by their unit where they share one
    const names = [...new Set(series.map(s => withUnit('Value', s.from)))];
    xyTitle = against && !several && !series.some(s => s.inMatrix) && series.length ? withUnit(series[0].label, series[0].from)
      : names.length === 1 ? names[0] : 'Value';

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
      ? { ...axisStyle, title: placeTitle, type: useLogX ? 'log' : 'linear' }
      : { ...axisStyle, title: useLog ? 'log\u2081\u2080(Value)' : 'Value' },
    yaxis: scatter
      ? { ...axisStyle, title: xyTitle, type: useLog ? 'log' : 'linear', automargin: 'left' }
      : { ...axisStyle, title: 'Probability Density', rangemode: 'tozero', automargin: 'left' },
    ...heatAxes,
    template: CHART_TITLE_STANDOFF,
    margin: { t: annotations.length ? 30 : 20, r: 30, b: 60, l: 64 },
    showlegend: !heatmap,
    legend: { font: { color: textColor } },
    shapes: shapes,
    annotations,
  };

  const config = getPlotlyConfig('pdf_histogram');

  currentPdfHistogram = true;
  currentChartData = { traces, layout, path: null };
  refreshLinesTable();   // (of a time chart's lines: none now)
  container.classList.add('visible');
  clearBackgroundOverlayTooltip();
  placeLegend(layout);

  showChartLoading(container);
  Plotly.newPlot('plotlyChart', traces, layout, config).then(() => {
    if (overtaken()) return;
    legendFollows(document.getElementById('plotlyChart'));
    hideChartLoading(container);
    _presetPanelSync();   // a histogram's axes are not the presets window's
  });
}

/**
 * Draw the data preview as a histogram, a scatter, a line or a heatmap; the
 * switch says which when it is drawn. The choice holds for the next vector, or
 * the next matrix, drawn, until changed: each kind keeps its own.
 *
 * @param {'heatmap'|'histogram'|'scatter'|'line'} mode
 */
function setHistogramMode(mode) {
  if (['heatmap', 'histogram', 'scatter', 'line'].includes(mode)) histogramMode[previewKind(currentPdfHistogramData)] = mode;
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

