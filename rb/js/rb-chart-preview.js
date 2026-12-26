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
/** A histogram's tail is long where all of its values but the last hundredth at either end take less than this part of the axis (histogramRange). */
const HISTOGRAM_BULK_LEAST = 1 / 3;
/** The most bars such a histogram has, those out of view counted; and the fewest in view, that a shape is seen. */
const HISTOGRAM_BARS_MAX = 5000;
const HISTOGRAM_BARS_LEAST = 40;

/**
 * What the data preview draws: vectors -- samples among them -- or matrices,
 * or vectors along a scale, which are drawn as a line against it until
 * something else is chosen. Each keeps a way of its own to be drawn
 * (histogramMode).
 *
 * @param {Object|null} data - What is looked at (previewAt)
 * @returns {'vector'|'matrix'|'scaled'}
 */
function previewKind(data) {
  if (!data) return 'vector';
  const items = data.type === 'lookup' ? data.entries : [data];
  if (items.length && items.every(item => item.matrix)) return 'matrix';
  return items.length && items.every(item => item.along && item.along[0].path) ? 'scaled' : 'vector';
}

/** Of a matrix's rows and columns one in how many is drawn, so that no more cells are than RB_MATRIX_MAX. */
function previewThins(rows, cols) {
  const thin = [1, 1];
  while (Math.ceil(rows / thin[0]) * Math.ceil(cols / thin[1]) > RB_MATRIX_MAX) thin[rows / thin[0] >= cols / thin[1] ? 0 : 1]++;
  return thin;
}

/**
 * Whether the bars Plotly chooses are right for values: they go by the
 * standard deviation, whose squares a number does not hold where the values
 * lie closer than 1e-162 or are farther apart than 1e154. It makes a million
 * bars then, and of values that are nearly all the same it makes very many.
 */
function plotlyBarsFit(values) {
  const [least, most] = extentOf([values]);
  if (!(most > least)) return true;
  let mean = 0;
  for (const v of values) mean += v / values.length;
  let squares = 0;
  for (const v of values) squares += (v - mean) ** 2;
  const right = 2 * Math.sqrt(squares / values.length) / values.length ** 0.4;
  return right < Infinity && (most - least) / right <= HISTOGRAM_BARS_MAX;
}

/**
 * What of its axis a histogram of values with a long tail shows at first. Of
 * a log-normal sample, say, the greatest value can be a thousand times the
 * median: on an axis to that value all the others stand in one bar.
 *
 * @param {number[][]} lists - The values of each histogram on the axis, all of them finite
 * @returns {{range: number[], bars: ({start: number, end: number, size: number}|null)[], part: boolean}|null}
 *   From where to where, and the bars of each, as wide as is right for the bulk of its values (Freedman
 *   and Diaconis's rule); `part` where they do not go on to the farthest values, so far out that there
 *   would be too many of them; null where the values fill the axis, and the bars are Plotly's
 */
function histogramRange(lists) {
  const sorted = lists.map(values => Float64Array.from(values).sort());
  const at = (values, part) => values[Math.round(part * (values.length - 1))];
  const span = (from, to) => {
    const some = sorted.filter(values => values.length);
    return [Math.min(...some.map(values => at(values, from))), Math.max(...some.map(values => at(values, to)))];
  };
  const all = span(0, 1);
  const apart = all[1] - all[0];
  let bulk = span(0.01, 0.99);
  if (bulk[1] === bulk[0] || bulk[1] - bulk[0] >= apart * HISTOGRAM_BULK_LEAST) {
    if (lists.every(plotlyBarsFit)) return null;
    bulk = all;
  }
  const wide = bulk[1] - bulk[0];
  // (nor are there bars for what lies closer, or farther apart, than numbers with all their digits do)
  if (!(wide > 1e-300 && apart < Infinity)) return null;
  const part = apart / HISTOGRAM_BARS_MAX > wide / HISTOGRAM_BARS_LEAST;
  const bars = sorted.map((values) => {
    if (!values.length) return null;
    const right = 2 * (at(values, 0.75) - at(values, 0.25)) / Math.cbrt(values.length) || wide / 30;
    const least = Math.max(wide / 200, part ? 0 : apart / HISTOGRAM_BARS_MAX);
    // 1, 2 or 5 of some power of ten, the first bar from a multiple of it; of whole numbers each bar stands over them
    const ten = 10 ** Math.floor(Math.log10(Math.max(right, least)));
    const from = (n) => Math.abs(Math.log(n * ten / right));
    const round = ten * [1, 2, 5, 10].filter(n => n * ten >= least * 0.999).reduce((best, n) => (from(n) < from(best) ? n : best));
    const whole = values.every(Number.isInteger);
    const size = whole ? Math.max(1, Math.round(round)) : round;
    const [first, last] = part ? [Math.max(values[0], bulk[0] - wide / 10), Math.min(values[values.length - 1], bulk[1] + wide / 10)] : [values[0], values[values.length - 1]];
    return { start: Math.floor(first / size) * size - (whole ? 0.5 : 0), end: last + size, size };
  });
  return { range: bulk, bars, part };
}

