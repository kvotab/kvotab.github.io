#!/usr/bin/env node
/*
  The first steps (SU_STEPS, sudoku/js/sudoku-steps.js), looking back on a
  solved game (SU_PACE, sudoku/js/sudoku-pace.js) and the level that suits a
  player (SU_RECORD.suits), in Node: that each step of the first ones has one
  answer and that its words are true of the board; that a game's notes of its
  time give the longest stop and the technique that was the way on; and what
  level a history of games leads to.

      node sudoku/tests/test-steps.js
*/
'use strict';
const fs = require('fs');
const path = require('path');
const file = (f) => path.join(__dirname, '..', f);
const C = require(file('js/sudoku-core.js'));
const L = require(file('js/sudoku-logic.js'));
const R = require(file('js/sudoku-record.js'));
const F = require(file('js/sudoku-steps.js'));
const P = require(file('js/sudoku-pace.js'));

let checks = 0, failures = 0;
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(ok ? `ok    ${label}` : `FAIL  ${label}: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`);
}
const section = (name) => console.log(`\n# ${name}`);
const all = Array.from({ length: 81 }, (_, i) => i), bits = (m) => C.DIGITS[m];
const at = (id) => F.STEPS.findIndex((s) => s.id === id);

section('the first steps');
{
  const start = F.boardAt(0), solved = C.solve(start, { limit: 2 });
  check('the board has one solution', solved.count, 1);
  check('...and is one of the library\'s own puzzles, part filled', fs.readFileSync(file('data/l2-00.txt'), 'utf8').split('\n')[36].slice(0, 81).split('').every((c, i) => c === '.' || +c === start[i]));
  F.STEPS.forEach((s, k) => {
    const v = F.boardAt(k);
    check(`${s.id}: what is asked for is the solution's`, s.digits ? s.digits.includes(solved.solution[s.cell]) : solved.solution[s.cell] === s.digit);
    check(`${s.id}: its cell is empty as it begins`, v[s.cell], 0);
    if (s.ask === 'digit') {
      const cells = F.units(...s.unit), there = cells.map((i) => v[i]).filter(Boolean);
      check(`${s.id}: the unit lacks that digit alone`, [cells.length, there.length, new Set(there).size, there.includes(s.digit), cells.includes(s.cell)], [9, 8, 8, false, true]);
      // the digits that its words read out, in the order they stand in
      for (const lang of ['en', 'sv']) {
        const said = F.words(k, lang).stuck.split('.')[0].match(/\d/g).map(Number);
        check(`${s.id}, ${lang}: Show me reads out what is there, and names what is not`, [said, +/(\d)\.$/.exec(F.words(k, lang).stuck)[1]], [there, s.digit]);
        check(`${s.id}, ${lang}: what is said when it is right names the digit or the rule`, s.id === 'box' || F.words(k, lang).right.includes(String(s.digit)));
      }
      const wrong = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => d !== s.digit).map((d) => F.judge(k, { digit: d }));
      check(`${s.id}: every other digit is shown where it is in the unit`, wrong.every((r) => r.why === s.unit[0] && cells.includes(r.at)));
      check(`${s.id}: the right one is right`, F.judge(k, { digit: s.digit }), { ok: true });
    }
  });
  {
    const k = at('where'), s = F.STEPS[k], v = F.boardAt(k), cells = F.units(...s.unit), empty = cells.filter((i) => !v[i]), cands = C.candidates(v);
    check('where: the box lacks several digits', empty.length >= 4);
    check('...and one cell of it can hold this one', empty.filter((i) => cands[i] & C.BIT[s.digit]), [s.cell]);
    check('...which its own candidates do not tell', bits(cands[s.cell]).length >= 2);
    const ans = all.map((i) => F.judge(k, { cell: i }));
    check('where: only that cell is right', ans.map((r, i) => (r.ok ? i : -1)).filter((i) => i >= 0), [s.cell]);
    check('...a cell of the box is told which line has the digit', empty.filter((i) => i !== s.cell).every((i) => ['row', 'col'].includes(ans[i].why) && v[ans[i].at] === s.digit));
    check('...one with a digit that it has one, and one outside that it is outside', [ans[cells.find((i) => v[i])].why, ans[40].why === 'given' || ans[40].why === 'else', all.filter((i) => !cells.includes(i) && !v[i]).every((i) => ans[i].why === 'else')], ['given', true, true]);
    // "The upper and the middle row of the box have a 9 already, and so have its first two columns."
    const rows = [6, 7, 8].map((r) => F.units('row', r).some((i) => v[i] === s.digit)), cols = [0, 1, 2].map((c) => F.units('col', c).some((i) => v[i] === s.digit));
    check('where: its words are true of the lines through the box', [rows, cols], [[true, true, false], [true, true, false]]);
  }
  {
    const k = at('notes'), s = F.STEPS[k], cands = C.candidates(F.boardAt(k));
    check('notes: the cell can hold those two and no other', bits(cands[s.cell]), s.digits);
    check('...right when both are there and nothing else', [0, 1, 2, 3, 34, 35].map((m) => !!F.judge(k, { notes: m }).ok), [false, false, false, false, true, false]);
  }
  {
    const k = at('hint'), s = F.STEPS[k], step = L.nextStep(L.makeState(F.boardAt(k)), {});
    check('hint: the easiest step there is places that digit', [step.t, step.place], ['hiddenSingleBox', [[s.cell, s.digit]]]);
    check('...in the box it is said to be in', F.units(...s.unit).includes(s.cell));
  }
  check('as many words as steps in both languages, and a last page', ['en', 'sv'].map((l) => Object.keys(F.WORDS[l]).join()), [...Array(2)].map(() => [...F.STEPS.map((s) => s.id), 'end'].join()));
  check('...each with a heading and a text', ['en', 'sv'].every((l) => Array.from({ length: F.STEPS.length + 1 }, (_, k) => F.words(k, l)).every((w) => w.head && w.text)));
  check('...and every digit said is the same in both', F.STEPS.every((s, k) => ['text', 'right', 'stuck'].every((p) => String((F.words(k, 'en')[p].match(/\d/g) || []).sort()) === String((F.words(k, 'sv')[p].match(/\d/g) || []).sort()))));
}

