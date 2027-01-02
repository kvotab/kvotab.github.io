/* ==========================================================================
   HELPERS

   What the other scripts share and none of them owns: the wait for h5wasm,
   reading a file's nodes, attributes and values, finding a row of the tree,
   the event bus, the in-page questions, saving a file, and a few of text.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * HDF5, once it is there: h5wasm, 5.7 MB, comes while the page is already
 * shown (rb-libs.js), and a file can be opened before it has -- one dropped,
 * chosen with Open, or handed over. Such a file waits for it however long it
 * takes to come over a slow connection, and a library that will not come ends
 * the wait at once.
 */
async function waitForH5Wasm() {
  const lib = await waitForLibrary('h5wasm');
  if (lib.ready instanceof Promise) {
    try { await lib.ready; } catch (e) {
      throw new Error(`The HDF5 library (h5wasm) does not run in this browser: ${(e && e.message) || e}`);
    }
  }
  hearHdf5(lib);
  return lib;
}

// Install a lightweight console filter to reduce noisy h5wasm/HDF5 diagnostic
// messages that are benign (e.g. "HDF5-DIAG", "Object not found").
// Disable by setting `window.SUPPRESS_H5WASM_DIAGNOSTICS = false` in the console.
(function installH5WasmDiagFilter(){
  if (window.SUPPRESS_H5WASM_DIAGNOSTICS === false) return;
  // default to enabled
  window.SUPPRESS_H5WASM_DIAGNOSTICS = true;
  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);

  function looksLikeH5Diag(args) {
    try {
      const txt = args.map(a => (typeof a === 'string' ? a : (a && a.message) ? a.message : String(a))).join(' ');
      if (!txt) return false;
      // match the common HDF5 diagnostic signatures we saw in the console
      if (!/HDF5-DIAG|Object not found|minor:\s*Object not found/i.test(txt)) return false;
      // also prefer messages originating from h5wasm (best-effort check)
      return /h5wasm/i.test(txt);
    } catch (e) {
      return false;
    }
  }

  console.error = function(...args) {
    if (looksLikeH5Diag(args)) return;
    origError(...args);
  };
  console.warn = function(...args) {
    if (looksLikeH5Diag(args)) return;
    origWarn(...args);
  };

  try { kvotTrace('H5Wasm diagnostic filter enabled — SUPPRESS_H5WASM_DIAGNOSTICS = true'); } catch (e) { ignoreFailure('installH5WasmDiagFilter', e); }
})();

// Small FileService wrapper for h5wasm File objects. Use FileService.get(file, path),
// FileService.keys(file) and FileService.attrs(node) to access HDF5 content safely.
window.FileService = {
  get(file, path) {
    try { if (!file) return null; return file.get(path); } catch (e) { if (window.SUPPRESS_H5WASM_DIAGNOSTICS) return null; kvotWarn('FileService.get error:', e && e.message ? e.message : e, path); return null; }
  },
  keys(file) {
    try { if (!file || typeof file.keys !== 'function') return []; return Array.from(file.keys()).sort(); } catch (e) { return []; }
  },
  attrs(node, unread = null) {   // (unread: a list, for the names of those that cannot be read)
    const out = {};
    try {
      if (!node || !node.attrs) return out;
      for (const name in node.attrs) {
        try { out[name] = attrValue(node.attrs[name]); } catch (err) { out[name] = `(cannot be read: ${whyUnread(err)})`; if (unread) unread.push(name); }
      }
    } catch (e) { ignoreFailure('attrs', e); }
    return out;
  }
};


/* ==========================================================================
   WHAT HDF5 CANNOT OPEN, LIST OR READ

   HDF5 reads of a damaged file what it can. h5wasm, though, goes on after an
   error of HDF5's and gives an answer all the same: an object that cannot be
   opened is called a group, a list of what a group holds ends where the
   damage begins, and values that could not be read are what its memory held
   before, noughts or those of something else. What HDF5 writes on its error
   stream is the only sign of it. It is heard here (hearHdf5), and such an
   answer is an error instead, with HDF5's own words.

   (h5wasm can throw HDF5's errors itself. But each leaves a stream open, of
   the 4,096 there can be, and what it was reading, and so the file.)

   A file opened for reading, and each group of it, gives out its objects
   through getTellingDamage, and one that cannot be opened as an RbDamaged:
   neither a group nor a dataset, and with no attributes. rb-lazy.js does the
   same with what its worker, which hears HDF5 as this does, says of a large
   file.
   ========================================================================== */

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

/**
 * Why something cannot be read, as what follows "it cannot be read: ", or "they".
 *
 * @param {Error|string|RbDamaged} error - What the read threw, or a damaged object
 * @returns {string}
 */
function whyUnread(error) {
  if (error instanceof RbDamaged) return 'the file is damaged there';
  const reason = hdf5Reason(error);
  const filter = /^required filter '(.*)' is not registered/.exec(reason);
  if (filter) return `the page cannot unpack this kind of compression${filter[1] ? ` (${filter[1]})` : ''}`;
  if (reason) return 'the file is damaged there';
  const text = String((error && error.message) || error || '');
  const network = /could not be read over the network: (.*)$/.exec(text);
  if (network) return /^HTTP/.test(network[1]) ? `the server answered ${network[1]}` : network[1];
  if (/could not be read from the disk: /.test(text)) return 'the file on the disk is no longer as it was when it was opened';
  return text || 'the reason is not known';
}

/** The same for a sentence of its own, with HDF5's own words after it: "They cannot be read: the file is damaged there. (HDF5 says: …)" */
function unreadText(start, error) {
  const reason = error instanceof RbDamaged ? error.why : hdf5Reason(error);
  return `${start}: ${whyUnread(error)}.${reason ? ` (HDF5 says: ${reason}.)` : ''}`;
}

/** An object that HDF5 cannot open: where it is, and why it cannot. */
class RbDamaged {
  constructor(path, error) {
    this.type = 'Damaged';
    this.path = path;
    this.attrs = {};
    this.why = hdf5Reason(error);
  }
}

/**
 * h5wasm's own `get`, for a file opened for reading or a group of one
 * (tellsDamage): what HDF5 cannot open comes as an RbDamaged, and a link that
 * leads out of the file, or nowhere, as h5wasm gives most of them.
 *
 * @this {Object} h5wasm File or Group
 * @param {string} name - A path, or a name in this group
 * @returns {Object|null}
 */
function getTellingDamage(name) {
  let failure;
  try {
    const found = window.h5wasm.Group.prototype.get.call(this, name);
    // (a dataset is opened by its metadata, which h5wasm keeps once read)
    if (found && found.type === 'Dataset') void found.metadata;
    return found && found.type === 'Group' ? tellsDamage(found) : found;
  } catch (e) {
    failure = e;
  }
  const path = rbLazyJoin(this.path, String(name));
  let external = null;
  try { external = this.get_external_link(path); } catch (e) { /* no such link */ }
  if (external && external.filename) return { type: 'ExternalLink', ...external };
  const target = softLinkTarget(this, path);
  return target && leadsNowhere(this, path, target) ? { type: 'BrokenSoftLink', target } : new RbDamaged(path, failure);
}

