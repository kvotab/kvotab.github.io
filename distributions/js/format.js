/* ==========================================================================
   distributions.html: NUMBERS IN AND OUT

   How a number is shown (to a number of significant figures, with an
   exponent outside 1e-4 to 1e6), how a number typed into a field is read
   (a decimal comma is accepted where it cannot be a separator), and how a
   list of numbers is read. Files and tables are datafile.js's.
   ========================================================================== */

/** A number for display; '—' for none, ∞ for an infinite one. */
export function fmt(v, sig = 5) {
  if (v === undefined || v === null || Number.isNaN(v)) return '—';
  if (v === Infinity) return '∞';
  if (v === -Infinity) return '−∞';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e-4 && a < 1e6) return String(+v.toPrecision(sig));
  const [m, e] = v.toExponential(Math.max(0, sig - 1)).split('e');
  const mant = m.includes('.') ? m.replace(/\.?0+$/, '') : m;
  return `${mant}e${e.replace('+', '')}`;
}

/** A statistic: 'undefined' where it does not exist (NaN), as fmt shows it otherwise. */
export function fmtStat(v, sig = 5) {
  return Number.isNaN(v) ? 'undefined' : fmt(v, sig);
}

/** How long a job took, given in milliseconds: '40 ms', '2.3 s'. */
export function fmtTook(ms) {
  const whole = Math.max(1, Math.round(ms));
  return whole < 1000 ? `${whole} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** A number written into a field: twelve figures, which is what a person would type, without the noise of the last bits. */
export function fmtField(v) {
  if (!Number.isFinite(v)) return '';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e-6 && a < 1e12) return String(+v.toPrecision(12));
  return fmt(v, 12);
}

/** A number typed into a field, or NaN. "1,5" is 1.5; a typographic minus counts. */
export function parseNum(text) {
  if (typeof text === 'number') return text;
  let s = String(text ?? '').trim().replace(/[−–]/g, '-').replace(/\s+/g, '');
  if (!s) return NaN;
  if (/^[-+]?\d+,\d*([eE][-+]?\d+)?$/.test(s)) s = s.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) {
    if (/^[-+]?(inf|infinity|∞)$/i.test(s)) return s.startsWith('-') ? -Infinity : Infinity;
    return NaN;
  }
  return Number(s);
}

/** A count as it was typed, without what marks off its thousands: it has no decimals, so 10,000 and 10.000 are ten thousand, as 10 000 is. */
export function countText(text) {
  const s = String(text ?? '').trim();
  return /^[-+−–]?[1-9]\d{0,2}([.,'’\s])\d{3}(\1\d{3})*$/.test(s) ? s.replace(/[.,'’\s]/g, '') : s;
}

/** The number typed into a field for a count, or NaN. */
export const parseCount = (text) => (typeof text === 'number' ? text : parseNum(countText(text)));

/**
 * The numbers in a block of text, separated by white space, commas or
 * semicolons (with decimalComma, by white space and semicolons only, a
 * comma being part of a number). Tokens that are not numbers are counted,
 * limits ("<0.5") among them unless something that reads them (limits.js) is
 * given.
 */
export function parseNumberList(text, decimalComma = false, { limit = null } = {}) {
  const joined = limit ? String(text ?? '').replace(/([<>≤≥]=?)\s+(?=[-+−–]?[\d.,])/g, '$1') : String(text ?? '');
  const tokens = joined.split(decimalComma ? /[\s;]+/ : /[\s,;]+/).filter(Boolean);
  const values = [];
  const limits = [];
  let skipped = 0;
  for (const t of tokens) {
    /* parseNum reads a single comma as the decimal mark; without decimalComma
       the commas were separators and none is left in a token */
    const v = parseNum(t);
    const l = limit && !Number.isFinite(v) ? limit(t, parseNum) : null;
    if (Number.isFinite(v)) values.push(v);
    else if (l) limits.push(l);
    else skipped++;
  }
  return limit ? { values, skipped, limits } : { values, skipped };
}

/**
 * Whether the commas of a block of text look like decimal marks: each inside
 * a number of its own ("1,5 2,25"), and no number written with a point.
 */
export function looksDecimalComma(text) {
  const tokens = String(text ?? '').split(/[\s;]+/).filter((t) => t.includes(','));
  return tokens.length > 0 && tokens.every((t) => /^[-+−–]?\d+,\d+([eE][-+]?\d+)?$/.test(t)) && !/\d\.\d/.test(text);
}

/**
 * The percentiles of a list as it was typed, those above 0 and below 100 and
 * no more than `most` of them, and whether that is all of what was typed. With
 * semicolons in the list a comma is a decimal mark ("2,5; 97,5").
 */
export function parsePercentiles(text, most = Infinity) {
  const { values, skipped } = parseNumberList(text, /;/.test(text) && looksDecimalComma(text));
  const within = values.filter((p) => p > 0 && p < 100);
  return { values: within.slice(0, most), all: !skipped && within.length === values.length && within.length <= most };
}

/** Pairs of numbers, one pair per line ("x v"), for the tables. */
export function parsePairs(text, decimalComma = false) {
  const rows = [];
  let bad = 0;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const { values } = parseNumberList(line, decimalComma);
    if (values.length === 2) rows.push(values); else bad++;
  }
  return { rows, bad };
}

/** HTML-escaped text, for the one place untrusted text meets markup: Plotly's names. */
export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** A CSV cell, safe from formula injection (kvot-safe.js's rule when loaded). */
export function csvCell(v) {
  if (typeof globalThis.kvotCsvCell === 'function') return globalThis.kvotCsvCell(v);
  const s = String(v ?? '');
  const t = /^[=+@\t\r\n-]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** A CSV file of rows, with the byte-order mark Excel needs to read UTF-8. */
export function csvText(rows) {
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

/**
 * The name of a file: the plain one, or, where the set has a name, that and
 * what the file has of it. No sign a system refuses in a name is let through.
 *
 * @param {string} title   of the set, or ''
 * @param {string} plain   'distribution-fits.csv'
 * @param {string} [what]  'fits'
 */
export function fileNamed(title, plain, what = '') {
  const name = String(title ?? '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/^[. ]+|[. ]+$/g, '');
  return name ? `${name}${what ? ` - ${what}` : ''}${plain.slice(plain.lastIndexOf('.'))}` : plain;
}

/** Save text, or a Blob as it is, as a file. */
export function download(name, content, type = 'text/csv;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
