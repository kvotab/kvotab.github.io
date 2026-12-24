/* ==========================================================================
   SKB QC SUMMARY (skb_qa_summary.html): the words, the numbers and the state

   The page is a set of classic scripts that share their top-level names, in
   this order: the words and small helpers here, the model
   (skb-qa-model.js), what differs between two states of it
   (skb-qa-compare.js), then the page's own parts, and skb-qa-app.js, which
   starts it. Nothing in the first three touches the page, so the tests run
   them in Node.

   The page reads the QC review of the input data from three kinds of file:

   - source workbooks (the Excel folder): sheets with an ID column and the
     three review columns, QC reviewer, QC comment and QC status. Each row
     is a value; a parameter is an ID in a workbook, over one row or the
     rows of a time series.
   - input-set exports (the QC folder): one workbook per input set, the
     parameter file <set>.h5 a calculation case reads, with every value in
     it and the workbook, sheet and row it was read from. Tracing those
     back to the source workbooks gives each input set the QC state of the
     very rows it uses, after the set's own workbooks have overridden the
     common ones.
   - calculation cases (the config folder): TOML files, with link.toml and
     data.toml, which say which input sets each case reads.

   Nothing leaves the browser.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/* The one stamp of the scripts and modules loaded when they are first needed.
   The page's own tags and the modules' imports carry the same one. */
const STAMP = '20261224';
const $ = (id) => document.getElementById(id);

/* ---- The words of the review ------------------------------------------------ */
/*
  The three review columns were headed QA and are now QC. Both spellings are
  read, QC first: five of the workbooks this was built for still carry the QA
  heading, and they hold real review data. Dropping a sheet over the letter in
  its heading would lose it without saying so.

  The statuses a QC review moves through, in that order, which is the order
  they are listed and filtered in rather than the alphabetical one.

  A value outside this list is kept and shown after them, never dropped and
  never silently counted as approved: a status the page does not recognise is
  the thing most worth seeing.
*/
const STATUS_ORDER = ['Preliminary', 'In review', 'OK-PSAR', 'OK-UPSAR', 'OK-FSAR'];
const APPROVED = new Set(['ok-psar', 'ok-upsar', 'ok-fsar']);
const MIXED = 'Mixed';
const BLANK = '(Blank)';
/* The bars run from done to not started: approved, in review, preliminary, then what is not one status. */
const BAR_ORDER = ['OK-FSAR', 'OK-UPSAR', 'OK-PSAR', 'In review', 'Preliminary'];
const STATUS_STYLE = { 'OK-FSAR': 'fsar', 'OK-UPSAR': 'upsar', 'OK-PSAR': 'psar', 'In review': 'review', Preliminary: 'prelim', [MIXED]: 'mixed', [BLANK]: 'blank' };
const styleOf = (label) => STATUS_STYLE[label] || 'other';

const { composed, normalize } = QcSheet;
const display = (v) => String(v ?? '').trim() || BLANK;
/*
  The one spelling of a status, used for the bars, the filter, the table and
  the export alike. Case is not part of the vocabulary, so a cell reading
  "ok-fsar" is the OK-FSAR status - counted, filtered and shown as one thing.
  A value outside the vocabulary is passed through as typed, because there is
  nothing to canonicalise it to and hiding it would be the wrong answer.
*/
const STATUS_BY_WORD = new Map(STATUS_ORDER.map((label) => [normalize(label), label]));
function statusLabel(v) {
  const raw = String(v ?? '').trim();
  if (!raw) return BLANK;
  return STATUS_BY_WORD.get(normalize(raw)) ?? raw;
}
const isApproved = (label) => APPROVED.has(normalize(label));
const isKnownStatus = (label) => label === BLANK || STATUS_BY_WORD.has(normalize(label));
/* The status a word outside the list was most likely meant as: the same letters, whatever is between them. */
const letters = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9åäö]/g, '');
const likelyStatus = (label) => STATUS_ORDER.find((s) => letters(s) === letters(label))
  ?? (letters(label).length >= 5 ? STATUS_ORDER.find((s) => letters(s).startsWith(letters(label))) : undefined);

/* ---- The state: what was read, and what is derived from it -------------------- */
/* A file is known by its path, its folder and its name together, so two
   workbooks of one name in two folders are two files. */
let rows = [], validSheets = [], loadedFiles = [], exportFiles = [];
let tomlFiles = [], cases = null, lib = null;
/* 'path|||sheet' → the QC sheet's columns; path → its sheets with an ID column and no QC columns. */
let sheetInfo = new Map(), otherSheets = new Map();
/* path → { modified, size }: how a file was when it was read. */
let fileStamps = new Map();
/* Indexes over the rows, rebuilt whenever files arrive or go. */
let model = null;
/* The states the review is compared with: snapshots read, what the last reading replaced, and the one chosen. */
let snapshots = [], lastReading = null, snapshot = null;
const sheetId = (path, sheet) => `${path}|||${sheet}`;

