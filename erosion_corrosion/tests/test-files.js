#!/usr/bin/env node
/* ==========================================================================
   THE FILES EROSION_CORROSION.HTML READS

   Every shape hydro data and sulphide values come in, as made-up files of a
   few holes whose numbers can be seen here. test-model.js proves the model,
   and reads the plain shapes and SKB's test case.

     tables      ec-tables.js   cells, lines and the sheets of a workbook
     connectflow ec-hydro.js    CSV and PTB: separators, what is missing, what
                                cannot be read, what is odd in a table
     darcytools  ec-hydro.js    the banner, both spellings of the headings,
                                units, near field, the particles, the padding
     excel       ec-hydro.js    tables on the sheets of a workbook
     zip         ec-hydro.js    a zip of realisations
     inflow      ec-hydro.js    the list of holes with much inflow
     sulphide    ec-hsdata.js   series of a workbook or a text, pasted values
     example     ec-example.js  the made-up layout
     results     ec-workbook.js a run out of a workbook of results: of the
                                Python port, the Excel model and this page
     against     ec-workbook.js its failure times against those of a run here

       node erosion_corrosion/tests/test-files.js [--verbose] [tables excel …]

   Exit status is 0 when every check passes.
   ========================================================================== */
'use strict';

const path = require('path');
const { check, same, near, says, refusal, refused, run } = require('./checks.js');
const { zip, Zip, workbook, fileOf } = require('./zip.js');
const books = require('./books.js');

const js = path.join(__dirname, '..', 'js');
const T = require(path.join(js, 'ec-tables.js'));
const H = require(path.join(js, 'ec-hydro.js'));
const S = require(path.join(js, 'ec-hsdata.js'));
const X = require(path.join(js, 'ec-example.js'));
const M = require(path.join(js, 'ec-model.js'));
const C = require(path.join(js, 'ec-case.js'));
const R = require(path.join(js, 'ec-results.js'));
const W = require(path.join(js, 'ec-workbook.js'));
T.use(Zip);

const PARTS = {};
const warned = (h, word) => h.warnings.some((w) => w.includes(word));
const noted = (h, word) => h.notes.some((w) => w.includes(word));

/* ======================================================================
   Cells, lines and sheets
   ====================================================================== */
PARTS.tables = async () => {
  same('numbers as programs write them', ['1.5', '1,5', '-2,5E-3', '1.0D-6', '1D3', ' 4.01E+02 ', 7].map(T.toNumber), [1.5, 1.5, -2.5e-3, 1e-6, 1000, 401, 7]);
  same('T and F, and blank, are 1 and 0', ['T', 'F', 'True', 'false', '', null].map(T.toNumber), [1, 0, 1, 0, 0, 0]);
  same('what is no number is NaN', ['nan', 'abc', '1,234.5', '-'].map(T.toNumber), [NaN, NaN, NaN, NaN]);
  same('a heading without its mark, its # and the space around it', ['\ufeffPOINT', '# POINT ', '"U0"', '  Qeq   (ECPM) '].map(T.cleanHeader), ['POINT', 'POINT', 'U0', 'Qeq (ECPM)']);
  same('separators', ['a,b;c,d', 'a;b;c', 'a\tb', 'a'].map(T.detectDelimiter).map(String), [',', ';', '\t', '/\\s+/']);
  same('and where a comma can be a decimal one', ['0,5;1,5;2,5', '0,5\t1,5', '0,5 1,5', '0.5,1.5', 'Site 1,Site 2', '0,5'].map(T.detectDelimiter).map(String), [';', '\t', '/\\s+/', ',', ',', ',']);
  same('a cell with the separator in quotes', T.splitLine('a,"b,c",d', ','), ['a', 'b,c', 'd']);
  same('columns set out with spaces, the first of them too', T.splitLine('   1  2.5\t x ', T.detectDelimiter(' a b')), ['1', '2.5', 'x']);

  const book = await T.workbook(workbook([['A & "B"', [['x', 1, true], ['', 2.5, false], [], ['å<ä', '', 3]]], ['Other', [['only']]]]));
  same('the sheets of a workbook, in the order of its tabs', book.names, ['A & "B"', 'Other']);
  same('its rows: numbers, texts, booleans, gaps kept, empty rows left out', await book.rows('A & "B"'), [['x', 1, 'TRUE'], ['', 2.5, 'FALSE'], ['å<ä', '', 3]]);
  same('a sheet that is not there has no rows', await book.rows('Nowhere'), []);
  same('as many rows as are asked for', (await book.rows('A & "B"', 2)).length, 2);
  same('the texts that its cells share', await book.texts(), ['x', 'å<ä', 'only']);
  // Text in the cell itself, in runs, with a reading aid; a formula's text; an element prefix
  const odd = await T.workbook(zip({
    'xl/workbook.xml': '<x:workbook><x:sheets><x:sheet name="S" r:id="r1"/></x:sheets></x:workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="r1" Target="/xl/worksheets/a.xml"/></Relationships>',
    'xl/worksheets/a.xml': '<x:worksheet><x:sheetData><x:row r="1"><x:c r="B1" t="inlineStr"><x:is><x:r><x:t>one </x:t></x:r><x:rPh><x:t>no</x:t></x:rPh><x:r><x:t>two&#33;&#x41;</x:t></x:r></x:is></x:c><x:c r="AA1" t="str"><x:f>A1</x:f><x:v>&lt;7</x:v></x:c></x:row></x:sheetData></x:worksheet>',
  }));
  const [r] = await odd.rows('S');
  same('text in runs, without its reading aid; a formula\'s text; columns past Z', [r.length, r[1], r[26]], [27, 'one two!A', '<7']);
  says('a file that is no zip is refused', await refused(() => T.workbook(Buffer.from('not a zip at all'))), 'cannot be unpacked');
  says('a zip that is no workbook is refused', await refused(() => T.workbook(zip({ 'a.txt': 'x' }))), 'not an Excel workbook');
  says('and one without the list of where its sheets are', await refused(() => T.workbook(zip({ 'xl/workbook.xml': '<workbook/>' }))), 'not an Excel workbook');
};

/* ======================================================================
   ConnectFlow
   ====================================================================== */
const HEAD = ['POINT', 'OKFLAG', 'U0', 'QEQ', 'TW', 'F', 'TRAPP', 'FPC', 'EFPC', 'FLEN'];
const HOLES = [
  [1, 0, 0.0012, 1.5e-4, 120.5, 1.25e6, 1e-4, 0, 0, 55.5],
  [2, 1, 0.034, 2.5e-3, 0, 0, 2.5e-4, 1, 0, 230],
  [3, 0, 0, 0, 0, 0, 0, 0, 6, 0],
];
const text = (delim, mark = '.', head = HEAD, rows = HOLES) => [head.join(delim), ...rows.map((r) => r.map((x) => String(x).replace('.', mark)).join(delim))].join('\n');

