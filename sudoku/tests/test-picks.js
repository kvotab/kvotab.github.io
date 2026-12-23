#!/usr/bin/env node
/*
  Several cells at once on sudoku.html's board, in Node (SU_PICKS,
  sudoku/js/sudoku-picks.js): a digit noted in every empty cell picked, or
  taken out of all of them; a colour put on all or taken off all, of the
  cells themselves and of one digit's notes in them; Erase taking one kind
  of thing at a time; and the cells a drag passes over, checked against
  every pair of cells on the board.

      node sudoku/tests/test-picks.js
*/
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const K = require(path.join(ROOT, 'sudoku/js/sudoku-picks.js'));

let checks = 0, failures = 0;
function check(label, ok, detail) {
  checks++;
  if (!ok) { failures++; console.log(`FAIL  ${label}${detail !== undefined ? ': ' + detail : ''}`); } else console.log(`ok    ${label}`);
}
const section = (name) => console.log(`\n# ${name}`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const BIT = (d) => 1 << (d - 1);

const values = new Int8Array(81), givens = new Int8Array(81), notes = new Uint16Array(81), colours = new Uint8Array(81);
values[0] = 5; givens[0] = 5;          // a clue
values[1] = 3;                         // the player's digit
notes[2] = BIT(4) | BIT(7);            // 4 and 7 noted
notes[3] = BIT(7);                     // 7 noted
colours[3] = 2;

section('a digit on several cells');
check('noted in every empty cell picked', same(K.notes(values, new Set([2, 3, 4]), notes, 4), [[3, 'n', BIT(7), BIT(7) | BIT(4)], [4, 'n', 0, BIT(4)]]));
check('...cells with a digit left as they are', same(K.notes(values, new Set([0, 1, 4]), notes, 4), [[4, 'n', 0, BIT(4)]]));
check('taken out of all when every empty one has it', same(K.notes(values, new Set([2, 3]), notes, 7), [[2, 'n', BIT(4) | BIT(7), BIT(4)], [3, 'n', BIT(7), 0]]));
check('nothing to note among filled cells', same(K.notes(values, new Set([0, 1]), notes, 2), []));
const twice = Uint16Array.from(notes);
for (const [i, , , after] of K.notes(values, new Set([2, 3, 4]), twice, 9)) twice[i] = after;
check('the same digit twice: back as it was', same(Array.from(K.notes(values, new Set([2, 3, 4]), twice, 9).reduce((m, [i, , , a]) => (m[i] = a, m), Uint16Array.from(twice))), Array.from(notes)));

section('a colour on several cells');
check('put on all', same(K.colours(new Set([3, 4]), colours, 5), [[3, 'k', 2, 5], [4, 'k', 0, 5]]));
check('...where one has it already, put on the rest', same(K.colours(new Set([3, 4]), colours, 2), [[4, 'k', 0, 2]]));
check('taken off all when every one has it', same(K.colours(new Set([3]), colours, 2), [[3, 'k', 2, 0]]));
check('colour 0 takes any colour off', same(K.colours(new Set([3, 4]), colours, 0), [[3, 'k', 2, 0]]));

section('a colour on one digit\'s notes');
{
  const M = (d, k) => (k << (3 * (d - 1))) >>> 0;       // digit d's note in colour k
  const marks = new Uint32Array(81);
  marks[2] = M(4, 1) | M(7, 6); marks[3] = M(7, 3);
  check('put on the note of that digit, the others\' left alone', same(K.noteColours(values, new Set([2]), notes, marks, 4, 5), [[2, 'm', M(4, 1) | M(7, 6), M(4, 5) | M(7, 6)]]));
  check('...only where the digit is noted', same(K.noteColours(values, new Set([0, 1, 2, 3, 4]), notes, marks, 4, 2), [[2, 'm', M(4, 1) | M(7, 6), M(4, 2) | M(7, 6)]]));
  check('...where one has it already, put on the rest', same(K.noteColours(values, new Set([2, 3]), notes, marks, 7, 3), [[2, 'm', M(4, 1) | M(7, 6), M(4, 1) | M(7, 3)]]));
  check('taken off when every one has it', same(K.noteColours(values, new Set([3]), notes, marks, 7, 3), [[3, 'm', M(7, 3), 0]]));
  check('colour 0 takes any colour off', same(K.noteColours(values, new Set([2, 3]), notes, marks, 7, 0), [[2, 'm', M(4, 1) | M(7, 6), M(4, 1)], [3, 'm', M(7, 3), 0]]));
  const nines = new Uint16Array(81).fill(BIT(9)), full = new Uint32Array(81);
  const [move] = K.noteColours(new Int8Array(81), new Set([8]), nines, full, 9, 6);
  check('the ninth digit\'s colour fits, and is no number below nought', same(move, [8, 'm', 0, 6 * 8 ** 8]) && move[3] > 0 && move[3] < 134217728);
}

section('Erase on several cells');
check('the player\'s digits first, never a clue', same(K.erase(values, givens, notes, colours, new Set([0, 1, 2, 3]), 'pen'), [[1, 'v', 3, 0]]));
check('then the notes', same(K.erase(values, givens, notes, colours, new Set([0, 2, 3]), 'pen'), [[2, 'n', BIT(4) | BIT(7), 0], [3, 'n', BIT(7), 0]]));
check('then the colours', same(K.erase(values, givens, new Uint16Array(81), colours, new Set([0, 3, 4]), 'pen'), [[3, 'k', 2, 0]]));
check('...the same in notes mode', same(K.erase(values, givens, notes, colours, new Set([3, 4]), 'notes'), [[3, 'n', BIT(7), 0]]));
check('in colour mode, the colours whatever else there is', same(K.erase(values, givens, notes, colours, new Set([1, 2, 3]), 'colour'), [[3, 'k', 2, 0]]));
check('nothing to erase: nothing', same(K.erase(values, givens, new Uint16Array(81), new Uint8Array(81), new Set([0, 4]), 'pen'), []));

section('the cells a drag passes over');
let ends = true, steps = true, straight = true, nothingTwice = true;
for (let a = 0; a < 81; a++) {
  for (let b = 0; b < 81; b++) {
    const way = K.along(a, b);
    if (way[0] !== a || way[way.length - 1] !== b) ends = false;
    if (new Set(way).size !== way.length) nothingTwice = false;
    for (let k = 1; k < way.length; k++) {
      const dr = Math.abs(((way[k] / 9) | 0) - ((way[k - 1] / 9) | 0)), dc = Math.abs(way[k] % 9 - way[k - 1] % 9);
      if (dr > 1 || dc > 1 || (dr === 0 && dc === 0)) steps = false;
    }
    const dr = Math.abs(((b / 9) | 0) - ((a / 9) | 0)), dc = Math.abs(b % 9 - a % 9);
    if (way.length !== Math.max(dr, dc) + 1) straight = false;
  }
}
check('every way starts and ends where the drag did', ends);
check('...steps a cell at a time, to a neighbour or a corner\'s neighbour', steps);
check('...passes no cell twice', nothingTwice);
check('...and takes the fewest steps', straight);
check('along a row, every cell of it', same(K.along(9, 17), [9, 10, 11, 12, 13, 14, 15, 16, 17]));
check('down a column, back up', same(K.along(76, 4), [76, 67, 58, 49, 40, 31, 22, 13, 4]));
check('one cell: itself', same(K.along(40, 40), [40]));

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exitCode = failures ? 1 : 0;
