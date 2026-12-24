#!/usr/bin/env node
/* The workbooks that smui/js/smui-xlsx.js writes, outside the browser: a data
   table on a sheet (File > Export > Excel workbook) and a report's tables
   (Save > Save Report's Tables as Excel). What is checked is the XML of the
   parts; test-ui-io.py saves both in the page and reads them again.

       node smui/tests/test-xlsx.js

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REPO = path.join(__dirname, '..', '..');
// (the zip library is stood in for by a map of the parts)
class Parts {
  constructor() { this.parts = {}; }
  file(name, content) {
    if (content === undefined) return { async: async () => this.parts[name] };
    this.parts[name] = content;
    return this;
  }
  async generateAsync() {
    const out = {};
    for (const [name, content] of Object.entries(this.parts)) out[name] = content instanceof Blob ? await content.text() : String(content);
    return out;
  }
}
const ctx = vm.createContext({ console, performance, setTimeout, clearTimeout, TextDecoder, Blob, JSZip: Parts });
ctx.self = ctx;
ctx.window = ctx;
for (const f of ['resources/js/xlsxwrite.js', 'smui/js/smui-util.js', 'smui/js/smui-table.js', 'smui/js/smui-readtext.js', 'smui/js/smui-io.js', 'smui/js/smui-xlsx.js']) vm.runInContext(fs.readFileSync(path.join(REPO, f), 'utf8'), ctx, { filename: f });
const { SM, XlsxWriter } = ctx;
const { tableBook, reportBook, numberOf, sheetName } = SM.xlsx;

let bad = 0, n = 0;
function check(what, got, want) {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a !== b) { bad++; console.log(`FAIL  ${what}: ${a} (expected ${b})`); } else console.log(`ok    ${what}`);
}

const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&(apos|#39|#x27);/g, "'").replace(/&amp;/g, '&');
/* The parts as cells: at(ref) is [kind, value, how it is shown], the kind s a
   text, n a number, f a formula, '' a place with a look and nothing in it;
   null where there is no cell. look(ref) is its style, as the sheet of styles has it. */