/**
 * h5wasm's own `keys`, for the same: as many names as HDF5 can list, and in
 * `unlisted` the error where they are not all (whyUnread), '' where they are.
 *
 * @this {Object} h5wasm File or Group
 * @returns {string[]}
 */
function keysTellingDamage() {
  this.unlisted = '';
  try {
    return window.h5wasm.Group.prototype.keys.call(this);
  } catch (e) {
    this.unlisted = String(e && e.message || e);
    return e.answer || [];
  }
}

/** A file opened for reading, or a group of one, made to tell what in it is damaged. */
function tellsDamage(group) {
  group.get = getTellingDamage;
  group.keys = keysTellingDamage;
  return group;
}

/**
 * Whether a group is at a path, for a walk over all that a file in memory
 * holds: asked of HDF5 with as little as that takes, where `get` opens each
 * dataset as well. What cannot be opened is none.
 *
 * @param {Object} group - h5wasm File or Group
 * @param {string} path
 * @returns {boolean}
 */
function isGroupAt(group, path) {
  try {
    return group.get_type(path) === window.h5wasm.Module.H5G_GROUP;
  } catch (e) {
    return false;
  }
}

/**
 * Why the attributes of an object cannot be read, '' where they can be. Asked
 * for all of a damaged list HDF5 gives none, without a word; asked for one by
 * its name it says what is wrong, where of a sound list it only has none of
 * that name.
 *
 * @param {Object} node - An object of a file in memory, or of a lazy one, whose worker has asked
 * @returns {string}
 */
function unreadAttributes(node) {
  if (!node || node.unreadAttrs !== undefined) return (node && node.unreadAttrs) || '';
  if (node.file_id === undefined || !window.h5wasm) return '';
  try {
    window.h5wasm.Module.get_attribute_metadata(node.file_id, node.path, ' ');
  } catch (e) {
    return hdf5Reason(e);
  }
  return '';
}


/* ==========================================================================
   ATTRIBUTES AND VALUES
   ========================================================================== */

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

/**
 * An attribute as a node's `attrs` holds it: h5wasm wraps the value in an
 * object and reads it when `.value` is asked for, which can throw; a lazy
 * file's are wrapped the same way (rbLazyAttrs).
 *
 * @param {*} attr - node.attrs[name]
 * @returns {*} The value
 */
function attrValue(attr) {
  return (attr && typeof attr === 'object' && 'value' in attr) ? withTexts(attr.value, attr.metadata) : attr;
}

/**
 * A dataset's values, those that are packed as the numbers they stand for
 * (unpackedValues, rb-scales.js).
 *
 * @param {Object} node - h5wasm Dataset, or one of a lazy file
 * @returns {*} A typed array, an array, a single value, or undefined
 */
function datasetValues(node) {
  return unpackedValues(node, storedValues(node));
}

/**
 * A dataset's values as they are stored, read once: `.value` reads the dataset
 * each time it is asked for, and a lazy file's answers from what it has
 * fetched. Undefined for a node that has none. May throw, as the read may.
 *
 * @param {Object} node - h5wasm Dataset, or one of a lazy file
 * @returns {*} A typed array, an array, a single value, or undefined
 */
function storedValues(node) {
  const { metadata } = node;
  if (metadata && metadata.type === 1 && metadata.size === 2) return halfFloatValues(node);
  const value = node.value;
  if (metadata && metadata.type === 5 && ArrayBuffer.isView(value)) return opaqueValues(value, metadata.size);
  if (typeof value !== 'undefined') return withTexts(value, metadata);
  return typeof node.toArray === 'function' ? node.toArray() : undefined;
}

/** Part of a dataset of numbers as it is stored: `ranges` has from where, to where and by what step in each of its dimensions. */
function storedPart(node, ranges) {
  const { metadata } = node;
  return metadata.type === 1 && metadata.size === 2 ? halfFloatValues(node, ranges) : node.slice(ranges);
}

/**
 * The values of a dataset of half-precision numbers (16 bits), which h5wasm
 * does not read: it is asked for them as whole numbers of 16 bits, and each
 * is put together here from its sign, exponent and fraction.
 *
 * @param {Object} node - h5wasm Dataset
 * @param {number[][]} [ranges] - For part of it (storedPart)
 * @returns {Float32Array|number|null} As `.value` gives the numbers of any other dataset
 */
function halfFloatValues(node, ranges) {
  const metadata = node.metadata;
  let bits;
  node._metadata = { ...metadata, type: 0, signed: false };
  try {
    bits = ranges ? node.slice(ranges) : node.value;
  } finally {
    node._metadata = metadata;
  }
  if (bits === null || bits === undefined) return bits;
  return typeof bits === 'number' ? halfNumber(bits) : Float32Array.from(bits, halfNumber);
}

/**
 * Read a single attribute value from an h5wasm node by name.
 *
 * @param {Object} node - h5wasm node (Dataset/Group) with attrs
 * @param {string} name - Attribute name
 * @returns {*} Attribute value, or undefined if not found / unreadable
 */
function getAttr(node, name) {
  try {
    if (!node || !node.attrs) return undefined;
    const attrObj = node.attrs[name];
    if (attrObj === undefined || attrObj === null) return undefined;
    return attrValue(attrObj);
  } catch (e) {
    return undefined;
  }
}

/**
 * The group a dataset or group is in, or null for an object at the root of its
 * file (or when it cannot be read).
 *
 * @param {Object} node - h5wasm node (Dataset/Group), or one of a lazy file
 * @returns {Object|null} The parent group
 */
function getParentNode(node) {
  try {
    const path = node && typeof node.path === 'string' ? node.path : '';
    const cut = path.lastIndexOf('/');
    if (cut <= 0) return null;
    const parentPath = path.slice(0, cut);
    // A lazy file has loaded the group of every node it has handed out (rb-lazy.js).
    const lazy = lazyStateOf(node);
    if (lazy) {
      const group = lazy.groups.get(parentPath);
      return group ? new RbLazyGroup(lazy, parentPath, group) : null;
    }
    for (const file of Object.values(loadedFiles)) {
      if (file && !lazyStateOf(file) && file.file_id === node.file_id) return FileService.get(file, parentPath);
    }
  } catch (e) { ignoreFailure('getParentNode', e); }
  return null;
}

/**
 * Read an attribute of a dataset, or else of the group it is in. Result files
 * store the attributes the datasets of a group share (time_dependent,
 * probabilistic, unit, columns, ...) on the group only; older ones on every
 * dataset as well. A group, a dataset at the root of a file, and a dataset
 * whose name starts with '_' (an index or a background source beside the
 * results, such as _phase) have only their own attributes.
 *
 * @param {Object} node - h5wasm node (Dataset/Group) with attrs
 * @param {string} name - Attribute name
 * @returns {*} Attribute value, or undefined if neither has it
 */
