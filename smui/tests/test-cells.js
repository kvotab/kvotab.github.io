#!/usr/bin/env node
/* What is done with a table's cells (SM.cells in smui/js/smui-cells.js) and
   what a typed text stores (SM.grid.typedValue in smui-grid.js), outside the
   browser: smui-util.js, smui-table.js, smui-readtext.js, smui-cells.js,
   smui-io.js, smui-grid.js and smui-formula.js run in a node vm context, as
   the page loads them.

   Checked: cells copied as text (numbers whole and with a plain minus sign,
   dates, missing cells, codes, labels, texts with tabs and line ends) and
   pasted back; pasted into a block (one cell into all of it, cells that fit
   a whole number of times), past the last row and column, beside a formula,
   onto the names of the columns, into a table with nothing in it; numbers and
   dates told by the pasted cells together, and those that are none counted;
   cells cleared and filled (a value, a repeated and a continued sequence, a
   drag's choice between them); what Edit > Undo is given for each; the sums
   of a block; typed numbers (decimal comma, digits in threes, percent,
   infinities) and dates; and what an empty column becomes by what is typed.

       node smui/tests/test-cells.js

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS = path.join(__dirname, '..', 'js');
const sandbox = { console, TextDecoder };
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ['smui-util.js', 'smui-table.js', 'smui-readtext.js', 'smui-cells.js', 'smui-io.js', 'smui-grid.js', 'smui-formula.js']) {
  vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), sandbox, { filename: f });
}
const SM = sandbox.SM, C = SM.cells;

let n = 0;
const failed = [];
function check(label, got, want = true) {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  const ok = a === b;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${a} (expected ${b})`}`);
  if (!ok) failed.push(label);
}

const day = (y, m, d) => Date.UTC(y, m - 1, d);
const cols = (t) => Object.fromEntries(t.columns.map((c) => [c.name, [...c.values]]));
const num = (name, values, more = {}) => ({ name, dataType: 'numeric', values, ...more });
const txt = (name, values, more = {}) => ({ name, dataType: 'character', values, ...more });
// what Undo is given, and a way to use it as the app does
function undoer(t) {
  const steps = [];
  return {
    steps,
    all: (label) => steps.push({ label, snap: t.snapshot() }),
    cells: (label, row, count, list) => steps.push({ label, parts: list.map((c) => [c.id, row, t.storedRange(c, row, count)]) }),
    back() { const s = steps.pop(); if (s.snap) t.restore(s.snap); else for (const [id, row, v] of s.parts) t.setRange(id, row, v); },
  };
}
const put = (t, at, text) => { const u = undoer(t); const r = C.paste(t, { row: 0, col: 0, ...at }, text, u); return { ...r, whole: undefined, u }; };

/* ---- cells as text ---------------------------------------------------------------- */
{
  const t = new SM.Table({ name: 't', columns: [
    num('x', [-4.5, 1 / 3, NaN, 1e-7, 1234567.125]),
    num('d', [day(2025, 12, 31), day(2025, 1, 2), NaN, 0, 1], { format: { kind: 'date' } }),
    num('p', [0.125, 1, 0, NaN, 2], { format: { kind: 'percent' } }),
    num('c', [1, 999, 3, 4, 5], { missingCodes: [999], format: { kind: 'fixed', digits: 1 } }),
    txt('s', ['a', 'two\nlines', 'tab\there', '"quoted" first', 'say "hi"'], { valueLabels: { a: 'Alfa' } }),
  ] });
  const all = [0, 1, 2, 3, 4];
  check('numbers are whole and have a plain minus sign, however the grid shows them', C.text(t, all, [t.col('x')]).split('\n'), ['-4.5', '0.3333333333333333', '', '1e-7', '1234567.125']);
  check('dates as the grid writes them, a share as the number it is', C.text(t, [0, 2], [t.col('d'), t.col('p')]), '2025-12-31\t0.125\n\t0');
  check('a missing value code as the code, a labelled value as the value', C.text(t, [0, 1], [t.col('c'), t.col('s')]), '1\ta\n999\t"two\nlines"');
  check('texts with a tab or a line end, or a quote first, in quotes; a quote inside as it is', C.text(t, [1, 2, 3, 4], [t.col('s')]), '"two\nlines"\n"tab\there"\n"""quoted"" first"\nsay "hi"');
  check('with the names of the columns', C.text(t, [0], [t.col('x'), t.col('s')], { names: true }), 'x\ts\n-4.5\ta');
  const same = new SM.Table({ name: 'u', columns: t.columns.map((c) => ({ ...c, id: undefined, values: new Array(5).fill(c.isNumeric ? 7 : 'z'), coded: null })) });
  put(same, {}, C.text(t, all, t.columns));
  check('pasted into columns like them they are what they were, to the last digit', cols(same), cols(t));
  check('... the missing value code too', same.stored(1, 'c'), 999);
  check('rows of a pasted text: both line ends, an empty line in the middle, none after the last', [C.rowsOf('1\r\n\r\n3\r\n'), C.rowsOf('a\t\n\tb'), C.rowsOf('\ufeffa')], [[['1'], [''], ['3']], [['a', ''], ['', 'b']], [['a']]]);
}

