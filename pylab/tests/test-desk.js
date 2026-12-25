#!/usr/bin/env node
/* The page's helpers that need no browser, in Node (no packages):

   - pylab-lang.js: the name at a place (wordAt), the names a text's code
     holds (names), the names it gives a value (assigned), the bracket or
     block word at the caret with its partner (matchAt), where a statement
     ends (statementEnd), the call the caret is in (callAt), a text's
     functions (functions), and where its lines went when it was changed
     (moved);
   - pylab-util.js: the ZIP writer (zip), read back here by a reader
     written out below, with Node's zlib for the checksums and to inflate;
     and the storage helpers (store.set's answer, remove, keys);
   - pylab-words.js: a figure in words, from descriptions made by hand
     (those of the engine: test-ui-reader.py).

       node pylab/tests/test-desk.js

   Exit status 0 when every check passes. */
'use strict';
const path = require('path');
const zlib = require('zlib');

const kept = new Map();
let full = false;
global.window = global;
global.document = {};
global.localStorage = {
  getItem: (k) => (kept.has(k) ? kept.get(k) : null),
  setItem(k, v) { if (full) throw new Error('QuotaExceededError'); kept.set(k, String(v)); },
  removeItem(k) { kept.delete(k); },
  key: (i) => [...kept.keys()][i] ?? null,
  get length() { return kept.size; },
};
Object.defineProperty(global, 'navigator', { value: { platform: 'Mac' }, configurable: true });
const js = path.join(__dirname, '..', 'js');
require(path.join(js, 'pylab-util.js'));
require(path.join(js, 'pylab-lang.js'));
require(path.join(js, 'pylab-figure.js'));
require(path.join(js, 'pylab-words.js'));
const L = global.PL.lang;
const U = global.PL.util;

let n = 0;
const failed = [];
function eq(label, got, want) {
  n += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed.push(label);
}

