/* ==========================================================================
   RB CHART - the three chart builders
   --------------------------------------------------------------------------
   Split out of rb-chart.js, which had grown past 3 600 lines. These are plain
   scripts sharing globals, not ES modules, so the load order in rb.html is the
   order this code was in before the split, and has to stay that way:

     rb-chart-axes.js  ->  rb-chart-presets.js  ->  rb-chart-export.js
     ->  rb-chart-toggles.js  ->  rb-chart.js

   Nothing here runs at load time; the files hold declarations only. Functions
   call across files freely, since every call happens after all five have
   loaded.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why
/* ==========================================================================
   9. CHART CREATION
   ========================================================================== */

/**
 * Create a Plotly chart for a single time-dependent dataset.
 * Plots the dataset from all enabled files as separate traces,
 * allowing comparison across files.
 * 
 * @param {string} path - HDF5 path to the dataset
 * @returns {void}
 */
/**
 * Background overlay rectangles for a Plotly layout.
 *
 * On a log x-axis a segment starting at or below zero cannot be drawn, so it
 * is clamped to the smallest positive x in the data and dropped if that leaves
 * it empty. Left at zero, Plotly still draws it -- from far past the left edge
 * -- and autorange follows it there: clicking "log" on a chart drawn linear
 * put the axis at 1e-9 to 1e5. So a change of x scale has to redraw these as
 * well (backgroundShapesForXScale), not just flip the axis type.
 *
 * The minimum is accumulated directly rather than collected into an array and
 * spread into Math.min, which throws RangeError once the trace set exceeds
 * roughly 125 000 points - one radionuclide group with a long time series
 * already does.
 *
 * This was the same forty lines in createPlotlyChart and in the radionuclides
 * renderer, differing only in line breaks.
 *
 * @param {Array} segments - {x0, x1, color} in data coordinates
 * @param {Array} traces - the traces being plotted, for the log-axis minimum
 * @param {string} xScale - 'log' or 'linear'
 * @returns {Array} Plotly shape objects, ready to concat onto layout.shapes
 */
function backgroundRectShapes(segments, traces, xScale) {
  return backgroundSegmentsOnScale(segments, traces, xScale).map(seg => ({
    type: 'rect', xref: 'x', yref: 'paper', name: BACKGROUND_SHAPE_NAME,
    x0: seg.x0, x1: seg.x1, y0: 0, y1: 1,
    line: { width: 0 }, fillcolor: seg.color, layer: 'below'
  }));
}

/*
  How the overlay's rectangles are told apart from any other shape, by the
  tooltip and by a change of x scale -- the plot div outlives the chart drawn
  in it, so "this div once had an overlay" says nothing about the chart now.
*/
const BACKGROUND_SHAPE_NAME = 'kvot-background-overlay';

/**
 * Where the overlay segments sit on an x-axis of this scale: the clamping
 * described above, and nothing else. Both the rectangles and the tooltip over
 * them come from here, so what is coloured and what is named always agree.
 *
 * @param {Array} segments - {x0, x1, ...} in data coordinates
 * @param {Array} traces - the traces being plotted, for the log-axis minimum
 * @param {string} xScale - 'log' or 'linear'
 * @returns {Array} the segments, clamped and filtered for that scale
 */
function backgroundSegmentsOnScale(segments, traces, xScale) {
  let shapeSegments = segments.slice();
  if (xScale === 'log') {
    let minPositiveX = null;
    for (const trace of traces) {
      const xVals = Array.isArray(trace.x) ? trace.x : [];
      for (const xv of xVals) {
        const n = Number(xv);
        if (isFinite(n) && n > 0 && (minPositiveX === null || n < minPositiveX)) minPositiveX = n;
      }
    }
    if (minPositiveX !== null) {
      shapeSegments = shapeSegments
        .map(seg => {
          const rawX0 = Number(seg.x0);
          const rawX1 = Number(seg.x1);
          if (!isFinite(rawX0) || !isFinite(rawX1)) return null;
          let x0 = rawX0;
          let x1 = rawX1;
          if (x0 <= 0 && x1 <= 0) return null;
          if (x0 <= 0) x0 = minPositiveX;
          if (x1 <= 0) x1 = minPositiveX;
          if (x1 < x0) { const tmp = x0; x0 = x1; x1 = tmp; }
          if (x1 === x0) return null;
          return { ...seg, x0, x1 };
        })
        .filter(Boolean);
    }
  }
  return shapeSegments;
}


function createPlotlyChart(path, savedAxisState) {
  // A new chart starts on Auto range, unless the axes are locked. One a toggle
  // redraws keeps its axes (savedAxisState), and the preset that describes them.
  if (!_axesLocked && !savedAxisState) resetPresetDropdown();
  const chartContainer = getElement('plotlyChartContainer');
  showChartLoading(chartContainer);
  const plotDiv = getElement('plotlyChart');

  let wasCIChecked = false;
  let wasSDOMChecked = false;
  let backgroundSourceValue = selectedBackgroundOverlaySource || '__none__';
  try {
    const ciCheckbox = getElement('showCI');
    if (ciCheckbox) {
      wasCIChecked = !!ciCheckbox.checked;
    }
    const sdomCheckbox = getElement('showSDOM');
    if (sdomCheckbox) {
      wasSDOMChecked = !!sdomCheckbox.checked;
    }
    const backgroundSelect = getElement('backgroundSourceSelect');
    if (backgroundSelect && backgroundSelect.value) {
      backgroundSourceValue = backgroundSelect.value;
    }
  } catch (e) { ignoreFailure('createPlotlyChart', e); }

  plotDiv.innerHTML = '';

  // Hide "Show Total" and "Show Ratio" checkboxes (only for radionuclides groups)
  setShowTotalVisible(false);
  setShowRatioVisible(false);
  setOverlayGroupsVisible(false);
  setShowMaxVisible(true);
  setShowCIVisible(false);  // Will be enabled if we have probabilistic data
  setShowSDOMVisible(false); // Will be enabled if SDOM is available
  setBackgroundSelectorVisible(false);
  setIterationSelectorVisible(false);

  const traces = [];
  const enabledFiles = getEffectiveFiles();
  const probDataInfo = [];  // Track raw data for probabilistic datasets
  let hasProbabilistic = false;
  let hasSDOM = false;
  let hasProbTime = false;          // Any file has a probabilistic /time matrix
  let probTimeIterMax = 0;          // Maximum nIter across all prob-time files
  const nIterByFile = {};

  // Determine the currently-selected iteration index (0-based, default 0)
  const _iterInputEarly = getElement('showIterNum');
  const _selectedIterNum  = (_iterInputEarly && _iterInputEarly.value) ? parseInt(_iterInputEarly.value, 10) : 1;
  const _selectedIterIdx  = (isFinite(_selectedIterNum) && _selectedIterNum >= 1) ? _selectedIterNum - 1 : 0;

  let timeUnit = '';
  let yAxisUnit = '';
  let yAxisName = path.split('/').pop();
  let backgroundSourceOptions = [{ value: '__none__', label: 'No background' }];
  let indexBackgroundSegments = [];

  if (enabledFiles.length > 0) {
    const firstFile = loadedFiles[enabledFiles[0]];
    timeUnit = getTimeUnit(firstFile, path);

    // Get y-axis unit from the first file's dataset (best-effort)
    try {
      const dataset = FileService.get(firstFile, path);
      const unit = getAttrOrGroup(dataset, 'unit');
      if (unit !== undefined && unit !== null) yAxisUnit = unit;
    } catch (e) {
      kvotWarn('Could not read unit from dataset:', e);
    }

    // Collect background source options from parent group or root IndexLists
    try {
      const parentPath = path.substring(0, path.lastIndexOf('/')) || '/';
      backgroundSourceOptions = collectBackgroundSourceOptions(firstFile, null, parentPath);
      if (!backgroundSourceOptions.some(o => o.value === backgroundSourceValue)) {
        backgroundSourceValue = '__none__';
      }
      selectedBackgroundOverlaySource = backgroundSourceValue;
      populateBackgroundSelector(backgroundSourceOptions, backgroundSourceValue);
      setBackgroundSelectorVisible(backgroundSourceOptions.length > 1);
      if (backgroundSourceValue !== '__none__') {
        const timeData = getTimeData(firstFile, path);
        if (timeData) {
          indexBackgroundSegments = collectIndexBackgroundSegments(firstFile, backgroundSourceValue, timeData);
        }
      }
    } catch (e) { ignoreFailure('createPlotlyChart', e); }
  }

  // Build traces for each enabled file
  for (const fileKey of enabledFiles) {
    const file = loadedFiles[fileKey];
    if (nIterByFile[fileKey] === undefined) {
      nIterByFile[fileKey] = getRootNIter(file);
    }
    const nIter = nIterByFile[fileKey];

    if (!checkDatasetExistsInFile(file, path)) {
      continue;
    }

    try {
      const dataset = FileService.get(file, path);

      if (!isTimeDependent(dataset)) {
        continue;
      }

      const timeData = getTimeData(file, path);
      if (!timeData) {
        kvotWarn(`No /time dataset found in ${fileKey}`);
        continue;
      }

      let yData;
      if (typeof dataset.value !== 'undefined') {
        yData = dataset.value;
      } else if (typeof dataset.toArray === 'function') {
        yData = dataset.toArray();
      }

      if (yData) {
        /*
          The boxed copy is only needed by the statistics paths further down.
          The probabilistic branch reads one strided column — a few hundred of
          several hundred thousand values — so converting the whole array there
          cost about 16 ms and 4 MB per dataset for nothing.
        */
        const isProbTimeFile = checkTimeProbabilistic(file, path);
        const normalizedRawData = isProbTimeFile ? null : PDFSampler.normalizeDataArray(yData);

        // ── Probabilistic time matrix ────────────────────────────────────────
        // When /time carries a 'probabilistic' attribute the time axis is a
        // matrix [nIter × maxLen].  Each iteration has its own time series
        // that ends when values stop being strictly increasing.  Statistics
        // (mean, CI, SDOM) cannot be computed; only a single iteration is shown.
        if (isProbTimeFile) {
          const timeMatrix = getProbabilisticTimeMatrix(file, path);
          if (!timeMatrix) continue;  // Malformed – skip

          hasProbTime = true;
          if (timeMatrix.nIter > probTimeIterMax) probTimeIterMax = timeMatrix.nIter;

          const iterIdx  = Math.min(_selectedIterIdx, timeMatrix.nIter - 1);
          const timeRow  = timeMatrix.matrix[iterIdx];
          const iterLen  = timeMatrix.iterLengths[iterIdx];
          const iterTimeData = timeRow.slice(0, iterLen);

          // Extract y values for this iteration.
          // Y-data layout matches time matrix: flat[t_i * maxLen + k] = y at time step t_i for iter k.
          const iterYData = [];
          for (let t = 0; t < iterLen; t++) {
            iterYData.push(PDFSampler.toNumber(yData[t * timeMatrix.maxLen + iterIdx]));
          }

          const traceObj = ChartService.timeSeriesTrace({
            x: iterTimeData,
            y: iterYData,
            name: buildTraceName(yAxisName, path, fileKey, [path], enabledFiles)
          });
          traceObj._isProbTime     = true;
          traceObj._probTimeMatrix = timeMatrix;
          traceObj._probYFlat      = yData;
          traceObj._probMaxLen     = timeMatrix.maxLen;
          traceObj._nIter          = timeMatrix.nIter;
          traceObj._py = pyProbTimeRecipe({ fileKey, path, stride: timeMatrix.maxLen, k: iterIdx, n: iterLen,
            timePath: timePathFor(file, path) });
          markTraceSource(traceObj, fileKey, dataset);
          traces.push(traceObj);
          continue;  // Skip the regular probabilistic / column-stats path
        }
        // ─────────────────────────────────────────────────────────────────────
        let yArray = normalizedRawData;
        let isProbabilistic = false;
        let ciFromColumns = null;
        let sdomInfo = null;

        const colStats = getColumnStatisticsSeries(dataset, normalizedRawData, timeData);
        if (colStats && Array.isArray(colStats.meanSeries)) {
          yArray = colStats.meanSeries;
          if (Array.isArray(colStats.p5Series) && Array.isArray(colStats.p95Series)) {
            hasProbabilistic = true;
            ciFromColumns = { p5: colStats.p5Series, p95: colStats.p95Series };
          }
          if (nIter && nIter > 1 && Array.isArray(colStats.sigmaSeries)) {
            const sqrtN = Math.sqrt(nIter);
            sdomInfo = {
              meanSeries: colStats.meanSeries,
              lower: colStats.meanSeries.map((mean, idx) => {
                const sigma = colStats.sigmaSeries[idx];
                if (mean === null || sigma === null) return null;
                const sdom = PDFSampler.toNumber(sigma) / sqrtN;
                return isFinite(sdom) ? mean - sdom : null;
              }),
              upper: colStats.meanSeries.map((mean, idx) => {
                const sigma = colStats.sigmaSeries[idx];
                if (mean === null || sigma === null) return null;
                const sdom = PDFSampler.toNumber(sigma) / sqrtN;
                return isFinite(sdom) ? mean + sdom : null;
              })
            };
            hasSDOM = true;
          }
        }

        // Handle probabilistic data (take mean)
        if (!colStats && checkIsProbabilistic(dataset)) {
          isProbabilistic = true;
          hasProbabilistic = true;
          // Store raw data for CI band computation later
          probDataInfo.push({ yArray, timeData: timeData.slice() });
          yArray = computeProbabilisticMean(yArray, timeData, getRealizationStride(dataset, normalizedRawData.length, timeData.length, path));
        }

        if (!isProbabilistic) {
          sdomInfo = sdomInfo || getDatasetAttributeSDOM(dataset, timeData, nIter);
          if (sdomInfo && Array.isArray(sdomInfo.meanSeries)) {
            yArray = sdomInfo.meanSeries;
            hasSDOM = true;
          }
        } else if (nIter && nIter > 1) {
          hasSDOM = true;
        }

        // Handle length mismatch
        const minLength = Math.min(timeData.length, yArray.length);
        if (timeData.length !== yArray.length) {
          kvotWarn(`Time data length (${timeData.length}) doesn't match data length (${yArray.length}) for ${fileKey}`);
        }

        const traceObj = ChartService.timeSeriesTrace({ x: timeData.slice(0, minLength), y: yArray.slice(0, minLength), name: buildTraceName(yAxisName, path, fileKey, [path], enabledFiles) });
        traceObj._isProbabilistic = isProbabilistic || !!ciFromColumns;
        markTraceSource(traceObj, fileKey, dataset);
        if (isProbabilistic) {
          // Store raw data and time data on the trace for CI computation
          traceObj._rawData = normalizedRawData;
          traceObj._timeData = timeData.slice(0, minLength);
          traceObj._numRealizations = getRealizationStride(dataset, normalizedRawData.length, timeData.length, path);
          if (nIter && nIter > 1) {
            traceObj._nIter = nIter;
          }
        } else if (ciFromColumns) {
          traceObj._ciP5 = ciFromColumns.p5.slice(0, minLength);
          traceObj._ciP95 = ciFromColumns.p95.slice(0, minLength);
          traceObj._timeData = timeData.slice(0, minLength);
        }
        if (sdomInfo) {
          traceObj._sdomLower = sdomInfo.lower.slice(0, minLength);
          traceObj._sdomUpper = sdomInfo.upper.slice(0, minLength);
          traceObj._timeData = timeData.slice(0, minLength);
        }
        traceObj._py = pySeriesRecipe({
          fileKey, path, timeLength: timeData.length, n: minLength, colStats, probabilistic: isProbabilistic,
          rawLength: normalizedRawData.length, shapeStride: traceObj._numRealizations || null, sdomInfo, nIter,
          timePath: timePathFor(file, path)
        });
        traces.push(traceObj);
      }
    } catch (e) {
      console.error(`Error creating trace for ${fileKey}:`, e);
    }
  }

  renderPlotlyChart({
    traces, path, chartContainer, savedAxisState, hasProbabilistic, hasProbTime,
    hasSDOM, probTimeIterMax, indexBackgroundSegments, timeUnit, yAxisUnit,
    backgroundSourceOptions, backgroundSourceValue, wasCIChecked, wasSDOMChecked
  });
}

