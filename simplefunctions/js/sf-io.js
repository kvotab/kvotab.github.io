/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: FILES IN AND OUT

   Tables: CSV, TSV or text (parted by commas, semicolons, tabs or blanks,
   with decimal commas or points, in UTF-8, UTF-16 or the older Windows
   letters), or an Excel workbook, a sheet at a time (openTables). What the
   columns of a groundwater table are is sf-table.js's to say.

   Reference solubilities to compare a run with: a table with one column per
   element (CSV or Excel), a MATLAB file (level 5, as SR-Site and the PSAR
   stored CSOL: a struct array with one field per element, or a struct of
   arrays, compressed or not), an HDF5 file with one dataset per element, or
   the results this page wrote. HDF5 needs h5wasm, fetched from the CDN the
   first time an .h5 file is opened.

   Everything is read in the browser; nothing is sent anywhere. rtm.html uses
   the readers of MATLAB files and references, and the CSOL writer, too.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SFIO = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ELEMENTS = ['Sr', 'Ra', 'Zr', 'Nb', 'Tc', 'Ni', 'Pd', 'Ag', 'Sn', 'Se', 'Th', 'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Sm', 'Ho', 'Pb'];

  /* ---------------------------------------------------------------------
     Delimited text
     --------------------------------------------------------------------- */
  /**
   * The text of a file's bytes: UTF-8, UTF-16 where it says so (Excel's
   * "Unicode text"), and otherwise the Windows letters that Excel writes a
   * CSV in, where Äspö and µg/L are not UTF-8.
   */
  function decodeText(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); }
  }

  /** The lines of a text cut into cells at `sep`: [{cells, line}]. A quoted cell may hold the mark, and new lines. */
  function cut(text, sep) {
    const out = [];
    if (sep === 'blanks' || sep === 'gaps') {
      text.split(/\r\n|\r|\n/).forEach((l, i) => { if (l.trim()) out.push({ cells: l.trim().split(sep === 'gaps' ? /\s{2,}|\t+/ : /\s+/), line: i + 1 }); });
      return out;
    }
    let cells = [], cur = '', quoted = false, begun = false, line = 1, from = 1;
    const endCell = () => { cells.push(begun ? cur : cur.trim()); cur = ''; begun = false; };
    const endRow = () => { endCell(); if (cells.some((c) => c !== '')) out.push({ cells, line: from }); cells = []; };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else { if (ch === '\n') line++; cur += ch; }
      } else if (ch === '"' && cur.trim() === '') { quoted = true; begun = true; cur = ''; }
      else if (ch === sep) endCell();
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        endRow();
        line++;
        from = line;
      } else if (!begun || ch.trim()) cur += ch;
    }
    endRow();
    return out;
  }

  const LOOKS_NUMBER = /^[<>≤≥~]?\s*[-+−]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:\s*e[-+−]?\d+)?$/i;

  /**
   * What parts the cells of a text: the mark that gives the most lines the
   * same number of cells and leaves numbers in them, so that a decimal comma
   * is not taken for one. 'gaps' is two blanks or more, for names of two words.
   */
  function detectSeparator(lines) {
    const sample = lines.slice(0, 40).join('\n');
    let best = 'blanks', most = 0;
    for (const sep of ['\t', ';', ',', 'gaps', 'blanks']) {
      const rows = cut(sample, sep).map((r) => r.cells);
      const count = {};
      for (const r of rows) count[r.length] = (count[r.length] || 0) + 1;
      const mode = Number(Object.keys(count).sort((x, y) => count[y] - count[x] || y - x)[0]);
      if (!(mode >= 2)) continue;
      const cells = rows.flat().filter((c) => /\d/.test(c));
      const numbers = cells.length ? cells.filter((c) => LOOKS_NUMBER.test(c)).length / cells.length : 1;
      const score = count[mode] / rows.length * (0.2 + numbers);
      if (score > most * 1.0001) { most = score; best = sep; }
    }
    return best;
  }

  /**
   * Text → rows of cells (strings). Numbers are read later, column by column.
   * Lines that begin with # are remarks, but for one that names the columns
   * of the numbers right under it. `numbers` on the result is the line of
   * the file each row stands on.
   */
  function parseDelimited(text) {
    const all = String(text).replace(/^\ufeff/, '');
    const lines = all.split(/\r\n|\r|\n/).filter((l) => l.trim() !== '' && !/^\s*#/.test(l));
    if (!lines.length) return [];
    const got = cut(all, detectSeparator(lines));
    const rows = [], numbers = [];
    let remark = null;
    for (const { cells, line } of got) {
      if (/^\s*#/.test(cells[0])) { remark = { cells: [cells[0].replace(/^\s*#+\s*/, ''), ...cells.slice(1)], line }; if (!remark.cells[0] && remark.cells.length > 1) remark.cells.shift(); continue; }
      if (!rows.length && remark && remark.cells.length === cells.length && cells.filter((c) => LOOKS_NUMBER.test(c)).length >= cells.length / 2) { rows.push(remark.cells); numbers.push(remark.line); }
      rows.push(cells);
      numbers.push(line);
    }
    Object.defineProperty(rows, 'numbers', { value: numbers, enumerable: false });
    return rows;
  }

  /* ---------------------------------------------------------------------
     Excel workbooks (needs JSZip)
     --------------------------------------------------------------------- */
  const XML_ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  function unxml(s) {
    // A character past Unicode's last is no character: the replacement one.
    return s.replace(/&(?:(lt|gt|amp|quot|apos)|#x([0-9a-f]+)|#(\d+));/gi, (m, name, hex, dec) => {
      if (name) return XML_ENTITIES[name.toLowerCase()];
      const code = hex ? parseInt(hex, 16) : Number(dec);
      return code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd';
    });
  }
  function attrs(tag) {
    const out = {};
    for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = m[2];
    return out;
  }
  // Excel's last column, XFD: a cell past it is no cell Excel can make, and
  // the row would be filled out to it -- ZZZZZZZZZ1 asked for 5.6 * 10^12.
  const MAX_COLUMNS = 16384;
  function colIndex(ref) {
    const m = /^([A-Z]+)/.exec(ref);
    if (!m) return 0;
    let c = 0;
    for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
    if (c > MAX_COLUMNS) throw new Error(`a cell, ${ref.slice(0, 20)}, lies past column XFD, the last Excel has`);
    return c - 1;
  }
  function sheetRows(xml, shared) {
    const rows = [], numbers = [];
    for (const rowM of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
      const cells = [];
      for (const cM of rowM[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const a = attrs(cM[1]);
        const inner = cM[2] || '';
        const ci = colIndex(a.r || '');
        let val = '';
        const vM = /<v>([\s\S]*?)<\/v>/.exec(inner);
        if (a.t === 's') val = shared[Number(vM ? vM[1] : -1)] ?? '';
        else if (a.t === 'inlineStr') val = unxml((inner.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join(''));
        else if (a.t === 'b') val = vM && vM[1] === '1' ? 'TRUE' : 'FALSE';
        else if (a.t === 'str' || a.t === 'e') val = vM ? unxml(vM[1]) : '';
        else val = vM ? Number(vM[1]) : '';
        while (cells.length < ci) cells.push('');
        cells[ci] = val;
      }
      if (cells.some((c) => c !== '')) { rows.push(cells); numbers.push(Number(attrs(rowM[1]).r) || rows.length); }
    }
    Object.defineProperty(rows, 'numbers', { value: numbers, enumerable: false });
    return rows;
  }

  function jszip() {
    if (typeof JSZip !== 'undefined') return JSZip;
    if (typeof require === 'function') { try { return require('jszip'); } catch (e) { /* not installed */ } }
    throw new Error('Reading an Excel file needs JSZip, which did not load. Save the sheet as CSV instead.');
  }

  // A part of a workbook unpacks to no more than this: a small workbook can
  // unpack to gigabytes, and a string past half a gigabyte is more than the
  // browser makes.
  const MAX_PART = 256 * 1024 * 1024;

  /** A part of the workbook as text, unpacked a piece at a time up to MAX_PART. */
  function partText(f) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      const s = f.internalStream('uint8array');
      s.on('data', (c) => {
        if (total < 0) return;
        total += c.length;
        if (total > MAX_PART) {
          total = -1;
          s.pause();
          reject(new Error(`${f.name} unpacks to more than the ${MAX_PART / 1048576} MB this page reads of a part of a workbook`));
          return;
        }
        chunks.push(c);
      }).on('error', reject).on('end', () => {
        if (total < 0) return;
        const out = new Uint8Array(total);
        let at = 0;
        for (const c of chunks) { out.set(c, at); at += c.length; }
        resolve(new TextDecoder('utf-8').decode(out));
      }).resume();
    });
  }

  /** A workbook opened: {names, rows(i)}, the rows of a sheet read when they are asked for. */
  async function openWorkbook(buf) {
    const zip = await jszip().loadAsync(buf);
    const wbFile = zip.file('xl/workbook.xml');
    if (!wbFile) throw new Error('not an Excel workbook (no xl/workbook.xml)');
    const wbXml = await partText(wbFile);
    const relFile = zip.file('xl/_rels/workbook.xml.rels');
    if (!relFile) throw new Error('not an Excel workbook (no xl/_rels/workbook.xml.rels, which says where its sheets are)');
    const relXml = await partText(relFile);
    const rels = {};
    for (const m of relXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) { const a = attrs(m[1]); rels[a.Id] = a.Target; }
    const sheets = [];
    for (const m of wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
      const a = attrs(m[1]);
      sheets.push({ name: unxml(a.name || ''), path: (rels[a['r:id']] || '').replace(/^\/?(xl\/)?/, 'xl/') });
    }
    let shared = [];
    const ssFile = zip.file('xl/sharedStrings.xml');
    if (ssFile) {
      const ss = await partText(ssFile);
      shared = Array.from(ss.matchAll(/<si>([\s\S]*?)<\/si>/g), (m) => unxml((m[1].match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('')));
    }
    return {
      names: sheets.map((s) => s.name),
      rows: async (i) => { const f = zip.file(sheets[i].path); return f ? sheetRows(await partText(f), shared) : []; },
    };
  }

  /**
   * The first sheet of a workbook for which `accept(rows)` returns something
   * truthy: {name, value, errors}, the sheets before it that could not be read.
   */
  async function findSheet(buf, accept) {
    const book = await openWorkbook(buf);
    const errors = [];
    for (let i = 0; i < book.names.length; i++) {
      // A sheet that cannot be read is said, and the next one tried.
      try {
        const rows = await book.rows(i);
        const value = rows.length ? accept(rows) : null;
        if (value) return { name: book.names[i], value, errors };
      } catch (e) {
        errors.push(`${book.names[i]}: ${e.message}`);
      }
    }
    return { name: '', value: null, errors };
  }

  /**
   * A file of tables, from a File or {name, text | buffer}: {name, sheets,
   * rows(i)}, the sheets' names, or none for a text, which has one table.
   */
  async function openTables(file) {
    const name = file.name || 'table';
    if (/\.xls$/i.test(name)) throw new Error('this is a workbook of the older kind, .xls; save it as .xlsx or CSV');
    if (typeof file.text === 'string') { const rows = parseDelimited(file.text); return { name, sheets: [], rows: async () => rows }; }
    const buf = file.buffer || await file.arrayBuffer();
    const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    if (/\.(xlsx|xlsm)$/i.test(name) || (head[0] === 0x50 && head[1] === 0x4b && head[2] === 3)) {
      const book = await openWorkbook(buf);
      return { name, sheets: book.names, rows: book.rows };
    }
    const rows = parseDelimited(decodeText(buf));
    return { name, sheets: [], rows: async () => rows };
  }

  /* ---------------------------------------------------------------------
     Inflate (zlib), for compressed MAT elements
     --------------------------------------------------------------------- */
  // What a file's variables may unpack to, all together: what the page
  // reads of a file. A few kilobytes can unpack to gigabytes.
  const MAX_UNPACKED = 1 << 30;

  /** Why a MAT file, or a variable of one, cannot be read, in the page's words. */
  function matDamaged(why) {
    return new Error(`MAT: ${why}`);
  }

  /**
   * zlib data unpacked, no more than `budget.left` bytes (taken from it):
   * damaged data is said to be, in the page's words, not the browser's.
   */
  async function inflate(bytes, budget = { left: MAX_UNPACKED, limit: MAX_UNPACKED }) {
    const tooMuch = () => matDamaged(`its variables unpack to more than the ${budget.limit >= 1 << 30 ? `${budget.limit / (1 << 30)} GB` : `${budget.limit / (1 << 20)} MB`} this page reads`);
    if (typeof DecompressionStream === 'function') {
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
      const chunks = [];
      let total = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > budget.left) throw tooMuch();
          chunks.push(value);
        }
      } catch (e) {
        reader.cancel().catch(() => {});
        if (e && /^MAT: /.test(e.message)) throw e;
        throw matDamaged('a compressed variable is damaged');
      }
      budget.left -= total;
      const out = new Uint8Array(total);
      let at = 0;
      for (const c of chunks) { out.set(c, at); at += c.byteLength; }
      return out;
    }
    if (typeof require === 'function') {
      const zlib = require('zlib');
      let out;
      try {
        out = zlib.inflateSync(Buffer.from(bytes), { maxOutputLength: Math.max(1, budget.left) });
      } catch (e) {
        throw e && e.code === 'ERR_BUFFER_TOO_LARGE' ? tooMuch() : matDamaged('a compressed variable is damaged');
      }
      budget.left -= out.length;
      return new Uint8Array(out);
    }
    throw new Error('this browser cannot decompress (no DecompressionStream); save the MAT file with -v6 or as CSV');
  }

  /* ---------------------------------------------------------------------
     MATLAB level 5 MAT files
     --------------------------------------------------------------------- */
  const MI = { INT8: 1, UINT8: 2, INT16: 3, UINT16: 4, INT32: 5, UINT32: 6, SINGLE: 7, DOUBLE: 9, INT64: 12, UINT64: 13, MATRIX: 14, COMPRESSED: 15, UTF8: 16, UTF16: 17, UTF32: 18 };
  const MX = { CELL: 1, STRUCT: 2, OBJECT: 3, CHAR: 4, SPARSE: 5, DOUBLE: 6, SINGLE: 7, INT8: 8, UINT8: 9, INT16: 10, UINT16: 11, INT32: 12, UINT32: 13, INT64: 14, UINT64: 15 };

  function readNumbers(dv, off, type, nbytes, le) {
    const sizes = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 7: 4, 9: 8, 12: 8, 13: 8 };
    const sz = sizes[type];
    if (!sz) throw new Error(`MAT: unsupported numeric type ${type}`);
    const n = Math.floor(nbytes / sz);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p = off + i * sz;
      switch (type) {
        case 1: out[i] = dv.getInt8(p); break;
        case 2: out[i] = dv.getUint8(p); break;
        case 3: out[i] = dv.getInt16(p, le); break;
        case 4: out[i] = dv.getUint16(p, le); break;
        case 5: out[i] = dv.getInt32(p, le); break;
        case 6: out[i] = dv.getUint32(p, le); break;
        case 7: out[i] = dv.getFloat32(p, le); break;
        case 9: out[i] = dv.getFloat64(p, le); break;
        case 12: out[i] = Number(dv.getBigInt64(p, le)); break;
        case 13: out[i] = Number(dv.getBigUint64(p, le)); break;
        default: break;
      }
    }
    return out;
  }

  /**
   * One data element at `off`, inside what ends at `end`: {type, nbytes,
   * dataOff, next}. Every size is a number from the file, checked against
   * what holds it before anything is read or made for it.
   */
  function tagAt(dv, off, le, end) {
    if (off + 8 > end) throw matDamaged('a variable is cut short');
    const w0 = dv.getUint32(off, le);
    if ((w0 >>> 16) !== 0) {
      // Small data element: two bytes size, two bytes type, four bytes of data.
      const type = w0 & 0xffff;
      const nbytes = w0 >>> 16;
      if (nbytes > 4) throw matDamaged('a value is longer than its tag allows');
      return { type, nbytes, dataOff: off + 4, next: off + 8 };
    }
    const nbytes = dv.getUint32(off + 4, le);
    if (nbytes > end - off - 8) throw matDamaged('a value runs past the variable that holds it');
    const pad = w0 === MI.COMPRESSED ? 0 : (8 - (nbytes % 8)) % 8;
    return { type: w0, nbytes, dataOff: off + 8, next: Math.min(end, off + 8 + nbytes + pad) };
  }

  /**
   * The text of a char array, in whichever of its forms MATLAB wrote it:
   * UTF-8 for ASCII text, UTF-16 or UTF-32 otherwise, or code units as
   * numbers. Made a piece at a time: spread at once, a long text ran past
   * the stack.
   */
  function textOf(dv, t, le) {
    if (t.type === MI.UTF8) return new TextDecoder('utf-8').decode(new Uint8Array(dv.buffer, dv.byteOffset + t.dataOff, t.nbytes));
    let s = '';
    if (t.type === MI.UTF32) {
      for (let i = 0; i + 4 <= t.nbytes; i += 4) {
        const cp = dv.getUint32(t.dataOff + i, le);
        s += cp <= 0x10ffff ? String.fromCodePoint(cp) : '�';
      }
      return s;
    }
    const codes = readNumbers(dv, t.dataOff, t.type === MI.UTF16 ? MI.UINT16 : t.type, t.nbytes, le);
    for (let i = 0; i < codes.length; i += 8192) {
      s += String.fromCharCode.apply(null, Array.from(codes.subarray(i, i + 8192), (c) => c & 0xffff));
    }
    return s;
  }

  const MAX_DEPTH = 64;

  function parseMatrix(dv, off, end, le, depth = 0) {
    if (off >= end) return { cls: 'empty' };
    if (depth > MAX_DEPTH) throw matDamaged(`its arrays are nested more than ${MAX_DEPTH} deep`);
    // Array flags
    let t = tagAt(dv, off, le, end);
    if (t.nbytes < 4) throw matDamaged('an array has no array flags');
    const flags = dv.getUint32(t.dataOff, le);
    const cls = flags & 0xff;
    const complex = !!(flags & 0x0800);
    off = t.next;
    // Dimensions
    t = tagAt(dv, off, le, end);
    const dims = Array.from(readNumbers(dv, t.dataOff, t.type, t.nbytes, le));
    if (dims.some((d) => !Number.isInteger(d) || d < 0)) throw matDamaged('an array has a size below zero');
    off = t.next;
    // Name
    t = tagAt(dv, off, le, end);
    let name = '';
    for (let i = 0; i < t.nbytes; i++) name += String.fromCharCode(dv.getUint8(t.dataOff + i));
    off = t.next;
    const numel = dims.reduce((a, b) => a * b, 1);
    // An element of a cell or struct is a value of its own, eight bytes at
    // the least: a count its bytes cannot hold is refused before it is
    // counted out.
    const fits = (count) => {
      if (count * 8 > end - off) throw matDamaged(`${name ? `the array ${name}` : 'an array'} says it holds more than its bytes can`);
    };
    if (cls >= MX.DOUBLE && cls <= MX.UINT64) {
      t = tagAt(dv, off, le, end);
      const re = readNumbers(dv, t.dataOff, t.type, t.nbytes, le);
      return { cls: 'numeric', name, dims, data: re, complex };
    }
    if (cls === MX.CHAR) {
      // An empty one may have no data at all.
      const text = off < end ? textOf(dv, tagAt(dv, off, le, end), le) : '';
      return { cls: 'char', name, dims, text };
    }
    if (cls === MX.STRUCT || cls === MX.OBJECT) {
      if (cls === MX.OBJECT) { t = tagAt(dv, off, le, end); off = t.next; }
      t = tagAt(dv, off, le, end);
      const flen = t.nbytes >= 4 ? dv.getInt32(t.dataOff, le) : 0;
      off = t.next;
      t = tagAt(dv, off, le, end);
      // The names, each `flen` bytes: a length of nothing or less went
      // round the same name for ever.
      if (t.nbytes && !(flen > 0)) throw matDamaged('a struct\'s field names do not fit their length');
      const fields = [];
      for (let k = 0; k * flen < t.nbytes; k++) {
        let s = '';
        for (let i = 0; i < flen && k * flen + i < t.nbytes; i++) {
          const c = dv.getUint8(t.dataOff + k * flen + i);
          if (!c) break;
          s += String.fromCharCode(c);
        }
        if (s) fields.push(s);
      }
      off = t.next;
      fits(numel * fields.length);
      // A struct of no fields holds nothing in its elements, however many
      // its size says: none is made.
      const elements = [];
      if (fields.length || numel === 1) {
        for (let e = 0; e < numel; e++) {
          const obj = {};
          for (const f of fields) {
            const mt = tagAt(dv, off, le, end);
            obj[f] = mt.type === MI.MATRIX && mt.nbytes ? parseMatrix(dv, mt.dataOff, mt.dataOff + mt.nbytes, le, depth + 1) : { cls: 'empty' };
            off = mt.next;
          }
          elements.push(obj);
        }
      }
      return { cls: 'struct', name, dims, fields, elements };
    }
    if (cls === MX.CELL) {
      fits(numel);
      const cells = [];
      for (let e = 0; e < numel; e++) {
        const mt = tagAt(dv, off, le, end);
        cells.push(mt.nbytes ? parseMatrix(dv, mt.dataOff, mt.dataOff + mt.nbytes, le, depth + 1) : { cls: 'empty' });
        off = mt.next;
      }
      return { cls: 'cell', name, dims, cells };
    }
    return { cls: 'unsupported', name, dims, mxClass: cls };
  }

  /**
   * Every top-level variable of a MAT file: {name: parsed matrix}. One that
   * cannot be read is left out, and the rest are read; why each was left
   * out is in the result's `unread` (not one of its keys). Its compressed
   * variables unpack to no more than `maxUnpacked` bytes in all.
   */
  async function readMat(buffer, { maxUnpacked = MAX_UNPACKED } = {}) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (bytes.length < 128) throw new Error('too short for a MAT file');
    const head = String.fromCharCode(...bytes.slice(0, 116));
    if (/^\x89HDF/.test(String.fromCharCode(...bytes.slice(512, 516))) || /MATLAB 7\.3/.test(head)) {
      throw new Error('this is a MATLAB v7.3 file (HDF5); open it as .h5 or save it with -v7');
    }
    if (!/^MATLAB 5\.0 MAT-file/.test(head)) throw new Error('not a MATLAB level 5 MAT file');
    const ei = String.fromCharCode(bytes[126], bytes[127]);
    const le = ei === 'IM';
    const vars = {};
    const unread = [];
    Object.defineProperty(vars, 'unread', { value: unread, enumerable: false });
    const budget = { left: maxUnpacked, limit: maxUnpacked };
    let off = 128;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    while (off + 8 <= bytes.length) {
      let t;
      try {
        t = tagAt(dv, off, le, bytes.length);
      } catch (e) {
        unread.push(e.message);
        break;
      }
      try {
        if (t.type === MI.COMPRESSED) {
          const inner = await inflate(bytes.subarray(t.dataOff, t.dataOff + t.nbytes), budget);
          const idv = new DataView(inner.buffer, inner.byteOffset, inner.byteLength);
          const it = tagAt(idv, 0, le, inner.length);
          if (it.type === MI.MATRIX) {
            const m = parseMatrix(idv, it.dataOff, it.dataOff + it.nbytes, le);
            vars[m.name || `var${Object.keys(vars).length + 1}`] = m;
          }
        } else if (t.type === MI.MATRIX) {
          const m = parseMatrix(dv, t.dataOff, t.dataOff + t.nbytes, le);
          vars[m.name || `var${Object.keys(vars).length + 1}`] = m;
        }
      } catch (e) {
        if (!/^MAT: /.test(e && e.message)) throw e;
        unread.push(e.message);
        if (/unpack to more than/.test(e.message)) break;
      }
      off = t.next;
    }
    return vars;
  }

  /**
   * Solubilities per element out of a parsed MAT file: a struct array with
   * scalar fields (SR-Site's CSOL(i).U), a scalar struct of vectors, or
   * top-level vectors named after the elements.
   */
  function solubilitiesFromMat(vars) {
    const found = {};
    const take = (el, arr) => { if (arr && arr.length && ELEMENTS.includes(el) && !found[el]) found[el] = arr; };
    for (const v of Object.values(vars)) {
      if (v.cls === 'struct') {
        const els = v.fields.filter((f) => ELEMENTS.includes(f));
        if (!els.length) continue;
        if (v.elements.length > 1) {
          for (const el of els) {
            const a = new Float64Array(v.elements.length);
            v.elements.forEach((o, i) => { const m = o[el]; a[i] = m && m.cls === 'numeric' && m.data.length ? m.data[0] : NaN; });
            take(el, a);
          }
        } else if (v.elements.length === 1) {
          for (const el of els) { const m = v.elements[0][el]; if (m && m.cls === 'numeric') take(el, m.data); }
        }
      } else if (v.cls === 'numeric' && ELEMENTS.includes(v.name)) {
        take(v.name, v.data);
      }
    }
    return found;
  }

  /* ---------------------------------------------------------------------
     HDF5, through h5wasm fetched on demand: the package's own
     dist/iife/h5wasm.js, not jsDelivr's h5wasm.min.js, which jsDelivr makes
     itself and may make again with a new hash (it did for 0.10.3)
     --------------------------------------------------------------------- */
  const H5WASM = {
    src: 'https://cdn.jsdelivr.net/npm/h5wasm@0.9.0/dist/iife/h5wasm.js',
    integrity: 'sha384-pTiZgfrOCeRj4lTl61HKQuZJ0qTHIugWcYm4k+1wStIg4BpGcvOnys7ONo7kd4kg',
  };
  let h5Loading = null;
  function loadH5wasm() {
    if (typeof window === 'undefined') throw new Error('HDF5 needs the browser');
    if (window.h5wasm) return Promise.resolve(window.h5wasm);
    if (!h5Loading) {
      h5Loading = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = H5WASM.src;
        s.integrity = H5WASM.integrity;
        s.crossOrigin = 'anonymous';
        s.onload = () => resolve(window.h5wasm);
        s.onerror = () => { h5Loading = null; reject(new Error('h5wasm (the HDF5 reader) could not be fetched')); };
        document.head.appendChild(s);
      });
    }
    return h5Loading;
  }

  async function solubilitiesFromH5(buffer) {
    const h5 = await loadH5wasm();
    if (h5.ready instanceof Promise) await h5.ready;
    const name = `/sf_${Date.now()}_${Math.random().toString(36).slice(2)}.h5`;
    h5.FS.writeFile(name, new Uint8Array(buffer));
    const f = new h5.File(name, 'r');
    const found = {};
    try {
      const walk = (g, depth) => {
        if (depth > 4) return;
        for (const k of g.keys()) {
          const o = g.get(k);
          if (!o) continue;
          if (o.type === 'Group') walk(o, depth + 1);
          else if (o.type === 'Dataset' && ELEMENTS.includes(k) && !found[k]) {
            const v = o.value;
            found[k] = Float64Array.from(v, Number);
          }
        }
      };
      walk(f, 0);
    } finally {
      try { f.close(); } catch (e) { /* ignore */ }
      try { h5.FS.unlink(name); } catch (e) { /* ignore */ }
    }
    return found;
  }

  /* ---------------------------------------------------------------------
     Reference solubilities, any of the formats
     --------------------------------------------------------------------- */
  /** The element a header names, with or without its unit: "U", "U (mol/kg)", "U [mol/m3]"; '' for any other. */
  function elementOf(header) {
    const m = /^([A-Z][a-z]?)(?:\s*[([]\s*(mol\/kg|mol\/m3|mol\/m³|m|mol\/l)\s*[)\]])?$/i.exec(String(header ?? '').trim());
    return m && ELEMENTS.includes(m[1]) ? { el: m[1], unit: m[2] ? (/m3|m³/i.test(m[2]) ? 'mol/m3' : 'mol/kg') : '' } : { el: '', unit: '' };
  }

  function solubilitiesFromRows(rows) {
    let h = -1;
    for (let r = 0; r < Math.min(rows.length, 30); r++) {
      if (rows[r].filter((c) => elementOf(c).el).length >= 2) { h = r; break; }
    }
    if (h < 0) return {};
    const found = {};
    let unit = '';
    rows[h].forEach((c, col) => {
      const { el, unit: u } = elementOf(c);
      if (!el || found[el]) return;
      const a = [];
      for (let r = h + 1; r < rows.length; r++) {
        const v = rows[r][col];
        const x = typeof v === 'number' ? v : String(v ?? '').trim() === '' ? NaN : Number(String(v).trim().replace(/^([-+]?\d+),(\d+)/, '$1.$2'));
        if (Number.isFinite(x)) a.push(x);
      }
      if (a.length) { found[el] = Float64Array.from(a); unit = unit || u; }
    });
    // The unit the headers give, beside the elements and not one of them.
    Object.defineProperty(found, 'unit', { value: unit, enumerable: false });
    return found;
  }

  async function readReference(file) {
    const name = file.name || 'reference';
    const buf = file.buffer || (typeof file.arrayBuffer === 'function' ? await file.arrayBuffer() : null);
    let found = {};
    let format = '';
    let unread = [];
    if (/\.mat$/i.test(name)) {
      const vars = await readMat(buf);
      found = solubilitiesFromMat(vars);
      unread = vars.unread || [];
      format = 'MATLAB MAT file';
    } else if (/\.(h5|hdf5|hdf)$/i.test(name)) {
      found = await solubilitiesFromH5(buf);
      format = 'HDF5';
    } else if (/\.json$/i.test(name)) {
      // A results file written by this page.
      const text = typeof file.text === 'function' ? await file.text() : new TextDecoder().decode(buf);
      const doc = JSON.parse(text);
      if (doc && doc.S && typeof doc.S === 'object') for (const el of ELEMENTS) if (Array.isArray(doc.S[el])) found[el] = Float64Array.from(doc.S[el], Number);
      Object.defineProperty(found, 'unit', { value: 'mol/kg', enumerable: false });
      format = 'results of this page';
    } else if (/\.(xlsx|xlsm)$/i.test(name)) {
      const got = await findSheet(buf, (rows) => { const f = solubilitiesFromRows(rows); return Object.keys(f).length ? f : null; });
      found = got.value || {};
      unread = got.errors;
      format = `Excel, sheet “${got.name}”`;
    } else {
      found = solubilitiesFromRows(parseDelimited(typeof file.text === 'string' ? file.text : decodeText(buf)));
      format = 'table';
    }
    const els = Object.keys(found);
    if (!els.length) {
      const what = format === 'MATLAB MAT file' ? ['a variable', 'variables'] : ['a sheet', 'sheets'];
      const why = unread.length ? `; ${unread.length === 1 ? what[0] : `${unread.length} ${what[1]}`} could not be read: ${unread.slice(0, 3).join('; ')}` : '';
      throw new Error(`${name}: no element columns or fields found (expected names such as Sr, Ra, U, Np)${why}`);
    }
    return { name, format, data: found, elements: ELEMENTS.filter((e) => els.includes(e)), unit: found.unit || '' };
  }

  /* ---------------------------------------------------------------------
     Writing
     --------------------------------------------------------------------- */
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    const s = String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function toCsv(rows) {
    return rows.map((r) => r.map(csvCell).join(',')).join('\n');
  }

  /**
   * A MATLAB level 5 file holding one struct array CSOL(1×n) with one scalar
   * double per element and realisation — the layout SR-Site and the PSAR
   * used, so the transport tools can read it unchanged. Uncompressed. `by`
   * names the page that wrote it in the file's header.
   */
  function writeMatStructArray(varName, fields, columns, n, by = 'SimpleFunctions.html') {
    const pad8 = (len) => (8 - (len % 8)) % 8;
    const elem = (type, bytes) => {
      const out = new Uint8Array(8 + bytes.length + pad8(bytes.length));
      const dv = new DataView(out.buffer);
      dv.setUint32(0, type, true);
      dv.setUint32(4, bytes.length, true);
      out.set(bytes, 8);
      return out;
    };
    const ints = (arr) => { const b = new Uint8Array(arr.length * 4); const dv = new DataView(b.buffer); arr.forEach((v, i) => dv.setInt32(i * 4, v, true)); return b; };
    const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
    const concat = (arrs) => { const len = arrs.reduce((a, b) => a + b.length, 0); const o = new Uint8Array(len); let p = 0; for (const a of arrs) { o.set(a, p); p += a.length; } return o; };
    const flen = Math.max(...fields.map((f) => f.length)) + 1;
    const names = new Uint8Array(flen * fields.length);
    fields.forEach((f, i) => names.set(ascii(f), i * flen));
    const head = concat([elem(MI.UINT32, ints([MX.STRUCT, 0])), elem(MI.INT32, ints([1, n])), elem(MI.INT8, ascii(varName)), elem(MI.INT32, ints([flen])), elem(MI.INT8, names)]);
    // Every scalar is the same 64 bytes but for its number, the last 8 of them.
    const scalar = elem(MI.MATRIX, concat([elem(MI.UINT32, ints([MX.DOUBLE, 0])), elem(MI.INT32, ints([1, 1])), elem(MI.INT8, new Uint8Array(0)), elem(MI.DOUBLE, new Uint8Array(8))]));
    const size = head.length + scalar.length * n * fields.length;
    if (size > 0xffffffff) throw new Error(`${(n * fields.length).toLocaleString('en')} numbers are more than a MATLAB level 5 file holds`);
    const out = new Uint8Array(128 + 8 + size);
    const dv = new DataView(out.buffer);
    out.set(ascii(`MATLAB 5.0 MAT-file, Platform: web, Created on: ${new Date().toUTCString()} by ${by}`.padEnd(116, ' ').slice(0, 116)), 0);
    dv.setUint16(124, 0x0100, true);
    out[126] = 'I'.charCodeAt(0);
    out[127] = 'M'.charCodeAt(0);
    dv.setUint32(128, MI.MATRIX, true);
    dv.setUint32(132, size, true);
    out.set(head, 136);
    let at = 136 + head.length;
    for (let i = 0; i < n; i++) {
      for (let f = 0; f < fields.length; f++) {
        out.set(scalar, at);
        at += scalar.length;
        dv.setFloat64(at - 8, columns[f][i], true);
      }
    }
    return out;
  }

  return {
    decodeText, parseDelimited, openTables,
    readReference, readMat, solubilitiesFromMat, solubilitiesFromRows,
    toCsv, csvCell, writeMatStructArray, inflate,
  };
}));
