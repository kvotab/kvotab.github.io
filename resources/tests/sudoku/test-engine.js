#!/usr/bin/env node
/*
  sudoku.html's engine in Node: the grid and the exact solver (SU_CORE), the
  logic solver and its techniques (SU_LOGIC), the generator (SU_GEN), the
  words (SU_TEXT), the lessons (SU_LESSONS) and the library
  (resources/data/sudoku).

      node resources/tests/sudoku/test-engine.js          # about ten seconds
      SU_QUICK=1 node resources/tests/sudoku/test-engine.js

  Everything is seeded, so a failure comes back the same every time.
*/
'use strict';
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '../../..');
const C = require(path.join(ROOT, 'resources/js/sudoku-core.js'));
const L = require(path.join(ROOT, 'resources/js/sudoku-logic.js'));
const G = require(path.join(ROOT, 'resources/js/sudoku-gen.js'));
const X = require(path.join(ROOT, 'resources/js/sudoku-text.js'));
const LS = require(path.join(ROOT, 'resources/js/sudoku-lessons.js'));
const QUICK = !!process.env.SU_QUICK;

let checks = 0, failures = 0;
function check(label, ok, detail) {
  checks++;
  if (!ok) { failures++; console.log(`FAIL  ${label}${detail !== undefined ? ': ' + detail : ''}`); } else console.log(`ok    ${label}`);
}
const section = (name) => console.log(`\n# ${name}`);

// A valid finished grid: every unit holds 1-9.
const valid = (g) => C.UNITS.every((U) => new Set(U.map((i) => g[i])).size === 9 && U.every((i) => g[i] >= 1 && g[i] <= 9));

// ── The grid ──────────────────────────────────────────────────────────────
section('the grid');
check('81 cells, 27 units of 9, 20 peers each', C.UNITS.length === 27 && C.UNITS.every((u) => u.length === 9) && C.PEERS.every((p) => p.length === 20));
check('row, column and box of cell 40 (the centre)', C.ROW[40] === 4 && C.COL[40] === 4 && C.BOX[40] === 4);
check('box 8 is the bottom-right box', C.UNITS[26].join(',') === '60,61,62,69,70,71,78,79,80');
check('masks: popcount and digits', C.POP[0x1ff] === 9 && C.DIGITS[0b101].join('') === '13' && C.DIG[0b1000] === 4);

section('text');
const P1 = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const p1 = C.parse(P1);
check('81 digits with 0 for empty', p1 && p1.length === 81 && p1[0] === 5 && p1[2] === 0);
check('dots for empty and a grid drawn round it', !!C.parse('53..7....|6..195...\n.98....6.+8...6...3\n4..8.3..17...2...6\n.6....28....419..5....8..79'));
check('dashes as empty when that makes 81', !!C.parse(P1.replace(/0/g, '-')));
check('too few cells is no puzzle', C.parse('123') === null);
check('format back', C.format(p1, '0') === P1);

section('the exact solver');
const r1 = C.solve(p1);
check('a proper puzzle has one solution', r1.count === 1 && valid(r1.solution));
check('the solution keeps every clue', p1.every((d, i) => !d || r1.solution[i] === d));
const open = Int8Array.from(p1); open[0] = 0; open[1] = 0; open[4] = 0; open[9] = 0; open[12] = 0; open[13] = 0;
check('fewer clues: several solutions', C.solve(open).count === 2);
const broken = Int8Array.from(p1); broken[2] = 5;
check('a digit twice in a row: no solution', C.solve(broken).count === 0);
check('an empty grid: many solutions', C.solutionCount(new Int8Array(81), 2) === 2);
const capped = C.solve(new Int8Array(81), { limit: 1000000, nodeCap: 50 });
check('the node cap gives up with count -1', capped.count === -1);
check('conflicts: both cells of a clash', (() => { const c = C.conflicts(broken); return c.has(0) && c.has(2); })());
check('candidates: a filled cell has none, r1c3 has 1 2 4', (() => { const c = C.candidates(p1); return c[0] === 0 && C.DIGITS[c[2]].join('') === '124'; })());

