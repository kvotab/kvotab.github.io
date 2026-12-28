#!/usr/bin/env node
/* ==========================================================================
   A RUN KEPT TO COMPARE WITH, THE RULES (rtm/js/rtm-beside.js), in Node

   What differs between the texts of two runs, said of each kind of line a
   text has: a setting, a species, a reaction, a parameter in some cells, an
   output, lines of numbers; what is no difference; and each example with a
   number of it changed, against what was changed. What a kept run is called.
   The window and the charts are test-ui-kept-runs.py's to prove.

     node rtm/tests/test-beside.js [-v]
   ========================================================================== */
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const load = (dir, file) => require(path.join(root, dir, file));
global.FacsimileModel = load('facsimile/js', 'facsimile-model.js');
global.RtmModel = load('rtm/js', 'rtm-model.js');
const T = load('rtm/js', 'rtm-tune.js');
const B = load('rtm/js', 'rtm-beside.js');
const { RTM_EXAMPLES } = load('rtm/js', 'rtm-examples.js');

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
const of = (text, column) => ({ text, column });
const parting = (was, now) => B.parting(of(was), of(now));
const words = (was, now) => parting(was, now).parts.map((p) => B.say(p));

const TEXT = `## A model   # with a title
<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 1          # m
TEND = 10 d
POROSITY = por

<SPECIES>
Ca+2   1e-3  D=1e-9  left=2e-3
Cl-    2e-3  D=1e-9
Calcite  0.01  mineral

<PARAMETERS>
por  0-9    0.4
por  10-19  0.2
k    all    0.5

<REACTIONS>
Ca+2 + 2 Cl- => Calcite, k = k, kb = 1e-3
Calcite => Ca+2, r = k*(1 - [Ca+2]), order = 1

<OUTPUT>
Ca_mg = 40078*[Ca+2], unit = mg/L

<DATA>
time  Ca+2  cell = 3
1     1e-3
2     2e-3
3     3e-3
`;
const change = (...pairs) => pairs.reduce((t, [a, b]) => { if (!t.includes(a)) throw new Error(`no ${a}`); return t.replace(a, b); }, TEXT);

/* --------------------------------------------------------------- no difference */
check('the same text has nothing that differs', [words(TEXT, TEXT), B.inShort(parting(TEXT, TEXT))], [[], 'the same text']);
check('nor has one with other comments, blanks and lines between, or a number written another way',
  words(TEXT, change(['# with a title', ''], ['TEND = 10 d', '\nTEND   =   10 d   # ten days'], ['D=1e-9  left=2e-3', 'D = 1.0e-9   left = 0.002'], ['k    all    0.5', 'k all 5e-1'])), []);
check('nor one whose lines come in another order', words(TEXT, change(['Ca+2   1e-3  D=1e-9  left=2e-3\nCl-    2e-3  D=1e-9\n', 'Cl-    2e-3  D=1e-9\nCa+2   1e-3  D=1e-9  left=2e-3\n'])), []);

/* --------------------------------------------------------------- a line of each kind */
const one = (label, pairs, want) => check(label, words(TEXT, change(...pairs)), want);
one('a setting', [['TEND = 10 d', 'TEND = 20 d']], ['TEND = 10 d, here 20 d']);
one('  one that only the one has, and one that only the other has', [['LENGTH = 1          # m\n', 'PECLET = 50\n']], ['no PECLET, here 50', 'LENGTH = 1, here not given']);
one('what there is of a species at the start', [['Ca+2   1e-3', 'Ca+2   5e-3']], ['Ca+2: 1e-3 at the start, here 5e-3']);
one('  what flows in, what is given to one alone, and a word', [['left=2e-3', 'left=4e-3'], ['Cl-    2e-3  D=1e-9', 'Cl-    2e-3  D=1e-9  R=3'], ['0.01  mineral', '0.01']],
  ['Ca+2: left = 2e-3, here 4e-3', 'Cl-: no R, here 3', 'Calcite: mineral, here not']);
