#!/usr/bin/env node
/*
  The rules of facsimile-runs.js: what a case is called, what is read off a
  series, what a row of tolerances says of a figure, how the values of a sweep
  are read, and how results from somewhere else are -- FACSIMILE's print
  streams, a CSV, a workbook.

  The files are made here. What FACSIMILE writes is copied in form, not in
  content: the headings, the exponents that lose their letter past 99, a run
  in four streams.

      node facsimile/tests/test-runs.js

  Exit status is 0 when every check passes.
*/
'use strict';
const path = require('path');

const jsDir = path.join(__dirname, '..', 'js');
const R = require(path.join(jsDir, 'facsimile-runs.js'));
const FacsimileModel = require(path.join(jsDir, 'facsimile-model.js'));
const { FACSIMILE_DEFAULT_MODEL, FACSIMILE_PRESETS } = require(path.join(jsDir, 'facsimile-default.js'));
const XLSX = require(path.join(__dirname, '..', '..', 'vendors', 'js', 'xlsx-0.20.3.full.min.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const show = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x));
  const a = show(got), b = show(want);
  const ok = a === b;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${a} (expected ${b})`}`);
  if (!ok) failures.push(label);
}
function near(label, got, want, tol) {
  const rel = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);
  checks++;
  const ok = rel <= tol;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${got} against ${want}, relative ${rel.toExponential(2)} > ${tol}`}`);
  if (!ok) failures.push(label);
}
const YEAR = 365.25 * 86400;
const arr = (x) => Array.from(x);

/* ======================================================================
   What a case is called
   ====================================================================== */
console.log('\n--- what a case is called ---');
{
  const set = (o) => Object.entries(o).map(([name, v]) => (typeof v === 'object' ? { name, ...v } : { name, value: Number(v), expr: String(v), isTable: false }));
  const presets = [
    { id: 'a', settings: { X: 1, Y: 2, Z: 3, TAB: 'HOT' } },
    { id: 'b', settings: { X: 1, Y: 2, Z: 9, TAB: 'HOT' } },
    { id: 'c', settings: { X: 5, Y: 6, Z: 7, TAB: 'COLD' } },
  ];
  const tab = (value) => ({ value, expr: value, isTable: true });
  const name = (settings, based, more) => R.caseName(R.nearest(set(settings), presets, based), more);

  check('a scenario as it comes', name({ X: 1, Y: 2, Z: 3, TAB: tab('HOT') }, 'a'), 'a');
  check('  a number written otherwise is the same number', name({ X: { value: 1, expr: '1.0', isTable: false }, Y: 2, Z: 3, TAB: tab('HOT') }, 'b'), 'a');
  check('one setting changed is said, as it is written', name({ X: { value: 0.5, expr: '1/2', isTable: false }, Y: 2, Z: 3, TAB: tab('HOT') }, 'a'), 'a with X 1/2');
  check('a table for another is one too', name({ X: 1, Y: 2, Z: 3, TAB: tab('COLD') }, 'a'), 'a with TAB COLD');
  check('two', name({ X: 8, Y: 2, Z: 4, TAB: tab('HOT') }, 'a'), 'a with X 8, Z 4');
  check('the one it was made from, though another is nearer by now', name({ X: 1, Y: 2, Z: 8, TAB: tab('HOT') }, 'c'), 'c with X 1, Y 2, Z 8, TAB HOT');
  check('  but a scenario that it is, is what it is', name({ X: 1, Y: 2, Z: 9, TAB: tab('HOT') }, 'a'), 'b');
  check('  and where nothing is known of it, the nearest', name({ X: 5, Y: 6, Z: 1, TAB: tab('COLD') }, 'none such'), 'c with Z 1');
  check('  the first of two that are as near', name({ X: 1, Y: 2, Z: 5, TAB: tab('HOT') }, 'none such'), 'a with Z 5');
  const five = [{ id: 'big', settings: { A: 1, B: 1, C: 1, D: 1, E: 1, F: 1 } }, { id: 'far', settings: { A: 9, B: 9, C: 9, D: 9, E: 9, F: 2 } }];
  check('more than four are counted and not listed',
    R.caseName(R.nearest(set({ A: 2, B: 2, C: 2, D: 2, E: 2, F: 1 }), five, 'big')), 'big with 5 settings changed');
  check('  and past four the nearest is preferred to the one it was made from',
    R.caseName(R.nearest(set({ A: 9, B: 9, C: 9, D: 9, E: 9, F: 1 }), five, 'big')), 'far with F 1');
  check('a text that lacks a setting is no scenario\'s', [R.nearest(set({ X: 1 }), presets, 'a'), name({ X: 1 }, 'a')], [null, 'own model']);
  check('  and goes by its file\'s name where it has one', R.caseName(null, { source: 'my-model' }), 'my-model');
  check('a model that was edited is said to be', name({ X: 1, Y: 2, Z: 3, TAB: tab('HOT') }, 'a', { edited: true }), 'a, model edited');

  // The page's own: every scenario is itself, by the settings the compiler gives.
  const wrong = FACSIMILE_PRESETS.filter((p) => {
    const m = FacsimileModel.compile(FACSIMILE_DEFAULT_MODEL, { settings: p.settings });
    const near_ = R.nearest(m.settings, FACSIMILE_PRESETS, '13g');
    return !(near_ && near_.changes.length === 0 && JSON.stringify(near_.preset.settings) === JSON.stringify(p.settings));
  }).map((p) => p.id);
  check(`each of the ${FACSIMILE_PRESETS.length} scenarios is known by its settings`, wrong, []);

  check('a name as part of a file\'s', ['13g', '13g with DOSERI 100', '13g with DOSERI 100, PRESSI 0.05', '13g with 6 settings changed, model edited', 'Fall å/7: 2 bar?', '', '...', '16a, rtol 1e-7', '.. 5 bar']
    .map(R.fileStem), ['13g', '13g_DOSERI-100', '13g_DOSERI-100-PRESSI-0.05', '13g_6-settings-changed_edited', 'Fall-a-7-2-bar', 'run', 'run', '16a-rtol-1e-7', '5-bar']);
  check('  and never a long one, or one that ends in a dash', [R.fileStem('x'.repeat(200)).length, R.fileStem(`${'x'.repeat(79)} yy`)], [80, 'x'.repeat(79)]);
}