section('tidying a puzzle read off a picture');
{
  const q = Int8Array.from(p1); q[2] = 5; q[3] = 9;     // a digit that clashes, and one that leaves no solution
  const conf = new Float32Array(81).fill(0.99); conf[2] = 0.6; conf[3] = 0.7;
  const r = C.tidyReading(q, conf);
  check('digits that are not there come out, the least sure first', C.format(r.digits, '0') === P1 && r.removed.get(2) === 5 && r.removed.get(3) === 9);
  const same = C.tidyReading(p1, new Float32Array(81).fill(0.95));
  check('a reading that can be solved stays as it is', C.format(same.digits, '0') === P1 && same.removed.size === 0);
  const hopeless = Int8Array.from(p1);
  for (let i = 0; i < 81; i++) if (!hopeless[i]) { hopeless[i] = 5; }   // fives everywhere: more than six would have to go
  const h = C.tidyReading(hopeless, new Float32Array(81).fill(0.9));
  check('a reading too broken to mend is handed back as read', C.format(h.digits) === C.format(hopeless) && h.removed.size === 0);
}

section('random grids and digging');
const rand = C.rng(12345);
const g1 = C.fullGrid(rand);
check('a random full grid is valid', valid(g1));
check('the same seed gives the same grid', C.format(C.fullGrid(C.rng(777))) === C.format(C.fullGrid(C.rng(777))));
check('different seeds give different grids', C.format(C.fullGrid(C.rng(1))) !== C.format(C.fullGrid(C.rng(2))));
const dug = C.dig(g1, C.rng(5), { symmetry: 'rot180' });
check('a dug puzzle has one solution', C.isUnique(dug));
check('...and keeps its 180-degree symmetry', dug.every((d, i) => !!d === !!dug[80 - i]));
check('...and every clue is the grid\'s', dug.every((d, i) => !d || d === g1[i]));
const minimal = C.dig(g1, C.rng(6), { symmetry: 'none' });
check('without symmetry it is minimal: no clue can go', (() => {
  for (let i = 0; i < 81; i++) {
    if (!minimal[i]) continue;
    const t = Int8Array.from(minimal); t[i] = 0;
    if (C.isUnique(t)) return false;
  }
  return true;
})());
for (const sym of C.SYMMETRIES) {
  const o = C.orbits(sym);
  check(`orbits of ${sym} cover every cell once`, o.flat().sort((a, b) => a - b).join(',') === Array.from({ length: 81 }, (_, i) => i).join(','));
}
const tr = C.transform(p1, C.rng(3));
check('a transformed puzzle is still proper', C.isUnique(tr));
check('...needs the same techniques', L.rate(tr).level === L.rate(p1).level && L.rate(tr).score === L.rate(p1).score);

// ── The logic solver ──────────────────────────────────────────────────────
section('the logic solver: every step agrees with the solution');
let bad = 0, unsolved = 0, steps = 0;
const used = {};
const N = QUICK ? 150 : 900;
for (let k = 0; k < N; k++) {
  const rr = C.rng(90000 + k);
  const sol = C.fullGrid(rr);
  const puz = C.dig(sol, rr, { symmetry: k % 2 ? 'none' : 'rot180' });
  const s = L.makeState(puz);
  for (let n = 0; n < 400 && !L.isSolved(s); n++) {
    const st = L.nextStep(s, { solution: sol });
    if (!st) { unsolved++; break; }
    for (const [i, d] of st.place) if (sol[i] !== d) bad++;
    for (const [i, d] of st.elim) if (sol[i] === d) bad++;
    if (!st.place.length && !st.elim.length) bad++;
    used[st.t] = (used[st.t] || 0) + 1;
    L.apply(s, st);
    steps++;
  }
}
check(`${N} random puzzles, ${steps} steps: no wrong digit placed, no right candidate removed`, bad === 0, bad);
check('every puzzle solved by logic alone', unsolved === 0, unsolved);
check('the trial (a digit from the solution) never needed', !used.trial, used.trial);