/* ---- a figure in words ------------------------------------------------------------------------- */
function figuresInWords() {
  const { figureWords } = global.PL;
  const num = (rows) => (Array.isArray(rows[0]) ? { data: Float64Array.from(rows.flat()), shape: [rows.length, rows[0].length] } : { data: Float64Array.from(rows), shape: [1, rows.length] });
  const line = (x, y, more) => ({ id: 1, type: 'line', visible: true, displayName: '', lineStyle: '-', marker: 'none', x: num(x), y: num(y), z: null, ...more });
  const axes = (children, more) => ({ id: 100, visible: true, xlim: [0, 10], ylim: [0, 5], zlim: [0, 1], xscale: 'linear', yscale: 'linear', view: [0, 90], children, ...more });
  const fig = (ax, more) => ({ axes: [].concat(ax), legends: [], colorbars: [], annotations: [], progress: null, ...more });
  const text = (string, interpreter = 'tex') => ({ string, interpreter, visible: true });
  const told = (children, more, whole) => figureWords(fig(axes(children, more), whole)).parts.slice(1);          // (without the first, what is drawn)
  const last = (children, more, whole) => told(children, more, whole).slice(-1)[0];

  const f = fig(axes([line([0, 1, 2], [0, 4, 1], { displayName: 'height' })], { title: text('A jump, x^{2} and \\alpha'), xlabel: text('time (s)') }));
  eq('words: one line for a figure: its title, what is drawn, its axes', figureWords(f).short, 'A jump, x^2 and α: 1 line, height; time (s) from 0 to 10, y from 0 to 5');
  eq('words: ... and the whole of it', figureWords(f).parts, ['A jump, x^2 and α: 1 line, height.', 'Axes: time (s) from 0 to 10; y from 0 to 5.', 'height: 3 points, from 0 at 0 to 1 at 2; lowest 0 at 0, highest 4 at 1.']);
  eq('words: a line that only rises has its ends told', last([line([1, 2, 3], [1, 1, 5])]), 'Line: 3 points, rising from 1 at 1 to 5 at 3.');
  eq('words: ... falls', last([line([1, 2, 3], [5, 4, -0])]), 'Line: 3 points, falling from 5 at 1 to 0 at 3.');
  eq('words: ... or is level', last([line([1, 3], [2, 2])]), 'Line: 2 points, level at 2 from 1 to 3.');
  eq('words: an upright one', last([line([3, 3], [0, 1])]), 'Line: 2 points, all at x 3, y 0 to 1.');
  eq('words: one point; none', [last([line([3], [4])]), last([line([], [])])], ['Line: one point, 4 at 3.', 'Line: no points.']);
  eq('words: the dust of rounding is nothing', last([line([0, Math.PI / 2, Math.PI], [0, 1, Math.sin(Math.PI)])]), 'Line: 3 points, from 0 at 0 to 0 at 3.142; lowest 0 at 0, highest 1 at 1.571.');
  eq('words: ... but small numbers are what they are on a logarithmic axis', last([line([1, 2], [1e-20, 1])], { yscale: 'log' }), 'Line: 2 points, rising from 1e-20 at 1 to 1 at 2.');
  eq('words: ... which is said', told([line([1, 2], [1, 10])], { yscale: 'log' })[0], 'Axes: x from 0 to 10; y from 0 to 5, logarithmic.');
  eq('words: values that are missing', last([line([1, 2, 3, 4], [NaN, 1, 2, 3])]), 'Line: 4 points, 1 of them without a value, rising from 1 at 2 to 3 at 4.');
  eq('words: an infinite one is not the highest', last([line([1, 2, 3, 4], [1, Infinity, 3, 2])]), 'Line: 4 points, 1 of them without a value, from 1 at 1 to 2 at 4; lowest 1 at 1, highest 3 at 3.');
  eq('words: a line of markers alone is points', last([line([1, 2], [3, 4], { lineStyle: 'none', marker: 'o' })]), 'Set of points: 2 points, x 1 to 2, y 3 to 4.');
  eq('words: several of a kind by their names, else by number', told([line([1, 2], [1, 1], { displayName: 'a' }), line([1, 2], [2, 2]), line([1, 2], [3, 3], { displayName: '2020' })]).slice(1),
    ['a: 2 points, level at 1 from 1 to 2.', 'Line 2: 2 points, level at 2 from 1 to 2.', 'Line 2020: 2 points, level at 3 from 1 to 2.']);
  eq('words: ... by the legend\'s first', last([line([1, 2], [1, 1], { id: 7, displayName: 'data1' })], {}, { legends: [{ entries: [{ id: 7, name: 'Uranium' }] }] }), 'Uranium: 2 points, level at 1 from 1 to 2.');
  const many = Array.from({ length: 15 }, (_, i) => line([1, 2], [i, i], { id: i }));
  eq('words: of very many the first twelve, and how many more', [told(many).length, last(many)], [14, 'And 3 lines more.']);
  eq('words: the third axis where it can be seen', [told([line([1, 2], [1, 2])], { view: [-37.5, 30] })[0], told([line([1, 2], [1, 2])], { view: [90, 90] })[0]],
    ['Axes: x from 0 to 10; y from 0 to 5; z from 0 to 1.', 'Axes: x from 0 to 10; y from 0 to 5.']);

  // axes that are no numbers
  const day = 739252;                                    // 1 January 2024
  eq('words: dates, and times where there are some', last([line([day, day + 1.5], [1, 2])], { xkind: 'datetime' }), 'Line: 2 points, rising from 1 at 1 Jan 2024 to 2 at 2 Jan 2024 12:00.');
  eq('words: lengths of time in their unit', last([line([1 / 24, 3 / 24], [1, 2])], { xkind: 'duration:h' }), 'Line: 2 points, rising from 1 at 1 hour to 2 at 3 hours.');
  const bars = (x, top, more) => ({ id: 2, type: 'series', kind: 'bar', visible: true, displayName: '', xData: num(x), top: num(top), bottom: num(top.map(() => 0)), ...more });
  eq('words: categories by their names, on the axis and at the bars', told([bars([1, 2], [3, 5])], { xkind: 'categorical:["cats","dogs"]', xlim: [0.4, 2.6] }), ['Axes: x: cats and dogs; y from 0 to 5.', 'Set of bars: cats: 3, dogs: 5.']);
  eq('words: ... and the names a program gives its ticks', told([bars([1, 2], [3, 5])], { xtick: [1, 2], xticklabel: ['north', 'south'], xlim: [0.4, 2.6] }), ['Axes: x: north and south; y from 0 to 5.', 'Set of bars: north: 3, south: 5.']);
  eq('words: ... not when they are its numbers', told([bars([1, 2], [3, 5])], { xtick: [1, 2], xticklabel: ['1', '2'] }), ['Axes: x from 0 to 10; y from 0 to 5.', 'Set of bars: 3 at 1, 5 at 2.']);
  eq('words: bars on their side', last([bars([1, 2], [3, 5], { horizontal: true })], { ytick: [1, 2], yticklabel: ['north', 'south'] }), 'Set of bars: north: 3, south: 5.');
  const round = fig(axes([line([0, Math.PI], [1, 2])], { kind: 'polar', xlim: null, ylim: null }));
  eq('words: a polar plot in degrees', [figureWords(round).short, figureWords(round).parts.slice(-1)[0]], ['1 line, around the origin', 'Line: 2 points, rising from 1 at 0° to 2 at 180°.']);

  // the other kinds
  const one = (kind, more, ax) => last([{ id: 3, type: 'series', kind, visible: true, displayName: '', ...more }], ax);
  eq('words: error bars as ranges', one('errorbar', { xData: num([1, 2]), yData: num([5, 6]), yNegativeDelta: num([1, 0]), yPositiveDelta: num([2, 0]) }), 'Line with error bars: 5 (4 to 7) at 1, 6 at 2.');
  eq('words: arrows one by one', one('quiver', { xData: num([0, 1]), yData: num([0, 2]), uData: num([1, 0]), vData: num([0, -1]) }), 'Set of arrows: 2 arrows: at 0, 0 by 1, 0; at 1, 2 by 0, -1.');
  eq('words: a histogram by its bins', one('histogram', { edges: num([0, 1, 2]), values: num([4, 7]) }), 'Histogram: 2 bins, 4 from 0 to 1, 7 from 1 to 2.');
  const grid = (z, more) => ({ id: 4, type: 'surface', visible: true, displayName: '', x: num([1, 2, 3]), y: num([1, 2, 3]), z: num(z), c: num(z), faceColor: 'flat', ...more });
  eq('words: a surface by its lowest and highest', last([grid([[1, 2, 3], [4, 9, 6], [7, 8, 0]])], { view: [-37.5, 30] }), 'Surface: 3 by 3 points, lowest 0 at x 3, y 3; highest 9 at x 2, y 2.');
  eq('words: a flat one by its colours, without the row and the column that have no face', last([grid([[0, 0, 0], [0, 0, 0], [0, 0, 0]], { c: num([[1, 2, 50], [4, 3, 60], [70, 80, 90]]) })]), 'Surface: 3 by 3 points, coloured by values; lowest 1 at x 1, y 1; highest 4 at x 1, y 2.');
  eq('words: an image, and what the colour bar says', told([{ id: 5, type: 'image', visible: true, displayName: '', c: num([[1, 2], [3, 4]]), x: num([1, 2]), y: num([1, 2]) }], { clim: [1, 4] }, { colorbars: [{ axes: 100, visible: true, label: text('Height (m)') }] }).slice(1),
    ['Colours: Height (m) from 1 to 4.', 'Image: 2 rows by 2 columns, values 1 to 4.']);
  eq('words: lines and bands across the plot', told([line([3, 3], [0, 1], { span: 'vertical', label: 'limit' }), { id: 6, type: 'patch', span: 'horizontal', visible: true, displayName: '', x: num([0, 1]), y: num([1, 2]) }]).slice(1), ['Vertical line: at x 3, marked “limit”.', 'Horizontal band: y 1 to 2.']);
  eq('words: a text and where it stands', last([{ id: 8, type: 'text', visible: true, displayName: '', string: 'here', units: 'data', position: [1, 2, 0] }]), 'Text: “here” at x 1, y 2.');
  const pie = (labels, names) => last([{ id: 9, type: 'patch', visible: true, displayName: 'data1', words: { kind: 'pie', frac: num([0.25, 0.75]), labels } }], {}, names ? { legends: [{ entries: names.map((name, i) => ({ id: `9.${i + 1}`, name })) }] } : {});
  eq('words: a pie by its labels, by its legend, else by number', [pie(['tea', 'coffee']), pie(['25%', '75%'], ['tea', 'coffee']), pie(['25%', '75%'])], ['Pie: tea: 25 %, coffee: 75 %.', 'Pie: tea: 25 %, coffee: 75 %.', 'Pie: part 1: 25 %, part 2: 75 %.']);
  eq('words: a chart of several objects once', told([{ id: 10, type: 'patch', visible: true, displayName: '', words: { kind: 'box', at: 1, n: 9, beyond: 1, stats: num([1, 2, 3, 4, 5]) } }, line([1, 1], [1, 2], { words: {} }), line([1, 1], [4, 5], { words: {} })]).slice(1),
    ['Box: at 1, 9 values, median 3, the middle half from 2 to 4, whiskers from 1 to 5, 1 value beyond them.']);
  eq('words: a heat map row by row', told([{ id: 11, type: 'image', visible: true, displayName: '', c: num([[0]]), words: { kind: 'heatmap', c: num([[1, 2], [3, 4]]), cols: ['Mon', 'Tue'], rows: ['1', 'late'] } }]).slice(-3), ['Heat map: 2 rows by 2 columns, values 1 to 4.', 'Row 1: 1 for Mon, 2 for Tue.', 'late: 3 for Mon, 4 for Tue.']);

  // the figure
  eq('words: nothing drawn', [figureWords(fig([])), figureWords(fig(axes([]))).short, figureWords(fig(axes([], { visible: false }))).parts], [{ short: '', parts: [] }, 'Nothing drawn; x from 0 to 10, y from 0 to 5', []]);
  eq('words: ... of a drawing without a title', figureWords(fig(axes([line([1, 2], [1, 1])]))).parts[0], 'Drawn: 1 line.');
  eq('words: ... or with a title that begins with a number, never a number first', figureWords(fig(axes([line([1, 2], [1, 1])], { title: text('2024') }))).parts[0], 'Drawn: 2024: 1 line.');
  eq('words: what is out of sight is not told', told([line([1, 2], [1, 1]), line([1, 2], [3, 3], { visible: false })]).length, 2);
  const two = fig([axes([line([1, 2], [1, 1])], { title: text('One') }), axes([line([1, 2], [2, 2])], {})], { sgtitle: text('Both') });
  eq('words: several plots, under the figure\'s own title', [figureWords(two).short, figureWords(two).parts.filter((p) => /^Plot|^Both/.test(p))], ['Both: 2 plots: One; 1 line', ['Both.', 'Plot 1 of 2: One: 1 line.', 'Plot 2 of 2: 1 line.']]);
  eq('words: a progress bar', figureWords(fig(axes([], { title: text('Reading') }), { progress: 41.7 })), { short: 'Reading: 42 %', parts: [] });
}

