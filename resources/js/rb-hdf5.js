/* ==========================================================================
   3. HDF5 DATA ACCESS
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why
/**
 * Check if a dataset or group exists at the given path in an HDF5 file.
 * Safely handles exceptions from invalid paths.
 * 
 * @param {Object} file - h5wasm File object
 * @param {string} path - HDF5 path to check (e.g., '/group/dataset')
 * @returns {boolean} True if the path exists and is accessible
 */
function checkDatasetExistsInFile(file, path) {
  try {
    // A lazy file knows its paths without fetching their groups (rb-lazy.js).
    const lazy = lazyStateOf(file);
    if (lazy && (path === '/' || lazy.pathSet.has(path))) return true;
    const dataset = FileService.get(file, path);
    return dataset !== null && dataset !== undefined;
  } catch (e) {
    return false;
  }
}

/**
 * Check if a path exists in a file referenced by filename.
 * Looks up the file in loadedFiles by name before checking.
 * 
 * @param {string} fileName - Key in loadedFiles object
 * @param {string} path - HDF5 path to check
 * @returns {boolean} True if file exists in loadedFiles and path is valid
 */
function checkIfPathExistsInFile(fileName, path) {
  try {
    const file = loadedFiles[fileName];
    if (!file) return false;
    const lazy = lazyStateOf(file);
    if (lazy && (path === '/' || lazy.pathSet.has(path))) return true;
    const node = FileService.get(file, path);
    return node !== null && node !== undefined;
  } catch (e) {
    return false;
  }
}

/**
 * The path of the dataset with the time points of a result: the standard
 * '/time', or, in a file whose top-level groups do not share their time
 * points, '/time_<group>' for a result below a group that has its own (a file
 * of several domains: '/time_biosphere' for '/biosphere/...', where the doses
 * have both sides of each switch). The file's '/time' is then that of the
 * groups without one.
 *
 * @param {Object} file - h5wasm File object
 * @param {string} [path] - The result's path (a dataset or a group); none: '/time'
 * @returns {string} '/time' or '/time_<group>'
 */
function timePathFor(file, path) {
  const top = typeof path === 'string' ? path.split('/').filter(Boolean)[0] : '';
  if (top && top !== 'time') {
    const own = `/time_${top}`;
    try {
      const node = FileService.get(file, own);
      if (node && String(node.type).toLowerCase() === 'dataset') return own;
    } catch (e) { /* no such dataset: the file's /time */ }
  }
  return '/time';
}

/**
 * Retrieve time axis data from the standard '/time' dataset, or from the
 * time dataset of a result's own group (timePathFor).
 * This is the x-axis data for time-dependent plots.
 * 
 * @param {Object} file - h5wasm File object
 * @param {string} [path] - The result drawn against it
 * @returns {number[]|null} Array of time values, or null if not found
 */
function getTimeData(file, path) {
  try {
    const timeDataset = FileService.get(file, timePathFor(file, path));
    if (timeDataset && typeof timeDataset.value !== 'undefined') {
      let timeData = timeDataset.value;
      if (timeData && typeof timeData === 'object' && timeData.length !== undefined) {
        return Array.from(timeData);
      }
      return [timeData];
    }
  } catch (e) {
    kvotWarn('Could not read /time dataset:', e.message);
  }
  return null;
}

/**
 * Check if the '/time' dataset has the 'probabilistic' attribute set to true.
 * When true the time axis is a matrix – one row per iteration.
 *
 * @param {Object} file - h5wasm File object
 * @param {string} [path] - The result drawn against it (timePathFor)
 * @returns {boolean}
 */
function checkTimeProbabilistic(file, path) {
  try {
    const timeDataset = FileService.get(file, timePathFor(file, path));
    return isTruthyAttribute(getAttr(timeDataset, 'probabilistic'));
  } catch (e) {
    return false;
  }
}

