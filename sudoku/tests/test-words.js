#!/usr/bin/env node
/*
  The words of sudoku.html, in Node: the page's own in both languages
  (SU_WORDS, sudoku/js/sudoku-words.js), each of them asked for somewhere
  and each one asked for there; the Help, paragraph for paragraph in both;
  and the names of cells, rows, columns and boxes that the page finds in the
  words of a hint (SU_TEXT.refs), checked against the hint itself in every
  step of puzzles of all seven levels.

      node sudoku/tests/test-words.js
*/
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const file = (f) => path.join(ROOT, 'sudoku', f);
const C = require(file('js/sudoku-core.js'));
const L = require(file('js/sudoku-logic.js'));
const X = require(file('js/sudoku-text.js'));
const { WORDS, HELP } = require(file('js/sudoku-words.js'));

let checks = 0, failures = 0;
function check(label, ok, detail) {
  checks++;
  if (!ok) { failures++; console.log(`FAIL  ${label}${detail !== undefined ? ': ' + detail : ''}`); } else console.log(`ok    ${label}`);
}
const section = (name) => console.log(`\n# ${name}`);
const none = (label, list) => check(label, !list.length, list.slice(0, 8).join(', '));

section('the page\'s words');
const en = Object.keys(WORDS.en), sv = Object.keys(WORDS.sv);
none('every English word has its Swedish', en.filter((k) => !(k in WORDS.sv)));
none('...and no Swedish one is alone', sv.filter((k) => !(k in WORDS.en)));
none('none of them is empty', [...en.filter((k) => !WORDS.en[k]), ...sv.filter((k) => !WORDS.sv[k])]);
const blanks = (s) => new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
// (one of them names the technique in English only: Swedish would have to bend it)
const oneSided = new Set(['practiceWrongElim']);
none('what is filled in is the same in both', en.filter((k) => !oneSided.has(k) && [...blanks(WORDS.en[k])].sort().join() !== [...blanks(WORDS.sv[k])].sort().join()));

const page = fs.readFileSync(path.join(ROOT, 'sudoku.html'), 'utf8');
const script = fs.readFileSync(file('js/sudoku.js'), 'utf8');
const asked = new Set();
for (const m of script.matchAll(/\bt\('(\w+)'(?!\s*\+)/g)) asked.add(m[1]);
for (const m of page.matchAll(/data-t(?:-label)?="(\w+)"/g)) asked.add(m[1]);
none(`every word the page asks for is there (${asked.size} by name)`, [...asked].filter((k) => !(k in WORDS.en)));
// built out of two parts: the levels, the colours, and the forms for one mistake
const built = /^(?:lv[1-7]|lvd[1-7]|c[1-6]|wrong(?:Title|Text|Take)One)$/;
const both = script + page;
none('every word there is, is asked for', en.filter((k) => !built.test(k) && !new RegExp(`['"]${k}['"]`).test(both)));
const spare = [];
for (const m of page.matchAll(/data-t="(\w+)"[^>]*>([^<]*)</g)) {
  const said = m[2].replace(/&amp;/g, '&').trim();
  if (said && said !== WORDS.en[m[1]].replace(/’/g, "'") && said !== WORDS.en[m[1]]) spare.push(`${m[1]}: "${said}"`);
}
none('what stands in the page before the script runs is the English word', spare);

section('the Help');
check('as many sections in both languages', HELP.en.length === HELP.sv.length);
none('...with as many paragraphs', HELP.en.map((s, k) => (s[1].length === HELP.sv[k][1].length ? '' : s[0])).filter(Boolean));
const paras = [...HELP.en, ...HELP.sv].flatMap((s) => s[1]);
none('only <kbd> is markup in it', paras.filter((p) => /<(?!\/?kbd>)/.test(p) || (p.match(/<kbd>/g) || []).length !== (p.match(/<\/kbd>/g) || []).length));

section('the names in the words of a hint');
const names = (text) => X.refs(text).filter((r) => r.cells).map((r) => [r.text, r.cells.join(' ')].join(' = '));
const unit = (u) => C.UNITS[u].join(' ');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
check('a box and the digits after it are told apart', same(names('In box 8, 1 and 5 can only go in r7c4 and r8c5.'),
  [`box 8 = ${unit(18 + 7)}`, 'r7c4 = 57', 'r8c5 = 67']), names('In box 8, 1 and 5 can only go in r7c4 and r8c5.').join('; '));
check('...in Swedish too', same(names('I box 8 kan 1 och 5 bara stå i r7c4 och r8c5.'), [`box 8 = ${unit(18 + 7)}`, 'r7c4 = 57', 'r8c5 = 67']));
check('several rows are one name', same(names('In rows 3, 5 and 7, 4 has two places each.').map((s) => s.split(' = ')[0]), ['rows 3, 5 and 7'])
  && X.refs('In rows 3 and 7, 5 is there.')[1].cells.length === 18);
check('...in Swedish too', X.refs('I raderna 3 och 7 har 5 två platser var.')[1].cells.length === 18);
check('a group of cells is one name, all its cells in it', same(names('the group r1c23/r2c4 holds 5'), ['r1c23/r2c4 = 1 2 12']));
check('words without a name are left whole', same(X.refs('A digit that has only one place left in a box.'), [{ text: 'A digit that has only one place left in a box.', cells: null }]));

// every step of a few puzzles of each level, in both languages
let whole = true, placed = true, removed = true, tinted = true, steps = 0, spoken = true;
const seen = new Set();
const t0 = Date.now();
for (let lv = 1; lv <= 7; lv++) {
  const lines = fs.readFileSync(file(`data/l${lv}-00.txt`), 'utf8').split('\n').filter(Boolean);
  // about a second and a half a level, and ten puzzles of it at the least
  for (let k = 0, done = 0; k < lines.length && (done < 10 || Date.now() - t0 < 1500 * lv); k += 41, done++) {
    const s = L.makeState(C.parse(lines[k].slice(0, 81)));
    for (let q = 0; q < 300 && !L.isSolved(s); q++) {
      const st = L.nextStep(s, {});
      if (!st) break;
      steps++;
      seen.add(st.t);
      for (const lang of ['en', 'sv']) {
        const told = new Set();
        for (let level = 1; level <= 4; level++) {
          const text = X.hint(st, level, lang, s).text;
          if (/undefined|NaN|null|\{/.test(text)) spoken = false;
          const parts = X.refs(text);
          if (parts.map((r) => r.text).join('') !== text) whole = false;
          if (level === 4) for (const r of parts) if (r.cells) for (const i of r.cells) told.add(i);
          // step 2 says where to look: the rows, columns and boxes it tints
          if (level === 2 && st.hl && st.hl.units && st.hl.units.length) {
            const said = new Set(parts.filter((r) => r.cells && r.cells.length > 1).flatMap((r) => r.cells));
            if (said.size && !st.hl.units.some((u) => C.UNITS[u].every((i) => said.has(i)))) tinted = false;
          }
        }
        for (const [i] of st.place) if (!told.has(i)) placed = false;
        if (st.elim.length && st.elim.length <= 4) for (const [i] of st.elim) if (!told.has(i)) removed = false;
      }
      L.apply(s, st);
    }
  }
}
check(`${steps} steps of ${seen.size} techniques: the words cut at their names are the same words`, whole);
check('...none of them with a hole in it', spoken);
check('...the last of them names the cell of every digit placed', placed);
check('...and the cells candidates go from', removed);
check('...and the row, column or box named first is one that is tinted', tinted);

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exitCode = failures ? 1 : 0;