function getAttrOrGroup(node, name) {
  const value = getAttr(node, name);
  if (value !== undefined || !node || node.type !== 'Dataset') return value;
  if (String(node.path).slice(String(node.path).lastIndexOf('/') + 1).startsWith('_')) return value;
  return getAttr(getParentNode(node), name);
}

/**
 * Whether an attribute is one that says nothing of the values: what HDF5 and
 * NetCDF keep their scales in order with, or one whose name begins with "_",
 * by which whoever writes it says as much. (Not `_FillValue` and `_Unsigned`,
 * which say how the values are to be read.)
 *
 * @param {Object} node - h5wasm node (Dataset/Group) with attrs
 * @param {string} name
 * @returns {boolean}
 */
function isHiddenAttr(node, name) {
  if (name === '_FillValue' || name === '_Unsigned') return false;
  if (name.startsWith('_') || name === 'DIMENSION_LIST' || name === 'REFERENCE_LIST' || name === 'DIMENSION_LABELS') return true;
  return (name === 'CLASS' || name === 'NAME') && isScale(node);
}

/** Whether a dataset is a scale: what others lie along, which HDF5 marks so. */
function isScale(node) {
  return getAttr(node, 'CLASS') === 'DIMENSION_SCALE';
}

/**
 * A node's attributes as a plain object.
 *
 * @param {Object} node - h5wasm node (Dataset/Group) with attrs
 * @param {boolean} [hidden] - Those that say nothing of the values (isHiddenAttr), in place of the others
 * @returns {Object.<string, *>} Map of attribute name to value
 */
function getAllAttrs(node, hidden = false) {
  const out = {};
  try {
    if (!node || !node.attrs || typeof node.attrs !== 'object') return out;
    for (const attrName in node.attrs) {
      if (isHiddenAttr(node, attrName) !== hidden) continue;
      try {
        out[attrName] = attrValue(node.attrs[attrName]);
      } catch (err) {
        out[attrName] = `(cannot be read: ${whyUnread(err)})`;
      }
    }
  } catch (e) { ignoreFailure('getAllAttrs', e); }
  return out;
}

/* ==========================================================================
   THE FILES OPEN
   ========================================================================== */

/**
 * Close an h5wasm file and delete its copy from the WASM in-memory filesystem.
 *
 * Dropping the JavaScript reference alone frees nothing: the file contents stay
 * in the WASM heap and the HDF5 handle stays open, so loading and removing a
 * large file repeatedly exhausts the tab's memory.
 *
 * @param {Object} file
 * @param {string} fileKey - What it is, or was, called
 */
function closeHdf5File(file, fileKey) {
  /* h5wasm stores the MEMFS path in `filename`; `path` is the HDF5 group
     path ('/'), which must never be handed to unlink. */
  const internalPath = (typeof file.filename === 'string' && file.filename.startsWith('/') && file.filename !== '/')
    ? file.filename
    : null;
  try { file.close(); } catch (e) { kvotWarn('Could not close HDF5 file', fileKey, e); }
  try {
    if (internalPath && window.h5wasm && window.h5wasm.FS) window.h5wasm.FS.unlink(internalPath);
  } catch (e) { ignoreFailure('closeHdf5File', e); }
}

/** Close a file that is open, and let go of it. @param {string} fileKey - Key in loadedFiles */
function releaseLoadedFile(fileKey) {
  const file = loadedFiles[fileKey];
  if (!file) return;
  closeHdf5File(file, fileKey);
  delete loadedFiles[fileKey];
}

/*
  getEnabledFiles() calls this for every enabled file, and isIntersectMode() ->
  getTreeMode() -> getEnabledFiles() runs on almost every interaction — in union
  mode once per tree node. The root-key probe crosses into WASM each time, so a
  boolean mode check used to cost N HDF5 enumerations. A file object only goes
  stale when this code closes it, and releaseLoadedFile() removes it from
  loadedFiles at the same moment, so probing each object once is enough.
*/
const _probedFiles = new WeakSet();

/*
  Locating a tree node used to mean materialising every .tree-item into an array
  and filtering it. Done once that is merely wasteful; done inside a loop — over
  multi-selected datasets, or over the path segments of each of up to 50 search
  matches — it is quadratic in tree size. An attribute selector lets the browser
  do the lookup natively.
*/

/**
 * Escape a string for use inside a double-quoted CSS attribute value. A line
 * break ends a CSS string, so \n, \r and \f go in as hex escapes (\a and so
 * on, closed by a space): a group named with a line break in it, which HDF5
 * allows, made every selector for its row invalid, and the tree could not
 * open it (found 2026-09-30).
 *
 * @param {string} value
 * @returns {string}
 */
