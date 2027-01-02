/* ==========================================================================
   THE STATISTICS OF A SERIES

   What a time chart draws of a dataset that holds more than one value per
   time point: the realisations of a probabilistic run (their mean, their
   percentiles, the standard error of the mean), or the statistics a file
   keeps as columns or as attributes.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * Check if a dataset has the 'probabilistic' attribute set to true
 * @param {Object} dataset - HDF5 dataset with attrs
 * @returns {boolean} True if probabilistic
 */
function checkIsProbabilistic(dataset) {
  const val = getAttrOrGroup(dataset, 'probabilistic');
  return val !== undefined && isTruthyAttribute(val);
}

/**
 * Parse the optional dataset attribute "columns" into a string array.
 * Supports array values and delimited strings.
 *
 * @param {*} columnsAttr
 * @returns {string[]}
 */
function parseColumnsAttribute(columnsAttr) {
  if (columnsAttr === undefined || columnsAttr === null) return [];
  if (Array.isArray(columnsAttr)) {
    return columnsAttr.map(v => String(v).trim()).filter(Boolean);
  }
  if (ArrayBuffer.isView(columnsAttr)) {
    return Array.from(columnsAttr).map(v => String(v).trim()).filter(Boolean);
  }
  const txt = String(columnsAttr).trim();
  if (!txt) return [];
  return txt
    .replace(/[\[\]\(\)]/g, '')
    .split(/[;,|]/)
    .map(s => s.trim())
    .filter(Boolean);
}

/**
 * One column of matrix-like data as a time series, and which of the layouts
 * it was found in: 'row' (flat[t * columnCount + c]), 'col'
 * (flat[c * timeLength + t]), or 'nestedRow' / 'nestedCol' for data that came
 * as arrays of arrays. The Python a chart gives (rb-chart-python.js) reads
 * the column the same way.
 *
 * @param {Array} rawData
 * @param {number} timeLength
 * @param {number} columnIndex
 * @param {number} columnCount
 * @returns {{series: Array<number|null>, layout: string}|null}
 */
function extractColumnSeriesAt(rawData, timeLength, columnIndex, columnCount) {
  if (!Array.isArray(rawData) || timeLength <= 0 || columnIndex < 0 || columnCount <= 0) return null;

  const toCleanSeries = (arr) => {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const out = arr.map(v => {
      const n = PDFSampler.toNumber(v);
      return isFinite(n) ? n : null;
    });
    const finiteCount = out.filter(v => v !== null).length;
    return finiteCount > 0 ? out : null;
  };

  if (Array.isArray(rawData[0])) {
    // Row-major nested data: [time][column]
    const rowMajor = rawData
      .slice(0, timeLength)
      .map(row => Array.isArray(row) ? row[columnIndex] : null);
    const rowMajorClean = toCleanSeries(rowMajor);
    if (rowMajorClean) return { series: rowMajorClean, layout: 'nestedRow' };

    // Column-major nested data: [column][time]
    if (rawData.length > columnIndex && Array.isArray(rawData[columnIndex])) {
      const colMajor = rawData[columnIndex].slice(0, timeLength);
      const colMajorClean = toCleanSeries(colMajor);
      if (colMajorClean) return { series: colMajorClean, layout: 'nestedCol' };
    }
    return null;
  }

  if (rawData.length < timeLength * columnCount) return null;

  // Flat row-major: [t0c0, t0c1, ..., t1c0, ...]
  const flatRowMajor = [];
  for (let t = 0; t < timeLength; t++) {
    flatRowMajor.push(rawData[t * columnCount + columnIndex]);
  }
  const rowMajorClean = toCleanSeries(flatRowMajor);
  if (rowMajorClean) return { series: rowMajorClean, layout: 'row' };

  // Flat column-major: [c0t0, c0t1, ..., c1t0, ...]
  const flatColMajor = [];
  for (let t = 0; t < timeLength; t++) {
    flatColMajor.push(rawData[columnIndex * timeLength + t]);
  }
  const colMajorClean = toCleanSeries(flatColMajor);
  return colMajorClean ? { series: colMajorClean, layout: 'col' } : null;
}

/**
 * Extract mean / 5% / 95% / sigma time series from dataset "columns" metadata.
 * Returns null when no usable "mean" column is found.
 *
 * @param {Object} dataset
 * @param {Array} rawData
 * @param {Array} timeData
 * `columns` says where each series was found, for the Python a chart gives
 * (rb-chart-python.js): the column count and, per statistic, its index and
 * layout (extractColumnSeriesAt), or null.
 *
 * @returns {{meanSeries: Array<number|null>, p5Series: Array<number|null>|null, p95Series: Array<number|null>|null, sigmaSeries: Array<number|null>|null, columns: Object}|null}
 */