PARTS.connectflow = async () => {
  const plain = H.parseText(text(','), 'a.csv');
  same('the ten columns', H.COLUMNS.map((c) => plain[c][1]), [1, 0.034, 2.5e-3, 0, 0, 2.5e-4, 1, 0, 230]);
  same('nothing odd in it, and no hole on an inflow list yet', [plain.warnings, plain.meta.flowing, Array.from(plain.inflowReject)], [[], 2, [0, 0, 0]]);
  const places = [...HEAD, 'XS', 'YS', 'ZS', 'T0'];
  const wide = HOLES.map((r, i) => [...r, 10 * i, 5, -450, 2000]);
  const all = H.parseText(text(',', '.', places, wide), 'a.csv');
  const turn = (r, k) => [...r.slice(k), ...r.slice(0, k)];
  same('the columns in any order', places.map((_, k) => H.parseText(text(',', '.', turn(places, k), wide.map((r) => turn(r, k))), 'a.csv')).filter((t) => !H.same(t, all) || !t.x || t.x[2] !== 20 || !t.meta.facts || t.warnings.length).length, 0);
  for (const [name, t] of [['semicolons and decimal commas', text(';', ',')], ['tabs', text('\t')], ['spaces', text('  ')], ['quotes', text(',').replace(/[^,\n]+/g, '"$&"')], ['a Mac\'s old line ends', text(',').replace(/\n/g, '\r')], ['a byte-order mark and a last empty line', `\ufeff${text(',')}\r\n,,,,,,,,,\n`], ['headings in lower case', text(',').replace(/^.*/, (l) => l.toLowerCase())]]) {
    check(`the same table with ${name}`, H.same(plain, H.parseText(t, 'b.csv')));
  }
  const named = (...names) => H.parseText(text(',', '.', HEAD, HOLES.map((r, i) => [names[i], ...r.slice(1)])), 'a.csv').id;
  same('position numbers are whole however they are written, other names as they are', [...named('4.010000000E+02', '7.0', 'DA1-3'), ...named('7.50', '12345678901234567890', '-2')], [401, 7, 'DA1-3', '7.50', '12345678901234567890', -2]);
  same('without position numbers the holes are numbered', H.parseText(text(',', '.', HEAD.slice(1), HOLES.map((r) => r.slice(1))), 'a.csv').id, [1, 2, 3]);
  check('two tables are the same by their numbers and the names of their holes', !H.same(plain, H.parseText(text(',', '.', HEAD, HOLES.slice(0, 2)), 'a.csv')) && !H.same(plain, H.parseText(text(',').replace(/^2,/m, '9,'), 'a.csv')) && !H.same(plain, H.parseText(text(',').replace('230', '231'), 'a.csv')));
  const both = H.parseText(text(',', '.', [...HEAD, 'V'], HOLES.map((r) => [...r, 9])), 'a.csv');
  check('beside a U0, a velocity is not used', both.velocityIsDirect === false && H.same(plain, both));
  for (const [name, t] of [['lines of words', `Exported by nobody, 2026\n\n${text(',')}`], ['remarks', `# exported by nobody\n# ${text(',')}`], ['a title over columns set out with spaces', `The layout\n${text('  ')}`]]) check(`the header is found under ${name}`, H.same(plain, H.parseText(t, 'a.csv')));

  // a path that is not given is not 0
  const nan = H.parseText(text(',').replace('120.5,1250000', 'nan,').replace(/^2,1,0.034,0.0025,0,0/m, '2,1,0.034,0.0025,NaN,NaN'), 'a.csv');
  same('a travel time and a resistance of nan or blank are not given', [nan.tw[0], nan.f[0], nan.tw[1], nan.f[2]], [NaN, NaN, NaN, 0]);
  same('and that is nothing to warn of', nan.warnings, []);
  const words = H.parseText(text(',').replace('0.034', 'n/a').replace(',230', ',?'), 'a.csv');
  says('other values that are no numbers are counted', words.warnings.join(' '), /^2 values in U0 and FLEN could not be read as a number and were taken as zero\.$/);
  same('and are nought', [words.u0[1], words.flen[1]], [0, 0]);
  const cut = H.parseText(`${text(',').replace(',7,\n', ',7\n')}\n4,0,0.001,1e-4\n5,0,0.002\nend\n`, 'a.csv');
  same('lines cut short are told, and a word by itself is no hole', [cut.n, cut.trapp[3], cut.warnings], [5, 0, ['2 lines had fewer values than the header has columns: those not there were taken as blank.']]);
  const few = H.parseText('POINT,U0,TRAPP\n1,0.001,1e-4\n', 'few.csv');
  says('what is lost with each column that is not there', few.warnings.join(' '), 'No OKFLAG, QEQ, FPC, EFPC and FLEN in the file', 'every hole is taken to have a path', 'FPC rejects nothing', 'No TW and F in the file: left empty');
  check('and its tw and F are not given', Number.isNaN(few.tw[0]) && Number.isNaN(few.f[0]));
  says('without U0 or the aperture it is no hydro table, and the header is quoted', refusal(() => H.parseText('A,B,U0\n1,2,3\n', 'x.csv')), 'no column called TRAPP', '(A, B, U0)');
  const strange = (n) => refusal(() => H.parseText(`${Array.from({ length: n }, (_, i) => `C${i}`).join(',')}\n1\n`, 'x.csv'));
  says('of a long header the first twelve', strange(13), 'C10, C11, …)');
  says('and all of a shorter one', strange(12), 'C10, C11)');
  says('a file without a row of holes', refusal(() => H.parseText(`${HEAD.join(',')}\n`, 'x.csv')), 'no deposition holes');
  says('an empty file', refusal(() => H.parseText('\n\n', 'x.csv')), 'nothing in it');

  const dup = H.parseText(text(',').replace(/^2,/m, '1,').replace('0.0012', '-0.0012'), 'a.csv');
  check('a hole that is there twice, and one below zero', warned(dup, '1 duplicate hole ID') && warned(dup, '1 hole has a negative U0'), dup.warnings.join(' '));
  check('two of them', warned(H.parseText(text(',').replace('0.0012', '-0.0012').replace('2.5e-4', '-1').replace('0.00025', '-1'), 'a.csv'), '2 holes have a negative U0 or aperture.'));
  same('an open fracture where nothing flows does not flow, nor does a flow without one', H.parseText(text(',', '.', HEAD, [...HOLES, [4, 0, 0, 0, 0, 0, 1e-4, 0, 0, 5], [5, 0, 0.1, 0, 0, 0, 0, 0, 0, 5]]), 'a.csv').meta.flowing, 2);
  check('no flowing fracture at all', warned(H.parseText(text(',', '.', HEAD, [HOLES[2]]), 'a.csv'), 'No hole has a flowing fracture'));
  same('Q2 and Q3 in the name are told, Q1 and Q123 are not', ['layout_Q2_r1.ptb', 'x-Q3.csv', 'layout_Q1_r1.ptb', 'r1_Q123.csv', 'Q2025.csv'].map((n) => warned(H.parseText(text(','), n), 'the model is for Q1')), [true, true, false, false, false]);

  says('and where they come from', ['x_Q2.csv', 'x_Q3.csv'].map((n) => H.parseText(text(','), n).warnings.join()).join(' '), 'Q2, the path from the excavation-damaged zone', 'Q3, the path from the deposition tunnel');

  same('coordinates', [Array.from(all.x), all.y[1], all.z[2]], [[0, 10, 20], 5, -450]);
  same('when the particles were released', all.meta.facts, [['Particles released (T0)', '2,000 yr']]);
  const released = (...t0) => H.parseText(text(',', '.', places, wide.map((r, i) => [...r.slice(0, -1), t0[i]])), 'a.csv').meta.facts;
  same('which is not told when it is not one time for all, or none', [released(2000, 3000, 2000), released(0, 0, 0)], [undefined, undefined]);
  says('nor of a file without a row', refusal(() => H.parseText(`${places.join(',')}\n`, 'x.csv')), 'no deposition holes');
  check('without all three there is no map', plain.x === null);
  same('a hole whose coordinates are blank is nowhere, not at 0', H.parseText('POINT,U0,TRAPP,XS,YS,ZS\n1,1,1,5,6,7\n2,1,1,,,\n', 'a.csv').x, [5, NaN]);

  // PTB: a header in a comment, a short line, a remark, the counts above
  const ptb = (lines, banner = '# PARAMETER TABLE FILE FROM CONNECTFLOW\n') => `${banner}# ${HEAD.join('   ')}\n${lines.join('\n')}\n`;
  const three = HOLES.map((r) => `  ${r.join('   ')}`);
  const p = H.parseText(ptb(['@ a remark', ...three, '4 0 1']), 'a.ptb');
  check('a PTB is the same table', H.same(plain, p) && p.format === 'ConnectFlow PTB');
  check('and says how many lines were cut short', warned(p, '1 line had fewer numbers than the header has columns, and was left out.'), p.warnings.join(' '));
  const less = H.parseText(ptb([...three, '4 0 1e-3 1e-4 5 6 7 8', '5 0 1e-3 1e-4 5 6 7', '6 0']), 'a.ptb');
  same('a line may be two numbers short, and no more', [less.n, less.trapp[3], less.warnings], [4, 7, ['2 lines had fewer numbers than the header has columns, and were left out.']]);
  check('a remark that names a column is not the header, and one with a comma no table', H.same(plain, H.parseText(ptb(['# POINT is the number of the position', '@ some, and more', ...three]), 'a.ptb')));
  check('a PTB without its banner', H.same(plain, H.parseText(ptb(three, '# something else\n'), 'a.ptb')));
  check('comments above a CSV whose header has a # too', H.same(plain, H.parseText(`# ${text(',')}`, 'a.csv')));
  says('a PTB without a header', refusal(() => H.parseText('# PARAMETER TABLE FILE FROM CONNECTFLOW\n1 2 3\n', 'a.ptb')), 'No column header');
};

/* ======================================================================
   DarcyTools
   ====================================================================== */
const BANNER = ['### PERFORMANCE MEASURES ###', '# Steady state', '- Project : Made up', '- Data Source : nobody\'s model', '- Collection Zone : top', '# 2000 AD', 'Total DHs : 6', 'DHs intersected by fractures/ZFMs : 3', '#### Generated On', '- 2026-01-02 03:04', ''];
const DHEAD = 'Name,CG-x [m],CG-y [m],CG-z [m],Collected,ZFMC,FPC,EFPC-5,Aperture [m],Utot [m/year],Qeq (ECPM) [m3/year],tw [year],F [year/m]';
/** Three holes; the particles of DH-1 are not together, and its first never came up. */
const DROWS = [
  'DH-1,10,20,-450,F,T,T,T,1e-4,3.2,1e-4,,',
  'DH-2,16,20,-450,T,T,F,T,2e-4,1.1,2e-4,50,5e5',
  'DH-1,10,20,-450,T,T,T,T,1e-4,3.2,1e-4,600,6e6',
  'DH-1,10,20,-450,T,T,T,T,1e-4,3.2,1e-4,100,1e6',
  'DH-1,10,20,-450,T,T,T,T,1e-4,3.2,1e-4,200,2e6',
  'DH-3,22,20,-450,T,F,T,F,3e-4,0.5,3e-4,70,7e5',
];
const darcy = (head = DHEAD, rows = DROWS, banner = BANNER) => [...banner, head, ...rows].join('\n');

