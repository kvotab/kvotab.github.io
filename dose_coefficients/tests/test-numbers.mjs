#!/usr/bin/env node
/*
  dose_coefficients.html: typed numbers, units, the arithmetic of an intake
  (numbers.js) and the source regions in words (region-names.js), in Node.

      node dose_coefficients/tests/test-numbers.mjs [--verbose]

    - what is typed is read as people write it, and what is no number is none
    - a number is written plainly where that is short, and is read back
    - an amount is in the unit in which it is between 1 and 1000
    - the dose of an intake or a stay, and the intake or concentration that
      gives a dose, undo one another
    - every source region that either system has a dose coefficient or a
      number of transformations for has words, and they are not twice the same

  Exit status is 0 when every check passes.
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JS = path.resolve(HERE, '../js'), DATA = path.resolve(HERE, '../data');
const VERBOSE = process.argv.includes('--verbose');
const { readNumber, plain, UNITS, unitSize, unitFor, doseOrAmount } = await import(path.join(JS, 'numbers.js'));
const { regionName, regionCoded } = await import(path.join(JS, 'region-names.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok && !VERBOSE || !detail ? '' : `: ${detail}`}`);
  if (!ok) failures.push(label);
}
const same = (a, b) => Object.is(a, b) || Math.abs(a - b) <= 1e-12 * Math.abs(b);
const reads = (label, pairs) => { const bad = pairs.filter(([text, v]) => !same(readNumber(text), v)); check(label, !bad.length, bad.map(([t, v]) => `“${t}” read as ${readNumber(t)}, not ${v}`).join('; ')); };

/* ---- read ------------------------------------------------------------------------ */
reads('a number as it is written: whole, with a point, with a sign', [['0', 0], ['7', 7], ['1200', 1200], ['0.25', 0.25], ['.5', 0.5], ['5.', 5], ['-3', -3], ['+4.5', 4.5], ['  12  ', 12]]);
reads('a comma is a decimal mark, one comma always', [['1,5', 1.5], ['0,02', 0.02], ['1,500', 1.5], ['12,500', 12.5], [',5', 0.5], ['-0,1', -0.1]]);
reads('marks that can only part thousands part them', [['1,000,000', 1e6], ['1.000.000', 1e6], ['12,500.5', 12500.5], ['12.500,5', 12500.5], ['1,234,567.89', 1234567.89], ['1.234.567,89', 1234567.89], ['1 200', 1200], ['1\u00a0200\u202f000', 1.2e6], ['1\u2009000', 1000], ["1'200'000", 1.2e6]]);
reads('a power of ten, as E or written out', [['3E4', 3e4], ['3e-8', 3e-8], ['3.7E+04', 3.7e4], ['3,7e4', 3.7e4], ['3 × 10^-8', 3e-8], ['3×10⁻⁸', 3e-8], ['3.7 · 10⁴', 3.7e4], ['3.7x10^4', 3.7e4], ['3.7*10^4', 3.7e4], ['10^6', 1e6], ['10⁻³', 1e-3], ['-10^3', -1000], ['2,5 × 10⁺²', 250], ['3 × 10−8', NaN], ['3 × 10^−8', 3e-8], ['1E3 × 10^2', 1e5]]);
reads('print’s minus and dash are a minus', [['−5', -5], ['–5', -5], ['3E−8', 3e-8], ['1.5e–3', 1.5e-3]]);
reads('what is no number is none', [['', NaN], ['   ', NaN], ['abc', NaN], ['12a', NaN], ['1 kBq', NaN], ['1.2.3', NaN], ['1,2,3', NaN], ['12,34,567', NaN], ['--1', NaN], ['1e', NaN], ['e5', NaN], ['1e1000', NaN], ['Infinity', NaN], ['0x10', NaN], ['1/2', NaN], ['.', NaN], [',', NaN], ['10^', NaN], ['5 10^3', NaN]]);
check('nothing at all is no number, and a number given as one is itself', Number.isNaN(readNumber(null)) && Number.isNaN(readNumber(undefined)) && readNumber(1200) === 1200 && readNumber(3e-8) === 3e-8);

/* ---- written ----------------------------------------------------------------------- */
{
  const texts = [[0, '0'], [1, '1.00'], [12.345, '12.3'], [123.45, '123'], [9.996, '10.0'], [0.09996, '0.100'], [999.6, '1000'], [1234.5, '1230'], [99949, '99900'], [99999, '100000'], [1e5, '1.00E+05'], [123456, '1.23E+05'], [0.5, '0.500'], [0.01234, '0.0123'], [0.001, '0.00100'], [0.00099, '9.90E-04'], [1.3e-8, '1.30E-08'], [-0.5, '-0.500'], [NaN, '–'], [Infinity, '–']];
  const bad = texts.filter(([v, t]) => plain(v, 3) !== t);
  check('a number to three figures is written plainly where that is short, with a power of ten where it is not', !bad.length, bad.map(([v, t]) => `${v} as ${plain(v, 3)}, not ${t}`).join('; '));
  check('to as many figures as are asked for', plain(0.123456, 2) === '0.12' && plain(0.123456, 5) === '0.12346' && plain(1.23456e-7, 4) === '1.235E-07' && plain(3, 1) === '3');
  const back = [];
  for (let k = -14; k < 14; k++) for (const m of [1, 1.005, 2.345, 9.994, 9.996]) for (const d of [2, 3, 4]) { const v = m * 10 ** k, r = readNumber(plain(v, d)); if (Math.abs(r / v - 1) > 0.5 * 10 ** (1 - d) * (1 + 1e-9)) back.push([v, d, plain(v, d)]); }
  check('what is written is read back, to the figures written', !back.length, JSON.stringify(back.slice(0, 3)));
}