one('a species more, and one less', [['Calcite  0.01  mineral', 'Gypsum  0.02  mineral']], ['without “Gypsum 0.02 mineral”', '“Calcite 0.01 mineral”, which is not here']);
one('a rate constant, of its own reaction', [['kb = 1e-3', 'kb = 1e-2']], ['Ca+2 + 2 Cl- => Calcite: kb = 1e-3, here 1e-2']);
one('  a rate written with brackets and commas is one value', [['r = k*(1 - [Ca+2])', 'r = k*max(0, 1 - [Ca+2])']], ['Calcite => Ca+2: r = k*(1 - [Ca+2]), here k*max(0, 1 - [Ca+2])']);
one('a parameter, by the cells it is given for', [['por  10-19  0.2', 'por  10-19  0.3'], ['k    all    0.5', 'k = 2']], ['por 10-19 = 0.2, here 0.3', 'k = 0.5, here 2']);
one('an output and its unit', [['40078*[Ca+2], unit = mg/L', '40.078*[Ca+2], unit = g/L']], ['Ca_mg = 40078*[Ca+2], here 40.078*[Ca+2]', 'Ca_mg: unit = mg/L, here g/L']);
one('lines of numbers are counted: one changed, one more', [['2     2e-3', '2     2.5e-3\n2.5   2.6e-3']], ['2 other lines in <DATA>']);
check('a parameter on two lines of the same cells is each of its own', words('<PARAMETERS>\nk all 1\nk all 2\n', '<PARAMETERS>\nk all 1\nk all 3\n'), ['k = 2, here 3']);

/* --------------------------------------------------------------- in short */
const many = change(['TEND = 10 d', 'TEND = 20 d'], ['kb = 1e-3', 'kb = 1e-2'], ['Ca+2   1e-3', 'Ca+2   5e-3'], ['por  0-9    0.4', 'por  0-9    0.3']);
check('in short: the first two, and how many more', B.inShort(parting(TEXT, many)), 'TEND = 10 d, here 20 d; Ca+2: 1e-3 at the start, here 5e-3; and 2 more');
check('  a long line is cut, and says that it is', B.inShort(parting(TEXT, change(['r = k*(1 - [Ca+2])', `r = ${'k*'.repeat(30)}1`]))).includes('…'), true);
const other = RTM_EXAMPLES.find((e) => e.id === 'tracer').text;
check('two models with little in common are two models, and are not told apart line by line', [parting(TEXT, other).another, B.inShort(parting(TEXT, other))], [true, 'another model']);
check('  a model with one line more is the same one', parting('<SPECIES>\nA 1\n', '<SPECIES>\nA 1\nB 0\n').another, false);
check('a text against none', [B.inShort(parting('', TEXT)), B.inShort(parting('', ''))], ['another model', 'the same text']);

/* --------------------------------------------------------------- what the settings column gave */
{
  const column = (tend, rtol = '1e-6', method = 'NDF') => [['Simulated time', tend[0], tend[1]], ['Method', method, method !== 'NDF'], ['Relative tolerance', rtol, rtol !== '1e-6']];
  const [text, given] = [['10 d', false], ['30 d', true]];
  const both = (a, b, textB = TEXT) => B.parting(of(TEXT, column(...a)), of(textB, column(...b))).parts.map((p) => B.say(p));
  check('the same text with a time given in the settings column: that is what differs', [both([text], [given]), both([given], [text])],
    [['Simulated time: 10 d, here 30 d'], ['Simulated time: 30 d, here 10 d']]);
  const later = change(['TEND = 10 d', 'TEND = 20 d']);
  check('  where the text says another time as well, the one that counted is told of, once', both([text], [given], later), ['Simulated time: 10 d, here 30 d']);
  check('  given alike to both, the text\'s is no difference', both([given], [given], later), []);
  check('  given to neither, the text\'s own is told of, by the text', both([['10 d', false]], [['20 d', false]], later), ['TEND = 10 d, here 20 d']);
  check('a tolerance and a method', both([text], [text, '1e-9', 'Rodas5P']), ['Method: NDF, here Rodas5P', 'Relative tolerance: 1e-6, here 1e-9']);
  check('a setting that only one of them was given: the other had the page\'s own',
    B.parting(of(TEXT, [['Maximum order', '3', true]]), of(TEXT, [])).parts.map((p) => B.say(p)), ['Maximum order: 3, here the page’s own']);
}

