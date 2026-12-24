#!/usr/bin/env node
/* ==========================================================================
   THE PAGE'S RULES, EACH BY ITSELF

   What the page does with what is typed, opened and calculated, without the
   page: the files of simplefunctions/js/ that have none in them.

   1. sf-number.js    numbers as people write them, and as they are printed
   2. sf-chem.js      formulas set as print sets them
   3. sf-io.js        text and workbooks cut into rows
   4. sf-table.js     what the columns of a groundwater table hold, in what
                      unit, and the waters in mol/kg
   5. sf-water.js     the ionic strength, the free HCO3- and the charges
   6. sf-results.js   percentiles, their limits, histograms, correlations,
                      runs beside each other, the files' rows
   7. sf-case.js      a case in a file and in a link, and what is refused
   8. sf-jobs.js      the long calculations in steps, equal to those made in
                      one go

   The waters are those of TR-10-61, table A-1, and made ones. With the
   SR-Site files on the machine (make-local-fixtures.py), the header of the
   PSAR's own groundwater table and its 6,916 waters are read too.

       node simplefunctions/tests/test-rules.js [--verbose] [part …]

   A part is a number of the list above; without one, all. Exit status is 0
   when every check passes.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');

const js = (name) => require(path.join(__dirname, '..', 'js', name));
const M = js('sf-model.js'), D = js('sf-data.js'), IO = js('sf-io.js');
const N = js('sf-number.js'), C = js('sf-chem.js'), W = js('sf-water.js'), T = js('sf-table.js');
const R = js('sf-results.js'), K = js('sf-case.js'), J = js('sf-jobs.js');

const verbose = process.argv.includes('--verbose');
const parts = process.argv.slice(2).filter((a) => /^\d$/.test(a)).map(Number);
let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks++;
  const good = ok === true;
  if (!good || verbose) console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${!good && detail !== undefined ? `: ${detail}` : ''}`);
  if (!good) failures.push(label);
}
/** The same values, whatever the order of the keys. */
const is = (label, got, want) => check(label, isDeepStrictEqual(got, want), `${JSON.stringify(got)} for ${JSON.stringify(want)}`.slice(0, 600));
const near = (label, got, want, tol) => check(label, Number.isFinite(got) && Math.abs(got - want) <= tol, `${got} for ${want} ± ${tol}`);
const refused = async (label, f, want) => { let said = 'nothing was refused'; try { await f(); } catch (e) { said = e.message; } check(label, want instanceof RegExp ? want.test(said) : said === want, said); };

const plan = M.compile(D.SRSITE);
const planA = M.compile(D.SRSITE, { version: 'A' });
const waters = D.TR1061_WATERS.map((w) => ({ ...w, Ca: w.Ca + w.Mg }));