/* ======================================================================
   What is read off a series
   ====================================================================== */
console.log('\n--- what is read off a series ---');
{
  const t = [0, 1, 2, 3, 4], y = [2, 5, 5, 1, 3];
  check('the start, the end and the extremes, and when they were first there', R.figuresOf(t, y), { start: 2, end: 3, max: 5, tmax: 1, min: 1, tmin: 3 });
  check('  a lowest that is there twice too', R.figuresOf([0, 1, 2, 3], [2, 1, 1, 3]).tmin, 1);
  check('points that are no numbers are passed over', R.figuresOf([0, 1, 2, 3], [NaN, 4, Infinity, 2]), { start: 4, end: 2, max: 4, tmax: 1, min: 2, tmin: 3 });
  check('  and a series of nothing else has none', [R.figuresOf([0, 1], [NaN, NaN]), R.figuresOf([], [])], [null, null]);

  check('a value at one of the points is that point\'s', t.map((x) => R.valueAt(t, y, x)), y);
  check('outside them there is none', [R.valueAt(t, y, -0.1), R.valueAt(t, y, 4.1), R.valueAt([], [], 0), R.valueAt(t, y, NaN)], [NaN, NaN, NaN, NaN]);
  near('a straight line is a straight line', R.valueAt([0, 1, 5, 9], [1, 3, 11, 19], 6.3), 13.6, 1e-12);
  check('between two points of a rise it is between them, and rising', (() => {
    const tt = [0, 1, 2, 3, 10, 11], yy = [0, 0, 0.01, 5, 5.01, 90];
    let last = -Infinity;
    for (let x = 0; x <= 11; x += 0.01) {
      const v = R.valueAt(tt, yy, Math.min(x, 11));
      let k = 0; while (k < 4 && tt[k + 1] <= x) k += 1;
      if (v < yy[k] - 1e-12 || v > yy[k + 1] + 1e-12 || v < last - 1e-12) return `out at ${x}: ${v}`;
      last = v;
    }
    return 'ok';
  })(), 'ok');
  check('  and it never passes a turning point, as steep on either side of it or not', [[0, 3, 4, 3, 0], [0, 3, 4, 3.5, 0]].map((yy) => {
    let top = -Infinity;
    for (let x = 0; x <= 4; x += 0.001) top = Math.max(top, R.valueAt([0, 1, 2, 3, 4], yy, x));
    return top <= 4;
  }), [true, true]);
  check('a smooth curve is followed closely', (() => {
    const tt = Array.from({ length: 40 }, (_, k) => k / 10), yy = tt.map((x) => Math.exp(-x));
    const off = (from, to) => { let w = 0; for (let x = from; x < to; x += 0.013) w = Math.max(w, Math.abs(R.valueAt(tt, yy, x) / Math.exp(-x) - 1)); return w; };
    // Where a straight line between the points is 1.3e-3 off; the first and the last step have a neighbour on one side only.
    return [off(0.15, 3.75) < 2e-5, off(0, 3.9) < 1e-3];
  })(), [true, true]);
  check('two points at one time, as where an event was printed twice', [R.valueAt([0, 1, 1, 2], [0, 1, 5, 6], 1.5), R.valueAt([0, 1, 1, 2], [0, 1, 5, 6], 0.5)], [5.5, 0.5]);
  check('beside a point that is no number the line between the two', R.valueAt([0, 1, 2, 3], [NaN, 2, 4, NaN], 1.25), 2.5);
  check('  the point before it is still its own', [R.valueAt([0, 1, 2], [1, 2, NaN], 1), R.valueAt([0, 1, 2], [1, 2, NaN], 1.5)], [2, NaN]);

  check('when it is down to a share of its highest, by the line between two points', R.fallsTo([0, 1, 2, 3], [0, 10, 6, 0], 0.5), 2 + 1 / 6);
  check('  counted from its highest and not from the start', R.fallsTo([0, 1, 2, 3], [1, 10, 6, 2], 0.25), 2.875);
  check('  at the very point where it is', R.fallsTo([0, 1, 2], [10, 5, 0], 0.5), 1);
  check('  never, where it stays above', R.fallsTo([0, 1, 2], [10, 9, 8], 0.5), NaN);
  check('  and there is no share of nothing', [R.fallsTo([0, 1], [0, 0], 0.5), R.fallsTo([0, 1], [-3, -4], 0.5), R.fallsTo([], [], 0.5)], [NaN, NaN, NaN]);

  const times = R.commonTimes([{ t: [0, 10, 1000] }, { t: [0, 5e4] }], 5);
  check('times for several runs: nought, then evenly in the logarithm to the longest one\'s end', [times.length, times[0], times[1], times[5]], [6, 0, Math.exp(Math.log(3.6)), 5e4]);
  near('  each as far from the last as the next', times[3] / times[2], times[4] / times[3], 1e-12);
  check('  a run shorter than the first of them has its own', R.commonTimes([{ t: [0, 10] }], 3).map((x) => Number(x.toPrecision(3))), [0, 1, 3.16, 10]);
  check('  and runs of no length have nought alone', R.commonTimes([{ t: [0] }]), [0]);
}