/**
 * Read the probabilistic time matrix from '/time'.
 *
 * Storage layout (confirmed from data files):
 *   shape = (nTimeSteps, nIterPad) where
 *     nTimeSteps = max number of time steps across all iterations (row count)
 *     nIterPad   = padded column count (≥ actual number of iterations)
 *   flat[t_i * nIterPad + k] = time value at time step t_i for iteration k
 *   n_times[k]               = number of valid time steps for iteration k
 *   nIter                    = len(n_times) = actual number of iterations
 *
 * Returns an object with:
 *   matrix      – array [nIter] where matrix[k] is iteration k's time series
 *                 (only the valid time steps, length = iterLengths[k])
 *   nIter       – number of valid iterations
 *   maxLen      – nIterPad = shape[1], used as stride for flat y-array access:
 *                 y_flat[t_i * maxLen + k] = y value at time step t_i for iter k
 *   iterLengths – array [nIter]: number of valid time steps per iteration
 *
 * Returns null when the dataset is absent, not probabilistic, or not 2-D.
 *
 * @param {Object} file - h5wasm File object
 * @param {string} [path] - The result drawn against it (timePathFor)
 * @returns {{ matrix: number[][], nIter: number, maxLen: number, iterLengths: number[] }|null}
 */
function getProbabilisticTimeMatrix(file, path) {
  try {
    const timeDataset = FileService.get(file, timePathFor(file, path));
    if (!timeDataset || !isTruthyAttribute(getAttr(timeDataset, 'probabilistic'))) return null;
    const shape = timeDataset.shape;
    if (!shape || shape.length < 2) return null;
    const nTimeSteps = shape[0];  // rows  = max time steps
    const nIterPad   = shape[1];  // cols  = padded iteration count (stride)
    const flat = Array.from(timeDataset.value, v => PDFSampler.toNumber(v));

    // Determine per-iteration lengths from 'n_times' attribute (indexed by iteration k).
    // Fallback: scan each column for the last monotonically-increasing value.
    const nTimesAttr = getAttr(timeDataset, 'n_times');
    let nIter, iterLengths;
    if (nTimesAttr != null) {
      const nTimesArr = Array.from(nTimesAttr);
      nIter       = nTimesArr.length;
      iterLengths = nTimesArr.map(v => {
        const n = Math.round(PDFSampler.toNumber(v));
        return (isFinite(n) && n > 0) ? Math.min(n, nTimeSteps) : 0;
      });
    } else {
      // Without n_times, use the number of padded columns as nIter and scan each column.
      nIter       = nIterPad;
      iterLengths = [];
      for (let k = 0; k < nIter; k++) {
        let len = 0, prev = -Infinity;
        for (let t_i = 0; t_i < nTimeSteps; t_i++) {
          const v = flat[t_i * nIterPad + k];
          if (v > prev) { len = t_i + 1; prev = v; } else { break; }
        }
        iterLengths.push(len || 1);
      }
    }

    // Build matrix[k] = iteration k's time series (column k, first iterLengths[k] rows).
    const matrix = [];
    for (let k = 0; k < nIter; k++) {
      const iterLen = iterLengths[k];
      const col = new Array(iterLen);
      for (let t_i = 0; t_i < iterLen; t_i++) {
        col[t_i] = flat[t_i * nIterPad + k];
      }
      matrix.push(col);
    }

    return { matrix, nIter, maxLen: nIterPad, iterLengths };
  } catch (e) {
    kvotWarn('Could not read probabilistic time matrix:', e);
    return null;
  }
}

/**
 * Return the effective (monotonically-increasing) length of a single iteration
 * row from the probabilistic time matrix.
 * The series ends at the last position where each value is strictly larger than
 * the previous one; padding values (equal or smaller) are excluded.
 *
 * @param {number[]} timeRow - One row from the time matrix
 * @returns {number} Number of valid time points (≥ 1)
 */
function getProbTimeIterLength(timeRow) {
  if (!Array.isArray(timeRow) || timeRow.length === 0) return 0;
  /*
    Strictly increasing, matching the fallback scan in
    getProbabilisticTimeMatrix. Accepting equal values here made padding that
    repeats the final time value count as valid data in this function but not in
    that one, so the same row got two different lengths.
  */
  let len = 1;
  for (let i = 1; i < timeRow.length; i++) {
    if (timeRow[i] > timeRow[i - 1]) {
      len = i + 1;
    } else {
      break;
    }
  }
  return len;
}