/* ---- paste ---------------------------------------------------------------------------- */
const small = () => new SM.Table({ name: 's', columns: [num('a', [1, 2, 3]), txt('b', ['x', 'y', 'z']), num('c', [10, 20, 30])] });
{
  const t = small();
  const r = put(t, { row: 1, col: 0 }, '8\tk\n9\tl');
  check('cells over cells', [cols(t), r.rows, r.cols, r.addedRows, r.lost], [{ a: [1, 8, 9], b: ['x', 'k', 'l'], c: [10, 20, 30] }, 2, 2, 0, 0]);
  check('Undo is given the cells that change, and nothing else', [r.u.steps.length, r.u.steps[0].label, r.u.steps[0].parts.map((p) => [p[1], p[2]])], [1, 'Paste', [[1, [2, 3]], [1, ['y', 'z']]]]);
  r.u.back();
  check('... and puts them back', cols(t), cols(small()));
}
{
  const t = small();
  const r = put(t, { row: 2, col: 1 }, 'm\t1\nn\t2,5\t31/12/2025\no\t\t01/02/2026');
  check('past the last row and column: rows and columns are added, a new one with numbers or dates is one of them', [cols(t), t.columns[3].format, r.addedRows, r.addedCols],
    [{ a: [1, 2, 3, null, null], b: ['x', 'y', 'm', 'n', 'o'], c: [10, 20, 1, 2.5, null], 'Column 4': [null, null, null, day(2025, 12, 31), day(2026, 2, 1)] }, { kind: 'date' }, 2, 1]);
  r.u.back();
  check('... all taken back in one step', cols(t), cols(small()));
}
{
  const t = small();
  put(t, { row: 0, col: 0, rows: 3, cols: 2 }, '5');
  check('one copied cell fills the block', cols(t), { a: [5, 5, 5], b: ['5', '5', '5'], c: [10, 20, 30] });
  const u = new SM.Table({ name: 'u', columns: [num('a', [0, 0, 0, 0, 0]), num('b', [0, 0, 0, 0, 0])] });
  put(u, { row: 0, col: 0, rows: 4, cols: 2 }, '1\n2');
  check('cells that fit the block a whole number of times are repeated', cols(u), { a: [1, 2, 1, 2, 0], b: [1, 2, 1, 2, 0] });
  put(u, { row: 0, col: 0, rows: 5, cols: 1 }, '7\n8');
  check('those that do not are put in once', cols(u).a, [7, 8, 1, 2, 0]);
  put(u, { row: 0, col: 1, rows: 4, cols: 1, once: true }, '3\n4');
  check('and so they are when asked to be', cols(u).b, [3, 4, 1, 2, 0]);
}
{
  const t = small();
  const f = t.addColumn(num('twice', []), 1);
  SM.formula.apply(t, f, ':a * 2');
  const r = put(t, { row: 0, col: 0 }, '4\t999\tq\n5\t999\tr');
  check('a formula column keeps its formula, and follows the cells beside it', [cols(t), r.skipped], [{ a: [4, 5, 3], twice: [8, 10, 6], b: ['q', 'r', 'z'], c: [10, 20, 30] }, 1]);
}
{
  const t = small();
  const r = put(t, { row: 1, col: 0 }, 'a\tb\n7\tq');
  check('a first line that repeats the names of the columns is no cells', [cols(t), r.named, r.rows], [{ a: [1, 7, 3], b: ['x', 'q', 'z'], c: [10, 20, 30] }, true, 1]);
  const r2 = put(t, { row: 0, col: 0 }, 'c\tb\n7\tq');
  check('names of other columns are cells, and what is no number is counted', [cols(t), r2.named, r2.lost, r2.sample], [{ a: [null, 7, 3], b: ['b', 'q', 'z'], c: [10, 20, 30] }, false, 1, 'c']);
}
{
  const t = small();
  const r = put(t, {}, '1,234\n12,345.6\n7');
  check('digits in threes, told by the cells together', [cols(t).a, r.lost], [[1234, 12345.6, 7], 0]);
  put(t, {}, '1,234\n1,5\n7');
  check('... or a decimal comma', cols(t).a, [1.234, 1.5, 7]);
  const r2 = put(t, {}, 'NA\n-\n#N/A');
  check('marks for missing are missing, and no loss', [cols(t).a, r2.lost], [[null, null, null], 0]);
  const d = new SM.Table({ name: 'd', columns: [num('when', [0, 0, 0], { format: { kind: 'date' } })] });
  const r3 = put(d, {}, '01/02/2025\n31/12/2025\nsoon');
  check('dates whose order one of them tells; a text among them is counted', [cols(d).when, r3.lost, r3.sample], [[day(2025, 2, 1), day(2025, 12, 31), null], 1, 'soon']);
  const r4 = put(d, {}, '01/02/2025\n03/04/2025');
  check('dates in two orders are none', [cols(d).when.slice(0, 2), r4.lost], [[null, null], 2]);
}
{
  const t = small();
  put(t, { row: 0, col: 0 }, '1\tq\tn\n2\n3\ts\t33');
  check('a line shorter than the others leaves the cells past its end as they are', cols(t), { a: [1, 2, 3], b: ['q', 'y', 's'], c: [null, 20, 33] });
}
{
  const fresh = () => new SM.Table({ name: 'Untitled', columns: [num('Column 1', new Array(20).fill(NaN))] });
  const t = fresh();
  const r = put(t, {}, 'name\tage\tborn\nAnna\t34\t1990-05-17\nBo\t\t1985-01-02');
  check('a table with nothing in it becomes the table that was copied, names and all', [t.name, cols(t), t.nrows, t.col('born').format, r.rows, r.cols], ['Untitled', { name: ['Anna', 'Bo'], age: [34, null], born: [day(1990, 5, 17), day(1985, 1, 2)] }, 2, { kind: 'date' }, 2, 3]);
  r.u.back();
  check('... and Undo empties it again', [t.nrows, t.columns.map((c) => c.name)], [20, ['Column 1']]);
  const u = fresh();
  put(u, {}, '5');
  check('one cell is one cell', [u.nrows, u.col('Column 1').values[0]], [20, 5]);
  const v = fresh();
  v.renameColumn('Column 1', 'dose');
  put(v, {}, '1\n2');
  check('a table that somebody has begun to set up keeps its rows and names', [v.nrows, v.columns[0].name, v.columns[0].values.slice(0, 3)], [20, 'dose', [1, 2, null]]);
}

