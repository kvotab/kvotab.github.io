/* ==========================================================================
   NUMPY FILES (.npy, .npz)

   What numpy.save and numpy.savez write, each here in memory as an HDF5 file:

       an array            a dataset of its shape, in its own type of number
       complex numbers     a dataset of (real, imag) pairs, as of a MAT-file
       dates and times     numbers, with the unit that says from when
       an array of records a dataset for each field, its values over them all
       an .npz             a dataset for each array in it, by its name

   Python objects in an array are pickled, and only Python can read them: it
   is said where they are.

   The format: https://numpy.org/doc/stable/reference/generated/numpy.lib.format.html
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** The numbers NumPy has a letter and a size for, and HDF5 too. */
const NUMPY_NUMBERS = Object.freeze({
  b1: { dtype: '<B', of: Uint8Array, get: 'getUint8' },
  i1: { dtype: '<b', of: Int8Array, get: 'getInt8' },
  u1: { dtype: '<B', of: Uint8Array, get: 'getUint8' },
  i2: { dtype: '<h', of: Int16Array, get: 'getInt16' },
  u2: { dtype: '<H', of: Uint16Array, get: 'getUint16' },
  i4: { dtype: '<i', of: Int32Array, get: 'getInt32' },
  u4: { dtype: '<I', of: Uint32Array, get: 'getUint32' },
  i8: { dtype: '<q', of: BigInt64Array, get: 'getBigInt64' },
  u8: { dtype: '<Q', of: BigUint64Array, get: 'getBigUint64' },
  f4: { dtype: '<f', of: Float32Array, get: 'getFloat32' },
  f8: { dtype: '<d', of: Float64Array, get: 'getFloat64' },
});

/** What a step of a date or a time is: in what unit it is written, and how many of those. */
const NUMPY_STEPS = Object.freeze({
  W: ['days', 7], D: ['days', 1], h: ['hours', 1], m: ['minutes', 1], s: ['seconds', 1],
  ms: ['seconds', 1e-3], us: ['seconds', 1e-6], ns: ['seconds', 1e-9], ps: ['seconds', 1e-12],
});

/** Values within values that the head of a file may have. */
const NUMPY_DEEPEST = 32;

/**
 * The value that a Python literal writes: a dict, a list or a tuple, text, a
 * whole number, True, False or None.
 *
 * @param {string} text
 * @returns {*} A Map for a dict
 */
function pythonLiteral(text) {
  let at = 0;
  const fail = () => { throw new Error('Its head is not one NumPy writes'); };
  const space = () => { while (/\s/.test(text[at] || '')) at++; };
  const inside = (end, one) => {
    const out = [];
    at++;
    for (;;) {
      space();
      if (text[at] === end) { at++; return out; }
      out.push(one());
      space();
      if (text[at] === ',') at++;
      else if (text[at] !== end) fail();
    }
  };
  const value = (depth) => {
    if (depth > NUMPY_DEEPEST) fail();
    space();
    const next = () => value(depth + 1);
    switch (text[at]) {
      case '{': return new Map(inside('}', () => {
        const key = next();
        space();
        if (text[at++] !== ':') fail();
        return [key, next()];
      }));
      case '[': return inside(']', next);
      case '(': return inside(')', next);
      default:
    }
    const word = /^(?:(?:b|u)?'((?:[^'\\]|\\.)*)'|(?:b|u)?"((?:[^"\\]|\\.)*)"|(-?\d+)L?|(True|False|None))/.exec(text.slice(at, at + 4096));
    if (!word) return fail();
    at += word[0].length;
    if (word[3] !== undefined) return Number(word[3]);
    if (word[4]) return { True: true, False: false, None: null }[word[4]];
    return (word[1] ?? word[2]).replace(/\\(.)/g, '$1');
  };
  return value(0);
}

/**
 * What the head of an array's file says.
 *
 * @param {Uint8Array} bytes
 * @returns {{descr: string|Array, shape: number[], byColumns: boolean, at: number}} `at`: where its values begin
 */
