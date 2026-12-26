/* ==========================================================================
   NETCDF FILES OF THE CLASSIC FORMATS (.nc, .cdf)

   A NetCDF-4 file is an HDF5 file and opens as one. The older formats, which
   most models of climate, weather and sea still write, are not: this reads
   those three -- the classic one, that with 64-bit offsets, and that with
   64-bit data -- and writes each here in memory as the HDF5 file NetCDF-4
   would have made of it:

       variable            a dataset, in its own type of number, with its
                           attributes
       a variable named    the scale of that dimension: what the others that
       as a dimension is   vary along it are drawn against (rb-scales.js)
       characters          text: their last dimension is the length of it
       global attributes   the file's own

   The format: https://docs.unidata.ucar.edu/netcdf-c/current/file_format_specifications.html
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

const NETCDF_TYPES = Object.freeze({
  1: { bytes: 1, dtype: '<b', of: Int8Array, get: 'getInt8' },
  2: { bytes: 1, text: true },
  3: { bytes: 2, dtype: '<h', of: Int16Array, get: 'getInt16' },
  4: { bytes: 4, dtype: '<i', of: Int32Array, get: 'getInt32' },
  5: { bytes: 4, dtype: '<f', of: Float32Array, get: 'getFloat32' },
  6: { bytes: 8, dtype: '<d', of: Float64Array, get: 'getFloat64' },
  7: { bytes: 1, dtype: '<B', of: Uint8Array, get: 'getUint8' },
  8: { bytes: 2, dtype: '<H', of: Uint16Array, get: 'getUint16' },
  9: { bytes: 4, dtype: '<I', of: Uint32Array, get: 'getUint32' },
  10: { bytes: 8, dtype: '<q', of: BigInt64Array, get: 'getBigInt64' },
  11: { bytes: 8, dtype: '<Q', of: BigUint64Array, get: 'getBigUint64' },
});
const NETCDF_DIMENSIONS = 0x0a;
const NETCDF_VARIABLES = 0x0b;
const NETCDF_ATTRIBUTES = 0x0c;

const NETCDF_FORMATS = Object.freeze({ 1: 'the classic format', 2: 'the format with 64-bit offsets', 5: 'the format with 64-bit data' });

/** Up to the next multiple of four, where everything in the file begins. */
const netcdfPadded = (n) => Math.ceil(n / 4) * 4;

/** Text off the file: UTF-8, without what fills it out. */
function netcdfText(bytes) {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  return new TextDecoder('utf-8').decode(bytes.subarray(0, end));
}

/**
 * Numbers off the file, most significant byte first, into an array of their
 * type: `runs` runs of `length` of them, `step` bytes from one to the next.
 */
function netcdfNumbers(view, type, at, length, runs = 1, step = 0) {
  const { of: Numbers, get, bytes } = NETCDF_TYPES[type];
  const out = new Numbers(length * runs);
  let k = 0;
  for (let r = 0; r < runs; r++) {
    let p = at + r * step;
    for (let i = 0; i < length; i++, p += bytes) out[k++] = view[get](p);
  }
  return out;
}

/**
 * What the head of the file says: its dimensions, its attributes, and of each
 * variable where its values are.
 *
 * @param {ArrayBuffer} buffer
 * @returns {{version: number, dims: Object[], attrs: Object, vars: Object[]}}
 */
