#!/usr/bin/env node
/* ==========================================================================
   A NUMBER OF THE MODEL MOVED, THE RULES (rtm/js/rtm-tune.js), in Node

   Where a number stands in a text, on the built-in model and every example:
   put back as it was written the text is the same to the letter, and with
   another number there the model compiles to that number and to nothing else
   changed. The slider: its ends, its steps, the way there and back. The
   wiring -- the slider in the page, the runs that follow it -- is
   test-ui-aids.py's to prove (its part `tune`).

     node rtm/tests/test-tune.js
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const T = require(path.join(root, 'rtm/js/rtm-tune.js'));
const M = require(path.join(root, 'rtm/js/rtm-model.js'));

let checks = 0;
const failed = [];
function check(label, got, want = true) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? '  ok ' : '  FAIL'} ${label}${ok ? '' : `\n         got  ${JSON.stringify(got)}\n         want ${JSON.stringify(want)}`}`);
  if (!ok) failed.push(label);
}

const from = (file, name) => { const c = {}; vm.createContext(c); vm.runInContext(`${fs.readFileSync(path.join(root, file), 'utf8')};this.X=${name}`, c); return c.X; };
const EXAMPLES = from('rtm/js/rtm-examples.js', 'RTM_EXAMPLES');
const BUILTIN = from('rtm/js/rtm-default.js', 'RTM_DEFAULT_MODEL');

const text = `## A text
<SETTINGS>
MODE = transport      # a column
CELLS = 20
TEND = 10 d           # ten days
LENGTH = 2*0.5
TEMPERATURE = 25
<PARAMETERS>
kd  *  1.0e-3
kd  0-4  2e-3  fracture   # finer at the left
<SPECIES>
A  1.0  left=5e-1     # the first
B
<REACTIONS>
A => B, k = 0.50      # one way
<EQUILIBRIUM>
A <=> B, logK = -6.35
`;
const at = (kind, name, t = text) => T.placesOf(t, { kind, name }, M.withValue);
const show = (p) => p && [p.value, p.was];

console.log('where a number stands');
check('a setting', show(at('setting', 'CELLS')), [20, ['20']]);
check('a time with its unit: the number, the unit left where it is', [show(at('setting', 'TEND')), T.putIn(at('setting', 'TEND'), '3').includes('\nTEND = 3 d           # ten days\n')], [[10, ['10']], true]);
check('a setting that is an expression, and one the text does not give, have none', [at('setting', 'LENGTH'), at('setting', 'POROSITY')], [null, null]);
check('a parameter of two lines: two places, each as written', show(at('parameter', 'kd')), [0.001, ['1.0e-3', '2e-3']]);
check('  one number for them both, or one for each', [T.putIn(at('parameter', 'kd'), '7').match(/kd .*/g), T.putIn(at('parameter', 'kd'), ['1.0e-3', '2e-3']) === text],
  [['kd  *  7', 'kd  0-4  7  fracture   # finer at the left'], true]);
check('a species at the start, and flowing in', [show(at('initial', 'A')), show(at('left', 'A'))], [[1, ['1.0']], [0.5, ['5e-1']]]);
check('  one the text gives no number for has none', [at('initial', 'B'), at('left', 'B')], [null, null]);
check('a reaction\'s constant and a relation\'s log K', [show(at('rate', 'A => B | k')), show(at('logK', 'A <=> B'))], [[0.5, ['0.50']], [-6.35, ['-6.35']]]);
check('what is not in the text at all', [at('rate', 'B => A | k'), at('parameter', 'none'), at('initial', 'C')], [null, null, null]);
check('a text whose last line it is on, with no line after it', T.putIn(at('initial', 'A', '<SPECIES>\nA 2'), '3'), '<SPECIES>\nA 3');