function getColumnStatisticsSeries(dataset, rawData, timeData) {
  const columns = parseColumnsAttribute(getAttrOrGroup(dataset, 'columns'));
  if (!columns.length || !Array.isArray(timeData) || timeData.length === 0) return null;

  const normalized = columns.map(c => String(c).trim().toLowerCase().replace(/\s+/g, ''));
  const meanIndex = columns.length === 1 ? 0 : normalized.indexOf('mean');
  if (meanIndex < 0) return null;

  const p5Index = normalized.findIndex(c => c === '5%' || c === 'p5' || c === 'p05' || c === 'q05');
  const p95Index = normalized.findIndex(c => c === '95%' || c === 'p95' || c === 'q95');
  const sigmaIndex = normalized.findIndex(c => c === 'sigma' || c === 'stddev' || c === 'standarddeviation');

  const at = (index) => {
    const found = index >= 0 ? extractColumnSeriesAt(rawData, timeData.length, index, columns.length) : null;
    return found ? { series: found.series, where: { index, layout: found.layout } } : { series: null, where: null };
  };
  const mean = at(meanIndex);
  if (!mean.series) return null;
  const p5 = at(p5Index);
  const p95 = at(p95Index);
  const sigma = at(sigmaIndex);

  return {
    meanSeries: mean.series,
    p5Series: p5.series,
    p95Series: p95.series,
    sigmaSeries: sigma.series,
    columns: { count: columns.length, mean: mean.where, p5: p5.where, p95: p95.where, sigma: sigma.where }
  };
}

/**
 * Number of realizations in a flattened probabilistic dataset, which is also
 * the stride between consecutive time steps: flat[t * stride + r].
 *
 * HDF5 stores arrays row-major, so for shape [nTimeSteps, nRealizations] the
 * last dimension is the stride. That is the authoritative value.
 *
 * Dividing the flat length by the time-axis length — which this code used to do
 * in six places — agrees with the shape only when the data is unpadded and the
 * time axis has exactly nTimeSteps entries. Probabilistic files in this format
 * are padded (see getProbabilisticTimeMatrix: nIterPad >= nIter), so the
 * division silently reads the wrong column. Where the two disagree the shape
 * wins and a warning names the dataset, so such files are easy to find.
 *
 * @param {Object} dataset - h5wasm Dataset (may be null)
 * @param {number} flatLength - Length of the flattened value array
 * @param {number} timeLength - Number of time points being plotted
 * @param {string} [label] - Path used in the mismatch warning
 * @returns {number} Stride (>= 1)
 */
function getRealizationStride(dataset, flatLength, timeLength, label = '') {
  const shape = (dataset && Array.isArray(dataset.shape)) ? dataset.shape : null;
  const byLength = strideFromLength(flatLength, timeLength);

  if (shape && shape.length >= 2) {
    const stride = Number(shape[shape.length - 1]);
    if (Number.isFinite(stride) && stride > 0) {
      if (byLength !== null && byLength !== stride) {
        kvotWarn(`Realization stride from shape (${stride}) differs from the length-derived value`
          + ` (${byLength}) for ${label || 'dataset'}; using the shape. This dataset is padded.`);
      }
      return stride;
    }
  }
  if (shape && shape.length === 1) return 1;
  return byLength !== null ? byLength : 1;
}

/**
 * Legacy fallback: infer the stride by dividing the flat length by the number
 * of time points. Only correct for unpadded data; used when no shape is known.
 *
 * @param {number} flatLength
 * @param {number} timeLength
 * @returns {number|null} Stride, or null when the lengths do not divide
 */
function strideFromLength(flatLength, timeLength) {
  if (timeLength > 0 && flatLength > timeLength && flatLength % timeLength === 0) {
    return Math.floor(flatLength / timeLength);
  }
  return null;
}

/**
 * Resolve the stride to use inside a statistics helper: the caller's
 * shape-derived value when it has one, otherwise the length division.
 *
 * @param {number} flatLength
 * @param {number} timeLength
 * @param {number} [stride] - Shape-derived stride from getRealizationStride
 * @returns {number|null}
 */
function resolveStride(flatLength, timeLength, stride) {
  if (Number.isFinite(stride) && stride > 1 && flatLength >= timeLength * stride) return stride;
  return strideFromLength(flatLength, timeLength);
}

/**
 * A percentile of some numbers, by linear interpolation between the two
 * nearest in order; null when there are none. Sorts `values` in place.
 *
 * @param {number[]} values - Finite numbers
 * @param {number} percentile - 0 to 100
 * @returns {number|null}
 */