/* ---- Small things --------------------------------------------------------------- */
const fmt = (n) => Number(n).toLocaleString('en-GB');
const share = (part, whole) => (whole ? 100 * part / whole : 0);
const pct = (part, whole) => {
  if (!whole) return '0 %';
  const p = share(part, whole);
  if (p > 0 && p < 0.1) return '< 0.1 %';
  if (p < 100 && p > 99.9) return '> 99.9 %';
  return `${p.toLocaleString('en-GB', { maximumFractionDigits: p < 10 ? 1 : 0 })} %`;
};
const plural = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;
/* What went wrong, as whoever found it says, to stand in a sentence of the page's. */
const faultOf = (e) => String(e?.message || e).split('\n')[0].replace(/[.\s]+$/, '');
/* "a, b and 3 more" */
const some = (list, n = 3) => (list.length > n + 1 ? `${list.slice(0, n).join(', ')} and ${list.length - n} more` : list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list.join(''));
/* A collator is a hundred times faster than localeCompare with options, which makes a new one each time. */
const NUMERIC = new Intl.Collator('en', { numeric: true }), PLAIN = new Intl.Collator('en');
const byName = (a, b) => NUMERIC.compare(a, b);
/* Paths compare a folder at a time, so a folder's files and subfolders sort
   together and below it. Numbers in names sort in numeric order. */
function comparePaths(a, b) {
  if (a === b) return 0;
  const x = a.split('/'), y = b.split('/');
  for (let i = 0; i < Math.min(x.length, y.length); i++) { const c = NUMERIC.compare(x[i], y[i]); if (c) return c; }
  return x.length - y.length;
}
const folderOf = (path) => path.split('/').slice(0, -1).join('/');
const nameOf = (path) => path.split('/').pop();
const sheetKey = (r) => `${r.path} › ${r.sheet}`;