/**
 * Get the unit string from the '/time' dataset's 'unit' attribute.
 * Used for labeling the x-axis on time-dependent charts.
 * 
 * @param {Object} file - h5wasm File object
 * @param {string} [path] - The result drawn against it (timePathFor)
 * @returns {string} Time unit string (e.g., 'years', 's'), or empty string if not found
 */
function getTimeUnit(file, path) {
  try {
    const timeDataset = FileService.get(file, timePathFor(file, path));
    const unit = getAttr(timeDataset, 'unit');
    return unit !== undefined && unit !== null ? unit : '';
  } catch (e) {
    kvotWarn('Could not read time unit:', e);
  }
  return '';
}

/**
 * Check if a dataset has the 'time_dependent' attribute set to a truthy value.
 * Datasets marked as time-dependent are eligible for time-series plotting.
 * 
 * @param {Object} dataset - h5wasm Dataset object with attrs property
 * @returns {boolean} True if the dataset has time_dependent=true/1/'TRUE'/'True'
 */
function isTimeDependent(dataset) {
  try {
    const val = getAttrOrGroup(dataset, 'time_dependent');
    return isTruthyAttribute(val);
  } catch (e) {
    kvotWarn('Error checking time_dependent attribute:', e);
  }
  return false;
}

/**
 * The numbers a dataset that does not vary over time holds, when it can be
 * drawn on a time chart as a flat line: the one value of an HDF5 scalar or of
 * a dataset with a single element, or the value of each realisation of a
 * probabilistic one (a column of them, as Kompartment writes a parameter).
 *
 * Anything else gives null: a time-dependent dataset, a table, a string, a
 * compound, or a value that is not a number in any realisation.
 *
 * @param {Object} dataset - h5wasm Dataset object
 * @param {number|null} [nIter] - The file's number of realisations (getRootNIter)
 * @returns {number[]|null} One value, or one per realisation
 */
function constantValuesOf(dataset, nIter = null) {
  if (!dataset || !Array.isArray(dataset.shape) || isTimeDependent(dataset)) return null;
  const dims = dataset.shape.map(Number);
  const size = dims.reduce((n, d) => n * d, 1);
  // Realisations of one value lie along a single axis, one per run, and how
  // many runs there were is the file's to say. A column of any other length is
  // something else: a series stored without time_dependent, say, from a run of
  // one realisation.
  const runs = Number(PDFSampler.normalizeDataArray(getAttr(dataset, 'n_iter') ?? nIter ?? 0)[0]);
  const realisations = size > 1 && size === runs && checkIsProbabilistic(dataset)
    && dims.filter(d => d > 1).length === 1;
  if (size !== 1 && !realisations) return null;
  let values;
  try {
    values = PDFSampler.normalizeDataArray(typeof dataset.value !== 'undefined' ? dataset.value : dataset.toArray());
  } catch (e) {
    return null;
  }
  if (values.length !== size || !values.every(v => typeof v === 'number')) return null;
  return values.some(Number.isFinite) ? values : null;
}

/** The longest vector the data preview draws: a million points is a second's drawing. */
const RB_VECTOR_MAX = 1000000;
/** The most cells of a matrix it draws: four million are half a second's heatmap. */
const RB_MATRIX_MAX = 4000000;
/** The most values of an array of three dimensions or more it draws slices of. */
const RB_SLICED_MAX = 50000000;

