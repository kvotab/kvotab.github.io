/* ==========================================================================
   SUDOKU - SOLVING AS A PERSON DOES

   The logic solver of sudoku.html, apart from the page so that Node can run
   it (resources/tests/sudoku). It looks for the next step the way a person
   would, trying the techniques from the easiest up, and says what it found
   in enough detail for the page to draw it and put it in words: the cells
   and candidates of the pattern, the units it lives in, the links of a
   chain, and the digits it places or the candidates it removes.

   The same search grades a puzzle: solved one easiest step at a time, a
   puzzle is as hard as the hardest technique it needed. The hints, the
   step-by-step solution, the grading of the library, the training (find
   the X-Wing here) and the generator all stand on it.

   A state is { v, c }: v the 81 digits (0 for empty), c the candidates of
   each empty cell as 9-bit masks (0 for a filled cell). A step is

     { t:    the technique (an id from TECHNIQUES),
       place: [[cell, digit], ...]   digits it places,
       elim:  [[cell, digit], ...]   candidates it removes,
       hl:    what to draw: units (tinted), units2 (a second tint), cells
              (outlined), cands ([cell, digit, role]: role 'key', 'alt',
              'fin', 'on' or 'off'), links ([cell, digit, cell, digit,
              strong]),
       x:     what to say: the technique's own facts (digits, units, ...) }

   Uniqueness techniques (unique rectangles, BUG+1) take for granted that
   the puzzle has one solution; they are left out when it may not.
   ========================================================================== */

