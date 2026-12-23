#!/usr/bin/env node
/*
  Moves on sudoku.html's board, in Node (SU_MOVES, sudoku/js/sudoku-moves.js):
  a move done and taken back, the move between two positions, the colours of
  the single notes (which go with their note), a digit placed with the notes
  round it tidied, and the way back to before the first wrong digit. The
  last part plays 300 games of random moves and takes all of them back.

      node sudoku/tests/test-moves.js
*/
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const C = require(path.join(ROOT, 'sudoku/js/sudoku-core.js'));
const M = require(path.join(ROOT, 'sudoku/js/sudoku-moves.js'));

let checks = 0, failures = 0;
function check(label, ok, detail) {
  checks++;
  if (!ok) { failures++; console.log(`FAIL  ${label}${detail !== undefined ? ': ' + detail : ''}`); } else console.log(`ok    ${label}`);
}
const section = (name) => console.log(`\n# ${name}`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = (p) => ['values', 'notes', 'colours', 'marks'].map((f) => Array.from(p[f]).join());
const BIT = (d) => 1 << (d - 1);

const G = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const S = Int8Array.from('534678912672195348198342567859761423426853791713924856961537284287419635345286179', Number);
const start = () => M.position(C.parse(G));

section('a move');
const p = start();
const before = plain(p);
const move = [[2, 'v', 0, 4], [2, 'n', 0, 0], [3, 'n', 0, 33], [3, 'k', 0, 5], [3, 'm', 0, 2], [3, 'n', 33, 32]];
M.apply(p, move);
check('done: the digit, the notes, the colours', p.values[2] === 4 && p.notes[3] === 32 && p.colours[3] === 5 && p.marks[3] === 2);
M.apply(p, move, true);
check('taken back, all as it was, a cell in it twice included', same(plain(p), before));

section('from one position to another');
const a = start(), b = start();
b.values[2] = 4; b.notes[3] = 7; b.colours[80] = 1; b.marks[3] = 5; b.values[3] = 0;
const d = M.diff(a, b);
check('the move holds what differs and nothing else', same(d, [[2, 'v', 0, 4], [3, 'n', 0, 7], [3, 'm', 0, 5], [80, 'k', 0, 1]]));
M.apply(a, d);
check('...and makes the one out of the other', same(plain(a), plain(b)));
check('no move between two that are the same', M.diff(a, b).length === 0);
const c = M.copy(a);
c.values[2] = 9;
check('a copy is a copy', a.values[2] === 4);

section('the colours of single notes');
let m = 0;
for (let k = 1; k <= 9; k++) m = M.withMark(m, k, k % 7);
check('nine digits, a colour each, kept apart', [1, 2, 3, 4, 5, 6, 7, 8, 9].every((k) => M.markOf(m, k) === k % 7));
check('...one taken off, the others left', M.markOf(M.withMark(m, 9, 0), 9) === 0 && M.markOf(M.withMark(m, 9, 0), 8) === 1);
check('...as a whole number that is not negative', m > 0 && Number.isInteger(m) && m < 2 ** 27);
const q = start();
q.notes[2] = BIT(1) | BIT(2) | BIT(4);
q.marks[2] = M.withMark(M.withMark(0, 1, 3), 4, 6);
const gone = M.withMarks(q, [[2, 'n', q.notes[2], BIT(1) | BIT(2)]]);
check('a note that goes takes its colour along', same(gone, [[2, 'n', 11, 3], [2, 'm', q.marks[2], M.withMark(0, 1, 3)]]));
check('...a move of notes in a cell with no colours is left as it is', M.withMarks(q, [[3, 'n', 0, 1]]).length === 1);
check('...and so is one that says what the colours become', M.withMarks(q, [[2, 'n', q.notes[2], 0], [2, 'm', q.marks[2], 0]]).length === 2);
M.apply(q, gone);
M.apply(q, gone, true);
check('...taken back, note and colour are there again', q.notes[2] === 11 && M.markOf(q.marks[2], 4) === 6);
const text = M.packMarks(q.marks);
check('written and read back', same(Array.from(M.unpackMarks(text)), Array.from(q.marks)) && text.length > 80);
check('no colour at all is written as nothing', M.packMarks(new Uint32Array(81)) === '' && M.unpackMarks('').every((x) => x === 0));
check('what is no such text is read as no colours', [undefined, null, 5, 'zzzzzzzzz', '-5', '<b>,x', 'zz'.repeat(4000)].every((s) => Array.from(M.unpackMarks(s)).every((x) => x >= 0 && x < 2 ** 27)));

section('a digit placed');
const r = start();
r.notes = C.candidates(r.values);
r.marks[2] = M.withMark(0, 4, 1);
r.marks[3] = M.withMark(0, 2, 2);
r.marks[1 * 9 + 1] = M.withMark(0, 4, 3);       // r2c2 has a note of 4, coloured
const was = Uint16Array.from(r.notes);
M.place(r, 2, 4, true);
const peers = new Set(C.PEERS[2]);
let tidy = true, others = true;
for (let i = 0; i < 81; i++) {
  if (i === 2) continue;
  if (peers.has(i)) { if (r.notes[i] !== (was[i] & ~BIT(4))) tidy = false; } else if (r.notes[i] !== was[i]) others = false;
}
check('its notes gone, and their colours', r.values[2] === 4 && r.notes[2] === 0 && r.marks[2] === 0);
check('the digit\'s notes gone from its row, column and box', tidy);
check('...and from nowhere else', others);
check('...a coloured note among them with its colour, another\'s colour left', M.markOf(r.marks[10], 4) === 0 && M.markOf(r.marks[3], 2) === 2);
const u = start();
u.notes = C.candidates(u.values);
M.place(u, 2, 4, false);
check('without tidying, the notes round it stay', C.PEERS[2].every((i) => u.notes[i] === was[i]));

section('mistakes');
const g = start(), undo = [];
const play = (i, digit) => { const ch = [[i, 'v', g.values[i], digit]]; M.apply(g, ch); undo.push(ch); };
play(2, 4); play(3, 6);
check('no wrong digit: none found, nowhere to go back to', M.wrong(g.values, S).length === 0 && M.beforeWrong(g, undo, S) === null);
play(5, 9);                 // wrong (8)
play(6, 9);                 // right
play(11, 1);                // wrong (2)
check('the wrong ones found, no clue and no right digit among them', same(M.wrong(g.values, S), [5, 11]));
const back = M.beforeWrong(g, undo, S);
check('back to before the first of them: three moves', back.moves === 3 && back.position.values[5] === 0 && back.position.values[6] === 0 && back.position.values[3] === 6);
check('...worked out on a copy', g.values[5] === 9 && undo.length === 5);
// one put right and gone wrong again: the last position with no wrong digit
const g2 = start(), undo2 = [];
const play2 = (i, digit) => { const ch = [[i, 'v', g2.values[i], digit]]; M.apply(g2, ch); undo2.push(ch); };
play2(5, 9); play2(5, 0); play2(6, 9); play2(11, 1);
check('a mistake put right by the player before is not gone back past', M.beforeWrong(g2, undo2, S).moves === 1 && M.beforeWrong(g2, undo2, S).position.values[6] === 9);
check('moves that do not reach back so far: said so', M.beforeWrong(g2, [], S) === null && M.beforeWrong(g2, undo2.slice(4), S) === null);
const clean = M.withoutWrong(g2, S);
check('the wrong digits taken away, the right ones left', clean.values[11] === 0 && clean.values[6] === 9 && M.wrong(clean.values, S).length === 0);
check('no solution known: no digit is wrong', M.wrong(g2.values, null).length === 0);

section('games of random moves');
const rnd = C.rng(20261223);
const pick = (n) => Math.floor(rnd() * n);
let all = true, forth = true, notesOnly = true, longest = 0;
for (let game = 0; game < 300; game++) {
  const s = start();
  const first = plain(s);
  const list = [];
  const n = 5 + pick(60);
  for (let k = 0; k < n; k++) {
    const i = pick(81), kind = pick(5);
    let ch;
    if (kind === 0) { const next = M.copy(s); M.place(next, i, 1 + pick(9), pick(2) === 1); ch = M.diff(s, next); }
    else if (kind === 1) ch = M.withMarks(s, [[i, 'n', s.notes[i], pick(512)]]);
    else if (kind === 2) ch = [[i, 'k', s.colours[i], pick(7)]];
    else if (kind === 3) { const e = 1 + pick(9); ch = s.notes[i] & BIT(e) ? [[i, 'm', s.marks[i], M.withMark(s.marks[i], e, pick(7))]] : []; }
    else ch = M.withMarks(s, [[i, 'v', s.values[i], 0], [i, 'n', s.notes[i], 0]]);
    M.apply(s, ch);
    list.push(ch);
    // a colour is only ever on a note that is there
    for (let j = 0; j < 81; j++) if ((s.marks[j] & ~M.SPREAD[s.notes[j]]) !== 0) notesOnly = false;
  }
  longest = Math.max(longest, n);
  const last = plain(s);
  for (let k = list.length - 1; k >= 0; k--) M.apply(s, list[k], true);
  if (!same(plain(s), first)) all = false;
  for (const ch of list) M.apply(s, ch);
  if (!same(plain(s), last)) forth = false;
}
check(`300 games of up to ${longest} moves: every one taken back, and the start is there again`, all);
check('...and done again, the end', forth);
check('...with a colour only ever on a note that is there', notesOnly);

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exitCode = failures ? 1 : 0;
