#!/usr/bin/env node
/* Text read as a table (SM.readText in smui/js/smui-readtext.js), outside the
   browser: smui-util.js, smui-table.js and smui-readtext.js run in a node vm
   context, as the page loads them. (Copied cells are test-copied.js's.)

   Checked: the encoding of bytes (UTF-8 with and without its mark and with a
   byte spoilt, UTF-16 with and without, Windows-1252, the old Mac's and
   DOS's, a text cut inside a letter); the separator (tab ; | , and blanks),
   by files that hold the others in their cells, and none in prose; quotes
   (cells with separators, doubled quotes and line ends, an inch mark, one
   never closed); the lines above a table and under it; the names, by what
   stands under them, headings of two storeys and names a cell short; a row
   of units; numbers (decimal mark, digits in threes, percent, exponents,
   minus signs), codes that are no quantity, marks for missing ones; dates
   (each order, months by name in English and Swedish, times, days that do
   not exist, both orders possible); times of day (hours and minutes, with
   seconds, am and pm, lengths of time, what may be minutes and seconds);
   rows of a sheet; a text column made numeric; every choice; and what the
   remarks say.

   Every text here is made up.

       node smui/tests/test-readtext.js

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS = path.join(__dirname, '..', 'js');
const sandbox = { console, TextDecoder };
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ['smui-util.js', 'smui-table.js', 'smui-readtext.js']) {
  vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), sandbox, { filename: f });
}
const SM = sandbox.SM, R = SM.readText;

let n = 0;
const failed = [];
function check(label, got, want = true) {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  const ok = a === b;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${a} (expected ${b})`}`);
  if (!ok) failed.push(label);
}

const kind = (c) => (c.format ? c.format.kind : c.dataType === 'numeric' ? 'number' : 'text');
const day = (y, m, d, h = 0, mi = 0, s = 0) => Date.UTC(y, m - 1, d, h, mi, s);
// a text as { name: [kind, ...values] }; a missing number as null, as JSON has it
const cols = (r) => Object.fromEntries(r.columns.map((c) => [c.name, [kind(c), ...c.values]]));
const read = (text, opts) => cols(R.table(text, opts));
const names = (text, opts) => R.table(text, opts).columns.map((c) => c.name);
const fails = (text, opts) => { try { R.table(text, opts); return null; } catch (e) { return e.message; } };

/* ---- bytes ------------------------------------------------------------------- */
const bytes = (list) => Uint8Array.from(list);
const enc = (text, table) => bytes([...text].map((ch) => (table[ch] != null ? table[ch] : ch.charCodeAt(0))));
const utf8 = (text) => new Uint8Array(Buffer.from(text, 'utf8'));
const TEXT = 'Län;Sjö\nVästra;Vänern\nÖrebro;Hjälmaren\nSkåne;Råbelövssjön\n';
const CP1252 = { 'ä': 0xe4, 'ö': 0xf6, 'å': 0xe5, 'Ö': 0xd6 };
const MAC = { 'ä': 0x8a, 'ö': 0x9a, 'å': 0x8c, 'Ö': 0x85 };
const DOS = { 'ä': 0x84, 'ö': 0x94, 'å': 0x86, 'Ö': 0x99 };
const utf16 = (text, big, mark) => { const out = mark ? (big ? [0xfe, 0xff] : [0xff, 0xfe]) : []; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); out.push(...(big ? [c >> 8, c & 255] : [c & 255, c >> 8])); } return bytes(out); };
const decoded = (u8, want, opts) => { const d = R.decode(u8, want, opts); return [d.encoding, d.text]; };

check('UTF-8', decoded(utf8(TEXT)), ['utf-8', TEXT]);
check('UTF-8 with its byte order mark, which is no character of the text', decoded(utf8(`\ufeff${TEXT}`)), ['utf-8', TEXT]);
check('letters of the first 127 alone', decoded(utf8('a,b\n1,2')), ['utf-8', 'a,b\n1,2']);
check('Windows-1252, as Excel on Windows writes a CSV file', decoded(enc(TEXT, CP1252)), ['windows-1252', TEXT]);
check('the old Mac\'s letters', decoded(enc(TEXT, MAC)), ['macintosh', TEXT]);
check('DOS\'s letters (code page 850)', decoded(enc(TEXT, DOS)), ['cp850', TEXT]);
check('Windows\' curly apostrophe and dash do not make a text a Mac\'s', decoded(enc('Don,it’s – so\nJo,caf\u00e9', { '’': 0x92, '–': 0x96, 'é': 0xe9 })), ['windows-1252', 'Don,it’s – so\nJo,café']);
check('UTF-16 with its mark, both ways round', [decoded(utf16(TEXT, false, true)), decoded(utf16(TEXT, true, true))], [['utf-16le', TEXT], ['utf-16be', TEXT]]);
check('UTF-16 without its mark, by its zeros', [decoded(utf16(TEXT, false, false)), decoded(utf16(TEXT, true, false))], [['utf-16le', TEXT], ['utf-16be', TEXT]]);
{
  const u = utf8(TEXT.repeat(10));
  u[1] = 0xe4;                     // one letter spoilt among many
  check('a byte spoilt in a long UTF-8 text leaves it UTF-8', R.decode(u).encoding, 'utf-8');
}
check('a choice goes before what the bytes look like', R.decode(utf8('å'), 'windows-1252').text, 'Ã¥');
check('... any the browser has: Cyrillic', R.decode(bytes([0xcc, 0xee, 0xf1, 0xea, 0xe2, 0xe0]), 'windows-1251').text, 'Москва');
{
  const u = utf8('namn,ort\nåsa,x\n').subarray(0, 10);        // (the å cut in two)
  check('a text cut inside a letter: still UTF-8 when it is said to be cut', [R.decode(u, 'auto', { part: true }).encoding, R.decode(u).encoding], ['utf-8', 'windows-1252']);
}
check('every encoding offered can be read by the browser, or here', R.ENCODINGS.map(([k]) => k).filter((k) => { if (k === 'auto') return false; try { R.decode(utf8('a'), k); return false; } catch (e) { return true; } }), []);
{
  const all = Uint8Array.from({ length: 128 }, (_, i) => i + 128);
  const text = R.decode(all, 'cp850').text;
  check('code page 850: 128 letters, no two alike, where its å, ø, × and √-less half are', [text.length, new Set(text).size, text[0x86 - 128], text[0x9b - 128], text[0x9e - 128], text[0xff - 128]], [128, 128, 'å', 'ø', '×', '\u00a0']);
}

