#!/usr/bin/env node
/* ==========================================================================
   THE RULES OF FARF31.HTML THAT HAVE NO PAGE IN THEM

   What the page does with what is typed, pasted and opened, and with what the
   model gives. test-model.js proves the model and FARF31's own files; this
   proves the rest of the scripts that run without a page:

     text     farf31-text.js     numbers as people write them, units, tables
                                 of numbers, lists of times
     case     farf31-case.js     a case from anything; its nuclides and
                                 chains; what looks like a slip; undo; links
     cells    farf31-case.js     cells of a spreadsheet put into the table of
                                 the nuclides
     tables   farf31-io.js       releases in a table, and what a file is
     files    farf31-io.js       FARF31's own files: what they are read with,
                                 what is refused, all digits kept
     shapes   farf31-model.js    a release made of shapes, the output's times
     results  farf31-results.js  what is read off a run: sums, amounts, the
                                 next tube, comparisons, tables, sheets
     lean     farf31-model.js    runLean, a run of a study, against run
     vary     farf31-vary.js     inputs, distributions, draws, studies, the
                                 table of tubes, percentiles, rank correlation
     decay    farf31-data.js     a nuclide's chain in the site's decay data

   Values to hold it to are closed forms, numbers that can be checked by hand,
   and the normal distribution's tabulated ones.

       node farf31/tests/test-rules.js [--verbose] [text case …]

   Exit status is 0 when every check passes.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const js = path.join(__dirname, '..', 'js');
const M = require(path.join(js, 'farf31-model.js'));
const T = require(path.join(js, 'farf31-text.js'));
const IO = require(path.join(js, 'farf31-io.js'));
const DATA = require(path.join(js, 'farf31-data.js'));
const C = require(path.join(js, 'farf31-case.js'));
const Q = require(path.join(js, 'farf31-results.js'));
const V = require(path.join(js, 'farf31-vary.js'));

const args = process.argv.slice(2), verbose = args.includes('--verbose'), only = args.filter((a) => !a.startsWith('--'));
let checks = 0;
const failures = [];

function check(label, ok, detail) {
  checks++;
  const good = ok === true;
  if (!good || verbose) console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${detail !== undefined && detail !== '' ? `: ${detail}` : ''}`);
  if (!good) failures.push(label);
}
/** The same, number for number (NaN is NaN; a number within 1e-14 of it). */
function alike(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Object.is(a, b) || a === b || (Number.isFinite(b) && Math.abs(a - b) <= 1e-14 * Math.abs(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => alike(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') { const A = Object.keys(a), B = Object.keys(b); return A.length === B.length && A.every((k) => alike(a[k], b[k])); }
  return a === b;
}
const show = (v) => (typeof v === 'number' ? String(v) : JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x)));
function same(label, got, want) { check(label, alike(got, want), alike(got, want) ? '' : `${show(got)}, expected ${show(want)}`); }
function below(label, err, tol) { check(label, Math.abs(err) <= tol, `${err.toExponential(2)} (allowed ${tol.toExponential(0)})`); }
/** What a call refuses with, or '(nothing)'. */
function refusal(f) { try { f(); return '(nothing)'; } catch (e) { return e.message; } }

/** A line through points at time t: straight between them, NaN outside. */
function lineAt(ts, vs, t) {
  const k = ts.findIndex((x) => x >= t);
  return t < ts[0] || k < 0 ? NaN : ts[k] === t ? vs[k] : vs[k - 1] + (vs[k] - vs[k - 1]) * (t - ts[k - 1]) / (ts[k] - ts[k - 1]);
}

const PARTS = {};

/* ======================================================================
   Numbers, units, tables of numbers, lists of times
   ====================================================================== */
PARTS.text = () => {
  for (const [s, v] of [
    ['0,5', 0.5], ['0.5', 0.5], ['.5', 0.5], ['5.', 5], ['1e5', 1e5], ['1.0D-6', 1e-6], ['−2', -2], ['1,2E-3', 1.2e-3],
    ['1 000', 1000], ['12 345,6', 12345.6], ['1\u00a0000', 1000], ['1\u202f000', 1000], ['1 000 000', 1e6], ['1,234,567', 1234567], ['1,234.5', 1234.5], ['1.234,5', 1234.5],
    ['3·10⁻⁶', 3e-6], ['3×10^-6', 3e-6], ['3*10^-6', 3e-6], ['3,1·10⁻⁶', 3.1e-6],
    ['', NaN], ['abc', NaN], ['1 2', NaN], ['1,2,3', NaN], ['0,5 1,2', NaN], ['1.2.3', NaN], ['1,23.5', NaN], ['1.23,5', NaN], ['12a', NaN], ['--1', NaN], ['inf', NaN],
  ]) same(`a number: “${s}”`, T.number(s), v);
  same('inf and ∞ where they are allowed', [T.number('inf', true), T.number('∞', true)], [Infinity, Infinity]);
  for (const [v, s] of [[1e5, '1e5'], [1.5e-6, '1.5e-6'], [0.004, '0.004'], [100, '100'], [0, '0'], [Infinity, 'inf'], [1 / 3, '0.333333333333'], [4.468e9, '4.468e9'], [NaN, '']]) same(`${v} in a field`, T.numberText(v), s);
  for (const [v, s] of [[1e5, '1e5'], [-1.5e-6, '−1.5e−6'], [12345.6, '12350'], [99999.9, '100000'], [0.00123456, '0.001235'], [0, '0'], [null, '–'], [NaN, '–'], [Infinity, '∞'], [-Infinity, '−∞']]) same(`${v} in a sentence`, T.fmt(v), s);

  const q = (s, kind, inf) => { const r = T.quantity(s, kind, inf); return r.error ? 'refused' : r.value; };
  for (const [s, kind, v] of [
    ['1e-13 m²/s', 'De', 1e-13 * T.YEAR], ['1e-13m2/s', 'De', 1e-13 * T.YEAR], ['1e-9 cm2/s', 'De', 1e-13 * T.YEAR], ['3·10⁻⁶ m²/a', 'De', 3e-6], ['3,2e-6', 'De', 3.2e-6],
    ['30 d', 'time', 30 * 86400 / T.YEAR], ['24.11 ka', 'time', 24110], ['2.144 Ma', 'time', 2.144e6], ['5 e', 'time', 'refused'],
    ['0.5 %', 'fraction', 0.005], ['2.7 g/cm³', 'rho', 2700], ['50 mL/g', 'Kd', 0.05], ['50 L/kg', 'Kd', 0.05], ['10 kg', 'Kd', 'refused'], ['10 cm', 'length', 0.1],
    ['1e5 y/m', 'F', 1e5], ['3.15e12 s/m', 'F', 3.15e12 / T.YEAR], ['5 1/m', 'aw', 5], ['5 m⁻¹', 'aw', 5], ['1 000', 'aw', 1000], ['10 m', 'number', 'refused'], ['', 'aw', 'refused'], ['5 [m]', 'length', 5], ['5 (cm)', 'length', 0.05],
  ]) same(`“${s}” as ${kind}`, q(s, kind), v);
  same('a number that is too large to hold is none', [T.number('1e999'), T.number('-1e999', true), q('1e999', 'F'), q('1e308 ka', 'time'), q('1e308 a', 'time'), T.times('1 1e999').error, T.times('1..1e999').error], [NaN, NaN, 'refused', 'refused', 1e308, '“1e999” is not a time', '“1..1e999”: a range goes from a time to a later one']);
  same('a stable nuclide\'s half-life', [q('inf', 'time', true), q('stable', 'time', true), q('stable', 'time')], [Infinity, Infinity, 'refused']);
  same('a unit that is another kind\'s is named, and the page\'s own', [T.quantity('10 kg', 'Kd').error, T.quantity('10 m', 'number').error], ['“kg” is not a unit the page knows here; without one the number is in m³/kg', 'A number: “m” has no meaning here']);
  // one quantity in every unit the page knows: all of them the same
  const Y = 365.2422 * 86400, years = ['a', 'y', 'yr', 'year', 'år'], tidy = (u) => u.toLowerCase().replace(/[⁻⁰¹²³]/g, (c) => ({ '⁻': '-', '⁰': '0', '¹': '1', '²': '2', '³': '3' }[c])).replace(/μ/g, 'µ').replace(/[\s·]/g, '');
  for (const [kind, own, ways] of [
    ['time', 2000, [...years, 'yrs', 'years'].map((u) => [2000, u]).concat(['ka', 'ky', 'kyr'].map((u) => [2, u]), ['Ma', 'My', 'Myr'].map((u) => [2e-3, u]), ['Ga', 'Gy', 'Gyr'].map((u) => [2e-6, u]), [[2000 * Y, 's'], [2000 * Y, 'sec'], [2000 * Y / 60, 'min'], [2000 * Y / 3600, 'h'], [2000 * Y / 3600, 'hours']], ['d', 'day', 'days'].map((u) => [2000 * 365.2422, u]))],
    ['fraction', 0.005, [[0.005, ''], [0.005, '-'], [0.5, '%'], [5, '‰']]],
    ['aw', 500, [[500, '1/m'], [500, 'm⁻¹'], [500, '/m'], [500, 'm²/m³'], [5, '1/cm'], [5, 'cm⁻¹'], [0.5, '1/mm']]],
    ['F', 5e4, years.map((u) => [5e4, `${u}/m`]).concat([[50, 'ka/m'], [0.05, 'Ma/m'], [5e4 * Y, 's/m'], [5e4 * Y / 3600, 'h/m'], [5e4 * 365.2422, 'd/m']])],
    ['De', 3e-6, years.flatMap((u) => [[3e-6, `m²/${u}`], [3e-6, `m²·${u}⁻¹`], [3e-2, `cm²/${u}`], [3e-2, `cm² ${u}⁻¹`], [3, `mm²/${u}`], [3, `mm² ${u}⁻¹`]]).concat([[3e-6 / Y, 'm²/s'], [3e-6 / Y, 'm² s⁻¹'], [3e-2 / Y, 'cm²/s'], [3e-2 / Y, 'cm² s⁻¹'], [3 / Y, 'mm²/s']])],
    ['length', 0.5, [[0.5, 'm'], [5, 'dm'], [50, 'cm'], [500, 'mm'], [5e-4, 'km']]],
    ['rho', 2700, [[2700, 'kg/m³'], [2700, 'kg m⁻³'], [2.7, 'g/cm³'], [2.7, 'g/mL'], [2.7, 'kg/L'], [2.7, 'kg/dm³'], [2.7, 't/m³'], [2.7e6, 'g/m³']]],
    ['Kd', 0.05, [[0.05, 'm³/kg'], [0.05, 'm³ kg⁻¹'], [50, 'L/kg'], [50, 'dm³/kg'], [50, 'mL/g'], [50, 'cm³/g'], [50, 'mL g⁻¹'], [5e-5, 'm³/g'], [0.05, 'L/g']]],
    ['Ka', 1e-3, [[1e-3, 'm'], [1e-3, 'm³/m²'], [0.1, 'cm'], [1, 'mm'], [1000, 'mL/m²'], [1, 'L/m²']]],
    ['factor', 1e-9, [[1e-9, 'Sv/Bq'], [1e-6, 'mSv/Bq'], [1e-3, 'µSv/Bq'], [1e-3, 'μSv/Bq'], [1e-3, 'uSv/Bq'], [1, 'nSv/Bq']]],
  ]) {
    const off = ways.filter(([x, u]) => { const r = T.quantity(`${x} ${u}`, kind); return r.error || Math.abs(r.value / own - 1) > 1e-12; }), said = new Set(ways.map(([, u]) => tidy(u)));
    same(`${own} ${T.OWN[kind]} in ${ways.length} ways, every unit of the kind among them`, [off, T.UNITS[kind].map(([u]) => u).filter((u) => !said.has(u))], [[], []]);
  }

  for (const [s, name, unit] of [['U238 (Bq/a)', 'U238', 'Bq/a'], ['time [ka]', 'time', 'ka'], ['U238 Bq/a', 'U238', 'Bq/a'], ['U238', 'U238', '']]) same(`the heading “${s}”`, T.heading(s), { name, unit });
  for (const [s, amount, factor] of [['mol/a', 'mol', 1], ['GBq/yr', 'Bq', 1e9], ['mBq/a', 'Bq', 1e-3], ['MBq/a', 'Bq', 1e6], ['Bq a⁻¹', 'Bq', 1], ['g/a', 'g', 1], ['mol/s', 'mol', T.YEAR]]) same(`a rate in ${s}`, T.rateUnit(s), { amount, factor });
  const per = [['a', 1], ['yr', 1], ['år', 1], ['ka', 1e3], ['d', 1 / 365.2422], ['s', 1 / Y]], odd1 = [];
  for (const [pre, x] of [['', 1], ['k', 1e3], ['m', 1e-3], ['µ', 1e-6], ['μ', 1e-6], ['u', 1e-6], ['n', 1e-9], ['M', 1e6], ['G', 1e9], ['T', 1e12], ['P', 1e15]]) for (const [u, y] of per) for (const amount of ['Bq', 'mol', 'g']) { const r = T.rateUnit(`${pre}${amount}/${u}`); if (!r || r.amount !== amount || Math.abs(r.factor * y / x - 1) > 1e-12) odd1.push(`${pre}${amount}/${u}`); }
  same('a rate with every prefix, over every time', odd1, []);
  same('Sv/a is no release, nor is Bq alone or a prefix that is none', ['Sv/a', 'Bq', 'Bq/m', 'zBq/a'].map(T.rateUnit), [null, null, null, null]);

  const rows = (s, want) => { try { return T.columns(s, want).rows.map((r) => r.x); } catch (e) { return e.message; } };
  for (const [what, s, want] of [
    ['decimal commas between spaces', '0,5 1,2E-3\n100,5 1,3E-3', [[0.5, 1.2e-3], [100.5, 1.3e-3]]], ['between tabs', '0,5\t1,2E-3\n100\t0', [[0.5, 1.2e-3], [100, 0]]], ['between semicolons', '0,5;1,2E-3\n100;0', [[0.5, 1.2e-3], [100, 0]]],
    ['spaces between thousands, tabs between columns', '1 000\t2,5\n2 000\t3', [[1000, 2.5], [2000, 3]]], ['in quotation marks, with spaces between', '"0,5" "1,2"\n"3" "4"', [[0.5, 1.2], [3, 4]]], ['a comma at the end of every line', '0 1,\n2 3,', [[0, 1], [2, 3]]],
    ['a mark of the encoding before all', '\uFEFF0 1\n1 2', [[0, 1], [1, 2]]], ['lines that end as in Windows and as on old Macs', '0 1\r\n1 2\r2 3', [[0, 1], [1, 2], [2, 3]]], ['a comment in quotation marks', '"# made up, 5"\n0,1\n1,2', [[0, 1], [1, 2]]],
    ['in quotation marks', '"0,5","1,2"\n"3","4,5"', [[0.5, 1.2], [3, 4.5]]], ['commas between', '0,1e-3\n1e5,1e-3', [[0, 1e-3], [1e5, 1e-3]]], ['a comma and a space between', '0, 1e-3\n1e5, 1e-3', [[0, 1e-3], [1e5, 1e-3]]],
    ['both in one table', '0.5, 1.2\n1.5,2.5', [[0.5, 1.2], [1.5, 2.5]]], ['spaces between thousands', '1 000;2,5\n2 000;3', [[1000, 2.5], [2000, 3]]], ['a semicolon at the ends', '0;1;\n2;3;', [[0, 1], [2, 3]]], ['padding, a comment, an empty line', '# x\n  0   1e-3  \n\n 5   2 # y', [[0, 1e-3], [5, 2]]],
    ['decimal commas between commas are refused', '0,5,1,2E-3', 'line 1: 4 numbers where 2 are expected; with decimal commas, put a tab, a space or a semicolon between the columns'],
    ['a row too short', '0 1\n5', 'line 2: 1 number where 2 are expected'], ['a word', '0 1\n5 x', 'line 2: “x” is not a number'], ['nothing', ' \n', 'there is nothing in it'], ['no numbers', 'hej', 'line 1: there are no numbers'], ['two headings', 'a\nb\n1 2', 'line 2: “b” is not a line of numbers'],
  ]) same(`pairs: ${what}`, rows(s, 2), want);
  for (const [s, head] of [['time (a),U238 (mol/a),U238 (Bq/a)\n0,1e-3,2e-3', ['time (a)', 'U238 (mol/a)', 'U238 (Bq/a)']], ['time (a) U238 (mol/a)\n0 1e-3', ['time (a)', 'U238 (mol/a)']], ['# c\ntid;Am241;Np237\n0,5;1;2', ['tid', 'Am241', 'Np237']], ['time, Am241, Np237\n0, 1, 2', ['time', 'Am241', 'Np237']], ['time, Am241\n0 1e-3', ['time', 'Am241']], ['time (a), Am241 (mol/a)\n0 1e-3', ['time (a)', 'Am241 (mol/a)']], ['time;Am241\n0 1e-3', ['time', 'Am241']]]) same(`the heading of ${show(s)}`, T.columns(s).head, head);

  const grid = (s) => { const g = T.grid(s); return [g.head, g.rows.map((r) => r.cells)]; };
  for (const [s, head, cells] of [
    ['name,tw (a),F (a/m)\nhole 1,35,41000\nhole 2,40,42000', ['name', 'tw (a)', 'F (a/m)'], [['hole 1', '35', '41000'], ['hole 2', '40', '42000']]],
    ['hole 1,35,4.1e4\nhole 2,36,4.2e4', null, [['hole 1', '35', '4.1e4'], ['hole 2', '36', '4.2e4']]], ['H1 35 4,6\nH2 36 4,7', null, [['H1', '35', '4,6'], ['H2', '36', '4,7']]],
    ['name tw F\nH1 35 4,6', ['name', 'tw', 'F'], [['H1', '35', '4,6']]], ['1,5 2,5\n1,6 2,6', null, [['1,5', '2,5'], ['1,6', '2,6']]], ['10,1e4\n20,2e4', null, [['10', '1e4'], ['20', '2e4']]],
    ['"tw (a)","F (a/m)"\n10,1e4', ['tw (a)', 'F (a/m)'], [['10', '1e4']]], ['tw;F\n1,5;2,5', ['tw', 'F'], [['1,5', '2,5']]], ['tw (a)\tF (a/m)\n1,5\t2,5', ['tw (a)', 'F (a/m)'], [['1,5', '2,5']]], ['tw (a), F (a/m)\n10, 1e4', ['tw (a)', 'F (a/m)'], [['10', '1e4']]],
    ['tw (a) F (a/m)\n10 1e4', ['tw (a)', 'F (a/m)'], [['10', '1e4']]], ['\uFEFFtw\tF\n1\t2', ['tw', 'F'], [['1', '2']]],
    ['name, tw (a), F (a/m)\nhole 1, 35, 4.1e4\nhole 2, 36, 4.2e4', ['name', 'tw (a)', 'F (a/m)'], [['hole 1', '35', '4.1e4'], ['hole 2', '36', '4.2e4']]], ['tw (a),F (a/m)\n10, 1e4', ['tw (a)', 'F (a/m)'], [['10', '1e4']]], ['name, tw, F\nA 35 4.1e4', ['name', 'tw', 'F'], [['A', '35', '4.1e4']]],
  ]) same(`a table with words: ${show(s)}`, grid(s), [head, cells]);
  same('a row of it too short', refusal(() => T.grid('tw F\n1 2\n\n3')), 'line 4: 1 cell where the others have 2');
  same('its heading too short', refusal(() => T.grid('# tubes\ntw\n1 2\n3 4')), 'line 2: the heading has 1 name for 2 columns');

  same('a long text is cut to what is wanted, dots included', [T.clip('x'.repeat(50)).length, T.clip('x'.repeat(50)).slice(-2), T.clip(' abc ', 3), T.clip('abcd', 3)], [40, 'x…', 'abc', 'ab…']);

  const times = (s) => { const r = T.times(s); return r.error || r.times; };
  for (const [s, want] of [
    ['100 1000 1e4', [100, 1000, 1e4]], ['1e4 100 1000 100', [100, 1000, 1e4]], ['100, 1000', [100, 1000]], ['0,5; 1,5', [0.5, 1.5]], ['1,5, 2,5', [1.5, 2.5]], ['1..1,01', [1, 1.01]], ['0 .. 2 : 1'.replace(' : ', ':'), [0, 1, 2]], ['1e2..1e4/1', [100, 1000, 10000]], ['0..100:25', [0, 25, 50, 75, 100]], ['0 … 0,3 : 0,1'.replace(' : ', ':'), [0, 0.1, 0.2, 0.3]],
    ['abc', '“abc” is not a time'], ['5..1', '“5..1”: a range goes from a time to a later one'], ['0..10', '“0..10”: a range by the decade starts above 0; for even steps write 0..100:10'], ['', 'no times'], ['0..1e9:1', '“0..1e9:1” is more than 2000 times'], ['0..10:0', '“0..10:0”: the step after the colon must be above 0'],
    ['1..10/0', '“1..10/0”: the number after the stroke is times per decade'], ['1..1e9/1000', '“1..1e9/1000” is more than 2000 times'], ['0..1500:1 2000..3500:1', 'more than 2000 times'],
  ]) same(`times: “${s}”`, times(s), want);
  same('a range without a number is 20 to the decade', times('10..100').length, 21);
  same('a time that is in a range as well is there once', times('0..1:0,1 0,3').length, 11);
};

/* ======================================================================
   The case
   ====================================================================== */
const names = (k) => k.nuclides.map((n) => n.name).join();
const chained = (k) => C.chains(k).map((c) => c.map((i) => k.nuclides[i].name).join('>')).join(' ');

PARTS.case = async () => {
  // from anything
  same('no case in it', [null, undefined, 5, 'x', ''].map((o) => C.sanitize(o)), [null, null, null, null, null]);
  const usual = { casename: 'farf', print: 'DEBUG', diffusivity: 'SINGLE', params: { tw: 100, Pe: 10, aw: 1000, F: 1e5, awMode: 'aw', eps: 0.005, de: 3e-6, x0: 1, rho: 2700 }, nuclides: [], series: {}, settings: { method: 'parabola', check: true, allResponses: true, tStart: null, tEnd: null, perDecade: null, relint: null, npMax: null, npMin: null, bqMin: null } };
  same('an empty case has the usual values', [C.sanitize({}), C.sanitize({ diffusivity: 'x', print: 5, casename: '  ' })], [usual, usual]);
  const full = {
    casename: 'tube_7', print: 'ON', diffusivity: 'ELEMENT_SPECIFIC', params: { tw: 1, Pe: Infinity, aw: 3, F: 3, awMode: 'F', eps: 0.1, de: 4e-6, x0: Infinity, rho: 5 },
    nuclides: [{ name: 'U238', thalf: 6, kd: 7, ka: 8, de: 9, factor: 10, daughter: true, source: true }, { name: 'Pb206', thalf: Infinity, kd: 0, ka: 0, de: 1, factor: null, daughter: false, source: false }], series: { U238: [[0, 1], [1, 2]] },
    settings: { method: 'dehoog', check: false, allResponses: false, tStart: 1, tEnd: 2, perDecade: 3, relint: 4, npMax: 5, npMin: 6, bqMin: 7 },
  };
  same('one with everything set stays as it is, also through a file', [C.sanitize(full), C.sanitize(JSON.parse(JSON.stringify(C.forJson(full)))), C.copy(full)], [full, full, full]);
  same('aw and F are two ways to say the same: the one that is given decides the other', [['aw', 5, 2, 999], ['F', 5, 2, 999], ['F', 5, 2, undefined], ['F', -1, 2, 999]].map(([awMode, tw, aw, F]) => { const p = C.sanitize({ params: { awMode, tw, aw, F } }).params; return [p.aw, p.F]; }), [[2, 10], [999 / 5, 999], [2, 10], [2, 999]]);
  same('a nuclide without a diffusivity has the case\'s', C.sanitize({ params: { de: 7e-6 }, nuclides: [{ name: 'I129' }] }).nuclides[0], { name: 'I129', thalf: 1e4, kd: 0, ka: 0, de: 7e-6, factor: null, daughter: false, source: false });
  const odd = C.sanitize({ casename: ' my case ', params: { tw: 'x', Pe: null, x0: 'inf', aw: true, eps: '0.01' }, nuclides: [1, null, { name: '' }, { name: 'U238', kd: 'a', ka: -1, daughter: 1 }, { name: 'u238' }, { name: 'I129', factor: -3, thalf: 'inf', daughter: true, source: 1 }], series: { I129: [[0, 1], ['a', 2], [3], [10, 5]], U238: 'x', other: [[0, 1]] }, settings: { method: 'magic', tEnd: -5, tStart: '', perDecade: '30', check: 'no' } });
  same('words for numbers give the usual values', [odd.casename, odd.params.tw, odd.params.Pe, odd.params.x0, odd.params.aw, odd.params.eps, odd.params.F], ['my_case', 100, 10, Infinity, 1000, 0.01, 1e5]);
  same('a nuclide without a name, or there twice, is left out', names(odd), 'U238,I129');
  same('what is below zero that cannot be', [odd.nuclides[0].ka, odd.nuclides[1].factor, odd.settings.tEnd], [0, null, null]);
  same('a stable one, and the last decays into nothing', [odd.nuclides[1].thalf, odd.nuclides[0].daughter, odd.nuclides[1].daughter], [Infinity, true, false]);
  same('of its series what can be read, for the nuclides there are', odd.series, { I129: [[0, 1], [10, 5]] });
  same('settings it does not know', [odd.settings.method, odd.settings.tStart, odd.settings.perDecade, odd.settings.check], ['parabola', null, 30, true]);
  for (const ex of DATA.EXAMPLES) { const k = C.example(ex.id); check(`the example ${ex.id} stays as it is through a file`, C.same(k, C.sanitize(JSON.parse(JSON.stringify(C.forJson(k)))))); }
  same('a nuclide called as something every object has gets no release from it', Object.keys(C.sanitize({ nuclides: [{ name: 'constructor', source: true }], series: {} }).series), []);

  // names
  let k = C.example('np');
  same('names that cannot be', ['', ' ', '129I', 'U 238', 'U,238', 'U#1'].map((v) => !!C.nameError(k, 0, v)), [true, true, true, true, true, true]);
  same('a name that is taken', [C.nameError(k, 0, 'np237'), C.nameError(k, 1, 'np237')], ['Np237 is already in row 2', '']);
  const was = C.copy(k);
  same('refused, it changes nothing', [C.renameNuclide(k, 0, 'NP237'), C.same(k, was)], ['Np237 is already in row 2', true]);
  k = C.example('np');
  C.renameNuclide(k, 0, 'Cs135');
  same('renamed: its release goes with it, and the half-life is the new one\'s', [!!k.series.Cs135, 'Am241' in k.series, k.nuclides[0].thalf], [true, false, DATA.halfLife('Cs135')]);
  k = C.example('np');
  k.nuclides[0].thalf = 400;
  C.renameNuclide(k, 0, 'Pu239');
  same('a half-life of one\'s own stays', [k.nuclides[0].thalf, DATA.halfLife('Pu239') > 1000], [400, true]);
  k = C.example('radium'); k.nuclides[1].ka = 0.02;
  C.renameNuclide(k, 0, 'Pb214');
  same('Kd, Ka and De are the element\'s', [k.nuclides[0].kd, k.nuclides[0].ka, k.nuclides[0].de], [0.1, 0.02, 6e-6]);
  k.nuclides.push({ ...k.nuclides[1], name: 'N3', thalf: 1e4 });
  C.renameNuclide(k, 2, 'I129');
  same('a new row has its half-life with its name', k.nuclides[2].thalf, DATA.halfLife('I129'));

  // rows
  const abc = () => C.sanitize({ nuclides: ['Am241>', 'Np237>', 'U233', 'I129', 'Ra226>', 'Pb210'].map((s) => ({ name: s.replace('>', ''), daughter: s.endsWith('>'), source: !s.startsWith('U') })), series: { I129: [[0, 1], [10, 1]] } });
  same('three chains', chained(abc()), 'Am241>Np237>U233 I129 Ra226>Pb210');
  for (const [i, want] of [[0, 'Np237>U233 I129 Ra226>Pb210'], [1, 'Am241>U233 I129 Ra226>Pb210'], [2, 'Am241>Np237 I129 Ra226>Pb210'], [3, 'Am241>Np237>U233 Ra226>Pb210'], [5, 'Am241>Np237>U233 I129 Ra226']]) { const c = abc(), n = c.nuclides[i].name; C.removeNuclide(c, i); same(`without ${n}`, chained(c), want); }
  k = abc(); C.removeNuclide(k, 3);
  same('its release is taken out with it', 'I129' in k.series, false);
  k = abc();
  same('moved: the chains keep their places', [C.moveNuclide(k, 2, 1), chained(k), C.moveNuclide(k, 0, -1), C.moveNuclide(k, 5, 1)], [true, 'Am241>Np237>I129 U233 Ra226>Pb210', false, false]);
  k = abc(); C.moveNuclide(k, 1, 1);
  same('also when one that decays into the next changes places with one that does not', chained(k), 'Am241>U233>Np237 I129 Ra226>Pb210');
  k = C.example('u');
  const u = k.nuclides.map((n, i) => i).filter((i) => k.nuclides[i].name.startsWith('U2'));
  C.setShared(k, u[0], 'kd', 0.123);
  same('a Kd is the element\'s', [u.length > 1, u.every((i) => k.nuclides[i].kd === 0.123), k.nuclides.filter((n) => n.kd === 0.123).length], [true, true, u.length]);
  k = abc();
  C.setNuclides(k, [{ name: 'Th230', daughter: true, source: true }, { name: 'Ra226', daughter: true }, { name: 'Rn222' }], true);
  same('a chain added after the others is cut where the case has its nuclide', chained(k), 'Am241>Np237>U233 I129 Ra226>Pb210 Th230 Rn222');
  same('a new source has a release', k.series.Th230.length > 1, true);
  C.setNuclides(k, [{ name: 'I129', source: true }, { name: 'Cl36', source: true }]);
  same('nuclides in the place of all: a release that was there is kept', [names(k), k.series.I129, Object.keys(k.series).length], ['I129,Cl36', [[0, 1], [10, 1]], 2]);

  k = C.example('radium'); Object.assign(k.nuclides[0], { factor: 1e-7, ka: 1e-3 }); k.nuclides.push({ name: 'Xx1', thalf: 123, kd: 5, ka: 0, de: 1e-6, factor: 2, daughter: false, source: false });
  C.setNuclides(k, ['Ra226', 'Ra228', 'Xx1', 'Cl36', 'Zz5'].map((name) => ({ name, daughter: true, source: false, ...(name === 'Cl36' ? { thalf: 5 } : {}) })));
  same('rows keep the element\'s values and the nuclide\'s own; the last decays into nothing', k.nuclides.map((n) => [n.name, n.thalf, n.kd, n.ka, n.de, n.factor, n.daughter]), [
    ['Ra226', DATA.halfLife('Ra226'), 0.01, 1e-3, 3e-6, 1e-7, true], ['Ra228', DATA.halfLife('Ra228'), 0.01, 1e-3, 3e-6, null, true], ['Xx1', 123, 5, 0, 1e-6, 2, true], ['Cl36', 5, 0, 0, 3e-6, null, true], ['Zz5', 1e4, 0, 0, 3e-6, null, false]]);
  k = C.example('np'); const plainOne = [[0, 1e-3], [1e5, 1e-3]], amOwn = C.copy(k).series.Am241;
  C.setSource(k, 2, true); C.setSource(k, 0, false); C.setSource(k, 0, true);
  same('a new source has a plain release; one that had its own keeps it', [k.nuclides[2].source, k.series.U233, k.series.Am241], [true, plainOne, amOwn]);
  k.series.U233[0][1] = 9; C.setSource(k, 3, true);
  same('the plain release of one is not that of another', k.series.Th229, plainOne);

  // what the model is given
  k = C.copy(full); Object.assign(k.nuclides[1], { source: false, ka: 8 });
  same('all of it', C.modelInput(k).input, {
    params: { tw: 1, Pe: Infinity, aw: 3, eps: 0.1, x0: Infinity, rho: 5 }, nuclides: [{ name: 'U238', thalf: 6, kd: 7, ka: 8, de: 9, daughter: true, source: true }, { name: 'Pb206', thalf: Infinity, kd: 0, ka: 8, de: 1, daughter: false, source: false }],
    series: { U238: [[0, 1], [1, 2]] }, settings: { method: 'dehoog', check: false, allResponses: false, tStart: 1, tEnd: 2, perDecade: 3, relint: 4, npMax: 5, npMin: 6 },
  });
  k.diffusivity = 'SINGLE';
  same('one diffusivity for all when it is not per element', C.modelInput(k).input.nuclides.map((n) => n.de), [4e-6, 4e-6]);
  k = C.example('single');
  const input = C.modelInput(k).input;
  same('F, tw and aw', [C.fFactor(k), C.effectiveAw(k) * k.params.tw, input.params.aw], [C.fFactor(k), C.fFactor(k), C.effectiveAw(k)]);
  const lacks = (change) => { const c = C.example('np'); change(c); const r = C.modelInput(c); return [r.at, /[.]$/.test(r.error || '')]; };
  same('what a case can lack is said, and where', [lacks((c) => { c.nuclides = []; }), lacks((c) => { for (const n of c.nuclides) n.source = false; }), lacks((c) => { delete c.series.Am241; }), lacks((c) => { c.series.Am241 = [[0, 1]]; }), lacks((c) => { c.settings.tStart = 100; c.settings.tEnd = 10; }), lacks((c) => { c.nuclides[1].name = 'AM241'; })], [['nuclides', true], ['nuclides', true], ['series', true], ['series', true], ['settings', true], ['nuclides', true]]);
  const cannot = (change) => { const c = C.example('np'); change(c); return C.modelInput(c).error; }, still = (c) => { c.params.eps = 0; c.nuclides[0].kd = 0; }, plug = (c) => { c.params.Pe = Infinity; }, long = (n) => (c) => C.setNuclides(c, Array.from({ length: n }, (_, i) => ({ name: `Xx${i + 1}`, daughter: true, source: !i })));
  same('what the model cannot calculate is said before it is run', [cannot(still), cannot((c) => { plug(c); c.params.F = 0; }), cannot((c) => { plug(c); c.nuclides[1].ka = 1e-3; }), cannot(long(17))], [
    'Am241 has no exchange with the matrix (De = 0, or porosity and Kd both 0) while the rest of its chain has: give it a small De, or a porosity.', 'Pe = infinity (plug flow) needs matrix diffusion for every nuclide: without it the response is a delta function.',
    'Pe = infinity (plug flow) needs the same fracture retardation 1 + Ka aw for every member of a chain: Am241 and Np237 differ. Give a finite Peclet number.', 'A chain may have at most 16 members.']);
  same('  and what it can is not', [cannot(plug), cannot((c) => { still(c); c.nuclides[0].daughter = false; }), cannot((c) => { still(c); c.params.tw = -1; }), cannot(long(16))], [undefined, undefined, undefined, undefined]);
  same('  its release can be written all the same', C.modelInput((() => { const c = C.example('np'); still(c); return c; })()).at, 'settings');
  same('an output that ends before it starts is refused', C.modelInput(Object.assign(C.example('np'), { settings: { ...C.SETTINGS, tStart: 100, tEnd: 100 } })).error, 'The output is asked for from 100 to 100 a: the end must come after the start (Numerics and output).');

  // slips
  const hint = (change) => { const c = C.example('np'); change(c); return C.hints(c).map((h) => [h.at, h.fix ? h.fix.value : null]); };
  same('the examples have none', DATA.EXAMPLES.map((e) => C.hints(C.example(e.id)).length), DATA.EXAMPLES.map(() => 0));
  same('a diffusivity per second', hint((c) => { c.diffusivity = 'SINGLE'; c.params.de = 1e-13; }), [['de', 1e-13 * T.YEAR]]);
  same('a porosity in percent', hint((c) => { c.params.eps = 1.8; }), [['eps', 0.018]]);
  same('a density in g/cm³', hint((c) => { c.params.rho = 2.7; }), [['rho', 2700]]);
  same('a Kd in L/kg', hint((c) => { c.nuclides[0].kd = 500; }), [['kd', 0.5]]);
  same('a half-life that is not the nuclide\'s', hint((c) => { c.nuclides[0].thalf = 43.26; }), [['thalf', DATA.halfLife('Am241')]]);
  same('a diffusivity above that of water, or per second for one element (said once of it)', [hint((c) => { c.params.de = 0.5; }), hint((c) => { c.diffusivity = 'ELEMENT_SPECIFIC'; c.nuclides[1].name = 'Am243'; c.nuclides[1].thalf = 7370; c.nuclides[0].daughter = false; c.nuclides[1].daughter = false; c.params.de = 1e-13; for (const n of c.nuclides.slice(0, 2)) n.de = 2e-13; })], [[['de', null]], [['nde', 2e-13 * T.YEAR]]]);
  same('a Peclet number far below 1', hint((c) => { c.params.Pe = 0.2; }), [['Pe', null]]);
  same('a Kd is said of an element once', hint((c) => { c.nuclides[1].name = 'Am243'; c.nuclides[1].thalf = 7370; c.nuclides[0].daughter = false; c.nuclides[1].daughter = false; for (const n of c.nuclides.slice(0, 2)) n.kd = 500; }), [['kd', 0.5]]);
  same('a chain of two series', hint((c) => { c.nuclides[0].name = 'U238'; c.nuclides[0].thalf = 4.468e9; }), [['chain', null]]);
  same('a release below zero, and one of nothing', [hint((c) => { c.series.Am241[1][1] = -1; }), hint((c) => { for (const q of c.series.Am241) q[1] = 0; })], [[['series', null]], [['series', null]]]);
  same('a chain the wrong way round', hint((c) => { C.moveNuclide(c, 0, 1); }).map((h) => h[0]), ['chain']);
  same('which comes first', [C.decayOrder('U238', 'Ra226'), C.decayOrder('Ra226', 'U238'), C.decayOrder('U238', 'Np237'), C.decayOrder('I129', 'U238')], [1, -1, 0, NaN]);

  // what two have not in common
  k = C.example('np');
  const other = C.copy(k);
  same('a case and its copy', C.differences(k, other), []);
  other.params.tw = 77; other.series.Am241 = [[0, 0.001], [50, 0.001]];
  same('an amount: ½ (1 + 3) · 10 + 3 · 5', C.amount([[0, 1], [10, 3], [15, 3]]), 35);
  same('what differs: F is what is given here, so aw goes with tw', [k.params.awMode, C.differences(k, other).map((d) => d.what)], ['F', ['tw', 'aw', 'release of Am241']]);

  const differs = (id, change) => { const a = C.example(id), b = C.copy(a); change(b); return C.differences(a, b).map((d) => d.what); };
  for (const [id, what, change] of [
    ['np', 'Pe', (c) => { c.params.Pe = 3; }], ['np', 'ε', (c) => { c.params.eps = 0.1; }], ['np', 'De', (c) => { c.params.de = 1e-7; }], ['np', 'x0', (c) => { c.params.x0 = Infinity; }], ['np', 'ρ', (c) => { c.params.rho = 1; }], ['np', 'T½ of Np237', (c) => { c.nuclides[1].thalf = 1; }], ['np', 'factor of U233', (c) => { c.nuclides[2].factor = 1; }],
    ['np', 'nuclides', (c) => { c.nuclides[0].daughter = false; }], ['np', 'inversion', (c) => { c.settings.method = 'talbot'; }], ['u', 'Kd of U238, U234', (c) => { C.setShared(c, 0, 'kd', 1); }], ['u', 'Ka of U238, U234', (c) => { C.setShared(c, 0, 'ka', 1); }], ['radium', 'De of Pb210', (c) => { c.nuclides[1].de = 1; }],
  ]) same(`what differs: ${what}`, differs(id, change), [what]);
  const two = [C.example('single'), C.example('single')]; two[0].series.I129 = [[0, 1], [10, 3], [20, 1]]; two[1].series.I129 = [[0, 2], [10, 2], [20, 2]];
  same('a release of the same amount over the same time that goes another way', C.differences(...two), [{ what: 'release of I129', a: '40 mol, 0 to 20 a, 3 points (another course)', b: '40 mol, 0 to 20 a, 3 points' }]);

  // undo
  const h = new C.History(3);
  k = C.example('np'); h.start(k);
  same('nothing done, nothing to undo', [h.record(k, 'x'), h.undoing, h.undo()], [false, null, null]);
  for (let q = 1; q <= 5; q++) { k.params.tw = q; h.record(k, `tw ${q}`); }
  same('the last three steps are kept', [h.undoing, h.undo().kase.params.tw, h.undo().kase.params.tw, h.undo().kase.params.tw, h.undo()], ['tw 5', 4, 3, 2, null]);
  same('and can be redone', [h.redoing, h.redo().kase.params.tw, h.redoing], ['tw 3', 3, 'tw 4']);
  k = h.redo().kase; k.params.tw = 99; h.record(k, 'tw 99');
  same('until something else is done', [h.redoing, h.undo().kase.params.tw, h.undoing], [null, 4, 'tw 4']);

  k = C.example('u'); h.start(k); k.params.tw = 1; h.record(k, 'tw');
  same('what is infinite is so again', h.undo().kase.params.x0, Infinity);

  // links
  for (const ex of DATA.EXAMPLES) { const c = C.example(ex.id), back = await C.fromLink(await C.toLink(c)); check(`the example ${ex.id} through a link`, !!back && C.same(c, back)); }
  const link = await C.toLink(C.example('np')), many = C.example('np');
  check('it fits in an address', link.length < 1200 && /^[A-Za-z0-9_-]+$/.test(link), `${link.length} characters`);
  same('cut short, spoilt, empty or of something else', [await C.fromLink(link.slice(0, link.length / 2)), await C.fromLink(link.replace(/^(.{40}).{6}/, '$1AAAAAA')), await C.fromLink(''), await C.fromLink('q' + link), await C.fromLink('%%%')], [null, null, null, null, null]);
  many.casename = 'x'; many.series.Am241 = Array.from({ length: 900000 }, () => [0, 1]);   // 5.4 MB
  same('one that would fill the memory is not unpacked', (await C.fromLink(await C.toLink(many))) === null, true);
  same('one with no nuclide in it is no case, packed or not', [await C.fromLink(await C.toLink(C.sanitize({}))), await C.fromLink(`j${Buffer.from('{}').toString('base64url')}`)], [null, null]);
  same('without the browser\'s compression', names(await C.fromLink(`j${Buffer.from(JSON.stringify(C.forJson(C.example('np')))).toString('base64url')}`)), names(C.example('np')));
};

/* ======================================================================
   Releases in a table, and what a file is
   ====================================================================== */
PARTS.cells = () => {
  const k = C.example('np');   // Am241, Np237, U233, Th229
  const put = (text, top = 0, field = 'name', kase = k) => C.paste(kase, text, top, field);
  const of = (got, ...fields) => got.kase.nuclides.map((n) => fields.map((f) => n[f]));
  let g = put('0,1\n0,2\r\n0,3\n\n', 1, 'kd');
  same('a column goes down from its field, the blank lines after it left out', [of(g, 'kd').flat(), g.rows, g.named, g.unused, g.error], [[1, 0.1, 0.2, 0.3], 3, [], [], '']);
  same('the case itself is left as it was', C.same(k, C.example('np')), true);
  same('without a heading the columns are the table\'s, to the right', of(put('5\t0.2\t0.01\t1e-7\n6\t\t0.02', 1, 'thalf'), 'thalf', 'kd', 'ka', 'factor'), [[432.6, 1, 0, null], [5, 0.2, 0.01, 1e-7], [6, 0.1, 0.02, null], [DATA.halfLife('Th229'), 0.5, 0, null]]);
  const each = Object.assign(C.copy(k), { diffusivity: 'ELEMENT_SPECIFIC' });
  same('De among them where it is one', of(put('0.2\t0.01\t2e-6\t1e-7', 0, 'kd', each), 'kd', 'ka', 'de', 'factor')[0], [0.2, 0.01, 2e-6, 1e-7]);
  same('cells beyond the last column are nobody\'s', of(put('1e-7\t5\t6\n2e-7\t7\t8', 0, 'factor'), 'factor').flat(), [1e-7, 2e-7, null, null]);

  g = put('Nuclide\tT½ (a)\tKd\nSe-79\t3.27e5\t1e-4\nCs 135\t2,3e6\t0,042\n', 4);
  same('rows with names are added to the table, "Se-79" as Se79', [of(g, 'name', 'thalf', 'kd').slice(4), g.rows, chained(g.kase)], [[['Se79', 3.27e5, 1e-4], ['Cs135', 2.3e6, 0.042]], 2, 'Am241>Np237>U233>Th229 Se79 Cs135']);
  g = put('Kd (L/kg)\tNuclide\tMass\tHalf-life (d)\tDose factor (µSv/Bq)\n50\tU238\t238\t365.2422\t0,1\n60\tBe10\t10\tinf\t', 0);
  same('a heading says which column is which, whatever their order, and in what unit', of(g, 'name', 'thalf', 'kd', 'factor'), [['U238', 1, 0.05, 1e-7], ['Be10', Infinity, 0.06, null], ['U233', DATA.halfLife('U233'), 0.05, null], ['Th229', DATA.halfLife('Th229'), 0.5, null]]);
  same('a column that is none of the table\'s is left out, and named', g.unused, ['Mass']);
  same('the name first, whose element the Kd is', of(put('Kd\tname\n7\tU238', 0, 'name', Object.assign(C.copy(k), { nuclides: C.copy(k).nuclides.map((n, i) => (i === 1 ? { ...n, name: 'Am243' } : n)) })), 'name', 'kd').slice(0, 3), [['U238', 7], ['Am243', 0.05], ['U233', 7]]);
  same('headings with the unit after them, and a cell with one of its own', of(put('Kd L/kg\tKa m\n50\t2\n0.1 m³/kg\t3 cm', 0, 'kd'), 'kd', 'ka').slice(0, 2), [[0.05, 2], [0.1, 0.03]]);
  same('of two headings that say the same the first is taken', [of(put('Kd\tKd max\n3\t4', 0, 'kd'), 'kd')[0], put('Kd\tKd max\n3\t4', 0, 'kd').unused], [[3], ['Kd max']]);
  same('a heading the page does not know over the names is theirs all the same', of(put('Ämne\tKd\nI129\t3', 0), 'name', 'kd')[0], ['I129', 3]);
  same('and one that says nothing it knows is left out, the columns as they stand', of(put('a\tb\nXx1\t5', 0), 'name', 'thalf')[0], ['Xx1', 5]);
  same('De where one value holds for all is not used', [put('Name\tDe\nI129\t1e-6', 0).unused, of(put('Name\tDe (m²/s)\nI129\t1e-13', 0, 'name', each), 'de')[0]], [['De'], [1e-13 * T.YEAR]]);
  same('two rows of names and "inf" are no heading', of(put('Pb206\tinf\nBe10\t5', 0), 'name', 'thalf').slice(0, 2), [['Pb206', Infinity], ['Be10', 5]]);

  g = put('Be10\nI129\nCl36\t5\nXx7', 0);
  same('named without a half-life: the ones the page has none for', [g.named, of(g, 'thalf').flat()], [[{ name: 'Be10', old: 'Am241', was: 432.6 }, { name: 'Xx7', old: 'Th229', was: DATA.halfLife('Th229') }], [432.6, DATA.halfLife('I129'), 5, DATA.halfLife('Th229')]]);
  same('also a row that is new, and one that keeps its name is not', [put('Be10', 4).named, put('Am241\nNp237', 0).named], [[{ name: 'Be10', old: 'N5', was: 1e4 }], []]);
  same('the half-life of a row renamed is to be looked up where the page cannot tell it by itself', [
    ['Be10', 'Am241', 432.6, 432.6], ['C14', 'Be10', 1.5e6, 1.5e6], ['C14', 'N5', 5700, 1e4], ['C14', 'Am241', 99, 99], ['C14', 'N5', 99, 99], ['C14', 'Be10', 5700, 5700],
  ].map(([name, old, thalf, was]) => C.unsure({ name, thalf }, old, was)), [true, true, false, false, false, false]);
  same('a half-life of the paste\'s own is no such row', put('T½\tName\n5\tBe10', 0).named, []);

  for (const [what, got, why] of [
    ['no number', put('0.1\nmuch', 0, 'kd'), 'Row 2, Kd: “much” instead of a number.'],
    ['a number that cannot be', put('Name\tT½\nI129\t-5', 0), 'Row 1, Half-life: “-5” instead of a positive number of years, or inf for a stable nuclide.'],
    ['below zero', put('1\n-1', 0, 'ka'), 'Row 2, Ka: “-1” instead of zero or a positive number.'],
    ['infinite', put('1\n1e999', 0, 'kd'), 'Row 2, Kd: “1e999” instead of a number.'],
    ['a unit of something else', put('1\n5 ka', 0, 'kd'), 'Row 2, Kd: “5 ka”: “ka” is not a unit the page knows here; without one the number is in m³/kg.'],
    ['a heading with such a unit', put('Kd (ka)\n1', 0, 'kd'), 'The column “Kd (ka)”: “ka” is not a unit of Kd.'],
    ['no name', put('Name\tKd\n12\t1', 0), 'Row 1, Name: “12” instead of a name: letters, then digits, no spaces (U238, Am241).'],
    ['a name twice', put('Am241\nam241', 0), 'Row 2, Name: Am241 is already in row 1.'],
    ['more rows than there are, without names', put('1\n2\n3', 3, 'kd'), '3 rows from row 4 are more than the table has. Paste them with their names, from the first column.'],
    ['or with one of them left out', put('Be10\t1\n\t2', 4), '2 rows from row 5 are more than the table has. Paste them with their names, from the first column.'],
  ]) same(`refused, all of it: ${what}`, [got.error, got.kase], [why, null]);
  const none = Object.assign(C.copy(k), { nuclides: [], series: {} });
  C.addRow(none); C.addRow(none); none.nuclides[0].name = 'n3'; C.addRow(none);
  same('a row more has a name no other has; the first of all is a source, with a release', [names(none), none.nuclides.map((n) => n.source), Object.keys(none.series)], ['n3,N2,N4', [true, false, false], ['N1']]);
};

PARTS.tables = () => {
  const bq = (n) => ({ U238: M.bqPerMol(4.468e9), AM241: M.bqPerMol(432.6), PB206: 0 }[IO.plainName(n)] ?? null);
  const read = (s, name = null, unit) => { try { return IO.readTable(s, 'f.csv', name, bq, unit); } catch (e) { return e.message; } };
  same('two columns are for the nuclide chosen', read('0 1e-3\n10 2e-3', 'U238').series, { U238: [[0, 1e-3], [10, 2e-3]] });
  same('so is one column that has no nuclide\'s name over it; one that has goes to that, also when it is an odd one that the case has',
    [...['time (ka);leak (Bq/a)\n0;1e6\n2;2e6', 'time,rate\n0,1\n1,2', 'time,Cs137\n0,1\n1,2', 'time,leak,flux\n0,1,1\n1,2,1'].map((s) => read(s, 'U238').order), IO.readTable('time,tracer\n0,1\n1,2', 'f.csv', 'U238', (n) => (n === 'tracer' ? 1 : null)).order],
    [['U238'], ['U238'], ['Cs137'], ['leak', 'flux'], ['tracer']]);
  same('in its own unit', read('time (ka);leak (Bq/a)\n0;1e6\n2;2e6', 'U238').series, { U238: [[0, 1e6 / bq('U238')], [2000, 2e6 / bq('U238')]] });
  same('with decimal commas', read('0,5;1,5\n10;2', 'U238').series, { U238: [[0.5, 1.5], [10, 2]] });
  same('a unit for what has none', read('0 32\n10 64', 'U238', 'g/a').series, { U238: [[0, 32 / 238], [10, 64 / 238]] });
  const two = read('time (ka),U-238 (Bq/a),Am241 (mol/a)\n0,1e6,1\n2,2e6,3');
  same('a heading with units', two.series, { 'U-238': [[0, 1e6 / bq('U238')], [2000, 2e6 / bq('U238')]], Am241: [[0, 1], [2000, 3]] });
  same('and it is said', two.notes.length, 2);
  same('a nuclide there in mol and in Bq is read once, in mol', [read('time,U238 (Bq/a),U238 (mol/a)\n0,5,1\n1,5,2').series, read('time,U238 (mol/a),U238 (Bq/a)\n0,1,5\n1,2,5').series], [{ U238: [[0, 1], [1, 2]] }, { U238: [[0, 1], [1, 2]] }]);
  same('the sum is no nuclide, and nothing is said of it', [read('time,U238,sum (Bq/a),Total\n0,1,5,6\n1,2,5,6')].map((r) => [r.order, r.notes]), [[['U238'], []]]);
  same('times in another unit are said too', read('time (ka),U238\n0,1\n1,2').notes, ['U238 was read from mol/a and times in ka.']);
  same('Sv/a is skipped, and one in Bq that the case has not', read('time,U238,Am241 (Sv/a),Cs137 (Bq/a)\n0,1,5,1\n1,2,5,1').notes, ['f.csv: the column Am241 (Sv/a) is not a release; skipped.', 'f.csv: Cs137 is in Bq but not among the nuclides, so its half-life is not known; skipped.']);
  for (const [what, s, why, name] of [
    ['times that fall', '0 1\n10 2\n5 3', /line 3: the times decrease \(5 after 10\)/, 'U238'], ['one row', 'time U238\n0 1', /fewer than two points/], ['three columns without a heading', '0 1 2\n1 2 3', /two columns, time and rate, but it has 3/, 'U238'],
    ['no nuclide to give it to', '0 1\n1 2', /none is a source/], ['a stable nuclide in Bq', 'time,Pb206 (Bq/a)\n0,1\n1,1', /is stable/], ['grams of what has no mass number', 'time,U (g/a)\n0,1\n1,1', /no mass number/], ['a unit of time that is none', 'time (m),U238\n0,1\n1,1', /“m” is not a unit of time/],
    ['a heading for fewer columns', 'time;U238\n0;1;2\n1;1;2', /the heading has 2 names for 3 columns/], ['nothing that can be used', 'time,U238 (Sv/a)\n0,1\n1,1', /no release in it that can be used/],
  ]) { const got = read(s, name); check(`refused, with the reason: ${what}`, typeof got === 'string' && why.test(got), String(got)); }

  for (const [name, text, kind] of [
    ['a.xlsx', '', 'xlsx'], ['a', 'PK\u0003\u0004', 'xlsx'], ['a.txt', 'a\u0000b', 'unknown'], ['a.json', '{}', 'case'], ['a', ' {"kase":1}', 'case'], ['x31.prm', '', 'prm'], ['in.par', '', 'par'], ['out.response', '', 'outresponse'], ['a.txt', ' NPRESP(MPRES=           1 ,MSUB=           1 )=          62\n', 'outresponse'], ['out.ts', '\n Run made on 25-Sep', 'outts'], ['a.txt', '\n  Output migration rate from stream tube:\n', 'outts'], ['in.ts', 'U238\n0 1', 'ts'],
    ['in.dat', 'PRINT ON\n', 'dat'], ['a.txt', 'U238 4.5e9 1 1\n', 'dat'], ['a.txt', 'TW 10\nKDR_U2 1\n', 'par'], ['a.txt', 'U238\n0 1\n1 1\n', 'ts'], ['a.csv', 'time,U238\n0,1\n', 'table'], ['a.dat', '0 1\n1 1\n', 'table'],
  ]) same(`a file: ${name} with ${show(text)}`, IO.kindOf(name, text), kind);
};

/* ======================================================================
   FARF31's own files
   ====================================================================== */
PARTS.files = () => {
  same('in.dat with decimal commas, commas and semicolons between', IO.readDat('PRINT ON\nCASENAME c1\nU238 4,468E9, 1, 1\nu234; 2,455E5; 1; 0 # x\n').nuclides, [{ name: 'U238', thalf: 4.468e9, daughter: true, source: true }, { name: 'u234', thalf: 2.455e5, daughter: false, source: false }]);
  same('  and in.par, in.ts and the .prm', [IO.readPar('TW 35,5\nPENDEP inf\nKDR_u2 0,03;').TW, IO.readPar('PENDEP inf').PENDEP, IO.readPar('KDR_u2 0,03;').kd, IO.readTs('U238\n0,1E-3\n10,5 2,5E-3').series, IO.readPrm('RELINT 0,001').settings], [35.5, Infinity, { U2: 0.03 }, { U238: [[0, 1e-3], [10.5, 2.5e-3]] }, { relint: 1e-3 }]);
  for (const [what, call, why] of [
    ['PRINT', () => IO.readDat('PRINT maybe'), 'in.dat, line 1: PRINT takes ON, OFF or DEBUG.'], ['DIFFUSIVITY', () => IO.readDat('\nDIFFUSIVITY both'), 'in.dat, line 2: DIFFUSIVITY takes SINGLE or ELEMENT_SPECIFIC.'], ['CASENAME', () => IO.readDat('CASENAME'), 'in.dat, line 1: CASENAME needs a name.'],
    ['a number for a name', () => IO.readDat('238 1 1 1'), 'in.dat, line 1: "238" is not a nuclide name.'], ['a half-life of 0', () => IO.readDat('U238 0 1 1'), 'in.dat, line 1: the half-life of U238 must be a positive number, not "0".'], ['IDAUGH', () => IO.readDat('U238 1 2 1'), 'in.dat, line 1: IDAUGH of U238 must be 0 or 1.'], ['ISOURC', () => IO.readDat('U238 1 1 x'), 'in.dat, line 1: ISOURC of U238 must be 0 or 1.'],
    ['a nuclide twice', () => IO.readDat('U238 1 1 1\nu238 1 0 0'), 'in.dat, line 2: u238 appears twice.'], ['no nuclide', () => IO.readDat('PRINT ON'), 'in.dat: there are no nuclide lines.'],
    ['a keyword alone', () => IO.readPar('TW'), 'in.par, line 1: "TW" is not KEYWORD value.'], ['two numbers', () => IO.readPar('TW 1 2'), 'in.par, line 1: "TW 1 2" has more than one number.'], ['a word', () => IO.readPar('EPS x'), 'in.par, line 1: the value of EPS must be a number, not "x".'], ['infinity where there is none', () => IO.readPar('TW inf'), 'in.par, line 1: the value of TW must be a number, not "inf".'],
    ['F with a travel time of 0', () => IO.readPar('TW 0\nF 5'), 'in.par: F needs a positive TW.'], ['F with aw 0', () => IO.readPar('ASPEC 0\nF 5'), 'in.par: F needs a positive ASPEC.'],
    ['words after the name', () => IO.readTs('U238 x'), 'in.ts, line 1: expected a nuclide name alone on the line, found "U238 x".'], ['a series twice', () => IO.readTs('U238\n0 1\n1 1\nU238'), 'in.ts, line 4: U238 has two series.'], ['numbers first', () => IO.readTs('0 1'), 'in.ts, line 1: numbers before the first nuclide name.'], ['a time alone', () => IO.readTs('U238\n5'), 'in.ts, line 2: a series line is "time rate".'], ['one point', () => IO.readTs('U238\n0 1'), 'in.ts: U238 has fewer than two points.'], ['nothing', () => IO.readTs('# x'), 'in.ts: there are no release series in it.'],
    ['a method there is none of', () => IO.readPrm('METHOD magic'), 'casename31.prm, line 1: unknown inversion method "magic".'], ['no number', () => IO.readPrm('NPMIN many'), 'casename31.prm, line 1: NPMIN needs a number.'],
    ['no Pe', () => IO.applyPar(IO.readDat('U238 1 0 1'), IO.readPar('TW 1\nDE 1')), 'in.par: PECLET is missing.'], ['no De', () => IO.applyPar(IO.readDat('U238 1 0 1'), IO.readPar('TW 1')), 'in.par: DE is missing (DIFFUSIVITY SINGLE).'], ['no De of an element', () => IO.applyPar(IO.readDat('DIFFUSIVITY ELEMENT_SPECIFIC\nU238 1 0 1'), IO.readPar('TW 1')), 'in.par: DE_U2 is missing (DIFFUSIVITY ELEMENT_SPECIFIC).'],
  ]) same(`refused: ${what}`, refusal(call), why);
  same('what is read and put right is said', [IO.readDat('U238 1 1 1').warnings, IO.readPar('TW 1\nQ 5').warnings, IO.readTs('U238\n0 1 7\n1 1').warnings, IO.readPrm('NPMAX 60\nJUMP 3').unused], [['in.dat: U238 has IDAUGH = 1 but no line follows it; read as 0.'], ['in.par, line 2: Q is not a FARF31 keyword; ignored.'], ['in.ts, line 2: more than two numbers; the first two are read.'], ['JUMP 3']]);
  const lone = IO.readDat('U238 1 0 1'), ofNone = IO.applyPar(lone, IO.readPar('TW 1\nPECLET 1\nASPEC 1\nEPS 1\nDE 1\nPENDEP 1'));
  same('  a Kd that is not there is 0', [lone.nuclides[0].kd, ofNone], [0, ['in.par has no KDR_U2 for U238; Kd = 0.']]);

  // written, and read back with every digit
  const k = C.example('u');
  Object.assign(k.params, { tw: 61.2345678, Pe: Infinity, eps: 0.00412345678, x0: 1.23456789 }); Object.assign(k.settings, { bqMin: 0.02, tStart: 1.5, tEnd: 2.5e6, npMax: 100 }); k.diffusivity = 'ELEMENT_SPECIFIC'; k.nuclides[2].thalf = 75400.1234;
  k.series.U238 = [[0, 1.23456789e-3], [123456.7891, 2e-3]];
  const texts = { dat: IO.writeDat(k), par: IO.writePar(k), ts: IO.writeTs(k), prm: IO.writePrm(k) }, dat = IO.readDat(texts.dat), par = IO.readPar(texts.par);
  IO.applyPar(dat, par);
  same('every digit of what is written is read again', [dat.nuclides.map((n) => [n.name, n.thalf, n.kd, n.de, n.daughter, n.source]), [par.TW, par.PECLET, par.EPS, par.PENDEP], IO.readTs(texts.ts).series, IO.readPrm(texts.prm).settings],
    [k.nuclides.map((n) => [n.name, n.thalf, n.kd, n.de, n.daughter, n.source]), [61.2345678, 1e20, 0.00412345678, 1.23456789], k.series, { method: 'parabola', rho: 2700, npMax: 100, bqMin: 0.02, tStart: 1.5, tEnd: 2.5e6 }]);
  same('one line for an element, none for a diffusivity of all', [texts.par.match(/^KDR_\w+/gm), texts.par.match(/^DE\w*/gm), /KA_/.test(texts.par)], [['KDR_U2', 'KDR_TH', 'KDR_RA'], ['DE_U2', 'DE_TH', 'DE_RA'], false]);

  // the outputs
  const R = np(), blocks = IO.readOutResponse(IO.writeOutResponse(R));
  same('out.response: a nuclide\'s own response, then those to its parents, the nearest first', blocks.map((b) => `${b.i}${b.j}`).join(' '), '00 11 10 22 21 20 33 32 31 30');
  below('  and the integral of each', Math.max(...blocks.map((b) => { const r = R.responses.find((q) => q.i === b.i && q.j === b.j); return Math.abs(b.integral - r.integral) / Math.max(r.integral, 1e-300); })), 6e-4);
  const least = (R.peaks[0].bq + R.peaks[1].bq) / 2, some = IO.readOutTs(IO.writeOutTs(R, { bqMin: least }));
  same('out.ts: nothing below BQMIN; one that never reaches it has a line of zeros', [some.AM241.length, some.AM241[0].slice(1), some.NP237[0][2] >= least, some.NP237.length > 10 && some.NP237.length < R.times.length], [1, [0, 0], true, true]);
};

/* ======================================================================
   A release made of shapes, and the output's times
   ====================================================================== */
PARTS.shapes = () => {
  for (const [t1, t2, half] of [[0, 1e6, 100], [0, 1e5, 1e4], [500, 1e9, 5], [0, 10, 1e6], [0, 2020, 100]]) {
    const p = M.seriesFromShapes([{ kind: 'exponential', t1, t2, rate: 1, halfTime: half }]), k = Math.LN2 / half, all = -Math.expm1(-k * (t2 - t1)) / k;
    let off = 0;   // of what the rate is there, as long as there is something to speak of
    for (let q = 0; q + 1 < p.length; q++) if (p[q + 1][0] > p[q][0]) for (const u of [0.25, 0.5, 0.75]) { const is = Math.exp(-k * (p[q][0] + u * (p[q + 1][0] - p[q][0]) - t1)); off = Math.max(off, Math.abs(p[q][1] + u * (p[q + 1][1] - p[q][1]) - is) / Math.max(is, 1e-5)); }
    const what = `a decline from ${t1} to ${t2} a with a half-time of ${half} a`;
    below(`${what}: the curve`, off, 1e-4);
    below('  its amount', C.amount(p) / all - 1, 1e-4);
    same('  it begins and ends where it was told to', [p[0], p[p.length - 1]], [[t1, 0], [t2, 0]]);
    check('  in the order of time, and few points', p.every((x, q) => !q || x[0] >= p[q - 1][0]) && p.length < 1000, `${p.length} points`);
  }
  const ends = [];
  for (let q = 0; q < 400; q++) { const t1 = 10 * (q % 7), t2 = t1 + 3 + 7.3 * q, p = M.seriesFromShapes([{ kind: 'exponential', t1, t2, rate: 1, halfTime: 11 + q % 13 }]), n = p.length; if (!alike(p[n - 1], [t2, 0]) || p[n - 1][0] !== t2 || p[n - 2][0] !== t2 || !(p[n - 2][1] > 0)) ends.push([t1, t2]); }
  same('four hundred declines: each drops to nothing at the very time it ends', ends, []);
  const step = M.run({ params: { tw: 100, Pe: Infinity, aw: 1, eps: 0.001, x0: Infinity, rho: 2700 }, nuclides: [{ name: 'I129', thalf: 1.57e7, kd: 0, de: 1e-9, source: true }], series: { I129: [[0, 0], [50, 0], [50, 1], [1000, 1], [1000, 0]] }, settings: { check: false } });
  const twins = (R) => R.times.filter((t, q) => q && t - R.times[q - 1] <= 1e-7 * t).length;
  check('a front under plug flow keeps its step: two times at one place', twins(step) > 0, String(twins(step)));
  for (const id of ['pulse', 'single']) { const R = M.run(C.modelInput(C.example(id)).input); same(`the output of ${id} has no time twice, and they rise`, [twins(R), R.times.every((t, q) => !q || t > R.times[q - 1])], [0, true]); }
  const early = C.example('pulse');
  early.settings.tEnd = 1;
  const R = M.run(C.modelInput(early).input);
  check('an end before anything leaves is said, and is no fault of the inversion', R.notes.length === 1 && /^Nothing leaves the tube before 1(\.0+)? a, the end asked for\.$/.test(R.notes[0]) && R.times[R.times.length - 1] === 1 && R.tEnd === 1 && R.balance.failed.length === 0, R.notes.join(' | '));
  early.settings.tEnd = null; early.settings.tStart = 1e11;
  const late = M.run(C.modelInput(early).input);
  check('so is a start after all has left', late.notes.some((n) => /^The release is over before/.test(n)) && late.tEnd === late.times[late.times.length - 1], `${late.notes.join(' | ')}, to ${late.tEnd} a`);
};

/* ======================================================================
   What is read off a run
   ====================================================================== */
/** A run with its input and its releases beside it, as the page has them. */
function run(k) {
  const input = C.modelInput(k).input, R = M.run(input);
  R.input = input; R.series = {};
  for (const [n, p] of Object.entries(input.series)) R.series[n] = M.normaliseSeries(p, n);
  return R;
}
let npRun = null;
const np = () => npRun || (npRun = run(C.example('np')));

PARTS.results = () => {
  const k = C.example('np'), R = np(), f = [null, 1e-12, 2e-12, 3e-12], bq = R.thalf.map((t) => M.bqPerMol(t)), largest = (a) => Math.max(...a);
  same('the release at a time of the output', Q.valueAt(R, 1, R.times[300]), R.out[1][300]);
  // the sum of all: its highest is found between the output's times as well
  const tot = Q.total(R, 'bq'), top = Q.totalPeak(R, 'bq');
  same('the sum in Bq/a, nuclide by nuclide', tot[500], R.out.reduce((s, o, i) => s + o[500] * bq[i], 0));
  check('its peak is as high as any time of the output, and not much higher', top.rate >= largest(tot) && top.rate < largest(tot) * 1.001, `${top.rate} against ${largest(tot)}`);
  const beside = [0.999, 1.001].map((x) => Q.totalAt(R, top.t * x, 'bq'));
  check('and no higher beside it', beside.every((v) => v < top.rate), beside.join(', '));
  below('in Sv/a, a nuclide without a factor left out', Q.totalAt(R, 1e6, 'sv', f) / R.names.reduce((s, n, i) => s + Q.valueAt(R, i, 1e6) * bq[i] * (f[i] || 0), 0) - 1, 1e-13);

  same('an amount released: under straight lines', Array.from(Q.cumulative([0, 10, 10, 20], [1, 3, 0, 2])), [0, 20, 20, 30]);
  const below0 = C.example('single'); below0.series.I129 = [[0, 1e-3], [2e4, -1e-3], [4e4, 0]];
  const N = run(below0);
  same('a release below zero in places: nothing below zero comes out, at any time', [N.out[0].includes(0), Array.from(N.times).every((t, q) => alike(Q.valueAt(N, 0, t), N.out[0][q]))], [true, true]);
  same('a sum is of those with a number in it, and of more than one', [Q.inTotal(R, 'sv', f), Q.table(R, { units: ['bq', 'sv'], factors: [null, 1e-12, null, null], sum: true }).head.filter((h) => /^sum/.test(h))], [[1, 2, 3], ['sum (Bq/a)']]);

  // against points from elsewhere: the highest is 100, so 0.05 is below 1e-3 of it and 1e-5 below 1e-6
  same('the largest difference, and where', Q.against([[1, 0], [2, 100], [3, 10], [4, 0.05], [5, 1e-5]], (t) => [0, 7, 101, 12, 0.08, 9][t]), { points: 5, used: 3, w6: 0.6, w3: 0.2, t6: 4, peak: 100, tPeak: 2 });
  same('nothing to compare with', Q.against([[1, 0]], () => 1), { points: 1, used: 0, w6: 0, w3: 0, t6: NaN, peak: 0, tPeak: NaN });
  // between two times a response is the polynomial of degree five that has its values and slopes: a polynomial of degree five
  const poly = (t) => 3 - 2 * t + t ** 2 + 0.5 * t ** 3 - 0.2 * t ** 4 + 0.03 * t ** 5, d1 = (t) => -2 + 2 * t + 1.5 * t ** 2 - 0.8 * t ** 3 + 0.15 * t ** 4, d2 = (t) => 2 + 3 * t - 2.4 * t ** 2 + 0.6 * t ** 3, on = [1, 1.5, 4], bent = { t: on, h: on.map(poly), dh: on.map(d1), d2h: on.map(d2) };
  below('a response between its times', Math.max(...[1, 1.2, 1.5, 2, 3.3, 4].map((t) => Math.abs(Q.responseAt(bent, t) / poly(t) - 1))), 1e-13);
  same('  and none outside them', [Q.responseAt(bent, 0.9), Q.responseAt(bent, 4.1)], [0, 0]);
  same('a straight line of many points is one of two', Q.thin(Array.from({ length: 101 }, (_, q) => q), Array.from({ length: 101 }, (_, q) => 2 + 3 * q), 1e-3), [[0, 2], [100, 302]]);
  const fig = Q.figures(R, f);
  same('peaks as the model has them', fig.map((x) => [x.t, x.mol, x.bq]), R.peaks.map((p) => [p.t, p.rate, p.bq]));
  same('  in Sv/a where there is a factor; what has entered of those with a release', [fig.map((x) => x.sv), fig.map((x) => x.entered)], [R.peaks.map((p, i) => (f[i] === null ? null : p.rate * bq[i] * f[i])), [52, 550, null, null].map((x, i) => (x === null ? null : i ? 55 : x * 0.5))].map((v, q) => (q ? R.names.map((n) => (R.series[n] ? C.amount(k.series[n]) : null)) : v)));
  below('what has left of Np237 is what its responses let through', fig[1].released / R.responses.filter((r) => r.i === 1).reduce((s, r) => s + r.integral * R.series[R.names[r.j]].mass, 0) - 1, 1e-4);

  // the next tube
  const next = Q.nextTube(R);
  for (const [n, s] of Object.entries(next)) {
    const i = R.names.indexOf(n), pk = largest(R.out[i]), left = Q.cumulative(R.times, R.out[i]);
    const at = s.map((p) => p[0]), v = s.map((p) => p[1]);
    let off = 0;
    for (let q = 0; q < R.times.length; q += 7) off = Math.max(off, Math.abs((R.times[q] < at[0] || R.times[q] > at[at.length - 1] ? 0 : lineAt(at, v, R.times[q])) - R.out[i][q]) / pk);
    check(`what leaves as ${n} into the next tube: few points, the curve within 1e-3 of its peak, the amount within 1e-3`, s.length < 400 && off <= 1.001e-3 && Math.abs(C.amount(s) / left[left.length - 1] - 1) < 1e-3, `${s.length} points, ${off.toExponential(1)}`);
  }

  const alone = C.example('fracture'); alone.nuclides[1].source = false;
  same('a nuclide of which nothing comes out does not go into the next tube', Object.keys(Q.nextTube(run(alone))), ['Cs135']);

  // files made of it, read back
  const csv = Q.releaseCsv(R, { build: 'x', casename: 'c', units: ['mol', 'bq'] }), back = IO.readTable(csv, 'own.csv', null, () => 1);
  same('the CSV read back is the run', back.order.map((n, i) => largest(back.series[n].map((p, q) => Math.abs(p[1] - R.out[i][q])))), [0, 0, 0, 0]);
  const comma = Q.releaseCsv(R, { units: ['bq'], comma: true, sum: true }), again = IO.readTable(comma, 'own.csv', null, (n) => bq[R.names.indexOf(n)]);
  check('with decimal commas, in Bq/a', /;\d+,\d+/.test(comma) && again.order.length === 4 && again.series.U233.every((p, q) => Math.abs(p[1] - R.out[2][q]) <= 1e-14 * R.out[2][q]));
  const outTs = Q.fileAgainst(R, IO.readOutTs(IO.writeOutTs(R, { bqMin: 1e-3 })));
  check('its out.ts, seven digits, is within 1e-5 of it', outTs.every((x) => !x.used || x.w6 < 1e-5) && outTs.filter((x) => x.used).length === 3, outTs.map((x) => `${x.name} ${x.w6.toExponential(1)}`).join(', '));
  const resp = Q.responsesAgainst(R, IO.readOutResponse(IO.writeOutResponse(R)));
  check('its out.response, four digits, is within 1e-2', resp.length === 10 && resp.every((x) => x.used > 50 && x.w6 < 1e-2), `${largest(resp.map((x) => x.w6)).toExponential(1)}`);
  same('  with the integral of each beside the run\'s', resp.map((x) => [x.i, x.j, x.ours, Math.abs(x.integral / x.ours - 1) < 1e-3]), resp.map((x) => [x.i, x.j, R.responses.find((r) => r.i === x.i && r.j === x.j).integral, true]));
  const half = {};
  R.names.forEach((n, i) => { half[n.toUpperCase()] = Array.from(R.times, (t, q) => [t, R.out[i][q] * (q === R.out[i].indexOf(largest(R.out[i])) ? 0.5 : 1)]); });
  check('one point that is half: a difference of 1', Q.fileAgainst(R, half).every((x) => Math.abs(x.w6 - 1) < 1e-9 || Math.abs(x.w6 - 0.5) < 1e-9), Q.fileAgainst(R, half).map((x) => x.w6).join());

  // the case beside the numbers, and what a cell may hold
  const small = { params: { tw: 10, Pe: Infinity, aw: 200, eps: 0.01, x0: 2, rho: 2000 }, nuclides: [{ name: 'Cs135', thalf: 2.3e6, kd: 0.03, ka: 0.5, de: 1e-6, daughter: true, source: true }, { name: 'Ba135', thalf: Infinity, kd: 0, de: 2e-6 }] };
  same('the case in a CSV: R = ε + Kd ρ, Rf = 1 + Ka aw', Q.caseRows(small, 'c1'), [['# case', 'c1'], ['# tw (a)', 10], ['# Pe', 'inf'], ['# aw (1/m)', 200], ['# eps', 0.01], ['# x0 (m)', 2], ['# rho (kg/m3)', 2000], ['# nuclide', 'T1/2 (a)', 'Kd (m3/kg)', 'Ka (m)', 'De (m2/a)', 'R', 'Rf', 'daughter next', 'source'], ['# Cs135', 2.3e6, 0.03, 0.5, 1e-6, 60.01, 101, 1, 1], ['# Ba135', 'inf', 0, 0, 2e-6, 0.01, 1, 0, 0]]);
  same('cells: nothing a spreadsheet would work out', Q.csv([['=1+1', '+a', '-a', '-5', '@x', Infinity, NaN, null, -1.5]]).trim(), "'=1+1,'+a,'-a,-5,'@x,inf,,,-1.5");
  same('with decimal commas', Q.csv([[1.5, 'a;b', 'c,d']], { comma: true }).trim(), '1,5;"a;b";c,d');
  const rcsv = T.grid(Q.responsesCsv(R, { casename: 'c' }).split('\n').filter((l) => !/^#/.test(l)).join('\n')), third = rcsv.rows.filter((r) => r.cells[0] === 'U233' && r.cells[1] === 'Am241');
  same('the responses as a CSV: of what, to a pulse of what', [rcsv.head, Q.responsesCsv(R, { casename: 'c' }).includes('\n# case,c\n'), third.map((r) => r.x.slice(2))], [['response', 'from', 'time (a)', 'h (1/a)'], true, ((r) => Array.from(r.t, (t, q) => [t, r.h[q]]))(R.responses.find((r) => r.i === 2 && r.j === 0))]);

  const own = Q.table(R, { units: ['mol', 'sv'], factors: f, times: [100, 1e4, 1e5], sum: true });
  same('a table at times of one\'s own', [own.head, own.rows.map((r) => r[0]), own.rows[2][2]], [['time (a)', 'Am241 (mol/a)', 'Np237 (mol/a)', 'Np237 (Sv/a)', 'U233 (mol/a)', 'U233 (Sv/a)', 'Th229 (mol/a)', 'Th229 (Sv/a)', 'sum (Sv/a)'], [100, 1e4, 1e5], Q.valueAt(R, 1, 1e5)]);
  const fine = M.run({ ...R.input, settings: { ...R.input.settings, evalTimes: [1e4, 1e5, 2.5e6] } });
  below('  the releases there are computed, not read off between others', largest([1e4, 1e5, 2.5e6].map((t, q) => Math.abs(Q.valueAt(R, 1, t) / fine.at.out[1][q] - 1))), 1e-9);
  below('  and their sum', own.rows[2][8] / Q.totalAt(R, 1e5, 'sv', f) - 1, 1e-13);
  const kk = C.example('fracture'), K = run(kk), S = Object.fromEntries(Q.sheets(K, kk, { units: ['mol'], factors: [1e-9, null] }).map((s) => [s.name, s])), kp = K.peaks;
  same('the workbook of a case, sheet by sheet', [S.Case.rows, S.Nuclides.rows, S['Into the tube'].rows, S.Peaks.head, S.Peaks.rows.map((r) => r.slice(0, 5)), S['Unit responses'].rows.length], [
    [['case', kk.casename, ''], ['tw', 100, 'a'], ['Pe', 10, ''], ['aw', 500, '1/m'], ['F = tw·aw', 5e4, 'a/m'], ['eps', 0.004, ''], ['x0', 1, 'm'], ['rho', 2700, 'kg/m3']],
    [['Cs135', 2.3e6, 0.01, 0.004, 3e-6, 27.004, 3, '', 'yes', 1e-9], ['Cl36', 301000, 0, 0, 3e-6, 0.004, 1, '', 'yes', '']], [['Cs135', 0, 1e-4], ['Cs135', 5e4, 1e-4], ['Cl36', 0, 1e-4], ['Cl36', 5e4, 1e-4]],
    ['nuclide', 'peak at (a)', 'peak (mol/a)', 'peak (Bq/a)', 'peak (Sv/a)', 'released (mol)', 'entered (mol)'], [['Cs135', kp[0].t, kp[0].rate, kp[0].bq, kp[0].bq * 1e-9], ['Cl36', kp[1].t, kp[1].rate, kp[1].bq, null]], K.responses.reduce((s, r) => s + r.t.length, 0)]);
  same('  a chain in it', Q.sheets(R, k).find((s) => s.name === 'Nuclides').rows.map((r) => r[7]), ['Np237', 'U233', 'Th229', '']);
  same('the workbook\'s sheets', Q.sheets(R, k, { units: ['mol'], factors: f }).map((s) => [s.name, s.rows.every((r) => r.length === s.head.length)]), [['Release', true], ['Peaks', true], ['Case', true], ['Nuclides', true], ['Into the tube', true], ['Unit responses', true]]);
  same('text in a CSV that has its separator in it', Q.csv([['a, b', 1.5], ['c"d', 2]]).trim().split('\n'), ['"a, b",1.5', '"c""d",2']);
};

/* ======================================================================
   runLean against run
   ====================================================================== */
PARTS.lean = () => {
  const times = V.lattice(C.example('np'));
  for (const id of ['pulse', 'radium', 'np', 'fracture']) {
    const k = C.example(id), f = k.nuclides.map(() => 1e-12), R = id === 'np' ? np() : run(k), L = M.runLean(R.input, { times, factors: f, t: 12345 }), rel = (a, b) => (a === b ? 0 : Math.abs(a / b - 1));
    below(`${id}: the peaks`, Math.max(...R.peaks.map((p, i) => (p.rate > 1e-20 ? rel(L.peaks[i].rate, p.rate) : 0))), 1e-12);
    below('  the sums\' peaks, Bq/a and Sv/a', Math.max(rel(L.sum.bq.rate, Q.totalPeak(R, 'bq').rate), rel(L.sum.sv.rate, Q.totalPeak(R, 'sv', f).rate)), 1e-9);
    below('  the amounts', Math.max(...Q.figures(R, f).map((x) => (x.mol > 1e-20 ? rel(L.released[x.i], x.released) : 0))), 2e-4);
    below('  the releases at every time, over their peaks', Math.max(...R.peaks.map((p, i) => (p.rate > 1e-20 ? Math.max(...times.filter((t, q) => q % 9 === 0).map((t, q) => Math.abs(L.at[i][q * 9] - Q.valueAt(R, i, t)) / p.rate)) : 0))), 1e-12);
    below('  and at the time asked for', Math.max(...R.names.map((n, i) => Math.abs(L.then.rate[i] - Q.valueAt(R, i, 12345)) / (R.peaks[i].rate || 1))), 1e-12);
  }
  const ended = C.example('np'), plain = M.run({ ...C.modelInput(ended).input, settings: { check: false, allResponses: true } });
  check('  only the responses a release goes through', M.runLean(C.modelInput(ended).input, { times }).evaluations < 0.8 * plain.timing.evaluations, `${M.runLean(C.modelInput(ended).input, { times }).evaluations} evaluations against ${plain.timing.evaluations}`);
  ended.settings.tEnd = 3e4;
  const E = run(ended), e = M.runLean(E.input, { times });
  below('an end asked for: the amounts are what has left by then', Math.max(...Q.figures(E).map((x) => (x.mol > 1e-20 ? Math.abs(e.released[x.i] / x.released - 1) : 0))), 1e-2);
  same('  and nothing is given after it', [times.filter((t, q) => t > 3e4 && e.at[1][q] > 0).length, times.some((t, q) => t < 3e4 && e.at[1][q] > 0)], [0, true]);
  const minus = C.example('single'); minus.series.I129 = [[0, 1e-3], [2e4, -1e-3], [4e4, 0]];
  same('a release below zero in places: nothing below zero comes out', Math.min(...M.runLean(C.modelInput(minus).input, { times }).at[0]), 0);
  const coarse = M.runLean({ ...E.input, settings: { respPerDecade: 1, respMaxPts: 12 } }, { times });
  check('a response too coarse to integrate is counted', coarse.failed > 0 && e.failed === 0, `${coarse.failed}`);
  const none = M.runLean({ params: { tw: -1, Pe: 10, aw: 1000, eps: 0.005, x0: 1, rho: 2700 }, nuclides: [{ name: 'I129', thalf: 1.57e7, kd: 0, de: 1e-6, source: true }], series: { I129: [[0, 1], [10, 1]] }, settings: {} }, { times: [1, 2], factors: [1], t: 5 });
  same('a travel time below zero: nothing comes out, in every unit', [none.peaks[0].rate, none.released[0], none.sum.bq.rate, none.sum.sv.rate, Array.from(none.at[0]), none.then.rate[0]], [0, 0, 0, 0, [0, 0], 0]);
};

/* ======================================================================
   Variations
   ====================================================================== */
PARTS.vary = () => {
  // the inputs, and a case with some of them set
  const k = C.example('np'), list = V.inputs(k), was = C.copy(k), keys = list.map((i) => i.key);
  same('the inputs of a case', keys.filter((x) => !x.includes(':')), ['tw', 'Pe', 'F', 'aw', 'length', 'eps', ...(k.diffusivity === 'SINGLE' ? ['de'] : []), 'x0', 'rho', 'kd*', ...(k.nuclides.filter((n) => n.source).length > 1 ? ['release*'] : [])]);
  same('  of one nuclide, of elements with a diffusivity each', ['single', 'radium'].map((id) => V.inputs(C.example(id)).map((i) => i.key).join(' ')), ['tw Pe F aw length eps de x0 rho kd:I1 ka:I1 release:I129', 'tw Pe F aw length eps x0 rho kd:RA kd:PB kd* ka:RA ka:PB de:RA de:PB release:Ra226']);
  for (const id of ['np', 'radium', 'fracture']) {
    const c = C.example(id), before = V.inputs(c), wrong = [];
    for (const inp of before) {
      if (V.isFactor(inp)) continue;
      const x = inp.key === 'eps' ? 0.3 : inp.base > 0 ? 1.5 * inp.base : 0.25, after = V.inputs(V.withValues(c, { [inp.key]: x }));
      const moved = after.filter((i, q) => !alike(i.base, before[q].base)).map((i) => i.key).filter((key) => key !== inp.key && !(['tw', 'F', 'aw'].includes(inp.key) && ['F', 'aw'].includes(key)));   // F = tw·aw
      if (!alike(after.find((i) => i.key === inp.key).base, x) || moved.length) wrong.push([inp.key, moved]);
    }
    same(`every input of ${id} can be set, and moves no other`, wrong, []);
  }
  const at = (values) => { const q = C.modelInput(V.withValues(k, values)).input; return [q.params.tw, q.params.Pe, q.params.aw * q.params.tw]; };
  const F = C.fFactor(k), { tw, Pe } = k.params;
  same('F given: tw stays', at({ F: 5e4 }), [tw, Pe, 5e4]);
  same('tw and F given, in either order', [at({ F: 5e4, tw: 50 }), at({ tw: 50, F: 5e4 })], [[50, Pe, 5e4], [50, Pe, 5e4]]);
  same('F given where the case has aw', C.modelInput(V.withValues(C.example('single'), { F: 5e4 })).input.params.aw, 625);
  same('aw given with tw: F follows', at({ aw: 700, tw: 50 }), [50, Pe, 35000]);
  same('a tube three times as long', at({ length: 3 }), [3 * tw, 3 * Pe, 3 * F]);
  same('every Kd by a factor, and an element\'s own', [V.withValues(k, { 'kd*': 10 }).nuclides.map((n) => n.kd), V.withValues(k, { 'kd:NP': 7 }).nuclides.filter((n) => n.kd === 7).map((n) => n.name)], [k.nuclides.map((n) => n.kd * 10), ['Np237']]);
  const both = (a, b) => [V.withValues(k, { ...a, ...b }), V.withValues(k, { ...b, ...a })].map((q) => [q.nuclides.map((n) => n.kd), q.series.Am241[0][1], q.series.Np237[0][1], q.params.tw]);
  same('factors act on what is given beside them, in either order', [both({ 'kd*': 10 }, { 'kd:NP': 7 }), both({ 'release*': 2 }, { 'release:Am241': 3 }), both({ length: 3 }, { tw: 50 })], [
    [[10, 70, 1, 5], 0.005, 1e-4, 100], [[1, 0.05, 0.1, 0.5], 0.03, 2e-4, 100], [[1, 0.05, 0.1, 0.5], 0.005, 1e-4, 150]].map((x) => [x, x]));
  const src = k.nuclides.find((n) => n.source).name;
  same('a release by a factor', V.withValues(k, { [`release:${src}`]: 3 }).series[src], k.series[src].map(([t, v]) => [t, 3 * v]));
  check('the case is left as it was', C.same(k, was));
  same('values that cannot be', [['tw', 0], ['Pe', -1], ['x0', 0], ['length', 0], ['eps', 2], ['F', -1], ['de', NaN], ['tw', Infinity], ['F', 0], ['eps', 1]].map(([key, x]) => V.valueError(key, x)), [...new Array(4).fill('it must be above 0'), 'a porosity is 1 at most', 'it must not be below 0', 'it is not a number', 'it is not a number', '', '']);

  // the normal distribution (tabulated values)
  for (const [x, p] of [[0, 0.5], [1, 0.8413447460685429], [1.959963984540054, 0.975], [-3, 1.3498980316300946e-3], [-8, 6.220960574271786e-16]]) below(`Φ(${x})`, V.normalCdf(x) / p - 1, 2e-14);
  for (const [p, x] of [[0.975, 1.959963984540054], [0.05, -1.6448536269514722], [1e-10, -6.361340902404056], [0.02425, -1.9729610513118845]]) below(`Φ⁻¹(${p})`, V.normalQuantile(p) - x, 1e-12);
  let round = 0;
  for (let q = 1; q < 400; q++) round = Math.max(round, Math.abs(V.normalCdf(V.normalQuantile(q / 400)) - q / 400));
  below('Φ of Φ⁻¹', round, 1e-14);

  // the distributions: their middle, and a share below a value that can be worked out
  for (const [family, p, u, x] of [
    ['uniform', [2, 6], 0.25, 3], ['loguniform', [1e4, 1e6], 0.5, 1e5], ['triangular', [0, 1, 4], 0.25, 1], ['triangular', [0, 1, 4], 0.04, 0.4], ['triangular', [0, 1, 4], 0.5, 4 - Math.sqrt(6)], ['triangular', [0, 1, 4], 1 - 0.75 / 4, 4 - Math.sqrt(0.75 / 4 * 12)], ['logtriangular', [1, 10, 100], 0.5, 10], ['lognormal', [3, 0.5], 0.5, 3], ['lognormal', [1, 0.5], 0.975, 10 ** (0.5 * 1.959963984540054)], ['normal', [10, 1], 0.5, 10],
  ]) below(`${family}(${p.join(', ')}) has ${Number(u.toFixed(4))} below ${Number(x.toPrecision(5))}`, V.FAMILIES[family].at(u, ...p) / x - 1, 1e-12);
  check('a normal one with much of it below zero gives nothing below zero', V.draws(500, 1, 'x', true).every((u) => V.FAMILIES.normal.at(u, 1, 2) > 0));
  same('numbers that will not do', [['uniform', [5, 1]], ['uniform', [2, 2]], ['loguniform', [0, 1]], ['triangular', [0, 5, 4]], ['lognormal', [1, 0]], ['lognormal', [0, 1]], ['normal', [1, -1]], ['normal', [0, 1]]].map(([f, p]) => V.FAMILIES[f].error(...p)), ['from and to must be in rising order', 'from and to must be in rising order', 'must be above 0 for a distribution of the logarithm', 'the three must be in rising order', 'σ must be above 0', 'the median must be above 0', 'σ must be above 0', 'the mean must be above 0']);
  same('each starts with numbers it takes, around the value the case has', Object.entries(V.FAMILIES).map(([name, g]) => [name, g.error(...g.start(8)), g.start(8).length === g.of.length, g.at(0.5, ...g.start(8)) > 7 && g.at(0.5, ...g.start(8)) < 9]), Object.keys(V.FAMILIES).map((name) => [name, '', true, true]));

  // the draws
  const n = 2000, u = V.draws(n, 7, 'F', false), l = V.draws(n, 7, 'F', true), mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  same('the same seed gives the same draws', V.draws(n, 7, 'F', false), u);
  same('Latin hypercube: one in each n-th of the range', [...new Set(l.map((x) => Math.floor(x * n)))].length, n);
  check('all between 0 and 1, even', [u, l].every((a) => a.every((x) => x > 0 && x < 1)) && Math.abs(mean(u) - 0.5) < 0.03 && Math.abs(mean(l) - 0.5) < 1e-3, `${mean(u)}, ${mean(l)}`);
  const against = (a, b) => { const p = mean(a), q = mean(b); let ab = 0, aa = 0, bb = 0; for (let i = 0; i < n; i++) { ab += (a[i] - p) * (b[i] - q); aa += (a[i] - p) ** 2; bb += (b[i] - q) ** 2; } return Math.abs(ab / Math.sqrt(aa * bb)); };
  const inCell = l.map((x) => (x * n) % 1);
  check('  anywhere in it, not in its middle', Math.min(...inCell) < 0.01 && Math.max(...inCell) > 0.99 && Math.abs(mean(inCell) - 0.5) < 0.03, String(mean(inCell)));
  for (const lhs of [false, true]) {
    const sets = [];
    for (const seed of [0, 1, 2, 3, 4, 5, 6, 12, 21, 102, 201]) for (const name of ['F', 'tw', 'kd:NP', 'kd:PN', 'kd:AM']) sets.push(V.draws(n, seed, name, lhs));
    let most = 0;
    for (let a = 0; a < sets.length; a++) for (let b = 0; b < a; b++) most = Math.max(most, against(sets[a], sets[b]));
    check(`seeds that are alike, and inputs with names that are, have nothing in common${lhs ? ', spread evenly too' : ''}`, most < 5 / Math.sqrt(n), `largest correlation ${most.toFixed(3)}`);
  }

  // what is typed
  same('values', [V.rangeValues('0,1; 1; 10').values, V.rangeValues('1e4..1e6/1').values, V.rangeValues('x').error, V.rangeValues('5..1').error], [[0.1, 1, 10], [1e4, 1e5, 1e6], '“x” is not a number', '“5..1”: a range goes from a value to a larger one']);
  same('  what is wrong is said of values', ['1..10/0', '1..1e9/1000', ''].map((s) => V.rangeValues(s).error), ['“1..10/0”: the number after the stroke is values per decade', '“1..1e9/1000” is more than 500 values', 'no values']);
  const from = (key, base, kind) => V.startRange({ key, base, kind });
  same('a range to start from, around what the case has or, where that is 0 or infinite, a usual one', [from('F', 41234.5), from('eps', 0.3), from('eps', 0.01), from('x0', Infinity), from('kd:NP', 0, 'Kd'), from('ka:NP', 0, 'Ka'), from('Pe', Infinity), from('de', 0)], ['4120..412000/4'.replace('412000', '4.12e5'), '0.06..1/4', '0.002..0.05/4', '0.01..10/3', '1e-4..1/2', '1e-4..1e-2/3', '2..50/4', '']);
  same('a range to start from is one that can be read', list.map((i) => V.startRange(i)).filter(Boolean).every((s) => V.rangeValues(s).values.length > 3), true);
  const odd = V.plan({ kind: 'x', each: { by: 0.5, off: 'a' }, random: { n: 1e9, seed: -4, rows: [{ input: 'F', family: 'none' }, 5, null, { input: 'F', family: 'uniform', p: [1, 'x'] }] }, table: { text: 5, use: [1, 'tw'] } });
  same('a study from anything', [odd.kind, odd.each, odd.random.n, odd.random.seed, odd.random.rows, odd.table], ['range', { by: 2, off: [] }, V.MAX_RUNS, 0, [{ input: 'F', family: 'uniform', p: [1, NaN] }], { text: '', use: ['', 'tw'] }]);

  const study = { kind: 'random', range: { input: 'tw', values: '1 2' }, each: { by: 3, off: ['tw'] }, random: { n: 50, seed: 9, lhs: false, rows: [{ input: 'F', family: 'normal', p: [1, 2] }] }, table: { text: 'a b', use: ['tw', ''] } };
  same('one with everything set stays as it is', V.plan(study), study);

  // a table of tubes
  for (const [h, key, log, unit] of [['tw (a)', 'tw', false, 'a'], ['F (a/m)', 'F', false, 'a/m'], ['log10 F', 'F', true, ''], ['log10(tw) (a)', 'tw', true, 'a'], ['logF', 'F', true, ''], ['Kd_Np237 (L/kg)', 'kd:NP', false, 'L/kg'], ['KDR_NP', 'kd:NP', false, ''], ['log Kd_Np (m3/kg)', 'kd:NP', true, 'm3/kg'], ['weight', 'weight', false, ''], ['vikt', 'weight', false, ''], ['tube', 'name', false, ''], ['foo', '', false, ''], ['Kd_Xx', '', false, ''],
    ['Pe', 'Pe', false, ''], ['F-factor', 'F', false, ''], ['aw (1/m)', 'aw', false, '1/m'], ['porosity', 'eps', false, ''], ['eps', 'eps', false, ''], ['x0 (m)', 'x0', false, 'm'], ['density (kg/m3)', 'rho', false, 'kg/m3'], ['De (m2/s)', 'de', false, 'm2/s'], ['Ka_Np (m)', 'ka:NP', false, 'm'], ['release', 'release*', false, ''], ['length factor', 'length', false, '']]) same(`the column “${h}”`, V.columnIs(h, list), { key, log, unit });
  const ofEach = V.inputs(C.example('radium')), ofOne = V.inputs(C.example('single'));
  same('columns of cases that lack an input, or have one release', [V.columnIs('De (m2/a)', ofEach).key, V.columnIs('De_Ra (m2/a)', ofEach).key, V.columnIs('De_Ra', ofOne).key, V.columnIs('release', ofOne).key], ['', 'de:RA', '', 'release:I129']);
  const tubes = V.jobs(k, V.plan({ kind: 'table', table: { text: 'tube;tw (a);log10 F;Kd_Np (mL/g);vikt\nA;50;4,5;0;1\nB;1 000;5,2;0,1;2\nC;-1;5;0;1\n' } }));
  same('tubes read: units, logarithms, weights, a travel time below zero', [tubes.error, tubes.jobs.map((j) => [j.label, j.weight, j.values]), tubes.notes], ['', [['A', 1, { tw: 50, F: 10 ** 4.5, 'kd:NP': 0 }], ['B', 2, { tw: 1000, F: 10 ** 5.2, 'kd:NP': 1e-4 }], ['C', 1, { tw: -1, F: 1e5, 'kd:NP': 0 }]], ['One tube has a travel time below 0: nothing comes out of it.']]);
  same('a tube with a travel time below zero is run as one', tubes.jobs[2].input.params.tw, -1);
  const table3 = (text, use) => V.jobs(k, V.plan({ kind: 'table', table: { text, use } }));
  same('what the page has chosen for the columns counts, for a table of as many', [table3('tw F\n10 1e5', ['Pe', '']).jobs[0].values, table3('tw F\n10 1e5', ['Pe']).jobs[0].values], [{ Pe: 10 }, { tw: 10, F: 1e5 }]);
  same('two columns for one input: the first is it', V.readTubes('tw;time;F\n1;2;3', k, null).columns.map((c) => c.key), ['tw', '', 'F']);
  same('  chosen twice, it is said', table3('a b\n1 2', ['tw', 'tw']).error, 'Two columns are tw, the travel time.');
  same('names, or numbers where there are none', [table3('name tw\nA 1\nB 2').jobs.map((j) => j.label), table3('tw\n1\n2').jobs.map((j) => j.label)], [['A', 'B'], ['row 1', 'row 2']]);
  const rows10001 = table3(`tw\n${Array.from({ length: V.MAX_RUNS + 1 }, (_, q) => q + 1).join('\n')}`);
  same('more rows than can be run', [rows10001.jobs.length, rows10001.notes], [10000, ['The table has 10,001 rows; the first 10,000 are run.']]);
  const errors = [
    [{ kind: 'table' }, 'Paste or open a table with one row per stream tube: a heading such as “tw (a), F (a/m)” and the numbers under it.'], [{ kind: 'table', table: { text: 'F aw\n1 2' } }, 'F and aw are both in the table, but F = tw·aw: use one of them.'], [{ kind: 'table', table: { text: 'tw weight\n1 -1' } }, 'Line 2: the weight is not a number of 0 or more.'],
    [{ kind: 'each', each: { off: list.map((i) => i.key) } }, 'No input is ticked.'], [{ kind: 'random', random: { rows: [{ input: 'kd:XX', family: 'uniform', p: [1, 2] }] } }, 'None of the inputs with a distribution is in this case.'], [{ kind: 'random', random: { rows: [{ input: 'F', family: 'triangular', p: [1, 'x', 3] }] } }, 'F, the F-factor: most likely is not a number.'],
    [{ kind: 'range', range: { input: 'F', values: 'x' } }, 'The values of F, the F-factor: “x” is not a number.'], [{ kind: 'range', range: { input: 'eps', values: '0.5 2' } }, 'ε = 2: a porosity is 1 at most.'], [{ kind: 'random' }, 'Give at least one input a distribution.'],
    [{ kind: 'random', random: { rows: [{ input: 'F', family: 'uniform', p: [5, 1] }] } }, 'F, the F-factor: from and to must be in rising order.'], [{ kind: 'random', random: { rows: [{ input: 'F', family: 'uniform', p: [1, 5] }, { input: 'aw', family: 'uniform', p: [1, 5] }] } }, 'F and aw are both drawn, but F = tw·aw: draw one of them.'],
    [{ kind: 'random', random: { rows: [{ input: 'F', family: 'uniform', p: [1, 5] }, { input: 'F', family: 'uniform', p: [1, 5] }] } }, 'F, the F-factor is drawn twice.'], [{ kind: 'table', table: { text: 'tw F\n100 1e5\n200 x' } }, 'Line 3: “x” in the column F is not a number.'],
    [{ kind: 'table', table: { text: 'a b\n100 1e5' } }, 'No column of the table is an input: choose what each is in the row above the numbers.'], [{ kind: 'table', table: { text: 'tw (m) F\n100 1e5' } }, 'The column “tw (m)”: “m” is not a unit of tw, the travel time.'], [{ kind: 'table', table: { text: 'tw F\n0 1e5' } }, 'Line 2 of the table, tw = 0: it must be above 0.'],
  ];
  for (const [s, want] of errors) same(`refused: ${want}`, V.jobs(k, V.plan(s)).error, want);
  const each = V.jobs(k, V.plan({ kind: 'each', each: { by: 2 } })).jobs;
  const none = C.example('np'); none.nuclides = [];
  same('a case that cannot be run has no study', V.jobs(none, V.plan({})).error, C.modelInput(none).error);
  const plugged = C.example('np'); plugged.params.Pe = Infinity;
  same('nor one with a run that the model cannot make', V.jobs(plugged, V.plan({ range: { input: 'ka:AM', values: '1e-3' } })).error, '0.001 m: Pe = infinity (plug flow) needs the same fracture retardation 1 + Ka aw for every member of a chain: Am241 and Np237 differ. Give a finite Peclet number.');
  same('the runs of a range, with their units', V.jobs(k, V.plan({ range: { input: 'x0', values: '1 20' } })).jobs.map((j) => [j.label, j.values, j.input.params.x0]), [['1 m', { x0: 1 }, 1], ['20 m', { x0: 20 }, 20]]);
  const wide = C.example('u'); wide.params.eps = 0.6; wide.nuclides[3].kd = 0;
  const updown = V.jobs(wide, V.plan({ kind: 'each', each: { by: 3, off: ['tw', 'Pe'] } })).jobs;
  same('  what is off, 0 or infinite is not in it; a porosity stops at 1', [updown.map((j) => Object.keys(j.values)[0]).filter((x, q, a) => a.indexOf(x) === q), updown.filter((j) => 'eps' in j.values).map((j) => j.values.eps)], [['F', 'eps', 'de', 'rho', 'kd:U2', 'kd:TH'], [0.6 / 3, 1]]);
  const drawn = (o) => V.jobs(k, V.plan({ kind: 'random', random: { n: 40, seed: 3, rows: [{ input: 'F', family: 'uniform', p: [0, 1] }, { input: 'eps', family: 'uniform', p: [0.5, 1.5] }], ...o } }));
  same('random runs: the seed\'s draws, spread evenly or not; a porosity stops at 1', [{}, { lhs: false }, { seed: 4 }].map((o) => { const j = drawn(o).jobs; return [j.length, alike(j.map((q) => q.values.F), V.draws(40, o.seed || 3, 'F', o.lhs !== false)), Math.max(...j.map((q) => q.values.eps))]; }), [[40, true, 1], [40, true, 1], [40, true, 1]]);
  same('an input that is not in the case is left out, and that is said', drawn({ rows: [{ input: 'F', family: 'uniform', p: [0, 1] }, { input: 'kd:XX', family: 'uniform', p: [1, 2] }] }).notes, ['kd:XX is not an input of this case; left out.']);
  same('each input down and up, not F and aw both', [each.length % 2, each.some((j) => 'aw' in j.values), each.filter((j) => 'F' in j.values).map((j) => j.values.F)], [0, false, [F / 2, F * 2]]);

  // figures of many runs
  const spread = [15, 20, 35, 40, 50], rank = (v, w, ps) => ps.map((p) => V.percentile(V.standing(v, w), p));
  same('percentiles as a spreadsheet has them', rank(spread, null, [0, 0.05, 0.3, 0.4, 0.5, 1]), [15, 16, 23, 29, 35, 50]);
  same('with weights that are the same: the same', rank(spread, [3, 3, 3, 3, 3], [0.05, 0.3, 0.4]), [16, 23, 29]);
  same('the middle one weighing twice as much, and the first', [rank([1, 2, 3], [1, 2, 1], [0.5, 0.25]), rank([3, 1, 2], [1, 2, 1], [0.5])], [[2, 1.5], [1.8]]);
  same('one that weighs nothing is not there', rank([1, 99, 2, 3], [1, 0, 1, 1], [0, 0.5, 1]), [1, 2, 3]);
  const all = V.summary([1, 2, 3, 4, NaN], null, [0.5]), heavy = V.summary([1, 3], [3, 1], [0.5]);
  same('the mean and the standard deviation, one that failed left out', [all.n, all.mean, all.sd, all.p, V.summary([NaN], null, [0.5])], [4, 2.5, Math.sqrt(5 / 3), [2.5], null]);
  same('by weight', [heavy.mean, heavy.sd, heavy.min, heavy.max, V.summary([1, 99, 3], [1, 0, 1], []).n], [1.5, Math.sqrt((3 * 0.25 + 2.25) / 4 * 2), 1, 3, 2]);
  const b = V.bands([[1, 5], [2, 5], [3, 8]], [0.5], null);
  same('time by time', [Array.from(b.mean), Array.from(b.p[0])], [[2, 6], [2, 5]]);
  const bw = V.bands([[1, 5], [2, 5], [3, 8]], [0.5], [1, 0, 3]);
  same('  by weight', [Array.from(bw.mean), Array.from(bw.p[0])], [[2.5, 7.25], [V.percentile(V.standing([1, 3], [1, 3]), 0.5), V.percentile(V.standing([5, 8], [1, 3]), 0.5)]]);
  same('added, by weight', Array.from(V.weighted([[1, 2], [10, 20]], [2, 0.5])), [7, 14]);
  same('rank correlation: rising, falling, ties, nothing', [V.correlation([1, 2, 3], [1, 8, 27]), V.correlation([1, 2, 3], [3, 2, 1]), V.correlation([1, 2, 2, 3], [1, 2, 2, 3]), V.correlation([1, 1, 1], [1, 2, 3])], [1, -1, 1, NaN]);
  below('  and one worked out by hand: 1 − 6·2/(5·24)', V.correlation([1, 2, 3, 4, 5], [2, 1, 3, 4, 5]) - 0.9, 1e-15);

  // what is read off a run, against the run done in full
  const f = [null, 1e-12, 2e-12, 3e-12]; k.nuclides.forEach((q, i) => { q.factor = f[i]; });
  const R = np(), grid = V.lattice(k), L = M.runLean(R.input, { times: grid, factors: f, t: 5e4 }), units = ['mol', 'bq', 'sv'], worst = (a, b) => Math.max(...a.map((x, i) => (x === b[i] || (Number.isNaN(x) && Number.isNaN(b[i])) ? 0 : Math.abs(x / b[i] - 1))));
  check('the times of a study reach from before anything comes out to after all has', DATA.EXAMPLES.every((e) => { const c = C.example(e.id), g = V.lattice(c), r = M.run(C.modelInput(c).input); return g[0] < r.times[0] && (g[g.length - 1] > r.times[r.times.length - 1] || g[g.length - 1] >= 0.999e12); }));
  for (const unit of units) {
    const x = (what, of, t = 5e4) => V.figure(L, k.nuclides, { what, of, unit, t }), sc = R.names.map((_, i) => Q.scale(R, i, unit, f) || 0), of = R.names.map((_, i) => i), sums = unit === 'mol' ? NaN : 0;
    below(`in ${Q.UNITS[unit].rate}: each nuclide's highest, its time, the amount and the release at a time`, Math.max(worst(of.map((i) => x('peak', i)), R.peaks.map((p, i) => p.rate * sc[i])), worst(of.map((i) => x('when', i)), R.peaks.map((p) => p.t)), worst(of.map((i) => x('released', i)), Q.figures(R).map((q, i) => q.released * sc[i])), worst(of.map((i) => x('at', i)), of.map((i) => Q.valueAt(R, i, 5e4) * sc[i]))), 2e-4);
    if (!Number.isNaN(sums)) { const p = Q.totalPeak(R, unit, f); below('  and of the sum of all', Math.max(worst([x('peak', 'sum')], [p.rate]), 1e-3 * worst([x('when', 'sum')], [p.t]), worst([x('released', 'sum')], [Q.figures(R).reduce((s, q, i) => s + q.released * sc[i], 0)]), worst([x('at', 'sum')], [Q.totalAt(R, 5e4, unit, f)])), 2e-4); }
    const step = Math.floor(grid.length / 2), curves = [...of, 'sum'].map((i) => V.curve(L, k.nuclides, i, unit)[step]);
    below('  the curves', worst(curves, [...of.map((i) => Q.valueAt(R, i, grid[step]) * sc[i]), of.reduce((s, i) => s + Q.valueAt(R, i, grid[step]) * sc[i], 0)]), 1e-9);
  }
  same('a run that failed, or was not asked for that time, has no figure', [V.figure({ error: 'x' }, k.nuclides, { what: 'peak', of: 0, unit: 'mol' }), V.figure(L, k.nuclides, { what: 'at', of: 0, unit: 'mol', t: 1 })], [NaN, NaN]);
  same('a list in words', [V.listed(['a']), V.listed(['a', 'b', 'c']), V.listed(['a', 'b', 'c', 'd'], 2), V.listed([])], ['a', 'a, b and c', 'a, b and 2 more', '']);

  // a study whose answer is known: without a matrix's hold, the release of a long constant source is what enters
  const plain = C.example('single'), st = V.jobs(plain, V.plan({ kind: 'range', range: { input: 'release:I129', values: '1 2 5' } })), lattice = V.lattice(plain);
  const runs = st.jobs.map((j) => M.runLean(j.input, { times: lattice, factors: [2e-10] })), look = { what: 'peak', of: 0, unit: 'mol' };
  same('a release two and five times as large gives as much more out', runs.map((r) => Number((V.figure(r, plain.nuclides, look) / V.figure(runs[0], plain.nuclides, look)).toPrecision(12))), [1, 2, 5]);
  const table = V.rows({ jobs: st.jobs, runs, nuclides: plain.nuclides, inputs: V.inputs(plain) }, 'mol'), bare = V.rows({ jobs: st.jobs, runs, nuclides: plain.nuclides, inputs: V.inputs(plain) }, 'sv');
  same('in Sv/a, without a factor, there are no figures', bare.head, ['run', 'the release of I129, by a factor (×)']);
  const mixed = V.rows({ jobs: [{ label: 'A', values: { tw: 5 }, weight: 1 }, { label: 'B', values: { Pe: 6 }, weight: 2 }, { label: 'C', values: {}, weight: 1 }], runs: [L, { error: 'it failed' }], nuclides: k.nuclides, inputs: list }, 'sv');
  same('a table of runs that vary different inputs: the case\'s value where one is not varied, the weights, the nuclides with a factor, the sum, what failed', [mixed.head.slice(0, 5), mixed.head.slice(-2), mixed.rows.map((r) => r.slice(0, 4)), mixed.rows[0].slice(-2), mixed.rows[1][4], mixed.rows[2][4], mixed.rows[0].length], [
    ['run', 'tw, the travel time (a)', 'Pe, the Peclet number', 'weight', 'peak Np237 (Sv/a)'], ['peak of the sum (Sv/a)', 'peak of the sum at (a)'], [['A', 5, 10, 1], ['B', 100, 6, 2], ['C', 100, 10, 1]], [L.sum.sv.rate, L.sum.sv.t], 'it failed', 'not run', mixed.head.length]);
  same('its table: a row a run, a cell a heading', [table.rows.length, table.rows.every((r) => r.length === table.head.length), table.rows.map((r) => r[1])], [3, true, [1, 2, 5]]);
};

/* ======================================================================
   A nuclide's chain in the site's decay data
   ====================================================================== */
PARTS.decay = () => {
  const decaydata = new Function(`${fs.readFileSync(path.join(__dirname, '..', '..', 'resources', 'js', 'rndecaydata.js'), 'utf8')};return decaydata;`)();   // a script that defines one
  const index = DATA.indexOf(decaydata), chain = (n, shortest = 1) => { const c = DATA.chain(index, n, shortest); return c && `${c.rows.map((r) => r.name).join('>')}|${c.end}`; };
  for (const [name, want] of [
    ['U-238', 'U238>U234>Th230>Ra226>Pb210|Pb206'], ['Cm245', 'Cm245>Pu241>Am241>Np237>U233>Th229|Bi209'], ['Am242m', 'Am242m>Pu238>U234>Th230>Ra226>Pb210|Pb206'], ['U235', 'U235>Pa231>Ac227|Pb207'], ['Th232', 'Th232>Ra228>Th228|Pb208'], ['Sr90', 'Sr90|Zr90'], ['be10', 'Be10|B10'],
  ]) same(`the chain of ${name}, a year at least`, chain(name), want);
  same('members of a day at least', chain('Ra226', 0.003), 'Ra226>Rn222>Pb210>Bi210>Po210|Pb206');
  same('a stable one is alone; one there is none of', [chain('Pb206'), chain('Xx99')], ['Pb206|null', null]);
  const cm = DATA.chain(index, 'Cm248', 1);
  same('a branch that is left out is said', cm.notes, ['Of Cm248, 8.39 % fissions: here all of it becomes Pu244.', 'Of Pu244, 0.121 % fissions: here all of it becomes Pu240.']);
  same('most of it fissions: the chain goes on with the rest', [chain('Cm250').slice(0, 24), DATA.chain(index, 'Cm250', 1).notes], ['Cm250>Cm246>Pu242>U238>U', ['Of Cm250, 74 % fissions and 8 % becomes Bk250: here all of it becomes Cm246.']]);
  same('one that lives shorter than what is left out is first all the same', chain('Rn222'), 'Rn222>Pb210|Pb206');
  below('its half-lives are the data\'s, in years: Am241\'s', DATA.chain(index, 'Pu241', 1).rows[1].thalf / 432.2 - 1, 1e-6);
  for (const p of DATA.PRESETS.filter((q) => q.chain)) { const got = DATA.chain(index, p.chain[0], 0.3).rows.map((r) => r.name); check(`the ready-made chain ${p.id} is in the data, in that order`, p.chain.every((n, i) => got.includes(n) && (!i || got.indexOf(n) > got.indexOf(p.chain[i - 1]))), got.join('>')); }
};

(async () => {
  for (const name of only.length ? only : Object.keys(PARTS)) {
    if (!PARTS[name]) { console.log(`No part called ${name}. There are: ${Object.keys(PARTS).join(', ')}`); process.exitCode = 2; return; }
    const before = checks, bad = failures.length;
    if (verbose) console.log(`\n--- ${name} ---`);
    try { await PARTS[name](); } catch (e) { check(`${name} went to its end`, false, e.stack.split('\n').slice(0, 3).join(' ')); }
    console.log(`${name}: ${checks - before - (failures.length - bad)} of ${checks - before}`);
  }
  console.log(`\n${checks - failures.length} of ${checks} checks passed${failures.length ? `; FAILED: ${failures.join('; ')}` : ''}.`);
  process.exitCode = failures.length ? 1 : 0;
})();