function netcdfHeader(buffer) {
  const view = new DataView(buffer);
  const size = buffer.byteLength;
  const version = view.getUint8(3);
  const damaged = (why) => new Error(`It is damaged: ${why}`);
  let at = 4;
  const u32 = () => { const v = view.getUint32(at); at += 4; return v; };
  const u64 = () => { const v = Number(view.getBigUint64(at)); at += 8; return v; };
  // The format with 64-bit data counts in 64 bits, and all but the first say where in as many
  const count = version === 5 ? u64 : u32;
  const place = version === 1 ? u32 : u64;
  const listed = (tag, what) => {
    const kind = u32();
    const n = count();
    if (n === 0) return 0;
    if (kind !== tag || !(n < 1e8)) throw damaged(`its list of ${what} is not one`);
    if (n > (size - at) / 4) throw new RangeError('past the end');
    return n;
  };
  const take = (bytes) => {
    if (!(bytes <= size - at)) throw new RangeError('past the end');
    const from = at;
    at += netcdfPadded(bytes);
    return from;
  };
  const name = () => { const n = count(); return netcdfText(new Uint8Array(buffer, take(n), n)); };
  const attributes = () => {
    const out = {};
    for (let n = listed(NETCDF_ATTRIBUTES, 'attributes'); n > 0; n--) {
      const key = name();
      const type = u32();
      const held = NETCDF_TYPES[type];
      if (!held) throw damaged(`its attribute ${key} is of no type NetCDF has`);
      const length = count();
      const from = take(length * held.bytes);
      out[key] = held.text ? netcdfText(new Uint8Array(buffer, from, length)) : netcdfNumbers(view, type, from, length);
    }
    return out;
  };

  try {
    let records = count();
    const streamed = records === (version === 5 ? 2 ** 64 : 0xffffffff);
    const dims = [];
    for (let n = listed(NETCDF_DIMENSIONS, 'dimensions'); n > 0; n--) dims.push({ name: name(), length: count(), grows: false });
    const attrs = attributes();
    const vars = [];
    for (let n = listed(NETCDF_VARIABLES, 'variables'); n > 0; n--) {
      const v = { name: name(), dims: [] };
      const rank = count();
      if (rank > 1024) throw damaged(`${v.name} has ${rank.toLocaleString('en-US')} dimensions`);
      for (let d = 0; d < rank; d++) {
        const dim = dims[count()];
        if (!dim) throw damaged(`${v.name} has a dimension that is not there`);
        v.dims.push(dim);
      }
      v.attrs = attributes();
      v.type = u32();
      if (!NETCDF_TYPES[v.type]) throw damaged(`${v.name} is of no type NetCDF has`);
      count();   // (its size, which its dimensions tell, and which has no room for a large one's)
      v.begin = place();
      vars.push(v);
    }

    // The dimension that grows has no length of its own: what varies along it
    // is written a record at a time, one record of them all after another.
    const grown = vars.filter(v => v.dims.length && v.dims[0].length === 0);
    for (const v of vars) {
      v.grows = grown.includes(v);
      v.each = v.dims.slice(v.grows ? 1 : 0).reduce((n, d) => n * d.length, 1);
      v.bytes = v.each * NETCDF_TYPES[v.type].bytes;
    }
    // (filled out to four bytes, but not where there is one alone)
    const step = grown.length === 1 ? grown[0].bytes : grown.reduce((n, v) => n + netcdfPadded(v.bytes), 0);
    if (streamed) records = step ? Math.floor((size - Math.min(...grown.map(v => v.begin))) / step) : 0;
    for (const dim of dims) if (dim.length === 0) Object.assign(dim, { length: records, grows: true });
    for (const v of vars) {
      Object.assign(v, { runs: v.grows ? records : 1, step });
      const end = v.each && v.runs ? v.begin + (v.runs - 1) * step + v.bytes : 0;
      if (!Number.isSafeInteger(end)) throw damaged(`the size of ${v.name} is none`);
      if (end > size) throw new Error(`It is cut short: ${v.name} goes on to ${kvotFormatBytes(end)}, and ${kvotFormatBytes(size)} are there. A copy or a download that was broken off leaves such a file.`);
    }
    return { version, dims, attrs, vars };
  } catch (err) {
    if (err instanceof RangeError) throw new Error('It is cut short: it ends before it has said what it holds.');
    throw err;
  }
}