/**
 * Draw the single-dataset chart once its traces exist.
 *
 * Split out of createPlotlyChart. Everything here is presentation: which
 * controls the data warrants, the axis titles, the Plotly call and the state
 * restored once it resolves. Nothing in it decides what the traces are.
 *
 * It takes a context object rather than fifteen arguments, which is what the
 * split costs - the block reads that many values from the function it used to
 * sit inside.
 *
 * @param {Object} ctx - see the destructuring below for the fields used
 */
function renderPlotlyChart(ctx) {
  const {
    traces, path, chartContainer, savedAxisState, hasProbabilistic, hasProbTime,
    hasSDOM, probTimeIterMax, indexBackgroundSegments, timeUnit, yAxisUnit,
    backgroundSourceOptions, backgroundSourceValue, wasCIChecked, wasSDOMChecked
  } = ctx;

  // Render chart if we have data
  if (traces.length > 0) {
    // Show CI checkbox if we have probabilistic data
    if (hasProbabilistic) {
      setShowCIVisible(true);
    }

    // In the units the axes show, with their prefixes; Show Max's too.
    const exp = axisExponents();
    inAxisUnits(traces, exp);
    const segments = segmentsInAxisUnits(indexBackgroundSegments, exp.x);

    // Annotate legend with max values if "Show Max" is checked
    const showMaxCb = getElement('showMax');
    if (showMaxCb && showMaxCb.checked) {
      annotateTracesWithMax(traces);
    }

    const { xScale, yScale } = getChartScales();

    const titles = {
      xaxis: { name: 'Time', units: timeUnit ? [timeUnit] : [] },
      yaxis: { name: 'Value', units: yAxisUnit ? [yAxisUnit] : [] }
    };
    const paths = [path];
    const layout = ChartService.createBaseLayout({
      title: path,
      xAxisTitle: axisTitle(titles.xaxis, exp.x),
      yAxisTitle: axisTitle(titles.yaxis, exp.y),
      xScale,
      yScale
    });
    layout.margin.r = 200; // Extra room for longer legend names

    if (segments.length) {
      layout.shapes = (layout.shapes || [])
        .concat(backgroundRectShapes(segments, traces, xScale));
    }

    applyAxisState(layout, savedAxisState);
    _applyLockedAxes(layout);

    // Show CI / SDOM controls only for regular (non prob-time) probabilistic data
    setShowCIVisible(hasProbabilistic && !hasProbTime);
    setShowSDOMVisible(hasSDOM && !hasProbTime);

    // Iteration selector: prob-time charts always show it; regular prob charts
    // show it only when there are realizations stored on the traces.
    const _regularIterMax = traces.filter(t => t._numRealizations).reduce((m, t) => Math.max(m, t._numRealizations), 0);
    const _iterMax = hasProbTime ? probTimeIterMax : _regularIterMax;
    setIterationSelectorVisible(_iterMax > 0);
    if (_iterMax > 0) setIterationSelectorMax(_iterMax);

    const config = getPlotlyConfig('multi_dataset_chart');

    currentChartData = { traces, layout, paths, _isProbTimeChart: hasProbTime, axisUnits: { exp, titles } };
    if (chartContainer) chartContainer.classList.add('visible');
    if (dynamicLegendEnabled) {
      assignLegendRanks(traces);
    }
    Plotly.newPlot('plotlyChart', traces, layout, config).then(() => {
      const pDiv = getElement('plotlyChart');
      setupDynamicLegend(pDiv);
      setupPresetRelayoutSync(pDiv);
      refreshDynamicLegend();
      snapLogRangeToDecades(pDiv);
      // Restore CI state if we have probabilistic data and it was previously checked
      if (hasProbabilistic && !hasProbTime && wasCIChecked) {
        const ciCheckboxNew = getElement('showCI');
        if (ciCheckboxNew) {
          ciCheckboxNew.checked = true;
          toggleShowCI();
        }
      }
      if (hasSDOM && !hasProbTime && wasSDOMChecked) {
        const sdomCheckboxNew = getElement('showSDOM');
        if (sdomCheckboxNew) {
          sdomCheckboxNew.checked = true;
          toggleShowSDOM();
        }
      }
      // For regular probabilistic data, add dotted iteration overlay if one is selected.
      // For prob-time charts the correct iteration is already baked into the traces.
      if (!hasProbTime) {
        const _iterInput = getElement('showIterNum');
        if (_iterInput && _iterInput.value && parseInt(_iterInput.value, 10) >= 1) {
          toggleShowIteration();
        }
      }
      populateBackgroundSelector(backgroundSourceOptions, backgroundSourceValue);
      setBackgroundSelectorVisible(backgroundSourceOptions.length > 1);
      setupBackgroundOverlayTooltip(getElement('plotlyChart'), segments);
      hideChartLoading(chartContainer);
    });
  } else {
    hideChart();
  }
}


/**
 * A flat line across `span` for a value that does not vary over time (see
 * constantValuesOf). Given realisations it is their mean, and it carries what
 * the CI, SEM and Show iteration toggles read, all of it flat as well: the
 * 5-95 % band, mean ± σ/√n_iter and each realisation's own value.
 *
 * @param {{values: number[], name: string, line: Object, nIter: number|null}} constant
 * @param {number[]} span - The times to draw it at
 * @returns {Object} Plotly trace
 */
function constantTrace({ values, name, line, nIter }, span) {
  const flat = (v) => span.map(() => v);
  const finite = values.filter(Number.isFinite);
  const mean = finite.reduce((a, b) => a + b, 0) / finite.length;
  const many = values.length > 1;
  const trace = ChartService.timeSeriesTrace({ x: span, y: flat(mean), name, line,
    hovertemplate: `<b>${name}</b><br>Value: %{y}<br>${many ? `Mean of ${values.length} realisations, not` : 'Not'} time-dependent<extra></extra>` });
  if (!many) return trace;
  trace._isProbabilistic = true;
  trace._timeData = span;
  trace._ciP5 = flat(computeProbabilisticPercentile(values, [0], 5, values.length)[0]);
  trace._ciP95 = flat(computeProbabilisticPercentile(values, [0], 95, values.length)[0]);
  trace._constantSamples = values;
  trace._numRealizations = values.length;
  const sdom = nIter > 1 ? computeProbabilisticSDOMBand(values, [0], nIter, values.length) : null;
  if (sdom) {
    trace._sdomLower = flat(sdom.lower[0]);
    trace._sdomUpper = flat(sdom.upper[0]);
  }
  return trace;
}

/**
 * Create a Plotly chart comparing multiple selected datasets.
 * Each selection item carries its own fileKey so cross-file comparisons work.
 *
 * Used in multi-select mode (Ctrl+click on datasets, possibly from different files).
 * A selected value that does not vary over time is drawn as a flat line across
 * the time series, as long as there is at least one of those to draw.
 *
 * @param {{path: string, fileKey: string|null}[]} items - Array of selected dataset items
 * @returns {void}
 */
