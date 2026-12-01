/* ==========================================================================
   1. GLOBAL STATE & CONFIGURATION
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why
/**
 * @typedef {Object} FileState
 * @property {boolean} enabled - Whether the file is currently enabled for display
 */

/**
 * @typedef {Object} ChartData
 * @property {Array} traces - Plotly trace data
 * @property {Object} layout - Plotly layout configuration
 * @property {string} path - Dataset path being charted
 */

/** @type {Object.<string, Object>} Map of filename to HDF5 file objects */
let loadedFiles = {};
/**
 * Raw ArrayBuffer copies for each loaded file. Used when passing the file
 * into a Web Worker for heavy traversal (keeps main-thread File objects intact).
 */
let loadedFileBuffers = {};
/** @type {Object.<string, boolean>} Map of filename to enabled/disabled state */
let fileStates = {};
/** @type {string[]} Ordered list of filenames (determines tab order) */
let fileOrder = [];

// Worker used for heavy tree traversal / intersection
let treeWorker = null;
let treeWorkerH5Ready = false; // whether h5wasm inside the worker finished initializing
const _treeWorkerPending = {};

// Selection state
/** @type {string|null} Currently selected HDF5 path in the tree view */
let selectedDatasetPath = null;
/** @type {boolean} True if the selected path is a radionuclides group (for special charting) */
let selectedIsRadionuclidesGroup = false;
/** @type {{path: string, fileKey: string|null}[]} Array of selected datasets in multi-select mode (Ctrl+click) */
let selectedDatasets = [];
/** @type {boolean} True when user is selecting multiple datasets with Ctrl/Cmd key */
let multiSelectMode = false;
/**
 * @type {{path: string, fileKey: string|null}[]} Groups selected together with
 * Ctrl/Cmd+click, each one a group that draws a chart of its own; drawn as one
 * chart with a panel each (see toggleGroupInSelection). Empty unless there
 * are two or more: a single group is selectedDatasetPath as it always was.
 */
let selectedGroups = [];
/** @type {string|null} File key of the tree node that was clicked (null = use all enabled files) */
let selectedFileKey = null;

// Chart state
/** @type {ChartData|null} Current chart data (traces, layout, path) for export/clipboard */
let currentChartData = null;
/** @type {boolean} True when the chart area is showing a PDF histogram (not a time-series chart) */
let currentPdfHistogram = false;
/** @type {Object|null} Stored PDF histogram data for re-rendering on theme/log change */
let currentPdfHistogramData = null;
/** @type {{vector: string, matrix: string}} How the data preview draws a vector (histogram or scatter) and a matrix (heatmap, histogram or scatter) */
let histogramMode = { vector: 'histogram', matrix: 'heatmap' };
/** @type {string|null} Filename of the first enabled file (determines tree structure source) */
let currentTreeFile = null;
/** @type {string} Selected background overlay source for special group charts */
let selectedBackgroundOverlaySource = '__none__';

// Dynamic legend state
/** @type {boolean} When true, legend updates to show only traces visible in current viewport */
let dynamicLegendEnabled = true;
// whether to display the multi-select hint; persisted to localStorage
let _showMultiSelectHint = true;

// Search state
/** @type {number|null} Timeout ID for debounced search input */
let searchTimeout = null;
/** @type {string} Current search/filter term applied to tree view */
let currentSearchTerm = '';

// Debounce and cancellation helpers for tab refresh / tree build
let _updateTabsDebounceTimer = null;
const UPDATE_TABS_DEBOUNCE_MS = 250;
// Tree refresh cancellation token/flag (incremented per refresh)
window._treeRefreshId = window._treeRefreshId || 0;
window._treeRefreshCancelled = false;

// Drag & drop state
/** @type {number} Counter for drag enter/leave events to handle nested elements */
let dragCounter = 0;


/* ==========================================================================
   1.1 CONSTANTS
   ========================================================================== */

/**
 * Default placeholder message shown in the info panel when no dataset is selected.
 * @constant {string}
 */
