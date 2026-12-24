#!/usr/bin/env node
/* Copied cells as a table (SM.io.tableFromCopied in smui/js/smui-io.js, read
   by SM.readText, smui-readtext.js, whose own suite is test-readtext.js),
   outside the browser: smui-util.js, smui-table.js, smui-readtext.js and
   smui-io.js run in a node vm context, as the page loads them.

   Checked: what a spreadsheet copies (tabs between cells, a line a row,
   quoted cells that hold tabs and line breaks, both kinds of line ends,
   a last line with and without its end); text with no tab, where the
   delimiter is found as a file's is, blanks separate the cells when every
   row then has as many, and lines that are one number each are one column
   (a decimal comma, digits in threes after a blank); the first row taken
   for names by what stands under it; decimal commas, by
   the numbers and by choice; every choice of separator, first row and
   decimal mark; the kinds of column (numbers, dates, text) and the words
   for missing; ragged rows; names made unique and kept on one line; text
   that makes no table; a byte order mark and NUL characters; and that a
   large block is read in well under a second of processor time.

       node smui/tests/test-copied.js

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS = path.join(__dirname, '..', 'js');
const sandbox = { console, TextDecoder };
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ['smui-util.js', 'smui-table.js', 'smui-readtext.js', 'smui-io.js']) {
  vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), sandbox, { filename: f });
}
const SM = sandbox.SM;

let n = 0;
const failed = [];
function check(label, got, want = true) {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  const ok = a === b;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${a} (expected ${b})`}`);
  if (!ok) failed.push(label);
}

// a table as [delimiter, names?, [name, kind, values] ...]; NaN as null, as JSON has it
const kind = (c) => (c.format ? c.format.kind : c.dataType === 'numeric' ? 'number' : 'text');
function read(text, opts) {
  const r = SM.io.tableFromCopied(text, opts);
  return { d: r.delimiter, names: r.header, rows: r.table.nrows, cols: r.table.columns.map((c) => [c.name, kind(c), Array.from(c.values)]) };
}
const fails = (text, opts) => { try { SM.io.tableFromCopied(text, opts); return null; } catch (e) { return e.message; } };
const day = (y, m, d) => Date.UTC(y, m - 1, d);

/* ---- what a spreadsheet copies ---------------------------------------------- */
let r = read('name\tage\theight\nAnna\t34\t1.72\nBo\t41\t1.8\n');
check('tabs between cells: the delimiter, the names, the rows', [r.d, r.names, r.rows], ['\t', true, 2]);
check('a column of text, two of numbers', r.cols, [['name', 'text', ['Anna', 'Bo']], ['age', 'number', [34, 41]], ['height', 'number', [1.72, 1.8]]]);
check('the same with Windows line ends', read('name\tage\theight\r\nAnna\t34\t1.72\r\nBo\t41\t1.8\r\n').cols, r.cols);
check('with old Mac line ends', read('name\tage\theight\rAnna\t34\t1.72\rBo\t41\t1.8').cols, r.cols);
const semis = read('a; b\tc; d\ne; f\tg; h\n');
check('tabs come first: cells that hold semicolons stay whole', [semis.d, semis.cols], ['\t', [['a; b', 'text', ['e; f']], ['c; d', 'text', ['g; h']]]]);
check('without the last line\'s end', read('name\tage\theight\nAnna\t34\t1.72\nBo\t41\t1.8').cols, r.cols);
check('a quoted cell with a tab and a line break in it is one cell', read('a\tb\n"x\ty\nz"\t2\n').cols, [['a', 'text', ['x\ty\nz']], ['b', 'number', [2]]]);
check('a doubled quote in a quoted cell is a quote', read('a\tb\n"say ""hi"""\t2').cols[0][2], ['say "hi"']);
check('text with a tab is tab-separated whatever else it holds', read('a, b\tc; d\n1,5\t2;3\n').cols.map((c) => c[0]), ['a, b', 'c; d']);
check('an empty cell in a row keeps the cells after it in their columns', read('a\tb\tc\n1\t\t3\n\t5\t6').cols.map((c) => c[2]), [[1, null], [null, 5], [3, 6]]);
check('a row of empty cells between rows of values is a row', read('a\tb\n1\t2\n\t\n3\t4').rows, 3);
check('an empty line between rows is not', read('a\tb\n1\t2\n\n3\t4').rows, 2);