/* ---- units --------------------------------------------------------------------------- */
{
  const of = (kind, v) => unitFor(kind, [v])[0];
  check('a dose is in the unit in which it is between 1 and 1000', of('dose', 1.3e-5) === 'µSv' && of('dose', 1e-3) === 'mSv' && of('dose', 0.999e-3) === 'µSv' && of('dose', 2) === 'Sv' && of('dose', 5e-14) === 'pSv' && of('dose', 3e-9) === 'nSv');
  check('and an activity', of('activity', 3.7e4) === 'kBq' && of('activity', 1) === 'Bq' && of('activity', 0.5) === 'mBq' && of('activity', 5e15) === 'TBq' && of('activity', 1e6) === 'MBq');
  check('several are in the unit of the largest; none, or nought, in the plain one', unitFor('activity', [NaN, 5, 2e4])[0] === 'kBq' && unitFor('activity', [])[0] === 'Bq' && unitFor('dose', [0])[0] === 'Sv' && unitFor('activity', [NaN])[0] === 'Bq');
  check('the units grow, each by its name’s size', Object.values(UNITS).every((l) => l.every(([, f], i) => !i || f > l[i - 1][1])) && unitSize('dose', 'mSv') === 1e-3 && unitSize('activity', 'MBq') === 1e6 && unitSize('time', 'hours') === 3600 && unitSize('time', 'years') === 365.25 * 86400 && unitSize('dose', 'rem') === 1);
}

/* ---- the dose of an intake, the intake of a dose -------------------------------------- */
{
  const e = [2.2e-8, 1.7e-8, 1.3e-8, 0, NaN];
  const doses = doseOrAmount('dose', 5000, e), amounts = doseOrAmount('amount', 1e-3, e);
  check('the dose of an intake is e times it, at every age', same(doses[0], 1.1e-4) && same(doses[2], 6.5e-5) && doses[3] === 0 && Number.isNaN(doses[4]), String(doses));
  check('the intake that gives a dose gives it; where e is nought none does', amounts.slice(0, 3).every((a, i) => same(a * e[i], 1e-3)) && Number.isNaN(amounts[3]) && Number.isNaN(amounts[4]), String(amounts));
  const rate = [2.5e-14, 1.1e-14], hours = 100 * 3600;
  check('a stay: e times the concentration times its length, and back', same(doseOrAmount('dose', 1000, rate, hours)[0], 2.5e-14 * 1000 * hours) && doseOrAmount('amount', 1e-3, rate, hours).every((c, i) => same(c * rate[i] * hours, 1e-3)));
  check('no number typed is no answer', doseOrAmount('dose', NaN, e).every(Number.isNaN) && doseOrAmount('amount', NaN, e).every(Number.isNaN));
}

/* ---- the source regions in words --------------------------------------------------------- */
{
  const io = { json: async (p) => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8')), bin: async (p) => { const b = fs.readFileSync(path.join(DATA, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } };
  const { loadSystem } = await import(path.join(JS, 'data.js'));
  const R = await import(path.join(JS, 'regions.js'));
  const D = { 60: await loadSystem('60', io), 103: await loadSystem('103', io) };
  // Every source region of the specific absorbed fractions, and every region that a compartment of a model is given.
  const codes = new Map();
  const add = (sys, list) => { for (const c of list) if (typeof c === 'string') { if (!codes.has(c)) codes.set(c, new Set()); codes.get(c).add(sys); } };
  const found = { 60: 0, 103: 0 };
  for (const [sys, d] of Object.entries(D)) {
    const lists = [];
    const look = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 3 || ArrayBuffer.isView(o)) return;
      for (const [k, v] of Object.entries(o)) {
        if (/^sources?$|sourceNames|^regions$/i.test(k) && Array.isArray(v) && v.every((x) => typeof x === 'string')) lists.push(v);
        else if (!Array.isArray(v)) look(v, depth + 1);
      }
    };
    look(d, 0);
    for (const l of lists) add(sys, l);
    found[sys] = lists.length;
  }
  for (const v of Object.values(R)) if (Array.isArray(v) && v.every((x) => typeof x === 'string')) add('regions.js', v);
  const nameless = [...codes.keys()].filter((c) => /[-_\d]/.test(c) && !regionCoded(c));
  check(`every source region of the two systems’ dose data has words for its code (${codes.size} codes)`, found[60] > 0 && found[103] > 0 && codes.size > 60 && !nameless.length, `${JSON.stringify(found)} ${codes.size}; ${nameless.join(', ')}`);
  for (const sys of ['60', '103']) {
    const mine = [...codes].filter(([, s]) => s.has(sys)).map(([c]) => c), names = mine.map(regionName), twice = names.filter((n, i) => names.indexOf(n) !== i);
    check(`and no two regions of the ICRP ${sys} system have the same`, mine.length > 20 && !twice.length, `${mine.length}: ${twice.join(', ')}`);
  }
  check('a region that is its own name is not said twice, one the lists do not have is as it is written', regionName('Liver') === 'Liver' && !regionCoded('Liver') && regionCoded('St-cont') && regionName('St-cont') === 'Stomach contents' && regionName('Elsewhere-7') === 'Elsewhere-7' && !regionCoded('Elsewhere-7') && regionName('constructor') === 'constructor' && regionName(undefined) === '');
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(`failed: ${failures.join('; ')}`); process.exitCode = 1; }