/* ---- the language helpers ---------------------------------------------------------------------- */
// a text with | where the caret is: [what is marked, where, its partner, where]
function m(s) {
  const pos = s.indexOf('|');
  const t = s.replace('|', '');
  const r = L.matchAt(t, pos);
  return r && [t.slice(...r.at), r.at[0], r.mate && t.slice(...r.mate), r.mate && r.mate[0]];
}
const CLASS = 'classdef A\n  properties\n    x\n  end\n  methods\n    function f(o)\n    end\n  end\nend';
const SWITCH = 'switch x\n  case 1\n    y = 1;\n  otherwise\n    y = 2;\nend';

eq('matchAt: the bracket after the caret', m('a = f|(x, [1 2])'), ['(', 5, ')', 14]);
eq('matchAt: the bracket before it', m('a = f(|x, [1 2])'), ['(', 5, ')', 14]);
eq('matchAt: an inner pair', m('a = f(x, |[1 2])'), ['[', 9, ']', 13]);
eq('matchAt: between two, the one after', m('a = f(x, [1 2]|)'), [')', 14, '(', 5]);
eq('matchAt: a closing bracket before the caret', m('a = f(x, [1 2])|'), [')', 14, '(', 5]);
eq('matchAt: none in quoted text', m("s = '|(x)';"), null);
eq('matchAt: none in a comment', m('x = 1; % (|a)'), null);
eq('matchAt: a bracket in quoted text is not counted', m("f|('a)b')"), ['(', 1, ')', 7]);
eq('matchAt: a bracket never closed has no partner', m('f|(x'), ['(', 1, null, null]);
eq('matchAt: nor one closed by another kind', m('f|(x]'), ['(', 1, null, null]);
eq('matchAt: nothing at the caret', m('x = |1'), null);
eq('matchAt: if and its end', m('i|f x\n  y = 1;\nend'), ['if', 0, 'end', 14]);
eq('matchAt: end and its if', m('if x\n  y = 1;\nen|d'), ['end', 14, 'if', 0]);
eq('matchAt: the inner block of two', m('for k = 1:3\n  if k\n    x = a(end);\n  e|nd\nend'), ['end', 37, 'if', 14]);
eq('matchAt: the end that is an index is no block\'s', m('x = a(e|nd);'), null);
eq('matchAt: a function without an end', m('function f\nif x\nen|d'), ['end', 16, 'if', 11]);
eq('matchAt: its word alone', m('fun|ction f\nx = 1;'), ['function', 0, null, null]);
eq('matchAt: the caret just after the word', m('if| x\nend'), ['if', 0, 'end', 5]);
eq('matchAt: switch', m(`swi|tch${SWITCH.slice(6)}`), ['switch', 0, 'end', SWITCH.lastIndexOf('end')]);
eq('matchAt: a class\'s properties', m(CLASS.replace('properties', 'prop|erties')), ['properties', 13, 'end', 32]);
eq('matchAt: the class\'s own end', m(`${CLASS.slice(0, -1)}|d`), ['end', CLASS.lastIndexOf('end'), 'classdef', 0]);
eq('matchAt: a block comment is passed over', m('%{\nif (\n%}\nx = f|(1)'), ['(', 16, ')', 18]);
eq('matchAt: a bracket closed on the next line', m('A = |[1 2 ...\n 3 4];'), ['[', 4, ']', 17]);
eq('matchAt: a transpose is no quote', m("x = a|(1)' + b(2)';"), ['(', 5, ')', 7]);
eq('matchAt: a field called end', m('s.en|d = 1'), null);

