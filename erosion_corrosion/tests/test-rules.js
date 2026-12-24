#!/usr/bin/env node
/* ==========================================================================
   THE RULES OF EROSION_CORROSION.HTML THAT HAVE NO PAGE IN THEM

   What the page does with what is typed and saved, and with what a run gives.
   test-model.js proves the model and test-files.js the readers; this proves
   the rest of the scripts that run without a page:

     text      ec-text.js      numbers as people write them, units, lists of
                               values, numbers as the page writes them
     ticks     ec-text.js      the marks along a log axis
     case      ec-case.js      a typed value, a case out of anything, presets,
                               differences, names, what cannot be run
     idle      ec-case.js      "not used", held against the model itself
     hints     ec-case.js      what is odd in a case, and what puts it right
     steps     ec-case.js      undo and redo
     links     ec-case.js      a case in a web address
     outputs   ec-results.js   the key outputs, the steps from all holes to the
                               failures, what each criterion rejects
     times     ec-results.js   counts against time
     holes     ec-results.js   one hole's numbers, its copper, the map
     curves    ec-results.js   distributions and their percentiles
     tables    ec-results.js   rows, their order, the Excel sheets
     vary      ec-vary.js      variations: values, plans, runs, their order

   What a result is held to is a count made here in the plainest way, or the
   model run again with a setting changed.

       node erosion_corrosion/tests/test-rules.js [--verbose] [text case …]

   Exit status is 0 when every check passes.
   ========================================================================== */
'use strict';

const path = require('path');
const { check, same, near, says, refusal, run } = require('./checks.js');

const js = path.join(__dirname, '..', 'js');
const T = require(path.join(js, 'ec-text.js'));
const M = require(path.join(js, 'ec-model.js'));
const H = require(path.join(js, 'ec-hydro.js'));
const S = require(path.join(js, 'ec-hsdata.js'));
const X = require(path.join(js, 'ec-example.js'));
const C = require(path.join(js, 'ec-case.js'));
const R = require(path.join(js, 'ec-results.js'));
const V = require(path.join(js, 'ec-vary.js'));

const PARTS = {};
const made = new Map();
/** The made-up layout's realisation k; the same table each time it is asked for. */
const layout = (k) => { if (!made.has(k)) made.set(k, X.make(k)); return made.get(k); };

/** A case with some parameters set, and a run of it as the page makes one. */
function kaseOf(set = {}, rest = {}) { const k = { ...C.fresh(), ...rest }; Object.assign(k.params, set); return k; }
function runOf(kase = C.fresh(), reals = [1, 2, 3], tables = reals.map(layout)) {
  const sulphide = C.sulphide(kase);
  return { out: M.evaluateMany(tables, sulphide.values, kase.params), tables, names: tables.map((t) => t.name), kase, sulphide, label: 'A case' };
}
/** A table of holes given by a few columns each, the rest 0. */
function tableOf(rows, name = 'few') {
  const h = H.emptyHydro(name, 'test', rows.length);
  rows.forEach((r, i) => { h.id[i] = r.id ?? i + 1; for (const c of H.COLUMNS) h[c][i] = r[c] ?? 0; });
  H.finish(h);
  return h;
}

/** Eight holes, one or two of each kind. Their numbers were worked out from the formulas of the page's Help in another program. */
function eight() {
  const t = tableOf([
    { id: 'A-1', u0: 0.0123456, trapp: 1.23456e-4, tw: 98.7654, f: 1234567, flen: 12.3456 },              // fails for one sulphide value
    { id: 'A-2', u0: 0.0123456, trapp: 1.23456e-4, tw: 98.7654, f: 1234567, flen: 12.3456, okflag: 1 },   // would, without a path to the surface
    { id: 'A-3', u0: 0.1, trapp: 1e-4, fpc: 1, efpc: 6, flen: 1500 },                                     // rejected
    { id: 'A-4' },                                                                                        // no fracture
    { id: 'A-5', u0: 1e-5, trapp: 1e-4, flen: 10 },                                                       // keeps its buffer
    { id: 'A-6', u0: 1e-3, trapp: 1e-5, flen: 10 },                                                       // loses it, and is never corroded through
    { id: 'A-7', trapp: 1e-4 },                                                                           // a fracture that nothing flows in
    { id: 'A-8', u0: 0.5, trapp: 5e-4, tw: NaN, f: 0.5, flen: 20 },                                       // fails for sixteen
  ]);
  t.x = Float64Array.of(1234567.8, NaN, 0, 0, 0, 0, 0, 0);
  t.y = Float64Array.of(7654321.9, NaN, 0, 0, 0, 0, 0, 0);
  t.z = Float64Array.of(-468.7654, NaN, 0, 0, 0, 0, 0, 0);
  return t;
}

/* ======================================================================
   Numbers, units, lists of values
   ====================================================================== */