async function opened(book) {
  const parts = await book.save();
  const st = parts['xl/styles.xml'];
  const codes = new Map([...st.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"\/>/g)].map((m) => [m[1], unxml(m[2])]));
  const BUILT_IN = { 0: '', 1: '0', 2: '0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00' };
  const fonts = [...st.matchAll(/<font>([\s\S]*?)<\/font>/g)].map((m) => m[1]), borders = [...st.matchAll(/<border>([\s\S]*?)<\/border>/g)].map((m) => m[1]);
  const xfs = [...st.slice(st.indexOf('<cellXfs')).matchAll(/<xf numFmtId="(\d+)" fontId="(\d+)" fillId="\d+" borderId="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/xf>)/g)].map((m) => ({
    code: codes.has(m[1]) ? codes.get(m[1]) : BUILT_IN[m[1]],
    bold: /<b\/>/.test(fonts[m[2]]), italic: /<i\/>/.test(fonts[m[2]]), color: (/<color rgb="FF(\w+)"/.exec(fonts[m[2]]) || [])[1] || null,
    top: /<top style/.test(borders[m[3]]), bottom: /<bottom style/.test(borders[m[3]]), align: (/horizontal="(\w+)"/.exec(m[4] || '') || [])[1] || null,
  }));
  const sheet = parts['xl/worksheets/sheet1.xml'];
  if (/&(?!(?:amp|lt|gt|quot);)/.test(sheet)) throw new Error('an & in the sheet that is no part of a sign');
  for (const [, r, inside] of sheet.matchAll(/<row r="(\d+)">([\s\S]*?)<\/row>/g)) for (const [, at] of inside.matchAll(/<c r="[A-Z]+(\d+)"/g)) if (at !== r) throw new Error(`a cell of row ${at} in row ${r}`);
  const cells = new Map();
  for (const m of sheet.matchAll(/<c r="([A-Z]+\d+)"(?: s="(\d+)")?(?: t="(\w+)")?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const inside = m[4] || '', of = (tag) => (new RegExp(`<${tag}(?: xml:space="preserve")?>([\\s\\S]*?)</${tag}>`).exec(inside) || [])[1];
    const f = of('f'), v = of('v'), t = m[3] === 'inlineStr' ? of('t') : null;
    cells.set(m[1], { kind: f != null ? 'f' : t != null ? 's' : v != null ? 'n' : '', v: f != null ? unxml(f) : t != null ? unxml(t) : v != null ? +v : null, xf: xfs[+(m[2] || 0)] });
  }
  return {
    parts, sheet,
    name: unxml((/<sheet name="([^"]*)"/.exec(parts['xl/workbook.xml']) || [])[1] || ''),
    at: (ref) => { const c = cells.get(ref); return c ? [c.kind, c.v, c.xf.code] : null; },
    look: (ref, ...what) => { const c = cells.get(ref); return c ? what.map((k) => c.xf[k]) : null; },
    refs: () => [...cells.keys()],
  };
}

const D = Date.UTC;
const column = (values, more = {}) => ({ name: 'x', dataType: typeof values.find((v) => v != null) === 'string' ? 'character' : 'numeric', values, ...more });
const ofColumn = async (values, more) => { const b = await opened(tableBook(new SM.Table({ name: 'T', columns: [column(values, more)] }), XlsxWriter).book); return values.map((_, i) => b.at(`A${i + 2}`)); };

(async () => {
  /* ---- a data table ---- */
  let b = await opened(tableBook(new SM.Table({ name: 'Trial', columns: [column(['a', 'b', null], { name: 'who' }), column([1.5, NaN, 2], { name: 'dose (mg)' })] }), XlsxWriter).book);
  check('the names in the first row, bold, a number\'s to the right like its numbers', [b.at('A1'), b.at('B1'), b.look('A1', 'bold', 'align'), b.look('B1', 'bold', 'align')], [['s', 'who', ''], ['s', 'dose (mg)', ''], [true, null], [true, 'right']]);
  check('... which stays in view as the sheet is scrolled', /<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"\/>/.test(b.sheet), true);
  check('the values under them, a missing one no cell', [b.at('A2'), b.at('B2'), b.at('A3'), b.at('B3'), b.at('A4'), b.at('B4'), b.refs().length], [['s', 'a', ''], ['n', 1.5, ''], ['s', 'b', ''], null, null, ['n', 2, ''], 6]);
  check('the sheet has the table\'s name', b.name, 'Trial');

  check('a text that looks like a formula is a text', await ofColumn(['=1+1', '=HYPERLINK("http://example.invalid","x")', '=', '+3', '@SUM(A1)']), [['s', '=1+1', ''], ['s', '=HYPERLINK("http://example.invalid","x")', ''], ['s', '=', ''], ['s', '+3', ''], ['s', '@SUM(A1)', '']]);
  b = await opened(tableBook(new SM.Table({ name: 'T', columns: [column([1, 2], { name: '=2*3' })] }), XlsxWriter).book);
  check('... and a name that does', b.at('A1'), ['s', '=2*3', '']);
  check('texts as they are: marks of XML, two lines, a sign of two halves', await ofColumn(['a<b & "c"', 'one\ntwo', '😀']), [['s', 'a<b & "c"', ''], ['s', 'one\ntwo', ''], ['s', '😀', '']]);
  b = await opened(tableBook(new SM.Table({ name: 'T', columns: [column([' a', 'b ', 'c'])] }), XlsxWriter).book);
  check('... blanks at the ends of one, which a reader of XML may leave out unless told', [b.at('A2')[1], b.at('A3')[1], [...b.sheet.matchAll(/<t xml:space="preserve">/g)].length], [' a', 'b ', 2]);
  check('... without what no workbook can hold', await ofColumn(['be\u0007ll', 'half \ud83d', '\ufffe']), [['s', 'bell', ''], ['s', 'half \ufffd', ''], null]);
  check('digits as a text are a text', await ofColumn(['007', '12']), [['s', '007', ''], ['s', '12', '']]);

  check('numbers with all their digits, whatever the column shows of them', [await ofColumn([0.1 + 0.2, 1e-300, -0, 123456789012345]), await ofColumn([1.23456, 2], { format: { kind: 'fixed', digits: 3 } }), await ofColumn([1.6], { format: { kind: 'fixed', digits: 0 } })],
    [[['n', 0.30000000000000004, ''], ['n', 1e-300, ''], ['n', 0, ''], ['n', 123456789012345, '']], [['n', 1.23456, '0.000'], ['n', 2, '0.000']], [['n', 1.6, '0']]]);
  check('percentages with the decimals they have, four at most', [await ofColumn([0.5, 0.07], { format: { kind: 'percent' } }), await ofColumn([0.5, 0.125], { format: { kind: 'percent' } }), await ofColumn([1 / 3], { format: { kind: 'percent' } }), await ofColumn([0.29, 0.57], { format: { kind: 'percent' } })],
    [[['n', 0.5, '0%'], ['n', 0.07, '0%']], [['n', 0.5, '0.0%'], ['n', 0.125, '0.0%']], [['n', 1 / 3, '0.0000%']], [['n', 0.29, '0%'], ['n', 0.57, '0%']]]);
  check('an infinite number is a text, as in the CSV: Excel has none', await ofColumn([1, Infinity, -Infinity]), [['n', 1, ''], ['s', 'Infinity', ''], ['s', '-Infinity', '']]);

  const DATE = { format: { kind: 'date' } }, TIME = { format: { kind: 'datetime' } };
  check('dates are Excel\'s own', await ofColumn([D(2026, 2, 1), D(1970, 0, 1), D(1969, 6, 20), D(2024, 1, 29)], DATE), [['n', 46082, 'yyyy-mm-dd'], ['n', 25569, 'yyyy-mm-dd'], ['n', 25404, 'yyyy-mm-dd'], ['n', 45351, 'yyyy-mm-dd']]);
  check('... with the time where there is one', [await ofColumn([D(2026, 2, 1), D(2026, 2, 1, 6)], TIME), await ofColumn([D(2026, 2, 1, 12), D(2026, 2, 1)], DATE), await ofColumn([D(2026, 2, 1, 12, 0, 0, 250)], TIME)],
    [[['n', 46082, 'yyyy-mm-dd hh:mm:ss'], ['n', 46082.25, 'yyyy-mm-dd hh:mm:ss']], [['n', 46082.5, 'yyyy-mm-dd hh:mm:ss'], ['n', 46082, 'yyyy-mm-dd']], [['n', 46082 + (43200250 / 86400000), 'yyyy-mm-dd hh:mm:ss.000']]]);
  check('... from March 1900 to the end of 9999; an earlier or later one is a text', await ofColumn([D(1900, 2, 1), D(1900, 1, 28), D(1850, 6, 1), D(9999, 11, 31), NaN], DATE), [['n', 61, 'yyyy-mm-dd'], ['s', '1900-02-28', ''], ['s', '1850-07-01', ''], ['n', 2958465, 'yyyy-mm-dd'], null]);

  const CLOCK = { format: { kind: 'time', short: true } };
  check('times are Excel\'s own too, shown as the column shows them', [await ofColumn([30600, 0, 30615], CLOCK), await ofColumn([30600, 30615.25], { format: { kind: 'time', digits: 0 } }), await ofColumn([0.25], { format: { kind: 'time', digits: 2 } })],
    [[['n', 30600 / 86400, 'hh:mm'], ['n', 0, 'hh:mm'], ['n', 30615 / 86400, 'hh:mm']], [['n', 30600 / 86400, 'hh:mm:ss'], ['n', 30615.25 / 86400, 'hh:mm:ss']], [['n', 0.25 / 86400, 'hh:mm:ss.00']]]);
  check('... from 24 hours on the hours go on; one before midnight is a text', await ofColumn([91800, 86400, -1800, Infinity], CLOCK), [['n', 91800 / 86400, '[hh]:mm'], ['n', 1, '[hh]:mm'], ['s', '-00:30:00', ''], ['s', 'Infinity', '']]);

  const t = new SM.Table({ name: 'T', columns: [column([1, 2, 1], { valueLabels: [[1, 'low'], [2, 'high']] })] });
  b = await opened(tableBook(t, XlsxWriter).book);
  check('a value with a label as the value', [b.at('A2'), b.at('A3')], [['n', 1, ''], ['n', 2, '']]);

  const long = tableBook(new SM.Table({ name: 'T', columns: [column(['x'.repeat(40000), 'y'.repeat(32767), 'z', `${'x'.repeat(32766)}😀`])] }), XlsxWriter);
  b = await opened(long.book);
  check('a text longer than a cell of Excel holds is cut, and counted', [long.cut, ...['A2', 'A3', 'A4', 'A5'].map((r) => b.at(r)[1].length)], [2, 32767, 32767, 1, 32767]);
  check('... and never in the middle of a sign', b.at('A5')[1].slice(-2), 'x\ufffd');
  const said = (nrows, columns) => { try { tableBook({ name: 'T', nrows, columns: Array.from({ length: columns }, () => ({})) }, XlsxWriter); return 'written'; } catch (e) { return e.message; } };
  check('more rows than a sheet has: said, and not written', said(1048576, 1), 'An Excel sheet has room for 1,048,575 rows under the names, and this table has 1,048,576: export it as CSV, or make a subset of it');
  check('... more cells than are written here', said(1000001, 10), 'This table has 10,000,010 cells, more than the 10,000,000 that are written to a workbook: export it as CSV, or make a subset of it');
  check('... and more columns', said(2, 16385), 'An Excel sheet has 16,384 columns, and this table has 16,385: export it as CSV, or make a subset of it');

  check('names of sheets: what Excel does not allow left out, 31 characters', ['a/b\\c?d*e[f]g:h', "'quoted'", 'x'.repeat(40), `${'x'.repeat(30)}😀`, '  ', 'History', null, 'Prices 2026', "it's"].map(sheetName), ['a b c d e f g h', 'quoted', 'x'.repeat(31), 'x'.repeat(30), 'Data', 'Data', 'Data', 'Prices 2026', "it's"]);
  b = await opened(tableBook(new SM.Table({ name: 'T', columns: Array.from({ length: 703 }, (_, j) => column([j], { name: `c${j}` })) }), XlsxWriter).book);
  check('the columns past Z', ['Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA'].map((x) => b.at(`${x}2`)[1]), [25, 26, 51, 52, 701, 702]);
  const widths = (await opened(tableBook(new SM.Table({ name: 'T', columns: [column(['a']), column(['x'.repeat(20)]), column(['x'.repeat(200)]), column([1], { name: 'a rather long name' }), column([D(2026, 0, 1)], DATE)] }), XlsxWriter).book)).sheet;
  check('columns as wide as what they hold, within reason', [...widths.matchAll(/<col [^>]*?width="([\d.]+)"/g)].map((m) => +m[1]), [8, 22, 48, 20, 12]);

  /* ---- a report's numbers ---- */
  const num = (text, value) => { const r = numberOf(text, value); return r && [r.v, r.code]; };
  check('a number of a report with all its digits, shown with those it was given', [num('4.52', 4.5199), num('−4.523', -4.5230001), num('12', 12), num('0.50', 0.5), num('−0.00', -0.001)], [[4.5199, '0.00'], [-4.5230001, '0.000'], [12, '0'], [0.5, '0.00'], [-0.001, '0.00']]);
  check('... one with an exponent', [num('1.2346e−5', 0.0000123456), num('1.5e12', 1.5e12)], [[0.0000123456, '0.0000E+00'], [1.5e12, '0.0E+00']]);
  check('... a percentage', [num('12.3%', 0.12345), num('12.3%'), num('7%', 0.07)], [[0.12345, '0.0%'], [0.123, '0.0%'], [0.07, '0%']]);
  check('... a p-value, without its asterisk; a very small one with its exponent', [num('0.0123*', 0.01234), num('<.0001*', 3.2e-9), num('<.0001', 3.2e-9), num('0.2314', 0.23141592)],
    [[0.01234, '0.0000'], [3.2e-9, '0.0E+00'], [3.2e-9, '0.0E+00'], [0.23141592, '0.0000']]);
  check('... a time', [num('08:30', 30600), num('08:30:15', 30615.2), num('00:00:15.25', 15.25), num('25:30:00', 91800), num('12:35:24', 45323.65)], [[30600 / 86400, 'hh:mm'], [30615.2 / 86400, 'hh:mm:ss'], [15.25 / 86400, 'hh:mm:ss.00'], [91800 / 86400, '[hh]:mm:ss'], [45323.65 / 86400, 'hh:mm:ss']]);
  check('... which is a text where it is not the one shown, or lies before midnight', [num('08:30', 30700), num('08:30'), num('−00:30', -1800)], [null, null, null]);
  check('a number that is not the one shown is not taken for it', [num('4.52', 9), num('<.0001', 0.5), num('<.0001')], [[4.52, '0.00'], null, null]);
  check('what is no number', ['', '.', '∞', '007', '1,234', '2026-03-01', 'x1', '1 2', '*', '-', '%', '1e', '.e5'].map((x) => num(x)), Array(13).fill(null));

  /* ---- a report ---- */
  const c = (text, value, more = {}) => ({ text, ...(value == null ? {} : { value }), span: 1, down: 1, ...more });
  b = await opened(reportBook([
    { kind: 'title', text: 'Fit Model: =y by x' }, { kind: 'about', text: 'Table: T.' },
    { kind: 'heading', level: 1, text: 'Response y' }, { kind: 'heading', level: 2, text: 'Parameter Estimates' },
    { kind: 'table', caption: '=About', left: [true, false, false], head: [[c('Term'), c('Estimate'), c('Prob>|t|')]],
      body: [[c('Intercept'), c('−4.52', -4.5199), c('0.2314', 0.23141592)], [c('=x'), c('.'), c('<.0001*', 3.2e-9, { strong: true })], [c('12'), c('∞'), c('')]] },
    { kind: 'note', text: '=a note' }, { kind: 'warning', text: 'a warning' },
    { kind: 'table', caption: '', left: [true, false, false], head: [[c('sex', null, { down: 2 }), c('Count of those who took part', null, { span: 2 }), null], [null, c('F'), c('M')]], body: [[c('Total'), c('7', 7, { span: 2 }), null]] },
    { kind: 'table', caption: '', left: [true, false], head: [], body: [[c('RSquare'), c('0.75', 0.7512)]] },
  ], 'Fit Model: y by x', XlsxWriter));
  check('a report on one sheet, under its title', [b.name, b.at('A1'), b.look('A1', 'bold'), b.at('A2')], ['Fit Model y by x', ['s', 'Fit Model: =y by x', ''], [true], ['s', 'Table: T.', '']]);
  check('... the headings, a row free above them but not between them', [b.at('A3'), b.at('A4'), b.at('A5'), b.look('A4', 'bold')], [null, ['s', 'Response y', ''], ['s', 'Parameter Estimates', ''], [true]]);
  check('... a caption, and the names of the columns, set as their columns are', [b.at('A6'), ['A7', 'B7', 'C7'].map((r) => [b.at(r)[1], ...b.look(r, 'bold', 'align', 'top', 'bottom')])], [['s', '=About', ''], [['Term', true, 'left', true, true], ['Estimate', true, 'right', true, true], ['Prob>|t|', true, 'right', true, true]]]);
  check('... the numbers as numbers', [b.at('A8'), b.at('B8'), b.at('C8'), b.at('C9')], [['s', 'Intercept', ''], ['n', -4.5199, '0.00'], ['n', 0.23141592, '0.0000'], ['n', 3.2e-9, '0.0E+00']]);
  check('... a small p-value in bold and red', [b.look('C9', 'bold', 'color'), b.look('C8', 'bold', 'color')], [[true, 'C8322B'], [false, null]]);
  check('... a term that looks like a formula or a number is a text, a missing value nothing, and ∞ a text to the right', [b.at('A9'), b.at('A10'), b.at('B9'), b.at('B10'), b.look('B10', 'align')], [['s', '=x', ''], ['s', '12', ''], null, ['s', '∞', ''], ['right']]);
  check('... a rule under the last row, also where nothing stands', [b.look('A10', 'bottom'), b.look('B10', 'bottom'), b.at('C10'), b.look('C10', 'bottom'), b.look('A9', 'bottom')], [[true], [true], ['', null, ''], [true], [false]]);
  check('... notes and warnings right under their table', [b.at('A11'), b.look('A11', 'italic'), b.at('A12'), b.at('A13')], [['s', '=a note', ''], [true], ['s', 'a warning', ''], null]);
  check('... a heading over two columns, and one beside two rows', [[...b.sheet.matchAll(/<mergeCell ref="([^"]+)"/g)].map((m) => m[1]).sort(), b.at('A14'), b.at('B14'), b.look('B14', 'align'), b.at('B15'), b.at('C15')], [['A14:A15', 'B14:C14'], ['s', 'sex', ''], ['s', 'Count of those who took part', ''], ['center'], ['s', 'F', ''], ['s', 'M', '']]);
  check('... a cell over two columns: its number once', [b.at('A16'), b.at('B16'), b.at('C16')], [['s', 'Total', ''], ['n', 7, '0'], null]);
  check('... a row free between two tables, and a list of values without a heading', [b.at('A17'), b.at('A18'), b.at('B18'), b.look('A18', 'top', 'bottom')], [null, ['s', 'RSquare', ''], ['n', 0.7512, '0.00'], [true, true]]);
  check('... as wide as the tables need, not the title or the notes', [...b.sheet.matchAll(/<col [^>]*?width="([\d.]+)"/g)].map((m) => +m[1]), [11, 10, 10]);
  check('... on white, as in the report', /showGridLines="0"/.test(b.sheet), true);

  console.log(`\n${n - bad} of ${n} checks passed`);
  process.exitCode = bad ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