function createMultiDatasetChart(items) {
  if (!_axesLocked) resetPresetDropdown();
  const plotDiv = getElement('plotlyChart');
  const chartContainer = getElement('plotlyChartContainer');
  showChartLoading(chartContainer);
  
    // Save CI state and checkbox reference before clearing
    let wasCIChecked = false;
    let wasSDOMChecked = false;
    try {
      const ciCheckbox = getElement('showCI');
      if (ciCheckbox) {
        wasCIChecked = ciCheckbox.checked || false;
      }
      const sdomCheckbox = getElement('showSDOM');
      if (sdomCheckbox) {
        wasSDOMChecked = sdomCheckbox.checked || false;
      }
    } catch (e) { ignoreFailure('createMultiDatasetChart', e); }
  
  if (plotDiv) plotDiv.innerHTML = '';
  
  // Hide "Show Total" and "Show Ratio" checkboxes (only for radionuclides groups)
  setShowTotalVisible(false);
  setShowRatioVisible(false);
  setOverlayGroupsVisible(false);
  setShowMaxVisible(true);
  setShowCIVisible(false);  // Will be enabled if we have probabilistic data
  setShowSDOMVisible(false); // Will be enabled if SDOM is available
  setBackgroundSelectorVisible(false);
  setIterationSelectorVisible(false);
  
  const traces = [];
  const yAxisUnits = new Set();
  const probDataInfo = [];  // Track raw data for probabilistic datasets
  let hasProbabilistic = false;
  let hasSDOM = false;
  const nIterByFile = {};
  let timeUnit = '';
  const meanTracesByIndex = {};  // Map CI trace back to mean trace for color matching
  
  // Normalize items: if fileKey is null (intersect mode), expand to all enabled files
  // Deduplicate so each (path, fileKey) pair is unique
  const normalizedItems = [];
  const seen = new Set();
  for (const item of items) {
    if (item.fileKey && loadedFiles[item.fileKey]) {
      const key = item.path + '|' + item.fileKey;
      if (!seen.has(key)) {
        normalizedItems.push(item);
        seen.add(key);
      }
    } else {
      // Intersect mode — expand to all enabled files
      for (const fk of getEnabledFiles()) {
        const key = item.path + '|' + fk;
        if (!seen.has(key)) {
          normalizedItems.push({ path: item.path, fileKey: fk });
          seen.add(key);
        }
      }
    }
  }
  
  // Collect unique file keys from items
  const uniqueFileKeys = [...new Set(normalizedItems.map(d => d.fileKey).filter(Boolean))];
  if (uniqueFileKeys.length === 0) return hideChart();
  
  // Use first file for time unit
  const firstFile = loadedFiles[uniqueFileKeys[0]];
  if (firstFile) timeUnit = getTimeUnit(firstFile, (normalizedItems.find(d => d.fileKey === uniqueFileKeys[0]) || {}).path);
  
  // Color palette for different datasets
  const colors = [
    '#e74c3c', '#3498db', '#2ecc71', '#f39c12', '#9b59b6',
    '#1abc9c', '#e67e22', '#34495e', '#c0392b', '#2980b9',
    '#27ae60', '#f1c40f', '#8e44ad', '#16a085', '#d35400'
  ];
  
  // Unique paths for color assignment
  const uniquePaths = [...new Set(normalizedItems.map(d => d.path))];
  const multiFile = uniqueFileKeys.length > 1;
  const multiPath = uniquePaths.length > 1;
  
  // Pre-compute context arrays for buildTraceName
  const allPaths = normalizedItems.map(d => d.path);
  const allFileKeys = normalizedItems.map(d => d.fileKey);

  // One line style per file when several are compared, thinner than a single file's.
  const dashStyles = ['solid', 'dash', 'dot', 'dashdot'];
  const lineFor = (fileKey, color) => multiFile
    ? { color, dash: dashStyles[uniqueFileKeys.indexOf(fileKey) % dashStyles.length], width: 1.5 }
    : { color, dash: 'solid', width: 2 };

  // Values that do not vary over time, drawn once the time series have set the span.
  const constants = [];

  for (const [itemIndex, item] of normalizedItems.entries()) {
    const { path, fileKey } = item;
    const datasetName = path.split('/').pop();
    const pathIdx = uniquePaths.indexOf(path);
    const baseColor = colors[pathIdx % colors.length];
    
    const file = loadedFiles[fileKey];
    if (!file || !checkDatasetExistsInFile(file, path)) continue;
    if (nIterByFile[fileKey] === undefined) {
      nIterByFile[fileKey] = getRootNIter(file);
    }
    const nIter = nIterByFile[fileKey];
    
    try {
      const dataset = FileService.get(file, path);
      if (!isTimeDependent(dataset)) {
        const values = constantValuesOf(dataset, nIter);
        if (values) {
          constants.push({ at: traces.length, values, nIter, unit: getAttrOrGroup(dataset, 'unit'), fileKey, path,
            name: buildTraceName(datasetName, path, fileKey, allPaths, allFileKeys),
            line: lineFor(fileKey, baseColor) });
        }
        continue;
      }

      // Get unit
      let yAxisUnit = '';
      const unitVal = getAttrOrGroup(dataset, 'unit');
      if (unitVal !== undefined && unitVal !== null) {
        yAxisUnit = unitVal;
        yAxisUnits.add(yAxisUnit);
      }
      
      const timeData = getTimeData(file, path);
      if (!timeData) {
        kvotWarn(`No /time dataset found in ${fileKey}`);
        continue;
      }
      
      let yData;
      if (typeof dataset.value !== 'undefined') {
        yData = dataset.value;
      } else if (typeof dataset.toArray === 'function') {
        yData = dataset.toArray();
      }
      
      if (yData) {
        const normalizedRawData = PDFSampler.normalizeDataArray(yData);
        let yArray = normalizedRawData;
        let isProbabilistic = false;
        let ciFromColumns = null;
        let sdomInfo = null;

        const colStats = getColumnStatisticsSeries(dataset, normalizedRawData, timeData);
        if (colStats && Array.isArray(colStats.meanSeries)) {
          yArray = colStats.meanSeries;
          if (Array.isArray(colStats.p5Series) && Array.isArray(colStats.p95Series)) {
            hasProbabilistic = true;
            ciFromColumns = { p5: colStats.p5Series, p95: colStats.p95Series };
          }
          if (nIter && nIter > 1 && Array.isArray(colStats.sigmaSeries)) {
            const sqrtN = Math.sqrt(nIter);
            sdomInfo = {
              meanSeries: colStats.meanSeries,
              lower: colStats.meanSeries.map((mean, idx) => {
                const sigma = colStats.sigmaSeries[idx];
                if (mean === null || sigma === null) return null;
                const sdom = PDFSampler.toNumber(sigma) / sqrtN;
                return isFinite(sdom) ? mean - sdom : null;
              }),
              upper: colStats.meanSeries.map((mean, idx) => {
                const sigma = colStats.sigmaSeries[idx];
                if (mean === null || sigma === null) return null;
                const sdom = PDFSampler.toNumber(sigma) / sqrtN;
                return isFinite(sdom) ? mean + sdom : null;
              })
            };
            hasSDOM = true;
          }
        }
        
        // Handle probabilistic data (take mean)
        if (!colStats && checkIsProbabilistic(dataset)) {
          isProbabilistic = true;
          hasProbabilistic = true;
          // Store raw data for CI band computation later
          probDataInfo.push({ yArray, timeData: timeData.slice() });
          yArray = computeProbabilisticMean(yArray, timeData, getRealizationStride(dataset, normalizedRawData.length, timeData.length, path));
        }

        if (!isProbabilistic) {
          sdomInfo = sdomInfo || getDatasetAttributeSDOM(dataset, timeData, nIter);
          if (sdomInfo && Array.isArray(sdomInfo.meanSeries)) {
            yArray = sdomInfo.meanSeries;
            hasSDOM = true;
          }
        } else if (nIter && nIter > 1) {
          hasSDOM = true;
        }

        const minLength = Math.min(timeData.length, yArray.length);
        const trimmedTimeData = timeData.slice(0, minLength);
        const trimmedYData = yArray.slice(0, minLength);
        
        // Build trace name — harmonized via buildTraceName
        const traceName = buildTraceName(datasetName, path, fileKey, allPaths, allFileKeys);
        const traceObj = ChartService.timeSeriesTrace({ x: trimmedTimeData, y: trimmedYData, name: traceName, line: lineFor(fileKey, baseColor), hovertemplate: `<b>${traceName}</b><br>Time: %{x}<br>Value: %{y}<extra></extra>` });
        traceObj._isProbabilistic = isProbabilistic || !!ciFromColumns;
        markTraceSource(traceObj, fileKey, dataset);
        if (isProbabilistic) {
          // Store raw data and time data on the trace for CI computation
          traceObj._rawData = normalizedRawData;
          traceObj._timeData = trimmedTimeData;
          traceObj._numRealizations = getRealizationStride(dataset, normalizedRawData.length, timeData.length, path);
          if (nIter && nIter > 1) {
            traceObj._nIter = nIter;
          }
        } else if (ciFromColumns) {
          traceObj._ciP5 = ciFromColumns.p5.slice(0, minLength);
          traceObj._ciP95 = ciFromColumns.p95.slice(0, minLength);
          traceObj._timeData = trimmedTimeData;
        }
        if (sdomInfo) {
          traceObj._sdomLower = sdomInfo.lower.slice(0, minLength);
          traceObj._sdomUpper = sdomInfo.upper.slice(0, minLength);
          traceObj._timeData = trimmedTimeData;
        }
        traceObj._py = pySeriesRecipe({
          fileKey, path, timeLength: timeData.length, n: minLength, colStats, probabilistic: isProbabilistic,
          rawLength: normalizedRawData.length, shapeStride: traceObj._numRealizations || null, sdomInfo, nIter,
          timePath: timePathFor(file, path)
        });
        traces.push(traceObj);
      }
    } catch (e) {
      console.error(`Error creating trace for ${path} in ${fileKey}:`, e);
    }
  }

  // A constant runs flat across the time series, through every time any of
  // them reports: it then answers a hover wherever they do, and it survives a
  // log axis, which drops t = 0. It keeps its place in the selection's order.
  if (traces.length > 0 && constants.length > 0) {
    const span = [...new Set(traces.flatMap(t => t.x))].filter(Number.isFinite).sort((a, b) => a - b);
    const timeSeries = traces.slice();
    for (const c of constants.reverse()) {
      const trace = constantTrace(c, span);
      trace._py = pyConstantRecipe({ fileKey: c.fileKey, path: c.path, series: timeSeries, n: span.length, nIter: c.nIter });
      if (c.unit !== undefined && c.unit !== null) yAxisUnits.add(c.unit);
      if (trace._isProbabilistic) hasProbabilistic = true;
      if (trace._sdomLower) hasSDOM = true;
      traces.splice(c.at, 0, trace);
    }
  }

  if (traces.length > 0) {
    // Show CI checkbox if we have probabilistic data
    if (hasProbabilistic) {
      setShowCIVisible(true);
    }
    if (hasSDOM) {
      setShowSDOMVisible(true);
    }
    const _iterMax = traces.filter(t => t._numRealizations).reduce((m, t) => Math.max(m, t._numRealizations), 0);
    setIterationSelectorVisible(_iterMax > 0);
    if (_iterMax > 0) setIterationSelectorMax(_iterMax);

    // In the units the axes show, with their prefixes; Show Max's too.
    const exp = axisExponents();
    inAxisUnits(traces, exp);

    // Annotate legend with max values if "Show Max" is checked
    const showMaxCb = getElement('showMax');
    if (showMaxCb && showMaxCb.checked) {
      annotateTracesWithMax(traces);
    }

    const { xScale, yScale } = getChartScales();

    const titles = {
      xaxis: { name: 'Time', units: timeUnit ? [timeUnit] : [] },
      yaxis: { name: 'Value', units: Array.from(yAxisUnits) }
    };
    const paths = normalizedItems.map(d => d.path);
    const layout = ChartService.createBaseLayout({
      title: `Comparing ${normalizedItems.length} dataset${normalizedItems.length > 1 ? 's' : ''}`,
      xAxisTitle: axisTitle(titles.xaxis, exp.x),
      yAxisTitle: axisTitle(titles.yaxis, exp.y),
      xScale,
      yScale
    });
    layout.margin.r = 200; // Extra room for longer legend names
    _applyLockedAxes(layout);

    const config = getPlotlyConfig('multi_dataset_chart');

    currentChartData = { traces, layout, paths, axisUnits: { exp, titles } };
    const container = getElement('plotlyChartContainer');
    if (container) container.classList.add('visible');
    if (dynamicLegendEnabled) {
      assignLegendRanks(traces);
    }
      Plotly.newPlot('plotlyChart', traces, layout, config).then(() => {
        const pDiv = getElement('plotlyChart');
        setupDynamicLegend(pDiv);
        setupPresetRelayoutSync(pDiv);
        refreshDynamicLegend();
        snapLogRangeToDecades(pDiv);
        // Restore CI state if we have probabilistic data and it was previously checked
        if (hasProbabilistic && wasCIChecked) {
          const ciCheckboxNew = getElement('showCI');
          if (ciCheckboxNew) {
            ciCheckboxNew.checked = true;
            toggleShowCI();
          }
        }
        if (hasSDOM && wasSDOMChecked) {
          const sdomCheckboxNew = getElement('showSDOM');
          if (sdomCheckboxNew) {
            sdomCheckboxNew.checked = true;
            toggleShowSDOM();
          }
        }
        const _iterInput = getElement('showIterNum');
        if (_iterInput && _iterInput.value && parseInt(_iterInput.value, 10) >= 1) {
          toggleShowIteration();
        }
        hideChartLoading(container);
      });
  } else {
    hideChart();
  }
}

/**
 * Create a Plotly chart for a radionuclides data group.
 * Plots all child datasets (isotopes) with predefined line styles.
 * 
 * Features:
 * - Each isotope uses its characteristic color and dash pattern
 * - "Show Total" checkbox adds a summed trace
 * - Supports multi-file comparison with thinner lines for secondary files
 * 
 * @param {string} path - HDF5 path to the radionuclides group
 * @returns {void}
 */
function isVisibleGroupEndpoint(name) {
  return !(typeof name === 'string' && name.startsWith('_'));
}

function normalizeBackgroundLabel(name) {
  return String(name || '').replace(/^_+|_+$/g, '') || String(name || '');
}

function getBackgroundSourceLabel(dataset, datasetKey) {
  const attrName = getAttr(dataset, 'name') ?? getAttr(dataset, 'Name');
  if (attrName !== undefined && attrName !== null && String(attrName).trim() !== '') {
    return String(attrName).trim();
  }
  return normalizeBackgroundLabel(datasetKey);
}

function parseIndexNames(indexAttr) {
  if (indexAttr === undefined || indexAttr === null) return [];
  if (Array.isArray(indexAttr) || ArrayBuffer.isView(indexAttr)) {
    return Array.from(indexAttr).map(v => String(v).trim()).filter(Boolean);
  }
  if (typeof indexAttr === 'object' && typeof indexAttr.length === 'number') {
    try {
      return Array.from(indexAttr).map(v => String(v).trim()).filter(Boolean);
    } catch (_) { ignoreFailure('parseIndexNames', _); }
  }
  if (typeof indexAttr === 'string') {
    const s = indexAttr.trim();
    if (!s) return [];
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) {
        return parsed.map(v => String(v).trim()).filter(Boolean);
      }
    } catch (_) { ignoreFailure('parseIndexNames', _); }
    return s.split(/[;,]/).map(v => v.trim()).filter(Boolean);
  }
  return [String(indexAttr).trim()].filter(Boolean);
}