/** The text in a variable of characters: its last dimension is the length of each. */
function netcdfStrings(buffer, v) {
  const long = v.dims.length > (v.grows ? 1 : 0) ? v.dims[v.dims.length - 1].length : 1;
  const out = [];
  // One of a single dimension is one text, along the records too
  if (v.grows && v.dims.length === 1) {
    const all = new Uint8Array(v.runs);
    for (let r = 0; r < v.runs; r++) all[r] = new Uint8Array(buffer, v.begin + r * v.step, 1)[0];
    return [netcdfText(all)];
  }
  for (let r = 0; r < v.runs; r++) {
    const run = new Uint8Array(buffer, v.begin + r * v.step, v.bytes);
    for (let at = 0; at < run.length; at += long) out.push(netcdfText(run.subarray(at, at + long)).replace(/ +$/, ''));
  }
  return out;
}

/** The file as the tree that easWriteHdf5 writes. */
function netcdfTree(fileName, buffer, { version, dims, attrs, vars }) {
  const ctx = { nodes: 0, datasets: 0, capped: false };
  const view = new DataView(buffer);
  const e = escapeHtml;
  const said = dims.map(d => `${d.name} (${d.length.toLocaleString('en-US')}${d.grows ? ', can grow' : ''})`);
  const root = easGroup({
    Information: `<p>${e(fileName)}: NetCDF, ${NETCDF_FORMATS[version]}. ${e(docCount(vars.length, 'variable'))}${said.length ? `, over ${e(docCount(dims.length, 'dimension'))}: ${e(said.join(', '))}` : ''}.</p>`,
    ...attrs
  });
  // What a dimension's values are: the variable of its name, along it alone
  const scaleOf = new Map();
  for (const v of vars) {
    if (v.dims.length === 1 && v.dims[0].name === v.name && !NETCDF_TYPES[v.type].text) scaleOf.set(v.dims[0], `/${easLinkName(v.name)}`);
  }
  for (const v of vars) {
    if (docFull(ctx)) break;
    const { text, dtype } = NETCDF_TYPES[v.type];
    const shape = v.dims.map(d => d.length);
    const along = text ? v.dims.slice(0, -1) : v.dims;
    const node = text
      ? docDataset(ctx, v.attrs, shape.slice(0, -1), 'S', () => netcdfStrings(buffer, v))
      : docDataset(ctx, v.attrs, shape, dtype, () => netcdfNumbers(view, v.type, v.begin, v.each, v.runs, v.step));
    const own = `/${easLinkName(v.name)}`;
    if (v.dims.length === 1 && scaleOf.get(v.dims[0]) === own) node.scale = v.name;
    else node.along = along.map(d => ({ name: d.name, scale: scaleOf.get(d) || null }));
    matPut(root, easLinkName(v.name), node);
  }
  if (ctx.capped) root.attrs.note = `Only the first ${DOC_MAX_NODES.toLocaleString('en-US')} variables are shown.`;
  return { tree: root, datasets: ctx.datasets };
}

/**
 * Open a NetCDF file of a classic format: written as an HDF5 file in memory
 * and registered under its own name. Does not refresh the tree.
 *
 * @param {string} fileName - Display name
 * @param {ArrayBuffer} buffer
 * @param {string} [context] - Label for failure reporting
 * @returns {Promise<string[]>} The name it was registered under
 */
async function ingestNetcdfFile(fileName, buffer, context = 'ingestNetcdfFile') {
  setFileLoadProgress(null, `${fileName} — reading its variables…`);
  await yieldForPaint();
  let head;
  try {
    head = netcdfHeader(buffer);
  } catch (err) {
    throw new Error(`${fileName}: ${err.message}`);
  }
  if (!head.vars.length) throw new Error(`${fileName} is a NetCDF file, but holds no variables.`);
  const { tree, datasets } = netcdfTree(fileName, buffer, head);
  return docOpen(fileName, tree, datasets, context);
}
