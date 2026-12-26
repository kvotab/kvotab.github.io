#!/usr/bin/env node
/*
  The looks of sudoku.html, in Node: the colours of the board and what is
  round it, in three looks (plain, paper, high contrast), each light and dark,
  as sudoku/css/sudoku.css gives them.

  A look names the same colours in light and in dark (one that is named in
  light only would stay light in the dark), and what it does not name is as on
  the plain board; and what is written in one colour on another can be read, by
  the contrast of the two (WCAG 2.1, 1.4.3 and 1.4.11): digits and notes on
  every ground that a cell can have, the digits of the coloured notes, the
  lines between the boxes, the dots of the levels.

      node sudoku/tests/test-looks.js
*/
'use strict';
const fs = require('fs');
const path = require('path');
const CSS = fs.readFileSync(path.resolve(__dirname, '../css/sudoku.css'), 'utf8');

let checks = 0, failures = 0;
function check(label, ok, detail) {
  checks++;
  if (!ok) { failures++; console.log(`FAIL  ${label}${detail ? ': ' + detail : ''}`); } else console.log(`ok    ${label}`);
}
const section = (name) => console.log(`\n# ${name}`);
const none = (label, list) => check(label, !list.length, list.slice(0, 12).join('; '));

// The sets of colours: a rule whose selector ends in the picture of a look.
const sets = {};
for (const m of CSS.matchAll(/([^{}]*\.su-mini\[data-board="(\w+)"\])\s*\{([^}]*)\}/g)) {
  const vars = Object.fromEntries([...m[3].matchAll(/(--su-[\w-]+):\s*([^;]+);/g)].map((v) => [v[1], v[2].trim()]));
  if ('--su-cell' in vars) sets[`${m[2]} ${/data-theme="dark"/.test(m[1]) ? 'dark' : 'light'}`] = vars;
}
const LOOKS = ['plain', 'paper', 'contrast'];

section('the sets');
check('three looks, each light and dark', Object.keys(sets).sort().join() === LOOKS.flatMap((l) => [`${l} dark`, `${l} light`]).sort().join(), Object.keys(sets).join());
for (const look of LOOKS) {
  const [a, b] = [`${look} light`, `${look} dark`].map((k) => Object.keys(sets[k] || {}));
  none(`${look}: the same colours named in light and in dark`, [...a.filter((v) => !b.includes(v)), ...b.filter((v) => !a.includes(v))]);
  none(`${look}: no colour that the plain board does not know, but for weights`, a.filter((v) => !(v in sets['plain light']) && !/-weight$/.test(v)));
}
for (const [name, set] of Object.entries(sets)) sets[name] = Object.assign({}, sets['plain ' + name.split(' ')[1]], set);
none('every colour of every look is one, as six hexadecimal digits', Object.entries(sets).flatMap(([name, set]) => Object.entries(set).filter(([k, v]) => !/weight|shadow|shade$/.test(k) && !/^#[0-9a-f]{6}$/i.test(v)).map(([k, v]) => `${name} ${k} ${v}`)));

// A colour as three numbers, and the contrast of two (WCAG 2.1).
const rgb = (c) => { const m = /^#([0-9a-f]{6})$/i.exec(c); return m ? [0, 2, 4].map((k) => parseInt(m[1].slice(k, k + 2), 16)) : null; };
const light = (c) => { const [r, g, b] = c.map((x) => { const s = x / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
check('the contrast of black on white is 21, and of a grey the one of the standard\'s own example', Math.abs(contrast(rgb('#000000'), rgb('#ffffff')) - 21) < 1e-9 && Math.abs(contrast(rgb('#767676'), rgb('#ffffff')) - 4.54) < 0.01);

const GROUNDS = ['cell', 'peer', 'same', 'sel', 'unit', 'unit2', 'block', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6'];
const DARK = '#161b22';
for (const [name, set] of Object.entries(sets)) {
  section(name);
  const of = (v) => (v[0] === '#' ? v : set['--su-' + v]);
  const strong = name.startsWith('contrast');
  // the pairs that fall under the measure
  const weak = (pairs, least) => pairs.map(([a, b]) => [a, b, contrast(rgb(of(a)), rgb(of(b)))]).filter(([, , c]) => !(c >= least)).map(([a, b, c]) => `${a} on ${b} ${c.toFixed(2)}`);
  none(`digits on every ground of a cell (${strong ? 7 : 4.5} to 1)`, weak(GROUNDS.flatMap((g) => [['given', g], ['user', g]]), strong ? 7 : 4.5));
  none('notes on every ground of a cell (4.5 to 1)', weak(GROUNDS.map((g) => ['note', g]), 4.5));
  none('a digit that clashes, on its own ground and on the others (4.5 and 3 to 1)', [...weak([['bad', 'bad-bg'], ['bad', 'cell']], 4.5), ...weak([['bad', 'sel']], 3)]);
  none('the coloured notes and a hint\'s, in the ink they are written with (3 to 1)', weak([...['mk1', 'mk3', 'mk4', 'mk5', 'mk6', 'key', 'on', 'off', 'on2', 'fin'].map((v) => ['ink', v]), [DARK, 'mk2'], [DARK, 'focus'], ['given', 'soft']], 3));
  none('what a hint takes away, and its links (3 to 1)', weak([['elim', 'cell'], ['elim', 'unit'], ['link', 'cell'], ['ring', 'cell'], ['key', 'cell']], 3));
  none('the lines round the boxes, and the ring of what is picked (3 and 1.5 to 1)', [...weak([['thick', 'cell']], 3), ...weak([['sel-ring', 'cell']], strong ? 3 : 1.5)]);
  none(`the lines between the cells (${strong ? 3 : 1.25} to 1)`, weak([['thin', 'cell']], strong ? 3 : 1.25));
  none('the levels\' dots on the page and on a card (3 to 1)', weak([1, 2, 3, 4, 5, 6, 7].flatMap((l) => [[`l${l}`, 'page'], [`l${l}`, 'card']]), 3));
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exitCode = 1;
