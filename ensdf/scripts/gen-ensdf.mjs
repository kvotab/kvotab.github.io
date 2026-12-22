#!/usr/bin/env node
/*
  Build the ENSDF release that ships with ensdf.html.

      node ensdf/scripts/gen-ensdf.mjs ~/Downloads/ensdf_260901.zip

  Reads an ENSDF distribution as NNDC publishes it (a zip of ensdf.001 ...
  ensdf.300, from https://www.nndc.bnl.gov/ensdfarchivals/) with the same
  reader the page uses, ensdf/js/ensdf-parse.js, and writes

      ensdf/data/<id>/summary.js     every nuclide, for the chart
      ensdf/data/<id>/a/<AAA>.js     levels, gammas, data sets and
                                               radiation, one file per mass
      ensdf/data/<id>/lines.js       every gamma ray and alpha particle
                                               of the decay data sets, for the
                                               page's search by energy
                                               (ensdf/js/ensdf-lines.js)
      ensdf/data/releases.js         the built-in releases, newest
                                               first; the page opens the first

  <id> is the YYMMDD in the file name. The data files are scripts rather than
  JSON so the page also works opened from the file system, where fetch() of a
  local file is refused but a <script> is not. Each one is a single call,
  KVOT_ENSDF_DATA(id, part, payload).

  Run it again with another release to add that one; the page's database
  menu lists every release found under ensdf/data/. Remove a
  release by deleting its directory and re-running with any zip, or by
  editing releases.js.

  lines.js is made of the per-mass files and of nothing else, so a release
  installed before the page searched by energy gets its own without the zip:

      node ensdf/scripts/gen-ensdf.mjs --lines 260901
*/
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const ENSDF = require(path.join(ROOT, 'ensdf/js/ensdf-parse.js'));
const LINES = require(path.join(ROOT, 'ensdf/js/ensdf-lines.js'));
const OUT = path.join(ROOT, 'ensdf/data');

/* A release's file: one call, KVOT_ENSDF_DATA(id, part, payload). */
const fileText = (id, part, payload) => `KVOT_ENSDF_DATA(${JSON.stringify(id)},${JSON.stringify(part)},${JSON.stringify(payload)});\n`;

/* The lines of a release, from its per-mass details. */
function writeLines(id, details) {
  const lines = LINES.collect(details);
  const file = path.join(OUT, id, 'lines.js');
  fs.writeFileSync(file, fileText(id, 'lines', lines));
  const count = (sets) => sets.reduce((t, s) => t + s[4].length / 2, 0);
  console.log(`wrote ${path.relative(ROOT, file)}: ${count(lines.g)} gamma rays and ${count(lines.a)} alpha particles, ${(fs.statSync(file).size / 1e6).toFixed(2)} MB`);
}

if (process.argv[2] === '--lines') {
  /* For a release already here: its per-mass files read back, as the page reads them. */
  const id = process.argv[3] || '';
  const dir = path.join(OUT, id, 'a');
  if (!/^\d{6}$/.test(id) || !fs.existsSync(dir)) {
    console.error('usage: node ensdf/scripts/gen-ensdf.mjs --lines <YYMMDD>, for a release under ensdf/data/');
    process.exit(2);
  }
  const details = [];
  for (const f of fs.readdirSync(dir).filter((x) => /^\d{3}\.js$/.test(x)).sort()) {
    new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(dir, f), 'utf8'))((rid, part, payload) => { if (rid === id) details.push(payload); });
  }
  writeLines(id, details);
  process.exit(0);
}

const zipPath = process.argv[2];
if (!zipPath) {
  console.error('usage: node ensdf/scripts/gen-ensdf.mjs <ensdf_YYMMDD.zip>');
  process.exit(2);
}
const base = path.basename(zipPath);
const m = /(\d{6})/.exec(base);
if (!m) {
  console.error(`cannot tell the release date from "${base}": expected ensdf_YYMMDD.zip`);
  process.exit(2);
}
const id = m[1];
const label = `ENSDF 20${id.slice(0, 2)}-${id.slice(2, 4)}-${id.slice(4, 6)}`;

const bytes = new Uint8Array(fs.readFileSync(zipPath));
const entries = ENSDF.zipEntries(bytes).filter((e) => ENSDF.isEnsdfName(e.name)).sort((p, q) => p.name.localeCompare(q.name));
if (!entries.length) {
  console.error('no ENSDF files in the archive');
  process.exit(1);
}
const builder = ENSDF.createBuilder();
const t0 = Date.now();
for (const e of entries) {
  const raw = bytes.subarray(e.offset, e.offset + e.csize);
  const data = e.method === 0 ? raw : zlib.inflateRawSync(raw);
  builder.addText(new TextDecoder('latin1').decode(data));
}
const { summary, details } = builder.finish({ id, label, source: base, built: new Date().toISOString().slice(0, 10) });
console.log(`${label}: ${summary.release.nuclides} nuclides, ${summary.release.states} states, ${summary.release.datasets} data sets (${Date.now() - t0} ms)`);

const dir = path.join(OUT, id);
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(path.join(dir, 'a'), { recursive: true });
const call = (part, payload) => fileText(id, part, payload);
fs.writeFileSync(path.join(dir, 'summary.js'), call('summary', summary));
let bytesOut = 0;
for (const [a, d] of details) {
  const text = call(`a${a}`, d);
  bytesOut += text.length;
  fs.writeFileSync(path.join(dir, 'a', `${String(a).padStart(3, '0')}.js`), text);
}
console.log(`wrote ${path.relative(ROOT, dir)}: summary ${(fs.statSync(path.join(dir, 'summary.js')).size / 1e6).toFixed(2)} MB, details ${(bytesOut / 1e6).toFixed(1)} MB in ${details.size} files`);
writeLines(id, details.values());

/* The manifest: every release directory, newest first. */
const releases = fs.readdirSync(OUT)
  .filter((d) => /^\d{6}$/.test(d) && fs.existsSync(path.join(OUT, d, 'summary.js')))
  .sort().reverse()
  .map((d) => {
    const text = fs.readFileSync(path.join(OUT, d, 'summary.js'), 'utf8');
    const json = JSON.parse(text.slice(text.indexOf(',{') + 1, text.lastIndexOf(')')));
    const r = json.release;
    return { id: d, label: r.label || d, source: r.source || '', nuclides: r.nuclides, datasets: r.datasets, newest: r.newest };
  });
fs.writeFileSync(path.join(OUT, 'releases.js'), `KVOT_ENSDF_DATA("*","releases",${JSON.stringify(releases, null, 1)});\n`);
console.log(`releases.js lists ${releases.map((r) => r.id).join(', ')}`);
