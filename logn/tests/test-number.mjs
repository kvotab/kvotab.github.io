/* ==========================================================================
   logn/js/logn-number.js, numbers as people type them

       node logn/tests/test-number.mjs

   What a field's text is read as, the step of an arrow key, what the commas
   of a pasted list are, and what a pasted data set comes to with what is
   left out of it. Each expected value is written here by hand; and numbers
   made at random, written the ways people write them, are read back.

   It needs nothing but Node.
   ========================================================================== */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const page = vm.createContext({});
vm.runInContext(readFileSync(file('../js/logn-number.js'), 'utf8'), page, { filename: 'logn-number.js' });
const N = page.LognNumber;

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
}
const same = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}, not ${JSON.stringify(want)}`);

/* ---- One number ---------------------------------------------------------- */

const NBSP = '\u00a0', THIN = '\u2009', NARROW = '\u202f';
for (const [text, want, kind] of [
  ['0.5', 0.5], ['0,5', 0.5], ['1,5', 1.5], ['.5', 0.5], [',5', 0.5], ['5.', 5], ['5,', 5], ['12', 12], ['-3', -3], ['+3', 3],
  ['  7 ', 7], ['0', 0], ['-0,25', -0.25], ['1e3', 1000], ['1E3', 1000], ['6,21E1', 62.1], ['2.5e-3', 0.0025], ['1e+2', 100], ['1 e 3', null],
  /* a real minus sign, an en dash */
  ['−2,5', -2.5], ['–2.5', -2.5], ['3e−5', 3e-5],
  /* powers of ten */
  ['3×10^5', 3e5], ['3 × 10^5', 3e5], ['3x10^-5', 3e-5], ['3*10^5', 3e5], ['3·10^5', 3e5], ['3⋅10⁻⁵', 3e-5], ['2,5×10⁻³', 0.0025],
  ['10^4', 1e4], ['10⁻⁴', 1e-4], ['-10^2', -100], ['3×10^(−5)', 3e-5], ['3×10^{5}', null], ['3×5', null],
  /* thousands */
  ['1 000', 1000], [`1${NBSP}000${NBSP}000`, 1e6], [`12${NARROW}345,6`, 12345.6], [`1${THIN}234.5`, 1234.5], ["1'234.5", 1234.5], ['1’234’567', 1234567],
  ['1,234', 1.234], ['1.234', 1.234], ['1,234,567', 1234567], ['1.234.567', 1234567], ['1,234.5', 1234.5], ['1.234,5', 1234.5], ['12,345,678.9', 12345678.9],
  /* not numbers, whatever follows */
  ['1 2', null], ['1 00', null], ['1,2,3', null], ['1.2.3', null], ['1,23,456', null], ['1,2.3', null], ['abc', null], ['5 mg', null], ['1/3', null],
  ['Infinity', null], ['NaN', null], ['1e999', null], ['--1', null], ['1-2', null], ['0x10', null], ['<0.1', null], ['1e5.5', null], ['1 000 00', null],
  ['10,00,000', null], ['e5', null], ['0b1', null],
  /* nor where the thousands are not in threes from the first digit, or go on after the decimal mark */
  ['1234 567', null], ['1 234,5 6', null], ["1 234.5'6", null],
  /* percent signs where they mean something */
  ['95 %', 95, 'percent'], ['97,5%', 97.5, 'percent'], ['30 %', 0.3, 'fraction'], ['30', 30, 'fraction'], ['12.5%', 0.125, 'fraction'], ['95 %', null], ['%', null, 'percent'],
]) {
  const got = N.read(text, kind);
  if (want === null) check(`read "${text}"${kind ? ` as a ${kind}` : ''}: no number`, got.state === 'bad' || (text === '%' && got.state === 'partial'), JSON.stringify(got));
  else check(`read "${text}"${kind ? ` as a ${kind}` : ''} is ${want}`, got.state === 'number' && Object.is(got.value, want), JSON.stringify(got));
}
for (const text of ['', '   ', null, undefined]) check(`read ${JSON.stringify(text)}: empty`, N.read(text).state === 'empty', JSON.stringify(N.read(text)));
for (const text of ['-', '+', '.', ',', '-.', '2e', '2e-', '2E+', '0,5e', '−', '3e−']) {
  check(`read "${text}": on its way`, N.read(text).state === 'partial', JSON.stringify(N.read(text)));
}
/* Every beginning of a number typed left to right is empty, on its way or a
   number: no field turns red for a number not finished yet. */
for (const whole of ['0,125', '-12.5e-3', '1.5E+10', '6,02e23', '−3,5e−2', '1000000', '.05']) {
  const states = [...whole].map((_, i) => N.read(whole.slice(0, i + 1)).state);
  check(`"${whole}" is never refused as it is typed`, states.every((s) => s === 'number' || s === 'partial'), states.join(' '));
}

{
  /* Numbers at random, written the ways people write them, read back. */
  let seed = 5;
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const RAISED = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const bad = [];
  let n = 0;
  for (let k = 0; k < 20000; k++) {
    const v = (random() < 0.3 ? -1 : 1) * Number((10 ** ((random() - 0.5) * 24)).toPrecision(1 + Math.floor(random() * 15)));
    const [m, e] = v.toExponential().split('e');
    const plain = String(v);
    const ways = [plain, plain.replace('.', ','), `${m}e${Number(e)}`, `${m.replace('.', ',')}E${e}`, `${m} × 10^${Number(e)}`,
      `${m.replace('.', ',')}·10${[...String(Number(e))].map((c) => RAISED[c]).join('')}`, plain.replace('-', '−')];
    if (!plain.includes('e')) {
      const [whole, part] = plain.split('.');
      const grouped = (mark, decimal) => whole.replace(/\B(?=(\d{3})+$)/g, mark) + (part ? decimal + part : '');
      ways.push(grouped(' ', ','), grouped(NBSP, '.'));
      /* 1,234 is a little over one: a single group is only read as thousands beside a decimal mark */
      if (part) ways.push(grouped(',', '.'), grouped('.', ','));
    }
    for (const text of ways) {
      n++;
      const got = N.read(text);
      if (got.state !== 'number' || Math.abs(got.value - v) > Math.abs(v) * 1e-15) bad.push([text, v, got]);
    }
  }
  check(`${n} numbers at random, as people write them, are read back`, bad.length === 0, JSON.stringify(bad.slice(0, 4)));
}
for (const [v, want] of [[0.1 + 0.2, '0.3'], [1.6487212707001282, '1.6487212707'], [3, '3'], [1e-7, '1e-7'], [NaN, ''], [Infinity, ''], [2 / 3, '0.666666666667']]) {
  check(`write(${v})`, N.write(v) === want, N.write(v));
}

/* ---- A step of the arrow keys --------------------------------------------- */

for (const [text, up, options, want] of [
  ['1', true, {}, '2'], ['1', false, {}, '0'], ['0', false, {}, '-1'], ['-1', true, {}, '0'], ['0.35', true, {}, '0.36'], ['0,35', true, {}, '0,36'],
  ['0.39', true, {}, '0.40'], ['9.9', true, {}, '10.0'], ['-0.1', true, {}, '0.0'], ['-0,1', false, {}, '-0,2'], ['5', true, { big: true }, '15'],
  ['0.5', true, { big: true }, '1.5'], ['2e3', true, {}, '3e3'], ['2,5e-3', false, {}, '2,4e-3'], ['1E3', true, {}, '2E3'],
  /* a field for what is above 0 never comes to 0 */
  ['1', false, { range: 'positive' }, '0.9'], ['0.1', false, { range: 'positive' }, '0.09'], ['0,1', false, { range: 'positive' }, '0,09'],
  ['2', false, { range: 'positive' }, '1'], ['5', false, { range: 'positive', big: true }, '4.0'], ['1', false, { range: 'positive', big: true }, '0.90'],
  ['1e-3', false, { range: 'positive' }, '0.9e-3'],
  /* nor one for what is at least 1 below it */
  ['1', false, { range: 'atleast1' }, null], ['1.1', false, { range: 'atleast1' }, '1.0'], ['1.5', false, { range: 'atleast1', big: true }, '1.40'],
  /* where the exponent counts: 0.9e1 is 9 */
  ['1e1', false, { range: 'atleast1' }, '0.9e1'],
  /* nor a percentile to 0 or 100 */
  ['99', true, { range: 'percent' }, '99.1'], ['99.9', true, { range: 'percent' }, '99.91'], ['1', false, { range: 'percent' }, '0.9'],
  ['95', true, { range: 'percent' }, '96'], ['95', true, { range: 'percent', big: true }, '96.0'], ['95 %', true, { range: 'percent', kind: 'percent' }, '96 %'], ['99.999', true, { range: 'percent' }, null],
  /* a worked-out number goes to the next of three digits */
  ['1.6487212707', true, {}, '1.65'], ['1.6487212707', false, {}, '1.64'], ['1.65', true, {}, '1.66'], ['123456', true, {}, '124000'],
  ['123456', false, {}, '123000'], ['12.3456', true, { big: true }, '13'], ['-1.6487', true, {}, '-1.64'], ['-1.6487', false, {}, '-1.65'],
  ['0.00123456', true, { range: 'positive' }, '0.00124'], ['10000', false, {}, '9900'], ['10000', true, {}, '10100'],
  /* where there is no number there is no step */
  ['', true, {}, null], ['-', true, {}, null], ['abc', true, {}, null],
]) {
  same(`"${text}" a step ${up ? 'up' : 'down'}${options.big ? ' of ten' : ''}${options.range ? `, ${options.range}` : ''}`, N.step(text, up, options), want);
}
{
  /* Up and then down is where it was; and a step stays within the field. */
  const bad = [];
  for (const range of ['any', 'positive', 'atleast1', 'percent']) {
    for (const text of ['2', '37', '5.5', '12.34', '3,25', '99.5', '1.01', '4e1']) {
      const up = N.step(text, true, { range }), back = up && N.step(up, false, { range });
      if (!up || Math.abs(N.read(back).value - N.read(text).value) > 1e-12) bad.push([range, text, up, back]);
      let t = text;
      for (let k = 0; k < 400 && t; k++) {
        const next = N.step(t, false, { range });
        if (next === null) break;
        const v = N.read(next).value;
        if (!(v < N.read(t).value) || (range !== 'any' && !(v > 0)) || (range === 'atleast1' && v < 1)) { bad.push([range, text, t, next]); break; }
        t = next;
      }
    }
  }
  check('a step up and one down is where it was, and stepping down stays in the field', bad.length === 0, JSON.stringify(bad.slice(0, 4)));
}

/* ---- The commas of a pasted list -------------------------------------------- */

for (const [text, want] of [
  ['1 2 3', null], ['', null], ['1.5 2.5', null],
  ['0,12\n0,35\n1,7', 'decimal'], ['1,5; 2,5; 3', 'decimal'], ['1,5 2,5', 'decimal'], ['0,3', 'decimal'], ['<0,1 0,4 0,9', 'decimal'], ['< 0,1\n5', 'decimal'],
  ['1,5e-3 2,5e-3', 'decimal'], ['12\n0,5', 'decimal'], ['mg/L 0,5 0,7', 'decimal'],
  ['1,2,3', 'separator'], ['1, 2, 3', 'separator'], ['2,3', 'separator'], ['1.5,2.5', 'separator'], ['1,5 2.5', 'separator'], ['4,5;6\n7 8.5', 'separator'],
  ['1,2,', 'separator'], ['a, 2, -3, 0, 4,5;6\n7 x 1e2', 'separator'], ['x,y', 'separator'],
  /* between thousands, where something says that they are no decimal marks: a point, or digits no list has by themselves */
  ['1,234.5 950.2', 'thousands'], ['12,500\n950.5', 'thousands'], ['<1,234.5\n950.5', 'thousands'], ['12,500,000\n3,400', 'thousands'], ['1,234\n2,345', 'decimal'], ['12,500,000', 'separator'],
  ['100,200,300\n400,500,600', 'separator'], ['1,234.5', 'separator'], ['1,234.5 2,5', 'separator'], ['5,100.5', 'separator'],
  ['1.234,5 2.345,6', 'decimal'], ['1.234,5 12', 'decimal'], ['1.234,5 1.5', 'separator'],
]) {
  same(`the commas of ${JSON.stringify(text)}`, N.commaRole(text), want);
}

/* ---- A data set ---------------------------------------------------------------- */

const data = (text, comma) => { const d = N.data(text, comma); return [d.values, d.below, d.comma, d.zero, d.text]; };
same('values by blanks, commas and semicolons', data('2 3, 4;6\n9'), [[2, 3, 4, 6, 9], [], 'separator', [], []]);
same('decimal commas', data('0,12\n0,35\n1,7'), [[0.12, 0.35, 1.7], [], 'decimal', [], []]);
same('the same text with its commas taken as separators', data('0,12\n0,35\n1,7', 'separator'), [[12, 35, 1, 7], [], 'separator', ['0', '0'], []]);
same('two numbers taken as one, on request', data('2,3', 'decimal'), [[2.3], [], 'decimal', [], []]);
same('no comma, nothing to say of one, whatever was asked', data('2 3', 'decimal'), [[2, 3], [], null, [], []]);
same('what is no value of a lognormal is left out, and named', data('<0.1 0.4 0.9 n.d. 2.2 0 -3 mg/L'), [[0.4, 0.9, 2.2], [0.1], null, ['0', '-3'], ['n.d.', 'mg/L']]);
same('a limit with a blank after its sign', data('< 0,1\n< 0,2 5'), [[5], [0.1, 0.2], 'decimal', [], []]);
same('≤ is a limit too, > is not read', data('≤0.5 >7 3'), [[3], [0.5], null, [], ['>7']]);
same('a limit that is no number', data('<LOD 3 4'), [[3, 4], [], null, [], ['<LOD']]);
same('a limit of 0 limits nothing', data('<0 3 4'), [[3, 4], [], null, ['<0'], []]);
same('exponents, a real minus in one', data('1e-3 2E+2 3e−1 4×10⁻²'), [[0.001, 200, 0.3, 0.04], [], null, [], []]);
same('nothing', data(''), [[], [], null, [], []]);
same('commas between thousands', data('1,234.50\n2,345.60\n987.10'), [[1234.5, 2345.6, 987.1], [], 'thousands', [], []]);
same('and where the text by itself does not say so, on request', data('1,234\n2,345\n987', 'thousands'), [[1234, 2345, 987], [], 'thousands', [], []]);
same('a comma that parts no thousands is then none', data('1,234 1,5', 'thousands'), [[1234], [], 'thousands', [], ['1,5']]);
same('points between thousands', data('1.234,5\n12.500\n<2.000,5 7'), [[1234.5, 12500, 7], [2000.5], 'decimal', [], []]);
same('a point that parts none, beside decimal commas', data('1,5 2,5\n1.234,5 1.234'), [[1.5, 2.5, 1234.5, 1234], [], 'decimal', [], []]);
for (const blank of ['\u00a0', '\u202f', '\u2009', '\u2007']) {
  same(`thousands parted by U+${blank.charCodeAt(0).toString(16)}, as a spreadsheet does`, data(`1${blank}234,5\n12${blank}345${blank}678\n<2${blank}000 987,1`), [[1234.5, 12345678, 987.1], [2000], 'decimal', [], []]);
}
same('the same blank between values that are no thousands', data('1\u00a02\u00a03 0,5\u00a0234'), [[1, 2, 3, 0.5, 234], [], 'decimal', [], []]);
same('an ordinary blank parts values', data('1 234\n5 678'), [[1, 234, 5, 678], [], null, [], []]);
same('what the marks were taken out of, to be said', ['1,234.5 950.2', '950.5 <1,234.5', '1\u00a0234,5 2', '1.234,5 2', '1 2', '1,5 2,5'].map((text) => N.data(text).thousands),
  [{ text: '1,234.5', value: 1234.5 }, { text: '<1,234.5', value: 1234.5 }, { text: '1\u00a0234,5', value: 1234.5 }, { text: '1.234,5', value: 1234.5 }, null, null]);
same('but nothing of one that was left out', N.data('1\u00a0234,5\n2,345', 'thousands').thousands, { text: '2,345', value: 2345 });
same('powers of ten with blanks about the ×, one after another', data('3 × 10⁻⁵\n4 ×10⁻⁵ 2 · 10^-5; 7 x 10^(-3)'), [[3e-5, 4e-5, 2e-5, 7e-3], [], null, [], []]);
same('and powers alone', data('10⁻³ 10^-2\n<10⁻⁴ 5'), [[1e-3, 1e-2, 5], [1e-4], null, [], []]);
{
  const began = process.cpuUsage().user;
  same('a hundred thousand empty lines between two values', N.data(`1${'\n'.repeat(100000)}2`).values, [1, 2]);
  check('take no time', process.cpuUsage().user - began < 2e6, `${(process.cpuUsage().user - began) / 1e6} s`);
}
same('a number no double holds is no number', data('2 3 1e999 Infinity'), [[2, 3], [], null, [], ['1e999', 'Infinity']]);

for (const [text, want] of [
  ['5 25 50', [5, 25, 50]], ['5, 25, 50', [5, 25, 50]], ['5,25,50', [5, 25, 50]], ['2,5 50 97,5', [2.5, 50, 97.5]], ['2,5; 97,5', [2.5, 97.5]],
  ['P5 p50 P97.5', [5, 50, 97.5]], ['5% 50 % 95 %', [5, 50, 95]], ['P2,5 P97,5', [2.5, 97.5]], ['5 x 50', [5, null, 50]], ['PP5', [null]], ['  ', []], ['0 100 -1', [0, 100, -1]],
]) same(`percentiles "${text}"`, N.percentiles(text), want);

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`${checks - failures.length} of ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;
