#!/usr/bin/env node
/* ==========================================================================
   SVENSK_TEXT.HTML: THE PAGE'S FILES KEEP TO THEIR RULES

       node svensk_text/tests/test-ui-files.js

   The page script is the svensk_text-ui files, which share one object, ST:
   svensk_text-ui-core.js lists them and says how a file takes what it uses
   of the others. Nothing is run here. The files are read, and checked to
   keep to it, by resources/tests/ui-files.js, which says what is checked;
   what is svensk_text.html's own is given it here.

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
const LANGUAGE = words(`Array Boolean Error Infinity JSON Map Math Number Object Promise RegExp Set String Uint8Array parseFloat parseInt undefined`);
const BROWSER = words(`Blob CSS Highlight MessageChannel NodeFilter Range ResizeObserver URL cancelAnimationFrame clearTimeout document getComputedStyle getSelection
  innerHeight localStorage matchMedia navigator performance requestAnimationFrame self setTimeout window`);
const OTHER_SCRIPTS = [
  ['resources/js/kvot-actions.js', 'registerActions'],
  ['resources/js/kvot-info.js', 'KvotInfo'],
  ['svensk_text/js/svensk_text-core.js', 'ST_CORE'],
  ['svensk_text/js/svensk_text-shorter.js', 'ST_SHORTER'],
  ['svensk_text/js/svensk_text-work.js', 'ST_WORK'],
  ['svensk_text/js/svensk_text-film.js', 'ST_FILM'],
];

checkUiFiles({
  html: 'svensk_text.html',
  prefix: 'svensk_text-ui',
  dir: 'svensk_text/js',
  shared: 'ST',
  action: 'st',
  actionStrings: true,
  language: LANGUAGE,
  browser: BROWSER,
  otherScripts: OTHER_SCRIPTS,
});
