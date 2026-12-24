/* ==========================================================================
   SKB QC SUMMARY: what a sheet is, and what is kept of its rows

   A sheet is one of two kinds, told apart by its header:

   - A QC sheet: a source workbook's sheet with an ID column and the three
     review columns, QC reviewer, QC comment and QC status (or the older QA
     headings). Every row with something in those four is a QC row, and the
     rest of the row comes along: its value, unit, time, distribution and
     reference under names of their own, any other column under its heading.
   - An export: what the calculation-case code writes for an input set (the
     parameter file <set>.h5) to be checked, one row per value, with the
     source of each value in the columns file, sheet and row: the workbook,
     sheet and row it was read from. Values read from raw data rather than a
     workbook name that raw file, or nothing.

   An export can be hundreds of thousands of rows, nearly all from raw data,
   so it is not kept row by row. Each source is counted, and for a source
   that is a workbook every value is kept with its sheet, row, ID, time, unit
   and distribution, which is what tracing it to its QC row, and comparing it
   with what stands there now, needs.

   Two readers use this: skb-qa-read.mjs, which streams .xlsx and .xlsm, in a
   worker or on the page, and the page's SheetJS reading of everything else.
   So it is a plain script that works as a module's import too, and gives
   QcSheet.
   ========================================================================== */