const INFO_PANEL_DEFAULT_MESSAGE = `
<div class="welcome-panel">
  <h2><span class="rb-ico rb-ico-folder" aria-hidden="true"></span> Data Browser</h2>
  <p>An interactive browser for exploring and visualising HDF5 data files.</p>

  <div class="welcome-section">
    <h4>Getting Started</h4>
    <ol>
      <li><strong>Load files</strong> — drag &amp; drop <code>.h5</code> / <code>.hdf5</code> / <code>.mat</code> files onto the page, or choose <em>Open</em> above: files on this computer, a file from a URL, or the sample data.<span class="rb-drive-only"> <em>Google Drive</em> there opens files from your Drive (see <a href="privacy.html#google-drive">Privacy</a>).</span></li>
      <li><strong>Browse</strong> — expand groups in the tree on the left to explore the file structure.</li>
      <li><strong>Select</strong> — click a dataset to view its attributes and chart.</li>
    </ol>
  </div>

  <div class="welcome-section">
    <h4>Tips</h4>
    <ul>
      <li><kbd>Ctrl</kbd>-click (<kbd>⌘</kbd> on Mac) datasets to <strong>compare multiple</strong> in one chart.</li>
      <li><kbd>Ctrl</kbd>-click groups that draw a chart of their own to draw them together, <strong>a panel each</strong>, or in one chart with <strong>Same chart</strong>.</li>
      <li>Use the <strong>search bar</strong> to filter the tree — supports <code>*</code> wildcards and <code>/</code> full-path search. A term no name holds is tried on full paths, where a <code>*</code> stands for slashes too: <code>Kd*Po</code> finds <code>Kd/…/Po</code>.</li>
      <li>Each <strong>file open</strong> is a box in the bar at the top: tick it to put it in the tree and the charts, drag it to change the order, × to close it. In a chart of several files the first ticked, numbered 1, is drawn with full lines and the others thinner.</li>
      <li>With <strong>several files</strong> ticked, ∅ ∩ ∪ at the right of File Structure show a tree for each file, only the paths they all have (∩), or all their paths together (∪).</li>
      <li><strong>Full window</strong> — the four corners at the bar's right end hide the site's header and footer; the kvot mark then goes to the home page, and the light/dark switch is beside the corners.</li>
      <li>An <strong>Ecolego assessment</strong> (<code>.eas</code>) opens too: each run it keeps opens as a file of its own.</li>
      <li>A <strong>MATLAB MAT-file</strong> (<code>.mat</code>) opens too, in any format MATLAB saves (<code>-v4</code>, <code>-v6</code>, <code>-v7</code> and <code>-v7.3</code>): each variable is a dataset or a group in the tree, its class and size as MATLAB gives them. A cell array's elements are <code>{1}</code>, <code>{2}</code>, …, but a cell of numbers and text, as from a spreadsheet, is one table, and so is a struct array's field.</li>
      <li>A <strong>MATLAB figure</strong> (<code>.fig</code>) opens too, as the tree of its objects — axes, lines, texts, controls — each a group of the objects it holds and of its properties. Select the file, the figure or an object in it to see the figure drawn as MATLAB shows it, that object set apart; click an object in the drawing to select it in the tree.</li>
      <li>A <strong>JSON</strong> or <strong>XML</strong> file (<code>.json</code>, <code>.xml</code>) opens too, as the tree of its values: an object or an element is a group, a value a dataset, and numbers are numbers, so a list of them is drawn as any vector is. An array of objects, or elements of one tag, that hold only values is a table: a dataset for each member, its values over all of them.</li>
      <li>A <strong>vector</strong> of numbers — one dimension longer than one, a 1000×1 double, say — is drawn by its values: as a histogram, or with <strong>Scatter</strong> each value against its place. A <strong>matrix</strong> is drawn as a <strong>Heatmap</strong>, its first row at the top, as a histogram of all its values, or with each column against its row; an array of more dimensions a <strong>Slice</strong> at a time, the matrix of its first two. <kbd>Ctrl</kbd>-click (<kbd>⌘</kbd> on Mac) several to draw them together; in a scatter, a vector as long as another can be the <strong>X axis</strong> they are drawn against.</li>
      <li><strong>Large files</strong> open at once: from 256 MB a file is read from disk<span class="rb-drive-only"> or Google Drive</span> as you look at it, not loaded whole.</li>
      <li>Toggle <strong>Dynamic Legend</strong> to auto-hide traces outside the current view.</li>
      <li>Right-click the chart to <strong>copy</strong> or <strong>download</strong> data as CSV / Excel.</li>
      <li>Right-click in the tree to send the selection to the <strong>User Interface for statsmodels</strong> for statistics, or to save it as an HDF5 file; values are drawn from its distributions, 1,000 or as many as you choose.</li>
      <li><strong>Python</strong>, by the chart's controls, writes the chart as a matplotlib script that draws it from the HDF5 files.</li>
    </ul>
  </div>

  <div class="welcome-section">
    <h4>Chart Controls</h4>
    <ul>
      <li><strong>Scale selectors</strong> — switch axes between linear and log scales, and give an axis's unit a prefix: <em>k</em> shows Bq as kBq, the values divided by 1000.</li>
      <li><strong>Show Total</strong> — for radionuclide groups, overlay a summed trace.</li>
      <li><strong>Show Ratio</strong> — when two files are loaded, display max-value ratios per isotope.</li>
      <li><strong>Show Max</strong> — append maximum trace value to each legend entry (disabled when Show Ratio is active).</li>
      <li><strong>Preset views</strong> — choose one in the list by the chart. The gear beside it opens the axis presets window: the chart's axes, to set by hand, and the saved presets, to use, edit, update or delete. Drag it aside by its title bar while you work on the chart.</li>
    </ul>
  </div>
</div>
`;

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
 * Chart margins with extra right padding for legend.
 * @constant {Object}
 */