const PARTS = {
  1() {
    const v = (t) => { const r = N.read(t); return r.state === 'number' ? r.value : r.state; };
    const cases = {
      '7': 7, '7.5': 7.5, '7,5': 7.5, ' −0,25 ': -0.25, '5,2*10^-3': 5.2e-3, '5.2·10^-3': 5.2e-3, '3×10⁻⁵': 3e-5, '10^-9': 1e-9, '1e-4': 1e-4, '1,5E-4': 1.5e-4,
      '1 234,5': 1234.5, '1.234,5': 1234.5, '1,234.5': 1234.5, '1 000 000': 1e6, '.5': 0.5, '5.': 5, '−3': -3,
      '': 'empty', ' ': 'empty', '-': 'partial', '2e-': 'partial', ',': 'partial',
      abc: 'bad', '7 5': 'bad', '1.2.3': 'bad', '3x105': 'bad', '1e999': 'bad', '7;5': 'bad',
    };
    for (const [t, want] of Object.entries(cases)) is(`“${t}” typed`, v(t), want);
    const c = (t, a, b) => { const r = N.readCount(t, a, b); return r.state === 'number' ? r.value : r.state; };
    is('a count: 10000, 10 000, 10,000 and 10.000 are ten thousand', ['10000', '10 000', '10,000', '10.000', '1e4'].map((t) => c(t, 1, 1e6)), [1e4, 1e4, 1e4, 1e4, 1e4]);
    is('1,5 and 1.5 realisations are refused, not taken for 15', [c('1,5', 1, 1e6), c('1.5', 1, 1e6)], ['bad', 'bad']);
    is('…and so are 0, −3 and two million', ['0', '-3', '2000000'].map((t) => c(t, 1, 1e6)), ['bad', 'bad', 'bad']);
    check('…with the range in words', N.readCount('0', 1, 1e6).why === 'Type a whole number from 1 to 1,000,000.', N.readCount('0', 1, 1e6).why);
    is('cells: a limit, nothing, a footnote mark, a text', [N.cell('<1e-4'), N.cell('≥ 3'), N.cell('n.d.').missing, N.cell('-').missing, N.cell('#N/A').missing, N.cell('0,5*'), N.cell('ca 7'), N.cell('salt')],
      [{ value: 1e-4, below: true }, { value: 3, above: true }, true, true, true, { value: 0.5 }, { value: 7, about: true }, { bad: 'salt' }]);
    is('printed', [1.85e-4, 1e-20, -0.1, 0, NaN, 12345.678, 123456, 0.30000000000000004, 100].map((x) => N.print(x)), ['1.85e−4', '1e−20', '−0.1', '0', '–', '12346', '1.235e5', '0.3', '100']);
    is('printed in a table', [1.85e-4, 1e-20, -1e-20, 7].map((x) => N.html(x)), ['1.85·10<sup>−4</sup>', '10<sup>−20</sup>', '−10<sup>−20</sup>', '7']);
    is('…with the zeros that three figures have', [1, 0.01, 1.23e-5, 0, 1234.6, 12.34].map((x) => N.html(x, 3, true)), ['1.00', '0.0100', '1.23·10<sup>−5</sup>', '0', '1235', '12.3']);
    const all = [0.1 + 0.2, 1e-20, 6916, -143, 1.77e-3, 12345678, 5e-324, 0.05916];
    check('what a field shows is read back as the same number, to twelve digits', all.every((x) => Math.abs(N.read(N.write(x)).value - x) <= 1e-12 * Math.abs(x)));
    is('nothing at all is an empty field and a missing cell', [N.read(undefined).state, N.read(null).state, N.readCount(undefined, 1, 9).state, N.cell(null), N.cell(NaN), N.write(NaN)], ['empty', 'empty', 'empty', { missing: true }, { missing: true }, '']);
    is('the least and the most a count may be are among them', [c('1', 1, 1e6), c('1000000', 1, 1e6), c('1000001', 1, 1e6)], [1, 1e6, 'bad']);
    is('as a field shows them', [1 / 3, 0.001, 0.00099, -1e-5, 9999999, 1e7, 0, -0.5].map((x) => N.write(x)), ['0.333333333333', '0.001', '9.9e-4', '-1e-5', '9999999', '1e7', '0', '-0.5']);
    is('…and a sentence, where one way of writing ends and the other begins', [...[0.001, 0.000999, 99999, 100000, 1.23456, Infinity, -Infinity].map((x) => N.print(x)), N.html(1.23456)], ['0.001', '9.99e−4', '99999', '1e5', '1.235', '∞', '−∞', '1.235']);
    is('one that rounding takes to the next power of ten', [N.print(99.7, 2), N.print(-9999.6), N.print(0.00099999), N.html(999.7, 3, true), N.html(9.996, 3, true), N.print(99999.7)], ['100', '−10000', '0.001', '1000', '10.0', '1e5']);
    const rng = M.makeRng(M.streamSeed(5, 'printed'));
    let off = 0;
    for (let i = 0; i < 20000; i++) {
      const digits = 2 + i % 5, x = (i % 2 ? -1 : 1) * 10 ** (30 * rng.uniform() - 20);
      const back = N.read(N.print(x, digits));
      if (back.state !== 'number' || Math.abs(back.value / x - 1) > 0.5001 * 10 ** (1 - digits)) off++;
    }
    is('twenty thousand printed and read again are right to their last figure', off, 0);
  },

  2() {
    is('charges, brackets, hydrates and phases', ['UO2(CO3)3-4', 'Th+4', 'SO4-2', 'TcO2·1.63H2O(s)', 'Fe1.04Se(s)', 'HCO3-', 'CO2(aq)'].map(C.unicode), ['UO₂(CO₃)₃⁴⁻', 'Th⁴⁺', 'SO₄²⁻', 'TcO₂·1.63H₂O(s)', 'Fe₁.₀₄Se(s)', 'HCO₃⁻', 'CO₂(aq)']);
    is('the same as markup', C.html('Fe(OH)4-'), 'Fe(OH)<sub>4</sub><sup>−</sup>');
    is('a name that is no formula is left as it is', ['Coffinite', 'new solid 1', 'X(s)', ''].map(C.html), ['Coffinite', 'new solid 1', 'X(s)', '']);
    is('what comes from a file is no markup', C.html('<b>U</b>'), '&lt;b&gt;U&lt;/b&gt;');
    is('…nor in a chart', C.label('<b>U</b>'), 'bU/b');
    is('a number first, or after a bracket or a state, a bracket left open or never opened: no formula', ['2H2O', 'Fe(2OH)', 'Cu(s)2', 'UO2)', '(UO2', 'Fe+-'].map((x) => C.runs(x)), [null, null, null, null, null, null]);
    is('a charge of one is a sign alone', ['Na+1', 'Cl-1', 'OH-'].map(C.unicode), ['Na⁺', 'Cl⁻', 'OH⁻']);
    is('no name at all is none', [C.label(undefined), C.html(null), C.unicode(undefined), C.prose(null)], ['', '', '', '']);
    const names = [...D.SRSITE.major, ...D.SRSITE.elements.flatMap((E) => [...E.species, ...E.solids])];
    const minerals = names.filter((s) => !C.runs(s.id)).map((s) => s.id);
    is('every name of the dataset is a formula or a mineral', minerals, ['Calcite', 'Magnetite', 'Goethite', 'Strontianite', 'Celestite', 'Coffinite', 'Schoepite', 'Becquerelite', 'Uranophane', 'Cerussite', 'Hydrocerussite']);
    check('no name loses or gains a letter by being set', names.every((s) => { const r = C.runs(s.id); return !r || r.map((x) => x.text).join('').replace(/[^A-Za-z0-9.()]/g, '').length === s.id.replace(/[^A-Za-z0-9.()]/g, '').length || /[+-]\d$/.test(s.id); }));
    is('a reaction', C.reactionHtml('Sr+2 + 2 H2O = Sr(OH)2(aq) + 2 H+'), 'Sr<sup>2+</sup> + 2&nbsp;H<sub>2</sub>O = Sr(OH)<sub>2</sub>(aq) + 2&nbsp;H<sup>+</sup>');
    const U = plan.elements.find((E) => E.el === 'U');
    is('the dependence of coffinite', C.dependenceHtml(U.solids.find((s) => s.id === 'Coffinite').lig, M.LIGANDS), '[H<sup>+</sup>]<sup>2</sup>·<i>p</i>O<sub>2</sub><sup>0.5</sup> / [H<sub>4</sub>SiO<sub>4</sub>]');
    is('formulas and powers of ten in a sentence', C.prose('[Fe+2] of 1.2e−2 and HCO3-, at 1e−20 (CO2(aq)).'), '[Fe<sup>2+</sup>] of 1.2·10<sup>−2</sup> and HCO<sub>3</sub><sup>−</sup>, at 10<sup>−20</sup> (CO<sub>2</sub>(aq)).');
    is('…and what is none', C.prose('P95, U-238, TR-10-61 and I > 0.2'), 'P95, U-238, TR-10-61 and I &gt; 0.2');
  },

  async 3() {
    const p = (t) => { const r = IO.parseDelimited(t); return [r, r.numbers]; };
    is('commas', p('pH,Ca\n7.1,0.01\n8,0.02'), [[['pH', 'Ca'], ['7.1', '0.01'], ['8', '0.02']], [1, 2, 3]]);
    is('semicolons with decimal commas', p('pH;Ca\n7,1;0,01')[0], [['pH', 'Ca'], ['7,1', '0,01']]);
    is('tabs with decimal commas', p('pH\tCa\n7,1\t0,01')[0], [['pH', 'Ca'], ['7,1', '0,01']]);
    is('commas, and decimal commas in quotation marks', p('pH,Ca\n"7,1","0,01"')[0], [['pH', 'Ca'], ['7,1', '0,01']]);
    is('blanks', p('pH Ca\n7.1 0.01')[0], [['pH', 'Ca'], ['7.1', '0.01']]);
    is('columns set with blanks, names of two words', p('Name          pH   Ca\nForsmark one  7.1  0.01\nLaxemar       8    0.02')[0], [['Name', 'pH', 'Ca'], ['Forsmark one', '7.1', '0.01'], ['Laxemar', '8', '0.02']]);
    is('a line break inside a quoted name: the rows keep the lines of the file', p('Waters\n\nName,"pH\n(field)",Ca\n"A, one",7,22'), [[['Waters'], ['Name', 'pH\n(field)', 'Ca'], ['A, one', '7', '22']], [1, 3, 5]]);
    is('a remark that names the columns of the numbers under it', p('# made in 2020\n#pH, Ca\n7.1,0.01')[0], [['pH', 'Ca'], ['7.1', '0.01']]);
    is('nothing', [IO.parseDelimited('').length, IO.parseDelimited('# a\n# b').length], [0, 0]);
    is('the letters of an older Windows file, and of a UTF-16 one', [IO.decodeText(Uint8Array.from([0xc4, 0x73, 0x70, 0xf6])), IO.decodeText(Uint8Array.from([0xff, 0xfe, 0x70, 0, 0x48, 0]))], ['Äspö', 'pH']);
    is('…written either way round', IO.decodeText(Uint8Array.from([0xfe, 0xff, 0, 0x70, 0, 0x48])), 'pH');
    is('…and of one that is only a byte or two', [IO.decodeText(Uint8Array.from([0xff])), IO.decodeText(Uint8Array.from([0xfe, 0x41])), IO.decodeText(Uint8Array.from([]))], ['ÿ', 'þA', '']);
    is('cells parted by blanks, and the lines they stand on', [p('pH  Ca tot\n\n7.1  1\n8.2  2'), p('pH Ca\n\n7.1 1\n8.2 2')], [[[['pH', 'Ca tot'], ['7.1', '1'], ['8.2', '2']], [1, 3, 4]], [[['pH', 'Ca'], ['7.1', '1'], ['8.2', '2']], [1, 3, 4]]]);
    is('a remark that names the columns of the numbers under it', [p('# a, b\n#Name,pH\nA,7\n#B,8'), p('#\tpH\tCa\n7\t1'), p('# made by hand\npH,Ca\n7,1')], [[[['Name', 'pH'], ['A', '7']], [2, 3]], [[['pH', 'Ca'], ['7', '1']], [1, 2]], [[['pH', 'Ca'], ['7', '1']], [2, 3]]]);
    is('a file made on another system: \\r\\n and \\r end a line too, and are counted', [p('pH,Ca\r\n7,1\r\n\r\n8,2'), p('pH,Ca\r7,1\r8,2')], [[[['pH', 'Ca'], ['7', '1'], ['8', '2']], [1, 2, 4]], [[['pH', 'Ca'], ['7', '1'], ['8', '2']], [1, 2, 3]]]);
    is('a doubled quotation mark is one', p('a,b\n"say ""no""",1')[0][1], ['say "no"', '1']);
    await refused('an old .xls is refused with what to do', () => IO.openTables({ name: 'a.xls', buffer: new ArrayBuffer(8) }), 'this is a workbook of the older kind, .xls; save it as .xlsx or CSV');
    const ref = IO.solubilitiesFromRows(IO.parseDelimited('Sr (mol/m3),U (mol/m3),foo\n1e-3,1e-9,5\n2e-3,,6\n'));
    is('reference columns whose headers give a unit', [Object.keys(ref), Array.from(ref.U), ref.unit], [['Sr', 'U'], [1e-9], 'mol/m3']);

    // A workbook, its parts given as they are in one: what unpacks them is another's work.
    const cell = (r, t, inner) => `<c r="${r}"${t ? ` t="${t}"` : ''}>${inner}</c>`;
    const row = (r, ...cells) => `<row r="${r}" spans="1:3">${cells.join('')}</row>`;
    const parts3 = {
      'xl/workbook.xml': '<workbook><sheets><sheet name="Notes" sheetId="1" r:id="rId1"/><sheet name="Waters &amp; more" sheetId="2" r:id="rId2"/><sheet name="Lost" sheetId="3" r:id="rId3"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet3.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>Name</t></si><si><r><t>p</t></r><r><rPr><b/></rPr><t xml:space="preserve">H</t></r></si><si><t>&#196;sp&#xf6; &lt;1&gt;</t></si></sst>',
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${row(1, cell('A1', 'inlineStr', '<is><t>only text</t></is>'))}</sheetData></worksheet>`,
      'xl/worksheets/sheet2.xml': `<worksheet><sheetData>${row(2, cell('A2', 's', '<v>0</v>'), cell('B2', 's', '<v>1</v>'), cell('AB2', 'inlineStr', '<is><t>C</t><t>a</t></is>'))}${row(3)}${row(5, cell('A5', 's', '<v>2</v>'), cell('B5', '', '<f>7+0.2</f><v>7.2</v>'), cell('C5', 'b', '<v>1</v>'), '<c r="D5" s="3"/>', cell('E5', 'str', '<f>"a"</f><v>a&amp;b</v>'), cell('F5', 'e', '<v>#N/A</v>'), cell('AB5', '', '<v>1E-3</v>'))}</sheetData></worksheet>`,
    };
    const stream = (text) => {
      const on = {};
      const pieces = typeof text === 'string' ? [new TextEncoder().encode(text).subarray(0, 40), new TextEncoder().encode(text).subarray(40)] : text;
      const s = { on: (what, f) => { on[what] = f; return s; }, pause: () => {}, resume: () => { for (const b of pieces) on.data(b); on.end(); } };
      return s;
    };
    globalThis.JSZip = { loadAsync: async () => ({ file: (name) => (name in parts3 ? { name, internalStream: () => stream(parts3[name]) } : null) }) };
    const book = await IO.openTables({ name: 'x.bin', buffer: Uint8Array.from([0x50, 0x4b, 3, 4]).buffer });
    const sheet = await book.rows(1);
    is('a workbook, known by its first bytes: its sheets', book.sheets, ['Notes', 'Waters & more', 'Lost']);
    is('…the row Excel calls 2, its last cell in column 28', [sheet.numbers, sheet[0].length, sheet[0][0], sheet[0][1], sheet[0][27], sheet[0].slice(2, 27).every((x) => x === '')], [[2, 5], 28, 'Name', 'pH', 'Ca', true]);
    is('…a formula’s value, yes and no, an empty cell, a text, an error', [...sheet[1].slice(0, 6), sheet[1][27]], ['Äspö <1>', 7.2, 'TRUE', '', 'a&b', '#N/A', 0.001]);
    is('…and one that is not there', await book.rows(2), []);
    parts3['xl/worksheets/sheet1.xml'] = `<worksheet><sheetData>${row(1, cell('ZZZZ1', '', '<v>1</v>'))}</sheetData></worksheet>`;
    await refused('a cell further out than Excel has them', () => book.rows(0), 'a cell, ZZZZ1, lies past column XFD, the last Excel has');
    parts3['xl/worksheets/sheet1.xml'] = `<worksheet><sheetData>${row(1, cell('XFD1', '', '<v>1</v>'))}</sheetData></worksheet>`;
    is('…its last one is read', (await book.rows(0))[0].length, 16384);
    // Results to compare with: the first sheet that has some, and what stands in the way of the others.
    const results = (at, ...els) => `<worksheet><sheetData>${row(1, ...els.map((el, i) => cell(`${'ABC'[i]}1`, 'inlineStr', `<is><t>${el}</t></is>`)))}${row(2, ...els.map((el, i) => cell(`${'ABC'[i]}2`, '', `<v>${at + i}</v>`)))}</sheetData></worksheet>`;
    const xlsx = { name: 'a.xlsx', buffer: new ArrayBuffer(8) };
    parts3['xl/worksheets/sheet1.xml'] = results(1, 'pH', 'Sr');
    parts3['xl/worksheets/sheet2.xml'] = results(3, 'Sr [mol/m3]', 'U');
    parts3['xl/worksheets/sheet3.xml'] = results(5, 'Sr', 'U');
    const found = await IO.readReference(xlsx);
    is('results in a workbook: the first sheet with two elements', [found.format, found.elements, found.data.Sr[0], found.data.U[0], found.unit], ['Excel, sheet “Waters & more”', ['Sr', 'U'], 3, 4, 'mol/m3']);
    parts3['xl/worksheets/sheet2.xml'] = Array(5).fill(new Uint8Array(60 * 1048576));
    is('…a sheet too large to be unpacked is passed over', (await IO.readReference(xlsx)).format, 'Excel, sheet “Lost”');
    delete parts3['xl/worksheets/sheet3.xml'];
    await refused('…and said, where no other has any', () => IO.readReference(xlsx), 'a.xlsx: no element columns or fields found (expected names such as Sr, Ra, U, Np); a sheet could not be read: Waters & more: xl/worksheets/sheet2.xml unpacks to more than the 256 MB this page reads of a part of a workbook');
    delete parts3['xl/workbook.xml'];
    await refused('a file that is packed and no workbook', () => IO.openTables({ name: 'a.xlsx', buffer: new ArrayBuffer(8) }), 'not an Excel workbook (no xl/workbook.xml)');
    delete globalThis.JSZip;
  },

  4() {
    const read = (text, how) => { const t = T.open(IO.parseDelimited(text)); return { t, ...T.read(t, { plan, ...how }) }; };
    const col = (r, key) => { const c = r.t.columns.find((x) => x.key === key); return c && [c.header, c.unit, c.from]; };
    const g5 = (x) => Number(x.toPrecision(5));

    // Headings as they are written, and what each is: [column, unit, of what, by its log].
    const headings = {
      'pH (25 °C)': ['pH'], pH_field: ['pH'], '[Ca]tot (m)': ['Ca', 'mol/kg'], 'Ca2+ (mg/L)': ['Ca', 'mg/L'], 'Ca²⁺ mmol/l': ['Ca', 'mmol/L'], 'Ca mol kg-1': ['Ca', 'mol/kg'], 'Ca, mg/l': ['Ca', 'mg/L'],
      'Ca_tot [mmol/kg]': ['Ca', 'mmol/kg'], 'Total Ca (mg/L)': ['Ca', 'mg/L'], 'diss. Ca mg/L': ['Ca', 'mg/L'], 'log Ca (mol/kg)': ['Ca', 'mol/kg', '', true], 'log10[SO4-2]': ['SO4', '', '', true], 'Ca (log mol/kg)': ['Ca', 'mol/kg', '', true],
      'SO4 as S (mg/L)': ['SO4', 'mg/L', 'S'], 'Sulphate, g/L': ['SO4', 'g/L'], 'Alkalinity mg/L CaCO3': ['HCO3', 'mg/L', 'CaCO3'], 'Alkalinity (mg/L as CaCO3)': ['HCO3', 'mg/L', 'CaCO3'], 'HCO3 (mg/L som HCO3)': ['HCO3', 'mg/L', 'HCO3'],
      'Si as SiO2 (mg/L)': ['Si', 'mg/L', 'SiO2'], 'H4SiO4 µg/l': ['Si', 'ug/L'], 'Fe(II) (mg/L)': ['Fe', 'mg/L'], 'Fe2+ [µM]': ['Fe', 'umol/L'], 'Fe(tot) mg/l': ['Fe', 'mg/L'], 'Kalcium (mg/l)': ['Ca', 'mg/L'], 'Natrium, mekv/l': ['Na', 'meq/L'],
      'Na mval/l': ['Na', 'meq/L'], 'Vätekarbonat (mg/l)': ['HCO3', 'mg/L'], 'Jonstyrka (M)': ['I', 'mol/L'], 'm_HCO3-(mol/kgw)': ['HCO3', 'mol/kg'], 'm_HCO3-': ['HCO3', 'mol/kg'], 'S(6)(mol/kgw)': ['SO4', 'mol/kg'], mu: ['I'], 'Eh, mV': ['Eh', 'mV'],
      'Redox potential (V)': ['Eh', 'V'], pe: ['Eh'], 'Cl ppm': ['Cl', 'mg/L'], 'K+ (ppb)': ['K', 'ug/L'], 'TIC mg/L C': ['HCO3', 'mg/L', 'C'], 'C(4)(mol/kgw)': ['HCO3', 'mol/kg'], 'Cl- (mg/L)†': ['Cl', 'mg/L'], 'Cl (meq/kg)': ['Cl', 'meq/L'],
      'Sample no': ['id'], IDCODE: ['id'], Namn: ['id'], 'Climate domain': ['domain'],
      Cadmium: [undefined], 'Nb (mg/L)': [undefined, 'mg/L'], 'Clay (%)': [undefined], Naphtalene: [undefined], 'Calc. error': [undefined], 'Conductivity mS/m': [undefined], 'Ca/Na': [undefined],
    };
    const off = Object.entries(headings).map(([h, [key, unit = '', basis = '', log = false]]) => {
      const { map, parts: [x] } = M.recogniseColumns([h]);
      return [h, [Object.keys(map)[0], x.unit, x.basis, x.log], [key, unit, basis, log]];
    }).filter(([, got, want]) => !isDeepStrictEqual(got, want));
    is(`${Object.keys(headings).length} headings, each with what it names and its unit`, off, []);
    is('a column holds one thing, and a thing the best of its names', M.recogniseColumns(['Alkalinity', 'HCO3', 'Fe(II)', 'Fe', 'Sample', 'Name', 'pH', 'pH (lab)']).map, { pH: 6, Fe: 3, HCO3: 1, id: 5 });

    const plain = read('Name,pH,IS,HCO3,SO4,Cl,Ca,Na,Si\nA,7,0.19,1.77e-3,6.8e-3,0.153,0.0233,0.0888,1.85e-4');
    is('a table in mol/kg is taken as it stands', plain.waters, [{ row: 2, id: 'A', pH: 7, I: 0.19, HCO3: 1.77e-3, SO4: 6.8e-3, Cl: 0.153, Ca: 0.0233, Na: 0.0888, Si: 1.85e-4 }]);
    is('…without a doubt or a note', [plain.t.doubts, plain.notes, plain.left], [[], [], []]);

    const odd = read('Name,Site,Climate,pH,IS,HCO3,SO4,Cl,Ca,Na,Si\nA,Forsmark,temperate,7,0.19,1.77e-3,6.8e-3,0.153,0.0233,0.0888,1.85e-4');
    const sites = (...of) => T.open(IO.parseDelimited(['Name,Site,pH,Ca,Na', ...of.map((s, i) => `W${i},${s},7,1,1`)].join('\n'))).columns.slice(0, 2).map((c) => c.key);
    is('a site that several waters share is the group they are chosen by', sites('Forsmark', 'Laxemar', 'Laxemar', 'Forsmark'), ['id', 'domain']);
    is('…and one that every water has for itself, or that is the same for all, is not', [sites('Forsmark', 'Laxemar', 'Äspö'), sites('Forsmark', 'Forsmark', 'Forsmark')], [['id', ''], ['id', '']]);
    is('…nor where there is a group already', T.open(IO.parseDelimited('Name,Group,Site,pH,Ca,Na\nA,g,F,7,1,1\nB,h,F,7,1,1\nC,h,L,7,1,1\nD,g,L,7,1,1')).columns.slice(0, 3).map((c) => c.key), ['id', 'domain', '']);
    is('“Name” is not sodium, “Site” not silicon, “Climate” not chloride', [odd.waters[0].Na, odd.waters[0].Si, odd.waters[0].Cl, odd.waters[0].id, odd.waters[0].domain], [0.0888, 1.85e-4, 0.153, 'A', 'temperate']);

    const lab = 'Name;pH;Ca (mg/L);Mg (mg/L);Na (mg/L);K (mg/L);Cl (mg/L);SO4 (mg/L);HCO3 (mg/L);Si (mg/L)\nForsmark;7,0;934;225;2041;34,4;5424;653;108;5,2';
    const mg = read(lab);
    is('a laboratory table in mg/L, with decimal commas', ['Ca', 'Mg', 'Na', 'Cl', 'SO4', 'HCO3', 'Si'].map((k) => g5(mg.waters[0][k])), [0.023305, 0.0092574, 0.088779, 0.15299, 0.0067978, 0.00177, 0.00018515]);
    near('…its ionic strength worked out from the ions', mg.waters[0].I, 0.191, 0.0005);
    check('…and said to be', mg.notes.some((x) => /ionic strength is worked out/.test(x)) && mg.notes.some((x) => /litre/.test(x)), mg.notes.join(' '));
    const bare = read(lab.replace(/ \(mg\/L\)/g, ''));
    is('the same without units: mg/L by the size of the numbers and the charges', [col(bare, 'Ca'), bare.waters[0].Ca === mg.waters[0].Ca], [['Ca', 'mg/L', 'size'], true]);
    is('…which is a doubt to be shown, with the ion that is furthest from it', bare.t.doubts.map((d) => d.text), ['No unit is given, and Cl of 5424 cannot be mol/kg. Taken for mg/L, with which the charges of the waters come nearest to balancing.']);
    is('a dilute water in mmol/L is not taken for mol/kg', col(read('pH,Ca,Mg,Na,Cl,SO4,HCO3\n7,1.2,0.3,2,0.5,0.3,3.9'), 'Ca'), ['Ca', 'mmol/L', 'size']);
    is('mg/L is told by the charges without Mg and K too', col(read('pH,Ca,Na,Cl,SO4,HCO3\n7,934,2041,5424,653,108'), 'Cl'), ['Cl', 'mg/L', 'size']);
    is('…and by the middle of a column that begins with traces', col(read('pH,Ca,Na,Cl,SO4,HCO3\n7,0.1,0.1,0.1,0.1,0.1\n7,934,2041,5424,653,108\n7,1200,2500,6500,700,120'), 'Cl'), ['Cl', 'mg/L', 'size']);
    is('a unit that a concentration cannot have is none', col(read('pH,Ca (mV),Na,Cl,SO4,HCO3,IS,Si\n7,0.0233,0.0888,0.153,6.8e-3,1.77e-3,0.19,1.85e-4'), 'Ca'), ['Ca (mV)', 'mol/kg', 'usual']);
    const some = read('pH,Ca (mg/L),Na (mg/L),Cl (mmol/L),SO4,HCO3 (mg/L)\n7,934,2041,153,653,108');
    is('a column without a unit has the one that most of the others have', [col(some, 'SO4'), some.t.doubts.map((d) => d.text)], [['SO4', 'mg/L', 'others'], ['SO4: no unit is given. Taken for mg/L, as the other columns are.']]);
    const strong = read('pH,IS,HCO3,SO4,Cl,Ca,Na,Si\n7,190,1.77e-3,6.8e-3,0.153,0.0233,0.0888,1.85e-4');
    is('an ionic strength of 190 is in mmol', [strong.waters[0].I, strong.t.doubts.map((d) => d.text)], [0.19, ['An ionic strength of 190 cannot be mol/kg. Taken for mmol/kg.']]);
    const brine = read('pH,IS,HCO3 (mol/L),SO4 (mol/L),Cl (mol/L),Ca (mol/L),Na (mol/L),Si (mol/L)\n7,0.19,1.77e-3,6.8e-3,0.153,8,0.0888,1.85e-4');
    is('a calcium of 8 mol/L is doubted, and used as it is given', [brine.t.doubts.map((d) => d.text), brine.waters[0].Ca], [['Ca (mol/L): 8 mol/L is more than a groundwater holds. Is the unit right?'], 8]);
    is('one mistyped cell does not turn the unit of a table', col(read('pH,IS,HCO3,SO4,Cl,Ca,Na,Si\n7,0.1,2e-3,1e-3,0.1,0.02,0.09,1e-4\n7,0.1,2e-3,1e-3,0.1,20,0.09,1e-4\n7,0.1,2e-3,1e-3,0.1,0.02,0.09,1e-4'), 'Ca'), ['Ca', 'mol/kg', 'usual']);
    is('a row of units under the header', col(read('Sample,pH,Ca,Na,Cl,SO4,HCO3\n,-,mg/L,mg/L,mg/L,mg/L,mg/L\nA,7,934,2041,5424,653,108'), 'Ca'), ['Ca', 'mg/L', 'row']);
    const under = read('Sample,pH,Ca,Na,Cl,SO4,Alkalinity,Si\n,-,mg/L,mg/L,mg/L,mg/L as S,mg/L CaCO3,mg/L SiO2\nA,7,934,2041,5424,217.95,100.0869,11.124');
    is('…that says what the weight is of', [g5(under.waters[0].SO4), g5(under.waters[0].Si), under.t.doubts], [0.0067982, 0.00018514, []]);
    // 100.0869 mg/L of CaCO3 are 2 meq/L, and the free ion is what the complexes leave of them.
    check('…of an alkalinity too', under.waters[0].HCO3 > 1.7e-3 && under.waters[0].HCO3 < 2e-3, String(under.waters[0].HCO3));
    const lower = read('Name,pH,Ca,Na,Cl,SO4,HCO3\n,field,lab,lab,lab,lab,lab\n,-,mg/L,mg/L,mg/L,mg/L,mg/L\nA,7,934,2041,5424,653,108\nB,72,934,2041,5424,653,108');
    is('…and may stand under a row of remarks: the rows are still those of the file', [col(lower, 'Ca'), lower.waters.map((w) => w.row), lower.left.map((x) => [x.row, x.why])], [['Ca', 'mg/L', 'row'], [4], [[5, 'pH 72 is not between 0 and 14']]]);
    const oxide = read('pH,SiO2 (mg/L),SO4-S (mg/L),HCO3 (mg/L),Ca (mg/L),Na (mg/L),Cl (mg/L)\n7,11.124,217.95,108,934,2041,5424').waters[0];
    is('a heading that says SiO2, or sulphate as S', [g5(oxide.Si), g5(oxide.SO4)], [0.00018514, 0.0067982]);
    const acids = T.open(IO.parseDelimited('pH,H4SiO4 (mg/L),CO2t (mg/L),Ca (mg/L)\n7,17.8,80,934')).columns;
    is('…or silicic acid, or the carbonate as CO2', acids.map((c) => c.basis), ['', 'H4SiO4', 'CO2', '']);
    is('the waters’ names under a heading that is not known', read('Prov,pH,Ca,Na\nA,7,1,1\nB,7,1,1').t.columns[0].key, 'id');
    const titled = T.open(IO.parseDelimited('Data from the site,,,\nCa and Cl by ICP,,,\nName,Ca,Cl,Na\nA,1,2,3'));
    is('a header under a title, without a pH: the row that names the most', [titled.header, titled.first, titled.sideways, titled.missing], [2, 3, false, ['pH', 'SO4', 'Si', 'I', 'HCO3']]);
    const side = read('Parameter,Unit,Forsmark,Laxemar\npH,-,7.0,7.9\nCa,mg/L,934,234\nNa,mg/L,2041,970\nCl,mg/L,5424,1480\nSO4,mg/L,653,123\nHCO3,mg/L,108,191');
    is('the waters side by side: turned round', [side.t.sideways, side.waters.map((w) => [w.id, w.pH, g5(w.Ca), w.row]), side.left], [true, [['Forsmark', 7, 0.023305, 'column 3'], ['Laxemar', 7.9, 0.0058386, 'column 4']], []]);
    check('…which is said', side.notes[0] === 'The table has the waters side by side and was turned round.', side.notes[0]);
    const px = read('pH pe Ca(mol/kgw) Na(mol/kgw) Cl(mol/kgw) S(6)(mol/kgw) Si(mol/kgw) mu m_HCO3-(mol/kgw)\n7 -2.4 0.0233 0.0888 0.153 0.0068 1.85e-4 0.19 1.77e-3');
    is('PHREEQC’s selected output', [px.waters[0].HCO3, g5(px.waters[0].Eh), px.waters[0].SO4, px.waters[0].I, px.t.doubts.length], [1.77e-3, -141.98, 0.0068, 0.19, 0]);

    const cells = 'Name,pH,Ca,Cl,Na,SO4,Si,IS,HCO3\nA,7,<1e-4,0.153,0.0888,0,1.85e-4,0.19,1.77e-3\nB,72,0.02,0.153,0.0888,0.01,1.85e-4,0.19,1.77e-3\nC,7.2,0.02,-1,0.0888,0.01,1.85e-4,0.19,1.77e-3\n'
      + 'D,7.2,0.02,0.1,n.a.,0.01,1.85e-4,0.19,1.77e-3\nE,7.2,0.02,0.1,abc,0.01,1.85e-4,0.19,1.77e-3\nF,7.2,20,0.1,0.1,0.01,1.85e-4,0.19,1.77e-3\nG,7.2,0.02,0.1,0.1,0.01,1.85e-4,-0.1,1.77e-3';
    const bad = read(cells);
    is('a row that cannot be is left out, and why', bad.left.map((x) => [x.row, x.why]), [[3, 'pH 72 is not between 0 and 14'], [4, 'Cl is −1, below zero'], [5, 'no value for Na'], [6, 'Na is “abc”'], [7, 'Ca comes to 20 mol/kg: is the unit right?'], [8, 'the ionic strength is −0.1 mol/kg']]);
    is('a value below a limit at the limit, a zero at 1e-20', [bad.waters[0].Ca, bad.waters[0].SO4], [1e-4, 1e-20]);
    is('…at half of it, or the row left out, if so chosen', [read(cells, { below: 'half' }).waters[0].Ca, read(cells, { below: 'out' }).waters.length], [5e-5, 0]);
    is('without silicon 1e-20', read('pH,IS,HCO3,SO4,Cl,Ca,Na\n7,0.19,1.77e-3,6.8e-3,0.153,0.0233,0.0888').waters[0].Si, 1e-20);
    const less = 'pH,IS,HCO3,SO4,Ca,Na\n7,0.19,1.77e-3,6.8e-3,0.0233,0.0888';
    is('a column that is missing is named, and may be given one value', [read(less).missing, read(less, { fill: { Cl: 0.1 } }).waters[0].Cl], [['Cl'], 0.1]);
    is('…and named alone where the ionic strength is missing too, which can be worked out', read('pH,HCO3,SO4,Ca,Na\n7,1.77e-3,6.8e-3,0.0233,0.0888').missing, ['Cl']);
    is('a pH from 0 to 14, both among them', (({ waters: w, left }) => [w.map((x) => x.pH), left.map((x) => x.why)])(read(['pH,IS,HCO3,SO4,Cl,Ca,Na,Si', ...[0, 14, -0.1, 14.1].map((pH) => `${pH},0.19,1.77e-3,6.8e-3,0.153,0.0233,0.0888,1.85e-4`)].join('\n'))),
      [[0, 14], ['pH −0.1 is not between 0 and 14', 'pH 14.1 is not between 0 and 14']]);
    const marks = 'Name,pH,IS,HCO3,SO4,Cl,Ca,Na\nA,7,0.19,1.77e-3,0,0.153,ca 0.0233,<0.0888\nB,7,0.19,1.77e-3,0,>0.153,~0.0233,<0.0888';
    is('what was done to the values, in words', [read(marks, { fill: { Cl: 1, K: 0.002, Eh: -200, Si: 1e-4 } }).notes, read(marks, { below: 'half' }).notes[1]], [[
      'Silicon is not in the table: 1e−4 mol/kg in every water.', 'Potassium is not in the table: 0.002 mol/kg in every water.', 'Eh is not in the table: −200 mV in every water.',
      '2 values below a limit taken at the limit.', '1 value above a limit taken at the limit.', '2 values marked as approximate, “~” or “ca”, taken as given.', '2 zeros taken as 1e−20 mol/kg.'], '2 values below a limit taken at half of it.']);
    // As a workbook gives them: numbers, rows with nothing in them, and rows that end early.
    const row = [7, 0.19, 1.77e-3, 6.8e-3, 0.153, 0.0233, 0.0888, 1.85e-4];
    const sheet = T.open([['Name', 'pH', 'IS', 'HCO3', 'SO4', 'Cl', 'Ca', 'Na', 'Si'], ['A', ...row], ['', '', ''], [], [undefined, ...row], ['C', 7, 0.19]], { name: 'a.xlsx', sheet: 'S1' });
    is('a sheet: its rows counted as it counts them, an empty one passed over, a short one named', (({ waters: w, left }) => [sheet.name, sheet.sheet, w.map((x) => [x.row, x.id]), left.map((x) => [x.row, x.id, x.why])])(T.read(sheet, { plan })),
      ['a.xlsx', 'S1', [[2, 'A'], [5, '']], [[6, 'C', 'no value for Ca, Cl, Na, SO4, Si, HCO3']]]);
    const alk = read('pH,Alkalinity (meq/L),SO4 (mmol/L),Cl (mmol/L),Ca (mmol/L),Na (mmol/L)\n7,1.9,6.8,153,32,88.8');
    check('an alkalinity gives the free HCO3-, less than itself', alk.waters[0].HCO3 > 1.6e-3 && alk.waters[0].HCO3 < 1.9e-3 && alk.notes.some((x) => /free HCO3- is worked out from the alkalinity/.test(x)), String(alk.waters[0].HCO3));
    const volts = read('pH,IS,HCO3,SO4,Cl,Ca,Na,Si,Eh,Fe\n7,0.19,1.77e-3,6.8e-3,0.153,0.0233,0.0888,1.85e-4,-0.143,3e-5');
    is('Eh in volts', [volts.waters[0].Eh, volts.t.doubts.map((d) => d.text)], [-143, ['An Eh of about 0.14 in size is taken for volts.']]);
    is('…and in millivolts', read('pH,IS,HCO3,SO4,Cl,Ca,Na,Si,Eh (mV),Fe\n7,0.19,1.77e-3,6.8e-3,0.153,0.0233,0.0888,1.85e-4,-0.5,3e-5').waters[0].Eh, -0.5);
    near('log10 of a concentration', read('pH,IS,log HCO3,log SO4,log Cl,log Ca,log Na,log Si\n7,0.19,-2.752,-2.167,-0.815,-1.633,-1.05,-3.73').waters[0].Cl, 10 ** -0.815, 1e-15);
    const none = T.open(IO.parseDelimited('7,0.19,1.77e-3,6.8e-3\n8,0.19,1.77e-3,6.8e-3'));
    is('numbers without a header: nothing is guessed', [none.header, none.columns.every((c) => !c.key), none.first, none.sideways], [-1, true, 0, false]);

    const written = [{ ...mg.waters[0], domain: 'temperate', Eh: -143, Fe: 3e-5 }, { ...mg.waters[0], id: 'B' }, { ...mg.waters[0], id: 'C', domain: 'glacial' }];
    const rows = T.toRows(written);
    const again = T.read(T.open(rows), { plan });
    is('the waters written and read again are the same waters', [again.waters.map(({ row, ...w }) => Object.fromEntries(Object.entries(w).filter(([, x]) => x !== '' && !Number.isNaN(x)))), again.notes], [written.map(({ row, ...w }) => w), []]);
    is('the percentiles of a table', T.statistics([1, 2, 3, 4, 5].map((pH) => ({ pH }))), { pH: { n: 5, min: 1, p5: 1.2, p50: 3, p95: 4.8, max: 5 } });
    const factors = [['Ca', 'meq/L', '', '', 0.5e-3], ['SO4', 'mg/L', 'S', '', 1e-3 / 32.06], ['HCO3', 'mg/L', 'CaCO3', 'alk', 2e-3 / 100.0869], ['Si', 'mg/L', 'SiO2', '', 1e-3 / 60.0843], ['Fe', 'ug/L', '', '', 1e-6 / 55.845], ['Na', 'mmol/kg', '', '', 1e-3]];
    check('the factors of the units', factors.every(([k, u, b, kind, want]) => Math.abs(T.factorOf(k, u, b, kind) / want - 1) < 1e-12));
    is('an equivalent of each ion', ['Ca', 'Mg', 'Fe', 'SO4', 'Cl', 'Na', 'K', 'HCO3'].map((k) => [T.factorOf(k, 'eq/L'), T.factorOf(k, 'meq/L')]), [2, 2, 2, 2, 1, 1, 1, 1].map((z) => [1 / z, 1e-3 / z]));
    is('a gram and a microgram', [T.factorOf('Na', 'g/L') / T.factorOf('Na', 'mg/L'), T.factorOf('Na', 'mg/L') / T.factorOf('Na', 'ug/L')].map(Math.round), [1000, 1000]);
    // The weights again, from those of the atoms.
    const atom = { H: 1.008, C: 12.011, O: 15.999, Na: 22.98977, Mg: 24.305, Si: 28.0855, S: 32.06, Cl: 35.453, K: 39.0983, Ca: 40.078, Fe: 55.845 };
    const weigh = (x) => [...x.matchAll(/([A-Z][a-z]?)(\d*)/g)].reduce((a, [, el, n]) => a + atom[el] * Number(n || 1), 0);
    const heavy = [['Ca', ''], ['Mg', ''], ['Cl', ''], ['Na', ''], ['K', ''], ['Fe', ''], ['SO4', 'SO4'], ['SO4', 'S'], ['Si', 'Si'], ['Si', 'SiO2'], ['Si', 'H4SiO4'], ['HCO3', 'HCO3'], ['HCO3', 'C'], ['HCO3', 'CO2']];
    is('the weights of the ions are those of their atoms', heavy.filter(([k, of]) => Math.abs(1 / T.factorOf(k, 'g/L', of) / weigh(of || k) - 1) > 5e-5), []);
    const units = T.unitsFor('Ca');
    is('the units there are to choose from', [units.length, units.includes('meq/L'), T.unitsFor('Si').includes('meq/L'), T.unitsFor('Eh'), T.unitsFor('I').includes('mg/L'), T.unitsFor('pH')], [11, true, false, ['mV', 'V', 'pe'], false, []]);
    is('…and what a weight may be of', [T.basesFor('HCO3', 'free'), T.basesFor('HCO3', 'alk'), T.basesFor('HCO3', 'tic'), T.basesFor('Ca')], [['HCO3', 'CaCO3', 'C'], ['HCO3', 'CaCO3'], ['C', 'HCO3', 'CO2'], []]);
  },

  5() {
    const stated = { Forsmark: 0.19, Laxemar: 0.053, 'Äspö': 0.24, 'Finnsjön': 0.025, 'Gideå': 0.006, 'Ocean water': 0.65, 'Most saline groundwater at Laxemar': 1.75, 'Most saline groundwater at Olkiluoto': 1.76, 'Maximum salinity from glacial upconing': 1.09, 'Baltic seawater': 0.13, 'Cement pore water': 0.057 };
    for (const [id, I] of Object.entries(stated)) {
      const w = waters.find((x) => x.id === id);
      near(`the ionic strength of ${id} by its ions is table A-1's`, W.ionicStrength(plan, w) / I, 1, 0.03);
    }
    const f = waters[0];
    const s = W.speciate(plan, f).species;
    const sum = (ids) => s.filter((x) => ids.includes(x.id)).reduce((a, x) => a + x.conc, 0);
    near('the calcium species add up to the calcium', sum(['Ca+2', 'CaOH+', 'CaCO3(aq)', 'CaHCO3+', 'CaSO4(aq)']) / f.Ca, 1, 1e-12);
    near('…and the sulphate species, less iron’s, to the sulphate', sum(['SO4-2', 'HSO4-', 'CaSO4(aq)', 'NaSO4-', 'FeSO4(aq)', 'FeHSO4+']) / f.SO4, 1, 1e-12);
    for (const kind of ['alk', 'tic']) {
      const amount = W.sumOf(s, kind);
      near(`the free HCO3- back from the ${kind === 'alk' ? 'alkalinity' : 'total carbonate'} it makes`, W.freeHCO3(plan, f, kind, amount) / f.HCO3, 1, 1e-11);
    }
    const both = W.complete(plan, { ...f, I: NaN, HCO3: NaN }, { I: true, HCO3: { kind: 'alk', amount: W.sumOf(W.speciate(plan, { ...f, I: W.ionicStrength(plan, f) }).species, 'alk') } });
    near('the ionic strength and the HCO3- found together', both.HCO3 / f.HCO3, 1, 1e-9);
    is('an alkalinity that is all hydroxide leaves no HCO3-', W.freeHCO3(plan, { ...waters[8] }, 'alk', 1e-6), 1e-20);
    const acid = { ...f, pH: 3 };
    near('…and one in an acid water, which its H+ takes from', W.freeHCO3(plan, acid, 'alk', W.sumOf(W.speciate(plan, acid).species, 'alk')) / f.HCO3, 1, 1e-9);
    const conc = (w, id) => W.speciate(plan, w).species.find((x) => x.id === id).conc;
    // So dilute that no ion minds another, the constants stand alone.
    const thin = { pH: 6.35, I: 1e-12, HCO3: 1e-9, SO4: 1e-9, Cl: 1e-9, Ca: 1e-9, Na: 1e-9, Si: 1e-9 };
    near('CO2(aq) is as much as the HCO3- at pH 6.35', conc(thin, 'CO2(aq)') / 1e-9, 1, 1e-5);
    near('the OH- is 1e-14 over the H+', conc(thin, 'OH-') / 10 ** -7.65, 1, 1e-5);
    // At I = 0.19 by hand: 0.5091·√I/(1 + 1.5·√I) = 0.134181, −log(1 + 0.0180153·I) + 0.064·I = 0.010676;
    // log Kw' = −14 + 0.010676 + 2·(0.134181 − 0.010676) = −13.742314, and 6.35 for CO2(aq) becomes 6.081638.
    near('…and at an ionic strength of 0.19 more', conc({ ...f, I: 0.19 }, 'OH-') / 10 ** (7.2 - 13.742314), 1, 1e-4);
    near('…as the CO2(aq) is less', conc({ ...f, I: 0.19 }, 'CO2(aq)') / f.HCO3 / 10 ** (6.081638 - 7.2), 1, 1e-4);
    // What a species holds goes by its formula: carbonate, and 2 CO3 + OH − H, of which CO2(aq) with its water, H2CO3, has none.
    const holds = (id) => { const x = id === 'CO2(aq)' ? 'HHCO3' : id; const many = (re) => (x.match(re) || []).length; return [many(/CO3/g), 2 * many(/CO3/g) + many(/OH/g) - many(/(?<!O)H/g)]; };
    const each = s.filter((x) => !/^Fe\(OH\)/.test(x.id));
    is('the carbonate and the alkalinity in each species', each.map((x) => [x.id, W.sumOf([{ id: x.id, conc: 1 }], 'tic'), W.sumOf([{ id: x.id, conc: 1 }], 'alk')]), each.map((x) => [x.id, ...holds(x.id)]));
    near('siderite in a thin water: −9 − 12.979 + 10.89', W.report(planA, { ...thin, Eh: -200, Fe: 1e-9 }).siderite, -11.089, 0.001);
    const iron = W.report(planA, { ...f, I: 0.19, Eh: -143, Fe: 3e-5 });
    near('…and at 0.19, where each of its ions is 10^-0.526 as active', iron.siderite, Math.log10(iron.gw.lig[M.LIG.Fe] * iron.gw.lig[M.LIG.CO3]) - 2 * 0.526048 + 10.89, 1e-4);
    const flags = (w, p = plan) => W.report(p, w).flags.map((x) => x.key);
    is('Forsmark: nothing to remark on', flags(f), []);
    check('the most saline water: its ionic strength', flags(waters[6]).includes('I'));
    check('cement pore water: its pH', flags(waters[8]).includes('pH'));
    check('charges out of balance', flags({ ...f, Cl: 0.05 }).includes('balance'));
    check('an ionic strength the ions do not make', flags({ ...f, I: 0.05 }).includes('stated'));
    is('Version A without an Eh', flags({ ...f, Eh: undefined }, planA), ['needs']);
    check('…and with a pe of 15 at pH 7.2', flags({ ...f, Eh: 900 }, planA).includes('pe'));
    // Each limit from both sides. Chloride is given what lets the charges balance, or be off by as much as is wanted.
    const from = (key, list, p = plan) => list.map((x) => flags({ ...f, ...x }, p).includes(key));
    is('told from where on: pH 6 and 11', from('pH', [{ pH: 5.99 }, { pH: 6.01 }, { pH: 10.99 }, { pH: 11.01 }]), [true, false, false, true]);
    is('…an ionic strength of 0.2', from('I', [{ I: 0.199 }, { I: 0.201 }]), [false, true]);
    is('…a pe of −8 and 14', from('pe', [-8.1, -7.9, 13.9, 14.1].map((pe) => ({ Eh: 59.16 * pe, Fe: 3e-5 })), planA), [true, false, false, true]);
    const I0 = W.ionicStrength(plan, f);
    is('…an ionic strength a quarter off', from('stated', [1.26, 1.24, 1 / 1.24, 1 / 1.26].map((k) => ({ I: k * I0 }))), [true, false, false, true]);
    const fresh = { ...f, HCO3: 2e-4, SO4: 1e-5, Cl: 1e-4, Ca: 1e-4, Na: 1e-4 };
    const thinI = W.ionicStrength(plan, fresh);
    is('…though not by less than a thousandth of a mole', [flags({ ...fresh, I: thinI + 0.00095 }).includes('stated'), flags({ ...fresh, I: thinI + 0.00105 }).includes('stated'), thinI < 0.002], [false, true, true]);
    const charge = (Cl) => W.report(plan, { ...f, Cl }).balance;
    check('charges: more cations are above nothing, more anions below', charge(0.05) > 0 && charge(0.25) < 0);
    // By hand, from the totals: complexes take as many cations as anions out of the sum.
    const totals = (Cl) => 2 * f.Ca + f.Na - Cl - 2 * f.SO4 - f.HCO3;
    check('…and nothing where the totals cancel', Math.abs(charge(0.153 + totals(0.153))) < 0.6, String(charge(0.153 + totals(0.153))));
    const steps = Array.from({ length: 60 }, (_, i) => 0.09 + 0.002 * i);
    is('…told from 10 % on', steps.map((Cl) => flags({ ...f, Cl }).includes('balance')), steps.map((Cl) => Math.abs(charge(Cl)) > 10));
    check('…the steps lying close about it', steps.some((Cl) => Math.abs(charge(Cl)) > 10 && Math.abs(charge(Cl)) < 10.6) && steps.some((Cl) => Math.abs(charge(Cl)) > 9.4 && Math.abs(charge(Cl)) < 10));
    is('the calculation does not change what it is given', JSON.stringify(waters[0]), JSON.stringify({ ...D.TR1061_WATERS[0], Ca: 0.023 + 0.0093 }));
  },

  6() {
    const cfg = { n: 3000, seed: 3 };
    const res = M.run(plan, waters.slice(0, 6), cfg);
    const run = { res, plan, waters: waters.slice(0, 6), cfg: { ...M.DEFAULT_RUN, ...cfg }, options: plan.options, summary: R.summarise(plan, res), table: 'six waters', edits: [], made: 0 };
    let same = true;
    run.summary.forEach((u, e) => { const d = M.describe(res.S[e]); for (const k of Object.keys(d)) if (d[k] !== u.stats[k]) same = false; });
    check('the figures are SFModel.describe’s to the last digit, for all twenty', same);
    check('the controlling solids are counted', run.summary.every((u) => u.counts.reduce((a, b) => a + b, 0) === 3000));
    const u = run.summary[12];
    check('1001 quantiles from the least to the largest', u.q.length === 1001 && u.q[0] === u.stats.min && u.q[1000] === u.stats.max && u.q[500] === u.stats.p50 && u.q[50] === u.stats.p5);
    is('log10 of what is above nothing, in order', Array.from(R.sortedLogs([100, 0, -1, NaN, Infinity, 1])), [0, 2]);
    is('one value, and none', [R.describe(Float64Array.from([-3])).sd, R.describe(Float64Array.from([-3])).p95, R.describe(new Float64Array(0)).n, R.describe(new Float64Array(0)).max], [0, -3, 0, NaN]);
    check('a sample in order is kept', R.sorted(res, 12) === R.sorted(res, 12));
    const long = { S: Array.from({ length: 3 }, () => new Float64Array(2.1e6).fill(1)) };
    const three = [0, 1, 2].map((e) => R.sorted(long, e));
    is('…but no more than six million values: the first asked for goes', [R.sorted(long, 2) === three[2], R.sorted(long, 1) === three[1], R.sorted(long, 0) === three[0]], [true, true, false]);
    // One water in three without the Eh that Version A needs.
    const lame = M.run(planA, [waters[0], waters[3], { ...waters[0], Eh: undefined }], { n: 300, seed: 1, draw: 'inorder' });
    is('realisations that cannot be calculated count nowhere', [lame.diag.failed, ...(({ stats, counts }) => [stats.n, counts.length, counts.reduce((a, b) => a + b, 0)])(R.summaryOf(planA, lame, 12)), R.rowsFor({ res: lame }).length], [100, 200, planA.elements[12].solids.length, 200, 200]);

    is('the median of 100 lies between the 40th and the 61st value (95 %)', R.limitRanks(100, 0.5), [40, 61]);
    // By adding up the binomial distribution one number at a time.
    const brute = (n, p) => {
      const logs = [n * Math.log(1 - p)];
      for (let k = 1; k <= n; k++) logs.push(logs[k - 1] + Math.log((n - k + 1) / k * p / (1 - p)));
      const pmf = logs.map(Math.exp);
      let l = null, s = 0;
      for (let k = 0; k <= n; k++) { s += pmf[k]; if (s > 0.025) break; l = k + 1; }
      let up = null; s = 0;
      for (let k = n; k >= 0; k--) { s += pmf[k]; if (s > 0.025) break; up = k; }
      return [l, up];
    };
    const wrong = [];
    for (const n of [...Array.from({ length: 80 }, (_, i) => i + 1), 100, 200, 299, 500]) for (const p of [0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99]) if (!isDeepStrictEqual(R.limitRanks(n, p), brute(n, p))) wrong.push([n, p, R.limitRanks(n, p), brute(n, p)]);
    is('the places of the limits of seven percentiles in samples of 1 to 500', wrong, []);
    is('the limits are the values at those places', R.limitsOf(Float64Array.from({ length: 100 }, (_, i) => i + 1), 0.5), [40, 61]);
    is('ten values have no upper limit for P95', R.limitRanks(10, 0.95)[1], null);
    const [lo, hi] = R.limitRanks(1e6, 0.05);
    near('a million: as the normal distribution has it, below', lo, 50000 - 1.95996 * Math.sqrt(47500), 2);
    near('…and above', hi, 50000 + 1.95996 * Math.sqrt(47500), 2);
    let covers = 0;
    for (let seed = 0; seed < 400; seed++) {
      const rng = M.makeRng(M.streamSeed(seed, 'cover'));
      const s = Float64Array.from({ length: 200 }, () => rng.uniform()).sort();
      const [a, b] = R.limitsOf(s, 0.95);
      if (a <= 0.95 && 0.95 <= b) covers++;
    }
    check('the limits of P95 hold it in 95 of 100 samples', covers >= 370 && covers <= 398, `${covers} of 400`);

    const s = R.sorted(res, 12);
    const e = R.edges(s[0], s[s.length - 1], 0.1);
    const h = R.histogram(s, e);
    check('a histogram counts every realisation once', h.reduce((a, b) => a + b, 0) === s.length && e[0] <= s[0] && e[e.length - 1] >= s[s.length - 1]);
    const slow = new Array(e.length - 1).fill(0);
    for (const x of s) { let k = e.findIndex((y, i) => i > 0 && x < y) - 1; if (k < 0) k = slow.length - 1; slow[k]++; }
    is('…as counting them one by one does', h, slow);
    is('the limits of the percentiles go with the figures', [u.stats.limits.p95, u.stats.limits.p5], [R.limitsOf(s, 0.95), R.limitsOf(s, 0.05)]);
    is('edges at whole multiples', R.edges(-9.03, -8.71, 0.1), [-9.1, -9, -8.9, -8.8, -8.7]);
    is('…and none more where the largest lies on one', R.edges(-9, -8.7, 0.1), [-9, -8.9, -8.8, -8.7]);
    is('the last bin has its upper edge, the others not', R.histogram(Float64Array.from([1, 2, 3]), [1, 2, 3]), [1, 2]);
    is('a width that suits', [[-9, -7], [0, 4], [-9.03, -8.71], [0, 100], [0, 3], [0, 1e-6]].map(([a, b]) => R.widthFor(a, b)), [0.05, 0.1, 0.01, 5, 0.1, 5e-8]);
    const bins = Array.from({ length: 400 }, (_, i) => { const span = 10 ** (i / 80 - 3); return span / R.widthFor(-3, -3 + span); });
    check('…gives some forty bins and no more', bins.every((n) => n <= 40.1 && n >= 15.9), `${Math.min(...bins)} to ${Math.max(...bins)}`);
    is('one value has a bin', [R.histogram(Float64Array.from([-3, -3]), R.edges(-3, -3)), R.widthFor(-3, -3)], [[2], 0.1]);
    const c = R.cdf(s);
    check('the cumulative curve ends at 1 and never falls', c.y[c.y.length - 1] === 1 && c.x.every((x, i) => i === 0 || (x >= c.x[i - 1] && c.y[i] > c.y[i - 1])) && c.x.length < 1800);
    const even = R.cdf(Float64Array.from({ length: 100000 }, (_, i) => i));
    check('…has some thousand points, and every one of the hundred at each end', even.x.length > 950 && even.x.length < 1050 && even.x[99] === 99 && even.x[even.x.length - 100] === 99900 && even.y[0] === 1e-5, `${even.x.length} ${even.x[99]} ${even.x[even.x.length - 100]}`);
    is('the share above a limit', [R.shareAbove(Float64Array.from([-4, -3, -2, -1]), -2), R.shareOver({ S: [[0.5, 0.01, 0.02, 1e-9]] }, 0, 0.01)], [0.25, 0.5]);

    const x = [3, 1, 2, 2, 5, 2];
    is('ranks with ties, as SFModel has them', Array.from(R.ranks(x)), Array.from(M.ranks(x)));
    const all = R.sensitivity(run, 12);
    const slowly = M.spearman(all.rows.map((r) => Array.from(r.column(R.rowsFor(run)))), Array.from(res.S[12], Math.log10));
    check('the rank correlations are SFModel.spearman’s', all.rows.every((r, i) => r.rho === slowly[i]) && all.n === 3000);
    check('…of the element’s own constants, the water’s and its properties', all.rows.every((r) => r.kind === 'water' || r.group === 'U' || r.group === 'Major ions') && all.rows.some((r) => r.property === 'pH'));
    const bare = R.sensitivity({ ...run, res: M.run(plan, run.waters, { n: 400, seed: 3, keepInputs: false }) }, 12);
    is('without the constants kept: the water’s properties alone', [bare.n, new Set(bare.rows.map((r) => r.kind))], [400, new Set(['water'])]);
    const inch = R.overview(run);
    inch.step(0);
    is('all of them in steps, one at least', [inch.done, inch.total], [1, 20 + 224 + 8]);
    const job = R.overview(run);
    while (!job.step(50));
    const o = job.result();
    const pH = o.properties.findIndex((p) => p.property === 'pH');
    const strongest = plan.elements.map((_, e) => R.sensitivity(run, e).rows.filter((r) => r.kind === 'constant').slice(0, 4).map((r) => [r.key, r.rho]));
    is('all elements at once give the same: the pH, and the four strongest constants of each', [o.water[12][pH], o.constants.map((list) => list.map((r) => [r.key, r.rho]))], [all.rows.find((r) => r.property === 'pH').rho, strongest]);
    is('…in one step, given the time', R.overview(run).step(1e9), true);
    const Si = o.properties.findIndex((p) => p.property === 'Si');
    check('silicon, the same in all these waters, goes with nothing', Number.isNaN(o.water[12][Si]) && Number.isFinite(o.water[12][pH]) && !all.rows.some((r) => r.property === 'Si') && all.rows.length > 20);
    check('between the elements: 1 with itself, the same both ways', o.between.every((row, i) => row[i] === 1 && row.every((v, j) => v === o.between[j][i])));
    const am = plan.elements.findIndex((E) => E.el === 'Am'), cm = plan.elements.findIndex((E) => E.el === 'Cm');
    const together = (analogueDraws) => {
      const p = M.compile(D.SRSITE, { analogueDraws });
      const j = R.overview({ ...run, plan: p, res: M.run(p, waters.slice(0, 1), { ...cfg, n: 500, draw: 'fixed' }) });
      while (!j.step(50));
      return j.result().between[am][cm];
    };
    // Not 1: NaAm(CO3)2·5H2O(s), which controls Am at times, has no counterpart for Cm.
    check('Cm drawn with the Am numbers goes with Am in one water, and otherwise does not', together(true) > 0.6 && Math.abs(together(false)) < 0.15, `${together(true)} ${together(false)}`);

    const U = 12, w = waters[0];
    const g = R.grid(plan, w, U, 'pH', 'HCO3', [6, 10], [-4, -2], 5, 3);
    const at = M.evaluateWater(plan, { ...w, pH: 8, HCO3: 1e-3 }, plan.nominal).elements[U];
    is('a map of two properties holds the solubility of each water', [g.logS[1][2], g.control[1][2], g.x, g.y], [Math.log10(at.S), at.control, [6, 7, 8, 9, 10], [-4, -3, -2]]);
    is('…and nothing where there is no water', R.grid(plan, w, U, 'I', 'pH', [-0.1, 0.1], [7, 7], 2, 1).control[0][0], -1);
    const sp = R.speciesSweep(plan, w, U, 'pH', 6, 10, 9);
    check('the species along a sweep share out the whole', sp.x.length === 9 && sp.x.every((_, i) => Math.abs(sp.species.reduce((a, q) => a + q.share[i], 0) - 1) < 1e-12));
    near('2σ along a sweep is the linearised one', R.sigmaAlong(plan, w, U, 'pH', [w.pH])[0], 2 * M.analyse(plan, w).elements[U].sigma, 1e-12);
    is('…from the one end to the other', [sp.x, sp.control[4]], [[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10], M.evaluateWater(plan, { ...w, pH: 8 }, plan.nominal).elements[U].control]);
    is('the range of a sweep starts round the water', [R.usualRange('pH', w), R.usualRange('I', w), R.usualRange('Si', w)], [[4.7, 9.7], [0, 0.5], [-6, -1]]);
    is('…and stays where there are waters', [['I', 1.75], ['Eh', -143], ['Eh', -450], ['Eh', 260], ['pH', 12.5], ['pH', 1], ['Cl', 0.153]].map(([k, x]) => R.usualRange(k, { [k]: x })), [[0, 2.63], [-500, 300], [-550, 300], [-500, 360], [10, 14], [0, 3.5], [-3.32, 1]]);
    is('…which end at these', R.BOUNDS, { pH: [0, 14], I: [0, 30], Eh: [-1500, 1500], ...Object.fromEntries(['HCO3', 'SO4', 'Cl', 'Ca', 'Na', 'Si', 'Fe'].map((k) => [k, [-20, 1]])) });

    const kept = R.keep(run, 'one');
    const other = { ...run, cfg: { ...run.cfg, seed: 4 }, edits: [{ el: 'U', id: 'Coffinite', text: 'log K° −4 → −3' }] };
    is('what differs between two runs', R.differences(kept, other), [['Seed', '3', '4'], ['Thermodynamic data', 'SR-Site', 'SR-Site with 1 change'], ['U Coffinite', 'as SR-Site', 'log K° −4 → −3']]);
    is('nothing between a run and itself', R.differences(kept, run), []);
    const alone = (fixedWater, of = run.waters) => R.settings({ ...run, waters: of, cfg: { ...run.cfg, draw: 'fixed', fixedWater } }).find(([k]) => k === 'The one water')[1];
    is('the one water by its name, or by its row', [alone(2), alone(2, run.waters.map(({ id, ...x }) => x)), R.settings(run).find(([k]) => k === 'The one water')[1]], [waters[2].id, 'row 3', '']);
    is('…nor between how they are set', [R.settings(run).slice(0, 5), R.settings({ ...run, addMg: false, options: { ...run.options, version: 'A' } }).slice(2, 4)],
      [[['Groundwater', 'six waters'], ['Waters', '6'], ['Mg added to Ca', 'yes'], ['Redox and iron', 'Version B: magnetite/goethite'], ['Every term from the reactions', 'no']], [['Mg added to Ca', 'no'], ['Redox and iron', 'Version A: Eh and [Fe]tot from the table']]]);
    is('an entry of the water’s and an element by their names', [{ el: 'major', kind: 'species', id: 'HCO3-' }, { el: 'Sr', kind: 'element', id: 'Sr' }, { el: 'U', kind: 'solid', id: 'Coffinite' }].map(R.changeName), ['major ions HCO3-', 'Sr', 'U Coffinite']);
    const wide = { S: [Float64Array.from({ length: 30000 }, (_, i) => 10 ** (-9 + i / 10000))], n: 30000 };
    const small = R.keep({ res: wide, plan: { elements: [plan.elements[0]] }, waters, cfg: run.cfg, options: plan.options, summary: [{ stats: {}, q: [], counts: [] }] }, 'long').elements.Sr;
    is('a long run is kept as its quantiles', [small.values.length, small.n, small.values[0], small.values[20000]], [20001, 30000, R.sorted(wide, 0)[0], R.sorted(wide, 0)[29999]]);
    const ks = M.ksSorted(kept.elements.U.values, s);
    is('a kept run is the run', [ks.D, kept.elements.U.stats.p50 === u.stats.p50], [0, true]);
    is('a reference in mol/m³ in the page’s unit', [Array.from(R.referenceLogs([1, 1e-3], 1e-3)), Array.from(R.referenceLogs([1, 1e-3]))], [[-6, -3], [-3, 0]]);

    const write = (r) => r.map(IO.csvCell).join(',');
    const text = [...R.csvParts(run, write)].join('');
    is('the CSV in pieces is the CSV in one', text === IO.toCsv(R.realisationRows(run)), true);
    const inputs = [...R.inputParts(run, write)].join('').split('\n');
    is('the sampled constants, one column each', [inputs.length, inputs[1].split(',').length], [3001, 226]);
    const doc = JSON.parse([...R.jsonParts(run, { app: K.APP, kind: 'results' })].join(''));
    check('the JSON in pieces is JSON with every realisation', doc.S.U.length === 3000 && doc.S.U[2999] === res.S[12][2999] && doc.waterRow[0] === res.waterIndex[0] + 1 && doc.controllingSolid.Pb.length === 3000);
    is('the percentiles as rows', [R.percentileRows(run).length, R.percentileRows(run)[13][5]], [21, run.summary[12].stats.p50]);
    const share = R.solidRows(run).slice(1);
    is('the solids as rows: how often each controls, and of how many', [share.length, share.filter((r) => r[0] === 'Am').map((r) => r[2]), share.filter((r) => r[0] === 'Am').map((r) => r[3] * 3000)], [plan.elements.reduce((a, E) => a + E.solids.length, 0), run.summary[15].counts, run.summary[15].counts].map((x, i) => (i === 2 ? x.map((k) => k / 3000 * 3000) : x)));
    const seventh = R.realisationRows(run, 7)[7];
    is('a realisation as a row', [seventh.length, seventh[0], seventh[1], seventh[2], seventh[3 + 12], seventh[23 + 12]], [43, 7, res.waterIndex[6] + 1, waters[res.waterIndex[6]].id, res.S[12][6], plan.elements[12].solids[res.control[12][6]].id]);
    is('…and its constants', inputs[7].split(',').slice(0, 4).map(Number), [7, res.waterIndex[6] + 1, res.inputs.values[0][6], res.inputs.values[1][6]]);
    check('a settings list has the same rows for every run', R.settings(run).length === R.settings(other).length && R.settings(run).every(([k], i) => R.settings(other)[i][0] === k));
  },

  async 7() {
    is('SR-Site’s data have no changes', [K.changes(D.SRSITE), K.diff(D.SRSITE)], [[], null]);
    const data = D.clone(D.SRSITE);
    const U = data.elements.find((E) => E.el === 'U');
    U.solids[0].logK += 0.5;
    U.solids[1].use = false;
    U.species.splice(2, 1);
    U.species.push({ id: 'UCl+3', rx: 'UO2+2 + H+ + Cl- = UCl+3 + 0.5 O2(g) + H2O', logK: -9, dlogK: 0.3 });
    data.major.find((s) => s.id === 'HCO3-').dlogK = 0.1;
    const ch = K.changes(data);
    is('five changes, each told', ch.map((c) => [c.el, c.what, c.fields]), [['major', 'changed', ['dlogK']], ['U', 'added', []], ['U', 'removed', []], ['U', 'changed', ['logK']], ['U', 'changed', ['use']]]);
    is('…in words', ch.map((c) => c.text), ['ΔlogK 0.02 → 0.1', 'added, log K° −9 ± 0.3', 'removed', 'log K° 34.02 → 34.52', 'left out of the minimum']);
    const begun = D.clone(D.SRSITE);
    begun.elements.find((E) => E.el === 'U').solids.push({ id: 'new solid 1', rx: '', logK: null, dlogK: 0, off: true });
    is('one that is not whole yet is no change, and is kept with the others', [K.changes(begun), K.apply(K.diff(begun)).elements.find((E) => E.el === 'U').solids.at(-1).off], [[], true]);
    const back = K.cleanData(K.apply(K.diff(data)));
    const entries = (d) => JSON.stringify([d.major, d.elements.map((E) => [E.species, E.solids])].map((x) => x));
    is('the differences put back give the same data', entries(back), entries(K.cleanData(data)));
    // Elements that are not as SR-Site's: one gone, one more, one under another master species.
    const others = D.clone(D.SRSITE);
    others.elements.splice(0, 1);
    others.elements.push({ el: 'Mo', name: 'Molybdenum', master: 'MoO4-2', species: [], solids: [{ id: 'CaMoO4(s)', rx: 'CaMoO4(s) = Ca+2 + MoO4-2', logK: -7.9 }] });
    others.elements.find((E) => E.el === 'U').master = 'U+4';
    is('elements that are others', K.changes(others).map((c) => [c.el, c.kind, c.what, c.text]), [['U', 'element', 'changed', 'master species UO2+2 → U+4'], ['Mo', 'element', 'added', 'added, with 0 species and 1 solid'], ['Sr', 'element', 'removed', 'removed']]);
    is('…come back from their differences too', K.cleanData(K.apply(JSON.parse(JSON.stringify(K.diff(others))))).elements, K.cleanData(others).elements);
    const torn = D.clone(D.SRSITE);
    torn.elements[12].solids.push(D.clone(torn.elements[12].solids[0]), { id: 'bad', rx: 'a = b', logK: 'x' });
    torn.elements.push(D.clone(torn.elements[3]), { name: 'nothing' });
    const mended = K.read({ app: K.APP, kind: 'data', data: torn });
    is('what is twice in a file, or not whole, is left out and named', [mended.data.elements.length, K.changes(mended.data), mended.notes], [20, [], [`4 of its entries are left out, without a reaction, a constant or a name of their own: U ${torn.elements[12].solids[0].id}, U bad, a second Nb, an element without its name or its master species.`]]);
    is('what is no dataset', [K.cleanData(null), K.cleanData({ major: [], elements: [] }), K.cleanData({ major: 'x' })], [null, null, null]);
    check('a field of the wrong kind is left out', K.cleanEntry({ id: 'a', rx: 'b', logK: 'x' }) === null && K.cleanEntry({ id: 'a', rx: 'b', logK: 1, dlogK: -3 }).dlogK === 0);
    is('settings out of range are as they start', [K.run({ n: 5e9, seed: -1, draw: 'all', lhs: 'yes' }), K.options({ version: 'C', limit: -1 }), K.run({ seed: 2 ** 31 }).seed, K.run({ n: 1000001 }).n], [K.RUN, K.OPTIONS, 1, 6916]);
    is('…and the outermost are taken', [K.run({ n: 1, seed: 0, fixedWater: 0 }), K.run({ n: 1000000, seed: 2 ** 31 - 1 })], [{ ...K.RUN, n: 1, seed: 0, fixedWater: 0 }, { ...K.RUN, n: 1000000, seed: 2147483647 }]);
    const { ehExact, ...starts } = K.OPTIONS, { ehFactor, ...usual } = M.DEFAULT_OPTIONS;
    is('a case starts as the calculation does', [starts, ehExact, ehFactor, K.RUN], [usual, false, 0.059, Object.fromEntries(Object.keys(K.RUN).map((k) => [k, M.DEFAULT_RUN[k]]))]);
    const full = { id: 'x', rx: 'a = b', logK: -1, dlogK: 0.2, use: false, fixed: true, off: true, depth: 3, qSRSite: [0, 1, 2, 3, 4, 5, 6], ligSRSite: { CO3: 3 } };
    is('an entry with all it can have', K.cleanEntry(full), full);
    is('…and what it cannot', K.cleanEntry({ ...full, use: 'no', fixed: 0, off: 0, depth: 12, qSRSite: [1], ligSRSite: { X: 1 }, onclick: 1 }), { id: 'x', rx: 'a = b', logK: -1, dlogK: 0.2 });
    is('one that is begun has no constant; one that counts must have', [K.cleanEntry({ id: 'x', rx: '', logK: null, off: true }), K.cleanEntry({ id: 'x', rx: '', logK: null }), K.cleanEntry({ id: '', rx: '', logK: 1 })], [{ id: 'x', rx: '', logK: null, dlogK: 0, off: true }, null, null]);
    is('a dataset keeps what it is called, and its elements what they are', (({ id, label, elements }) => [id, label, elements.map((E) => [E.el, E.name, E.master, E.analogue])])(K.cleanData({ ...D.SRSITE, id: 'mine', label: 'My data' })), ['mine', 'My data', D.SRSITE.elements.map((E) => [E.el, E.name, E.master, E.analogue])]);

    const table = { name: 'mine.csv', waters: waters.slice(0, 7).map(({ Eh, ...w }) => w), notes: ['a note'] };
    const use = { text: 'Lax', domain: '', range: true };
    const state = { options: { ...K.OPTIONS, reactionTerms: true }, run: { ...K.RUN, n: 500 }, units: 'molm3', addMg: false, example: '', table, data, water: { row: 2, edits: { pH: 9 } }, tab: 'dist', el: 'U' };
    const doc = K.read(JSON.parse(JSON.stringify(K.make(state))));
    is('a case written and read again', [doc.kind, doc.options, doc.run, doc.units, doc.addMg, doc.table, doc.water, doc.use], ['case', state.options, state.run, 'molm3', false, table, state.water, undefined]);
    is('…with the choice of its waters', K.read(K.make({ ...state, table: { ...table, use } })).use, use);
    is('…with its data', entries(doc.data), entries(K.cleanData(data)));
    const link = await K.toLink(state);
    const linked = await K.fromLink(`#${link.hash}`);
    is('and in a link', [link.waters, linked.options, linked.table, entries(linked.data), linked.tab, linked.el], [true, state.options, table, entries(K.cleanData(data)), 'dist', 'U']);
    check('…that is an address of its own', K.isLink(`#${link.hash}`) && !K.isLink('#help-data') && /^case=d1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/.test(link.hash) && link.hash.length < 4000, `${link.hash.length} characters`);
    await refused('a link cut short', () => K.fromLink(link.hash.slice(0, -12)), /not whole/);
    await refused('a link with a letter changed', () => K.fromLink(link.hash.replace(/.(.{40})$/, (m, r) => (m[0] === 'A' ? 'B' : 'A') + r)), /not whole/);
    await refused('something else after the #', () => K.fromLink('case=hello'), 'it is not written in a way this page reads');
    const many = { ...state, table: { name: 'big.csv', notes: [], waters: Array.from({ length: 5000 }, (_, i) => ({ ...waters[0], pH: 7 + i / 5000 })) } };
    const named = await K.toLink(many);
    is('a table too long for a link is named in it', [named.waters, (await K.fromLink(named.hash)).wanted, (await K.fromLink(named.hash)).table], [false, 'big.csv', null]);
    const ex = K.make({ ...state, example: 'tr1061', table: { name: 'x', waters } });
    is('a built-in example is named, not written out', [ex.example, ex.groundwater.waters], ['tr1061', undefined]);
    is('…and read again', (({ example, table: t, wanted }) => [example, t, wanted])(K.read(ex)), ['tr1061', null, '']);
    const pause = (ms) => new Promise((go) => { setTimeout(go, ms); });
    await pause(5);
    is('the same case has the same link whenever it is made', (await K.toLink(state)).hash, link.hash);
    // Links that were given away stay readable: two from the day they came to be.
    const first = await K.fromLink('case=d1.RVJda9tAEPwrYp5SvBWybKdhoQ-lKRhKK2hi-lD6cNGt5COnO3F38gdG_73ISp2XhZmdHYbdvUD1PRivB58-RtP1VprB1cl4F0F4NU6DUasoIBwkROMduCT4ftbw5Z3GFxCCqOv4s4QughtloxB6b89PyZt6b3wnKZxvnWhca-WXqrY3SvbfTqpON6ycsr4d5DGo47ulNZ1J4CIvliMhDG7K4sDLoigIUUSD1yXB7iM4hUEIOqgjGEE5HaQHoTEn0b9VkgAuCAcVzs-Ps3okDM6kCEbnbbcCQWn9o_3vJSc1bQuMFJbF_RKENvjB6eNs5wZrCW_gguCP4BVB9NXzgn4Lfsg340io98q1cmXFSiduVuymEr01OoL_XGCmU3z1TWOcSdM9wgmM3ZOp1nfxQ7bIymy7yBZZkW-yqrxrJ2pbVtnnbFeVi3JC60kMgvXtd_CqyDcEPYP7fPNp_DtOeZJ6ASPK9QXEgvGzx_gP.8d738eff');
    is('a link of 2026-12-23 with an example, one change and another water', [first.example, first.options.version, first.run.n, first.run.seed, first.units, first.water, first.tab, first.el, K.changes(first.data).map((c) => [c.el, c.id, c.text])],
      ['tr1061', 'A', 1000, 42, 'molm3', { row: 3, edits: { pH: 8.5 } }, 'sens', 'Np', [['U', 'Coffinite', 'log K° 31.02 → 30.5']]]);
    const second = await K.fromLink('case=d1.TZBPj9owEMW_yzsPkZMAS3wsuytW2xapbNVDlIObGLCI7ch2-CPEd6-csGx9sOTfvPdmPFeIrgPH4WjDxCvdtXLbmzooazwIB2UacNTCSxCO0nllDXhGsN2o4dcvjG8gOCkG-4d02oNvReslobPtZROsqvfKahnc5VHxyuxa-UusVw8k9y9nUYfHWxjR2l0vn504fUW2SqsAzhKW3giuN3EWAz4v0jnBS9mAp4R278GD6yWhceIEDidM42QHwladZfNHBOnAGeEo3OXjeVTfCL1RwYND2_awA0E0zY_dZ5Y8i7gscICwc7Y3zWkMusIIHQvhZJPaH0EwNkgPXlaE2ra9HvemGvASr9Z5LdwBhO_iLLVwqAjdCrx8SjJ6SoqK8AZesiQtiCVslleE1XKdD4yxLIuU5WlF2KyndzobaRrFy3a0z_LI8hi4FKMuz7Li_zMbXPNsWhHiZ4esYvAxNo305925GIbJI3q_61gx6tIINwq8TOUkYzTcFeFlD15O0imjSbaI4FV-Oll-78HYorrdCEH8BYfvtRbuAoJswfEbt38.6d40fcf8');
    is('…and one with a table of its own', [second.table.name, second.table.waters.map((w) => [w.id, w.pH, w.Cl]), second.data], ['two.csv', waters.slice(0, 2).map((w) => [w.id, w.pH, w.Cl]), null]);
    const cut = (n) => link.hash.replace(/^(case=d1\..{20}).*?(\..*)$/, (m, a, z) => a + m.slice(a.length + n, m.length - z.length) + z);
    for (const n of [1, 2, 3]) await refused(`a link that has lost ${n} of its letters`, () => K.fromLink(cut(n)), /not whole/);
    const begunOnly = K.make({ ...state, data: begun });
    is('a solid that is only begun is in the file', begunOnly.data.elements.find((E) => E.el === 'U').solids.at(-1).id, 'new solid 1');
    is('SR-Site’s data are not', K.make({ ...state, data: D.SRSITE }).data, null);
    is('a case of version 1, which only named its table', (({ wanted, table: t, run: r }) => [wanted, t, r.n])(K.read({ app: K.APP, kind: 'case', version: 1, options: {}, run: { n: 10 }, groundwater: 'old.csv' })), ['old.csv', null, 10]);
    await refused('a file of something else', () => K.read({ app: 'other' }), 'it is not a file written by this page');
    await refused('…or of nothing', () => K.read(null), 'it is not a file written by this page');
    const poor = K.read({ app: K.APP, kind: 'case', groundwater: { name: 'a', waters: [{ ...waters[0], row: 5 }, { ...waters[1], row: 'column 3' }, { pH: 7 }] } });
    is('a table of which some waters cannot be used', [poor.table.waters.map((w) => w.row), poor.notes], [[5, 'column 3'], ['1 of its waters could not be used.']]);
    is('the limits of a water', [{ pH: 0 }, { pH: 14 }, { pH: 14.1 }, { pH: -0.1 }, { I: 30 }, { I: 31 }, { Cl: 0 }, { Cl: 20 }, { Cl: 21 }].map((x) => K.cleanWaters([{ ...waters[0], ...x }]).length), [1, 1, 0, 0, 1, 0, 0, 1, 0]);
    await refused('a data file with no data', () => K.read({ app: K.APP, kind: 'data' }), 'there are no thermodynamic data in it');
    is('waters that cannot be are not taken from a file', K.cleanWaters([waters[0], { ...waters[0], pH: 72 }, { ...waters[0], Cl: -1 }, { pH: 7 }, null, 'x']).length, 1);
    is('…nor what is not a water’s', Object.keys(K.cleanWaters([{ ...waters[0], onclick: 'x', __proto__: null }])[0]).includes('onclick'), false);
  },

  8() {
    const finish = (kind, input, ms = 5) => {
      const job = J.start(kind, input);
      let steps = 0;
      const far = [job.done];
      while (!job.step(ms)) { steps++; far.push(job.done); }
      far.push(job.done);
      if (far[0] !== 0 || far.some((x, i) => (i && x < far[i - 1]) || x > job.total + 1e-9) || job.total - job.done > 1e-9) check(`${kind}: from nothing to all of it, and never back`, false, `${far.slice(0, 5)} … ${far.slice(-3)} of ${job.total}`);
      const once = J.start(kind, input);
      if (!once.step(1e9)) check(`${kind}: a step takes the time it is given`, false);
      return { r: job.result(), job, steps };
    };
    const input = { data: D.SRSITE, options: {}, waters: waters.slice(0, 6), cfg: { n: 2500, seed: 9 } };
    const { r, job, steps } = finish('run', input);
    const direct = M.run(plan, input.waters, input.cfg);
    check('a run in steps is the run in one go', steps > 2 && r.res.S.every((S, e) => S.every((x, i) => x === direct.S[e][i])) && r.res.control.every((c, e) => c.every((x, i) => x === direct.control[e][i])));
    const slow = J.start('run', input), far = [slow.done];
    while (!slow.step(1)) far.push(slow.done);
    check('…and tells how far it is, from nothing to all of it and never back', far[0] === 0 && far.length > 5 && far.every((x, i) => !i || x >= far[i - 1]) && Math.abs(slow.done - slow.total) < 1e-9 && job.total === slow.total, JSON.stringify([far.slice(0, 4), slow.done, slow.total]));
    const b = J.buffers(job.transfer(r));
    check('its arrays are handed over once each', b.length === new Set(b).size && [r.res.S[0], r.res.control[19], r.res.waterIndex, r.res.inputs.values[7], r.summary[3].q].every((a) => b.includes(a.buffer)));
    const split = finish('split', { ...input, row: 2 }).r;
    const gw = M.run(plan, input.waters, { ...input.cfg, varyTD: false }), td = M.run(plan, input.waters, { ...input.cfg, draw: 'fixed', fixedWater: 2 });
    is('the split is the two runs', [split.water[12].stats.p95, split.constants[12].stats.p5], [M.describe(gw.S[12]).p95, M.describe(td.S[12]).p5]);
    const fits = finish('fits', { samples: [direct.S[0], null, direct.S[12]] }).r;
    is('the fits are SFModel.fitDistribution’s', fits, [M.fitDistribution(direct.S[0]), null, M.fitDistribution(direct.S[12])]);
    const table = T.open(IO.parseDelimited('Name;pH;Ca (mg/L);Na (mg/L);Cl (mg/L);SO4 (mg/L);Alkalinity (mg/L)\nA;7,2;934;2041;5424;653;108\nB;7,9;234;970;1480;123;191'));
    is('a table read as a job is the table read at once', finish('read', { data: D.SRSITE, options: {}, table, how: { below: 'half' } }).r, T.read(table, { below: 'half', plan }));
    const all = finish('waters', { data: D.SRSITE, options: {}, waters }).r;
    const one = M.evaluateWater(plan, waters[3], plan.nominal), rep = W.report(plan, waters[3]);
    is('every water by itself', [all.logS[12][3], all.control[12][3], all.balance[3], all.siderite[3], all.flags[6].includes('I')], [Math.log10(one.elements[12].S), one.elements[12].control, rep.balance, rep.siderite, true]);
    is('…and what is told of it', [all.I[3], all.Eh[3], all.pe[3], all.calcite[3], all.Fe2[3]], [rep.I, rep.gw.Eh, rep.gw.pe, rep.gw.siCalcite, rep.gw.lig[M.LIG.Fe]]);
    const noEh = finish('waters', { data: D.SRSITE, options: { version: 'A' }, waters: [waters[0], waters[8]] }).r;
    is('one that cannot be calculated has no solid and no number', [noEh.control[0][0] < 255, noEh.control[0][1], noEh.logS[0][1], noEh.Eh[1], noEh.flags[1].includes('needs')], [true, 255, NaN, NaN, true]);
    refused('an error in the data is told', () => J.start('run', { ...input, data: { ...D.SRSITE, elements: [{ el: 'U', name: 'Uranium', master: 'UO2+2', species: [], solids: [{ id: 'bad', rx: 'X = Y', logK: 0 }] }] } }), /^U bad: /);
    refused('a job there is not', () => J.start('nothing', {}), 'there is no such calculation: nothing');
  },
};