section('each technique on a position where it is the next step');
const INDEX = JSON.parse(fs.readFileSync(path.join(ROOT, 'resources/data/sudoku/index.json'), 'utf8'));
const chunks = new Map();
function libPuzzle(level, n) {
  const c = Math.floor((n - 1) / INDEX.chunk);
  const key = level + ':' + c;
  if (!chunks.has(key)) chunks.set(key, fs.readFileSync(path.join(ROOT, `resources/data/sudoku/l${level}-${String(c).padStart(2, '0')}.txt`), 'utf8').split('\n').filter(Boolean));
  const line = chunks.get(key)[(n - 1) % INDEX.chunk];
  return { puzzle: C.parse(line.slice(0, 81)), score: parseFloat(line.slice(82)) };
}
for (const t of L.TECHNIQUES) {
  if (t.id === 'trial' || t.id === 'forcingNet') continue;
  const refs = (INDEX.uses[t.id] || '').split(',').filter(Boolean).slice(0, QUICK ? 2 : 6);
  let found = 0, ok = true, textsOk = true, onlyOk = true;
  for (const ref of refs) {
    const [lv, n] = ref.split(':').map(Number);
    const { puzzle } = libPuzzle(lv, n);
    const sol = C.solve(puzzle).solution;
    const s = L.makeState(puzzle);
    for (let k = 0; k < 400 && !L.isSolved(s); k++) {
      const st = L.nextStep(s, { solution: sol });
      if (!st) break;
      if (st.t === t.id) {
        found++;
        for (const [i, d] of st.place) if (sol[i] !== d) ok = false;
        for (const [i, d] of st.elim) if (sol[i] === d) ok = false;
        // the technique alone finds it too (what the training asks for)
        const alone = L.allSteps(s, { only: new Set([t.id]), limit: 50 });
        if (!alone.length) onlyOk = false;
        for (const lang of ['en', 'sv']) for (let lv2 = 1; lv2 <= 4; lv2++) {
          const h = X.hint(st, lv2, lang, s);
          if (!h.text || /undefined|NaN|null|\[object/.test(h.title + h.text)) textsOk = false;
        }
        break;
      }
      L.apply(s, st);
    }
  }
  check(`${t.id}: found on ${found} of ${refs.length} library positions, sound, alone, in words`, refs.length > 0 && found === refs.length && ok && onlyOk && textsOk, `found ${found}/${refs.length} ok ${ok} alone ${onlyOk} texts ${textsOk}`);
}

section('uniqueness techniques stay out when a puzzle may have several solutions');
{
  const refs = (INDEX.uses.uniqueRect1 || '').split(',').filter(Boolean).slice(0, 3);
  let without = 0;
  for (const ref of refs) {
    const [lv, n] = ref.split(':').map(Number);
    const r = L.solve(libPuzzle(lv, n).puzzle, { unique: false });
    if (!Object.keys(r.used).some((id) => L.UNIQUENESS.has(id))) without++;
  }
  check('unique: false never uses a unique rectangle or BUG+1', without === refs.length, `${without}/${refs.length}`);
}

section('the library');
check('seven levels of 10,000', [1, 2, 3, 4, 5, 6, 7].every((lv) => INDEX.levels[lv] && INDEX.levels[lv].count === 10000));
check('every chunk file is there, 1,000 lines each', [1, 2, 3, 4, 5, 6, 7].every((lv) => Array.from({ length: 10 }, (_, c) => path.join(ROOT, `resources/data/sudoku/l${lv}-${String(c).padStart(2, '0')}.txt`)).every((f) => fs.existsSync(f) && fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).length === 1000)));
{
  const per = QUICK ? 6 : 25;
  let levelOk = 0, uniqueOk = 0, total = 0, sortedOk = true, clueOk = true;
  const seen = new Set();
  let dup = false;
  for (const lv of [1, 2, 3, 4, 5, 6, 7]) {
    let lastTotal = -1;
    for (let k = 0; k < per; k++) {
      const n = 1 + Math.floor((k / per) * 9999);
      const { puzzle, score } = libPuzzle(lv, n);
      const key = C.format(puzzle);
      if (seen.has(key)) dup = true;
      seen.add(key);
      total++;
      if (C.isUnique(puzzle)) uniqueOk++;
      const r = L.rate(puzzle);
      const clues = C.filled(puzzle);
      let level = r.level;
      if (level === 1 && clues < 36) level = 2;
      if (level === lv && Math.abs(r.score - score) < 1e-9) levelOk++;
      if (lv === 1 && clues < 36) clueOk = false;
      if (r.total < lastTotal - 1e-9) sortedOk = false;
      lastTotal = r.total;
    }
  }
  check(`${total} puzzles across the levels have one solution each`, uniqueOk === total, `${uniqueOk}/${total}`);
  check('...are graded at the level of their file, with the score written beside them', levelOk === total, `${levelOk}/${total}`);
  check('...Beginner keeps 36 clues or more', clueOk);
  check('...each level runs from its gentlest to its hardest', sortedOk);
  check('...no puzzle twice', !dup);
}
check('every technique a lesson teaches has puzzles to practise on', LS.LESSONS.every((l) => l.techs.some((t) => (INDEX.uses[t] || '').length)));
check('every lesson has an example position', LS.LESSONS.every((l) => l.techs.some((t) => INDEX.examples[t])));

