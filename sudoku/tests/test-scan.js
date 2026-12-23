#!/usr/bin/env node
/*
  sudoku.html's picture reader (sudoku/js/sudoku-scan.js) in Node.

      node sudoku/tests/test-scan.js                 # under a minute
      node sudoku/tests/test-scan.js turned hand     # the parts named

  pieces    on pictures made here in memory: the homography takes the unit
            square's corners to a quadrilateral's; a straight, clean grid is
            found where it was drawn, both ways (locate, seek), and found
            again turned over (light lines on dark, as a phone in dark mode
            shows them); an empty cell holds no digit; a blank picture and
            ruled paper hold no grid; the smoothing for a second look.

  The rest on photos of puzzles that sudoku/scripts/train-sudoku-digits.py draws
  for the occasion (Python with numpy and Pillow; without them these parts
  are skipped, saying so), with seeds of their own, so that they are not the
  ones the reader was trained on:

  photos    newspapers' and books' and apps' grids in this Mac's fonts, at a
            slant, shadowed, blurred, grainy and JPEG-compressed: the grid
            must be found in most of them and nearly every cell read right by
            one reading (scan).
  frames    as a phone's camera hands them over (grain, a shake, a darker
            room, compression, a newspaper's other side showing through), of
            real puzzles from the library: one reading, tidied: few digits
            may be left in cells that are empty, and most must come out
            exactly.
  read      the same frames by the whole reading, as the page has them read:
            nearly all must be the puzzle that was drawn, and none may be
            taken for certain and be another.
  turned    the same on their side and upside down: turned back, with their
            corners.
  hand      the same with the corners put near the grid's by hand.
  none      the same with the grid painted over: no puzzle is found.
  typeface  the same read with a network that takes one digit for another
            each time it comes, as an unusual typeface may make it do: most
            must come out all the same, as marks that look alike are changed
            together.

  The pictures are drawn in sets, and each part goes over each set in a
  process of its own, side by side (SU_AT_ONCE, 6 at first; SU_PICTURES and
  SU_CAMERA: how many photos and frames there are, 60 and 40 at first).
*/
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile, execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const S = require(path.join(ROOT, 'sudoku/js/sudoku-scan.js'));
const C = require(path.join(ROOT, 'sudoku/js/sudoku-core.js'));

