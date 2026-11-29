/* ==========================================================================
   SUDOKU - THE GRID, THE EXACT SOLVER AND THE GENERATOR

   The parts of sudoku.html that know nothing of the page, so that Node can
   run them (resources/tests/sudoku):

     geometry   cells 0..80 row by row; the 27 units, rows 0-8, columns
                9-17 and boxes 18-26; each cell's 20 peers;
     masks      a set of digits as 9 bits, bit d-1 for digit d;
     text       a puzzle from text (81 digits, 0 or . for an empty cell, any
                grid drawing around them) and back;
     solve      the exact solver: naked and hidden singles over and over,
                then a guess in the cell with the fewest candidates; it
                counts solutions up to a limit, so it tells a proper puzzle
                (one solution) from a broken one (none) or an open one
                (several);
     generate   a random full grid, and a puzzle dug out of it, a cell (or a
                symmetric pair of cells) at a time, for as long as a test the
                caller gives still holds;
     random     a small seeded generator, so that the same seed gives the
                same puzzle on every device.
   ========================================================================== */

const SU_CORE = (() => {
  'use strict';

  // ── Geometry ──────────────────────────────────────────────────────────────

  const ROW = new Uint8Array(81);
  const COL = new Uint8Array(81);
  const BOX = new Uint8Array(81);
  for (let i = 0; i < 81; i++) {
    ROW[i] = (i / 9) | 0;
    COL[i] = i % 9;
    BOX[i] = ((ROW[i] / 3) | 0) * 3 + ((COL[i] / 3) | 0);
  }

  // UNITS[u]: the nine cells of unit u, in reading order.
  const UNITS = [];
  for (let r = 0; r < 9; r++) UNITS.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) UNITS.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) {
    const r0 = ((b / 3) | 0) * 3, c0 = (b % 3) * 3, u = [];
    for (let k = 0; k < 9; k++) u.push((r0 + ((k / 3) | 0)) * 9 + c0 + (k % 3));
    UNITS.push(u);
  }
  // A cell's three units: its row, its column and its box.
  const CELL_UNITS = [];
  for (let i = 0; i < 81; i++) CELL_UNITS.push([ROW[i], 9 + COL[i], 18 + BOX[i]]);
  // PEERS[i]: the 20 other cells that share a unit with cell i.
  const PEERS = [];
  const IS_PEER = new Uint8Array(81 * 81);
  for (let i = 0; i < 81; i++) {
    const set = new Set();
    for (const u of CELL_UNITS[i]) for (const j of UNITS[u]) if (j !== i) set.add(j);
    const list = [...set].sort((a, b) => a - b);
    PEERS.push(Int8Array.from(list));
    for (const j of list) IS_PEER[i * 81 + j] = 1;
  }
  const sees = (a, b) => IS_PEER[a * 81 + b] === 1;

  // ── Masks ─────────────────────────────────────────────────────────────────

  const ALL = 0x1ff;
  const BIT = [0, 1, 2, 4, 8, 16, 32, 64, 128, 256];
  const POP = new Uint8Array(512);       // how many digits
  const DIG = new Int8Array(512);        // the digit of a one-digit mask, else 0
  const DIGITS = [];                     // the digits of a mask, in order
  const LOWIDX = new Int8Array(512);     // the index (0..8) of the lowest bit
  for (let m = 0; m < 512; m++) {
    const ds = [];
    for (let d = 1; d <= 9; d++) if (m & BIT[d]) ds.push(d);
    POP[m] = ds.length;
    DIG[m] = ds.length === 1 ? ds[0] : 0;
    DIGITS.push(ds);
    LOWIDX[m] = ds.length ? ds[0] - 1 : -1;
  }
  const maskOf = (digits) => digits.reduce((m, d) => m | BIT[d], 0);

  // The candidates the rules leave each empty cell: the digits none of its
  // peers holds. A filled cell gets 0.
  function candidates(values) {
    const c = new Uint16Array(81);
    for (let i = 0; i < 81; i++) {
      if (values[i]) continue;
      let seen = 0;
      const P = PEERS[i];
      for (let k = 0; k < 20; k++) seen |= BIT[values[P[k]]];
      c[i] = ALL & ~seen;
    }
    return c;
  }

  // The cells whose digit another cell of one of its units also holds.
  function conflicts(values) {
    const bad = new Set();
    for (const U of UNITS) {
      const at = new Array(10).fill(-1);
      for (const i of U) {
        const d = values[i];
        if (!d) continue;
        if (at[d] >= 0) { bad.add(i); bad.add(at[d]); } else at[d] = i;
      }
    }
    return bad;
  }

  const filled = (values) => { let n = 0; for (let i = 0; i < 81; i++) if (values[i]) n++; return n; };

  // ── Text ──────────────────────────────────────────────────────────────────

  // A puzzle out of text: the digits 1-9 and an empty-cell mark (0 or .),
  // read in order, with anything else around them (spaces, line breaks, a
  // grid drawn with | - +) left out. When that does not give 81 cells, -, _,
  // * and x are taken as empty cells too, as some sites write them.
  function parse(text) {
    if (typeof text !== 'string') return null;
    const s = text.trim();
    const tryWith = (re) => {
      const cells = s.match(re);
      if (!cells || cells.length !== 81) return null;
      return Int8Array.from(cells, (ch) => (ch >= '1' && ch <= '9' ? ch.charCodeAt(0) - 48 : 0));
    };
    return tryWith(/[0-9.]/g) || tryWith(/[0-9.\-_*xX]/g);
  }

  function format(values, blank) {
    const b = blank === undefined ? '.' : blank;
    let s = '';
    for (let i = 0; i < 81; i++) s += values[i] ? String(values[i]) : b;
    return s;
  }

  // ── Random ────────────────────────────────────────────────────────────────

  // mulberry32: 32 bits of state, the same numbers everywhere for a seed.
  function rng(seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.int = (n) => Math.floor(next() * n);
    next.shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    };
    return next;
  }

  // A text's 32-bit hash (FNV-1a), for seeds made from names and dates.
  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  // ── The exact solver ──────────────────────────────────────────────────────

  // Each level of the search keeps a copy of the 81 candidate sets (SC) and
  // of which solved cells have been taken out of their peers (SD).
  const DEPTH = 82;
  const SC = new Uint16Array(DEPTH * 81);
  const SD = new Uint8Array(DEPTH * 81);
  let found = 0;
  let limit = 2;
  let first = null;
  let rand = null;
  let nodes = 0;
  let nodeCap = Infinity;

  // Singles until nothing changes. False when the grid breaks: a cell with
  // no candidate, a digit with no place in a unit, or two digits that each
  // have only one cell left, the same one.
  function propagate(off) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < 81; i++) {
        const m = SC[off + i];
        if (m === 0) return false;
        if (SD[off + i] === 0 && (m & (m - 1)) === 0) {
          SD[off + i] = 1;
          const P = PEERS[i];
          for (let k = 0; k < 20; k++) {
            const j = off + P[k];
            const n = SC[j];
            if (n & m) {
              if (n === m) return false;
              SC[j] = n & ~m;
              changed = true;
            }
          }
        }
      }
      if (changed) continue;
      for (let u = 0; u < 27; u++) {
        const U = UNITS[u];
        let at1 = 0, at2 = 0;
        for (let k = 0; k < 9; k++) {
          const m = SC[off + U[k]];
          at2 |= at1 & m;
          at1 |= m;
        }
        if (at1 !== ALL) return false;
        const once = at1 & ~at2;
        if (!once) continue;
        for (let k = 0; k < 9; k++) {
          const j = off + U[k];
          const m = SC[j];
          if ((m & once) && (m & (m - 1))) {
            const b = m & once;
            if (b & (b - 1)) return false;
            SC[j] = b;
            changed = true;
          }
        }
      }
    }
    return true;
  }

  function search(depth) {
    const off = depth * 81;
    if (++nodes > nodeCap) return;
    if (!propagate(off)) return;
    let best = -1, bestPop = 10;
    for (let i = 0; i < 81; i++) {
      const p = POP[SC[off + i]];
      if (p > 1 && p < bestPop) {
        best = i;
        bestPop = p;
        if (p === 2) break;
      }
    }
    if (best < 0) {
      found++;
      if (found === 1) {
        first = new Int8Array(81);
        for (let i = 0; i < 81; i++) first[i] = DIG[SC[off + i]];
      }
      return;
    }
    const noff = off + 81;
    let m = SC[off + best];
    const order = DIGITS[m];
    const ds = rand ? rand.shuffle(order.slice()) : order;
    for (let k = 0; k < ds.length; k++) {
      SC.copyWithin(noff, off, off + 81);
      SD.copyWithin(noff, off, off + 81);
      SC[noff + best] = BIT[ds[k]];
      search(depth + 1);
      if (found >= limit || nodes > nodeCap) return;
    }
  }

  // solve(values, { limit, rand, nodeCap }) -> { count, solution, nodes }.
  // count stops at the limit (2 by default: enough to tell one solution
  // from several). solution is the first one found, or null. With rand the
  // guesses take the digits in a shuffled order (for random full grids).
  // nodeCap gives up after so many search nodes (count is then -1).
  function solve(values, opts) {
    const o = opts || {};
    limit = o.limit || 2;
    rand = o.rand || null;
    nodeCap = o.nodeCap || Infinity;
    found = 0;
    first = null;
    nodes = 0;
    for (let i = 0; i < 81; i++) {
      const d = values[i] | 0;
      SC[i] = d >= 1 && d <= 9 ? BIT[d] : ALL;
      SD[i] = 0;
    }
    if (o.cands) for (let i = 0; i < 81; i++) if (!(values[i] | 0)) SC[i] = o.cands[i];
    search(0);
    const out = { count: nodes > nodeCap ? -1 : found, solution: first, nodes };
    rand = null;
    return out;
  }

  const solutionCount = (values, max) => solve(values, { limit: max || 2 }).count;
  const isUnique = (values) => solve(values, { limit: 2 }).count === 1;

  // ── Generating ────────────────────────────────────────────────────────────

  function fullGrid(random) {
    const empty = new Int8Array(81);
    return solve(empty, { limit: 1, rand: random }).solution;
  }

  // The cells that move together when the clues keep a symmetry.
  const SYMMETRIES = ['none', 'rot180', 'rot90', 'mirror', 'diagonal'];
  function orbits(symmetry) {
    const seen = new Uint8Array(81);
    const out = [];
    const image = {
      none: () => [],
      rot180: (r, c) => [[8 - r, 8 - c]],
      rot90: (r, c) => [[c, 8 - r], [8 - r, 8 - c], [8 - c, r]],
      mirror: (r, c) => [[r, 8 - c]],
      diagonal: (r, c) => [[c, r]],
    }[symmetry] || (() => []);
    for (let i = 0; i < 81; i++) {
      if (seen[i]) continue;
      const set = [i];
      seen[i] = 1;
      for (const [r, c] of image(ROW[i], COL[i])) {
        const j = r * 9 + c;
        if (!seen[j]) { seen[j] = 1; set.push(j); }
      }
      out.push(set);
    }
    return out;
  }

  // Digs a puzzle out of a full grid: takes clues away, an orbit of the
  // symmetry at a time in a random order, keeping each removal only while
  // keep(puzzle) holds (by default: one solution). Stops at minClues.
  function dig(solution, random, opts) {
    const o = opts || {};
    const keep = o.keep || isUnique;
    const minClues = o.minClues || 17;
    const puzzle = Int8Array.from(solution);
    const groups = random.shuffle(orbits(o.symmetry || 'none'));
    let clues = 81;
    for (const g of groups) {
      if (clues - g.length < minClues) continue;
      for (const i of g) puzzle[i] = 0;
      if (keep(puzzle)) clues -= g.length;
      else for (const i of g) puzzle[i] = solution[i];
    }
    return puzzle;
  }

  // ── Transforms ────────────────────────────────────────────────────────────

  // The same puzzle seen another way: the digits renamed, rows swapped
  // within their band and bands swapped, the same for columns, and perhaps
  // turned over its diagonal. Every solving step carries over, so the
  // difficulty is the same.
  function transform(values, random) {
    const digits = random.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const lines = () => {
      const bands = random.shuffle([0, 1, 2]);
      const out = [];
      for (const b of bands) for (const k of random.shuffle([0, 1, 2])) out.push(b * 3 + k);
      return out;
    };
    const rows = lines(), cols = lines();
    const flip = random() < 0.5;
    const out = new Int8Array(81);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const src = rows[r] * 9 + cols[c];
        const dst = flip ? c * 9 + r : r * 9 + c;
        const d = values[src];
        out[dst] = d ? digits[d - 1] : 0;
      }
    }
    return out;
  }

  // ── A puzzle read off a picture ───────────────────────────────────────────

  // A sudoku has no clashes and a solution. A reading that has clashes, or
  // no solution, holds a digit that is not there (a speck or a smudge taken
  // for one) or one read wrong: the least sure digits come out, one at a
  // time, a clashing one first, until the puzzle can be solved again (six at
  // most; if that does not do it, the reading stands as it was). Returns
  // { digits, removed: Map cell -> digit taken out }.
  function tidyReading(digits, conf) {
    const d = Int8Array.from(digits);
    const removed = new Map();
    const solvable = () => {
      if (conflicts(d).size) return false;
      return solve(d, { limit: 1, nodeCap: 60000 }).count !== 0;   // -1, gave up: no guessing
    };
    for (let k = 0; k < 6 && !solvable(); k++) {
      const clash = [...conflicts(d)];
      const pool = clash.length ? clash : Array.from({ length: 81 }, (_, i) => i).filter((i) => d[i]);
      let pick = -1;
      for (const i of pool) if (d[i] && (pick < 0 || conf[i] < conf[pick])) pick = i;
      if (pick < 0) break;
      removed.set(pick, d[pick]);
      d[pick] = 0;
    }
    if (!solvable()) return { digits: Int8Array.from(digits), removed: new Map() };
    return { digits: d, removed };
  }

  // ── Names ─────────────────────────────────────────────────────────────────

  const cellName = (i) => `r${ROW[i] + 1}c${COL[i] + 1}`;

  return {
    ROW, COL, BOX, UNITS, CELL_UNITS, PEERS, IS_PEER, sees,
    ALL, BIT, POP, DIG, DIGITS, LOWIDX, maskOf,
    candidates, conflicts, filled, parse, format,
    rng, hash,
    solve, solutionCount, isUnique,
    fullGrid, orbits, dig, SYMMETRIES, transform,
    tidyReading,
    cellName,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SU_CORE;
