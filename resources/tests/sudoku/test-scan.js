#!/usr/bin/env node
/*
  sudoku.html's picture reader (resources/js/sudoku-scan.js) in Node.

      node resources/tests/sudoku/test-scan.js        # about a minute

  First its pieces on pictures made here in memory: the homography takes
  the unit square's corners to a quadrilateral's; a straight, clean grid
  is found where it was drawn, and found again turned over (light lines on
  dark, as a phone in dark mode shows them); an empty cell holds no digit.
  Then the whole reading on photos of puzzles that
  scripts/train-sudoku-digits.py draws for the occasion (Python with numpy
  and Pillow; this part is skipped, saying so, without them): newspapers'
  and books' and apps' grids in this Mac's fonts, at a slant, shadowed,
  blurred, grainy and JPEG-compressed, with a seed of their own so they are
  not the ones the reader was trained on. The grid must be found in most
  of them and nearly every cell read right. Last, frames as a phone's
  camera hands them over (grain, a shake, a darker room, compression, a
  newspaper's other side showing through), of real puzzles from the
  library: read and tidied as the page does, few digits may be left in
  cells that are empty, and most frames must come out exactly.
*/
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../../..');
const S = require(path.join(ROOT, 'resources/js/sudoku-scan.js'));
const C = require(path.join(ROOT, 'resources/js/sudoku-core.js'));

let checks = 0, failures = 0;
function check(label, ok, detail) {
  checks++;
  if (!ok) { failures++; console.log(`FAIL  ${label}${detail !== undefined ? ': ' + detail : ''}`); } else console.log(`ok    ${label}${detail !== undefined ? ' (' + detail + ')' : ''}`);
}

// ── Pieces ────────────────────────────────────────────────────────────────
console.log('# pieces');
{
  const q = [[10, 20], [110, 25], [120, 140], [5, 130]];
  const H = S.squareToQuad(q);
  const back = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => S.mapH(H, u, v));
  check('the homography takes the square\'s corners to the quadrilateral\'s', back.every((p, k) => Math.hypot(p[0] - q[k][0], p[1] - q[k][1]) < 1e-6));
}

// A clean grid drawn into a w x h picture, its corners at q (a parallelogram).
function drawGrid(w, h, x0, y0, side, dark) {
  const g = new Uint8Array(w * h).fill(dark ? 20 : 240);
  const ink = dark ? 230 : 25;
  const cp = side / 9;
  for (let k = 0; k <= 9; k++) {
    const t = k % 3 === 0 ? 4 : 1;
    const p = Math.round(x0 + k * cp), q2 = Math.round(y0 + k * cp);
    for (let y = y0; y <= y0 + side; y++) for (let d = 0; d < t; d++) g[y * w + p + d] = ink;
    for (let x = x0; x <= x0 + side; x++) for (let d = 0; d < t; d++) g[(q2 + d) * w + x] = ink;
  }
  return g;
}
for (const dark of [false, true]) {
  const w = 500, h = 600, x0 = 70, y0 = 120, side = 360;
  const g = drawGrid(w, h, x0, y0, side, dark);
  const q = S.locate(g, w, h);
  const want = [[x0, y0], [x0 + side, y0], [x0 + side, y0 + side], [x0, y0 + side]];
  const err = q ? Math.max(...q.map((p, k) => Math.hypot(p[0] - want[k][0], p[1] - want[k][1]))) : Infinity;
  check(`a clean grid${dark ? ', light on dark,' : ''} is found where it was drawn (within 2 % of its side)`, err < side * 0.02, err.toFixed(1) + ' px');
  if (q) {
    const r = S.scan(g, w, h, q);
    check(`...and an empty grid reads as empty${dark ? ' (light on dark)' : ''}`, r && r.digits.every((d) => d === 0));
  }
}
{
  const blank = new Uint8Array(400 * 400).fill(235);
  check('a picture with no grid gives no corners', S.locate(blank, 400, 400) === null);
  const cell = new Uint8Array(S.CELL * S.CELL).fill(240);
  check('an empty cell holds no digit', S.digitOf(cell) === null);
  for (let y = 20; y < 23; y++) for (let x = 22; x < 25; x++) cell[y * S.CELL + x] = 30;
  check('...nor does a speck in it', S.digitOf(cell) === null);
}