/* ---- clear and fill -------------------------------------------------------------------------- */
{
  const t = small();
  const f = t.addColumn(num('twice', []));
  SM.formula.apply(t, f, ':a * 2');
  const u = undoer(t);
  check('cleared cells, those of a formula left out', [C.clear(t, 0, 1, t.columns, u), cols(t)], [6, { a: [null, null, 3], b: [null, null, 'z'], c: [null, null, 30], twice: [null, null, 6] }]);
  u.back();
  check('... and back', [cols(t).a, cols(t).b, cols(t).c], [[1, 2, 3], ['x', 'y', 'z'], [10, 20, 30]]);
  check('a formula alone has nothing to clear, and no step is made', [C.clear(t, 0, 2, [f], u), u.steps.length], [0, 0]);
}
{
  const t = new SM.Table({ name: 'f', columns: [num('x', [1, 2, NaN, NaN, NaN, NaN]), txt('s', ['a', 'b', null, null, null, null]), num('d', [day(2025, 1, 1), day(2025, 1, 8), NaN, NaN, NaN, NaN], { format: { kind: 'date' } }), num('q', [0.1, 0.2, NaN, NaN, NaN, NaN])] });
  const u = undoer(t);
  check('a drag: numbers and dates go on, texts repeat', [C.fill(t, t.columns, [0, 1], 'auto', 4, u), cols(t)],
    [12, { x: [1, 2, 3, 4, 5, null], s: ['a', 'b', 'a', 'b', 'a', null], d: [1, 8, 15, 22, 29].map((k) => day(2025, 1, k)).concat(null), q: [0.1, 0.2, 0.3, 0.4, 0.5, null] }]);
  u.back();
  C.fill(t, [t.col('x')], [1], 'auto', 5, u);
  check('one row is copied', cols(t).x, [1, 2, 2, 2, 2, 2]);
  C.fill(t, [t.col('x')], [0, 1], 'repeat', 5, u);
  check('repeated', cols(t).x, [1, 2, 1, 2, 1, 2]);
  C.fill(t, [t.col('x')], [0, 1], 'value', 5, u);
  check('the last value', cols(t).x, [1, 2, 2, 2, 2, 2]);
  C.fill(t, [t.col('x')], [0, 1], 'continue', 99, u);
  check('no further than the table', cols(t).x, [1, 2, 3, 4, 5, 6]);
  check('nothing after the last row: nothing done, no step', [C.fill(t, [t.col('x')], [5], 'value', 9, u), u.steps.map((s) => s.label)], [0, ['Fill', 'Repeat Sequence', 'Fill', 'Continue Sequence']]);
}

