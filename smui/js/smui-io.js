/* ==========================================================================
   SMUI.HTML: FILES IN AND OUT, AND THE EXAMPLE TABLES

   In:  CSV, TSV and other text, and text pasted from a spreadsheet: read by
        smui-readtext.js, which finds the encoding, the separator, where the
        table starts, its names and units, and how numbers and dates are
        written. Excel .xlsx (every sheet), whose cells go the same way. This
        page's own .smui.json (columns, types, row states). A file that is
        not text is refused rather than read as text. SPSS files are
        smui-spss.js's, HDF5 is smui-hdf5.js's. The Python engine reads
        Stata, SAS and JMP files, Parquet and Arrow, and the workbooks that
        are no .xlsx (.xls, .xlsb, .ods), whose sheets then go the same way
        as an .xlsx file's. The tables of a web page (.html) too: some
        programs write one and call it .xls.
   Out: CSV, Excel .xlsx and .smui.json.

   Every column's data type is read off its values: numeric when every
   non-missing value is a number, a date when every one is a date, a time
   when every one is a time of day, character otherwise. Numeric columns
   start continuous and character columns nominal, as in JMP; the Columns
   panel changes that.

   How a table was read, SM.io.origin(table) tells: the file it came from,
   the choices made for it and what was found. File > Open with Options… and
   Read the File Again… (smui-import.js) start from it.

   The example tables are simulated here, from a fixed seed: they are this
   page's own and the same in every browser.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { rng, isTime, timeText } = SM.util;
  const { isMissing } = SM.table;

  /* ---- text as a table -------------------------------------------------------
     options as SM.readText.table takes them: sep, skip, header, units,
     decimal and dates, each 'auto' (or left out) or the choice made. */
  const SEP_NAME = { '\t': 'tab', ',': 'comma', space: 'blank' };

  // the notes of a table: the lines that stood above it, and those under it
  const notesOf = (above, below) => [above, below].filter(Boolean).join('\n');

  function tableFromText(text, name, options = {}) {
    const r = SM.readText.table(text, options);
    const table = new SM.Table({ name, columns: r.columns, notes: notesOf(r.above, r.below), source: `${name} (${SEP_NAME[r.delimiter] || r.delimiter}-separated)` });
    return withOrigin(table, { options: { ...options }, found: foundIn(r) });
  }

  // what was found out about a text or a sheet, without its columns
  const foundIn = ({ header, units, decimal, dates, delimiter, skip, remarks }) => ({ header, units, decimal, dates, delimiter, skip, remarks });

  /* How a table was read, while it is open: { file, sheet, options, found }
     and, for the file read again (SM.Table's mergeOf), the notes it was
     given and as, what each column was read as, by its id. Nothing of it is
     saved with the table; Edit > Undo takes it back with the rest. */
  function withOrigin(table, from) {
    table.origin = {
      ...from, notes: table.notes,
      as: new Map(table.columns.map((c) => [c.id, { name: c.name, key: `${c.dataType} ${c.format ? c.format.kind : ''}`, look: c.format ? JSON.stringify(c.format) : '', notes: c.notes }])),
    };
    return table;
  }

  /* Cells copied elsewhere, a tab between two of them and a line a row, or
     rows of delimited text, as a table: { table, header, units, decimal,
     dates, delimiter, remarks }. */
  function tableFromCopied(text, { name = 'Pasted', ...options } = {}) {
    const r = SM.readText.table(text, { ...options, copied: true });
    return { table: new SM.Table({ name, columns: r.columns, source: 'pasted from the clipboard' }), ...foundIn(r) };
  }

  /* ---- Excel -----------------------------------------------------------------
     A workbook's sheets as rows of texts: { sheets: [{ name, rows, percent }],
     notRead }. A date cell comes as the date it shows (2025-12-31) and a time
     as the time (08:30; a length of time as 25:30:00), a number with a point,
     a formula as its last result, an error as #DIV/0!; percent holds the
     columns whose numbers are all shown as percentages. */
  async function workbook(buf, name = 'book') {
    const u8 = new Uint8Array(buf);
    if (startsWith(u8, OLE)) return engineBook(buf, name);
    if (!startsWith(u8, ZIP)) return { sheets: markupSheets(textOf(u8).text), notRead: [] };
    if (typeof JSZip === 'undefined') throw new Error('the Excel reader (JSZip) did not load; save the sheet as CSV instead');
    const zip = await JSZip.loadAsync(buf);
    if (!zip.file('xl/workbook.xml')) {
      if (zip.file('xl/workbook.bin') || zip.file('content.xml')) return engineBook(buf, name);
      throw new Error('not a workbook: there are no sheets in it');
    }
    const text = async (p) => { const f = zip.file(p); return f ? f.async('string') : null; };
    const parser = new DOMParser();
    const xml = (s) => parser.parseFromString(s, 'application/xml');
    const wb = xml(await text('xl/workbook.xml') || '');
    const rels = xml(await text('xl/_rels/workbook.xml.rels') || '');
    const relTarget = new Map(Array.from(rels.getElementsByTagName('Relationship')).map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
    const sheets = Array.from(wb.getElementsByTagName('sheet')).map((s) => ({
      name: s.getAttribute('name'),
      path: 'xl/' + String(relTarget.get(s.getAttribute('r:id')) || relTarget.get(s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')) || '').replace(/^\/?xl\//, ''),
    }));
    // The day serial numbers count from: 1899-12-30, or 1904-01-01 in a
    // workbook of the 1904 date system (Excel for the Mac's, long ago).
    const pr = wb.getElementsByTagName('workbookPr')[0];
    const day0 = pr && /^(1|true)$/i.test(pr.getAttribute('date1904') || '') ? 24107 : 25569;
    const shared = [];
    const ss = await text('xl/sharedStrings.xml');
    if (ss) for (const si of Array.from(xml(ss).getElementsByTagName('si'))) shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent).join(''));
    // Which cell styles are dates and times, and which percentages.
    const dateStyles = new Map(), percentStyles = new Set();         // (of a style of times: timeStyle; of dates: null)
    const st = await text('xl/styles.xml');
    if (st) {
      const sx = xml(st);
      const custom = new Map(Array.from(sx.getElementsByTagName('numFmt')).map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '']));
      const xfs = sx.getElementsByTagName('cellXfs')[0];
      if (xfs) Array.from(xfs.getElementsByTagName('xf')).forEach((xf, i) => {
        const id = +xf.getAttribute('numFmtId');
        const code = custom.get(String(id)) || '';
        if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /(^|[^\\"])[dmyhs]{1,4}/i.test(code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, ''))) dateStyles.set(i, timeStyle(code || TIME_IDS[id] || ''));
        else if (id === 9 || id === 10 || /%/.test(code.replace(/"[^"]*"/g, '').replace(/\\./g, ''))) percentStyles.add(i);
      });
    }
    const out = [];
    const notRead = [];
    for (const sh of sheets) {
      const s = await text(sh.path);
      if (!s) continue;
      const doc = xml(s);
      const grid = [];
      const dates = [], numbers = [], percents = [];      // by column: its date and time cells, [row, style], how many cells hold a number, how many of those a percentage
      // A row or cell may leave out where it is (its r), as the format
      // allows and some programs do: it is then the next one. A place past
      // Excel's own last row or column is no cell Excel makes, and a sheet
      // with one is not read; nor one whose values reach out over more than
      // XL_CELLS cells from A1. A cell with nothing in it, formatted or
      // written empty, stretches nothing.
      let problem = null;
      let nextRow = 0;
      let width = 0;
      rows: for (const row of Array.from(doc.getElementsByTagName('row'))) {
        const ra = row.getAttribute('r');
        const r = ra == null ? nextRow : +ra - 1;
        if (!(Number.isInteger(r) && r >= 0 && r < XL_ROWS)) {
          problem = `a row, ${String(ra).slice(0, 20)}, lies past row ${XL_ROWS.toLocaleString('en-US')}, the last Excel has`;
          break;
        }
        nextRow = r + 1;
        let nextCol = 0;
        for (const c of Array.from(row.getElementsByTagName('c'))) {
          const ref = c.getAttribute('r');
          const col = ref == null ? nextCol : colIndex(ref.replace(/\d+$/, ''));
          if (!(col >= 0 && col < XL_COLS)) {
            problem = col < 0 ? `a cell's place, ${String(ref).slice(0, 20)}, is none Excel writes`
              : `a cell, ${String(ref).slice(0, 20)}, lies past column XFD, the last Excel has`;
            break rows;
          }
          nextCol = col + 1;
          const t = c.getAttribute('t');
          const v = c.getElementsByTagName('v')[0];
          let val = '';
          if (t === 's') val = v ? shared[+v.textContent] : '';
          else if (t === 'inlineStr') val = Array.from(c.getElementsByTagName('t')).map((x) => x.textContent).join('');
          else if (t === 'b') val = v ? (v.textContent === '1' ? 'TRUE' : 'FALSE') : '';
          else if (v) {
            val = v.textContent;
            if (t !== 'str' && t !== 'e' && t !== 'd') {
              const style = +(c.getAttribute('s') || 0);
              numbers[col] = (numbers[col] || 0) + 1;
              if (dateStyles.has(style)) (dates[col] = dates[col] || []).push([r, dateStyles.get(style)]);
              else if (percentStyles.has(style)) percents[col] = (percents[col] || 0) + 1;
            }
          }
          if (val == null || val === '') continue;
          (grid[r] = grid[r] || [])[col] = val;
          if (col + 1 > width) width = col + 1;
        }
      }
      if (!problem && grid.length * width > XL_CELLS) {
        problem = `its values reach row ${grid.length.toLocaleString('en-US')} and column ${width.toLocaleString('en-US')}: `
          + `${(grid.length * width).toLocaleString('en-US')} cells from A1, more than the ${XL_CELLS.toLocaleString('en-US')} this reads. `
          + 'A value that far out is often a stray one: clear it in Excel and save the workbook again';
      }
      if (problem) { notRead.push(`sheet ${sh.name}: ${problem}`); continue; }
      // The dates of a column of dates, as they are shown; so are those that
      // stand over a column's numbers (a heading for each month). A date's
      // format on a number here and there among others changes nothing.
      dates.forEach((list, j) => {
        const others = numbers[j] - list.length;
        const at = new Set(list.map(([r]) => r));
        let first = Infinity;
        if (others >= list.length) for (let r = 0; r < grid.length; r++) if (grid[r] && grid[r][j] != null && !at.has(r) && /^[-+\d.]/.test(grid[r][j])) { first = r; break; }
        for (const [r, time] of list) if (others < list.length || r < first) grid[r][j] = serialText(grid[r][j], day0, time);
      });
      out.push({ name: sh.name, rows: Array.from({ length: grid.length }, (_, i) => Array.from(grid[i] || [], (v) => (v == null ? '' : v))), percent: new Set(percents.map((n, j) => (n && n === numbers[j] ? j : -1)).filter((j) => j >= 0)) });
    }
    if (!out.some((s) => s.rows.length) && notRead.length) throw new Error(`no sheet could be read: ${notRead.join('; ')}`);
    return { sheets: out, notRead };
  }

  /* The other kinds of workbook, told by how they begin and not by their
     name: the old .xls, .xlsb and .ods in the engine (files.py); Excel's XML
     of 2003, which other programs write too; and a web page, the sheets of
     which are its tables. */
  const ZIP = [0x50, 0x4b], OLE = [0xd0, 0xcf, 0x11, 0xe0];
  const startsWith = (u8, bytes) => bytes.every((b, i) => u8[i] === b);

  // a file's bytes through one of the engine's readers; an error is what it says, without Python's name for its kind
  async function engineRead(fn, name, buf) {
    try { return await SM.engine.callBytes(fn, { name }, buf); } catch (e) { throw new Error(String((e && e.message) || e).replace(/^[\w.]+(Error|Exception): /, '')); }
  }

  async function engineBook(buf, name) {
    const r = await engineRead('files.workbook', name, buf);
    return { sheets: r.sheets.map((s) => ({ ...s, percent: new Set() })), notRead: r.notRead };
  }

  const PAGE = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<(!doctype\s+html|html|head|meta|body|style|table|div)[\s>]/i;

  const XML_BOOK = /^\s*<\?xml[\s\S]{0,1000}<(\w+:)?Workbook\s[^>]*urn:schemas-microsoft-com:office:spreadsheet/;
  const TOO_FAR = 'its cells reach further than those of a sheet do';

  function markupSheets(text) {
    if (XML_BOOK.test(text)) return xmlSheets(text);
    if (!PAGE.test(text)) throw new Error('not a workbook, nor a web page with tables');
    const sheets = pageTables(text);
    if (!sheets.length) throw new Error('a web page with no table in it');
    return sheets;
  }

  // Excel's XML of 2003: rows and cells in their order, or at the place they give
  function xmlSheets(text) {
    const NS = 'urn:schemas-microsoft-com:office:spreadsheet';
    const all = (e, tag) => Array.from(e.getElementsByTagNameNS(NS, tag)), num = (e, what) => Number(e.getAttributeNS(NS, what)) || 0;
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('the workbook is damaged, or not all of it is there: its XML breaks off or is not well formed');
    return all(doc, 'Worksheet').map((sheet) => {
      const rows = [];
      let wide = 0;
      for (const r of all(sheet, 'Row')) {
        const i = (num(r, 'Index') || rows.length + 1) - 1, row = [];
        for (const c of all(r, 'Cell')) {
          const j = (num(c, 'Index') || row.length + 1) - 1, d = all(c, 'Data')[0], type = d ? d.getAttributeNS(NS, 'Type') : '', v = d ? d.textContent : '';
          if (i >= XL_ROWS || j >= XL_COLS) throw new Error(TOO_FAR);
          while (row.length < j) row.push('');
          row[j] = type === 'Boolean' ? (v === '1' ? 'TRUE' : 'FALSE') : type === 'DateTime' ? v.replace('T', ' ').replace(/( 00:00:00)?\.0+$/, '').replace(/^1899-12-3[01] (?=\d)/, '') : v;      // (a time of day has Excel's day none before it)
          for (let k = Math.min(num(c, 'MergeAcross'), XL_COLS); k > 0; k--) row.push('');
        }
        wide = Math.max(wide, row.length);
        if ((i + 1) * wide > XL_CELLS) throw new Error(TOO_FAR);
        while (rows.length < i) rows.push([]);
        rows[i] = row;
        for (let k = Math.min(num(r, 'Span'), XL_ROWS - i); k > 0; k--) rows.push([]);
      }
      return { name: sheet.getAttributeNS(NS, 'Name') || 'Sheet', rows, percent: new Set() };
    });
  }

  /* A web page's tables. A cell over several columns or rows is its text once,
     and empty beside and below; in the heading it stands over each of them,
     and a heading of several rows becomes one: Weight, Men and Weight, Women.
     The words are those a reader of the page sees: what is hidden is left out,
     and so is the mark of a note ([2]), which would make a text of a number;
     a line's end in a cell is a blank. A table that only holds others is none,
     nor is one that says it is there for the looks. */
  const UNSEEN = ['script', 'style', 'template', 'noscript', 'sup', '[hidden]', '[style*="display:none" i]', '[style*="display: none" i]'].map((x) => `table ${x}`).join(', ');
  function pageTables(text) {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    for (const e of doc.querySelectorAll(UNSEEN)) if (e.nodeName !== 'SUP' || /^\s*\[[^\]]{1,8}\]\s*$/.test(e.textContent)) e.remove();
    for (const e of doc.querySelectorAll('table br, table p, table div, table li')) { e.before(' '); e.after(' '); }
    const words = (e) => (e ? e.textContent.replace(/[\s\u00a0]+/g, ' ').trim() : '');
    const out = [];
    for (const table of doc.querySelectorAll('table')) {
      if (table.querySelector('table') || /^(presentation|none)$/.test(table.getAttribute('role') || '')) continue;
      const rows = [], under = [], above = [];         // by column: how many rows more the cell above reaches down, and its text
      let heads = 0, cells = 0;
      for (const tr of table.rows) {
        // (heading rows are the first ones: of the thead, or of th alone)
        const head = heads === rows.length && tr.cells.length > 0 && (tr.parentNode.nodeName === 'THEAD' || Array.from(tr.cells).every((c) => c.nodeName === 'TH'));
        const row = [];
        let j = 0;
        const down = () => { while (under[j] > 0) { under[j]--; row[j] = head ? above[j] : ''; j++; } };
        for (const c of tr.cells) {
          down();
          const wide = Math.min(c.colSpan || 1, 1000), tall = c.rowSpan || 1;
          for (let k = 0; k < wide; k++, j++) { row[j] = head || !k ? words(c) : ''; above[j] = row[j]; under[j] = tall - 1; }
        }
        down();
        if (head) heads++;
        cells += row.length;
        if (cells > XL_CELLS) throw new Error(TOO_FAR);
        rows.push(row);
      }
      if (heads > 1) {
        const top = rows.splice(0, heads), n = top.reduce((w, r) => Math.max(w, r.length), 0);
        rows.unshift(Array.from({ length: n }, (_, j) => top.map((r) => r[j] || '').filter((s, i, a) => s && a.indexOf(s) === i).join(', ')));
      }
      if (rows.length > 1 && rows.some((r) => r.length > 1)) out.push({ name: words(table.caption).slice(0, 60) || `Table ${out.length + 1}`, rows, percent: new Set() });
    }
    return out;
  }

  /* A cell style that shows a time and no day (h:mm, [h]:mm:ss, mm:ss.0), by
     its code: { sec }, whether it shows the seconds; null for another. */
  const TIME_IDS = { 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0' };
  function timeStyle(code) {
    const c = code.split(';')[0].replace(/"[^"]*"|\\./g, '').replace(/\[(?!(?:h+|m+|s+)\])[^\]]*\]/gi, '').replace(/AM\/PM|A\/P/gi, '');
    return /[hs]/i.test(c) && !/[yd]|mmm/i.test(c) ? { sec: /s/i.test(c) } : null;
  }

  /* Excel's serial number of a day and time as the date it is: 2025-12-31, or
     2025-12-31 08:30:00. In a cell that shows a time and no day it is a time,
     08:30, or a length of time, 25:30:00 (Excel shows 01:30 of it where the
     cell's format has no [h]); from a year on it is a day of the calendar
     whose cell shows only its time, and the day is not lost. */
  function serialText(v, day0, time = null) {
    const x = Number(v);
    if (!Number.isFinite(x)) return v;
    if (time && x < 366) {
      const s = Math.round(x * 86400000) / 1000, t = timeText(s);
      return !time.sec && s % 60 === 0 && s >= 0 && s <= 86400 ? t.slice(0, 5) : t;
    }
    const d = new Date(Math.round((x - day0) * 86400000));
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1000 || d.getUTCFullYear() > 9999) return v;
    const iso = d.toISOString();
    return Number.isInteger(x) ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${iso.slice(11, iso.endsWith('.000Z') ? 19 : 23)}`;
  }

  /* One sheet of workbook() as a table: options skip (rows above the table),
     header, units and dates, as for a text. */
  function tableFromSheet(sheet, { name = sheet.name, source = '', skip = 'auto', header = 'auto', units = 'auto', dates = 'auto' } = {}) {
    const { rowsNote, aroundRemark, fromRows } = SM.readText;
    const r = fromRows(sheet.rows, { sheet: true, top: skip, header, units, dates, decimal: 'each' });
    r.columns.forEach((c, k) => { if (c.dataType === 'numeric' && !c.format && sheet.percent.has(r.places[k])) c.format = { kind: 'percent' }; });
    const above = rowsNote(r.above), below = rowsNote(r.below);
    r.remarks.unshift(...aroundRemark(above, below));
    const table = new SM.Table({ name, columns: r.columns, source, notes: notesOf(above, below) });
    return withOrigin(table, { sheet: sheet.name, options: { skip, header, units, dates }, found: foundIn(r) });
  }

  const sheetOf = (name, sheet) => `${name}, ${/^html?$/.test(ending(name)) ? '' : 'sheet '}${sheet}`;

  // A workbook as tables: [{ sheet, table }], a table for each sheet with something in it.
  async function readXlsx(buf, name) {
    const { sheets, notRead } = await workbook(buf, name);
    const stem = name.replace(/\.[a-z0-9]{2,5}$/i, '');
    if (!sheets.some((s) => s.rows.length) && notRead.length) throw new Error(`no sheet could be read: ${notRead.join('; ')}`);
    return sheets.filter((s) => s.rows.length).map((s) => {
      const table = tableFromSheet(s, { name: `${stem}${sheets.length > 1 ? ` — ${s.name}` : ''}`, source: sheetOf(name, s.name) });
      if (notRead.length) table.origin.notes = table.notes = [`Not read: ${notRead.join('; ')}.`, table.notes].filter(Boolean).join('\n');
      return { sheet: s.name, table };
    });
  }

  /* Excel's own last row and column (XFD), and the cells a sheet may be read
     into, from A1 to its farthest value: as Kompartment's workbook reader
     takes them. */
  const XL_ROWS = 1048576;
  const XL_COLS = 16384;
  const XL_CELLS = 10000000;

  /* A column's letters as its number from 0; -1 for what no column is called
     (past XFD, which has three, any letters are past the last column). */
  function colIndex(letters) {
    if (!/^[A-Za-z]{1,3}$/.test(letters)) return /^[A-Za-z]+$/.test(letters) ? XL_COLS : -1;
    let n = 0;
    for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  /* ---- reading any supported file ------------------------------------------ */
  const TEXT_NAME = /\.(csv|tsv|txt|dat|tab)$/i;
  const BOOK_NAME = /\.(xlsx|xlsm|xlsb|xls|ods|html|htm)$/i;
  // the files the Python engine reads whole, each by the function that does (datasets.py, files.py)
  const ENGINE = {
    dta: 'datasets.read_file', sas7bdat: 'datasets.read_file', xpt: 'datasets.read_file', jmp: 'datasets.read_file',
    parquet: 'files.arrow', pq: 'files.arrow', feather: 'files.arrow', arrow: 'files.arrow',
  };
  const ending = (name) => (/\.([a-z0-9]+)$/i.exec(name || '') || ['', ''])[1].toLowerCase();
  // whether a file waits for the engine, by its name
  const byEngine = (name) => ending(name) in ENGINE || /^(xls|xlsb|ods)$/.test(ending(name));
  // whether it is read by its sheets: a text called .xls, as some programs write, is read as the text it is
  const bookish = (u8, name) => BOOK_NAME.test(name) && (ending(name) !== 'xls' || startsWith(u8, ZIP) || startsWith(u8, OLE) || [PAGE, XML_BOOK].some((x) => x.test(textOf(u8.subarray(0, 4096), 'auto', { part: true }).text)));
  const isBook = async (file) => BOOK_NAME.test(file.name || '') && bookish(new Uint8Array(await file.slice(0, 4096).arrayBuffer()), file.name);

  // The tables of a file, with the choices of options for a text (above; encoding too).
  async function readFile(file, options = {}) {
    const name = file.name || 'table', end = ending(name);
    if (end in ENGINE) return readByEngine(file, ENGINE[end]);
    const buf = await file.arrayBuffer(), u8 = new Uint8Array(buf);
    if (SM.spss && SM.spss.is(u8)) {
      const { table, remarks } = await SM.spss.read(u8, name);
      table.origin = { found: { remarks } };            // (what there is to say of it; no choices to read it another way)
      return [table];
    }
    if (/^z?sav$/.test(end)) throw new Error('not an SPSS data file: it does not begin as one');
    if (end === 'por') throw new Error('SPSS\'s portable files (.por) are not read; save it as .sav');
    if (bookish(u8, name)) {
      const sheets = await readXlsx(buf, name);
      if (!sheets.length) throw new Error('the workbook has no data');
      for (const s of sheets) s.table.origin.file = file;
      return sheets.map((s) => s.table);
    }
    if (end === 'json') return [SM.Table.fromJSON(JSON.parse(textOf(u8).text))];
    return [tableOfBytes(u8, file, options)];
  }

  async function readByEngine(file, fn) {
    const first = await engineRead(fn, file.name, await file.arrayBuffer());
    // (a SAS transport file may hold several data sets)
    return [first, ...(first.more || [])].map((r) => {
      // a JMP table's scripts come as their JSL text (the table checks them)
      const scripts = (r.scripts || []).map((x) => ({ name: x.name, kind: 'jsl', jsl: x.jsl }));
      return new SM.Table({ name: r.name, source: `from ${file.name}`, notes: r.note || '', scripts, columns: SM.table.fromEngine(r.columns) });
    });
  }

  // A text file's table, from its bytes.
  function tableOfBytes(u8, file, { encoding = 'auto', ...options } = {}) {
    const got = textOf(u8, encoding);
    const table = tableFromText(got.text, (file.name || 'table').replace(TEXT_NAME, '').replace(BOOK_NAME, ''), options);
    const from = table.origin;
    from.file = file;
    from.options.encoding = encoding;
    from.found.encoding = got.encoding;
    if (encoding === 'auto' && !/^utf/.test(got.encoding) && /[^\x00-\x7f]/.test(got.text)) from.found.remarks.push(`the text is read as ${SM.readText.ENCODINGS.find(([k]) => k === got.encoding)[1]}`);
    return table;
  }

  /* A file's text, { text, encoding } (SM.readText.decode). Binary data --
     NUL characters in text -- is refused: read as text it made a table of
     noise. part: the bytes are the beginning of a longer file. */
  function textOf(u8, encoding = 'auto', { part = false } = {}) {
    const got = SM.readText.decode(u8, encoding, { part });
    if (got.text.slice(0, 65536).includes('\u0000')) {
      throw new Error('not a text file, nor one of the formats this page reads (delimited text, Excel, SPSS, Stata, SAS, JMP, Parquet, HDF5 and this page\'s JSON)');
    }
    return got;
  }

  /* ---- File > Import Multiple Files: a row per file ------------------------
     The files' names (their paths inside a folder that was picked) and
     their text, for Text Analysis; with sizes and dates when asked. The
     encoding of each is found as an opened file's is. A file whose text has
     NUL characters is not text and is left out, and one larger than
     MAX_TEXT_FILE is cut there (the notes say which). */
  const MAX_TEXT_FILE = 8 * 1024 * 1024;
  const MAX_TEXT_TOTAL = 200 * 1024 * 1024;

  function globMatcher(pattern) {
    const parts = String(pattern || '').split(/[;,]/).map((p) => p.trim()).filter(Boolean);
    if (!parts.length || parts.includes('*') || parts.includes('*.*')) return () => true;
    const res = parts.map((p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i'));
    return (name) => res.some((re) => re.test(name));
  }

  async function filesTable(files, { name = 'Imported files', filter = '*', sizes = false, dates = false } = {}) {
    const match = globMatcher(filter);
    const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const pathOf = (f) => f.webkitRelativePath || f.name;
    const list = [...files].filter((f) => match(f.name)).sort((a, b) => coll.compare(pathOf(a), pathOf(b)));
    const skipped = [], cut = [];
    const names = [], paths = [], texts = [], size = [], date = [];
    let total = 0;
    for (const f of list) {
      if (total >= MAX_TEXT_TOTAL) { skipped.push(`${pathOf(f)} (past ${MAX_TEXT_TOTAL / 1048576} MB in all)`); continue; }
      const blob = f.size > MAX_TEXT_FILE ? f.slice(0, MAX_TEXT_FILE) : f;
      const { text } = SM.readText.decode(new Uint8Array(await blob.arrayBuffer()), 'auto', { part: f.size > MAX_TEXT_FILE });
      if (text.includes('\u0000')) { skipped.push(`${pathOf(f)} (not text)`); continue; }
      if (f.size > MAX_TEXT_FILE) cut.push(pathOf(f));
      total += text.length;
      names.push(f.name); paths.push(pathOf(f)); texts.push(text); size.push(f.size);
      date.push(Number.isFinite(f.lastModified) ? f.lastModified : NaN);
    }
    const anyFolder = paths.some((p, i) => p !== names[i]);
    const columns = [{ name: 'File Name', dataType: 'character', values: names }];
    if (anyFolder) columns.push({ name: 'Path', dataType: 'character', values: paths });
    columns.push({ name: 'Text', dataType: 'character', values: texts, notes: 'the text of each file, for Analyze > Text Analysis' });
    if (sizes) columns.push({ name: 'Size (bytes)', dataType: 'numeric', values: size });
    if (dates) columns.push({ name: 'Date Modified', dataType: 'numeric', format: { kind: 'datetime' }, values: date });
    const t = new SM.Table({ name, columns, source: `File > Import Multiple Files: ${names.length} file${names.length === 1 ? '' : 's'}` });
    const notes = [];
    if (skipped.length) notes.push(`Left out: ${skipped.slice(0, 20).join(', ')}${skipped.length > 20 ? ` and ${skipped.length - 20} more` : ''}.`);
    if (cut.length) notes.push(`Cut at ${MAX_TEXT_FILE / 1048576} MB: ${cut.join(', ')}.`);
    t.notes = notes.join(' ');
    return { table: t, skipped, cut, matched: list.length };
  }

  /* ---- writing -------------------------------------------------------------- */
  /* The files keep the stored values: a missing value code as the code
     (999, as JMP writes it; the reports' code turns it into a missing value
     after reading, SM.table.codedCode), a labelled value as the value. */
  function cellText(c, v) {
    if (isMissing(v)) return '';
    if (c.isNumeric && isTime(c.format)) return timeText(v);
    if (c.isNumeric && c.format && (c.format.kind === 'date' || c.format.kind === 'datetime') && !Number.isNaN(new Date(v).getTime())) {
      // (a time that the column's format leaves out is written too, as every digit of a number is)
      const ms = Math.trunc(((v % 1000) + 1000) % 1000);
      return `${formatDate(v, v % 86400000 ? 'datetime' : c.format.kind)}${ms ? `.${String(ms).padStart(3, '0')}` : ''}`;
    }
    return String(v);
  }

  const stored = (c, i) => (c.coded && c.coded[i] !== undefined ? c.coded[i] : c.values[i]);

  function toCsv(table, sep = ',') {
    const esc = (s) => (/[",\n\r;\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const lines = [table.columns.map((c) => esc(c.name)).join(sep)];
    for (let i = 0; i < table.nrows; i++) lines.push(table.columns.map((c) => esc(cellText(c, stored(c, i)))).join(sep));
    return lines.join('\r\n') + '\r\n';
  }

  function formatDate(ms, kind = 'date') {
    if (Number.isNaN(ms)) return '';
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    const day = `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    return kind === 'datetime' ? `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}` : day;
  }

  /* ---- the example tables, simulated here --------------------------------- */
  const EXAMPLES = {
    students: {
      label: 'Students (60 rows): age, sex, height, weight',
      about: 'Simulated: height grows with age and differs by sex; weight follows height. For Distribution, Bivariate Analysis and Fit Model.',
      make() {
        const r = rng('students');
        const n = 60, age = [], sex = [], height = [], weight = [], id = [];
        for (let i = 0; i < n; i++) {
          const a = r.int(12, 17), s = r.u() < 0.5 ? 'F' : 'M';
          const h = 118 + 2.6 * a + (s === 'M' ? -1 + 2.8 * (a - 12) : 0) + r.normal(0, 5.5);
          const w = -58 + 0.72 * h + (s === 'M' ? 2.5 : 0) + r.normal(0, 5);
          id.push(`S${String(i + 1).padStart(2, '0')}`); age.push(a); sex.push(s); height.push(+h.toFixed(1)); weight.push(+w.toFixed(1));
        }
        return new SM.Table({ name: 'Students', source: 'simulated', columns: [
          { name: 'id', dataType: 'character', values: id, role: 'label' },
          { name: 'age', dataType: 'numeric', modelingType: 'ordinal', values: age },
          { name: 'sex', dataType: 'character', values: sex },
          { name: 'height (cm)', dataType: 'numeric', values: height },
          { name: 'weight (kg)', dataType: 'numeric', values: weight },
        ] });
      },
    },
    plants: {
      label: 'Plant trial (72 rows): fertilizer × water, light, yield',
      about: 'Simulated two-factor experiment with a covariate and an interaction. For Oneway, Fit Model (least squares, profiler) and Tabulate.',
      make() {
        const r = rng('plants');
        const fert = ['A', 'B', 'C'], water = ['low', 'high'];
        const rows = { plot: [], fertilizer: [], water: [], light: [], yield: [] };
        let k = 0;
        for (const f of fert) for (const w of water) for (let rep = 0; rep < 12; rep++) {
          const light = +(r.normal(6, 1.5)).toFixed(2);
          const y = 20 + (f === 'B' ? 3 : f === 'C' ? 5.5 : 0) + (w === 'high' ? 4 : 0) + (f === 'C' && w === 'high' ? 2.5 : 0) + 1.2 * light + r.normal(0, 2.2);
          rows.plot.push(++k); rows.fertilizer.push(f); rows.water.push(w); rows.light.push(light); rows.yield.push(+y.toFixed(2));
        }
        return new SM.Table({ name: 'Plant trial', source: 'simulated', columns: [
          { name: 'plot', dataType: 'numeric', modelingType: 'nominal', values: rows.plot },
          { name: 'fertilizer', dataType: 'character', values: rows.fertilizer },
          { name: 'water', dataType: 'character', values: rows.water, valueOrder: ['low', 'high'], modelingType: 'ordinal' },
          { name: 'light (h)', dataType: 'numeric', values: rows.light },
          { name: 'yield (g)', dataType: 'numeric', values: rows.yield },
        ] });
      },
    },
    clinical: {
      label: 'Clinical study (200 rows): dose, age, response, survival',
      about: 'Simulated: a yes/no response that rises with dose, and a survival time with censoring that depends on treatment. For Logistic, Contingency, Survival and GLM.',
      make() {
        const r = rng('clinical');
        const n = 200, c = { patient: [], treatment: [], dose: [], age: [], sex: [], response: [], months: [], censored: [], events: [] };
        for (let i = 0; i < n; i++) {
          const trt = r.u() < 0.5 ? 'placebo' : 'drug';
          const dose = trt === 'placebo' ? 0 : r.pick([10, 20, 40, 80]);
          const age = Math.round(r.normal(58, 11));
          const sex = r.u() < 0.46 ? 'F' : 'M';
          const eta = -1.6 + 0.028 * dose + 0.02 * (age - 58);
          const resp = r.u() < 1 / (1 + Math.exp(-eta)) ? 'yes' : 'no';
          const rate = 0.045 * Math.exp((trt === 'drug' ? -0.55 : 0) + 0.025 * (age - 58));
          const t = -Math.log(1 - r.u()) / rate;
          const follow = 12 + 36 * r.u();
          const cens = t > follow;
          const lambda = Math.exp(0.4 + 0.012 * dose - 0.3 * (sex === 'F'));
          let k = 0, p = Math.exp(-lambda), s = p; const u = r.u(); while (u > s && k < 60) { k++; p *= lambda / k; s += p; }
          c.patient.push(`P${String(i + 1).padStart(3, '0')}`); c.treatment.push(trt); c.dose.push(dose); c.age.push(age); c.sex.push(sex);
          c.response.push(resp); c.months.push(+(Math.min(t, follow)).toFixed(1)); c.censored.push(cens ? 1 : 0); c.events.push(k);
        }
        return new SM.Table({ name: 'Clinical study', source: 'simulated', columns: [
          { name: 'patient', dataType: 'character', values: c.patient, role: 'label' },
          { name: 'treatment', dataType: 'character', values: c.treatment, valueOrder: ['placebo', 'drug'] },
          { name: 'dose (mg)', dataType: 'numeric', values: c.dose },
          { name: 'age', dataType: 'numeric', values: c.age },
          { name: 'sex', dataType: 'character', values: c.sex },
          { name: 'response', dataType: 'character', values: c.response, valueOrder: ['no', 'yes'] },
          { name: 'months', dataType: 'numeric', values: c.months },
          { name: 'censored', dataType: 'numeric', modelingType: 'nominal', values: c.censored },
          { name: 'adverse events', dataType: 'numeric', values: c.events },
        ] });
      },
    },
    sales: {
      label: 'Monthly sales (120 months): trend and season',
      about: 'Simulated monthly series with a trend, a yearly season and autocorrelated noise, and a promotion flag. For Time Series and forecasting.',
      make() {
        const r = rng('sales');
        const n = 120, month = [], sales = [], promo = [], temp = [];
        let e = 0;
        for (let i = 0; i < n; i++) {
          const t = Date.UTC(2016, i, 1);
          const season = 12 * Math.sin((2 * Math.PI * (i % 12)) / 12) + 5 * Math.cos((4 * Math.PI * (i % 12)) / 12);
          const p = r.u() < 0.15 ? 1 : 0;
          e = 0.6 * e + r.normal(0, 4);
          month.push(t); promo.push(p);
          temp.push(+(8 + 10 * Math.sin((2 * Math.PI * ((i % 12) - 3)) / 12) + r.normal(0, 1.5)).toFixed(1));
          sales.push(+(100 + 0.6 * i + season + 9 * p + e).toFixed(1));
        }
        return new SM.Table({ name: 'Monthly sales', source: 'simulated', columns: [
          { name: 'month', dataType: 'numeric', format: { kind: 'date' }, values: month },
          { name: 'sales', dataType: 'numeric', values: sales },
          { name: 'promotion', dataType: 'numeric', modelingType: 'nominal', values: promo },
          { name: 'temperature', dataType: 'numeric', values: temp },
        ] });
      },
    },
    process: {
      label: 'Process (25 subgroups × 5): a shift after subgroup 18',
      about: 'Simulated measurements from a process whose mean shifts late on, with specification limits 9.4 and 10.6. For Control Charts and Process Capability.',
      make() {
        const r = rng('process');
        const sub = [], x = [], op = [];
        for (let g = 1; g <= 25; g++) for (let k = 0; k < 5; k++) {
          sub.push(g); op.push(r.pick(['Ann', 'Bo', 'Cy']));
          x.push(+(10 + (g > 18 ? 0.25 : 0) + r.normal(0, 0.14)).toFixed(3));
        }
        return new SM.Table({ name: 'Process', source: 'simulated', columns: [
          { name: 'subgroup', dataType: 'numeric', modelingType: 'ordinal', values: sub },
          { name: 'operator', dataType: 'character', values: op },
          { name: 'diameter (mm)', dataType: 'numeric', values: x, specLimits: { lsl: 9.4, target: 10, usl: 10.6 } },
        ] });
      },
    },
  };

  /* A platform may bring an example table of its own, simulated like these
     (seeded; nothing that is not ours): { label, about, make() -> SM.Table }.
     It appears in File > Examples and on the Home tab. */
  function addExample(key, def) {
    if (!key || !def || typeof def.make !== 'function') throw new Error('an example needs a key and make()');
    EXAMPLES[key] = def;
  }

  function example(key) {
    const ex = EXAMPLES[key];
    if (!ex) throw new Error(`no example ${key}`);
    const t = ex.make();
    t.notes = ex.about;
    return t;
  }

  SM.io = Object.freeze({
    tableFromText, tableFromCopied, tableFromSheet, tableOfBytes, workbook, readXlsx, readFile, byEngine, isBook, sheetOf, BOOK_NAME, TEXT_NAME, textOf, toCsv, formatDate,
    // a date typed or read by itself: only one that can be read in one way; and a time of day
    parseDate: (s) => SM.readText.date(s),
    parseTime: (s) => SM.readText.time(s),
    // how a table was read: { file, sheet, options, found, notes, as }, or null for one that came another way
    origin: (table) => table.origin || null,
    cellText, stored, EXAMPLES, example, addExample, filesTable, globMatcher,
  });
}(typeof self !== 'undefined' ? self : this));