function cssAttrValue(value) {
  return String(value).replace(/[\\"\n\r\f]/g, c => (c === '\\' || c === '"' ? `\\${c}` : `\\${c.charCodeAt(0).toString(16)} `));
}

/**
 * Find one tree node by HDF5 path.
 *
 * @param {string} path - data-path value to match
 * @param {Object} [opts]
 * @param {string} [opts.fileKey] - Restrict to this data-file
 * @param {boolean} [opts.allowMissingFile] - Also accept nodes with no data-file
 * @param {string} [opts.extra] - Extra class selector, e.g. '.group'
 * @param {Element} [opts.root] - Container to search (defaults to #tree)
 * @returns {Element|null}
 */
function findTreeItem(path, opts = {}) {
  const root = opts.root || document.getElementById('tree');
  if (!root) return null;
  const base = `.tree-item${opts.extra || ''}[data-path="${cssAttrValue(path)}"]`;
  if (!opts.fileKey) return root.querySelector(base);
  const scoped = root.querySelector(`${base}[data-file="${cssAttrValue(opts.fileKey)}"]`);
  if (scoped || !opts.allowMissingFile) return scoped;
  return root.querySelector(`${base}:not([data-file])`);
}

/**
 * True when a tree node exists for this path, matching the file when given or
 * when the node carries no file attribute at all.
 *
 * @param {string} path
 * @param {string} fileKey
 * @returns {boolean}
 */
function hasTreeItemForPath(path, fileKey) {
  return !!findTreeItem(path, { fileKey, allowMissingFile: true });
}

/**
 * Get a loaded file object, or null if the reference is stale / missing.
 * Automatically cleans up stale entries from the global maps.
 *
 * @param {string} fileKey - Filename key in loadedFiles
 * @returns {Object|null} The h5wasm File object, or null
 */
function getFileOrNull(fileKey) {
  const file = loadedFiles[fileKey];
  if (!file) return null;
  if (_probedFiles.has(file)) return file;
  try {
    // Quick sanity check — attempt to access root keys
    if (typeof file.keys === 'function') file.keys();
    _probedFiles.add(file);
    return file;
  } catch (e) {
    kvotWarn(`Stale file reference for ${fileKey}, removing`);
    releaseLoadedFile(fileKey);
    delete fileStates[fileKey];
    delete loadedFileBuffers[fileKey];
    fileOrder = fileOrder.filter(k => k !== fileKey);
    return null;
  }
}

/**
 * Simple EventBus (pub/sub) for decoupling UI actions.
 * - synchronous delivery to preserve existing behavior expectations
 * - API: EventBus.on(name, fn), .off(name, fn), .emit(name, payload), .once(name, fn)
 */
window.EventBus = (function() {
  const _handlers = Object.create(null);
  return {
    on(name, fn) {
      if (!name || typeof fn !== 'function') return;
      (_handlers[name] = _handlers[name] || []).push(fn);
    },
    off(name, fn) {
      if (!name) return;
      if (!fn) { delete _handlers[name]; return; }
      const arr = _handlers[name];
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx !== -1) arr.splice(idx, 1);
    },
    once(name, fn) {
      const wrapper = function(payload) { fn(payload); EventBus.off(name, wrapper); };
      EventBus.on(name, wrapper);
    },
    emit(name, payload) {
      const arr = _handlers[name];
      if (!arr || !arr.length) return;
      // synchronous delivery
      for (let i = 0; i < arr.length; i++) {
        try { arr[i](payload); } catch (e) { console.error('EventBus handler error for', name, e); }
      }
    }
  };
})();


/**
 * Escape HTML special characters for safe rendering
 */
function escapeHtml(text) {
  /* One implementation, in resources/js/kvot-safe.js. */
  return kvotEscapeHtml(text);
}

/** Values of a kind HDF5 knows only the size of, which h5wasm gives byte after byte: each as its bytes, 0x01ff. */
function opaqueValues(bytes, size) {
  const out = [];
  for (let i = 0; i + size <= bytes.length; i += size) {
    out.push('0x' + Array.from(bytes.subarray(i, i + size), b => b.toString(16).padStart(2, '0')).join(''));
  }
  return out;
}

/**
 * Where the soft link at a path leads, or null where there is none: what is
 * there itself, or a hard link to it. Asked by the whole path, which h5wasm
 * looks up from the file's root whichever group it is asked of. (By its name
 * alone, a link in a group was not found, and a dataset of the name of a
 * link at the root was taken for one.)
 *
 * @param {Object} group - A group of the link's file
 * @param {string} path
 * @returns {string|null}
 */
function softLinkTarget(group, path) {
  if (!group || typeof group.get_link !== 'function') return null;
  try {
    return group.get_link(path) || null;
  } catch (e) { ignoreFailure('softLinkTarget', e); }
  return null;
}

/**
 * Whether a soft link leads to nothing. h5wasm says so itself of a target that
 * is missing from a group which is there; where that group is missing too it
 * takes the link for a group. Each on the way is asked for in the one before
 * it, which HDF5 answers without a complaint; what it cannot open is there.
 *
 * @param {Object} group - A group of the link's file, in memory (of a lazy one its reader has said so)
 * @param {string} path - The link's
 * @param {string} target - softLinkTarget's
 * @returns {boolean}
 */
function leadsNowhere(group, path, target) {
  const parts = rbLazyJoin(rbLazyDirname(path), target).split('/').filter(Boolean);
  const there = (at) => { try { return group.get_type(at) >= 0; } catch (e) { return true; } };
  return parts.some((_, i) => !there('/' + parts.slice(0, i + 1).join('/')));
}

/** How many groups deep a walk of a file goes at most: a hard link can lead back up without a sign of it. */
const GROUPS_DEEPEST = 64;

/**
 * Whether a walk through a file goes into a group it has come to. A soft
 * link may lead back to a group the walk is in, and a walk that followed it
 * there would come to the link again, and never be done.
 *
 * @param {Object} group - The group found
 * @param {string} path - Where it was found
 * @param {string[]} above - The groups the walk is in, the first of them where it began: each by where it really is
 * @returns {string[]|null} Those and this one, to go on with below it; null: not into it
 */
function walkInto(group, path, above) {
  const target = softLinkTarget(group, path) || path.slice(path.lastIndexOf('/') + 1);
  const place = rbLazyJoin(above[above.length - 1], target);
  return above.includes(place) || above.length > GROUPS_DEEPEST ? null : [...above, place];
}

/**
 * Detect if an HDF5 path is a soft link, external link, or broken soft link.
 * @param {Object} group - h5wasm Group or File object that has the path
 * @param {string} path - Absolute HDF5 path
 * @param {Object} [obj] - The object returned by group.get(key), if already fetched
 * @returns {Object|null} Link info or null if not a link
 */
function getLinkInfo(group, path, obj) {
  try {
    // don't treat the root "/" as a link
    if (!path || path === '/') return null;

    // explicit link object types first
    if (obj && String(obj.type) === 'BrokenSoftLink') {
      // normalize target to string when possible
      const t = obj.target;
      const targetStr = (typeof t === 'string') ? t
                        : (t instanceof Uint8Array ? new TextDecoder().decode(t) : (t?.toString?.() ?? '?'));
      return { type: 'broken', target: targetStr };
    }
    if (obj && String(obj.type) === 'ExternalLink') {
      return { type: 'external', filename: obj.filename || '?', obj_path: obj.obj_path || '?' };
    }

    const target = softLinkTarget(group, path);
    if (target) return { type: leadsNowhere(group, path, target) ? 'broken' : 'soft', target };
  } catch (e) { ignoreFailure('getLinkInfo', e); }
  return null;
}

/** A dataset's dimensions, 60×12; HDF5 has datasets of one value without any, and some that hold nothing at all. */
function shapeText(shape, times = '×') {
  if (shape === null) return 'empty';
  return shape && shape.length ? Array.from(shape).join(times) : 'scalar';
}

/**
 * Build a small link badge element for the tree view.
 * @param {Object} linkInfo - Link info from getLinkInfo()
 * @returns {HTMLElement|null} span element or null when no badge
 */
function buildLinkBadge(linkInfo) {
  if (!linkInfo) return null;
  let tooltip, cls;
  if (linkInfo.type === 'broken') {
    tooltip = 'Broken link → ' + linkInfo.target;
    cls = 'broken';
  } else if (linkInfo.type === 'external') {
    tooltip = 'External → ' + linkInfo.filename + ':' + linkInfo.obj_path;
    cls = 'external';
  } else {
    tooltip = 'Link → ' + linkInfo.target;
    cls = 'soft';
  }

  const span = document.createElement('span');
  span.className = 'link-badge ' + cls;
  span.title = tooltip;
  // static SVG icon (safe, not user-provided)
  span.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
  return span;
}

/* ==========================================================================
   ASKING THE READER

   In-page questions where the page used to call prompt() and confirm().
   Those block the whole tab and cannot be styled, and in a frame sandboxed
   without allow-modals they show nothing at all: prompt() returns null and
   confirm() false at once. A VS Code webview is such a frame, so there a
   preset could be neither saved nor deleted, with no sign of why.
   ========================================================================== */

/**
 * Ask for one line of text.
 *
 * @param {{title: string, label?: string, value?: string, okLabel?: string}} opts
 * @returns {Promise<string|null>} What was typed, or null if the reader cancelled
 */
function rbAskText(opts) {
  return rbAsk(Object.assign({}, opts, { input: true }));
}

/**
 * Ask a yes-or-no question.
 *
 * @param {{title: string, message?: string, okLabel?: string}} opts
 * @returns {Promise<boolean>} True for the OK button, false for anything else
 */
function rbAskConfirm(opts) {
  return rbAsk(Object.assign({}, opts, { input: false })).then(answer => answer !== null);
}

/**
 * Ask which of several things to take, a tick box each, with one more above
 * them that ticks or clears them all.
 *
 * @param {{title: string, message?: string, okLabel?: string, allLabel?: string,
 *   choices: Array<{label: string, detail?: string, checked?: boolean}>}} opts
 * @returns {Promise<number[]|null>} The positions ticked, in order, or null if
 *   the reader cancelled. OK is disabled while nothing is ticked.
 */
function rbAskChoices(opts) {
  return rbAsk(Object.assign({}, opts, { input: false }));
}

/**
 * The row of buttons under a dialog made here: Cancel, and the one that says yes.
 *
 * @param {string} okLabel
 * @param {string} [otherLabel] - Another answer, between the two
 * @returns {{buttons: HTMLElement, cancel: HTMLButtonElement, ok: HTMLButtonElement, other: HTMLButtonElement|null}}
 */
function rbDialogButtons(okLabel, otherLabel = '') {
  const buttons = document.createElement('div');
  buttons.className = 'url-dialog-buttons';
  const button = (cls, text) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `url-btn ${cls}`;
    b.textContent = text;
    buttons.append(b);
    return b;
  };
  const cancel = button('url-btn-cancel', 'Cancel');
  const other = otherLabel ? button('url-btn-cancel', otherLabel) : null;
  const ok = button('url-btn-load', okLabel);
  return { buttons, cancel, ok, other };
}