let checks = 0, failures = 0;
function check(label, ok, detail) {
  checks++;
  if (!ok) { failures++; console.log(`FAIL  ${label}${detail !== undefined ? ': ' + detail : ''}`); } else console.log(`ok    ${label}${detail !== undefined ? ' (' + detail + ')' : ''}`);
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

function readPGM(file) {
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
}
const model = path.join(ROOT, 'sudoku/data/digits.json');
const pct = (a, b) => (100 * a / b).toFixed(1) + ' %';
const sideOf = (t) => Math.hypot(t.corners[1][0] - t.corners[0][0], t.corners[1][1] - t.corners[0][1]);
// how far the corners found are from the grid's, as a share of its side
const off = (q, t) => (q ? Math.max(...q.map((p, i) => Math.hypot(p[0] - t.corners[i][0], p[1] - t.corners[i][1]))) / sideOf(t) : Infinity);
// what a reading comes to: 'right' (one solution, that of the puzzle drawn), 'another' or 'none'
function comesTo(digits, truth) {
  const s = digits && C.solve(Int8Array.from(digits), { limit: 2, nodeCap: 200000 });
  if (!s || s.count !== 1) return 'none';
  const want = C.solve(Int8Array.from(truth.digits), { limit: 1 }).solution;
  return s.solution.every((v, i) => v === want[i]) ? 'right' : 'another';
}
const readAll = (p, opts) => S.read(p.gray, p.w, p.h, C, Object.assign({ ms: 1e9 }, opts));
const once = (p, q) => { const r = S.scan(p.gray, p.w, p.h, q); return r && C.tidyReading(r.digits, r.conf).digits; };

function pieces() {
  {
    const q = [[10, 20], [110, 25], [120, 140], [5, 130]];
    const H = S.squareToQuad(q);
    const back = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => S.mapH(H, u, v));
    check('the homography takes the square\'s corners to the quadrilateral\'s', back.every((p, k) => Math.hypot(p[0] - q[k][0], p[1] - q[k][1]) < 1e-6));
  }

  for (const dark of [false, true]) {
    const w = 500, h = 600, x0 = 70, y0 = 120, side = 360;
    const g = drawGrid(w, h, x0, y0, side, dark);
    const q = S.locate(g, w, h);
    const want = [[x0, y0], [x0 + side, y0], [x0 + side, y0 + side], [x0, y0 + side]];
    const err = q ? Math.max(...q.map((p, k) => Math.hypot(p[0] - want[k][0], p[1] - want[k][1]))) : Infinity;
    check(`a clean grid${dark ? ', light on dark,' : ''} is found where it was drawn (within 2 % of its side)`, err < side * 0.02, err.toFixed(1) + ' px');
    const by = S.seek(g, w, h)[0];
    check(`...and so it is by its lines${dark ? ' (light on dark)' : ''}`, !!by && by.fit > 0.9 && Math.max(...by.q.map((p, k) => Math.hypot(p[0] - want[k][0], p[1] - want[k][1]))) < side * 0.02, by && by.fit.toFixed(2));
    if (q) {
      const r = S.scan(g, w, h, q);
      check(`...and an empty grid reads as empty${dark ? ' (light on dark)' : ''}`, r && r.digits.every((d) => d === 0));
    }
  }
  {
    const blank = new Uint8Array(400 * 400).fill(235);
    check('a picture with no grid gives no corners', S.locate(blank, 400, 400) === null);
    check('...nor does the search by lines find one in it', S.seek(blank, 400, 400).length === 0 && S.read(blank, 400, 400, C) === null);
    const ruled = (gap, slant) => Uint8Array.from({ length: 600 * 800 }, (_, i) => (((i / 600 | 0) + slant * (i % 600)) % gap < 2 ? 90 : 235));
    const taken = [[36, 0], [24, 0], [36, 0.05]].filter((p) => S.read(ruled(...p), 600, 800, C, { ms: 1e9 }) !== null);
    check('...nor is ruled paper a grid', taken.length === 0, taken.length ? taken.join(' ') : undefined);
    const w = 7, h = 6, dots = new Uint8Array(w * h);
    dots[2 * w + 3] = dots[0] = 160;
    const s = S.smooth(dots, w, h), at = (...p) => p.map(([x, y]) => s[y * w + x]).join(' ');
    check('smoothing leaves a level picture level, and gives a dot to its neighbours 1 2 1 each way, at the edge too', S.smooth(new Uint8Array(w * h).fill(200), w, h).every((v) => v === 200)
      && at([3, 2], [2, 2], [4, 2], [3, 1], [3, 3], [2, 1], [4, 3], [5, 2], [3, 4]) === '40 20 20 20 20 10 10 0 0' && at([0, 0], [1, 0], [0, 1], [1, 1]) === '90 30 30 10', at([3, 2], [2, 2], [0, 0]));
    const cell = new Uint8Array(S.CELL * S.CELL).fill(240);
    check('an empty cell holds no digit', S.digitOf(cell) === null);
    for (let y = 20; y < 23; y++) for (let x = 22; x < 25; x++) cell[y * S.CELL + x] = 30;
    check('...nor does a speck in it', S.digitOf(cell) === null);
  }
}

