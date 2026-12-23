/* ==========================================================================
   SUDOKU - MOVES

   What a move does to a game of sudoku.html and what can be told from a
   list of them. No page in it, so that Node can run it
   (sudoku/tests/test-moves.js).

   A position is { values, notes, colours, marks }, 81 of each: the digits
   (0 empty), the notes (a mask, bit d-1 for digit d), the cells' colours
   (0 none, 1-6), and the colours of the single notes, three bits a digit
   (digit d's in bits 3(d-1) up). A game of the page is one too.

   A move is a list of changes [cell, field, before, after], undone as one;
   the field is 'v' (the digit), 'n' (the notes), 'k' (the cell's colour)
   or 'm' (the notes' colours).
   ========================================================================== */

const SU_MOVES = ((C) => {
  'use strict';

  const { BIT, PEERS } = C;
  const FIELD = { v: 'values', n: 'notes', k: 'colours', m: 'marks' };
  const ORDER = ['v', 'n', 'k', 'm'];

  const position = (values) => ({ values: Int8Array.from(values), notes: new Uint16Array(81), colours: new Uint8Array(81), marks: new Uint32Array(81) });
  const copy = (p) => ({ values: Int8Array.from(p.values), notes: Uint16Array.from(p.notes), colours: Uint8Array.from(p.colours), marks: Uint32Array.from(p.marks) });

  // A move done, or taken back (last change first, as a cell may be in it
  // more than once).
  function apply(p, changes, back) {
    if (back) for (let k = changes.length - 1; k >= 0; k--) p[FIELD[changes[k][1]]][changes[k][0]] = changes[k][2];
    else for (const [i, f, , b] of changes) p[FIELD[f]][i] = b;
  }

  // The move that makes position b out of position a.
  function diff(a, b) {
    const out = [];
    for (let i = 0; i < 81; i++) {
      for (const f of ORDER) {
        const x = a[FIELD[f]][i], y = b[FIELD[f]][i];
        if (x !== y) out.push([i, f, x, y]);
      }
    }
    return out;
  }

  // ── The notes' colours ────────────────────────────────────────────────────

  // The three bits of every digit in a mask of notes.
  const SPREAD = new Uint32Array(512);
  for (let m = 0; m < 512; m++) for (let d = 1; d <= 9; d++) if (m & BIT[d]) SPREAD[m] |= 7 << (3 * (d - 1));
  const markOf = (m, d) => (m >>> (3 * (d - 1))) & 7;
  const withMark = (m, d, k) => ((m & ~(7 << (3 * (d - 1)))) | (k << (3 * (d - 1)))) >>> 0;

  // A note that goes takes its colour with it, so that the same note
  // written again later is a plain one: the changes with those added. `p`
  // is the position before the move.
  function withMarks(p, changes) {
    const out = changes.slice();
    const own = new Set();
    for (const [i, f] of changes) if (f === 'm') own.add(i);
    for (const [i, f, , after] of changes) {
      if (f !== 'n' || own.has(i) || !p.marks[i]) continue;
      const left = (p.marks[i] & SPREAD[after]) >>> 0;
      if (left !== p.marks[i]) out.push([i, 'm', p.marks[i], left]);
      own.add(i);
    }
    return out;
  }

  // As text, to keep: nothing when no note has a colour.
  function packMarks(marks) {
    let any = false;
    for (let i = 0; i < 81; i++) if (marks[i]) any = true;
    return any ? Array.from(marks).map((m) => m.toString(36)).join(',') : '';
  }
  function unpackMarks(text) {
    const out = new Uint32Array(81);
    if (typeof text !== 'string' || !text) return out;
    text.split(',').slice(0, 81).forEach((s, i) => { const n = parseInt(s, 36); if (n > 0 && n < 134217728) out[i] = n; });
    return out;
  }

  // ── Placing ───────────────────────────────────────────────────────────────

  // A digit put in a cell of the position (in place): its notes go, and
  // with `tidy` the digit's notes in the row, the column and the box.
  function place(p, i, d, tidy) {
    p.values[i] = d;
    p.notes[i] = 0;
    p.marks[i] = 0;
    if (!tidy) return;
    for (const j of PEERS[i]) {
      if (p.values[j] || !(p.notes[j] & BIT[d])) continue;
      p.notes[j] &= ~BIT[d];
      p.marks[j] = (p.marks[j] & SPREAD[p.notes[j]]) >>> 0;
    }
  }

  // ── Mistakes ──────────────────────────────────────────────────────────────

  // The cells whose digit is not the solution's.
  function wrong(values, solution) {
    const out = [];
    if (solution) for (let i = 0; i < 81; i++) if (values[i] && values[i] !== solution[i]) out.push(i);
    return out;
  }

  // The last position on the way here that had no wrong digit: the moves
  // taken back one after the other on a copy. { position, moves } with how
  // many moves that is, or null when the moves kept do not reach so far.
  function beforeWrong(p, undo, solution) {
    const q = copy(p);
    if (!wrong(q.values, solution).length) return null;
    for (let k = undo.length - 1; k >= 0; k--) {
      apply(q, undo[k], true);
      if (!wrong(q.values, solution).length) return { position: q, moves: undo.length - k };
    }
    return null;
  }

  // The position with the wrong digits taken away.
  function withoutWrong(p, solution) {
    const q = copy(p);
    for (const i of wrong(q.values, solution)) q.values[i] = 0;
    return q;
  }

  return { FIELD, position, copy, apply, diff, SPREAD, markOf, withMark, withMarks, packMarks, unpackMarks, place, wrong, beforeWrong, withoutWrong };
})(typeof SU_CORE !== 'undefined' ? SU_CORE : require('./sudoku-core.js'));

if (typeof module !== 'undefined' && module.exports) module.exports = SU_MOVES;