/** The control pressed last. Safari does not give the keyboard to a button that the mouse presses. */
let _pressedLast = null;
document.addEventListener('click', (event) => {
  _pressedLast = event.target instanceof Element ? event.target.closest('button, a[href], summary, [tabindex="0"]') : null;
}, true);

/** What a dialog that comes up is to give the keyboard back to: what has it, or what was pressed to have the dialog. @returns {Element|null} */
function keyboardHolder() {
  const at = document.activeElement;
  const pressed = _pressedLast && _pressedLast.isConnected && _pressedLast.getClientRects().length > 0;
  return pressed && (!at || at.contains(_pressedLast)) ? _pressedLast : at;
}

/**
 * The dialog behind rbAskText, rbAskConfirm and rbAskChoices, in the URL
 * dialog's styles. Everything in it is set as text, so a name taken from a
 * file cannot become markup here. Escape, Cancel and a click outside all mean no.
 *
 * @returns {Promise<string|true|number[]|null>} 'other' for the button otherLabel asks for
 */
function rbAsk({ title, message = '', label = '', value = '', okLabel = 'OK', otherLabel = '', input = false,
                 choices = null, allLabel = 'All' }) {
  return new Promise((resolve) => {
    const before = keyboardHolder();

    const overlay = document.createElement('div');
    overlay.className = 'url-dialog-overlay rb-ask';
    const dialog = document.createElement('div');
    dialog.className = 'url-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    const heading = document.createElement('h3');
    heading.textContent = title;
    dialog.appendChild(heading);
    if (message) {
      const p = document.createElement('p');
      p.textContent = message;
      dialog.appendChild(p);
    }
    let field = null;
    if (input) {
      field = document.createElement('input');
      field.type = 'text';
      field.className = 'url-input';
      field.autocomplete = 'off';
      field.value = value;
      field.placeholder = label;
      field.setAttribute('aria-label', label || title);
      dialog.appendChild(field);
    }
    let boxes = null;
    let all = null;
    if (Array.isArray(choices)) {
      // The sample-data dialog's list, a row per choice.
      const list = document.createElement('div');
      list.className = 'sample-data-list rb-ask-choices';
      const row = (text, detail, checked) => {
        const item = document.createElement('label');
        item.className = 'sample-data-item';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = !!checked;
        const words = document.createElement('span');
        words.className = 'rb-ask-choice';
        words.textContent = text;
        if (detail) {
          const small = document.createElement('span');
          small.className = 'rb-ask-detail';
          small.textContent = detail;
          words.appendChild(small);
        }
        item.append(box, words);
        list.appendChild(item);
        return box;
      };
      all = row(allLabel, '', false);
      all.closest('.sample-data-item').classList.add('rb-ask-all');
      boxes = choices.map(c => row(String(c.label ?? ''), c.detail ? String(c.detail) : '', c.checked));
      dialog.appendChild(list);
    }
    const { buttons, cancel, ok, other } = rbDialogButtons(okLabel, otherLabel);
    dialog.appendChild(buttons);
    overlay.appendChild(dialog);

    const finish = (answer) => {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      if (before && typeof before.focus === 'function' && document.contains(before)) before.focus();
      resolve(answer);
    };
    /*
      Captured on the document, and stopped there: the preset manager closes
      itself on an Escape that reaches the document, and this dialog opens on
      top of it. Enter is taken only in the text field; on a button it is the
      button's own click, so Enter on Cancel still cancels.
    */
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
      } else if (e.key === 'Enter' && field && e.target === field) {
        e.preventDefault();
        e.stopPropagation();
        finish(field.value);
      } else if (e.key === 'Tab') {
        e.stopPropagation();
        keepTabIn(e, dialog);
      }
    };
    cancel.addEventListener('click', () => finish(null));
    if (other) other.addEventListener('click', () => finish('other'));
    const picked = () => (boxes ? boxes.map((b, i) => (b.checked ? i : -1)).filter(i => i >= 0) : null);
    if (boxes) {
      // The box above the rest says whether all are ticked, and sets them all.
      const sync = () => {
        const n = picked().length;
        all.checked = n === boxes.length;
        all.indeterminate = n > 0 && n < boxes.length;
        ok.disabled = n === 0;
      };
      all.addEventListener('change', () => {
        boxes.forEach(b => { b.checked = all.checked; });
        sync();
      });
      boxes.forEach(b => b.addEventListener('change', sync));
      sync();
    }
    ok.addEventListener('click', () => finish(boxes ? picked() : field ? field.value : true));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) finish(null); });
    document.addEventListener('keydown', onKey, true);

    document.body.appendChild(overlay);
    if (field) {
      field.focus();
      field.select();
    } else {
      ok.focus();
    }
  });
}