(function (root) {
  'use strict';

  /*
    Letters as one sign each. In a name, a Mac's programs write å as an a and a
    ring, where a keyboard and other systems write one letter: the same name to
    whoever reads it, and two to a comparison. So each name and text is given
    this one form where it comes in, from files, cells, TOML and snapshots.
  */
  const composed = (s) => (/[\u0300-\u036f]/.test(s) ? s.normalize('NFC') : s);
  const normalize = (v) => composed(String(v ?? '')).trim().toLowerCase().replace(/\s+/g, ' ');
  const REVIEW_PREFIXES = ['qc', 'qa'];
  const columnsFor = (prefix) => ['id', `${prefix} reviewer`, `${prefix} comment`, `${prefix} status`];
  const reviewPrefix = (header) => REVIEW_PREFIXES.find((p) => columnsFor(p).every((key) => header.includes(key)));
  const EXPORT_COLUMNS = ['id', 'file', 'sheet', 'row'];
  const isExport = (header) => EXPORT_COLUMNS.every((key) => header.includes(key));
  const WORKBOOK = /\.(xlsx|xlsm|xlsb|xls)$/i;

  /* A distribution's parameters, in the order they are kept in. */
  const DISTRIBUTION = ['mean', 'std', 'gm', 'gsd', 'min', 'max', 'pmin', 'pmax'];
  /* What else a row says of its value, and the headings it may stand under. */
  const FACTS = {
    value: ['value'], unit: ['unit', 'units'], time: ['time'], type: ['type'], group: ['group'],
    information: ['information', 'informaion', 'info'],
    reference: ['reference', 'references', 'ref'],
    note: ['comment', 'comments', 'kommentar', 'note', 'notes'],
  };

  /* A cell as the page shows it: text as stored, a number as JavaScript writes it. */
  const text = (v) => (v == null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : composed(String(v)));
  const kept = (v) => (typeof v === 'string' ? composed(v) : v);
  const filled = (v) => v != null && v !== '' && (typeof v !== 'string' || v.trim() !== '');

  /* ---- QC sheets ------------------------------------------------------------ */
  /*
    A QC sheet's columns, from its header (normalised, and as written): the four
    of the review, the known facts there are, the distribution's, and the rest.
  */
  function qcColumns(header, written = header) {
    const prefix = reviewPrefix(header);
    if (!prefix) return null;
    const review = columnsFor(prefix).map((key) => header.indexOf(key));
    const taken = new Set(review), facts = {}, rest = [];
    for (const [name, headings] of Object.entries(FACTS)) {
      const col = headings.map((h) => header.indexOf(h)).find((c) => c >= 0 && !taken.has(c));
      if (col !== undefined) { facts[name] = col; taken.add(col); }
    }
    const dist = DISTRIBUTION.map((key) => { const c = header.indexOf(key); if (c >= 0) taken.add(c); return c; });
    header.forEach((h, c) => { if (h && !taken.has(c)) rest.push(c); });
    return {
      review, facts, dist, rest,
      last: Math.max(...taken, ...rest),
      info: { prefix, has: [...Object.keys(facts), ...(dist.some((c) => c >= 0) ? ['distribution'] : [])], rest: rest.map((c) => text(written[c]).trim()) },
    };
  }

  /* A QC row, or null when its ID and review columns are all empty. */
  function qcRecord(book, sheet, number, cells, columns) {
    const [id, reviewer, comment, status] = columns.review.map((c) => text(cells[c]));
    if ([id, reviewer, comment, status].every((v) => v.trim() === '')) return null;
    const { facts, dist, rest } = columns;
    const raw = (name) => { const c = facts[name], v = c === undefined ? undefined : cells[c]; return filled(v) ? kept(v) : ''; };
    const word = (name) => text(raw(name)).trim();
    return {
      folder: book.folder, file: book.name, path: book.path, sheet, row: number, id, reviewer, comment, status,
      value: raw('value'), unit: word('unit'), time: raw('time'), type: word('type'), group: word('group'),
      information: word('information'), reference: word('reference'), note: word('note'),
      dist: dist.some((c) => c >= 0 && filled(cells[c])) ? dist.map((c) => (c >= 0 && filled(cells[c]) ? cells[c] : '')) : null,
      rest: rest.some((c) => filled(cells[c])) ? rest.map((c) => (filled(cells[c]) ? kept(cells[c]) : '')) : null,
    };
  }

  /* ---- Exports -------------------------------------------------------------- */
  class Grow {
    constructor(Kind = Int32Array) { this.a = new Kind(1024); this.n = 0; }
    push(v) {
      if (this.n === this.a.length) { const b = new this.a.constructor(this.a.length * 2); b.set(this.a); this.a = b; }
      this.a[this.n++] = v;
    }
    done() { return this.a.slice(0, this.n); }
  }
  /* What is kept of each value whose source is a workbook, an array each. */
  const ARRAYS = ['sheet', 'row', 'id', 'point', 'num', 'word', 'time', 'unit', 'dist'];

  /* An export's columns: those read of every row, and those read of a row whose source is a workbook. */
  function exportColumns(header) {
    const at = (key) => header.indexOf(key);
    const c = { id: at('id'), file: at('file'), linked: at('linked_file'), sheet: at('sheet'), row: at('row'), time: at('time'), value: at('value'), unit: at('unit'), type: at('type'), dist: DISTRIBUTION.map(at) };
    /* A normal or lognormal distribution's min and max are its truncation there. */
    c.instead = DISTRIBUTION.map((key) => at({ min: 'trmin', max: 'trmax' }[key]));
    c.first = new Set([c.id, c.file, c.linked].filter((x) => x >= 0));
    const second = new Set([c.sheet, c.row, c.time, c.value, c.unit, c.type, ...c.dist, ...c.instead].filter((x) => x >= 0));
    c.second = (col) => second.has(col);
    c.second.last = Math.max(...second);
    return c;
  }
  function newExport(sheet, columns) {
    return { sheet, values: 0, ids: new Set(), sources: new Map(), idIndex: new Map(), idTable: [], sheetIndex: new Map(), sheetTable: [], textIndex: new Map(), textTable: [], hasValue: columns.value >= 0, hasUnit: columns.unit >= 0 };
  }
  const entry = (index, table, v) => { let i = index.get(v); if (i === undefined) { i = table.length; table.push(v); index.set(v, i); } return i; };

  /*
    One value of an export: counted under its source, and kept when its source
    is a workbook. `more(wanted)` gives the other columns of the same row.
  */
  function addValue(out, cells, columns, more) {
    const id = text(cells[columns.id]).trim();
    if (!id) return;
    out.values++;
    out.ids.add(id.toLowerCase());
    const file = text(cells[columns.file]).trim().replace(/\\/g, '/');
    let src = out.sources.get(file);
    if (!src) {
      src = { file, values: 0, linked: new Map(), workbook: WORKBOOK.test(file) };
      for (const k of ARRAYS) src[k] = new Grow(k === 'num' || k === 'time' ? Float64Array : Int32Array);
      out.sources.set(file, src);
    }
    src.values++;
    if (columns.linked >= 0) {
      const linked = text(cells[columns.linked]).trim();
      if (linked && (src.linked.has(linked) || src.linked.size < 1000)) src.linked.set(linked, (src.linked.get(linked) || 0) + 1);
    }
    if (!src.workbook) return;
    const row = more(columns.second), of = (c) => (c >= 0 ? row[c] : undefined);
    const word = (v) => entry(out.textIndex, out.textTable, v);
    const number = Number.parseInt(text(of(columns.row)), 10);
    src.sheet.push(entry(out.sheetIndex, out.sheetTable, text(of(columns.sheet)).trim()));
    src.row.push(Number.isFinite(number) ? number : -1);
    src.id.push(entry(out.idIndex, out.idTable, id));
    /* A value with a time is a time point of a time series. */
    const time = of(columns.time), value = of(columns.value), unit = text(of(columns.unit)).trim();
    src.point.push(filled(time) ? 1 : 0);
    src.time.push(filled(time) ? Number(time) : NaN);
    /* A number is kept as one; anything else as text, with where it stands in the table. */
    src.num.push(typeof value === 'number' ? value : NaN);
    src.word.push(typeof value === 'number' ? -1 : filled(value) ? word(text(value)) : -2);
    src.unit.push(unit ? word(unit) : -1);
    /* The type and the parameters, as one text: many values share theirs. A constant has none. */
    const dist = columns.dist.map((c, k) => { const v = filled(of(c)) ? of(c) : of(columns.instead[k]); return filled(v) ? text(v) : ''; });
    const type = text(of(columns.type)).trim().toLowerCase();
    src.dist.push(dist.some(Boolean) || (type && type !== 'const') ? word([type, ...dist].join('|')) : -1);
  }
  function finishExport(out) {
    return {
      sheet: out.sheet,
      values: out.values,
      ids: out.ids.size,
      idTable: out.idTable,
      sheetTable: out.sheetTable,
      textTable: out.textTable,
      hasValue: out.hasValue,
      hasUnit: out.hasUnit,
      sources: [...out.sources.values()].map((s) => ({
        file: s.file, values: s.values, linked: [...s.linked.keys()], linkedValues: [...s.linked.values()], workbook: s.workbook,
        ...Object.fromEntries(ARRAYS.map((k) => [k, s[k].done()])),
      })),
    };
  }

  /*
    What a sheet's rows come to, told the header first: { info, wanted, row,
    done }. `wanted(col)` says which columns the rows are to be given with,
    `row(number, cells, more)` takes one, and is null for a sheet that is
    neither kind, whose rows need not be read. A sheet with an ID column but not
    the review's keeps its header, for the page to say what is missing.
  */
  function takeSheet(book, called, cells, records, exports) {
    const name = composed(called), header = Array.from(cells, (c) => normalize(text(c))), qc = qcColumns(header, cells);
    if (qc) {
      const wanted = () => true;
      wanted.last = qc.last;
      return { info: { name, kind: 'qc', ...qc.info }, wanted, row: (number, row) => { const r = qcRecord(book, name, number, row, qc); if (r) records.push(r); }, done() {} };
    }
    if (isExport(header)) {
      const columns = exportColumns(header), out = newExport(name, columns), wanted = (col) => columns.first.has(col);
      wanted.last = Math.max(...columns.first);
      return { info: { name, kind: 'export' }, wanted, row: (number, row, more) => addValue(out, row, columns, more), done: () => exports.push(finishExport(out)) };
    }
    const info = { name, kind: 'other' };
    if (header.includes('id')) info.header = Array.from(cells, (c) => text(c).trim()).slice(0, 80);
    return { info, wanted: null, row: null, done() {} };
  }
  const isHeader = (cells) => cells.some((c) => text(c).trim() !== '');

  root.QcSheet = Object.freeze({ ARRAYS, composed, text, normalize, reviewPrefix, isHeader, takeSheet });
}(globalThis));
