/* ==========================================================================
   TABLES IN TEXT (.csv, .tsv, .txt, .dat)

   Columns with commas, semicolons, tabs, bars or spaces between them, as
   spreadsheets, instruments and programs write. A table opens as an HDF5 file
   with a dataset for each column, written here in memory:

       the row of names    the columns' names. A unit after a name, as in
                           flow (m3/s), or in a row of its own under the
                           names, becomes the column's unit
       numbers             with a point or, where no comma parts the columns,
                           a comma; what is empty or says NA is NaN. Whole
                           ones too long for a double are of 64 bits
       dates, and times    seconds or days since 1970, with the unit that says
                           so; a column of dates with one of times after it
                           is one of both
       anything else       text
       lines above it      the file's attribute before_the_table
       no names            columns by number, and besides them the whole as
                           one matrix

   A first column that rises all the way -- a time, a depth, a number for each
   row -- is made the scale of the others, which they are drawn against
   (rb-scales.js).
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** What can stand between two columns, those less often in a text first; ' ' for any run of spaces and tabs. */
const TABLE_BETWEEN = Object.freeze([['\t', 'tabs'], [';', 'semicolons'], ['|', 'bars'], [',', 'commas'], [' ', 'spaces']]);
/** What stands for a value that is missing. */
const TABLE_MISSING = /^(?:[-–.]{1,3}|n\/?a|nan|null|none|missing|#n\/a|#(?:value|num|ref|name)[!?]|#div\/0!)$/i;
/** A line that is no row: a remark, as programs write above their numbers. */
const TABLE_REMARK = /^\s*(?:#|%|\/\/|!|;;)/;
/** Of the lines, how many are looked at, at each of a few places, to see how the table is written. */
const TABLE_LOOK = 60;
/** How many lines above a table are kept. */
const TABLE_ABOVE_MAX = 200;
/** A column is of numbers when no more than this share of what is in it is something else. */
const TABLE_ODD_SHARE = 0.2;
/** Columns of a table without names that get a dataset each, beside the matrix. */
const TABLE_UNNAMED_MAX = 50;
/** The most columns a table is read with, and the most cells of a line that are looked at to see how it is written. */
const TABLE_COLUMNS_MAX = 50000;
const TABLE_LOOK_CELLS = 500;
const TABLE_MONTHS = Object.freeze(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']);

/** The words that units are made of, where they stand in round brackets after a name: any other words there are part of it. */
const TABLE_UNIT = new RegExp('^(?:' + [
  '[munµμpkcdhMGT]?(?:m|g|s|l|L|A|V|W|J|Pa|Hz|N|K|C|F|T|H|mol|M|bar|eV|Bq|Sv|Gy|Ci|cal|Wh|VA|S|lx|lm|rad|sr|Ω|ohm)', '°[CFK]?', 'deg(?:C|F|rees?)?', 'celsius', 'kelvin',
  '%', '‰', 'percent', 'pp[mbt]v?', 'hrs?', 'hours?', 'days?', 'wk', 'weeks?', 'months?', 'yrs?', 'years?', 'sec', 'seconds?', 'minutes?',
  'kyr', 'Myr', 'ka', 'Ma', 'ha', 'ton(?:ne)?s?', 't', 'psi', 'atm', 'mmHg', 'rpm', 'dB', 'ft', 'mi', 'knots', 'mph', 'lb', 'oz', 'gal'
].join('|') + ')$');
/** Those that mean something else as often: a minute or the least of all, a year or the first of several. Of a time they are units. */
const TABLE_UNIT_OF_TIME = /^(?:min|a|d|h|y)$/;
const TABLE_NAME_OF_TIME = /time|tid|dur|elaps|age|life|period|delay|lag|date|\bt$/i;

/**
 * A cell as a number; NaN where it is none.
 *
 * @param {string} cell - Without spaces around it
 * @param {boolean} comma - Whether the file's numbers have a decimal comma
 * @returns {number}
 */
function tableNumber(cell, comma) {
  if (comma && cell.includes(',')) {
    if (!/^[+-]?\d{1,3}(?:[. \u00a0\u202f]?\d{3})*,\d*(?:[eE][+-]?\d+)?$|^[+-]?\d*,\d+(?:[eE][+-]?\d+)?$/.test(cell)) return NaN;
    return Number(cell.replace(/[. \u00a0\u202f]/g, '').replace(',', '.'));
  }
  const value = Number(cell);
  if (value === value) return cell === '' || /^[+-]?0[xob]/i.test(cell) ? NaN : value;
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)[dD][+-]?\d+$/.test(cell)) return Number(cell.replace(/d/i, 'e'));            // 1.0D-03, as Fortran writes
  if (/^[+-]?\d*\.\d+[+-]\d{3}$/.test(cell)) return Number(cell.replace(/([+-]\d{3})$/, 'e$1'));               // 0.123-100, as it writes what has no room
  if (/^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/.test(cell)) return Number(cell.replace(/,/g, ''));                      // 1,234.5
  if (/^[+-]?\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:\.\d+)?$/.test(cell)) return Number(cell.replace(/[ \u00a0\u202f]/g, ''));   // 1 234.5
  if (/^[-+−]?inf(?:inity)?$/i.test(cell)) return /^[-−]/.test(cell) ? -Infinity : Infinity;
  if (cell.startsWith('−')) return tableNumber(`-${cell.slice(1)}`, comma);
  return NaN;
}