/* ---- the separator -------------------------------------------------------------- */
const sepOf = (text) => R.table(text).delimiter;
check('commas, semicolons, tabs, bars', ['a,b\n1,2\n3,4', 'a;b\n1;2\n3;4', 'a\tb\n1\t2\n3\t4', 'a|b\n1|2\n3|4'].map(sepOf), [',', ';', '\t', '|']);
check('semicolons between numbers with decimal commas', [sepOf('x;y\n1,5;2,5\n3,5;4,5'), read('x;y\n1,5;2,5\n3,5;4,5')], [';', { x: ['number', 1.5, 3.5], y: ['number', 2.5, 4.5] }]);
check('tabs between cells with commas and semicolons in them', [sepOf('a\tb\nx, y; z\t1\nu; v\t2'), names('a\tb\nx, y; z\t1\nu; v\t2')], ['\t', ['a', 'b']]);
check('commas between cells, semicolons in one of them', read('id,what\n1,a;b;c\n2,d;e;f'), { id: ['number', 1, 2], what: ['text', 'a;b;c', 'd;e;f'] });
check('blanks, any run of them, tabs too', read('id   x  y\n1    2.5 \t3\n2    3.5  4'), { id: ['number', 1, 2], x: ['number', 2.5, 3.5], y: ['number', 3, 4] });
check('blanks at the start of the lines', read('  x   y\n  1   2\n 10  20'), { x: ['number', 1, 10], y: ['number', 2, 20] });
check('words with blanks between them are one column', [read('Site 1\nSite 2\nSite 3'), read('hello there world\nfine\nthank you')], [{ 'Site 1': ['text', 'Site 2', 'Site 3'] }, { 'hello there world': ['text', 'fine', 'thank you'] }]);
check('prose with commas is one column', Object.keys(read('Hello, world\nIt is fine\nYes, sure, ok\nNo')), ['Hello, world']);
check('one number a line is one column: decimal commas, digits in threes', [read('v\n1,5\n2,25'), read('1 234,5\n12 000\n7')], [{ v: ['number', 1.5, 2.25] }, { 'Column 1': ['number', 1234.5, 12000, 7] }]);
check('one date a line, too', read('when\n2025-01-01 08:00\n2025-01-02 09:30'), { when: ['datetime', day(2025, 1, 1, 8), day(2025, 1, 2, 9, 30)] });
check('two whole numbers a line are two columns', read('1,2\n3,4'), { 'Column 1': ['number', 1, 3], 'Column 2': ['number', 2, 4] });
check('Excel\'s own first line sep=; says it, and is no row', [read('sep=;\na;b\n1;2'), read('"sep=,"\r\na,b\r\n1;5,2')], [{ a: ['number', 1], b: ['number', 2] }, { a: ['text', '1;5'], b: ['number', 2] }]);
check('a separator chosen', [read('a,b\n1,2', { sep: ';' }), read('a b,c\n1 2,5', { sep: 'space' })], [{ 'a,b': ['number', 1.2] }, { a: ['number', 1], 'b,c': ['number', 2.5] }]);

/* ---- quotes and line ends ----------------------------------------------------------- */
check('a cell in quotes holds separators, doubled quotes and line ends', read('a,b\n"x, ""y""\nz",2\n'), { a: ['text', 'x, "y"\nz'], b: ['number', 2] });
check('blanks before the quotes', read('a, b\n1, "x, y"\n2, z'), { a: ['number', 1, 2], b: ['text', 'x, y', 'z'] });
check('an inch mark at the start of a cell, and one never closed, swallow nothing', [read('size,n\n3" pipe,4\n5" pipe,6'), read('a,b\n"3,4\n5,6\n7,8')], [{ size: ['text', '3" pipe', '5" pipe'], n: ['number', 4, 6] }, { a: ['text', '"3', '5', '7'], b: ['number', 4, 6, 8] }]);
check('line ends of Windows, Unix and the old Mac', ['a,b\r\n1,2\r\n3,4\r\n', 'a,b\n1,2\n3,4', 'a,b\r1,2\r3,4\r'].map((t) => read(t).b), [['number', 2, 4], ['number', 2, 4], ['number', 2, 4]]);
check('an empty line is no row', R.table('a,b\n1,2\n\n3,4').columns[0].values.length, 2);
check('a separator at each line\'s end makes no column', read('a;b;\n1;2;\n3;4;\n'), { a: ['number', 1, 3], b: ['number', 2, 4] });
check('a last cell left out is missing; one more than the names is a column', read('a,b,c\n1,2\n3,4,5\n6,7,8,9'), { a: ['number', 1, 3, 6], b: ['number', 2, 4, 7], c: ['number', null, 5, 8], 'Column 4': ['number', null, null, 9] });