/* ---- without a tab ---------------------------------------------------------- */
check('commas, as a file', [read('x,y\n1.5,2\n2.5,3').d, read('x,y\n1.5,2\n2.5,3').cols], [',', [['x', 'number', [1.5, 2.5]], ['y', 'number', [2, 3]]]]);
check('semicolons', [read('a;b\n1;2\n3;4').d, read('a;b\n1;2\n3;4').cols.map((c) => c[2])], [';', [[1, 3], [2, 4]]]);
check('vertical bars', read('a|b\n1|2').d, '|');
check('blanks, where every row has as many cells', [read('1 2 3\n4 5 6').d, read('1 2 3\n4 5 6').cols.map((c) => c[2])], ['space', [[1, 4], [2, 5], [3, 6]]]);
check('runs of blanks are one separator', read('id   x     y\n1    2.5   3\n2    3.5   4').cols, [['id', 'number', [1, 2]], ['x', 'number', [2.5, 3.5]], ['y', 'number', [3, 4]]]);
check('rows of unlike numbers of words are one column of text', read('hello world\nfoo\nbar baz qux').cols, [['hello world', 'text', ['foo', 'bar baz qux']]]);
check('lines of one number each, with a decimal comma, are one column', read('1,5\n2,7\n3,25').cols, [['Column 1', 'number', [1.5, 2.7, 3.25]]]);
check('and with digits in threes after a blank', read('1 234,5\n12 000\n7').cols, [['Column 1', 'number', [1234.5, 12000, 7]]]);
check('with a no-break space between the threes', read('1\u00a0234\n12\u00a0000').cols, [['Column 1', 'number', [1234, 12000]]]);
check('whole numbers, one a line', read('12\n13\n14').cols, [['Column 1', 'number', [12, 13, 14]]]);
check('words, one a line: the first is the name', read('one\ntwo\nthree').cols, [['one', 'text', ['two', 'three']]]);
check('one cell', read('x').cols, [['Column 1', 'text', ['x']]]);

/* ---- the first row ---------------------------------------------------------- */
check('names: a first row of text over numbers', read('a\tb\n1\t2').names, true);
check('data: a first row of numbers over numbers', [read('5\t2.5\n1\t2').names, read('5\t2.5\n1\t2').cols], [false, [['Column 1', 'number', [5, 1]], ['Column 2', 'number', [2.5, 2]]]]);
check('names: a first row of years over numbers that are none', read('2019\t2020\n1\t2').cols, [['2019', 'number', [1]], ['2020', 'number', [2]]]);
check('data: a first row with a date in it', read('2024-01-01\tx\n2024-01-02\ty').names, false);
check('data: a first row with a decimal comma in it', read('1,5\tx\n2,5\ty').names, false);
check('names: a first row with an empty cell and text', read('\tb\n1\t2').cols.map((c) => c[0]), ['Column 1', 'b']);
check('names: text over text', read('city\tcountry\nUppsala\tSweden').names, true);
check('data: a single row', [read('a\tb').names, read('a\tb').rows], [false, 1]);
check('asked for as names, a first row of numbers is the names', read('2019\t2020\n1\t2', { header: true }).cols, [['2019', 'number', [1]], ['2020', 'number', [2]]]);
check('asked for as data, a first row of text is a row', read('a\tb\nc\td', { header: false }).cols, [['Column 1', 'text', ['a', 'c']], ['Column 2', 'text', ['b', 'd']]]);

/* ---- numbers, dates, text, missing ------------------------------------------- */
check('decimal commas, found by the numbers', read('v\tw\n1,5\t2\n2,25\t3').cols[0], ['v', 'number', [1.5, 2.25]]);
check('with a decimal point somewhere, a comma is not one', read('v\tw\n1,5\t2.5').cols[0][1], 'text');
check('Decimal mark: Comma reads 1,5 as a number beside a column written with points (which stay numbers)', read('v\tw\n1,5\t2.5\n3,5\t1.5', { decimal: 'comma' }).cols.map((c) => c[2]), [[1.5, 3.5], [2.5, 1.5]]);
check('Decimal mark: Point leaves 1,5 text', read('v\n1,5\n2,5', { decimal: 'point', sep: '\t', header: true }).cols[0], ['v', 'text', ['1,5', '2,5']]);
check('a minus sign of a text program (U+2212)', read('v\n\u22121.5\n2').cols[0][2], [-1.5, 2]);
check('exponents', read('v\n1e3\n2.5E-2').cols[0][2], [1000, 0.025]);
check('dates as 2024-03-31 are dates', read('d\tn\n2024-03-31\t1\n2024-04-01\t2').cols[0], ['d', 'date', [day(2024, 3, 31), day(2024, 4, 1)]]);
check('dates with a time are date-times', read('d\n2024-03-31 12:30\n2024-04-01 08:00').cols[0][1], 'datetime');
check('empty, a lone point, NA and NaN are missing numbers', read('v\n1\n\n.\nNA\nnan\n2', { sep: '\t', header: true }).cols[0][2], [1, null, null, null, 2]);
check('(an empty line is no row: five rows of six lines)', read('v\n1\n\n.\nNA\nnan\n2', { sep: '\t', header: true }).rows, 5);
check('missing text is null', read('a\tb\nx\t1\n\t2\nNA\t3').cols[0][2], ['x', null, null]);
check('a column with nothing in it is text', read('a\tb\n\t1\n\t2').cols[0], ['a', 'text', [null, null]]);
check('cells are trimmed', read('a\tb\n  x  \t 2 ').cols.map((c) => c[2]), [['x'], [2]]);

