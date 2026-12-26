#!/usr/bin/env node
/* ==========================================================================
   distributions.html's stamps: every file of the page by what is in it.

     node distributions/tests/stamp.mjs            writes them
     node distributions/tests/stamp.mjs --check    says which are old, and writes nothing

   The page names each of its modules, in the block between the two comments
   of its head, with a stamp made from the module's text: once in an import
   map, so that `import './dist.js'` in any of them fetches dist.js?v=<stamp>,
   and once as a preload, so that the browser asks for all of them at once
   and not in ten rounds, one for each depth of the imports. A browser that
   holds the last version of some of them can then never put an old one beside
   a new one. The page's own module and its stylesheet are stamped in the same
   way where the page names them.

   js/version.js says which version this is, in the Help and in every report:
   the day, and a stamp of all the modules together. The day is that of the
   last run that found the modules changed. It also lists the files of the
   page's worker, which has no import map (js/crew.js).

   Run it after a change to anything in js/ or css/. tests/test-parts.mjs
   fails where that has been forgotten.
   ========================================================================== */

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JS = path.join(HERE, '..', 'js');
const PAGE = path.join(HERE, '..', '..', 'distributions.html');
const CSS = path.join(HERE, '..', 'css', 'distributions.css');
const VERSION = path.join(JS, 'version.js');
const [BEGIN, END] = ['<!-- the modules, by their stamps: written by distributions/tests/stamp.mjs -->', '<!-- to here -->'];

const read = (file) => fs.readFileSync(file, 'utf8');
const stampOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 8);

/** The modules one imports, as names; a line that begins with import or export and ends in from, over any number of lines. */
export function importsOf(text) {
  return [...text.matchAll(/^(?:import|export)\b[^;'"]*?(?:from\s*)?['"]\.\/([\w-]+\.js)['"]/gm)].map((m) => m[1]);
}

/** Every module the page's own one brings with it, the deepest first, as the browser runs them. */
export function modulesOf(entry = 'ui.js') {
  const done = new Set();
  const visit = (name) => {
    if (done.has(name)) return;
    done.add(name);
    order.delete(name);
    for (const next of importsOf(read(path.join(JS, name)))) visit(next);
    order.add(name);
  };
  const order = new Set();
  visit(entry);
  return [...order];
}

/** What js/version.js should hold: the stamp of all the other modules, the day it is from, and the worker's files. */
function versionText(names, today) {
  const crew = modulesOf('worker.js');
  const all = [...new Set([...names, ...crew])].filter((n) => n !== 'version.js').sort();
  const build = stampOf(all.map((n) => `${n} ${stampOf(read(path.join(JS, n)))}`).join('\n'));
  const now = read(VERSION).replace(/WORKER_FILES = \[[^\]]*\]/, `WORKER_FILES = [\n${crew.map((n) => `  './${n}',`).join('\n')}\n]`);
  if ((/BUILD = '(\w+)'/.exec(now) || [])[1] === build) return now;
  return now.replace(/DAY = '[\d-]*'/, `DAY = '${today}'`).replace(/BUILD = '\w*'/, `BUILD = '${build}'`);
}

/** The page as it should be, and version.js: [[file, text]]. */
export function stamped(today = new Date().toISOString().slice(0, 10)) {
  const names = modulesOf();
  const version = versionText(names, today);
  const stamp = (name) => stampOf(name === 'version.js' ? version : read(path.join(JS, name)));
  const at = (name) => `./distributions/js/${name}`;
  const rest = names.filter((n) => n !== 'ui.js');
  const block = [
    BEGIN,
    '<script type="importmap">',
    `{"imports": {\n${rest.map((n) => `  "${at(n)}": "${at(n)}?v=${stamp(n)}"`).join(',\n')}\n}}`,
    '</script>',
    ...rest.map((n) => `<link rel="modulepreload" href="${at(n)}?v=${stamp(n)}">`),
    `<link rel="modulepreload" href="${at('ui.js')}?v=${stamp('ui.js')}">`,
    END,
  ].join('\n  ').replace(/\n  \{"imports[\s\S]*?\n\}\}/, (m) => m.replace(/\n(?! )/g, '\n  '));
  let html = read(PAGE);
  const [i, j] = [html.indexOf(BEGIN), html.indexOf(END)];
  if (i < 0 || j < i) throw new Error('distributions.html has no place for the stamps');
  html = html.slice(0, i) + block + html.slice(j + END.length);
  html = html.replace(/(<script type="module"[^>]* src="\.\/distributions\/js\/ui\.js\?v=)\w+/, `$1${stamp('ui.js')}`)
    .replace(/(distributions\/css\/distributions\.css\?v=)\w+/, `$1${stampOf(read(CSS))}`);
  return [[VERSION, version], [PAGE, html]];
}

/** The files whose stamps are old. */
export const old = () => stamped().filter(([file, text]) => read(file) !== text).map(([file]) => path.basename(file));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stale = old();
  if (process.argv.includes('--check')) {
    console.log(stale.length ? `old stamps in ${stale.join(' and ')}: run node distributions/tests/stamp.mjs` : 'the stamps are right');
    process.exitCode = stale.length ? 1 : 0;
  } else {
    for (const [file, text] of stamped()) if (read(file) !== text) fs.writeFileSync(file, text);
    console.log(stale.length ? `written: ${stale.join(', ')}` : 'the stamps were right');
  }
}
