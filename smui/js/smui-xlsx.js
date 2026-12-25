/* ==========================================================================
   SMUI.HTML: EXCEL WORKBOOKS (.xlsx)

   File > Export > Excel workbook writes a data table on a sheet, its names in
   the first row, which stays in view: numbers with all their digits and shown
   as the column shows them, dates and times as Excel's own, texts as the
   texts they are. Save > Save Report's Tables as Excel writes the open parts
   of a report on one sheet in their order: the headings, the tables and the
   notes, each number with all its digits and shown with those the report
   gives it.

     SM.xlsx.table(table)     { blob, cut }: cut is how many texts were longer
                              than a cell of Excel holds
     SM.xlsx.report(report)   a Blob

   A text that begins with "=" is a text in the workbook: as a formula Excel
   would work it out when the workbook is opened, and it may have come with
   somebody else's file.

   The site's writer (resources/js/xlsxwrite.js) makes the workbook: its looks,
   the widths of its columns, what stays in view. It keeps an object for each
   cell of a sheet, which for a table of some millions is more than a tab may
   have, so the rows are written here, as the XML they are, and put into the
   sheet as it is saved (withRows).

   tableBook and reportBook know nothing of the page: tests/test-xlsx.js runs
   them outside the browser.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});

  // what a sheet and a cell of Excel hold at most, and how many cells are written here
  const ROWS = 1048576, COLS = 16384, LONGEST = 32767, CELLS = 1e7;
  const count = (n) => n.toLocaleString('en-US');

  // Excel's days, counted from 1899-12-30, are right from March 1900: until then it has a leap day that never was.
  const DAY = 86400000, FIRST = Date.UTC(1900, 2, 1), LAST = Date.UTC(10000, 0, 1), DAY0 = 25569;

  // without what XML cannot hold (half a character becomes the sign for one as the rows are written)
  const clean = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');

  // A sheet's name: 31 characters, some of them not allowed, an apostrophe not at its ends, and one name kept for Excel's own use.
  function sheetName(name) {
    const s = clean(String(name || '')).replace(/[\\/?*[\]:\s]+/g, ' ').slice(0, 31).replace(/[\uD800-\uDBFF]$/, '').replace(/^['\s]+|['\s]+$/g, '');
    return s && !/^history$/i.test(s) ? s : 'Data';
  }

  /* ---- cells and rows -------------------------------------------------------------- */
  // a column's letters: A, B, … Z, AA
  function letters(j) {
    let s = '';
    for (let k = j + 1; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
    return s;
  }

  const escaped = (s) => (/[&<>]/.test(s) ? s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : s);

  // The cell at a place (B7): a number, a text, or a look (one of the writer's formats) with nothing in it.
  function cell(at, v, look) {
    const s = look ? ` s="${look.xfIndex}"` : '';
    if (typeof v === 'number') return `<c r="${at}"${s}><v>${v}</v></c>`;
    if (v) return `<c r="${at}"${s} t="inlineStr"><is><t${/^\s|\s$/.test(v) ? ' xml:space="preserve"' : ''}>${escaped(v)}</t></is></c>`;
    return s ? `<c r="${at}"${s}/>` : '';
  }

  // The book with these rows in its sheet: pieces of XML, texts or Blobs.
  function withRows(book, rows) {
    const zip = book.zip, make = zip.generateAsync.bind(zip), SHEET = 'xl/worksheets/sheet1.xml';
    zip.generateAsync = async (options) => {
      const xml = await zip.file(SHEET).async('string'), at = xml.indexOf('</sheetData>');
      zip.file(SHEET, new Blob([xml.slice(0, at), ...rows, xml.slice(at)]));
      return make(options);
    };
    return book;
  }

  const zeros = (d) => (d > 0 ? `0.${'0'.repeat(d)}` : '0');

  /* ---- a data table ------------------------------------------------------------ */
  // How a column's numbers are shown, as Excel writes it down; null: as they are.
  function codeOf(c, some) {
    const f = c.format;
    if (!c.isNumeric || !f) return null;
    if (f.kind === 'fixed') return zeros(f.digits == null ? 2 : f.digits);
    if (f.kind !== 'percent') return null;
    // as many decimals as the percentages have, four at most
    let d = 0;
    for (const v of some) { const s = Number.isFinite(v) ? String(+(100 * v).toPrecision(12)) : ''; d = Math.max(d, /e/.test(s) ? 4 : (s.split('.')[1] || '').length); }
    return `${zeros(Math.min(d, 4))}%`;
  }

  // A date as Excel's number of a day and how it is shown, { v, code }; null where Excel has no such day.
  function dateOf(ms, kind) {
    if (!(ms >= FIRST && ms < LAST)) return null;
    const time = ms % DAY !== 0 || kind === 'datetime';
    return { v: ms / DAY + DAY0, code: `yyyy-mm-dd${time ? ` hh:mm:ss${ms % 1000 ? '.000' : ''}` : ''}` };
  }

  /* A time as Excel's part of a day, shown as the column shows it; from 24
     hours on the hours in brackets, which else begin again at each midnight.
     null for one before midnight: Excel shows a row of # for it. */
  function timeOf(v, { short, digits }) {
    if (!(v >= 0 && v < 1e9)) return null;
    const d = Math.max(0, Math.min(3, digits || 0));
    return { v: v / 86400, code: `${v < 86400 ? 'hh' : '[hh]'}:mm${short ? '' : `:ss${d ? `.${'0'.repeat(d)}` : ''}`}` };
  }

  function tableBook(table, XlsxWriter) {
    const n = table.nrows, p = table.columns.length, instead = 'export it as CSV, or make a subset of it';
    if (n + 1 > ROWS) throw new Error(`An Excel sheet has room for ${count(ROWS - 1)} rows under the names, and this table has ${count(n)}: ${instead}`);
    if (p > COLS) throw new Error(`An Excel sheet has ${count(COLS)} columns, and this table has ${count(p)}: ${instead}`);
    if (n * p > CELLS) throw new Error(`This table has ${count(n * p)} cells, more than the ${count(CELLS)} that are written to a workbook: ${instead}`);
    const w = new XlsxWriter('table.xlsx'), sheet = sheetName(table.name);
    const { isMissing } = SM.table, { stored, cellText } = SM.io;
    let cut = 0;
    const text = (s) => {
      const t = clean(s);
      if (t.length <= LONGEST) return t;
      cut++;
      return t.slice(0, LONGEST);
    };
    const formats = new Map();
    const format = (code) => { if (!formats.has(code)) formats.set(code, w.addFormat({ num_format: code })); return formats.get(code); };
    const head = [w.addFormat({ bold: true }), w.addFormat({ bold: true, align: 'right' })];
    const step = Math.max(1, Math.floor(n / 500));      // (a column's width and its percentages' digits are told from some of its rows)
    const cols = table.columns.map((c, j) => {
      const some = [];
      for (let i = 0; i < n; i += step) { const v = stored(c, i); if (!isMissing(v)) some.push(v); }
      const code = codeOf(c, some), long = some.reduce((m, v) => Math.max(m, typeof v === 'number' && code ? 0 : cellText(c, v).length), 0);
      w.setColumn(j, j, Math.min(48, Math.max(8, c.name.length + 2, Math.min(long, c.isNumeric ? 19 : 48) + 2)), undefined, {}, sheet);
      const dated = c.isNumeric && c.format && /^date/.test(c.format.kind || ''), timed = c.isNumeric && SM.util.isTime(c.format);
      return { c, at: letters(j), look: code ? format(code) : null, own: dated ? (v) => dateOf(v, c.format.kind) : timed ? (v) => timeOf(v, c.format) : null };
    });
    w.freezePanes(sheet, 1);
    const value = (k, v, at) => {
      if (typeof v !== 'number') return cell(at, text(String(v)));
      const d = k.own ? k.own(v) : null;
      if (d) return cell(at, d.v, format(d.code));
      // (an infinite number, and a day or a time Excel has not, as the CSV has them)
      return k.own || !Number.isFinite(v) ? cell(at, cellText(k.c, v)) : cell(at, v, k.look);
    };
    const rows = [];
    let xml = `<row r="1">${cols.map((k) => cell(`${k.at}1`, text(k.c.name), head[k.c.isNumeric ? 1 : 0])).join('')}</row>`;
    for (let i = 0; i < n; i++) {
      let row = '';
      for (const k of cols) { const v = stored(k.c, i); if (!isMissing(v)) row += value(k, v, `${k.at}${i + 2}`); }
      if (row) xml += `<row r="${i + 2}">${row}</row>`;
      if (xml.length > 4e6) { rows.push(new Blob([xml])); xml = ''; }
    }
    rows.push(xml);
    return { book: withRows(w, rows), cut };
  }

  /* ---- a report ------------------------------------------------------------------ */
  /* A number as a report shows it, { v, code }: its digits and its sign of a
     percentage are how the cell is shown, and the cell holds all of the number,
     where it is known (value) and is the one shown. A time (08:30:15) and a date
     with its number are Excel's own. A length of time (12.5 days) is a text. A p-value the report has as <.0001 is shown as 3.2E-09, and
     the asterisk of a small one is left out (strong says it): a format with
     words of its own in it is a 0 in some programs. A text is null. */
  function numberOf(text, value = null) {
    let t = text.replace(/^−/, '-').replace(/e−/, 'e-');
    if (/\d\*$/.test(t)) t = t.slice(0, -1);
    if (t === '<.0001') return typeof value === 'number' && value < 1e-4 ? { v: value, code: '0.0E+00' } : null;
    const clock = /^(\d{2,}):(\d\d)(?::(\d\d(?:\.(\d{1,3}))?))?$/.exec(t);
    if (clock) {
      const digits = clock[4] ? clock[4].length : 0, about = clock[1] * 3600 + clock[2] * 60 + Number(clock[3] || 0);
      return typeof value === 'number' && Math.abs(value - about) <= (clock[3] ? 0.5 / 10 ** digits : 30) * (1 + 1e-6) ? timeOf(value, { short: !clock[3], digits }) : null;
    }
    const day = /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?)?$/.exec(t);
    if (day) {
      const [, y, mo, d, h, mi, s, ms] = day, about = Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0, ms ? Number(ms.padEnd(3, '0')) : 0);
      if (typeof value !== 'number' || !(value >= FIRST && value < LAST) || Math.abs(value - about) > (ms ? 1 : s ? 500 : h ? 30000 : DAY / 2)) return null;
      return { v: value / DAY + DAY0, code: `yyyy-mm-dd${h ? ` hh:mm${s ? `:ss${ms ? '.000' : ''}` : ''}` : ''}` };
    }
    const m = /^-?(?:0|[1-9]\d*)?(?:\.(\d+))?(?:(e[+-]?\d+)|(%))?$/.exec(t);
    if (!m || !/^-?\.?\d/.test(t)) return null;
    const d = m[1] ? m[1].length : 0, part = m[3] ? 100 : 1, shown = Number(m[3] ? `${t.slice(0, -1)}e-2` : t);
    const half = (0.5 * 10 ** ((m[2] ? Number(m[2].slice(1)) : 0) - d)) / part;
    const whole = typeof value === 'number' && Math.abs(value - shown) <= half * (1 + 1e-6);
    return { v: whole ? value : shown, code: `${zeros(d)}${m[2] ? 'E+00' : ''}${m[3] || ''}` };
  }

  /* parts: { kind: 'title'|'about'|'heading'|'note'|'warning'|'text', text,
     level } and { kind: 'table', caption, head, body, left }, the rows as
     SM.rtcopy.of has them. */
  function reportBook(parts, name, XlsxWriter) {
    const w = new XlsxWriter('report.xlsx'), sheet = sheetName(name);
    const GREY = '6B5D50', wide = [], grid = [];
    const looks = {
      title: { bold: true, font_size: 14 }, about: { font_color: GREY }, heading: { bold: true, font_size: 12 }, sub: { bold: true },
      caption: { bold: true, font_color: GREY }, note: { italic: true, font_color: GREY }, warning: { font_color: '9A4B00' }, text: null,
    };
    let r = 0, above = null;
    const look = (how) => (how && Object.keys(how).length ? w.addFormat(how) : null);
    const put = (i, j, v, how) => { (grid[i] = grid[i] || [])[j] = cell(`${letters(j)}${i + 1}`, typeof v === 'string' ? clean(v).slice(0, LONGEST) : v, look(how)); };
    const room = (j, text) => { wide[j] = Math.max(wide[j] || 0, text.length); };
    for (const part of parts) {
      // a row free above a heading and above a table, but not between a heading and what it is over; a note stands right under its table
      if (r && above !== 'heading' && (/heading|table/.test(part.kind) || above === 'about')) r++;
      above = part.kind;
      if (part.kind === 'heading') { put(r++, 0, part.text, part.level > 1 ? looks.sub : looks.heading); continue; }
      if (part.kind !== 'table') { put(r++, 0, part.text, looks[part.kind]); continue; }
      if (part.caption) put(r++, 0, part.caption, looks.caption);
      const { head, body, left } = part;
      head.forEach((row, i) => row.forEach((c, j) => {
        if (!c) return;
        const over = c.span > 1;
        const how = { bold: true, align: over ? 'center' : left[j] ? 'left' : 'right', ...(i === 0 ? { top: 1 } : {}), ...(i + c.down >= head.length ? { bottom: 1 } : {}) };
        for (let a = 0; a < c.down; a++) for (let b = 0; b < c.span; b++) put(r + i + a, j + b, a || b ? null : c.text, how);
        if (over || c.down > 1) w.mergeRange(r + i, j, r + i + c.down - 1, j + c.span - 1, undefined, null, sheet);
        if (!over) room(j, c.text);
      }));
      r += head.length;
      body.forEach((row, i) => row.forEach((c, j) => {
        if (!c) return;
        const how = { ...(i === body.length - 1 ? { bottom: 1 } : {}), ...(i === 0 && !head.length ? { top: 1 } : {}), ...(c.strong ? { bold: true, font_color: 'C8322B' } : {}) };
        const number = left[j] && typeof c.value !== 'number' ? null : numberOf(c.text, c.value);
        if (number) put(r + i, j, number.v, { ...how, num_format: number.code, ...(left[j] ? { align: 'left' } : {}) });
        else if (c.text === '' || c.text === '.') put(r + i, j, null, how);
        else put(r + i, j, c.text, left[j] ? how : { ...how, align: 'right' });
        room(j, c.text);
      }));
      r += body.length;
    }
    wide.forEach((n, j) => w.setColumn(j, j, Math.min(j ? 28 : 44, Math.max(9, n + 2)), undefined, {}, sheet));
    w.showGridlines(sheet, false);
    return withRows(w, [Array.from(grid, (row, i) => (row ? `<row r="${i + 1}">${row.join('')}</row>` : '')).join('')]);
  }

  /* ---- for the page ---------------------------------------------------------------- */
  function writer() {
    if (typeof XlsxWriter === 'undefined') throw new Error('the Excel writer did not load: check the network');
    return XlsxWriter;
  }
  // (a zip, as it comes: with this type it opens in Excel)
  const blobOf = async (book) => new Blob([await book.save()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

  async function table(t) {
    const { book, cut } = tableBook(t, writer());
    return { blob: await blobOf(book), cut };
  }

  async function report(rep) {
    const W = writer(), parts = [{ kind: 'title', text: rep.title }, { kind: 'about', text: SM.docx.about(rep) }];
    for (const p of SM.docx.parts(rep)) {
      if (p.kind === 'table') parts.push({ kind: 'table', caption: p.el.caption ? p.el.caption.textContent.trim() : '', ...SM.rtcopy.of(p.el) });
      // (the outermost box is often called what the report is)
      else if (/^(heading|note|warning|text)$/.test(p.kind) && !(parts.length === 2 && p.text === rep.title)) parts.push(p);
    }
    if (!parts.some((p) => p.kind === 'table')) throw new Error('This report has no table that is open');
    return blobOf(reportBook(parts, rep.title, W));
  }

  SM.xlsx = Object.freeze({ table, report, tableBook, reportBook, numberOf, sheetName });
}(typeof self !== 'undefined' ? self : this));