function resolveIndexCategoryName(rawValue, indexNames) {
  const strVal = String(rawValue).trim();
  if (!strVal) return null;
  if (indexNames.includes(strVal)) return strVal;
  const asNumber = Number(strVal);
  if (isFinite(asNumber)) {
    const idx0 = Math.floor(asNumber);
    if (idx0 >= 0 && idx0 < indexNames.length) return indexNames[idx0];
    if (idx0 >= 1 && idx0 <= indexNames.length) return indexNames[idx0 - 1];
  }
  return null;
}

function rgbaFromRgbString(rgb, alpha) {
  if (!rgb || typeof rgb !== 'string') return null;
  const m = rgb.match(/rgb\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
  if (!m) return null;
  return `rgba(${m[1]},${m[2]},${m[3]},${alpha})`;
}

function getCategoryFillColor(name) {
  const named = getNamedColor(name);
  if (named) {
    return rgbaFromRgbString(named, 0.24) || 'rgba(120,120,120,0.24)';
  }
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) - hash) + name.charCodeAt(i);
    hash |= 0;
  }
  const hue = Math.abs(hash) % 360;
  return `hsla(${hue}, 60%, 55%, 0.24)`;
}

function readDatasetNumericVector(dataset) {
  let raw;
  if (typeof dataset.value !== 'undefined') raw = dataset.value;
  else if (typeof dataset.toArray === 'function') raw = dataset.toArray();
  if (raw == null) return null;
  const normalized = PDFSampler.normalizeDataArray(raw);
  const arr = Array.isArray(normalized)
    ? normalized
    : (ArrayBuffer.isView(normalized) ? Array.from(normalized) : null);
  if (!arr || !arr.length) return null;
  const flat = arr.map(pt => Array.isArray(pt) ? pt[0] : (ArrayBuffer.isView(pt) ? pt[0] : pt));
  const nums = flat.map(Number);
  return nums.every(isFinite) ? nums : null;
}

function hasDataTimeBackground(dataset) {
  const indexArr = parseIndexNames(getAttr(dataset, 'Index'));
  if (!indexArr.length) return false;
  const dataArr = readDatasetNumericVector(dataset);
  return dataArr !== null && dataArr.length === indexArr.length;
}

function collectDataTimeSegments(dataset, sourcePath) {
  const timeArr = readDatasetNumericVector(dataset);
  const categoryNames = parseIndexNames(getAttr(dataset, 'Index'));
  if (!timeArr || !categoryNames.length || timeArr.length !== categoryNames.length) return [];
  const segments = [];
  for (let i = 0; i < timeArr.length; i++) {
    const x0 = i === 0 ? 0 : timeArr[i - 1];
    const x1 = timeArr[i];
    if (!isFinite(x0) || !isFinite(x1) || x1 < x0) continue;
    const category = categoryNames[i];
    if (!category) continue;
    segments.push({ x0, x1, category, color: getCategoryFillColor(category), source: sourcePath });
  }
  return segments;
}

function addBackgroundSourcesFromGroup(file, groupPath, list, seenValues) {
  const sourceGroup = FileService.get(file, groupPath);
  if (!sourceGroup || String(sourceGroup.type).toLowerCase() !== 'group' || typeof sourceGroup.keys !== 'function') {
    return;
  }
  let keys = [];
  try {
    keys = Array.from(sourceGroup.keys()).filter(k => typeof k === 'string' && k.startsWith('_'));
  } catch (_) {
    return;
  }
  for (const key of keys) {
    const sourcePath = `${groupPath}/${key}`.replace(/\/+/g, '/');
    if (seenValues.has(sourcePath)) continue;
    const dataset = FileService.get(file, sourcePath);
    if (!dataset || String(dataset.type).toLowerCase() !== 'dataset') continue;
    const isTimeDep = isTimeDependent(dataset);
    const hasDataTime = !isTimeDep && hasDataTimeBackground(dataset);
    if (!isTimeDep && !hasDataTime) continue;
    if (!parseIndexNames(getAttr(dataset, 'Index')).length) continue;
    let label = getBackgroundSourceLabel(dataset, key);
    if (list.some(item => item.label === label)) {
      label = groupPath.endsWith('/IndexLists') ? `${label} (IndexLists)` : `${label} (${normalizeBackgroundLabel(key)})`;
    }
    list.push({ value: sourcePath, label });
    seenValues.add(sourcePath);
  }
}

function collectBackgroundSourceOptions(file, group, groupPath) {
  const options = [{ value: '__none__', label: 'No background' }];
  const seenValues = new Set(['__none__']);
  addBackgroundSourcesFromGroup(file, groupPath, options, seenValues);
  addBackgroundSourcesFromGroup(file, `${groupPath}/IndexLists`, options, seenValues);
  addBackgroundSourcesFromGroup(file, '/IndexLists', options, seenValues);
  return options;
}

function collectIndexBackgroundSegments(file, sourcePath, timeData) {
  if (!file || !sourcePath || sourcePath === '__none__' || !Array.isArray(timeData) || timeData.length < 2) {
    return [];
  }
  const dataset = FileService.get(file, sourcePath);
  if (!dataset || String(dataset.type).toLowerCase() !== 'dataset') {
    return [];
  }
  if (!isTimeDependent(dataset)) {
    if (!hasDataTimeBackground(dataset)) return [];
    return collectDataTimeSegments(dataset, sourcePath);
  }
  const indexNames = parseIndexNames(getAttr(dataset, 'Index'));
  if (!indexNames.length) return [];
  let raw;
  if (typeof dataset.value !== 'undefined') raw = dataset.value;
  else if (typeof dataset.toArray === 'function') raw = dataset.toArray();
  if (!raw) return [];
  const normalized = PDFSampler.normalizeDataArray(raw);
  const series = Array.isArray(normalized)
    ? normalized
    : (ArrayBuffer.isView(normalized) ? Array.from(normalized) : null);
  if (!series || !series.length) return [];
  const n = Math.min(timeData.length, series.length);
  if (n < 2) return [];
  const labels = [];
  for (let i = 0; i < n; i++) {
    const point = series[i];
    const v = Array.isArray(point) ? point[0] : (ArrayBuffer.isView(point) ? point[0] : point);
    labels.push(resolveIndexCategoryName(v, indexNames));
  }
  const segments = [];
  let start = 0;
  for (let i = 1; i <= n; i++) {
    const changed = i === n || labels[i] !== labels[start];
    if (!changed) continue;
    const category = labels[start];
    if (category) {
      const x0 = timeData[start];
      const x1 = timeData[Math.min(i, n - 1)];
      if (x0 !== undefined && x1 !== undefined && x1 >= x0) {
        segments.push({ x0, x1, category, color: getCategoryFillColor(category), source: sourcePath });
      }
    }
    start = i;
  }
  return segments;
}

/**
 * Convert probabilistic raw data into per-timestep realization arrays.
 * Returns null when the shape is not probabilistic.
 *
 * Hoisted out of createRadionuclidesChart, where it was a nested function. It
 * closes over nothing, so nesting it only kept it out of reach.
 *
 * @param {Array} rawData
 * @param {Array} timeData
 * @param {number} stride
 * @returns {Array<Array<number>>|null}
 */
function toProbabilisticTimeSlices(rawData, timeData, stride) {
  if (!Array.isArray(rawData) || !timeData || timeData.length === 0) {
    return null;
  }
  if (Array.isArray(rawData[0])) {
    return rawData.slice(0, timeData.length).map(timeSlice => {
      if (!Array.isArray(timeSlice)) return [PDFSampler.toNumber(timeSlice)];
      return timeSlice.map(PDFSampler.toNumber);
    });
  }
  const flatStride = resolveStride(rawData.length, timeData.length, stride);
  if (flatStride) {
    const numRealizations = flatStride;
    const timeSlices = [];
    for (let t = 0; t < timeData.length; t++) {
      const values = [];
      for (let r = 0; r < numRealizations; r++) {
        values.push(PDFSampler.toNumber(rawData[t * numRealizations + r]));
      }
      timeSlices.push(values);
    }
    return timeSlices;
  }
  return null;
}

/**
 * Build one radionuclide's y-series for one file.
 *
 * Split out of createRadionuclidesChart's per-dataset loop. This is the half
 * that decides what the numbers are: which of the probabilistic-time, column-
 * statistics, probabilistic and SDOM paths applies, and what the series looks
 * like once trimmed to the shorter of time and value.
 *
 * sawProbabilistic and sawSDOM report what this dataset turned out to be, for
 * the caller to fold into the flags that decide which controls to show.
 *
 * @returns {Object|null} null when the dataset holds no readable values
 */
function computeRadionuclideSeries({ dataset, datasetKey, path, probTimeForFile, effectiveTimeData, nIter, fileKey }) {
  let yData;
  if (typeof dataset.value !== 'undefined') {
    yData = dataset.value;
  } else if (typeof dataset.toArray === 'function') {
    yData = dataset.toArray();
  }
  if (!yData) return null;

  /* Boxed copy only for the statistics paths; see createPlotlyChart. */
  const normalizedRawData = probTimeForFile ? null : PDFSampler.normalizeDataArray(yData);
  let yArray = normalizedRawData;
  let isProbabilistic = false;
  let ciFromColumns = null;
  let sdomInfo = null;
  let sawProbabilistic = false;
  let sawSDOM = false;
  let colStats = null;

  // ── Probabilistic time: extract the selected iteration's y values ──
  // Y-data layout: flat[t_i * maxLen + k] = y at time step t_i for iteration k.
  if (probTimeForFile) {
    const { iterIdx, maxLen, effectiveTimeData: ptTimeData } = probTimeForFile;
    const iterLen = ptTimeData.length;
    yArray = [];
    for (let t = 0; t < iterLen; t++) {
      yArray.push(PDFSampler.toNumber(yData[t * maxLen + iterIdx]));
    }
  } else {
    // ── Regular (non prob-time) path ─────────────────────────────────
    colStats = getColumnStatisticsSeries(dataset, normalizedRawData, effectiveTimeData);
    if (colStats && Array.isArray(colStats.meanSeries)) {
      yArray = colStats.meanSeries;
      if (Array.isArray(colStats.p5Series) && Array.isArray(colStats.p95Series)) {
        sawProbabilistic = true;
        ciFromColumns = { p5: colStats.p5Series, p95: colStats.p95Series };
      }
      if (nIter && nIter > 1 && Array.isArray(colStats.sigmaSeries)) {
        const sqrtN = Math.sqrt(nIter);
        sdomInfo = {
          meanSeries: colStats.meanSeries,
          lower: colStats.meanSeries.map((mean, idx) => {
            const sigma = colStats.sigmaSeries[idx];
            if (mean === null || sigma === null) return null;
            const sdom = PDFSampler.toNumber(sigma) / sqrtN;
            return isFinite(sdom) ? mean - sdom : null;
          }),
          upper: colStats.meanSeries.map((mean, idx) => {
            const sigma = colStats.sigmaSeries[idx];
            if (mean === null || sigma === null) return null;
            const sdom = PDFSampler.toNumber(sigma) / sqrtN;
            return isFinite(sdom) ? mean + sdom : null;
          })
        };
        sawSDOM = true;
      }
    }
    // Handle probabilistic data
    if (!colStats && checkIsProbabilistic(dataset)) {
      isProbabilistic = true;
      sawProbabilistic = true;
      yArray = computeProbabilisticMean(yArray, effectiveTimeData, getRealizationStride(dataset, normalizedRawData.length, effectiveTimeData.length, `${path}/${datasetKey}`));
    }
    if (!isProbabilistic) {
      sdomInfo = sdomInfo || getDatasetAttributeSDOM(dataset, effectiveTimeData, nIter);
      if (sdomInfo && Array.isArray(sdomInfo.meanSeries)) {
        yArray = sdomInfo.meanSeries;
        sawSDOM = true;
      }
    } else if (nIter && nIter > 1) {
      sawSDOM = true;
    }
  }

  const minLength = Math.min(effectiveTimeData.length, yArray.length);
  const datasetPath = `${path}/${datasetKey}`;
  const timePath = loadedFiles[fileKey] ? timePathFor(loadedFiles[fileKey], path) : null;
  const py = probTimeForFile
    ? pyProbTimeRecipe({ fileKey, path: datasetPath, stride: probTimeForFile.maxLen, k: probTimeForFile.iterIdx, n: minLength, timePath })
    : pySeriesRecipe({
      fileKey, path: datasetPath, timeLength: effectiveTimeData.length, n: minLength,
      colStats,
      probabilistic: isProbabilistic, rawLength: normalizedRawData.length,
      shapeStride: isProbabilistic ? getRealizationStride(dataset, normalizedRawData.length, effectiveTimeData.length, datasetPath) : null,
      sdomInfo, nIter, timePath
    });
  return {
    normalizedRawData,
    minLength,
    trimmedTimeData: effectiveTimeData.slice(0, minLength),
    trimmedYData: yArray.slice(0, minLength),
    isProbabilistic,
    ciFromColumns,
    sdomInfo,
    sawProbabilistic,
    sawSDOM,
    py
  };
}

