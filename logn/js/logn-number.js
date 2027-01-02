/* ==========================================================================
   logn.html: NUMBERS AS PEOPLE TYPE THEM

   What a typed or pasted text amounts to: one number in a field, the values
   of a data set, the rows of a table; and a number moved a step up or down
   by the arrow keys. Nothing of the page is in it: the page's fields, the
   arithmetic (logn/js/logn-model.js) and the table (logn/js/logn-table.js)
   all read text through it, so a comma means the same everywhere.
   logn/tests/test-number.mjs checks it under Node. It is LognNumber in the
   browser.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LognNumber = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---- One number -------------------------------------------------------- */

  /* Raised digits and signs, as in 3×10⁻⁵ copied out of a text. */
  const RAISED = {
    '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5',
    '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+',
  };

  /* Blanks that hold a number together, as spreadsheets and texts put them
     between the thousands of 1 234,5. */
  const HELD = '\\u00a0\\u2007\\u2009\\u202f';
  const HELD_RUN = new RegExp(`\\d[\\d.,]*(?:[${HELD}][\\d.,]+)+`, 'g');
  const HELD_NUMBER = new RegExp(`^\\d{1,3}(?:[${HELD}]\\d{3})+(?:[.,]\\d+)?[.,]?$`);
  const HELD_BLANKS = new RegExp(`[${HELD}]`, 'g');

  /* The thousands a text parts by such blanks, without them. */
  const joined = (text) => text.replace(HELD_RUN, (run) => (HELD_NUMBER.test(run) ? run.replace(HELD_BLANKS, '') : run));

  /* A real minus as -, and raised digits as a power: 10⁻⁵ as 10^-5. */
  const plainMinus = (text) => text
    .replace(/[−‒–﹣－]/g, '-')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (run) => '^' + [...run].map((c) => RAISED[c]).join(''));

  /* The signs and powers of ten a text can have, be it one number or a list,
     written as a program writes them: 3×10⁻⁵ and 3 · 10^-5 as 3e-5. */
  function plainSigns(text) {
    return joined(plainMinus(text))
      .replace(/(\d[.,]?)\s*[×xX*·⋅]\s*10\s*\^\s*\(?\s*([+-]?\d+)(?:\s*\))?/g, '$1e$2')
      .replace(/(^|[\s;,<>≤≥])([+-]?)10\s*\^\s*\(?\s*([+-]?\d+)(?:\s*\))?/g, '$1$21e$3');
  }

  /* Digits grouped in threes, by `mark`, with the marks taken out; or null
     where they are not grouped so. */
  function ungroup(digits, mark) {
    const groups = digits.split(mark);
    if (groups.length < 2 || !/^\d{1,3}$/.test(groups[0])) return null;
    return groups.slice(1).every((g) => /^\d{3}$/.test(g)) ? groups.join('') : null;
  }

  /*
    The mantissa with a point for its decimal mark and nothing between its
    digits, or null. One comma is the decimal mark, as one point is: 1,234 is
    a little over one. Where both marks are there the last is the decimal
    mark, and where one is there more than once, or blanks or apostrophes
    are, they part the thousands, in threes.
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
   * The number a field's text is.
   *
   *   empty    nothing is typed
   *   partial  a number on its way: "-", "0,", "2e-"
   *   number   `value`
   *   bad      no number, however it goes on
   *
   * A percent sign is taken in a percentile (95 % is 95) and in a fraction
   * (30 % is 0.3), and nowhere else.
   *
   * @param {string} text
   * @param {'percent'|'fraction'|''} [kind]
   * @returns {{state: string, value: ?number}}
   */
  function read(text, kind) {
    let s = String(text === undefined || text === null ? '' : text).trim();
    if (!s) return { state: 'empty' };
    let scale = 1;
    if (s.endsWith('%') && (kind === 'percent' || kind === 'fraction')) {
      s = s.slice(0, -1).trim();
      if (kind === 'fraction') scale = 100;
    }
    s = plainSigns(s);
    if (/^[+-]?[.,]?$/.test(s)) return { state: 'partial' };
    const parts = /^([+-]?)\s*([\d.,\s'’]*\d[.,]?)(?:\s*[eE]([+-]?)(\d*))?$/.exec(s);
    if (!parts) return { state: 'bad' };
    const [, sign, digits, exponentSign, exponent] = parts;
    const mantissa = plainMantissa(digits);
    if (mantissa === null || !/^(\d+\.?\d*|\.\d+)$/.test(mantissa)) return { state: 'bad' };
    if (exponent === '') return { state: 'partial' };
    const value = Number(`${sign}${mantissa}${exponent ? `e${exponentSign}${exponent}` : ''}`) / scale;
    return Number.isFinite(value) ? { state: 'number', value } : { state: 'bad' };
  }

  /* A worked-out number as a field shows it: twelve significant digits, so
     that 0.30000000000000004 is 0.3 and nothing that can be seen moves. */
  function write(value) {
    return Number.isFinite(value) ? String(+value.toPrecision(12)) : '';
  }

  /* ---- A step up or down ------------------------------------------------- */

  /* What a field takes: whether a value is allowed in it. */
  const ALLOWED = {
    any: () => true,
    positive: (v) => v > 0,
    atleast1: (v) => v >= 1,
    percent: (v) => v > 0 && v < 100,
  };

  /**
   * The field's text a step up or down: the last digit typed moves by one,
   * by ten where `big`. A step that would leave what the field takes is a
   * step of the next digit instead, so 1 goes down to 0.9 and not to 0, and
   * 99 % up to 99.1 %. A number of more than four digits, as one worked out
   * is, goes to the next number of three. The decimal mark and the exponent
   * stay as they were typed.
   *
   * @param {string} text
   * @param {boolean} up
   * @param {{range: ?string, big: ?boolean, kind: ?string}} [options]
   * @returns {?string} the new text, or null where there is no step to take
   */
  function step(text, up, options = {}) {
    const allowed = ALLOWED[options.range || 'any'];
    if (read(text, options.kind).state !== 'number') return null;
    let s = plainSigns(String(text).trim());
    const percent = s.endsWith('%') ? s.slice(s.search(/\s*%$/)) : '';
    if (percent) s = s.slice(0, -percent.length);
    const comma = s.includes(',') && !s.includes('.');
    const [, sign, digits, tail] = /^([+-]?)\s*([^eE]*?)\s*((?:[eE][+-]?\d+)?)$/.exec(s);
    const mantissa = plainMantissa(digits);
    let decimals = (mantissa.split('.')[1] || '').length;
    let whole = BigInt(mantissa.replace('.', '')) * (sign === '-' ? -1n : 1n);

    const valueOf = (n, d) => Number(`${n}e${-d}`) * (tail ? Number(`1${tail}`) : 1);
    const abs = whole < 0n ? -whole : whole;
    const length = abs === 0n ? 0 : String(abs).length;
    if (length > 4) {
      /* To the next number of three digits, that way. */
      const unit = 10n ** BigInt(length - 3) * (options.big ? 10n : 1n);
      const floor = whole >= 0n || whole % unit === 0n ? whole / unit : whole / unit - 1n;
      const next = up ? floor + 1n : (floor * unit === whole ? floor - 1n : floor);
      whole = next * unit;
      while (decimals > 0 && whole % 10n === 0n) { whole /= 10n; decimals--; }
      if (!allowed(valueOf(whole, decimals))) return null;
    } else {
      const by = (options.big ? 10n : 1n) * (up ? 1n : -1n);
      let finer = 0;
      while (!allowed(valueOf(whole + by, decimals))) {
        if (++finer > 3) return null;
        whole *= 10n; decimals++;
      }
      whole += by;
    }

    const minus = whole < 0n ? '-' : '';
    let out = String(whole < 0n ? -whole : whole).padStart(decimals + 1, '0');
    if (decimals) out = `${out.slice(0, -decimals)}${comma ? ',' : '.'}${out.slice(-decimals)}`;
    return minus + out + tail + percent;
  }

  /* ---- The commas of a pasted text ---------------------------------------- */

  const BLANKS = /[\s;]+/;
  const ONE_DECIMAL_COMMA = /^[<>≤≥]?[+-]?\d+,\d+(?:[eE][+-]?\d+)?%?$/;
  /* 1,234.5 and 1,234,567; 1.234,5; 1.234 */
  const COMMAS_IN_THREES = /^[<>≤≥]?[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
  const POINTS_IN_THREES = /^[<>≤≥]?[+-]?\d{1,3}(?:\.\d{3})+,\d+(?:[eE][+-]?\d+)?$/;
  const POINTS_ALONE = /^[<>≤≥]?[+-]?\d{1,3}(?:\.\d{3})+$/;

  /**
   * What the marks in the numbers of a list are. `comma` is 'decimal',
   * 'thousands', 'separator', or null where there are none; `points` whether
   * the points part thousands, as in 1.234,5.
   *
   * Commas are decimal marks where every value that has one has it once,
   * between digits, where the values are parted by something else -- blanks,
   * new lines, semicolons -- and where none of them has a point that is no
   * mark of thousands. One value alone, "2,3", is two numbers, but for
   * "0,3", since a list does not begin with a zero that is no value of a
   * lognormal. They part thousands where they stand in threes in every value
   * that has one, and something says that they are no decimal marks: a point
   * in the list, or a value with two commas whose last digits no list would
   * have by themselves, 12,500,000. And otherwise they part the values.
   */
  function marksOf(text) {
    const s = String(text || '');
    if (!s.includes(',')) return { comma: null, points: false };
    const pieces = plainSigns(s).replace(/([<>≤≥])\s+/g, '$1').split(BLANKS).filter(Boolean);
    const withComma = pieces.filter((piece) => piece.includes(',') && /\d/.test(piece));
    const several = pieces.filter((piece) => /\d/.test(piece)).length > 1, parted = { comma: 'separator', points: false };
    if (!withComma.length) return parted;
    const points = withComma.some((piece) => POINTS_IN_THREES.test(piece));
    const withPoint = pieces.filter((piece) => !piece.includes(',') && /\d\.\d/.test(piece));
    if (withComma.every((piece) => ONE_DECIMAL_COMMA.test(piece) || POINTS_IN_THREES.test(piece)) && (points ? withPoint.every((piece) => POINTS_ALONE.test(piece)) : !withPoint.length)) {
      return several || /^[<>≤≥]?0+,/.test(withComma[0]) ? { comma: 'decimal', points } : parted;
    }
    const surely = pieces.some((piece) => /\d\.\d/.test(piece)) || withComma.some((piece) => /,\d{3},/.test(piece) && /,0\d\d/.test(piece));
    return several && surely && withComma.every((piece) => COMMAS_IN_THREES.test(piece)) ? { comma: 'thousands', points: false } : parted;
  }
  const commaRole = (text) => marksOf(text).comma;

  /** A number of a list without its marks of thousands, where `marks` says
      that the list has them; any other text as it is. */
  function unmarked(piece, { comma, points }) {
    if (comma === 'thousands' && COMMAS_IN_THREES.test(piece)) return piece.replace(/,/g, '');
    if (points && POINTS_ALONE.test(piece)) return piece.replace(/\./g, '');
    return piece;
  }

  /* ---- A data set --------------------------------------------------------- */

  /**
   * The values of a pasted data set, and what became of the rest.
   *
   * @param {string} text
   * @param {'decimal'|'thousands'|'separator'|''} [comma]  what a comma is,
   *   where the text's own answer (marksOf) is not wanted
   * @returns {{values: number[], below: number[], comma: ?string,
   *   zero: string[], text: string[], thousands: ?{text: string, value: number}}}
   *   `values` those above 0; `below` the limits of the values written as
   *   lying under one, <0.1; `zero` the numbers that are not above 0 and
   *   `text` the pieces that are no numbers, both left out; `thousands` the
   *   first value that had marks of thousands, and what it was read as
   */
  function data(text, comma) {
    const typed = String(text || ''), s = plainSigns(typed).replace(/([<>≤≥])\s+/g, '$1');
    const own = marksOf(s), marks = s.includes(',') && comma ? { comma, points: comma === 'decimal' && own.points } : own, role = marks.comma;
    const pieces = s.split(role === 'decimal' || role === 'thousands' ? BLANKS : /[\s;,]+/).filter(Boolean);
    const out = { values: [], below: [], comma: role, zero: [], text: [], thousands: null };
    for (const piece of pieces) {
      const limit = /^[<≤]/.test(piece), number = unmarked(limit ? piece.slice(1) : piece, marks);
      /* where commas part thousands, 1,5 is no number */
      const got = role === 'thousands' && number.includes(',') ? { state: 'bad' } : read(number);
      if (got.state === 'number' && !out.thousands && (number.length < piece.length - limit || POINTS_IN_THREES.test(piece))) out.thousands = { text: piece, value: got.value };
      if (got.state !== 'number') out.text.push(piece);
      else if (!(got.value > 0)) out.zero.push(piece);
      else (limit ? out.below : out.values).push(got.value);
    }
    /* those parted by blanks are said first; one that was left out is not said to be read */
    const held = (typed.match(HELD_RUN) || []).filter((run) => HELD_NUMBER.test(run)).map((run) => run.replace(/[.,]$/, ''))
      .map((run) => ({ text: run, value: read(run).value })).find(({ value }) => out.values.includes(value) || out.below.includes(value));
    if (held) out.thousands = held;
    return out;
  }

  /** Percentiles typed in one field, "5 25 50", "2,5; 97,5" or "P5 P95", as
      numbers; null for a piece that is none. */
  function percentiles(text) {
    const s = plainSigns(String(text || '')).replace(/\s+%/g, '%').replace(/(^|[\s;,])[pP](?=\d)/g, '$1');
    const parts = s.split(commaRole(s) === 'decimal' ? BLANKS : /[\s;,]+/).filter(Boolean);
    return parts.map((piece) => {
      const got = read(piece, 'percent');
      return got.state === 'number' ? got.value : null;
    });
  }

  return Object.freeze({ read, write, step, plainMinus, joined, commaRole, marksOf, unmarked, data, percentiles });
}));