PARTS.darcytools = async () => {
  const h = H.parseText(darcy(), 'pm.csv');
  same('format, holes, size of the layout by its banner', [h.format, h.n, h.meta.holesInFile, h.meta.padded, h.meta.totalFromFile], ['DarcyTools dtpm', 6, 3, 3, 6]);
  same('what the banner says', h.meta.facts, [['Project', 'Made up'], ['Data', 'nobody\'s model'], ['Particles collected at', 'top'], ['Time', '2000 AD'], ['Holes cut by fractures or zones', '3'], ['Written', '2026-01-02 03:04']]);
  same('the flags: FPC, zone, neighbours, path', [Array.from(h.fpc.slice(0, 3)), Array.from(h.efpc.slice(0, 3)), Array.from(h.okflag.slice(0, 3))], [[0, 1, 2], [0, 0, 5], [1, 0, 0]]);
  same('Utot is the velocity, in the place of U0', [h.velocityIsDirect, h.u0[0], h.trapp[2], h.qeq[1]], [true, 3.2, 3e-4, 2e-4]);
  same('coordinates; none of the padding, nor a path', [h.x[2], h.z[0], h.x[4], h.tw[4], h.f[4]], [22, -450, NaN, NaN, NaN]);
  same('how many of the holes flow, and particles a hole on average', [h.meta.flowing, h.meta.perHole], [3, 2]);
  const bannerOf = (lines) => H.parseText(darcy(DHEAD, DROWS, lines), 'pm.csv').meta.facts.map((f) => f[0]);
  same('a banner that does not say when it was written', [bannerOf(BANNER.slice(0, 8)), bannerOf(['Total DHs : 6', '#### Generated On'])], [['Project', 'Data', 'Particles collected at', 'Time', 'Holes cut by fractures or zones'], []]);
  check('the name of the file is looked at here too', warned(H.parseText(darcy(), 'pm_Q3.csv'), 'The name says Q3'));
  check('a line with nothing between its commas is no hole', H.same(h, H.parseText(darcy(DHEAD, [...DROWS, DHEAD.replace(/[^,]+/g, '')]), 'pm.csv')));
  check('Name can be the first heading of a ConnectFlow table too', H.parseText(text(',').replace('POINT', 'Name'), 'a.csv').format === 'ConnectFlow CSV');
  check('what is always so is a note, what is doubtful a warning', noted(h, 'No fracture length (FLEN)') && noted(h, '3 holes in the file, padded with 3 empty holes to the 6 of the layout.') && !warned(h, 'padded'), JSON.stringify([h.notes, h.warnings]));
  check('the hole whose first particle never came up, though another did', warned(h, '1 hole without tw and F, since the first particle never reached the surface.') && h.meta.another === 1, h.warnings.join(' '));
  check('misspelt headings mean the same', H.same(h, H.parseText(darcy(DHEAD.replace('Collected', 'Collceted').replace('ZFMC', 'ZMFC')), 'pm.csv')));
  for (const d of [';', '\t']) check(`and so does ${d === ';' ? 'a semicolon' : 'a tab'} between the columns`, H.same(h, H.parseText([...BANNER, DHEAD.replace(/,/g, d), ...DROWS.map((r) => r.replace(/,/g, d))].join('\n'), 'pm.csv')));
  same('EFPC-4 in the heading is four holes, and EFPC five', ['EFPC-4', 'EFPC'].map((e) => H.parseText(darcy(DHEAD.replace('EFPC-5', e)), 'pm.csv').efpc[2]), [4, 5]);

  // units
  const litres = H.parseText(darcy(DHEAD.replace('[m3/year]', '[liter/year]')), 'pm.csv');
  same('litres a year are a thousandth', litres.qeq[1], 2e-7);
  check('and are told', warned(litres, 'Qeq is in liter/year in the file'));
  const mm = H.parseText(darcy(DHEAD.replace('Aperture [m]', 'Aperture [mm]').replace('tw [year]', 'tw [day]')), 'pm.csv');
  same('an aperture in mm, a time in days', [mm.trapp[0], mm.tw[1]], [1e-7, 50 / 365]);
  const furlong = H.parseText(darcy(DHEAD.replace('Utot [m/year]', 'Utot [furlong/year]')), 'pm.csv');
  check('a unit it does not know is told, and taken as the usual one', warned(furlong, 'Utot [furlong/year]: a unit the page does not know, taken as m/year.') && furlong.u0[0] === 3.2);
  check('and so are numbers without a unit, which is nothing to tell', H.same(h, H.parseText(darcy(DHEAD.replace(/(Utot|\(ECPM\)|tw|F) \[[^\]]*\]/g, '$1')), 'pm.csv')) && !H.parseText(darcy(DHEAD.replace(/(Utot|\(ECPM\)|tw|F) \[[^\]]*\]/g, '$1')), 'pm.csv').warnings.some((w) => /unit/.test(w)));
  const units = { 'Qeq (ECPM) [m3/year]': [(t) => t.qeq[1] / 2e-4, { 'm³/year': 1, 'liter/year': 1e-3, 'litre/year': 1e-3, 'l/year': 1e-3, 'dm3/year': 1e-3 }], 'Utot [m/year]': [(t) => t.u0[1] / 1.1, { 'mm/year': 1e-3, 'm/s': 31536000 }], 'Aperture [m]': [(t) => t.trapp[1] / 2e-4, { mm: 1e-3, 'µm': 1e-6 }], 'tw [year]': [(t) => t.tw[1] / 50, { years: 1, yr: 1, day: 1 / 365, days: 1 / 365 }], 'F [year/m]': [(t) => t.f[1] / 5e5, { 'years/m': 1, 'yr/m': 1 }] };
  for (const [heading, [got, list]] of Object.entries(units)) same(`each unit of ${heading}`, Object.keys(list).map((u) => got(H.parseText(darcy(DHEAD.replace(heading, heading.replace(/\[.*/, `[${u}]`))), 'pm.csv'))), Object.values(list));

  // the particles
  const of = (particles) => { const k = H.arrange(h, { particles }); return [k.okflag[0], k.tw[0], k.f[0], k.tw[1], k.meta.pathless]; };
  same('the first particle', of('first'), [1, NaN, NaN, 50, 1]);
  same('the first that reaches the surface', of('first-valid'), [0, 600, 6e6, 50, 0]);
  same('the one of lowest F', of('min'), [0, 100, 1e6, 50, 0]);
  same('the first of two with the same', H.arrange(H.parseText(`${DHEAD}\n${['7,1e5', '8,1e5', '9,2e5'].map((end) => `DH-1,1,2,-450,T,T,T,T,1e-4,3,1e-4,${end}`).join('\n')}\n`, 'pm.csv'), { particles: 'min' }).tw[0], 7);
  same('the median and the mean of those that came up', [of('median'), of('mean')], [[0, 200, 2e6, 50, 0], [0, 300, 3e6, 50, 0]]);
  const lost = H.parseText(darcy(DHEAD, DROWS.map((r) => r.replace(/^(DH-1,.*?-450,)[TF](.*),[^,]*,[^,]*$/, '$1F$2,,'))), 'pm.csv', { particles: 'min' });
  same('no particle came up: no path, whichever is asked for', [lost.okflag[0], lost.f[0], lost.meta.pathless, lost.meta.another], [1, NaN, 1, 0]);
  check('and that is what is told', warned(lost, 'since no particle reached the surface.'), lost.warnings.join(' '));
  same('an even number of particles has the middle of two', H.arrange(H.parseText(darcy(DHEAD, DROWS.filter((r) => !r.endsWith(',6e6'))), 'pm.csv'), { particles: 'median' }).f[0], 1.5e6);

  // the size of the layout
  const size = (text2, totalHoles) => { const k = H.parseText(text2, 'pm.csv', { totalHoles }); return [k.n, k.warnings.some((w) => /layout size/.test(w))]; };
  const none = darcy(DHEAD, DROWS, []);
  same('the size given goes before the banner\'s', size(darcy(), 10), [10, false]);
  same('one less than the holes is not used, and told', [size(darcy(), 2), size(none, 2)], [[6, true], [3, true]]);
  same('as many as the holes is a size too, and nothing to tell', [size(darcy(), 3), size(none, 3)], [[3, false], [3, false]]);
  same('neither given nor in the file: the holes there are, and told', size(none, 0), [3, true]);
  for (const opts of [{ particles: 'min', totalHoles: 9 }, { particles: 'mean' }, { totalHoles: 7, w: 3 }]) check(`arranged again is the same as read again: ${JSON.stringify(opts)}`, H.same(H.arrange(h, opts), H.parseText(darcy(), 'pm.csv', opts)));
  check('any other table is left as it is', (() => { const c = H.parseText(text(','), 'a.csv'); return H.arrange(c, { particles: 'min' }) === c; })());

  // near field, and columns that are missing
  const near2 = H.parseText(darcy('Name,Collected,ZFMC,FPC,EFPC-5,Aperture [m],Utot [m/year],Qeq (ECPM) [m3/year]', ['DH-1,T,T,T,T,1e-4,3.2,1e-4']), 'nf.csv');
  check('a near-field table has no paths, and says it once', Number.isNaN(near2.f[0]) && near2.warnings.filter((w) => /tw and F/.test(w)).length === 1 && warned(near2, 'near-field'), near2.warnings.join(' '));
  const one = (heading) => { const cut2 = (l) => l.split(',').filter((_, i) => i !== DHEAD.split(',').indexOf(heading)).join(','); return H.parseText([...BANNER, cut2(DHEAD), ...DROWS.map(cut2)].join('\n'), 'pm.csv'); };
  const [noTw, noF, noQeq] = ['tw [year]', 'F [year/m]', 'Qeq (ECPM) [m3/year]'].map(one);
  check('one of tw and F by itself', warned(noTw, 'No tw in the file: left empty in the failure table.') && noTw.f[1] === 5e5 && Number.isNaN(noTw.tw[1]) && warned(noF, 'No F in the file: left empty') && Number.isNaN(noF.f[1]) && noF.meta.pathless === 0 && ![noTw, noF].some((t) => warned(t, 'near-field')), JSON.stringify([noTw.warnings, noF.warnings]));
  check('no Qeq', warned(noQeq, 'No Qeq (ECPM) in the file: the plot of Qeq is empty.') && noQeq.qeq[1] === 0);
  const holed = H.parseText(darcy(DHEAD, DROWS.map((r) => r.replace('2e-4,1.1,', 'nan,?,').replace('3e-4,0.5,', '3e-4,-,'))), 'pm.csv');
  same('cells of a hole that are no numbers are counted, and are nought', [holed.u0[1], holed.trapp[1], holed.u0[2], holed.warnings.filter((w) => /could not be read/.test(w))], [0, 0, 0, ['3 values in Aperture [m] and Utot [m/year] could not be read as a number and were taken as zero.']]);
  check('flags that are not there are told', warned(H.parseText(darcy(DHEAD.replace('ZFMC', 'Zone').replace('Collected', 'Arrived')), 'pm.csv'), 'No Collected and ZFMC in the file: every hole is taken to have a path to the surface and holes in deformation zones are not told apart.'));

  // the older kind, where U0 and the aperture are worked out
  const old = 'Name,CG-x,CG-y,CG-z,Number of fractures in contact with Deposition hole,iFPC,iEFPC,Porosity (ECPM),U [m/year],Qeq (ECPM) [m3/year],tw [year],F [year/m]\nDH-1,1,2,3,2,-59,0,1e-5,3e-5,1e-4,100,1e6\nDH-2,1,2,3,0,0,7,0,0,0,,\n';
  const o = H.parseText(old, 'old.csv', { totalHoles: 2, w: 4 });
  same('the older kind: aperture by the porosity, U0 by 8/w', [o.format, o.trapp[0], o.trapp[1], o.u0[0], o.fpc[0], o.efpc[1], o.velocityIsDirect], ['DarcyTools CSV', 4e-5, 0, 6e-5, 59, 7, false]);
  same('with one fracture, and a flow in mm a year', (() => { const t = H.parseText(old.replace('\nDH-1,1,2,3,2,', '\nDH-1,1,2,3,1,').replace('U [m/year]', 'U [mm/year]'), 'old.csv', { totalHoles: 2, w: 4 }); return [t.trapp[0], t.u0[0]]; })(), [8e-5, 6e-8]);
  check('and what is lost without its columns', warned(H.parseText(old.replace('iFPC', 'a').replace('iEFPC', 'b'), 'old.csv'), 'No iFPC and iEFPC in the file: FPC rejects nothing and EFPC rejects nothing.'));
  check('and says so, with the w in force', noted(o, 'U0 as 8/w × U, w = 4 m'));
  same('another w without the file', H.arrange(o, { w: 5 }).u0[0], 3e-5 * 8 / 5);

  // saved and read again
  for (const [name, t] of [['a velocity', h], ['a Darcy flux', H.arrange(o, { w: 5, totalHoles: 4 })]]) {
    const back = H.parseText(H.toCsv(t), 'saved.csv');
    check(`a table with ${name} saved as CSV is read as the same`, back.velocityIsDirect === t.velocityIsDirect && back.n === t.n && H.same({ ...back, id: t.id }, t) && back.warnings.length === 0, back.warnings.join(' '));
    same('at the same places, the padding at none', ['x', 'y', 'z'].map((c) => back[c]), ['x', 'y', 'z'].map((c) => t[c]));
    const p = { ...M.defaults(), okFlagFiltering: false };
    same('and gives the same answer', M.evaluate(back, S.HS_FORSMARK, p).key.meanFailedCorrected, M.evaluate(t, S.HS_FORSMARK, p).key.meanFailedCorrected);
  }
};

