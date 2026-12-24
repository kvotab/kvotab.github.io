/* An SPSS data file for the tests: its bytes, written after the description
   of the format in the PSPP project's manual (System File Format), and apart
   from the page's reader (smui/js/smui-spss.js). Runs in Node (test-spss.js)
   and in the page (test-ui-files.py).

     await savBytes({
       variables: [{ name, short, label, width (0 a number), format: [type, width, decimals],
                     measure (1 nominal, 2 ordinal, 3 scale), labels: [[value, label]],
                     missing: { codes: [], range: [lo, hi] }, values: [] }],
       packed    0 the cells as they are, 1 by the file's codes, 2 those deflated (.zsav)
       big       numbers with the highest byte first
       encode    a text's bytes (UTF-8 when left out); says: the encoding's name in the file (null: none), page: its code page
       label, documents: [], weight (a variable's name), ncases (what the file says, when not the truth), block (.zsav: bytes in a block)
     }) */
(function (root) {
  'use strict';

  async function deflated(u8) {
    const s = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }

  class Out {
    constructor(big) { this.parts = []; this.n = 0; this.le = !big; }
    raw(b) { const u8 = Uint8Array.from(b); this.parts.push(u8); this.n += u8.length; return this; }
    num(size, set) { const u8 = new Uint8Array(size); set(new DataView(u8.buffer)); return this.raw(u8); }
    int(x) { return this.num(4, (v) => v.setInt32(0, x, this.le)); }
    long(x) { return this.num(8, (v) => v.setBigInt64(0, BigInt(x), this.le)); }
    double(x) { return this.num(8, (v) => v.setFloat64(0, x, this.le)); }
    // bytes in a field of n, blanks after them
    field(b, n) { const u8 = new Uint8Array(n).fill(32); u8.set(b.subarray(0, n)); return this.raw(u8); }
    get bytes() { const u8 = new Uint8Array(this.n); let k = 0; for (const p of this.parts) { u8.set(p, k); k += p.length; } return u8; }
  }

  const NONE = -Number.MAX_VALUE;

  async function savBytes(f) {
    const encode = f.encode || ((s) => new TextEncoder().encode(s)), packed = f.packed || 0, o = new Out(f.big), nrows = Math.max(0, ...f.variables.map((v) => v.values.length));
    // a long text as the several variables it is written as
    const parts = [];
    f.variables.forEach((v, i) => {
      const width = v.width || 0, short = (v.short || v.name.toUpperCase()).slice(0, 8);
      const n = width > 255 ? Math.ceil(width / 252) : 1;
      for (let k = 0; k < n; k++) {
        const w = width <= 255 ? width : k < n - 1 ? 255 : width - 252 * (n - 1);
        parts.push({ v, k, width: w, first: !k, short: k ? `${short.slice(0, 5)}${k}`.slice(0, 8) : short, elements: Math.max(1, Math.ceil(w / 8)), i });
      }
    });
    let at = 1;
    for (const p of parts) { p.at = at; at += p.elements; }
    const firstOf = (v) => parts.find((p) => p.v === v && p.first);
    const weight = f.weight ? firstOf(f.variables.find((v) => v.name === f.weight)).at : 0;
    o.raw(encode(packed === 2 ? '$FL3' : '$FL2')).field(encode('@(#) SPSS DATA FILE, written by the tests of smui.html'), 60).int(2).int(at - 1).int(packed).int(weight).int(f.ncases === undefined ? nrows : f.ncases).double(100);
    o.field(encode('23 Dec 26'), 9).field(encode('12:00:00'), 8).field(encode(f.label || ''), 64).raw([0, 0, 0]);
    for (const p of parts) {
      const { v } = p, m = (p.first && v.missing) || {}, codes = m.codes || [], range = m.range, [type, w, d] = v.format || (p.width ? [1, p.width, 0] : [5, 8, 2]);
      const lab = p.first && v.label ? encode(v.label) : null, fmt = (type << 16) | (Math.min(w, 255) << 8) | d;
      const own = p.width <= 8 || !p.width;             // (a text over eight bytes has its missing values in record 22)
      o.int(2).int(p.width).int(lab ? 1 : 0).int(own ? (range ? -(2 + codes.length) : codes.length) : 0).int(fmt).int(fmt).field(v.shortBytes && p.first ? v.shortBytes : encode(p.short), 8);
      if (lab) o.int(lab.length).field(lab, Math.ceil(lab.length / 4) * 4);
      if (own) { for (const x of range || []) o.double(x); for (const x of codes) if (p.width) o.field(encode(x), 8); else o.double(x); }
      for (let k = 1; k < p.elements; k++) o.int(2).int(-1).int(0).int(0).int(fmt).int(fmt).field(new Uint8Array(0), 8);
    }
    // value labels, those of texts over eight bytes further on
    for (const v of f.variables) {
      if (!v.labels || v.width > 8) continue;
      o.int(3).int(v.labels.length);
      for (const [x, s] of v.labels) { const b = encode(s); if (v.width) o.field(encode(x), 8); else o.double(x); o.raw([b.length]).field(b, Math.ceil((b.length + 1) / 8) * 8 - 1); }
      o.int(4).int(1).int(firstOf(v).at);
    }
    if (f.documents && f.documents.length) { o.int(6).int(f.documents.length); for (const s of f.documents) o.field(encode(s), 80); }
    const more = (kind, size, u8) => { o.int(7).int(kind).int(size).int(u8.length / size).raw(u8); };
    const list = (...xs) => { const b = new Out(f.big); for (const x of xs) b.int(x); return b.bytes; };
    more(3, 4, list(25, 0, 0, -1, 1, 1, f.big ? 1 : 2, f.page || 65001));
    { const b = new Out(f.big); b.double(NONE).double(Number.MAX_VALUE).double(-1.7976931348623155e308); more(4, 8, b.bytes); }
    if (!f.noLevels) more(11, 4, list(...parts.flatMap((p) => [p.v.measure || 0, 8, 1])));
    const join = (items) => { const b = new Out(f.big); items.forEach((x, k) => { if (k) b.raw([9]); for (const y of x) b.raw(y); }); return b.bytes; };
    if (!f.noNames) more(13, 1, join(f.variables.map((v) => [(v.shortBytes || encode(firstOf(v).short)).subarray(0, 8), [61], encode(v.name)])));       // (eight bytes, not letters)
    const wide = f.variables.filter((v) => v.width > 255);
    if (wide.length) { const b = join(wide.map((v) => [encode(firstOf(v).short).subarray(0, 8), encode(`=${String(v.width).padStart(5, '0')}`), [0]])); more(14, 1, Uint8Array.from([...b, 9])); }
    { const b = new Out(f.big); b.long(1).long(nrows); if (f.ncases === undefined) more(16, 8, b.bytes); }
    const says = f.says === undefined ? 'UTF-8' : f.says;
    if (says) more(20, 1, encode(says));
    const long = (pick) => f.variables.filter((v) => v.width > 8 && pick(v) && pick(v).length);
    if (long((v) => v.labels).length) {
      const b = new Out(f.big);
      for (const v of long((x) => x.labels)) { const n = encode(v.name); b.int(n.length).raw(n).int(v.width).int(v.labels.length); for (const [x, s] of v.labels) for (const t of [x.padEnd(v.width), s]) { const u8 = encode(t); b.int(u8.length).raw(u8); } }
      more(21, 1, b.bytes);
    }
    if (long((v) => v.missing && v.missing.codes).length) {
      const b = new Out(f.big);
      for (const v of long((x) => x.missing && x.missing.codes)) { const n = encode(v.name); b.int(n.length).raw(n).raw([v.missing.codes.length]).int(8); for (const x of v.missing.codes) b.field(encode(x), 8); }
      more(22, 1, b.bytes);
    }
    o.int(999).int(0);

    // the cells: eight bytes after eight, or a code for each before those that need them
    const elements = [];
    for (let r = 0; r < nrows; r++) {
      const texts = new Map();
      for (const p of parts) {
        const x = p.v.values[r];
        if (!p.width) { const b = new Out(f.big); const y = x == null || Number.isNaN(x) ? NONE : x; elements.push([y, b.double(y).bytes]); continue; }
        if (p.first) { const b = new Uint8Array(p.v.width).fill(32); b.set(encode(x == null ? '' : x).subarray(0, p.v.width)); texts.set(p.v, b); }
        const b = new Uint8Array(8 * p.elements).fill(32);
        b.set(texts.get(p.v).subarray(255 * p.k, Math.min(p.v.width, 255 * p.k + Math.min(255, p.width > 8 || p.first ? 255 : p.width))).subarray(0, 8 * p.elements));
        for (let k = 0; k < p.elements; k++) elements.push([null, b.subarray(8 * k, 8 * k + 8)]);
      }
    }
    if (!packed) { for (const [, b] of elements) o.raw(b); return o.bytes; }
    const c = new Out(f.big);
    const code = ([x, b]) => (x === null ? (b.every((y) => y === 32) ? 254 : 253) : x === NONE ? 255 : Number.isInteger(x) && x >= -99 && x <= 151 && !Object.is(x, -0) ? x + 100 : 253);
    const all = [...elements.map((e) => [code(e), e[1]]), [252, null]];
    for (let k = 0; k < all.length; k += 8) {
      const eight = all.slice(k, k + 8);
      c.raw(Array.from({ length: 8 }, (_, j) => (eight[j] ? eight[j][0] : 0)));
      for (const [y, b] of eight) if (y === 253) c.raw(b);
    }
    if (packed === 1) return o.raw(c.bytes).bytes;
    const body = c.bytes, size = f.block || 0x3ff000, blocks = [], start = o.n;
    for (let k = 0; k < body.length; k += size) { const part = body.subarray(k, k + size); blocks.push([k, part.length, await deflated(part)]); }
    const packedSize = blocks.reduce((n, [, , b]) => n + b.length, 0);
    o.long(start).long(start + 24 + packedSize).long(24 + 24 * blocks.length);
    for (const [, , b] of blocks) o.raw(b);
    o.long(-100).long(0).int(size).int(blocks.length);
    let to = start + 24;
    for (const [k, n, b] of blocks) { o.long(start + k).long(to).int(n).int(b.length); to += b.length; }
    return o.bytes;
  }

  root.savBytes = savBytes;
  if (typeof module !== 'undefined') module.exports = savBytes;
}(typeof globalThis !== 'undefined' ? globalThis : this));
