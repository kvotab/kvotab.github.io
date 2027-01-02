/* ==========================================================================
   THE HDF5 READER IN THE EXTENSION HOST

   A worker thread that answers the questions rb-lazy-worker.js answers in
   the page -- open, group, values, part, close -- with the same answers, for a
   file the webview cannot read a piece at a time itself. It has to live out
   here: a worker in a VS Code webview cannot fetch the webview's resources
   at all (VS Code's service worker finds no webview for the request and it
   times out after 30 s, measured in 1.135), and the page's own thread cannot
   block on a read without stopping the frame that would deliver it.

   h5wasm's Node build reads the file straight from disk (Emscripten's
   NODERAWFS), so a file of any size opens at once and only what is looked at
   is read. The compression plugins are the page's own .so files, from the
   folder the webview is served them from.

   The answers must stay the answers rb-lazy-worker.js gives. The functions
   below that have a name of its are its functions, those that it has of the
   page among them, word for word but for pathsOf, which has nothing to say of
   a network here; and build.mjs refuses to build when rb-lazy-worker.js has
   changed since they were last compared (test/test-reader.py compares them,
   and what they answer).
   ========================================================================== */

import { parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { encode } = require('./codec.js');

const h5wasm = await import(pathToFileURL(path.join(workerData.h5wasmDir, 'hdf5_hl.js')).href);
await h5wasm.ready;
const Module = h5wasm.Module;
Module.insert_plugin_search_path(workerData.pluginDir, 0);
// A text that is not there is at the address 0, where Emscripten's build for Node has a mark
// of its own ("emsc"), which h5wasm read as the text: a dimension without a label was called that
const textAt = Module.AsciiToString;
Module.AsciiToString = at => (at ? textAt(at) : '');

/* What HDF5 cannot open, list or read: the page's own hearHdf5 and hdf5Reason, of rb-utils.js. */

/** The functions of h5wasm's module that its classes read a file by. */
const HDF5_READS = Object.freeze(['open', 'get_type', 'get_names', 'get_attribute_names', 'get_attribute_metadata', 'get_attribute_data',
  'get_dataset_metadata', 'get_dataset_filters', 'get_dataset_data', 'get_datatype_metadata', 'get_region_metadata', 'get_region_data',
  'get_symbolic_link', 'get_external_link']);

/**
 * HDF5's errors heard: from here on h5wasm throws them. What it would have
 * answered goes with the error as `answer`, as much of a list as there is.
 *
 * h5wasm throws errors of its own too, of what is not there, out of its
 * compiled code, which then does not give back what it has on its stack:
 * some 360 bytes, and after 15,000 of them that has grown into its other
 * memory. So each read is made by its `ccall`, which sees to the stack.
 *
 * @param {Object} lib - h5wasm, once it is ready
 */
function hearHdf5({ FS, Module, Datatype, Dataset }) {
  const stream = FS.getStream(2);
  const own = stream.stream_ops;
  if (own.hears) return;
  let heard = null;   // what is written there during a read; at other times it goes to the console, as it did
  stream.stream_ops = { ...own, hears: true, write(to, bytes, from, length, ...rest) {
    if (!heard) return own.write(to, bytes, from, length, ...rest);
    heard.push(bytes.slice(from, from + length));
    return length;
  } };
  // How much memory a read is given to put values in, its last argument being where
  const room = {
    get_dataset_data(file, path, count) {
      const { size, total_size } = Module.get_dataset_metadata(file, path);
      return size * (count ? count.reduce((n, c) => n * Number(c), 1) : total_size);
    },
    get_attribute_data(file, path, name) {
      const { size, total_size } = Module.get_attribute_metadata(file, path, name);
      return size * total_size;
    }
  };
  // (ccall takes the stack for its own where it has a text to pass on, and puts it back; '_' is how it names functions)
  const keepingStack = (read, args) => {
    let answer, failure = null;
    Module._keepingStack = () => { try { answer = read(...args); } catch (e) { failure = e; } };
    Module.ccall('keepingStack', null, ['string'], ['']);
    if (failure) throw failure;
    return answer;
  };
  for (const name of HDF5_READS) {
    const read = Module[name];
    Module[name] = (...args) => {
      const said = heard = [];
      let answer;
      try {
        answer = keepingStack(read, args);
      } catch (e) {
        if (!said.length) throw e;
      } finally {
        heard = null;
      }
      const errors = said.map(bytes => new TextDecoder().decode(bytes)).join('').split(/(?=^HDF5-DIAG)/m)
        .filter(text => text && !text.includes('operation not allowed after enum members are defined'));   // (readOddNumbers)
      if (!errors.length && !(room[name] && answer < 0)) return answer;
      // (h5wasm frees the texts whose places it takes to be in that memory: none are)
      if (room[name]) {
        const at = Number(args[args.length - 1]);
        Module.HEAPU8.fill(0, at, at + room[name](...args));
      }
      const error = new Error(`HDF5: ${hdf5Reason(errors.join('')) || 'it cannot be read'}`);
      error.answer = answer;
      throw error;
    };
  }
  readOddNumbers(Module);
  tellNamedTypes({ Datatype, Dataset });
}

/* Numbers that h5wasm has no way to read. It takes what HDF5 has read for
   numbers of 8, 16, 32 or 64 bits, the lowest byte of each first. A whole
   number of 24 bits was an error to it, or three others; so was a
   floating-point one of 16 bits in an attribute or a compound; and a compound
   in which only some numbers have their highest byte first had those wrong:
   HDF5 is asked to turn a type round, and is so only where all of it is.
   Here h5wasm is told of numbers that it can take, and what HDF5 has read is
   laid out as those before h5wasm has it. */

/** The order of the bytes of a type's numbers, as HDF5 has it of a whole type: 'lowest' first, 'highest', 'both', or '' where it has none. */
function byteOrder({ type, vlen, littleEndian, array_type, vlen_type, compound_type }) {
  if (compound_type) return compound_type.members.map(byteOrder).filter(Boolean).reduce((all, one) => (!all || all === one ? one : 'both'), '');
  if (array_type || vlen_type) return byteOrder(array_type || vlen_type);
  // (a text of any length is a list of numbers to HDF5; one of a fixed length, bytes and a place in the file have no order)
  return type < 3 || type === 4 || type === 8 || (type === 3 && vlen) ? (littleEndian ? 'lowest' : 'highest') : '';
}

/**
 * A type as h5wasm can read it: whole numbers of another size as the next
 * larger it has, or past 64 bits as text, and floating-point ones of 16 bits
 * as those of 32. `stored` is the size in the file, in bytes, and `turned`
 * that the highest byte comes first in what HDF5 reads.
 *
 * @param {Object} type - A dataset's, an attribute's, or one within another, as h5wasm gives it
 * @param {{turns: boolean}} [hdf5] - Whether HDF5 turns round what it comes to. It goes from member to member, and no further than an enumeration
 * @param {boolean} [inList] - Whether it is of the values of an array or a list: HDF5 goes on past an enumeration in one, which it turns no more than others
 * @returns {Object|null} Null where h5wasm reads it as it is
 */
function readableType(type, hdf5 = { turns: byteOrder(type) === 'highest' }, inList = false) {
  const { type: kind, size, array_type, vlen_type, compound_type } = type;
  if (compound_type) {
    let offset = 0;
    let odd = false;
    const members = compound_type.members.map((member) => {
      const as = readableType(member, hdf5);
      if (as) odd = true;
      const laid = { ...(as || member), offset };
      offset += laid.size;
      return laid;
    });
    return odd ? { ...type, odd, size: offset, compound_type: { ...compound_type, members } } : null;
  }
  if (array_type || vlen_type) {
    const as = readableType(array_type || vlen_type, hdf5, true);
    return as && { ...type, odd: true, ...(array_type ? { size: as.size * array_type.total_size, array_type: as } : { vlen_type: as }) };
  }
  if (kind !== 0 && kind !== 1 && kind !== 8) return null;
  if (kind === 8 && !inList) hdf5.turns = false;
  const turned = !type.littleEndian && size > 1 && (kind === 8 || !hdf5.turns);
  const as = { ...type, odd: true, turned, littleEndian: true };
  if (kind !== 1 && size > 8) return { ...as, type: 3, cset: 1, strpad: 0, size: Math.ceil(size * 2.41) + 2, stored: size };
  const wide = kind === 1 ? (size === 2 ? 4 : size) : 2 ** Math.ceil(Math.log2(size));
  return wide !== size ? { ...as, size: wide, stored: size } : turned ? as : null;
}

/** A number of 16 bits with a point, by its bits. */
function halfNumber(bits) {
  const exponent = (bits >> 10) & 31;
  const fraction = bits & 1023;
  const size = exponent === 0 ? fraction * 2 ** -24
    : exponent === 31 ? (fraction ? NaN : Infinity)
    : (1 + fraction / 1024) * 2 ** (exponent - 15);
  return bits & 0x8000 ? -size : size;
}

/**
 * Values that HDF5 has read, laid out as h5wasm can read them.
 *
 * @param {Object} Module - h5wasm's, in whose memory they are laid
 * @param {Object} type - Their own
 * @param {Object} as - What h5wasm is told that they are (readableType)
 * @param {number} n - How many they are
 * @param {[Uint8Array, number, number]} here - What HDF5 has read, where in it the first is, and how far from one to the next
 * @param {[number, number]} there - The same in the memory
 */
function layOut(Module, type, as, n, [from, at, step], [to, stride]) {
  const { size, array_type, vlen_type, compound_type } = type;
  if (as.odd && compound_type) {
    compound_type.members.forEach((member, i) => {
      const its = as.compound_type.members[i];
      layOut(Module, member, its, n, [from, at + member.offset, step], [to + its.offset, stride]);
    });
    return;
  }
  if (as.odd && array_type) {
    const { array_type: its } = as;
    const many = array_type.total_size;
    for (let i = 0; i < Math.min(n, many); i++) {
      if (n < many) layOut(Module, array_type, its, many, [from, at + i * step, array_type.size], [to + i * stride, its.size]);
      else layOut(Module, array_type, its, n, [from, at + i * array_type.size, step], [to + i * its.size, stride]);
    }
    return;
  }
  if (as.odd && vlen_type) {
    // (of each list how many there are in it, and where)
    const lists = new DataView(from.buffer, from.byteOffset);
    for (let k = 0; k < n; k++) {
      const many = lists.getUint32(at + k * step, true);
      const place = lists.getUint32(at + k * step + 4, true);
      const room = many ? Module._malloc(many * as.vlen_type.size) : 0;
      if (many) {
        layOut(Module, vlen_type, as.vlen_type, many, [Module.HEAPU8.slice(place, place + many * vlen_type.size), 0, vlen_type.size], [room, as.vlen_type.size]);
        Module._free(place);
      }
      Module.HEAPU8.set(new Uint8Array(Uint32Array.of(many, room).buffer), to + k * stride);
    }
    return;
  }
  const { HEAPU8: memory } = Module;
  const numbers = new DataView(memory.buffer);
  // (from the lowest byte of a number to its highest)
  const [lowest, way] = as.turned ? [size - 1, -1] : [0, 1];
  for (let k = 0; k < n; k++) {
    const first = at + k * step;
    const place = to + k * stride;
    if (!as.odd) {
      memory.set(from.subarray(first, first + size), place);
      continue;
    }
    const low = first + lowest;
    const below = type.signed && from[low + (size - 1) * way] > 127;
    if (as.type === 3) {
      let value = below ? -1n : 0n;
      for (let i = size - 1; i >= 0; i--) value = (value << 8n) | BigInt(from[low + i * way]);
      memory.fill(0, place, place + as.size);
      memory.set(new TextEncoder().encode(String(value)), place);
    } else if (type.type === 1 && size === 2) {
      numbers.setFloat32(place, halfNumber(from[low] | (from[low + way] << 8)), true);
    } else {
      for (let i = 0; i < size; i++) memory[place + i] = from[low + i * way];
      for (let i = size; i < as.size; i++) memory[place + i] = below ? 255 : 0;
    }
  }
}

/**
 * From here on h5wasm reads the numbers it had no way to read. And the type
 * of an array it gets anew each time: it writes into the shape of one as it
 * reads it, and read again the array came out with a level too many.
 *
 * @param {Object} Module - h5wasm's
 */
function readOddNumbers(Module) {
  const withOwnArrays = (type) => {
    const { array_type, vlen_type, compound_type } = type;
    for (const inner of [array_type, vlen_type, ...(compound_type ? compound_type.members : [])]) if (inner) withOwnArrays(inner);
    if (array_type) Object.defineProperty(type, 'array_type', { get: () => ({ ...array_type }), enumerable: true });
    return type;
  };
  for (const [ask, take, names] of [['get_dataset_metadata', 'get_dataset_data', 2], ['get_attribute_metadata', 'get_attribute_data', 3]]) {
    const typeOf = Module[ask];
    const read = Module[take];
    let last = { of: '' };   // (its values are most often read next)
    const known = (args) => {
      const type = typeOf(...args);
      // (a dataset of floating-point numbers of 16 bits, and only that, is known as one: halfFloatValues)
      last = { of: args.join(), type, as: names === 2 && type.type === 1 ? null : readableType(type) };
      return last;
    };
    Module[ask] = (...args) => {
      const { type, as } = known(args);
      return withOwnArrays({ ...(as || type) });
    };
    Module[take] = (...args) => {
      const of = args.slice(0, names);
      const { type, as } = last.of === of.join() ? last : known(of);
      if (!as) return read(...args);
      const count = names === 2 && args[2];
      const n = count ? count.reduce((product, c) => product * Number(c), 1) : type.total_size;
      const at = Module._malloc(Math.max(1, n * Math.max(type.size, as.size)));
      if (!at) throw new Error(`There is no memory for ${n} values`);
      try {
        const answer = read(...args.slice(0, -1), BigInt(at));
        layOut(Module, type, as, n, [Module.HEAPU8.slice(at, at + n * type.size), 0, type.size], [Number(args[args.length - 1]), as.size]);
        return answer;
      } finally {
        Module._free(at);
      }
    };
  }
}

/**
 * A type that stands by itself in a file, under a name: from here on h5wasm
 * tells of it as of the type of a dataset, with a dtype.
 *
 * @param {Object} lib - h5wasm
 */
function tellNamedTypes({ Datatype, Dataset }) {
  const typeOf = Object.getOwnPropertyDescriptor(Datatype.prototype, 'metadata').get;
  Object.defineProperties(Datatype.prototype, {
    metadata: { get() { const type = typeOf.call(this); return readableType(type) || type; } },
    dtype: Object.getOwnPropertyDescriptor(Dataset.prototype, 'dtype')
  });
}

/**
 * What HDF5 says is wrong: of all that it writes of an error the last, which
 * goes from what was asked for to what it came upon, or the filter that it
 * lacks. '' where it is no error of HDF5's.
 *
 * @param {Error|string} error - One of hearHdf5's, or HDF5's lines themselves
 * @returns {string}
 */
function hdf5Reason(error) {
  const text = String((error && error.message) || error || '');
  const said = [...text.matchAll(/^\s*#\d+: .* line \d+ in \w+\(\): (.+)$/gm)].map(m => m[1].trim());
  return said.find(line => /^required filter/.test(line)) || said[said.length - 1] || (/^HDF5: (.+)$/.exec(text) || [])[1] || '';
}

// Node's build writes to the process's own error stream, past what the others
// write through: hearHdf5 is given that to listen to.
const errors = h5wasm.FS.getStream(2);
if (!errors.stream_ops) {
  errors.node = errors.node || { mode: 0o020000 };
  errors.stream_ops = { write(to, bytes, from, length) { process.stderr.write(Buffer.from(bytes.slice(from, from + length))); return length; } };
}
hearHdf5(h5wasm);

const files = new Map();   // fid -> { file: h5wasm.File }
let nextFid = 0;

/** The names of a group that HDF5 did list before the error it gave. */
const listedBefore = (f, path, error) => error.answer || [];

/* A text as it was written, whatever its file says it is: the page's own asciiText, textMarks and withTexts, of rb-utils.js. */

/** The letters h5wasm gives for the bytes 0x80 to 0x9f of a text of a fixed length; any other byte's has the number of the byte. */
const ASCII_HIGH = new TextDecoder('ascii').decode(Uint8Array.from({ length: 32 }, (_, i) => 0x80 + i));
const UTF8_STRICT = new TextDecoder('utf-8', { fatal: true });
const UTF8_LENIENT = new TextDecoder('utf-8');
const WINDOWS_1252 = new TextDecoder('windows-1252');

/**
 * A text marked as ASCII, read anew from its bytes. HDF5 marks every text so
 * unless it is told otherwise, whatever letters are in it, and h5wasm then
 * gives a letter for each byte: "GÃ¤vle" for "Gävle". Its bytes are nearly
 * always UTF-8, and read as that, as h5py does; where they are not they are
 * taken for Windows' letters, Latin-1's and a few more.
 *
 * @param {string} text - As h5wasm gives it
 * @returns {string}
 */
function asciiText(text) {
  if (!/[^\x00-\x7f]/.test(text)) return text;
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const high = ASCII_HIGH.indexOf(text[i]);
    const byte = high < 0 ? text.charCodeAt(i) : 0x80 + high;
    if (byte > 0xff) return text;   // (no letter for a byte: a text marked UTF-8, in a compound with others)
    bytes[i] = byte;
  }
  try { return UTF8_STRICT.decode(bytes); } catch (e) { /* no UTF-8, or cut off within a letter */ }
  const read = UTF8_LENIENT.decode(bytes);
  const cut = read.indexOf('\uFFFD');
  return cut === read.length - 1 && /[^\x00-\x7f]/.test(read.slice(0, cut)) ? read : WINDOWS_1252.decode(bytes);
}

/** How the texts of a type are marked, those in a compound, an array or a list among them: as ASCII, or filled up with spaces, as Fortran's are. */
function textMarks({ type, cset, strpad, array_type, vlen_type, compound_type }, marks = { ascii: false, padded: false }) {
  if (type === 3 && cset === 0) marks.ascii = true;
  if (type === 3 && strpad === 2) marks.padded = true;
  for (const inner of [array_type, vlen_type, ...(compound_type ? compound_type.members : [])]) if (inner) textMarks(inner, marks);
  return marks;
}

/**
 * Values as h5wasm gives them, with their texts as they were written
 * (asciiText) and without the spaces that fill them up.
 *
 * @param {*} value
 * @param {Object} [metadata] - h5wasm's of their type; without it they are as they should be (a lazy file's worker has seen to it)
 * @returns {*}
 */
function withTexts(value, metadata) {
  const { ascii, padded } = metadata ? textMarks(metadata) : {};
  if (!ascii && !padded) return value;
  const anew = (v) => {
    if (Array.isArray(v)) return v.map(anew);
    if (typeof v !== 'string') return v;
    const text = ascii ? asciiText(v) : v;
    return padded ? text.replace(/ +$/, '') : text;
  };
  return anew(value);
}

/** An attribute holder's values, as the page reads them: name -> Attribute.value. Of one that cannot be read null, and in `errors` why. */
function attrValues(obj, errors) {
  const out = {};
  let attrs = null;
  try { attrs = obj && obj.attrs; } catch (_) { /* damaged: what it is is told without them */ }
  if (!attrs) return out;
  for (const name of Object.keys(attrs)) {
    try {
      const attr = attrs[name];
      out[name] = withTexts(attr.value, attr.metadata);
    } catch (e) {
      out[name] = null;
      errors[name] = String(e && e.message || e);
    }
  }
  return out;
}

/**
 * What the page has to be told of a dataset's type that its dtype does not
 * say, by HDF5's numbers for the types: of whole numbers of an odd size
 * (readableType), 16-bit floats, bytes, lists, and an enumeration, with its
 * names. Null for other whole numbers (0) and floats (1), texts (3) and
 * compounds (6), which is nearly all there are.
 */
function kindOf({ type, size, signed, stored, enum_type }) {
  if (!stored && (type === 0 || type === 3 || type === 6 || (type === 1 && (size === 4 || size === 8)))) return null;
  return { type, size, ...(stored ? { signed, stored } : {}), ...(enum_type ? { enum_type } : {}) };
}

/**
 * A dataset's values as h5wasm reads them, or part of them: `ranges` has from
 * where, to where and by what step in each of its dimensions. 16-bit floats,
 * which it does not read, by their bits (halfFloatValues of rb-utils.js puts
 * them together).
 */
function valuesOf(dataset, ranges) {
  const { metadata } = dataset;
  if (metadata.type === 1 && metadata.size === 2) dataset._metadata = { ...metadata, type: 0, signed: false };
  return withTexts(ranges ? dataset.slice(ranges) : dataset.value, metadata);
}

/**
 * What the page needs to know of one entity without reading its values. What
 * HDF5 cannot open, in a damaged file, is 'Damaged', with what it says of it.
 */
function entityOf(f, path, name) {
  let obj = null;
  const e = { name };
  try {
    obj = f.get(path);
    if (!obj) return { name, type: null };
    e.type = obj.type;
    if (obj.type === 'Dataset') e.shape = obj.shape;
    if (obj.type === 'Dataset' || obj.type === 'Datatype') {
      e.dtype = obj.dtype;
      const kind = kindOf(obj.metadata);
      if (kind) e.metadata = kind;
    }
  } catch (err) {
    return unopened(f, path, name, err);
  }
  if (obj.type === 'Dataset') {
    try { e.filters = Module.get_dataset_filters(f.file_id, path).map(x => x.id); } catch (_) { e.filters = []; }
    Object.assign(e, storedAs(f, path, obj));
  } else if (obj.type === 'BrokenSoftLink') {
    e.target = obj.target;
  } else if (obj.type === 'ExternalLink') {
    e.filename = obj.filename;
    e.obj_path = obj.obj_path;
  }
  // (a soft link: what is at its other end is told as if it were here)
  const link = 'target' in e || 'filename' in e ? null : linkAt(f, path);
  if (link) e.link = link;
  if ('attrs' in obj) Object.assign(e, attrsOf(f, path, obj));
  if (obj.type === 'Dataset') Object.assign(e, alongOf(obj, e.attrs));
  return e;
}

/** How a dataset is stored, where it is in pieces or packed: `stored`, with its chunks, how long it may grow and what packs it. */
function storedAs(f, path, obj) {
  try {
    const { chunks, maxshape } = obj.metadata;
    const packed = Module.get_dataset_filters(f.file_id, path).map(({ id, name, cd_values }) => ({ id, name, cd_values: Array.from(cd_values || [], Number) }));
    return chunks || packed.length ? { stored: { chunks: chunks || null, maxshape: maxshape || null, filters: packed } } : {};
  } catch (_) {
    return {};
  }
}

/** What a dataset is along, where scales are attached to it: `scales`, for each dimension the paths of its own, and `labels`. */
function alongOf(obj, attrs) {
  if (!attrs || !('DIMENSION_LIST' in attrs || 'DIMENSION_LABELS' in attrs)) return {};
  try {
    return { scales: obj.shape.map((_, i) => Array.from(obj.get_attached_scales(i) || [])), labels: Array.from(obj.get_dimension_labels() || []) };
  } catch (_) {
    return {};
  }
}

/**
 * An entity's attributes as the page is given them: `attrs`, and where HDF5
 * cannot read one, what it says of it in `attrErrors`; where it cannot list
 * them, in `unreadAttrs`. Asked for all of a damaged list it gives none,
 * without a word; asked for one by its name it says what is wrong.
 */
function attrsOf(f, path, obj) {
  const attrErrors = {};
  const attrs = attrValues(obj, attrErrors);
  if (Object.keys(attrErrors).length) return { attrs, attrErrors };
  if (!Object.keys(attrs).length) {
    try {
      Module.get_attribute_metadata(f.file_id, path, ' ');
    } catch (e) {
      const said = String(e && e.message || e);
      if (/^HDF5/.test(said)) return { attrs, unreadAttrs: said };
    }
  }
  return { attrs };
}

/** Where the soft link at a path leads; null where there is none. */
function linkAt(f, path) {
  try { return f.get_link(path) || null; } catch (_) { return null; }
}

/** What an entity is that HDF5 would not open: a link that leads nowhere, or damaged. */
function unopened(f, path, name, err) {
  let external = null;
  try { external = f.get_external_link(path); } catch (_) { /* no such link */ }
  if (external && external.filename) return { name, type: 'ExternalLink', ...external };
  const target = linkAt(f, path);
  if (target) {
    // Each group on the way: h5wasm takes a link for a group where one of them is missing.
    const from = target.startsWith('/') ? [] : path.split('/').slice(1, -1);
    const parts = [...from, ...target.split('/')].filter(p => p && p !== '.');
    const there = (n) => { try { return f.get_type('/' + parts.slice(0, n).join('/')) >= 0; } catch (_) { return true; } };
    if (parts.some((_, i) => !there(i + 1))) return { name, type: 'BrokenSoftLink', target };
  }
  return { name, type: 'Damaged', error: String(err && err.message || err), ...(target ? { link: target } : {}) };
}

/**
 * The path of everything in the file. HDF5 lists them itself, in one go, but
 * ends where it comes to a group that it cannot open: such a file's are
 * listed here a group at a time.
 */
function pathsOf(f) {
  let failure;
  try { return Module.get_names(f.file_id, '/', true).map(p => `/${p}`); } catch (e) { failure = e; }
  const paths = [];
  const walk = (group, depth) => {
    for (const name of namesOf(f, group).names) {
      const path = group === '/' ? `/${name}` : `${group}/${name}`;
      paths.push(path);
      // (a link is a name and no more, as in HDF5's own list)
      try { if (depth < 64 && !f.get_link(path) && f.get_type(path) === Module.H5G_GROUP) walk(path, depth + 1); } catch (_) { /* damaged: its name, and nothing below it */ }
    }
  };
  try { walk('/', 0); } catch (_) { throw failure; }
  return paths;
}

/** The names of what a group holds, as many as HDF5 can list, and `unlisted`, what it says where they are not all. */
function namesOf(f, path) {
  try {
    return { names: Module.get_names(f.file_id, path, false) };
  } catch (e) {
    return { names: listedBefore(f, path, e), unlisted: String(e && e.message || e) };
  }
}

/** A group, and its children one level down. */
function groupOf(f, path) {
  let group = null;
  try { group = path === '/' ? f : f.get(path); } catch (_) { /* damaged, as its own group says of it */ }
  if (!group || group.type !== 'Group') return { path, missing: true };
  const { names, unlisted } = namesOf(f, path);
  const children = names.map(name => entityOf(f, path === '/' ? `/${name}` : `${path}/${name}`, name));
  return { path, ...attrsOf(f, path, group), children, ...(unlisted ? { unlisted } : {}) };
}

function held(fid) {
  const entry = files.get(fid);
  if (!entry) throw new Error('that file is not open here any more');
  return entry.file;
}

const handlers = {
  open({ file }) {
    const fid = ++nextFid;
    const f = new h5wasm.File(file, 'r');
    files.set(fid, { file: f });
    return { fid, paths: pathsOf(f), root: groupOf(f, '/') };
  },

  group({ fid, path }) {
    return groupOf(held(fid), path);
  },

  values({ fid, paths }) {
    const f = held(fid);
    const values = {};
    const errors = {};
    for (const path of paths) {
      try {
        const obj = f.get(path);
        if (!obj || obj.type !== 'Dataset') { errors[path] = 'not a dataset'; continue; }
        values[path] = valuesOf(obj);
      } catch (e) {
        errors[path] = String(e && e.message || e);
      }
    }
    return { values, errors };
  },

  /** Part of one dataset, too large to be read whole (valuesOf). */
  part({ fid, path, ranges }) {
    const obj = held(fid).get(path);
    if (!obj || obj.type !== 'Dataset') throw new Error('not a dataset');
    return valuesOf(obj, ranges);
  },

  close({ fid }) {
    const entry = files.get(fid);
    if (!entry) return true;
    files.delete(fid);
    try { entry.file.close(); } catch (_) { /* closed already */ }
    return true;
  }
};

/*
  The buffers under an encoded answer's typed arrays, so they move rather than
  copy. Never h5wasm's own memory: h5wasm hands out copies, and encode() copies
  any view onto part of a buffer, but moving the heap would detach it and take
  every open file down with it, so it is checked for all the same -- at the
  time, since the heap is a new buffer each time the memory grows.
*/
function transferables(value, out = [], heap = Module.HEAPU8 ? Module.HEAPU8.buffer : null) {
  if (ArrayBuffer.isView(value)) {
    if (value.buffer !== heap && !out.includes(value.buffer)) out.push(value.buffer);
  } else if (Array.isArray(value)) {
    for (const v of value) transferables(v, out, heap);
  } else if (value && typeof value === 'object' && !(value instanceof ArrayBuffer)) {
    for (const v of Object.values(value)) transferables(v, out, heap);
  }
  return out;
}

parentPort.on('message', ({ id, cmd, args }) => {
  try {
    const handler = handlers[cmd];
    if (!handler) throw new Error(`unknown command ${cmd}`);
    const ok = encode(handler(args || {}));
    parentPort.postMessage({ id, ok }, transferables(ok));
  } catch (e) {
    parentPort.postMessage({ id, err: String(e && e.message || e) });
  }
});

parentPort.postMessage({ ready: true });