// The parts that go over pictures: `look` at one of them adds to the counts
// n (each begins at 0), and `judge` says what they come to in all.
const PARTS = {
  photos: {
    look(p, n) {
      const q = S.locate(p.gray, p.w, p.h);
      n.cells += 81;
      if (off(q, p.truth) >= 0.04) return;
      n.found++;
      const r = S.scan(p.gray, p.w, p.h, q);
      let all = true;
      for (let i = 0; i < 81; i++) {
        const want = p.truth.digits[i], got = r.digits[i];
        if (want) n.digits++;
        if (want === got) { if (want) n.right++; } else { all = false; if (!want) n.extra++; }
      }
      if (all) n.whole++;
    },
    judge(n) {
      check('the grid is found in 90 % of the photos or more', n.found >= n.all * 0.9, `${n.found}/${n.all}`);
      check('in a found grid, 99 % of the given digits are read right or more', n.right >= n.digits * 0.99, `${n.right}/${n.digits}, ${pct(n.right, n.digits)}`);
      check('empty cells stay empty (at most one in 500 read as a digit)', n.extra <= (n.cells - n.digits) / 500, `${n.extra}`);
      check('two found grids in three or more read without a single mistake', n.whole >= n.found * 0.66, `${n.whole}/${n.found}`);
    },
  },

  frames: {
    look(p, n) {
      // the grid where it is (within 4 % of its side): one found wrong (its
      // border bent away) is read wrong everywhere, and is the whole
      // reading's to mend
      const q = S.locate(p.gray, p.w, p.h);
      if (off(q, p.truth) >= 0.04) return;
      n.found++;
      const r = S.scan(p.gray, p.w, p.h, q), t = C.tidyReading(r.digits, r.conf);
      let same = true;
      for (let i = 0; i < 81; i++) {
        if (!p.truth.digits[i] && r.digits[i]) n.raw++;
        if (!p.truth.digits[i] && t.digits[i]) n.extra++;
        if (t.digits[i] !== p.truth.digits[i]) same = false;
      }
      if (same) n.exact++;
      if (C.solve(t.digits, { limit: 2 }).count === 1) n.ready++;
    },
    judge(n) {
      check('the grid is found where it is in 80 % of the frames or more', n.found >= n.all * 0.8, `${n.found}/${n.all}`);
      check('in those, after tidying, at most one digit in an empty cell in ten frames', n.extra <= n.found / 10, `${n.raw} read, ${n.extra} left`);
      check('nine in ten of those read exactly, after tidying', n.exact >= n.found * 0.9, `${n.exact}/${n.found}`);
      check('...and are ready to play', n.ready >= n.found * 0.9, `${n.ready}/${n.found}`);
    },
  },

  read: {
    look(p, n) {
      const r = readAll(p), what = comesTo(r && r.digits, p.truth);
      if (what === 'right') n.right++; else if (r && r.sure) n.falsely++;
    },
    judge(n) {
      check('the whole reading: 92 % of the frames or more are the puzzle that was drawn', n.right >= n.all * 0.92, `${n.right}/${n.all}`);
      check('...and none is taken for certain that is not', n.falsely === 0, `${n.falsely}`);
    },
  },

  turned: {
    look(p, n) {
      // turned 1, 2 or 3 quarters clockwise
      const turn = 1 + p.k % 3;
      let { gray: g, w, h } = p;
      for (let t = 0; t < turn; t++) {
        const o = new Uint8Array(g.length);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + h - 1 - y] = g[y * w + x];
        g = o; [w, h] = [h, w];
      }
      const lies = { gray: g, w, h }, r = readAll(lies);
      if (comesTo(r && r.digits, p.truth) === 'right') {
        n.right++;
        if ((r.turn + turn) % 4 === 0) n.back++;
        if (off(r.corners, p.truth) < 0.05) n.placed++;
      }
      if (p.k % 6 === 0) { n.still++; const s = readAll(lies, { still: true }); if (comesTo(s && s.digits, p.truth) === 'right') n.asIs++; }
    },
    judge(n) {
      check('on their side or upside down: 90 % of the frames or more are read right', n.right >= n.all * 0.9, `${n.right}/${n.all}`);
      check('...each turned back upright, with the corners where they are then', n.back === n.right && n.placed === n.right, `${n.back} and ${n.placed} of ${n.right}`);
      check('...but not where they are to be left as they lie', n.asIs === 0, `${n.asIs}/${n.still}`);
    },
  },

  hand: {
    look(p, n) {
      // each corner up to 5 % of the grid's side away, across and down
      const rnd = C.rng(77 + p.k), by = () => (rnd() * 2 - 1) * 0.05 * sideOf(p.truth);
      const q = p.truth.corners.map(([x, y]) => [x + by(), y + by()]);
      const r = readAll(p, { corners: q });
      if (comesTo(r && r.digits, p.truth) === 'right') n.right++;
      if (comesTo(once(p, q), p.truth) === 'right') n.once++;
    },
    judge(n) {
      check('with the corners put in by hand, up to 5 % off: 90 % or more are read right', n.right >= n.all * 0.9, `${n.right}/${n.all}; ${n.once} by the corners as they were put`);
    },
  },

  none: {
    look(p, n) {
      // the grid painted over with the shade above it
      const g = Uint8Array.from(p.gray), xs = p.truth.corners.map((c) => c[0]), ys = p.truth.corners.map((c) => c[1]);
      const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 6), x1 = Math.min(p.w - 1, Math.ceil(Math.max(...xs)) + 6);
      const y0 = Math.max(0, Math.floor(Math.min(...ys)) - 6), y1 = Math.min(p.h - 1, Math.ceil(Math.max(...ys)) + 6);
      const level = g[Math.max(0, y0 - 1) * p.w + x0];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * p.w + x] = Math.max(0, Math.min(255, level + (x * 7 + y * 13) % 9 - 4));
      const r = readAll({ gray: g, w: p.w, h: p.h });
      if (!r) n.none++; else if (r.sure || comesTo(r.digits, p.truth) !== 'none') n.read++;
    },
    judge(n) {
      check('with the grid painted over: no puzzle is found in 90 % or more', n.none >= n.all * 0.9, `${n.none}/${n.all}`);
      check('...and none is read out of the text around it', n.read === 0, `${n.read}`);
    },
  },

  typeface: {
    look(p, n) {
      const F = misled();
      const like = { 1: 7, 2: 7, 3: 8, 4: 9, 5: 6, 6: 5, 7: 1, 8: 3, 9: 4 };
      const often = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => p.truth.digits.filter((v) => v === d).length >= 2);
      const d = often[p.k * 5 % often.length];
      F.fool([d, like[d]]);
      const same = (x) => !!x && p.truth.digits.every((v, i) => v === x[i]);
      const r = F.read(p.gray, p.w, p.h, C, { ms: 1e9 }), s = F.scan(p.gray, p.w, p.h);
      if (same(r && r.digits)) n.exact++;
      if (same(s && C.tidyReading(s.digits, s.conf).digits)) n.once++;
    },
    judge(n) {
      check('a typeface that has one digit taken for another each time: 60 % of the frames or more are read as drawn', n.exact >= n.all * 0.6, `${n.exact}/${n.all}; ${n.once} by one reading`);
    },
  },
};