/* ==========================================================================
   THE PAGE'S DIALOGS

   Those written in rb.html: a file by its address, Google Drive, the sample
   data, the VS Code extension, the chart's Python. While one is up the
   keyboard stays in it; Escape or a click on the page behind closes the one
   on top, and the keyboard goes back to what had it.
   ========================================================================== */

/** The dialogs up, the one on top last: each with its way out and what had the focus before it. */
const _dialogsUp = [];

/**
 * @param {HTMLElement} dialog - The overlay (.url-dialog-overlay)
 * @param {Function} close - The dialog's own way out, which calls putDialogAway
 * @param {HTMLElement|null} [focus] - What takes the keyboard; none: the dialog itself
 */
function putDialogUp(dialog, close, focus = null) {
  if (!_dialogsUp.some(d => d.dialog === dialog)) _dialogsUp.push({ dialog, close, before: keyboardHolder() });
  dialog.style.display = '';
  const box = dialog.querySelector('.url-dialog');
  if (box && !box.hasAttribute('tabindex')) box.tabIndex = -1;
  const to = focus || box;
  if (to) to.focus();
}

/** @param {HTMLElement} dialog - One that putDialogUp showed; put away already, it stays so */
function putDialogAway(dialog) {
  const at = _dialogsUp.findIndex(d => d.dialog === dialog);
  // (the keyboard may have gone on by itself, to a chart that was drawn meanwhile)
  const here = document.activeElement;
  const held = !here || here === document.body || dialog.contains(here);
  dialog.style.display = 'none';
  if (at < 0) return;
  const [{ before }] = _dialogsUp.splice(at, 1);
  if (!held) return;
  const seen = (el) => el && el !== document.body && el.isConnected && el.getClientRects().length > 0;
  const back = seen(before) ? before : document.getElementById('rbOpen');
  if (back) back.focus();
}

/**
 * Tab at the last control of a dialog goes to its first, and Shift+Tab at
 * the first to its last, so that the keyboard does not leave for the page
 * under it.
 *
 * @param {KeyboardEvent} e
 * @param {HTMLElement} dialog
 */
function keepTabIn(e, dialog) {
  if (e.key !== 'Tab') return;
  // (what is in a folded <details> has a place on the page, and takes no keyboard)
  const seen = (el) => el.getClientRects().length > 0 && (!el.checkVisibility || el.checkVisibility());
  const stops = [...dialog.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex="0"]')]
    .filter(el => !el.disabled && seen(el));
  if (!stops.length) { e.preventDefault(); return; }
  const at = stops.indexOf(document.activeElement);
  const last = stops.length - 1;
  if (e.shiftKey ? at > 0 : at >= 0 && at < last) return;
  e.preventDefault();
  stops[e.shiftKey ? last : 0].focus();
}

document.addEventListener('keydown', (e) => {
  const top = _dialogsUp[_dialogsUp.length - 1];
  if (!top) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    top.close();
  } else {
    keepTabIn(e, top.dialog);
  }
});
document.addEventListener('click', (e) => {
  const up = _dialogsUp.find(d => d.dialog === e.target);
  if (up) up.close();
});

/** Whether the computer is a Mac, or an iPad or iPhone, whose keys have other names than the rest. */
const MAC_KEYS = /^(Mac|iP)/.test(navigator.platform);

/**
 * One of the stylesheet's icons (.rb-ico), which a screen reader passes over.
 *
 * @param {string} name - 'download', 'copy', 'link', …
 * @returns {HTMLElement}
 */