/* ======================================================================
   What a row of tolerances says
   ====================================================================== */
console.log('\n--- from which tolerance on a figure stays where it is ---');
{
  const says = (values, o) => { const s = R.settles(values, o); return s && [s.from, Number(s.off.toFixed(4)), s.gone]; };
  check('the same at every one', says([5, 5, 5]), [0, 0, false]);
  check('from the second on', says([4, 5.02, 5]), [1, 0.004, false]);
  check('one that agrees by chance before one that does not is not settled from there', says([5, 4, 5.01, 5]), [2, 0.002, false]);
  check('not even the last two agree: nothing is known', says([5, 5, 5.2, 5]), [-1, 0.0385, false]);
  check('13g\'s water in the browser, 1e-4 to 1e-9', says([37.82, 58.41, 75.67, 58.51, 65.94, 65.94]), [4, 0, false]);
  check('  and had it been stopped at 1e-7', says([37.82, 58.41, 75.67, 58.51]), [-1, 0.2268, false]);
  check('within what is asked', [says([4, 5], { within: 0.25 }), says([4, 5], { within: 0.1 })], [[0, 0.2, false], [-1, 0.2, false]]);
  check('as good as none in every run is gone, however many times one is the other', says([1e-20, 3e-25, 4e-22], { nought: 1e-12 }), [0, 0, true]);
  check('  none in some and something in others is not', says([1e-20, 3, 3], { nought: 1e-12 }), [1, 0, false]);
  check('  and nought throughout is, without being told what counts as none', says([0, 0]), [0, 0, true]);
  check('below nought it is the size that counts', says([-5, -5.02]), [0, 0.004, false]);
  check('one run says nothing, and nor do two of which one has no figure', [says([5]), says([5, NaN]), says([NaN, 5]), says([])], [null, null, null, null]);
  check('a run without the figure further back is where it stops', says([5, NaN, 5, 5]), [2, 0, false]);
}