/* ======================================================================
   Excel
   ====================================================================== */
const sheet = [HEAD, ...HOLES];
PARTS.excel = async () => {
  const plain = H.parseText(text(','), 'a.csv');
  const load = (sheets, opts) => H.loadAll(fileOf('book.xlsx', workbook(sheets)), opts);
  const one = await load([['About', [['Some words'], [1, 2, 3]]], ['Hydro', [['A remark above'], ...sheet]]]);
  check('the one table of a workbook has the name of the file', one.length === 1 && one[0].name === 'book.xlsx' && H.same(one[0], plain) && one[0].format === 'ConnectFlow table (Excel)');
  same('and is looked over like that of any other file', [one[0].meta.flowing, one[0].warnings], [plain.meta.flowing, plain.warnings]);
  const two = await load([['r1', sheet], ['r2', [HEAD, ...HOLES.slice(0, 2)]], ['Notes', [['x']]]]);
  same('two tables have the names of their sheets', two.map((t) => [t.name, t.n]), [['book.xlsx [r1]', 3], ['book.xlsx [r2]', 2]]);
  const cells = (l) => l.split(',').map((c) => (c !== '' && Number.isFinite(Number(c)) ? Number(c) : c));
  const [d] = await load([['PM', [...BANNER.map((l) => [l]), cells(DHEAD), ...DROWS.map(cells)]]]);
  check('a DarcyTools table with its banner', d.format === 'DarcyTools table (Excel)' && H.same(d, H.parseText(darcy(), 'pm.csv')) && d.meta.facts.length === 6, JSON.stringify(d.meta));
  same('is of the same kind and name when it is arranged again', [H.arrange(d, { particles: 'min' }).format, H.arrange(d, { particles: 'min' }).name], ['DarcyTools table (Excel)', 'book.xlsx']);
  same('sheets with some of the same headings are passed over', (await load([['Fractures', [['ID', 'Aperture'], [1, 1e-4]]], ['Flow', [['ID', 'U0'], [1, 1e-4]]], ['Lengths', [['Name', 'Length [m]'], ['DH-1', 5]]], ['Names', [['Name', 'Aperture'], ['DH-1', 1e-4]]], ['Hydro', sheet]])).map((t) => t.name), ['book.xlsx']);
  says('the results of a run are no hydro data, and say what they were made with', await refused(() => load([['Case Settings', [['Parameter', 'Value'], ['Hydro data', 'C:\\runs\\layout_Q1.csv']]], ['Failure Data', sheet]])), 'the results of a run, not hydro data: that run used layout_Q1.csv.');
  same('also when they do not say it', await refused(() => load([['Case Settings', [['Parameter', 'Value']]], ['Failure Data', sheet]])), 'the results of a run, not hydro data.');
  says('a workbook without a table, and its sheets', await refused(() => load([['Notes', [['x']]], ['More', [[1]]]])), 'no sheet has a hydro header', 'Notes and More');
  says('a damaged file', await refused(() => H.loadAll(fileOf('book.xlsx', 'PK but no more'))), 'cannot be unpacked');
  says('an .xls of the old kind', await refused(() => H.loadAll(fileOf('book.xls', 'x'))), 'save it as .xlsx');
};

/* ======================================================================
   A zip
   ====================================================================== */
PARTS.zip = async () => {
  const load = (files, stored) => H.loadAll(fileOf('all.zip', zip(files, stored)));
  const list = await load({ 'set/r10.csv': text(','), 'set/r2.csv': text(';', ','), 'set/': '', 'set/r1.xlsx': workbook([['H', sheet]]), '__MACOSX/set/._r2.csv': 'x', 'set/.hidden.csv': 'x', 'set/readme.md': 'x', 'junk.txt': 'a b c\n1 2 3' }, ['set/r2.csv']);
  same('every table of a zip, r2 before r10, hidden files left alone', list.map((t) => t.name), ['r1.xlsx', 'r2.csv', 'r10.csv']);
  check('all as they are', list.every((t) => H.same(t, list[0])));
  check('what could not be read is told, and why', warned(list[0], 'Not read from all.zip: junk.txt: Not a hydro table'), list[0].warnings.join(' '));
  says('nothing that can be read: the first reason', await refused(() => load({ 'a.csv': 'A,B\n1,2' })), 'a.csv: Not a hydro table');
  says('no table in it at all', await refused(() => load({ 'a.md': 'x' })), 'there is no table in the zip');
};

/* ======================================================================
   The inflow list
   ====================================================================== */
PARTS.inflow = async () => {
  const ids = (t) => [...H.parseInflowList(t)];
  same('one a line, several a line, remarks', ids('# holes\n12\n13, 14;15\n\n16\t17 18'), ['12', '13', '14', '15', '16', '17', '18']);
  same('with a flag: 1 is in, 0 is out', ids('12,1\n13,0\n14 1\n15 0.0'), ['12', '14']);
  same('numbers as ConnectFlow writes them are the same holes', ids('4.010000000E+02\n7.0'), ['401', '7']);
  const h = H.parseText(text(','), 'a.csv');
  same('marked in a table, and unmarked again', [H.applyInflowList(h, new Set(['2', '3', '99'])), Array.from(h.inflowReject), H.applyInflowList(h, null), Array.from(h.inflowReject)], [2, [0, 1, 1], 0, [0, 0, 0]]);
  same('by name in a DarcyTools table', H.applyInflowList(H.parseText(darcy(), 'pm.csv'), H.parseInflowList('DH-3\nDH-9')), 1);
};

/* ======================================================================
   Sulphide
   ====================================================================== */