/* --------------------------------------------------------------- several of them, side by side */
{
  const table = (now, ...kept) => B.compare(of(now), kept.map((t) => of(t))).rows;
  check('one kept run: a row for each thing that differs, what it is on show first', table(TEXT, change(['TEND = 10 d', 'TEND = 20 d'], ['kb = 1e-3', 'kb = 1e-2'], ['Ca+2   1e-3', 'Ca+2   5e-3'])),
    [['TEND', '10 d', '20 d'], ['Ca+2 at the start', '1e-3', '5e-3'], ['Ca+2 + 2 Cl- => Calcite: kb', '1e-3', '1e-2']]);
  check('  the same text: no row', table(TEXT, TEXT), []);
  const [a, b] = [change(['TEND = 10 d', 'TEND = 20 d']), change(['k    all    0.5', 'k = 2'])];
  check('two of them: a thing that differs in one has its value in the other too', table(TEXT, a, b), [['TEND', '10 d', '20 d', '10 d'], ['k', '0.5', '0.5', '2']]);
  check('a line that one has not, and that another has with another value: a row for the value, and where it is not',
    table(TEXT, change(['Calcite => Ca+2, r = k*(1 - [Ca+2]), order = 1\n', '']), change(['order = 1', 'order = 2'])),
    [['Calcite => Ca+2: order', '1', 'not there', '2']]);
  check('  a line that only one of them has, whole', table(TEXT, change(['Cl-    2e-3  D=1e-9\n', '']), change(['Calcite  0.01  mineral\n', 'Calcite  0.01  mineral\nGypsum  0.02  mineral\n'])),
    [['Cl-', 'Cl- 2e-3 D=1e-9', 'not there', 'Cl- 2e-3 D=1e-9'], ['Gypsum', 'not there', 'not there', 'Gypsum 0.02 mineral']]);
  check('  a setting that one has not is not given in it; a word is there or not', table(TEXT, change(['LENGTH = 1          # m\n', ''], ['0.01  mineral', '0.01'])),
    [['LENGTH', '1', 'not given'], ['Calcite: mineral', 'yes', 'no']]);
  check('lines of numbers, by how many there are and how many of them are other', table(TEXT, change(['2     2e-3', '2     2.5e-3\n2.5   2.6e-3']), TEXT),
    [['<DATA>', '4 lines', '5 lines, 2 of them other', '4 lines']]);
  const far = B.compare(of(TEXT), [of(other), of(a)]);
  check('another model has no value in any row, and is said to be one', [far.rows, far.others], [[['TEND', '10 d', null, '20 d']], [0]]);
  const column = (tend, given) => [['Simulated time', tend, given], ['Method', 'NDF', false]];
  check('what the settings column gave is a row of its own, in the place of the text\'s', B.compare(of(TEXT, column('10 d', false)), [of(a, column('30 d', true)), of(TEXT, column('10 d', false))]).rows,
    [['Simulated time', '10 d', '30 d', '10 d']]);
}

/* --------------------------------------------------------------- every example, a number of it moved */
const M = global.RtmModel;
const wrong = [];
let moved = 0;
for (const { id, text } of RTM_EXAMPLES) {
  if (words(text, text).length) wrong.push([id, 'differs from itself']);
  for (const vary of T.numbersIn(text, M).slice(0, 40)) {
    const places = T.placesOf(text, vary, M.withValue);
    if (!places) continue;
    const to = places.value === 0 ? 0.0123 : places.value * 1.37;
    const { parts } = parting(T.putIn(places, to), text);
    moved += 1;
    // (A parameter of several lines is one number on each.) The number that was put in is what the one has, and the text's own what the other has.
    if (parts.length !== places.was.length || !parts.every((p) => parseFloat(p.was) === to && parseFloat(p.now) === places.value)) wrong.push([id, vary, parts]);
  }
}
check(`every example against itself, and against itself with a number of it moved, ${moved} of them: that number's line is what differs, and nothing else`, [wrong, moved > 300], [[], true]);

/* --------------------------------------------------------------- names */
{
  const now = new Date(2026, 11, 27, 23, 10).getTime();
  const at = (...when) => new Date(...when).getTime();
  check('until it is given a name it is called by when it was kept: today by the clock, on another day by the day too',
    [B.keptAt(at(2026, 11, 27, 9, 5), [], now), B.keptAt(at(2026, 11, 26, 14, 32), [], now)], ['kept at 09:05', 'kept 26 Dec at 14:32']);
  check('  two of one minute are told apart by the seconds', B.keptAt(at(2026, 11, 27, 9, 5, 7), ['kept at 09:05'], now), 'kept at 09:05:07');
check('  and two of one second by a number', B.keptAt(at(2026, 11, 27, 9, 5, 7), ['kept at 09:05', 'kept at 09:05:07'], now), 'kept at 09:05:07 2');
}
check('a name as it is typed, without the blanks round it', B.named('  more   clay '), 'more clay');
check('  none is none, and one that is too long is cut', [B.named('   '), B.named('x'.repeat(60)).length], ['', B.NAME_MOST]);
check('  one that another run has gets a number', [B.named('clay', ['clay']), B.named('clay', ['clay', 'clay 2'])], ['clay 2', 'clay 3']);
check('what a run is called in a sentence', [{ label: 'kept at 14:32' }, { label: 'kept at 14:32', name: 'more clay' }, { before: true, label: 'as it was' }].map(B.called),
  ['the run kept at 14:32', 'the run “more clay”', 'the run as it was']);

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(`FAILED: ${failures.join('; ')}`); process.exitCode = 1; }
