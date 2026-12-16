#!/usr/bin/env node
/*
  Runs sudoku.html's picture reader (sudoku/js/sudoku-scan.js) over the
  pictures sudoku/scripts/train-sudoku-digits.py draws (DIR/NNNNN.pgm with its
  truth in NNNNN.json), and either

      node sudoku/scripts/sudoku-scan-dump.mjs DIR cells.bin [--append]

  writes every cell the reader takes for a digit as training data (a label
  byte, 1-9 or 0 for "not a given digit", then 28 x 28 ink bytes), or

      node sudoku/scripts/sudoku-scan-dump.mjs DIR --eval

  reads every picture with the trained network and says how it did: grids
  found (corners within 4 % of the grid's side), cells read right, whole
  puzzles read right.
*/
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const S = require(path.join(ROOT, 'sudoku/js/sudoku-scan.js'));

const [dir, outArg, ...rest] = process.argv.slice(2);
const evalMode = outArg === '--eval' || rest.includes('--eval');
const append = rest.includes('--append');
if (!dir) { console.error('usage: sudoku-scan-dump.mjs DIR (OUT.bin [--append] | --eval)'); process.exit(2); }

function readPGM(file) {
  const buf = fs.readFileSync(file);
  let pos = 0;
  const token = () => {
    while (pos < buf.length && /\s/.test(String.fromCharCode(buf[pos]))) pos++;
    if (buf[pos] === 35) { while (buf[pos] !== 10) pos++; return token(); }
    let s = '';
    while (pos < buf.length && !/\s/.test(String.fromCharCode(buf[pos]))) s += String.fromCharCode(buf[pos++]);
    return s;
  };
  if (token() !== 'P5') throw new Error('not a binary PGM: ' + file);
  const w = +token(), h = +token();
  token();
  pos++;
  return { gray: new Uint8Array(buf.buffer, buf.byteOffset + pos, w * h), w, h };
}

if (evalMode) S.setModel(JSON.parse(fs.readFileSync(path.join(ROOT, 'sudoku/data/digits.json'), 'utf8')));

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.pgm')).sort();
const records = [];
let forcedNeg = 0;
let found = 0, missed = 0, digitsTotal = 0, extra = 0, cellsRight = 0, cellsTotal = 0, puzzlesRight = 0, digitCellsRight = 0;
const confusions = {};
for (const f of files) {
  const { gray, w, h } = readPGM(path.join(dir, f));
  const truth = JSON.parse(fs.readFileSync(path.join(dir, f.replace('.pgm', '.json')), 'utf8'));
  const q = S.locate(gray, w, h);
  const side = Math.hypot(truth.corners[1][0] - truth.corners[0][0], truth.corners[1][1] - truth.corners[0][1]);
  const ok = q && q.every((p, k) => Math.hypot(p[0] - truth.corners[k][0], p[1] - truth.corners[k][1]) < side * 0.04);
  if (ok) found++;
  const corners = ok ? q : truth.corners;
  const r = S.scan(gray, w, h, evalMode && !ok ? q : corners, { samples: !evalMode, cells: !evalMode });
  if (evalMode) {
    if (!r) { cellsTotal += 81; continue; }
    let all = true;
    for (let i = 0; i < 81; i++) {
      const want = truth.digits[i], got = r.digits[i];
      cellsTotal++;
      if (want) digitsTotal++;
      if (want === got) { cellsRight++; if (want) digitCellsRight++; } else { all = false; const k = `${want}->${got}`; confusions[k] = (confusions[k] || 0) + 1; }
    }
    if (all) puzzlesRight++;
    continue;
  }
  const kinds = truth.kinds || '';
  const put = (label, s) => {
    const rec = new Uint8Array(785);
    rec[0] = label;
    for (let k = 0; k < 784; k++) rec[k + 1] = Math.round(Math.max(0, Math.min(1, s[k])) * 255);
    records.push(rec);
  };
  for (let i = 0; i < 81; i++) {
    const s = r.samples[i];
    const want = truth.digits[i];
    if (want) digitsTotal++;
    // notes are told from digits before the network: never a "no digit" lesson
    if (kinds[i] === 'n') continue;
    if (s) { if (!want) extra++; put(want, s); }
    else if (want) missed++;
    // what an empty cell's grain, show-through or speck looks like when a
    // mark is forced out of it: "no digit" (one empty cell in eight)
    if (!want && (kinds[i] === 's' || (i * 7 + records.length) % 8 === 0)) {
      const forced = S.forcedMark(r.cells[i]);
      if (forced) { put(0, forced); forcedNeg++; }
    }
  }
}
const pct = (a, b) => (b ? (100 * a / b).toFixed(2) : '–') + ' %';
if (evalMode) {
  console.log(`${files.length} pictures: grid found ${pct(found, files.length)}, cells right ${pct(cellsRight, cellsTotal)}, digits right ${pct(digitCellsRight, digitsTotal)}, whole puzzles right ${pct(puzzlesRight, files.length)}`);
  const top = Object.entries(confusions).sort((a, b) => b[1] - a[1]).slice(0, 12);
  console.log('commonest misreadings (true->read):', top.map(([k, v]) => `${k} ${v}`).join(', '));
} else {
  const out = Buffer.concat(records.map((r) => Buffer.from(r)));
  if (append) fs.appendFileSync(outArg, out); else fs.writeFileSync(outArg, out);
  console.log(`${files.length} pictures: grid found ${pct(found, files.length)}; ${records.length} cells (${extra} cut with no given digit, ${forcedNeg} forced out of empty cells); digits missed ${missed} of ${digitsTotal} (${pct(missed, digitsTotal)})`);
}