console.log('\nin the built-in model and the examples');
const all = [{ id: 'the built-in model', text: BUILTIN }, ...EXAMPLES];
let places = 0;
const wrong = [];
const listed = [];
const moved = [];
for (const e of all) {
  const m = M.compile(e.text);
  // Every setting that is a number and no switch, every parameter, every species twice over (named H+@0, H+@1 ... cell by cell).
  const names = [...Object.keys(M.SETTINGS).filter((k) => ['number', 'int', 'time', 'temperature'].includes(M.SETTINGS[k].kind)).map((name) => ({ kind: 'setting', name })),
    ...(m.parameters || []).map((p) => ({ kind: 'parameter', name: p.name || p })),
    ...[...new Set(m.species.map((sp) => sp.replace(/@\d+$/, '')))].flatMap((name) => [{ kind: 'initial', name }, { kind: 'left', name }]),
    ...M.tunables(e.text).map(({ kind, name }) => ({ kind, name }))];
  let one = null;
  // Those the list names, and those that have a place: the same, with the same values.
  const has = new Map();
  for (const v of names) { const p = T.placesOf(e.text, v, M.withValue); if (p) has.set(`${v.kind}:${v.name}`, p.value); }
  const names2 = new Map(T.numbersIn(e.text, M).map((x) => [`${x.kind}:${x.name}`, x.value]));
  for (const [key, value] of has) if (names2.get(key) !== value) listed.push(`${e.id}: ${key} is ${value}, and ${names2.get(key)} in the list`);
  for (const key of names2.keys()) if (!has.has(key)) listed.push(`${e.id}: ${key} is in the list, and has no place`);
  for (const v of names) {
    const p = T.placesOf(e.text, v, M.withValue);
    // The page's own reader of a number finds the same one, or none where this finds none but for a unit.
    const read = M.valueIn(e.text, v);
    if (!p) { if (read !== null && !(v.kind === 'initial' && read === 0)) wrong.push(`${e.id}: ${v.kind} ${v.name} is ${read}, and no place`); continue; }
    places += 1;
    if (T.putIn(p, p.was) !== e.text) wrong.push(`${e.id}: ${v.kind} ${v.name} put back is another text`);
    if (read !== null && read !== p.value) wrong.push(`${e.id}: ${v.kind} ${v.name} is ${p.value}, and ${read} to the page`);
    if (T.putIn(p, '0.0625') !== T.putIn(T.placesOf(T.putIn(p, '7'), v, M.withValue), '0.0625')) wrong.push(`${e.id}: ${v.kind} ${v.name} twice over is another text`);
    if (!one && (v.kind === 'rate' || v.kind === 'logK' || v.kind === 'initial') && p.value > 0) one = v;
  }
  if (!one) continue;
  // One of them moved, and the model read again: that number, and the text otherwise as it was.
  const p = T.placesOf(e.text, one, M.withValue);
  const now = T.putIn(p, String(p.value * 1.5));
  const edit = T.editOf(e.text, now);
  const again = e.text.slice(0, edit.from) + edit.insert + e.text.slice(edit.to);
  if (again !== now || M.valueIn(now, one) !== p.value * 1.5 || now.split('\n').filter((l, i) => l !== e.text.split('\n')[i]).length !== p.was.length) moved.push(`${e.id}: ${one.name}`);
  try { M.compile(now); } catch (err) { moved.push(`${e.id}: ${one.name}: ${err.message}`); }
}
// IN is 0 on one line and read from a table on the next: one number for both would lose the table.
check(`each number a text gives (${places} of them) is found, and put back as it was written the text is the same; a parameter that is a number here and a table there is none`,
  wrong, ['releasehistory: parameter IN is 0, and no place']);
check('  and the list of them, read off the text in one go, has those and no others, with the same values', listed, []);
check('  a parameter worked out on one of its lines is not among them, whichever line that is; one with a number on each is, once',
  ['p 0-1 2*x\np 2-3 5', 'p 0-1 5\np 2-3 2*x', 'p 0-1 5\np 2-3 6'].map((lines) => T.numbersIn(`<SPECIES>\nA B\n<PARAMETERS>\n${lines}\n`, M)
    .map((x) => `${x.kind} ${x.name} ${x.value}`)), [[], [], ['parameter p 5']]);
check('  one of each moved: only its own line is another, and the model compiles', moved, []);
check('there are many of them', places > 1200);
// The caret in each of them, at its last figure: that number, and no other. It is asked as the caret moves, so how long that takes is said.
const elsewhere = [];
let asked = 0;
let spent = 0;
for (const e of all) {
  for (const x of T.numbersIn(e.text, M)) {
    const p = T.placesOf(e.text, x, M.withValue);
    const spot = p.parts[0].length + p.was[0].length;
    const t0 = process.hrtime.bigint();
    const got = T.numberAt(e.text, spot, M);
    spent += Number(process.hrtime.bigint() - t0) / 1e6;
    asked += 1;
    if (!got || got.kind !== x.kind || got.name !== x.name || got.value !== x.value || e.text.slice(got.start, got.end) !== p.was[0]) elsewhere.push(`${e.id}: at ${x.kind} ${x.name} is ${got && `${got.kind} ${got.name}`}`);
  }
}
check(`the caret in each is on it (${asked} asked, ${(spent / asked).toFixed(1)} ms each)`, elsewhere.slice(0, 6), []);
check('  and in none on a name, a unit or a comment, or on a number of an expression', [text.indexOf('MODE') + 2, text.indexOf('# ten') + 3, text.indexOf('LENGTH') + 3].map((i) => T.numberAt(text, i, M)), [null, null, null]);