/* ---- the lines above and under ---------------------------------------------------------- */
const around = (text, opts) => { const r = R.table(text, opts); return [r.skip, r.columns.map((c) => c.name), r.above, r.below, r.remarks]; };
check('a title and an empty line', around('Results from the lab\n\nid,value\n1,2.5\n2,3.5'), [2, ['id', 'value'], 'Results from the lab', '', ['the text above the table is in its notes']]);
check('settings of an instrument, as many as they are', around('Logger 12\nSite: Forsmark\nStart,08:00\ntime,temp,hum\n0,12.1,80\n1,12.4,81\n2,12.9,83'), [3, ['time', 'temp', 'hum'], 'Logger 12\nSite: Forsmark\nStart,08:00', '', ['the text above the table is in its notes']]);
check('comments by # and %', [around('# made by me\n# in 2025\na,b\n1,2')[2], around('% one\na;b\n1;2')[2]], ['made by me\nin 2025', 'one']);
check('the title rows of a sheet, filled up with separators', around('Results;;\n;;\nid;v;w\n1;2,5;3\n2;3,5;4'), [2, ['id', 'v', 'w'], 'Results', '', ['the text above the table is in its notes']]);
check('names in a comment line, over numbers', names('# time temp\n0 12.1\n1 12.4'), ['time', 'temp']);
check('no title: a first row a cell short, and rows with more cells than others', [R.table('a,b,c\n1,2,3\n4,5\n').skip, read('a,b\n1,2\n1,2,3\n4,5').a], [0, ['number', 1, 1, 4]]);
check('a source under the table, after an empty line', around('id,v\n1,2\n3,4\n\nSource: the lab\nMade 2025\n'), [0, ['id', 'v'], '', 'Source: the lab\nMade 2025', ['the text under the table is in its notes']]);
check('... as Excel writes it, and with a title too', around('T;\n;\na;b\n1;2\n3;4\n;\nSource: x;\n')[4], ['the text above and under the table is in its notes']);
check('... in paragraphs of their own', around('a,b\n1,2\n\nOne\n\nTwo\n')[3], 'One\nTwo');
check('without an empty line before it, a last row is the table\'s', [read('site,v\nA,2\nSource'), around('site,v\nA,2\nSource')[3]], [{ site: ['text', 'A', 'Source'], v: ['number', 2, null] }, '']);
check('... and so is one that has the separators, after an empty line that has none', read('site,v\nA,2\n\nB,'), { site: ['text', 'A', 'B'], v: ['number', 2, null] });
check('... and one of numbers', read('a,b\n1,2\n\n3,').a, ['number', 1, 3]);
check('an empty line inside a cell in quotes ends nothing', read('a,b\n1,"x\n\ny"\n'), { a: ['number', 1], b: ['text', 'x\n\ny'] });
check('the number of lines above by choice; what is cut then is in the notes', around('x\ny\na,b\n1,2', { skip: 2 }), [2, ['a', 'b'], 'x\ny', '', ['the text above the table is in its notes']]);
check('... with the lines under the table found all the same', around('x\na,b\n1,2\n3,4\n\nSource: y', { skip: 1 }).slice(2, 4), ['x', 'Source: y']);
check('none, by choice', names('Title\na,b\n1,2\n3,4', { skip: 0 }).includes('Title'));
check('many lines above are kept in part', [R.table(`${'# a line of settings\n'.repeat(180)}\na,b\n1,2\n3,4`).above.length < 4100, R.table(`${'# a line of settings\n'.repeat(180)}\na,b\n1,2\n3,4`).columns.length], [true, 2]);

/* ---- the names ------------------------------------------------------------------------------ */
check('no names: numbers over numbers, dates over dates', [names('1,2.5\n2,3.5'), names('2025-01-01,1\n2025-01-02,2'), R.table('1,2.5\n2,3.5').remarks], [['Column 1', 'Column 2'], ['Column 1', 'Column 2'], ['the first row holds no names']]);
check('names: text over numbers, and over text', [names('a,b\n1,2'), names('city,country\nUppsala,Sweden')], [['a', 'b'], ['city', 'country']]);
check('years over other numbers are names', [names('2019,2020\n1.5,2.5\n3.5,4.5'), names('land,2019,2020\nA,1,2\nB,3,4')], [['2019', '2020'], ['land', '2019', '2020']]);
check('years over years are not', names('2019,1\n2020,2\n2021,3'), ['Column 1', 'Column 2']);
check('evenly spaced whole numbers over readings are (wavelengths)', [names('400,410,420\n0.11,0.25,0.31\n0.2,0.3,0.5'), names('1,2,3\n4,5,6\n7,8,9')], [['400', '410', '420'], ['Column 1', 'Column 2', 'Column 3']]);
check('dates over numbers are (a column for each month)', names('Region;2025-01-01;2025-02-01\nA;10;20\nB;30;40'), ['Region', '2025-01-01', '2025-02-01']);
check('0, 1, … after an empty cell: a table of numbers saved with its index', names(',0,1\n0,0.5,0.7\n1,0.1,0.2'), ['Column 1', '0', '1']);
check('a name less than the rows have cells: the first column is the rows\' own names', read('mpg cyl\n"Mazda RX4" 21 6\n"Datsun 710" 22.8 4'), { 'Column 1': ['text', 'Mazda RX4', 'Datsun 710'], mpg: ['number', 21, 22.8], cyl: ['number', 6, 4] });
check('a name twice', names('x,x,x\n1,2,3'), ['x', 'x_', 'x__']);
check('a heading of two storeys, where the lower one says the same twice', [names(';2023;;2024;\nRegion;Men;Women;Men;Women\nA;1;2;3;4\nB;5;6;7;8'), names('Population;;;;\n;Men;;Women;\nRegion;2023;2024;2023;2024\nA;1;2;3;4\nB;5;6;7;8')], [['Region', '2023 Men', '2023 Women', '2024 Men', '2024 Women'], ['Region', 'Men 2023', 'Men 2024', 'Women 2023', 'Women 2024']]);
check('a title is no upper storey', names('Population\n\nid,x,x\n1,2,3\n4,5,6'), ['id', 'x', 'x_']);
check('the first row by choice', [names('1,2\n3,4', { header: true }), names('a,b\n1,2', { header: false })], [['1', '2'], ['Column 1', 'Column 2']]);
check('a name on one line', names('"a\nb",c\n1,2'), ['a b', 'c']);