PARTS.text = () => {
  const YEAR = 31536000;
  same('"100,000 1,000,000" where only large numbers are meant', ['100,000 1,000,000', '1,200, 2,400', '8,969', '1,200,30', '0,200', '12,3', '1.234,567', '100,000..1,000,000:100,000 yr'].map(T.noThousands),
    ['100000 1000000', '1200, 2400', '8969', '1,200,30', '0,200', '12,3', '1.234,567', '100000..1000000:100000 yr']);
  same('numbers as people write them', ['0.047', '0,047', '1 000 000', '1\u00a0000\u202f000', '1,000,000', '1,234.5', '1.234,5', '6·10⁻⁶', '6*10^-6', '6 x 10^-6', '10^-7', '−10⁻⁷', '1.0D-6', '−3', '.5', '5.', '1 234,5', 7].map(T.number),
    [0.047, 0.047, 1e6, 1e6, 1e6, 1234.5, 1234.5, 6e-6, 6e-6, 6e-6, 1e-7, -1e-7, 1e-6, -3, 0.5, 5, 1234.5, 7]);
  same('what is no number', ['', ' ', 'abc', '1 00', '12 3456', '1,2,3', '1.2.3', '1e400', '0x10', '--1', 'Infinity', '1,00.5', null].map((s) => Number.isNaN(T.number(s))), Array(13).fill(true));
  same('"1,200" can be read in two ways, "0,200" and "1,20" in one', ['1,200', '12,345', '-1,200', '0,200', '1,20', '1,2000', '1,200.5', '1,200,300'].map(T.ambiguous), [true, true, true, false, false, false, false, false]);

  const factor = [
    ['mm', 'm', 1e-3], ['µm', 'm', 1e-6], ['μm', 'm', 1e-6], ['[cm]', 'm', 1e-2], ['(km)', 'm', 1e3], ['', 'm', 1], ['furlong', 'm', NaN],
    ['m2/yr', 'm²/s', 1 / YEAR], ['m²/a', 'm²/s', 1 / YEAR], ['m2 yr-1', 'm²/s', 1 / YEAR], ['m²·år⁻¹', 'm²/s', 1 / YEAR], ['cm²/s', 'm²/yr', 1e-4 * YEAR], ['m/s', 'm/yr', YEAR], ['mm/year', 'm/yr', 1e-3],
    ['%', '−', 0.01], ['‰', '−', 1e-3], ['t', 'kg', 1000], ['g', 'kg', 1e-3], ['ka', 'yr', 1000], ['Ma', 'yr', 1e6], ['days', 'yr', 86400 / YEAR], ['g/cm3', 'kg/m³', 1000], ['g/mol', 'kg/kmol', 1], ['mPa·s', 'Pa·s', 1e-3], ['rad', '°', 180 / Math.PI],
    ['mM', 'M', 1e-3], ['uM', 'M', 1e-6], ['M', 'mM', 1000], ['mol/m3', 'mM', 1], ['mmol/L', 'M', 1e-3], ['mg/L', 'M', 1e-3 / 32.066], ['m', 'M', NaN],
    ['kg/(m²·yr)', 'kg/(m²·yr)', 1], ['kg/m/yr', 'kg/(m·yr)', 1], ['kg', 'kg/(m·yr)', NaN],
  ];
  same('what a unit is worth in another', factor.map(([typed, unit]) => T.unitFactor(typed, unit)), factor.map((f) => f[2]));
  // every name of every unit, with what it is worth: a slip here would be a wrong input without a word
  const all = {
    m: 'm 1, dm 0.1, cm 0.01, mm 0.001, µm 1e-6, km 1000', '−': '- 1, % 0.01, ‰ 0.001', kg: 'kg 1, g 0.001, t 1000, ton 1000, tonnes 1000',
    'm²/yr': 'm2/yr 1, cm2/yr 1e-4, mm2/yr 1e-6', 'm²/s': 'm2/s 1, cm2/s 1e-4, mm2/s 1e-6', 'm/yr': 'm/yr 1, dm/yr 0.1, km/yr 1000',
    M: 'M 1, mol/L 1, mol/dm3 1, mM 0.001, mmol/L 0.001, mol/m3 0.001, µM 1e-6, µmol/L 1e-6', mM: 'mM 1, mmol/L 1, mol/m3 1, M 1000, mol/L 1000, µM 0.001, µmol/L 0.001',
    yr: 'yr 1, a 1, y 1, year 1, years 1, år 1, ka 1000, ky 1000, kyr 1000, Ma 1e6, My 1e6, Myr 1e6', s: 's 1, h 3600, d 86400, days 86400', 'kg/m³': 'kg/m3 1, g/cm3 1000, kg/L 1000, kg/dm3 1000, t/m3 1000',
    'kg/kmol': 'kg/kmol 1, g/mol 1, kg/mol 1000', 'Pa·s': 'Pa·s 1, mPa·s 0.001, cP 0.001', '°': '° 1, deg 1, degrees 1', 'm/s²': 'm/s2 1', 'kg/(m·yr)': 'kg/m/yr 1, kg/(m·yr) 1', 'kg/(m²·yr)': 'kg/m2/yr 1, kg/(m2·a) 1',
  };
  for (const [unit, list] of Object.entries(all)) { const names = list.split(', ').map((x) => x.split(' ')); same(`each name of a unit for ${unit}`, names.map(([n]) => T.unitFactor(n, unit)), names.map(([, f]) => Number(f))); }
  same('and those that hang on the year or on sulphur', [T.unitFactor('s', 'yr', 100), T.unitFactor('d', 'yr'), T.unitFactor('days', 'yr'), T.unitFactor('µg/L', 'M'), T.unitFactor('m/s', 'm/yr', 100)], [0.01, 1 / 365, 1 / 365, 1e-6 / 32.066, 100]);
  same('a number in a unit is that number to its last digit', Array.from({ length: 999 }, (_, i) => (i + 1) / 100).filter((x) => T.inUnit(x, 1e-3) !== Number(`${x}e-3`)), []);
  same('and one with more digits than are written by hand is not rounded', T.inUnit(1 / 3, 3), 1);
  const unknown = M.PARAMS.filter((d) => d.unit && T.unitFactor(d.unit, d.unit) !== 1).map((d) => d.key);
  same('every parameter\'s own unit is understood', unknown, []);

  const q = (s, unit) => { const r = T.quantity(s, unit); return r.error || r.value; };
  same('a number with its unit', [q('47 mm', 'm'), q('4,7cm', 'm'), q('25 %', '−'), q('1e-13 m²/s', 'm²/yr'), q('6·10⁻⁶ M', 'M'), q('100 000 yr', 'yr'), q('100 ka', 'yr'), q('0.047', 'm'), q('5.', 'm')], [0.047, 0.047, 0.25, 1e-13 * YEAR, 6e-6, 1e5, 1e5, 0.047, 5]);
  says('both readings of "1,200" are given', q('1,200 kg', 'kg'), '1,200 can be read as 1200 or as 1.200');
  says('a unit of another kind', q('47 kg', 'm'), '“kg” is not a unit the page knows here', 'the number is in m');
  says('a unit where there is none', q('5 m', ''), 'without a unit is wanted here, not “m”');
  same('nothing, and no number', [q('', 'm'), q('abc', 'm'), q('5 5 mm', 'm')], ['Give a number', 'Not a number', 'Not a number']);

  const v = (s, unit, most) => { const r = T.values(s, unit, most); return r.error || r.values; };
  same('a list: spaces, semicolons, commas with a space', [v('600 1200 2400', 'kg'), v('600;1200; 2400', 'kg'), v('600, 1200, 2400', 'kg'), v('0,25 0,5', '−')], [[600, 1200, 2400], [600, 1200, 2400], [600, 1200, 2400], [0.25, 0.5]]);
  same('each value once, in the order given', v('3 1 3 2 1'), [3, 1, 2]);
  same('even steps: by a step, by ten, downwards', [v('0..1:0.25'), v('0..10'), v('5..1:2'), v('0.1..0.5:0.1')], [[0, 0.25, 0.5, 0.75, 1], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [5, 3, 1], [0.1, 0.2, 0.3, 0.4, 0.5]]);
  same('a step that does not come out even stops before the end', v('0..1:0.4'), [0, 0.4, 0.8]);
  same('by the decade', [v('1..1000/1'), v('1e-6..1e-4/1'), v('1..10/2').length, v('100..1/1')], [[1, 10, 100, 1000], [1e-6, 1e-5, 1e-4], 3, [100, 10, 1]]);
  same('a number without a unit takes the one that follows it', [v('25 37 47 mm', 'm'), v('20..50:10 mm', 'm'), v('20..50:1 cm', 'm').slice(0, 3), v('600 1.2 t', 'kg'), v('0.1 0.2 M 3 mM', 'mM')], [[0.025, 0.037, 0.047], [0.02, 0.03, 0.04, 0.05], [0.2, 0.21, 0.22], [600000, 1200], [100, 200, 3]]);
  same('one value from here to here', v('5..5'), [5]);
  same('from ten to twenty in ten steps', v('10..20'), [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  same('less than a step of a decade is one step', v('1..1.1/1'), [1, 1.1]);
  same('the unit of the end counts for the step, and for what stands before it', [v('20..50mm:10', 'm'), v('10 20..40:10 mm', 'm'), v('10 20 mm..40 mm', 'm').slice(0, 2)], [[0.02, 0.03, 0.04, 0.05], [0.01, 0.02, 0.03, 0.04], [0.01, 0.02]]);
  for (const [s, unit, word] of [['', '', 'Give the values'], ['1 ?', '', '“?”: not a number'], ['0..10/2', '', 'need numbers above 0'], ['10..0/2', '', 'need numbers above 0'], ['0..10:x', '', '“0..10:x”: not a number'], ['x..5', '', '“x..5”: not a number'], ['1..1e12:1', '', 'More than 200 values'], ['1..10/900000000000', '', 'More than 200 values'], ['1..10/1e12', '', 'after the stroke'], ['1..10/x', '', 'after the stroke'], ['1..10/0', '', 'after the stroke'], ['0..10:0', '', 'must be above 0'], ['1..10/0', '', 'how many values a decade'], ['1..1000:1', '', 'More than 200 values'], ['1,200 2', '', 'can be read as 1200'], ['1..x', '', 'not a number'], ['47 25 half', 'm', '“25 half”: “half” is not a unit the page knows here'], ['20..50:10  half', 'm', '“20..50:10 half”: “half” is not']]) says(`refused: ${s || 'nothing'}`, v(s, unit), word);
  same('as many as are asked for', [v('1..5:1', '', 5).length, v('1..6:1', '', 4)], [5, 'More than 4 values']);

  const written = [[0, '0'], [1234567, '1,234,567'], [0.5, '0.5'], [1 / 3, '0.3333'], [1e-6, '1e-6'], [1.25e-7, '1.25e-7'], [189441.71, '189,442'], [1234.5, '1,235'], [99999.99, '100,000'], [12345678.9, '1.235e7'], [-5.25, '-5.25'], [0.99999, '1'], [999.96, '1,000'], [-0, '0'], [12345678, '12,345,678'], [9999999.4, '9,999,999'], [10000001.5, '1e7'], [1.5e-4, '0.00015'], [9.5e-5, '9.5e-5'], [1e99, 'never'], [null, '–'], [NaN, '–'], [undefined, '–'], [true, 'yes'], [false, 'no'], ['text', 'text']];
  same('numbers as the page writes them', written.map(([x]) => T.fmt(x)), written.map((w) => w[1]));
  same('years', [849999.7, 1e99, null].map(T.fmtYears), ['850,000', 'never', '–']);
  same('a number in a field, with its 15 digits and nothing that is not in it', [0.1 + 0.2, 3.16131e-5, 1e6, 1e-13, 1234567.25, 999999.5, 0.0005, 0.00125].map(T.numberText), ['0.3', '3.16131e-5', '1000000', '1e-13', '1.23456725e6', '999999.5', '5e-4', '0.00125']);
  same('words', [T.count(1, 'hole'), T.count(6916, 'hole'), T.count(2, 'has', 'have'), T.pct(0.12345), T.listed(['a']), T.listed(['a', 'b']), T.listed(['a', 'b', 'c']), T.listed([...'abcdefgh'], 4), T.listed([...'abcdef']), T.listed([...'abcdefg']), T.capital('år')], ['1 hole', '6,916 holes', '2 have', '12.3 %', 'a', 'a and b', 'a, b and c', 'a, b, c and 5 more', 'a, b, c, d, e and f', 'a, b, c, d, e and 2 more', 'År']);
  same('names in the order people put them', ['r10', 'r2', 'R1', 'a'].sort(T.natural), ['a', 'R1', 'r2', 'r10']);
  same('names for files', [T.stem('Case 25: Åre/β 1'), T.stem('../x'), T.bare('set.v2.ptb'), T.bare('r1'), T.stem('x'.repeat(200)).length], ['Case-25-Are-1', 'x', 'set.v2', 'r1', 80]);
};

/* ======================================================================
   The marks along a log axis
   ====================================================================== */
PARTS.ticks = () => {
  const lg = Math.log10;
  const marks = (a, b, most) => { const t = T.logTicks(a, b, most); return [t.tickvals, t.ticktext.join(' ')]; };
  same('100 to 1,000,000: every decade in full', marks(2, 6), [[100, 1000, 1e4, 1e5, 1e6], '100 1,000 10,000 100,000 1,000,000']);
  const small = T.logTicks(2, 6).small;
  same('with a small mark at each of 2 to 9 between them', [small.length, small.slice(0, 9), small[31]], [32, [200, 300, 400, 500, 600, 700, 800, 900, 2000], 9e5]);
  same('twelve decades, five marks at the most: every third', marks(-12, 0, 5), [[1e-12, 1e-9, 1e-6, 1e-3, 1], '10<sup>−12</sup> 10<sup>−9</sup> 10<sup>−6</sup> 10<sup>−3</sup> 1']);
  same('and a small one at the others', T.logTicks(-12, 0, 5).small, [1e-11, 1e-10, 1e-8, 1e-7, 1e-5, 1e-4, 1e-2, 1e-1]);
  same('eight decades: a mark at each, and no small ones', [T.logTicks(-8, 0).tickvals.length, T.logTicks(-8, 0).small], [9, []]);
  same('ten: eleven are more than there is room for where nothing is said of it', T.logTicks(0, 10).tickvals, [1, 1e2, 1e4, 1e6, 1e8, 1e10]);
  same('and every other one is a small one', T.logTicks(0, 10).small, [1e1, 1e3, 1e5, 1e7, 1e9]);
  same('a number in full, to a million and more, and to a thousandth', [5e-4, 1e-3, 0.25, 1, 5.5e5, 9e6, 1e7, 2e7].map(T.inWords), ['5·10<sup>−4</sup>', '0.001', '0.25', '1', '550,000', '9,000,000', '10<sup>7</sup>', '2·10<sup>7</sup>']);
  same('eight marks at the most for those nine: every other one', marks(-8, 0, 8)[0], [1e-8, 1e-6, 1e-4, 1e-2, 1]);
  same('a range between powers of ten has those inside it', marks(3.2, 5.9), [[1e4, 1e5], '10,000 100,000']);
  same('from 1 up in full', marks(0, 3)[1], '1 10 100 1,000');
  same('powers, where one of them is long in full', [marks(4, 7)[1], marks(-3, 1)[1]], ['10<sup>4</sup> 10<sup>5</sup> 10<sup>6</sup> 10<sup>7</sup>', '10<sup>−3</sup> 10<sup>−2</sup> 10<sup>−1</sup> 1 10']);
  same('one decade: 1, 2 and 5', marks(5, 6), [[1e5, 2e5, 5e5, 1e6], '100,000 200,000 500,000 1,000,000']);
  same('and the others small', T.logTicks(5, 6).small, [3e5, 4e5, 6e5, 7e5, 8e5, 9e5]);
  same('three at the most: 1 and 3', marks(5, 6, 3), [[1e5, 3e5, 1e6], '100,000 300,000 1,000,000']);
  same('two decades, four at the most: the powers alone', marks(-6, -4, 4), [[1e-6, 1e-5, 1e-4], '10<sup>−6</sup> 10<sup>−5</sup> 10<sup>−4</sup>']);
  same('small numbers as a digit and a power', marks(-5, -4)[1], '10<sup>−5</sup> 2·10<sup>−5</sup> 5·10<sup>−5</sup> 10<sup>−4</sup>');
  same('and those of a thousandth and more in full', marks(-3, -2)[1], '0.001 0.002 0.005 0.01');
  same('within a decade: even steps, the ends with them', marks(lg(6e5), lg(9e5)), [[6e5, 6.5e5, 7e5, 7.5e5, 8e5, 8.5e5, 9e5], '600,000 650,000 700,000 750,000 800,000 850,000 900,000']);
  same('three at the most', marks(lg(6e5), lg(9e5), 3)[0], [6e5, 8e5]);
  same('from between two of them', marks(lg(0.0211), lg(0.0269)), [[0.022, 0.023, 0.024, 0.025, 0.026], '0.022 0.023 0.024 0.025 0.026']);
  same('never one alone', marks(lg(5.9), lg(12.1), 3)[0], [6, 8, 10, 12]);
  same('a range of no length has its one value', marks(4, 4), [[1e4], '10,000']);
  same('up to 0.8 of a decade even steps, up to 2.3 decades 1, 2 and 5 of each, and beyond that the powers', [0.8, 0.81, 2.3, 2.31].map((b) => marks(0, b)[0]), [[1, 2, 3, 4, 5, 6], [1, 2, 5], [1, 2, 5, 10, 20, 50, 100], [1, 10, 100]]);
  same('small ones between them over less than seven decades', [6.99, 7].map((b) => T.logTicks(0, b).small.length), [7 * 8, 0]);
  const odd = [];
  for (let a = -9; a < 6; a += 0.37) for (const span of [0.05, 0.2, 0.5, 0.79, 0.81, 1.4, 2.29, 2.31, 3.5, 6.9, 7.1, 12]) for (const most of [3, 4, 7, 10]) {
    const { tickvals: v, ticktext, small: s } = T.logTicks(a, a + span, most);
    const inside = [...v, ...s].every((x) => lg(x) >= a - 1e-9 && lg(x) <= a + span + 1e-9);
    if (!(v.length > 1 && v.length <= most + 1 && inside && new Set([...v, ...s]).size === v.length + s.length && new Set(ticktext).size === v.length)) odd.push(`${a.toFixed(2)}+${span}/${most}: ${v}`);
  }
  same('whatever the range: two marks or more, none outside it, none twice, no two with the same text', odd, []);
};

/* ======================================================================
   What groups of concentrations are called
   ====================================================================== */
PARTS.groups = () => {
  same('a concentration to two digits, which stay; a power of ten alone is one', [1.04e-4, 9.96e-5, 3.26e-6, 1e-4, 1e-7, 1, 25].map((x) => T.conc(x)),
    ['1.0·10<sup>−4</sup>', '1.0·10<sup>−4</sup>', '3.3·10<sup>−6</sup>', '10<sup>−4</sup>', '10<sup>−7</sup>', '1', '2.5·10']);
  same('to three', [1.04e-4, 9.996e-5, 9.984e-5].map((x) => T.conc(x, false, 3)), ['1.04·10<sup>−4</sup>', '1.00·10<sup>−4</sup>', '9.98·10<sup>−5</sup>']);
  same('and for a file', [1.04e-4, 9.96e-5, 1e-4].map((x) => T.conc(x, true)), ['1.0e-4', '1.0e-4', '1.0e-4']);
  same('a decade, and all under one', [{ exp: -5 }, { exp: -7, below: true }].flatMap((b) => [T.bandLabel(b), T.bandLabel(b, true)]), ['10<sup>−5</sup>–10<sup>−4</sup> M', '1e-5 to 1e-4 M', 'below 10<sup>−6</sup> M', 'below 1e-6 M']);
  const of = (lo, hi) => [T.intervalLabel({ lo, hi }), T.intervalLabel({ lo, hi }, true)];
  same('a range of values', of(3e-6, 9.21e-6), ['3.0·10<sup>−6</sup>–9.2·10<sup>−6</sup> M', '3.0e-6 to 9.2e-6 M'].map((x, i) => (i ? x : x.replace('3.0·10<sup>−6</sup>–', '3.0·10<sup>−6</sup>–'))));
  same('  whose ends are the same to two digits, to three', of(1.21e-5, 1.24e-5), ['1.21·10<sup>−5</sup>–1.24·10<sup>−5</sup> M', '1.21e-5 to 1.24e-5 M']);
  same('  and to three as well: as one', of(1.2193e-5, 1.2194e-5), ['1.22·10<sup>−5</sup> M', '1.22e-5 M']);
  same('one value', of(1.2193e-5, 1.2193e-5), ['1.2·10<sup>−5</sup> M', '1.2e-5 M']);
  same('a group between two percentiles', T.pctLabel({ pLo: 99, pHi: 99.9 }), 'P99–P99.9');
};

/* ======================================================================
   A case
   ====================================================================== */
PARTS.case = () => {
  const read = (key, text) => { const r = C.read(key, text); return r.error || r.value; };
  same('a typed value of a parameter', [read('dCan', '47 mm'), read('fTDilute', '25 %'), read('tFailFilteringLim', '100 000'), read('tFailFilteringLim', '100,000'), read('tFailFilteringLim', '0.1 Ma'), read('mBuffAdv', '1,200 kg'), read('efpcNumber', '7.0'), read('efpcNumber', '1'), read('alphaDeg', '90')], [0.047, 0.25, 1e5, 1e5, 1e5, 1200, 7, 1, 90]);
  for (const [key, text, word] of [['dCan', '0', 'more than 0'], ['dCan', '-1', 'more than 0'], ['fTDilute', '1.5', 'over 0 and at most 1'], ['fTDilute', '0', 'over 0 and at most 1'], ['fracTemp', '1.1', 'from 0 to 1'], ['efpcNumber', '0', 'at least 1'], ['efpcNumber', '2.5', 'a whole number'], ['alphaDeg', '90.5', 'at most 90'], ['w', 'abc', 'Not a number'], ['w', '', 'Give a number'], ['w', '1e999', 'Not a number'], ['cIonTemp', '1,234', 'can be read as']]) says(`${key} = ${text || 'nothing'} is refused`, String(read(key, text)), word);
  same('what is no number, or endless, is none of a file\'s either', [NaN, Infinity].map((x) => C.check('w', x)), ['Not a number.', 'Not a number.']);
  same('a value as text', [C.withUnit('dCan', 1 / 3), C.withUnit('fTDilute', 0.5), C.withUnit('buffModel', 'OldKTH'), C.withUnit('averageFlow', true)], ['0.333333 m', '0.5', 'OldKTH', 'on']);
  same('0 is a value where it means something', ['fracTemp', 'mBuffAdv', 'darcyFilterLim', 'transFilteringLim'].map((k) => read(k, '0')), [0, 0, 0, 0]);
  same('what a field shows of a default is the default, to its last digit', M.PARAMS.filter((d) => typeof d.def === 'number' && read(d.key, T.numberText(d.def)) !== d.def).map((d) => d.key), []);
  const refusedDefaults = M.PARAMS.filter((d) => C.check(d.key, d.def)).map((d) => d.key);
  same('no default is refused', refusedDefaults, []);
  same('a number of holes', ['', '8969', '8,969', '8 969', '1', '10000000', '10000001', '12.5', '0', '-3', 'x'].map((s) => { const r = C.readCount(s); return r.error ? 'no' : r.value; }), [0, 8969, 8969, 8969, 1, 1e7, 'no', 'no', 'no', 'no', 'no']);

  // out of anything
  const fresh = C.fresh();
  same('a new case is the defaults, with HSForsmark', [fresh.params, fresh.hs.table, fresh.inflow, fresh.name], [M.defaults(), 'HSForsmark', null, '']);
  for (const [name, raw] of [['nothing', null], ['a list', [1]], ['an empty one', {}], ['nonsense', { params: 7, hs: 'x', totalHoles: {}, particles: 'last', inflow: 3, hydroFiles: 'a', name: 5 }]]) check(`a case out of ${name} is a new one`, C.same(C.clean(raw).kase, C.fresh()));
  const old = C.fromFile(JSON.stringify({ app: 'kvot-erosion-corrosion', version: 1, params: { ...M.defaults(), mBuffAdv: 600, nonsense: 3, dCan: -4, buffModel: 'What', w: '4,5' }, hs: { table: 'generic', generic: { kind: 'log10-normal', mu10: -5.8, sigma10: 0.6, n: 500 }, customText: '1e-5' }, totalHoles: 8969, hydroFiles: ['x.ptb', 3], inflowList: 'in.txt' }));
  same('a file of version 1', [old.kase.params.mBuffAdv, old.kase.params.w, old.kase.params.dCan, old.kase.params.buffModel, old.kase.hs.table, old.kase.hs.generic.n, old.kase.hs.generic.mu10, old.kase.totalHoles, old.kase.hydroFiles], [600, 4.5, 0.047, 'NewKTH', 'generic', 500, -5.8, '8969', ['x.ptb']]);
  says('and what of it could not be used', old.notes.join(' '), 'left out: nonsense.', `${M.PARAM_BY_KEY.buffModel.label} and ${M.PARAM_BY_KEY.dCan.label} could not be used, and are at the default.`, 'inflow list, in.txt');
  const words = C.clean({ params: { w: 'abc', dCan: '0,05' } });
  same('a word for a number is told, and a number as text is one', [words.kase.params.w, words.kase.params.dCan, words.notes], [5, 0.05, [`${M.PARAM_BY_KEY.w.label} could not be used, and is at the default.`]]);
  same('a form of distribution that is not known', C.clean({ hs: { table: 'generic', generic: { kind: 'other', n: 5 } } }).kase.hs.generic, { ...S.GENERIC_DEFAULTS, n: 5 });
  same('of a series what is a positive number, highest first', Array.from(C.clean({ hs: { table: 'file', file: { name: 'A', values: [1e-6, '3', 0, -1, null, Infinity, 2e-6] } } }).kase.hs.file.values), [2e-6, 1e-6]);
  same('a file\'s series without the file', [C.clean({ hs: { table: 'file' } }).kase.hs.table, C.clean({ hs: { table: 'file' } }).notes.length], ['HSForsmark', 1]);
  const saved = JSON.parse(C.toFile(C.fresh()));
  same('what a file says of itself', [saved.app, saved.version, Math.abs(Date.now() - Date.parse(saved.saved)) < 60000, C.toFile(C.fresh()).endsWith('}\n')], ['kvot-erosion-corrosion', 2, true, true]);
  same('a generated distribution that cannot be is at its defaults', C.clean({ hs: { table: 'generic', generic: { mean: -1, n: 50 } } }).kase.hs.generic, { ...S.GENERIC_DEFAULTS });
  says('an unknown sulphide table is told', C.clean({ hs: { table: 'HSMars' } }).notes.join(), 'HSMars is not known here');
  for (const [name, text, word] of [['no JSON', '{', 'not a JSON file'], ['somebody else\'s', '{"app":"other"}', 'not a case saved by this page'], ['a list', '[]', 'not a case saved by this page']]) says(`${name} is refused`, refusal(() => C.fromFile(text)), word);
  says('a file of a later version is told', C.fromFile(JSON.stringify({ app: C.APP, version: 9 })).notes[0], 'later version');

  const full = kaseOf({ buffModel: 'Amphos2025', dCan: 0.025, okFlagFiltering: false }, { name: 'Fall 1: ingen buffert', totalHoles: '8969', particles: 'min', inflow: { name: 'in.txt', ids: ['3', 'DH-7'] }, hydroFiles: ['a.ptb'] });
  full.hs = { ...full.hs, table: 'file', file: { name: 'AN 5k', from: 'cdf.xlsx', values: Float64Array.of(1e-4, 1e-5, 1e-6) } };
  check('saved to a file and opened, a case is the same', C.same(C.fromFile(C.toFile(full)).kase, full) && C.fromFile(C.toFile(full)).notes.length === 0);
  const twin = C.copy(full);
  twin.params.w = 7; twin.hs.generic.n = 3; twin.hs.file.values[0] = 1; twin.inflow.ids.push('9');
  same('a copy has nothing in common with the one it is of', [full.params.w, full.hs.generic.n, full.hs.file.values[0], full.inflow.ids.length], [5, 1000, 1e-4, 2]);

  // the sulphide
  const hs = (set) => { const k = C.fresh(); Object.assign(k.hs, set); return C.sulphide(k); };
  same('a table of the workbook', [hs({}).name, hs({}).values.length, hs({ table: 'HSTest' }).values.length], ['HSForsmark', 46, 10]);
  const g = hs({ table: 'generic', generic: { ...S.GENERIC_DEFAULTS, n: 100 } });
  same('a generated one, and what it is', [g.name, g.values.length, g.note], ['shifted lognormal', 100, 'Shifted lognormal, mean 6.293e-6, standard deviation 3.161e-5, shift 1.2e-7 M: 100 quantiles, at the middle of equal shares.']);
  same('one by its logarithm', hs({ table: 'generic', generic: { ...S.GENERIC_DEFAULTS, kind: 'log10-normal', n: 7 } }).note, 'Log10-normal, μ = -5.79757, σ = 0.63849: 7 quantiles, at the middle of equal shares.');
  const own = hs({ table: 'custom', customText: '2 1 x', customUnit: 'mM' });
  same('an own list, in its unit, and what was left out', [Array.from(own.values), own.note, hs({ table: 'custom', customText: '1 x y' }).note], [[2e-3, 1e-3], '1 word in the list is no positive number, and left out.', '2 words in the list are no positive numbers, and left out.']);
  same('a series of a file, and where it is from', ['cdf.xlsx', ''].map((from) => { const s = hs({ table: 'file', file: { name: 'AN', from, values: Float64Array.of(1e-5) } }); return [s.name, s.note]; }), [['AN', 'From cdf.xlsx.'], ['AN', '']]);
  says('a value nobody has measured is remarked on', hs({ table: 'custom', customText: '3', customUnit: 'M' }).remarks.join(), 'is the unit right?');
  says('an empty list cannot be used', refusal(() => hs({ table: 'custom', customText: 'x' })), 'has no positive number');
  same('why a generated one cannot be', [{ mean: 0 }, { std: -1 }, { shift: -1 }, { n: 0 }, { n: 1.5 }, { n: 200001 }, { kind: 'log10-normal', sigma10: 0 }, {}, { n: 1 }, { n: 200000 }, { shift: 0 }].map((s) => C.genericError({ ...S.GENERIC_DEFAULTS, ...s }) !== ''), [true, true, true, true, true, true, true, false, false, false, false]);

  // two cases beside each other
  const a = C.fresh();
  same('a case and its copy have no differences', C.differences(a, C.copy(a)), []);
  const said = (b) => C.differences(a, b).map((d) => `${d.label}: ${d.a} > ${d.b}`);
  same('a parameter, with its unit', said(kaseOf({ dCan: 0.025, efpcFiltering: false })), [`${M.PARAM_BY_KEY.efpcFiltering.label}: on > off`, `${M.PARAM_BY_KEY.dCan.label}: 0.047 m > 0.025 m`]);
  same('everything else', said({ ...full, params: a.params }), ['Sulphide: HSForsmark (46 values, highest 0.0001201 M) > AN 5k (3 values, highest 0.0001 M)', 'Particles of a hole: the first particle > the one with the lowest F', 'Holes in the layout: as in the file > 8969', 'Inflow list: none > in.txt (2)', 'Hydro data: none > a.ptb']);
  same('what is typed for a distribution that is not in use is no difference', C.differences(a, (() => { const k = C.copy(a); k.hs.customText = '1 2'; k.hs.generic.n = 5; return k; })()), []);
  const other = (...hs2) => { const [k, l] = hs2.map((set) => { const c = C.fresh(); Object.assign(c.hs, set); return c; }); return C.differences(k, l).map((d) => d.key).join(); };
  const gen = (set) => ({ table: 'generic', generic: { ...S.GENERIC_DEFAULTS, ...set } });
  const file = (name, from) => ({ table: 'file', file: { name, from, values: Float64Array.of(1) } });
  same('two distributions of a kind are told apart by what they are made of', [other(gen({}), gen({ n: 5 })), other({ table: 'custom', customText: '1' }, { table: 'custom', customText: '2' }), other({ table: 'custom', customText: '1' }, { table: 'custom', customText: '1', customUnit: 'mM' }), other(file('A', 'x'), file('B', 'x')), other(file('A', 'x'), file('A', 'y')), other(file('A', 'x'), file('A', 'x'))], ['hs', 'hs', 'hs', 'hs', 'hs', '']);
  same('names of cases without one', [C.describe(a), C.describe(kaseOf({ initialAdvection: true })), C.describe(kaseOf({ dCan: 0.025 })), C.describe(kaseOf({ dCan: 0.025, w: 4 })), C.describe(kaseOf({ dCan: 0.025, w: 4, mBuffAdv: 600 }))], ['NewKTH · HSForsmark', 'initial advection · HSForsmark', `NewKTH · HSForsmark · ${M.PARAM_BY_KEY.dCan.label} 0.025 m`, `NewKTH · HSForsmark · ${['dCan', 'w'].sort((x, y) => M.PARAMS.indexOf(M.PARAM_BY_KEY[x]) - M.PARAMS.indexOf(M.PARAM_BY_KEY[y])).map((q) => `${M.PARAM_BY_KEY[q].label} ${q === 'w' ? '4 m' : '0.025 m'}`).join(', ')}`, 'NewKTH · HSForsmark · 3 other changes']);
  same('names of its files', [C.fileName(a), C.fileName(a, ['layout.ptb']), C.fileName(a, ['a.ptb', 'b.ptb', 'c.ptb']), C.fileName(a, ['a.ptb', 'b.ptb']), C.fileName(full, ['a.ptb']), C.fileName({ ...a, name: '///' }), C.fileName(a, [`${'x'.repeat(99)}.ptb`]).length], ['erosion-corrosion_NewKTH_HSForsmark', 'layout_NewKTH_HSForsmark', 'a-and-2-more_NewKTH_HSForsmark', 'a-and-1-more_NewKTH_HSForsmark', 'Fall-1-ingen-buffert', 'erosion-corrosion', 80]);

  // ready settings
  const sr = C.withPreset(full, 'sr-site');
  same('SR-Site\'s settings change the parameters only', [sr.params.buffModel, sr.params.fTDilute, sr.params.dCan, sr.name, sr.hs.table, sr.inflow.ids.length], ['OldKTH', 0.25, 0.047, full.name, 'file', 2]);
  same('which settings a case has', [C.presetOf(a).id, C.presetOf(sr).id, C.presetOf(full)], ['psar', 'sr-site', null]);

  same('what cannot be worked out', [C.impossible(a), C.impossible(kaseOf({ forceRrss: false }))], ['', '']);
  for (const rCan of [0.9, a.params.rDepHole]) says(`a canister of ${rCan} m, as wide as its hole or wider`, C.impossible(kaseOf({ rCan })), 'does not go into a deposition hole');
  for (const phiR of [0.7, a.params.phiI]) says(`a rim of ${phiR}, as dense as the hole or denser`, C.impossible(kaseOf({ forceRrss: false, phiR })), 'has to be more than at the rim');
  same('which matters only where the rim radius is worked out', [{ forceRrss: true }, { buffModel: 'OldKTH' }, { initialAdvection: true }].map((s) => C.impossible(kaseOf({ forceRrss: false, phiR: 0.7, ...s }))), ['', '', '']);
};

/* ======================================================================
   "Not used": held against the model
   ====================================================================== */
PARTS.idle = () => {
  // A small layout with something for every criterion on either side of its limit, and for every formula.
  const few = tableOf([
    { u0: 1e-3, trapp: 1e-4, flen: 10, tw: 50, f: 1e5 }, { u0: 0.02, trapp: 2e-4, flen: 50, tw: 10, f: 1e4 }, { u0: 0.2, trapp: 5e-4, flen: 300, tw: 10, f: 1e4 }, { u0: 0.05, trapp: 1.2e-3, flen: 700, tw: 5, f: 1e4 },
    { u0: 0.05, trapp: 4e-4, flen: 600, tw: 5, f: 1e4 }, { u0: 0.05, trapp: 8e-5, flen: 600, tw: 5, f: 1e4 }, { u0: 0.05, trapp: 6e-4, flen: 1200, tw: 5, f: 1e4 }, { u0: 0.1, trapp: 3e-4, fpc: 1, flen: 60, tw: 5, f: 1e4 }, { u0: 0.1, trapp: 3e-4, efpc: 5, flen: 60, tw: 5, f: 1e4 }, { u0: 0.1, trapp: 3e-4, efpc: 7, okflag: 1, flen: 60, tw: 5, f: 1e4 }, { u0: 1e-5, trapp: 1e-5, flen: 5, tw: 5, f: 1e4 },
  ].map((h) => ({ ...h, qeq: 0.01 * h.u0 })));
  // All that a run shows; but where there is no buffer from the start, not how fast one would have gone.
  const seen = (r) => {
    const loss = !r.params.initialAdvection;
    const columns = ['tAdv', 'reject', 'skip', 'hsMin', 'gradient', 'transmissivity', 'v', 'qeqEb', 'qeqDz', 'tFresh', 'tFailMin', ...(loss ? ['lossRate'] : [])];
    const plots = R.DISTRIBUTIONS.map(([id]) => id).filter((id) => !['tFail', 'hs', ...(loss ? [] : ['erosion'])].includes(id));
    return JSON.stringify([r.key, r.failures.map((f) => f.tFail), columns.map((c) => Array.from(r.columns[c])), plots.map((id) => R.distributions({ out: { results: [r] } }, id, [0]).series.map((s) => Array.from(s.values)))]);
  };
  const models = M.PARAM_BY_KEY.buffModel.options.map((o) => o[0]);
  const cases = [];
  for (const buffModel of models) for (const effectiveDR of [true, false]) for (const forceRrss of [true, false]) for (const initialAdvection of [false, true]) cases.push({ buffModel, effectiveDR, forceRrss, initialAdvection });
  for (const s of [{ efpcFiltering: false }, { fracLenFiltering: false }, { transFiltering: false }, { highDarcyFiltering: true, darcyFilterLim: 0.15 }, { averageFlow: true, averageFlowFactor: 2 }, { transmissivityLaw: 'Cubic' }]) cases.push(s);
  const wrong = []; const silent = []; let tries = 0;
  const useful = new Set();
  for (const set of cases) {
    const kase = kaseOf(set);
    const was = seen(M.evaluate(few, S.HS_FORSMARK, kase.params));
    for (const d of M.PARAMS) {
      const idle = C.idle(kase, d.key);
      if (d.type === 'bool' || d.type === 'select') continue;
      const x = kase.params[d.key];
      let any = false;
      for (const y of d.type === 'int' ? [x + 2, x - 2] : [x * 0.7, x * 0.2, x * 3]) {
        if (any) break;
        if (C.check(d.key, y) || C.impossible(kaseOf({ ...set, [d.key]: y }))) continue;
        tries++;
        const changes = seen(M.evaluate(few, S.HS_FORSMARK, { ...kase.params, [d.key]: y })) !== was;
        if (changes && idle) wrong.push(`${d.key} with ${JSON.stringify(set)}: ${idle}`);
        if (changes) { useful.add(d.key); any = true; }
      }
      if (!any && !idle) silent.push(`${d.key} with ${JSON.stringify(set)}`);
    }
  }
  check('what is said to make no difference makes none', tries > 1500 && !wrong.length, `${tries} tries; ${[...new Set(wrong)].slice(0, 5).join('; ')}`);
  const never = M.PARAMS.filter((d) => d.type !== 'bool' && d.type !== 'select' && !useful.has(d.key)).map((d) => d.key);
  same('every other makes one', silent, []);
  same('and so there is none that never does', never, []);
  same('in words', [C.idle(kaseOf(), 'advConst'), C.idle(kaseOf({ efpcFiltering: false }), 'efpcNumber'), C.idle(kaseOf(), 'phiI'), C.idle(kaseOf({ initialAdvection: true }), 'mBuffAdv'), C.idle(kaseOf(), 'dCan')], ['not used by NewKTH', `not used: ${M.PARAM_BY_KEY.efpcFiltering.label} is off`, 'not used: rRSS is forced', 'not used: there is no buffer from the start', '']);
};

/* ======================================================================
   Hints
   ====================================================================== */
PARTS.hints = () => {
  same('the ready settings have none', C.PRESETS.map((p) => C.hints(C.withPreset(C.fresh(), p.id), [layout(1), layout(2)]).length), [0, 0]);
  const list = { name: 'in.txt', ids: ['1'] };
  const cases = [
    ['inflow filtering without a list', kaseOf({ highFlowFiltering: true }), [], 'highFlowFiltering', 'there is no list of holes'],
    ['a list without inflow filtering', kaseOf({}, { inflow: list }), [], 'highFlowFiltering', 'high inflow filtering is off'],
    ['averaging by the factor 1', kaseOf({ averageFlow: true, averageFlowFactor: 1 }), [], 'averageFlowFactor', 'changes nothing'],
    ['shares that are not 1 together', kaseOf({ fracTemp: 0.4 }), [], 'fracGlac', 'add up to 0.9, not 1'],
    ['a cation concentration outside the fit', kaseOf({ cIonTemp: 5 }), [], 'cIonTemp', 'outside 0.1 to 4 mM'],
    ['a length typed in millimetres', kaseOf({ dCan: 47 }), [], 'dCan', 'Copper thickness, dCan: 47 m. Were millimetres meant?'],
    ['the Darcy limit held against a velocity', kaseOf({ highDarcyFiltering: true }), [{ n: 5, velocityIsDirect: true, meta: {} }], 'highDarcyFiltering', 'has the velocity where the Darcy flux'],
    ['holes left out by their first particle', C.fresh(), [{ n: 5, meta: { particles: 'first', another: 2 } }], null, '2 holes are left out, though another of their particles reached the surface'],
    ['realisations of different sizes', C.fresh(), [{ n: 6916, meta: {} }, { n: 60, meta: {} }], null, '(60 and 6,916)'],
  ];
  for (const [name, kase, tables, key, words] of cases) {
    const found = C.hints(kase, tables);
    check(name, found.length === 1 && found[0].key === key && found[0].text.includes(words), JSON.stringify(found));
    // what is offered puts it right
    for (const f of found[0] ? found[0].fixes.filter((x) => x.set || x.particles) : []) {
      const k = kaseOf({ ...kase.params, ...f.set }, { inflow: kase.inflow, particles: f.particles || kase.particles });
      same(`  “${f.label}” puts it right`, C.hints(k, tables).length, 0);
    }
  }
  same('what the glacial share would have to be', [0, 0.4, 1].map((fracTemp) => C.hints(kaseOf({ fracTemp, fracGlac: 0.7 }))[0].fixes.map((f) => [f.label, f.set.fracGlac])), [[['Make the glacial share 1', 1]], [['Make the glacial share 0.6', 0.6]], [['Make the glacial share 0', 0]]]);
  same('0.1 and 4 mM are within the fit', C.hints(kaseOf({ cIonTemp: 4, cIonGlac: 0.1 })).length, 0);
  same('a length is taken for one in millimetres from a third of its default to three times that', [0.047, 0.6, 15, 16, 140, 142].map((dCan) => C.hints(kaseOf({ dCan })).map((h) => h.fixes[0].label).join()), ['', '', '', 'Make it 16 mm', 'Make it 140 mm', '']);
  same('and one that is not in use is not', [{}, { transmissivityLaw: 'Cubic' }].map((set) => C.hints(kaseOf({ cubicRefAperture: 10, ...set })).length), [0, 1]);
  same('what the model does not use is not remarked on', [C.hints(kaseOf({ fracTemp: 0.4, buffModel: 'OldKTH' })).length, C.hints(kaseOf({ fracTemp: 0.4, cIonTemp: 9, initialAdvection: true })).length, C.hints(kaseOf({ cIonTemp: 9, effectiveDR: false })).length], [0, 0, 0]);
  same('where paths do not matter it is said of tw and F', C.hints(kaseOf({ okFlagFiltering: false }), [{ n: 5, meta: { particles: 'first', another: 1 } }]).map((h) => h.text), ['1 hole has no tw and F, though another of its particles reached the surface: only the first is used.']);
};

/* ======================================================================
   Undo and redo
   ====================================================================== */
PARTS.steps = () => {
  const h = new C.History(3);
  const at = (w) => kaseOf({ w });
  h.start(at(1));
  same('nothing to undo at the start', [h.undoing, h.redoing, h.undo(), h.redo()], [null, null, null, null]);
  same('a change is a step, the same case again is none', [h.record(at(2), 'two'), h.record(at(2), 'again'), h.undoing], [true, false, 'two']);
  h.record(at(3), 'three');
  const back = h.undo();
  same('undone, with what it was', [back.kase.params.w, back.what, h.undoing, h.redoing], [2, 'three', 'two', 'three']);
  same('done again', [h.redo().kase.params.w, h.redoing], [3, null]);
  h.undo();
  h.record(at(4), 'four');
  same('a new change after an undo: nothing to do again', [h.redoing, h.undoing, h.undo().kase.params.w], [null, 'four', 2]);
  h.redo(); h.record(at(5), 'five'); h.record(at(6), 'six');
  same('only so many steps are kept', [h.undo().kase.params.w, h.undo().kase.params.w, h.undo().kase.params.w, h.undo()], [5, 4, 2, null]);
  const k = C.fresh(); k.hs.table = 'file'; k.hs.file = { name: 'A', from: 'b', values: Float64Array.of(2, 1) }; k.inflow = { name: 'l', ids: ['1'] };
  h.redo();
  h.start(k);
  same('started from another case, there is nothing of the one before', [h.undoing, h.redoing, h.record(k, 'the same')], [null, null, false]);
  h.record(C.fresh(), 'all gone');
  check('a step brings back a sulphide file and an inflow list', C.same(h.undo().kase, k));
};

/* ======================================================================
   Links
   ====================================================================== */
PARTS.links = async () => {
  const full = kaseOf({ buffModel: 'OldKTH', fTDilute: 0.25 }, { name: 'Åre · 1', totalHoles: '8969', particles: 'min', inflow: { name: 'in.txt', ids: ['3', '7'] }, hydroFiles: ['a.ptb'] });
  full.hs = { ...full.hs, table: 'file', file: { name: 'AN', from: 'cdf.xlsx', values: Float64Array.of(1e-4, 1.2345678901234567e-5) } };
  const link = await C.toLink(full);
  const back = await C.fromLink(link);
  check('a case through a link is the same, digit for digit', C.same(back.kase, full) && back.notes.length === 0);
  check('and goes into an address as it is', /^[A-Za-z0-9_-]+$/.test(link) && link.length < 500, `${link.length} signs`);
  check('a new case makes a short one', (await C.toLink(C.fresh())).length < 80);
  for (const table of ['HSLaxemar', 'generic', 'custom']) { const k = C.fresh(); k.hs.table = table; k.hs.customText = '1e-6 2e-6'; k.hs.customUnit = 'µM'; k.hs.generic.n = 77; const b = (await C.fromLink(await C.toLink(k))).kase; same(`the distribution ${table}`, Array.from(C.sulphide(b).values), Array.from(C.sulphide(k).values)); }
  const long = C.copy(full);
  long.hs.file.values = Float64Array.from({ length: 5000 }, (_, i) => 1e-4 / (i + 1));
  long.inflow.ids = Array.from({ length: 5000 }, (_, i) => String(i));
  const l = await C.toLink(long);
  const lb = await C.fromLink(l);
  check('a long series and a long list are named, not written out', l.length < 500 && lb.kase.hs.table === 'file' && lb.kase.hs.file.values.length === 0 && lb.kase.inflow === null, `${l.length} signs`);
  says('that a list is missing is told', lb.notes.join(' '), 'an inflow list, in.txt, which is not in the file');
  same('and to who makes the link, what it has no room for', [C.leftOut(long), C.leftOut(full), C.leftOut(lb.kase), C.leftOut(C.fresh())], [['the 5,000 values of the sulphide series AN', 'the 5,000 holes of the list in.txt'], [], [], []]);
  const three = C.copy(full);
  three.hs.file.values = long.hs.file.values.slice(0, 300);
  three.inflow.ids = long.inflow.ids.slice(0, 301);
  const third = (await C.fromLink(await C.toLink(three))).kase;
  same('three hundred of a thing are written out, and one more is not', [C.leftOut(three), third.hs.file.values.length, third.inflow], [['the 301 holes of the list in.txt'], 300, null]);
  const missing = 'The sulphide series AN, 5,000 values, is not here: open cdf.xlsx to use it.';
  same('and the case says which series it is without, wherever its values are asked for', [C.lacking(lb.kase), refusal(() => C.sulphide(lb.kase)), C.sulphideName(lb.kase), C.lacking(long), lb.notes.length], [missing, missing, 'AN', '', 1]);
  same('a link of that case names it as well as the first did', C.lacking((await C.fromLink(await C.toLink(lb.kase))).kase), missing);
  const of = (file) => { const k = C.fresh(); k.hs = { ...k.hs, table: 'file', file: { name: 'AN', values: [], ...file } }; return C.lacking(C.clean(C.forJson(k)).kase); };
  same('of a series whose length or file is not known', [of({ from: 'cdf.xlsx' }), of({ from: '' }), C.lacking(C.fresh())], ['The sulphide series AN is not here: open cdf.xlsx to use it.', 'The sulphide series AN is not here: open the file it is in to use it.', '']);
  const b64 = (s) => Buffer.from(s).toString('base64url');
  same('what is cut short, no link, or no case', await Promise.all([link.slice(0, 40), '', 'zabc', 'q', 'hello world', `j${b64('{"a":1}')}`, `j${b64('[1]')}`, `j${b64('{"params":5}')}`].map(C.fromLink)), Array(8).fill(null));
  const packs = globalThis.CompressionStream;
  globalThis.CompressionStream = undefined;
  const plain = await C.toLink(full);
  globalThis.CompressionStream = packs;
  check('where nothing can pack it, it is not packed, and as good', plain[0] === 'j' && link[0] === 'z' && C.same((await C.fromLink(plain)).kase, full));
  check('a link not packed is read as well', (await C.fromLink(`j${b64('{"params":{"w":4}}')}`)).kase.params.w === 4);
  const bomb = `z${require('zlib').deflateRawSync(Buffer.from(`{"params":{},"name":"${'x'.repeat(3e6)}"}`)).toString('base64url')}`;
  check('one that unpacks to millions of signs is not', (await C.fromLink(bomb)) === null, `${bomb.length} signs`);
};

/* ======================================================================
   Key outputs, steps, rejection
   ====================================================================== */
PARTS.outputs = () => {
  const three = runOf();
  const { results, summary } = three.out;
  const rows = R.keyTable(three).filter((r) => !r.group);
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  check('every key output is one of the model\'s', rows.every((r) => r.values.every((x) => x !== undefined)), rows.filter((r) => r.values.includes(undefined)).map((r) => r.key).join());
  same('least, mean and most over the realisations', ['meanFailedCorrected', 'earliestFailure', 'nTot', 'nReject'].map((k) => [by[k].min, by[k].mean, by[k].max]), ['meanFailedCorrected', 'earliestFailure', 'nTot', 'nReject'].map((k) => [summary[k].min, summary[k].mean, summary[k].max]));
  same('a constant of the case is one number', rows.filter((r) => r.one).map((r) => r.key).filter((k) => ['nTot', 'nHs', 'hsMax', 'hsMean', 'qLim', 'corrHoleFact', 'checkSum'].includes(k)).length, 7);
  says('the assessment time is in the names', R.keyTable(runOf(kaseOf({ tFailFilteringLim: 2e5 }), [1])).map((r) => r.label).join(), 'Mean number at 200,000 years, corrected');
  // as they are written
  const small = runOf(C.fresh(), null, [eight()]);
  const text = Object.fromEntries(R.keyTable(small).filter((r) => !r.group).map((r) => [r.key, `${r.f(r.values[0])}${r.one ? '' : ' in some'}`]));
  same('the key outputs of eight holes, as they are written', text, {
    meanFailedCorrected: '316.77', meanFailed1e5Corrected: '18.634', meanFailed: '0.36957', nFailedHighestHs: '2', earliestFailure: '22,319', nFailRows: '17', nAdvAtLim: '4', nAdv1e5: '3', earliestAdvection: '4,292',
    nTot: '8', nReject: '1', nSkip: '6', anyEdge: 'no', nHs: '46', hsMax: '0.0001201', hsMean: '5.08e-6', qLim: '0.08845', corrHoleFact: '1.9041', checkSum: '0' });
  same('what has words of its own', R.keyTable(small).filter((r) => r.desc).map((r) => r.key), ['meanFailedCorrected', 'meanFailed', 'nFailedHighestHs', 'nReject', 'nSkip', 'checkSum']);
  same('a yes or no has no least, mean or most', [by.anyEdge.min, by.anyEdge.mean, by.anyEdge.max], [null, null, null]);
  const dry = R.keyTable(runOf(C.fresh(), null, [tableOf([{}, {}])])).filter((r) => /^earliest/.test(r.key));
  same('nothing advective and nothing failed: no earliest time', dry.map((r) => [r.values[0], r.f(r.values[0])]), [[null, '–'], [null, '–']]);

  // from all holes to the failures, counted here hole by hole
  const count = (res, ok) => { let n = 0; for (let i = 0; i < res.n; i++) if (ok(res.columns, i)) n++; return n; };
  const want = results.map((r) => [
    r.n, count(r, (c, i) => !c.reject[i]), count(r, (c, i) => !c.reject[i] && c.u0[i] > 0), count(r, (c, i) => !c.reject[i] && c.tAdv[i] < 1e6),
    new Set(M.evaluate(three.tables[results.indexOf(r)], S.HS_FORSMARK, { ...three.kase.params, okFlagFiltering: false }).failures.map((f) => f.hole)).size,
    new Set(r.failures.map((f) => f.hole)).size, r.failures.length / 46, r.failures.length / 46 * 6000 / r.key.nAccepted,
  ]);
  const funnel = R.funnel(three);
  same('the steps from all holes to the failures', funnel.map((s) => [s.min, s.mean, s.max]), want[0].map((_, j) => { const a = want.map((w) => w[j]); return [Math.min(...a), (a[0] + a[1] + a[2]) / 3, Math.max(...a)]; }));
  same('each as a share of the one before', funnel.slice(1, -1).map((s, j) => s.share), funnel.slice(1, -1).map((s, j) => s.mean / funnel[j].mean));
  same('without the step of the path when that does not count', R.funnel(runOf(kaseOf({ okFlagFiltering: false }), [1])).map((s) => s.id), ['all', 'accepted', 'flowing', 'advective', 'able', 'mean', 'corrected']);
  same('the first is a share of nothing, and the correction none', [funnel[0].share, funnel[funnel.length - 1].share], [null, null]);
  same('nor is there a share of no holes', R.funnel(runOf(C.fresh(), null, [tableOf([{ fpc: 1 }])])).map((s) => s.share), [null, 0, null, null, null, null, null, null]);
  const words = (kase) => R.funnel(runOf(kase, [1])).map((s) => s.why)[3];
  same('what makes a hole advective', [words(C.fresh()), words(kaseOf({ initialAdvection: true }))], ['the buffer has lost 1,200 kg', 'from the start, with initial advection']);

  // what each criterion rejects: the model run again without it, or with it
  const some = kaseOf({ fracLenFilteringLim: 300 }, { inflow: { name: 'x', ids: Array.from({ length: 900 }, (_, i) => String(1 + 7 * i)) } });
  const tables = [1, 2].map((k) => { const t = { ...layout(k) }; H.applyInflowList(t, new Set(some.inflow.ids)); return t; });
  const base = runOf(some, null, tables);
  const accepted = (r) => r.out.results.map((x) => x.key.nAccepted);
  const failing = (r) => r.out.results.map((x) => x.key.nFailedHighestHs);
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const list = R.rejection(base);
  same('six criteria, four of them on', [list.length, list.filter((c) => c.on).map((c) => c.id)], [6, ['fpcFiltering', 'efpcFiltering', 'fracLenFiltering', 'transFiltering']]);
  for (const c of list) {
    const other = runOf(kaseOf({ ...some.params, [c.id]: !c.on }, { inflow: some.inflow }), null, tables);
    const alone = accepted(other).map((x, j) => (c.on ? 1 : -1) * (x - accepted(base)[j]));
    const fail = failing(other).map((x, j) => (c.on ? 1 : -1) * (x - failing(base)[j]));
    const unlike = runOf(kaseOf({ ...some.params, [c.id]: !c.on, buffModel: 'Sediment', okFlagFiltering: false }, { inflow: some.inflow }), null, tables);
    const like = runOf(kaseOf({ ...some.params, buffModel: 'Sediment', okFlagFiltering: false }, { inflow: some.inflow }), null, tables);
    same(`${c.label}: could fail, by a model that takes buffer from holes without a flow too`, R.rejection(like).find((q) => q.id === c.id).failing.mean, mean(failing(unlike).map((x, j) => (c.on ? 1 : -1) * (x - failing(like)[j]))));
    const only = runOf(kaseOf({ ...some.params, ...Object.fromEntries(R.CRITERIA.map((x) => [x.id, x.id === c.id])) }, { inflow: some.inflow }), null, tables);
    if (c.id === 'fpcFiltering') same('  of one realisation alone', R.rejection(runOf(some, null, tables.slice(0, 1)))[0].holes.mean, c.holes.mean * 2 - R.rejection(runOf(some, null, tables.slice(1)))[0].holes.mean);
    same(`${c.label}: how many it holds for, how many by it alone, how many of those could fail`, [c.holes.mean, c.alone.mean, c.alone.min, c.alone.max, c.failing.mean], [mean(only.out.results.map((x) => x.key.nReject)), mean(alone), Math.min(...alone), Math.max(...alone), mean(fail)]);
  }
  // at a limit itself a hole passes
  const onIt = tableOf([{ u0: 0.01, trapp: 5e-4, flen: 999, efpc: 4 }, { u0: 0.02, trapp: 1e-3, flen: 443.113462726379 }, { u0: 0.02, trapp: 1e-3, flen: 443.12 }, { u0: 0.005, trapp: 1e-4, flen: 1000, efpc: 5 }]);
  const every = runOf(kaseOf(Object.fromEntries(R.CRITERIA.map((x) => [x.id, true]))), null, [onIt]);
  same('at a limit itself a hole passes, beyond it not: by the page as by the model', [0, 1, 2, 3].map((i) => [R.holds(every.out.results[0], onIt, i), every.out.results[0].columns.rejectBits[i]]), [[0, 0], [16, 16], [24, 24], [6, 6]]);
};

/* ======================================================================
   Against time
   ====================================================================== */
PARTS.times = () => {
  const r = runOf();
  const s = r.out.summary;
  const [at] = R.atTimes(r, [1e6]);
  same('at the assessment time the counts are the key outputs', [at.nAdv, at.nHighest, [at.nFail.min, at.nFail.max]], [s.nAdvAtLim, s.nFailedHighestHs, [s.meanFailedCorrected.min, s.meanFailedCorrected.max]]);
  near('and the mean', at.nFail.mean, s.meanFailedCorrected.mean, 1e-13);
  const [early] = R.atTimes(r, [1e5]);
  near('at 100,000 years as well', early.nFail.mean, s.meanFailed1e5Corrected.mean, 1e-13);
  same('and the advective positions there', early.nAdv, s.nAdv1e5);
  // Any other time: the model with that assessment time, whose failures are those before it.
  for (const t of [3e4, 2.5e5, 7e5]) { const other = runOf(kaseOf({ tFailFilteringLim: t })).out.summary; const [x] = R.atTimes(r, [t]); near(`at ${t} years: the model run to that time`, x.nFail.mean, other.meanFailedCorrected.mean, 1e-12); same('  at the highest sulphide, and advective', [x.nHighest.mean, x.nAdv.mean], [other.nFailedHighestHs.mean, other.nAdvAtLim.mean]); }

  const h = R.history(r);
  const last = (x) => x[x.length - 1];
  same('the curves end at the assessment time with the key outputs', [last(h.nAdv.x), last(h.nAdv.mean), last(h.nHighest.mean)], [1e6, s.nAdvAtLim.mean, s.nFailedHighestHs.mean]);
  near('and the corrected mean', last(h.nFail.mean), s.meanFailedCorrected.mean, 1e-13);
  let sound = true; let agree = true; let n = 0;
  for (const [name, key] of [['nAdv', 'nAdv'], ['nFail', 'nFail'], ['nHighest', 'nHighest']]) {
    const c = h[name];
    if (c.x.some((x, j) => j && x <= c.x[j - 1]) || c.mean.some((y, j) => j && y < c.mean[j - 1]) || c.min.some((y, j) => y > c.mean[j] * (1 + 1e-12) || c.max[j] < c.mean[j] * (1 - 1e-12))) sound = false;
    // Between two steps the staircase is the count there.
    const mid = c.x.slice(0, -1).map((x, j) => (x + c.x[j + 1]) / 2);
    R.atTimes(r, mid).forEach((q, j) => { n++; if (Math.abs(q[key].mean - c.mean[j]) > 1e-9 * Math.max(1, q[key].mean)) agree = false; });
  }
  check('they rise from left to right, the mean between least and most', sound);
  check('between two steps they are the counts there', agree && n > 300, `${n} places`);
  check('they begin in the decade before the first thing that happens', h.from <= Math.min(s.earliestFailure.min, s.earliestAdvection.min) && h.from >= 1 && Number.isInteger(Math.log10(h.from)), `${h.from} for ${s.earliestAdvection.min}`);
  const long = runOf(C.fresh(), [1]);
  long.out = M.evaluateMany([layout(1)], S.generic({ n: 5000 }), C.fresh().params);
  const thin = R.history(long, 200);
  check('of very many steps enough to draw it by, the last with them', thin.nFail.x.length <= 203 && long.out.table.length > 2000 && Math.abs(last(thin.nFail.mean) / long.out.summary.meanFailedCorrected.mean - 1) < 1e-12, `${thin.nFail.x.length} of ${long.out.table.length}`);
  const all = long.out.table.map((f) => f.tFail).sort((x, y) => x - y);
  same('  spread evenly over them', thin.nFail.each[0].x.slice(1, -1), Array.from({ length: 200 }, (_, j) => all[Math.round((j + 1) * all.length / 200) - 1]));
  check('  all of them when there are no more than are drawn', R.history(r).nFail.each.every((e, ri) => e.x.length === new Set(r.out.results[ri].failures.map((f) => f.tFail)).size + 2 || e.x.length === r.out.results[ri].failures.length + 2));
  same('read off at every step, and at places evenly along the axis', R.stops([[10, 40, 1000], [10, 25, 1000]], false, 4), [10, 25, 40, 257.5, 505, 752.5, 1000]);
  same('  along a logarithmic one too', R.stops([[1, 30], [2, 1e4]], true, 4).map((x) => Number(x.toPrecision(12))), [1, 2, 10, 30, 100, 1000, 1e4]);
  same('  at 240 of them where nothing is said of it', [R.stops([[0, 1]], false).length, R.stops([[1, 9]], true).length], [241, 241]);
  same('and which step each time is on: none before the first, and the last after it', R.stepAt([10, 25, 1000], [5, 10, 24.9, 25, 26, 999, 1000, 2000]), [-1, 0, 0, 1, 1, 1, 2, 2]);
  const none = R.history(runOf(kaseOf({ dCan: 100, tFailFilteringLim: 500 }), [1]));
  same('nothing happens in time: flat at 0', [none.tLim, none.from, none.nFail], [500, 1, { x: [1, 500], mean: [0, 0], min: [0, 0], max: [0, 0], each: [{ x: [1, 500], y: [0, 0] }] }]);
  same('nothing at all: from a hundredth of the time', R.history(runOf(C.fresh(), null, [tableOf([{}])])).from, 1e4);
  same('the times a table starts from', [1e6, 1e5, 2.5e5, 1000, 2e5, 201000, 1.5e6].map(R.usualTimes),
    [[1e3, 1e4, 1e5, 5e5, 1e6], [100, 1000, 1e4, 1e5], [1e3, 1e4, 1e5, 1.25e5, 2.5e5], [1, 10, 100, 1000], [1e3, 1e4, 1e5, 2e5], [1e3, 1e4, 1e5, 100500, 201000], [1e4, 1e5, 7.5e5, 1e6, 1.5e6]]);

  // Two layouts of a few holes, step by step: advective after 4,292, 54,970 and 678,639 years, and failing from 22,319 on.
  const few = [eight(), tableOf([{ u0: 0.5, trapp: 5e-4, flen: 20 }, { u0: 1e-3, trapp: 1e-5, flen: 10 }])];
  const f = R.history(runOf(C.fresh(), null, few));
  same('few holes, step by step: advective', [f.from, f.nAdv.x.map(Math.round), f.nAdv.min, f.nAdv.max, f.nAdv.each.map((e) => [e.x.map(Math.round), e.y])],
    [1000, [1000, 4292, 54970, 678639, 1e6], [0, 1, 1, 2, 2], [0, 1, 3, 4, 4], [[[1000, 4292, 54970, 54970, 678639, 1e6], [0, 1, 3, 3, 4, 4]], [[1000, 4292, 678639, 1e6], [0, 1, 2, 2]]]]);
  same('  failed at the highest sulphide', [f.nHighest.x.map(Math.round), f.nHighest.mean], [[1000, 22319, 169692, 1e6], [0, 1, 1.5, 1.5]]);
  same('  and the first failures of the corrected mean', [f.nFail.x.slice(0, 3).map(Math.round), f.nFail.min.slice(0, 2), f.nFail.max.slice(0, 2)], [[1000, 22319, Math.round(few.length && runOf(C.fresh(), null, few).out.table.map((q) => q.tFail).sort((x, y) => x - y)[2])], [0, 6000 / 7 / 46], [0, 6000 / 2 / 46]]);
  same('what comes very early is not drawn from its own decade, but from a millionth of the time', R.history(runOf(kaseOf({ mBuffAdv: 1e-6 }), null, few)).from, 1);
  same('nor what is there from the start', [R.history(runOf(kaseOf({ initialAdvection: true }), null, few)).from, R.history(runOf(kaseOf({ initialAdvection: true }), null, few)).nAdv.mean], [1e4, [3.5, 3.5]]);
  // A buffer lost at the assessment time itself is not lost in time.
  const edge = runOf(kaseOf({ tFailFilteringLim: M.evaluate(few[0], S.HS_FORSMARK, M.defaults()).columns.tAdv[5] }), null, few);
  const q = edge.out.results[0];
  same('a buffer lost at the assessment time itself is not lost in time', [q.columns.tAdv[5] === q.key.tLim, q.key.nAdvAtLim, last(R.history(edge).nAdv.each[0].y), R.atTimes(edge, [q.key.tLim])[0].nAdv.max, R.explain(edge, 0, 5).state, R.fates(q)[5], R.holeRows(q, 'advective').length, R.steps(q).advective], [true, 3, 3, 3, 'flowing', 1, 3, 3]);
  const kept = runOf(kaseOf({ tFailFiltering: false }), null, few);
  same('a hole that fails after it is not counted, whatever is left out of the table', [last(R.history(kept).nHighest.max), R.holeRows(kept.out.results[0], 'failing').map((x) => x.id)], [2, ['A-1', 'A-8']]);
  const [end, after] = R.atTimes(kept, [1e6, 1e8]);
  same('after the end of the run every count is that at the end', [after.t, after.nAdv, after.nFail, after.nHighest], [1e8, end.nAdv, end.nFail, end.nHighest]);
  const own = [Math.min(...edge.out.table.map((x) => x.tFail))];
  same('a failure at the time asked for is in, a buffer lost then is not', [R.atTimes(edge, own)[0].nHighest.max, R.atTimes(edge, own)[0].nFail.max > 0, R.atTimes(edge, [q.columns.tAdv[7]])[0].nAdv.max], [1, true, 0]);
};

/* ======================================================================
   One hole, its copper, the map
   ====================================================================== */
PARTS.holes = () => {
  const r = runOf(C.fresh(), [1, 2]);
  const res = r.out.results[0];
  const fates = R.fates(res);
  const names = R.FATES.map((f) => f[0]);
  const said = { dry: 'No flowing fracture', flowing: 'is not lost', rejected: 'Rejected by', advective: 'no sulphide value', lost: 'is left out', fails: 'It fails for' };
  let agree = true; let share = 0; const seen = new Set();
  const of = (e, label) => { for (const s of e.sections) for (const q of s.rows) if (q.label === label) return q; return null; };
  for (let i = 0; i < res.n; i++) {
    const e = R.explain(r, 0, i);
    seen.add(e.state);
    if (e.state !== names[fates[i]] || !e.verdict.includes(said[e.state]) || e.id !== res.id[i]) agree = false;
    const m = of(e, 'Its part of the corrected mean').how.match(/^([\d.e-]+) %/);
    if (m) share += Number(m[1]);
  }
  check('every hole of a layout has the fate its numbers give it, in words and on the map', agree);
  same('and there are holes of every fate', [...seen].sort(), names.slice().sort());
  near('the parts of the corrected mean add up to it', share, 100, 0.01);
  const funnel = R.steps(res);
  const many = (f) => fates.filter((x) => names[x] === f).length;
  same('as many as the steps say', [many('fails'), many('lost'), many('rejected'), many('dry') + many('flowing')], [funnel.reached, funnel.able - funnel.reached, res.key.nReject, funnel.accepted - funnel.advective]);

  // one whose numbers can be followed
  const one = runOf(kaseOf(), null, [tableOf([{ id: 'A-1', u0: 0.01, trapp: 1e-4, tw: 100, f: 1e6, flen: 10 }, { u0: 0.1, trapp: 1e-4, fpc: 1, efpc: 6, flen: 1500 }, {}])]);
  const c = one.out.results[0].columns;
  const e = R.explain(one, 0, 0);
  same('the velocity and the loss of the buffer', [of(e, 'Water velocity, v').value, of(e, 'Time to advective conditions, tAdv').value, e.sections[2].models.filter((m) => m.used).map((m) => [m.name, m.rate, m.after])], ['500 m/yr', `${T.fmtYears(c.tAdv[0])} yr`, [['NewKTH', c.lossRate[0], `${T.fmtYears(c.tAdv[0])} yr`]]]);
  same('  and by each of the models', e.sections[2].models.map((m) => [m.name, m.rate, m.after]), ['OldKTH', 'NewKTH', 'Sediment', 'Ero+Sed', 'Amphos2023', 'Amphos2025'].map((m) => { const x = M.evaluate(one.tables[0], S.HS_FORSMARK, { ...one.kase.params, buffModel: m }).columns; return [m, x.lossRate[0], `${T.fmtYears(x.tAdv[0])} yr`]; }));
  same('  which are all there are', e.sections[2].models.map((m) => m.name).sort(), M.PARAM_BY_KEY.buffModel.options.map((o) => o[0]).sort());
  const no = R.explain(one, 0, 1);
  const listed = R.explain(runOf(kaseOf({ highFlowFiltering: true }), null, [Object.assign(tableOf([{ fpc: 1, u0: 0.1, trapp: 1e-4 }, { u0: 0.1, trapp: 1e-4 }]), { inflowReject: Uint8Array.of(0, 1) })]), 0, 0);
  same('  one that is not in the inflow list, whatever else rejects it', of(listed, 'Inflow'), { label: 'Inflow', value: 'passes', mark: '', how: 'not in the list; rejects when the hole is in the inflow list' });
  const open = runOf(kaseOf({ okFlagFiltering: false, nCanisters: 1 }), null, [eight()]);
  same('  the filter of the surface is spoken of only where it would leave a hole out', [0, 1].map((i) => of(R.explain(open, 0, i), 'Particle').how), ['OKFLAG = 0', 'OKFLAG = 1, and OKFLAG filtering is off']);
  same('  a part of a mean below one canister', of(R.explain(open, 0, 7), 'Its part of the corrected mean'), { label: 'Its part of the corrected mean', value: '0.0497', how: '88.9 % of 0.0559' });
  same('a rejected hole: each criterion that is on, and one that is off but would', no.sections[1].rows.map((q) => [q.label, q.value]), [['FPC', 'rejects'], ['EFPC', 'rejects'], ['Fracture length', 'rejects'], ['T/L', 'passes'], ['Darcy flux', 'off']]);
  says('its verdict', no.verdict, 'Rejected by FPC, EFPC and');
  same('a hole without a fracture has none of the times', [of(R.explain(one, 0, 2), 'Time to advective conditions, tAdv').value, R.explain(one, 0, 2).state], ['never', 'dry']);
  const wide = runOf(kaseOf({ highDarcyFiltering: true, highFlowFiltering: true, darcyFilterLim: 1e-4, fracLenFiltering: true }, {}), [1]);
  check('the criteria shown for a hole are the model\'s', Array.from(wide.out.results[0].id).every((_, i) => R.holds(wide.out.results[0], wide.tables[0], i) === wide.out.results[0].columns.rejectBits[i]));

  // everything that is said about a hole, in full
  const full = runOf(C.fresh(), null, [eight()]);
  const lines = (i, run = full) => R.explain(run, 0, i).sections.flatMap((x) => [...(x.models || []).map((m) => `${m.name}${m.used ? ', used' : ''}: ${T.fmt(m.rate)} kg/yr, ${m.after}`), ...x.rows.map((y) => `${y.mark ? `(${y.mark}) ` : ''}${y.label}: ${y.value}${y.how ? ` [${y.how}]` : ''}`)]);
  const line = (i, start, run = full) => lines(i, run).filter((x) => x.replace(/^\(bad\) /, '').startsWith(start)).join(' | ');
  same('its sections', R.explain(full, 0, 0).sections.map((x) => x.title), ['The fracture', 'Rejection', 'The buffer', 'Corrosion', 'The risk of failing', 'The path to the surface']);
  const wanted = [
    'Transport aperture, δ: 0.0001235 m [TRAPP]', 'Darcy flux, U0: 0.01235 m/yr [as in the table]', 'Water velocity, v: 500 m/yr [U0·w/δ]', 'Transmissivity, T: 6.097e-8 m²/s [(δ/0.5)²]', 'Length, FLEN: 12.35 m', 'Position: 1,234,568, 7,654,322, -468.77 m [x, y, z]',
    'FPC: passes [FPC = 0; rejects when FPC is 1 or 2]', 'EFPC: passes [EFPC = 0; rejects when EFPC is 5 or more]', 'Fracture length: passes [FLEN = 12.35 m; rejects when FLEN is over 999 m]', 'T/L: passes [T = 6.1e-8 m²/s; rejects when T is over 1e-6 m²/s and FLEN over 443.1 m]', 'Darcy flux: off [U0 = 0.0123 m/yr; rejects when U0 is over 0.01 m/yr]',
    'OldKTH: 0.04294 kg/yr, 55,896 yr', 'NewKTH, used: 0.04366 kg/yr, 54,970 yr', 'Sediment: 0.7175 kg/yr, 3,345 yr', 'Ero+Sed: 0.7612 kg/yr, 3,153 yr', 'Amphos2023: 0.002451 kg/yr, 979,040 yr', 'Amphos2025: 0.0109 kg/yr, 220,263 yr', 'Time to advective conditions, tAdv: 54,970 yr [MBuffAdv/(loss rate · ftDilute) = 1,200/(0.0437 · 0.5)]',
    'Flow through the eroded hole, q: 0.216 m³/yr [fconc·U0·w·2·rDepHole]', 'Equivalent flow rate, Qeq: 0.1382 m³/yr [1.13·√(q·Dw·Vzone)/dBuffer, above qlim = 0.0885 m³/yr]', 'Time to corrode through, tCorr: 114,722 yr [CorrHoleFact/(Qeq·[HS⁻]) at the highest sulphide, 0.00012 M]', 'Failure time at the highest sulphide: 169,692 yr [tAdv + tCorr]',
    'Least sulphide that fails it in time, HSmin: 1.46e-5 M [CorrHoleFact/(Qeq·(1,000,000 yr − tAdv))]', 'Sulphide values above HSmin: 1 of 46 [a chance of 2.17 % of failing in 1,000,000 years]', 'Its part of the corrected mean: 18.6 [5.88 % of 316.8]',
    'Particle: reached the surface [OKFLAG = 0]', 'Travel time, tw: 98.77 yr', 'Transport resistance, F: 1,234,567 yr/m', 'Time for dilute water to get there: 225,091 yr [tFreshWater]'];
  lines(0).forEach((x, j) => same(`A-1 | ${x.split(':')[0]}`, x, wanted[j]));
  same('and no line more', lines(0).length, wanted.length);
  same('eight holes, and what becomes of each', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => R.explain(full, 0, i).verdict), [
    'It fails for 1 of 46 sulphide values: a chance of 2.17 % in 1,000,000 years.', 'It would fail for 1 of 46 sulphide values, but is left out: its particle never reached the surface.', 'Rejected by FPC, EFPC and fracture length: it takes no part.', 'No flowing fracture cuts it: the buffer stays, and the canister with it.',
    'The buffer is not lost in 1,000,000 years.', 'The buffer is lost after 678,639 yr, and no sulphide value of the distribution corrodes through in 1,000,000 years.', 'No flowing fracture cuts it: the buffer stays, and the canister with it.', 'It fails for 16 of 46 sulphide values: a chance of 34.8 % in 1,000,000 years.']);
  same('on the map', Array.from(R.fates(full.out.results[0]), (x) => names[x]), ['fails', 'lost', 'rejected', 'dry', 'flowing', 'advective', 'dry', 'fails']);
  same('without a path to the surface', [line(1, 'Its part'), line(1, 'Particle'), line(1, 'Time for dilute')], ['Its part of the corrected mean: 0 [0 % of 316.8]', '(bad) Particle: never reached the surface [OKFLAG = 1]', 'Time for dilute water to get there: not worked out [only for holes that are not skipped]']);
  same('rejected', [line(2, 'FPC'), line(2, 'Darcy flux:'), line(2, 'Time to adv'), line(2, 'Failure time'), line(2, 'Least'), line(2, 'Its part')], ['(bad) FPC: rejects [FPC = 1; rejects when FPC is 1 or 2]', 'Darcy flux: off [U0 = 0.1 m/yr; rejects when U0 is over 0.01 m/yr]', 'Time to advective conditions, tAdv: none: rejected [MBuffAdv/(loss rate · ftDilute) = 1,200/(0.112 · 0.5)]', 'Failure time at the highest sulphide: none: rejected [tAdv + tCorr]', 'Least sulphide that fails it in time, HSmin: never [CorrHoleFact/(Qeq·(1,000,000 yr − tAdv))]', 'Its part of the corrected mean: 0 [0 % of 316.8]']);
  same('nothing flows', [line(6, 'Sediment'), line(6, 'NewKTH'), line(6, 'Length'), line(6, 'Position'), line(6, 'Time to corrode'), line(6, 'Failure time')], ['Sediment: 0.5812 kg/yr, never', 'NewKTH, used: 0 kg/yr, never', 'Length, FLEN: not given', 'Position: 0, 0, 0 m [x, y, z]', 'Time to corrode through, tCorr: never [CorrHoleFact/(Qeq·[HS⁻]) at the highest sulphide, 0.00012 M]', 'Failure time at the highest sulphide: never [tAdv + tCorr]']);
  same('little flows', [line(5, 'Equivalent'), line(5, 'Failure time')], ['Equivalent flow rate, Qeq: 0.0175 m³/yr [q itself, below qlim = 0.0885 m³/yr]', 'Failure time at the highest sulphide: 1,584,874 yr [tAdv + tCorr]']);
  same('much flows, and the travel time is not given', [line(7, 'Its part'), line(7, 'Travel'), line(7, 'Time for dilute')], ['Its part of the corrected mean: 298 [94.1 % of 316.8]', 'Travel time, tw: not given', 'Time for dilute water to get there: not worked out [tw or F is not given]']);
  same('no coordinates, no position', line(1, 'Position'), '');
  const set = (p, rest = {}, t = eight()) => { if (rest.inflow) H.applyInflowList(t, new Set(rest.inflow.ids)); return runOf(kaseOf(p, rest), null, [t]); };
  same('by the cubic law, and with the pessimistic aperture', [line(0, 'Transm', set({ transmissivityLaw: 'Cubic' })), line(0, 'Transport ap', set({ pessAperture: true }))], ['Transmissivity, T: 1.882e-6 m²/s [(δ/a)³]', `Transport aperture, δ: 0.0001235 m [TRAPP; ${T.fmt(0.275 * (1.23456e-4 / 0.5) ** 0.594)} m with the pessimistic aperture]`]);
  same('the path does not count', [line(1, 'Particle', set({ okFlagFiltering: false })), line(1, 'Its part', set({ okFlagFiltering: false })), R.explain(set({ okFlagFiltering: false }), 0, 1).state], ['Particle: never reached the surface [OKFLAG = 1, and OKFLAG filtering is off]', 'Its part of the corrected mean: 18.6 [5.56 % of 335.4]', 'fails']);
  const start = set({ initialAdvection: true });
  same('advective from the start', [line(0, 'Time to adv', start), line(0, 'NewKTH', start), line(3, 'NewKTH', start), line(3, 'Time to adv', start), R.explain(start, 0, 5).verdict], ['Time to advective conditions, tAdv: 0 yr [initial advection]', 'NewKTH: 0.04366 kg/yr, 0 yr', 'NewKTH: 0 kg/yr, never', 'Time to advective conditions, tAdv: never [initial advection]', 'It fails for 1 of 46 sulphide values: a chance of 2.17 % in 1,000,000 years.']);
  says('  and not corroded through', R.explain(set({ initialAdvection: true, tFailFilteringLim: 5e5 }), 0, 5).verdict, 'The buffer is gone from the start, and no sulphide value');
  const inList = set({ highFlowFiltering: true }, { inflow: { name: 'x', ids: ['A-1'] } });
  same('the inflow list', [line(0, 'Inflow', inList), line(7, 'Inflow', inList)], ['(bad) Inflow: rejects [in the list; rejects when the hole is in the inflow list]', 'Inflow: passes [not in the list; rejects when the hole is in the inflow list]']);
  const direct = Object.assign(eight(), { velocityIsDirect: true });
  same('a table that gives the velocity', [line(7, 'Water', set({}, {}, direct)), line(7, 'Darcy flux, U0', set({}, {}, direct)), line(7, 'Flow through', set({}, {}, direct))], ['Water velocity, v: 0.5 m/yr [as in the table]', '', 'Flow through the eroded hole, q: 0.000875 m³/yr [fconc·v·δ·2·rDepHole]']);
  same('nothing fails: no part of it', line(0, 'Its part', set({ dCan: 100 })), 'Its part of the corrected mean: 0');
  same('every hole rejected', [line(2, 'Its part', runOf(C.fresh(), null, [tableOf([{ fpc: 1, u0: 1 }, { fpc: 1 }, { fpc: 1 }])]))], ['Its part of the corrected mean: 0']);

  // the sulphide levels, and the copper at each
  for (const n of [1000, 46, 7, 10000]) {
    const down = Float64Array.from({ length: n }, (_, i) => n - i);
    const want = R.describe(down);
    const got = Object.fromEntries(R.levels(down).map((l) => [l.label, l.hs]));
    same(`levels of a table of ${n} values: the percentiles of its distribution`, [got.highest, got['95th percentile'] ?? got.highest, got.median], [want.max, want.p95, want.p50]);
    check('  so many lie at or below them', [['99th percentile', 0.99], ['95th percentile', 0.95], ['90th percentile', 0.9], ['median', 0.5]].every(([l, p]) => { const x = got[l] ?? n; return x / n >= p - 1e-12 && (x - 1) / n < p; }), JSON.stringify(got));
  }
  same('of a table of one value, one level', R.levels(Float64Array.of(3)).length, 1);
  for (const scale of ['linear', 'log']) {
    const cu = R.copper(one, 0, 0, scale);
    const top = cu[0];
    const before = top.t.findIndex((t) => t === c.tAdv[0]);
    check(`copper on a ${scale} axis: whole until the buffer is lost, gone at the failure`, before > 0 && top.d[before] === 0.047 && top.d[before + 1] < 0.047 && top.tFail === one.out.table[0].tFail && Math.abs(top.d[top.t.indexOf(top.tFail)]) < 1e-15, `${top.tFail}`);
    check('  the less sulphide the slower', cu.every((x, j) => !j || x.d[x.d.length - 1] >= cu[j - 1].d[cu[j - 1].d.length - 1]));
  }
  check('a rejected hole keeps its copper', R.copper(one, 0, 1).every((x) => x.d.every((d) => d === 0.047)));
  check('  and one that nothing flows by, and one that keeps its buffer', [3, 4, 6].every((i) => R.copper(full, 0, i).every((x) => x.d.every((d) => d === 0.047))));
  same('when it is gone: never where the buffer stays', [R.copper(full, 0, 3), R.copper(full, 0, 2), R.copper(full, 0, 5)].map((x) => T.fmtYears(x[0].tFail)), ['never', 'never', '1,584,874']);
  const plain = (t, x) => { const gone = (t - 4291.8) / (x.tFail - 4291.8); return 0.047 * (gone < 0 ? 1 : gone > 1 ? 0 : 1 - gone); };
  for (const [scale, want] of [['linear', [0, 25e4, 5e5, 75e4, 1e6]], ['log', [100, 1000, 1e4, 1e5, 1e6]]]) {
    const cu = R.copper(full, 0, 7, scale, 5);
    const even = (x) => x.t.filter((t) => want.some((w) => Math.abs(t / (w || 1) - (w ? 1 : 0)) < 1e-12));
    check(`five steps on a ${scale} axis, with the two corners among them`, cu.every((x) => even(x).length === 5 && x.t.length === (x.tFail < 1e6 ? 7 : 6) && x.t.every((t, j) => !j || t >= x.t[j - 1])), JSON.stringify(cu.map((x) => x.t.map(Math.round))));
    check('  thinner at an even rate from the loss of the buffer to the failure', cu.every((x) => x.t.every((t, j) => Math.abs(x.d[j] - plain(t, x)) < 1e-5)), JSON.stringify(cu[0].d));
  }
  same('drawn by 160 steps, when no other number is asked for', R.copper(full, 0, 7)[0].t.length, 162);
  const colours = (run) => Object.fromEntries(R.COLOURINGS.map((x) => [x.id, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const v = x.of(run.out.results[0], i); return v > 0 ? T.fmt(v, 3) : ''; })]));
  same('the map coloured by a number: of a hole that has none, none', colours(full), {
    chance: ['2.17', '', '', '', '', '', '', '34.8'], tAdv: ['54,970', '54,970', '', '', '2,146,046', '678,639', '', '4,292'].map((x) => x && T.fmt(Number(x.replace(/,/g, '')), 3)), u0: ['0.0123', '0.0123', '0.1', '', '1e-5', '0.001', '', '0.5'],
    aperture: ['0.000123', '0.000123', '0.0001', '', '0.0001', '1e-5', '0.0001', '0.0005'], loss: ['0.0437', '0.0437', '0.112', '', '0.00112', '0.00354', '', '0.559'] });
  same('  a rate there is no water for is none', colours(set({ buffModel: 'Sediment' })).loss.map((x) => !!x), [true, true, true, false, true, true, false, true]);
  same('a chance of failing is a share of the sulphide values', R.COLOURINGS[0].of(res, res.failures[0].hole), 100 * res.failures.filter((f) => f.hole === res.failures[0].hole).length / 46);
};

