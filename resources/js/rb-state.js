/* ==========================================================================
   SHARED STATE

   What the page's scripts hold in common: the files open, what is selected,
   what the chart shows. Declarations only, and the one function that puts
   the selection back to nothing.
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
window._treeRefreshId = 0;
window._treeRefreshCancelled = false;

// Drag & drop state
/** @type {number} Counter for drag enter/leave events to handle nested elements */
let dragCounter = 0;


/**
 * The welcome panel: what the information panel shows while nothing is
 * selected. It is the page's own markup, read here before anything has put
 * something else in its place (resetInfoPanel puts it back), so the text is
 * written once, in rb.html.
 * @constant {string}
 */
const INFO_PANEL_DEFAULT_MESSAGE = document.getElementById('info').innerHTML;

/**
 * Nothing selected: no dataset, no group, no file's own tree, and no
 * selection of several.
 */
function clearSelectionState() {
  selectedDatasetPath = null;
  selectedIsRadionuclidesGroup = false;
  selectedFileKey = null;
  selectedDatasets = [];
  selectedGroups = [];
  multiSelectMode = false;
}