PARTS.sulphide = async () => {
  const pasted = (t, unit) => { const c = S.parseCustom(t, unit); return [Array.from(c.values), c.dropped]; };
  same('pasted values, highest first, words left out and counted', pasted('1e-6 abc 3,5e-6\n2·10⁻⁶; 0 -1'), [[3.5e-6, 2e-6, 1e-6], 3]);
  same('a comma between values', pasted('0.001,0.002, 0.003'), [[0.003, 0.002, 0.001], 0]);
  same('in millimoles, micromoles, and mg/L of sulphur', [pasted('2', 'mM')[0][0], pasted('2', 'µM')[0][0], pasted('32.066', 'mg/L')[0][0]], [2e-3, 2e-6, 1e-3]);
  check('and not a last digit beside it', pasted('0.09', 'mM')[0][0] === 9e-5 && pasted('0.07', 'mM')[0][0] === 7e-5 && pasted('2.3', 'µM')[0][0] === 2.3e-6, [pasted('0.09', 'mM')[0][0], pasted('0.07', 'mM')[0][0], pasted('2.3', 'µM')[0][0]]);
  same('the percentiles the table is cut at, as typed', ['50 90 99 99.9', '90; 99,9', '99, 95, 95', '95\t99', '0.5'].map(S.percentiles), [[50, 90, 99, 99.9], [90, 99.9], [95, 99], [95, 99], [0.5]]);
  same('  and what are none', ['1 2 3 4 5', '100', '0 50', '-1', '95 x', '', ' '].map(S.percentiles), Array(7).fill(null));
  same('the unit a heading names', ['mean_mmol', 'HS [mM]', 'Sulphide (mg/L)', 'x (µM)', 'x (umol/L)', 'c [mol/dm3]', 'HS (M)', 'p95', 'depth (mm)', 'a_b'].map(S.unitOfHeading), ['mM', 'mM', 'mg/L', 'µM', 'µM', 'M', 'M', null, null, null]);

  // The quantiles of the generated tables, from the closed forms worked out in
  // another program: 1.3486e-6 is mean / sqrt(1 + (std / mean)²) + shift.
  const made = (kind, n) => Array.from(S.generic({ kind, n }));
  const close = (label, got, want) => check(label, got.length === want.length && got.every((x, i) => Math.abs(x / want[i] - 1) < 1e-8), `${got} vs ${want}`);
  close('the middle of a shifted lognormal', made('shifted-lognormal', 1), [1.348601796557358e-6]);
  close('and its quartiles, which two values are', made('shifted-lognormal', 2), [4.277982187671997e-6, 4.830276192570941e-7]);
  close('three values of a log10-normal: at a sixth, a half and five sixths', made('log10-normal', 3), [6.608745013734911e-6, 1.593785972060933e-6, 3.8436249536924615e-7]);
  same('never fewer than one, nor more than 200,000', [made('log10-normal', 0).length, S.generic({ n: 1e9 }).length], [1, 200000]);

  const of = (rows, name) => S.seriesOf(rows, name).map((s) => [s.name, s.unit, Array.from(s.values), s.dropped]);
  same('a column is a series; row numbers, probabilities and samples are not', of([['#', 'Sample', 'cdf', 'HS low', 'HS high'], [1, 7, 0.1, 1e-6, 2e-6], [2, 9, 0.5, 3e-6, 4e-6], [3, 11, 0.9, 5e-6, 6e-6]]), [['HS low', 'M', [5e-6, 3e-6, 1e-6], 0], ['HS high', 'M', [6e-6, 4e-6, 2e-6], 0]]);
  same('nor is a column that counts, whatever it is called', of([['k', 'HS'], [1, 1e-6], [2, 3e-6], [3, 2e-6]]).map((s) => s[0]), ['HS']);
  same('two numbers in a row do not count yet, nor do round numbers, nor steps of one between others', of([['two', 'tens', 'halves'], [1, 10, 1.5], [2, 20, 2.5], ['', 30, 3.5]]).map((s) => s[0]), ['two', 'tens', 'halves']);
  same('a blank cell is no word left out, and nought is', of([['HS', 'Z'], [1e-6, 5e-6], ['', 0], [3e-6, 6e-6]]).map((s) => [s[0], s[2].length, s[3]]), [['HS', 2, 0], ['Z', 2, 1]]);
  same('a column without a heading beside those with one is none', of([['HS', ''], [1e-6, 5e-6], [2e-6, 6e-6]]).map((s) => s[0]), ['HS']);
  same('blank cells between the heading and its numbers', of([['HS', 'Z'], ['', ' '], [1e-6, 5e-6]]).map((s) => s[0]), ['HS', 'Z']);
  same('and above numbers without a heading', of([['', ''], [1e-6, 5e-6]]).map((s) => s[0]), ['column 1', 'column 2']);
  same('one number and one below the detection limit are a series still', of([['HS'], [1e-6], ['<0.02']]).map((s) => s.slice(2)), [[[1e-6], 1]]);
  same('the same in another unit beside it is left out', of([['p5', 'p5_mmol'], [1e-6, 1e-3], [2e-6, 2e-3]]).map((s) => s[0]), ['p5']);
  same('and another beside it is not', of([['p5', 'p5_new', 'q (mM)'], [1e-6, 1e-3, 1], [2e-6, 2e-3, 2]]).map((s) => s[0]), ['p5', 'p5_new', 'q (mM)']);
  same('alone it counts, in its unit', of([['p5_mmol'], [1e-3], [2e-3]]).map((s) => s.slice(1, 3)), [['mM', [2e-6, 1e-6]]]);
  same('below the detection limit is left out and counted', of([['HS (mg/L)'], [0.32066], ['<0.02'], [3.2066]]), [['HS (mg/L)', 'mg/L', [1e-4, 1e-5], 1]]);
  same('its numbers are kept as they are, beside those in mol/L', S.seriesOf([['HS (mM)'], [0.07], [0.09]]).map((s) => [Array.from(s.given), Array.from(s.values)]), [[[0.09, 0.07], [9e-5, 7e-5]]]);
  same('a column with more words than numbers is none', of([['Remark'], ['a'], [3], ['b'], ['c']]), []);
  same('names that say little have the sheet\'s with them', of([['mean', 'site A'], [1e-6, 2e-6], [3e-6, 4e-6]], 'Glacial').map((s) => s[0]), ['Glacial: mean', 'site A']);
  same('without a heading a column has its number', of([[1e-6, 2e-6], [3e-6, 4e-6]]).map((s) => s[0]), ['column 1', 'column 2']);

  const names = async (name, content) => (await S.loadSeries(fileOf(name, content))).map((s) => [s.name, s.values.length]);
  same('the series of a workbook, one that is there twice given once', await names('hs.xlsx', workbook([['A', [['p5', 'site'], [1e-6, 5e-6], [2e-6, 6e-6]]], ['B', [['p5', 'site'], [3e-6, 5e-6], [4e-6, 6e-6]]]])), [['A: p5', 2], ['site', 2], ['B: p5', 2]]);
  same('two of one name on two sheets', await names('hs.xlsx', workbook([['A', [['site'], [1e-6]]], ['B', [['site'], [2e-6]]]])), [['site', 1], ['site (sheet B)', 1]]);
  same('three of one name on one sheet, and one more on another: each has a name of its own', await names('hs.xlsx', workbook([['A', [['site', 'site', 'site'], [1e-6, 2e-6, 3e-6]]], ['B', [['site', 'site'], [4e-6, 5e-6]]]])), [['site', 1], ['site (2)', 1], ['site (3)', 1], ['site (sheet B)', 1], ['site (sheet B) (2)', 1]]);
  same('the only sheet of a file has the name of the file', await names('Glacial.xlsx', workbook([['Blad1', [['mean'], [1e-6], [3e-6]]]])), [['Glacial: mean', 2]]);
  same('of a text table', await names('hs.csv', 'cdf;HS one;HS two\n0,1;1e-6;2e-6\n0,9;3e-6;4e-6\n'), [['hs: HS one', 2], ['hs: HS two', 2]]);
  same('one number a line under a heading of two words', await names('list.txt', '# a remark\nHS (mM)\n0.001\n0.002\n0.0005\n'), [['list: HS (mM)', 3]]);
  same('also when there is a comma in it', await names('list.txt', 'Sulphide, low (mM)\n0.001\n0.002\n'), [['list: Sulphide, low (mM)', 2]]);
  const read = async (content) => (await S.loadSeries(fileOf('list.csv', content))).map((s) => [s.name, s.unit, Array.from(s.given)]);
  same('one number a line with a decimal comma', await read('0,001\n0,004\n0,002\n'), [['list', 'M', [0.004, 0.002, 0.001]]]);
  same('also under a heading with a comma', await read('Sulphide, low (mM)\n0,001\n<0,02\n0,002\n'), [['list: Sulphide, low (mM)', 'mM', [0.002, 0.001]]]);
  same('but not where the heading has two names', await read('No,Site\n1,3e-6\n2,2e-6\n3,5e-6\n'), [['Site', 'M', [5e-6, 3e-6, 2e-6]]]);
  same('and a file of one number', await read('0,5'), [['list', 'M', [0.5]]]);
  same('decimal commas with semicolons between', await read('0,001;0,003\n0,002;0,004\n'), [['list: column 1', 'M', [0.002, 0.001]], ['list: column 2', 'M', [0.004, 0.003]]]);
  same('numbers on one line are one series', [await names('list.txt', '1e-6 3e-6 2.5e-6\n'), await names('list.csv', 'Site A;0,001;0,002;0,004')], [[['list', 3]], [['Site A', 3]]]);
  same('numbers and nothing else have the name of the file', await names('list.txt', '1e-6\n3e-6\n2.5e-6\n'), [['list', 3]]);
  says('a file without a number', await refused(() => S.loadSeries(fileOf('x.txt', 'nothing here'))), 'no column of positive numbers');
  says('and one without anything', await refused(() => S.loadSeries(fileOf('x.txt', ''))), 'no column of positive numbers');
  same('0.01 mol/L is as much as passes without a remark', [S.remarks([0.01]).length, S.remarks([0.0101, 1e-6]).length], [0, 1]);
  check('ten times what groundwater has is remarked on, with what it is in mg/L', S.remarks([0.02]).length === 1 && S.remarks([0.02])[0].includes('641.3 mg/L') && S.remarks([1e-4]).length === 0, S.remarks([0.02])[0]);
};

