/* ==========================================================================
   SMUI.HTML: SPSS FILES (.sav, .zsav)

   SPSS's data file, read in the page itself (no Python is needed): its cells
   as they are, packed by the file's own codes, or packed once more (.zsav).
   What it holds, and what becomes of it here:

     variable names       the columns' names, the long ones where there are any
     variable labels      the columns' notes
     value labels         the property Value Labels
     measurement level    the modeling type: scale is continuous; where the
                          file does not say, a labelled variable is nominal
     user-missing values  the property Missing Value Codes: the cells keep
                          them and the analyses leave them out. Of a range,
                          the values in it that are in the data or labelled
     dates                dates (there seconds from 14 October 1582, here
                          milliseconds from 1970, UTC)
     times of day and     numbers of seconds, as they are stored; the
       durations          column's notes say so
     the weight variable  the property Preselect Role, Freq, and a line in
                          the table's notes
     the file's label     the table's notes
       and documents

   Not taken over: multiple response sets, roles and other attributes,
   variable sets, column widths and the decimals shown (a cell is shown with
   all it has).

   IBM does not publish the layout of these files. It is known from what
   others have found out and written down, the PSPP project most of all (its
   manual's System File Format); the code is this page's own.

     SM.spss.is(bytes)              whether they begin such a file
     SM.spss.read(bytes, name)      a promise of { table, remarks }
     SM.spss.parse(bytes)           a promise of what is in it: { label,
                                    documents, weight, encoding, nrows,
                                    short, variables: [{ name, label, width,
                                    format, measure, labels, missing,
                                    values }] }
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});

  const DAY0 = Date.UTC(1582, 9, 14);           // SPSS counts the seconds of a date from here
  const MOST_CODES = 200;                       // of a range of missing values, kept as codes one by one
  const MOST_BYTES = 1.5e9;                     // of a .zsav file unpacked
  const MOST_CELLS = 2e8;                       // that the page takes from a file
  const DAMAGED = 'the file is damaged, or not all of it is there';

  // the display formats that say what a number is
  const DATE = new Set([20, 23, 24, 28, 29, 30, 38, 39]), DATETIME = new Set([22, 41]), TIME = { 21: 'TIME', 25: 'DTIME', 40: 'MTIME' };
  const LEVEL = { 1: 'nominal', 2: 'ordinal', 3: 'continuous' };

  const startsWith = (u8, text, at = 0) => u8.length >= at + text.length && [...text].every((c, i) => u8[at + i] === c.charCodeAt(0));
  const is = (u8) => startsWith(u8, '$FL2') || startsWith(u8, '$FL3') || startsWith(u8, 'ENCRYPTEDSAV', 8);

  /* ---- the bytes, one thing after another ------------------------------------ */
  class Reader {
    constructor(u8) { this.u8 = u8; this.view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); this.at = 0; this.le = true; }
    room(n) { if (!(n >= 0) || this.at + n > this.u8.length) throw new Error(DAMAGED); }
    take(n) { this.room(n); this.at += n; return this.u8.subarray(this.at - n, this.at); }
    int() { this.room(4); this.at += 4; return this.view.getInt32(this.at - 4, this.le); }
    long() { this.room(8); this.at += 8; return Number(this.view.getBigInt64(this.at - 8, this.le)); }
    double() { this.room(8); this.at += 8; return this.view.getFloat64(this.at - 8, this.le); }
    // a text's bytes, and the blanks that fill it up to a multiple of n
    padded(size, n) { const b = this.take(size); this.take((n - size % n) % n); return b; }
  }

  // bytes without the blanks and zeros at the end
  function trimmed(b) { let n = b.length; while (n && (b[n - 1] === 32 || b[n - 1] === 0)) n--; return n === b.length ? b : b.subarray(0, n); }

  /* ---- the dictionary: all that stands before the cells ------------------------- */
  function dictionary(r) {
    const u8 = r.u8;
    if (startsWith(u8, 'ENCRYPTEDSAV', 8)) throw new Error('the file is locked with a password, and only SPSS opens it; save it there without one');
    if (!is(u8)) throw new Error('not an SPSS data file (.sav): it does not begin as one');
    r.take(64);
    // the layout's number, 2 or 3, tells which way round the file writes its numbers
    const layout = r.int();
    if (layout !== 2 && layout !== 3) { r.at = 64; r.le = false; const other = r.int(); if (other !== 2 && other !== 3) throw new Error(DAMAGED); }
    r.int();
    const d = { packed: r.int(), weightAt: r.int(), ncases: r.int(), bias: r.double(), parts: [], labels: [], documents: [], more: new Map(), elements: 0 };
    r.take(17);
    d.label = r.take(64);
    r.take(3);
    const at = new Map();                       // the variables by their place among the eight-byte elements of a case, from 1 on
    for (;;) {
      const what = r.int();
      if (what === 2) {
        const width = r.int(), labelled = r.int(), nmiss = r.int(), format = r.int();
        r.int();
        const v = { width, name: r.take(8), label: null, type: (format >> 16) & 255, wide: (format >> 8) & 255, decimals: format & 255, element: d.elements, miss: [] };
        if (labelled) v.label = r.padded(r.int(), 4);
        if (Math.abs(nmiss) > 3 || nmiss === -1 || width > 255 || width < -1) throw new Error(DAMAGED);
        for (let k = 0; k < Math.abs(nmiss); k++) v.miss.push(width > 0 ? r.take(8) : r.double());
        if (nmiss < 0) { v.range = v.miss.splice(0, 2); }
        // (width -1: eight more bytes of the text before it)
        if (width >= 0) { v.elements = Math.max(1, Math.ceil(width / 8)); d.parts.push(v); at.set(d.elements + 1, v); }
        d.elements++;
      } else if (what === 3) {
        const pairs = [];
        for (let k = r.int(); k > 0; k--) { const value = r.take(8), n = r.take(1)[0]; pairs.push([value, r.take(n)]); r.take((8 - (n + 1) % 8) % 8); }
        if (r.int() !== 4) throw new Error(DAMAGED);
        for (let k = r.int(); k > 0; k--) { const v = at.get(r.int()); if (v) d.labels.push([v, pairs]); }
      } else if (what === 6) {
        for (let k = r.int(); k > 0; k--) d.documents.push(r.take(80));
      } else if (what === 7) {
        const kind = r.int(), size = r.int(), n = r.int();
        d.more.set(kind, r.take(size * n));
      } else if (what === 999) { r.int(); break; } else throw new Error(DAMAGED);
    }
    if (!d.parts.length) throw new Error('it holds no variables');
    d.weightPart = at.get(d.weightAt) || null;
    return d;
  }

  /* ---- the encoding of its texts --------------------------------------------------
     The file names it, or gives the number of a code page. One that says
     neither, or a name nobody knows, is read as a text file is. */
  const PAGE = { 65001: 'utf-8', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 874: 'windows-874', 10000: 'macintosh', 20866: 'koi8-r', 20932: 'euc-jp', 51932: 'euc-jp', 54936: 'gb18030' };
  const pageName = (n) => PAGE[n] || (n >= 1250 && n <= 1258 ? `windows-${n}` : n > 28590 && n <= 28606 ? `iso-8859-${n - 28590}` : null);

  function decoderOf(d, le) {
    const named = d.more.get(20), info = d.more.get(3);
    const names = [];
    if (named) {
      const s = String.fromCharCode(...trimmed(named).subarray(0, 60)).trim();
      const page = /^(?:cp|windows|ibm|ms)?[-_ ]?(\d{3,5})$/i.exec(s);
      names.push(s, page && pageName(+page[1]));
    }
    if (info && info.length >= 32) names.push(pageName(new DataView(info.buffer, info.byteOffset, info.length).getInt32(28, le)));
    for (const n of names) {
      if (!n) continue;
      try { return new TextDecoder(n); } catch (e) { /* not one the browser knows */ }
    }
    const texts = [d.label, ...d.documents, ...d.parts.map((v) => v.label), ...d.labels.flatMap(([, p]) => p.map((x) => x[1]))].filter(Boolean);
    const all = new Uint8Array(texts.reduce((n, b) => n + b.length + 1, 0));
    let k = 0;
    for (const b of texts) { all.set(b, k); k += b.length; all[k++] = 10; }
    return new TextDecoder(SM.readText.decode(all).encoding === 'utf-8' && all.some((b) => b > 127) ? 'utf-8' : 'windows-1252');
  }

  /* ---- the variables, as SPSS shows them --------------------------------------------
     A text longer than 255 bytes is several variables in the file, each of
     255 bytes and the last of the rest; the names there are of eight
     letters, and the records of kind 13, 14, 21 and 22 give the long names,
     the long texts, and the labels and missing values of texts over eight
     bytes. */
  function variables(d, r, decode) {
    const text = (b) => (b ? decode(trimmed(b)) : '');
    /* SHORT=what it is, a tab between two of them. The short name is known by
       its bytes, one a letter: cut at eight, it can end in half a letter. */
    const bytes = (b) => { let s = ''; for (const x of trimmed(b)) s += String.fromCharCode(x); return s.trim().toUpperCase(); };
    const pairs = (kind) => {
      const out = new Map(), b = d.more.get(kind) || new Uint8Array(0);
      for (let from = 0, to; from < b.length; from = to + 1) {
        to = b.indexOf(9, from);
        if (to < 0) to = b.length;
        const part = b.subarray(from, to), i = part.indexOf(61);
        if (i > 0) out.set(bytes(part.subarray(0, i)), text(part.subarray(i + 1)));
      }
      return out;
    };
    const long = pairs(13), wide = pairs(14);
    const measures = d.more.get(11), out = [];
    // (three numbers for each, or two in old files: how it is measured comes first)
    const per = measures ? measures.length / 4 / d.parts.length : 0;
    const levels = per === 2 || per === 3 ? new DataView(measures.buffer, measures.byteOffset, measures.length) : null;
    for (let i = 0; i < d.parts.length; i++) {
      const p = d.parts[i], short = bytes(p.name);
      const v = { short: text(p.name), name: long.get(short) || text(p.name), label: text(p.label), width: p.width, format: { type: p.type, width: p.wide, decimals: p.decimals }, labels: [], missing: { codes: [], range: null }, values: [], parts: [p] };
      v.measure = levels ? LEVEL[levels.getInt32(4 * per * i, r.le)] || null : null;
      const all = p.width === 255 ? parseInt(wide.get(short), 10) : 0;
      if (all > 255) {
        v.width = all;
        const more = d.parts.slice(i + 1, i + Math.ceil(all / 252));
        if (more.length < Math.ceil(all / 252) - 1 || more.some((x) => !x.width)) throw new Error(DAMAGED);
        v.parts.push(...more);
        i += more.length;
      }
      v.missing.codes = p.miss.map((x) => (p.width ? text(x) : x)).filter((x) => (p.width ? x !== '' : Number.isFinite(x)));
      if (p.range && !p.width) v.missing.range = p.range.map((x) => (x < -1.79e308 ? -Infinity : x > 1.79e308 ? Infinity : x));
      out.push(v);
    }
    const of = new Map(out.map((v) => [v.parts[0], v]));
    for (const [p, list] of d.labels) {
      const v = of.get(p);
      if (v) for (const [value, label] of list) v.labels.push([p.width ? text(value) : new DataView(value.buffer, value.byteOffset, 8).getFloat64(0, r.le), text(label)]);
    }
    // texts over eight bytes: their labels, and their missing values
    const byName = new Map(out.flatMap((v) => [[v.short.toUpperCase(), v], [v.name.toUpperCase(), v]]));
    for (const kind of [21, 22]) {
      const b = d.more.get(kind);
      if (!b) continue;
      const q = new Reader(b);
      q.le = r.le;
      try {
        while (q.at + 4 < b.length) {
          const v = byName.get(text(q.take(q.int())).toUpperCase());
          if (kind === 21) {
            q.int();
            for (let k = q.int(); k > 0; k--) { const value = text(q.take(q.int())), label = text(q.take(q.int())); if (v) v.labels.push([value, label]); }
          } else {
            const n = q.take(1)[0], size = q.int();
            for (let k = 0; k < n; k++) { const value = text(q.take(size)); if (v && value) v.missing.codes.push(value); }
          }
        }
      } catch (e) { /* the rest of the record cannot be read: what came before stays */ }
    }
    return out;
  }

  /* ---- .zsav: the packed cells, packed once more in blocks ---------------------------- */
  async function unpacked(r) {
    if (typeof DecompressionStream === 'undefined') throw new Error('this browser cannot unpack .zsav files; save it as .sav in SPSS');
    r.long();
    const place = r.long(), size = r.long();
    if (place < r.at || size < 24) throw new Error(DAMAGED);
    r.at = place;
    r.long(); r.long(); r.int();
    const n = r.int(), blocks = [];
    r.room(24 * n);
    let all = 0;
    for (let k = 0; k < n; k++) { r.long(); const at = r.long(), big = r.int(), small = r.int(); blocks.push([at, small, big]); all += big; if (big < 0 || small < 0) throw new Error(DAMAGED); }
    // (what is packed this way is never more than some 1,032 times smaller)
    if (all > 1040 * r.u8.length) throw new Error(DAMAGED);
    if (all > MOST_BYTES) throw new Error('unpacked it is larger than this page reads');
    const out = new Uint8Array(all);
    let to = 0;
    for (const [at, small, big] of blocks) {
      r.at = at;
      const part = r.take(small), end = to + big;
      try {
        const reader = new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (to + value.length > end) throw new Error(DAMAGED);
          out.set(value, to);
          to += value.length;
        }
      } catch (e) { throw new Error(DAMAGED); }
      if (to !== end) throw new Error(DAMAGED);
    }
    return out;
  }

  /* ---- the cells ------------------------------------------------------------------------
     A case after the other, each of eight-byte elements: a number, or eight
     letters. Packed, eight codes stand before the elements they are for:
     0 none, 1 to 251 a small whole number (the code less the bias), 252 the
     end, 253 the element itself, further on, 254 eight blanks, 255 the
     missing value. Returns how many cases there were. */
  function cells(u8, start, d, le, vars, decode) {
    const E = d.elements, view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), end = u8.length;
    const num = new Float64Array(E), raw = new Uint8Array(8 * E), isText = new Uint8Array(E);
    for (const p of d.parts) if (p.width) isText.fill(1, p.element, p.element + p.elements);
    const whole = new Uint8Array(vars.reduce((n, v) => Math.max(n, v.width), 0));
    const NONE = -Number.MAX_VALUE;
    let taken = 0;
    const put = () => {
      if ((taken += vars.length) > MOST_CELLS) throw new Error(`it has more than ${MOST_CELLS / 1e6} million cells, more than this page takes`);
      for (const v of vars) {
        if (!v.width) { const x = num[v.parts[0].element]; v.values.push(x === NONE ? NaN : x); continue; }
        let b;
        if (v.parts.length === 1) { const at = 8 * v.parts[0].element; b = raw.subarray(at, at + v.width); } else {
          // (255 bytes of each part, one after the other; there can be a last part that none is left for)
          for (let k = 0; 255 * k < v.width; k++) { const at = 8 * v.parts[k].element; whole.set(raw.subarray(at, at + Math.min(255, v.width - 255 * k)), 255 * k); }
          b = whole.subarray(0, v.width);
        }
        b = trimmed(b);
        v.values.push(b.length ? decode(b) : null);
      }
    };
    const most = d.ncases >= 0 ? d.ncases : Infinity;
    let n = 0, at = start;
    if (!d.packed) {
      for (; n < most && at + 8 * E <= end; n++) {
        for (let j = 0; j < E; j++, at += 8) { if (isText[j]) raw.set(u8.subarray(at, at + 8), 8 * j); else num[j] = view.getFloat64(at, le); }
        put();
      }
      return n;
    }
    let codes = 0, k = 8;
    for (; n < most; n++) {
      for (let j = 0; j < E; j++) {
        let c;
        do {
          if (k === 8) { if (at + 8 > end) return n; codes = at; at += 8; k = 0; }
          c = u8[codes + k++];
        } while (c === 0);
        if (c === 252) return n;
        if (c === 253) {
          if (at + 8 > end) return n;
          if (isText[j]) raw.set(u8.subarray(at, at + 8), 8 * j); else num[j] = view.getFloat64(at, le);
          at += 8;
        } else if (isText[j]) raw.fill(32, 8 * j, 8 * j + 8);
        else num[j] = c >= 254 ? NONE : c - d.bias;
      }
      put();
    }
    return n;
  }

  async function parse(u8) {
    const r = new Reader(u8);
    const d = dictionary(r);
    const td = decoderOf(d, r.le);
    /* Letters of ASCII alone, as most are, go without the decoder, which is
       slow for one cell at a time. A text is cut at its width in bytes, which
       can be in the middle of a letter: half of one at the end is left out
       (stream: the decoder keeps it, and gives it up at the next call). */
    const decode = (b) => {
      if (b.length < 5000 && !b.some((x) => x > 127)) return String.fromCharCode.apply(null, b);
      const s = td.decode(b, { stream: true });
      td.decode();
      return s;
    };
    const vars = variables(d, r, decode);
    // the number of cases: twice in newer files, the second time with room for more
    const big = d.more.get(16);
    if (big && big.length >= 16) { const v = Number(new DataView(big.buffer, big.byteOffset, big.length).getBigInt64(8, r.le)); if (v >= 0) d.ncases = v; }
    const nrows = d.packed === 2 ? cells(await unpacked(r), 0, d, r.le, vars, decode) : cells(u8, r.at, d, r.le, vars, decode);
    return {
      label: decode(trimmed(d.label)).trim(), documents: d.documents.map((b) => decode(trimmed(b))), encoding: td.encoding, nrows,
      short: d.ncases > nrows ? d.ncases : 0,           // (how many rows it says it has, when fewer are there)
      weight: d.weightPart ? vars.find((v) => v.parts[0] === d.weightPart) || null : null,
      variables: vars,
    };
  }

  /* ---- a table of it ---------------------------------------------------------------------- */
  function columnOf(v, f, remarks) {
    const text = v.width > 0, type = v.format.type;
    const c = { name: v.name, dataType: text ? 'character' : 'numeric', notes: v.label, values: v.values };
    c.modelingType = text ? (v.measure === 'ordinal' ? 'ordinal' : 'nominal') : v.measure || (v.labels.length ? 'nominal' : 'continuous');
    if (v === f.weight) c.preselectRole = 'Freq';
    let codes = v.missing.codes;
    if (v.missing.range) {
      const [lo, hi] = v.missing.range, inside = (x) => x >= lo && x <= hi;
      const found = new Set([...v.labels.map(([x]) => x), ...v.values].filter(inside));
      if (found.size <= MOST_CODES) codes = [...new Set([...codes, ...[...found].sort((a, b) => a - b)])];
      else {
        c.values = v.values.map((x) => (inside(x) ? NaN : x));
        const from = lo === -Infinity ? `up to ${hi}` : hi === Infinity ? `from ${lo} up` : `from ${lo} to ${hi}`;
        remarks.push(`the values ${from} of ${v.name} are missing by the file's own rule, and left out`);
      }
    }
    let labels = v.labels;
    if (!text && (DATE.has(type) || DATETIME.has(type))) {
      const ms = (x) => DAY0 + Math.round(1000 * x);
      c.values = c.values.map(ms);
      codes = codes.map(ms);
      labels = labels.map(([x, s]) => [ms(x), s]);
      c.format = { kind: DATETIME.has(type) || c.values.some((x) => x % 864e5) ? 'datetime' : 'date' };
    } else if (!text && TIME[type]) c.notes = [v.label, `A time, in seconds (${TIME[type]} in SPSS)`].filter(Boolean).join('\n');
    if (codes.length) c.missingCodes = codes;
    if (labels.length) c.valueLabels = labels;
    return c;
  }

  async function read(u8, name = 'data.sav') {
    const f = await parse(u8);
    const remarks = [];
    if (f.short) remarks.push(`the file ends early: ${f.nrows.toLocaleString('en-US')} of its ${f.short.toLocaleString('en-US')} rows are there`);
    const columns = f.variables.map((v) => columnOf(v, f, remarks));
    const times = f.variables.filter((v) => !v.width && TIME[v.format.type]).map((v) => v.name);
    if (times.length) remarks.push(`times are in seconds: ${times.slice(0, 3).join(', ')}${times.length > 3 ? ` and ${times.length - 3} more` : ''}`);
    if (f.weight) remarks.push(`the file weights its rows by ${f.weight.name}, which goes into the Freq role of an analysis`);
    const notes = [f.label, ...f.documents, f.weight ? `SPSS weights the rows by ${f.weight.name}, which goes into the Freq role of an analysis here.` : ''];
    const table = new SM.Table({ name: name.replace(/\.[a-z][a-z0-9]{0,7}$/i, ''), source: `from ${name}`, notes: notes.join('\n').replace(/\n{3,}/g, '\n\n').trim(), columns });
    return { table, remarks };
  }

  SM.spss = Object.freeze({ is, read, parse });
}(typeof self !== 'undefined' ? self : this));
