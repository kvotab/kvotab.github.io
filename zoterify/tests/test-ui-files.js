#!/usr/bin/env node
/* ==========================================================================
   ZOTERIFY.HTML: THE PAGE'S FILES KEEP TO THEIR RULES

       node zoterify/tests/test-ui-files.js

   The page script is the zoterify-ui files, which share one object, ZFUi:
   zoterify-ui-core.js lists them and says how a file takes what it uses of
   the others. Nothing is run here. The files are read, and checked to keep
   to it, by resources/tests/ui-files.js, which says what is checked; what
   is zoterify.html's own is given it here.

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
const LANGUAGE = words('Array Boolean Date Error Infinity JSON Map Math Number Object Promise Set String Uint8Array undefined');
const BROWSER = words('Blob File ResizeObserver URL document fetch localStorage navigator performance setTimeout window');
const OTHER_SCRIPTS = [
  ['resources/js/kvot-actions.js', 'registerActions'],
  ['resources/js/kvot-errors.js', 'reportFailure'],
  ['resources/js/kvot-info.js', 'KvotInfo'],
  ['resources/js/kvot-safe.js', 'kvotEscapeHtml'],
  ['resources/js/kvot-safe.js', 'kvotCsvCell'],
  ['resources/js/kvot-safe.js', 'kvotFileTooLarge'],
  ['resources/js/kvot-safe.js', 'kvotFormatBytes'],
  ['resources/js/kvot-safe.js', 'KVOT_FILE_SIZE_LIMITS'],
  ['zoterify/js/zoterify-parse.js', 'ZFParse'],
  ['zoterify/js/zoterify-match.js', 'ZFMatch'],
  ['zoterify/js/zoterify-zotero.js', 'ZFZotero'],
  ['zoterify/js/zoterify-docx.js', 'ZFDocx'],
  ['zoterify/js/zoterify-entry.js', 'ZFEntry'],
  ['zoterify/js/zoterify-choices.js', 'ZFChoices'],
  ['zoterify/js/zoterify-keep.js', 'ZFKeep'],
  ['/jszip.min.js', 'JSZip'],
];

checkUiFiles({
  html: 'zoterify.html',
  prefix: 'zoterify-ui',
  dir: 'zoterify/js',
  shared: 'ZFUi',
  action: 'zf',
  language: LANGUAGE,
  browser: BROWSER,
  otherScripts: OTHER_SCRIPTS,
});