/* ======================================================================
   Distributions
   ====================================================================== */
PARTS.curves = () => {
  const r = runOf(C.fresh(), [1, 2, 3]);
  const res = r.out.results[0];
  for (const [id, label] of R.DISTRIBUTIONS) {
    const d = R.distributions(r, id, [0, 1, 2]);
    check(`${label}: a title, an axis with its unit, series of the same length`, !!d.title && /\(.+\)/.test(d.xLabel) && d.series.length > 0 && d.series.every((s) => s.name && s.values.length === (id === 'hs' ? 46 : 18000)), `${d.title} | ${d.xLabel} | ${d.series.map((s) => s.values.length)}`);
  }
  // of the eight holes, in full: what it is, its unit, its lines, and what each hole has
  const eights = runOf(C.fresh(), null, [eight()]);
  const written = (id, run = eights, of = [0]) => { const d = R.distributions(run, id, of); return [d.title, d.xLabel, d.lines.map((l) => l.label).join(' | '), ...(id === 'hs' ? [] : d.series.map((x) => `${x.name}: ${Array.from(x.values, (v) => T.fmt(v, 3)).join(' ')}`))]; };
  same('failure times at the highest sulphide', written('tFail'), ['Failure time at the highest sulphide, 0.00012 M', 'tFail (years)', '1,000,000 years', `Accepted holes with a flowing fracture: ${[169692, 169692, 0, 0, 92769455, 1584874, 0, 22319].map((x) => T.fmt(x, 3)).join(' ')}`].map((x, j) => (j === 3 ? x.replace('92,769,455', '9.28e7') : x)));
  same('travel times', written('tw'), ['Advective travel time to the surface', 'tw (years)', '', 'All deposition holes: 98.8 98.8 0 0 0 0 0 0', 'Holes in the failure table: 98.8 0 0 0 0 0 0 0']);
  same('transport resistances', written('f'), ['Flow-related transport resistance', 'F (years/m)', '', 'All deposition holes: 1,234,567 1,234,567 0 0 0 0 0 0.5', 'Holes in the failure table: 1,234,567 0 0 0 0 0 0 0.5']);
  same('sulphide, with the least that fails a canister', [written('hs'), R.distributions(eights, 'hs', [0]).series[0]], [['Sulphide concentration', '[HS⁻] (M)', '2.17e-6 M: the least that fails a canister in 1,000,000 years'], { name: 'Sulphide distribution', values: S.HS_FORSMARK }]);
  const never = runOf(kaseOf({ tFailFiltering: false }), null, [tableOf([{ u0: 1e-3, trapp: 1e-5, flen: 10 }, {}])]);
  same('  none when nothing fails, whatever is left out of the table', R.distributions(never, 'hs', [0]).lines, []);
  const slow = runOf(kaseOf({ tFailFiltering: false }), null, [tableOf([{ u0: 1e-3, trapp: 1e-5, flen: 10, tw: 5, f: 6 }, { u0: 0.5, trapp: 5e-4, flen: 20, tw: 7, f: 8 }])]);
  same('  a hole that no value fails is not in the failure table, whatever is left out of it', written('tw', slow).slice(3), ['All deposition holes: 5 7', 'Holes in the failure table: 0 7']);
  same('  one hole that one value fails is enough for a least', R.distributions(runOf(C.fresh(), null, [tableOf([{ u0: 0.0123456, trapp: 1.23456e-4, flen: 12.3456 }])]), 'hs', [0]).lines.map((l) => l.label), ['1.46e-5 M: the least that fails a canister in 1,000,000 years']);
  same('several realisations: their holes one after another', written('erosion', runOf(C.fresh(), null, [eight(), tableOf([{ u0: 0.5, trapp: 5e-4 }, {}])]), [0, 1]).slice(3), ['Erosion rate, TR-16-11, all deposition holes: 0.0437 0.0437 0.112 0 0.00112 0.00354 0 0.559 0.559 0', 'Erosion rate, TR-16-11, after rejection: 0.0437 0.0437 0 0 0.00112 0.00354 0 0.559 0.559 0']);
  same('what a hole without a value is: one that never comes to that, one of which it is not known, or 0', ['never', 'out', 'low'].map((none) => R.DISTRIBUTIONS.map((x) => x[0]).filter((id) => R.distributions(r, id, [0]).none === none)),
    [['tAdv', 'tFail'], ['tw', 'f', 'hs'], ['erosion', 'corrAdv', 'corrDiff', 'qeq', 'velocity', 'gradient', 'aperture']]);

  const few = Float64Array.of(3, 0, 1, 2, 0);
  same('a curve is the share at or below, from the share of the zeros up', R.curve(few), { x: [1, 2, 3], y: [0.6, 0.8, 1] });
  same('or at or above', R.curve(few, { exceed: true }), { x: [1, 2, 3], y: [0.6, 0.4, 0.2] });
  same('zeros that are later than any time: up to the share of the others, or down to their own', [false, true].map((exceed) => R.curve(few, { exceed, none: 'never' }).y), [[0.2, 0.4, 0.6], [1, 0.8, 0.6]]);
  same('zeros that are not known: the shares are of the others', [false, true].map((exceed) => R.curve(few, { exceed, none: 'out' }).y), [[1 / 3, 2 / 3, 1], [1, 2 / 3, 1 / 3]]);
  same('in numbers, of those above zero', R.describe(few, [{ x: 2 }]), { n: 3, of: 5, min: 1, p5: 1, p50: 2, p95: 3, max: 3, before: [1], beyond: [1] });
  same('nothing above zero', R.describe(Float64Array.of(0, 0)), { n: 0, of: 2, min: null, p5: null, p50: null, p95: null, max: null, before: [], beyond: [] });
  const upTo = (n) => Float64Array.from({ length: n }, (_, i) => n - i);
  same('percentiles are values that are there: the least that so many lie at or below', [1000, 140, 21, 20, 1].map((n) => { const d = R.describe(upTo(n)); return [d.min, d.p5, d.p50, d.p95, d.max]; }), [[1, 50, 500, 950, 1000], [1, 7, 70, 133, 140], [1, 2, 11, 20, 21], [1, 1, 10, 19, 20], [1, 1, 1, 1, 1]]);
  const drawn = (n, every) => Array.from({ length: n }, (_, j) => j).filter((j) => j < 100 || j >= n - 100 || j % every === 0).map((j) => j + 1);
  same('seven hundred values are all drawn, of more than that every second or third between the hundred at each end', [700, 701, 1500].map((n) => R.curve(upTo(n), { exceed: true }).x), [drawn(700, 1), drawn(701, 2), drawn(1500, 3)]);
  same('or all of them when a file asks for them', R.curve(upTo(1500), { exceed: true, most: Infinity }).x.length, 1500);
  const many = Float64Array.from({ length: 50000 }, (_, i) => i + 1);
  const c = R.curve(many);
  check('of many values enough to draw it by, and all of the lowest and highest hundred', c.x.length < 1000 && c.x.slice(0, 100).join() === Array.from({ length: 100 }, (_, i) => i + 1).join() && c.x.slice(-100).join() === Array.from({ length: 100 }, (_, i) => 49901 + i).join() && c.x.every((x, j) => c.y[j] === x / 50000), `${c.x.length}`);

  const tFail = R.distributions(r, 'tFail', [0]);
  const before = R.describe(tFail.series[0].values, tFail.lines).before[0];
  const able = res.n - R.fates(res).filter((f) => f < 4).length;
  same('holes that fail before the assessment time at the highest sulphide are those of the map', before, able);
  const tAdv = R.distributions(r, 'tAdv', [0]);
  check('those advective in time are the key output, in one of its series', tAdv.series.some((s) => R.describe(s.values, tAdv.lines).before[tAdv.lines.findIndex((l) => l.x === 1e6)] === res.key.nAdvAtLim), JSON.stringify(tAdv.series.map((s) => R.describe(s.values, tAdv.lines).before)));
  const upTill = (d) => { const e = R.curve(d.series[0].values, { none: d.none, most: Infinity }); return e.y[e.x.filter((x) => x < 1e6).length - 1]; };
  same('and the curves have these shares of the holes at the assessment time', [upTill(tAdv), upTill(tFail)], [res.key.nAdvAtLim / res.n, able / res.n]);
  const hs = R.distributions(r, 'hs', [0, 1, 2]);
  const least = Math.min(...r.out.results.flatMap((x) => { const f = new Set(x.failures.map((q) => q.hole)); return [...f].map((i) => x.columns.hsMin[i]); }));
  same('the least sulphide that fails a canister, over the realisations', hs.lines.map((l) => l.x), [least]);
  const f = R.distributions(r, 'f', [0]);
  same('resistances of all holes, and of those in the failure table', f.series.map((s) => s.values.filter((x) => x > 0).length), [res.columns.f.filter((x) => x > 0).length, new Set(res.failures.map((q) => q.hole)).size]);
};

