/* ==========================================================================
   SUDOKU - MAKING A PUZZLE OF A CHOSEN LEVEL

   Used by the page's worker (a new puzzle on the spot) and by
   sudoku/scripts/gen-sudoku-library.mjs (the library). A puzzle starts as a random
   full grid; clues are taken away, a symmetric pair at a time, for as long
   as the puzzle keeps one solution and stays solvable with the techniques
   of the level asked for (or easier ones). What is left is then graded,
   and kept only when it really needs that level: a Hard puzzle needs at
   least one Hard technique, and nothing harder.

   Beginner puzzles keep many clues (36 or more) and need only hidden
   singles; Easy ones need singles alone. Extreme puzzles are dug for one
   solution only and kept when the logic solver needs a forcing chain.
   ========================================================================== */

const SU_GEN = ((C, L) => {
  'use strict';

  const RULES = {
    1: { ceiling: 1, minClues: [36, 41], maxClues: 46 },
    2: { ceiling: 2, minClues: [27, 31], maxClues: 35 },
    3: { ceiling: 3, minClues: [22, 24] },
    4: { ceiling: 4, minClues: [20, 22] },
    5: { ceiling: 5, minClues: [19, 21] },
    6: { ceiling: 6, minClues: [17, 18] },
    7: { ceiling: 7, minClues: [17, 17] },
  };

  function pickSymmetry(rand, level) {
    const x = rand();
    if (level === 7 && x < 0.35) return 'none';
    if (x < 0.72) return 'rot180';
    if (x < 0.82) return 'rot90';
    if (x < 0.91) return 'diagonal';
    return 'mirror';
  }

  const clueCount = (p) => { let n = 0; for (let i = 0; i < 81; i++) if (p[i]) n++; return n; };

  // One attempt at a puzzle of the level: a puzzle object, or null when the
  // attempt came out easier or harder.
  function attempt(level, rand, opts) {
    const rule = RULES[level];
    const o = opts || {};
    const solution = C.fullGrid(rand);
    const symmetry = o.symmetry || pickSymmetry(rand, level);
    const [lo, hi] = rule.minClues;
    const minClues = lo + Math.floor(rand() * (hi - lo + 1));
    const keep = rule.ceiling >= 7
      ? (p) => C.isUnique(p)
      : (p) => C.isUnique(p) && L.solve(p, { maxLevel: rule.ceiling, keepSteps: false }).solved;
    const puzzle = C.dig(solution, rand, { symmetry, keep, minClues });
    const clues = clueCount(puzzle);
    if (rule.maxClues && clues > rule.maxClues) return null;
    const r = L.rate(puzzle, { solution });
    if (!r.solved) return null;
    let ok = r.level === level;
    if (level === 1) ok = r.level === 1 && clues >= 36;
    if (level === 2) ok = r.level <= 2 && clues < 36;
    if (!ok) return null;
    return { puzzle, solution, level, score: r.score, total: r.total, clues, symmetry, used: r.used };
  }

  // A puzzle of the level, trying up to `tries` times (null if none came).
  function make(level, rand, opts) {
    const tries = (opts && opts.tries) || 400;
    for (let k = 0; k < tries; k++) {
      const p = attempt(level, rand, opts);
      if (p) return p;
    }
    return null;
  }

  return { RULES, attempt, make, clueCount };
})(
  typeof SU_CORE !== 'undefined' ? SU_CORE : require('./sudoku-core.js'),
  typeof SU_LOGIC !== 'undefined' ? SU_LOGIC : require('./sudoku-logic.js'),
);

if (typeof module !== 'undefined' && module.exports) module.exports = SU_GEN;
