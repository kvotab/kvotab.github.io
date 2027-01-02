/* ==========================================================================
   WHAT A FILE HOLDS

   Questions asked of an open file, whatever format it came in: whether a path
   is in it, the time points a result is drawn against, whether a dataset
   varies over time or is one value, the numbers the data preview draws, and
   which groups are drawn as one chart of their members.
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
  const file = loadedFiles[fileName];
  return !!file && checkDatasetExistsInFile(file, path);
}

/**
 * The path of the dataset with the time points of a result: the standard
 * '/time', or, in a file whose top-level groups do not share their time
 * points, '/time_<group>' for a result below a group that has its own (a file
 * of several domains: '/time_biosphere' for '/biosphere/...', where the doses
 * have both sides of each switch). The file's '/time' is then that of the
 * groups without one, and never stands in for one that is damaged.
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
      if (node && (node.type === 'Dataset' || node.type === 'Damaged')) return own;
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
    const timeData = timeDataset ? timeDataset.value : undefined;
    if (typeof timeData !== 'undefined') {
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
 * A file that getTimeData found no time points in, as a chart says of what it
 * leaves out (leftOutOfChart).
 *
 * @param {string} fileKey
 * @param {string} path - What was to be drawn
 * @returns {{what: string, path: string, fileKey: string, why: string}}
 */
function withoutTime(fileKey, path) {
  const file = loadedFiles[fileKey];
  const at = timePathFor(file, path);
  const node = FileService.get(file, at);
  let why = '';
  if (node && node.type === 'Damaged') why = whyUnread(node);
  else if (node) try { datasetValues(node); } catch (e) { why = whyUnread(e); }
  return { what: 'time', path: at, fileKey, why };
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
    const unit = ownUnitOf(timeDataset);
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
 * @returns {boolean} True if the dataset has time_dependent=true/1/'TRUE'/'True'/'true'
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
    values = PDFSampler.normalizeDataArray(datasetValues(dataset));
  } catch (e) {
    return null;
  }
  if (values.length !== size || !values.every(v => typeof v === 'number')) return null;
  return values.some(Number.isFinite) ? values : null;
}

/** Whether a dataset is of real numbers: floating-point or integer ones. */
function isRealNumbers(dataset) {
  return !!dataset && typeof dataset.dtype === 'string' && /^[<>|=]?[efdbBhHiIqQ]$/.test(dataset.dtype);
}

/** The most points of a vector that are each drawn: a million is a second's drawing. Of more, as many as show its shape (previewAt). */
const RB_VECTOR_MAX = 1000000;
/** The most cells of a matrix that are each drawn: four million are half a second's heatmap. */
const RB_MATRIX_MAX = 4000000;
/** The most bytes of a dataset that is read whole. Of a larger one what is looked at is read. */
const RB_WHOLE_MAX = 512 * 1024 * 1024;

/** How many bytes a dataset's values take: numbers by their type, anything else as a guess. */
function bytesOf(dataset) {
  const count = (Array.isArray(dataset.shape) ? dataset.shape : []).reduce((n, d) => n * Number(d), 1);
  const size = (dataset.metadata && Number(dataset.metadata.stored || dataset.metadata.size))
    || { b: 1, B: 1, h: 2, H: 2, e: 2, i: 4, I: 4, f: 4 }[String(dataset.dtype).slice(-1)] || 8;
  return count * size;
}

/** Whether a dataset is read a part at a time, since the whole of it would be too much to hold. A series over time is drawn from all of it. */
function readInParts(dataset) {
  return isRealNumbers(dataset) && bytesOf(dataset) > RB_WHOLE_MAX && !isTimeDependent(dataset);
}

/**
 * The values of a dataset of real numbers -- floating-point or integer -- that
 * the data preview draws: a vector, one dimension longer than one and any
 * other of length one (n, n×1 or 1×n, as a column in a MAT-file is); a
 * matrix, two dimensions longer than one; or an array of more, drawn a matrix,
 * or a line, at a time, as is chosen (viewOf, rb-scales.js). Null for any
 * other dataset: text, a compound, a single value.
 *
 * @param {Object} dataset - h5wasm Dataset object
 * @param {Object} file - Its file
 * @param {function(Error)} [unread] - Told of values that cannot be read
 * @returns {{values: ArrayLike<number|bigint>|null, axes: Axis[]}|null} The values in the dataset's order, null
 *   where it is read a part at a time; and what it is along (axesOf)
 */
function numericPreviewValues(dataset, file, unread) {
  if (!isRealNumbers(dataset)) return null;
  const axes = axesOf(dataset, file);
  if (axes.length < 1) return null;
  if (readInParts(dataset)) return { values: null, axes };
  let values;
  try {
    values = datasetValues(dataset);
  } catch (e) {
    if (unread) unread(e);
    return null;
  }
  return values && values.length === axes.reduce((n, axis) => n * axis.n, 1) ? { values, axes } : null;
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
    const attrs = group.attrs && typeof group.attrs === 'object' ? group.attrs : {};
    const valueOf = (name) => { const attr = attrs[name]; return attr ? attrValue(attr) : undefined; };

    const lists = valueOf('IndexLists');
    const drawsTogether = Array.isArray(lists)
      ? lists.some(v => RB_CHART_INDEX_LISTS.includes(v))
      : typeof lists === 'string' && RB_CHART_INDEX_LISTS.includes(lists);
    if (!drawsTogether) return false;

    // As for a dataset (isTimeDependent): a group marked 'true' is drawn as one too
    return isTruthyAttribute(valueOf('time_dependent'));
  } catch (e) {
    kvotWarn('Error checking group for radionuclides:', e);
    return false;
  }
}