/* ======================================================================
   The values of a sweep
   ====================================================================== */
console.log('\n--- the values of a sweep, as they are typed ---');
{
  const ok = (text, names) => { const r = R.parseValues(text, names); return r.error ? `error: ${r.error}` : r.values; };
  check('a list, by commas, semicolons, blanks or lines', [ok('57, 100, 238'), ok('57; 100;238'), ok('57 100  238'), ok('57\n100\n238')], Array(4).fill(['57', '100', '238']));
  check('as they are written, each once', ok('1e-3, 0.05, 1e-3, .5'), ['1e-3', '0.05', '.5']);
  check('a range evenly in the logarithm, to four figures, its ends as they are', ok('10 .. 1000 log 5'), ['10', '31.62', '100', '316.2', '1000']);
  check('a range in even steps', ok('0 .. 1 lin 5'), ['0', '0.25', '0.5', '0.75', '1']);
  check('  downwards too', ok('3 .. 1 lin 3'), ['3', '2', '1']);
  check('a range among a list, the blanks as one likes', ok('5, 10..20 lin 3, 7'), ['5', '10', '15', '20', '7']);
  check('nothing typed asks for something', /^error: Type the values/.test(ok('')));
  check('what is not a number is named', ok('5, x7'), 'error: "x7" is not a number');
  check('a range without its count or its kind is told how to be written', ok('10 .. 100'), 'error: "10 .. 100" is not a range: write it as 10 .. 1000 log 5, or lin for even steps');
  check('  with an end that is no number', ok('a .. 100 log 3'), 'error: "a .. 100 log 3" has an end that is not a number');
  check('  of one value', ok('1 .. 100 log 1'), 'error: "1 .. 100 log 1" needs a count of two or more');
  check('  from nought by the logarithm', ok('0 .. 100 log 3'), 'error: "0 .. 100 log 3" cannot be spaced by its logarithm: both ends must be above nought');
  check('sixty at the most, in a range or all told', [R.MOST, ok('1 .. 2 lin 60').length, ok('1 .. 2 lin 61'), ok(Array.from({ length: 61 }, (_, k) => k).join(' '))],
    [60, 60, 'error: "1 .. 2 lin 61" is 61 runs; 60 at a time is the most', 'error: That is 61 runs; 60 at a time is the most']);
  const tables = ['TEMP_PWR', 'TEMP_BWR'];
  check('a setting that names a table takes names, however they are written', ok('temp_bwr, TEMP_PWR temp_bwr', tables), ['TEMP_BWR', 'TEMP_PWR']);
  check('  and says which there are', [ok('5', tables), ok('', tables)], ['error: "5" is not one of TEMP_PWR, TEMP_BWR', 'error: Name one or more of TEMP_PWR, TEMP_BWR']);
}

/* ======================================================================
   Numbers and headings as they are met with
   ====================================================================== */
console.log('\n--- numbers and headings as they are met with ---');
{
  check('numbers', ['1.5', ' 2 ', '1.2D-05', '3d2', '1.2345-100', '-4.5+101', '-.5E+3', 7].map((s) => R.numberOf(s)), [1.5, 2, 1.2e-5, 300, 1.2345e-100, -4.5e101, -500, 7]);
  check('  with a comma for the point, where the file has them so', [R.numberOf('1,5', true), R.numberOf('1,5E-3', true), R.numberOf('1,5')], [1.5, 1.5e-3, NaN]);
  check('  and what is none', ['', '  ', null, undefined, 'x', '12-3', '1-2-300'].map((s) => R.numberOf(s)), Array(7).fill(NaN));
  check('headings: a derivative, a unit after the name, the study\'s own names for three', ['\'H2', 'H2O2 (mol)', 'TEMP [C]', 'RH', 'Time Y', 'time h', 'TIME', 'Tims', '\uFEFFTIMH'].map(R.nameOf),
    ['dH2', 'H2O2', 'TEMP', 'H2ORH', 'TIMY', 'TIMH', 'TIMS', 'TIMS', 'TIMH']);
  check('  a species of the page\'s own CSV keeps its mark', R.nameOf('[state] H2O'), '[state] H2O');
  check('  and an empty one is nothing', [null, '', '  '].map(R.nameOf), ['', '', '']);
}