section('looking back on a game');
{
  // a puzzle of the level Hard played as the solver would, a digit every ten seconds, with one long stop where it needs a technique of that level
  const line = fs.readFileSync(file('data/l4-00.txt'), 'utf8').split('\n')[0];
  const givens = C.parse(line.slice(0, 81)), solution = C.solve(givens).solution, s = L.makeState(givens), order = [];
  let hard = null, stopAt = -1, need = null;
  for (let k = 0; k < 500 && !L.isSolved(s); k++) {
    const st = L.nextStep(s, {});
    if (!hard || L.TECH[st.t].index > L.TECH[hard.t].index) hard = st;
    if (st.place.length) { if (stopAt < 0 && L.TECH[hard.t].level >= 4) { stopAt = order.length; need = hard.t; } order.push(st.place[0]); hard = null; }
    L.apply(s, st);
  }
  let t = 0;
  const pace = [];
  order.forEach(([i, d], k) => { t += k === stopAt ? 200 : 10; pace.push(t, i * 10 + d); });
  const got = P.look(givens, pace, solution, t + 3);
  check('the notes lead to the solution, a moment for each digit', P.read(givens, pace, solution).length, order.length);
  check('the longest stop: when, how long, and how many digits were left', [got.stop.from, got.stop.to, got.stop.secs, got.stop.left], [stopAt * 10, stopAt * 10 + 200, 200, order.length - stopAt]);
  check('...and the technique that was the way on', got.stop.step.t, need);
  check('the line goes from nothing at the start to all of it at the end', [got.line[0], got.line[got.line.length - 1][1], got.end], [[0, 0], 1, t + 3]);
  check('...never back', got.line.every((p, k) => !k || (p[0] > got.line[k - 1][0] && p[1] >= got.line[k - 1][1])));
  const even = order.flatMap(([i, d], k) => [(k + 1) * 10, i * 10 + d]);
  check('no stop is told of in a game with none', P.look(givens, even, solution, 1000).stop, null);
  const quick = order.flatMap(([i, d], k) => [k < 20 ? k + 1 : k + 20, i * 10 + d]);
  check('...nor one that is short', P.look(givens, quick, solution, 90).stop, null);
  // a wrong digit, taken away and put right, counts neither as a step on nor twice
  const [i0, d0] = order[0], bad = d0 % 9 + 1, wrong = [3, i0 * 10 + bad, 5, i0 * 10, ...pace];
  check('a digit put wrong and taken away again is no step on', P.look(givens, wrong, solution, t).line.length, got.line.length);
  const twice = [...pace.slice(0, 2), 11, i0 * 10, 12, i0 * 10 + d0, ...pace.slice(2)];
  check('...nor is one taken away and put back', P.read(givens, twice, solution).length, order.length);
  check('notes that do not lead to the solution tell nothing', [P.look(givens, pace.slice(0, -2), solution, t), P.look(givens, pace.slice(2), solution, t), P.look(givens, [], solution, t), P.look(givens, null, solution, t), P.look(givens, [1, givens.findIndex((d) => d > 0) * 10 + 1, ...pace], solution, t), P.look(givens, pace, null, t)], [null, null, null, null, null, null]);
  check('the way on from a solved board is none', P.wayOn(solution), null);
}

section('the level that suits a player');
{
  const h = (...games) => ({ history: games.map(([level, hints = 1, mistakes = 0], k) => ({ at: k + 1, kind: 'lib', level, n: k + 1, secs: 100, hints, mistakes })), seen: {} });
  check('nothing solved yet: Easy', R.suits({ history: [], seen: {} }), { level: 2, why: 'first' });
  check('...or Beginner for who comes from the first steps', R.suits({ history: [], seen: { first: 5 } }), { level: 1, why: 'first' });
  check('the level somebody plays', R.suits(h([3], [3], [3], [3])), { level: 3, why: 'same' });
  check('the middle one of the last seven, for who plays several', R.suits(h([2], [4], [5], [2], [4], [5], [2], [4], [5])), { level: 4, why: 'same' });
  check('three in a row with no hint and hardly a mistake: one up', R.suits(h([2], [3], [3, 0], [3, 0, 1], [3, 0])), { level: 4, why: 'up' });
  check('...not with a hint in one of them, nor with two mistakes', [R.suits(h([3, 0], [3, 1], [3, 0])).why, R.suits(h([3, 0], [3, 0, 2], [3, 0])).why], ['same', 'same']);
  check('three with four hints or more each: one down', R.suits(h([4, 0], [5, 4], [5, 9], [5, 5])), { level: 4, why: 'down' });
  check('never over Extreme nor under Beginner', [R.suits(h([7, 0], [7, 0], [7, 0])), R.suits(h([1, 9], [1, 9], [1, 9]))], [{ level: 7, why: 'same' }, { level: 1, why: 'same' }]);
  check('puzzles of no known level say nothing', R.suits(h([0], [0])), { level: 2, why: 'first' });
}

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exitCode = failures ? 1 : 0;
