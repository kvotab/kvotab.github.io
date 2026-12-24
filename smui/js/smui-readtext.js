/* ==========================================================================
   SMUI.HTML: READING TEXT AS A TABLE

   What a text file, a paste or a sheet's cells hold, as a data table. The
   text says itself how it is to be read, and each finding can be chosen
   instead (File > Open with Options…, and the clipboard's dialog):

     encoding  UTF-8, or UTF-16 by its byte order mark or its zeros; a text
               that is not UTF-8 is Windows-1252, as Excel on Windows writes
               a CSV file in western Europe, or an old Mac's or DOS's, where
               their letters make the words and Windows' do not
     sep       what stands between two cells: a tab, ; | , or blanks
     skip      how many lines are above the table: a title, comments, an
               instrument's settings. They are kept in the table's notes, as
               are the lines under it that an empty line sets apart (Source:
               the county board)
     header    whether the first row of the table holds the names
     units     whether the row under the names holds the units, which then
               go into the names: time (s)
     decimal   whether 1,5 is one and a half; the other mark, a blank or an
               apostrophe may group the digits in threes: 1 234,5; 1,234.5
     dates     the order of day, month and year: 31/12/2025 can only be one,
               01/02/2025 can be two

   A time of day (08:30, 8:30:15, 8:30 am) is a number too, of seconds after
   midnight, and its column has the format that shows it as a time.

   What can be read in two ways is not guessed at: a column of dates that
   fits both orders stays text, and the remarks say so; and so does one of
   1:10 and 2:30 alone, which may be hours and minutes, or minutes and
   seconds, or one to ten. Nor is anything lost without a word: the lines
   around the table go into its notes, and the cells of a column of numbers
   that hold a dash or an Excel error, which are missing, are counted in the
   column's notes. Digits that are no quantity stay text: codes with zeros
   in front (02139), and whole numbers too long for a number to hold.

     SM.readText.decode(bytes, encoding)   -> { text, encoding }
     SM.readText.table(text, options)      -> what was read, below
     SM.readText.fromRows(rows, options)   the same, from rows of cells
     SM.readText.column(texts, options)    a column of texts as numbers,
                                           dates or times (Column Info), or
                                           null
     SM.readText.date(text, order)         one date, as milliseconds or NaN
     SM.readText.time(text)                one time, as seconds or NaN
     SM.readText.number(text, decimal)     one number; NaN for a missing
                                           one, null for what is none

   What was read: { columns, header, units, decimal, dates, delimiter, skip,
   above, below, remarks }; columns as SM.Table takes them, skip the lines
   above the table, above their text and below that of the lines under it,
   dates the order found ('dmy', 'mdy', 'ymd') or null, remarks what is
   worth telling whoever opened the file.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});

  const HEAD_LINES = 200;           // the lines a text is judged by
  const HEAD_CHARS = 400000;
  const SAMPLE_ROWS = 1000;         // the rows the decimal mark is judged by
  const MAX_ABOVE = 4000;           // characters of the lines above the table kept in its notes

  /* ---- bytes to text ------------------------------------------------------- */
  const ENCODINGS = [
    ['auto', 'Automatic'], ['utf-8', 'UTF-8'], ['windows-1252', 'Western (Windows-1252)'], ['macintosh', 'Western (old Mac)'], ['cp850', 'Western (DOS, code page 850)'],
    ['windows-1250', 'Central European (Windows-1250)'], ['windows-1251', 'Cyrillic (Windows-1251)'], ['windows-1253', 'Greek (Windows-1253)'],
    ['windows-1254', 'Turkish (Windows-1254)'], ['windows-1257', 'Baltic (Windows-1257)'], ['shift_jis', 'Japanese (Shift JIS)'],
    ['gb18030', 'Chinese (GB 18030)'], ['big5', 'Chinese (Big5)'], ['euc-kr', 'Korean (EUC-KR)'], ['utf-16le', 'UTF-16, little-endian'], ['utf-16be', 'UTF-16, big-endian'],
  ];

  // the upper half of code page 850, which no browser decodes
  const CP850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0';

  /* Which western alphabet a text is in that is not UTF-8: by its letters
     past ASCII that stand in a word. In the right one they are small
     letters after small letters (V-ä-stra), or an apostrophe; in a wrong
     one signs and capitals (V-Š-stra, V-„-stra). Windows' own, unless
     another makes far better words. */
  function western(u8) {
    const upper = Uint8Array.from({ length: 128 }, (_, i) => i + 128);
    const alphabets = [['windows-1252', new TextDecoder('windows-1252').decode(upper)], ['macintosh', new TextDecoder('macintosh').decode(upper)], ['cp850', CP850]];
    const small = (c) => c >= 97 && c <= 122;
    const wrong = [0, 0, 0];
    for (let i = 1, n = 0; i < u8.length && n < 20000; i++) {
      if (u8[i] < 128 || !small(u8[i - 1])) continue;
      n++;
      alphabets.forEach(([, letters], k) => { const ch = letters[u8[i] - 128]; if (!(/\p{Ll}/u.test(ch) || (ch === '’' && small(u8[i + 1])) || (!small(u8[i + 1]) && !/\p{L}/u.test(ch)))) wrong[k]++; });
    }
    let best = 0;
    for (let k = 1; k < 3; k++) if (wrong[k] * 4 < wrong[0] && wrong[k] < wrong[best]) best = k;
    return alphabets[best][0];
  }

  // (part: the bytes are the beginning of a longer text, and a letter of
  // several bytes may be cut in two at their end)
  function guessEncoding(u8, part) {
    if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return 'utf-8';
    if (u8[0] === 0xff && u8[1] === 0xfe) return 'utf-16le';
    if (u8[0] === 0xfe && u8[1] === 0xff) return 'utf-16be';
    // UTF-16 without its mark: every other byte of western text is zero
    const n = Math.min(u8.length, 4000) & ~1;
    if (n >= 8) {
      let even = 0, odd = 0;
      for (let i = 0; i < n; i += 2) { if (u8[i] === 0) even++; if (u8[i + 1] === 0) odd++; }
      if (odd > 0.35 * n && even < 0.02 * n) return 'utf-16le';
      if (even > 0.35 * n && odd < 0.02 * n) return 'utf-16be';
    }
    try { new TextDecoder('utf-8', { fatal: true }).decode(u8, { stream: part }); return 'utf-8'; } catch (e) { /* not all of it is UTF-8 */ }
    // a byte spoilt here and there in a text that is UTF-8 all the same?
    const text = new TextDecoder('utf-8').decode(u8);
    let bad = 0, good = 0;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c === 0xfffd) bad++; else if (c > 127) good++; }
    return good > 20 * bad ? 'utf-8' : western(u8);
  }

  function decode(u8, want = 'auto', { part = false } = {}) {
    const encoding = !want || want === 'auto' ? guessEncoding(u8, part) : want;
    if (encoding === 'cp850') {
      const out = [];
      for (let i = 0; i < u8.length; i += 8192) { let s = ''; for (let k = i; k < Math.min(u8.length, i + 8192); k++) s += u8[k] < 128 ? String.fromCharCode(u8[k]) : CP850[u8[k] - 128]; out.push(s); }
      return { text: out.join(''), encoding };
    }
    // (a byte order mark is no character of the text: the decoder leaves it out)
    return { text: new TextDecoder(encoding).decode(u8, { stream: part }), encoding };
  }

  /* ---- text to rows ---------------------------------------------------------- */
  const LF = 10, CR = 13, QUOTE = 34, BLANK = 32;

  function breaksIn(s) {
    let n = 0;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c === LF || (c === CR && s.charCodeAt(i + 1) !== LF)) n++; }
    return n;
  }

  /* The rows of a delimited text, each an array of its cells. A cell in
     quotes may hold the delimiter, a doubled quote and line ends; blanks
     may stand before its first quote. A quote that is never closed (3" at
     the start of a cell) is a character like any other, and so is one that
     would run over a line's end to a quote in the middle of another cell:
     read as opening quotes, they swallowed the rest of the file.
     An empty line is no row, unless empties is asked for (a row of one
     empty cell then); lines, an array, gets the line each row starts on.
     part: the text is the beginning of a longer one, and a cell whose
     closing quote is past its end ends the rows. */
  function parseRows(text, d, { lines = null, empties = false, part = false } = {}) {
    const rows = [];
    const n = text.length, D = d.charCodeAt(0);
    let row = [], line = 0, start = 0, i = 0, across = true;
    const end = () => {
      if (row.length > 1 || row[0] !== '' || empties) { rows.push(row); if (lines) lines.push(start); }
      row = [];
    };
    while (i < n) {
      if (!row.length) start = line;
      let j = i, cell = null;
      while (text.charCodeAt(j) === BLANK) j++;
      if (text.charCodeAt(j) === QUOTE) {
        let k = j + 1, from = k, out = '', closed = false;
        for (;;) {
          k = text.indexOf('"', k);
          if (k < 0) break;
          if (text.charCodeAt(k + 1) === QUOTE) { out += text.slice(from, k + 1); k += 2; from = k; continue; }
          closed = true;
          break;
        }
        if (closed) {
          const over = breaksIn(text.slice(j, k));
          let after = k + 1;
          while (text.charCodeAt(after) === BLANK) after++;
          const c = after < n ? text.charCodeAt(after) : LF;
          if (!over || (across && (c === D || c === LF || c === CR))) { cell = out + text.slice(from, k); line += over; i = k + 1; }
        } else if (part && rows.length >= 5) return rows;
        else across = false;
      }
      let e = i;
      while (e < n) { const c = text.charCodeAt(e); if (c === D || c === LF || c === CR) break; e++; }
      row.push(cell == null ? text.slice(i, e) : cell + text.slice(i, e));
      if (e >= n) { end(); return rows; }
      const c = text.charCodeAt(e);
      if (c === D) {
        i = e + 1;
        if (i === n) { row.push(''); end(); }      // (the last cell, an empty one, of a text without a last line end)
        continue;
      }
      if (c === CR && text.charCodeAt(e + 1) === LF) e++;
      line++;
      i = e + 1;
      end();
    }
    return rows;
  }

  /* The rows of a text whose cells stand apart by blanks (tabs too): any
     run of them is one separator, and a cell in quotes may hold some. */
  function blankCells(line) {
    if (!line.includes('"')) return line.trim().split(/\s+/);
    const out = [];
    for (const m of line.matchAll(/"((?:[^"]|"")*)"|\S+/g)) out.push(m[1] != null ? m[1].replace(/""/g, '"') : m[0]);
    return out.length ? out : [''];
  }

  function blankRows(text, { lines = null, empties = false } = {}) {
    const rows = [];
    text.split(/\r\n|\n|\r/).forEach((l, i, all) => {
      if (!l.trim()) { if (empties && i < all.length - 1) { rows.push(['']); if (lines) lines.push(i); } return; }
      rows.push(blankCells(l));
      if (lines) lines.push(i);
    });
    return rows;
  }

  const rowsBy = (text, d, opts) => (d === 'space' ? blankRows(text, opts) : parseRows(text, d, opts));

  /* The text after its first k lines. */
  function afterLines(text, k) {
    let i = 0;
    for (let n = 0; n < k && i < text.length; n++) {
      while (i < text.length && text.charCodeAt(i) !== LF && text.charCodeAt(i) !== CR) i++;
      if (text.charCodeAt(i) === CR && text.charCodeAt(i + 1) === LF) i++;
      i++;
    }
    return text.slice(i);
  }

  function headOf(text) {
    let i = 0;
    for (let n = 0; n < HEAD_LINES && i < text.length && i < HEAD_CHARS; n++) {
      while (i < text.length && text.charCodeAt(i) !== LF && text.charCodeAt(i) !== CR) i++;
      if (text.charCodeAt(i) === CR && text.charCodeAt(i + 1) === LF) i++;
      i++;
    }
    return text.slice(0, i);
  }

  /* ---- numbers -------------------------------------------------------------- */
  const MISSING = /^(\.|na|nan|null|n\/a|missing)$/i;
  const missing = (s) => s === '' || MISSING.test(s);
  // What stands in a table of numbers where there is none (a dash, two
  // points, an asterisk, a question mark) and what Excel writes for an
  // error, in any of its languages (#DIV/0!, #SAKNAS!, #N/A): missing in a
  // column whose other cells are numbers or dates, text in any other.
  const NO_VALUE = /^([-–—]{1,3}|\.\.|\.\.\.|…|\*|\?|:|#(?:N\/A|NV|[\p{Lu}\d/]+[!?]))$/u;

  const SIGN = '[-+−–]?';
  const GAP = "[ \\u00a0\\u2007\\u2009\\u202f'’]";     // between digits in threes: a blank of any kind, an apostrophe
  const re = (s) => new RegExp(`^${SIGN}${s}$`, 'i');
  const PLAIN = { point: re('(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+−]?\\d+)?'), comma: re('(?:\\d+,?\\d*|,\\d+)(?:e[-+−]?\\d+)?') };
  const THREES = {
    point: re(`\\d{1,3}(?:(?:${GAP}\\d{3})+|(?:,\\d{3})+)(?:\\.\\d*)?`),
    comma: re(`\\d{1,3}(?:(?:${GAP}\\d{3})+|(?:\\.\\d{3})+)(?:,\\d*)?`),
  };
  // Fortran's double precision: 1.5D-03
  const FORTRAN = re('(?:\\d+[.,]\\d*|[.,]\\d+)d[-+]\\d+');
  const INFINITE = /^[-+−]?inf(inity)?$/i;

  /* The number a text writes: NaN for a missing one, null for none. With
     the decimal comma, a number written with a point (2.5) is one too,
     unless the point can only group the digits in threes. */
  function number(s, decimal = 'point') {
    if (missing(s)) return NaN;
    const c = s.charCodeAt(0);
    // (most text is none by its first character)
    if (!((c >= 48 && c <= 57) || c === 45 || c === 43 || c === 46 || c === 44 || c === 0x2212 || c === 0x2013 || c === 73 || c === 105)) return null;
    let t = null;
    if (PLAIN[decimal].test(s)) t = decimal === 'comma' ? s.replace(',', '.') : s;
    else if (THREES[decimal].test(s) && s.length <= 24) t = decimal === 'comma' ? s.replace(/[^\d,+\-−–]/g, '').replace(',', '.') : s.replace(/[^\d.+\-−–]/g, '');
    else if (decimal === 'comma' && PLAIN.point.test(s)) t = s;
    else if (FORTRAN.test(s)) t = s.replace(',', '.').replace(/d/i, 'e');
    else if (INFINITE.test(s)) return /^[-−]/.test(s) ? -Infinity : Infinity;
    if (t == null) return null;
    const x = Number(t.replace(/[−–]/g, '-'));
    return Number.isNaN(x) ? null : x;
  }

  const grouped = (s, decimal) => THREES[decimal].test(s) && !PLAIN[decimal].test(s);

  // a cell's number, one with a percent sign too: 12% is 12 here (the column divides it), % alone is none
  const bare = (s) => (s.endsWith('%') ? s.slice(0, -1).trimEnd() : s);
  function cellNumber(s, decimal) {
    const t = bare(s);
    return t === '' || (t !== s && missing(t)) ? null : number(t, decimal);
  }

  /* Which mark is the decimal one, by the numbers of the sample. Some can
     only be written one way: 1,5 and 0,123 with a decimal comma, 1.234,5
     too; 1,234.5 and 1,234,567 with a decimal point. Digits in threes after
     one mark (1,234) are either: a comma then groups the digits where commas
     stand between the cells as well (the cell was in quotes) or where a
     point is the decimal mark elsewhere, and is the decimal mark otherwise;
     a point is the decimal mark, unless commas are. */
  const COMMA_ONLY = re('(?:\\d*,(?:\\d{1,2}|\\d{4,})|0*,\\d+|0\\d*,\\d+|\\d{4,},\\d+|\\d*,\\d+e[-+−]?\\d+|\\d{1,3}(?:\\.\\d{3})+,\\d+|\\d{1,3}(?:\\.\\d{3}){2,})');
  const POINT_ONLY = re('(?:\\d*\\.(?:\\d{1,2}|\\d{4,})|0*\\.\\d+|0\\d*\\.\\d+|\\d{4,}\\.\\d+|\\d*\\.\\d+e[-+−]?\\d+|\\d{1,3}(?:,\\d{3})+\\.\\d+|\\d{1,3}(?:,\\d{3}){2,})');
  const COMMA_THREE = re('[1-9]\\d{0,2},\\d{3}');
  const GAPS = new RegExp(GAP, 'g');

  function marksIn(cells) {
    let comma = 0, point = 0, either = 0;
    for (const raw of cells) {
      const s = bare(raw.trim()).replace(GAPS, '');
      if (COMMA_ONLY.test(s)) comma++;
      else if (POINT_ONLY.test(s)) point++;
      else if (COMMA_THREE.test(s)) either++;
    }
    return { comma, point, either };
  }

  function decimalOf(cells, delimiter) {
    const { comma, point, either } = marksIn(cells);
    if (comma && !point) return 'comma';
    if (point) return 'point';
    return either && delimiter !== ',' ? 'comma' : 'point';
  }

  /* ---- dates ------------------------------------------------------------------ */
  const MONTHS = new Map();
  [['january', 'januari'], ['february', 'februari'], ['march', 'mars'], ['april'], ['may', 'maj'], ['june', 'juni'], ['july', 'juli'], ['august', 'augusti'], ['september'], ['october', 'oktober'], ['november'], ['december']]
    .forEach((names, i) => { for (const m of names) { MONTHS.set(m, i + 1); MONTHS.set(m.slice(0, 3), i + 1); if (m.length > 4) MONTHS.set(m.slice(0, 4), i + 1); } });

  const TIME = '(?:(?:T|[\\s,]+)(\\d{1,2}):(\\d{2})(?::(\\d{2})(?:[.,](\\d+))?)?\\s*(?:([ap])\\.?m\\.?)?\\s*(?:Z|UTC|GMT|[-+]\\d{2}(?::?\\d{2})?)?)?';
  const BY_NUMBER = new RegExp(`^(\\d{4}|\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4}|\\d{1,2})${TIME}$`, 'i');
  const DAY_FIRST = new RegExp(`^(\\d{1,2})(?:[-\\s/]*|\\.\\s*)(\\p{L}{3,9})\\.?[-\\s,/]*(\\d{4}|\\d{2})${TIME}$`, 'iu');
  const MONTH_FIRST = new RegExp(`^(\\p{L}{3,9})\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})${TIME}$`, 'iu');
  const NO_DATE = /^0{4}-0{2}-0{2}( 0{2}:0{2}:0{2})?$/;      // MySQL's word for none

  // a year of two digits, as Excel reads it: 00 to 29 are this century's
  const fullYear = (y, digits) => (digits > 2 ? y : y < 30 ? 2000 + y : 1900 + y);
  const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  /* A date's parts as they are written: { orders: { dmy: [y, m, d], … } }
     with each order that makes a date of them, and its time of day in ms;
     null for what is no date. */
  function dateParts(s) {
    const c = s.charCodeAt(0);
    if (s.length < 6 || s.length > 45) return null;
    let y, m, d, t, m0;
    const orders = {};
    const put = (order, yy, mm, dd) => { if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= DAYS[mm - 1] && !(mm === 2 && dd === 29 && !(yy % 4 === 0 && (yy % 100 !== 0 || yy % 400 === 0)))) orders[order] = [yy, mm, dd]; };
    let sep = '';
    if (c >= 48 && c <= 57 && (m0 = BY_NUMBER.exec(s))) {
      const [a, b, e] = [+m0[1], +m0[3], +m0[4]];
      sep = m0[2];
      t = m0.slice(5);
      if (m0[1].length === 4) { if (m0[4].length === 4) return null; put('any', a, b, e); }
      else {
        const digits = m0[4].length;
        if (digits !== 4 && digits !== 2) return null;
        put('dmy', fullYear(e, digits), b, a);
        put('mdy', fullYear(e, digits), a, b);
        if (digits === 2 && m0[1].length === 2) put('ymd', fullYear(a, 2), b, e);
      }
    } else if ((m0 = DAY_FIRST.exec(s))) {
      m = MONTHS.get(m0[2].toLowerCase());
      if (!m) return null;
      d = +m0[1]; y = fullYear(+m0[3], m0[3].length);
      t = m0.slice(4);
      put('any', y, m, d);
    } else if ((m0 = MONTH_FIRST.exec(s))) {
      m = MONTHS.get(m0[1].toLowerCase());
      if (!m) return null;
      d = +m0[2]; y = +m0[3];
      t = m0.slice(4);
      put('any', y, m, d);
    } else return null;
    if (!Object.keys(orders).length) return null;
    let ms = 0;
    const timed = t[0] != null;
    if (timed) {
      let h = +t[0];
      const mi = +t[1], sec = +(t[2] || 0);
      if (t[4]) { if (h < 1 || h > 12) return null; h = (h % 12) + (/p/i.test(t[4]) ? 12 : 0); }
      if (h > 23 || mi > 59 || sec > 60) return null;
      ms = ((h * 60 + mi) * 60 + sec) * 1000 + (t[3] ? Math.round(Number(`0.${t[3]}`) * 1000) : 0);
    }
    return { orders, ms, timed, sep };
  }

  const utc = ([y, m, d], ms) => { const x = new Date(0); x.setUTCFullYear(y, m - 1, d); return x.getTime() + ms; };
  const partsAt = (p, order) => p.orders.any || p.orders[order];

  const ORDERS = ['dmy', 'mdy', 'ymd'];

  /* The order that reads every one of the dates given, by their parts:
     { order } when it is one, { order: null, either: [...] } when it can be
     two or more, null when none reads them all. Points between the numbers
     are written day first; a month's name, or a year of four digits in
     front, needs no order. */
  function orderOf(parts) {
    let can = ORDERS.slice(), free = true, points = true;
    for (const p of parts) {
      if (p.orders.any) continue;
      can = can.filter((o) => p.orders[o]);
      if (!can.length) return null;
      free = false;
      if (p.sep !== '.') points = false;
    }
    if (free) return { order: 'ymd' };
    if (can.length === 1) return { order: can[0] };
    if (points && can.includes('dmy')) return { order: 'dmy' };
    return { order: null, either: can };
  }

  /* One date: any that can be read in one way only, or in the order given.
     Milliseconds since 1970 of the day and time as written (a time zone is
     not applied), or NaN. */
  function date(s, order = null) {
    const p = dateParts(String(s == null ? '' : s).trim());
    if (!p) return NaN;
    const o = order && (p.orders.any || p.orders[order]) ? { order } : orderOf([p]);
    return o && o.order ? utc(partsAt(p, o.order), p.ms) : NaN;
  }

  /* ---- times of day ------------------------------------------------------------ */
  /* 08:30, 8:30 pm, 08:30:15.5 as seconds after midnight. With the seconds
     written it may be a length of time as well, before midnight or of as
     many hours as it has: -00:30:00, 25:30:00 (how files have them,
     SM.util.timeText). Two numbers alone, 1:10, are hours and minutes where
     the hour has two digits and is one of a day's (sure); else they may as
     well be minutes and seconds, and way, 'hm' or 'ms', says which. */
  const CLOCK = /^([-+−–]?)(\d{1,9}):([0-5]\d)(?::([0-5]\d|60)(?:[.,](\d+))?)?(?:\s*([ap])\.?\s?m\.?)?$/i;

  /* A time's parts: { v, sure, sec, digits }, v its seconds after midnight,
     sec whether it is written with seconds and digits their decimals; null
     for what is no time. */
  function timeParts(s, way = null) {
    const c = s.charCodeAt(0);
    if (!((c >= 48 && c <= 57) || c === 45 || c === 43 || c === 0x2212 || c === 0x2013)) return null;
    const m = CLOCK.exec(s);
    if (!m) return null;
    const sec = m[4] != null, half = m[6];
    let a = Number(m[2]);
    const b = Number(m[3]);
    if (half) {
      if (a < 1 || a > 12 || m[1]) return null;
      a = (a % 12) + (/p/i.test(half) ? 12 : 0);
    } else if (!sec && m[1]) return null;
    const day = a < 24 || (a === 24 && !b), short = !sec && !half;
    if (short && way === 'ms') return { v: 60 * a + b, sure: true, sec: true, digits: 0 };
    const v = Number(`${a * 3600 + b * 60 + Number(m[4] || 0)}${m[5] ? `.${m[5]}` : ''}`);
    return { v: /[-−–]/.test(m[1]) ? -v : v, sure: !short || way === 'hm' || (m[2].length === 2 && day), long: short && !day, sec, digits: (m[5] || '').length };
  }

  /* One time by itself: 8:30 is half past eight, but 45:30 may be hours or
     minutes, and is none. NaN for what is no time. */
  function time(s) {
    const p = timeParts(String(s == null ? '' : s).trim());
    return p && !p.long ? p.v : NaN;
  }

  /* ---- a column of texts ------------------------------------------------------ */
  const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

  // digits that are a code, not a quantity: zeros in front, all as long
  // (02139, 0701234567), or more of them than a number holds
  function codeLike(texts) {
    let len = 0, zero = false, same = true, long = false, n = 0;
    for (const s of texts) {
      if (missing(s) || NO_VALUE.test(s)) continue;
      if (!/^\d+$/.test(s)) return false;
      if (n && s.length !== len) same = false;
      len = s.length;
      n++;
      if (s.charCodeAt(0) === 48 && s.length > 1) zero = true;
      if (s.length > 15 && !Number.isSafeInteger(Number(s))) long = true;
    }
    return n > 0 && (long || (zero && same && len >= 4));
  }

  /* A column of texts as numbers, dates or times: { values, format, note,
     order }, null when it is none of them, or { either, of, sample } when it
     can be read in two ways: its dates (of 'dates', either the orders);
     without a decimal mark given, numbers that are all digits in threes
     after one comma (of 'decimal'): 1,234; and without a word on the times,
     those that are two numbers which may be hours and minutes or minutes
     and seconds in every cell, or no hours of a day in one (of 'times'):
     1:10, 45:30. dates 'text' leaves dates and times as they are. loose:
     what is no number is missing, and counted in left, as Column Info makes
     a text column numeric (the kind most cells have: numbers, dates or
     times); without it every cell must be one. */
  function column(texts, { decimal = null, dates = null, times = null, loose = false } = {}) {
    const raw = texts.map((s) => (s == null ? '' : String(s).trim()));
    const found = decimal ? null : marksIn(raw);
    const mark = decimal || (found.comma && !found.point ? 'comma' : 'point');
    let any = 0, nums = 0, percents = 0, none = 0, days = 0, clocks = 0;
    const parts = new Array(raw.length);        // of the dates and the times
    let wantNum = true, wantDate = dates !== 'text', wantTime = dates !== 'text';
    for (let i = 0; i < raw.length; i++) {
      const s = raw[i];
      if (missing(s) || NO_DATE.test(s)) continue;
      any++;
      if (NO_VALUE.test(s)) { none++; continue; }
      if (wantNum) {
        if (cellNumber(s, mark) !== null) { nums++; if (s.endsWith('%')) percents++; if (!loose) wantDate = wantTime = false; } else if (!loose) wantNum = false;
      }
      if (wantDate) { const p = dateParts(s); if (p) { parts[i] = p; days++; if (!loose) wantNum = wantTime = false; } else if (!loose) wantDate = false; }
      if (wantTime) { const p = timeParts(s, times); if (p) { parts[i] = p; clocks++; if (!loose) wantNum = wantDate = false; } else if (!loose) wantTime = false; }
      if (!wantNum && !wantDate && !wantTime) return null;
    }
    const some = any - none;      // the cells that say something
    if (!some) return null;
    if (none > some && !loose) return null;       // mostly dashes: no column of numbers
    const marks = none ? `${plural(none, 'cell', 'cells')} with ${[...new Set(raw.filter((s) => NO_VALUE.test(s) && !missing(s)))].slice(0, 4).join(' or ')} ${none === 1 ? 'is' : 'are'} missing` : '';
    if (nums && (loose ? nums >= days && nums >= clocks : nums === some && (!percents || percents === some))) {
      if (!loose && codeLike(raw)) return null;
      if (found && found.either && !found.comma && !found.point) return { either: ['point', 'comma'], of: 'decimal', sample: raw.find((s) => COMMA_THREE.test(bare(s).replace(GAPS, ''))) };
      const percent = percents > 0 && percents === nums;
      let left = 0, threes = null;
      const values = raw.map((s) => {
        if (missing(s) || NO_VALUE.test(s) || NO_DATE.test(s)) return NaN;
        const x = cellNumber(s, mark);
        if (x === null) { left++; return NaN; }
        if (threes == null && /[.,]\d{3}$/.test(s) && grouped(s, mark)) threes = [s, x];
        return s.endsWith('%') ? x / 100 : x;
      });
      return { values, format: percent ? { kind: 'percent' } : null, note: marks, threes, left, decimal: mark };
    }
    if (clocks && (loose ? clocks > days : clocks === some)) {
      const got = parts.filter((p) => p && !p.orders);
      const doubt = got.some((p) => p.long && !p.sure) || !got.some((p) => p.sure);
      if (doubt) return { either: ['hm', 'ms'], of: 'times', sample: raw.find((s, i) => parts[i] && !parts[i].orders && !parts[i].sure) };
      let left = 0;
      const values = raw.map((s, i) => {
        if (missing(s) || NO_VALUE.test(s) || NO_DATE.test(s)) return NaN;
        if (!parts[i] || parts[i].orders) { left++; return NaN; }
        return parts[i].v;
      });
      const sec = got.some((p) => p.sec);
      return { values, format: sec ? { kind: 'time', digits: Math.min(6, got.reduce((d, p) => Math.max(d, p.digits), 0)) } : { kind: 'time', short: true }, note: marks, left };
    }
    if (days && (loose ? true : days === some)) {
      const got = parts.filter((p) => p && p.orders);
      let o = dates && dates !== 'auto' ? { order: dates } : orderOf(got);
      if (!o) { if (!loose) return null; o = { order: ORDERS.map((k) => [got.filter((p) => partsAt(p, k)).length, k]).sort((a, b) => b[0] - a[0])[0][1] }; }
      if (!o.order) return { either: o.either, of: 'dates', sample: raw.find((s, i) => parts[i] && parts[i].orders && !parts[i].orders.any) };
      let left = 0, timed = false;
      const values = raw.map((s, i) => {
        if (missing(s) || NO_VALUE.test(s) || NO_DATE.test(s)) return NaN;
        const at = parts[i] && parts[i].orders && partsAt(parts[i], o.order);
        if (!at) { left++; return NaN; }
        if (parts[i].timed) timed = true;
        return utc(at, parts[i].ms);
      });
      if (left && !loose) return null;
      const free = got.every((p) => p.orders.any);
      return { values, format: { kind: timed ? 'datetime' : 'date' }, note: marks, left, order: free ? null : o.order };
    }
    return null;
  }

  /* ---- where the table starts ------------------------------------------------- */
  const cellsOf = (row) => row.map((v) => String(v == null ? '' : v).trim());
  // what a cell holds: 'n' a number, 'd' a date or a time, '' neither
  const kindOf = (s) => (s === '' || missing(s) ? '' : cellNumber(s, 'comma') !== null || cellNumber(s, 'point') !== null ? 'n' : dateParts(s) !== null || timeParts(s) !== null ? 'd' : '');
  const typed = (s) => kindOf(s) !== '';
  const allText = (cells) => cells.some((s) => s !== '') && !cells.some(typed);
  const isComment = (cells) => /^(#|%|\/\/)/.test(cells[0] || '') && !typed(cells[0].replace(/^[#%/]+\s*/, ''));

  /* The row of the head a table with w cells a row starts on (by most of
     its rows). rows: the head's rows without its empty lines; gaps[i]: an
     empty line stands before row i. A row is above the table when it has
     fewer cells than the table's (a title, a comment, an instrument's
     setting), and a block of rows closed by an empty line when most of its
     rows have another number of cells. A row with more cells is never cut
     off: rows that leave out their last cells when they are empty are the
     table's own. Nor is a shorter row of numbers. */
  function startOf(rows, gaps, w) {
    const m = rows.length;
    const cells = (i) => cellsOf(rows[i]);
    let s = 0;
    const starts = [0];
    for (let i = 1; i < m; i++) if (gaps[i]) starts.push(i);
    const blocks = starts.map((a, k) => ({ from: a, to: k + 1 < starts.length ? starts[k + 1] : m }));
    const own = (b) => { let n = 0; for (let i = b.from; i < b.to; i++) if (rows[i].length === w) n++; return n; };
    let k = 0;
    while (k < blocks.length - 1 && 2 * own(blocks[k]) < blocks[k].to - blocks[k].from) k++;
    if (2 * own(blocks[k]) < blocks[k].to - blocks[k].from) k = 0;
    // a small table of settings above the table, as wide by chance: the
    // longest block, when it starts with names of its own over numbers or dates
    let big = k;
    for (let q = k + 1; q < blocks.length; q++) if (blocks[q].to - blocks[q].from > blocks[big].to - blocks[big].from) big = q;
    if (big > k && blocks[big].from - blocks[k].from <= 20 && blocks[big].to - blocks[big].from >= 3) {
      const a = blocks[big].from;
      if (rows[a].length >= w && allText(cells(a)) && cells(a + 1).some(typed) && allText(cells(blocks[k].from))) k = big;
    }
    s = blocks[k].from;
    const top = s;
    while (s < m - 1 && rows[s].length < w) {
      const c = cells(s), full = c.filter((v) => v !== '');
      if (c.length >= 2 && c.length >= w - 1 && full.length && full.filter(typed).length * 2 > full.length) break;
      s++;
    }
    while (s < m - 1 && isComment(cells(s)) && !isNames(rows, s, w)) s++;
    // the names, over rows that have a cell more: the names of the rows, or an empty one at each line's end
    if (s > top && !gaps[s]) {
      const above = cells(s - 1), here = cells(s);
      const strip = isComment(above) ? commentCells(above) : above;
      if (strip.length >= 2 && allText(strip) && here.some(typed) && (strip.length === w - 1 || strip.length === w || strip.length === bodyWidth(rows, s))) s--;
    }
    return s;
  }

  // the cells of a comment line without its mark: "# time temp" is time, temp
  function commentCells(cells) {
    const first = cells[0].replace(/^(#|%|\/\/)+\s*/, '');
    return first === '' ? cells.slice(1) : [first, ...cells.slice(1)];
  }

  // a comment line that is the names: as many cells as the rows, over a row with numbers or dates
  function isNames(rows, i, w) {
    const c = commentCells(cellsOf(rows[i]));
    return c.length === w && w >= 2 && allText(c) && i + 1 < rows.length && !isComment(cellsOf(rows[i + 1])) && cellsOf(rows[i + 1]).some(typed);
  }

  // the cells a row has, without those at its end that are empty in every row
  function bodyWidth(rows, from) {
    let w = 0;
    for (let i = from; i < rows.length; i++) for (let j = rows[i].length - 1; j >= w; j--) if (String(rows[i][j] == null ? '' : rows[i][j]).trim() !== '') { w = j + 1; break; }
    return w;
  }

  /* The rows above the table where every row is as wide (a sheet, or the
     CSV file Excel makes of one): those that fill less than half of the
     columns the table fills, by the lower half of the rows looked at. */
  function topOf(rows) {
    const m = Math.min(rows.length, HEAD_LINES);
    if (m < 3) return 0;
    const filled = [];
    let n = 0;
    for (let i = m >> 1; i < m; i++) { n++; rows[i].forEach((v, j) => { if (v != null && String(v).trim() !== '') filled[j] = (filled[j] || 0) + 1; }); }
    const core = [];
    filled.forEach((f, j) => { if (f * 2 >= n) core.push(j); });
    if (core.length < 2) return 0;
    let i = 0;
    for (; i < m - 1; i++) {
      const has = core.filter((j) => rows[i][j] != null && String(rows[i][j]).trim() !== '');
      if (has.length * 2 > core.length) break;
      if (has.length * 2 === core.length && !(core.length === 2 && has[0] === core[0])) break;
      // (a row of numbers, most of them missing; but years over a row of names are a heading's upper storey)
      if (has.length && has.every((j) => typed(String(rows[i][j]).trim())) && !(allText(cellsOf(rows[i + 1])) && cellsOf(rows[i + 1]).filter((v) => v !== '').length > has.length && i + 2 < rows.length && cellsOf(rows[i + 2]).some(typed))) break;
    }
    if (!i || i >= m - 1) return 0;
    // (names that are given for a few of the columns only are no title)
    const small = rows.slice(0, i).every((r) => r.filter((v) => v != null && String(v).trim() !== '').length <= 2);
    return small || namesFirst(rows.slice(i, m)) ? i : 0;
  }

  /* The rows under the table: those after its last empty row, when each has
     one cell and that a text (Source: …). Without an empty row before it,
     such a row may be the table's own, the other cells of it missing; so
     may one that has the table's separators after an empty line that has
     none. cells(i): the cells of row i; n rows. The number of rows that are
     the table's. */
  function endOf(n, cells) {
    let end = n, wide = 0;
    for (let i = n - 1, k = 0; i > 1 && k < 60; i--, k++) {
      const c = cells(i), full = c.filter((v) => v !== '');
      if (!full.length) { if (wide && wide !== c.length) break; end = i; wide = 0; continue; }
      if (full.length > 1 || typed(full[0]) || (wide && wide !== c.length)) break;
      wide = c.length;
    }
    while (end > 1 && end < n && cells(end - 1).every((v) => v === '')) end--;
    return end;
  }

  /* ---- the names ----------------------------------------------------------------- */
  const evenly = (x) => { const d = x[1] - x[0]; return d !== 0 && x.every((v, i) => i === 0 || Math.abs(v - x[i - 1] - d) < 1e-9 * Math.abs(d)); };

  /* Whether the first row holds the names of the columns. Text over numbers
     or dates says it does, and so does a date over numbers (a column for
     each month); a date or a number that is not whole over more of its kind
     says it is a row like the others. Whole numbers alone are names when
     they are years, or evenly spaced (400, 410, 420), over numbers that are
     not. Where nothing tells, text is names. single: what a table of one
     row is. */
  function namesFirst(rows, { single = true } = {}) {
    if (!rows.length) return false;
    const first = cellsOf(rows[0]);
    if (!first.some((v) => v !== '')) return false;
    const kinds = first.map(kindOf);
    if (rows.length < 2) return single && !kinds.some(Boolean);
    const body = rows.slice(1, 1 + SAMPLE_ROWS);
    let names = 0, data = 0;
    const whole = [];
    first.forEach((v, j) => {
      if (v === '' || missing(v)) return;
      let n = 0;
      const t = { n: 0, d: 0, '': 0 };
      for (const r of body) { const s = String(r[j] == null ? '' : r[j]).trim(); if (s === '' || missing(s) || NO_VALUE.test(s)) continue; n++; t[kindOf(s)]++; }
      const over = n > 0 && t.n + t.d >= 0.9 * n;
      if (!kinds[j]) { if (over) names++; return; }
      if (/^\d+$/.test(v)) whole.push([Number(v), j]);
      else if (over) { if (kinds[j] === 'd' && t.n > t.d) names++; else data++; }
    });
    if (names && !data) return true;
    if (data && !names) return false;
    if (names && data) return names > data;
    if (!whole.length) return true;
    if (whole.length !== kinds.filter(Boolean).length) return false;
    const x = whole.map((p) => p[0]);
    const next = whole.map((p) => { const s = String(rows[1][p[1]] == null ? '' : rows[1][p[1]]).trim(); return number(s, 'comma') ?? number(s, 'point'); });
    const year = (v) => Number.isInteger(v) && v >= 1800 && v <= 2100;
    if (x.every(year) && !next.every(year)) return true;
    const known = next.filter((v) => v != null && !Number.isNaN(v));
    if (first[0] === '' && x.length >= 2 && x.every((v, i) => v === i)) return true;      // (an index without a name, and 0, 1, …: how pandas writes an array)
    return x.length >= 3 && evenly(x) && !(known.length === x.length && evenly(known));
  }

  /* Whether the row under the names holds units: short texts, each over a
     column that is all numbers, dates or times from there on, and under a name.
     Over a column of text there is nothing, a dash or something in
     brackets: another text there is a value, and the row a row of values
     with some of its numbers unknown. */
  const NOT_UNIT = /^(unknown|none|no|yes|ja|nej|true|false|x|error|failed|invalid|no data|not (measured|available|known)|saknas|okänd|okänt|ej (mätt|känt|känd)|ingen uppgift)$/i;
  function unitsUnder(rows) {
    if (rows.length < 3) return false;
    const u = cellsOf(rows[1]);
    const names = cellsOf(rows[0]);
    if (!u.some((v) => v !== '') || u.some((v, j) => typed(v) || v.length > 24 || NOT_UNIT.test(v) || (v !== '' && !names[j]))) return false;
    let over = 0;
    for (let j = 0; j < u.length; j++) {
      let n = 0, t = 0;
      for (let i = 2; i < rows.length && i < 2 + SAMPLE_ROWS; i++) {
        const s = String(rows[i][j] == null ? '' : rows[i][j]).trim();
        if (missing(s) || NO_VALUE.test(s)) continue;
        n++;
        if (typed(s)) t++;
      }
      const none = u[j] === '' || /^[-–—]$/.test(u[j]);
      if (!n || t < n) { if (!none && !/^[([{].*[)\]}]$/.test(u[j])) return false; continue; }
      if (none) continue;
      if (missing(u[j]) || NO_VALUE.test(u[j])) return false;     // (a value that is missing, in a row of values)
      over++;
    }
    return over > 0;
  }

  /* A heading of two storeys, as statistics are published: 2023 over Men,
     Women and 2024 over Men, Women. The upper one, whose cells stand over
     the first of the columns they are for, goes before the names when these
     are there more than once and are fewer times with it: 2023 Men. */
  function withGroups(names, group) {
    const twice = (list) => { const full = list.filter((v) => v !== ''); return full.length - new Set(full).size; };
    if (!group || !group.some((v) => v !== '') || !twice(names)) return names;
    let g = '';
    const both = names.map((v, j) => { if (group[j]) g = group[j]; return v && g ? `${g} ${v}` : v || g; });
    return twice(both) < twice(names) ? both : names;
  }

  // a name with its unit: time and (s), [s] or s are time (s)
  function withUnit(name, unit) {
    const u = unit.replace(/^[([{]\s*([^()[\]{}]*?)\s*[)\]}]$/, '$1').trim();
    if (!u || /^[-–—]$/.test(u)) return name;
    if (name.toLowerCase().endsWith(`(${u.toLowerCase()})`) || name.toLowerCase().endsWith(`[${u.toLowerCase()}]`)) return name;
    return name ? `${name} (${u})` : u;
  }

  /* ---- which delimiter ---------------------------------------------------------------- */
  const DELIMITERS = ['\t', ';', '|', ','];
  // one number on a line: 12; 1,5; 1 234,5 (digits in threes after a blank)
  const ONE_NUMBER = /^[-+−]?(\d{1,3}([^\S\t\r\n]\d{3})+|\d+)([.,]\d+)?(e[-+]?\d+)?$/i;

  /* How a delimiter divides a text's head: { d, w, start, rows, lines, share,
     typed }: the number of cells most rows have, two or more; the row the
     table starts on; the share of the rows from there that have as many;
     and the share of their cells, the first row's aside, that are numbers or
     dates. Null when it divides nothing. */
  function divide(text, d) {
    const head = headOf(text), at = [];
    const all = rowsBy(head, d, { lines: at, empties: true, part: head.length < text.length });
    const rows = [], lines = [], gaps = [];
    let gap = false;
    all.forEach((r, i) => {
      if (r.length === 1 && r[0].trim() === '') { gap = rows.length > 0; return; }
      rows.push(r); lines.push(at[i]); gaps.push(gap);
      gap = false;
    });
    const tally = new Map();
    for (const r of rows) if (r.length >= 2) tally.set(r.length, (tally.get(r.length) || 0) + 1);
    if (!tally.size) return null;
    let w = 0, most = 0;
    for (const [k, n] of tally) if (n > most || (n === most && k > w)) { w = k; most = n; }
    const start = startOf(rows, gaps, w);
    // (the lines under the table, one text each after an empty line, say nothing of its separator: see endOf)
    let to = rows.length;
    for (let i = rows.length - 1; i > start + 1; i--) { if (rows[i].length > 1 || typed(rows[i][0].trim())) break; if (gaps[i]) to = i; }
    const from = rows.slice(start, to);
    // (the names may be a cell short of the rows, or have a comment's mark before them: see startOf)
    const headed = from[0].length === w - 1 || (isComment(cellsOf(from[0])) && commentCells(cellsOf(from[0])).length === w);
    const share = from.filter((r, i) => r.length === w || (i === 0 && headed)).length / from.length;
    let cells = 0, kinds = 0;
    for (const r of from.slice(1, 60)) for (const v of r) { const s = v.trim(); if (s === '') continue; cells++; if (typed(s)) kinds++; }
    return { d, w, start, rows, lines, share, typed: cells ? kinds / cells : 0 };
  }

  /* The delimiter of a text, and where its table starts. copied: cells
     copied elsewhere, where a tab always stands between two cells, and
     blanks do when every row has as many. */
  function shapeOf(text, copied) {
    const head = headOf(text);
    const lines = head.split(/\r\n|\n|\r/).filter((l) => l.trim());
    if (!lines.length) return { d: '\t', start: 0 };
    if (copied && text.includes('\t')) return { d: '\t', start: 0 };
    // one number, one date or one time on each line is one column, whatever
    // stands in it; in a file, where the first line has no separator in it
    // either (1,2 over 3,4 are two columns there)
    const one = (l) => ONE_NUMBER.test(l.trim()) || dateParts(l.trim()) !== null || timeParts(l.trim()) !== null;
    if (copied ? lines.every(one) : lines.length > 1 && !/[;|,\t]/.test(lines[0]) && lines.slice(1).every(one)) return { d: '\t', start: 0 };
    let best = null, points = 0;
    for (const d of DELIMITERS) {
      const x = divide(text, d);
      if (!x || x.share < 0.6) continue;
      const p = x.share * (1 + x.typed);
      if (!best || p > points + 1e-9 || (Math.abs(p - points) <= 1e-9 && x.w > best.w)) { best = x; points = p; }
    }
    if (best) return best;
    // rows of many lengths, but the separator in each of them, and numbers or dates between
    for (const d of DELIMITERS) {
      const x = divide(text, d);
      if (x && x.typed >= 0.3 && x.rows.slice(x.start).every((r) => r.length >= 2) && (!best || x.typed > best.typed)) best = x;
    }
    if (best) return best;
    const x = divide(text, 'space');
    if (x) {
      if (copied) { const c = lines.slice(0, 20).map((l) => blankCells(l).length); if (c[0] > 1 && c.every((k) => k === c[0])) return x; }
      else if (x.share >= 0.9) {
        // (words with blanks between them are a text, not a table: some column
        // must be of numbers or dates, and none of one word all the way, as in
        // Site 1, Site 2, Site 3)
        const body = x.rows.slice(x.start + 1);
        const col = (j) => body.map((r) => String(r[j] == null ? '' : r[j]));
        const some = Array.from({ length: x.w }, (_, j) => col(j).filter(typed).length >= 0.8 * body.length).some(Boolean);
        const word = body.length > 1 && x.w === 2 && !typed(col(0)[0]) && col(0).every((v) => v === col(0)[0]);
        if (body.length && some && !word) return x;
      }
    }
    return { d: '\t', start: 0 };
  }

  /* ---- rows to columns --------------------------------------------------------------------- */
  const DATE_WORD = { dmy: 'day, month, year', mdy: 'month, day, year', ymd: 'year, month, day' };
  const TIME_WORD = { hm: 'hours and minutes', ms: 'minutes and seconds' };

  /* Rows of cells as columns. header, units, decimal and dates are 'auto'
     or the choice made (decimal also 'each': every column by its own cells,
     for a sheet, whose numbers are written with a point whatever its texts
     are). sheet: the rows are a whole sheet's, and those above its table
     (top of them, or 'auto' to find them) and those under it are left out. */
  function fromRows(all, { header = 'auto', units = 'auto', decimal = 'auto', dates = 'auto', delimiter = null, sheet = false, top = 'auto', single = true, group = null } = {}) {
    const remarks = [];
    let skipRows = 0, end = all.length;
    if (sheet) {
      const filled = (i) => cellsOf(all[i]).filter((v) => v !== '').length;
      let first = top === 'auto' ? 0 : Math.min(top, all.length);
      if (top === 'auto') while (first < all.length && !filled(first)) first++;
      // (a table of one column has no rows of one cell to tell by; and a sheet's rows are all as wide)
      let some = false;
      for (let i = first; i < all.length && i < first + HEAD_LINES && !some; i++) some = filled(i) > 1;
      if (some) end = endOf(all.length, (i) => { const c = cellsOf(all[i]).filter((v) => v !== ''); return c.length ? c : ['']; });
      skipRows = top === 'auto' ? first + topOf(all.slice(first, end)) : first;
    }
    const rows = skipRows || end < all.length ? all.slice(skipRows, end) : all;
    if (!rows.length) throw new Error('the file is empty');
    const named = header === 'auto' ? namesFirst(rows, { single }) : !!header;
    const measured = named && (units === 'auto' ? unitsUnder(rows) : !!units && rows.length > 1);
    let names = named ? cellsOf(rows[0]) : [];
    const body = rows.slice((named ? 1 : 0) + (measured ? 1 : 0));
    // names in a comment line (# time temp, as numpy writes them), over rows of numbers
    if (named && isComment(names) && body.length && body.slice(0, 50).every((r) => cellsOf(r).every((s) => s === '' || missing(s) || typed(s)))) {
      const c = commentCells(names);
      if (c.length === names.length || c.length === body[0].length) names = c;
    }
    // The widest row, counted: spread into Math.max, a table of some 125,000
    // rows or more ran past the stack.
    let ncol = names.length;
    for (const r of body) if (r.length > ncol) ncol = r.length;
    // (group: the row over the names, where a text's lines above the table were cut off already)
    if (named) names = withGroups(names, group || (skipRows ? cellsOf(all[skipRows - 1]) : null));
    // names over rows with one cell more: the first is the row's own name
    if (named && names.length >= 1 && body.length && names.length === ncol - 1 && names.length === rows[0].length && body.every((r) => r.length === ncol) && body.some((r) => String(r[ncol - 1]).trim() !== '')) names.unshift('');
    if (measured) { const u = cellsOf(rows[1]); names = Array.from({ length: Math.max(names.length, u.length) }, (_, j) => withUnit(names[j] || '', u[j] || '')); }
    const clean = SM.table ? SM.table.cleanName : (s) => String(s).trim();
    const mark = decimal === 'auto' ? decimalOf((function* () { for (const r of body.slice(0, SAMPLE_ROWS)) for (const v of r) if (v != null) yield String(v); }()), delimiter) : decimal === 'each' ? null : decimal;

    const cols = [], open = [];
    const orders = new Set();
    for (let j = 0; j < ncol; j++) {
      const texts = body.map((r) => (r[j] == null ? '' : String(r[j]).trim()));
      const name = clean(names[j] || '');
      // (an empty column without a name is what a separator at each line's end makes)
      if (name === '' && ncol > 1 && texts.every((s) => s === '') && (body.length || named)) continue;
      const got = texts.some((s) => !missing(s)) ? column(texts, { decimal: mark, dates }) : null;
      const c = { name: name || `Column ${j + 1}`, texts, got, place: j };
      cols.push(c);
      if (got && got.order) orders.add(got.order);
      if (got && got.either) open.push(c);
    }
    const order = orders.size === 1 ? [...orders][0] : null;
    // dates that can be read in two orders are read as the table's other dates are, when those tell
    const unread = [];
    for (const c of open) {
      const again = order && c.got.either.includes(order) ? column(c.texts, { decimal: mark, dates: order }) : null;
      if (again && again.values) c.got = again; else { c.open = c.got; c.got = null; unread.push(c); }
    }
    for (const of of ['dates', 'times', 'decimal']) {
      const list = unread.filter((c) => c.open.of === of);
      if (!list.length) continue;
      const { sample, either } = list[0].open;
      const ways = of === 'decimal' ? either.map((o) => String(number(sample, o))) : either.map((o) => (DATE_WORD[o] || TIME_WORD[o]));
      remarks.push(`${list.length === 1 ? 'column' : 'columns'} ${list.slice(0, 3).map((c) => c.name).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}: ${sample} can be read as ${ways.join(' or as ')}, so ${list.length === 1 ? 'it stays' : 'they stay'} text (Cols > Column Info makes ${of === 'decimal' ? 'numbers' : of} of ${list.length === 1 ? 'it' : 'them'})`);
    }
    const threes = cols.find((c) => c.got && c.got.threes);
    if (threes) remarks.push(`column ${threes.name}: ${threes.got.threes[0]} is read as ${threes.got.threes[1]}`);
    if (measured) remarks.push('the units of the second row are in the names');
    if (!named && header === 'auto' && rows.length > 1) remarks.push('the first row holds no names');

    const seen = new Set();
    const columns = cols.map((c) => {
      let name = c.name;
      while (seen.has(name)) name = `${name}_`;
      seen.add(name);
      if (!c.got) return { name, dataType: 'character', values: c.texts.map((s) => (missing(s) ? null : s)) };
      const out = { name, dataType: 'numeric', values: c.got.values };
      if (c.got.format) { out.format = c.got.format; out.modelingType = 'continuous'; }
      if (c.got.note) out.notes = c.got.note;
      return out;
    });
    return { columns, places: cols.map((c) => c.place), header: named, units: measured, decimal: mark || 'each', dates: order, remarks, skip: skipRows, above: all.slice(0, skipRows), below: all.slice(end) };
  }

  /* A text as a table. Besides fromRows' options: sep ('auto' or a
     delimiter; 'space' for blanks), skip ('auto', or the number of lines
     above the table) and copied (cells copied elsewhere: nothing is looked
     for above them, and one row is data). */
  function table(text, { sep = 'auto', skip = 'auto', copied = false, ...rest } = {}) {
    let clean = String(text == null ? '' : text).replace(/^\ufeff/, '');
    if (copied) clean = clean.replace(/\u0000/g, '');
    let d = sep, cut = 0;
    // Excel's own first line, sep=; (its delimiter), is no row of the table
    const own = /^"?sep=(.)"?[ \t]*(?:\r\n|\n|\r)/i.exec(clean);
    if (own && skip === 'auto') { cut = 1; if (sep === 'auto') d = own[1]; }
    let above = [], group = null;
    if (skip === 'auto' && !copied) {
      const t = cut ? afterLines(clean, cut) : clean;
      const x = d === 'auto' ? shapeOf(t, false) : divide(t, d);
      if (d === 'auto') d = x.d;
      if (x && x.start) cut += x.lines[x.start];
      if (x && x.rows && x.share >= 0.6) {
        // the same width all the way, as Excel writes a sheet: its title rows
        const more = topOf(x.rows.slice(x.start));
        if (more) cut += x.lines[x.start + more] - (x.start ? x.lines[x.start] : 0);
      }
    } else {
      if (skip !== 'auto') cut = Math.max(0, Math.round(Number(skip)) || 0);
      if (d === 'auto') d = shapeOf(cut ? afterLines(clean, cut) : clean, copied).d;
    }
    if (cut) {
      above = clean.slice(0, clean.length - afterLines(clean, cut).length).split(/\r\n|\n|\r/).map((l) => l.trimEnd()).filter((l) => l.trim() && !/^"?sep=.("|$)/i.test(l));
      clean = afterLines(clean, cut);
      if (above.length && d !== 'space') group = cellsOf(parseRows(above[above.length - 1], d)[0] || []);
    }
    let below = [];
    if (!copied) { const k = underAt(clean, d); if (k < clean.length) { below = clean.slice(k).split(/\r\n|\n|\r/).filter((l) => l.trim()); clean = clean.slice(0, k); } }
    const rows = rowsBy(clean, d, {});
    if (!rows.some((r) => r.some((v) => v.trim() !== ''))) throw new Error(copied ? 'there is nothing to make a table of' : 'the file is empty');
    const out = fromRows(rows, { ...rest, delimiter: d, single: !copied, group: group && group.length > 1 ? group : null });
    const a = noteOf(above, d), b = noteOf(below, d);
    out.remarks.unshift(...aroundRemark(a, b));
    return { ...out, delimiter: d, skip: cut, above: a, below: b };
  }

  // what the remarks say of the text around a table, by the notes made of it (no count of
  // lines: beside "Lines above the table", which counts the empty ones too, it looked wrong)
  function aroundRemark(above, below) {
    const where = [above && 'above', below && 'under'].filter(Boolean).join(' and ');
    return where ? [`the text ${where} the table is in its notes`] : [];
  }

  /* Where the lines under the table of a text start (see endOf), by its last
     lines; the text's length when there are none. */
  function underAt(text, d) {
    if (d === 'space') return text.length;
    const from = Math.max(0, text.length - 8000);
    const tail = text.slice(from);
    const starts = [], lines = [];
    let i = 0;
    while (i < tail.length) {
      let e = i;
      while (e < tail.length && tail.charCodeAt(e) !== LF && tail.charCodeAt(e) !== CR) e++;
      starts.push(from + i); lines.push(tail.slice(i, e));
      i = e + (tail.charCodeAt(e) === CR && tail.charCodeAt(e + 1) === LF ? 2 : 1);
    }
    const cells = (k) => cellsOf(parseRows(lines[k], d, { empties: true })[0] || ['']);
    const end = endOf(lines.length, cells);
    // (a table of one column has no rows of one cell to tell by)
    if (end >= lines.length || lines.slice(0, end).every((l, k) => cells(k).filter((v) => v !== '').length < 2)) return text.length;
    // an odd number of quotes before it: the empty line is in a cell in quotes
    let quotes = 0;
    for (let k = text.indexOf('"'); k >= 0 && k < starts[end]; k = text.indexOf('"', k + 1)) quotes++;
    return quotes % 2 ? text.length : starts[end];
  }

  // the lines around a table as its notes keep them: without the delimiters Excel fills them up with
  function noteOf(lines, d) {
    const trimmed = (l) => { let n = l.length; while (n && (l[n - 1] === d || /\s/.test(l[n - 1]))) n--; return l.slice(0, n); };
    let s = lines.map((l) => trimmed(l).replace(/^"([^"]*)"$/, '$1').replace(/^[#%]+\s*/, '')).filter(Boolean).join('\n');
    if (s.length > MAX_ABOVE) s = `${s.slice(0, MAX_ABOVE)} …`;
    return s;
  }

  // the rows around a sheet's table as its notes keep them
  const rowsNote = (rows) => noteOf(rows.map((r) => cellsOf(r).filter((v) => v !== '').join('; ')), ';');

  SM.readText = Object.freeze({
    decode, table, fromRows, column, date, time, number, namesFirst, unitsUnder, parseRows, blankRows, shapeOf, orderOf, dateParts, rowsNote, aroundRemark,
    ENCODINGS, DATE_WORD, TIME_WORD, HEAD_LINES,
  });
}(typeof self !== 'undefined' ? self : this));