function percentileOfFinite(values, percentile) {
  if (values.length === 0) return null;
  values.sort((a, b) => a - b);
  const index = (percentile / 100) * (values.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;
  if (lower === upper) return values[lower];
  return values[lower] * (1 - weight) + values[upper] * weight;
}

/**
 * A percentile of the realisations at each time point.
 *
 * @param {Array} yArray - The values: flat, realisations fastest, or an array per time point
 * @param {Array} timeData - The time points
 * @param {number} percentile - 0 to 100
 * @param {number} [stride] - Realisations per time point (getRealizationStride)
 * @returns {Array<number|null>} A value per time point; null where none is finite
 */
function computeProbabilisticPercentile(yArray, timeData, percentile, stride) {
  if (Array.isArray(yArray[0])) {
    // Array of arrays: each timeSlice has multiple realizations
    return yArray.map(timeSlice => Array.isArray(timeSlice)
      ? percentileOfFinite(timeSlice.map(v => PDFSampler.toNumber(v)).filter(v => isFinite(v)), percentile)
      : PDFSampler.toNumber(timeSlice));
  }
  const flatStride = resolveStride(yArray.length, timeData.length, stride);
  if (flatStride) {
    /* Realizations are the fastest-varying index: flat[t * stride + r]. */
    const percentiles = [];
    for (let t = 0; t < timeData.length; t++) {
      const values = [];
      for (let r = 0; r < flatStride; r++) {
        const v = PDFSampler.toNumber(yArray[t * flatStride + r]);
        if (isFinite(v)) values.push(v);
      }
      percentiles.push(percentileOfFinite(values, percentile));
    }
    return percentiles;
  }
  return yArray.map(PDFSampler.toNumber);
}

/**
 * The mean of the realisations at each time point: of those that have a value
 * there, as the percentiles and the SEM band are. One without would leave the
 * line with a gap, and its greatest value too low (missingRealisations says
 * how many there are).
 *
 * @param {Array} yArray - The values: flat, realisations fastest, or an array per time point
 * @param {Array} timeData - The time points
 * @param {number} [stride] - Realisations per time point (getRealizationStride)
 * @returns {number[]} A mean per time point; NaN where none is finite
 */
function computeProbabilisticMean(yArray, timeData, stride) {
  const meanOf = (from, to, valueAt) => {
    let sum = 0;
    let count = 0;
    for (let i = from; i < to; i++) {
      const v = PDFSampler.toNumber(valueAt(i));
      if (Number.isFinite(v)) { sum += v; count++; }
    }
    return count ? sum / count : NaN;
  };
  if (Array.isArray(yArray[0])) {
    // Array of arrays: each timeSlice has multiple realizations
    return yArray.map(timeSlice => (Array.isArray(timeSlice) ? meanOf(0, timeSlice.length, i => timeSlice[i]) : PDFSampler.toNumber(timeSlice)));
  }
  const flatStride = resolveStride(yArray.length, timeData.length, stride);
  if (flatStride) {
    /* Realizations are the fastest-varying index: flat[t * stride + r]. */
    return Array.from({ length: timeData.length }, (_, t) => meanOf(t * flatStride, (t + 1) * flatStride, i => yArray[i]));
  }
  return yArray.map(PDFSampler.toNumber);
}

/** How many values among realisations are no numbers, and so in no mean and no band. */
function missingRealisations(values) {
  let missing = 0;
  for (const v of values) {
    if (Array.isArray(v)) missing += missingRealisations(v);
    else if (typeof v === 'number' && !Number.isFinite(v)) missing++;
  }
  return missing;
}

/**
 * Get the root-level n_iter attribute from an HDF5 file.
 * @param {Object} file - h5wasm file object
 * @returns {number|null} Iteration count when > 1, else null
 */
function getRootNIter(file) {
  try {
    const root = FileService.get(file, '/');
    const raw = getAttr(root, 'n_iter') ?? getAttr(root, 'Number of iterations');
    let n = raw;
    if (Array.isArray(raw) || ArrayBuffer.isView(raw)) {
      n = Array.from(raw)[0];
    }
    n = PDFSampler.toNumber(n);
    if (isFinite(n) && n > 1) return n;
  } catch (e) { ignoreFailure('getRootNIter', e); }
  return null;
}

/**
 * Normalize an attribute value into a numeric series matching time length.
 * Accepts scalar, array, typed array, or matrix-like values.
 *
 * @param {*} value
 * @param {number} timeLength
 * @returns {Array<number>|null}
 */
function normalizeAttrSeries(value, timeLength) {
  if (value === undefined || value === null || !timeLength || timeLength <= 0) return null;

  if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    const arr = PDFSampler.normalizeDataArray(value);
    if (Array.isArray(arr[0])) {
      const out = arr.slice(0, timeLength).map(v => {
        const n = PDFSampler.toNumber(Array.isArray(v) ? v[0] : v);
        return isFinite(n) ? n : null;
      });
      return out.some(v => v !== null) ? out : null;
    }

    if (arr.length === 1) {
      const n = PDFSampler.toNumber(arr[0]);
      if (!isFinite(n)) return null;
      return new Array(timeLength).fill(n);
    }

    const out = arr.slice(0, timeLength).map(v => {
      const n = PDFSampler.toNumber(v);
      return isFinite(n) ? n : null;
    });
    return out.some(v => v !== null) ? out : null;
  }

  const n = PDFSampler.toNumber(value);
  if (!isFinite(n)) return null;
  return new Array(timeLength).fill(n);
}