/**
 * Fold one dataset's series into the running per-file total.
 *
 * Mutates totalDataByFile, which is how the original loop worked: the total is
 * accumulated dataset by dataset rather than summed at the end, and the
 * probabilistic branch depends on this dataset's array already having been
 * pushed. Call it before building the trace, as the loop always did.
 */
function accumulateRadionuclideTotal({ totalDataByFile, fileKey, nIter, series, dataset, datasetKey, path, effectiveTimeData }) {
  const { trimmedTimeData, trimmedYData, normalizedRawData, isProbabilistic } = series;
  if (!totalDataByFile[fileKey]) {
    totalDataByFile[fileKey] = {
      timeData: trimmedTimeData,
      dataArrays: [],
      probabilisticSlices: null,
      nIter
    };
  }
  totalDataByFile[fileKey].dataArrays.push(trimmedYData);
  if (!totalDataByFile[fileKey].pyParts) totalDataByFile[fileKey].pyParts = [];
  totalDataByFile[fileKey].pyParts.push({
    py: series.py,
    n: trimmedYData.length,
    gaps: pySeriesHasGaps(series.py),
    // The realisations it adds to the total's, as toProbabilisticTimeSlices reads them
    // (a stride of null: none, and it adds nothing to them).
    real: isProbabilistic ? {
      file: fileKey, path: `${path}/${datasetKey}`, n: trimmedTimeData.length,
      stride: resolveStride(normalizedRawData.length, trimmedTimeData.length,
        getRealizationStride(dataset, normalizedRawData.length, effectiveTimeData.length, `${path}/${datasetKey}`))
    } : null
  });
  if (!totalDataByFile[fileKey].unit) totalDataByFile[fileKey].unit = unitAttrOf(dataset);
  if (isProbabilistic) {
    const datasetSlices = toProbabilisticTimeSlices(normalizedRawData, trimmedTimeData,
      getRealizationStride(dataset, normalizedRawData.length, effectiveTimeData.length, `${path}/${datasetKey}`));
    if (datasetSlices) {
      if (!totalDataByFile[fileKey].probabilisticSlices) {
        totalDataByFile[fileKey].probabilisticSlices = datasetSlices.map((values, idx) => {
          const deterministicBase = totalDataByFile[fileKey].dataArrays.length > 1
            ? totalDataByFile[fileKey].dataArrays
                .slice(0, totalDataByFile[fileKey].dataArrays.length - 1)
                .reduce((sum, arr) => sum + (arr[idx] || 0), 0)
            : 0;
          return values.map(v => v + deterministicBase);
        });
      } else {
        const totalSlices = totalDataByFile[fileKey].probabilisticSlices;
        const compatible = totalSlices.length === datasetSlices.length
          && totalSlices.every((values, idx) => values.length === datasetSlices[idx].length);
        if (compatible) {
          for (let t = 0; t < totalSlices.length; t++) {
            for (let r = 0; r < totalSlices[t].length; r++) {
              totalSlices[t][r] += datasetSlices[t][r];
            }
          }
        } else {
          totalDataByFile[fileKey].probabilisticSlices = null;
        }
      }
    }
  } else if (totalDataByFile[fileKey].probabilisticSlices) {
    const totalSlices = totalDataByFile[fileKey].probabilisticSlices;
    for (let t = 0; t < Math.min(totalSlices.length, trimmedYData.length); t++) {
      for (let r = 0; r < totalSlices[t].length; r++) {
        totalSlices[t][r] += trimmedYData[t];
      }
    }
  }
}

/**
 * The Total a group of statistics carries itself: the _total_ saved with the
 * radionuclides of a summed (SFR) result file, their sum with the same columns
 * (mean, sigma, 5 %, 95 %), taken over the sums of each iteration. Without it
 * the Total adds up the radionuclides' lines, their means, and has no band: a
 * percentile or a sigma of a sum is not the sum of theirs.
 *
 * @returns {Object|null} computeRadionuclideSeries's series of _total_, or null
 *   when the group has no _total_ with 5 % and 95 % columns
 */
function savedTotalSeries({ group, path, effectiveTimeData, nIter, fileKey }) {
  let dataset = null;
  try {
    if (typeof group.keys !== 'function' || !Array.from(group.keys()).includes('_total_')) return null;
    dataset = group.get('_total_');
  } catch (e) {
    ignoreFailure('savedTotalSeries', e);
    return null;
  }
  if (!dataset || String(dataset.type).toLowerCase() !== 'dataset') return null;
  const series = computeRadionuclideSeries({
    dataset, datasetKey: '_total_', path, probTimeForFile: null, effectiveTimeData, nIter, fileKey
  });
  return series && series.ciFromColumns ? series : null;
}

/** A dataset's unit attribute (or its group's) as text, or '' when neither has one. */
function unitAttrOf(node) {
  try {
    const unit = node ? getAttrOrGroup(node, 'unit') : undefined;
    return unit === undefined || unit === null ? '' : String(unit);
  } catch (_) {
    return '';
  }
}

/**
 * Say on a trace which file and unit its values are from. The chart does not
 * need them; the Excel export (rb-chart-excel.js) writes them over the
 * trace's column, and a chart can mix both.
 */
function markTraceSource(trace, fileKey, dataset) {
  trace._fileKey = fileKey;
  trace._unit = unitAttrOf(dataset);
}

/**
 * Turn a computed series into the Plotly trace.
 *
 * The underscore-prefixed fields are read back later by the CI, SDOM and
 * iteration toggles, which recompute bands from the raw data rather than
 * asking the file again.
 */
function buildRadionuclideTrace({ series, dataset, datasetKey, path, fileKey, enabledFiles, nIter, effectiveTimeData }) {
  const { trimmedTimeData, trimmedYData, normalizedRawData, minLength,
          isProbabilistic, ciFromColumns, sdomInfo } = series;

  // Get line style for this radionuclide
  const lineStyle = getLineStyle(datasetKey);
  let traceName = datasetKey;
  let lineWidth = lineStyle.width;
  if (enabledFiles.length > 1 && enabledFiles.indexOf(fileKey) > 0) {
    traceName = `${datasetKey} (${filenameDiff(enabledFiles[0], fileKey)})`;
    lineWidth = lineWidth / 2;
  }
  const traceObj = ChartService.timeSeriesTrace({ x: trimmedTimeData, y: trimmedYData, name: traceName, line: { color: chartLineColor(lineStyle.color), dash: lineStyle.dash, width: lineWidth }, _datasetKey: datasetKey });
  traceObj._py = series.py;
  traceObj._isProbabilistic = isProbabilistic || !!ciFromColumns;
  markTraceSource(traceObj, fileKey, dataset);
  if (isProbabilistic) {
    // Store raw data and time data on the trace for CI computation
    traceObj._rawData = normalizedRawData;
    traceObj._timeData = trimmedTimeData;
    traceObj._numRealizations = getRealizationStride(dataset, normalizedRawData.length, effectiveTimeData.length, `${path}/${datasetKey}`);
    if (nIter && nIter > 1) {
      traceObj._nIter = nIter;
    }
  } else if (ciFromColumns) {
    traceObj._ciP5 = ciFromColumns.p5.slice(0, minLength);
    traceObj._ciP95 = ciFromColumns.p95.slice(0, minLength);
    traceObj._timeData = trimmedTimeData;
  }
  if (sdomInfo) {
    traceObj._sdomLower = sdomInfo.lower.slice(0, minLength);
    traceObj._sdomUpper = sdomInfo.upper.slice(0, minLength);
    traceObj._timeData = trimmedTimeData;
  }
  return traceObj;
}

/**
 * Format a ratio value to a display string (3 significant digits).
 * @param {number} ratio
 * @returns {string}
 */
function formatRatio(ratio) {
  if (ratio === 0 || !isFinite(ratio)) return ratio.toString();
  return ratio.toPrecision(3);
}


/**
 * Add one "Total" trace per file, at the top of that file's legend group.
 *
 * Split out of createRadionuclidesChart. The total is the sum of every
 * radionuclide already collected for the file, and it is spliced in rather
 * than appended so it sits above the traces it sums. The splices run in
 * reverse file order, so the recorded start index of each earlier group is
 * still valid when its turn comes.
 *
 * Mutates ctx.traces, as the original block did.
 *
 * @param {Object} ctx - see the destructuring below
 * @returns {boolean} whether any total carried enough realizations for SDOM,
 *   for the caller to fold into its own flag
 */
function insertTotalTraces(ctx) {
  const { traces, totalDataByFile, enabledFiles, fileTraceStartIndex, hasTotalSubNode,
          showRatioChecked, primaryFile, secondaryFile } = ctx;
  let sawSDOM = false;
  const showTotalCheckbox = getElement('showTotal');
  if (!hasTotalSubNode && showTotalCheckbox && showTotalCheckbox.checked) {
    // Compute total per file and collect total max values for ratio
    const totalMaxByFile = {}; // { fileKey: maxTotalValue }
    const totalTracesByFile = {}; // { fileKey: traceObject }
    for (const fileKey of Object.keys(totalDataByFile)) {
      const fileData = totalDataByFile[fileKey];
      if (fileData.dataArrays.length > 0) {
        // The total the group carries itself, with its bands (savedTotalSeries),
        // or else the sum of the radionuclides' lines
        const saved = fileData.saved || null;
        const timeData = saved ? saved.trimmedTimeData : fileData.timeData;
        let totalY;
        if (saved) {
          totalY = saved.trimmedYData.slice();
        } else {
          totalY = new Array(timeData.length).fill(0);
          // Sum all data arrays
          for (const dataArray of fileData.dataArrays) {
            for (let i = 0; i < Math.min(dataArray.length, totalY.length); i++) {
              totalY[i] += dataArray[i];
            }
          }
        }

        totalMaxByFile[fileKey] = totalY.reduce((m, v) => v > m ? v : m, -Infinity);

        let traceName = 'Total';
        let lineWidth = 2;
        
        if (enabledFiles.length > 1 && enabledFiles.indexOf(fileKey) > 0) {
          traceName = `Total (${filenameDiff(enabledFiles[0], fileKey)})`;
          lineWidth = 1;
        }
        
        totalTracesByFile[fileKey] = {
          x: timeData,
          y: totalY,
          mode: 'lines',
          name: traceName,
          line: {
            // black, or the text's colour on a dark chart (chartLineColor)
            color: chartLineColor('#000000'),
            dash: 'solid',
            width: lineWidth
          },
          type: 'scatter',
          _datasetKey: '__total__',
          _fileKey: fileKey,
          _unit: fileData.unit || '',
          _py: saved ? saved.py : pyTotalRecipe({ parts: fileData.pyParts || [], n: timeData.length, nIter: fileData.nIter })
        };

        if (saved) {
          // Its CI and SEM bands from its columns, as a radionuclide's (buildRadionuclideTrace)
          const totalTrace = totalTracesByFile[fileKey];
          totalTrace._isProbabilistic = true;
          totalTrace._ciP5 = saved.ciFromColumns.p5.slice(0, saved.minLength);
          totalTrace._ciP95 = saved.ciFromColumns.p95.slice(0, saved.minLength);
          totalTrace._timeData = timeData;
          if (saved.sdomInfo) {
            totalTrace._sdomLower = saved.sdomInfo.lower.slice(0, saved.minLength);
            totalTrace._sdomUpper = saved.sdomInfo.upper.slice(0, saved.minLength);
            sawSDOM = true;
          }
        } else if (fileData.probabilisticSlices) {
          totalTracesByFile[fileKey]._isProbabilistic = true;
          totalTracesByFile[fileKey]._rawData = fileData.probabilisticSlices;
          totalTracesByFile[fileKey]._timeData = timeData;
          if (fileData.nIter && fileData.nIter > 1) {
            totalTracesByFile[fileKey]._nIter = fileData.nIter;
            sawSDOM = true;
          }
        }
      }
    }

    // If Show Ratio is checked, append ratio to the primary Total trace name
    if (showRatioChecked && secondaryFile) {
      const t = totalTracesByFile[primaryFile];
      if (t && t.name === 'Total') {
        const maxPrimary = totalMaxByFile[primaryFile];
        const maxSecondary = totalMaxByFile[secondaryFile];
        if (maxSecondary != null && maxSecondary !== 0) {
          t.name = `Total (${formatRatio(maxPrimary / maxSecondary)})`;
        } else if (maxSecondary === 0 && maxPrimary > 0) {
          t.name = `Total (∞)`;
        }
      }
    }

    // Insert each total trace at the beginning of its file's group.
    // Process files in reverse order so earlier splice positions stay valid.
    const filesWithTotals = enabledFiles.filter(fk => totalTracesByFile[fk]);
    for (let i = filesWithTotals.length - 1; i >= 0; i--) {
      const fk = filesWithTotals[i];
      const insertIdx = fileTraceStartIndex[fk] != null ? fileTraceStartIndex[fk] : traces.length;
      traces.splice(insertIdx, 0, totalTracesByFile[fk]);
    }
  }
  return sawSDOM;
}