/** The least and the greatest of several lists of numbers. */
function extentOf(lists) {
  const extent = [Infinity, -Infinity];
  for (const values of lists) for (const v of values) { if (v < extent[0]) extent[0] = v; if (v > extent[1]) extent[1] = v; }
  return extent;
}

/**
 * Where a colour bar of logarithms has its ticks, and what they say: the
 * powers of ten, one in every few where they are many; where there is no
 * room for two of them, 2 and 5 times each besides; and else its two ends.
 *
 * @param {number} lo - The logarithm of the least value
 * @param {number} hi - That of the greatest
 * @returns {{tickvals: number[], ticktext: string[]}|{}}
 */
function decadeTicks(lo, hi) {
  if (!(lo <= hi)) return {};
  const [first, last] = [Math.ceil(lo - 1e-9), Math.floor(hi + 1e-9)];
  const step = Math.max(1, Math.ceil((last - first) / 8));
  let ticks = [];
  if (last > first) for (let power = Math.ceil(first / step) * step; power <= last; power += step) ticks.push([power, 1]);
  else for (let power = Math.floor(lo); power <= last; power++) for (const n of [1, 2, 5]) ticks.push([power, n]);
  ticks = ticks.map(([power, n]) => ({
    at: power + Math.log10(n),
    text: n === 1 && Math.abs(power) > 1 ? `10<sup>${String(power).replace('-', '\u2212')}</sup>` : valuesShort(Number(`${n}e${power}`)),
  })).filter(({ at }) => at >= lo - 1e-9 && at <= hi + 1e-9);
  if (ticks.length < 2) ticks = [...new Set([lo, hi])].map(at => ({ at, text: valuesShort(10 ** at) }));
  return { tickvals: ticks.map(({ at }) => at), ticktext: ticks.map(({ text }) => text) };
}

/**
 * The data preview's data as what is looked at of them: of an array the
 * matrix, or the line, that its view says (viewOf), and of what has more
 * values than a chart shows each of, one in every so many.
 *
 * @param {Object} data - pdfHistogramData object
 * @returns {Object} The same, each array's item with its `samples` -- null while they are read -- and
 *   matrix  its rows and columns; null for a line
 *   along   what its rows, and its columns, are along (Axis)
 *   place   where it is in its other dimensions, in words
 *   count   how many values it has of which `samples` are some; `thin`, one in how many of rows and columns
 *   places  the place of each of the samples of a line that is thinned, from 1; null where they are all there
 *   at(i)   the value at the place i of a line, from 0
 */