/* ======================================================================
   Tables
   ====================================================================== */
console.log('\n--- tables ---');
{
  const table = (x) => x && { t: arr(x.t), left: x.left, ...Object.fromEntries([...x.columns].map(([n, y]) => [n, arr(y)])) };
  const text = (s) => table(R.readTable(s));

  check('separated by commas', text('TIMH,A,B\n0,1,2\n1,3,4\n'), { t: [0, 3600], left: 0, A: [1, 3], B: [2, 4] });
  check('by tabs', text('TIMS\tA\n0\t1\n5\t2\n'), { t: [0, 5], left: 0, A: [1, 2] });
  check('  a heading with a blank in it and a cell with nothing in it too', text('Time Y\tA\tB (mol)\n0\t\t1\n1\t2\t3\n'), { t: [0, YEAR], left: 0, A: [NaN, 2], B: [1, 3] });
  check('by semicolons, with decimal commas', text('TIMY;A\n0;1,5\n1;2,5\n'), { t: [0, YEAR], left: 0, A: [1.5, 2.5] });
  check('  or with points', text('TIMY;A\n0;1.5\n1;2.5\n').A, [1.5, 2.5]);
  check('by blanks, as FACSIMILE prints a stream, exponents without their letter and all',
    text('   TIME        H2          \'H2\n  0.000E+00  1.0000E-05  2.5000-101\n  1.000E+01  2.0000D-05  0.0000E+00\n'),
    { t: [0, 10], left: 0, H2: [1e-5, 2e-5], dH2: [2.5e-101, 0] });
  check('cells in quotes, a comma and a quote within them', text('"TIMH","A, or ""B""","C (mol)"\n0,1,"2"\n1,3,"4"\n'), { t: [0, 3600], left: 0, 'A, or "B"': [1, 3], C: [2, 4] });
  check('lines before the heading, blank lines and lines of words among the rows are passed over',
    text('Scenario 13g\nmade 2026-12-22\n\nTIMH,A\n0,1\n\nh,mol\n2,3\nend\n'), { t: [0, 7200], left: 0, A: [1, 3] });
  check('Windows\' line ends', text('TIMH,A\r\n0,1\r\n1,2\r\n').A, [1, 2]);
  check('the time by the first of the clocks: seconds before hours before years', [text('TIMY,TIMH,A\n0,0,1\n1,5,2\n').t, text('TIMY,TIMH,TIMS,A\n0,0,0,1\n1,5,7,2\n').t], [[0, 18000], [0, 7]]);
  check('  and the others are no columns', Object.keys(text('TIMY,TIMH,A\n0,0,1\n1,5,2\n')), ['t', 'left', 'A']);
  check('a name met twice is its first column, and a column of no numbers is none', text('TIMH,A,A,N\n0,1,9,x\n1,2,9,y\n'), { t: [0, 3600], left: 0, A: [1, 2] });
  check('a gap in a column is no number there', text('TIMH,A\n0,1\n1,\n2,3\n').A, [1, NaN, 3]);
  check('a time that is there twice is kept: an event is printed before and after', text('TIMH,A\n0,1\n1,2\n1,8\n2,9\n').A, [1, 2, 8, 9]);
  check('a second run after the first in one file: read to where the time goes back, and how much was left',
    text('TIMH,A\n0,1\n5,2\n9,3\nTIMH,A\n0,4\n5,5\n9,6\n12,7\n'), { t: [0, 18000, 32400], left: 4, A: [1, 2, 3] });
  check('no time, one row, or nothing but a time: no table', ['A,B\n1,2\n3,4\n', 'TIMH,A\n0,1\n', 'TIMH\n0\n1\n', '', 'time flies\nlike an arrow\n'].map(text), Array(5).fill(null));
  check('  nor where no other column has a number', text('TIMH,A\n0,x\n1,y\n'), null);

  check('a model is no table, though it speaks of time', [R.looksLikeTable(FACSIMILE_DEFAULT_MODEL), R.looksLikeTable('<SPECIES>\nA\n<OUTPUTS>\nTIMH = t/3600\n')], [false, false]);
  check('  and though it has a table of its own by the time', R.looksLikeTable('<SPECIES>\nA\n<TABLES>\nTIMH TEMP\n0 70\n1 60\n'), false);
  check('  and results are', R.looksLikeTable('TIMH,A\n0,1\n1,2\n'));
  check('  told by the start of a long file', R.looksLikeTable(`TIMH,A\n${Array.from({ length: 9000 }, (_, k) => `${k},${k}`).join('\n')}`));

  // The rows of a sheet: numbers as they are, empty columns between groups, a row that is not there.
  const rows = [['Scenario 1'], undefined, ['TIMH', null, 'O2', '', 'RH'], [0, null, 1, '', 50], [2, null, 3, '', 60]];
  check('a heading is put to the column it stands over', table(R.fromRows(rows)), { t: [0, 7200], left: 0, O2: [1, 3], H2ORH: [50, 60] });
}