/**
 * The groups a radionuclides chart draws, and from which files: the one
 * selected, or each of several selected together (selectedGroups), which get
 * a panel apiece. A group picked in one file's tree is drawn from that file
 * alone, which is what lets two panels compare one group across two files; in
 * the merged trees it is drawn from every enabled file, as a single group is.
 *
 * @param {string} path - The group the chart was asked for
 * @returns {{path: string, fileKey: string|null, files: string[]}[]}
 */
function radionuclidePanels(path) {
  const several = selectedIsRadionuclidesGroup && selectedGroups.length > 1
    && selectedGroups.some(g => g.path === path);
  if (!several) return [{ path, fileKey: null, files: getEffectiveFiles() }];
  const enabled = getEnabledFiles();
  return selectedGroups.map(g => ({
    path: g.path,
    fileKey: g.fileKey,
    files: g.fileKey ? (enabled.includes(g.fileKey) ? [g.fileKey] : []) : enabled
  }));
}

/** A group's unit, from the first of its files that says one. */
function groupUnitOf(panel) {
  for (const fk of panel.files) {
    const file = loadedFiles[fk];
    if (!file || !checkDatasetExistsInFile(file, panel.path)) continue;
    const unit = getAttr(FileService.get(file, panel.path), 'unit');
    if (unit !== undefined && unit !== null && String(unit) !== '') return String(unit);
  }
  return '';
}

/** What each panel is called: its group, and its file when that is one of several. */
function panelLabels(panels) {
  const files = getEnabledFiles().length;
  return panels.map(p => (p.fileKey && files > 1 ? `${p.path} (${p.fileKey})` : p.path));
}

/**
 * The traces of one radionuclides group drawn from `enabledFiles`: a line per
 * member, the totals when Show Total is on and the ratios when Show Ratio is.
 *
 * Split out of createRadionuclidesChart so that several groups can be drawn
 * together (renderRadionuclidePanels). What is found about the files on the
 * way -- probabilistic data and time, the background sources -- goes into
 * `shared`, one object across all the groups drawn. The controls that depend
 * on this one group are the caller's to set, from what it returns.
 *
 * @param {string} path - The group
 * @param {string[]} enabledFiles - The files to draw it from
 * @param {Object} shared - See createRadionuclidesChart
 * @param {{selectedIterIdx: number, ratio: boolean}} opts - `ratio` false leaves
 *   Show Ratio out, which has no one place to go on a chart of several groups
 * @returns {Promise<{traces: Object[], hasTotalSubNode: boolean,
 *   secondaryHasTraces: boolean, showRatioChecked: boolean}>}
 */
async function collectRadionuclideGroup(path, enabledFiles, shared, { selectedIterIdx, ratio }) {
  const traces = [];
  const hasTwoFiles = enabledFiles.length === 2;
  // Store data for computing total
  const totalDataByFile = {};
  // Track the starting index of each file's traces in the traces array
  const fileTraceStartIndex = {};
  let hasTotalSubNode = false;

  // Build traces for each file and each radionuclide
  for (const fileKey of enabledFiles) {
    const file = loadedFiles[fileKey];
    if (shared.nIterByFile[fileKey] === undefined) {
      shared.nIterByFile[fileKey] = getRootNIter(file);
    }
    const nIter = shared.nIterByFile[fileKey];
    
    // Record where this file's traces begin
    fileTraceStartIndex[fileKey] = traces.length;
    
    if (!checkDatasetExistsInFile(file, path)) {
      continue;
    }
    
    try {
      const group = FileService.get(file, path);
      if (!group || group.type.toLowerCase() !== 'group') {
        continue;
      }
      
      const timeData = getTimeData(file, path);
      if (!timeData) {
        kvotWarn(`No /time dataset found in ${fileKey}`);
        continue;
      }

      // Resolve probabilistic time matrix: if /time is a [nIter × maxLen] matrix,
      // extract the selected iteration's time series so all downstream code works
      // with a plain 1-D time array of the correct length.
      let probTimeForFile = null;
      if (checkTimeProbabilistic(file, path)) {
        const timeMatrix = getProbabilisticTimeMatrix(file, path);
        if (!timeMatrix) {
          kvotWarn(`Could not read probabilistic time matrix in ${fileKey}`);
          continue;
        }
        shared.hasProbTime = true;
        if (timeMatrix.nIter > shared.probTimeIterMax) shared.probTimeIterMax = timeMatrix.nIter;
        const iterIdx  = Math.min(selectedIterIdx, timeMatrix.nIter - 1);
        const timeRow  = timeMatrix.matrix[iterIdx];
        const iterLen  = timeMatrix.iterLengths[iterIdx];
        probTimeForFile = {
          effectiveTimeData: timeRow.slice(0, iterLen),
          iterIdx,
          maxLen: timeMatrix.maxLen,
          nIter:  timeMatrix.nIter,
        };
      }
      const effectiveTimeData = probTimeForFile ? probTimeForFile.effectiveTimeData : timeData;

      if (shared.backgroundSourceOptions.length === 1) {
        shared.backgroundSourceOptions = collectBackgroundSourceOptions(file, group, path);
        if (!shared.backgroundSourceOptions.some(option => option.value === shared.backgroundSourceValue)) {
          shared.backgroundSourceValue = '__none__';
        }
        selectedBackgroundOverlaySource = shared.backgroundSourceValue;
        populateBackgroundSelector(shared.backgroundSourceOptions, shared.backgroundSourceValue);
        setBackgroundSelectorVisible(shared.backgroundSourceOptions.length > 1);
      }

      if (!shared.indexBackgroundSegments.length && shared.backgroundSourceValue !== '__none__') {
        shared.indexBackgroundSegments = collectIndexBackgroundSegments(file, shared.backgroundSourceValue, timeData);
      }
      
      let datasetKeys = [];
      try {
        if (typeof group.keys === 'function') {
          datasetKeys = Array.from(group.keys()).filter(isVisibleGroupEndpoint);
        }
      } catch (e) {
        console.error('Error getting dataset keys:', e);
        continue;
      }
      if (datasetKeys.includes('Total')) hasTotalSubNode = true;
      
      for (const datasetKey of datasetKeys) {
        try {
          const dataset = group.get(datasetKey);
          if (!dataset || dataset.type.toLowerCase() !== 'dataset') {
            continue;
          }
          const series = computeRadionuclideSeries({
            dataset, datasetKey, path, probTimeForFile, effectiveTimeData, nIter, fileKey
          });
          if (series) {
            // Both flags are only ever raised, never cleared, so folding the
            // per-dataset answer in with || matches the original assignments.
            shared.hasProbabilistic = shared.hasProbabilistic || series.sawProbabilistic;
            shared.hasSDOM = shared.hasSDOM || series.sawSDOM;
            accumulateRadionuclideTotal({
              totalDataByFile, fileKey, nIter, series,
              dataset, datasetKey, path, effectiveTimeData
            });
            traces.push(buildRadionuclideTrace({
              series, dataset, datasetKey, path, fileKey, enabledFiles, nIter, effectiveTimeData
            }));
          }
          // Yield to browser for UI update after each dataset
          await Promise.resolve();
        } catch (e) {
          console.error(`Error creating trace for ${datasetKey} in ${fileKey}:`, e);
        }
      }
      // A group of statistics may carry its own total, for the Total trace (savedTotalSeries)
      if (!probTimeForFile && totalDataByFile[fileKey] && !totalDataByFile[fileKey].probabilisticSlices) {
        const saved = savedTotalSeries({ group, path, effectiveTimeData, nIter, fileKey });
        if (saved) totalDataByFile[fileKey].saved = saved;
      }
    } catch (e) {
      console.error(`Error processing group for ${fileKey}:`, e);
    }
  }

  // Whether "Show Ratio" has anything to compare: both files contributed data.
  let secondaryHasTraces = false;
  if (hasTwoFiles) {
    const secondaryFile = enabledFiles[1];
    const secondaryStart = fileTraceStartIndex[secondaryFile] != null ? fileTraceStartIndex[secondaryFile] : traces.length;
    secondaryHasTraces = secondaryStart < traces.length;
  }

  // Collect max values per radionuclide per file (needed for ratio display)
  const showRatioCheckbox = getElement('showRatio');
  const showRatioChecked = ratio && hasTwoFiles && showRatioCheckbox && showRatioCheckbox.checked;
  const maxByFileAndName = {}; // { datasetKey: { fileKey: maxVal } }
  if (showRatioChecked) {
    for (const fileKey of enabledFiles) {
      const fileData = totalDataByFile[fileKey];
      if (!fileData) continue;
      const file = loadedFiles[fileKey];
      const group = FileService.get(file, path);
      let datasetKeys = [];
      try {
        if (typeof group.keys === 'function') {
          datasetKeys = Array.from(group.keys()).filter(isVisibleGroupEndpoint);
        }
      } catch (e) { ignoreFailure('toProbabilisticTimeSlices', e); }
      // Match datasetKeys to dataArrays by index
      for (let i = 0; i < datasetKeys.length && i < fileData.dataArrays.length; i++) {
        const key = datasetKeys[i];
        const arr = fileData.dataArrays[i];
        const maxVal = arr.reduce((m, v) => v > m ? v : m, -Infinity);
        if (!maxByFileAndName[key]) maxByFileAndName[key] = {};
        maxByFileAndName[key][fileKey] = maxVal;
      }
    }
  }

  const primaryFile = enabledFiles[0];
  const secondaryFile = hasTwoFiles ? enabledFiles[1] : null;


  // Add total traces, each at the top of its corresponding file's group in the legend
  if (insertTotalTraces({
    traces, totalDataByFile, enabledFiles, fileTraceStartIndex, hasTotalSubNode,
    showRatioChecked, primaryFile, secondaryFile
  })) shared.hasSDOM = true;

  // Update thick-line trace names with ratio of max values if "Show Ratio" is checked
  if (showRatioChecked) {
    for (const trace of traces) {
      // Thick-line traces are those from the primary file (no fileKey suffix, not Total)
      for (const datasetKey of Object.keys(maxByFileAndName)) {
        if (trace.name === datasetKey) {
          const maxPrimary = maxByFileAndName[datasetKey][primaryFile];
          const maxSecondary = maxByFileAndName[datasetKey][secondaryFile];
          if (maxSecondary != null && maxSecondary !== 0) {
            trace.name = `${datasetKey} (${formatRatio(maxPrimary / maxSecondary)})`;
          } else if (maxSecondary === 0 && maxPrimary > 0) {
            trace.name = `${datasetKey} (∞)`;
          }
          break;
        }
      }
    }
    
    // Hide thin-line (secondary file) traces from legend — keep them visible in chart.
    // Secondary file traces have halved line widths compared to primary ones.
    for (const trace of traces) {
      const w = trace.line && trace.line.width;
      // Thick (primary) traces have width >= 2, thin (secondary) have width < 2
      // Total traces: primary=2, secondary=1. Radionuclide traces: primary=original, secondary=original/2.
      // We keep ratio-annotated traces and primary Total in the legend.
      if (w != null && w < 2) {
        trace.showlegend = false;
        trace._hiddenFromLegend = true; // preserve across dynamic legend updates
      }
    }
  }

  return { traces, hasTotalSubNode, secondaryHasTraces, showRatioChecked };
}