eq('wordAt: in a name', L.wordAt('x = linspace(0, 1)', 7), { from: 4, to: 12, word: 'linspace' });
eq('wordAt: at its end', L.wordAt('x = lin', 7), { from: 4, to: 7, word: 'lin' });
eq('wordAt: at its start', L.wordAt('x = lin', 4), { from: 4, to: 7, word: 'lin' });
eq('wordAt: none at a bracket', L.wordAt('x = (1)', 5), null);
eq('wordAt: letters after digits', L.wordAt('a = 12abc', 9), { from: 6, to: 9, word: 'abc' });
eq('wordAt: a number is no name', L.wordAt('a = 123', 6), null);

const names = L.names("sigma = 10; rho = 28;\n% beta is no name\nf = @(t, y) sigma*y; s = 'text here';\nhold on\nx.field = sigma;");
eq('names: code only, counted, no fields', [...names.entries()].sort(), [['f', 1], ['hold', 1], ['rho', 1], ['s', 1], ['sigma', 3], ['t', 1], ['x', 1], ['y', 2]]);

const as = (t) => [...L.assigned(t)].sort();
eq('assigned: plain assignments', as('x = 1; y=2, z = x + y'), ['x', 'y', 'z']);
eq('assigned: comparisons are none', as('x == 1; y ~= 2; z <= 3; w >= 4'), []);
eq('assigned: indexed, and fields', as('a(3) = 1; s.f.g = 2; c{k} = 3; d.(n) = 4; e(2).f = 5;'), ['a', 'c', 'd', 'e', 's']);
eq('assigned: several at once', as('[q, r(2), ~, t.u] = deal(1, 2);'), ['q', 'r', 't']);
eq('assigned: loop variables', as('for k = 1:3\n  parfor (m = 1:4)\n end\nend'), ['k', 'm']);
eq('assigned: what functions take and give', as('function [o1, o2] = fname(a, b, varargin)\nfunction o = g(x)\nfunction h(y)\nfunction pkg.fn'), ['a', 'b', 'o', 'o1', 'o2', 'varargin', 'x', 'y']);
eq('assigned: global and persistent', as('global G1 G2\npersistent p'), ['G1', 'G2', 'p']);
eq('assigned: an argument\'s name is none', as('plot(x, y, LineWidth=2); f(a, ...\n  b = 3);'), []);
eq('assigned: after a block word', as('if x > 1, y = 2; else, z = 3; end\ntry, w = 1; catch err, end'), ['w', 'y', 'z']);
eq('assigned: not in comments or quoted text', as("% q = 1\ns = 'r = 2'; disp('t = 3')\n%{\nu = 4\n%}\nhold on"), ['s']);
eq('assigned: a function handle', as('f = @(t) t + 1;'), ['f']);
eq('assigned: calls are none', as('sin(x); disp(y)\nfoo\nx(1)'), []);