/* ======================================================================
   The made-up layout
   ====================================================================== */
PARTS.example = async () => {
  const a = X.make(1);
  check('the same number gives the same layout, another number another', H.same(a, X.make(1)) && !H.same(a, X.make(2)));
  // how many holes have a number in a column, and the sum of them: whoever changes the layout changes these
  const sums = [...H.COLUMNS, 'x', 'y', 'z'].map((c) => { const v = Array.from(a[c]).filter((x) => x !== 0); return [c, v.length, Number(v.reduce((s, x) => s + Math.abs(x), 0).toPrecision(9))]; });
  same('the first is always this one', sums, [['okflag', 51, 51], ['u0', 1645, 0.65510445], ['qeq', 1645, 0.393825582], ['tw', 1645, 531413.022], ['f', 1645, 14867083700], ['trapp', 1645, 0.238247472], ['fpc', 552, 770], ['efpc', 987, 3912], ['flen', 1645, 433270.91], ['x', 5850, 4680000], ['y', 6000, 1512000], ['z', 6000, 2700000]]);
  same('and says which it is', [a.name, a.format, a.meta.madeUp, X.make(3).meta.madeUp], ['Made-up layout r1', 'Made-up layout', 1, 3]);
  check('6,000 holes, each with a place and a number of its own', a.n === 6000 && new Set(a.id).size === 6000 && new Set(a.id.map((_, i) => `${a.x[i]} ${a.y[i]}`)).size === 6000);
  check('it says that it is made up, and warns of nothing', noted(a, 'Made up by this page') && a.warnings.length === 0, a.warnings.join(' '));
  let sound = true;
  for (let i = 0; i < a.n; i++) {
    const cut = a.trapp[i] > 0;
    if ([a.u0[i], a.qeq[i], a.tw[i], a.f[i], a.flen[i]].some((x) => (x > 0) !== cut)) sound = false;
    if (!cut && (a.fpc[i] || a.efpc[i] || a.okflag[i])) sound = false;
    if (a.efpc[i] === 1 || (a.fpc[i] === 2) !== (a.flen[i] === 1000)) sound = false;
  }
  check('a hole has all its numbers or none; zones are the long ones; neighbours are two at least', sound);
  // neighbours in a tunnel with the same length have the same fracture; the zones are all of one length
  let pairs = 0; let agree = 0;
  for (let i = 1; i < a.n; i++) if (a.efpc[i] && a.efpc[i - 1] && a.fpc[i] < 2 && a.flen[i] === a.flen[i - 1] && a.x[i] === a.x[i - 1] && Math.abs(a.y[i] - a.y[i - 1]) === 6) { pairs++; if (a.efpc[i] === a.efpc[i - 1]) agree++; }
  check('neighbours cut by the same fracture count the same number of holes', pairs > 50 && agree === pairs, `${agree} of ${pairs}`);
  const p = M.defaults();
  const r = M.evaluateMany([1, 2, 3].map((k) => X.make(k)), S.HS_FORSMARK, p);
  const bits = new Set(r.results.flatMap((x) => Array.from(x.columns.rejectBits)));
  check('FPC, EFPC and T/L each reject some of its holes', [1, 2, 8].every((b) => [...bits].some((x) => x & b)), [...bits].join());
  check('a few canisters fail, and not most', r.summary.meanFailedCorrected.mean > 0.2 && r.summary.meanFailedCorrected.mean < 10 && r.summary.nReject.mean > 100 && r.summary.nReject.mean < 1500, `${r.summary.meanFailedCorrected.mean}, ${r.summary.nReject.mean} rejected`);
  near('T/L and the aperture hang together: δ = 0.5·√T', a.trapp[a.trapp.findIndex((x) => x > 0)] ** 2 * 4, r.results[0].columns.transmissivity[a.trapp.findIndex((x) => x > 0)], 1e-9);
  check('saved as CSV and read again it is the same', H.same(a, H.parseText(H.toCsv(a), 'made.csv')));
};

/* ======================================================================
   A run out of a workbook of results
   ====================================================================== */
const layouts = [1, 2, 3].map((k) => { const t = X.make(k); t.name = `site_r${k}.csv`; return t; });
/** A run of the page's engine, with what the makers of books.js need. */
function runOf(set = {}, rest = {}, tables = layouts) {
  const kase = { ...C.fresh(), ...rest, hydroFiles: tables.map((t) => t.name) };
  Object.assign(kase.params, set);
  const sulphide = C.sulphide(kase);
  return { model: M, out: M.evaluateMany(tables, sulphide.values, kase.params), tables, names: kase.hydroFiles, kase, sulphide, label: 'A case' };
}
const load = (sheets, name = 'Case 7.xlsx') => W.load(fileOf(name, workbook(sheets)));
/** What each setting can be that is not its default. */
function otherwise() {
  const out = {};
  for (const d of M.PARAMS) {
    const tries = d.type === 'bool' ? [!d.def] : d.type === 'select' ? d.options.map((o) => (Array.isArray(o) ? o[0] : o)).filter((o) => o !== d.def) : d.type === 'int' ? [d.def + 1] : [0.8, 1.2].map((x) => Number((x * d.def).toPrecision(9)));
    out[d.key] = tries.find((x) => !C.check(d.key, x));
  }
  return out;
}
const OUTPUTS = ['nTot', 'nReject', 'earliestFailure', 'earliestAdvection', 'nFailedHighestHs', 'meanFailedCorrected', 'meanFailed1e5Corrected', 'nAdvAtLim', 'nAdv1e5'];
const least = (m) => OUTPUTS.map((k) => [k, m[k].min, m[k].mean, m[k].max, m[k].n]);
const years = require(path.join(js, 'ec-text.js')).fmtYears;
const differs = (r, run) => C.differences(run.kase, r.kase).map((d) => d.key);