/* ---- a row of units ----------------------------------------------------------------------------- */
const units = (text, opts) => { const r = R.table(text, opts); return [r.units, r.columns.map((c) => c.name), r.columns.map((c) => c.values.length)]; };
check('units under the names go into them', units('time,temp\ns,°C\n0,12.1\n1,12.4'), [true, ['time (s)', 'temp (°C)'], [2, 2]]);
check('... in brackets already, and beside a column of text with none', units('site;time;flow\n;(s);[m3/s]\nA;0;1,5\nB;1;2,5'), [true, ['site', 'time (s)', 'flow (m3/s)'], [2, 2, 2]]);
check('... and a dash where there is none', units('id,level\n-,m\n1,2.5\n2,3.5')[1], ['id', 'level (m)']);
check('a name that has its unit gets no other', units('time (s),x\ns,m\n0,1\n1,2')[1], ['time (s)', 'x (m)']);
check('a row with a value that is a text is no row of units', [units('site,v\nA,unknown\nB,2\nC,3')[0], units('id,age,w\nA1,x,2\nA2,34,3\nA3,41,4')[0], units('site,v\nA,m\nB,2\nC,3')[0]], [false, false, false]);
check('nor is one with a number in it, or a missing one', [units('a,b\ns,1\n2,3\n4,5')[0], units('a,b\nNA,NA\n2,3\n4,5')[0]], [false, false]);
check('the second row by choice', [units('time,temp\ns,C\n0,1\n1,2', { units: false })[0], units('a,b\nlow,high\nx,1\ny,2', { units: true })[1]], [false, ['a (low)', 'b (high)']]);
check('the remarks say that they are there', R.table('time,temp\ns,°C\n0,12.1\n1,12.4').remarks, ['the units of the second row are in the names']);

/* ---- numbers ---------------------------------------------------------------------------------------- */
const col = (values, opts) => { const r = R.table(['v;w', ...values.map((v) => `${v};1`)].join('\n'), { sep: ';', header: true, units: false, ...opts }); return [kind(r.columns[0]), ...r.columns[0].values]; };
check('a decimal comma, and digits in threes after a blank or a point', [col(['1 234,5', '2,5']), col(['1.234,5', '12.000,0']), col(['1\u00a0234', '12\u202f000'])], [['number', 1234.5, 2.5], ['number', 1234.5, 12000], ['number', 1234, 12000]]);
check('a decimal point, and digits in threes after a comma or an apostrophe', [col(['1,234.5', '2.5']), col(['1’234.5', "12'000"]), col(['1,234,567', '1'])], [['number', 1234.5, 2.5], ['number', 1234.5, 12000], ['number', 1234567, 1]]);
check('1,234 between commas is a thousand and more, and the remarks say so; between semicolons it is a decimal comma', [read('a,b\n"1,234",2\n"12,000",3').a, R.table('a,b\n"1,234",2\n"12,000",3').remarks, col(['1,234', '5,678'])], [['number', 1234, 12000], ['column a: 1,234 is read as 1234'], ['number', 1.234, 5.678]]);
check('the decimal mark is one for the whole table: 1.234 beside 5,6', R.table('a;b\n1.234;5,6\n12.500;7,1').columns.map((c) => [...c.values]), [[1234, 12500], [5.6, 7.1]]);
check('by choice', [col(['1,234', '5,678'], { decimal: 'point' }), col(['1,5', '2,5'], { decimal: 'point' })[0]], [['number', 1234, 5678], 'text']);
check('minus signs, a plus, exponents, Fortran\'s D', [col(['-1', '−2', '–3', '+4']), col(['1e3', '2.5E-2', '1.5D-03'])], [['number', -1, -2, -3, 4], ['number', 1000, 0.025, 0.0015]]);
check('infinities', [col(['inf', '1'])[1] === Infinity, col(['-Infinity', '1'])[1] === -Infinity], [true, true]);
check('percent: a whole column of them, as parts of one', [col(['12%', '7,5 %']), col(['12%', '7'])[0]], [['percent', 0.12, 0.075], 'text']);
check('12 % of nothing: % alone is none', col(['%', '12%'])[0], 'text');
check('codes with zeros in front, all as long, are no quantities', [col(['02139', '10001'])[0], col(['0701234567', '0709876543'])[0], col(['01', '02', '12'])[0]], ['text', 'text', 'number']);
check('... but numbers when they are not as long, or short', [col(['0071', '120', '3450']), col(['0071', '0120', '3450']), col(['007', '012'])], [['number', 71, 120, 3450], ['text', '0071', '0120', '3450'], ['number', 7, 12]]);
check('nor are whole numbers longer than a number holds', [col(['1234567890123456789', '1234567890123456790'])[0], col(['123456789012', '123456789013'])[0]], ['text', 'number']);
check('a list of numbers in one cell is none', col(['290,291,292,293,294,295,296', '300'])[0], 'text');
check('empty, NA, NaN, null, a lone point: missing', col(['1', '', 'NA', 'nan', 'NULL', '.', '2']), ['number', 1, null, null, null, null, null, 2]);
check('a dash, two points, an error of Excel\'s: missing among numbers, counted in the notes', (() => { const r = R.table('v;w\n1;1\n-;1\n..;1\n#DIV/0!;1\n#SAKNAS!;1\n2;1\n3;1\n4;1\n5;1'); return [[...r.columns[0].values], r.columns[0].notes]; })(), [[1, null, null, null, null, 2, 3, 4, 5], '4 cells with - or .. or #DIV/0! or #SAKNAS! are missing']);
check('... but text among texts, and when there are more of them than of numbers', [col(['a', '-', 'b']), col(['-', '-', '1'])[0]], [['text', 'a', '-', 'b'], 'text']);
check('one number', [R.number('1 234,5', 'comma'), R.number('1,234.5'), R.number('NA'), R.number('12 kg'), R.number('')], [1234.5, 1234.5, null, null, null]);
check('NaN for a missing one, null for none', [Number.isNaN(R.number('NA')), R.number('x')], [true, null]);