async function createRadionuclidesChart(path, savedAxisState) {
  // As createPlotlyChart: a toggle's redraw keeps the preset selected.
  if (!_axesLocked && !savedAxisState) resetPresetDropdown();
  const plotDiv = getElement('plotlyChart');
  const chartContainer = getElement('plotlyChartContainer');
  showChartLoading(chartContainer);
  let wasCIChecked = false;
  let wasSDOMChecked = false;
  let backgroundSourceValue = selectedBackgroundOverlaySource || '__none__';
  try {
    const ciCheckbox = getElement('showCI');
    if (ciCheckbox) {
      wasCIChecked = !!ciCheckbox.checked;
    }
    const sdomCheckbox = getElement('showSDOM');
    if (sdomCheckbox) {
      wasSDOMChecked = !!sdomCheckbox.checked;
    }
    const backgroundSelect = getElement('backgroundSourceSelect');
    if (backgroundSelect && backgroundSelect.value) {
      backgroundSourceValue = backgroundSelect.value;
    }
  } catch (e) { ignoreFailure('createRadionuclidesChart', e); }
  try {
  if (plotDiv) plotDiv.innerHTML = '';
  // Yield to browser for immediate UI update before heavy processing (cross-browser)
  await new Promise(requestAnimationFrame);
  await new Promise(resolve => setTimeout(resolve, 0));
  // Show "Show Total" checkbox for radionuclides groups (suppressed if a "Total" sub-node already exists)
  setShowTotalVisible(true);
  setShowMaxVisible(true);
  setShowCIVisible(false);
  setShowSDOMVisible(false);
  setBackgroundSelectorVisible(false);
  setIterationSelectorVisible(false);
  populateBackgroundSelector([{ value: '__none__', label: 'No background' }], '__none__');
  
  // One group, or several drawn a panel each: see radionuclidePanels.
  const panels = radionuclidePanels(path);

  // Determine the currently-selected iteration index (0-based, default 0)
  const _iterInputEarly = getElement('showIterNum');
  const _selectedIterNum = (_iterInputEarly && _iterInputEarly.value) ? parseInt(_iterInputEarly.value, 10) : 1;
  const _selectedIterIdx = (isFinite(_selectedIterNum) && _selectedIterNum >= 1) ? _selectedIterNum - 1 : 0;

  // Show "Show Ratio" checkbox only when exactly 2 files are enabled (thick + thin lines)
  // and secondary file has data for this path — will be set after building traces
  setShowRatioVisible(false);

  // Several groups can also be drawn in one chart, thick and thin, but only
  // while no files are combined: intersect and union already draw a second
  // file thin, and a thin line cannot say both "the other file" and "the
  // other group".
  const overlayOffered = panels.length > 1 && !isIntersectMode() && !isUnionMode();
  setOverlayGroupsVisible(overlayOffered);
  const overlay = overlayOffered && !!getElement('overlayGroups')?.checked;

  // What every group drawn adds to: the iterations per file, whether any file
  // has probabilistic data or a probabilistic /time, and the background
  // sources, which are read from the first group that offers them.
  const shared = {
    nIterByFile: {},
    hasProbTime: false,
    probTimeIterMax: 0,
    hasProbabilistic: false,
    hasSDOM: false,
    backgroundSourceOptions: [{ value: '__none__', label: 'No background' }],
    backgroundSourceValue,
    indexBackgroundSegments: [],
  };

  let timeUnit = '';
  if (panels[0].files.length > 0) {
    const firstFile = loadedFiles[panels[0].files[0]];
    timeUnit = getTimeUnit(firstFile, panels[0].path);
  }

  const built = [];
  for (const panel of panels) {
    built.push(await collectRadionuclideGroup(panel.path, panel.files, shared,
      { selectedIterIdx: _selectedIterIdx, ratio: panels.length === 1 }));
  }

  if (panels.length === 1) {
    const { traces, hasTotalSubNode, secondaryHasTraces, showRatioChecked } = built[0];
    const enabledFiles = panels[0].files;
    // Hide "Show Total" if a "Total" sub-node already exists in the group
    if (hasTotalSubNode) setShowTotalVisible(false);
    // Show "Show Ratio" only if both files contributed data
    if (enabledFiles.length === 2) setShowRatioVisible(secondaryHasTraces);
    // Hide "Show Max" when ratio is active
    setShowMaxVisible(!showRatioChecked);
    renderRadionuclidesChart({
      traces, path, enabledFiles, chartContainer, savedAxisState,
      hasProbabilistic: shared.hasProbabilistic, hasProbTime: shared.hasProbTime,
      hasSDOM: shared.hasSDOM, probTimeIterMax: shared.probTimeIterMax, showRatioChecked,
      backgroundSourceOptions: shared.backgroundSourceOptions,
      backgroundSourceValue: shared.backgroundSourceValue,
      indexBackgroundSegments: shared.indexBackgroundSegments,
      timeUnit, yAxisName: path.split('/').pop(), wasCIChecked, wasSDOMChecked
    });
  } else if (overlay) {
    const traces = overlayRadionuclideGroups(built, panels);
    setShowTotalVisible(built.some(b => !b.hasTotalSubNode));
    // Show Ratio compares two groups as it compares two files: the first
    // group's maximum over the second's, in the thick line's name.
    const secondaryHasTraces = built.length === 2 && built[1].traces.length > 0;
    setShowRatioVisible(secondaryHasTraces);
    const showRatioChecked = secondaryHasTraces && !!getElement('showRatio')?.checked;
    if (showRatioChecked) applyGroupRatio(traces);
    setShowMaxVisible(!showRatioChecked);
    // One y axis for all of them. It is named after the group, as a single
    // group's is, when they all have one name (vault_A/total and vault_B/total);
    // otherwise it is a value, in whichever units they are in.
    const units = [...new Set(panels.map(groupUnitOf).filter(Boolean))];
    const names = new Set(panels.map(p => p.path.split('/').pop()));
    const yAxisSpec = names.size > 1 || units.length > 1 ? { name: 'Value', units } : null;
    renderRadionuclidesChart({
      traces, path: panels[0].path, enabledFiles: panels[0].files, chartContainer, savedAxisState,
      hasProbabilistic: shared.hasProbabilistic, hasProbTime: shared.hasProbTime,
      hasSDOM: shared.hasSDOM, probTimeIterMax: shared.probTimeIterMax, showRatioChecked,
      backgroundSourceOptions: shared.backgroundSourceOptions,
      backgroundSourceValue: shared.backgroundSourceValue,
      indexBackgroundSegments: shared.indexBackgroundSegments,
      timeUnit, yAxisName: panels[0].path.split('/').pop(),
      yAxisSpec,
      wasCIChecked, wasSDOMChecked
    });
  } else {
    // Show Total is there while any group has no "Total" of its own. Show Max
    // would write a number per panel into the one legend entry they share.
    setShowTotalVisible(built.some(b => !b.hasTotalSubNode));
    setShowMaxVisible(false);
    renderRadionuclidePanels({
      built, panels, chartContainer, savedAxisState, ...shared, timeUnit,
      wasCIChecked, wasSDOMChecked
    });
  }
  } catch (err) {
    console.error('createRadionuclidesChart failed:', err);
    hideChartLoading(chartContainer);
    setupBackgroundOverlayTooltip(getElement('plotlyChart'), []);
    hideChart();
  }
}

/**
 * What a radionuclides chart does once Plotly has drawn it, with one panel or
 * several: the CI and SEM bands and the realisation it had before it was
 * redrawn, the background sources, and the overlay's tooltip.
 *
 * @param {Object} ctx - The renderer's context
 * @returns {Function} for renderChart to call
 */
function afterRadionuclideRender(ctx) {
  const { hasProbTime, hasProbabilistic, hasSDOM, wasCIChecked, wasSDOMChecked,
          backgroundSourceOptions, backgroundSourceValue, indexBackgroundSegments } = ctx;
  return () => {
    // Mark the chart so toggleShowIteration knows this is a prob-time chart
    if (hasProbTime && currentChartData) {
      currentChartData._isProbTimeChart = true;
    }
    if (hasProbabilistic && !hasProbTime && wasCIChecked) {
      const ciCheckbox = getElement('showCI');
      if (ciCheckbox) {
        ciCheckbox.checked = true;
        toggleShowCI();
      }
    }
    if (hasSDOM && !hasProbTime && wasSDOMChecked) {
      const sdomCheckbox = getElement('showSDOM');
      if (sdomCheckbox) {
        sdomCheckbox.checked = true;
        toggleShowSDOM();
      }
    }
    populateBackgroundSelector(backgroundSourceOptions, backgroundSourceValue);
    setBackgroundSelectorVisible(backgroundSourceOptions.length > 1);
    if (!hasProbTime) {
      const _iterInput = getElement('showIterNum');
      if (_iterInput && _iterInput.value && parseInt(_iterInput.value, 10) >= 1) {
        toggleShowIteration();
      }
    }
    setupBackgroundOverlayTooltip(getElement('plotlyChart'), indexBackgroundSegments);
  };
}

/**
 * Draw the radionuclides chart once its traces exist.
 *
 * Split out of createRadionuclidesChart, which ran to 660 lines. Everything
 * here is presentation: which controls to show for the data that was found,
 * the axis titles, the Plotly call and what to do when there is nothing to
 * draw. Nothing in it decides what the traces are.
 *
 * It takes a context object rather than twenty arguments, which is what the
 * split actually costs - the block reads that many values from the function
 * it used to sit inside.
 *
 * @param {Object} ctx - see the destructuring below for the fields used
 */
function renderRadionuclidesChart(ctx) {
  const {
    traces, path, enabledFiles, chartContainer, savedAxisState, hasProbabilistic,
    hasProbTime, hasSDOM, probTimeIterMax, showRatioChecked, backgroundSourceOptions,
    backgroundSourceValue, indexBackgroundSegments, timeUnit, yAxisName,
    wasCIChecked, wasSDOMChecked
  } = ctx;

  // Written and read only below, from the group's 'unit' attribute. It was a
  // let in the calling function, which never reads it back.
  let yAxisUnit = '';

  // Render chart if we have traces
  if (traces.length > 0) {
    // Show CI / SDOM controls only for regular (non prob-time) probabilistic data
    setShowCIVisible(hasProbabilistic && !hasProbTime);
    setShowSDOMVisible(hasSDOM && !hasProbTime);
    // Iteration selector: prob-time charts always show it
    const _regularIterMax = traces.filter(t => t._numRealizations).reduce((m, t) => Math.max(m, t._numRealizations), 0);
    const _iterMax = hasProbTime ? probTimeIterMax : _regularIterMax;
    setIterationSelectorVisible(_iterMax > 0);
    if (_iterMax > 0) setIterationSelectorMax(_iterMax);
    populateBackgroundSelector(backgroundSourceOptions, backgroundSourceValue);
    setBackgroundSelectorVisible(backgroundSourceOptions.length > 1);

    // In the units the axes show, with their prefixes; Show Max's too.
    const exp = axisExponents();
    inAxisUnits(traces, exp);
    const segments = segmentsInAxisUnits(indexBackgroundSegments, exp.x);

    // Annotate legend with max values if "Show Max" is checked and ratio is not active
    if (!showRatioChecked) {
      const showMaxCb = getElement('showMax');
      if (showMaxCb && showMaxCb.checked) {
        annotateTracesWithMax(traces);
      }
    }

    // Get unit from group
    const firstFile = loadedFiles[enabledFiles[0]];
    try {
      const group = firstFile.get(path);
      if (group && group.attrs && typeof group.attrs === 'object') {
        for (const attrName in group.attrs) {
          if (attrName === 'unit') {
            const attrObj = group.attrs[attrName];
            if (attrObj && attrObj.value !== null && typeof attrObj.value !== 'undefined') {
              yAxisUnit = attrObj.value;
            }
          }
        }
      }
    } catch (e) {
      kvotWarn('Could not read unit from group:', e);
    }
    
    const { xScale, yScale } = getChartScales();
    const titles = {
      xaxis: { name: 'Time', units: timeUnit ? [timeUnit] : [] },
      yaxis: ctx.yAxisSpec || { name: yAxisName, units: yAxisUnit ? [yAxisUnit] : [] }
    };

    const layout = ChartService.createBaseLayout({
      title: path,
      xAxisTitle: axisTitle(titles.xaxis, exp.x),
      yAxisTitle: axisTitle(titles.yaxis, exp.y),
      xScale,
      yScale
    });

    if (segments.length) {
      layout.shapes = (layout.shapes || [])
        .concat(backgroundRectShapes(segments, traces, xScale));
    }

    // Preserve axis ranges when toggling controls (Show Total, Show Ratio)
    applyAxisState(layout, savedAxisState);
    _applyLockedAxes(layout);

    renderChart(traces, layout, path, afterRadionuclideRender({ ...ctx, indexBackgroundSegments: segments }),
      { exp, titles });
  } else {
    hideChartLoading(chartContainer);
    setupBackgroundOverlayTooltip(getElement('plotlyChart'), []);
    hideChart();
  }
}


/**
 * What tells group `other` apart from group `first` in a line's name: the
 * part of its path that differs -- `vault_B` for /biosphere/vault_B/mire/total
 * beside /biosphere/vault_A/mire/total -- and its file, when that differs too.
 *
 * @param {{path: string, files: string[]}} first
 * @param {{path: string, files: string[]}} other
 * @returns {string}
 */
function groupSuffix(first, other) {
  const a = first.path.split('/').filter(Boolean);
  const b = other.path.split('/').filter(Boolean);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head
    && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const parts = [];
  const middle = b.slice(head, b.length - tail).join('/');
  if (middle) parts.push(middle);
  const fa = first.files[0];
  const fb = other.files[0];
  if (fa && fb && fa !== fb) parts.push(filenameDiff(fa, fb));
  return parts.join(', ') || other.path;
}