async function local() {
  const file = path.join(__dirname, 'local', 'psar.json');
  if (!fs.existsSync(file) || (parts.length && !parts.includes(4))) return;
  const psar = JSON.parse(fs.readFileSync(file, 'utf8'));
  const head = ['pH', '[Ca]tot (m)', '[Cl]tot (m)', '[Na]tot (m)', '[SO4-2]tot (m)**', '[Si]tot (m)', 'IS (mol/kg)', '[HCO3-] (m)*'];
  const keys = ['pH', 'Ca', 'Cl', 'Na', 'SO4', 'Si', 'I', 'HCO3'];
  const t = T.open([head, ...psar.waters.map((w) => keys.map((k) => w[k]))]);
  const got = T.read(t, { plan });
  check('the PSAR groundwaters under their own header: all of them, to the last digit, without a doubt', got.waters.length === psar.waters.length && t.doubts.length === 0 && got.left.length === 0 && got.waters.every((w, i) => keys.every((k) => w[k] === psar.waters[i][k])), `${got.waters.length} waters, ${t.doubts.map((d) => d.text).join(' ')} ${got.left.slice(0, 2).map((x) => x.why).join(' ')}`);
}

(async () => {
  for (const k of Object.keys(PARTS)) if (!parts.length || parts.includes(Number(k))) await PARTS[k]();
  await local();
  console.log(`${checks} checks, ${failures.length} failed${failures.length ? `: ${failures.join('; ')}` : ''}`);
  process.exitCode = failures.length ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
