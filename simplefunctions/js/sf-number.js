/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: NUMBERS AS PEOPLE WRITE THEM

   What a typed text, or a cell of a table, amounts to. Every field of the
   page and every groundwater table is read through here, so that a decimal
   comma, a real minus, 5,2·10^-3 or a space between the thousands means the
   same everywhere:

     read(text)              a field: {state, value}
     readCount(text, a, b)   a whole number from a to b: {state, value, why}
     cell(value)             a cell of a table: {value, below, above, about},
                             {missing} or {bad}
     write(value)            a number as a field shows it
     print(value, digits)    a number in a sentence or a chart: 1.85e−4
     html(value, digits)     the same in a table: 1.85·10<sup>−4</sup>, and
                             with a third argument 6.00·10<sup>−7</sup>, all
                             of its digits, for a column of results

   No page in it: simplefunctions/tests/test-rules.js runs it under Node.
   One global, SFNumber.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SFNumber = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Raised digits and signs, as in 3×10⁻⁵ copied out of a text. */
  const RAISED = {
    '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5',
    '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+',
  };

  /**
   * The signs and powers of ten a text can have, written as a program writes
   * them: a real minus as -, and 3×10⁻⁵, 3·10^-5, 3*10^-5 and 3x10-5 as 3e-5.
   * "3x105" is left alone: it may be meant as either of two numbers.
   */
  function plainSigns(text) {
    return text
      .replace(/[−‐‑‒–—﹣－]/g, '-')
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (run) => '^' + [...run].map((c) => RAISED[c]).join(''))
      .replace(/\s*[×xX*·⋅]\s*10\s*(?:\^\s*\(?\s*([+-]?\d+)\s*\)?|([+-]\d+))$/, (m, a, b) => `e${a === undefined ? b : a}`)
      .replace(/^([+-]?)10\s*\^\s*\(?\s*([+-]?\d+)\s*\)?$/, '$11e$2');
  }

  /** Digits grouped in threes by `mark`, the marks taken out; null where they are not grouped so. */
  function ungroup(digits, mark) {
    const groups = digits.split(mark);
    if (groups.length < 2 || !/^\d{1,3}$/.test(groups[0])) return null;
    return groups.slice(1).every((g) => /^\d{3}$/.test(g)) ? groups.join('') : null;
  }

  /**
   * The mantissa with a point for its decimal mark and nothing between its
   * digits, or null. One comma is the decimal mark, as one point is. Where
   * both are there the last is the decimal mark, and where one is there more
   * than once, or blanks or apostrophes are, they part the thousands.
   */
  function plainMantissa(text) {
    let s = text;
    if (/[\s'’]/.test(s)) {
      const [, whole, rest] = /^([\d\s'’]*)(.*)$/.exec(s);
      const joined = ungroup(whole.replace(/[\s'’]/g, ' '), ' ');
      if (joined === null || /[\s'’]/.test(rest)) return null;
      s = joined + rest;
    }
    const commas = s.split(',').length - 1, points = s.split('.').length - 1;
    if (commas && points) {
      const decimal = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
      const at = s.lastIndexOf(decimal);
      const whole = ungroup(s.slice(0, at), decimal === ',' ? '.' : ',');
      return whole === null ? null : `${whole}.${s.slice(at + 1)}`;
    }
    if (commas > 1) return ungroup(s, ',');
    if (points > 1) return ungroup(s, '.');
    return s.replace(',', '.');
  }

  /**
   * The number a field's text is:
   *
   *   empty    nothing is typed
   *   partial  a number on its way: "-", "0,", "2e-"
   *   number   `value`
   *   bad      no number, however it goes on
   */
  function read(text) {
    const typed = String(text === undefined || text === null ? '' : text).replace(/[\u00a0\u2009\u202f]/g, ' ').trim();
    if (!typed) return { state: 'empty' };
    const s = plainSigns(typed);
    if (/^[+-]?[.,]?$/.test(s)) return { state: 'partial' };
    const parts = /^([+-]?)\s*([\d.,\s'’]*\d[.,]?)(?:\s*[eE]([+-]?)(\d*))?$/.exec(s);
    if (!parts) return { state: 'bad' };
    const [, sign, digits, exponentSign, exponent] = parts;
    const mantissa = plainMantissa(digits);
    if (mantissa === null || !/^(\d+\.?\d*|\.\d+)$/.test(mantissa)) return { state: 'bad' };
    if (exponent === '') return { state: 'partial' };
    const value = Number(`${sign}${mantissa}${exponent ? `e${exponentSign}${exponent}` : ''}`);
    return Number.isFinite(value) ? { state: 'number', value } : { state: 'bad' };
  }

  /**
   * A whole number from `least` to `most`. The thousands may be parted by
   * blanks, commas or points where they stand in threes, so 10,000 is ten
   * thousand here, while 1,5 is refused: neither 1.5 nor 15 is what was meant.
   */
  function readCount(text, least, most) {
    const range = `a whole number from ${least.toLocaleString('en')} to ${most.toLocaleString('en')}`;
    const typed = String(text === undefined || text === null ? '' : text).replace(/[\u00a0\u2009\u202f_]/g, ' ').trim();
    if (!typed) return { state: 'empty', why: `Type ${range}.` };
    const s = plainSigns(typed);
    let value = NaN;
    for (const mark of [' ', ',', '.', "'", '’']) {
      const joined = /^[+-]?\d/.test(s) && !/[eE]/.test(s) ? ungroup(s.replace(/^\+/, ''), mark) : null;
      if (joined !== null) { value = Number(joined); break; }
    }
    if (Number.isNaN(value)) {
      const got = read(typed);
      if (got.state !== 'number') return { state: got.state, why: `“${typed}” is not ${range}.` };
      value = got.value;
    }
    if (!Number.isInteger(value)) return { state: 'bad', why: `“${typed}” is not a whole number.` };
    if (value < least || value > most) return { state: 'bad', why: `Type ${range}.` };
    return { state: 'number', value };
  }

  /** What tables write where there is no value. */
  const NOTHING = /^(?:-+|\.+|n\.?\s?[ad]\.?|n\/a|nan|null|none|missing|not (?:analysed|analyzed|detected|determined|measured)|b\.?d\.?l?\.?|<\s*(?:lod|dl|mdl|loq)|e\.?\s?a\.?|i\.?\s?u\.?|#n\/a|#value!|\?)$/i;

  /**
   * A cell of a table: a number, a number with a limit's sign before it
   * ("<1e-4" is `below` with the limit as its value), nothing, or a text that
   * is none of these. Footnote marks after a number are passed over.
   */
  function cell(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? { value: v } : { missing: true };
    const typed = String(v === undefined || v === null ? '' : v).replace(/[\u00a0\u2009\u202f]/g, ' ').trim();
    if (!typed) return { missing: true };
    const plain = plainSigns(typed);
    if (NOTHING.test(plain)) return { missing: true, word: typed };
    const m = /^(<=|>=|[<>≤≥~≈]|ca\.?(?=\s|\d)|c\.(?=\s|\d))?\s*(.*?)\s*[*†‡§]*$/i.exec(plain);
    const got = read(m[2]);
    if (got.state !== 'number') return { bad: typed };
    const out = { value: got.value };
    if (/^[<≤]/.test(m[1] || '')) out.below = true;
    else if (/^[>≥]/.test(m[1] || '')) out.above = true;
    else if (m[1]) out.about = true;
    return out;
  }

  /** A number as a field shows it: twelve significant digits, so that 0.30000000000000004 is 0.3. */
  function write(value) {
    if (!Number.isFinite(value)) return '';
    const x = +value.toPrecision(12);
    const a = Math.abs(x);
    return x !== 0 && (a < 1e-3 || a >= 1e7) ? x.toExponential().replace('e+', 'e') : String(x);
  }

  /** The digits and the exponent a number is printed with, or the word for one that is none: [text] or [digits, exponent]. `zeros` keeps those at the end. */
  function parts(value, digits, zeros) {
    if (typeof value !== 'number' || Number.isNaN(value)) return ['–'];
    if (!Number.isFinite(value)) return [value > 0 ? '∞' : '−∞'];
    if (value === 0) return ['0'];
    const trim = (s) => (s.includes('.') && !zeros ? s.replace(/\.?0+$/, '') : s);
    const least = 10 ** digits;
    // How it is written goes by what it is once rounded: 99.7 to two figures is 100, which toPrecision writes 1.0e+2.
    const a = Math.abs(Number(Math.abs(value) >= least ? value.toFixed(0) : value.toPrecision(digits)));
    if (a < 1e5 && a >= 1e-3) return [`${value < 0 ? '−' : ''}${trim(a >= least ? a.toFixed(0) : a.toPrecision(digits))}`];
    const [m, e] = value.toExponential(digits - 1).split('e');
    return [trim(m).replace('-', '−'), e.replace('+', '').replace('-', '−')];
  }
  const print = (value, digits = 4) => parts(value, digits).join('e');
  function html(value, digits = 4, zeros = false) {
    const [m, e] = parts(value, digits, zeros);
    if (e === undefined) return m;
    return `${m === '1' ? '' : m === '−1' ? '−' : `${m}·`}10<sup>${e}</sup>`;
  }

  return Object.freeze({ read, readCount, cell, write, print, html });
}));