// where a statement ends: the last line's text up to there, and what stands between it and the next
const end = (t, line, col) => { const e = L.statementEnd(t, line, col); return [t.slice(0, e.at).split('\n').pop(), e.sep]; };
eq('statementEnd: the line\'s end', end('a = 1', 0, 0), ['a = 1', '']);
eq('statementEnd: before a comment', end('a = 1  % note; here', 0, 0), ['a = 1', '']);
eq('statementEnd: at a comma, and which it is', end('a = 1, b = 2;', 0, 0), ['a = 1', ',']);
eq('statementEnd: the second of a line', end('a = 1, b = 2;', 0, 7), ['a = 1, b = 2', ';']);
eq('statementEnd: commas and semicolons in brackets are none', end('a = [1, 2; 3]', 0, 0), ['a = [1, 2; 3]', '']);
eq('statementEnd: nor those in quoted text', end("a = 'x;y' % c", 0, 0), ["a = 'x;y'", '']);
eq('statementEnd: a line carried on', end('a = 1 + ... more\n  2\nb = 3', 0, 0), ['  2', '']);
eq('statementEnd: a bracket closed on the next line', end('a = [1\n 2];\nb', 0, 0), [' 2]', ';']);
eq('statementEnd: from another line', end('x = 1;\ny = 2', 1, 0), ['y = 2', '']);