function numpyHead(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12) throw new Error('It is cut short');
  const major = bytes[6];
  const from = major === 1 ? 10 : 12;
  const length = major === 1 ? view.getUint16(8, true) : view.getUint32(8, true);
  if (from + length > bytes.length) throw new Error('It is cut short');
  const head = pythonLiteral(new TextDecoder(major >= 3 ? 'utf-8' : 'latin1').decode(bytes.subarray(from, from + length)));
  const shape = head instanceof Map ? head.get('shape') : null;
  if (!Array.isArray(shape) || shape.length > 32 || !shape.every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('Its head is not one NumPy writes');
  return { descr: head.get('descr'), shape, byColumns: head.get('fortran_order') === true, at: from + length };
}

/** A number of 16 bits with a point, off the file. */
function numpyHalf(bits) {
  const exponent = (bits >> 10) & 0x1f;
  const fraction = bits & 0x3ff;
  const size = exponent === 0 ? fraction * 2 ** -24 : exponent === 31 ? (fraction ? NaN : Infinity) : (1 + fraction / 1024) * 2 ** (exponent - 15);
  return bits & 0x8000 ? -size : size;
}

/**
 * How one kind of element is read.
 *
 * @param {string} descr - As NumPy writes it: '<f8', '|S10', '>M8[ns]'
 * @returns {{bytes: number, dtype: string|Array, attrs: Object, read: function(DataView, number, number, number): *}}
 *   `read` takes so many elements, from a place, a step of bytes apart
 */
function numpyElement(descr) {
  const [, order, letter, digits, unit] = /^([<>|=]?)([a-zA-Z?])(\d*)(?:\[(.*)\])?$/.exec(String(descr)) || [];
  const little = order !== '>';
  const size = Number(digits);
  const attrs = { NumPy_dtype: String(descr) };
  const numbers = (type) => {
    const { dtype, of: Numbers, get } = NUMPY_NUMBERS[type];
    return { dtype, read: (view, at, n, step) => {
      const out = new Numbers(n);
      for (let i = 0; i < n; i++, at += step) out[i] = view[get](at, little);
      return out;
    } };
  };
  const text = (bytes, each) => ({ bytes, dtype: 'S', attrs, read: (view, at, n, step) =>
    Array.from({ length: n }, (_, i) => each(new DataView(view.buffer, view.byteOffset + at + i * step, bytes))) });
  if (NUMPY_NUMBERS[letter + digits]) return { bytes: size, attrs: letter === 'b' ? { ...attrs, note: 'True is 1 and False is 0.' } : attrs, ...numbers(letter + digits) };
  if (letter === 'f' && size === 2) {
    return { bytes: 2, dtype: '<f', attrs, read: (view, at, n, step) => Float32Array.from({ length: n }, (_, i) => numpyHalf(view.getUint16(at + i * step, little))) };
  }
  if (letter === 'c' && (size === 8 || size === 16)) {
    const { dtype, read } = numbers(size === 8 ? 'f4' : 'f8');
    return { bytes: size, dtype: [['real', dtype], ['imag', dtype]], attrs,
             read: (view, at, n, step) => new Map([['real', read(view, at, n, step)], ['imag', read(view, at + size / 2, n, step)]]) };
  }
  if (letter === 'S' || letter === 'a') return text(size, cell => netcdfText(new Uint8Array(cell.buffer, cell.byteOffset, size)));
  if (letter === 'U') {
    return text(size * 4, (cell) => {
      let out = '';
      for (let i = 0; i < size; i++) { const c = cell.getUint32(i * 4, little); if (c && c <= 0x10ffff) out += String.fromCodePoint(c); }
      return out;
    });
  }
  if ((letter === 'M' || letter === 'm') && size === 8) {
    const [, many, step] = /^(\d*)([a-zA-Z]+)$/.exec(unit || '') || [];
    const months = { M: 1, Y: 12 }[step];
    const [name, each] = NUMPY_STEPS[step] || (months && ['days', 0]) || [null, 1];
    const scale = Number(many || 1);
    // (the least number of all stands for no date)
    const none = -(2n ** 63n);
    const of = !months ? v => Number(v) * scale * each
      : letter === 'M' ? v => Date.UTC(1970, Number(v) * scale * months, 1) / 86400000 : v => Number(v) * scale * months * 30.436875;
    return { bytes: 8, dtype: '<d', attrs: { ...attrs, ...(name ? { units: letter === 'M' ? `${name} since 1970-01-01` : name } : {}) },
             read: (view, at, n, stride) => Float64Array.from({ length: n }, (_, i) => { const v = view.getBigInt64(at + i * stride, little); return v === none ? NaN : of(v); }) };
  }
  if (letter === 'O') throw new Error('It holds Python objects, pickled, which only Python can read');
  if (letter === 'V') throw new Error('It holds plain bytes, with no word of what they are');
  throw new Error(letter ? `it holds numbers of a kind this page does not read (${descr})` : 'its head is not one NumPy writes');
}