section('making new puzzles');
for (const lv of QUICK ? [1, 2, 3] : [1, 2, 3, 4, 5, 6]) {
  const p = G.make(lv, C.rng(4000 + lv), { tries: 3000 });
  // Easy: singles alone, and fewer than 36 clues if hidden singles do
  const graded = p ? (L.rate(p.puzzle).level === 1 && p.clues < 36 ? 2 : L.rate(p.puzzle).level) : 0;
  const ok = p && C.isUnique(p.puzzle) && graded === lv && (lv !== 1 || p.clues >= 36);
  check(`a new ${L.LEVELS[lv]} puzzle is proper and needs that level`, !!ok, p ? `level ${graded}, clues ${p.clues}` : 'none made');
}
check('the same seed makes the same puzzle', C.format(G.make(3, C.rng(9)).puzzle) === C.format(G.make(3, C.rng(9)).puzzle));

section('words and lessons');
check('every technique has a name and a line in both languages', L.TECHNIQUES.every((t) => X.NAMES[t.id] && X.SHORT[t.id] && X.NAMES[t.id].every(Boolean) && X.SHORT[t.id].every(Boolean)));
check('every lesson names techniques that exist', LS.LESSONS.every((l) => l.techs.every((t) => L.TECH[t])));
check('every technique but the last resorts belongs to a lesson', L.TECHNIQUES.filter((t) => t.id !== 'trial').every((t) => LS.OF_TECH[t.id]));
check('every lesson has its words in both languages', LS.LESSONS.every((l) => l.text.en.length && l.text.sv.length === l.text.en.length && l.title.every(Boolean)));
check('the words never say how the page used to be', LS.LESSONS.every((l) => !/\b(until|used to|no longer|anymore|tidigare|inte längre)\b/i.test(l.text.en.join(' ') + l.text.sv.join(' '))));
{
  const s = L.makeState(p1);
  const st = L.nextStep(s);
  const h = X.hint(st, 4, 'sv', s);
  check('a Swedish hint is in Swedish', /\b(är|kan|bara|så)\b/.test(h.text), h.text);
  const e = X.hint(st, 4, 'en', s);
  check('an English hint is in English', /\b(is|can|only|so)\b/.test(e.text), e.text);
}
check('removals of the same cells are said together', X.words.en.elims([[3, 4], [3, 9], [5, 2]]) === '2 from r1c6; 4 and 9 from r1c4');
check('a group of cells is named as one', X.words.en.cell([3, 5]) === 'r1c46');

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