/* ======================================================================
   Tables
   ====================================================================== */
PARTS.tables = () => {
  const r = runOf(C.fresh(), [1, 2]);
  const res = r.out.results[0];
  const n = (f, words) => R.holeRows(res, f, words).length;
  same('the holes by what they are', ['all', 'accepted', 'rejected', 'failing', 'advective'].map((f) => n(f)), [6000, res.key.nAccepted, res.key.nReject, res.key.nFailedHighestHs, res.key.nAdvAtLim]);
  same('what is left out of the failure table is the rest', [n('skipped'), n('flowing')], [res.key.nSkip, res.columns.v.filter((x) => x > 0).length]);
  const edges = tableOf([{ efpc: 6, u0: 0.1, trapp: 1e-4, flen: 60 }, { u0: 0.1, trapp: 1e-4, flen: 60, efpc: 2 }, { u0: 0.1, trapp: 1e-4, flen: 60, efpc: 2 }, { u0: 0.1, trapp: 1e-4, flen: 61 }]);
  same('edge positions: two rows from a hole rejected by EFPC, on the same fracture', R.holeRows(M.evaluate(edges, S.HS_FORSMARK, M.defaults()), 'edge').map((x) => x.id), [3]);
  same('found by a part of the number', [n('all', '599'), n('all', ' 5999 '), n('all', 'x')], [Array.from({ length: 6000 }, (_, i) => String(i + 1)).filter((s) => s.includes('599')).length, 1, 0]);
  const row = R.holeRows(res, 'failing')[0];
  same('a row has the model\'s numbers', [row.id, row.v, row.tAdv, row.nHs], [res.id[row._i], res.columns.v[row._i], res.columns.tAdv[row._i], res.columns.nHsPoints[row._i]]);
  same('every column says what it is, once', [new Set(R.HOLE_COLUMNS.map((c) => c.key)).size, new Set(R.FAILURE_COLUMNS.map((c) => c.key)).size], [R.HOLE_COLUMNS.length, R.FAILURE_COLUMNS.length]);

  const rows = [{ a: 2, b: 'r10' }, { a: NaN, b: 'r2' }, { a: 1, b: 'r1' }, { a: null, b: 'R3' }];
  const order = (key, asc) => R.sorted(rows, key, asc).map((x) => x.b).join(' ');
  same('in order, what is not given last either way', [order('a', true), order('a', false), order('b', true), order('b', false)], ['r1 r10 r2 R3', 'r10 r1 r2 R3', 'r1 r2 R3 r10', 'r10 R3 r2 r1']);
  same('names and numbers mixed, as in files of two kinds, by the numbers in them', R.sorted([{ a: 'DH-10' }, { a: 12 }, { a: 'DH-9' }, { a: 3 }], 'a').map((x) => x.a), [3, 12, 'DH-9', 'DH-10']);
  same('and the table given stays as it is', rows.map((x) => x.b).join(' '), 'r10 r2 r1 R3');
  same('numbers by what they are and not by their digits, upwards when nothing else is said', R.sorted([{ a: 2e-6 }, { a: 3e-7 }, { a: -5 }, { a: 10 }, { a: 9 }], 'a').map((x) => x.a), [-5, 3e-7, 2e-6, 9, 10]);

  // two rows of each table as they are written
  const few = runOf(C.fresh(), null, [eight()]);
  const written = (columns, row) => columns.map((c) => c.f(row[c.key])).join(' | ');
  const heads = (columns) => columns.map((c) => `${c.label}${c.unit ? ` (${c.unit})` : ''}`).join(' | ');
  same('the failure table', [heads(R.FAILURE_COLUMNS), written(R.FAILURE_COLUMNS, few.out.table[0]), written(R.FAILURE_COLUMNS, few.out.table[1])],
    ['Index | Real. | ID | tFail (yr) | tAdv (yr) | tCorr (yr) | [HS⁻] (M) | HS # | F (yr/m) | tw (yr) | q (m³/yr) | Edge', '1 | 1 | A-1 | 169,692 | 54,970 | 114,722 | 0.0001201 | 1 | 1,234,567 | 98.77 | 0.216 | ', '2 | 1 | A-8 | 22,319 | 4,292 | 18,027 | 0.0001201 | 1 | 0.5 | – | 8.75 | ']);
  const holes = R.holeRows(few.out.results[0]).map((x) => written(R.HOLE_COLUMNS, x));
  same('the table of holes', [heads(R.HOLE_COLUMNS), holes[0], holes[1], holes[2], holes[7]], [
    'ID | OKFLAG | U0 (m/yr) | δ (m) | FLEN (m) | FPC | EFPC | T (m²/s) | v (m/yr) | i (m/m) | q (m³/yr) | Qeq eroded (m³/yr) | QEQ hydro (m³/yr) | Loss rate (kg/yr) | tAdv (yr) | HSmin (M) | tFailMin (yr) | # HS | Rejected by | Skipped | Edge | tw (yr) | F (yr/m) | tFreshWater (yr)',
    'A-1 | 0 | 0.01235 | 0.0001235 | 12.35 | 0 | 0 | 6.1e-8 | 500 | 0.0321 | 0.216 | 0.1382 | 0 | 0.04366 | 54,970 | 1.46e-5 | 169,692 | 1 |  |  |  | 98.77 | 1,234,567 | 225,091',
    'A-2 | 1 | 0.01235 | 0.0001235 | 12.35 | 0 | 0 | 6.1e-8 | 500 | 0.0321 | 0.216 | 0.1382 | 0 | 0.04366 | 54,970 | 1.46e-5 | 169,692 | 1 |  | yes |  | 98.77 | 1,234,567 | ',
    'A-3 | 0 | 0.1 | 0.0001 | 1,500 | 1 | 6 | 4e-8 | 5,000 | 0.396 | 1.75 | 0.3934 | 0 | 0.1118 | never | never | never | 0 | FPC, EFPC, fracture length | yes |  | 0 | 0 | ',
    'A-8 | 0 | 0.5 | 0.0005 | 20 | 0 | 0 | 1e-6 | 5,000 | 0.0793 | 8.75 | 0.8798 | 0 | 0.5592 | 4,292 | 2.17e-6 | 22,319 | 16 |  |  |  | – | 0.5 | ']);
  same('an edge position in both', [R.HOLE_COLUMNS.find((c) => c.key === 'edge').get(M.evaluate(edges, S.HS_FORSMARK, M.defaults()), 2), R.FAILURE_COLUMNS.find((c) => c.key === 'edge').f(true)], ['yes', 'yes']);
  same('the columns that are words, and the one for several realisations', [R.HOLE_COLUMNS.filter((c) => c.text).map((c) => c.key), R.FAILURE_COLUMNS.filter((c) => c.text).map((c) => c.key), R.FAILURE_COLUMNS.filter((c) => c.many).map((c) => c.key)], [['id', 'reject', 'skip', 'edge'], ['id'], ['dfn']]);
  same('cells', [NaN, null, 1e99, 3e98, true, false, 'x', 0].map(R.cell), ['', '', 1e99, 1e99, 'yes', 'no', 'x', 0]);

  // the workbook
  const book = R.workbook(r);
  const sheet = Object.fromEntries(book);
  same('its sheets', book.map((s) => s[0]), ['Case Settings', 'Key Outputs', 'Failure Data', 'FreshWater Times', 'Positions', 'Against Time', 'Failure Times', 'Calc r1', 'Calc r2', 'HSData']);
  check('no name of a sheet that Excel refuses', book.every(([name]) => name.length <= 31 && !/[\\/?*[\]:]/.test(name)));
  const bad = [];
  for (const [name, list] of book) list.forEach((l, j) => l.forEach((x, k) => { if (!(typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x)))) bad.push(`${name} ${j} ${k}: ${x}`); }));
  same('every cell a text or a number', bad.slice(0, 3), []);
  same('the sheet other tools read: the failures in A to G, the corrected mean at J6', [sheet['Failure Data'][0].slice(0, 7), sheet['Failure Data'].length, sheet['Failure Data'][5][9], sheet['Failure Data'][1].slice(0, 4)], [['Index', 'ID', 'DFN', 'tFail', 'F', 'tw', 'q'], Math.max(8, r.out.table.length + 1), r.out.summary.meanFailedCorrected.mean, [1, r.out.table[0].id, 1, r.out.table[0].tFail]]);
  same('a row a hole, with where it is', [sheet['Calc r1'].length, sheet['Calc r1'][0].slice(-3)], [6001, ['x (m)', 'y (m)', 'z (m)']]);
  same('every setting, with its names in the other programs', M.PARAMS.filter((d) => !sheet['Case Settings'].some((l) => l[0] === d.label && l[4] === (d.py || ''))).map((d) => d.key), []);
  same('the sulphide values, highest first', sheet.HSData.slice(1).map((l) => l[0]), Array.from(S.HS_FORSMARK));
  const none = runOf(kaseOf({ dCan: 100 }), [1]);
  same('without failures the counts are there all the same', R.failureSheet(none).map((l) => l.length > 8).filter(Boolean).length, 8);

  // of one realisation, and of a case with something of everything
  const single = Object.fromEntries(R.workbook(few));
  const short = (list) => list.map((l) => l.map((x) => (typeof x === 'number' ? T.fmt(x, 4) : x)).join(' | '));
  same('one realisation: a value and no least, mean and most', [short(single['Key Outputs'].slice(0, 3)), short(single.Positions.slice(0, 3)), short(single.Positions.slice(10, 12))], [['Quantity | value', 'Failed canisters', 'Mean number at 1,000,000 years, corrected | 316.8'], ['Step | positions | Share of the step before | ', 'All positions | 8 |  | in the layout', 'Accepted | 7 | 0.875 | not rejected by a criterion that is on'], ['Criterion | On | holes | it alone | Rejects when', 'FPC | on | 1 | 0 | FPC is 1 or 2']]);
  same('the times of the holes that are not skipped', short(single['FreshWater Times']), ['ID | F | tw | tFreshWater | DFN', 'A-1 | 1,234,567 | 98.77 | 225,091 | 1', 'A-8 | 0.5 |  |  | 1']);
  same('and blank for the others', single['Calc r1'].slice(1).map((l) => l[23] === ''), [false, true, true, true, true, true, true, true]);
  same('against time', short(single['Against Time']).slice(2), ['10,000 | 0 | 0 | 0 | 0 | 1', '100,000 | 18.63 | 18.63 | 18.63 | 1 | 3', '500,000 | 186.3 | 186.3 | 186.3 | 2 | 3', '1,000,000 | 316.8 | 316.8 | 316.8 | 2 | 4']);
  same('the case, its data and its sulphide', short(single['Case Settings'].slice(1, 4)), ['Case | A case |  |  |  |  | ', 'Hydro data | few |  | HydroFileName | hydro_file_name |  | ', 'Sulphide distribution | HSForsmark |  | HSTabName | hs_tab_name | HSForsmark | 46 values, highest 0.00012006486621343476 M.']);
  // of two, one from a table with several particles a hole, with a series of sulphide values from a file
  const dt = H.parseText('Name,Particle,Aperture [m],Utot [m/year],FLEN [m],tw [year],F [year/m]\nDH-1,1,5e-4,500,20,10,1e5\nDH-1,2,5e-4,500,20,30,3e5\nDH-2,1,1e-5,1,20,1,1\nDH-2,2,1e-5,1,20,2,2\n', 'dt.csv');
  const both = { ...C.fresh(), particles: 'min', totalHoles: 8 };
  both.hs = { ...both.hs, table: 'file', file: { name: 'AN', from: 'b.xlsx', values: [1e-4, 2e-5] } };
  const two = Object.fromEntries(R.workbook(runOf(both, null, [eight(), dt])));
  same('two realisations: least, mean, most and each of them, and words where there is no mean', short([0, 2, 4, 16].map((j) => two['Key Outputs'][j])), ['Quantity | min | mean | max | few | dt.csv', 'Mean number at 1,000,000 years, corrected | 1,714 | 2,357 | 3,000 | 1,714 | 3,000', 'Mean number at 1,000,000 years | 1 | 1.5 | 2 | 2 | 1', 'EFPC edge positions among the failed? |  |  |  | no | no']);
  same('the steps and the criteria too', short([0, 1, 10, 11, 15].map((j) => two.Positions[j])), ['Step | min | mean | max | Share of the step before | ', 'All positions | 2 | 5 | 8 |  | in the layout', 'Criterion | On | holes, min | holes, mean | holes, max | it alone, mean | Rejects when', 'FPC | on | 0 | 0.5 | 1 | 0 | FPC is 1 or 2', 'Darcy flux | off | 2 | 3 | 4 | 2.5 | U0 is over 0.01 m/yr']);
  same('which of the particles, and how many holes', short(two['Case Settings'].slice(3, 6)), ['Sulphide distribution | AN |  | HSTabName | hs_tab_name | HSForsmark | 2 values, highest 0.0001 M. From b.xlsx.', `Particles of a hole | ${C.particlesText('min')} |  |  |  |  | Which of the particles of a DarcyTools table gives tw and F`, 'Holes in the layout | 8 |  |  |  |  | ']);
  same('nothing of them where no table has several', single['Case Settings'].filter((l) => /^(Particles|Holes in)/.test(l[0])), []);
  same('the names of the files beside the failures', [two['Failure Data'], single['Failure Data']].map((x) => x.slice(1, 4).map((l) => l[9])), [['few; dt.csv', 'b.xlsx', 'AN'], ['few', 'this page', 'HSForsmark']]);
  same('the failures of both, each with its realisation', [short(two['Failure Times'].slice(4, 6)), two['Failure Data'].slice(4, 6).map((l) => l[2])], [['4 | few | A-8 | 112,511 | 4,292 | 108,219 | 2e-5 | 2 | 0.5 |  | 8.75 | ', '5 | dt.csv | DH-1 | 82,016 | 13,573 | 68,444 | 0.0001 | 1 | 100,000 | 10 | 0.875 | '], [1, 2]]);
  same('where the holes are, for the realisation that says so', [two['Calc r1'][0].slice(-2), two['Calc r1'][1].slice(-3), two['Calc r1'][2].slice(-3), two['Calc r2'][0].slice(-1)], [['y (m)', 'z (m)'], [1234567.8, 7654321.9, -468.7654], ['', '', ''], ['tFreshWater (yr)']]);
  same('and the edge positions among the failed', Object.fromEntries(R.workbook(runOf(C.fresh(), null, [edges])))['Failure Times'].slice(1).filter((l) => l[7] === 1).map((l) => [l[2], l[11]]), [[2, ''], [3, 'yes'], [4, '']]);
  const more = { ...kaseOf({}, { inflow: { name: 'low.txt', ids: ['1', '2'] } }) };
  more.hs = { ...more.hs, table: 'custom', customText: '1e-5 2e-5 x', customUnit: 'M' };
  const listed = Object.fromEntries(R.workbook(runOf(more, [1])))['Case Settings'].filter((l) => l[0] === 'Inflow list' || l[0] === 'Sulphide distribution');
  same('an inflow list and a list of one\'s own', listed.map((l) => [l[1], l[6]]), [[C.sulphide(more).name, `2 values, highest 0.00002 M. ${C.sulphide(more).note}`], ['low.txt: 2 holes', '']]);
};