/* ---- dates --------------------------------------------------------------------------------------------- */
const D31 = day(2025, 12, 31), D1 = day(2025, 2, 1);
const order = (text) => R.table(text).dates;
check('2025-12-31, 2025/12/31, 2025.12.31', ['-', '/', '.'].map((s) => col([`2025${s}12${s}31`, `2025${s}2${s}1`])), [['date', D31, D1], ['date', D31, D1], ['date', D31, D1]]);
check('31/12/2025 is a day first, 12/31/2025 a month first, and the whole column is read so', [col(['31/12/2025', '01/02/2025']), col(['12/31/2025', '02/01/2025'])], [['date', D31, D1], ['date', D31, D1]]);
check('points are written day first', [col(['01.02.2025', '03.04.2025']), order('d;v\n01.02.2025;1')], [['date', D1, day(2025, 4, 3)], 'dmy']);
check('years of two digits', [col(['31.12.25', '01.02.99']), col(['12/31/25', '02/01/25'])], [['date', D31, day(1999, 2, 1)], ['date', D31, D1]]);
check('months by name', [col(['31 Dec 2025', '1 February 2025']), col(['Dec 31, 2025', 'Feb. 1, 2025']), col(['31-Dec-25', '01-Feb-25']), col(['31 maj 2025', '1 okt. 2025', '5 juli 2025'])],
  [['date', D31, D1], ['date', D31, D1], ['date', D31, D1], ['date', day(2025, 5, 31), day(2025, 10, 1), day(2025, 7, 5)]]);
check('times: with seconds and without, T, am and pm, a zone (kept as written)', [col(['2025-12-31 14:30', '2025-02-01T08:00:05']), col(['12/31/2025 2:30 PM', '02/01/2025 12:05 am']), col(['2025-12-31T14:30:00Z', '2025-02-01T08:00:05+02:00'])],
  [['datetime', day(2025, 12, 31, 14, 30), day(2025, 2, 1, 8, 0, 5)], ['datetime', day(2025, 12, 31, 14, 30), day(2025, 2, 1, 0, 5)], ['datetime', day(2025, 12, 31, 14, 30), day(2025, 2, 1, 8, 0, 5)]]);