// where each line of a text is in the text it became (-1: gone)
const mv = (a, b) => { const f = L.moved(a, b); return a.split('\n').map((_, i) => f(i)); };
eq('moved: the same text', mv('a\nb', 'a\nb'), [0, 1]);
eq('moved: two lines put in at the top', mv('a\nb\nc', 'x\ny\na\nb\nc'), [2, 3, 4]);
eq('moved: a line put in between', mv('a\nb\nc', 'a\nx\nb\nc'), [0, 2, 3]);
eq('moved: a new line that begins like the next', mv('a = 1;\nb = 2;', 'a = 2;\na = 1;\nb = 2;'), [1, 2]);
eq('moved: Enter between two lines', mv('a\nb', 'a\n\nb'), [0, 2]);
eq('moved: a line taken out', mv('a\nb\nc', 'a\nc'), [0, -1, 1]);
eq('moved: two taken out', mv('a\nb\nc\nd', 'a\nd'), [0, -1, -1, 1]);
eq('moved: typed in a line, it stays', mv('a\nb\nc', 'a\nbbb\nc'), [0, 1, 2]);
eq('moved: lines made comments stay', mv('a\nb\nc', '% a\n% b\n% c'), [0, 1, 2]);
eq('moved: a line split in the middle keeps its first half', mv('ab cd\ne', 'ab\n cd\ne'), [0, 2]);
eq('moved: a line joined to the one before is gone', mv('ab\ncd\ne', 'abcd\ne'), [0, -1, 1]);
eq('moved: everything replaced', mv('a\nb\nc', 'x'), [-1, -1, -1]);

// the call the caret (|) is in: its name, the argument, the name's own place
const call = (t) => { const p = t.indexOf('|'); const c = L.callAt(t.replace('|', ''), p); return c ? [c.name, c.arg, t.slice(c.from, c.from + c.name.length)] : null; };
eq('callAt: the second argument', call('plot(x, |y)'), ['plot', 1, 'plot']);
eq('callAt: the inner of two calls', call('plot(sin(x|), y)'), ['sin', 0, 'sin']);
eq('callAt: after the inner one, the outer again', call('plot(sin(x), |'), ['plot', 1, 'plot']);
eq('callAt: a comma in brackets is no argument\'s', call('plot([1, 2, |'), ['plot', 0, 'plot']);
eq('callAt: nor one in quoted text', call("title('a, b', |"), ['title', 1, 'title']);
eq('callAt: in a quoted text itself', call("title('a, |"), ['title', 0, 'title']);
eq('callAt: none after it is closed', call('plot(x) + |'), null);
eq('callAt: none in a comment', call('plot(x, % a, |'), null);
eq('callAt: a name with dots', call('matlab.lang.makeValidName(|'), ['matlab.lang.makeValidName', 0, 'matlab.lang.makeValidName']);
eq('callAt: a call carried on over a line', call('y = interp1(a, ...\n   b, |'), ['interp1', 2, 'interp1']);
eq('callAt: a bracket that groups is no call', call('a = (b + |'), null);

eq('functions: each with its line and how it is called', L.functions("function r = a(x)\n% function no(x)\nend\nfunction b\nend\n  function [p, q] = c(x, y) % note\n"),
  [{ name: 'a', line: 1, form: 'r = a(x)' }, { name: 'b', line: 4, form: 'b' }, { name: 'c', line: 6, form: '[p, q] = c(x, y)' }]);

eq('complete still answers', [L.complete('for k = 1:3'), L.complete('x = [1 2'), L.complete('x = 1')], [false, false, true]);

