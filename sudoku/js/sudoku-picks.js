/* ==========================================================================
   SUDOKU - SEVERAL CELLS AT ONCE

   What a digit, a colour or Erase does to several cells picked together on
   sudoku.html's board, and which cells a drag passes over. No page in it,
   so that Node can run it (sudoku/tests/test-picks.js).

   A change is [cell, field, before, after], field 'n' for the notes (a
   mask, bit d-1 for digit d), 'k' for the colour (0 none, 1-6), 'm' for the
   notes' own colours (three bits a digit) and 'v' for the digit, as the
   page's moves are (sudoku-moves.js); a list of them is undone as one.
   ========================================================================== */

const SU_PICKS = (() => {
  'use strict';

  const BIT = [0, 1, 2, 4, 8, 16, 32, 64, 128, 256];

  // A digit on several cells is a note: in every empty one of them, or out
  // of all of them when every empty one has it already.
  function notes(values, picks, noteMasks, d) {
    const open = [...picks].filter((i) => !values[i]);
    if (!open.length) return [];
    const all = open.every((i) => noteMasks[i] & BIT[d]);
    const out = [];
    for (const i of open) {
      const after = all ? noteMasks[i] & ~BIT[d] : noteMasks[i] | BIT[d];
      if (after !== noteMasks[i]) out.push([i, 'n', noteMasks[i], after]);
    }
    return out;
  }

  // A colour on several cells: on all of them, or off all of them when
  // every one has it already; colour 0 takes any colour off.
  function colours(picks, colourOf, k) {
    const list = [...picks];
    const all = k && list.every((i) => colourOf[i] === k);
    const to = all ? 0 : k;
    const out = [];
    for (const i of list) if (colourOf[i] !== to) out.push([i, 'k', colourOf[i], to]);
    return out;
  }

  // The same for one digit's notes: the colour on the note of `d` in each
  // of the cells that has it, or off all of those that have it already.
  function noteColours(values, picks, noteMasks, marks, d, k) {
    const at = 3 * (d - 1);
    const list = [...picks].filter((i) => !values[i] && (noteMasks[i] & BIT[d]));
    const all = k && list.length && list.every((i) => ((marks[i] >>> at) & 7) === k);
    const to = all ? 0 : k;
    const out = [];
    for (const i of list) {
      const after = ((marks[i] & ~(7 << at)) | (to << at)) >>> 0;
      if (after !== marks[i]) out.push([i, 'm', marks[i], after]);
    }
    return out;
  }

  // Erase on several cells takes off one kind of thing at a time, as on one
  // cell: the player's digits where there are any, else the notes, else the
  // colours. In colour mode it takes the colours.
  function erase(values, givens, noteMasks, colourOf, picks, mode) {
    const list = [...picks];
    if (mode === 'colour') return colours(list, colourOf, 0);
    const own = list.filter((i) => values[i] && !givens[i]);
    if (own.length) return own.map((i) => [i, 'v', values[i], 0]);
    const noted = list.filter((i) => !values[i] && noteMasks[i]);
    if (noted.length) return noted.map((i) => [i, 'n', noteMasks[i], 0]);
    return colours(list, colourOf, 0);
  }

  // The cells on the way from cell a to cell b, both in, a cell at a time
  // (a pointer that moves fast skips over cells between two of its events).
  function along(a, b) {
    let r = (a / 9) | 0, c = a % 9;
    const r1 = (b / 9) | 0, c1 = b % 9;
    const dr = Math.abs(r1 - r), dc = Math.abs(c1 - c);
    const sr = r < r1 ? 1 : -1, sc = c < c1 ? 1 : -1;
    let err = dc - dr;
    const out = [a];
    while (r !== r1 || c !== c1) {
      const e2 = 2 * err;
      if (e2 > -dr) { err -= dr; c += sc; }
      if (e2 < dc) { err += dc; r += sr; }
      out.push(r * 9 + c);
    }
    return out;
  }

  return { notes, colours, noteColours, erase, along };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SU_PICKS;