check('parts of a second', col(['2025-12-31 14:30:00.250'])[1], day(2025, 12, 31, 14, 30) + 250);
check('a day the calendar has not got makes the column no column of dates', [col(['2025-02-30', '2025-02-01'])[0], col(['31/04/2025', '01/02/2025'])[0], col(['2024-02-29'])[0], col(['2025-02-29'])[0]], ['text', 'text', 'date', 'text']);
check('the calendar: the days of each month, and leap years by their rule', ['31/01/2025', '32/01/2025', '30/04/2025', '31/04/2025', '29/02/2024', '29/02/2023', '29/02/2000', '29/02/1900'].map((x) => !Number.isNaN(R.date(x))), [true, false, true, false, true, false, true, false]);
check('the clock: to a minute before midnight, with a second put in, noon and midnight', ['23:59', '24:10', '23:60', '23:59:60', '23:59:61', '12:30 PM', '12:00 AM', '13:30 PM'].map((x) => { const v = R.date(`2025-02-01 ${x}`); return Number.isNaN(v) ? null : (v - D1) / 60000; }), [1439, null, null, 1440, null, 750, 0, null]);
check('years of two digits: 29 is 2029, and 30 is 1930', [R.date('25 Dec 29'), R.date('25 Dec 30')], [day(2029, 12, 25), day(1930, 12, 25)]);
check('0000-00-00 is a missing one', col(['2025-12-31', '0000-00-00']), ['date', D31, null]);
{
  const r = R.table('d,v\n01/02/2025,1\n03/04/2025,2');
  check('both orders possible: the column stays text, and the remarks say what to do', [kind(r.columns[0]), r.dates, r.remarks],
    ['text', null, ['column d: 01/02/2025 can be read as day, month, year or as month, day, year, so it stays text (Cols > Column Info makes dates of it)']]);
}
check('... unless another column of the table tells', read('d,e\n01/02/2025,31/12/2025\n03/04/2025,30/11/2025').d, ['date', D1, day(2025, 4, 3)]);
check('the order by choice', [read('d,v\n01/02/2025,1', { dates: 'dmy' }).d, read('d,v\n02/01/2025,1', { dates: 'mdy' }).d, read('d,v\n25-02-01,1', { dates: 'ymd' }).d], [['date', D1], ['date', D1], ['date', D1]]);
check('dates left as text by choice', read('d,v\n2025-12-31,1', { dates: 'text' }).d, ['text', '2025-12-31']);
check('an order chosen leaves a column written another way alone', read('d,v\n2025-12-31,1', { dates: 'dmy' }).d, ['date', D31]);
check('versions and numbers with points are no dates', [col(['1.2.3', '1.2.4'])[0], col(['10.5', '11.5'])[0], col(['1-2', '3-4'])[0]], ['text', 'number', 'text']);
check('one date by itself: read when it can be only one', [R.date('31/12/2025'), R.date('2025-12-31'), Number.isNaN(R.date('01/02/2025')), R.date('01/02/2025', 'mdy'), Number.isNaN(R.date('x')), Number.isNaN(R.date(null))], [D31, D31, true, day(2025, 1, 2), true, true]);

/* ---- times of day ------------------------------------------------------------------------------------------ */
const hm = (h, mi = 0, s = 0) => 3600 * h + 60 * mi + s;
const clock = (list, opts) => { const c = R.column(list, opts); return c && c.values ? [c.format, ...c.values] : c; };
const SHORT = { kind: 'time', short: true };
check('hours and minutes are seconds after midnight', clock(['08:30', '9:15', '23:59', '0:00', '24:00']), [SHORT, hm(8, 30), hm(9, 15), hm(23, 59), 0, hm(24)]);
check('... with seconds, and as many decimals of them as the texts have', [clock(['08:30:15', '09:00:00']), clock(['08:30:15.5', '09:00:00,25'])], [[{ kind: 'time', digits: 0 }, hm(8, 30, 15), hm(9)], [{ kind: 'time', digits: 2 }, hm(8, 30, 15.5), hm(9, 0, 0.25)]]);
check('... am and pm: noon and midnight', clock(['8:30 am', '12:00 PM', '12:00 a.m.', '11:59 p.m.']), [SHORT, hm(8, 30), hm(12), 0, hm(23, 59)]);
check('... a length of time, with its seconds: past 24 hours, before midnight', clock(['25:30:00', '-00:30:00', '−100:00:01', '+01:00:00']), [{ kind: 'time', digits: 0 }, hm(25, 30), -hm(0, 30), -hm(100, 0, 1), hm(1)]);
check('no times: too many minutes or seconds, the 13th hour of the afternoon, a sign without seconds, words, other numbers', ['08:60', '08:30:61', '13:30 pm', '0:30 am', '-08:30', '8h30', '08:30 x', '8:5', '12:345'].map((x) => R.column([x])), new Array(9).fill(null));
check('missing cells and marks for none', [clock(['08:30', '', 'NA', '-', '09:00']), R.column(['08:30', '-']).note], [[SHORT, hm(8, 30), null, null, null, hm(9)], '1 cell with - is missing']);
check('a time among numbers, dates or words is text', [R.column(['08:30', '5']), R.column(['5', '08:30']), R.column(['08:30', '2025-12-31']), R.column(['2025-12-31', '08:30']), R.column(['08:30', 'noon'])], new Array(5).fill(null));
check('1:10 and 2:30 alone may be hours and minutes, or minutes and seconds', clock(['1:10', '2:30']), { either: ['hm', 'ms'], of: 'times', sample: '1:10' });
check('... unless one cell of the column is a clock\'s', [clock(['1:10', '10:30'])[0], clock(['1:10', '2:30 pm'])[2], clock(['1:10', '2:30:00'])[1]], [SHORT, hm(14, 30), hm(1, 10)]);
check('45:30 is no hour of the day: either too, whatever stands beside it', clock(['12:15', '45:30']), { either: ['hm', 'ms'], of: 'times', sample: '45:30' });
check('... by choice', [clock(['1:10', '45:30'], { times: 'hm' }), clock(['1:10', '45:30'], { times: 'ms' })], [[SHORT, hm(1, 10), hm(45, 30)], [{ kind: 'time', digits: 0 }, 70, 45 * 60 + 30]]);
{
  const r = R.table('ratio;when\n1:10;08:30\n1:20;09:00\n1:50;10:15');
  check('a file: times in a column of their own, and what may be a ratio stays text, with a word on it', [cols(r), r.remarks],
    [{ ratio: ['text', '1:10', '1:20', '1:50'], when: ['time', hm(8, 30), hm(9), hm(10, 15)] }, ['column ratio: 1:10 can be read as hours and minutes or as minutes and seconds, so it stays text (Cols > Column Info makes times of it)']]);
}
check('dates and times left as texts by choice', read('d,t\n2025-12-31,08:30', { dates: 'text' }), { d: ['text', '2025-12-31'], t: ['text', '08:30'] });
check('a first row of times over times is data, and over numbers names (a column for each hour)', [cols(R.table('08:30\n09:00\n09:30')), names('site,08:00,12:00\na,1.5,2\nb,1,3')], [{ 'Column 1': ['time', hm(8, 30), hm(9), hm(9, 30)] }, ['site', '08:00', '12:00']]);
check('a row of units over times', names('t,v\nhh:mm,m\n08:30,1\n09:00,2'), ['t (hh:mm)', 'v (m)']);
check('one time a line is one column, with a decimal comma too', cols(R.table('t\n08:30:15,5\n08:30:16,5')), { t: ['time', hm(8, 30, 15.5), hm(8, 30, 16.5)] });
check('a log with blanks between its cells: the day and the time apart', read('date time v\n2025-12-31 08:30:00 1.5\n2025-12-31 08:31:00 2'), { date: ['date', D31, D31], time: ['time', hm(8, 30), hm(8, 31)], v: ['number', 1.5, 2] });
check('one time by itself: 8:30 is half past eight; 45:30 and a number are none', [R.time('8:30'), R.time(' 08:30:15,5 '), R.time('8:30 PM'), R.time('24:00'), ...['45:30', '24:30', '8.30', '830', '', null, 'x'].map((x) => Number.isNaN(R.time(x)))], [hm(8, 30), hm(8, 30, 15.5), hm(20, 30), 86400, ...new Array(7).fill(true)]);
{
  // what files get (SM.util.timeText) is read back as the same number
  const r = SM.util.rng('times');
  const v = [0, 30600, 30600.1 + 0.2, 1 / 3, -1800, 1e-9, 123456789.125, 0.1 + 0.2];
  for (let i = 0; i < 20000; i++) v.push((r.u() - 0.3) * 10 ** r.int(-9, 8));
  check('a time written with all its digits is read back as the same number', v.filter((x) => R.time(SM.util.timeText(x)) !== x), []);
}

