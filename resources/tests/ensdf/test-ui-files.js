#!/usr/bin/env node
/* ==========================================================================
   ENSDF.HTML: THE PAGE'S FILES KEEP TO THEIR RULES

       node resources/tests/ensdf/test-ui-files.js

   The page script is the ensdf-ui files, which share one object, EnsdfUI:
   ensdf-ui-core.js lists them and says how a file takes what it uses of the
   others. Nothing is run here. The files are read, and checked to keep to
   it, by resources/tests/ui-files.js, which says what is checked; what is
   ensdf.html's own is given it here.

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
const LANGUAGE = words(`Array Error Float64Array JSON Map Math NaN Number Object Set String decodeURIComponent
  undefined`);
const BROWSER = words(`Blob Image ResizeObserver URL cancelAnimationFrame clearTimeout document getComputedStyle
  history localStorage location performance queueMicrotask requestAnimationFrame setTimeout window`);
const OTHER_SCRIPTS = [
  ['resources/js/kvot-errors.js', 'reportFailure'],
  ['resources/js/kvot-errors.js', 'notifyUser'],
  ['resources/js/kvot-safe.js', 'kvotEscapeHtml'],
  ['resources/js/kvot-safe.js', 'kvotCsvCell'],
  ['resources/js/kvot-actions.js', 'registerActions'],
  ['resources/js/ensdf-parse.js', 'KVOT_ENSDF'],
  ['resources/js/ensdf-core.js', 'KVOT_ENSDF_CORE'],
  ['resources/js/ensdf-dom.js', 'KVOT_ENSDF_DOM'],
  ['resources/js/ensdf-chart.js', 'KVOT_ENSDF_CHART'],
  ['resources/js/ensdf-chain.js', 'KVOT_ENSDF_CHAIN'],
  ['resources/js/ensdf-inventory.js', 'KVOT_ENSDF_INVENTORY'],
  ['resources/js/ensdf-sources.js', 'KVOT_ENSDF_SOURCES'],
  ['resources/js/ensdf-menu.js', 'KVOT_ENSDF_MENU'],
];

checkUiFiles({
  html: 'ensdf.html',
  prefix: 'ensdf-ui',
  shared: 'EnsdfUI',
  action: 'nz',
  language: LANGUAGE,
  browser: BROWSER,
  otherScripts: OTHER_SCRIPTS,
});