// The reader's own source with a network that takes one digit for another:
// 92 % of the digit's likelihood goes to one that looks like it.
let made = null;
function misled() {
  if (made) return made;
  const old = '    for (let i = 0; i < z.length; i++) p[i] /= sum;\n    return p;\n';
  const source = fs.readFileSync(path.join(ROOT, 'sudoku/js/sudoku-scan.js'), 'utf8');
  if (source.split(old).length !== 2) throw new Error('the last lines of classify() are not where this test looks for them');
  const m = { exports: {} };
  let pair = null;
  new Function('module', 'wrong', source.replace(old, old.replace('return p;', 'return wrong(p);')))(m, (p) => {
    if (pair) { const a = p[pair[0]]; p[pair[1]] += 0.92 * a; p[pair[0]] = 0.08 * a; }
    return p;
  });
  made = Object.assign({}, m.exports, { fool: (x) => { pair = x; } });
  made.setModel(JSON.parse(fs.readFileSync(model, 'utf8')));
  return made;
}

// ── The parts, side by side ───────────────────────────────────────────────
const args = process.argv.slice(2);
if (args[0] === '--look') {
  // one part over one set: its counts
  S.setModel(JSON.parse(fs.readFileSync(model, 'utf8')));
  const n = new Proxy({ all: 0 }, { get: (o, k) => (k in o || typeof k === 'symbol' || k === 'toJSON' ? o[k] : 0) });
  const [, part, dir] = args;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.pgm')).sort()) {
    const truth = JSON.parse(fs.readFileSync(path.join(dir, f.replace('.pgm', '.json')), 'utf8'));
    PARTS[part].look(Object.assign(readPGM(path.join(dir, f)), { k: n.all, truth }), n);
    n.all++;
  }
  console.log(JSON.stringify(n));
} else main(args).then((bad) => { process.exitCode = bad; });