/* ---- rows of a sheet --------------------------------------------------------------------------------------- */
const sheet = (rows, opts) => R.fromRows(rows, { sheet: true, decimal: 'each', ...opts });
{
  const r = sheet([['My table'], [], ['id', 'v', 'w'], ['1', '2.5', '1,5'], ['2', '3', '2,5'], [], ['Source: lab', '', '']]);
  check('a sheet: title and source rows aside, each column with its own decimal mark', [cols(r), r.skip, R.rowsNote(r.above), R.rowsNote(r.below)], [{ id: ['number', 1, 2], v: ['number', 2.5, 3], w: ['number', 1.5, 2.5] }, 2, 'My table', 'Source: lab']);
}
check('a table that starts at C3', [cols(sheet([[], [], ['', '', 'id', 'v'], ['', '', '1', '2'], ['', '', '3', '4']])), sheet([[], [], ['', '', 'id', 'v'], ['', '', '1', '2'], ['', '', '3', '4']]).places], [{ id: ['number', 1, 3], v: ['number', 2, 4] }, [2, 3]]);
check('one column, from row 3', cols(sheet([[], [], ['v'], ['1'], ['2']])), { v: ['number', 1, 2] });
{
  const r = sheet([['a', 'b'], ['1,234', '1'], ['5,678', '2']]);
  check('texts like 1,234 alone, in a sheet that says nothing of them, stay text; the remarks say so', [kind(r.columns[0]), r.remarks], ['text', ['column a: 1,234 can be read as 1234 or as 1.234, so it stays text (Cols > Column Info makes numbers of it)']]);
}
check('an empty row inside a sheet\'s table is a row', sheet([['a', 'b'], ['1', '2'], ['', ''], ['3', '4']]).columns[0].values.length, 3);
check('the rows above by choice, those under the table found all the same', cols(sheet([['x', 'y'], ['a', 'b'], ['1', '2'], ['', ''], ['Source', '']], { top: 1 })), { a: ['number', 1], b: ['number', 2] });