/* ======================================================================
   Workbooks
   ====================================================================== */
console.log('\n--- workbooks ---');
{
  const book = (sheets) => {
    const wb = XLSX.utils.book_new();
    for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
    return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  };
  const read = (sheets, name = 'case.xlsx') => R.fromBook(XLSX, book(sheets), name).map((x) => [x.name, arr(x.table.t), [...x.table.columns.keys()]]);
  const DATA = [['TIMH', 'O2'], [0, 1], [1, 2]], STATES = [['TIMS', 'H2O'], [0, 5], [3600, 6]];
  check('DATA and STATES are one run in two tables, the species marked as such, whatever else there is',
    read({ SETTINGS: [['name', 'value'], ['X', 1]], DATA, STATES, 'other run': DATA }), [['case.xlsx', [0, 3600], ['O2']], ['case.xlsx', [0, 3600], ['[state] H2O']]]);
  check('without a DATA every sheet with a time is a table, named by the file and the sheet',
    read({ first: DATA, notes: [['a', 'b'], ['c', 'd']], second: STATES }), [['case, first', [0, 3600], ['O2']], ['case, second', [0, 3600], ['H2O']]]);
  check('  one alone by the file', read({ notes: [['x']], only: DATA }), [['case.xlsx', [0, 3600], ['O2']]]);
  check('a workbook without a time has none', read({ a: [['x', 'y'], [1, 2], [3, 4]] }), []);
}

/* ======================================================================
   Runs of tables
   ====================================================================== */
console.log('\n--- the runs that tables are ---');
{
  const table = (t, o) => ({ t: Float64Array.from(t), columns: new Map(Object.entries(o).map(([n, y]) => [n, Float64Array.from(y)])) });
  const runs = (list) => R.runsFrom(list).map((r) => [r.name, arr(r.t), Object.fromEntries([...r.columns].map(([n, y]) => [n, arr(y)]))]);
  check('four print streams of one run are one run, by what their names share', runs([
    { name: 'out1COR13g.prn', table: table([0, 1], { A: [1, 2] }) }, { name: 'out2COR13g.prn', table: table([0, 1], { B: [3, 4] }) },
    { name: 'out3COR13g.prn', table: table([0, 1], { C: [5, 6] }) }, { name: 'out4COR13g.prn', table: table([0, 1], { A: [9, 9], D: [7, 8] }) },
  ]), [['COR13g', [0, 1], { A: [1, 2], B: [3, 4], C: [5, 6], D: [7, 8] }]]);
  const given = [{ name: 'a1.prn', table: table([0, 1], { A: [1, 2] }) }, { name: 'a2.prn', table: table([0, 1], { B: [3, 4] }) }];
  R.runsFrom(given);
  check('  the tables themselves left as they were', given.map((x) => [...x.table.columns.keys()]), [['A'], ['B']]);
  check('  or their start', runs([{ name: '16a-gas.csv', table: table([0, 1], { A: [1, 2] }) }, { name: '16a-ions.csv', table: table([0, 1], { B: [3, 4] }) }])[0][0], '16a');
  check('  or the first, where they share nothing to speak of', runs([{ name: 'gas.csv', table: table([0, 1], { A: [1, 2] }) }, { name: 'ions.csv', table: table([0, 1], { B: [3, 4] }) }])[0][0], 'gas');
  check('other times are another run', runs([{ name: 'a.csv', table: table([0, 1], { A: [1, 2] }) }, { name: 'b.csv', table: table([0, 2], { A: [3, 4] }) }]),
    [['a', [0, 1], { A: [1, 2] }], ['b', [0, 2], { A: [3, 4] }]]);
  check('one file goes by its name', runs([{ name: 'my.run.13g.csv', table: table([0, 1], { A: [1, 2] }) }])[0][0], 'my.run.13g');
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log(`FAILED: ${failures.join('; ')}`);
  process.exitCode = 1;
}
