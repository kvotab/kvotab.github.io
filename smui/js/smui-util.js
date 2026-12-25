/* ==========================================================================
   SMUI.HTML: SHARED PIECES

   The page is a statistics workbench in the manner of JMP: a data table,
   launch dialogs that cast columns into roles, and reports of outline
   boxes whose red-triangle menus add analyses. The statistics are
   statsmodels (with numpy, scipy and pandas) running in Pyodide in a Web
   Worker; the table, the graphs and the reports are this page's own.

   Everything hangs off one namespace, SM:

     SM.util      this file: events, formatting, DOM building, random numbers
     SM.Table     the data table (smui-table.js)
     SM.io        reading and writing files, the example tables (smui-io.js)
     SM.grid      the data grid (smui-grid.js)
     SM.panels    the Columns and Rows panels (smui-panels.js)
     SM.engine    the Pyodide worker (smui-engine.js, smui-worker.mjs)
     SM.report    report windows and their parts (smui-report.js)
     SM.launch    launch dialogs (smui-launch.js)
     SM.platforms the analysis platforms, one file each (smui-p-*.js)
     SM.app       the page: menus, tabs, state (smui-app.js)
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});

  /* ---- events ----------------------------------------------------------- */
  class Emitter {
    constructor() { this._h = Object.create(null); }
    on(type, fn) { (this._h[type] || (this._h[type] = [])).push(fn); return () => this.off(type, fn); }
    off(type, fn) { const a = this._h[type]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
    emit(type, detail) {
      for (const fn of (this._h[type] || []).slice()) {
        try { fn(detail); } catch (e) { console.error(`SM: a '${type}' handler failed`, e); }
      }
    }
  }

  /* ---- numbers as JMP shows them ------------------------------------------
     Estimates to about seven significant digits, integers as integers,
     very large or small magnitudes in exponent form, a missing value as a
     dot. p-values to four decimals, below 0.0001 as <.0001, and an
     asterisk when below the significance level. opts.sig: so many digits;
     with opts.far the exponent form has them all, not five at the most. */
  function fmt(x, opts = {}) {
    if (x == null || x === '' || (typeof x === 'number' && Number.isNaN(x))) return '.';
    if (typeof x === 'string') return x === 'Infinity' ? '∞' : x === '-Infinity' ? '−∞' : x;
    if (typeof x !== 'number') return String(x);
    if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
    const digits = opts.digits;
    if (digits != null) return minus(x.toFixed(digits));
    if (Number.isInteger(x) && Math.abs(x) < 1e15) return minus(String(x));
    const a = Math.abs(x);
    const sig = opts.sig || 7;
    if (a !== 0 && (a >= 10 ** Math.max(9, sig) || a < 1e-4)) {
      const s = x.toExponential(Math.max(0, (opts.far ? sig : Math.min(sig, 5)) - 1)).replace('e+', 'e');
      return minus(opts.far ? s.replace(/\.?0+e/, 'e') : s);
    }
    let s = x.toPrecision(sig);
    if (s.includes('e')) return minus(Number(s).toString());
    if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return minus(s);
  }
  const minus = (s) => s.replace(/^-/, '−');

  /* The smallest and the largest number of a column, kept until the table changes (NaN and NaN where it has none). */
  const bounds = new WeakMap();
  function boundsOf(c) {
    if (!c.values) return [NaN, NaN];
    const got = bounds.get(c), now = SM.table && SM.table.changes ? SM.table.changes() : 0;
    if (got && got.values === c.values && got.now === now) return got.at;
    let lo = Infinity, hi = -Infinity;
    for (const v of c.values) if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const at = lo <= hi ? [lo, hi] : [NaN, NaN];
    bounds.set(c, { values: c.values, now, at });
    return at;
  }

  /* How many significant digits tell numbers as large as `most` apart that differ by `apart` at the most, where the usual
     seven do not (seconds since 1970, metres north of the equator); 0 where they do. */
  function digitsFor(most, apart) {
    const far = Math.log10(Math.abs(most) / apart), whole = Math.floor(Math.log10(Math.abs(most))) + 1;
    return apart > 0 && far > (whole > 9 ? 1 : 3) ? Math.min(15, Math.max(whole, Math.ceil(far) + 5)) : 0;
  }
  // The same for the values of a column of numbers, and what fmt() takes for one of them: { sig, far }, or {} where the usual digits do.
  function digitsOf(c) {
    const [lo, hi] = boundsOf(c), sig = digitsFor(Math.max(Math.abs(lo), Math.abs(hi)), hi - lo);
    return sig ? { sig, far: true } : {};
  }
  /* With how many digits the coefficients of these columns, and an intercept, stand in an equation for it to give what the fit does:
     sig, or more where a column lies far from zero beside what is between its values. Its term and the intercept then nearly cancel. */
  function equationDigits(sig, more, ...cols) {
    const of = (c) => { const [lo, hi] = boundsOf(c); return hi > lo ? Math.ceil(Math.log10(Math.max(Math.abs(lo), Math.abs(hi)) / (hi - lo))) + more : 0; };
    const most = Math.min(15, Math.max(sig, ...cols.filter((c) => c && c.isNumeric).map(of)));
    return { sig: most, far: most > sig };
  }
  // The number v for a field of a dialog: with sig significant digits, or as many more as it takes beside what lies `apart` from it.
  const shortened = (v, apart, sig = 6) => (Number.isFinite(v) ? +v.toPrecision(Math.min(17, apart > 0 ? Math.max(sig, Math.ceil(Math.log10(Math.abs(v) / apart)) + sig - 1) : 17)) : v);

  function fmtP(p, alpha = 0.05) {
    if (p == null || (typeof p === 'number' && Number.isNaN(p))) return '.';
    if (typeof p !== 'number') return String(p);
    const star = p < alpha ? '*' : '';
    if (p < 0.0001) return `<.0001${star}`;
    return `${p.toFixed(4)}${star}`;
  }

  function fmtPct(x, digits = 1) {
    if (x == null || Number.isNaN(x)) return '.';
    return `${(100 * x).toFixed(digits)}%`;
  }

  /* ---- times of day --------------------------------------------------------
     A time is a number of seconds after midnight, 30600 for 08:30, as SPSS,
     SAS and pandas count it, and a column's format only shows it as one:
     { kind: 'time', digits, short }, hh:mm:ss with so many decimals, or hh:mm
     when short. The hours go on past 24 (25:30:00, a length of time), and
     what lies before midnight has a minus sign. What there is no room for is
     cut off, as on a clock: 08:59:59.7 is 08:59:59. */
  const MOST_SECONDS = 1e9;          // some thirty years: a larger number is no time, and shown as the number it is
  const two = (n) => String(n).padStart(2, '0');
  const isTime = (format) => !!format && format.kind === 'time';

  function fmtTime(v, { digits = 0, short = false } = {}) {
    if (typeof v !== 'number' || !(Math.abs(v) < MOST_SECONDS)) return fmt(v);
    // (by the millionth of a second: 30600 may come as 30599.9999999999)
    const us = Math.round(Math.abs(v) * 1e6), s = Math.floor(us / 1e6), d = short ? 0 : Math.max(0, Math.min(6, Math.round(digits) || 0));
    const t = `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}${short ? '' : `:${two(s % 60)}`}${d ? `.${String(us % 1e6).padStart(6, '0').slice(0, d)}` : ''}`;
    return v < 0 && /[1-9]/.test(t) ? `−${t}` : t;
  }

  /* How a column of times is best shown, by its values: hh:mm when all are
     whole minutes, else with the seconds, and as many decimals of them as
     the values have, three at most. Statistics of a column of times, such as
     the means of its groups, have one digit more than that column (of) shows. */
  function timeFormat(values, of = null) {
    let short = true, digits = 0;
    const most = of && values.some((v) => Math.abs(v) >= 60) ? (of.short ? 0 : Math.min(3, (of.digits || 0) + 1)) : 3;
    for (const v of values) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const us = Math.round(Math.abs(v) * 1e6);
      if (us % 6e7 === 0) continue;
      short = false;
      if (us % 1e6) digits = Math.max(digits, us % 1e5 === 0 ? 1 : us % 1e4 === 0 ? 2 : 3);
      if (digits === 3) break;
    }
    return short ? { kind: 'time', short: true } : { kind: 'time', digits: Math.min(digits, most) };
  }

  /* v to so many decimals (six at most), and just half way to the even one,
     30622.5 to 30622: as Python rounds, so that the code a report gives
     writes what the report shows. The mean of eight whole minutes is half way
     between two seconds as often as not. */
  function roundEven(v, digits) {
    const k = Math.abs(v) * 10 ** digits, n = Math.floor(k);
    const half = k - n === 0.5 && /^50*$/.test(Math.abs(v).toFixed(100).split('.')[1].slice(digits));   // (all its digits: 1.115 is a little less than its name)
    return half ? Math.sign(v) * (n + n % 2) / 10 ** digits : Number(v.toFixed(digits));
  }

  /* A time among a report's numbers, such as a mean: rounded, a digit finer
     than its column shows its times (the mean of 08:30 and 08:31 is
     08:30:30), and to three digits at least (a difference of 00:00:00.0125). */
  function fmtTimeStat(v, format) {
    if (typeof v !== 'number' || !(Math.abs(v) < MOST_SECONDS)) return fmt(v);
    const { short = false, digits = 0 } = isTime(format) ? format : {}, a = Math.abs(v);
    const most = Math.min(6, Math.max(short ? 0 : digits + 1, a > 0 && a < 100 ? 2 - Math.floor(Math.log10(a)) : 0));
    const x = roundEven(v, most), us = Math.round(Math.abs(x) * 1e6);
    if (short && us % 6e7 === 0) return fmtTime(x, { short });
    return fmtTime(x, { digits: Math.max(short ? 0 : digits, us % 1e6 ? String(us % 1e6).padStart(6, '0').replace(/0+$/, '').length : 0) });
  }

  /* A time with all its digits and a plain minus sign, as files and copied
     cells have it: 08:30:00, 08:30:00.25, -00:30:00. Always with the
     seconds, without which a length of time and pandas cannot be read; read
     back (SM.readText.time) it is the same number. */
  function timeText(v) {
    if (typeof v !== 'number' || !(Math.abs(v) < MOST_SECONDS)) return String(v);
    const [, whole, part = '', e = '0'] = /^(\d+)(?:\.(\d+))?(?:e([-+]\d+))?$/.exec(String(Math.abs(v)));
    const k = Number(e), s = k < 0 ? 0 : Number(whole), frac = k < 0 ? `${'0'.repeat(-k - whole.length)}${whole}${part}` : part;
    return `${v < 0 ? '-' : ''}${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}${frac ? `.${frac}` : ''}`;
  }

  /* ---- dates, and lengths of time ------------------------------------------
     A date is a number of milliseconds since 1970 (UTC), and its column's
     format, { kind: 'date' } or { kind: 'datetime' }, shows it as one. What a
     report works out from such a column is a date itself (a mean, a quantile,
     a prediction) or a length of time (a standard deviation, a difference, a
     residual). A length has a format that only the reports use, { kind:
     'span', unit }: so many days, hours, minutes or seconds (SM.dates.spanOf
     says which for a column). */
  const DAY = 86400000;
  const SPAN_UNITS = Object.freeze({ day: [DAY, 'day', 'days'], h: [3600000, 'h', 'h'], min: [60000, 'min', 'min'], s: [1000, 's', 's'] });
  const FIRST_DATE = -62135596800000, PAST_DATES = 253402300800000;      // the years 1 to 9999: what lies outside them is no date, and shown as the number it is
  const isDate = (format) => !!format && (format.kind === 'date' || format.kind === 'datetime');
  const isSpan = (format) => !!format && format.kind === 'span';
  // A format of a report's own, { text(v) }, such as that of the places on the circle of the year.
  const isOwn = (format) => !!format && typeof format.text === 'function';
  // Whether a format shows a number as something else than a number.
  const isTimely = (format) => isTime(format) || isDate(format) || isSpan(format) || isOwn(format);
  const inDates = (v) => typeof v === 'number' && v >= FIRST_DATE && v < PAST_DATES;

  // yyyy-mm-dd, or yyyy-mm-dd hh:mm:ss: as a column of dates shows its cells, and the files have them.
  function formatDate(ms, kind = 'date') {
    if (Number.isNaN(ms)) return '';
    if (!inDates(ms)) return fmt(ms);
    const d = new Date(Math.round(ms)), day = `${String(d.getUTCFullYear()).padStart(4, '0')}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
    return kind === 'datetime' ? `${day} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}` : day;
  }

  /* A date with all that it has, as the files and texts made from it have it:
     as a column of its kind shows it, and a time of day that such a column
     leaves out too, to the millisecond (every digit of a number is written).
     A number that is no date stays one. */
  function dateText(v, kind = 'date') {
    if (!inDates(v)) return String(v);
    const at = Math.round(v), ms = ((at % 1000) + 1000) % 1000;
    return `${formatDate(at, at % DAY ? 'datetime' : kind)}${ms ? `.${String(ms).padStart(3, '0')}` : ''}`;
  }

  /* A date among a report's numbers, such as a mean: finer than its column
     shows its dates, the mean of 2024-03-01 and 2024-03-02 is 2024-03-01
     12:00. A column of dates has whole minutes, one of dates and times whole
     seconds, and with fine their thousandths. What lies before the year 1 or
     after 9999, such as a limit of an estimate that the data hardly tell, is
     said to. */
  function fmtDateStat(v, { kind = 'date', fine = false } = {}) {
    if (!Number.isFinite(v)) return fmt(v);
    const step = kind === 'date' ? 60000 : fine ? 1 : 1000, x = step * roundEven(v / step, 0), left = ((x % 1000) + 1000) % 1000;
    if (!inDates(v) || !inDates(x)) return v < 0 ? '< 0001-01-01' : '> 9999-12-31';
    if (kind === 'date') return x % DAY === 0 ? formatDate(x) : formatDate(x, 'datetime').slice(0, 16);
    return `${formatDate(x, 'datetime')}${left ? `.${String(left).padStart(3, '0').replace(/0+$/, '')}` : ''}`;
  }

  // A length of time, of so many milliseconds: 12.35 days, 1 day, −3.2 h.
  function fmtSpan(v, { unit = 'day' } = {}, { sig = 5 } = {}) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fmt(v);
    const [size, one, many] = SPAN_UNITS[unit] || SPAN_UNITS.day, n = fmt(Number((v / size).toPrecision(Math.max(12, sig))), { sig });
    return `${n} ${n === '1' || n === '−1' ? one : many}`;
  }

  /* A number of a report as its format shows it: a time, a date, a length of
     time, or a number (opts as fmt takes them). */
  const fmtAs = (v, format, opts) => (isTime(format) ? fmtTimeStat(v, format) : isDate(format) ? fmtDateStat(v, format) : isSpan(format) ? fmtSpan(v, format, opts && opts.far ? { sig: Math.max(5, opts.sig) } : {}) : isOwn(format) ? format.text(v) : fmt(v, format && format.sig ? { ...opts, far: true, sig: Math.max(format.sig, (opts && opts.sig) || 0) } : opts));

  // How a column of such dates is shown: with the time of day where one of them has one (half a millisecond is the rounding of a sum).
  const dateFormat = (values) => ({ kind: values.some((v) => Number.isFinite(v) && Math.abs(v - DAY * Math.round(v / DAY)) >= 0.5) ? 'datetime' : 'date' });

  /* ---- DOM, text nodes only ------------------------------------------------ */
  // An iPhone's pad of digits has no minus sign, nor an e: where a number of any kind is typed (inputmode decimal), it shows its whole keyboard.
  const SIGNLESS = /iPhone|iPod/.test((root.navigator && root.navigator.userAgent) || '');
  function el(tag, attrs, ...children) {
    const e = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false || (SIGNLESS && k === 'inputmode' && v === 'decimal')) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
        else if (k === 'dataset') Object.assign(e.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else if (v === true) e.setAttribute(k, '');
        else e.setAttribute(k, String(v));
      }
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return e;
  }

  function svg(tag, attrs, ...children) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, String(v));
    for (const c of children.flat(Infinity)) if (c) e.append(c);
    return e;
  }

  /* The modeling-type icons: blue for continuous, green for ordinal, red
     for nominal -- the convention JMP users read at a glance. */
  function typeIcon(type, size = 12) {
    const s = svg('svg', { viewBox: '0 0 12 12', width: size, height: size, class: `sm-type sm-type-${type}`, 'aria-hidden': 'true' });
    if (type === 'continuous') {
      s.append(svg('path', { d: 'M1.5 10.5 L10.5 10.5 L10.5 1.5 Z', fill: 'currentColor' }));
    } else if (type === 'ordinal') {
      s.append(svg('rect', { x: 1, y: 7, width: 2.4, height: 3.5, fill: 'currentColor' }),
        svg('rect', { x: 4.8, y: 4.5, width: 2.4, height: 6, fill: 'currentColor' }),
        svg('rect', { x: 8.6, y: 1.5, width: 2.4, height: 9, fill: 'currentColor' }));
    } else {
      s.append(svg('rect', { x: 1, y: 4, width: 2.4, height: 6.5, fill: 'currentColor' }),
        svg('rect', { x: 4.8, y: 1.5, width: 2.4, height: 9, fill: 'currentColor' }),
        svg('rect', { x: 8.6, y: 6, width: 2.4, height: 4.5, fill: 'currentColor' }));
    }
    return s;
  }

  const TYPE_LABEL = { continuous: 'Continuous', ordinal: 'Ordinal', nominal: 'Nominal' };

  /* ---- random numbers for the example tables ------------------------------
     sfc32 seeded from a string: the same seed gives the same table in every
     browser. */
  function rng(seed = 'smui') {
    let h = 1779033703 ^ String(seed).length;
    for (let i = 0; i < String(seed).length; i++) { h = Math.imul(h ^ String(seed).charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    const next = () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
    let a = next(), b = next(), c = next(), d = next();
    const u = () => {
      a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
      let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0;
      return (t >>> 0) / 4294967296;
    };
    let spare = null;
    const normal = (mu = 0, sd = 1) => {
      if (spare != null) { const z = spare; spare = null; return mu + sd * z; }
      let x, y, r;
      do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0);
      const f = Math.sqrt(-2 * Math.log(r) / r);
      spare = y * f;
      return mu + sd * x * f;
    };
    const pick = (arr) => arr[Math.floor(u() * arr.length)];
    const int = (lo, hi) => lo + Math.floor(u() * (hi - lo + 1));
    return { u, normal, pick, int };
  }

  /* ---- odds and ends -------------------------------------------------------- */
  let uidN = 0;
  const uid = (p = 'sm') => `${p}${++uidN}`;

  function debounce(fn, ms) {
    let t = null;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  function download(name, data, type = 'text/plain') {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* A Python string literal for generated code. */
  const pyStr = (s) => JSON.stringify(String(s));
  /* A number as Python reads it: NaN and the infinities as float("nan") and float("inf"). */
  const pyNum = (v) => (Number.isFinite(v) ? String(v) : Number.isNaN(v) ? 'float("nan")' : v > 0 ? 'float("inf")' : '-float("inf")');
  /* A value of the table as a Python literal: a number as pyNum writes it, anything else as a string. */
  const pyLit = (v) => (typeof v === 'number' ? pyNum(v) : pyStr(v));
  /* A whole number from a field or an option: d when it is empty or not a number. */
  const int = (v, d = 0) => (v == null || v === '' || !Number.isFinite(Number(v)) ? d : Math.round(Number(v)));
  /* A colour #rrggbb (or #rgb) with an opacity, as CSS's rgba(); any other colour as it is. */
  function rgba(hex, a) {
    const h = String(hex).replace('#', '');
    const v = /^[0-9a-f]{6}$/i.test(h) ? h : /^[0-9a-f]{3}$/i.test(h) ? h.replace(/./g, '$&$&') : null;
    return v ? `rgba(${parseInt(v.slice(0, 2), 16)}, ${parseInt(v.slice(2, 4), 16)}, ${parseInt(v.slice(4, 6), 16)}, ${a})` : hex;
  }
  /* A graph's size in pixels as matplotlib's inches: the code draws it at 100 pixels an inch. */
  const inches = (px) => String(Math.round(px) / 100);
  /* A value as JSON with every character past ASCII as \u escapes: how
     Python's json.dumps writes it, so a name finds itself in the backend's code. */
  const pyJson = (v) => JSON.stringify(v).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  /* Text a regular expression matches as it is. */
  const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* Text in HTML (innerHTML, an SVG's markup): &, < and > as entities. */
  const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /* Text in a comment of generated code: line breaks and the other control
     characters become one space, so a name or value from the table never
     ends the comment and starts a line of code of its own (a table from a
     file is hostile input). */
  const oneLine = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ');

  /* Column names in a patsy formula: Q("...") unless a plain identifier
     that is neither a Python keyword nor patsy's C, I or Q. */
  const PY_KEYWORDS = new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except',
    'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield', 'C', 'I', 'Q']);
  const q = (name) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !PY_KEYWORDS.has(name) ? name : `Q(${pyStr(name)})`);

  function quantileSorted(sorted, p) {
    const n = sorted.length;
    if (!n) return NaN;
    const h = (n - 1) * p;
    const lo = Math.floor(h);
    return lo + 1 < n ? sorted[lo] + (h - lo) * (sorted[lo + 1] - sorted[lo]) : sorted[lo];
  }

  function themeColors() {
    const css = getComputedStyle(document.documentElement);
    const v = (name, fb) => (css.getPropertyValue(name).trim() || fb);
    return {
      text: v('--text-primary', '#161b22'), muted: v('--text-muted', '#5d6773'), grid: v('--border-color', '#dbe0e6'),
      surface: v('--bg-surface', '#f8f9fb'), accent: v('--color-kvot-accent', '#b4533f'),
      bright: v('--color-kvot-bright', '#f3b87b'), link: v('--link-color', '#a5432f'),
      dark: document.documentElement.getAttribute('data-theme') === 'dark',
    };
  }

  /* A qualitative palette readable on both themes, for groups and levels. */
  const PALETTE = ['#2f6690', '#d9822b', '#3a7d44', '#b0413e', '#6c5b7b', '#1f9e89', '#c0a000', '#8c564b', '#e377c2', '#7f7f7f', '#17becf', '#9467bd'];

  /* The standard normal quantile (Acklam's rational approximation, relative
     error below 1.2e-9) and distribution function (erfc by Numerical
     Recipes' Chebyshev fit, 1.2e-7). Enough for plotting positions and
     saved scores; the tests themselves are computed in Python. */
  function qnorm(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.3577518672690, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const lo = 0.02425;
    let q, r;
    if (p < lo) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - lo) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  function pnorm(x) {
    const z = Math.abs(x) / Math.SQRT2;
    const t = 1 / (1 + 0.5 * z);
    const erfc = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? 1 - erfc / 2 : erfc / 2;
  }

  /* Ranks with ties averaged, 1-based, of an array of numbers. */
  function ranks(x) {
    const idx = x.map((_, i) => i).sort((a, b) => x[a] - x[b]);
    const r = new Array(x.length);
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && x[idx[j + 1]] === x[idx[i]]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) r[idx[k]] = avg;
      i = j + 1;
    }
    return r;
  }

  /* A row's colour: 0-11 are the palette, 100-163 a blue-grey-red ramp
     (Color by Column on a continuous column). */
  function colorOf(idx) {
    if (idx == null || idx < 0) return null;
    if (idx >= 100) return ramp(Math.min(63, idx - 100) / 63);
    return PALETTE[idx % PALETTE.length];
  }

  function ramp(t) {
    const stops = [[47, 110, 199], [176, 176, 176], [192, 57, 43]];
    const k = t < 0.5 ? 0 : 1;
    const u = t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
    const a = stops[k], b = stops[k + 1];
    const c = a.map((v, i) => Math.round(v + u * (b[i] - v)));
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }

  /* A click in a list whose items can be selected together, as in JMP and
     the system's own lists: a plain click selects that item alone (a click
     on the only one selected clears it), ctrl/⌘ adds or takes away one,
     shift selects the sweep from the item clicked last (with ctrl/⌘ too:
     added to the selection). ids: the items in the list's order; sel: the
     selected ids (a Set, changed in place); mark: { anchor, at }, kept with
     the list between clicks. */
  function listClick(ev, id, ids, sel, mark) {
    mark.at = id;
    const mod = !!(ev && (ev.metaKey || ev.ctrlKey));
    if (ev && ev.shiftKey && mark.anchor != null && ids.includes(mark.anchor) && ids.includes(id)) {
      const a = ids.indexOf(mark.anchor), b = ids.indexOf(id);
      if (!mod) sel.clear();
      for (let k = Math.min(a, b); k <= Math.max(a, b); k++) sel.add(ids[k]);
      return;      // the anchor stays, so the sweep can be widened or narrowed
    }
    if (mod) { if (sel.has(id)) sel.delete(id); else sel.add(id); }
    else { const only = sel.size === 1 && sel.has(id); sel.clear(); if (!only) sel.add(id); }
    mark.anchor = id;
  }

  /* The keys of such a list: an arrow, Home, End or a page goes to an item
     and selects it alone, with shift all from the item the sweep began at;
     with ctrl/⌘ it goes there and selects nothing, and the space bar adds
     that item or takes it away; ctrl/⌘+A selects all. mark.at: the item the
     keyboard is at. Whether the key was one of these. */
  function listKeys(ev, ids, sel, mark, page = 10) {
    const mod = ev.ctrlKey || ev.metaKey, k = ev.key;
    if (!ids.length || ev.altKey) return false;
    const i = ids.indexOf(mark.at), last = ids.length - 1;
    const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? last : i - 1, Home: 0, End: last, PageDown: i + page, PageUp: i - page }[k];
    if (to !== undefined) {
      mark.at = ids[Math.max(0, Math.min(last, to))];
      if (mod) return true;
      const a = ids.indexOf(mark.anchor), b = ids.indexOf(mark.at);
      sel.clear();
      if (ev.shiftKey && a >= 0) for (let j = Math.min(a, b); j <= Math.max(a, b); j++) sel.add(ids[j]);
      else { sel.add(mark.at); mark.anchor = mark.at; }
    } else if (k === ' ' && i >= 0) {
      if (sel.has(mark.at)) sel.delete(mark.at); else sel.add(mark.at);
      mark.anchor = mark.at;
    } else if (mod && !ev.shiftKey && k.toLowerCase() === 'a') { sel.clear(); for (const id of ids) sel.add(id); } else return false;
    return true;
  }

  /* A list with some of its items a place further up (by -1) or down (1):
     those together, in their order, past the item beside them. The same list
     when they are at the end already. */
  function shifted(list, is, by) {
    const at = list.map((x, i) => (is(x) ? i : -1)).filter((i) => i >= 0);
    if (!at.length || at.length === list.length) return list;
    const first = at[0], last = at[at.length - 1], rest = list.filter((x) => !is(x));
    const to = by < 0 ? Math.max(0, first - 1) : Math.min(rest.length, last + 2 - at.length);
    return [...rest.slice(0, to), ...at.map((i) => list[i]), ...rest.slice(to)];
  }

  SM.util = Object.freeze({
    Emitter, fmt, boundsOf, digitsFor, digitsOf, equationDigits, shortened, fmtP, fmtPct, isTime, fmtTime, fmtTimeStat, timeFormat, timeText, isDate, isSpan, isOwn, isTimely, formatDate, dateText, fmtDateStat, fmtSpan, fmtAs, dateFormat, SPAN_UNITS, el, svg, typeIcon, TYPE_LABEL, rng, uid, debounce, download, pyStr, pyNum, pyLit, pyJson, inches, escRe, escHtml, int, rgba, oneLine, q, quantileSorted,
    themeColors, PALETTE, colorOf, ramp, qnorm, pnorm, ranks, listClick, listKeys, shifted,
  });
}(typeof self !== 'undefined' ? self : this));
