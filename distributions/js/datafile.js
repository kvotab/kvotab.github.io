/* ==========================================================================
   distributions.html: DATA COMING IN

   Data as other programs write them, made into columns of numbers:

     openData(file, zip)     a file: a text in UTF-8, UTF-16 or the older
                             Windows letters, or an Excel workbook, a sheet at
                             a time, as the text it would be pasted as
     readTable(text, comma)  the columns of a text: parted by tabs,
                             semicolons, commas or blanks, cells in quotes,
                             title lines above the names, units under them and
                             remarks on lines that begin with a #
     readValues(text, ...)   one of the columns, or, of a text that is no
                             table, its list of numbers

   A column's numbers are read as the column writes them: "1,234.5" has a
   comma between the thousands and "1.234,5" a point, and where a number says
   neither, as in "1,234", the others in its column do; where none of them
   does, what it was read as is told. "<0.5" and ">100" are limits
   (limits.js). What is no number is counted, never guessed at.

   A workbook's parts are unpacked a piece at a time and only to a size, as a
   small file can unpack to gigabytes. No page in it: tests/test-parts.mjs
   runs it in Node.
   ========================================================================== */

import { parseNumberList } from './format.js';
import { readLimit, groupLimits, countLimits } from './limits.js';

/** The kinds of file openData reads, for a file box. */
export const DATA_KINDS = '.csv,.txt,.tsv,.dat,.xlsx,.xlsm,text/plain,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** The largest file read, in megabytes. */
export const FILE_MAX_MB = 50;

/* ---- numbers in cells ------------------------------------------------------------------- */

/* Which mark of a number is certainly its decimal mark: '.' or ',', or '' where it does not say. */
function decimalOf(body) {
  const [commas, points] = [body.split(',').length - 1, body.split('.').length - 1];
  if (commas && points) return body.lastIndexOf(',') > body.lastIndexOf('.') ? ',' : '.';
  if (!commas && !points) return '';
  /* more than one stand between thousands */
  if (commas + points > 1) return commas ? '.' : ',';
  const mark = commas ? ',' : '.';
  const [whole, rest] = body.split(mark);
  return rest.length === 3 && /^[1-9]\d{0,2}$/.test(whole) ? '' : mark;
}