function previewAt(data) {
  const key = String(data.key || data.path);
  const again = () => { if (currentPdfHistogramData === data) redrawHistogram(); };
  const one = (item) => {
    if (!item.axes) return item;   // (the values of a distribution are drawn as they are)
    const { axes, from } = item;
    const view = viewOf(key, axes, previewNode(from));
    const { rows, cols, from: first, down } = viewSteps(axes, view);
    const line = view.cols < 0;
    const thin = line ? [Math.ceil(rows / RB_VECTOR_MAX), 1] : previewThins(rows, cols);
    const read = viewValues(item, view, thin, again);
    return {
      ...item, samples: read && read.samples, matrix: line ? null : [Math.ceil(rows / thin[0]), Math.ceil(cols / thin[1])], thin,
      along: line ? [axes[view.rows]] : [axes[view.rows], axes[view.cols]],
      place: viewPlaceText(from.fileKey, axes, view), named: axes.some(axis => axis.name),
      count: rows * cols,
      places: thin[0] > 1 && line && read ? Array.from(read.samples, (_, i) => i * thin[0] + 1) : null,
      at: (i) => (item.values ? Number(item.values[first + i * down]) : i % thin[0] === 0 && read ? read.samples[i / thin[0]] : NaN),
    };
  };
  return data.type === 'lookup' ? { ...data, entries: data.entries.map(one) } : one(data);
}

/** The dataset an item of the data preview has its values from; null where it is not there. */
function previewNode(from) {
  return (from && FileService.get(loadedFiles[from.fileKey], from.path)) || null;
}

/** What gives an item's values the digits its file has them with (plainDigits); null where they have them as they are. */
function digitsOf({ from, values, samples }) {
  const node = previewNode(from);
  return node ? plainDigits(node, values || samples) : null;
}

/** How many points a line of more than RB_VECTOR_MAX is drawn with: the least and the greatest of each of half as many parts. */
const PREVIEW_LINE_POINTS = 200000;

/**
 * A line of a great many values by the least and the greatest of each part of
 * it, which on a screen looks as all of them would: a peak of a single value
 * is there.
 *
 * @param {Object} item - Of previewAt
 * @returns {{samples: number[], places: number[]}} The values and their places, from 1
 */
function previewOutline({ at, count, samples, places, values }) {
  if (!values) return { samples, places };   // (of what is read a part at a time, those that are here)
  const part = Math.ceil(count / (PREVIEW_LINE_POINTS / 2));
  const out = { samples: [], places: [] };
  for (let from = 0; from < count; from += part) {
    let low = -1, high = -1, least = Infinity, most = -Infinity;
    for (let i = from; i < Math.min(from + part, count); i++) {
      const v = at(i);
      if (v < least) { least = v; low = i; }
      if (v > most) { most = v; high = i; }
    }
    // (a part without a number is a gap)
    const [a, b] = low < 0 ? [from, -1] : [Math.min(low, high), Math.max(low, high)];
    for (const i of a === b || b < 0 ? [a] : [a, b]) { out.samples.push(at(i)); out.places.push(i + 1); }
  }
  return out;
}

/**
 * Render a PDF histogram in the main chart area (#plotlyChart).
 * Handles both single-distribution and lookup-table (multi-index) cases.
 * @param {Object} data - pdfHistogramData object
 */