/** Whether what is in a cell is missing. */
const tableMissing = (cell) => cell === '' || TABLE_MISSING.test(cell);

/**
 * A cell as a date.
 *
 * @param {string} cell
 * @returns {{day: number[], time: number, timed: boolean, first?: string}|null} Its
 *   year, month and day, and the seconds of the day; `first`, where the file
 *   may have the day or the month first: 'either'
 */
function tableDate(cell) {
  const [, before, rest] = /^(.*?\d{1,4}[-/. ][A-Za-z0-9]+[-/. ,]+\d{1,4})(?:[T ,]\s*(\d.*))?$/.exec(cell) || [];
  if (!before) return null;
  let day;
  let either = false;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(before);
  if (m) day = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/.exec(before))) {
    day = [Number(m[4]), Number(m[3]), Number(m[1])];
    either = m[2] !== '.';   // (with points between, the day is first)
  } else if ((m = /^(\d{1,2})[-/ .]([A-Za-z]{3,9})[-/ .,]+(\d{4})$/.exec(before))) {
    day = [Number(m[3]), TABLE_MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, Number(m[1])];
  } else return null;
  let time = 0;
  if (rest !== undefined) {
    const clock = /^(\d{1,2}):(\d{2})(?::(\d{2}(?:[.,]\d+)?))?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?$/i.exec(rest.trim());
    if (!clock || Number(clock[1]) > 24 || Number(clock[2]) > 59) return null;
    time = Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number((clock[3] || '0').replace(',', '.'));
    // (a time of another zone, as the time it was in Greenwich)
    const zone = /^([+-])(\d{2}):?(\d{2})$/.exec(clock[4] || '');
    if (zone) time -= (zone[1] === '-' ? -1 : 1) * (Number(zone[2]) * 3600 + Number(zone[3]) * 60);
  }
  return { day, time, timed: rest !== undefined, either };
}

/** A date's days since 1970 (tableDate), with its month before its day where `monthFirst`; NaN for no such day. */
function tableDays({ day: [year, month, day] }, monthFirst) {
  const [m, d] = monthFirst ? [day, month] : [month, day];
  const at = new Date(Date.UTC(2000, m - 1, d));
  at.setUTCFullYear(year, m - 1, d);
  return m >= 1 && m <= 12 && at.getUTCDate() === d ? at.getTime() / 86400000 : NaN;
}

/** A cell as a time of the day, or as one that has passed: hours, minutes and seconds, in seconds; NaN where it is none. */
function tableClock(cell) {
  const m = /^(\d{1,4}):([0-5]\d)(?::([0-5]\d(?:[.,]\d+)?))?$/.exec(cell);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number((m[3] || '0').replace(',', '.')) : NaN;
}

/**
 * The cells of the row that begins at a place in a text, without spaces
 * around them. A cell in quotes can hold what parts the columns, and a line
 * break.
 *
 * @param {string} text
 * @param {number} at
 * @param {string} between - One of TABLE_BETWEEN
 * @param {string[]} cells - Filled
 * @returns {number} Where the next row begins
 */
function tableRow(text, at, between, cells) {
  cells.length = 0;
  let end = text.indexOf('\n', at);
  if (end < 0) end = text.length;
  const line = text.slice(at, end);
  if (!line.includes('"')) {
    if (between === ' ') {
      const inner = line.trim();
      if (inner) for (const cell of inner.split(/[ \t]+/)) cells.push(cell);
      return end + 1;
    }
    let from = 0;
    for (;;) {
      const to = line.indexOf(between, from);
      cells.push(line.slice(from, to < 0 ? line.length : to).trim());
      if (to < 0) break;
      from = to + 1;
    }
    return end + 1;
  }
  const n = text.length;
  const blank = (c) => c === ' ' || (c === '\t' && between !== '\t') || c === '\r';
  let i = at;
  for (;;) {
    while (i < n && blank(text[i])) i++;
    let cell = '';
    if (text[i] === '"') {
      i++;
      for (;;) {
        const quote = text.indexOf('"', i);
        if (quote < 0) { cell += text.slice(i); i = n; break; }
        cell += text.slice(i, quote);
        i = quote + 1;
        if (text[i] !== '"') break;
        cell += '"';   // (two are one that is part of it)
        i++;
      }
    }
    const from = i;
    while (i < n && text[i] !== '\n' && !(between === ' ' ? blank(text[i]) : text[i] === between)) i++;
    cells.push((cell + text.slice(from, i)).trim());
    if (between === ' ') {
      while (i < n && blank(text[i])) i++;
      if (i >= n || text[i] === '\n') return i + 1;
    } else {
      if (i >= n || text[i] === '\n') return i + 1;
      i++;
    }
  }
}