/* ---- the storage helpers ------------------------------------------------------------------------ */
eq('store.set says it kept the value', [U.store.set('draft:/a.m', { text: 'x' }), U.store.get('draft:/a.m', null)], [true, { text: 'x' }]);
U.store.set('draft:/b.m', { text: 'y' });
U.store.set('open', { files: [] });
kept.set('other.draft:/c.m', '1');
eq('store.keys: those that start so, as get takes them', U.store.keys('draft:').sort(), ['draft:/a.m', 'draft:/b.m']);
eq('store.keys: all of the page\'s', U.store.keys().sort(), ['draft:/a.m', 'draft:/b.m', 'open']);
U.store.remove('draft:/a.m');
eq('store.remove', [U.store.get('draft:/a.m', 'gone'), U.store.keys('draft:')], ['gone', ['draft:/b.m']]);
full = true;
eq('store.set says so when the storage takes nothing', [U.store.set('draft:/d.m', { text: 'z' }), U.store.get('draft:/d.m', null)], [false, null]);
full = false;

/* ---- the ZIP writer ----------------------------------------------------------------------------- */
// A ZIP file read as its format says: the end record, the central directory, each entry's own header.
function readZip(buf) {
  const end = buf.length - 22;
  if (buf.readUInt32LE(end) !== 0x06054b50) throw new Error('no end record');
  const count = buf.readUInt16LE(end + 10);
  const size = buf.readUInt32LE(end + 12);
  let at = buf.readUInt32LE(end + 16);
  if (at + size !== end) throw new Error('the directory does not end at the end record');
  const out = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('no directory entry');
    const flags = buf.readUInt16LE(at + 8);
    const method = buf.readUInt16LE(at + 10);
    const time = buf.readUInt16LE(at + 12);
    const date = buf.readUInt16LE(at + 14);
    const crc = buf.readUInt32LE(at + 16);
    const packed = buf.readUInt32LE(at + 20);
    const length = buf.readUInt32LE(at + 24);
    const nameLen = buf.readUInt16LE(at + 28);
    const attr = buf.readUInt32LE(at + 38);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString('utf8');
    // the entry's own header says the same
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`no header for ${name}`);
    const same = buf.readUInt16LE(local + 8) === method && buf.readUInt32LE(local + 14) === crc && buf.readUInt32LE(local + 18) === packed
      && buf.readUInt32LE(local + 22) === length && buf.subarray(local + 30, local + 30 + buf.readUInt16LE(local + 26)).toString('utf8') === name
      && buf.readUInt16LE(local + 6) === flags && buf.readUInt16LE(local + 10) === time && buf.readUInt16LE(local + 12) === date;
    const body = buf.subarray(local + 30 + nameLen + buf.readUInt16LE(local + 28), local + 30 + nameLen + buf.readUInt16LE(local + 28) + packed);
    const data = method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body);
    out.push({ name, flags, method, crc, length, attr, same, data,
      when: [(date >> 9) + 1980, (date >> 5) & 15, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2] });
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  if (at !== end) throw new Error('the directory is not as long as the end record says');
  return out;
}

