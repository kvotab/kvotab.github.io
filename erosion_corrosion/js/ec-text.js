/* ==========================================================================
   EROSION_CORROSION.HTML: NUMBERS, UNITS AND WORDS

     number       a number as people type or paste it: 0.047, 0,047,
                  1 000 000, 6·10⁻⁶, 1.0D-6
     quantity     a number with a unit after it, in the unit asked for:
                  "47 mm" where metres are wanted is 0.047
     values       a list of values for a variation: "600 1200 2400",
                  "0.1..1:0.1", "1e-6..1e-4/4"
     fmt          a number in a text or a table
     numberText   a number in a field, with every digit it has
     natural      compares names as people sort them: r2 before r10
     logTicks     the marks along a log axis, and what is written at them
     conc, …      concentrations, and what groups of them are called

   A comma between two digits is a decimal comma, and commas between groups
   of three digits part thousands. "1,200" can be either, so quantity() says
   so instead of choosing.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: ECText.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ECText = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** The model's year, 365 days (ECModel's secPerYear). */
  const YEAR = 3600 * 24 * 365;

  /* ---------------------------------------------------------------------
     Numbers as they are read
     --------------------------------------------------------------------- */

  const SUPER = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
  const PLAIN = /^[-+]?(\d+\.?\d*|\.\d+)([eEdD][-+]?\d+)?$/;
  const EITHER = /^[-+]?[1-9]\d{0,2},\d{3}$/;

  /** Whether a text is "1,200", which is 1200 to some and 1.2 to others. */
  const ambiguous = (text) => EITHER.test(String(text ?? '').trim().replace(/[−–‒]/g, '-'));

  /** The commas that part thousands taken out of a text whose numbers can only be large ones, such as years: "100,000 1,000,000". */
  const noThousands = (text) => String(text).replace(/(^|[^\d.,]|\.\.)([1-9]\d{0,2}(?:,\d{3})+)(?!\d|,\S)/g, (m, before, x) => before + x.replace(/,/g, ''));

  /**
   * A number as people write it; NaN for anything else, and for one too large
   * to hold. One comma is a decimal comma; several part thousands.
   */
  function number(text) {
    let s = String(text ?? '').trim().replace(/[−–‒]/g, '-');
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (m) => `^${[...m].map((c) => SUPER[c]).join('')}`);
    s = s.replace(/\s*[·×x*∙]\s*10\s*\^?\s*\(?([-+]?\d+)\)?$/i, 'e$1').replace(/^([-+]?)10\s*\^\s*\(?([-+]?\d+)\)?$/, '$11e$2');
    // spaces, also the narrow and unbreakable ones, only between groups of three digits
    if (/\s/.test(s)) {
      if (!/^[-+]?\d{1,3}(\s\d{3})+([.,]\d+)?([eEdD][-+]?\d+)?$/.test(s)) return NaN;
      s = s.replace(/\s/g, '');
    }
    const commas = (s.match(/,/g) || []).length;
    if (commas) {
      if (s.includes('.')) {
        // 1,234.5 or 1.234,5: the later of the two is the decimal mark
        const point = s.lastIndexOf('.') > s.lastIndexOf(',');
        const grouped = point ? /^[-+]?\d{1,3}(,\d{3})+\.\d*([eEdD][-+]?\d+)?$/ : /^[-+]?\d{1,3}(\.\d{3})+,\d*([eEdD][-+]?\d+)?$/;
        if (!grouped.test(s)) return NaN;
        s = point ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
      } else if (commas === 1) s = s.replace(',', '.');
      else if (/^[-+]?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    }
    const x = PLAIN.test(s) ? Number(s.replace(/[dD]/, 'e')) : NaN;
    return Number.isFinite(x) ? x : NaN;
  }

  /* ---------------------------------------------------------------------
     Units

     Per unit of the catalogue (ECModel.PARAMS), what others are worth in
     it. Names are compared with ², ³ and ⁻¹ as 2, 3 and -1, without spaces
     and dots; a time unit makes the ones per year by itself.
     --------------------------------------------------------------------- */

  /** Sulphide as mg/L is of sulphur, as the analyses give it: g/mol, the number behind the workbook's table. */
  const SULPHUR = 32.066;
  const YEARS = ['yr', 'a', 'y', 'year', 'years', 'år'];
  const LENGTH = [['m', 1], ['dm', 0.1], ['cm', 1e-2], ['mm', 1e-3], ['µm', 1e-6], ['km', 1e3]];
  const perYear = (top) => top.flatMap(([u, f]) => YEARS.flatMap((y) => [[`${u}/${y}`, f], [`${u}${y}-1`, f]]));
  const perSecond = (top) => top.flatMap(([u, f]) => [[`${u}/s`, f], [`${u}s-1`, f]]);
  const times = (list, k) => list.map(([u, f]) => [u, f * k]);
  const AREA = [['m2', 1], ['cm2', 1e-4], ['mm2', 1e-6]];

  function table(unit, year) {
    switch (unit) {
      case 'm': return LENGTH;
      case 'm²/s': return [...perSecond(AREA), ...times(perYear(AREA), 1 / year)];
      case 'm²/yr': return [...perYear(AREA), ...times(perSecond(AREA), year)];
      case 'm/yr': return [...perYear(LENGTH), ...times(perSecond(LENGTH), year)];
      case '−': return [['-', 1], ['%', 1e-2], ['‰', 1e-3]];
      case 'kg': return [['kg', 1], ['g', 1e-3], ['t', 1e3], ['ton', 1e3], ['tonnes', 1e3]];
      case 'M': return [['m', 1], ['mol/l', 1], ['mol/dm3', 1], ['mm', 1e-3], ['mmol/l', 1e-3], ['mol/m3', 1e-3], ['µm', 1e-6], ['µmol/l', 1e-6], ['mg/l', 1e-3 / SULPHUR], ['µg/l', 1e-6 / SULPHUR]];
      case 'mM': return [['mm', 1], ['mmol/l', 1], ['mol/m3', 1], ['m', 1e3], ['mol/l', 1e3], ['µm', 1e-3], ['µmol/l', 1e-3]];
      case 'yr': return [...YEARS.map((y) => [y, 1]), ...['ka', 'ky', 'kyr'].map((y) => [y, 1e3]), ...['ma', 'my', 'myr'].map((y) => [y, 1e6]), ['s', 1 / year], ['d', 86400 / year], ['days', 86400 / year]];
      case 's': return [['s', 1], ['h', 3600], ['d', 86400], ['days', 86400]];
      case 'kg/m³': return [['kg/m3', 1], ['g/cm3', 1e3], ['kg/l', 1e3], ['kg/dm3', 1e3], ['t/m3', 1e3]];
      case 'kg/kmol': return [['kg/kmol', 1], ['g/mol', 1], ['kg/mol', 1e3]];
      case 'Pa·s': return [['pas', 1], ['mpas', 1e-3], ['cp', 1e-3]];
      case '°': return [['°', 1], ['deg', 1], ['degrees', 1], ['rad', 180 / Math.PI]];
      case 'm/s²': return [['m/s2', 1]];
      case 'kg/(m·yr)': return [...perYear([['kg/m', 1]]), ...YEARS.map((y) => [`kg/(m${y})`, 1])];
      case 'kg/(m²·yr)': return [...perYear([['kg/m2', 1]]), ...YEARS.map((y) => [`kg/(m2${y})`, 1])];
      default: return [];
    }
  }

  const tidy = (u) => String(u).trim().replace(/μ/g, 'µ').replace(/^\[(.*)\]$|^\(([^()]*)\)$/, (m, a, b) => a ?? b)
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, (c) => SUPER[c]).replace(/[\s^·*]/g, '').replace(/[−–]/g, '-');

  /**
   * What a unit is worth in the catalogue's `unit`; NaN for one that is not
   * of its kind. Of M and mM the case counts: they are concentrations.
   */
  function unitFactor(typed, unit, year = YEAR) {
    let u = tidy(typed);
    if (!u) return 1;
    if (unit === 'M' || unit === 'mM') {
      u = u.replace(/^u/, 'µ');
      if (u === 'm') return NaN;                       // a lower-case m is a metre
    }
    const row = table(unit, year).find(([name]) => name === u.toLowerCase());
    return row ? row[1] : NaN;
  }

  /**
   * A number in a unit that is worth `f`, to its last digit: 0.09 of 0.001
   * is 0.00009, and their product 0.00008999999999999999. A number of more
   * than fifteen digits was not written by hand, and stays the product.
   */
  function inUnit(x, f) {
    const y = x * f;
    return Number(x.toPrecision(15)) === x ? Number(y.toPrecision(15)) : y;
  }

  /**
   * A quantity as typed, in the unit asked for: { value, unit, error }, with
   * `unit` the one typed ('' when none was) and `error` a sentence when the
   * text is no number, can be read in two ways, or has a unit of another kind.
   */
  function quantity(text, unit = '', year = YEAR) {
    const s = String(text ?? '').trim();
    const none = { value: NaN, unit: '', error: 'Not a number' };
    if (!s) return { ...none, error: 'Give a number' };
    const two = (t) => ({ value: NaN, unit: '', error: `${t} can be read as ${t.replace(',', '')} or as ${t.replace(',', '.')}: write it without the comma, or with a point` });
    if (ambiguous(s)) return two(s);
    const whole = number(s);
    if (!Number.isNaN(whole)) return { value: whole, unit: '', error: '' };
    // the longest number at the start, then the unit
    const m = s.replace(/[−–‒]/g, '-').match(/^([-+]?[\d.,](?:[\d.,\s]*\d)?\.?(?:[eEdD][-+]?\d+)?(?:\s*[·×*]\s*10\s*\^?\s*[-+⁻⁺]?[\d⁰¹²³⁴⁵⁶⁷⁸⁹]+)?)\s*(.*)$/);
    if (!m || !m[2]) return none;
    if (ambiguous(m[1])) return two(m[1].trim());
    const x = number(m[1]);
    if (Number.isNaN(x)) return none;
    const value = inUnit(x, unitFactor(m[2], unit, year));
    if (Number.isFinite(value)) return { value, unit: m[2].trim(), error: '' };
    return { value: NaN, unit: m[2].trim(), error: unit && unit !== '−' ? `“${m[2].trim()}” is not a unit the page knows here; without one the number is in ${unit}` : `A number without a unit is wanted here, not “${m[2].trim()}”` };
  }

  const TIE = '\u0001';         // holds a number and its unit together where a space parts two values
  /**
   * A list of values: numbers with spaces or semicolons between, "a..b" in
   * ten even steps, "a..b:step" in steps of `step`, "a..b/n" n to the decade.
   * A number without a unit takes the one that follows it, so that
   * "25 37 47 mm" and "20..50:10 mm" are all in millimetres.
   * @returns {{values: number[], error: string}} in the order given, each once
   */
  function values(text, unit = '', most = 200, year = YEAR) {
    const fail = (error) => ({ values: [], error });
    const lower = (e) => `${e.charAt(0).toLowerCase()}${e.slice(1)}`;
    const s = String(text ?? '').trim().replace(/\s*(\.\.|…)\s*/g, '..').replace(/,(?=\s)/g, ' ').replace(/(\d)\s+(?=[A-Za-zµμ%‰°])/g, `$1${TIE}`);
    const words = s.split(/[\s;]+/).filter(Boolean).map((w) => w.replaceAll(TIE, ' '));
    if (!words.length) return fail('Give the values');
    const out = [];
    const add = (x) => { const v = Number(x.toPrecision(12)); if (!out.includes(v)) out.push(v); };
    const lists = [];
    let after = '';          // the unit of what stands to the right
    for (const w of words.slice().reverse()) {
      const m = w.match(/^(.+?)\.\.(.+?)(?:([/:])([^/:]+))?$/);
      const read = (t, given) => { const q = quantity(t, unit, year); return q.error || q.unit || !given ? q : { value: q.value * unitFactor(given, unit, year), unit: given, error: '' }; };
      if (!m) {
        const q = read(w, after);
        if (q.error) return fail(`“${w}”: ${lower(q.error)}`);
        after = q.unit;
        lists.unshift([q.value]);
        continue;
      }
      const [, from, to, how, last] = m;
      const step = how === ':' ? read(last, after) : null;
      if (step && step.error) return fail(`“${w}”: ${lower(step.error)}`);
      const [, per, perUnit] = how === '/' ? last.match(/^([\d.,]*)(.*)$/) : [];      // 1..1e6/4 yr
      if (how === '/' && !(number(per) * unitFactor(perUnit, unit, year) > 0)) return fail(`“${w}”: after the stroke comes how many values a decade`);
      const b = read(to, (step ? step.unit : perUnit) || after);
      if (b.error) return fail(`“${w}”: ${lower(b.error)}`);
      if (step && !step.unit && b.unit) step.value *= unitFactor(b.unit, unit, year);
      const a = read(from, b.unit);
      if (a.error) return fail(`“${w}”: ${lower(a.error)}`);
      after = a.unit;
      if (a.value === b.value) { lists.unshift([a.value]); continue; }
      const list = [];
      if (how === '/') {
        if (!(a.value > 0 && b.value > 0)) return fail(`“${w}”: steps by the decade need numbers above 0; for even steps write 0..100:10`);
        const n = Math.max(1, Math.round(Math.abs(Math.log10(b.value / a.value)) * number(per)));
        if (n > most) return fail(`More than ${most} values`);
        for (let k = 0; k <= n; k++) list.push(k === n ? b.value : a.value * (b.value / a.value) ** (k / n));
      } else {
        const by = step ? step.value : Math.abs(b.value - a.value) / 10;
        if (!(by > 0)) return fail(`“${w}”: the step after the colon must be above 0`);
        const n = Math.floor((Math.abs(b.value - a.value) / by) * (1 + 1e-12));
        if (n > most) return fail(`More than ${most} values`);
        for (let k = 0; k <= n; k++) list.push(a.value + Math.sign(b.value - a.value) * k * by);
      }
      lists.unshift(list);
    }
    for (const list of lists) list.forEach(add);
    return out.length > most ? fail(`More than ${most} values`) : { values: out, error: '' };
  }

  /* ---------------------------------------------------------------------
     Numbers as they are written
     --------------------------------------------------------------------- */

  const trimZeros = (s) => s.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  const trimExp = (s) => s.replace(/(\.\d*?[1-9])0+e/, '$1e').replace(/\.0+e/, 'e').replace('e+', 'e');

  /** A number in a text or a table; whole numbers with thousands commas, 1E+99 as "never". */
  function fmt(x, sig = 4) {
    if (x === null || x === undefined) return '–';
    if (typeof x === 'boolean') return x ? 'yes' : 'no';
    if (typeof x !== 'number') return String(x);
    if (Number.isNaN(x)) return '–';
    if (x >= 1e98) return 'never';
    if (x === 0) return '0';
    if (Number.isInteger(x) && Math.abs(x) < 1e15) return x.toLocaleString('en');
    const a = Math.abs(x);
    if (a >= 1e7 || a < 1e-4) return trimExp(x.toExponential(sig - 1));
    const s = x.toPrecision(sig);
    if (s.includes('e')) return Math.round(x).toLocaleString('en');                  // 189,442, not 1.894e+5
    return Math.abs(Number(s)) < 1000 ? trimZeros(s) : Number(s).toLocaleString('en', { maximumFractionDigits: 15 });
  }

  /** Years: whole numbers with thousands commas. */
  const fmtYears = (x) => (x === null || x === undefined || Number.isNaN(x) ? '–' : (x >= 1e98 ? 'never' : Math.round(x).toLocaleString('en')));

  /** A value as a field shows it: 15 digits, which is every digit of a default such as the workbook's AdvConst. */
  function numberText(v) {
    if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
    const a = Math.abs(v);
    if (a >= 1e6 || a < 1e-3) return trimExp(v.toExponential(14));
    return trimZeros(v.toPrecision(15));
  }

  /** A share as a percentage. */
  const pct = (x, sig = 3) => `${fmt(100 * x, sig)} %`;

  /* ---------------------------------------------------------------------
     Along a log axis, as Plotly's markup: powers of ten where it spans many
     decades, 1, 2 and 5 of each (or fewer, where there is less room) where
     it spans few, even steps where it is within one
     --------------------------------------------------------------------- */

  /** 10 to the power q. */
  const power = (q) => (q === 0 ? '1' : q === 1 ? '10' : `10<sup>${q < 0 ? '−' : ''}${Math.abs(q)}</sup>`);
  function inWords(v) {
    const q = Math.floor(Math.log10(v) + 1e-9);
    const m = Number((v / 10 ** q).toPrecision(5));
    return q >= -3 && q < 7 ? Number(v.toPrecision(5)).toLocaleString('en', { maximumFractionDigits: 8 }) : m === 1 ? power(q) : `${m}·${power(q)}`;
  }

  /**
   * The marks from 10^a to 10^b: `most` of them at the most, which has to be
   * 3 or more, or one more where there would be a single one else.
   * @returns {{tickvals: number[], ticktext: string[], small: number[]}} `small`: those that nothing is written at
   */
  function logTicks(a, b, most = 10) {
    const inside = (v) => { const x = Math.log10(v); return x >= a - 1e-9 && x <= b + 1e-9; };
    const many = (from, to, step) => Math.floor(to / step + 1e-9) - Math.ceil(from / step - 1e-9) + 1;
    const all = (digits) => { const out = []; for (let q = Math.floor(a); q <= b + 1e-9; q++) for (const m of digits) out.push(Number(`${m}e${q}`)); return out.filter(inside); };
    const marks = (tickvals, small, word = inWords) => ({ tickvals, ticktext: tickvals.map(word), small });
    const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    if (!(b > a)) return marks([10 ** a], []);
    if (b - a > 2.3) {
      const decade = (v) => Math.round(Math.log10(v));
      let step = 1;
      while (many(a, b, step) > most) step += 1;
      const big = (v) => decade(v) % step === 0;
      const tens = all([1]);
      const short = tens.every((v) => v >= 1 && v < 1e7);      // 1,000 years, not 10³
      return marks(tens.filter(big), step > 1 ? tens.filter((v) => !big(v)) : b - a < 7 ? all(digits.slice(1)) : [], short ? inWords : (v) => power(decade(v)));
    }
    if (b - a > 0.8) {
      const which = [[1, 2, 5], [1, 3], [1]].find((d) => all(d).length <= most);
      return marks(all(which), all(digits.filter((m) => !which.includes(m))));
    }
    const [lo, hi] = [10 ** a, 10 ** b];
    const few = Math.min(most, 7);
    const p = 10 ** Math.floor(Math.log10((hi - lo) / few));
    const steps = [p, 2 * p, 5 * p, 10 * p];
    const at = steps.findIndex((s) => many(lo, hi, s) <= few);
    const step = many(lo, hi, steps[at]) > 1 ? steps[at] : steps[at - 1];      // one mark alone says nothing of the scale
    return marks(Array.from({ length: many(lo, hi, step) }, (_, k) => (Math.ceil(lo / step - 1e-9) + k) * step), []);
  }

  /* ---------------------------------------------------------------------
     Groups of concentrations, in mol/L, as Plotly's markup or, for a file,
     as plain text
     --------------------------------------------------------------------- */

  /**
   * A concentration as m·10^k to `sig` digits. The digits stay (1.0·10⁻⁴), so
   * that a value rounded to a power of ten does not read as one; only a power
   * of ten itself is 10⁻⁴.
   */
  function conc(x, plain, sig = 2) {
    let k = Math.floor(Math.log10(x));
    let m = Number((x / Math.pow(10, k)).toPrecision(sig));
    if (m === 10) { m = 1; k += 1; }
    const ms = m.toFixed(sig - 1);
    if (plain) return `${ms}e${k}`;
    return x === Number(`1e${k}`) ? power(k) : `${ms}·${power(k)}`;
  }

  /** A band of ECModel.hsBands. */
  function bandLabel(b, plain) {
    const p = plain ? (k) => `1e${k}` : power;
    return b.below ? `below ${p(b.exp + 1)} M` : `${p(b.exp)}${plain ? ' to ' : '–'}${p(b.exp + 1)} M`;
  }

  /**
   * A group of ECModel.equalShareSplit: the range of its values, lowest to
   * highest, or the one value. Two digits, or three where two would make the
   * ends the same.
   */
  function intervalLabel({ lo, hi }, plain) {
    const ends = [2, 3].map((sig) => [conc(lo, plain, sig), conc(hi, plain, sig)]);
    const [a, b] = lo === hi || ends[0][0] !== ends[0][1] ? ends[0] : ends[1];
    return a === b ? `${a} M` : `${a}${plain ? ' to ' : '–'}${b} M`;
  }

  /** P99–P99.9: a group of ECModel.percentileSplit by its percentiles. */
  const pctLabel = (iv) => `P${iv.pLo}–P${iv.pHi}`;

  /* ---------------------------------------------------------------------
     Words
     --------------------------------------------------------------------- */

  /** "1 hole", "2 holes", "6,916 holes". */
  const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

  /** "a", "a and b", "a, b and c"; of more than `most`, the first ones and how many more. */
  function listed(items, most = 6) {
    const a = items.length > most ? [...items.slice(0, most - 1), `${items.length - most + 1} more`] : items;
    return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
  }

  /** Names in the order people put them: r2 before r10. */
  const natural = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });

  /** A name as part of a file's. */
  const stem = (name) => String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._+-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80);

  /** A file's name without its ending. */
  const bare = (name) => String(name || '').replace(/\.[A-Za-z0-9]{1,5}$/, '');

  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  return { YEAR, SULPHUR, number, ambiguous, noThousands, unitFactor, inUnit, quantity, values, fmt, fmtYears, numberText, pct, power, inWords, logTicks, conc, bandLabel, intervalLabel, pctLabel, count, listed, natural, stem, bare, capital };
}));
