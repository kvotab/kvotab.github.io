#!/usr/bin/env node
/* ==========================================================================
   RTM.HTML: THE PAGE'S FILES KEEP TO THEIR RULES

       node rtm/tests/test-ui-files.js

   The page script is the rtm-ui files, which share one object, RtmUI:
   rtm-ui-core.js lists them and says how a file takes what it uses of the
   others. Nothing is run here. The files are read, and checked to keep to
   it, by resources/tests/ui-files.js, which says what is checked; what is
   rtm.html's own is given it here.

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
const LANGUAGE = words(`Array ArrayBuffer Boolean Date Error Float64Array Infinity Int16Array JSON Map Math NaN Number
  Object Promise Set String Uint8Array WeakMap WeakSet parseFloat parseInt undefined`);
const BROWSER = words(`AbortController Blob CSS CSSFontFaceRule ClipboardItem DOMException Event FileReader HTMLElement HTMLInputElement Highlight Image NodeFilter StaticRange
  IntersectionObserver MutationObserver PerformanceObserver ResizeObserver Response TextDecoder TextEncoder URL Worker caches cancelAnimationFrame clearTimeout crypto document fetch
  getComputedStyle history localStorage location navigator performance requestAnimationFrame self sessionStorage setInterval setTimeout window`);
// A script of the site by its path, read here; another's by what rtm.html's tag for it holds.
const OTHER_SCRIPTS = [
  ['resources/js/kvot-actions.js', 'registerActions'],
  ['resources/js/kvot-errors.js', 'ignoreFailure'],
  ['resources/js/kvot-errors.js', 'reportFailure'],
  ['resources/js/kvot-info.js', 'KvotInfo'],
  ['facsimile/js/facsimile-model.js', 'FacsimileModel'],
  ['facsimile/js/facsimile-ode-julia.js', 'FacsimileOdeJulia'],
  ['facsimile/js/facsimile-solver-panel.js', 'FacsimileSolverPanel'],
  ['resources/js/kvot-line-painter.js', 'KvotLinePainter'],
  ['resources/js/rb-handoff-send.js', 'RbHandoff'],
  ['rtm/js/rtm-model.js', 'RtmModel'],
  ['rtm/js/rtm-account.js', 'RtmAccount'],
  ['rtm/js/rtm-checks.js', 'RtmChecks'],
  ['rtm/js/rtm-column.js', 'RtmColumn'],
  ['rtm/js/rtm-edit.js', 'RtmEdit'],
  ['rtm/js/rtm-equations.js', 'RtmEquations'],
  ['rtm/js/rtm-offer.js', 'RtmOffer'],
  ['rtm/js/rtm-help-find.js', 'RtmHelpFind'],
  ['rtm/js/rtm-help-tables.js', 'RtmHelpTables'],
  ['rtm/js/rtm-store.js', 'RtmStore'],
  ['rtm/js/rtm-history.js', 'RtmHistory'],
  ['rtm/js/rtm-databases.js', 'RtmDatabases'],
  ['rtm/js/rtm-pqbatch.js', 'RtmPqBatch'],
  ['rtm/js/rtm-work.js', 'RtmWork'],
  ['rtm/js/rtm-link.js', 'RtmLink'],
  ['rtm/js/rtm-library.js', 'RtmLibrary'],
  ['rtm/js/rtm-templates.js', 'RtmTemplates'],
  ['rtm/js/rtm-pqmarks.js', 'RtmPqMarks'],
  ['rtm/js/rtm-pqwaters.js', 'RtmPqWaters'],
  ['rtm/js/rtm-pqlanes.js', 'RtmPqLanes'],
  ['rtm/js/rtm-lanes.js', 'RtmLanes'],
  ['rtm/js/rtm-pqcheck.js', 'RtmPqCheck'],
  ['rtm/js/rtm-pqview.js', 'RtmPqView'],
  ['rtm/js/rtm-files.js', 'RtmFiles'],
  ['rtm/js/rtm-parts.js', 'RtmParts'],
  ['rtm/js/rtm-tune.js', 'RtmTune'],
  ['rtm/js/rtm-beside.js', 'RtmBeside'],
  ['rtm/js/rtm-near.js', 'RtmNear'],
  ['rtm/js/rtm-notation.js', 'RtmNotation'],
  ['rtm/js/rtm-view.js', 'RtmView'],
  ['rtm/js/rtm-words.js', 'RtmWords'],
  ['rtm/js/rtm-look.js', 'RtmLook'],
  ['rtm/js/rtm-figure.js', 'RtmFigure'],
  ['rtm/js/rtm-names.js', 'RtmNames'],
  ['rtm/js/rtm-report.js', 'RtmReport'],
  ['rtm/js/rtm-default.js', 'RTM_DEFAULT_MODEL'],
  ['rtm/js/rtm-examples.js', 'RTM_EXAMPLES'],
  ['rtm/js/rtm-worker.js', 'rtmFaceConstant'],
  ['rtm/js/rtm-hdf5.js', 'RtmHDF5'],
  ['rtm/js/rtm-import.js', 'RtmImport'],
  ['vendors/js/xlsx-0.20.3.full.min.js', 'XLSX'],
];

// Of two things with one id a script finds the first, and the other is as if it were not there.
const ids = [...require('fs').readFileSync(require('path').join(__dirname, '../../rtm.html'), 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const twice = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
console.log(`${twice.length ? 'FAIL' : 'ok  '}  no two things in rtm.html have one id (${ids.length} ids)${twice.length ? `: ${twice.join(', ')}` : ''}`);

// A count is written 138,240 whatever language the computer has: as German has it, 138.240, it would be another number here.
const fs = require('fs');
const js = require('path').join(__dirname, '../js');
const byComputer = fs.readdirSync(js).filter((f) => /\.js$/.test(f)).flatMap((f) => fs.readFileSync(`${js}/${f}`, 'utf8').split('\n')
  .flatMap((l, i) => (/\.toLocale(?:Date|Time|)String\(\s*(?:\)|undefined|\[\])|\bIntl\.\w+\(\s*\)/.test(l) ? [`${f}:${i + 1}`] : [])));
console.log(`${byComputer.length ? 'FAIL' : 'ok  '}  no number or date is written by the computer's own language${byComputer.length ? `: ${byComputer.join(', ')}` : ''}`);

checkUiFiles({
  html: 'rtm.html',
  prefix: 'rtm-ui',
  dir: 'rtm/js',
  shared: 'RtmUI',
  action: 'rtm',
  // The buttons of a notice are given by the names of their actions (rtm-ui-core.js notice).
  actionStrings: true,
  language: LANGUAGE,
  browser: BROWSER,
  otherScripts: OTHER_SCRIPTS,
});
if (twice.length || byComputer.length) process.exitCode = 1;