const CHART_MARGIN_WITH_LEGEND = { t: 25, r: 150,  b: 60 };


/* ==========================================================================
   1.2 DOM ELEMENT HELPERS
   ========================================================================== */

/**
 * Cached DOM element references (initialized on DOMContentLoaded)
 * @type {Object.<string, HTMLElement>}
 */
const DOM = {};

/**
 * Initialize cached DOM element references
 * Call once after DOM is ready
 */
function initDOMReferences() {
  DOM.plotlyChart = document.getElementById('plotlyChart');
  DOM.plotlyChartContainer = document.getElementById('plotlyChartContainer');
  DOM.info = document.getElementById('info');
  DOM.tree = document.getElementById('tree');
  DOM.searchInput = document.getElementById('treeSearch');
  DOM.fileTabs = document.getElementById('fileTabs');
  DOM.showTotal = document.getElementById('showTotal');
  DOM.showTotalLabel = document.getElementById('showTotalLabel');
  DOM.showRatio = document.getElementById('showRatio');
  DOM.showRatioLabel = document.getElementById('showRatioLabel');
  DOM.dynamicLegend = document.getElementById('dynamicLegend');
  DOM.dropOverlay = document.getElementById('dropOverlay');

  // load hint preference
  try {
    if (localStorage.getItem('rb_showMultiSelectHint') === '0') {
      _showMultiSelectHint = false;
    }
  } catch (_) { ignoreFailure('initDOMReferences', _); }
  updateMultiSelectHint();

  const closeBtn = document.getElementById('multiSelectHintClose');
  if (closeBtn) closeBtn.addEventListener('click', dismissMultiSelectHint);
  const showBtn = document.getElementById('showHintButton');
  if (showBtn) showBtn.addEventListener('click', showMultiSelectHint);
  updateHintToggleButton();

  // make the whole scale-toggle area clickable and simply invert current state
  ['xScaleToggle','yScaleToggle'].forEach(id => {
    const cont = document.getElementById(id);
    if (cont) cont.addEventListener('click', () => {
      const axis = id.startsWith('x') ? 'x' : 'y';
      const current = getScaleValue(axis);
      const newVal = current === 'linear' ? 'log' : 'linear';
      setScaleValue(axis, newVal);
      // If Auto range is selected, lin/log toggle should not leave Auto range
      const sel = document.getElementById('presetSelect');
      if (sel && sel.value === 'default') {
        _suppressPresetSync = true;
        updateChartScales();
        setTimeout(() => { _suppressPresetSync = false; }, 0);
      } else {
        updateChartScales();
      }
    });
  });

  // Wire tree-mode toggle buttons (separated / intersect / union)
  const tmContainer = document.getElementById('treeModeContainer');
  if (tmContainer) {
    tmContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      if (btn.classList.contains('active')) return; // already selected
      tmContainer.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      toggleTreeMode();
    });
  }
}