const NUMBER = /^([-+]?)([\d.,]+)(e[-+]?\d+)?$/i;
/* the typographic minus made a plain one, and blanks and apostrophes between thousands taken out */
const plain = (text) => String(text ?? '').trim().replace(/[−–]/g, '-').replace(/^([-+])\s+/, '$1').replace(/(\d)[\s'’](?=\d{3}(?!\d))/g, '$1').replace(/\s+(?=e[-+]?\d+$)/i, '');

/* what most cells are: digits, with a point at most */
const PLAIN = /^-?(?:\d+\.?\d*|\.\d+)$/;

/** A number as a table writes it, or NaN; `decimal` is its column's decimal mark, for one that does not say. */
export function readNumber(text, decimal = '.') {
  if (decimal === '.' && PLAIN.test(text)) return Number(text);
  const m = NUMBER.exec(plain(text));
  if (!m) return NaN;
  const [, sign, body, power = ''] = m;
  const mark = decimalOf(body) || decimal;
  const other = mark === ',' ? '.' : ',';
  let digits = body;
  if (digits.includes(other)) {
    const [whole] = digits.split(mark);
    if (!(other === ',' ? /^\d{1,3}(?:,\d{3})+$/ : /^\d{1,3}(?:\.\d{3})+$/).test(whole)) return NaN;
    digits = digits.split(other).join('');
  }
  digits = digits.replace(mark, '.');
  return /^(?:\d+\.?\d*|\.\d+)$/.test(digits) ? Number(sign + digits + power) : NaN;
}

const SIGN = /^[<>≤≥=]+\s*/;

/* The decimal mark of a column by the cells that say, and, where none does, a cell with a comma that could be either. */
function markOf(cells, commasPart, comma) {
  const says = { ',': 0, '.': 0 };
  let unsaid = '';
  for (const c of cells) {
    const text = String(c ?? '');
    const [comma1, point] = [text.indexOf(','), text.indexOf('.')];
    if (comma1 < 0 && point < 0) continue;
    /* one point, and not three figures after it: no more to ask */
    if (comma1 < 0 && text.length - point !== 4 && PLAIN.test(text)) { says['.']++; continue; }
    const m = NUMBER.exec(plain(text.replace(SIGN, '')));
    if (!m) continue;
    const mark = decimalOf(m[2]);
    if (mark) says[mark]++;
    else if (!unsaid && m[2].includes(',')) unsaid = text.replace(SIGN, '').trim();
  }
  if (says[','] !== says['.']) return { decimal: says[','] > says['.'] ? ',' : '.', doubt: '' };
  /* commas that part the columns are written inside a cell only between thousands */
  return { decimal: unsaid && (comma || !commasPart) ? ',' : '.', doubt: comma ? '' : unsaid };
}

/* ---- text into cells ----------------------------------------------------------------------- */

/** The text of a file's bytes; throws where they are no text. */
export function decodeText(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let text;
  if (b[0] === 0xff && b[1] === 0xfe) text = new TextDecoder('utf-16le').decode(b);
  else if (b[0] === 0xfe && b[1] === 0xff) text = new TextDecoder('utf-16be').decode(b);
  else try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { text = new TextDecoder('windows-1252').decode(b); }
  if (text.includes('\u0000')) throw new Error('it is neither text nor an Excel workbook');
  return text.replace(/^\ufeff/, '');
}

const linesOf = (text) => text.split(/\r\n|\r|\n/);
const joined = (text) => String(text ?? '').replace(/(\d)[\u00a0\u2009\u202f](?=\d{3}(?!\d))/g, '$1');

/* The rows of a text cut into cells at `sep`; a cell in quotes may hold the mark, and new lines. 'gaps' is two blanks or more. */
function cut(text, sep) {
  const wide = { blanks: /\s+/, gaps: /\s{2,}|\t+/ }[sep];
  if (wide) return linesOf(text).filter((l) => l.trim()).map((l) => l.trim().split(wide));
  const some = (cells) => cells.some((c) => c !== '');
  if (!text.includes('"')) return linesOf(text).map((l) => l.split(sep).map((c) => c.trim())).filter(some);
  const out = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  let begun = false;          // the cell began with a quote: its blanks are its own
  const endCell = () => { cells.push(begun ? cell : cell.trim()); cell = ''; begun = false; };
  const endRow = () => { endCell(); if (some(cells)) out.push(cells); cells = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && cell.trim() === '') { quoted = true; begun = true; cell = ''; }
    else if (ch === sep) endCell();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else if (!begun || ch.trim()) cell += ch;
  }
  /* a quote that is never closed is a mark like any other (5" for inches) */
  if (quoted) return cut(text.replace(/"/g, ''), sep);
  endRow();
  return out;
}

const LOOKS_NUMBER = /^[<>≤≥=]{0,2}\s*[-+−–]?(?:\d[\d.,\u00a0\u202f'’]*|\d{1,3}(?: \d{3})+(?:[.,]\d+)?|[.,]\d+)(?:\s*e[-+−–]?\d+)?$/i;
/* a line that begins with a #, but not with one of Excel's errors */
const REMARK = /^\s*"?#(?!N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!)/i;

const isValue = (c) => LOOKS_NUMBER.test(String(c ?? '').trim());
const isBlank = (c) => String(c ?? '').trim() === '';
const filled = (row) => row.reduce((n, c) => n + (isBlank(c) ? 0 : 1), 0);

/* The number of cells most rows have, the larger of two as common, and how many rows have it. */
function usual(rows) {
  const count = new Map();
  for (const r of rows) count.set(r.length, (count.get(r.length) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
}

/* What parts the cells of a text: the mark that gives the most lines the same number of cells and leaves numbers in them. */
function separatorOf(lines, comma) {
  const sample = lines.slice(0, 60).join('\n');
  let best = null;
  let most = 0;
  for (const sep of ['\t', ';', ...(comma ? [] : [',']), 'gaps', 'blanks']) {
    const rows = cut(sample, sep);
    if (!rows.length) continue;
    const [cells, times] = usual(rows);
    if (cells < 2) continue;
    const digits = rows.flat().filter((c) => /\d/.test(c));
    const numbers = digits.length ? digits.filter(isValue).length / digits.length : 0;
    const score = (times / rows.length) * (0.2 + numbers);
    if (score > most * 1.0001) { most = score; best = sep; }
  }
  return best;
}

/* ---- a table ---------------------------------------------------------------------------------- */

const countOf = (c) => c.values.length + countLimits(c.limits);

/* A column's cells as numbers and limits, with what is neither counted. */
function columnOf(name, cells, commasPart, comma) {
  const { decimal, doubt } = markOf(cells, commasPart, comma);
  const read = (t) => readNumber(t, decimal);
  const values = [];
  const limits = [];
  let skipped = 0;
  for (const c of cells) {
    if (isBlank(c)) continue;
    const v = read(c);
    const l = Number.isFinite(v) ? null : readLimit(c, read);
    if (l) limits.push(l); else if (Number.isFinite(v)) values.push(v); else skipped++;
  }
  return { name, values, limits: groupLimits(limits), skipped, doubt: doubt ? { text: doubt, value: read(doubt) } : null };
}

/* The columns of rows parted by `sep`, or null when they make no table. */
function tableOf(rows, sep, { comma, said, remark }) {
  const [width, times] = usual(rows);
  if (width < 2) return null;
  const make = (names, units, data, wide) => {
    const columns = [];
    for (let j = 0; j < wide; j++) {
      const unit = String(units[j] ?? '').trim();
      const name = String(names[j] ?? '').trim() || `Column ${j + 1}`;
      const c = columnOf(unit && unit.length <= 24 && !name.includes(unit) ? `${name} (${unit.replace(/^[([]|[)\]]$/g, '')})` : name, data.map((r) => r[j]), sep === ',', comma);
      if (c.values.length || c.limits) columns.push({ at: j, ...c });
    }
    return columns.length ? { columns, sep } : null;
  };

  /* numbers alone: a table when every line has as many, or else a list */
  const some = rows.length > 1100 ? [...rows.slice(0, 1000), ...rows.slice(-100)] : rows;
  if (!said && some.every((r) => r.every((c) => isBlank(c) || isValue(c)))) {
    return times === rows.length ? make(remark.length === width ? remark : [], [], rows, width) : null;
  }

  /* titles stand above a table, with fewer of its cells filled than the rest */
  const counts = rows.slice(0, 400).map(filled).sort((a, b) => a - b);
  const typical = counts[counts.length >> 1];
  const from = Math.max(0, rows.findIndex((r) => filled(r) >= Math.max(2, 0.6 * typical)));
  const all = rows.slice(from);
  const wide = Math.max(width, all[0].length);
  if (all.filter((r) => r.length <= wide).length < 0.85 * all.length || (times < 0.85 * all.length && all.filter((r) => r.length < width).length > 0.15 * all.length && sep === 'blanks')) return null;
  /* names are words over numbers */
  const under = all.slice(1, 60);
  const overNumbers = (j) => { const cells = under.map((r) => r[j]).filter((c) => !isBlank(c)); return cells.length > 0 && cells.filter(isValue).length >= cells.length / 3; };
  const named = all[0].some((c, j) => !isBlank(c) && !isValue(c) && overNumbers(j));
  const names = named ? all[0] : remark.length === wide ? remark : [];
  let data = named ? all.slice(1) : all;
  /* rows of units, or of more names, under the names */
  const first = named ? data.slice(0, 4).findIndex((r) => r.some(isValue)) : 0;
  const units = first > 0 ? data[0] : [];
  if (first > 0) data = data.slice(first);
  return make(names, units, data, wide);
}

/* How many lines of words stand above a single column of numbers, or -1 where it is none. */
function wordsAbove(cells, isOne) {
  const from = cells.findIndex(isOne);
  return from <= 6 && cells.slice(0, Math.max(0, from)).every((c) => c.split(/[\s,;]+/).some((t) => t && !isValue(t))) ? from : -1;
}

/* A single column: a number on each line, under a name or none. */
function oneColumn(lines, commasPart, comma) {
  const cells = lines.map((l) => l.trim().replace(/^"([^"]*)"$/, '$1').trim());
  const from = wordsAbove(cells, isValue);
  if (from < 0) return null;
  const rest = cells.slice(from);
  if (rest.length < 2) return null;
  const column = columnOf(from ? cells[from - 1] : '', rest, commasPart, comma);
  return countOf(column) >= 0.8 * rest.length ? { columns: [{ at: 0, ...column }], sep: '' } : null;
}

/* Whether the blanks, or the commas, in a column of numbers stand between thousands: all of them can, and some have decimals after that or none at all. */
const APART = {
  ' ': [/^[<>≤≥=]{0,2}\s*[-+−–]?\d{1,3}(?: \d{3})*(?:[.,]\d+)?$/, /\d \d{3}/, /\d \d{3}[.,]\d/],
  ',': [/^[<>≤≥=]{0,2}\s*[-+−–]?[1-9]\d{0,2}(?:,\d{3})*(?:\.\d+)?$/, /\d,\d{3}/, /\d,\d{3}\.\d/],
};
function thousandsApart(lines, mark) {
  const [can, does, decimals] = APART[mark];
  const cells = lines.map((l) => l.trim());
  const from = wordsAbove(cells, (c) => can.test(c));
  if (from < 0) return false;
  const rest = cells.slice(from);
  return rest.every((c) => can.test(c)) && rest.some((c) => does.test(c)) && rest.some((c) => decimals.test(c) || !does.test(c));
}

/**
 * The columns of a text that is a table, those with a number in them, or null
 * when it is none: a list of numbers on lines of any length is none, and
 * neither is a single line.
 *
 * @param {string} text
 * @param {boolean} [comma]   a comma is a decimal mark and parts no columns
 * @returns {?{columns: Array<{at: number, name: string, values: number[], limits: ?Array, skipped: number, doubt: ?Object}>, sep: string}}
 */
export function readTable(text, comma = false) {
  /* a blank that keeps a line together stands inside a number, not between two: "1 234,5" has a decimal comma */
  if (/\d[\u00a0\u2009\u202f]\d{3},\d/.test(text)) return readTable(joined(text), true);
  let body = joined(text).replace(/^\ufeff/, '');
  /* what Excel is told the mark is, on a line of its own */
  const said = /^\s*"?sep=(.)"?[^\S\r\n]*(?:\r\n|\r|\n)/i.exec(body);
  if (said) body = body.slice(said[0].length);
  const written = linesOf(body).filter((l) => l.trim());
  const lines = written.filter((l) => !REMARK.test(l));
  if (lines.length < 2) return null;
  if (!said && thousandsApart(lines, ' ')) return oneColumn(lines, false, comma);
  if (!said && !comma && thousandsApart(lines, ',')) return oneColumn(lines, true, false);
  const sep = said ? said[1] : separatorOf(lines, comma);
  if (sep) {
    /* the names may be on the last of the remarks above the table */
    const above = written.slice(0, written.indexOf(lines[0])).pop();
    const remark = above ? cut(above.replace(/^\s*"?#+\s*/, ''), sep)[0] || [] : [];
    const rows = cut(lines.join('\n'), sep);
    const table = rows.length > 1 ? tableOf(rows, sep, { comma, said: !!said, remark }) : null;
    if (table) return table;
  }
  return oneColumn(lines, false, comma);
}

/** The column to begin with, by its place: the first with a good part of the numbers, but not one that only counts the rows. */
export function bestColumn(columns) {
  const most = columns.reduce((n, c) => Math.max(n, countOf(c)), 0);
  const good = columns.filter((c) => countOf(c) >= most / 2);
  const counts = (c) => c.values.length > 2 && !c.limits && (c.values[0] === 0 || c.values[0] === 1) && c.values.every((v, i) => v === c.values[0] + i);
  return (good.find((c) => !counts(c)) || good[0] || { at: 0 }).at;
}

/* The table read last: another of its columns, or another setting of the page, does not read it again. */
let last = { text: '', comma: false, table: null };

/**
 * The numbers of a text: a column of its table, or its list.
 *
 * @param {string} text
 * @param {Object} [opts]   { comma: a comma is a decimal mark, column: the place of the one wanted, or -1 for the best }
 * @returns {{values: number[], limits: ?Array, skipped: number, doubt: ?Object, columns: ?Array, column: number, name: string, commasPart: boolean}}
 */
export function readValues(text, { comma = false, column = -1 } = {}) {
  if (last.text !== text || last.comma !== comma) last = { text, comma, table: readTable(text, comma) };
  const { table } = last;
  if (!table) {
    const got = parseNumberList(text, comma, { limit: readLimit });
    return { values: got.values, limits: groupLimits(got.limits), skipped: got.skipped, doubt: null, columns: null, column: 0, name: '', commasPart: !comma };
  }
  const { columns, sep } = table;
  const best = bestColumn(columns);
  const one = columns.find((c) => c.at === column) || columns.find((c) => c.at === best);
  return { ...one, columns: columns.length > 1 ? columns : null, column: one.at, commasPart: sep === ',' };
}

/**
 * What the commas of a text are, where it is sure: true for decimal marks
 * (some of its numbers have one and some have none, so that they part no
 * columns; a zero comes first after one; or a single name stands above
 * numbers that all have one), false where they part numbers written with
 * points; null where it cannot be told.
 */
export function commasAre(text) {
  const body = String(text ?? '').slice(0, 2e5);
  if (!body.includes(',')) return null;
  const tokens = body.split(/[\s;]+/).filter((t) => /\d/.test(t));
  const has = tokens.filter((t) => t.includes(','));
  if (!has.length) return null;
  if (/\d\.\d/.test(body)) return has.some((t) => /\.\d*,|,$/.test(t)) ? false : null;
  if (!has.every((t) => /^[<>≤≥=]*[-+−–]?\d+,\d+(?:e[-+−–]?\d+)?$/i.test(t))) return null;
  const lines = linesOf(body).filter((l) => l.trim());
  /* names parted by commas stand over columns parted by commas */
  if (lines.some((l) => !/\d/.test(l) && l.includes(','))) return null;
  const underOne = lines.length > 2 && !/[\d;\t]/.test(lines[0]) && lines.slice(1).every((l) => !/\s/.test(l.trim()));
  const mixed = tokens.length > has.length && has.some((t) => !/,\d{3}$/.test(t));
  return has.some((t) => /,0\d/.test(t)) || mixed || underOne ? true : null;
}

/* ---- an Excel workbook ---------------------------------------------------------------------- */

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unxml = (s) => s.replace(/&(?:(lt|gt|amp|quot|apos)|#x([0-9a-f]+)|#(\d+));/gi, (m, name, hex, dec) => {
  if (name) return ENTITIES[name.toLowerCase()];
  const code = hex ? parseInt(hex, 16) : Number(dec);
  return code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd';
});
/* the words of a string that may be in pieces, each with its look, and without the sounds written over Japanese ones */
const wordsOf = (xml) => unxml((xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join(''));
const attribute = (tag, name) => { const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag); return m ? unxml(m[1]) : ''; };
/* some programs write a prefix before every name (<x:row>): taken off */
const bare = (xml) => (/<\w+:(?:workbook|worksheet|sst|styleSheet|Relationships)\b/.test(xml.slice(0, 4000)) ? xml.replace(/<(\/?)\w+:(?=\w)/g, '<$1') : xml);

const LAST_COLUMN = 16384;      // Excel's own, XFD
function columnAt(ref) {
  const m = /^[A-Z]+/.exec(ref);
  if (!m) return -1;
  let c = 0;
  for (const ch of m[0]) c = c * 26 + (ch.charCodeAt(0) - 64);
  if (c > LAST_COLUMN) throw new Error('a cell lies outside what a sheet can hold');
  return c - 1;
}

/* Which of a workbook's looks show a number as a date or a time: Excel's own numbers of them, and codes with a d, m, y, h or s that is no text or colour. */
const DATE_LOOKS = [[14, 22], [27, 36], [45, 47], [50, 58]];
const DATE_CODE = (code) => /[dmyhs]/i.test(code.replace(/"[^"]*"|\\.|_.|\*.|\[(?![hms]+\])[^\]]*\]/gi, ''));
function dateLooks(xml) {
  const codes = new Map([...xml.matchAll(/<numFmt\b([^>]*)>/g)].map(([, tag]) => [attribute(tag, 'numFmtId'), attribute(tag, 'formatCode')]));
  const looks = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
  return looks ? [...looks[1].matchAll(/<xf\b([^>]*)>/g)].map(([, tag]) => {
    const id = attribute(tag, 'numFmtId');
    return codes.has(id) ? DATE_CODE(codes.get(id)) : DATE_LOOKS.some(([a, b]) => Number(id) >= a && Number(id) <= b);
  }) : [];
}
/* A date of a sheet, the days since 1899-12-30 (or 1904), as text. */
function dateText(days, from1904) {
  const at = new Date(Math.round((days + (from1904 ? 1462 : 0) - 25569) * 86400000));
  if (Number.isNaN(at.getTime())) return String(days);
  const iso = at.toISOString();
  return days < 1 ? iso.slice(11, 16) : days % 1 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

/**
 * The rows of a sheet's XML: numbers as numbers, all else as text, dates too.
 *
 * @param {string} xml
 * @param {string[]} shared   the workbook's texts
 * @param {{dates?: boolean[], from1904?: boolean}} [looks]
 */
export function sheetRows(xml, shared, { dates = [], from1904 = false } = {}) {
  const rows = [];
  for (const [, inner] of xml.matchAll(/<row\b(?:[^>]*[^/>])?>([\s\S]*?)<\/row>/g)) {
    const cells = [];
    for (const [, tag, content = ''] of inner.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = columnAt(attribute(tag, 'r'));
      const type = attribute(tag, 't');
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(content);
      let value = '';
      if (type === 's') value = shared[Number(v ? v[1] : -1)] ?? '';
      else if (type === 'inlineStr') value = wordsOf(content);
      else if (type === 'str' || type === 'e' || type === 'd') value = v ? unxml(v[1]) : '';
      else if (type === 'b') value = v && v[1] === '1' ? 'TRUE' : 'FALSE';
      else if (v && v[1].trim() !== '') { value = Number(v[1]); if (dates[Number(attribute(tag, 's'))]) value = dateText(value, from1904); }
      const to = at < 0 ? cells.length : at;
      while (cells.length < to) cells.push('');
      cells[to] = value;
    }
    if (cells.some((c) => c !== '')) rows.push(cells);
  }
  return rows;
}

/** Rows as the text they would be pasted as: a tab between cells, the numbers with points. */
export function rowsText(rows) {
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const cell = (c) => (typeof c === 'number' ? String(c) : /["\t\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return rows.map((r) => Array.from({ length: width }, (_, i) => cell(r[i] ?? '')).join('\t')).join('\n');
}

const PART_MAX = 256 * 1024 * 1024;

/* A part of the workbook as text, unpacked a piece at a time and no further than PART_MAX. */
function partText(file) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    const stream = file.internalStream('uint8array');
    stream.on('data', (c) => {
      if (total < 0) return;
      total += c.length;
      if (total <= PART_MAX) { chunks.push(c); return; }
      total = -1;
      stream.pause();
      reject(new Error('a part of it unpacks to more than this page reads'));
    }).on('error', () => reject(new Error('it is damaged'))).on('end', () => {
      if (total < 0) return;
      const out = new Uint8Array(total);
      let at = 0;
      for (const c of chunks) { out.set(c, at); at += c.length; }
      resolve(bare(new TextDecoder('utf-8').decode(out)));
    }).resume();
  });
}

/* A workbook opened: its sheets that are not hidden, each read when it is asked for. */
async function openWorkbook(bytes, JSZip) {
  let zip;
  try { zip = await JSZip.loadAsync(bytes); } catch (e) { throw new Error('it is damaged'); }
  const [book, links] = [zip.file('xl/workbook.xml'), zip.file('xl/_rels/workbook.xml.rels')];
  if (!book || !links) throw new Error(zip.file('content.xml') ? 'it is an OpenDocument sheet: save it as .xlsx or CSV' : zip.file(/^xl\/workbook\.bin$/).length ? 'it is a binary workbook: save it as .xlsx or CSV' : 'it is neither text nor an Excel workbook');
  const target = new Map([...(await partText(links)).matchAll(/<Relationship\b([^>]*)>/g)].map(([, tag]) => [attribute(tag, 'Id'), attribute(tag, 'Target')]));
  const about = await partText(book);
  const all = [...about.matchAll(/<sheet\b([^>]*)>/g)].map(([, tag]) => ({
    name: attribute(tag, 'name'), hidden: /hidden/i.test(attribute(tag, 'state')),
    part: `xl/${(target.get(attribute(tag, 'r:id')) || target.get(attribute(tag, 'id')) || '').replace(/^\/?(?:xl\/)?/, '')}`,
  })).filter((s) => zip.file(s.part) && !/chartsheets|dialogsheets/.test(s.part));
  const sheets = all.some((s) => !s.hidden) ? all.filter((s) => !s.hidden) : all;
  if (!sheets.length) throw new Error('it has no sheet of cells');
  let known = null;
  const common = async () => {
    const [texts, styles] = [zip.file('xl/sharedStrings.xml'), zip.file('xl/styles.xml')];
    return {
      shared: texts ? Array.from((await partText(texts)).matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g), (m) => wordsOf(m[1] || '')) : [],
      looks: { dates: styles ? dateLooks(await partText(styles)) : [], from1904: /<workbookPr\b[^>]*\bdate1904="(?:1|true)"/.test(about) },
    };
  };
  return {
    sheets: sheets.map((s) => s.name),
    async text(i) {
      if (!known) known = common();
      const { shared, looks } = await known;
      return rowsText(sheetRows(await partText(zip.file(sheets[i].part)), shared, looks));
    },
  };
}

/**
 * A file of data opened: the names of its sheets, none for a text, and the
 * text of one of them. Throws an Error that says what is wrong with it.
 *
 * @param {File} file
 * @param {function(): Promise} zip   gives JSZip, asked for only for a workbook
 * @returns {Promise<{sheets: string[], text: function(number): Promise<string>}>}
 */
export async function openData(file, zip) {
  if (file.size > FILE_MAX_MB * 1024 * 1024) throw new Error(`it is larger than ${FILE_MAX_MB} MB`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const starts = (...b) => b.every((v, i) => bytes[i] === v);
  /* the older .xls and a workbook locked with a password are both this kind of file */
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new Error('it is a workbook of the older kind, or one locked with a password: save it as .xlsx without a password, or as CSV');
  if (starts(0x50, 0x4b, 3, 4)) return openWorkbook(bytes, await zip());
  if (starts(0x25, 0x50, 0x44, 0x46)) throw new Error('it is a PDF: copy the numbers out of it and paste them');
  const text = decodeText(bytes);
  return { sheets: [], text: async () => text };
}

/** The sheet to begin with: the first with at least five numbers in a column, or the first of all. */
export async function firstSheet(data) {
  for (let i = 0; i < Math.min(data.sheets.length, 20); i++) {
    const { values, limits } = readValues(await data.text(i));
    if (values.length + countLimits(limits) >= 5) return i;
  }
  return 0;
}