PARTS.results = async () => {
  const run = runOf();
  const { summary, table } = run.out;
  const curve = R.history(run, 150).nFail;
  check('the run these are of has something of everything', table.length > 50 && OUTPUTS.every((k) => summary[k].mean > 0 && (k === 'nTot' || summary[k].max > summary[k].min)), JSON.stringify(least(summary)));
  const makers = { 'the Python port': () => books.python(run), 'the Excel model': () => books.excel(run), 'this page': () => R.workbook(run), 'this page as it was at first': () => books.before(run) };
  for (const [who, make] of Object.entries(makers)) {
    const r = await load(make());
    same(`${who}: the name, the realisations, the time, the sulphide`, [r.name, r.kase.name, r.n, r.tLim, r.sulphide, r.kase.hydroFiles], ['Case 7', 'Case 7', 3, 1e6, 'HSForsmark', run.names]);
    same(`${who}: the case is the one it was made with`, [differs(r, run), r.notes, r.unlisted], [who === 'the Python port' ? ['totalHoles'] : [], [], []]);
    same(`${who}: the key outputs over the realisations`, least(r.m), least(summary));
    same(`${who}: its failure times`, [Array.from(r.rows.t), r.rows.id, Array.from(r.rows.of)], [table.map((x) => x.tFail), table.map((x) => String(x.id)), table.map((x) => x.dfn - 1)]);
    check(`${who}: the corrected mean against time is the page's own`, r.curve.x.length > 50 && r.curve.x.every((x, i) => x === curve.x[i]) && r.curve.y.every((y, i) => Math.abs(y - curve.mean[i]) <= 1e-12 * curve.mean[curve.mean.length - 1]), `${r.curve.x.length} points`);
    const one = await load({ 'the Python port': books.python, 'the Excel model': books.excel, 'this page': R.workbook, 'this page as it was at first': books.before }[who](runOf({ buffModel: 'Amphos2025' }, {}, [layouts[1]])));
    same(`${who}: of one realisation`, [one.n, one.kase.hydroFiles, one.kase.params.buffModel], [1, ['site_r2.csv'], 'Amphos2025']);
  }

  // every setting, each other than its default
  const others = otherwise();
  const all = { ...run, kase: { ...run.kase, params: others } };
  check('there is another value for each of the settings', M.PARAMS.every((d) => others[d.key] !== undefined && others[d.key] !== d.def), M.PARAMS.filter((d) => others[d.key] === undefined).map((d) => d.key).join());
  const untold = async (sheets) => { const r = await load(sheets); return [C.differences(all.kase, r.kase).map((d) => d.key), r.unlisted]; };
  same('the port tells all settings but the ones it has no name for', await untold(books.python(all)), [['cubicRefAperture', 'alphaDeg', 'plugLength', 'nCanisters', 'secPerYear', 'totalHoles'], []]);
  same('this page tells every one', [await untold(R.workbook(all)), await untold(books.before(all))], [[[], []], [[], []]]);
  const [lost, missing] = await untold(books.excel({ ...all, kase: { ...all.kase, params: { ...others, secPerYear: 31536000 } } }));
  same('the Excel model those that its sheets have', [lost, missing], [['transmissivityLaw', 'cubicRefAperture', 'hCan', 'plugLength', 'dE', 'ep', 'erfInv', 'flowFactor', 'channelingFactor', 'nCanisters', 'secPerYear'].sort((a, b) => M.PARAMS.findIndex((d) => d.key === a) - M.PARAMS.findIndex((d) => d.key === b)), []]);
  const early = await load(books.python(all, { parameters: false }));
  const told = M.PARAMS.map((d) => d.key).filter((k) => early.kase.params[k] === others[k]);
  check('the port\'s first version tells the settings of its first sheet', told.length === 22 && early.unlisted.length === 34 && !early.unlisted.some((k) => told.includes(k)), `${told.length} told, ${early.unlisted.length} not`);
  says('and how many are not told is said, with the first of them', W.untold(early.unlisted), '34 settings are not in the workbook and are at their defaults here: ', 'Buffer loss for advection, Fraction of time dilute', 'more.');
  same('of several, one, and none', [['dCan', 'fHS', 'rCan', 'rhoCu'], ['dCan', 'fHS', 'rCan'], ['dCan', 'fHS'], ['dCan'], []].map(W.untold), [
    '4 settings are not in the workbook and are at their defaults here: Copper thickness, dCan, Stoichiometric factor, fHS and 2 more.', '3 settings are not in the workbook and are at their defaults here: Copper thickness, dCan, Stoichiometric factor, fHS and Canister radius, rCan.',
    '2 settings are not in the workbook and are at their defaults here: Copper thickness, dCan and Stoichiometric factor, fHS.', '1 setting is not in the workbook and is at its default here: Copper thickness, dCan.', '']);

  // the port's own ways
  const port = (o, r = run) => load(books.python(r, o));
  same('A25 is what the port calls Amphos2025, and TRUE can be a 1', [(await port({ parameters: false, more: [['Buffer loss model', 'A25']] }, all)).kase.params.buffModel, (await load([['Case Settings', [['Buffer Model', 'A25'], ['Initial advection', 1], ['Flow averaging', 'no'], ['FPC filtering', 'maybe']]], ['Out r1', [['Total number of positions', 5]]]])).kase.params].map((p) => (typeof p === 'string' ? p : [p.buffModel, p.initialAdvection, p.averageFlow, p.fpcFiltering])), [others.buffModel === 'A25' ? 'Amphos2025' : others.buffModel, ['Amphos2025', true, false, true]]);
  const twice = await port({ parameters: false, more: [['Averaging factor', 77], ['MBuffAdv [kg]', ''], ['', 5], ['(m)', 5], ['MBuffAdv [kg]', 900], ['MBuffAdv [kg]', 800]] });
  same('of a name that is there twice the first with a value; what has no name is no setting', C.differences(run.kase, twice.kase).map((d) => [d.key, d.b]), [['mBuffAdv', '900 kg'], ['totalHoles', C.differences(run.kase, twice.kase).pop().b]]);
  same('a setting the page does not have is told by name, and what the port has for itself is not', (await port({ more: [['c_na', 5], ['hs_generic_n', 100]] })).notes, ['Not known here, and left out: c_na.']);
  const unused = await port({ more: [['hs_generic_mean', 5e-6], ['hs_generic_std', 2e-5]] });
  same('  such as the numbers of a generated distribution that it did not use', [unused.sulphide, unused.notes], ['HSForsmark', []]);
  const generic = runOf({}, { hs: { ...C.fresh().hs, table: 'generic', generic: { ...S.GENERIC_DEFAULTS, mean: 5e-6, std: 2e-5, shift: 2e-7, n: 300 } } });
  const g = await port({ more: [['hs_generic_mean', 5e-6], ['hs_generic_std', 2e-5], ['hs_generic_shift', 2e-7], ['hs_generic_n', 300]] }, { ...generic, sulphide: { ...generic.sulphide, name: 'HSGeneric' } });
  same('a generated distribution is the same one here', [differs(g, generic), g.kase.hs.generic, g.notes], [['totalHoles'], generic.kase.hs.generic, ['HSGeneric was drawn at random there. Here it is the quantiles of the same distribution.']]);
  const named = await port({}, { ...run, sulphide: { ...run.sulphide, name: 'AN10k' }, kase: { ...run.kase, hs: { ...run.kase.hs, table: 'file', file: { name: 'AN10k', from: 'CDF.xlsx', values: [] } } } });
  same('of a series of a file its name and the file\'s', [named.sulphide, named.kase.hs.table, named.kase.hs.file.name, named.kase.hs.file.from, named.kase.hs.file.values.length], ['AN10k', 'file', 'AN10k', 'CDF.xlsx', 0]);
  same('hydro files without where they lay', [(await port({ path: '//server/M/hydro data/' })).kase.hydroFiles, (await port({ path: 'C:\\data\\' })).kase.hydroFiles], [run.names, run.names]);
  const inflow = 'High inflow filtering was on, and the list of its holes is not in the file: open that.';
  same('high inflow without its list', [(await port({}, runOf({ highFlowFiltering: true }))).notes, (await load(books.excel(runOf({ highFlowFiltering: true })))).notes, (await port({ parameters: false }, runOf({ highFlowFiltering: true }))).notes], [[inflow], [inflow], [inflow]]);
  const darcy = async (more, names) => { const r = await port({ more }, names ? { ...run, names } : run); return [r.kase.particles, r.kase.totalHoles, r.notes.length, r.plain]; };
  same('the particle of a hole, and how many holes there are, which a table of DarcyTools does not tell', [await darcy([['dtpm_part_aggr', 'Min'], ['dtpm_part_sel', 'First']]), await darcy([['dtpm_part_aggr', 'First_valid']]), await darcy([['dtpm_part_aggr', 'None']]), await darcy([['dtpm_part_sel', 'All']]), await darcy([], ['a.ptb', 'b.ptb', 'c.ptb'])],
    [['min', '6000', 0, false], ['first-valid', '6000', 0, false], ['first', '6000', 0, false], ['first', '', 1, false], ['first', '', 0, true]]);
  same('a file of ConnectFlow has no particles to choose from', await darcy([['dtpm_part_aggr', 'Min'], ['dtpm_part_sel', 'All']], ['a.ptb', 'b.ptb', 'c.ptb']), ['first', '', 0, true]);

  // what never happens, and an assessment of 100,000 years
  const never = runOf({ dCan: 3 });
  const n = await Promise.all([books.python(never), books.excel(never), R.workbook(never), books.before(never)].map((s) => load(s)));
  same('no failure: no time of one, 0 canisters, and a curve at 0', n.map((r) => [r.m.earliestFailure, r.m.meanFailedCorrected.mean, r.rows.t.length, r.curve.y.every((y) => y === 0), r.curve.x.length > 0]), Array(4).fill([{ min: null, mean: null, max: null, n: 0 }, 0, 0, true, true]));
  const half = runOf({}, {}, [layouts[0], { ...layouts[1], u0: layouts[1].u0.map(() => 1e-9) }]);
  const { curve: both } = await load(books.python(half));
  same('one realisation in which nothing fails: the curve is the mean of both', [half.out.results.map((r) => r.failures.length > 0), both.x.length > 50, Math.abs(both.y.pop() / half.out.summary.meanFailedCorrected.mean - 1) < 1e-12], [[true, false], true, true]);
  const under = books.python(run); under[1][1].unshift(['tFail filtering limit', 1e6], ['', 'tFail', 'in years']);
  same('a failure table under other rows, some with its words', Array.from((await load(under)).rows.t), table.map((x) => x.tFail));
  const short = runOf({ tFailFilteringLim: 1e5 });
  const s = await Promise.all([books.python(short), books.excel(short), R.workbook(short), books.before(short)].map((x) => load(x)));
  same('an assessment of 100,000 years, whose counts have one label twice', s.map((r) => [r.tLim, least(r.m)]), Array(4).fill([1e5, least(short.out.summary)]));
  const cut = books.python(run); cut[1][1].splice(1);
  same('a workbook without its failure times has its numbers, and no curve', (({ m, curve: c, rows }) => [m.meanFailedCorrected.mean, c.x.length, rows.t.length])(await load(cut)), [summary.meanFailedCorrected.mean, 0, 0]);

  const single = runOf({}, {}, [layouts[1]]);
  const few = await Promise.all([1, 0].map((n) => { const b = books.python(single); b[1][1].splice(n + 1); return load(b); }));
  same('one failure time is enough for a curve', few.map((r) => [r.rows.t.length, r.curve.x.length > 0]), [[1, true], [0, false]]);

  // the Excel model's own ways
  same('its hydro data, a sheet of another workbook', (await load(books.excel(run, { book: 'Sheet1' }))).kase.hydroFiles, run.names);
  const mixed = await Promise.all([0, 1, 2].map((which) => load(books.excel(run, { other: (j) => ({ ...run.kase.params, dCan: j === which ? 0.03 : 0.047 }) }))));
  same('realisations that have not the same settings', mixed.map((r) => [r.kase.params.dCan, r.notes]), [0.03, 0.047, 0.047].map((x) => [x, ['Its realisations do not have the same settings: the case is that of the first.']]));

  // this page's
  const own = runOf({}, { particles: 'median', totalHoles: '7000', inflow: { name: 'holes.txt', ids: ['3', '5'] }, hs: { ...C.fresh().hs, table: 'file', file: { name: 'B', from: 'b.xlsx', values: Float64Array.of(3e-5, 2e-5, 1e-6) } } });
  for (const t of own.tables) t.base = { n: t.n };                // as one of DarcyTools
  const back = await load(R.workbook(own));
  for (const t of own.tables) delete t.base;
  same('of this page the values of the sulphide too, the particle, and the layout', [back.sulphide, Array.from(back.kase.hs.file.values), back.kase.hs.file.from, back.kase.particles, back.kase.totalHoles, back.plain], ['B', [3e-5, 2e-5, 1e-6], 'Case 7.xlsx', 'median', '7000', false]);
  same('of tables without particles nothing of them', [(await load(R.workbook(run))).plain, (await load(books.before(run))).plain, (await load(books.excel(run))).plain], [true, true, true]);
  says('and that a list of holes is needed', back.notes.join(' '), 'holes.txt', 'open it');

  // and what is none
  same('a hydro table, sulphide values, a sheet of settings alone: no run', await Promise.all([[['Sheet1', [['ID', 'U0', 'TRAPP'], [1, 0.1, 1e-4]]]], [['HS', [['A'], [1e-5]]]], [['Case Settings', [['Parameter', 'Value']]]], [['Info', [['Input to transport calculations']]]], []].map((x) => load(x))), [null, null, null, null, null]);
  says('what is no workbook', await refused(() => W.load(fileOf('x.xlsx', 'nothing'))), /./);
};

