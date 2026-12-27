#!/usr/bin/env node
/* ==========================================================================
   ENSDF.HTML: THE PAGE'S FILES KEEP TO THEIR RULES

       node ensdf/tests/test-ui-files.js

   The page script is the ensdf-ui files, which share one object, EnsdfUI:
   ensdf-ui-core.js lists them and says how a file takes what it uses of the
   others. Nothing is run here. The files are read, and checked to keep to
   it, by resources/tests/ui-files.js, which says what is checked; what is
   ensdf.html's own is given it here.

   Exit status is 0 when every check passed.
   ========================================================================== */
'use strict';

const { checkUiFiles, words } = require('../../resources/tests/ui-files.js');

/*
  What the files may use that they neither declare nor take from ui: the
  language's own names, the browser's, and what the page's other scripts
  declare, each beside the script it is in. A name used and not here is
  either a mistake -- something moved to another file and not taken from ui
  -- or new, and then added here.
*/
const LANGUAGE = words(`Array Boolean Date Error Float64Array Infinity JSON Map Math NaN Number Object Promise Set String Uint8Array
  WeakMap WeakSet encodeURIComponent parseFloat parseInt undefined`);
const BROWSER = words(`AbortController Blob CSS CSSFontFaceRule ClipboardItem DOMParser Highlight Image NodeFilter ResizeObserver
  StaticRange URL Worker btoa cancelAnimationFrame clearTimeout devicePixelRatio document fetch getComputedStyle history innerHeight
  innerWidth localStorage location matchMedia navigator performance queueMicrotask requestAnimationFrame setTimeout window`);
const OTHER_SCRIPTS = [
  ['resources/js/kvot-errors.js', 'reportFailure'],
  ['resources/js/kvot-errors.js', 'ignoreFailure'],
  ['resources/js/kvot-errors.js', 'notifyUser'],
  ['resources/js/kvot-safe.js', 'kvotEscapeHtml'],
  ['resources/js/kvot-safe.js', 'kvotCsvCell'],
  ['resources/js/kvot-safe.js', 'kvotFormatBytes'],
  ['resources/js/kvot-actions.js', 'registerActions'],
  ['resources/js/kvot-info.js', 'KvotInfo'],
  ['ensdf/js/ensdf-parse.js', 'KVOT_ENSDF'],
  ['ensdf/js/ensdf-core.js', 'KVOT_ENSDF_CORE'],
  ['ensdf/js/ensdf-units.js', 'KVOT_ENSDF_UNITS'],
  ['ensdf/js/ensdf-settings.js', 'KVOT_ENSDF_SETTINGS'],
  ['ensdf/js/ensdf-derive.js', 'KVOT_ENSDF_DERIVE'],
  ['ensdf/js/ensdf-trends.js', 'KVOT_ENSDF_TRENDS'],
  ['ensdf/js/ensdf-suggest.js', 'KVOT_ENSDF_SUGGEST'],
  ['ensdf/js/ensdf-lines.js', 'KVOT_ENSDF_LINES'],
  ['ensdf/js/ensdf-library.js', 'KVOT_ENSDF_LIBRARY'],
  ['ensdf/js/ensdf-peaks.js', 'KVOT_ENSDF_PEAKS'],
  ['ensdf/js/ensdf-scheme.js', 'KVOT_ENSDF_SCHEME'],
  ['ensdf/js/ensdf-coincidence.js', 'KVOT_ENSDF_COINCIDENCE'],
  ['ensdf/js/ensdf-cite.js', 'KVOT_ENSDF_CITE'],
  ['ensdf/js/ensdf-select.js', 'KVOT_ENSDF_SELECT'],
  ['ensdf/js/ensdf-amounts.js', 'KVOT_ENSDF_AMOUNTS'],
  ['ensdf/js/ensdf-dom.js', 'KVOT_ENSDF_DOM'],
  ['ensdf/js/ensdf-chart.js', 'KVOT_ENSDF_CHART'],
  ['ensdf/js/ensdf-chain.js', 'KVOT_ENSDF_CHAIN'],
  ['ensdf/js/ensdf-scheme-svg.js', 'KVOT_ENSDF_SCHEME_SVG'],
  ['ensdf/js/ensdf-inventory.js', 'KVOT_ENSDF_INVENTORY'],
  ['ensdf/js/ensdf-spectrum.js', 'KVOT_ENSDF_SPECTRUM'],
  ['ensdf/js/ensdf-trends-svg.js', 'KVOT_ENSDF_TRENDS_SVG'],
  ['ensdf/js/ensdf-sources.js', 'KVOT_ENSDF_SOURCES'],
  ['ensdf/js/ensdf-menu.js', 'KVOT_ENSDF_MENU'],
  ['resources/js/rndecaydata.js', 'decaydata'],
];

checkUiFiles({
  html: 'ensdf.html',
  dir: 'ensdf/js',
  prefix: 'ensdf-ui',
  shared: 'EnsdfUI',
  action: 'nz',
  language: LANGUAGE,
  browser: BROWSER,
  otherScripts: OTHER_SCRIPTS,
  // A choice made of buttons side by side (switchHtml) and a heading that a list is ordered by (orderHead) are given their action by name.
  actionStrings: true,
});