/**
 * Get element by ID (with fallback if DOM cache not initialized)
 * @param {string} id - Element ID
 * @returns {HTMLElement|null}
 */
function getElement(id) {
  return DOM[id] || document.getElementById(id);
}

/**
 * Show or hide the "Show Total" checkbox based on context
 * @param {boolean} show - Whether to show the checkbox
 */
function setShowTotalVisible(show) {
  const label = getElement('showTotalLabel');
  if (label) {
    label.style.display = show ? '' : 'none';
  }
}

/**
 * Show or hide the "Show Ratio" checkbox based on context.
 * Only shown when there are exactly two enabled files (thick + thin lines).
 * @param {boolean} show - Whether to show the checkbox
 */
/**
 * Show or hide "Same chart", which draws several groups selected together in
 * one chart rather than a panel each (renderRadionuclidePanels). Offered only
 * while no files are combined; see createRadionuclidesChart.
 * @param {boolean} show
 */
function setOverlayGroupsVisible(show) {
  const label = getElement('overlayGroupsLabel');
  if (label) label.style.display = show ? '' : 'none';
}

function setShowRatioVisible(show) {
  const label = getElement('showRatioLabel');
  if (label) {
    label.style.display = show ? '' : 'none';
  }
}

/**
 * Show or hide the "Show Max" checkbox based on context.
 * Visible whenever a time-series chart is displayed.
 * @param {boolean} show - Whether to show the checkbox
 */
function setShowMaxVisible(show) {
  const label = getElement('showMaxLabel');
  if (label) {
    label.style.display = show ? '' : 'none';
  }
}

/**
 * Show or hide the "CI (5-95%)" checkbox based on context.
 * Visible when probabilistic data is being displayed in a time-series chart.
 * @param {boolean} show - Whether to show the checkbox
 */
function setShowCIVisible(show) {
  const label = getElement('showCILabel');
  if (label) {
    label.style.display = show ? '' : 'none';
  }
}

/**
 * Show or hide the "SDOM" checkbox based on context.
 * Visible when SDOM can be computed for at least one displayed trace.
 * @param {boolean} show - Whether to show the checkbox
 */
function setShowSDOMVisible(show) {
  const label = getElement('showSDOMLabel');
  if (label) {
    label.style.display = show ? '' : 'none';
  }
}

/**
 * Show or hide the iteration number input for time-series charts.
 * @param {boolean} show - Whether to show the selector
 */
function setIterationSelectorVisible(show) {
  const label = getElement('showIterLabel');
  if (label) label.style.display = show ? '' : 'none';
}

/**
 * Set the maximum valid iteration on the time-series iteration input.
 * @param {number} max
 */
function setIterationSelectorMax(max) {
  const input = getElement('showIterNum');
  if (input) input.max = max;
}

/**
 * Show or hide the special-chart background source selector.
 * @param {boolean} show - Whether to show the selector
 */
function setBackgroundSelectorVisible(show) {
  const label = getElement('backgroundSourceLabel');
  if (label) {
    label.style.display = show ? '' : 'none';
  }
}

/**
 * Populate the special-chart background source selector.
 * @param {{value:string,label:string}[]} options
 * @param {string} selectedValue
 */
function populateBackgroundSelector(options, selectedValue) {
  const select = getElement('backgroundSourceSelect');
  if (!select) return;
  const items = Array.isArray(options) ? options : [];
  select.innerHTML = items.map(option =>
    `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`
  ).join('');
  select.value = items.some(option => option.value === selectedValue) ? selectedValue : '__none__';
  selectedBackgroundOverlaySource = select.value || '__none__';
}