/**
 * Compute SDOM band from probabilistic realizations.
 * SDOM = sigma / sqrt(n_iter)
 *
 * @param {Array} yArray
 * @param {Array} timeData
 * @param {number} nIter
 * @returns {{lower:Array<number|null>, upper:Array<number|null>}|null}
 */
function computeProbabilisticSDOMBand(yArray, timeData, nIter, stride) {
  if (!nIter || nIter <= 1 || !Array.isArray(timeData) || timeData.length === 0) return null;
  const sqrtN = Math.sqrt(nIter);
  const lower = [];
  const upper = [];

  const pushFromValues = (values) => {
    const nums = values.map(v => PDFSampler.toNumber(v)).filter(v => isFinite(v));
    if (!nums.length) {
      lower.push(null);
      upper.push(null);
      return;
    }
    const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
    let variance = 0;
    for (const v of nums) variance += (v - mean) * (v - mean);
    variance = nums.length > 1 ? variance / (nums.length - 1) : 0;
    const sigma = Math.sqrt(Math.max(0, variance));
    const sdom = sigma / sqrtN;
    lower.push(mean - sdom);
    upper.push(mean + sdom);
  };

  if (Array.isArray(yArray[0])) {
    for (const timeSlice of yArray.slice(0, timeData.length)) {
      pushFromValues(Array.isArray(timeSlice) ? timeSlice : [timeSlice]);
    }
    return { lower, upper };
  }

  const flatStride = resolveStride(yArray.length, timeData.length, stride);
  if (flatStride) {
    /* Realizations are the fastest-varying index: flat[t * stride + r]. */
    const numRealizations = flatStride;
    for (let t = 0; t < timeData.length; t++) {
      const vals = [];
      for (let r = 0; r < numRealizations; r++) {
        vals.push(yArray[t * numRealizations + r]);
      }
      pushFromValues(vals);
    }
    return { lower, upper };
  }

  return null;
}

/**
 * Compute SDOM band from dataset attributes mean and sigma.
 * Requires both attributes and n_iter > 1.
 *
 * @param {Object} dataset
 * @param {Array} timeData
 * @param {number} nIter
 * @returns {{meanSeries:Array<number|null>, lower:Array<number|null>, upper:Array<number|null>}|null}
 */
function getDatasetAttributeSDOM(dataset, timeData, nIter) {
  if (!dataset || !nIter || nIter <= 1 || !Array.isArray(timeData) || timeData.length === 0) return null;
  const meanAttr = getAttr(dataset, 'mean');
  const sigmaAttr = getAttr(dataset, 'sigma');
  if (meanAttr === undefined || meanAttr === null || sigmaAttr === undefined || sigmaAttr === null) {
    return null;
  }

  const meanSeries = normalizeAttrSeries(meanAttr, timeData.length);
  const sigmaSeries = normalizeAttrSeries(sigmaAttr, timeData.length);
  if (!meanSeries || !sigmaSeries) return null;

  const sqrtN = Math.sqrt(nIter);
  const lower = [];
  const upper = [];
  for (let i = 0; i < Math.min(meanSeries.length, sigmaSeries.length); i++) {
    const m = meanSeries[i];
    const s = sigmaSeries[i];
    if (m === null || s === null) {
      lower.push(null);
      upper.push(null);
      continue;
    }
    const sdom = PDFSampler.toNumber(s) / sqrtN;
    if (!isFinite(sdom)) {
      lower.push(null);
      upper.push(null);
      continue;
    }
    lower.push(m - sdom);
    upper.push(m + sdom);
  }

  return { meanSeries, lower, upper };
}