function createPdfHistogram(data) {
  chartBegins();
  const isDark = isDarkTheme();
  const { textColor, gridColor, bgColor, panelBg } = chartThemeColors(isDark);
  const container = document.getElementById('plotlyChartContainer');
  if (!container) return;

  // Store data globally for re-rendering on theme / log toggle
  const whole = data;
  currentPdfHistogramData = whole;

  // Of an array of three dimensions or more, a matrix or a line at a time: the
  // fields say which (showViewFields), and so of a matrix whose dimensions
  // have names, which can be turned, or looked at a line at a time.
  try {
    data = previewAt(whole);
  } catch (e) {
    // (a part of it that cannot be read)
    sayChartFailed('previewAt', e, () => {
      for (const { from } of whole.type === 'lookup' ? whole.entries : [whole]) if (from) partsAnew(loadedFiles[from.fileKey]);
      createPdfHistogram(whole);
      drawViews();   // (the table under the chart shows the same part)
    });
    return;
  }
  _previewShown = data;
  nameChart();
  showTimeChartControls(true);
  showPreviewView(data);
  const looked = data.type === 'lookup' ? data.entries : [data];
  if (looked.some(item => item.samples === null)) {
    // (being read: drawn when it has come)
    currentPdfHistogram = true;
    container.classList.add('visible');
    showChartLoading(container);
    return;
  }
  /** Where a matrix or a line is in its array, after its name: (:, :, 5), or time 2000-03-01 */
  const at = (d) => (d.place ? (d.named ? ', ' : ' ') + d.place : '');

  // How it is drawn (histogramMode): a vector -- a sample among them -- as a
  // histogram of its values or each against its place; a matrix as a
  // heatmap besides, or with each column, or each row when it is wider than
  // it is tall, against its place. A mode that would make no chart of these
  // values -- a scatter of more series than a legend holds, heatmaps of more
  // files than fit side by side -- is offered disabled, and says why.
  const kind = previewKind(data);
  const placed = kind !== 'matrix';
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
  const against = previewAgainst(whole, { shown: data, offered: scatter, lines, placeName });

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
  const logXOffered = !!against && !against.date && !against.names && drawn.length > 0 && drawn.every(d => noneBelowZero(against.of(d)));

  const ticked = (id) => !!(document.getElementById(id) && document.getElementById(id).checked);
  setChartControlVisible('histLogLabel', logOffered);
  setChartControlVisible('histLogXLabel', logXOffered);
  document.getElementById('histLogText').textContent = against ? 'Log y' : 'Log scale';
  // (a scale taken off a chart that cannot have it is not on again in the next)
  if (!logOffered && ticked('histLogScale')) document.getElementById('histLogScale').checked = false;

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
  /** How many values a vector has, and the one at a place, from 0, whether it is among those drawn or not */
  const countOf = (d) => d.count ?? d.samples.length;
  const valueAt = (d, i) => (d.at ? d.at(i) : Number(d.samples[i]));
  looked.forEach(d => { maxIterCount = Math.max(maxIterCount, countOf(d)); });
  const iterLabel = document.getElementById('histIterLabel');
  if (iterLabel) iterLabel.style.display = maxIterCount > 0 && placed ? '' : 'none';
  const iterText = document.getElementById('histIterText');
  if (iterText) iterText.textContent = placeName;
  if (iterInput) iterInput.max = maxIterCount;
  const iterNum = (placed && isFinite(iterNumRaw) && iterNumRaw >= 1 && iterNumRaw <= maxIterCount) ? iterNumRaw : null;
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
    showgrid: !heatmap, gridcolor: gridColor,
    zeroline: false,
    color: textColor,
    showline: true, linecolor: gridColor, linewidth: 1, mirror: true,
    ticks: 'outside', ticklen: 5, tickwidth: 1, tickcolor: gridColor,
  };
  // What is drawn: the one item, or one from each file, with a matrix's rows
  // and columns.
  const panels = data.type === 'single'
    ? [{ ...data, label: valuesName + at(data), color: barLine, mark: null }]
    : data.entries.map((e, i) => ({ ...e, label: e.label + at(e),
                                    color: palette[i % palette.length].line, mark: palette[i % palette.length].pdf }));
  let placeTitle = placeName;
  // What the values are of and in: of one dataset by its name, of several by the unit they share
  const own = data.type === 'single' && data.from ? titleFrom(data.from, (data.path || '').split('/').pop()) : '';
  const shared = [...new Set(looked.map(item => valueWithUnit(item.from)))];
  const valueTitle = own || (shared.length === 1 ? shared[0] : 'Value');
  let xyTitle = valueTitle;
  /** What a panel's rows (0) or its columns (1) are along, as places in order that cells can stand by; null where there is none */
  const placesAlong = (p, i) => {
    const places = p.from && p.along && p.along[i] && p.along[i].path ? placesOf(p.from.fileKey, p.along[i].path) : null;
    return places && (places.inOrder || places.names) ? places : null;
  };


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

  // What of its axis a histogram shows at first: all of its values, not the
  // far ends of the density's curve; of values with a long tail the most of
  // them, in bars that are right for those; and what is marked in it.
  const lists = mode === 'histogram' ? looked.map(item => finite(item.samples)) : [];
  const tail = lists.length && !useLog ? histogramRange(lists) : null;
  let view = tail ? tail.range : hasPdf && showPdf ? extentOf(lists) : null;
  let beyond = 0;
  if (lists.length && view && view[0] < view[1]) {
    const marked = looked.flatMap(item => [showDet ? item.deterministicValue : null, iterNum !== null && iterNum <= countOf(item) ? valueAt(item, iterNum - 1) : null])
      .filter(v => typeof v === 'number' && Number.isFinite(v) && (!useLog || v > 0));
    view = extentOf([view, marked]).map(xform);
    const room = (view[1] - view[0]) * 0.03;
    view = [view[0] - room, view[1] + room];
    if (tail) for (const values of lists) for (const v of values) if (v < view[0] || v > view[1]) beyond++;
  } else {
    view = null;
  }

  /** A histogram of an item's values: on a log axis of their logarithms, with the file's own beside them for whoever is given the numbers. */
  function _histogram(item, how) {
    const samples = finite(item.samples);
    const bars = tail && tail.bars[looked.indexOf(item)];
    return { ...ChartService.histogramTrace({ ...how, samples: samples.map(xform) }), ...(bars ? { autobinx: false, xbins: bars } : {}),
             // (Plotly makes a density of the values that the bars have: of all of them, those without a bar too, it is a sum of parts)
             ...(bars && tail.part ? { y: samples.map(() => 1 / samples.length), histfunc: 'sum', histnorm: 'density', _bars: bars } : {}),
             ...(useLog ? { _fileX: samples } : {}), _digitsX: digitsOf(item) };
  }

  /** The curve of a distribution, likewise. */
  function _pdfCurve(overlay, how) {
    if (!useLog) return ChartService.pdfOverlayTrace({ ...how, x: overlay.x, y: overlay.y });
    const over = overlay.x.map((x, k) => [x, overlay.y[k]]).filter(([x]) => x > 0);
    return {
      ...ChartService.pdfOverlayTrace({ ...how, x: over.map(([x]) => Math.log10(x)), y: over.map(([x, y]) => y * x * Math.LN10) }),
      _fileX: over.map(([x]) => x), _fileY: over.map(([, y]) => y),
    };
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
    const grids = panels.map(({ samples, matrix: [rows, cols] }) => {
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
    panels.forEach((p, k) => {
      const n = k ? String(k + 1) : '';
      const [rows, cols] = p.matrix;
      const left = k * (width + gap);
      // Each cell where its coordinates are, where the array is along some; else by its row and its column, from 1
      const [down, over] = [placesAlong(p, 0), placesAlong(p, 1)];
      const numbered = (count, thin) => Array.from({ length: count }, (_, i) => i * thin + 1);
      const standing = (places, count, thin) => (places && places.inOrder ? numbered(count, thin).map(i => places.values[i - 1]) : numbered(count, thin));
      const said = (places, i, what) => (places ? places.title : p.along && p.along[i].name ? chartText(p.along[i].name) : what);
      const value = `%{${useLog ? 'customdata:.6~g' : 'z'}}<extra>${chartText(p.label)}</extra>`;
      traces.push({
        type: 'heatmap', z: grids[k], name: p.label, xaxis: 'x' + n, yaxis: 'y' + n,
        // (the colours are of the logarithms, what is said of a cell is its value)
        ...(useLog ? { customdata: grids[k].map((_, i) => Array.from(p.samples.slice(i * cols, (i + 1) * cols))) } : {}),
        _matrix: { values: p.samples, rows, cols, thin: p.thin || [1, 1], along: [down, over], names: p.along ? p.along.map(axis => axis.name) : [], digits: digitsOf(p) },
        x: standing(over, cols, p.thin ? p.thin[1] : 1), y: standing(down, rows, p.thin ? p.thin[0] : 1),
        colorscale: 'Viridis', zmin: lo <= hi ? lo : undefined, zmax: lo <= hi ? hi : undefined,
        showscale: k === panels.length - 1,
        colorbar: { title: { text: valueTitle, side: 'right', font: { color: textColor } }, tickfont: { color: textColor }, outlinewidth: 0,
                    ...CHART_YAXIS_EXPONENT, ...(useLog ? decadeTicks(lo, hi) : {}) },
        hovertemplate: down || over || (p.along && p.along.some(axis => axis.name))
          ? `${said(down, 0, 'Row')}: %{y}<br>${said(over, 1, 'Column')}: %{x}<br>${valueTitle}: ${value}`
          : `Row %{y}, column %{x}: ${value}`,
        // Plotly paints a picture with a dot for each cell and stretches it, but a
        // browser makes none of 70,000 dots a side, and the chart was blank. Where
        // cells have a gap between them, be it none that is seen, it paints each
        // where it stands instead.
        ...(Math.max(rows, cols) > PREVIEW_MAX_DOTS ? { xgap: 1e-6, ygap: 1e-6 } : {}),
      });
      heatAxes['xaxis' + n] = { ...axisStyle, ...placesAxis(over), title: said(over, 1, 'Column'), domain: [left, left + width], anchor: 'y' + n };
      // (rows go down, as a matrix is read; coordinates up, as latitudes do, but for those that say they go down)
      heatAxes['yaxis' + n] = { ...axisStyle, ...placesAxis(down), title: k ? '' : said(down, 0, 'Row'), anchor: 'x' + n,
        autorange: down && down.inOrder && !down.down ? true : 'reversed', ...(k ? {} : { automargin: 'left' }) };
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
      const digits = digitsOf(p);
      if (!p.matrix) {
        const { samples, places } = lines && p.places ? previewOutline(p) : p;
        series.push({ ...p, samples, places, digits, x: x && places ? places.map(n => x[n - 1]) : x });
        return;
      }
      const [rows, cols] = p.matrix;
      const [stepDown, stepOver] = p.thin || [1, 1];
      const along = against && against.along(p);
      const down = along ? along === 'rows' : x && rows !== cols ? x.length === rows : rows >= cols;
      const count = down ? cols : rows;
      const length = down ? rows : cols;
      if (count > PREVIEW_MAX_SERIES) return;
      const step = down ? stepDown : stepOver;
      const places = step > 1 ? Array.from({ length }, (_, j) => j * step + 1) : null;
      const other = p.along && p.along[down ? 1 : 0];
      const otherPlaces = placesAlong(p, down ? 1 : 0);
      placeTitle = down ? 'Row' : 'Column';
      for (let k = 0; k < count; k++) {
        const values = new Array(length);
        for (let j = 0; j < length; j++) values[j] = p.samples[down ? j * cols + k : k * cols + j];
        const nth = k * (down ? stepOver : stepDown);
        const called = other && other.name ? `${other.name} ${otherPlaces ? otherPlaces.text(nth) : nth + 1}` : `${down ? 'Column' : 'Row'} ${nth + 1}`;
        series.push({ label: `${called}${panels.length > 1 ? ' \u2013 ' + p.label : ''}`,
                      samples: values, places, x: x && places ? places.map(n => x[n - 1]) : x, from: p.from, digits, color: undefined, mark: null, deterministicValue: null, inMatrix: true });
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
      const places = s.places || Array.from({ length: n }, (_, k) => k + 1);
      traces.push({
        x: s.x || places, y: Array.from(s.samples, Number), type, name: s.label, _digits: s.digits,
        mode: !lines ? 'markers' : n > 100 ? 'lines' : 'lines+markers',
        marker: { color: s.color, size: lines ? 4 : n > 2000 ? 3 : 6 },
        ...(lines ? { line: { color: s.color, width: 1.5 } } : {}),
        // (dates as dates for whoever is given the numbers, not as the milliseconds that are drawn)
        ...(s.x && against.date ? { _fileX: s.x.map(dateWriter(s.x)), _fileY: Array.from(s.samples, Number) } : {}),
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
      if (iterNum !== null && iterNum <= countOf(s)) {
        const u = !s.x ? iterNum : against.of(s)[iterNum - 1];
        const v = valueAt(s, iterNum - 1);
        if (isFinite(u) && isFinite(v) && (!useLog || v > 0) && (!useLogX || u > 0)) {
          traces.push({
            x: [u], y: [v], type, mode: 'markers',
            marker: { color: s.mark || iterColor, size: 14, symbol: 'circle-open', line: { width: 2 } },
            name: `${placeName} ${iterNum}${several ? ' \u2013 ' + s.label : ''} (${s.x ? (against.text ? against.text(s, iterNum - 1) : short(u)) + ', ' : ''}${short(v)})`,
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
    const units = [...new Set(series.map(s => valueWithUnit(s.from)))];
    if (!own) xyTitle = !several && series.length && series[0].from ? titleFrom(series[0].from, series[0].from.path.split('/').pop()) : units.length === 1 ? units[0] : 'Value';

  } else if (data.type === 'single') {
    const label = data.spec ? PDFSampler.pdfLabel(data.spec) : 'raw';

    // Histogram trace (probability density)
    traces.push(_histogram(data, { name: valuesName + at(data), color: barColor, lineColor: barLine, opacity: 0.85 }));

    // Analytical PDF overlay line (always compute for stat line heights)
    const overlay = data.spec ? computePdfOverlay(data.spec) : null;
    let pdfXArr = null, pdfYArr = null;
    if (overlay) {
      const curve = _pdfCurve(overlay, { color: pdfLineColor, width: 2.5, name: `PDF (${label})` });
      pdfXArr = curve.x; pdfYArr = curve.y;
      if (showPdf) traces.push(curve);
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
      const iterVal = valueAt(data, iterNum - 1);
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

      traces.push(_histogram(entry, { name: label, color: c.bar, lineColor: c.line, opacity: 0.7 }));

      const overlay = entry.spec ? computePdfOverlay(entry.spec) : null;
      let pdfXArr = null, pdfYArr = null;
      if (overlay) {
        const curve = _pdfCurve(overlay, { color: c.pdf, width: 2, name: 'PDF ' + entry.label, showlegend: false });
        pdfXArr = curve.x; pdfYArr = curve.y;
        if (showPdf) traces.push(curve);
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
      if (iterNum !== null && iterNum <= countOf(entry)) {
        const iterVal = valueAt(entry, iterNum - 1);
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
      ? { ...axisStyle, type: useLogX ? 'log' : 'linear', ...(against ? placesAxis(against) : {}), title: placeTitle }
      : { ...axisStyle, title: useLog ? `log\u2081\u2080(${valueTitle})` : valueTitle, ...(view ? { range: view, autorange: false } : {}) },
    yaxis: scatter
      ? { ...axisStyle, title: xyTitle, type: useLog ? 'log' : 'linear', automargin: 'left' }
      : { ...axisStyle, ...CHART_YAXIS_EXPONENT, title: 'Probability density', rangemode: 'tozero', automargin: 'left' },
    ...heatAxes,
    template: CHART_TITLE_STANDOFF,
    margin: { t: annotations.length ? 30 : 20, r: 30, b: 60, l: 64 },
    showlegend: !heatmap,
    legend: { font: { color: textColor } },
    shapes: shapes,
    annotations,
  };

  currentPdfHistogram = true;
  currentChartData = { traces, layout, path: null };
  refreshLinesTable();   // (of a time chart's lines: none now)
  container.classList.add('visible');
  clearBackgroundOverlayTooltip();
  placeLegend(layout);

  const outside = beyond ? `${valuesCount(beyond)} of ${valuesCount(lists.reduce((n, values) => n + values.length, 0))} values lie outside the axis: `
    + `double-click the chart to see them all${logOffered ? ', or choose Log scale' : ''}.` : '';
  const remark = (more) => [previewThinned(looked, lines), more].filter(Boolean).join(' ');
  sayOfChart(remark(outside));
  showChartLoading(container);
  plotChart(traces, layout, () => createPdfHistogram(whole)).then((plotDiv) => {
    if (!plotDiv) return;
    legendFollows(plotDiv);
    hideChartLoading(container);
    if (outside) onPlotEvent(plotDiv, 'plotly_relayout', 'histogramTail', () => {
      const { autorange, range } = plotDiv._fullLayout.xaxis;
      // (said of an axis that has all of them, it would not be so)
      sayOfChart(remark(autorange ? '' : outside));
      // Bars that do not go on to the farthest values: others that do, for an axis that does
      if (!tail || !tail.part) return;
      const barred = plotDiv.data.map((trace, i) => i).filter(i => plotDiv.data[i]._bars);
      const whole = autorange || range[0] < view[0] || range[1] > view[1];
      if (!barred.length || whole === !plotDiv.data[barred[0]].xbins) return;
      Plotly.restyle(plotDiv, whole ? { autobinx: true, xbins: null } : { autobinx: false, xbins: barred.map(i => plotDiv.data[i]._bars) }, barred);
    });
    _presetPanelSync();   // a histogram's axes are not the presets window's
  });
}

/** What is on the screen of the data preview: its data as they are looked at (previewAt). */
let _previewShown = null;

/** The fields of what is looked at of an array, where there is one with a choice (showViewFields). */
function showPreviewView(data) {
  const host = document.getElementById('histView');
  if (!host) return;
  const items = (data.type === 'lookup' ? data.entries : [data]).filter(item => item.axes);
  const viewed = items.find(({ axes }) => axes.length > 2) || items.find(({ axes }) => axes.length === 2 && axes.some(axis => axis.name));
  host.style.display = viewed ? '' : 'none';
  if (!viewed) return;
  const { axes, from } = viewed;
  showViewFields(host, { fileKey: from.fileKey, axes, view: viewOf(String(data.key || data.path), axes, previewNode(from)), slide: true });
  watchView(host, () => { if (currentPdfHistogram) redrawHistogram(); });
}

/** An axis of coordinates: of dates; or with the words that the places on it are called by, a few of them where they are many. */
function placesAxis(places) {
  if (!places) return {};
  if (places.date) return { type: 'date', hoverformat: places.hover };
  if (!places.names) return {};
  const step = Math.ceil(places.names.length / 40);
  const shown = places.names.map((_, i) => i).filter(i => i % step === 0);
  return { tickmode: 'array', tickvals: shown.map(i => i + 1), ticktext: shown.map(i => chartText(places.names[i])) };
}

/** What of the preview's values is not drawn, there being more of them than a chart shows each of; '' where all are. */
function previewThinned(items, lines) {
  const thinned = items.filter(item => item.thin && (item.thin[0] > 1 || item.thin[1] > 1));
  if (!thinned.length) return '';
  const { count, matrix, thin, values } = thinned[0];
  const many = `${items.length > 1 ? 'one of them has ' : ''}${valuesCount(count)} values`;
  if (matrix) {
    const each = (n, what) => (n > 1 ? [`one ${what} in ${n}`] : []);
    return `Drawn with ${[...each(thin[0], 'row'), ...each(thin[1], 'column')].join(' and ')}: ${many}, more than a screen has room for.`;
  }
  return lines && values ? `Drawn by the least and the greatest of each ${valuesCount(Math.ceil(count / (PREVIEW_LINE_POINTS / 2)))} values: ${many}.`
    : `Drawn from one value in ${valuesCount(thin[0])}: ${many}.`;
}

/**
 * Draw the data preview as a histogram, a scatter, a line or a heatmap; the
 * switch says which when it is drawn. The choice holds for the next vector, or
 * the next matrix, drawn, until changed: each kind keeps its own.
 *
 * @param {'heatmap'|'histogram'|'scatter'|'line'} mode
 */
function setHistogramMode(mode) {
  if (['heatmap', 'histogram', 'scatter', 'line'].includes(mode)) histogramMode[previewKind(_previewShown)] = mode;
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