PARTS.against = async () => {
  const run = runOf();
  const { table } = run.out;
  const holes = new Set(table.map((r) => `${r.dfn} ${r.id}`)).size;
  const of = async (sheets, here = run) => W.against(await load(sheets), here);
  const said = async (sheets, here = run) => { const a = await of(sheets, here); return a && [W.agrees(a), W.verdict(a)]; };
  /** The port's workbook of the run with its failure table changed. */
  const changed = (f, r = run) => { const b = books.python(r); const sheet = b.find(([name]) => name === 'Failure Data')[1]; f(sheet); return b; };

  const a = await of(books.python(run));
  same('the same run: all holes, all times, no difference', a, { holes, same: holes, times: table.length, worst: 0, first: null, pathless: 0 });
  same('is said so', [await said(books.python(run)), await said(books.excel(run)), await said(R.workbook(run)), await said(books.before(run))], Array(4).fill([true, `All ${table.length} failure times in the file are the same here, to all digits.`]));
  const other = { ...run, names: [run.names[2], run.names[0], run.names[1]], tables: [2, 0, 1].map((j) => run.tables[j]) };
  other.out = M.evaluateMany(other.tables, run.sulphide.values, run.kase.params);
  other.kase = { ...run.kase, hydroFiles: other.names };
  same('the realisations in another order', await said(books.python(other)), [true, `All ${table.length} failure times in the file are the same here, to all digits.`]);
  same('files that go by the same name but for what comes after the point, or the letters\' size', await said(books.python({ ...run, names: ['SITE_r1.ptb', 'site_r2', 'site_r3.csv.zip'] })), [true, `All ${table.length} failure times in the file are the same here, to all digits.`]);

  same('the failure times in another order', await said(changed((rows) => { rows.push(...rows.splice(1).reverse()); })), [true, `All ${table.length} failure times in the file are the same here, to all digits.`]);

  // digits
  const off = (by) => said(changed((rows) => { rows[5][3] *= 1 + by; }));
  same('to so many digits', [await off(3e-13), await off(4e-8)], [[true, `All ${table.length} failure times in the file are the same here, to 12 digits.`], [true, `All ${table.length} failure times in the file are the same here, to 7 digits.`]]);
  const first = (k) => table.filter((r) => r.dfn === table[k].dfn && r.id === table[k].id).map((r) => r.tFail).sort((x, y) => x - y);
  const k = table.findIndex((r) => table.filter((q) => q.dfn === r.dfn && q.id === r.id).length === 1);
  const id = table[k].id;
  const most = `Of the ${holes} holes that fail in the file or here, ${holes - 1} have the same failure times in both. Hole ${id} `;
  same('a time that is another', await said(changed((rows) => { rows[k + 1][3] *= 1.01; })), [false, `${most}fails first after ${years(first(k)[0] * 1.01)} years in the file and ${years(first(k)[0])} here.`]);
  same('a hole that is not in the file', await said(changed((rows) => { rows.splice(k + 1, 1); })), [false, `${most}fails here and not in the file.`]);
  same('a time too many', await said(changed((rows) => { rows.push(rows[k + 1]); })), [false, `${most}has 2 failure times in the file and 1 here.`]);
  same('a hole that fails in the file alone', await said(changed((rows) => { rows.push([1, 999999, 1, 5e5, 1, 1, 1]); })), [false, `Of the ${holes + 1} holes that fail in the file or here, ${holes} have the same failure times in both. Hole 999999 fails in the file and not here.`]);
  same('the realisation counts: a time of the second is none of the first', (await of(changed((rows) => { rows[k + 1][2] = (rows[k + 1][2] % 3) + 1; }))).holes, holes + 1);

  // runs that are not of one case
  const wrong = async (sheets, here = run) => (await of(sheets, here)) === null;
  check('other settings, sulphide, or data: nothing is said', await wrong(books.python(runOf({ dCan: 0.03 }))) && await wrong(books.python(runOf({}, { hs: { ...C.fresh().hs, table: 'HSLaxemar' } }))) && await wrong(books.python({ ...run, names: ['a.csv', 'b.csv', 'c.csv'] }))
    && await wrong(books.python(runOf({}, {}, layouts.slice(0, 2)))) && await wrong(books.python({ ...run, names: [run.names[0], run.names[0], run.names[1]] })) && await wrong(books.python({ ...run, names: [...run.names.slice(0, 2), 'c.csv'] })));
  const least = books.python(run, { more: [['dtpm_part_aggr', 'Min']] });
  const whole = await of(least);
  for (const t of run.tables) t.base = { n: t.n };                // as of DarcyTools
  const chosen = await wrong(least);
  for (const t of run.tables) delete t.base;
  check('nor of another particle of a hole, where there are any to choose from', whole.same === holes && chosen);
  const mine = { ...run, sulphide: { ...run.sulphide, name: 'AN' }, kase: { ...run.kase, hs: { ...run.kase.hs, table: 'file', file: { name: 'AN', from: 'there.xlsx', values: run.sulphide.values } } } };
  const theirs = { ...mine, kase: { ...mine.kase, hs: { ...mine.kase.hs, file: { name: 'AN', from: 'here.xlsx', values: [] } } } };
  check('the same series out of another file is the same', (await of(books.python(theirs), mine)).same === holes);
  const larger = await load(books.python(run)); larger.m.nTot.mean = 7000;
  same('layouts of other sizes', [W.against(larger, run), W.agrees({ positions: [7000, 6000] }), W.verdict({ positions: [7000, 6000] })], [{ positions: [7000, 6000] }, false, 'The file has 7,000 positions, the run here 6,000.']);

  // DarcyTools: the port numbers its holes by the alphabet
  const names = X.make(1); names.name = 'site.dtpm'; names.id = Array.from(names.id, (_, i) => (names.trapp[i] ? `DH-${i + 1}` : ''));
  const darcy = runOf({}, {}, [names]);
  const order = [...names.id].filter(Boolean).sort();
  same('holes by their places in the alphabet', await said(books.python(darcy, { ids: (x) => order.indexOf(x) + 1 }), darcy), [true, `All ${darcy.out.table.length} failure times in the file are the same here, to all digits.`]);
  same('and by their names', await said(books.python(darcy), darcy), [true, `All ${darcy.out.table.length} failure times in the file are the same here, to all digits.`]);

  // holes without a path to the surface, which the port leaves out of its table
  const lost = runOf({ okFlagFiltering: false }, {}, [X.make(2)]);
  const gone = [...new Set(lost.out.table.map((r) => r.id))];
  const without = (m) => { const t = X.make(2); t.name = 'site.dtpm'; for (const x of gone.slice(0, m)) { const i = t.id.indexOf(x); t.tw[i] = NaN; t.f[i] = NaN; } return runOf({ okFlagFiltering: false }, {}, [t]); };
  const port = (r) => changed((rows) => { for (let i = rows.length - 1; i > 0; i--) if (rows[i][4] === '' || Number.isNaN(rows[i][4])) rows.splice(i, 1); }, r);
  const [one, two] = [without(1), without(2)];
  const left = (m) => lost.out.table.filter((r) => !gone.slice(0, m).includes(r.id)).length;
  same('holes without a path are counted apart', [await said(port(one), one), await said(port(two), two)], [
    [true, `All ${left(1)} failure times in the file are the same here, to all digits. One more hole fails here, without a path to the surface: the port leaves such a hole out of its table.`],
    [true, `All ${left(2)} failure times in the file are the same here, to all digits. 2 more holes fail here, without a path to the surface: the port leaves such holes out of its table.`]]);

  // few
  const never = runOf({ dCan: 3 });
  same('none fails', await said(books.python(never), never), [true, 'No canister fails, in the file or here.']);
  same('one time, two, three', [1, 2, 3].map((times) => W.verdict({ holes: 1, same: 1, times, worst: 1e-9, first: null, pathless: 0 })), ['The one failure time in the file is the same here, to 9 digits.', 'Both failure times in the file are the same here, to 9 digits.', 'All 3 failure times in the file are the same here, to 9 digits.']);
  same('15 digits are the most that are told', W.verdict({ holes: 1, same: 1, times: 1, worst: 1e-16, first: null, pathless: 0 }), 'The one failure time in the file is the same here, to 15 digits.');
  same('one hole of two', W.verdict({ holes: 2, same: 1, times: 1, worst: 0, first: { id: 7, there: [1000], here: [2000] }, pathless: 0 }), 'Of the 2 holes that fail in the file or here, 1 has the same failure times in both. Hole 7 fails first after 1,000 years in the file and 2,000 here.');
};

run(PARTS);