/* ---- Values ------------------------------------------------------------------------ */
/* The number a cell holds, or NaN: 5, "5", " 1e-3 ". */
const asNumber = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
const isBlank = (v) => v == null || (typeof v === 'string' && v.trim() === '');
/* Text without what an export may put round it: b'DSI' is how Python prints the bytes of DSI. */
const plainText = (v) => {
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  const s = String(v ?? '').trim(), m = /^b(['"])([\s\S]*)\1$/.exec(s);
  return m ? m[2] : s;
};
const truth = (v) => { const s = plainText(v).toLowerCase(); return s === 'true' || s === '1' ? 1 : s === 'false' || s === '0' ? 0 : null; };
const isTruthWord = (v) => typeof v === 'boolean' || /^(true|false)$/i.test(plainText(v));
/*
  One value read twice: from a workbook, and from the file made of it. Two
  numbers are the same to twelve digits, since a parameter file goes through
  other programs' arithmetic; TRUE is 1; other text is the same letter for
  letter.
*/
function sameValue(a, b) {
  if (a === b) return true;
  const x = asNumber(a), y = asNumber(b);
  if (Number.isFinite(x) && Number.isFinite(y)) return x === y || Math.abs(x - y) <= 1e-12 * Math.max(Math.abs(x), Math.abs(y));
  if (isTruthWord(a) || isTruthWord(b)) { const p = truth(a); return p !== null && p === truth(b); }
  return plainText(a) === plainText(b);
}
/* A very small number with its power of ten, 3.5e-12, and any other as it is. */
const numberText = (n) => (n !== 0 && Math.abs(n) < 1e-4 ? n.toExponential() : String(n));
/* A number as Excel shows it in full: fifteen digits, so that 0.1 + 0.2 is 0.3. */
function showValue(v) {
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v !== 'number') return String(v ?? '').trim();
  return Number.isFinite(v) ? numberText(Number(v.toPrecision(15))) : String(v);
}

/*
  A unit whatever way it is written: m3/kg, m^3 kg^-1 and kg-1 m3 are one. It
  is the powers of its parts, in order of name; what is not written as a
  product of powers is compared as text.
*/
const UNIT_WORD = { a: 'yr', y: 'yr', yrs: 'yr', year: 'yr', years: 'yr', sec: 's', l: 'L' };
const unitKeys = new Map();
function unitKey(unit) {
  const s = String(unit ?? '').trim();
  let key = unitKeys.get(s);
  if (key === undefined) { key = parseUnit(s); unitKeys.set(s, key); }
  return key;
}
function parseUnit(s) {
  if (!s || /^([-–—−]|unitless|dimensionless|none)$/i.test(s)) return '';
  /* "a per b" is (a)/(b), and kg.FW, kg FW and kgFW are one word. */
  const text = s.replace(/[−–⁻]/g, '-').replace(/[⁰¹²³⁴-⁹]/g, (c) => '0123456789'['⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)]).split(/\s+per\s+/i).map((part, k, all) => (all.length > 1 ? `${k ? '/' : ''}(${part})` : part)).join('')
    .replace(/(^|[^A-Za-z])(k?g)[.\s_]+(C|DW|FW|WW|cem)(?![A-Za-z])/gi, '$1$2$3');
  const powers = new Map();
  let at = 0, bad = false;
  const group = (sign) => {
    let next = sign;
    while (at < text.length && !bad) {
      const c = text[at];
      if (c === ')') return;
      if (/[\s·*×.]/.test(c)) { at++; continue; }
      if (c === '/') { next = -sign; at++; continue; }
      if (c === '(') { at++; group(next); if (text[at] !== ')') { bad = true; return; } at++; next = sign; continue; }
      if (c === '1' && !/[\d.]/.test(text[at + 1] || '')) { at++; continue; }
      /* A name and its power: m3, m^3, m^(-3), and m3^-1, which is one over m3. */
      const m = /^([^\s\d()/·*×^.,+-][^\s\d()/·*×^.+-]*)(?:\^?\(([+-]?\d+(?:\.\d+)?)\)|\^?([+-]?\d+(?:\.\d+)?)(?:\^([+-]?\d+))?)?/.exec(text.slice(at));
      if (!m) { bad = true; return; }
      const name = UNIT_WORD[m[1]] ?? m[1], power = next * Number(m[2] ?? m[3] ?? 1) * Number(m[4] ?? 1);
      powers.set(name, (powers.get(name) || 0) + power);
      at += m[0].length;
      next = sign;
    }
  };
  group(1);
  if (bad || at < text.length) return normalize(s);
  return [...powers].filter(([, p]) => p).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([n, p]) => `${n}:${p}`).join(' ');
}
const sameUnit = (a, b) => unitKey(a) === unitKey(b);

/* A distribution's parameters, in the order a row and an export keep them in. */
const DISTRIBUTION = ['mean', 'std', 'gm', 'gsd', 'min', 'max', 'pmin', 'pmax'];
const DISTRIBUTION_WORD = { mean: 'mean', std: 'std', gm: 'GM', gsd: 'GSD', min: 'min', max: 'max', pmin: 'p-min', pmax: 'p-max' };
const DISTRIBUTION_TYPE = { const: 'constant', norm: 'normal', logn: 'lognormal', unif: 'uniform', logu: 'log-uniform', triang: 'triangular', logt: 'log-triangular' };
/* The parameters each type is given by: a normal or lognormal one's min and max truncate it. */
const DISTRIBUTION_USES = { const: [], norm: ['mean', 'std', 'min', 'max', 'pmin', 'pmax'], logn: ['gm', 'gsd', 'min', 'max', 'pmin', 'pmax'], unif: ['min', 'max'], logu: ['min', 'max'], triang: ['min', 'max'], logt: ['min', 'max'] };
const typeKey = (type) => normalize(type) || 'const';
const typeText = (type) => DISTRIBUTION_TYPE[typeKey(type)] ?? String(type ?? '').trim();
const distText = (dist) => (dist ? DISTRIBUTION.map((k, i) => (isBlank(dist[i]) ? '' : `${DISTRIBUTION_WORD[k]} ${showValue(dist[i])}`)).filter(Boolean).join(', ') : '');
const sameNumber = (x, y) => (isBlank(x) ? isBlank(y) : !isBlank(y) && sameValue(x, y));
const sameDist = (a, b) => DISTRIBUTION.every((_, i) => sameNumber(a ? a[i] : '', b ? b[i] : ''));
/*
  Two distributions, each a type and its parameters, compared by what the
  type is given by: a workbook also says the mean of a uniform distribution,
  or the range of a constant, which no parameter file takes. Of a type not
  known here, what both of them give.
*/
function sameDistribution(typeA, a, typeB, b) {
  const type = typeKey(typeA);
  if (type !== typeKey(typeB)) return false;
  const uses = DISTRIBUTION_USES[type];
  return DISTRIBUTION.every((k, i) => {
    const x = a ? a[i] : '', y = b ? b[i] : '';
    return uses ? !uses.includes(k) || sameNumber(x, y) : isBlank(x) || isBlank(y) || sameValue(x, y);
  });
}
const usedDistText = (type, dist) => { const uses = DISTRIBUTION_USES[typeKey(type)]; return [typeText(type), distText(dist && uses ? dist.map((v, i) => (uses.includes(DISTRIBUTION[i]) ? v : '')) : dist)].filter(Boolean).join(': '); };