/**
 * The values of a dataset of real numbers -- floating-point or integer -- that
 * the data preview draws: a vector, one dimension longer than one and any
 * other of length one (n, n×1 or 1×n, as a column in a MAT-file is); a
 * matrix, two dimensions longer than one; or an array of more, drawn a slice
 * at a time, the matrix of its first two dimensions at a place in the others.
 * Null for any other dataset -- text, a compound -- and for one with more
 * values than the preview draws.
 *
 * @param {Object} dataset - h5wasm Dataset object
 * @returns {{values: ArrayLike<number|bigint>, matrix: number[]|null, pages: number[]|null}|null}
 *   The values in the dataset's order; for a matrix, or each slice of a larger
 *   array, its rows and columns; for such an array, the length of each of its
 *   other dimensions. An array's values are kept as the file gave them, and
 *   read a slice at a time.
 */
function numericPreviewValues(dataset) {
  if (!dataset || typeof dataset.dtype !== 'string' || !/^[<>|=]?[efdbBhHiIqQ]$/.test(dataset.dtype)) return null;
  const dims = Array.isArray(dataset.shape) ? dataset.shape.map(Number) : [];
  const long = dims.filter(d => d > 1);
  const size = dims.reduce((n, d) => n * d, 1);
  if (long.length < 1) return null;
  if (long.length === 1 && size > RB_VECTOR_MAX) return null;
  if (long.length === 2 && size > RB_MATRIX_MAX) return null;
  if (long.length > 2 && (size > RB_SLICED_MAX || long[0] * long[1] > RB_MATRIX_MAX)) return null;
  let values;
  try {
    values = typeof dataset.value !== 'undefined' ? dataset.value : dataset.toArray();
  } catch (e) {
    return null;
  }
  if (!values || values.length !== size) return null;
  if (long.length > 2) return { values, matrix: long.slice(0, 2), pages: long.slice(2) };
  return { values: Array.from(values, Number), matrix: long.length === 2 ? long : null, pages: null };
}

/**
 * The index lists whose members a group draws together, as one chart. An
 * Ecolego run opened from an assessment puts the members of these lists at
 * the leaves for the same reason (rb-eas.js).
 */
const RB_CHART_INDEX_LISTS = ['Radionuclides', 'Materials', 'Contaminants', 'Repositories',
  'Pathways', 'Exposed groups', 'exposed_groups', 'NHB'];

/**
 * Check if a group contains data suitable for special time-chart plotting.
 * A qualifying group must have:
 * - IndexLists attribute containing 'Radionuclides', 'Materials', 'Contaminants',
 *   'Repositories', 'Pathways', 'Exposed groups' (or 'exposed_groups'), or 'NHB'
 * - time_dependent attribute set to true
 * 
 * These groups get special treatment: all child datasets are plotted together
 * with colored line styles.
 * 
 * @param {Object} file - h5wasm File object
 * @param {string} path - HDF5 path to the group
 * @returns {boolean} True if the group is a radionuclides data container
 */
function checkGroupForRadionuclides(file, path) {
  try {
    const group = FileService.get(file, path);
    if (!group || group.type.toLowerCase() !== 'group') {
      return false;
    }
    
    const chartIndexNames = RB_CHART_INDEX_LISTS;
    let hasRadionuclidesIndex = false;
    let isTimeDependentGroup = false;
    
    if (group.attrs && typeof group.attrs === 'object') {
      for (const attrName in group.attrs) {
        if (attrName === 'IndexLists') {
          const attrObj = group.attrs[attrName];
          if (attrObj && attrObj.value !== null && typeof attrObj.value !== 'undefined') {
            const value = attrObj.value;
            if (Array.isArray(value) && value.some(v => chartIndexNames.includes(v))) {
              hasRadionuclidesIndex = true;
            } else if (typeof value === 'string' && chartIndexNames.includes(value)) {
              hasRadionuclidesIndex = true;
            }
          }
        }
        
        if (attrName === 'time_dependent') {
          const attrObj = group.attrs[attrName];
          if (attrObj && typeof attrObj.value !== 'undefined') {
            const value = attrObj.value;
            isTimeDependentGroup = value === true || value === 1 || value === 'TRUE' || value === 'True';
          }
        }
      }
    }
    
    return hasRadionuclidesIndex && isTimeDependentGroup;
  } catch (e) {
    kvotWarn('Error checking group for radionuclides:', e);
    return false;
  }
}


