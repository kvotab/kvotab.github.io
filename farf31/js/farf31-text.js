/* ==========================================================================
   FARF31.HTML: NUMBERS, UNITS AND TABLES AS PEOPLE WRITE THEM

     number      a number as typed or pasted: 0.5, 0,5, 1 000, 3·10⁻⁶, 1.0D-6
     numberText  a number as the page's fields show it
     fmt         a number as the page's texts and tables show it
     quantity    a number with a unit after it, in the page's unit:
                 "1e-13 m²/s" for De is 3.1557e-6 m²/a
     columns     the numbers of a pasted or opened table, whatever stands
                 between its columns, and decimal commas read as such
     grid        the same for a table that may have words in it
     times       a list of times: values, "from..to" and "from..to/20"

   A comma between two digits is a decimal comma, unless commas are the only
   thing that can be separating the columns; where both readings are possible
   the table is refused with the line it is on, never read by guess.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: Farf31Text.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Farf31Text = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* FARF31's year, as farf31-model.js has it (YEAR_S) */
  const YEAR = 365.2422 * 86400;

  /* ----------------------------------------------------------------------
     Numbers
     ---------------------------------------------------------------------- */

  const SUPER = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
  const PLAIN = /^[-+]?(\d+\.?\d*|\.\d+)([eEdD][-+]?\d+)?$/;

  /**
   * A number as people write it; NaN for anything else. A decimal comma or a
   * point, spaces between thousands, a real minus sign, an exponent as E, D
   * or ·10^; `inf` allows inf and ∞. "1,234,567" has commas between
   * thousands; one comma alone is a decimal comma. One that is too large for
   * the computer to hold, 1e999, is none.
   */
  function number(text, inf) {
    let s = String(text === null || text === undefined ? '' : text).trim().replace(/[−–‒]/g, '-');
    if (!s) return NaN;
    if (inf && /^\+?(inf|infinity|infinite|∞)$/i.test(s)) return Infinity;
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (m) => `^${[...m].map((c) => SUPER[c]).join('')}`);
    s = s.replace(/\s*[·×x*∙]\s*10\s*\^?\s*\(?([-+]?\d+)\)?$/i, 'e$1');
    // spaces (also the narrow and unbreakable ones) only between groups of three digits
    if (/\s/.test(s)) {
      if (!/^[-+]?\d{1,3}([\s]\d{3})+([.,]\d+)?([eEdD][-+]?\d+)?$/.test(s)) return NaN;
      s = s.replace(/\s/g, '');
    }
    const commas = (s.match(/,/g) || []).length;
    if (commas) {
      if (s.includes('.')) {
        // 1,234.5 or 1.234,5: the later of the two is the decimal mark
        const thousands = s.lastIndexOf('.') > s.lastIndexOf(',') ? /^[-+]?\d{1,3}(,\d{3})+\.\d*([eEdD][-+]?\d+)?$/ : /^[-+]?\d{1,3}(\.\d{3})+,\d*([eEdD][-+]?\d+)?$/;
        if (!thousands.test(s)) return NaN;
        s = s.lastIndexOf('.') > s.lastIndexOf(',') ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
      } else if (commas === 1) s = s.replace(',', '.');
      else if (/^[-+]?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
      else return NaN;
    }
    const x = PLAIN.test(s) ? Number(s.replace(/[dD]/, 'e')) : NaN;
    return Number.isFinite(x) ? x : NaN;
  }

  const trimZeros = (s) => s.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  const trimExp = (s) => s.replace(/(\.\d*?[1-9])0+e/, '$1e').replace(/\.0+e/, 'e');
  /* 1e+5 is a machine's way to write it */
  const plainExp = (s) => s.replace('e+', 'e');

  /** A number as a field shows it: every digit it has (12 at most), an
      exponent from 1e5 and below 1e-3. */
  function numberText(v) {
    if (v === Infinity) return 'inf';
    if (typeof v !== 'number' || !Number.isFinite(v)) return '';
    const a = Math.abs(v);
    if (a >= 1e5 || (a < 1e-3 && v !== 0)) return plainExp(trimExp(v.toExponential(11)));
    return trimZeros(v.toPrecision(12));
  }

  /** A number in a sentence or a table: `sig` digits, a real minus sign. */
  function fmt(x, sig = 4) {
    if (x === null || x === undefined || Number.isNaN(x)) return '–';
    if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
    if (x === 0) return '0';
    const a = Math.abs(x);
    // toPrecision itself goes over to an exponent when the digits asked for run out before the point
    const s = a >= 1e5 || a < 1e-3 ? plainExp(trimExp(x.toExponential(sig - 1))) : String(Number(x.toPrecision(sig)));
    return s.replace(/-/g, '−');
  }

  /* ----------------------------------------------------------------------
     Units
     ---------------------------------------------------------------------- */

  /* What a unit is worth in the page's own, per kind of quantity. The names
     are compared in lower case with ², ³ and ⁻¹ as 2, 3 and -1 and without
     spaces; the first of each kind is the page's unit. */
  const TIME = [
    ['a', 1], ['y', 1], ['yr', 1], ['yrs', 1], ['year', 1], ['years', 1], ['år', 1],
    ['s', 1 / YEAR], ['sec', 1 / YEAR], ['min', 60 / YEAR], ['h', 3600 / YEAR], ['hours', 3600 / YEAR], ['d', 86400 / YEAR], ['day', 86400 / YEAR], ['days', 86400 / YEAR],
    ['ka', 1e3], ['ky', 1e3], ['kyr', 1e3], ['ma', 1e6], ['my', 1e6], ['myr', 1e6], ['ga', 1e9], ['gy', 1e9], ['gyr', 1e9],
  ];
  const PER = (names, f) => names.map((n) => [n, f]);
  const YEARS = ['a', 'y', 'yr', 'year', 'år'];
  const overYear = (top, f) => PER(YEARS.map((y) => `${top}/${y}`).concat(YEARS.map((y) => `${top}${y}-1`)), f);
  const UNITS = {
    time: TIME,
    number: [['', 1]],
    fraction: [['', 1], ['-', 1], ['%', 1e-2], ['‰', 1e-3]],
    aw: [['1/m', 1], ['m-1', 1], ['/m', 1], ['m2/m3', 1], ['1/cm', 100], ['cm-1', 100], ['1/mm', 1e3]],
    F: [...PER(YEARS.map((y) => `${y}/m`), 1), ['s/m', 1 / YEAR], ['h/m', 3600 / YEAR], ['d/m', 86400 / YEAR], ['ka/m', 1e3], ['ma/m', 1e6]],
    De: [...overYear('m2', 1), ['m2/s', YEAR], ['m2s-1', YEAR], ['cm2/s', 1e-4 * YEAR], ['cm2s-1', 1e-4 * YEAR], ['mm2/s', 1e-6 * YEAR], ...overYear('cm2', 1e-4), ...overYear('mm2', 1e-6)],
    length: [['m', 1], ['dm', 0.1], ['cm', 1e-2], ['mm', 1e-3], ['km', 1e3]],
    rho: [['kg/m3', 1], ['kgm-3', 1], ['g/cm3', 1e3], ['g/ml', 1e3], ['kg/l', 1e3], ['kg/dm3', 1e3], ['t/m3', 1e3], ['g/m3', 1e-3]],
    Kd: [['m3/kg', 1], ['m3kg-1', 1], ['l/kg', 1e-3], ['dm3/kg', 1e-3], ['ml/g', 1e-3], ['cm3/g', 1e-3], ['mlg-1', 1e-3], ['m3/g', 1e3], ['l/g', 1]],
    Ka: [['m', 1], ['m3/m2', 1], ['cm', 1e-2], ['mm', 1e-3], ['ml/m2', 1e-6], ['l/m2', 1e-3]],
    factor: [['sv/bq', 1], ['msv/bq', 1e-3], ['µsv/bq', 1e-6], ['usv/bq', 1e-6], ['nsv/bq', 1e-9]],
  };
  /* The page's unit of each kind, as it is written. */
  const OWN = { time: 'a', number: '', fraction: '', aw: '1/m', F: 'a/m', De: 'm²/a', length: 'm', rho: 'kg/m³', Kd: 'm³/kg', Ka: 'm', factor: 'Sv/Bq' };

  const tidyUnit = (u) => String(u).trim().replace(/μ/g, 'µ').replace(/^\[(.*)\]$|^\((.*)\)$/, (m, a, b) => a || b || '')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, (c) => SUPER[c]).replace(/[\s^·*]/g, '').replace(/[−–]/g, '-');

  /** What a unit of a kind is worth in the page's own; NaN for one it does
      not know. "Ma" is a million years, but "ma" is not a unit people write. */
  function unitFactor(unit, kind) {
    const u = tidyUnit(unit);
    if (!u) return 1;
    const row = (UNITS[kind] || []).find(([name]) => name === u.toLowerCase());
    return row ? row[1] : NaN;
  }

  /**
   * A quantity as typed: a number, and a unit after it when it is not in the
   * page's own. Returns { value, unit, error }: `value` in the page's unit,
   * `unit` the one it was typed in ('' when none was), `error` a sentence
   * when there is no number or the unit is not one of the kind.
   */
  function quantity(text, kind, inf) {
    const s = String(text === null || text === undefined ? '' : text).trim(), none = { value: NaN, unit: '', error: 'A number' };
    if (!s) return none;
    const whole = number(s, inf);
    if (!Number.isNaN(whole)) return { value: whole, unit: '', error: '' };
    if (inf && kind === 'time' && /^stable$/i.test(s)) return { value: Infinity, unit: '', error: '' };
    // the longest number at the start, then the unit; the unit may itself begin with 1/ or a digit-free name
    const m = s.replace(/[−–‒]/g, '-').match(/^([-+]?[\d.,]*\d(?:[eEdD][-+]?\d+)?(?:\s*[·×*]\s*10\s*\^?\s*[-+⁻⁺]?[\d⁰¹²³⁴⁵⁶⁷⁸⁹]+)?)\s*(.*)$/);
    const x = m ? number(m[1]) : NaN;
    if (Number.isNaN(x)) return none;
    const unit = m[2].trim();
    const f = unitFactor(unit, kind);
    if (!Number.isNaN(f)) return Number.isFinite(x * f) ? { value: x * f, unit, error: '' } : none;
    const own = OWN[kind];
    return { value: NaN, unit, error: own ? `“${unit}” is not a unit the page knows here; without one the number is in ${own}` : `A number: “${unit}” has no meaning here` };
  }

  /** The unit in a column's heading, "U238 (Bq/a)", "time [ka]": { name, unit }. */
  function heading(text) {
    const s = String(text).trim();
    const m = s.match(/^(.*?)\s*[([]\s*([^)\]]*)\s*[)\]]\s*$/);
    if (m) return { name: m[1].trim(), unit: m[2].trim() };
    const n = s.match(/^([A-Za-z]{1,3}-?\d+[A-Za-z]*)[\s_,]+(.+)$/);   // U238 Bq/a
    return n ? { name: n[1], unit: n[2].trim() } : { name: s, unit: '' };
  }

  /** What one of a rate's units is worth: { amount: 'mol'|'Bq'|'g', factor }
      with factor to that amount per year; null for a unit it does not know. */
  function rateUnit(unit) {
    const m = tidyUnit(unit).match(/^(k|m|µ|u|n|M|G|T|P)?(mol|bq|g)(?:\/([a-zåA-Z]+)|([a-zåA-Z]+)-1)$/i);
    if (!m) return null;
    const per = TIME.find(([name]) => name === String(m[3] || m[4]).toLowerCase());
    if (!per) return null;
    const amount = { mol: 'mol', bq: 'Bq', g: 'g' }[m[2].toLowerCase()];
    const pre = m[1] ? { k: 1e3, m: 1e-3, µ: 1e-6, u: 1e-6, n: 1e-9, M: 1e6, G: 1e9, T: 1e12, P: 1e15 }[m[1]] : 1;
    return pre ? { amount, factor: pre / per[1] } : null;
  }

  /* ----------------------------------------------------------------------
     Tables
     ---------------------------------------------------------------------- */

  class TableError extends Error {
    constructor(line, message) {
      super(line ? `line ${line}: ${message}` : message);
      this.name = 'Farf31TableError';
      this.line = line;
      this.plain = message;
    }
  }

  const startsNumber = (s) => /^["']?\s*[-+−.]?\d/.test(s);

  /* The lines of a text that have something on them besides a comment, with
     their numbers. */
  function linesOf(text) {
    const lines = String(text).split(/\r\n|\r|\n/).map((raw, k) => ({ line: k + 1, s: raw.replace(/^\s*"#.*$|#.*$/, '').replace(/\s+$/, '') })).filter((l) => l.s.trim());
    if (!lines.length) throw new TableError(0, 'there is nothing in it');
    return lines;
  }

  /* What stands between the columns of a line. Commas do when there is
     nothing else that could; with a tab, a semicolon or a space there as
     well, a comma between two digits is a decimal comma. */
  function separatorOf(line) {
    if (line.includes('\t')) return '\t';
    if (line.includes(';')) return ';';
    if (/\d,\s|"\s*,|,\s*"/.test(line)) return ',';
    if (/\S\s+\S/.test(line)) return ' ';
    return line.includes(',') ? ',' : ' ';
  }

  /* The cells of a line; what is in quotation marks is one cell. A comma
     after a cell that a space parts from the next is not of it. */
  function cells(line, sep) {
    if (sep === ' ') return line.trim().split(/\s+/).map((c) => c.replace(/,$/, '').replace(/^"(.*)"$/, '$1'));
    const out = [];
    let cell = '', quoted = false;
    for (const c of line) {
      if (c === '"') quoted = !quoted;
      else if (c === sep && !quoted) { out.push(cell.trim()); cell = ''; } else cell += c;
    }
    out.push(cell.trim());
    return out;
  }

  /**
   * The rows of a table of numbers, whatever separates its columns.
   *
   * @param {string} text  '#' starts a comment
   * @param {number} [want]  how many columns there must be; more or fewer is
   *   an error that names the line
   * @returns {{head: ?string[], headLine: number, rows: Array<{line: number, x: number[]}>}}
   *   `head` the cells of the line before the numbers, when there is one
   * @throws {TableError}
   */
  function columns(text, want) {
    const lines = linesOf(text);
    const first = lines.findIndex((l) => startsNumber(l.s.trim()));
    if (first < 0) throw new TableError(lines[0].line, 'there are no numbers');
    if (first > 1) throw new TableError(lines[1].line, `“${clip(lines[1].s)}” is not a line of numbers`);
    const data = lines.slice(first);
    // one separator for the whole table: the surest of what its lines have
    const seps = new Set(data.map((l) => separatorOf(l.s.trim())));
    const sep = ['\t', ';', ' ', ','].find((c) => seps.has(c) && (c !== ' ' || !seps.has(',') || data.every((l) => separatorOf(l.s.trim()) !== ',' || !/,\s/.test(l.s)))) || ',';
    const rows = [];
    let n = want || 0;
    for (const { line, s } of data) {
      const got = cells(s.trim(), sep);
      while (got.length > 1 && got[got.length - 1] === '') got.pop();
      const x = got.map((c) => number(c, false));
      const bad = x.findIndex((v) => Number.isNaN(v));
      if (bad >= 0) throw new TableError(line, `“${clip(got[bad])}” is not a number`);
      if (!n) n = x.length;
      if (x.length !== n) {
        const maybe = sep === ',' && x.length > n && /^\d+$/.test(got[0].replace(/^[-+]/, ''));
        throw new TableError(line, `${x.length} number${x.length === 1 ? '' : 's'} where ${n} ${n === 1 ? 'is' : 'are'} expected${maybe ? '; with decimal commas, put a tab, a space or a semicolon between the columns' : ''}`);
      }
      rows.push({ line, x });
    }
    let head = null;
    if (first === 1) {
      const raw = lines[0].s.trim();
      head = cells(raw, sep === ' ' && separatorOf(raw) !== ' ' ? separatorOf(raw) : sep);
      if (head.length !== n) {
        // "time (a) U238 (mol/a)" between spaces: a unit belongs to the name before it
        const joined = [];
        for (const w of head) { if (joined.length && /^[([]/.test(w)) joined[joined.length - 1] += ` ${w}`; else joined.push(w); }
        head = joined;
      }
    }
    return { head, headLine: first === 1 ? lines[0].line : 0, rows, columns: n };
  }

  /* Whether commas part the columns of lines with neither tabs nor
     semicolons: they do where a space follows them in every row, and where
     that makes numbers of more of the cells than spaces do. "hole 1,35,4.1e4"
     and "hole 1, 35, 4.1e4" have commas between, "H1 35 4,6" spaces. */
  function byComma(lines) {
    const numbers = (l, sep) => cells(l.s.trim(), sep).filter((c) => !Number.isNaN(number(c))).length;
    const rows = lines.filter((l) => numbers(l, ',')), all = (sep) => rows.reduce((s, l) => s + numbers(l, sep), 0);   // a heading does not say
    return rows.length > 0 && (rows.every((l) => /,\s/.test(l.s)) || all(',') > all(' '));
  }

  /**
   * A table that may have words in it: { head: ?string[], rows: [{ line,
   * cells: string[], x: number[] }], columns }, x NaN where a cell is no
   * number. The first line is the heading when none of its cells is a number.
   * @throws {TableError}
   */
  function grid(text) {
    const lines = linesOf(text);
    const some = lines.slice(-20), sep = ['\t', ';'].find((c) => some.every((l) => l.s.includes(c))) || (byComma(some) ? ',' : ' ');
    const rows = lines.map(({ line, s }) => {
      const c = cells(sep === '\t' ? s : s.trim(), sep);
      while (c.length > 1 && c[c.length - 1] === '') c.pop();
      return { line, cells: c, x: c.map((v) => number(v)) };
    });
    const headLine = rows[0].line, head = rows[0].x.every((v) => Number.isNaN(v)) && rows.length > 1 ? rows.shift().cells : null;
    const n = Math.max(...rows.map((r) => r.cells.length));
    const short = rows.find((r) => r.cells.length < n);
    if (short) throw new TableError(short.line, `${short.cells.length} cell${short.cells.length === 1 ? '' : 's'} where the others have ${n}`);
    if (head && head.length !== n) {
      const joined = [];
      for (const w of head) { if (joined.length && /^[([]/.test(w)) joined[joined.length - 1] += ` ${w}`; else joined.push(w); }
      if (joined.length !== n) throw new TableError(headLine, `the heading has ${head.length} name${head.length === 1 ? '' : 's'} for ${n} columns`);
      return { head: joined, rows, columns: n };
    }
    return { head, rows, columns: n };
  }

  const clip = (s, n = 40) => { const t = String(s).trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

  /* ----------------------------------------------------------------------
     A list of times
     ---------------------------------------------------------------------- */

  /**
   * Times as typed: "100 1000 1e4", "1e2..1e6" (20 to the decade), "1e2..1e6/5"
   * (five to the decade), "0..100:10" (every 10). Sorted, each once.
   * @returns {{times: number[], error: string}}
   */
  function times(text, most = 2000) {
    const out = new Set();
    // a list may be parted by semicolons, spaces or lines; a comma followed by a space parts it as well
    const words = String(text || '').replace(/\s*(\.\.|…)\s*/g, '..').replace(/,(?=\s)/g, ' ').split(/[\s;]+/).filter(Boolean);
    for (const w of words) {
      const m = w.match(/^(.+?)\.\.(.+?)(?:([/:])(.+))?$/);
      if (!m) {
        const t = number(w);
        if (!(t >= 0)) return { times: [], error: `“${clip(w)}” is not a time` };
        out.add(t);
      } else {
        const a = number(m[1]), b = number(m[2]);
        if (!(b > a) || !(a >= 0)) return { times: [], error: `“${clip(w)}”: a range goes from a time to a later one` };
        if (m[3] === ':') {
          const d = number(m[4]);
          if (!(d > 0)) return { times: [], error: `“${clip(w)}”: the step after the colon must be above 0` };
          const n = Math.floor((b - a) / d * (1 + 1e-12));
          if (n > most) return { times: [], error: `“${clip(w)}” is more than ${most} times` };
          for (let k = 0; k <= n; k++) out.add(Number((a + k * d).toPrecision(12)));
        } else {
          const per = m[4] === undefined ? 20 : number(m[4]);
          if (!(a > 0)) return { times: [], error: `“${clip(w)}”: a range by the decade starts above 0; for even steps write 0..100:10` };
          if (!(per >= 1)) return { times: [], error: `“${clip(w)}”: the number after the stroke is times per decade` };
          const n = Math.round(Math.log10(b / a) * per);
          if (n > most) return { times: [], error: `“${clip(w)}” is more than ${most} times` };
          for (let k = 0; k <= Math.max(1, n); k++) out.add(Number((a * (b / a) ** (k / Math.max(1, n))).toPrecision(12)));
        }
      }
      if (out.size > most) return { times: [], error: `more than ${most} times` };
    }
    return { times: [...out].sort((p, q) => p - q), error: out.size ? '' : 'no times' };
  }

  return { YEAR, number, numberText, fmt, UNITS, OWN, unitFactor, quantity, heading, rateUnit, columns, grid, times, clip };
}));