const SU_LOGIC = ((C) => {
  'use strict';

  const { ROW, COL, BOX, UNITS, CELL_UNITS, PEERS, sees, ALL, BIT, POP, DIG, DIGITS, LOWIDX } = C;
  const IDX = DIGITS.map((ds) => ds.map((d) => d - 1)); // the bit indexes 0..8 of a 9-bit mask
  const BOX_UNITS = [18, 19, 20, 21, 22, 23, 24, 25, 26];
  const LINE_UNITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  const UNIT_ORDER = BOX_UNITS.concat(LINE_UNITS);
  const unitKind = (u) => (u < 9 ? 'row' : u < 18 ? 'col' : 'box');

  // ── The techniques, easiest first ───────────────────────────────────────
  //
  // [id, level, score]. The level (1 Beginner .. 7 Extreme) is what a puzzle
  // that needs the technique is called; the score orders the search. Ids
  // are kept for good: the page's progress and the library refer to them.

  const TECHNIQUES = [
    ['fullHouse', 1, 1.0],
    ['hiddenSingleBox', 1, 1.2],
    ['hiddenSingleLine', 1, 1.5],
    ['nakedSingle', 2, 2.0],
    ['pointing', 3, 2.6],
    ['claiming', 3, 2.8],
    ['nakedPair', 3, 3.0],
    ['hiddenPair', 3, 3.2],
    ['nakedTriple', 3, 3.6],
    ['hiddenTriple', 3, 3.8],
    ['xWing', 4, 4.0],
    ['skyscraper', 4, 4.1],
    ['twoStringKite', 4, 4.2],
    ['yWing', 4, 4.3],
    ['nakedQuad', 4, 4.4],
    ['swordfish', 4, 4.5],
    ['hiddenQuad', 4, 4.6],
    ['xyzWing', 4, 4.7],
    ['uniqueRect1', 5, 5.0],
    ['remotePair', 5, 5.05],
    ['turbotFish', 5, 5.1],
    ['emptyRectangle', 5, 5.2],
    ['wWing', 5, 5.3],
    ['simpleColouring', 5, 5.4],
    ['uniqueRect2', 5, 5.6],
    ['uniqueRect4', 5, 5.6],
    ['uniqueRect6', 5, 5.7],
    ['hiddenRect', 5, 5.7],
    ['uniqueRect3', 5, 5.8],
    ['bugPlusOne', 5, 5.8],
    ['finnedXWing', 5, 5.9],
    ['jellyfish', 5, 6.0],
    ['finnedSwordfish', 5, 6.1],
    ['multiColouring', 6, 6.4],
    ['xChain', 6, 6.6],
    ['xyChain', 6, 6.8],
    ['finnedJellyfish', 6, 6.9],
    ['sueDeCoq', 6, 7.0],
    ['aic', 6, 7.2],
    ['alsXZ', 6, 7.4],
    ['alsXYWing', 6, 7.6],
    ['forcingChain', 7, 8.0],
    ['forcingNet', 7, 9.0],
    ['trial', 7, 10.0],
  ].map(([id, level, score]) => ({ id, level, score }));
  const TECH = {};
  TECHNIQUES.forEach((t, k) => { t.index = k; TECH[t.id] = t; });
  const UNIQUENESS = new Set(['uniqueRect1', 'uniqueRect2', 'uniqueRect3', 'uniqueRect4', 'uniqueRect6', 'hiddenRect', 'bugPlusOne']);
  const LEVELS = [null, 'beginner', 'easy', 'medium', 'hard', 'expert', 'master', 'extreme'];

  // ── State ───────────────────────────────────────────────────────────────

  function makeState(values, cands) {
    const v = Int8Array.from(values);
    const c = cands ? Uint16Array.from(cands) : C.candidates(v);
    for (let i = 0; i < 81; i++) if (v[i]) c[i] = 0;
    return { v, c };
  }
  const cloneState = (s) => ({ v: Int8Array.from(s.v), c: Uint16Array.from(s.c) });

  function placeDigit(s, i, d) {
    s.v[i] = d;
    s.c[i] = 0;
    const P = PEERS[i], b = ~BIT[d];
    for (let k = 0; k < 20; k++) s.c[P[k]] &= b;
  }

  function apply(s, step) {
    for (const [i, d] of step.place) if (!s.v[i]) placeDigit(s, i, d);
    for (const [i, d] of step.elim) s.c[i] &= ~BIT[d];
    return s;
  }

  const isSolved = (s) => { for (let i = 0; i < 81; i++) if (!s.v[i]) return false; return true; };

  // What is wrong with a state, or null: a digit twice in a unit, an empty
  // cell with no candidate, a digit with no place left in a unit.
  function broken(s) {
    for (let u = 0; u < 27; u++) {
      let seen = 0, room = 0;
      for (const i of UNITS[u]) {
        const d = s.v[i];
        if (d) {
          if (seen & BIT[d]) return { kind: 'twice', unit: u, digit: d };
          seen |= BIT[d];
        } else room |= s.c[i];
      }
      const missing = ALL & ~seen & ~room;
      if (missing) return { kind: 'noPlace', unit: u, digit: DIGITS[missing][0] };
    }
    for (let i = 0; i < 81; i++) if (!s.v[i] && !s.c[i]) return { kind: 'noCandidate', cell: i };
    return null;
  }

  // P[u * 9 + d - 1]: the positions (9 bits, the k-th cell of the unit) of
  // the candidate d in unit u.
  function places(s) {
    const P = new Uint16Array(27 * 9);
    for (let u = 0; u < 27; u++) {
      const U = UNITS[u];
      for (let k = 0; k < 9; k++) {
        let m = s.c[U[k]];
        while (m) {
          const b = m & -m;
          m ^= b;
          P[u * 9 + LOWIDX[b]] |= 1 << k;
        }
      }
    }
    return P;
  }

  function context(s, opts) {
    let P = null;
    return {
      s,
      unique: !opts || opts.unique !== false,
      solution: opts && opts.solution,
      P() { if (!P) P = places(s); return P; },
    };
  }

  // ── Small helpers ───────────────────────────────────────────────────────

  // Calls fn(idx) for every k-combination of 0..n-1 (idx is reused); stops
  // when fn returns true and returns true itself.
  function combos(n, k, fn) {
    if (k > n) return false;
    const idx = new Array(k);
    const rec = (start, depth) => {
      if (depth === k) return fn(idx);
      for (let i = start; i <= n - (k - depth); i++) {
        idx[depth] = i;
        if (rec(i + 1, depth + 1)) return true;
      }
      return false;
    };
    return rec(0, 0);
  }

  const cellsOf = (u, m) => IDX[m].map((k) => UNITS[u][k]);
  const hasCand = (s, i, d) => (s.c[i] & BIT[d]) !== 0;

  // The empty cells holding candidate d that see every cell in `cells`
  // and are not among them.
  function seeAll(s, cells, d) {
    const out = [];
    const b = BIT[d];
    for (let j = 0; j < 81; j++) {
      if (!(s.c[j] & b)) continue;
      let ok = true;
      for (const i of cells) if (i === j || !sees(i, j)) { ok = false; break; }
      if (ok) out.push(j);
    }
    return out;
  }

  // The units every cell of a list shares.
  function sharedUnits(cells) {
    const out = [];
    for (const u of CELL_UNITS[cells[0]]) if (cells.every((i) => CELL_UNITS[i].includes(u))) out.push(u);
    return out;
  }

  const candMarks = (s, cells, role, onlyMask) =>
    cells.flatMap((i) => DIGITS[onlyMask ? s.c[i] & onlyMask : s.c[i]].map((d) => [i, d, role || 'key']));

  // For a single: which filled cells rule the digit out of the unit's other
  // cells (drawn as the "why" of a hidden single), and for a naked single
  // the peers that hold the other eight digits.
  function blockersFor(s, unit, cell, d) {
    const out = [];
    for (const j of UNITS[unit]) {
      if (j === cell || s.v[j]) continue;
      let by = -1;
      for (const p of PEERS[j]) if (s.v[p] === d) { by = p; break; }
      if (by >= 0 && !out.includes(by)) out.push(by);
    }
    return out;
  }
  function peersHolding(s, cell) {
    const out = [];
    const got = new Set();
    for (const p of PEERS[cell]) {
      const d = s.v[p];
      if (d && !got.has(d)) { got.add(d); out.push(p); }
    }
    return out;
  }

  // ── Singles ─────────────────────────────────────────────────────────────

  const T = {};

  T.fullHouse = (ctx, emit) => {
    const s = ctx.s;
    for (const u of UNIT_ORDER) {
      let n = 0, cell = -1;
      for (const i of UNITS[u]) if (!s.v[i]) { n++; cell = i; if (n > 1) break; }
      if (n !== 1) continue;
      const d = DIG[s.c[cell]];
      if (!d) continue;
      if (emit({ t: 'fullHouse', place: [[cell, d]], elim: [], hl: { units: [u], cells: [cell], cands: [[cell, d, 'key']] }, x: { unit: u, cell, digit: d } })) return true;
    }
    return false;
  };

  function hiddenSingle(ctx, emit, units, t) {
    const s = ctx.s, P = ctx.P();
    for (const u of units) {
      for (let d = 1; d <= 9; d++) {
        const m = P[u * 9 + d - 1];
        if (POP[m] !== 1) continue;
        const cell = UNITS[u][LOWIDX[m]];
        const blockers = blockersFor(s, u, cell, d);
        if (emit({ t, place: [[cell, d]], elim: [], hl: { units: [u], cells: [cell], cands: [[cell, d, 'key']], blockers }, x: { unit: u, cell, digit: d } })) return true;
      }
    }
    return false;
  }
  T.hiddenSingleBox = (ctx, emit) => hiddenSingle(ctx, emit, BOX_UNITS, 'hiddenSingleBox');
  T.hiddenSingleLine = (ctx, emit) => hiddenSingle(ctx, emit, LINE_UNITS, 'hiddenSingleLine');

  T.nakedSingle = (ctx, emit) => {
    const s = ctx.s;
    for (let i = 0; i < 81; i++) {
      if (s.v[i] || POP[s.c[i]] !== 1) continue;
      const d = DIG[s.c[i]];
      if (emit({ t: 'nakedSingle', place: [[i, d]], elim: [], hl: { cells: [i], cands: [[i, d, 'key']], blockers: peersHolding(s, i) }, x: { cell: i, digit: d } })) return true;
    }
    return false;
  };

  // ── Intersections ───────────────────────────────────────────────────────

  const BOX_ROWMASK = [0x7, 0x38, 0x1c0];   // the box's cells in its row 0, 1, 2
  const BOX_COLMASK = [0x49, 0x92, 0x124];  // the box's cells in its column 0, 1, 2
  const LINE_BOXMASK = [0x7, 0x38, 0x1c0];  // a line's cells in its box 0, 1, 2

  T.pointing = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    for (let b = 0; b < 9; b++) {
      const u = 18 + b;
      for (let d = 1; d <= 9; d++) {
        const m = P[u * 9 + d - 1];
        if (POP[m] < 2) continue;
        for (let k = 0; k < 3; k++) {
          let line = -1;
          if ((m & ~BOX_ROWMASK[k]) === 0) line = ((b / 3) | 0) * 3 + k;
          else if ((m & ~BOX_COLMASK[k]) === 0) line = 9 + (b % 3) * 3 + k;
          if (line < 0) continue;
          const elim = [];
          for (const j of UNITS[line]) if (BOX[j] !== b && hasCand(s, j, d)) elim.push([j, d]);
          if (!elim.length) continue;
          const cells = cellsOf(u, m);
          if (emit({ t: 'pointing', place: [], elim, hl: { units: [u], units2: [line], cells, cands: cells.map((i) => [i, d, 'key']) }, x: { box: u, line, digit: d, cells } })) return true;
        }
      }
    }
    return false;
  };

  T.claiming = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    for (const line of LINE_UNITS) {
      for (let d = 1; d <= 9; d++) {
        const m = P[line * 9 + d - 1];
        if (POP[m] < 2) continue;
        for (let k = 0; k < 3; k++) {
          if (m & ~LINE_BOXMASK[k]) continue;
          const b = line < 9 ? ((line / 3) | 0) * 3 + k : k * 3 + (((line - 9) / 3) | 0);
          const u = 18 + b;
          const elim = [];
          for (const j of UNITS[u]) if (!UNITS[line].includes(j) && hasCand(s, j, d)) elim.push([j, d]);
          if (!elim.length) continue;
          const cells = cellsOf(line, m);
          if (emit({ t: 'claiming', place: [], elim, hl: { units: [line], units2: [u], cells, cands: cells.map((i) => [i, d, 'key']) }, x: { box: u, line, digit: d, cells } })) return true;
        }
      }
    }
    return false;
  };

  // ── Subsets ─────────────────────────────────────────────────────────────

  const SUBSET_UNITS = LINE_UNITS.concat(BOX_UNITS);

  function nakedSubset(ctx, emit, k, t) {
    const s = ctx.s;
    for (const u of SUBSET_UNITS) {
      const pool = [];
      let empty = 0;
      for (const i of UNITS[u]) {
        if (s.v[i]) continue;
        empty++;
        const p = POP[s.c[i]];
        if (p >= 2 && p <= k) pool.push(i);
      }
      if (empty <= k || pool.length < k) continue;
      const stop = combos(pool.length, k, (idx) => {
        let m = 0;
        for (const x of idx) m |= s.c[pool[x]];
        if (POP[m] !== k) return false;
        const cells = idx.map((x) => pool[x]);
        const shared = sharedUnits(cells);
        const elim = [];
        const done = new Set();
        for (const su of shared) {
          for (const j of UNITS[su]) {
            if (s.v[j] || cells.includes(j) || done.has(j) || !(s.c[j] & m)) continue;
            done.add(j);
            for (const d of DIGITS[s.c[j] & m]) elim.push([j, d]);
          }
        }
        if (!elim.length) return false;
        return emit({ t, place: [], elim, hl: { units: shared, cells, cands: candMarks(s, cells) }, x: { unit: u, units: shared, cells, digits: DIGITS[m], locked: shared.length > 1 } });
      });
      if (stop) return true;
    }
    return false;
  }
  T.nakedPair = (ctx, emit) => nakedSubset(ctx, emit, 2, 'nakedPair');
  T.nakedTriple = (ctx, emit) => nakedSubset(ctx, emit, 3, 'nakedTriple');
  T.nakedQuad = (ctx, emit) => nakedSubset(ctx, emit, 4, 'nakedQuad');

  function hiddenSubset(ctx, emit, k, t) {
    const s = ctx.s, P = ctx.P();
    for (const u of SUBSET_UNITS) {
      let empty = 0;
      for (const i of UNITS[u]) if (!s.v[i]) empty++;
      if (empty <= k) continue;
      const ds = [];
      for (let d = 1; d <= 9; d++) {
        const p = POP[P[u * 9 + d - 1]];
        if (p >= 2 && p <= k) ds.push(d);
      }
      if (ds.length < k) continue;
      const stop = combos(ds.length, k, (idx) => {
        let pm = 0, dm = 0;
        for (const x of idx) { pm |= P[u * 9 + ds[x] - 1]; dm |= BIT[ds[x]]; }
        if (POP[pm] !== k) return false;
        const cells = cellsOf(u, pm);
        const elim = [];
        for (const i of cells) for (const d of DIGITS[s.c[i] & ~dm]) elim.push([i, d]);
        if (!elim.length) return false;
        return emit({ t, place: [], elim, hl: { units: [u], cells, cands: candMarks(s, cells, 'key', dm) }, x: { unit: u, cells, digits: DIGITS[dm] } });
      });
      if (stop) return true;
    }
    return false;
  }
  T.hiddenPair = (ctx, emit) => hiddenSubset(ctx, emit, 2, 'hiddenPair');
  T.hiddenTriple = (ctx, emit) => hiddenSubset(ctx, emit, 3, 'hiddenTriple');
  T.hiddenQuad = (ctx, emit) => hiddenSubset(ctx, emit, 4, 'hiddenQuad');

  // ── Fish ────────────────────────────────────────────────────────────────

  // The cell where line l (index 0-8) meets cross line x, for rows as base
  // (o = 0) or columns as base (o = 1).
  const meet = (o, l, x) => (o === 0 ? l * 9 + x : x * 9 + l);

  function basicFish(ctx, emit, k, t) {
    const s = ctx.s, P = ctx.P();
    for (let d = 1; d <= 9; d++) {
      for (let o = 0; o < 2; o++) {
        const lines = [], masks = [];
        for (let l = 0; l < 9; l++) {
          const m = P[(o * 9 + l) * 9 + d - 1];
          const p = POP[m];
          if (p >= 2 && p <= k) { lines.push(l); masks.push(m); }
        }
        if (lines.length < k) continue;
        const stop = combos(lines.length, k, (idx) => {
          let cover = 0, base = 0;
          for (const x of idx) { cover |= masks[x]; base |= 1 << lines[x]; }
          if (POP[cover] !== k) return false;
          const elim = [];
          for (const x of IDX[cover]) {
            for (let l = 0; l < 9; l++) {
              if (base & (1 << l)) continue;
              const cell = meet(o, l, x);
              if (hasCand(s, cell, d)) elim.push([cell, d]);
            }
          }
          if (!elim.length) return false;
          const baseUnits = IDX[base].map((l) => o * 9 + l);
          const coverUnits = IDX[cover].map((x) => (1 - o) * 9 + x);
          const cells = [];
          for (const l of IDX[base]) for (const x of IDX[cover]) { const cell = meet(o, l, x); if (hasCand(s, cell, d)) cells.push(cell); }
          return emit({ t, place: [], elim, hl: { units: baseUnits, units2: coverUnits, cells, cands: cells.map((i) => [i, d, 'key']) }, x: { digit: d, base: baseUnits, cover: coverUnits } });
        });
        if (stop) return true;
      }
    }
    return false;
  }
  T.xWing = (ctx, emit) => basicFish(ctx, emit, 2, 'xWing');
  T.swordfish = (ctx, emit) => basicFish(ctx, emit, 3, 'swordfish');
  T.jellyfish = (ctx, emit) => basicFish(ctx, emit, 4, 'jellyfish');

  // A fish with fins: the base lines' candidates fit in k cover lines but
  // for a few extra ones (the fins), all in one box. Either a fin is the
  // digit, or the fish holds; both remove the digit from the cover lines'
  // cells inside the fins' box.
  function finnedFish(ctx, emit, k, t) {
    const s = ctx.s, P = ctx.P();
    for (let d = 1; d <= 9; d++) {
      for (let o = 0; o < 2; o++) {
        const lines = [], masks = [];
        for (let l = 0; l < 9; l++) {
          const m = P[(o * 9 + l) * 9 + d - 1];
          if (POP[m] >= 1 && POP[m] <= k + 2) { lines.push(l); masks.push(m); }
        }
        if (lines.length < k) continue;
        const stop = combos(lines.length, k, (idx) => {
          let all = 0, base = 0;
          for (const x of idx) { all |= masks[x]; base |= 1 << lines[x]; }
          const pa = POP[all];
          if (pa <= k || pa > k + 3) return false;
          const ui = IDX[all];
          return combos(ui.length, k, (cidx) => {
            let cover = 0;
            for (const x of cidx) cover |= 1 << ui[x];
            const fins = [];
            let sashimi = false;
            for (const x of idx) {
              const m = masks[x];
              if (!(m & cover)) return false;
              if (POP[m & cover] === 1) sashimi = true;
              for (const f of IDX[m & ~cover]) fins.push(meet(o, lines[x], f));
            }
            if (!fins.length) return false;
            const fb = BOX[fins[0]];
            for (const f of fins) if (BOX[f] !== fb) return false;
            const elim = [];
            for (const x of IDX[cover]) {
              for (let l = 0; l < 9; l++) {
                if (base & (1 << l)) continue;
                const cell = meet(o, l, x);
                if (BOX[cell] === fb && hasCand(s, cell, d)) elim.push([cell, d]);
              }
            }
            if (!elim.length) return false;
            const baseUnits = IDX[base].map((l) => o * 9 + l);
            const coverUnits = IDX[cover].map((x) => (1 - o) * 9 + x);
            const cells = [];
            for (const l of IDX[base]) for (const x of IDX[cover]) { const cell = meet(o, l, x); if (hasCand(s, cell, d)) cells.push(cell); }
            const cands = cells.map((i) => [i, d, 'key']).concat(fins.map((i) => [i, d, 'fin']));
            return emit({ t, place: [], elim, hl: { units: baseUnits, units2: coverUnits, cells: cells.concat(fins), cands }, x: { digit: d, base: baseUnits, cover: coverUnits, fins, finBox: 18 + fb, sashimi } });
          });
        });
        if (stop) return true;
      }
    }
    return false;
  }
  T.finnedXWing = (ctx, emit) => finnedFish(ctx, emit, 2, 'finnedXWing');
  T.finnedSwordfish = (ctx, emit) => finnedFish(ctx, emit, 3, 'finnedSwordfish');
  T.finnedJellyfish = (ctx, emit) => finnedFish(ctx, emit, 4, 'finnedJellyfish');

  // ── Single-digit patterns ───────────────────────────────────────────────

  // Lines (o = 0 rows, 1 columns) where d has exactly two places.
  function pairLines(P, d, o) {
    const out = [];
    for (let l = 0; l < 9; l++) {
      const m = P[(o * 9 + l) * 9 + d - 1];
      if (POP[m] === 2) out.push({ l, m, unit: o * 9 + l, cells: IDX[m].map((x) => meet(o, l, x)) });
    }
    return out;
  }

  T.skyscraper = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    for (let d = 1; d <= 9; d++) {
      for (let o = 0; o < 2; o++) {
        const pl = pairLines(P, d, o);
        for (let a = 0; a < pl.length; a++) {
          for (let b = a + 1; b < pl.length; b++) {
            const A = pl[a], B = pl[b];
            const common = A.m & B.m;
            if (POP[common] !== 1) continue;
            const x = IDX[common][0];
            const base = [meet(o, A.l, x), meet(o, B.l, x)];
            const roof = [meet(o, A.l, IDX[A.m & ~common][0]), meet(o, B.l, IDX[B.m & ~common][0])];
            const elim = seeAll(s, roof, d).filter((j) => !base.includes(j)).map((j) => [j, d]);
            if (!elim.length) continue;
            const cells = base.concat(roof);
            const links = [[base[0], d, roof[0], d, true], [base[1], d, roof[1], d, true], [base[0], d, base[1], d, false]];
            if (emit({ t: 'skyscraper', place: [], elim, hl: { units: [A.unit, B.unit], units2: [(1 - o) * 9 + x], cells, cands: cells.map((i) => [i, d, 'key']), links }, x: { digit: d, lines: [A.unit, B.unit], base, roof, shared: (1 - o) * 9 + x } })) return true;
          }
        }
      }
    }
    return false;
  };

  T.twoStringKite = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    for (let d = 1; d <= 9; d++) {
      const rows = pairLines(P, d, 0), cols = pairLines(P, d, 1);
      for (const R of rows) {
        for (const K of cols) {
          if (R.cells.some((i) => K.cells.includes(i))) continue;
          for (let a = 0; a < 2; a++) {
            for (let b = 0; b < 2; b++) {
              if (BOX[R.cells[a]] !== BOX[K.cells[b]]) continue;
              const ea = R.cells[1 - a], eb = K.cells[1 - b];
              const target = ROW[eb] * 9 + COL[ea];
              if (!hasCand(s, target, d) || target === ea || target === eb) continue;
              const cells = [R.cells[a], K.cells[b], ea, eb];
              const links = [[ea, d, R.cells[a], d, true], [R.cells[a], d, K.cells[b], d, false], [K.cells[b], d, eb, d, true]];
              if (emit({ t: 'twoStringKite', place: [], elim: [[target, d]], hl: { units: [R.unit, K.unit], units2: [18 + BOX[R.cells[a]]], cells, cands: cells.map((i) => [i, d, 'key']), links }, x: { digit: d, row: R.unit, col: K.unit, box: 18 + BOX[R.cells[a]], ends: [ea, eb], inner: [R.cells[a], K.cells[b]] } })) return true;
            }
          }
        }
      }
    }
    return false;
  };

  T.emptyRectangle = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    for (let d = 1; d <= 9; d++) {
      for (let b = 0; b < 9; b++) {
        const m = P[(18 + b) * 9 + d - 1];
        if (POP[m] < 2) continue;
        const inBox = cellsOf(18 + b, m);
        const r0 = ((b / 3) | 0) * 3, c0 = (b % 3) * 3;
        for (let R = r0; R < r0 + 3; R++) {
          for (let K = c0; K < c0 + 3; K++) {
            if (!inBox.every((i) => ROW[i] === R || COL[i] === K)) continue;
            if (inBox.every((i) => ROW[i] === R) || inBox.every((i) => COL[i] === K)) continue;
            const tryLink = (linkUnit, ends, target) => {
              if (!hasCand(s, target, d)) return false;
              const cells = inBox.concat(ends);
              const hinge = ends[0];
              const links = [[ends[0], d, ends[1], d, true]];
              return emit({ t: 'emptyRectangle', place: [], elim: [[target, d]], hl: { units: [18 + b], units2: [R, 9 + K, linkUnit], cells, cands: cells.map((i) => [i, d, 'key']), links }, x: { digit: d, box: 18 + b, row: R, col: 9 + K, link: ends, linkUnit, hinge } });
            };
            for (let X = 0; X < 9; X++) {
              if (X >= c0 && X < c0 + 3) continue;
              const mx = P[(9 + X) * 9 + d - 1];
              if (POP[mx] !== 2 || !(mx & (1 << R))) continue;
              const p = IDX[mx & ~(1 << R)][0];
              if (p >= r0 && p < r0 + 3) continue;
              if (tryLink(9 + X, [R * 9 + X, p * 9 + X], p * 9 + K)) return true;
            }
            for (let Y = 0; Y < 9; Y++) {
              if (Y >= r0 && Y < r0 + 3) continue;
              const my = P[Y * 9 + d - 1];
              if (POP[my] !== 2 || !(my & (1 << K))) continue;
              const q = IDX[my & ~(1 << K)][0];
              if (q >= c0 && q < c0 + 3) continue;
              if (tryLink(Y, [Y * 9 + K, Y * 9 + q], R * 9 + q)) return true;
            }
          }
        }
      }
    }
    return false;
  };

  // ── Wings ───────────────────────────────────────────────────────────────

  T.yWing = (ctx, emit) => {
    const s = ctx.s;
    for (let p = 0; p < 81; p++) {
      const pm = s.c[p];
      if (POP[pm] !== 2) continue;
      const bi = [];
      for (const j of PEERS[p]) if (POP[s.c[j]] === 2) bi.push(j);
      for (const a of bi) {
        const am = s.c[a];
        const sh = am & pm;
        if (POP[sh] !== 1 || am === pm) continue;
        const z = am & ~pm;
        const other = pm & ~sh;
        for (const b of bi) {
          if (b === a || s.c[b] !== (other | z)) continue;
          const zd = DIG[z];
          const elim = seeAll(s, [a, b], zd).filter((j) => j !== p).map((j) => [j, zd]);
          if (!elim.length) continue;
          const cells = [p, a, b];
          if (emit({ t: 'yWing', place: [], elim, hl: { cells, cands: [[p, DIG[sh], 'alt'], [p, DIG[other], 'alt'], [a, DIG[sh], 'alt'], [a, zd, 'key'], [b, DIG[other], 'alt'], [b, zd, 'key']] }, x: { pivot: p, pincers: [a, b], x: DIG[sh], y: DIG[other], z: zd } })) return true;
        }
      }
    }
    return false;
  };

  T.xyzWing = (ctx, emit) => {
    const s = ctx.s;
    for (let p = 0; p < 81; p++) {
      const pm = s.c[p];
      if (POP[pm] !== 3) continue;
      const sub = [];
      for (const j of PEERS[p]) if (POP[s.c[j]] === 2 && (s.c[j] & ~pm) === 0) sub.push(j);
      for (let i = 0; i < sub.length; i++) {
        for (let k = i + 1; k < sub.length; k++) {
          const a = sub[i], b = sub[k];
          if (s.c[a] === s.c[b]) continue;
          const zd = DIG[s.c[a] & s.c[b]];
          const elim = seeAll(s, [p, a, b], zd).map((j) => [j, zd]);
          if (!elim.length) continue;
          const cells = [p, a, b];
          const cands = candMarks(s, cells, 'alt').map((m) => (m[1] === zd ? [m[0], zd, 'key'] : m));
          if (emit({ t: 'xyzWing', place: [], elim, hl: { cells, cands }, x: { pivot: p, pincers: [a, b], z: zd, digits: DIGITS[pm] } })) return true;
        }
      }
    }
    return false;
  };

  T.wWing = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    const bi = [];
    for (let i = 0; i < 81; i++) if (POP[s.c[i]] === 2) bi.push(i);
    for (let i = 0; i < bi.length; i++) {
      for (let k = i + 1; k < bi.length; k++) {
        const A = bi[i], B = bi[k];
        if (s.c[A] !== s.c[B] || sees(A, B)) continue;
        for (const x of DIGITS[s.c[A]]) {
          const y = DIGITS[s.c[A] & ~BIT[x]][0];
          const elim = seeAll(s, [A, B], y).map((j) => [j, y]);
          if (!elim.length) continue;
          for (let u = 0; u < 27; u++) {
            const m = P[u * 9 + x - 1];
            if (POP[m] !== 2) continue;
            const [L1, L2] = cellsOf(u, m);
            if (L1 === A || L1 === B || L2 === A || L2 === B) continue;
            let link = null;
            if (sees(L1, A) && sees(L2, B)) link = [L1, L2];
            else if (sees(L1, B) && sees(L2, A)) link = [L2, L1];
            if (!link) continue;
            const cells = [A, B, link[0], link[1]];
            const cands = [[A, x, 'alt'], [A, y, 'key'], [B, x, 'alt'], [B, y, 'key'], [link[0], x, 'alt'], [link[1], x, 'alt']];
            const links = [[A, x, link[0], x, false], [link[0], x, link[1], x, true], [link[1], x, B, x, false]];
            if (emit({ t: 'wWing', place: [], elim, hl: { units: [u], cells, cands, links }, x: { cells: [A, B], x, y, link, unit: u } })) return true;
          }
        }
      }
    }
    return false;
  };

  // ── Colouring ───────────────────────────────────────────────────────────

  // The groups of cells joined by strong links on digit d (two places only
  // in a unit), each coloured in two alternating colours.
  function colourGroups(s, P, d) {
    const adj = new Map();
    const add = (a, b) => {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      if (!adj.get(a).includes(b)) adj.get(a).push(b);
      if (!adj.get(b).includes(a)) adj.get(b).push(a);
    };
    for (let u = 0; u < 27; u++) {
      const m = P[u * 9 + d - 1];
      if (POP[m] === 2) { const [a, b] = cellsOf(u, m); add(a, b); }
    }
    const colour = new Map();
    const groups = [];
    for (const start of adj.keys()) {
      if (colour.has(start)) continue;
      const g = { cells: [], c: [[], []], ok: true };
      colour.set(start, 0);
      const queue = [start];
      while (queue.length) {
        const a = queue.shift();
        const ca = colour.get(a);
        g.cells.push(a);
        g.c[ca].push(a);
        for (const b of adj.get(a)) {
          if (!colour.has(b)) { colour.set(b, 1 - ca); queue.push(b); }
          else if (colour.get(b) === ca) g.ok = false;
        }
      }
      if (g.ok && g.cells.length >= 3) groups.push(g);
    }
    return { groups, adj };
  }

  function groupLinks(g, adj, d) {
    const links = [];
    for (const a of g.cells) for (const b of adj.get(a)) if (a < b) links.push([a, d, b, d, true]);
    return links;
  }

  T.simpleColouring = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    for (let d = 1; d <= 9; d++) {
      const { groups, adj } = colourGroups(s, P, d);
      for (const g of groups) {
        const cands = g.c[0].map((i) => [i, d, 'on']).concat(g.c[1].map((i) => [i, d, 'off']));
        const links = groupLinks(g, adj, d);
        for (let k = 0; k < 2; k++) {
          const cl = g.c[k];
          let clash = null;
          for (let a = 0; a < cl.length && !clash; a++) for (let b = a + 1; b < cl.length; b++) if (sees(cl[a], cl[b])) { clash = [cl[a], cl[b]]; break; }
          if (!clash) continue;
          const elim = cl.map((i) => [i, d]);
          if (emit({ t: 'simpleColouring', place: [], elim, hl: { cells: g.cells, cands, links }, x: { digit: d, kind: 'wrap', colours: g.c, falseColour: k, clash } })) return true;
        }
        const elim = [];
        let witness = null;
        for (let j = 0; j < 81; j++) {
          if (!hasCand(s, j, d) || g.cells.includes(j)) continue;
          const a = g.c[0].find((i) => sees(i, j)), b = g.c[1].find((i) => sees(i, j));
          if (a !== undefined && b !== undefined) { elim.push([j, d]); if (!witness) witness = [a, b]; }
        }
        if (elim.length && emit({ t: 'simpleColouring', place: [], elim, hl: { cells: g.cells, cands, links }, x: { digit: d, kind: 'trap', colours: g.c, witness } })) return true;
      }
    }
    return false;
  };

  T.multiColouring = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    for (let d = 1; d <= 9; d++) {
      const { groups, adj } = colourGroups(s, P, d);
      // Two-cell groups count here too: one strong link is a group.
      const all = groups.slice();
      for (let u = 0; u < 27; u++) {
        const m = P[u * 9 + d - 1];
        if (POP[m] !== 2) continue;
        const [a, b] = cellsOf(u, m);
        if (all.some((g) => g.cells.includes(a))) continue;
        all.push({ cells: [a, b], c: [[a], [b]], ok: true });
      }
      for (let gi = 0; gi < all.length; gi++) {
        for (let gk = 0; gk < all.length; gk++) {
          if (gi === gk) continue;
          const G = all[gi], H = all[gk];
          for (let pa = 0; pa < 2; pa++) {
            for (let qa = 0; qa < 2; qa++) {
              const touch = G.c[pa].some((i) => H.c[qa].some((j) => sees(i, j)));
              if (!touch) continue;
              // G's colour pa and H's colour qa cannot both be true, so
              // G's other colour or H's other colour is.
              const g2 = G.c[1 - pa], h2 = H.c[1 - qa];
              const cands = G.c[0].map((i) => [i, d, 'on']).concat(G.c[1].map((i) => [i, d, 'off']), H.c[0].map((i) => [i, d, 'on2']), H.c[1].map((i) => [i, d, 'off2']));
              const links = (G.cells.length > 2 ? groupLinks(G, adj, d) : [[G.cells[0], d, G.cells[1], d, true]])
                .concat(H.cells.length > 2 ? groupLinks(H, adj, d) : [[H.cells[0], d, H.cells[1], d, true]]);
              // Wrap: a colour that sees both colours of the other group is false.
              const seesBoth = G.c[pa].some((i) => H.c[1 - qa].some((j) => sees(i, j)));
              if (seesBoth) {
                const elim = G.c[pa].map((i) => [i, d]);
                if (emit({ t: 'multiColouring', place: [], elim, hl: { cells: G.cells.concat(H.cells), cands, links }, x: { digit: d, kind: 'wrap', groups: [G.c, H.c], colours: [pa, qa] } })) return true;
                continue;
              }
              const elim = [];
              for (let j = 0; j < 81; j++) {
                if (!hasCand(s, j, d) || G.cells.includes(j) || H.cells.includes(j)) continue;
                if (g2.some((i) => sees(i, j)) && h2.some((i) => sees(i, j))) elim.push([j, d]);
              }
              if (elim.length && emit({ t: 'multiColouring', place: [], elim, hl: { cells: G.cells.concat(H.cells), cands, links }, x: { digit: d, kind: 'trap', groups: [G.c, H.c], colours: [pa, qa] } })) return true;
            }
          }
        }
      }
    }
    return false;
  };

  // ── Remote pairs ────────────────────────────────────────────────────────

  T.remotePair = (ctx, emit) => {
    const s = ctx.s;
    const byMask = new Map();
    for (let i = 0; i < 81; i++) {
      if (POP[s.c[i]] !== 2) continue;
      if (!byMask.has(s.c[i])) byMask.set(s.c[i], []);
      byMask.get(s.c[i]).push(i);
    }
    for (const [pm, cells] of byMask) {
      if (cells.length < 4) continue;
      // Shortest paths between the pair's cells, through cells that see each other.
      const path = (a, b) => {
        const prev = new Map([[a, -1]]);
        const queue = [a];
        while (queue.length) {
          const x = queue.shift();
          if (x === b) break;
          for (const y of cells) if (!prev.has(y) && sees(x, y)) { prev.set(y, x); queue.push(y); }
        }
        if (!prev.has(b)) return null;
        const out = [];
        for (let x = b; x !== -1; x = prev.get(x)) out.unshift(x);
        return out;
      };
      for (let j = 0; j < 81; j++) {
        if (s.v[j] || !(s.c[j] & pm) || cells.includes(j)) continue;
        const seen = cells.filter((i) => sees(i, j));
        for (let a = 0; a < seen.length; a++) {
          let hit = null;
          for (let b = a + 1; b < seen.length; b++) {
            const p = path(seen[a], seen[b]);
            if (p && p.length >= 4 && p.length % 2 === 0) { hit = p; break; }
          }
          if (!hit) continue;
          const elim = DIGITS[s.c[j] & pm].map((d) => [j, d]);
          const ds = DIGITS[pm];
          const cands = hit.flatMap((i, k) => ds.map((d) => [i, d, k % 2 ? 'off' : 'on']));
          const links = [];
          for (let k = 0; k + 1 < hit.length; k++) links.push([hit[k], ds[0], hit[k + 1], ds[0], false]);
          if (emit({ t: 'remotePair', place: [], elim, hl: { cells: hit, cands, links }, x: { chain: hit, digits: ds, target: j } })) return true;
        }
      }
    }
    return false;
  };

  // ── Uniqueness ──────────────────────────────────────────────────────────

  // Every rectangle of four empty cells in two rows, two columns and two
  // boxes, with each pair of digits all four cells share.
  function forEachRect(s, fn) {
    for (let r1 = 0; r1 < 9; r1++) {
      for (let r2 = r1 + 1; r2 < 9; r2++) {
        const sameBand = ((r1 / 3) | 0) === ((r2 / 3) | 0);
        for (let c1 = 0; c1 < 9; c1++) {
          for (let c2 = c1 + 1; c2 < 9; c2++) {
            const sameStack = ((c1 / 3) | 0) === ((c2 / 3) | 0);
            if (sameBand === sameStack) continue;
            const q = [r1 * 9 + c1, r1 * 9 + c2, r2 * 9 + c1, r2 * 9 + c2];
            if (s.v[q[0]] || s.v[q[1]] || s.v[q[2]] || s.v[q[3]]) continue;
            const common = s.c[q[0]] & s.c[q[1]] & s.c[q[2]] & s.c[q[3]];
            if (POP[common] < 2) continue;
            const ds = DIGITS[common];
            for (let a = 0; a < ds.length; a++) {
              for (let b = a + 1; b < ds.length; b++) {
                if (fn(q, ds[a], ds[b], [r1, r2], [c1, c2])) return true;
              }
            }
          }
        }
      }
    }
    return false;
  }

  function rectStep(t, s, q, x, y, elim, extra, more) {
    const pm = BIT[x] | BIT[y];
    const cands = [];
    for (const i of q) {
      cands.push([i, x, 'key'], [i, y, 'key']);
      for (const d of DIGITS[s.c[i] & ~pm]) if (!elim.some((e) => e[0] === i && e[1] === d)) cands.push([i, d, 'fin']);
    }
    return { t, place: [], elim, hl: Object.assign({ cells: q, cands }, more || {}), x: Object.assign({ cells: q, digits: [x, y] }, extra || {}) };
  }

  T.uniqueRect1 = (ctx, emit) => {
    const s = ctx.s;
    if (!ctx.unique) return false;
    return forEachRect(s, (q, x, y) => {
      const pm = BIT[x] | BIT[y];
      const floor = q.filter((i) => s.c[i] === pm);
      if (floor.length !== 3) return false;
      const target = q.find((i) => s.c[i] !== pm);
      const elim = [[target, x], [target, y]];
      return emit(rectStep('uniqueRect1', s, q, x, y, elim, { target }));
    });
  };

  // Types 2 and 5: every cell beyond the pair holds the same one extra digit z.
  T.uniqueRect2 = (ctx, emit) => {
    const s = ctx.s;
    if (!ctx.unique) return false;
    return forEachRect(s, (q, x, y) => {
      const pm = BIT[x] | BIT[y];
      const roof = q.filter((i) => s.c[i] !== pm);
      if (roof.length < 2 || roof.length > 3) return false;
      const extra = s.c[roof[0]] & ~pm;
      if (POP[extra] !== 1 || roof.some((i) => (s.c[i] & ~pm) !== extra)) return false;
      const z = DIG[extra];
      const elim = seeAll(s, roof, z).filter((j) => !q.includes(j)).map((j) => [j, z]);
      if (!elim.length) return false;
      const type = roof.length === 2 && sharedUnits(roof).length ? 2 : 5;
      return emit(rectStep('uniqueRect2', s, q, x, y, elim, { roof, z, type }));
    });
  };

  // Type 3: the two roof cells' extra digits, with other cells of a unit
  // they share, make a naked subset.
  T.uniqueRect3 = (ctx, emit) => {
    const s = ctx.s;
    if (!ctx.unique) return false;
    return forEachRect(s, (q, x, y) => {
      const pm = BIT[x] | BIT[y];
      const floor = q.filter((i) => s.c[i] === pm);
      if (floor.length !== 2) return false;
      const roof = q.filter((i) => s.c[i] !== pm);
      const shared = sharedUnits(roof);
      if (!shared.length) return false;
      const extra = (s.c[roof[0]] | s.c[roof[1]]) & ~pm;
      if (POP[extra] < 2 && !(POP[extra] === 1 && (s.c[roof[0]] & ~pm) !== (s.c[roof[1]] & ~pm))) return false;
      for (const u of shared) {
        const pool = UNITS[u].filter((j) => !s.v[j] && !roof.includes(j) && POP[s.c[j]] <= 4);
        for (let k = 1; k <= 3; k++) {
          const hit = combos(pool.length, k, (idx) => {
            let m = extra;
            for (const t of idx) m |= s.c[pool[t]];
            if (POP[m] !== k + 1) return false;
            const set = idx.map((t) => pool[t]);
            const elim = [];
            for (const j of UNITS[u]) {
              if (s.v[j] || roof.includes(j) || set.includes(j)) continue;
              for (const d of DIGITS[s.c[j] & m]) elim.push([j, d]);
            }
            if (!elim.length) return false;
            const more = { units: [u], cands: [] };
            const step = rectStep('uniqueRect3', s, q, x, y, elim, { roof, unit: u, subset: set, subsetDigits: DIGITS[m] }, more);
            for (const j of set) for (const d of DIGITS[s.c[j]]) step.hl.cands.push([j, d, 'alt']);
            step.hl.cells = q.concat(set);
            return emit(step);
          });
          if (hit) return true;
        }
      }
      return false;
    });
  };

  // Type 4: in a unit the roof cells share, one of the pair's digits has
  // no other place, so the other digit cannot be in either roof cell.
  T.uniqueRect4 = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    if (!ctx.unique) return false;
    return forEachRect(s, (q, x, y) => {
      const pm = BIT[x] | BIT[y];
      const floor = q.filter((i) => s.c[i] === pm);
      if (floor.length !== 2) return false;
      const roof = q.filter((i) => s.c[i] !== pm);
      for (const u of sharedUnits(roof)) {
        for (const [a, b] of [[x, y], [y, x]]) {
          const m = P[u * 9 + a - 1];
          if (POP[m] !== 2) continue;
          const cells = cellsOf(u, m);
          if (!roof.every((i) => cells.includes(i))) continue;
          const elim = roof.map((i) => [i, b]);
          if (emit(rectStep('uniqueRect4', s, q, x, y, elim, { roof, unit: u, strong: a, removed: b }, { units: [u] }))) return true;
        }
      }
      return false;
    });
  };

  // Type 6: the pair alone in two diagonal cells, and one of its digits with
  // no other place in both rows (or both columns) of the rectangle.
  T.uniqueRect6 = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    if (!ctx.unique) return false;
    return forEachRect(s, (q, x, y, rows, cols) => {
      const pm = BIT[x] | BIT[y];
      const diagA = s.c[q[0]] === pm && s.c[q[3]] === pm && s.c[q[1]] !== pm && s.c[q[2]] !== pm;
      const diagB = s.c[q[1]] === pm && s.c[q[2]] === pm && s.c[q[0]] !== pm && s.c[q[3]] !== pm;
      if (!diagA && !diagB) return false;
      const roof = diagA ? [q[1], q[2]] : [q[0], q[3]];
      for (const a of [x, y]) {
        for (const lines of [rows.map((r) => r), cols.map((c) => 9 + c)]) {
          const ok = lines.every((u) => {
            const m = P[u * 9 + a - 1];
            return cellsOf(u, m).every((i) => q.includes(i));
          });
          if (!ok) continue;
          const elim = roof.map((i) => [i, a]);
          if (emit(rectStep('uniqueRect6', s, q, x, y, elim, { roof, strong: a, lines }, { units: lines }))) return true;
        }
      }
      return false;
    });
  };

  // Hidden rectangle: one corner holds the pair alone; if the digit b has no
  // other place in the opposite corner's row and column, that corner cannot
  // hold the other digit a.
  T.hiddenRect = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    if (!ctx.unique) return false;
    return forEachRect(s, (q, x, y) => {
      const pm = BIT[x] | BIT[y];
      for (let k = 0; k < 4; k++) {
        if (s.c[q[k]] !== pm) continue;
        const D = q[3 - k];
        const row = ROW[D], col = 9 + COL[D];
        for (const [a, b] of [[x, y], [y, x]]) {
          if (!hasCand(s, D, a)) continue;
          const okRow = cellsOf(row, P[row * 9 + b - 1]).every((i) => q.includes(i));
          const okCol = cellsOf(col, P[col * 9 + b - 1]).every((i) => q.includes(i));
          if (!okRow || !okCol) continue;
          if (emit(rectStep('hiddenRect', s, q, x, y, [[D, a]], { corner: q[k], target: D, strong: b, removed: a }, { units: [row, col] }))) return true;
        }
      }
      return false;
    });
  };

  T.bugPlusOne = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    if (!ctx.unique) return false;
    let three = -1;
    for (let i = 0; i < 81; i++) {
      if (s.v[i]) continue;
      const p = POP[s.c[i]];
      if (p === 2) continue;
      if (p === 3 && three < 0) { three = i; continue; }
      return false;
    }
    if (three < 0) return false;
    const units = CELL_UNITS[three];
    let digit = 0;
    for (const d of DIGITS[s.c[three]]) {
      if (units.every((u) => POP[P[u * 9 + d - 1]] === 3)) { digit = d; break; }
    }
    if (!digit) return false;
    for (let u = 0; u < 27; u++) {
      for (let d = 1; d <= 9; d++) {
        const p = POP[P[u * 9 + d - 1]];
        if (d === digit && units.includes(u)) { if (p !== 3) return false; } else if (p !== 0 && p !== 2) return false;
      }
    }
    return emit({ t: 'bugPlusOne', place: [[three, digit]], elim: [], hl: { cells: [three], cands: [[three, digit, 'key']] }, x: { cell: three, digit } });
  };

  // ── Chains ──────────────────────────────────────────────────────────────
  //
  // A node is a candidate, n = cell * 9 + digit - 1, or (with groups) two or
  // three cells of one box and one line that hold the digit, taken together
  // (n >= 729): true when the digit is in one of them. A strong link says
  // at least one of two nodes is true (a cell with two candidates, or a
  // digit with two places in a unit); a weak link that at most one is (two
  // digits of one cell, or one digit in places that all see each other).
  // An alternating chain starts and ends with a strong link, so either its
  // first node or its last is true, and whatever sees both goes.

  function chainGraph(s, P, mode, onlyDigit, withGroups) {
    const strong = new Map(), weak = new Map();
    const cellsOf_ = new Map(), digitOf = new Map(), boxOf = new Map(), lineOf = new Map();
    const nodes = [];
    const byDigit = [[], [], [], [], [], [], [], [], [], []];
    const add = (n, cells, d) => { nodes.push(n); cellsOf_.set(n, cells); digitOf.set(n, d); byDigit[d].push(n); };
    for (let i = 0; i < 81; i++) {
      if (s.v[i]) continue;
      if (mode === 'xy' && POP[s.c[i]] !== 2) continue;
      for (const d of DIGITS[s.c[i]]) if (!onlyDigit || d === onlyDigit) add(i * 9 + d - 1, [i], d);
    }
    const groupKey = new Map();
    if (withGroups) {
      let g = 729;
      for (let d = 1; d <= 9; d++) {
        if (onlyDigit && d !== onlyDigit) continue;
        for (let b = 0; b < 9; b++) {
          const r0 = ((b / 3) | 0) * 3, c0 = (b % 3) * 3;
          const lines = [r0, r0 + 1, r0 + 2, 9 + c0, 10 + c0, 11 + c0];
          for (const line of lines) {
            const cells = UNITS[line].filter((i) => BOX[i] === b && hasCand(s, i, d));
            if (cells.length < 2) continue;
            add(g, cells, d);
            boxOf.set(g, 18 + b);
            lineOf.set(g, line);
            groupKey.set(d + ':' + cells.join(','), g);
            g++;
          }
        }
      }
    }
    for (const n of nodes) { strong.set(n, []); weak.set(n, []); }
    const link = (map, a, b) => { const l = map.get(a); if (!l.includes(b)) l.push(b); };
    // Within one cell: its two candidates are strong, any two are weak.
    if (mode !== 'x') {
      for (const n of nodes) {
        if (n >= 729) continue;
        const i = (n / 9) | 0, d = (n % 9) + 1;
        const others = DIGITS[s.c[i] & ~BIT[d]];
        for (const e of others) {
          const o = i * 9 + e - 1;
          if (!cellsOf_.has(o)) continue;
          link(weak, n, o);
          if (others.length === 1) link(strong, n, o);
        }
      }
    }
    // Within a unit: a node whose cells hold all of a digit's places but
    // one more node's is strongly linked to it.
    if (mode !== 'xy') {
      for (let u = 0; u < 27; u++) {
        for (let d = 1; d <= 9; d++) {
          if (onlyDigit && d !== onlyDigit) continue;
          const S = cellsOf(u, P[u * 9 + d - 1]);
          if (S.length < 2) continue;
          for (const n of byDigit[d]) {
            const cs = cellsOf_.get(n);
            if (!cs.every((i) => S.includes(i))) continue;
            const rest = S.filter((i) => !cs.includes(i));
            let other = -1;
            if (rest.length === 1) other = rest[0] * 9 + d - 1;
            else if (rest.length >= 2 && groupKey.has(d + ':' + rest.join(','))) other = groupKey.get(d + ':' + rest.join(','));
            if (other >= 0 && cellsOf_.has(other)) { link(strong, n, other); link(strong, other, n); }
          }
        }
      }
    }
    // One digit in places that all see each other.
    for (let d = 1; d <= 9; d++) {
      const list = byDigit[d];
      for (let a = 0; a < list.length; a++) {
        const ca = cellsOf_.get(list[a]);
        for (let b = a + 1; b < list.length; b++) {
          const cb = cellsOf_.get(list[b]);
          let ok = true;
          for (const i of ca) { for (const j of cb) if (i === j || !sees(i, j)) { ok = false; break; } if (!ok) break; }
          if (ok) { link(weak, list[a], list[b]); link(weak, list[b], list[a]); }
        }
      }
    }
    return { nodes, strong, weak, cells: cellsOf_, digit: digitOf, size: 729 + 60 };
  }

  function chainElims(s, g, a, b) {
    const ac = g.cells.get(a), bc = g.cells.get(b), ad = g.digit.get(a), bd = g.digit.get(b);
    const out = [];
    if (ad === bd) {
      if (ac.some((i) => bc.includes(i))) return out;
      for (const j of seeAll(s, ac.concat(bc), ad)) out.push([j, ad]);
    } else if (ac.length === 1 && bc.length === 1) {
      const ai = ac[0], bi = bc[0];
      if (ai === bi) {
        for (const e of DIGITS[s.c[ai]]) if (e !== ad && e !== bd) out.push([ai, e]);
      } else if (sees(ai, bi)) {
        if (hasCand(s, ai, bd)) out.push([ai, bd]);
        if (hasCand(s, bi, ad)) out.push([bi, ad]);
      }
    }
    return out;
  }

  // The shortest alternating chain with eliminations (minLinks..maxLinks
  // links), or null. accept(chain) may refuse one (an XY-chain wants its
  // ends to share the digit).
  function findChain(s, g, minLinks, maxLinks, accept) {
    let best = null;
    const { nodes, strong, weak } = g;
    const N = 729 + 60 * 9;
    const dist = new Int16Array(N * 2);
    const prev = new Int32Array(N * 2);
    for (const start of nodes) {
      if (!strong.get(start).length) continue;
      dist.fill(-1);
      const queue = [start * 2];
      dist[start * 2] = 0;
      prev[start * 2] = -1;
      const limit = best ? best.links.length : maxLinks;
      for (let qi = 0; qi < queue.length; qi++) {
        const st = queue[qi];
        const n = st >> 1, on = st & 1;
        const depth = dist[st];
        if (depth >= limit) continue;
        const next = on ? weak.get(n) : strong.get(n);
        for (const m of next) {
          const ns = m * 2 + (on ? 0 : 1);
          if (dist[ns] >= 0) continue;
          dist[ns] = depth + 1;
          prev[ns] = st;
          queue.push(ns);
          if (!on && depth + 1 >= minLinks && m !== start) {
            const elim = chainElims(s, g, start, m);
            if (!elim.length) continue;
            const path = [];
            for (let x = ns; x !== -1; x = prev[x]) path.unshift(x);
            const seenNodes = new Set();
            let repeats = false;
            for (const x of path) { if (seenNodes.has(x >> 1)) { repeats = true; break; } seenNodes.add(x >> 1); }
            if (repeats) continue;
            const chain = path.map((x) => {
              const cs = g.cells.get(x >> 1);
              return [cs.length === 1 ? cs[0] : cs.slice(), g.digit.get(x >> 1), x & 1 ? 'on' : 'off'];
            });
            const links = [];
            for (let k = 0; k + 1 < chain.length; k++) links.push([chain[k][0], chain[k][1], chain[k + 1][0], chain[k + 1][1], k % 2 === 0]);
            const cand = { chain, links, elim, groups: chain.some((c) => Array.isArray(c[0])) };
            if (accept && !accept(cand)) continue;
            if (!best || links.length < best.links.length || (links.length === best.links.length && elim.length > best.elim.length)) best = cand;
          }
        }
      }
    }
    return best;
  }

  const flatCells = (c) => (Array.isArray(c) ? c : [c]);

  function chainStep(t, found, x) {
    const cands = [];
    for (const [c, d, r] of found.chain) for (const i of flatCells(c)) cands.push([i, d, r]);
    const cells = [...new Set(found.chain.flatMap((n) => flatCells(n[0])))];
    return { t, place: [], elim: found.elim, hl: { cells, cands, links: found.links }, x: Object.assign({ chain: found.chain, grouped: found.groups }, x || {}) };
  }

  T.turbotFish = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    for (let d = 1; d <= 9; d++) {
      const found = findChain(s, chainGraph(s, P, 'x', d, false), 3, 3);
      if (found && emit(chainStep('turbotFish', found, { digit: d }))) return true;
    }
    return false;
  };

  T.xChain = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    let best = null, bestD = 0;
    for (let d = 1; d <= 9; d++) {
      const found = findChain(s, chainGraph(s, P, 'x', d, true), 5, 15);
      if (found && (!best || found.links.length < best.links.length)) { best = found; bestD = d; }
    }
    return !!best && emit(chainStep('xChain', best, { digit: bestD }));
  };

  T.xyChain = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    const found = findChain(s, chainGraph(s, P, 'xy', 0, false), 5, 17, (c) => {
      const a = c.chain[0], b = c.chain[c.chain.length - 1];
      return a[1] === b[1] && a[0] !== b[0];
    });
    return !!found && emit(chainStep('xyChain', found, { digit: found.chain[0][1] }));
  };

  T.aic = (ctx, emit) => {
    const s = ctx.s, P = ctx.P();
    const found = findChain(s, chainGraph(s, P, 'aic', 0, true), 3, 13);
    return !!found && emit(chainStep('aic', found));
  };

  // ── Almost locked sets ──────────────────────────────────────────────────
  //
  // An ALS is n cells of one unit with n + 1 candidates between them: take
  // one digit away and the rest are locked. A digit that every cell of two
  // ALSs holding it sees (a restricted common candidate) can be true in at
  // most one of them, so one of the two is locked.

  function findALS(s, maxCells) {
    const out = [];
    const seen = new Set();
    for (let u = 0; u < 27; u++) {
      const pool = UNITS[u].filter((i) => !s.v[i]);
      for (let k = 1; k <= Math.min(maxCells, pool.length - 1); k++) {
        combos(pool.length, k, (idx) => {
          let m = 0;
          for (const x of idx) m |= s.c[pool[x]];
          if (POP[m] !== k + 1) return false;
          const cells = idx.map((x) => pool[x]);
          const key = cells.join(',');
          if (seen.has(key)) return false;
          seen.add(key);
          out.push({ cells, mask: m, unit: u });
          return false;
        });
      }
    }
    return out;
  }

  const alsCellsWith = (s, A, d) => A.cells.filter((i) => hasCand(s, i, d));
  const disjoint = (A, B) => !A.cells.some((i) => B.cells.includes(i));
  function restricted(s, A, B, x) {
    const a = alsCellsWith(s, A, x), b = alsCellsWith(s, B, x);
    if (!a.length || !b.length) return false;
    for (const i of a) for (const j of b) if (i === j || !sees(i, j)) return false;
    return true;
  }
  function alsMarks(s, A, role) { return A.cells.flatMap((i) => DIGITS[s.c[i]].map((d) => [i, d, role])); }

  T.alsXZ = (ctx, emit) => {
    const s = ctx.s;
    const als = findALS(s, 4);
    for (let a = 0; a < als.length; a++) {
      for (let b = a + 1; b < als.length; b++) {
        const A = als[a], B = als[b];
        const common = A.mask & B.mask;
        if (POP[common] < 2 || !disjoint(A, B)) continue;
        for (const x of DIGITS[common]) {
          if (!restricted(s, A, B, x)) continue;
          for (const z of DIGITS[common & ~BIT[x]]) {
            const zc = alsCellsWith(s, A, z).concat(alsCellsWith(s, B, z));
            const elim = seeAll(s, zc, z).filter((j) => !A.cells.includes(j) && !B.cells.includes(j)).map((j) => [j, z]);
            if (!elim.length) continue;
            const cands = alsMarks(s, A, 'soft').concat(alsMarks(s, B, 'soft')).map((m) => (m[1] === x ? [m[0], x, 'key'] : m[1] === z ? [m[0], z, 'fin'] : m));
            if (emit({ t: 'alsXZ', place: [], elim, hl: { units: [A.unit, B.unit], cells: A.cells.concat(B.cells), cands }, x: { a: A.cells, b: B.cells, aDigits: DIGITS[A.mask], bDigits: DIGITS[B.mask], x, z } })) return true;
          }
        }
      }
    }
    return false;
  };

  T.alsXYWing = (ctx, emit) => {
    const s = ctx.s;
    const als = findALS(s, 3);
    const n = als.length;
    const rcc = new Map();
    const key = (a, b) => (a < b ? a * 4096 + b : b * 4096 + a);
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const A = als[a], B = als[b];
        const common = A.mask & B.mask;
        if (!common || !disjoint(A, B)) continue;
        const r = DIGITS[common].filter((x) => restricted(s, A, B, x));
        if (r.length) rcc.set(key(a, b), r);
      }
    }
    for (let c = 0; c < n; c++) {
      for (let a = 0; a < n; a++) {
        if (a === c) continue;
        const ra = rcc.get(key(a, c));
        if (!ra) continue;
        for (let b = a + 1; b < n; b++) {
          if (b === c) continue;
          const rb = rcc.get(key(b, c));
          if (!rb) continue;
          const A = als[a], B = als[b], Cp = als[c];
          if (!disjoint(A, B)) continue;
          for (const x of ra) {
            for (const y of rb) {
              if (x === y) continue;
              const common = A.mask & B.mask & ~BIT[x] & ~BIT[y];
              for (const z of DIGITS[common]) {
                const zc = alsCellsWith(s, A, z).concat(alsCellsWith(s, B, z));
                const elim = seeAll(s, zc, z).filter((j) => !A.cells.includes(j) && !B.cells.includes(j) && !Cp.cells.includes(j)).map((j) => [j, z]);
                if (!elim.length) continue;
                const cands = alsMarks(s, A, 'soft').concat(alsMarks(s, B, 'soft'), alsMarks(s, Cp, 'soft'))
                  .map((m) => (m[1] === z && !Cp.cells.includes(m[0]) ? [m[0], z, 'fin'] : (m[1] === x || m[1] === y) ? [m[0], m[1], 'key'] : m));
                if (emit({ t: 'alsXYWing', place: [], elim, hl: { units: [A.unit, B.unit, Cp.unit], cells: A.cells.concat(B.cells, Cp.cells), cands }, x: { a: A.cells, b: B.cells, c: Cp.cells, x, y, z } })) return true;
              }
            }
          }
        }
      }
    }
    return false;
  };

  // Sue de Coq: two or three cells where a box meets a line, with at least
  // two candidates more than cells, matched by an ALS in the rest of the
  // line and another in the rest of the box with no digit in common.
  T.sueDeCoq = (ctx, emit) => {
    const s = ctx.s;
    for (let b = 0; b < 9; b++) {
      const box = 18 + b;
      for (const line of LINE_UNITS) {
        const inter = UNITS[line].filter((i) => BOX[i] === b && !s.v[i]);
        if (inter.length < 2) continue;
        for (let k = 2; k <= inter.length; k++) {
          const hit = combos(inter.length, k, (idx) => {
            const I = idx.map((x) => inter[x]);
            let V = 0;
            for (const i of I) V |= s.c[i];
            if (POP[V] < k + 2) return false;
            const lineRest = UNITS[line].filter((i) => !s.v[i] && BOX[i] !== b);
            const boxRest = UNITS[box].filter((i) => !s.v[i] && !UNITS[line].includes(i));
            const subsets = (pool) => {
              const out = [];
              for (let n = 1; n <= 2; n++) {
                combos(pool.length, n, (jdx) => {
                  let m = 0;
                  for (const x of jdx) m |= s.c[pool[x]];
                  if (POP[m] === n + 1 && (m & ~V) === 0) out.push({ cells: jdx.map((x) => pool[x]), mask: m });
                  return false;
                });
              }
              return out;
            };
            for (const L of subsets(lineRest)) {
              for (const Bx of subsets(boxRest)) {
                if (L.mask & Bx.mask) continue;
                if (POP[V] !== k + L.cells.length + Bx.cells.length) continue;
                const rest = V & ~L.mask & ~Bx.mask;
                const elim = [];
                for (const j of lineRest) if (!L.cells.includes(j)) for (const d of DIGITS[s.c[j] & (L.mask | rest)]) elim.push([j, d]);
                for (const j of boxRest) if (!Bx.cells.includes(j)) for (const d of DIGITS[s.c[j] & (Bx.mask | rest)]) elim.push([j, d]);
                if (!elim.length) continue;
                const cells = I.concat(L.cells, Bx.cells);
                const cands = candMarks(s, I, 'soft').concat(candMarks(s, L.cells, 'on'), candMarks(s, Bx.cells, 'on2'));
                if (emit({ t: 'sueDeCoq', place: [], elim, hl: { units: [line], units2: [box], cells, cands }, x: { cells: I, line, box, lineCells: L.cells, boxCells: Bx.cells, digits: DIGITS[V], lineDigits: DIGITS[L.mask], boxDigits: DIGITS[Bx.mask] } })) return true;
              }
            }
            return false;
          });
          if (hit) return true;
        }
      }
    }
    return false;
  };

  // ── Forcing chains ──────────────────────────────────────────────────────
  //
  // Suppose a candidate true (or false) and follow the singles that come of
  // it. A supposition that breaks the grid is wrong; and what every
  // possibility of a cell or of a digit in a unit leads to is true.

  // Follows the singles (and with `deep`, intersections and pairs too) from
  // a supposition. Returns { broken, log } where log lists what followed:
  // [cell, digit, why, unit] for each digit placed.
  function follow(s0, premise, deep, maxSteps) {
    const s = cloneState(s0);
    const log = [];
    const [pi, pd, isTrue] = premise;
    if (isTrue) placeDigit(s, pi, pd); else s.c[pi] &= ~BIT[pd];
    const limit = maxSteps || 200;
    for (let n = 0; n < limit; n++) {
      const bad = broken(s);
      if (bad) return { broken: bad, log, s };
      let moved = false;
      for (let i = 0; i < 81; i++) {
        if (!s.v[i] && POP[s.c[i]] === 1) {
          const d = DIG[s.c[i]];
          placeDigit(s, i, d);
          log.push([i, d, 'naked', -1]);
          moved = true;
          break;
        }
      }
      if (moved) continue;
      const P = places(s);
      for (let u = 0; u < 27 && !moved; u++) {
        for (let d = 1; d <= 9; d++) {
          const m = P[u * 9 + d - 1];
          if (POP[m] === 1) {
            const i = UNITS[u][LOWIDX[m]];
            placeDigit(s, i, d);
            log.push([i, d, 'hidden', u]);
            moved = true;
            break;
          }
        }
      }
      if (moved) continue;
      if (deep) {
        const ctx = context(s, { unique: false });
        let step = null;
        const take = (st) => { step = st; return true; };
        for (const id of ['pointing', 'claiming', 'nakedPair', 'hiddenPair', 'nakedTriple', 'hiddenTriple', 'xWing']) {
          if (T[id](ctx, take)) break;
        }
        if (step) {
          apply(s, step);
          log.push([-1, 0, step.t, -1]);
          continue;
        }
      }
      break;
    }
    const bad = broken(s);
    return { broken: bad, log, s };
  }

  function forcing(ctx, emit, deep, t) {
    const s = ctx.s;
    let best = null;
    const consider = (cand) => { if (!best || cand.size < best.size) best = cand; };
    // Cells with few candidates first: their suppositions are the shortest to follow.
    const cells = [];
    for (let i = 0; i < 81; i++) if (!s.v[i]) cells.push(i);
    cells.sort((a, b) => POP[s.c[a]] - POP[s.c[b]]);
    const outcome = new Map();
    const run = (i, d) => {
      const k = i * 9 + d;
      if (!outcome.has(k)) outcome.set(k, follow(s, [i, d, true], deep));
      return outcome.get(k);
    };
    // What a supposition leads to, drawn: each digit it places, in a colour
    // of its own for each branch, and where the grid breaks.
    const ROLES = ['on', 'off', 'on2'];
    const drawLog = (log, role, cands, cellsOut) => {
      for (const [c, d] of log) if (c >= 0) { cands.push([c, d, role]); if (!cellsOut.includes(c)) cellsOut.push(c); }
    };
    // 1. A supposition that breaks the grid.
    for (const i of cells) {
      for (const d of DIGITS[s.c[i]]) {
        const r = run(i, d);
        if (!r.broken) continue;
        const cands = [[i, d, 'off']], hlCells = [i], units = [];
        drawLog(r.log, 'on', cands, hlCells);
        if (r.broken.unit !== undefined) units.push(r.broken.unit);
        if (r.broken.cell !== undefined && !hlCells.includes(r.broken.cell)) hlCells.push(r.broken.cell);
        consider({ size: r.log.length, step: { t, place: [], elim: [[i, d]], hl: { cells: hlCells, cands, units }, x: { kind: 'contradiction', premise: [i, d], log: r.log, broken: r.broken } } });
      }
      if (best && best.size <= 2) break;
    }
    // 2. Every candidate of a cell leads to the same digit somewhere.
    for (const i of cells) {
      const ds = DIGITS[s.c[i]];
      if (ds.length > 3) continue;
      const runs = ds.map((d) => run(i, d));
      if (runs.some((r) => r.broken)) continue;
      for (let j = 0; j < 81; j++) {
        if (s.v[j] || j === i) continue;
        const d = runs[0].s.v[j];
        if (!d || !runs.every((r) => r.s.v[j] === d)) continue;
        const size = runs.reduce((n, r) => n + r.log.findIndex((e) => e[0] === j) + 1, 0);
        const branches = ds.map((e, k) => ({ premise: [i, e], log: runs[k].log.slice(0, runs[k].log.findIndex((x) => x[0] === j) + 1) }));
        const cands = [], hlCells = [i, j];
        branches.forEach((b, k) => { cands.push([i, b.premise[1], ROLES[k % 3]]); drawLog(b.log.filter((x) => x[0] !== j), ROLES[k % 3], cands, hlCells); });
        cands.push([j, d, 'key']);
        consider({ size, step: { t, place: [[j, d]], elim: [], hl: { cells: hlCells, cands }, x: { kind: 'cell', cell: i, target: [j, d], branches } } });
        break;
      }
    }
    // 3. Every place of a digit in a unit leads to the same digit somewhere.
    const P = ctx.P();
    for (let u = 0; u < 27; u++) {
      for (let d = 1; d <= 9; d++) {
        const m = P[u * 9 + d - 1];
        if (POP[m] < 2 || POP[m] > 3) continue;
        const where = cellsOf(u, m);
        const runs = where.map((i) => run(i, d));
        if (runs.some((r) => r.broken)) continue;
        for (let j = 0; j < 81; j++) {
          if (s.v[j] || where.includes(j)) continue;
          const e = runs[0].s.v[j];
          if (!e || !runs.every((r) => r.s.v[j] === e)) continue;
          const size = runs.reduce((n, r) => n + r.log.findIndex((x) => x[0] === j) + 1, 0);
          const branches = where.map((i, k) => ({ premise: [i, d], log: runs[k].log.slice(0, runs[k].log.findIndex((x) => x[0] === j) + 1) }));
          const cands = [], hlCells = where.concat([j]);
          branches.forEach((b, k) => { cands.push([b.premise[0], d, ROLES[k % 3]]); drawLog(b.log.filter((x) => x[0] !== j), ROLES[k % 3], cands, hlCells); });
          cands.push([j, e, 'key']);
          consider({ size, step: { t, place: [[j, e]], elim: [], hl: { units: [u], cells: hlCells, cands }, x: { kind: 'unit', unit: u, digit: d, target: [j, e], branches } } });
          break;
        }
      }
    }
    return !!best && emit(best.step);
  }
  T.forcingChain = (ctx, emit) => forcing(ctx, emit, false, 'forcingChain');
  T.forcingNet = (ctx, emit) => forcing(ctx, emit, true, 'forcingNet');

  // The last resort: the digit the solution has in a cell with the fewest
  // candidates. Only reached when nothing above finds a step.
  T.trial = (ctx, emit) => {
    const s = ctx.s;
    let sol = ctx.solution;
    if (!sol) {
      const r = C.solve(s.v, { limit: 1, cands: s.c });
      sol = r.solution;
    }
    if (!sol) return false;
    let best = -1;
    for (let i = 0; i < 81; i++) if (!s.v[i] && (best < 0 || POP[s.c[i]] < POP[s.c[best]])) best = i;
    if (best < 0) return false;
    return emit({ t: 'trial', place: [[best, sol[best]]], elim: [], hl: { cells: [best], cands: [[best, sol[best], 'key']] }, x: { cell: best, digit: sol[best] } });
  };

  // ── The search ──────────────────────────────────────────────────────────

  function allowed(t, opts) {
    if (opts.maxScore !== undefined && t.score > opts.maxScore) return false;
    if (opts.maxLevel !== undefined && t.level > opts.maxLevel) return false;
    if (opts.only && !opts.only.has(t.id)) return false;
    if (opts.skip && opts.skip.has(t.id)) return false;
    if (opts.unique === false && UNIQUENESS.has(t.id)) return false;
    if (opts.noTrial && t.id === 'trial') return false;
    return true;
  }

  // Which of a technique's steps a person most likely sees first: for a
  // single, the unit with the fewest empty cells, then the digit seen most.
  function obviousness(s, step) {
    if (!step.place.length || !/Single|fullHouse/.test(step.t)) return 0;
    const [cell, d] = step.place[0];
    let empty = 0;
    const units = step.x.unit !== undefined ? [step.x.unit] : CELL_UNITS[cell];
    for (const u of units) for (const i of UNITS[u]) if (!s.v[i]) empty++;
    let copies = 0;
    for (let i = 0; i < 81; i++) if (s.v[i] === d) copies++;
    return -empty * 10 + copies;
  }

  // The next step: the easiest technique that finds one. opts: maxScore,
  // maxLevel, only/skip (Sets of ids), unique (false leaves out uniqueness
  // techniques), solution (for the last resort), best (among singles, the
  // most obvious one rather than the first).
  function nextStep(s, opts) {
    const o = opts || {};
    const ctx = context(s, o);
    for (const t of TECHNIQUES) {
      if (!allowed(t, o)) continue;
      if (o.best && t.level <= 2) {
        const found = [];
        T[t.id](ctx, (st) => { found.push(st); return false; });
        if (found.length) {
          found.sort((a, b) => obviousness(s, b) - obviousness(s, a));
          return found[0];
        }
        continue;
      }
      let step = null;
      T[t.id](ctx, (st) => { step = st; return true; });
      if (step) return step;
    }
    return null;
  }

  // Every step a technique (or every technique) finds now, up to a limit.
  function allSteps(s, opts) {
    const o = opts || {};
    const ctx = context(s, o);
    const out = [];
    const cap = o.limit || 500;
    const seen = new Set();
    for (const t of TECHNIQUES) {
      if (t.id === 'trial' || !allowed(t, o)) continue;
      if (!o.only && (t.id === 'forcingChain' || t.id === 'forcingNet') && !o.forcing) continue;
      T[t.id](ctx, (st) => {
        const key = st.t + ':' + st.place.map((p) => p.join('.')).join(',') + '/' + st.elim.map((e) => e.join('.')).sort().join(',');
        if (seen.has(key)) return false;
        seen.add(key);
        out.push(st);
        return out.length >= cap;
      });
      if (out.length >= cap) break;
    }
    return out;
  }

  // Solves a puzzle one easiest step at a time. Returns { solved, steps,
  // level, score, used: {id: count}, stuck: the state where it stopped }.
  function solve(values, opts) {
    const o = Object.assign({}, opts || {});
    const s = makeState(values, o.cands);
    const bad = broken(s);
    if (bad) return { solved: false, broken: bad, steps: [], level: 0, score: 0, used: {} };
    const steps = [];
    const used = {};
    let level = 0, score = 0, total = 0;
    const max = o.maxSteps || 400;
    while (!isSolved(s) && steps.length < max) {
      const st = nextStep(s, o);
      if (!st) break;
      apply(s, st);
      if (o.keepSteps !== false) steps.push(st);
      const t = TECH[st.t];
      used[st.t] = (used[st.t] || 0) + 1;
      if (t.level > level) level = t.level;
      if (t.score > score) score = t.score;
      total += t.score;
      if (broken(s)) return { solved: false, broken: broken(s), steps, level, score, total, used, state: s };
    }
    return { solved: isSolved(s), steps, level, score, total, used, state: s };
  }

  // A puzzle's grade: its level and the hardest step's score.
  function rate(values, opts) {
    const r = solve(values, Object.assign({ keepSteps: false }, opts || {}));
    return { solved: r.solved, level: r.level, score: r.score, total: r.total, used: r.used };
  }

  return {
    TECHNIQUES, TECH, LEVELS, UNIQUENESS,
    makeState, cloneState, placeDigit, apply, isSolved, broken, places,
    nextStep, allSteps, solve, rate, follow,
    unitKind,
    techniques: T,
  };
})(typeof SU_CORE !== 'undefined' ? SU_CORE : require('./sudoku-core.js'));

if (typeof module !== 'undefined' && module.exports) module.exports = SU_LOGIC;
