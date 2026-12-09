#!/usr/bin/env node
/* ==========================================================================
   RTM.HTML: THE PAGE'S FILES KEEP TO THEIR RULES

       node resources/tests/rtm/test-ui-files.js

   The page script is the rtm-ui files, which share one object, RtmUI:
   rtm-ui-core.js lists them and says how a file takes what it uses of the
   others. Nothing is run here. The files are read, and checked to keep to
   it, by resources/tests/ui-files.js, which says what is checked; what is
   rtm.html's own is given it here.

   Exit status is 0 when every check passed.
   ========================================================================== */
'use strict';

const { checkUiFiles, words } = require('../ui-files.js');

/*
  What the files may use that they neither declare nor take from ui: the
  language's own names, the browser's, and what the page's other scripts
  declare, each beside the script it is in. A name used and not here is
  either a mistake -- something moved to another file and not taken from ui
  -- or new, and then added here.
*/
const LANGUAGE = words(`Array ArrayBuffer Boolean Date Error Float64Array Infinity Int16Array JSON Map Math NaN Number
  Object Promise Set String Uint8Array WeakMap parseFloat parseInt undefined`);
const BROWSER = words(`Blob CSS ClipboardItem DOMException Event HTMLElement Highlight NodeFilter ResizeObserver
  TextDecoder URL Worker cancelAnimationFrame clearTimeout document fetch getComputedStyle localStorage location
  navigator performance requestAnimationFrame self setTimeout window`);
// A script of the site by its path, read here; another's by what rtm.html's tag for it holds.
const OTHER_SCRIPTS = [
  ['resources/js/kvot-actions.js', 'registerActions'],
  ['resources/js/kvot-info.js', 'KvotInfo'],
  ['resources/js/xlsxwrite.js', 'XlsxWriter'],
  ['resources/js/facsimile-model.js', 'FacsimileModel'],
  ['resources/js/facsimile-ode-julia.js', 'FacsimileOdeJulia'],
  ['resources/js/facsimile-solver-panel.js', 'FacsimileSolverPanel'],
  ['resources/js/kvot-line-painter.js', 'KvotLinePainter'],
  ['resources/js/rb-handoff-send.js', 'RbHandoff'],
  ['resources/js/rtm-model.js', 'RtmModel'],
  ['resources/js/rtm-default.js', 'RTM_DEFAULT_MODEL'],
  ['resources/js/rtm-examples.js', 'RTM_EXAMPLES'],
  ['resources/js/rtm-worker.js', 'rtmFaceConstant'],
  ['resources/js/rtm-hdf5.js', 'RtmHDF5'],
  ['resources/js/rtm-import.js', 'RtmImport'],
  ['vendors/js/xlsx-0.20.3.full.min.js', 'XLSX'],
  ['/jszip.min.js', 'JSZip'],
];

checkUiFiles({
  html: 'rtm.html',
  prefix: 'rtm-ui',
  shared: 'RtmUI',
  action: 'rtm',
  language: LANGUAGE,
  browser: BROWSER,
  otherScripts: OTHER_SCRIPTS,
});