async function main(names) {
  const known = ['pieces', ...Object.keys(PARTS)];
  const bad = names.filter((n) => !known.includes(n));
  if (bad.length) { console.log(`no such part: ${bad.join(', ')}; there are ${known.join(', ')}`); return 1; }
  let wanted = known.filter((n) => !names.length || names.includes(n));
  if (wanted[0] === 'pieces') { console.log('# pieces'); pieces(); wanted = wanted.slice(1); }
  let python = true;
  try { execFileSync('python3', ['-c', 'import numpy, PIL'], { stdio: 'ignore' }); } catch (e) { python = false; }
  const why = !python ? 'no python3 with numpy and Pillow to draw the photos' : !fs.existsSync(model) ? 'no digit reader (sudoku/data/digits.json)' : '';
  if (wanted.length && why) { console.log(`\nskipped, ${wanted.join(', ')}: ${why}`); wanted = []; }
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'su-scan-'));
  const atOnce = +(process.env.SU_AT_ONCE || 6);
  const run = (file, a) => new Promise((resolve, reject) => execFile(file, a, { maxBuffer: 1 << 26, env: Object.assign({}, process.env, { PYTHONDONTWRITEBYTECODE: '1' }) },
    (err, out, said) => (err ? reject(new Error(String(said || err).slice(-600))) : resolve(out))));
  // jobs (functions that give promises), so many at a time
  const all = async (jobs) => {
    const out = [];
    let k = 0;
    const lane = async () => { while (k < jobs.length) { const i = k++; out[i] = await jobs[i](); } };
    await Promise.all(Array.from({ length: Math.min(atOnce, jobs.length) }, lane));
    return out;
  };
  try {
    // the camera's frames are of real puzzles from the library
    const lines = [2, 3, 4, 5, 6].map((lv) => fs.readFileSync(path.join(ROOT, `sudoku/data/l${lv}-00.txt`), 'utf8').split('\n')[lv * 11].slice(0, 81));
    fs.writeFileSync(path.join(top, 'puzzles.txt'), lines.join('\n') + '\n');
    const sets = { photos: [], frames: [] };
    for (const [kind, many, seed, more] of [['photos', +(process.env.SU_PICTURES || 60), 424242, []], ['frames', +(process.env.SU_CAMERA || 40), 97531, ['--style', 'camera', '--puzzles', path.join(top, 'puzzles.txt')]]]) {
      if (!wanted.some((n) => (n === 'photos') === (kind === 'photos'))) continue;
      for (let left = many, k = 0; left > 0; left -= 15, k++) sets[kind].push({ dir: path.join(top, `${kind}-${k}`), n: Math.min(15, left), seed: seed + k, more });
    }
    await all([...sets.photos, ...sets.frames].map((x) => () => run('python3', [path.join(ROOT, 'sudoku/scripts/train-sudoku-digits.py'), 'render', '--out', x.dir, '--n', String(x.n), '--seed', String(x.seed), ...x.more])));
    const jobs = [];
    for (const n of wanted) for (const x of sets[n === 'photos' ? 'photos' : 'frames']) jobs.push({ n, x });
    const counts = await all(jobs.map(({ n, x }) => async () => JSON.parse(await run(process.execPath, [__filename, '--look', n, x.dir]))));
    for (const n of wanted) {
      const sum = new Proxy({}, { get: (o, k) => (k in o ? o[k] : 0) });
      jobs.forEach((j, i) => { if (j.n === n) for (const [k, v] of Object.entries(counts[i])) sum[k] += v; });
      console.log(`\n# ${n}`);
      PARTS[n].judge(sum);
    }
  } catch (e) { check('the pictures are drawn and looked at', false, e.message); }
  finally { fs.rmSync(top, { recursive: true, force: true }); }
  console.log(`\n${checks - failures}/${checks} checks passed`);
  return failures ? 1 : 0;
}