/* ---- rows of unlike length, names ---------------------------------------------- */
check('a longer row makes a column, a shorter one leaves cells missing', read('a,b\n1,2,3\n4').cols, [['a', 'number', [1, 4]], ['b', 'number', [2, null]], ['Column 3', 'number', [3, null]]]);
check('a name twice gets a mark', read('x\tx\tx\n1\t2\t3').cols.map((c) => c[0]), ['x', 'x_', 'x__']);
check('a name over two lines is on one', read('"first\nsecond"\tb\n1\t2').cols[0][0].includes('\n'), false);
check('the table has the name asked for, and says where it came from', (() => { const t = SM.io.tableFromCopied('a\tb\n1\t2', { name: 'Mine' }).table; return [t.name, t.source]; })(), ['Mine', 'pasted from the clipboard']);
check('the table\'s default name', SM.io.tableFromCopied('a\tb\n1\t2').table.name, 'Pasted');

/* ---- the separators by choice ---------------------------------------------- */
check('Comma, where the text has tabs too (a tab in a name is a blank)', read('a,b\tc\n1,2\t3', { sep: ',' }).cols.map((c) => c[0]), ['a', 'b c']);
check('Spaces', read('a b\n1 2', { sep: 'space' }).cols, [['a', 'number', [1]], ['b', 'number', [2]]]);
check('Tab on text without one: one column, its 1,2 a number with a decimal comma', read('a,b\n1,2', { sep: '\t' }).cols, [['a,b', 'number', [1.2]]]);
check('and with Decimal mark: Point, text', read('a,b\n1,2', { sep: '\t', decimal: 'point' }).cols, [['a,b', 'text', ['1,2']]]);
check('Semicolon', read('a;b\n1,5;2', { sep: ';' }).cols, [['a', 'number', [1.5]], ['b', 'number', [2]]]);

/* ---- no table, and stray bytes ------------------------------------------------ */
check('nothing makes no table', fails(''), 'there is nothing to make a table of');
check('line ends alone make none', fails('\n\r\n\n'), 'there is nothing to make a table of');
check('blanks alone make none', fails('   \n  '), 'there is nothing to make a table of');
check('nor do tabs alone', fails('\t\t\n\t\t'), 'there is nothing to make a table of');
check('null and undefined make none', [fails(null), fails(undefined)], ['there is nothing to make a table of', 'there is nothing to make a table of']);
check('a byte order mark is no part of the first name', read('\ufeffa\tb\n1\t2').cols[0][0], 'a');
check('... nor in the way of a first cell in quotes, which is read as one', read('\ufeff"a\tb"\tc\n"d\te"\t5\n').cols, [['a b', 'text', ['d\te']], ['c', 'number', [5]]]);
check('NUL characters are dropped', read('a\u0000\tb\n1\t2').cols[0][0], 'a');
check('a name that tries to be markup stays text', read('<img src=x onerror=alert(1)>\tb\n1\t2').cols[0][0], '<img src=x onerror=alert(1)>');

/* ---- what was found --------------------------------------------------------------- */
{
  const r = SM.io.tableFromCopied('d\tv\n01/02/2025\t1,5\n03/04/2025\t2,5');
  check('what was found comes with the table: the separator, names, units, decimal mark, dates, remarks', [r.delimiter, r.header, r.units, r.decimal, r.dates, r.remarks.length], ['\t', true, false, 'comma', null, 1]);
  check('a title among copied cells is a row: they are read as they are', read('Title\n\na\tb\n1\t2').rows, 2);
  check('a row of units goes into the names', read('time\ttemp\ns\t°C\n0\t1\n1\t2').cols.map((c) => c[0]), ['time (s)', 'temp (°C)']);
}

/* ---- a file's delimited text is read as before ------------------------------------- */
{
  const t = SM.io.tableFromText('a;b\n1 234,5;x\n2,5;y', 'file');
  check('in a file too, a decimal comma after digits in threes is a number', [t.columns[0].dataType, Array.from(t.columns[0].values)], ['numeric', [1234.5, 2.5]]);
  const u = SM.io.tableFromText('a,b\n1.5,x\n2.5,y', 'file');
  check('a file with decimal points', Array.from(u.columns[0].values), [1.5, 2.5]);
}

// processor time of this process in ms: the clock on the wall also counts what the machine's other programs do
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };

/* ---- speed ------------------------------------------------------------------------- */
{
  const lines = ['id\tgroup\tvalue\tdate'];
  for (let i = 0; i < 50000; i++) lines.push(`${i}\t${'abc'[i % 3]}\t${(i * 0.37).toFixed(3)}\t2024-01-${String(1 + (i % 28)).padStart(2, '0')}`);
  const text = lines.join('\n');
  const t0 = cpu();
  const big = SM.io.tableFromCopied(text);
  const ms = Math.round(cpu() - t0);
  check('50,000 rows of four columns: the rows, the kinds', [big.table.nrows, big.table.columns.map(kind)], [50000, ['number', 'text', 'number', 'date']]);
  console.log(`      (${ms} ms)`);
  check('in well under a second', ms < 1500, true);
}

console.log(`\n${n - failed.length} of ${n} checks passed`);
if (failed.length) console.log('failed:\n  ' + failed.join('\n  '));
process.exitCode = failed.length ? 1 : 0;