/**
 * An array as what it is written as: a dataset, or of an array of records a
 * group with one for each field.
 *
 * @param {Uint8Array} bytes - An .npy file
 * @param {Object} ctx - Of rb-json.js's docDataset
 * @returns {Object}
 */
function numpyNode(bytes, ctx) {
  const { descr, shape, byColumns, at } = numpyHead(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = shape.reduce((product, d) => product * d, 1);
  const enough = (size) => {
    if (!(size > 0) || !(at + n * size <= bytes.length)) throw new Error(`It is cut short: ${kvotFormatBytes(bytes.length)} of ${kvotFormatBytes(at + n * size)} are there`);
  };
  if (!Array.isArray(descr)) {
    const { bytes: size, dtype, attrs, read } = numpyElement(descr);
    enough(size);
    return docDataset(ctx, attrs, shape, dtype, () => {
      const values = read(view, at, n, size);
      if (!byColumns) return values;
      return values instanceof Map ? new Map([...values].map(([part, of]) => [part, matRowMajor(of, shape)])) : matRowMajor(values, shape);
    });
  }

  // The fields of a record, one after another in it; those within a field after a dot.
  // `apart`: where a record has several of it, how many and how far apart, the outermost first
  const fields = [];
  const walk = (list, before, start, depth) => {
    let place = start;
    for (const field of list) {
      if (!Array.isArray(field) || depth > NUMPY_DEEPEST) throw new Error('Its head is not one NumPy writes');
      const [named, type, also] = field;
      // (a field can have a title before its name)
      const name = before + String(Array.isArray(named) ? named[1] : named);
      const own = also === undefined ? [] : [also].flat().map(Number);
      const each = own.reduce((product, d) => product * d, 1);
      if (Array.isArray(type)) {
        const first = fields.length;
        const wide = walk(type, `${name}.`, place, depth + 1);
        for (const inner of fields.slice(first)) {
          inner.own.unshift(...own);
          if (each !== 1) inner.apart.unshift([each, wide]);
        }
        place += wide * each;
      } else if (/^\|?V\d+$/.test(type)) place += Number(type.replace(/\D/g, '')) * each;   // (what fills a record out)
      else {
        const element = numpyElement(type);
        fields.push({ ...element, name, own, apart: each === 1 ? [] : [[each, element.bytes]], place });
        place += element.bytes * each;
      }
    }
    return place - start;
  };
  const size = walk(descr, '', at, 0);
  enough(size);
  const group = easGroup({ note: `${docCount(n, 'record')}: each field a dataset, its values over all of them.` });
  for (const { name, own, apart, place, dtype, attrs, read } of fields) {
    if (docFull(ctx)) break;
    matPut(group, easLinkName(name || 'field'), docDataset(ctx, attrs, [...shape, ...own], dtype, () => {
      const inOrder = (of) => (byColumns ? matRowMajor(of, shape) : of);
      if (!apart.length) {
        const values = read(view, place, n, size);
        return values instanceof Map ? new Map([...values].map(([part, of]) => [part, inOrder(of)])) : inOrder(values);
      }
      // Several in each record: read one record after another, in it one run after another
      const [each, wide] = apart[apart.length - 1];
      const runs = apart.slice(0, -1).reduce((starts, [many, step]) => starts.flatMap(at => Array.from({ length: many }, (_, i) => at + i * step)), [0]);
      const records = inOrder(Float64Array.from({ length: n }, (_, k) => place + k * size));
      const parts = Array.from({ length: n * runs.length }, (_, i) => read(view, records[Math.floor(i / runs.length)] + runs[i % runs.length], each, wide));
      const join = (list) => {
        if (!list.length || Array.isArray(list[0])) return list.flat();
        const out = new list[0].constructor(list.length * each);
        list.forEach((part, k) => out.set(part, k * each));
        return out;
      };
      return parts[0] instanceof Map ? new Map([...parts[0].keys()].map(key => [key, join(parts.map(part => part.get(key)))])) : join(parts);
    }));
  }
  return group;
}

/** What an array is, for its file's own words: 19 × 36 numbers. */
function numpySaid(bytes) {
  const { descr, shape } = numpyHead(bytes);
  const what = Array.isArray(descr) ? 'records' : /[SUa]/.test(String(descr)) ? 'texts' : /M/.test(String(descr)) ? 'dates' : 'numbers';
  return `${shape.length ? shape.map(n => n.toLocaleString('en-US')).join(' × ') : 'one'} ${shape.length ? what : what.replace(/s$/, '')} (${Array.isArray(descr) ? docCount(descr.length, 'field') : descr})`;
}

/**
 * Open an array NumPy saved: written as an HDF5 file in memory and registered
 * under its own name. Does not refresh the tree.
 *
 * @param {string} fileName - Display name
 * @param {ArrayBuffer} buffer
 * @param {string} [context] - Label for failure reporting
 * @returns {Promise<string[]>} The name it was registered under
 */
async function ingestNumpyFile(fileName, buffer, context = 'ingestNumpyFile') {
  const bytes = new Uint8Array(buffer);
  const ctx = { nodes: 0, datasets: 0, capped: false };
  let node;
  try {
    node = numpyNode(bytes, ctx);
  } catch (err) {
    throw new Error(`${fileName}: ${err.message}.`);
  }
  const root = easGroup({ Information: `<p>${escapeHtml(`${fileName}: a NumPy array, ${numpySaid(bytes)}.`)}</p>` });
  if (node.kind === 'group') Object.assign(root, { children: node.children, attrs: { ...root.attrs, ...node.attrs } });
  else matPut(root, easLinkName(fileStem(fileName).split(' · ').pop()), node);
  return docOpen(fileName, root, ctx.datasets, context);
}

/**
 * Open the arrays NumPy saved in one file, an .npz, which is a zip archive of
 * them. Does not refresh the tree.
 *
 * @param {string} fileName - Display name
 * @param {Uint8Array} bytes
 * @param {Map<string, Object>} entries - What is in it (easZipEntries)
 * @param {string} [context] - Label for failure reporting
 * @returns {Promise<string[]>} The name it was registered under
 */
async function ingestNumpyArchive(fileName, bytes, entries, context = 'ingestNumpyArchive') {
  setFileLoadProgress(null, `${fileName} — reading its arrays…`);
  await yieldForPaint();
  const ctx = { nodes: 0, datasets: 0, capped: false };
  const root = easGroup({});
  const unread = [];
  let read = 0;
  for (const [entryName, entry] of entries) {
    const name = entryName.replace(/\.npy$/i, '');
    if (docFull(ctx)) break;
    let node;
    try {
      const array = await easZipRead(bytes, entry);
      node = numpyNode(array, ctx);
      read++;
      node.attrs.NumPy_array = numpySaid(array);
    } catch (err) {
      unread.push(name);
      node = easGroup({ note: `Not read. ${err.message.replace(/\.$/, '')}.` });
    }
    easPlace(root, name.split('/').filter(Boolean).map(easLinkName), node);
  }
  if (!read) throw new Error(`${fileName}: none of its ${docCount(entries.size, 'array')} could be read.`);
  root.attrs.Information = `<p>${escapeHtml(`${fileName}: ${docCount(entries.size, 'NumPy array')}${unread.length ? `, of which ${unread.length} could not be read: ${unread.slice(0, 5).join(', ')}${unread.length > 5 ? ' …' : ''}` : ''}.`)}</p>`;
  return docOpen(fileName, root, ctx.datasets, context);
}