function pageIcon(name) {
  const icon = document.createElement('span');
  icon.className = `rb-ico rb-ico-${name}`;
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

/* ==========================================================================
   A MENU AT A POINT

   The menu a right-click opens, in the tree (rb-smui.js) and on the chart
   (rb-export.js): a line that names what it is about, then what can be done
   with it. Arrow keys move, Enter chooses, Escape closes and gives the focus
   back, and a press anywhere else closes it. One at a time.
   ========================================================================== */

let _rbMenuOpen = null;

/**
 * Close the menu, if one is open.
 *
 * @param {boolean} [returnFocus] - Give the focus back to what the menu was opened from
 */
function closeMenuAt(returnFocus = false) {
  const open = _rbMenuOpen;
  if (!open) return;
  _rbMenuOpen = null;
  open.cleanup();
  open.menu.remove();
  if (returnFocus && open.back && open.back.isConnected && typeof open.back.focus === 'function') open.back.focus();
}

/**
 * Open a menu at a point of the window, kept inside it.
 *
 * @param {Object} o
 * @param {string} o.label - What the menu is, for assistive technology
 * @param {string} o.head - Its first line: what it is about
 * @param {Array<{text: string, title?: string, action: Function}|null>} o.items -
 *   What can be done; null draws a line between two parts
 * @param {number} o.x
 * @param {number} o.y
 * @param {number|null} [o.right] - Where its right edge is to be, in place of its left at x
 * @param {Element|null} [o.back] - What takes the focus when Escape closes it:
 *   a button with aria-haspopup also says that it is open, and shuts it when it is pressed again
 * @param {Element|null} [o.over] - What it was opened over: scrolled, it closes the menu
 * @returns {HTMLElement} The menu
 */
function openMenuAt({ label, head, items, x, y, right = null, back = null, over = null }) {
  closeMenuAt();
  const button = back && back.getAttribute('aria-haspopup') ? back : null;
  const menu = document.createElement('div');
  menu.className = 'rb-tree-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', label);
  const headEl = document.createElement('div');
  headEl.className = 'rb-tree-menu-head';
  headEl.textContent = head;
  menu.appendChild(headEl);
  const buttons = [];
  for (const it of items) {
    if (!it) {
      const sep = document.createElement('div');
      sep.className = 'rb-tree-menu-sep';
      sep.setAttribute('role', 'separator');
      menu.appendChild(sep);
      continue;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rb-tree-menu-item';
    b.setAttribute('role', 'menuitem');
    b.textContent = it.text;
    if (it.title) b.title = it.title;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMenuAt(!!button);
      it.action();
    });
    menu.appendChild(b);
    buttons.push(b);
  }
  document.body.appendChild(menu);

  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(right === null ? x : right - r.width, window.innerWidth - r.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - r.height - 4))}px`;

  const onKey = (e) => {
    const at = buttons.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenuAt(true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      buttons[(at + step + buttons.length) % buttons.length].focus();
    } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); buttons[e.key === 'Home' ? 0 : buttons.length - 1].focus(); }
    else if (e.key === 'Tab') closeMenuAt();
  };
  const onDown = (e) => { if (!menu.contains(e.target) && !(button && button.contains(e.target))) closeMenuAt(); };
  const onAway = () => closeMenuAt();
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onDown, true);
  window.addEventListener('resize', onAway);
  window.addEventListener('blur', onAway);
  if (over) over.addEventListener('scroll', onAway, { passive: true });
  _rbMenuOpen = {
    menu, back,
    cleanup() {
      if (button) button.setAttribute('aria-expanded', 'false');
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', onAway);
      window.removeEventListener('blur', onAway);
      if (over) over.removeEventListener('scroll', onAway);
    },
  };
  if (button) button.setAttribute('aria-expanded', 'true');
  if (buttons.length) buttons[0].focus();
  return menu;
}

/**
 * Put a text on the clipboard. Where the page has not the clipboard's
 * permission (an old browser, some frames), by the selection's copy.
 *
 * @param {string} text
 * @returns {Promise<boolean>} Whether it is there
 */
async function rbCopyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(area);
      area.select();
      const ok = !!(document.execCommand && document.execCommand('copy'));
      area.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }
}

/** How long the page says that something is done, in ms. */
const SAID_FOR_MS = 2600;
let _saidTimer = 0;

/** Say that something is done, for a moment, at the foot of the window: what shows nowhere else, such as what a menu has copied. */
function sayBriefly(text) {
  let line = document.getElementById('rbSaid');
  if (!line) {
    line = _el('div', 'rb-undo rb-said');
    line.id = 'rbSaid';
    line.setAttribute('role', 'status');
    document.body.appendChild(line);
  }
  clearTimeout(_saidTimer);
  // (a screen reader tells what comes to a line that is there)
  setTimeout(() => { line.textContent = text; });
  _saidTimer = setTimeout(() => { line.textContent = ''; }, SAID_FOR_MS);
}

/** Copy a text for a menu, which is gone by then, and say so. @param {string} what - What it is, as a sentence begins */
async function copyAndSay(text, what) {
  sayBriefly(`${what} ${await rbCopyText(text) ? 'is copied' : 'could not be copied'}.`);
}

/* ==========================================================================
   THE PAGE
   ========================================================================== */

/** Whether the page is in its dark theme. */
function isDarkTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

/** The pauses that wait for a turn of the browser's queue, and what calls them on, one message each. */
const _turns = { channel: null, waiting: [] };

/**
 * The next turn of the browser's queue, by a message: not held back as a
 * timer is in a page out of view.
 *
 * @returns {Promise<void>}
 */
function nextTurn() {
  if (!_turns.channel) {
    _turns.channel = new MessageChannel();
    _turns.channel.port1.onmessage = () => _turns.waiting.shift()();
  }
  return new Promise(resolve => {
    _turns.waiting.push(resolve);
    _turns.channel.port2.postMessage(null);
  });
}

/**
 * A pause in long work, for the browser to paint and to hear the reader.
 *
 * Out of view, a page is given no frames, and its timers come once a second
 * at best and after a while once a minute: a file being opened, a search and
 * a chart that paused by them all but stopped when the reader turned to
 * another tab. Nothing is painted there either, so the pause is then one turn
 * of the queue and no more, and one begun in view ends as the page goes out
 * of it.
 *
 * @param {number} ms - How long, while the page is in view
 * @param {boolean} [orFrame] - No longer than to the next frame. (None comes
 *     to a page whose display has gone to sleep: `ms` is then the end of it.)
 * @returns {Promise<void>}
 */
function pause(ms, orFrame = false) {
  if (document.hidden) return nextTurn();
  return new Promise(resolve => {
    const over = () => {
      document.removeEventListener('visibilitychange', over);
      resolve();
    };
    document.addEventListener('visibilitychange', over);
    setTimeout(over, ms);
    if (orFrame) requestAnimationFrame(over);
  });
}

/** How long yieldForPaint waits for a frame: far longer than a frame takes. */
const PAINT_FRAME_WAIT_MS = 250;

/**
 * Let the browser paint before a step that blocks the main thread.
 *
 * Writing a large buffer into the h5wasm filesystem holds the thread long
 * enough that a ticker shown immediately beforehand never appeared — the DOM
 * was updated but no frame was produced. Two yields: one for the frame, one
 * for the task queue behind it.
 *
 * @returns {Promise<void>}
 */
async function yieldForPaint() {
  await pause(PAINT_FRAME_WAIT_MS, true);
  await pause(0);
}

/**
 * A pause in long work for the page to show how far it has come.
 *
 * @returns {Promise<void>}
 */
function yieldForFrame() {
  return pause(50, true);
}

/**
 * Hand the reader a file to save, through a link clicked for them. The
 * address made for a blob is given up a second later: at once is too soon
 * for a browser that has not yet begun to read it.
 *
 * @param {Blob|string} what - The file's content, or an address that holds it (a data: URL)
 * @param {string} name - The name it is saved under
 */
function saveFileAs(what, name) {
  const url = typeof what === 'string' ? what : URL.createObjectURL(what);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof what !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * What writes workbooks (xlsxwrite.js), once it can: a workbook is a zip
 * file, and JSZip, which that script looked for as it was loaded, comes from
 * another server on its own (rb-libs.js).
 *
 * @returns {Promise<Function>} The class XlsxWriter
 */
async function workbookWriter() {
  if (!window.xlsxReady || !window.XlsxWriter) throw new Error('what writes Excel files (xlsxwrite.js) is not there: reload the page');
  // (its own variable, which the scripts of a page share)
  JSZip = await waitForLibrary('jszip');
  return window.XlsxWriter;
}

/** What a cell of Excel's holds of a text. */
const EXCEL_TEXT_MAX = 32767;

/**
 * Write a cell of a workbook. Text goes as text: a name or an attribute that
 * begins with "=" would else be a formula, which a file from anywhere could
 * have Excel work out. And it goes without what Excel takes for damage to the
 * whole workbook: characters that XML has none of, and more than a cell holds.
 * Infinity is text too: a cell has no such number, and xlsxwrite.js would
 * write the greatest it has in its place.
 *
 * @param {Object} xlsx - The XlsxWriter workbook
 * @param {number} row
 * @param {number} col
 * @param {*} value
 * @param {Object|null} format
 * @param {string} sheet
 */
function writeCell(xlsx, row, col, value, format, sheet) {
  if (value === Infinity || value === -Infinity) value = String(value);
  if (typeof value !== 'string') {
    xlsx.write(row, col, value, format, sheet);
    return;
  }
  const text = (value.toWellFormed ? value.toWellFormed() : value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  xlsx.writeString(row, col, text.length > EXCEL_TEXT_MAX ? `${text.slice(0, EXCEL_TEXT_MAX - 1)}\u2026` : text, format, sheet);
}

/* ==========================================================================
   TEXT
   ========================================================================== */

/**
 * The ending of a name of a file the page opens: HDF5, under any of the names
 * programs give it, an Ecolego assessment, a MATLAB MAT-file or figure,
 * NetCDF, NumPy's arrays, a table, JSON or XML, also packed (ingestFileBuffer).
 */
const RB_FILE_ENDING = /(?:\.(?:h5|hdf5?|he5|hdf|h5ad|h5mu|loom|nxs|keras|nc|nc4|cdf|netcdf|eas|mat|fig|npy|npz|csv|tsv|tab|dat|txt|json|jsonc|geojson|xml)(?:\.gz)?|\.zip)$/i;

/**
 * A file's name without the ending that says what kind of file it is: what
 * tells two files apart in a legend or a label.
 *
 * @param {string} name
 * @returns {string}
 */
function fileStem(name) {
  return String(name).replace(RB_FILE_ENDING, '');
}

/**
 * A name for a file to be saved, of the names of what is in it: letters and
 * digits of any language, '_' for what a file's name cannot have or had better
 * not, and no longer than a folder shows.
 *
 * @param {string[]} parts
 * @returns {string}
 */
function fileNameOf(parts) {
  return parts.filter(Boolean).join('_').replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/_{2,}/g, '_')
    .replace(/^[._]+/, '').slice(0, 80).replace(/[._]+$/, '') || 'chart';
}

/**
 * Escape value for CSV export (handle commas, quotes, newlines)
 */
function escapeCSV(value) {
  if (value === null || value === undefined) {
    return '';
  }
  
  const str = String(value);
  
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  
  return str;
}

/**
 * A number as somebody types it: with a decimal comma or a point, a minus of
 * either kind, and spaces between its thousands. NaN for anything else, and
 * for 1,400, which is one number with a decimal comma and another without.
 *
 * @param {string} text
 * @returns {number}
 */
function typedNumber(text) {
  const s = String(text).replace(/\s+/g, '').replace(/^[−–]/, '-').replace(/([eE])[−–]/, '$1-');
  if (s === '') return NaN;
  if (!s.includes(',')) return Number(s);
  return /^-?[1-9]\d{0,2},\d{3}$/.test(s) || !/^[^,.]*,[^,.]*$/.test(s) ? NaN : Number(s.replace(',', '.'));
}

/** What the letter of a number's type stands for, as h5wasm gives it (the letters of Python's struct module), and its bits. */
const NUMBER_TYPES = {
  e: ['Float', 16], f: ['Float', 32], d: ['Float', 64],
  b: ['Integer', 8], h: ['Integer', 16], i: ['Integer', 32], q: ['Integer', 64],
  B: ['Unsigned integer', 8], H: ['Unsigned integer', 16], I: ['Unsigned integer', 32], Q: ['Unsigned integer', 64]
};
/** The same for a letter with a number of bytes after it, as numpy writes them (f8, i4). */
const SIZED_NUMBER_TYPES = { f: 'Float', i: 'Integer', u: 'Unsigned integer', c: 'Complex' };
/** The kinds of data h5wasm has no letter for, by HDF5's number of the kind (H5T_class_t). */
const OTHER_TYPES = { 2: 'Time', 4: 'Bit field', 5: 'Opaque', 9: 'List', 10: 'Array' };
/** Members of a compound, and names of an enumeration, written out in full; more are "…". */
const TYPE_PARTS_SHOWN = 8;

/**
 * The names an enumeration gives its numbers, in the numbers' order, or null
 * for a dataset of any other kind. h5py keeps booleans as one: FALSE and TRUE.
 *
 * @param {Object|null} metadata - A dataset's metadata, as h5wasm gives it
 * @returns {Map<number, string>|null}
 */
function enumNames(metadata) {
  const members = metadata && metadata.type === 8 && metadata.enum_type ? metadata.enum_type.members : null;
  if (!members || typeof members !== 'object') return null;
  return new Map(Object.entries(members).map(([name, n]) => [Number(n), name]).sort((a, b) => a[0] - b[0]));
}

/**
 * A dataset's type in words: Float, Integer, String, Compound. In full, with
 * what the word leaves out: how many bits a number has or bytes a string,
 * the members of a compound, the names of an enumeration.
 *
 * @param {string|Array} dtype - As h5wasm gives it: '<d', 'S5', or a list of a compound's members
 * @param {Object|null} [metadata] - The dataset's, for the kinds that have no dtype of their own
 * @param {boolean} [full]
 * @returns {string}
 */
function formatDataType(dtype, metadata = null, full = false) {
  if (!dtype) return 'unknown';
  if (typeof dtype === 'object' && !Array.isArray(dtype)) return dtype.name ? formatDataType(dtype.name, metadata, full) : 'unknown';
  const listed = (parts) => parts.slice(0, TYPE_PARTS_SHOWN).join(', ') + (parts.length > TYPE_PARTS_SHOWN ? ', …' : '');

  if (Array.isArray(dtype)) {
    // A compound's members, [name, type] each; else an array type, its elements' type and shape
    if (!dtype.every(m => Array.isArray(m) && typeof m[0] === 'string' && m.length > 1)) return 'Array';
    return full ? `Compound (${listed(dtype.map(([name, type]) => `${name}: ${formatDataType(type)}`))})` : 'Compound';
  }

  const name = String(dtype).replace(/^[<>|=]/, '');
  // (`stored`: whole numbers of a size that h5wasm has no letter for, readableType; and of floating-point ones it says "undefined")
  const { type, size, signed, stored } = metadata || {};
  const [kind, bits] = NUMBER_TYPES[name] || (stored && type !== 8 ? [signed ? 'Integer' : 'Unsigned integer'] : name === 'undefined' ? ['Float', size * 8] : []);
  if (kind) return full && (stored || bits) ? `${kind} (${stored ? stored * 8 : bits}-bit)` : kind;
  const sized = /^([a-zA-Z])(\d+)$/.exec(name);
  if (sized && SIZED_NUMBER_TYPES[sized[1]]) {
    return full ? `${SIZED_NUMBER_TYPES[sized[1]]} (${Number(sized[2]) * 8}-bit)` : SIZED_NUMBER_TYPES[sized[1]];
  }
  // Text: of up to so many bytes, or of any length
  if (/^[ASaU]\d*$/.test(name)) {
    if (!full) return 'String';
    return sized ? `String (${sized[2]} byte${sized[2] === '1' ? '' : 's'})` : 'String (of any length)';
  }
  const names = enumNames(metadata);
  if (names) {
    const list = [...names.values()];
    if (list.length === 2 && names.get(0) === 'FALSE' && names.get(1) === 'TRUE') return 'Boolean';
    return full ? `Enum (${listed(list)})` : 'Enum';
  }
  if (metadata && OTHER_TYPES[metadata.type]) return OTHER_TYPES[metadata.type];
  return name;
}

/**
 * Whether an attribute says yes: a 1 of any type (the 1 that Python writes is
 * a 64-bit integer, a BigInt here) or the word true; by itself, or in an
 * array of one, which is how MATLAB writes it.
 *
 * @param {*} value - The attribute's value
 * @returns {boolean}
 */
function isTruthyAttribute(value) {
  if (value && typeof value === 'object' && value.length === 1) return isTruthyAttribute(value[0]);
  return value === true || value === 1 || value === 1n || (typeof value === 'string' && value.toLowerCase() === 'true');
}