/**
 * Several radionuclides groups in one chart, the way intersect and union draw
 * several files: the first group's lines as its own chart draws them, and every
 * other group's at half the width, named with what tells it apart
 * (groupSuffix). The colour and dash stay the member's.
 *
 * @param {Object[]} built - From collectRadionuclideGroup, one per group
 * @param {Object[]} panels - From radionuclidePanels
 * @returns {Object[]} the traces, the first group's first
 */
function overlayRadionuclideGroups(built, panels) {
  const traces = [];
  built.forEach((b, i) => {
    const suffix = i === 0 ? '' : groupSuffix(panels[0], panels[i]);
    for (const t of b.traces) {
      if (i > 0) {
        t.name = `${t.name} (${suffix})`;
        t.line = { ...t.line, width: (t.line?.width ?? 2) / 2 };
      }
      t._groupIndex = i;
      traces.push(t);
    }
  });
  return traces;
}

/**
 * Show Ratio across the two groups of a chart drawn by
 * overlayRadionuclideGroups, as it is across two files: each thick line's
 * name gets the ratio of its maximum to the thin line's of the same member,
 * and the thin lines stay drawn but leave the legend.
 *
 * @param {Object[]} traces - Modified in place
 */
function applyGroupRatio(traces) {
  const maxOf = (t) => (t.y || []).reduce((m, v) => (v > m ? v : m), -Infinity);
  const thin = new Map(traces.filter(t => t._groupIndex === 1).map(t => [t._datasetKey, t]));
  for (const t of traces) {
    if (t._groupIndex === 0) {
      const other = thin.get(t._datasetKey);
      if (!other) continue;
      const a = maxOf(t);
      const b = maxOf(other);
      if (b !== 0 && isFinite(b)) t.name = `${t.name} (${formatRatio(a / b)})`;
      else if (b === 0 && a > 0) t.name = `${t.name} (∞)`;
    } else if (t._groupIndex === 1) {
      t.showlegend = false;
      t._hiddenFromLegend = true; // preserve across dynamic legend updates
    }
  }
}

/**
 * Draw several radionuclides groups as one chart, a panel each, top to bottom
 * in the order they were picked. Each panel is drawn as that group's own chart
 * would be: the same colour and dash for a member, a second file's lines half
 * as wide, a total in black. One time axis runs under all of them.
 *
 * Panels whose groups share a unit share a y axis too (`matches`), with the
 * first panel in that unit: a line can be read against the same line in the
 * next panel, and whatever sets the y axis -- lin/log, a preset, the axes
 * lock, auto range on log -- sets them all through it. Groups in another unit
 * have an axis of their own, since one scale for becquerels and sieverts would
 * be no scale at all.
 * forEveryPanel keeps the types and ticks in step, which Plotly does not do
 * for matched axes, and requires.
 *
 * The legend lists each line once, and clicking it shows or hides that line in
 * every panel (`legendgroup`).
 *
 * @param {Object} ctx - see createRadionuclidesChart
 */
function renderRadionuclidePanels(ctx) {
  const { built, panels, chartContainer, savedAxisState, hasProbabilistic, hasProbTime,
          hasSDOM, probTimeIterMax, timeUnit, backgroundSourceOptions, backgroundSourceValue,
          indexBackgroundSegments } = ctx;
  // A group with nothing to draw from the files enabled has no panel.
  const drawn = panels.map((panel, i) => ({ panel, traces: built[i].traces })).filter(d => d.traces.length > 0);
  if (!drawn.length) {
    hideChartLoading(chartContainer);
    setupBackgroundOverlayTooltip(getElement('plotlyChart'), []);
    hideChart();
    return;
  }

  const units = drawn.map(d => groupUnitOf(d.panel));
  const labels = panelLabels(drawn.map(d => d.panel));
  const traces = [];
  const listed = new Set();
  drawn.forEach((d, i) => {
    const k = i === 0 ? '' : String(i + 1);
    for (const t of d.traces) {
      t.xaxis = 'x' + k;
      t.yaxis = 'y' + k;
      // One legend entry for a line, whichever panels it is in.
      t.legendgroup = t.name;
      if (listed.has(t.name)) {
        t.showlegend = false;
        t._hiddenFromLegend = true;
      } else {
        listed.add(t.name);
      }
      // A name repeats from panel to panel, so an export says whose it is.
      t._exportName = `${labels[i]}: ${t.name}`;
      traces.push(t);
    }
  });

  // Show CI / SDOM controls only for regular (non prob-time) probabilistic data
  setShowCIVisible(hasProbabilistic && !hasProbTime);
  setShowSDOMVisible(hasSDOM && !hasProbTime);
  const regularIterMax = traces.filter(t => t._numRealizations).reduce((m, t) => Math.max(m, t._numRealizations), 0);
  const iterMax = hasProbTime ? probTimeIterMax : regularIterMax;
  setIterationSelectorVisible(iterMax > 0);
  if (iterMax > 0) setIterationSelectorMax(iterMax);
  populateBackgroundSelector(backgroundSourceOptions, backgroundSourceValue);
  setBackgroundSelectorVisible(backgroundSourceOptions.length > 1);

  // In the units the axes show, with their prefixes.
  const exp = axisExponents();
  inAxisUnits(traces, exp);
  const segments = segmentsInAxisUnits(indexBackgroundSegments, exp.x);

  // Each panel's y axis is titled with its unit, or its group's name when it
  // has none; the time axis's title is under the last panel (layoutPanels).
  const bottomX = 'xaxis' + (drawn.length > 1 ? drawn.length : '');
  const titles = { [bottomX]: { name: 'Time', units: timeUnit ? [timeUnit] : [] } };
  drawn.forEach((d, i) => {
    titles['yaxis' + (i ? i + 1 : '')] = units[i] ? { name: '', units: [units[i]] }
      : { name: d.panel.path.split('/').pop(), units: [] };
  });

  const { xScale, yScale } = getChartScales();
  const layout = ChartService.createBaseLayout({
    title: '',
    xAxisTitle: axisTitle(titles[bottomX], exp.x),
    yAxisTitle: '',
    xScale,
    yScale
  });
  if (segments.length) {
    layout.shapes = (layout.shapes || [])
      .concat(backgroundRectShapes(segments, traces, xScale));
  }
  // The first panel's axes are the ones the controls read and set, and the
  // others are copied from them once the saved view and the lock are on.
  applyAxisState(layout, savedAxisState);
  _applyLockedAxes(layout);
  layoutPanels(layout, drawn.map((d, i) => ({
    label: labels[i],
    unit: units[i],
    title: axisTitle(titles['yaxis' + (i ? i + 1 : '')], exp.y)
  })));

  renderChart(traces, layout, drawn[0].panel.path, afterRadionuclideRender({ ...ctx, indexBackgroundSegments: segments }),
    { exp, titles });
}

/**
 * Split a layout's plot area into panels stacked top to bottom, a pair of
 * axes each: `xaxis` and `yaxis` for the first, `xaxis2` and `yaxis2` for the
 * next. Every x axis follows the first and only the bottom one is labelled.
 * A y axis follows the first panel's in the same unit, if there is an earlier
 * one. Each panel has its name above it.
 *
 * @param {Object} layout - From createBaseLayout; modified in place
 * @param {{label: string, unit: string, title: string}[]} panels
 */
function layoutPanels(layout, panels) {
  const n = panels.length;
  const gap = n > 1 ? 0.08 : 0;
  const height = (1 - gap * (n - 1)) / n;
  const x0 = layout.xaxis;
  const y0 = layout.yaxis;
  layout.annotations = (layout.annotations || []).slice();
  panels.forEach((p, i) => {
    const k = i === 0 ? '' : String(i + 1);
    const top = 1 - i * (height + gap);
    layout['xaxis' + k] = {
      ...x0,
      anchor: 'y' + k,
      ...(i ? { matches: 'x' } : {}),
      showticklabels: i === n - 1,
      title: i === n - 1 ? x0.title : ''
    };
    const first = panels.findIndex(q => q.unit === p.unit);
    const own = i > 0 && first === i;
    layout['yaxis' + k] = {
      ...y0,
      anchor: 'x' + k,
      domain: [Math.max(0, top - height), top],
      ...(first < i ? { matches: 'y' + (first === 0 ? '' : String(first + 1)) } : {}),
      // A panel in a unit of its own does not take the first panel's range:
      // a saved or locked one is in the first panel's unit.
      ...(own ? { range: undefined, autorange: true } : {}),
      title: p.title
    };
    // A group's name is the file's, so it goes in as text and not as markup.
    layout.annotations.push({
      text: escapeHtml(p.label), xref: 'paper', yref: 'paper', x: 0, y: top,
      xanchor: 'left', yanchor: 'bottom', showarrow: false, font: { size: 11 }
    });
  });
}

/**
 * Get standard Plotly configuration with custom toolbar buttons.
 * Configures the mode bar with:
 * - Copy to clipboard button (PNG export)
 * - Download CSV button (data export)
 * - Download Excel button (xlsx export)
 * - Standard Plotly zoom/pan/reset tools
 * - SVG export configuration
 * 
 * @param {string} filename - Base filename for exported images/data
 * @returns {Object} Plotly config object
 */
function getPlotlyConfig(filename) {
  return {
    displayLogo: false,
    /* some versions of plotly check lowercase name */
    displaylogo: false,
    scrollZoom: true,
    showLink: false,
    plotlyServerURL: "https://chart-studio.plotly.com",
    modeBarButtonsToRemove: ['resetScale2d', 'toImage'],
    modeBarButtonsToAdd: [
      'v1hovermode',
      {
        name: 'Download plot as svg',
        icon: Plotly.Icons.camera,
        click: function(gd) {
          const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
          const origPaper = gd.layout.paper_bgcolor;
          const origPlot  = gd.layout.plot_bgcolor;
          const opts = { format: 'svg', filename: filename, height: 600, width: 800, scale: 1 };
          if (!isDark) {
            Plotly.relayout(gd, { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)' }).then(function() {
              return Plotly.downloadImage(gd, opts);
            }).then(function() {
              return Plotly.relayout(gd, { paper_bgcolor: origPaper, plot_bgcolor: origPlot });
            });
          } else {
            Plotly.downloadImage(gd, opts);
          }
        }
      },
      {
        name: 'Copy chart to clipboard',
        icon: {
          width: 500,
          height: 600,
          path: 'M224 0c-35.3 0-64 28.7-64 64V288v64 64c0 35.3 28.7 64 64 64H448c35.3 0 64-28.7 64-64V288 160 64c0-35.3-28.7-64-64-64H224zm0 64H448V160H224V64zM160 448c0 17.7-14.3 32-32 32H64c-17.7 0-32-14.3-32-32V384H160v64zm0-96H32V288H160v64zM32 240V176H160v64H32zM160 128V64h32v64H160z'
        },
        click: function(gd) {
          EventBus.emit('toolbar:copy-chart');
        }
      },
      {
        name: 'Download data as CSV',
        icon: {
          width: 512,
          height: 512,
          path: 'M288 32c0-17.7-14.3-32-32-32s-32 14.3-32 32V274.7l-73.4-73.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l128 128c12.5 12.5 32.8 12.5 45.3 0l128-128c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L288 274.7V32zM64 352c-35.3 0-64 28.7-64 64v32c0 35.3 28.7 64 64 64H448c35.3 0 64-28.7 64-64V416c0-35.3-28.7-64-64-64H346.5l-45.3 45.3c-25 25-65.5 25-90.5 0L165.5 352H64zm368 56a24 24 0 1 1 0 48 24 24 0 1 1 0-48z'
        },
        click: function(gd) {
          EventBus.emit('toolbar:download-csv');
        }
      },
      {
        name: 'Download data and chart in Excel',
        icon: {
          width: 384,
          height: 512,
          path: 'M64 0C28.7 0 0 28.7 0 64V448c0 35.3 28.7 64 64 64H320c35.3 0 64-28.7 64-64V160H256c-17.7 0-32-14.3-32-32V0H64zM256 0V128H384L256 0zM155.7 250.2L192 302.1l36.3-51.9c7.6-10.9 22.6-13.5 33.4-5.9s13.5 22.6 5.9 33.4L221.3 344l46.4 66.2c7.6 10.9 5 25.8-5.9 33.4s-25.8 5-33.4-5.9L192 385.8l-36.3 51.9c-7.6 10.9-22.6 13.5-33.4 5.9s-13.5-22.6-5.9-33.4L162.7 344l-46.4-66.2c-7.6-10.9-5-25.8 5.9-33.4s25.8-5 33.4 5.9z'
        },
        click: function(gd) {
          EventBus.emit('toolbar:download-excel');
        }
      }
    ],
    responsive: true
  };
}