/** Of numbers, the one that is there most often; of two as often, the greater. */
function tableMode(counts) {
  const seen = new Map();
  for (const n of counts) seen.set(n, (seen.get(n) || 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [0, 0];
}

/**
 * Whether lines are one column of numbers with a decimal comma, as Excel saves
 * one where commas are decimal, and not two with commas between them. Every
 * line with a comma is a number with it, and something tells that the comma
 * parts no columns: a line without one, which is their name or a whole number,
 * or what is never written of a whole number, the 05 of 4,05.
 *
 * @param {string[]} lines
 * @returns {{thousands: string}|null} `thousands`, one of them where each has
 *   three digits after its comma, as 12,345 has: it can be a whole number too
 */
function tableOneColumn(lines) {
  const numbers = lines.filter(line => line.includes(','));
  if (!numbers.length || !numbers.every(line => /,\d/.test(line) && !Number.isNaN(tableNumber(line, true)))) return null;
  if (numbers.length === lines.length && !numbers.some(line => /,0\d/.test(line))) return null;
  return { thousands: numbers.every(line => /^[+-]?[1-9]\d{0,2},\d{3}$/.test(line)) ? numbers[0] : '' };
}

/**
 * How the table in a text is written: what parts its columns, how many they
 * are, and whether its numbers have a decimal comma. Told from lines at a few
 * places in it.
 *
 * @param {string} text
 * @returns {{between: string, called: string, columns: number, comma: boolean, thousands?: string}|null} None
 *   where no table is seen; `thousands` as of tableOneColumn
 */
function tableWriting(text) {
  const starts = [];
  for (const share of [0, 0.25, 0.5, 0.75]) {
    let at = Math.floor(text.length * share);
    if (at) at = text.indexOf('\n', at) + 1;
    if (at || !share) starts.push(at);
  }
  const lines = new Set();
  for (let at of starts) {
    for (let k = 0; k < TABLE_LOOK && at < text.length; k++) {
      lines.add(at);
      const end = text.indexOf('\n', at);
      if (end < 0) break;
      at = end + 1;
    }
  }
  const cells = [];
  let best = null;
  const oneColumn = tableOneColumn([...lines].map(at => text.slice(at, (text.indexOf('\n', at) + 1 || text.length + 1) - 1).trim())
    .filter(line => line && !TABLE_REMARK.test(line)));
  for (const [between, called] of TABLE_BETWEEN) {
    if (between === ',' && oneColumn) continue;
    const rows = [];
    for (const at of lines) {
      if (TABLE_REMARK.test(text.slice(at, at + 200))) continue;
      tableRow(text, at, between, cells);
      if (cells.some(Boolean)) rows.push(cells.slice());
    }
    if (!rows.length) return null;
    const [columns, alike] = tableMode(rows.map(row => row.length));
    const table = rows.filter(row => row.length === columns).flatMap(row => row.slice(0, TABLE_LOOK_CELLS));
    const points = table.filter(c => /^[+-]?\d*\.\d+(?:e[+-]?\d+)?$/i.test(c)).length;
    const commas = between === ',' ? 0 : table.filter(c => /^[+-]?\d*,\d+(?:e[+-]?\d+)?$/i.test(c)).length;
    const comma = commas > points;
    const told = table.filter(c => c !== '');
    const good = told.filter(c => tableNumber(c, comma) === tableNumber(c, comma) || tableDate(c) || tableClock(c) >= 0).length;
    // Most rows alike, most of what is in them numbers -- and, of one column, all of it, or any text would do
    const score = (alike / rows.length) * (0.1 + good / (told.length || 1)) * (columns > 1 ? 1 : 0.6);
    if (!best || score > best.score) best = { score, between, called, columns, comma, good };
  }
  return best && oneColumn && best.columns === 1 ? { ...best, ...oneColumn } : best;
}

/** Whether words are a unit: m3/s, kg m-2, °C. `name` is what they would be the unit of. */
function tableIsUnit(text, name = '') {
  if (/^[-–%‰]$/.test(text)) return true;
  const parts = text.replace(/[-−⁻+]?[\d²³¹⁰⁴⁵⁶⁷⁸⁹]+/g, ' ').split(/[·*/^ .()]+/).filter(Boolean);
  return parts.length > 0 && parts.every(part => TABLE_UNIT.test(part) || (TABLE_UNIT_OF_TIME.test(part) && (parts.length > 1 || TABLE_NAME_OF_TIME.test(name))));
}

/** A name off the row of names, and the unit in brackets at its end. */
function tableName(text) {
  const m = /^(.*\S)\s*(?:\[([^[\]]+)\]|\(([^()]+)\))$/.exec(text);
  if (!m) return { name: text, unit: '' };
  const unit = (m[2] ?? m[3]).trim();
  const name = m[1].replace(/[\s,;:/]+$/, '') || text;
  // In square brackets it is one whatever it is, but for a place in a row: x[3]
  const known = m[2] !== undefined ? !/^\d+$/.test(unit) : tableIsUnit(unit, name);
  return known ? { name, unit } : { name: text, unit: '' };
}

/**
 * The table in a text: where it begins, the names and units above it, and
 * what is in its columns.
 *
 * @param {string} text
 * @param {{between: string, columns: number, comma: boolean}} writing - From tableWriting
 * @param {function(number): Promise<void>} [breathe] - Called now and then with how much of the text is read, from 0 to 1
 * @returns {Promise<Object>}
 */
async function tableRead(text, { between, columns, comma }, breathe = async () => {}) {
  const cells = [];
  const table = { above: [], names: null, units: null, rows: 0, blank: 0, longer: 0, shorter: 0, columns: [] };

  // Above the table: remarks, and lines of another number of cells. It begins
  // where rows of its own number follow one another.
  let at = 0;
  let first = null;
  const above = [];
  const nextRow = (from) => {
    for (let p = from; p < text.length;) {
      const line = text.slice(p, p + 400);
      if (!line.trim() || /^\s*\n/.test(line)) { const end = text.indexOf('\n', p); if (end < 0) return null; p = end + 1; continue; }
      const next = tableRow(text, p, between, cells);
      if (TABLE_REMARK.test(line)) { above.push(text.slice(p, next).trim()); p = next; continue; }
      if (cells.some(Boolean)) return { at: p, next, cells: cells.slice() };
      p = next;
    }
    return null;
  };
  let row = nextRow(0);
  while (row) {
    if (row.cells.length === columns) {
      const kept = above.length;
      let after = nextRow(row.next);
      above.length = kept;
      if (!after || after.cells.length === columns) { first = row; break; }
    }
    above.push(text.slice(row.at, row.next).trim());
    row = nextRow(row.next);
  }
  if (!first) return null;

  // What its rows hold, from the second on: the first can be of names
  const isNumber = (c) => { const v = tableNumber(c, comma); return v === v; };
  const kindOf = (c) => (tableMissing(c) ? '' : isNumber(c) ? 'number' : tableDate(c) ? 'date' : tableClock(c) >= 0 ? 'clock' : 'text');
  const looked = [];
  for (let next = first.next, k = 0; k < 1000 && next < text.length; k++) {
    next = tableRow(text, next, between, cells);
    if (cells.some(Boolean)) looked.push(cells.slice(0, columns));
  }
  const kindsOf = (these) => Array.from({ length: columns }, (_, c) => {
    const seen = these.map(r => kindOf(r[c] ?? '')).filter(Boolean);
    if (!seen.length) return '';
    const [kind, n] = ['number', 'date', 'clock', 'text'].map(k => [k, seen.filter(s => s === k).length]).sort((a, b) => b[1] - a[1])[0];
    return n >= (1 - TABLE_ODD_SHARE) * seen.length ? kind : 'text';
  });
  let kinds = kindsOf(looked);
  const numeric = (c) => kinds[c] && kinds[c] !== 'text';
  // A row of units under the names: units where the rest of the columns are numbers
  const bare = (c) => c.replace(/^[([](.*)[)\]]$/, '$1');
  let units = null;
  if (looked.length > 1 && first.cells.some(c => kindOf(c) === 'text')) {
    const all = kinds;
    kinds = kindsOf(looked.slice(1));
    const under = looked[0].map((c, i) => ({ c, i, kind: kindOf(c) })).filter(({ i, kind }) => numeric(i) && kind);
    if (under.length && under.every(({ kind }) => kind === 'text') && under.some(({ c, i }) => c !== bare(c) || tableIsUnit(c, `time ${first.cells[i]}`))) {
      units = looked[0].map((c, i) => (numeric(i) ? bare(c) : ''));
    } else {
      kinds = all;
    }
  }
  const firstKinds = first.cells.map(kindOf);
  // Years over columns of numbers are their names: country, 2000, 2001. Two at
  // the least, each after the one before, and no such years in the rows under them
  const years = (row) => {
    const these = row.filter((c, i) => firstKinds[i] === 'number').map(c => (/^(?:1[6-9]|2[01])\d\d$/.test(c) ? Number(c) : NaN));
    return these.length > 1 && these.every((y, i) => (i ? y > these[i - 1] : y === y)) && (these.length > 2 || these[1] - these[0] <= 10);
  };
  const named = looked.length > 0 && first.cells.some((c, i) => firstKinds[i] === 'text' && (numeric(i) || !kinds[i]))
    || (looked.length > 0 && firstKinds.includes('text') && years(first.cells) && !looked.some(years))
    || (looked.length > 0 && first.cells[0] === '' && first.cells.slice(1).some(Boolean) && kinds[0] !== '')
    || (kinds.every(k => k === 'text' || !k) && looked.length > 0 && new Set(first.cells).size === columns && first.cells.every(Boolean));
  at = first.at;
  if (named) {
    table.names = first.cells.slice();
    at = first.next;
    if (units) {
      table.units = units;
      do { at = tableRow(text, at, between, cells); } while (!cells.some(Boolean) && at < text.length);
    }
  } else if (above.length) {
    // The names can be in the last line above it: a remark, or a row with none over the rows' own names
    const last = above[above.length - 1];
    tableRow(`${last.replace(TABLE_REMARK, '')}\n`, 0, between, cells);
    if ((cells.length === columns || (cells.length === columns - 1 && !TABLE_REMARK.test(last))) && cells.every(c => kindOf(c) === 'text')) {
      table.names = cells.length === columns ? cells.slice() : ['', ...cells];
      above.pop();
    }
  }
  table.above = above;

  // The rows. A column that turns out to be of something else than its first
  // thousand rows is read once more, as text.
  // (as many as there would be, were the rest as long as those looked at)
  const likely = Math.ceil((text.length - at) / Math.max(1, looked.length ? (first.next - first.at) : text.length)) + 16;
  const read = Array.from({ length: columns }, (_, c) => ({
    c, kind: kinds[c] || 'number', numbers: kinds[c] === 'text' ? null : new Float64Array(Math.min(likely, 1 << 20)), texts: kinds[c] === 'text' ? [] : null,
    missing: 0, odd: 0, odds: [], timed: false, either: false, dates: kinds[c] === 'date' ? [] : null }));
  const grown = (values) => { const more = new Float64Array(values.length * 2); more.set(values); return more; };
  const start = at;
  let n = 0;
  let paused = performance.now();
  const rowsOf = async (each) => {
    let k = 0;
    table.blank = 0;
    for (let p = start; p < text.length;) {
      const from = p;
      p = tableRow(text, p, between, cells);
      if (cells.length > 1 && !cells.some(Boolean)) table.blank++;   // (what parts the columns is there, and nothing between)
      if (!cells.some(Boolean) || (text[from] === '#' && TABLE_REMARK.test(text.slice(from, from + 40)))) continue;
      each(k++);
      if ((k & 1023) === 0 && performance.now() - paused > 100) { await breathe(p / text.length); paused = performance.now(); }
    }
    return k;
  };
  n = await rowsOf((r) => {
    if (cells.length > columns && cells.slice(columns).some(Boolean)) table.longer++;
    if (cells.length < columns) table.shorter++;
    for (let c = 0; c < columns; c++) {
      const col = read[c];
      const cell = c < cells.length ? cells[c] : '';
      if (col.texts) { if (cell === '') col.missing++; col.texts.push(cell); continue; }
      let value = col.kind === 'number' ? tableNumber(cell, comma) : NaN;
      if (col.kind === 'clock') value = tableClock(cell);
      if (col.kind === 'date') {
        const date = tableMissing(cell) ? null : tableDate(cell);
        col.dates.push(date);
        value = date ? 0 : NaN;
        if (date) { col.timed = col.timed || date.timed; col.either = col.either || date.either; }
      }
      if (value !== value) {
        if (tableMissing(cell)) col.missing++;
        else { col.odd++; if (col.odds.length < 3 && !col.odds.includes(cell)) col.odds.push(cell); }
      } else if (cell.length > 15 && typeof docNumber(cell) === 'bigint') {
        col.long = true;
      }
      if (r >= col.numbers.length) col.numbers = grown(col.numbers);
      col.numbers[r] = value;
    }
  });
  const again = read.filter(col => col.numbers && (col.long || col.odd > TABLE_ODD_SHARE * (n - col.missing)));
  for (const col of again) Object.assign(col, { kind: 'text', numbers: null, dates: null, texts: [], odd: 0, missing: 0 });
  if (again.length) await rowsOf(() => { for (const col of again) { const cell = cells[col.c] ?? ''; if (cell === '') col.missing++; col.texts.push(cell); } });
  // Whole numbers that doubles would round: all of them as they are, in 64 bits, or else text
  for (const col of again) {
    const whole = col.long ? docWholeNumbers(col.texts.map(cell => (cell === '' ? undefined : docNumber(cell)))) : null;
    if (whole) Object.assign(col, { kind: 'number', numbers: whole.values, dtype: whole.dtype, texts: null });
  }
  table.rows = n;

  // Dates, once the whole column has told whether the day or the month is first
  for (const [c, col] of read.entries()) {
    if (!col.dates) { if (col.numbers) col.numbers = col.numbers.slice(0, n); continue; }
    const seen = col.dates.filter(Boolean);
    const monthFirst = col.either && seen.some(d => d.day[2] <= 12 && d.day[1] > 12);
    const dayFirst = !col.either || seen.some(d => d.day[2] > 12);
    if ((monthFirst && dayFirst) || (!monthFirst && !dayFirst)) {
      Object.assign(col, { kind: 'text', numbers: null, texts: [], missing: 0, unsure: !monthFirst });
      await rowsOf(() => { col.texts.push(cells[c] ?? ''); });
    } else {
      col.numbers = Float64Array.from(col.dates, d => (d ? (col.timed ? tableDays(d, monthFirst) * 86400 + d.time : tableDays(d, monthFirst)) : NaN));
    }
    col.dates = null;
  }
  table.columns = read;
  return table;
}

/** Whether numbers rise, or fall, all the way. */
function tableRises(values) {
  if (!values || values.length < 2) return false;
  const up = values[1] > values[0];
  for (let i = 1; i < values.length; i++) if (!(up ? values[i] > values[i - 1] : values[i] < values[i - 1])) return false;
  return Number.isFinite(Number(values[0])) && Number.isFinite(Number(values[values.length - 1]));
}

/** A table as the tree that easWriteHdf5 writes. */
function tableTree(fileName, table, writing) {
  const ctx = { nodes: 0, datasets: 0, capped: false };
  const { columns: read, rows, names, units } = table;
  const e = escapeHtml;
  const empty = (col) => col.missing === rows;
  const shown = read.filter(col => !empty(col));
  // A name without its unit, but where two would be called the same without
  const told = read.map((col, c) => tableName((names && names[c]) || ''));
  const times = new Map();
  for (const [c, { name }] of told.entries()) if (!empty(read[c])) times.set(name, (times.get(name) || 0) + 1);
  const written = [read.length > 1 && `${writing.called} between them`, writing.comma && 'a decimal comma in its numbers'].filter(Boolean).join(' and ');
  const said = [`${docCount(rows, 'row')} and ${docCount(shown.length, 'column')}${written && `, with ${written}`}`];
  const notes = [];
  if (writing.thousands) notes.push(`The commas are taken to be decimal ones, ${writing.thousands} to be ${writing.thousands.replace(',', '.')}, and not to part thousands.`);
  if (!names) notes.push('It has no names for its columns: they are numbered.');
  if (table.above.length) notes.push(`${docCount(table.above.length, 'line')} above the table ${table.above.length === 1 ? 'is' : 'are'} kept in the attribute before_the_table.`);
  if (table.longer) notes.push(`${docCount(table.longer, 'row')} ${table.longer === 1 ? 'has' : 'have'} more cells than there are columns: what comes after them is left out.`);
  // (but for a last one that nobody has named: the rows end in what parts the columns)
  const none = read.flatMap((col, c) => (!empty(col) ? [] : told[c].name ? [told[c].name]
    : !names && read.slice(c + 1).some(other => !empty(other)) ? [`column ${c + 1}`] : []));
  if (none.length) notes.push(`${docCount(none.length, 'column')} ${none.length === 1 ? 'has' : 'have'} no value and ${none.length === 1 ? 'is' : 'are'} left out: ${none.slice(0, 8).join(', ')}${none.length > 8 ? ', …' : ''}.`);
  if (table.blank) notes.push(`${docCount(table.blank, 'row')} ${table.blank === 1 ? 'has' : 'have'} no value and ${table.blank === 1 ? 'is' : 'are'} left out.`);
  if (table.shorter) notes.push(`${docCount(table.shorter, 'row')} ${table.shorter === 1 ? 'has' : 'have'} fewer: what is missing is empty.`);
  const root = easGroup({ before_the_table: table.above.length ? table.above.slice(0, TABLE_ABOVE_MAX).join('\n') : undefined });

  const numbered = docIndexNames(read.length, 1, s => `column ${s}`);
  const nodes = [];
  for (let c = 0; c < read.length; c++) {
    const col = read[c];
    if (empty(col)) continue;
    const text = names ? names[c] : '';
    const { unit } = told[c];
    const name = !text ? (names && c === 0 && tableRises(col.numbers) ? 'index' : numbered[c]) : times.get(told[c].name) > 1 ? text : told[c].name;
    const attrs = { column: `${c + 1} of ${read.length}`, header: name !== text && text ? text : undefined };
    let { numbers } = col;
    let called = name;
    let own = units && units[c] ? units[c] : unit;
    if (col.kind === 'date') own = `${col.timed ? 'seconds' : 'days'} since 1970-01-01`;
    if (col.kind === 'clock') own = 's';
    // A column of times after one of dates is the time of that day
    const after = read[c + 1];
    if (col.kind === 'date' && !col.timed && after && after.kind === 'clock' && !after.odd) {
      numbers = numbers.map((day, i) => day * 86400 + after.numbers[i]);
      own = 'seconds since 1970-01-01';
      called = [name, names ? names[c + 1] : ''].filter(Boolean).join(' ');
      Object.assign(attrs, { column: `${c + 1} and ${c + 2} of ${read.length}`, header: undefined, note: 'Two columns of the file, one of dates and one of times, as one.' });
      c++;
    }
    if (own) attrs.units = own;
    if (col.kind === 'clock' && !attrs.note) attrs.note = 'Hours, minutes and seconds in the file; seconds here.';
    if (col.missing) attrs.missing = col.missing.toLocaleString('en-US');
    if (col.odd) attrs.note = `${docCount(col.odd, 'cell')} ${col.odd === 1 ? 'is' : 'are'} no ${col.kind === 'number' ? 'number' : col.kind === 'date' ? 'date' : 'time'} (${col.odds.join(', ')}${col.odds.length < col.odd ? ', …' : ''}), and shown as NaN.`;
    if (col.texts && col.long) attrs.note = DOC_LONG_NUMBERS;
    if (col.unsure) attrs.note = 'Dates of which the file does not tell whether the day or the month is first: shown as text.';
    nodes.push({ called: called || numbered[c], attrs, numbers, dtype: col.dtype || '<d', texts: col.texts });
  }
  // What the others are drawn against: the first column, where it rises, or else dates that do
  const along = !nodes.length ? null : tableRises(nodes[0].numbers) ? nodes[0] : nodes.find(node => / since /.test(node.attrs.units || '') && tableRises(node.numbers));
  const unnamed = !names && nodes.length > 1 && nodes.every(node => node.numbers instanceof Float64Array);
  if (unnamed) {
    matPut(root, 'matrix', docDataset(ctx, { note: 'The whole table: its rows, and its columns in the order of the file.' }, [rows, nodes.length], '<d', () => {
      const all = new Float64Array(rows * nodes.length);
      nodes.forEach(({ numbers }, c) => { for (let r = 0; r < rows; r++) all[r * nodes.length + c] = numbers[r]; });
      return all;
    }));
  }
  let path = null;
  const put = (node) => {
    if (docFull(ctx)) return;
    const { called, attrs, numbers, dtype, texts } = node;
    const dataset = numbers ? docDataset(ctx, attrs, [rows], dtype, () => numbers) : docDataset(ctx, attrs, [rows], 'S', () => texts);
    const name = matFreeName(root, easLinkName(called));
    if (node === along) { dataset.scale = name; path = `/${name}`; }
    else if (along) dataset.along = [{ name: path.slice(1), scale: path }];
    root.children.set(name, dataset);
  };
  if (!unnamed || nodes.length <= TABLE_UNNAMED_MAX) {
    if (along) put(along);
    for (const node of nodes) if (node !== along) put(node);
  }
  if (path) notes.push(`The columns are drawn against ${path.slice(1)}, which ${along.numbers[1] > along.numbers[0] ? 'rises' : 'falls'} all the way.`);
  root.attrs.Information = `<p>${e(fileName)}: a table of ${e(said.join('. '))}.</p>${notes.length ? `<p>${e(notes.join(' '))}</p>` : ''}`;
  return { tree: root, datasets: ctx.datasets };
}

/**
 * The numbers of a text that is one line of them, however many: a vector.
 *
 * @returns {{dtype: string, values: Float64Array|BigInt64Array|BigUint64Array}|null} None
 *   where there is more than a line, or anything else in it
 */
function tableOneLine(text, { between, comma }) {
  let only = null;
  for (let at = 0; at < text.length;) {
    let end = text.indexOf('\n', at);
    if (end < 0) end = text.length;
    if (/\S/.test(text.slice(at, at + 200)) && !TABLE_REMARK.test(text.slice(at, at + 200))) {
      if (only !== null) return null;
      only = at;
    }
    at = end + 1;
  }
  if (only === null) return null;
  const cells = [];
  tableRow(text, only, between, cells);
  if (cells[cells.length - 1] === '') cells.pop();
  if (cells.length < 2) return null;
  const numbers = new Float64Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    numbers[i] = tableNumber(cells[i], comma);
    if (numbers[i] !== numbers[i] && !tableMissing(cells[i])) return null;
  }
  const long = cells.some(cell => cell.length > 15 && typeof docNumber(cell) === 'bigint');
  return (long && docWholeNumbers(cells.map(docNumber))) || { dtype: '<d', values: numbers };
}

/** A file's text, in Windows' old encoding where it is not in Unicode, as Excel saves a CSV. */
function tableDecode(buffer) {
  const head = new Uint8Array(buffer, 0, Math.min(3, buffer.byteLength));
  if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff)) return docDecode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (_) {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

/** The endings of files of text of any kind, a letter as well as a table. */
const TEXT_ENDING = /\.(?:txt|dat)$/i;
/** How much of a text tells whether it holds a table. */
const TABLE_HEAD = 65536;

/**
 * Whether a text holds a table of numbers, by how it begins: what a folder,
 * or an archive, is asked of its texts before they are offered as data.
 *
 * @param {ArrayBuffer} buffer - The text, or the first TABLE_HEAD bytes of it
 * @returns {Promise<boolean>}
 */
async function textHoldsTable(buffer) {
  if (!isText(buffer)) return false;
  let text = tableDecode(buffer.slice(0, TABLE_HEAD));
  // (its last line may be cut off in the middle)
  if (buffer.byteLength >= TABLE_HEAD && text.includes('\n')) text = text.slice(0, text.lastIndexOf('\n'));
  const writing = tableWriting(text);
  if (!writing || !writing.good) return false;
  if (writing.columns > 1 && tableOneLine(text, writing)) return true;
  const table = writing.columns > TABLE_COLUMNS_MAX ? null : await tableRead(text, writing, async () => {});
  return !!table && table.rows > 1 && table.columns.some(col => col.numbers);
}

/**
 * Open a table in text: its columns written as an HDF5 file in memory and
 * registered under the file's own name. Does not refresh the tree.
 *
 * @param {string} fileName - Display name
 * @param {ArrayBuffer} buffer
 * @param {string} [context] - Label for failure reporting
 * @returns {Promise<string[]|null>} The name it was registered under; null where the text holds no table
 */
async function ingestTableFile(fileName, buffer, context = 'ingestTableFile') {
  docCheckSize(fileName, buffer);
  setFileLoadProgress(null, `${fileName} — reading its rows…`);
  await yieldForPaint();
  let text = tableDecode(buffer);
  if (!text.includes('\n') && text.includes('\r')) text = text.replace(/\r/g, '\n');
  // Excel can say on a line of its own what parts the columns
  text = text.replace(/^\ufeff?sep=.\r?\n/i, '');
  const writing = tableWriting(text);
  const asked = /\.(csv|tsv|tab)$/i.test(fileName);
  if (!writing || (!writing.good && !asked)) return null;
  const row = writing.columns > 1 ? tableOneLine(text, writing) : null;
  if (row) {
    const root = easGroup({ Information: `<p>${escapeHtml(`${fileName}: ${row.values.length.toLocaleString('en-US')} numbers on one line, with ${writing.called} between them.`)}</p>` });
    matPut(root, 'numbers', { kind: 'dataset', attrs: {}, shape: [row.values.length], dtype: row.dtype, make: () => row.values });
    return docOpen(fileName, root, 1, context);
  }
  if (writing.columns > TABLE_COLUMNS_MAX) {
    throw new Error(`${fileName} is a table of ${writing.columns.toLocaleString('en-US')} columns, more than the ${TABLE_COLUMNS_MAX.toLocaleString('en-US')} this page reads.`);
  }
  const table = await tableRead(text, writing, async (done) => {
    setFileLoadProgress(done, `${fileName}: ${Math.round(done * 100)} % of its rows read…`);
    await yieldForFrame();
  });
  text = null;
  // (words with a number among them are no table; of one column, two rows are the least)
  if (!table || !table.rows || (!asked && !(table.columns.some(col => col.numbers) && table.rows > 1))) return null;
  const { tree, datasets } = tableTree(fileName, table, writing);
  return docOpen(fileName, tree, datasets, context);
}