/* ======================================================================
   Variations
   ====================================================================== */
PARTS.vary = async () => {
  const kase = C.fresh();
  const tables = [layout(1), layout(2)];
  const series = [{ name: 'AN', from: 'b.xlsx', values: Float64Array.of(2e-4, 1e-5) }];
  const inputs = V.inputs(tables, series);
  const input = (key) => inputs.find((i) => i.key === key);
  const values = (key, wanted) => ({ input: input(key), ...V.valuesOf(input(key), wanted) });
  same('the sulphide tables, and the series that were opened', input('hs').options.map((o) => o.label), ['HSForsmark', 'HSLaxemar', 'HSTest', 'AN']);
  same('the particle only for tables that have several', [!!input('particles'), !!V.inputs([H.parseText('Name,Aperture [m],Utot [m/year],tw [year],F [year/m]\nDH-1,1e-4,1,1,1\n', 'x')]).find((i) => i.key === 'particles')], [false, true]);

  // Every number that can be chosen changes one of the outputs; those that are left out change none.
  const sig = (m) => JSON.stringify(m);
  const p = kase.params;
  const wide = kaseOf({ fracLenFiltering: true, highDarcyFiltering: true, averageFlow: true, averageFlowFactor: 2, transmissivityLaw: 'Cubic', fracLenFilteringLim: 200, minFlenT: 100 });
  const others = [wide, kaseOf({ buffModel: 'OldKTH' }), kaseOf({ buffModel: 'Ero+Sed', forceRrss: false, effectiveDR: false }), kase];
  const base = others.map((k) => sig(V.measure(k, tables)));
  const dead = inputs.filter((i) => i.type === 'number' && !others.some((k, j) => [0.3, 3].some((f) => { const x = k.params[i.key] * f; return !C.check(i.key, x) && sig(V.measure(V.withInput(k, i.key, M.PARAM_BY_KEY[i.key].type === 'int' ? Math.round(x) : x), tables)) !== base[j]; })));
  same('every number that can be varied makes a difference to an output', dead.map((i) => i.key), []);
  const left = M.PARAMS.filter((d) => typeof d.def === 'number' && !input(d.key) && !['g', 'moMassCu', 'rhoCu', 'rhoW', 'secPerYear'].includes(d.key));
  same('and those that cannot be make none', left.filter((d) => sig(V.measure(V.withInput(kase, d.key, d.def * 0.5), tables)) !== base[3]).map((d) => d.key), []);

  same('what is counted in years is a time, which can be never', V.OUTPUTS.filter((o) => o.time).map((o) => [o.key, o.unit]), V.OUTPUTS.filter((o) => o.unit).map((o) => [o.key, 'years']));
  same('the group an input is in, and what a switch can be', [input('dCan').group, input('initialAdvection').options, input('buffModel').options.length], [M.GROUPS.find((g) => g.id === 'corrosion').label, [{ value: true, label: 'on' }, { value: false, label: 'off' }], M.PARAM_BY_KEY.buffModel.options.length]);
  same('values for an input that has none of its own: a decade either way', [V.suggestion(kase, 'dI'), V.suggestion(kaseOf({ advConst: 100 }), 'advConst')], ['1e-10..1e-8/4', '10..1000/4']);
  const poor = inputs.filter((i) => i.type === 'number').map((i) => [i.key, V.valuesOf(i, V.suggestion(kase, i.key))]).filter(([, v]) => v.error || v.values.length < 2);
  same('the values suggested for each can all be used', poor.map(([k, v]) => `${k}: ${v.error}`), []);
  same('values with their unit', values('dCan', '25 47 mm').values, [{ value: 0.025, label: '0.025 m' }, { value: 0.047, label: '0.047 m' }]);
  same('and without one', [values('fTDilute', '0.5'), values('efpcNumber', '5')].map((v) => v.values[0].label), ['0.5', '5']);
  same('more than can be drawn, or no list at all', [values('fTDilute', '0.001..0.4:0.001'), values('fTDilute', 'x')].map((v) => [v.values, v.error]), [[[], 'More than 200 values'], [[], '“x”: not a number']]);
  says('one that cannot be is named', values('fTDilute', '0.5 1.5').error, '1.5: It has to be over 0 and at most 1.');
  says('nothing ticked', values('buffModel', []).error, 'Tick at least one');
  same('thousands with commas, where the parameter is large', [values('mBuffAdv', '1,200 2,400'), values('dCan', '0,047')].map((v) => v.values.map((x) => x.value)), [[1200, 2400], [0.047]]);
  same('whole numbers for what is counted', values('efpcNumber', '2 2.4 3').values.map((v) => v.value), [2, 3]);

  // one input, with lines
  const plan = V.range(kase, values('fTDilute', '0.25 0.5 1'), values('buffModel', ['NewKTH', 'OldKTH']), series);
  same('a plan: every value for every line', plan.runs.map((r) => [r.line, r.x, r.kase.params.fTDilute, r.kase.params.buffModel]), [[0, 0.25, 0.25, 'NewKTH'], [0, 0.5, 0.5, 'NewKTH'], [0, 1, 1, 'NewKTH'], [1, 0.25, 0.25, 'OldKTH'], [1, 0.5, 0.5, 'OldKTH'], [1, 1, 1, 'OldKTH']]);
  check('it runs to its end', await V.execute(plan, tables));
  same('each as the model gives it', plan.runs.map((r) => r.out.meanFailedCorrected.mean), plan.runs.map((r) => M.evaluateMany(tables, S.HS_FORSMARK, r.kase.params).summary.meanFailedCorrected.mean));
  same('the case it started from is as it was', [kase.params, kase.hs.table], [C.fresh().params, 'HSForsmark']);
  const many = (x, line) => { const got = V.range(kase, values('fTDilute', x), values('mBuffAdv', line), series); return got.error || got.runs.length; };
  same('as many lines as can be told apart, and one more', [many('0.5', '100..800:100'), many('0.5', '100..900:100')], [8, 'At most 8 lines can be told apart: 9 are asked for.']);
  same('as many runs as there can be, and one more', [many('0.005..1:0.005', '100..500:100'), many('0.01..1:0.005', '100..700:100')], [1000, 'That is 1,393 runs; 1,000 at most.']);
  const by = (key, v) => V.measure(V.withInput(kase, key, v, series), tables).meanFailedCorrected.mean;
  same('another sulphide table, and a series', [by('hs', 'table:HSLaxemar'), by('hs', 'series:0')], [S.HS_LAXEMAR, series[0].values].map((v) => M.evaluateMany(tables, v, p).summary.meanFailedCorrected.mean));
  const slow1 = V.withInput(kase, 'particles', 'min');
  same('the particle of a hole is one of the case\'s own', [slow1.particles, kase.particles, V.present(slow1, 'particles')], ['min', 'first', 'min']);
  same('a distribution that is not in the list is none of its choices', [V.present(kaseOf({}, { hs: { ...kase.hs, table: 'custom' } }), 'hs', series), V.present(kaseOf({}, { hs: { ...kase.hs, table: 'file', file: { name: 'gone' } } }), 'hs', series)], [null, null]);
  same('what an input is now', [V.present(kase, 'hs'), V.present(V.withInput(kase, 'hs', 'series:0', series), 'hs', series), V.present(kase, 'dCan'), V.present(kase, 'particles')], ['table:HSForsmark', 'series:0', 0.047, 'first']);

  // each input a little lower and higher
  const each = V.each(kase, '2');
  const keys = [...new Set(each.runs.map((r) => r.key))];
  check('every input in turn, no key twice on a side, nothing impossible', each.runs.length === new Set(each.runs.map((r) => r.key + r.side)).size && keys.length > 20 && each.runs.every((r) => !C.impossible(r.kase) && !C.check(r.key, r.value)), `${keys.length} inputs, ${each.runs.length} runs`);
  check('half and double, but no share over 1 and no slope over 90°', each.runs.every((r) => { const x = p[r.key]; const f = r.value / x; return M.PARAM_BY_KEY[r.key].type === 'int' || (r.side && (r.value === 1 || r.value === 90)) || Math.abs(f - (r.side ? 2 : 0.5)) < 1e-11; }), each.runs.filter((r) => ![0.5, 2].includes(r.value / p[r.key])).map((r) => `${r.key} ${r.value}`).join(', '));
  const at = (step, key, k = kase) => V.each(k, step).runs.filter((r) => r.key === key).map((r) => [r.side, r.value]);
  same('what is counted goes by whole numbers, by one at least, and stops at one', [at('1.1', 'efpcNumber'), at('2', 'efpcNumber'), at('10', 'efpcNumber'), at('2', 'efpcNumber', kaseOf({ efpcNumber: 1 }))], [[[0, 4], [1, 6]], [[0, 3], [1, 10]], [[0, 1], [1, 50]], [[1, 2]]]);
  same('each step by its factor', V.STEPS.map(([s]) => at(s, 'mBuffAdv').map((x) => x[1])), [[1090.90909091, 1320], [800, 1800], [600, 2400], [120, 12000]]);
  same('what an end is called', each.runs.filter((r) => ['dCan', 'fracTemp'].includes(r.key)).map((r) => [r.label, r.x]).sort(), [[M.PARAM_BY_KEY.dCan.label, '0.0235 m'], [M.PARAM_BY_KEY.dCan.label, '0.094 m'], ['Share of dilute time, temperate against glacial', '0.25'], ['Share of dilute time, temperate against glacial', '1']]);
  same('the glacial share follows the temperate one', each.runs.filter((r) => r.key === 'fracTemp').map((r) => [r.kase.params.fracTemp, r.kase.params.fracGlac]), [[0.25, 0.75], [1, 0]]);
  await V.execute(each, tables);
  const start = V.measure(kase, tables);
  const ranked = V.ranked(each, start, 'meanFailedCorrected');
  const far = (r) => Math.max(...[r.low, r.high].filter(Boolean).map((e) => Math.abs(e.value - start.meanFailedCorrected.mean)));
  check('the one that matters most first', ranked.length === keys.length && ranked.every((r, j) => !j || far(r) <= far(ranked[j - 1])) && far(ranked[0]) > 0, ranked.slice(0, 3).map((r) => r.label).join(', '));
  const times = (was, ...list) => V.ranked({ runs: list.map(([key, mean, side = 0]) => ({ key, label: key, side, x: '1', ...(mean === undefined ? { error: 'not run' } : { out: { earliestFailure: mean === null ? null : { mean } } }) })) }, { earliestFailure: was && { mean: was } }, 'earliestFailure').map((r) => [r.key, r.low && r.low.value, r.high && r.high.value, Number(r.change.toPrecision(3))]);
  same('of times by how many times later or earlier, and one that never comes is later than anything', times(100, ['same', 100], ['twice', 200], ['never', null], ['a fifth', 20]), [['never', Infinity, null, 1000], ['a fifth', 20, null, 1.61], ['twice', 200, null, 0.693], ['same', 100, null, 0]]);
  same('where it never comes in the case, one that comes is the change', times(null, ['never', null], ['once', 5e5]), [['once', 5e5, null, 1000], ['never', Infinity, null, 0]]);
  same('an end that could not be run is left out, and one with none of them', times(100, ['a', 300], ['a', undefined, 1], ['b', undefined]), [['a', 300, null, 1.1]]);

  // how far a number goes down and up
  const ends = (set, key, step) => V.each(kaseOf(set), step).runs.filter((r) => r.key === key).map((r) => [r.side, r.value, r.key === 'fracTemp' ? r.kase.params.fracGlac : 0]);
  same('a share ends at 1, and a slope at 90°', [ends({}, 'fTDilute', '10'), ends({ alphaDeg: 45 }, 'alphaDeg', '10'), ends({}, 'alphaDeg', '10')], [[[0, 0.05, 0], [1, 1, 0]], [[0, 4.5, 0], [1, 90, 0]], [[0, 9, 0]]]);
  same('the two shares of the dilute time are 1 together', ends({ fracTemp: 0.6, fracGlac: 0.4 }, 'fracTemp', '1.5'), [[0, 0.4, 0.6], [1, 0.9, 0.1]]);
  same('a number of holes goes by one at least', [ends({ efpcNumber: 2 }, 'efpcNumber', '1.1'), ends({}, 'efpcNumber', '2')], [[[0, 1, 0], [1, 3, 0]], [[0, 3, 0], [1, 10, 0]]]);

  // the usual ones
  const usual = V.usual(kase, tables, series);
  check('the usual variants: each once, each something else than the case', new Set(usual.map((u) => u.id)).size === usual.length && new Set(usual.map((u) => u.label)).size === usual.length && usual.every((u) => C.differences(kase, u.kase).length > 0), usual.map((u) => u.label).join(', '));
  const sets = (k) => Object.fromEntries(V.usual(k).filter((u) => u.id.startsWith('p:')).map((u) => [u.label, M.PARAMS.filter((d) => u.kase.params[d.key] !== k.params[d.key]).map((d) => `${d.key} ${u.kase.params[d.key]}`).join(', ')]));
  same('what each of them sets', sets(kase), {
    'No EFPC rejection': 'efpcFiltering false', 'No FPC or EFPC rejection': 'fpcFiltering false, efpcFiltering false', 'No T/L rejection': 'transFiltering false',
    'Nothing rejected': ['fpcFiltering', 'efpcFiltering', 'fracLenFiltering', 'transFiltering'].filter((q) => p[q]).map((q) => `${q} false`).join(', '),
    'Holes without a path to the surface kept': 'okFlagFiltering false', 'No buffer from the start': 'initialAdvection true',
    OldKTH: 'buffModel OldKTH', Sediment: 'buffModel Sediment', 'Ero+Sed': 'buffModel Ero+Sed', Amphos2023: 'buffModel Amphos2023', Amphos2025: 'buffModel Amphos2025',
    'Always dilute water': 'fTDilute 1', 'Dilute water a quarter of the time': 'fTDilute 0.25', '600 kg lost is enough': 'mBuffAdv 600', '2,400 kg have to be lost': 'mBuffAdv 2400', 'Pessimistic aperture': 'pessAperture true',
    'Pessimistic corrosion geometry': 'pessCorrGeo true', '25 mm of copper': 'dCan 0.025', '37 mm of copper': 'dCan 0.037', '100 mm of copper': 'dCan 0.1',
  });
  const all = Object.fromEntries(M.PARAMS.filter((d) => /Filtering$/.test(d.key) && d.key !== 'tFailFiltering').map((d) => [d.key, d.key !== 'okFlagFiltering']));
  same('of a case that rejects by everything but the path', [sets(kaseOf(all))['Nothing rejected'].split(', ').length, sets(kaseOf(all))['Holes without a path to the surface left out']], [Object.keys(all).length - 1, 'okFlagFiltering true']);
  const sulphur = (k, list2 = [], t = []) => V.usual(k, t, list2).filter((u) => u.group === 'Sulphide').map((u) => [u.label, u.why, C.sulphide(u.kase).values.length]);
  const with2 = (set) => { const k = C.fresh(); Object.assign(k.hs, set); return k; };
  same('the sulphide: its mean, without the highest, the workbook\'s tables, the series of files', sulphur(kase, series), [['The mean in every hole', 'one value for all', 1], ['Without the highest value', '0.00012 M left out', 45], ['HSLaxemar', '', 51], ['AN', 'b.xlsx', 2]]);
  near('the mean', C.sulphide(V.usual(kase).find((u) => u.label === 'The mean in every hole').kase).values[0], 5.079876016585353e-6, 1e-12);
  same('not the one that the case has', sulphur(V.withInput(kase, 'hs', 'series:0', series), series).map((u) => u[0]), ['The mean in every hole', 'Without the highest value', 'HSForsmark', 'HSLaxemar']);
  same('one value has no other mean, and equal ones no highest; an empty list has neither', [{ customText: '1e-5' }, { customText: '1e-5 1e-5' }, { customText: '' }].map((s) => sulphur(with2({ table: 'custom', ...s })).map((u) => u[0]).filter((l) => !l.startsWith('HS'))), [[], ['The mean in every hole'], []]);
  same('all that are ticked at first are among them', [...V.USUAL_FIRST].filter((l) => !usual.some((u) => u.label === l)), []);
  await V.execute({ runs: usual }, tables);
  same('they all run', usual.filter((u) => u.error).map((u) => `${u.label}: ${u.error}`), []);
  const outOf = (label) => usual.find((u) => u.label === label).out.meanFailedCorrected.mean;
  const was = start.meanFailedCorrected.mean;
  check('and go the way they should', outOf('No buffer from the start') > was && outOf('25 mm of copper') > was && outOf('100 mm of copper') < was && outOf('600 kg lost is enough') >= was && outOf('2,400 kg have to be lost') <= was && outOf('Without the highest value') < was && outOf('Nothing rejected') > was);
  same('for a case without a buffer none that concern it', V.usual(kaseOf({ initialAdvection: true })).filter((u) => u.group === 'Buffer').length, 0);

  // tables of particles: which of them, and the inflow list of the case
  const flat = (head, cells) => H.parseText(`Name,Aperture [m],Utot [m/year]${head}\n${[1, 2].map((d) => `DH-${d},3e-4,9${cells}\nDH-${d},3e-4,9${cells}`).join('\n')}\n`, 'x');
  const particles = [flat(',tw [year],F [year/m]', ',5,1e4')];
  const kinds = (t) => V.usual(kase, t).filter((u) => u.group === 'Particles').map((u) => [u.label, u.kase.particles]);
  same('other particles, of tables that have any', [kinds(particles), kinds([flat('', '')]), kinds(tables)], [[['The first that reaches the surface', 'first-valid'], ['The one with the lowest F', 'min'], ['The median of all', 'median'], ['The mean of all', 'mean']], [], []]);
  const listed = kaseOf({ highFlowFiltering: true, fTDilute: 1 }, { inflow: { name: 'l', ids: ['DH-2'] } });
  same('holes on the inflow list are rejected whichever particle it is, and however many holes', [listed, { ...listed, particles: 'min' }, { ...listed, totalHoles: '9' }, { ...listed, inflow: null, particles: 'min' }].map((k) => { const m = V.measure(k, particles); return m.nReject.mean; }), [1, 1, 1, 0]);

  // stopping, and what cannot be run
  const slow = V.range(kase, values('fTDilute', '0.1..1:0.01'), null, series);
  let pauses = 0;
  const seen = [];
  const whole = await V.execute(slow, tables, { slice: 0.5, pause: async () => { pauses++; }, progress: (n, all) => seen.push([n, all]), stopped: () => pauses >= 3 });
  const done = slow.runs.filter((r) => r.out).length;
  check('stopped, it leaves the rest', whole === false && done < 91 && seen.length === pauses, `${done} of 91`);
  check('and has told how far it was', seen.every(([n, of]) => n > 0 && of === 91) && seen.every(([n], j) => !j || n > seen[j - 1][0]) && seen[2][0] === done, JSON.stringify(seen));
  const wrong = V.range(kase, values('rCan', '0.5 0.9'), null, series);
  await V.execute(wrong, tables);
  says('what cannot be is told, and the rest is run', `${wrong.runs[0].out ? 'run' : ''} ${wrong.runs[1].error}`, 'run', 'does not go into a deposition hole');
  const empty = { runs: [{ kase: with2({ table: 'custom' }) }, { kase }] };
  await V.execute(empty, tables);
  check('nor does a list without a value stop the others', /no positive number/.test(empty.runs[0].error) && !!empty.runs[1].out, empty.runs[0].error);
};

run(PARTS);