console.log('\nthe edit between two texts');
check('as little as will do', T.editOf('k = 0.50 # x', 'k = 0.562 # x'), { from: 7, to: 8, insert: '62' });
check('nothing where they are the same', T.editOf('abc', 'abc'), { from: 3, to: 3, insert: '' });
check('a repeated letter is not counted twice', T.editOf('aa', 'aaa'), { from: 2, to: 2, insert: 'a' });

console.log('\nthe slider');
const rate = { kind: 'rate', name: 'A => B | k' };
const r = T.rangeOf(0.5, rate);
check('a number above zero: a tenth to ten times, the number itself in the middle', [T.valueAt(r, 0), T.valueAt(r, 100), T.valueAt(r, 200), T.tickOf(r, 0.5)], [0.05, 0.5, 5, 100]);
const steps = Array.from({ length: 201 }, (_, i) => T.valueAt(r, i));
check('  by equal factors, each step above the last, to three figures',
  [steps.every((v, i) => !i || (v > steps[i - 1] && Math.abs(v / steps[i - 1] / 100 ** (1 / 200) - 1) < 0.011)), steps.every((v) => Number(v.toPrecision(3)) === v)], [true, true]);
check('  and each value is where it came from', steps.every((v, i) => T.tickOf(r, v) === i));
check('a number written to more figures is still itself in the middle', T.valueAt(T.rangeOf(3.1688087814029e-8, rate), 100), 3.1688087814029e-8);
check('one beyond the slider is at its end', [T.tickOf(r, 1e9), T.tickOf(r, 1e-9), T.tickOf(r, 0), T.tickOf(r, -1)], [200, 0, 0, 0]);
const k = T.rangeOf(-6.35, { kind: 'logK', name: 'x' });
check('a log K: three to each side, by equal steps of two decimals', [T.valueAt(k, 0), T.valueAt(k, 100), T.valueAt(k, 200), T.valueAt(k, 101)], [-9.35, -6.35, -3.35, -6.32]);
const c = T.rangeOf(20, { kind: 'setting', name: 'CELLS' });
check('cells: whole, a quarter to four times', [T.valueAt(c, 0), T.valueAt(c, 100), T.valueAt(c, 200), Array.from({ length: 201 }, (_, i) => T.valueAt(c, i)).every(Number.isInteger)], [5, 20, 80, true]);
check('  never none', T.valueAt(T.rangeOf(1, { kind: 'setting', name: 'CELLS' }), 0), 1);
check('a porosity no further than 1', [T.rangeOf(0.3, { kind: 'setting', name: 'POROSITY' }).hi, T.valueAt(T.rangeOf(0.3, { kind: 'setting', name: 'POROSITY' }), 200), T.valueAt(T.rangeOf(1, { kind: 'setting', name: 'POROSITY' }), 200)], [1, 1, 1]);
const warm = T.rangeOf(25, { kind: 'setting', name: 'TEMPERATURE' });
check('a temperature: 0 to 100 C', [T.valueAt(warm, 0), T.valueAt(warm, 50), T.valueAt(warm, 200)], [0, 25, 100]);
const none = T.rangeOf(0, { kind: 'initial', name: 'B' }, 0.002);
check('nothing: from 0 to the largest of its like', [T.valueAt(none, 0), T.valueAt(none, 200), T.tickOf(none, 0)], [0, 0.002, 0]);
check('  or to 1 where they are all nothing', T.valueAt(T.rangeOf(0, { kind: 'initial', name: 'B' }, 0), 200), 1);
const below = T.rangeOf(-0.1, { kind: 'parameter', name: 'q' });
check('a number below zero: twice itself to 0', [T.valueAt(below, 0), T.valueAt(below, 100), T.valueAt(below, 200)], [-0.2, -0.1, 0]);

console.log('\na number typed');
check('as the text will have it: a comma for the point, a minus sign of print\'s, blanks round it', ['0,5', ' 1e-6 ', '\u22126.35', '-1,5e-3', '.5', '10.'].map(T.readNumber), ['0.5', '1e-6', '-6.35', '-1.5e-3', '.5', '10.']);
check('what is no number is nothing', ['', 'five', '1.2.3', '1,000,000', '5 d', '1e999'].map(T.readNumber), ['', '', '', '', '', '']);

console.log(`\n${checks - failed.length} of ${checks} checks passed`);
if (failed.length) { console.log(`FAILED: ${failed.join('; ')}`); process.exitCode = 1; }