(async () => {
  const enc = new TextEncoder();
  const big = new Uint8Array(300000);
  for (let i = 0; i < big.length; i++) big[i] = (i * 7) % 13;
  const noise = new Uint8Array(5000);
  let x = 1;
  for (let i = 0; i < noise.length; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; noise[i] = x >>> 24; }
  const entries = [
    { name: 'top/', time: new Date(2026, 11, 22, 10, 30, 12) },
    { name: 'top/a.m', data: enc.encode('x = 1;\n'), time: new Date(2026, 11, 22, 10, 30, 12) },
    { name: 'top/sub/räksmörgås ☃.txt', data: enc.encode('smörgås '.repeat(400)), time: new Date(2025, 0, 2, 3, 4, 6) },
    { name: 'top/sub/big.bin', data: big, time: new Date(2026, 5, 1) },
    { name: 'top/noise.bin', data: noise, time: new Date(1970, 0, 1) },
    { name: 'top/empty.txt', data: new Uint8Array(0), time: new Date('nonsense') },
    { name: 'top/empty folder/' },
  ];
  const blob = await U.zip(entries);
  const buf = Buffer.from(await blob.arrayBuffer());
  let got = null;
  let why = '';
  try { got = readZip(buf); } catch (e) { why = String(e.message || e); }
  eq('zip: the file reads as its format says', why, '');
  if (got) {
    eq('zip: a ZIP file by its type', blob.type, 'application/zip');
    eq('zip: the entries in order, their names in UTF-8', got.map((e) => e.name), entries.map((e) => e.name));
    eq('zip: marked as UTF-8', got.every((e) => e.flags === 0x0800), true);
    eq('zip: each entry\'s own header says what the directory says', got.every((e) => e.same), true);
    eq('zip: each file\'s bytes back', got.map((e, i) => Buffer.compare(e.data, Buffer.from(entries[i].data || [])) === 0), entries.map(() => true));
    eq('zip: the checksums are the data\'s', got.map((e) => e.crc === zlib.crc32(e.data)), entries.map(() => true));
    eq('zip: the lengths are the data\'s', got.map((e) => e.length), entries.map((e) => (e.data ? e.data.length : 0)));
    eq('zip: deflated where that is smaller, stored where it is not', got.map((e) => e.method), [0, 0, 8, 8, 0, 0, 0]);
    eq('zip: far smaller for it', buf.length < 12000, true);
    eq('zip: folders marked as folders', got.map((e) => e.attr), [0x10, 0, 0, 0, 0, 0, 0x10]);
    eq('zip: the times, to the two seconds the format keeps', [got[1].when, got[2].when, got[3].when], [[2026, 12, 22, 10, 30, 12], [2025, 1, 2, 3, 4, 6], [2026, 6, 1, 0, 0, 0]]);
    eq('zip: a time before the format\'s first year is put in it', got[4].when[0], 1980);
    const now = new Date();
    eq('zip: no time, or none that is one, is now', [got[5].when[0], got[6].when[0]], [now.getFullYear(), now.getFullYear()]);
  }
  const none = Buffer.from(await (await U.zip([])).arrayBuffer());
  eq('zip: of nothing, an empty file that reads', [none.length, readZip(none)], [22, []]);
  let refused = '';
  try { await U.zip(Array.from({ length: 65536 }, (_, i) => ({ name: `f${i}`, data: new Uint8Array(0) }))); } catch (e) { refused = e.message; }
  eq('zip: more entries than the format counts are refused', refused, 'a ZIP file holds 65,535 files and folders at most');

  // a picture's pixels as a PNG file: its rows stored in pieces of 65,535 bytes, or deflated beforehand
  const readPng = (file) => {
    const parts = {};
    let sums = true;
    for (let at = 8; at < file.length;) {
      const len = file.readUInt32BE(at), name = file.toString('latin1', at + 4, at + 8);
      parts[name] = file.subarray(at + 8, at + 8 + len);
      sums = sums && zlib.crc32(file.subarray(at + 4, at + 8 + len)) === file.readUInt32BE(at + 8 + len);
      at += 12 + len;
    }
    return { sign: file.toString('latin1', 0, 8), names: Object.keys(parts), sums, head: [...parts.IHDR], rows: zlib.inflateSync(parts.IDAT) };
  };
  for (const [w, h, what] of [[1, 1, 'one pixel'], [200, 100, 'more than one piece holds'], [5461, 3, 'three rows that fill a piece to the byte'], [64, 64, 'deflated']]) {
    const rgba = Uint8ClampedArray.from({ length: 4 * w * h }, (_, i) => (i * 7919) % 251);
    const file = Buffer.from(U.png(w, h, rgba, what === 'deflated' ? new Uint8Array(zlib.deflateSync(U.pngRows(w, h, rgba))) : undefined));
    let r = null;
    try { r = readPng(file); } catch (e) { r = { sign: String(e.message || e) }; }
    eq(`png: ${what}: a PNG file whose sums are right`, [r.sign, r.names, r.sums], ['\x89PNG\r\n\x1a\n', ['IHDR', 'IDAT', 'IEND'], true]);
    eq('png: ... of its size, eight bits a value with opacity', r.head, [0, 0, w >> 8, w & 255, 0, 0, h >> 8, h & 255, 8, 6, 0, 0, 0]);
    eq('png: ... and with every pixel as given', !!r.rows && r.rows.length === h * (4 * w + 1) && Array.from({ length: h }, (_, y) => r.rows[y * (4 * w + 1)] === 0
      && Buffer.compare(r.rows.subarray(y * (4 * w + 1) + 1, (y + 1) * (4 * w + 1)), Buffer.from(rgba.subarray(4 * w * y, 4 * w * (y + 1)))) === 0).every(Boolean), true);
  }

  figuresInWords();

  console.log(`\n${n - failed.length} of ${n} checks passed`);
  if (failed.length) console.log(`failed:\n  ${failed.join('\n  ')}`);
  process.exitCode = failed.length ? 1 : 0;
})();
