#!/usr/bin/env node
/*
  Builds sudoku.html's library: resources/data/sudoku/l<level>-<chunk>.txt
  and resources/data/sudoku/index.json.

      node scripts/gen-sudoku-library.mjs                  # 10,000 a level
      node scripts/gen-sudoku-library.mjs --count 200 --out /tmp/lib --workers 4

  Every puzzle is made here, by the page's own generator
  (resources/js/sudoku-gen.js), and graded by its logic solver: nothing is
  taken from anywhere else. Each level's puzzles are sorted from the
  gentlest to the hardest (by the sum of their steps' scores) and numbered
  in that order; a chunk file holds 1,000 of them, one a line: the 81 cells
  (. for an empty one), a space, and the hardest step's score.

  index.json says how many each level has, and lists for each technique
  the puzzles that use it (as "level:number"), so that the training can
  find a position where that technique is the next step; and for each
  technique one example position for its lesson.

  The work is split over worker threads, each with a seed of its own, and
  the result is the same for the same --count, --workers and --seed. The
  numbering is the page's: once published, a level's puzzles are only ever
  added to, never reordered, or saved progress would point at other puzzles.
*/
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const JS = path.join(ROOT, 'resources/js');

if (!isMainThread) {
  const C = require(path.join(JS, 'sudoku-core.js'));
  const G = require(path.join(JS, 'sudoku-gen.js'));
  const { level, quota, seed } = workerData;
  const rand = C.rng(seed);
  const out = [];
  let tries = 0;
  while (out.length < quota) {
    tries++;
    const p = G.attempt(level, rand);
    if (!p) continue;
    out.push({ p: C.format(p.puzzle), score: p.score, total: p.total, used: Object.keys(p.used) });
    if (out.length % 50 === 0) parentPort.postMessage({ progress: out.length });
  }
  parentPort.postMessage({ done: out, tries });
} else {
  const args = process.argv.slice(2);
  const opt = (name, dflt) => {
    const k = args.indexOf('--' + name);
    return k >= 0 ? args[k + 1] : dflt;
  };
  const COUNT = +opt('count', 10000);
  const CHUNK = +opt('chunk', 1000);
  const WORKERS = +opt('workers', Math.max(1, os.cpus().length - 1));
  const SEED = +opt('seed', 20261129);
  const OUT = path.resolve(opt('out', path.join(ROOT, 'resources/data/sudoku')));
  const LEVELS = (opt('levels', '1-7')).split(',').flatMap((r) => {
    const [a, b] = r.split('-').map(Number);
    return Array.from({ length: (b || a) - a + 1 }, (_, k) => a + k);
  });
  const C = require(path.join(JS, 'sudoku-core.js'));
  const L = require(path.join(JS, 'sudoku-logic.js'));
  fs.mkdirSync(OUT, { recursive: true });

  const runLevel = (level) => new Promise((resolve) => {
    const per = Math.ceil(COUNT / WORKERS);
    const results = new Array(WORKERS);
    let finished = 0, made = 0, tries = 0;
    const t0 = Date.now();
    for (let w = 0; w < WORKERS; w++) {
      const quota = Math.min(per, COUNT - per * w);
      if (quota <= 0) { results[w] = []; finished++; continue; }
      const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { level, quota, seed: (SEED * 31 + level * 7919 + w * 104729) >>> 0 } });
      worker.on('message', (m) => {
        if (m.progress) {
          made += 50;
          if (made % 1000 === 0) process.stdout.write(`  level ${level}: ${made}/${COUNT}\r`);
        }
        if (m.done) {
          results[w] = m.done;
          tries += m.tries;
          finished++;
          if (finished === WORKERS) {
            console.log(`  level ${level}: ${COUNT} in ${((Date.now() - t0) / 1000).toFixed(0)} s (${tries} attempts)`);
            resolve(results.flat());
          }
        }
      });
      worker.on('error', (e) => { console.error(e); process.exit(1); });
    }
  });

  const index = { version: 1, made: new Date().toISOString().slice(0, 10), chunk: CHUNK, levels: {}, uses: {}, examples: {} };
  const seen = new Set();
  const uses = {};
  for (const level of LEVELS) {
    let list = await runLevel(level);
    list = list.filter((x) => (seen.has(x.p) ? false : (seen.add(x.p), true)));
    list.sort((a, b) => a.total - b.total || (a.p < b.p ? -1 : 1));
    index.levels[level] = { count: list.length };
    for (let c = 0; c * CHUNK < list.length; c++) {
      const part = list.slice(c * CHUNK, (c + 1) * CHUNK);
      const text = part.map((x) => `${x.p} ${x.score.toFixed(2)}`).join('\n') + '\n';
      fs.writeFileSync(path.join(OUT, `l${level}-${String(c).padStart(2, '0')}.txt`), text);
    }
    list.forEach((x, n) => {
      for (const t of x.used) (uses[t] = uses[t] || []).push([level, n + 1]);
    });
  }

  // For each technique, up to 300 puzzles that use it, spread over the
  // levels and numbers (every k-th), and the example for its lesson: of the
  // first candidates, the one whose step draws the fewest cells.
  for (const t of L.TECHNIQUES) {
    const all = uses[t.id] || [];
    const want = 300;
    const step = Math.max(1, Math.floor(all.length / want));
    const pick = [];
    for (let k = 0; k < all.length && pick.length < want; k += step) pick.push(all[k]);
    index.uses[t.id] = pick.map(([l, n]) => `${l}:${n}`).join(',');
    let best = null;
    for (const [l, n] of pick.slice(0, 40)) {
      const file = path.join(OUT, `l${l}-${String(Math.floor((n - 1) / CHUNK)).padStart(2, '0')}.txt`);
      const line = fs.readFileSync(file, 'utf8').split('\n')[(n - 1) % CHUNK];
      const puzzle = C.parse(line.slice(0, 81));
      const s = L.makeState(puzzle);
      for (let k = 0; k < 400 && !L.isSolved(s); k++) {
        const st = L.nextStep(s);
        if (!st) break;
        if (st.t === t.id) {
          const size = (st.hl.cells || []).length + st.elim.length + st.place.length;
          if (!best || size < best.size) best = { size, ref: `${l}:${n}` };
          break;
        }
        L.apply(s, st);
      }
    }
    if (best) index.examples[t.id] = best.ref;
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  const counts = L.TECHNIQUES.map((t) => `${t.id} ${(uses[t.id] || []).length}`).join(', ');
  console.log('uses:', counts);
}