/* ---- a text column made numeric (Column Info) ------------------------------------------------------------------ */
const loose = (list, opts) => R.column(list, { loose: true, ...opts });
check('what is a number is read, what is none is missing and counted', (({ values, left }) => [[...values], left])(loose(['1,5', 'ca 2', '3', null, 'NA'])), [[1.5, null, 3, null, null], 1]);
check('codes are numbers when that is asked for', [...loose(['02139', '10001']).values], [2139, 10001]);
check('dates, where most of the cells are dates', (({ values, left, format, order: o }) => [[...values], left, format.kind, o])(loose(['31/12/2025', '01/02/2025', 'soon'])), [[D31, D1, null], 1, 'date', 'dmy']);
check('dates in two orders: both are offered, with a sample', loose(['01/02/2025', 'x']), { either: ['dmy', 'mdy'], of: 'dates', sample: '01/02/2025' });
check('... and read in the one chosen', [...loose(['01/02/2025', 'x'], { dates: 'mdy' }).values], [day(2025, 1, 2), null]);
check('1,234 alone: both are offered', [loose(['1,234', '5,678']), [...loose(['1,234', '5,678'], { decimal: 'comma' }).values]], [{ either: ['point', 'comma'], of: 'decimal', sample: '1,234' }, [1.234, 5.678]]);
check('times, where most of the cells are times', (({ values, left, format }) => [[...values], left, format])(loose(['08:30', '9:15', 'late', null, '5'])), [[30600, 33300, null, null, null], 2, { kind: 'time', short: true }]);
check('... in two ways: both are offered, and read in the one chosen', [loose(['1:10', '2:30', 'x']), [...loose(['1:10', '2:30', 'x'], { times: 'ms' }).values]], [{ either: ['hm', 'ms'], of: 'times', sample: '1:10' }, [70, 150, null]]);
check('... among dates, the kind that most are', [loose(['08:30', '2025-12-31', '2025-12-30']).format.kind, loose(['08:30', '09:30', '2025-12-30']).format.kind, loose(['08:30', '2025-12-30']).left], ['date', 'time', 1]);
check('nothing to read', [R.column(['a', 'b'], { loose: true }), R.column(['', null], { loose: true })], [null, null]);
{
  const t = new SM.Table({ name: 't', columns: [{ name: 'd', dataType: 'character', values: ['31/12/2025', '01/02/2025', null, 'x'] }, { name: 'n', dataType: 'character', values: ['1,5', '2,5', '999', null], missingCodes: ['999'] }] });
  const got = t.setType('d', { dataType: 'numeric', modelingType: 'continuous' });
  const d = t.col('d');
  check('SM.Table.setType makes dates of them, and says how many were none', [d.dataType, d.format, d.modelingType, [...d.values], got.left], ['numeric', { kind: 'date' }, 'continuous', [D31, D1, null, null], 1]);
  t.setType('d', { dataType: 'character' });
  check('... and back to text as they were shown', [d.dataType, d.format, d.values], ['character', null, ['2025-12-31', '2025-02-01', null, null]]);
  t.setMissingCodes('d', ['2025-02-01']);
  t.setValueLabels('d', [['2025-12-31', 'the last']]);
  t.setType('d', { dataType: 'numeric' });
  check('... a missing value code and a labelled value of a date go with it', [d.missingCodes, SM.table.labelPairs(d), [...d.values]], [[D1], [[D31, 'the last']], [D31, null, null, null]]);
  t.setType('d', { dataType: 'character' });
  check('... to text too', [d.missingCodes, SM.table.labelPairs(d), t.storedValues('d')], [['2025-02-01'], [['2025-12-31', 'the last']], ['2025-12-31', '2025-02-01', null, null]]);
  t.setType('n', { dataType: 'numeric' });
  check('a missing value code stays one', [[...t.col('n').values], t.col('n').missingCodes, t.stored(2, 'n')], [[1.5, 2.5, null, null], [999], 999]);
  const u = new SM.Table({ name: 'u', columns: [{ name: 'd', dataType: 'character', values: ['01/02/2025'] }] });
  check('dates in two orders change nothing until one is chosen', [u.setType('d', { dataType: 'numeric' }).either, u.col('d').dataType, u.setType('d', { dataType: 'numeric', dates: 'dmy' }).left, [...u.col('d').values]], [['dmy', 'mdy'], 'character', 0, [D1]]);
}

{
  const t = new SM.Table({ name: 't', columns: [{ name: 't', dataType: 'character', values: ['08:30', '9:15', '00:00', 'x', null], missingCodes: ['00:00'], valueLabels: { '9:15': 'late' } }] }), c = t.col('t');
  t.setType('t', { dataType: 'numeric', modelingType: 'continuous' });
  check('times, with their missing value code and their label', [c.dataType, c.format, [...c.values], t.storedValues('t').slice(0, 3), c.missingCodes, SM.table.labelPairs(c)],
    ['numeric', { kind: 'time', short: true }, [30600, 33300, null, null, null], [30600, 33300, 0], [0], [[33300, 'late']]]);
  t.setCell(0, 't', 30615);
  t.setCell(3, 't', -1800);
  t.setType('t', { dataType: 'character' });
  check('... and back to text as they were shown, with a plain minus sign', [c.dataType, c.format, t.storedValues('t'), c.missingCodes, SM.table.labelPairs(c)], ['character', null, ['08:30', '09:15', '00:00', '-00:30', null], ['00:00'], [['09:15', 'late']]]);
  const u = new SM.Table({ name: 'u', columns: [{ name: 't', dataType: 'character', values: ['1:10', '2:30'] }] });
  check('times in two ways change nothing until one is chosen', [u.setType('t', { dataType: 'numeric' }).either, u.col('t').dataType, u.setType('t', { dataType: 'numeric', times: 'ms' }).left, [...u.col('t').values]], [['hm', 'ms'], 'character', 0, [70, 150]]);
}

/* ---- nothing, and much ------------------------------------------------------------------------------------------------ */
check('no table', [fails(''), fails('\n\n'), fails('  \n ', {}), fails(null)], ['the file is empty', 'the file is empty', 'the file is empty', 'the file is empty']);
check('one line is a row of names, or of data', [cols(R.table('a,b')), cols(R.table('1,2'))], [{ a: ['text'], b: ['text'] }, { 'Column 1': ['number', 1], 'Column 2': ['number', 2] }]);
{
  const lines = ['id;when;x'];
  for (let i = 0; i < 200000; i++) lines.push(`${i};${1 + (i % 28)}/12/2025;${i % 7},5`);
  const r = R.table(lines.join('\r\n'));
  check('200,000 rows, whose order of day and month shows only in some', [r.columns.map(kind), r.columns[0].values.length, r.columns[2].values[3], r.dates], [['number', 'date', 'number'], 200000, 3.5, 'dmy']);
}

console.log(`\n${n - failed.length} of ${n} checks passed`);
if (failed.length) console.log(`failed:\n  ${failed.join('\n  ')}`);
process.exitCode = failed.length ? 1 : 0;