/* ---- what a block adds up to ------------------------------------------------------------------------ */
{
  const t = new SM.Table({ name: 'm', columns: [num('x', new Array(10).fill(0.1)), num('y', [1, 2, NaN, 4, 5, 6, 7, 8, 9, 10]), txt('s', ['a', null, 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']), num('d', [day(2025, 1, 2), day(2025, 1, 1), NaN, 0, 0, 0, 0, 0, 0, 0], { format: { kind: 'date' } })] });
  const s = (rows, names) => { const r = C.sums(t, rows, names.map((k) => t.col(k))); if (r.sd != null) r.sd = +r.sd.toFixed(12); return r; };
  check('ten tenths are 1', s({ r0: 0, r1: 9 }, ['x']), { cells: 10, missing: 0, n: 10, kind: 'number', min: 0.1, max: 0.1, sum: 1, mean: 0.1, sd: 0 });
  check('a missing cell is counted and left out', s({ r0: 0, r1: 4 }, ['y']), { cells: 5, missing: 1, n: 4, kind: 'number', min: 1, max: 5, sum: 12, mean: 3, sd: +Math.sqrt(10 / 3).toFixed(12) });
  check('columns together, and rows here and there', [s({ r0: 0, r1: 1 }, ['x', 'y']).sum, s([0, 3, 9], ['y']).sum], [3.2, 15]);
  check('dates: the first and the last', (({ kind, n: k, min, max }) => [kind, k, min, max])(s({ r0: 0, r1: 2 }, ['d'])), ['date', 2, day(2025, 1, 1), day(2025, 1, 2)]);
  check('texts, and texts beside numbers, are counted', [s({ r0: 0, r1: 9 }, ['s']), s({ r0: 0, r1: 9 }, ['s', 'y'])], [{ cells: 10, missing: 1, n: 9, kind: 'text' }, { cells: 20, missing: 2, n: 18, kind: 'mixed' }]);
  t.setCell(0, 'y', Infinity);
  check('an infinite cell makes them infinite', [C.sums(t, { r0: 0, r1: 1 }, [t.col('y')]).sum, C.sums(t, { r0: 0, r1: 1 }, [t.col('y')]).max].map(String), ['Infinity', 'Infinity']);
  check('nothing but missing cells', s({ r0: 2, r1: 2 }, ['y']), { cells: 1, missing: 1, n: 0, kind: 'number' });
}

/* ---- what is typed -------------------------------------------------------------------------------------- */
{
  const x = { name: 'x', isNumeric: true, format: null }, p = { ...x, format: { kind: 'percent' } }, d = { ...x, format: { kind: 'date' } }, s = { name: 's', isNumeric: false };
  const of = (c, list) => list.map((v) => { const y = SM.grid.typedValue(c, v); return Number.isFinite(y) || typeof y === 'string' ? y : String(y); });
  check('numbers: a decimal point, a comma, digits in threes, powers of ten, both minus signs', of(x, ['1.5', '1,5', '1 234,5', '1,234.5', '1.234,5', '1,234,567', '2e-3', '-4', '−4', '1,234']), [1.5, 1.5, 1234.5, 1234.5, 1234.5, 1234567, 0.002, -4, -4, 1.234]);
  check('a percent sign is a hundredth, in a column shown as percent or not', [of(p, ['12.5%', '12,5 %', '12.5']), of(x, ['12.5%'])], [[0.125, 0.125, 12.5], [0.125]]);
  check('the infinities, as the grid writes them', of(x, ['∞', '-∞', '−∞']), ['Infinity', '-Infinity', '-Infinity']);
  check('no numbers', of(x, ['', '.', 'NA', 'abc', '12 ab', '-']), ['NaN', 'NaN', 'NaN', 'NaN', 'NaN', 'NaN']);
  check('dates that can be read in one way', of(d, ['2025-12-31', '31/12/2025', '31 Dec 2025', '01/02/2025', '']), [day(2025, 12, 31), day(2025, 12, 31), day(2025, 12, 31), 'NaN', 'NaN']);
  check('text as it is, without the blanks around it', of(s, [' a b ', '1,5']), ['a b', '1,5']);
  check('an empty column becomes what is typed: text, a date, a share', [C.kindFor('Anna'), C.kindFor('2025-12-31'), C.kindFor('12%'), C.kindFor('01/02/2025')],
    [{ dataType: 'character', format: null, value: 'Anna' }, { dataType: 'numeric', format: { kind: 'date' }, value: day(2025, 12, 31) }, { dataType: 'numeric', format: { kind: 'percent' }, value: 0.12 }, { either: ['dmy', 'mdy'], of: 'dates', sample: '01/02/2025' }]);
}

/* ---- times of day --------------------------------------------------------------------------------------------- */
{
  const TIME = { format: { kind: 'time', short: true } }, LONG = { format: { kind: 'time', digits: 0 } };
  const t = new SM.Table({ name: 'k', columns: [num('t', [30600, 32415.25, NaN, -1800], TIME), num('d', [30600, 91800, NaN, 45], LONG)] });
  const [a, b] = t.columns;
  check('times as the grid shows them, and as the editor of a cell opens with them', [[...a.values].map((v) => SM.grid.valueText(a, v)), [...b.values].map((v) => SM.grid.valueText(b, v)), [30600, 32415.25, -1800].map((v) => SM.grid.editText(a, v))],
    [['08:30', '09:00', '.', '−00:30'], ['08:30:00', '25:30:00', '.', '00:00:45'], ['08:30', '09:00:15.25', '−00:30:00']]);
  check('... what the editor opens with stores the same time', [30600, 32415.25, -1800, 1 / 3, 91800].map((v) => SM.grid.typedValue(a, SM.grid.editText(a, v)) === v), new Array(5).fill(true));
  check('... copied: with the seconds, all the digits and a plain minus sign', C.text(t, [0, 1, 2, 3], t.columns), '08:30:00\t08:30:00\n09:00:15.25\t25:30:00\n\t\n-00:30:00\t00:00:45');
  const of = (c, list) => list.map((v) => { const y = SM.grid.typedValue(c, v); return Number.isFinite(y) ? y : String(y); });
  check('... typed: a time of the day, or with its seconds any length of time; no plain number, and no hours past the day', of(a, ['8:30', '8:30 pm', '08:30:15,5', '25:30:00', '-00:30:00', '−00:30:00', '45:30', '8.30', '830', 'noon', '']), [30600, 73800, 30615.5, 91800, -1800, -1800, 'NaN', 'NaN', 'NaN', 'NaN', 'NaN']);
  const r = put(t, {}, '1:10\n9:15\nlate');
  check('... pasted into their column, what is no time counted', [cols(t).t, r.lost, r.sample], [[4200, 33300, null, -1800], 1, 'late']);
  const u = new SM.Table({ name: 'u', columns: [num('x', [1, 2])] });
  check('... into a column of numbers: no numbers', [put(u, {}, '08:30\n09:00').lost, cols(u).x], [2, [null, null]]);
  put(u, { row: 0, col: 1 }, '08:30\n09:00:30');
  check('... and past the last column: a column of times', [cols(u)['Column 2'], u.columns[1].format], [[30600, 32430], { kind: 'time', digits: 0 }]);
  const w = new SM.Table({ name: 'w', columns: [num('t', [28800, 30600, NaN, NaN], TIME)] });
  C.fill(w, w.columns, [0, 1], 'auto', 3, undoer(w));
  check('... a drag goes on with them: every half hour', cols(w).t, [28800, 30600, 32400, 34200]);
  check('... what they add up to', (({ kind, n: k, sum, mean, min, max }) => [kind, k, sum, mean, min, max])(C.sums(w, { r0: 0, r1: 3 }, w.columns)), ['time', 4, 126000, 31500, 28800, 34200]);
  check('... times beside numbers are mixed', C.sums(u, { r0: 0, r1: 1 }, u.columns).kind, 'mixed');
  check('... typed into an empty column: 08:30 makes it one of times, 8:30 may be minutes and seconds', [C.kindFor('08:30'), C.kindFor('8:30')], [{ dataType: 'numeric', format: { kind: 'time', short: true }, value: 30600 }, { either: ['hm', 'ms'], of: 'times', sample: '8:30' }]);
}

/* ---- much ---------------------------------------------------------------------------------------------------- */
{
  const t = new SM.Table({ name: 'big', columns: [num('x', new Array(5).fill(1)), txt('s', new Array(5).fill('a'))] });
  const text = Array.from({ length: 200000 }, (_, i) => `${i / 4}\tr${i % 9}`).join('\n');
  const cpu = process.cpuUsage();
  const r = put(t, {}, text);
  const s = C.sums(t, { r0: 0, r1: 199999 }, [t.col('x')]);
  const back = C.text(t, Array.from({ length: 200000 }, (_, i) => i), t.columns);
  const used = process.cpuUsage(cpu);
  check('200,000 rows pasted, added up and copied again', [r.addedRows, t.nrows, s.n, s.max, back === text], [199995, 200000, 200000, 49999.75, true]);
  check('... in under five seconds of processor time', (used.user + used.system) / 1e6 < 5, true);
}

console.log(`\n${n - failed.length} of ${n} checks passed`);
if (failed.length) console.log(`failed:\n  ${failed.join('\n  ')}`);
process.exitCode = failed.length ? 1 : 0;