// ── Whole pictures ────────────────────────────────────────────────────────
console.log('\n# drawn photos');
let python = true;
try { execFileSync('python3', ['-c', 'import numpy, PIL'], { stdio: 'ignore' }); } catch (e) { python = false; }
const model = path.join(ROOT, 'resources/data/sudoku/digits.json');
if (!python) console.log('skipped: no python3 with numpy and Pillow to draw the photos');
else if (!fs.existsSync(model)) console.log('skipped: no digit reader (resources/data/sudoku/digits.json)');
else {
  S.setModel(JSON.parse(fs.readFileSync(model, 'utf8')));
  const n = +(process.env.SU_PICTURES || 60);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'su-scan-'));
  execFileSync('python3', [path.join(ROOT, 'scripts/train-sudoku-digits.py'), 'render', '--out', dir, '--n', String(n), '--seed', '424242'], { stdio: 'ignore' });
  const readPGM = (file) => {
    const buf = fs.readFileSync(file);
    let pos = 0;
    const token = () => {
      while (/\s/.test(String.fromCharCode(buf[pos]))) pos++;
      let s = '';
      while (!/\s/.test(String.fromCharCode(buf[pos]))) s += String.fromCharCode(buf[pos++]);
      return s;
    };
    token();
    const w = +token(), h = +token();
    token();
    pos++;
    return { gray: new Uint8Array(buf.buffer, buf.byteOffset + pos, w * h), w, h };
  };
  let found = 0, cells = 0, right = 0, digits = 0, digitsRight = 0, whole = 0, falseDigits = 0;
  for (let k = 0; k < n; k++) {
    const name = String(k).padStart(5, '0');
    const { gray, w, h } = readPGM(path.join(dir, name + '.pgm'));
    const truth = JSON.parse(fs.readFileSync(path.join(dir, name + '.json'), 'utf8'));
    const q = S.locate(gray, w, h);
    const side = Math.hypot(truth.corners[1][0] - truth.corners[0][0], truth.corners[1][1] - truth.corners[0][1]);
    const ok = q && q.every((p, i) => Math.hypot(p[0] - truth.corners[i][0], p[1] - truth.corners[i][1]) < side * 0.04);
    if (!ok) { cells += 81; continue; }
    found++;
    const r = S.scan(gray, w, h, q);
    let all = true;
    for (let i = 0; i < 81; i++) {
      cells++;
      const want = truth.digits[i], got = r.digits[i];
      if (want) digits++;
      if (want === got) { right++; if (want) digitsRight++; } else { all = false; if (!want) falseDigits++; }
    }
    if (all) whole++;
  }
  const pct = (a, b) => (100 * a / b).toFixed(1) + ' %';
  check('the grid is found in 90 % of the photos or more', found >= n * 0.9, `${found}/${n}`);
  check('in a found grid, 99 % of the given digits are read right or more', digitsRight >= digits * 0.99, `${digitsRight}/${digits}, ${pct(digitsRight, digits)}`);
  check('empty cells stay empty (at most one in 500 read as a digit)', falseDigits <= (cells - digits) / 500, `${falseDigits}`);
  check('two found grids in three or more read without a single mistake', whole >= found * 0.66, `${whole}/${found}`);
  fs.rmSync(dir, { recursive: true, force: true });

  // Frames from a phone's camera, of real puzzles from the library: grainy,
  // shaken a little, darker, compressed, the newspaper's other side showing
  // through. Read, tidied as the page tidies them, and compared.
  console.log('\n# a phone camera\'s frames of real puzzles');
  const cam = fs.mkdtempSync(path.join(os.tmpdir(), 'su-cam-'));
  const lines = [2, 3, 4, 5, 6].map((lv) => fs.readFileSync(path.join(ROOT, `resources/data/sudoku/l${lv}-00.txt`), 'utf8').split('\n')[lv * 11].slice(0, 81));
  fs.writeFileSync(path.join(cam, 'puzzles.txt'), lines.join('\n') + '\n');
  const m = +(process.env.SU_CAMERA || 40);
  execFileSync('python3', [path.join(ROOT, 'scripts/train-sudoku-digits.py'), 'render', '--out', path.join(cam, 'p'), '--n', String(m), '--seed', '97531', '--style', 'camera', '--puzzles', path.join(cam, 'puzzles.txt')], { stdio: 'ignore' });
  let got = 0, exact = 0, ready = 0, extra = 0, extraRaw = 0;
  for (let k = 0; k < m; k++) {
    const name = path.join(cam, 'p', String(k).padStart(5, '0'));
    const { gray, w, h } = readPGM(name + '.pgm');
    const truth = JSON.parse(fs.readFileSync(name + '.json', 'utf8'));
    // the grid where it is (within 4 % of its side); a grid found wrong
    // (its border bent away) is read wrong everywhere, which the review
    // shows at a glance and Adjust the corners mends
    const q = S.locate(gray, w, h);
    const side = Math.hypot(truth.corners[1][0] - truth.corners[0][0], truth.corners[1][1] - truth.corners[0][1]);
    if (!q || !q.every((p, i) => Math.hypot(p[0] - truth.corners[i][0], p[1] - truth.corners[i][1]) < side * 0.04)) continue;
    const r = S.scan(gray, w, h, q);
    got++;
    const t = C.tidyReading(r.digits, r.conf);
    let same = true;
    for (let i = 0; i < 81; i++) {
      if (!truth.digits[i] && r.digits[i]) extraRaw++;
      if (!truth.digits[i] && t.digits[i]) extra++;
      if (t.digits[i] !== truth.digits[i]) same = false;
    }
    if (same) exact++;
    if (C.solve(t.digits, { limit: 2 }).count === 1) ready++;
  }
  check('the grid is found where it is in 85 % of the frames or more', got >= m * 0.85, `${got}/${m}`);
  check('in those, after tidying, at most one digit in an empty cell in ten frames', extra <= got / 10, `${extraRaw} read, ${extra} left`);
  check('nine in ten of those read exactly, after tidying', exact >= got * 0.9, `${exact}/${got}`);
  check('...and are ready to play', ready >= got * 0.9, `${ready}/${got}`);
  fs.rmSync(cam, { recursive: true, force: true });
}

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
