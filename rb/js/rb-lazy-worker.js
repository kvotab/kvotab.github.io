/* ==========================================================================
   RB LAZY WORKER — a large local HDF5 file read from disk a piece at a time
   --------------------------------------------------------------------------
   The Data Browser reads a file it is given into memory whole, twice over
   (its own bytes, and h5wasm's copy), which is why it stopped at 1 GB. A file
   the reader picks from disk does not have to be read that way. Here h5wasm
   opens it through Emscripten's WORKERFS, which reads the File object with
   FileReaderSync -- only possible in a worker -- at the offsets HDF5 asks for,
   so a 2.4 GB file opens in milliseconds and only what is looked at is read.
   This is how the HDF Group's myHDF5 (H5Web's H5WasmLocalFileProvider) reads
   local files; see rb-lazy.js for the page's side.

   One thing is added to that. HDF5 reads its metadata a few hundred bytes at
   a time, and through WORKERFS every read is a FileReaderSync call of its own:
   listing the 52 000 objects of a file of small datasets took 21 s. Reads go
   through a cache of 1 MB blocks instead, and the same listing takes 0.3 s,
   about what it takes with the whole file in memory.

   The answers are h5wasm's own: every entity is got with File.get, every
   attribute value with Attribute.value, every dataset value with
   Dataset.value, exactly as the page does for a file in memory.

   A file can also be read over the network, a piece at a time, as the Data
   Browser reads a large file from the reader's Google Drive (rb-drive.js):
   the page gives its address, its size and the headers that carry the
   reader's access to it, and each block is a request for that range of its
   bytes. The request is synchronous, as a read from disk is here -- HDF5
   reads synchronously, and a worker may wait -- and the headers are sent to
   that address and to no other.
   ========================================================================== */

'use strict';

/*
  h5wasm, pinned as the page's <script> tag pins it. importScripts cannot
  check a hash, so the bytes are fetched with `integrity` -- the browser
  refuses anything but this build -- and run from those bytes. The second
  server has the same file, for when the first cannot be reached (rb-libs.js).
*/
const H5WASM_URL = 'https://cdn.jsdelivr.net/npm/h5wasm@0.10.3/dist/iife/h5wasm.js';
const H5WASM_ELSEWHERE = 'https://unpkg.com/h5wasm@0.10.3/dist/iife/h5wasm.js';
const H5WASM_INTEGRITY = 'sha384-aTwh/FuQtcJd8ZKNGmoaUAXO8xDHXruMNlIXSL5FcavrkZ17sYyYy+oosr/yDsnf';

async function loadH5wasm() {
  const from = async (address) => {
    const answer = await fetch(address, { integrity: H5WASM_INTEGRITY });
    if (!answer.ok) throw new Error(`h5wasm: HTTP ${answer.status}`);
    return answer;
  };
  const response = await from(H5WASM_URL).catch(() => from(H5WASM_ELSEWHERE));
  const url = URL.createObjectURL(await response.blob());
  try {
    importScripts(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  return self.h5wasm;
}

/** The block cache: HDF5's reads are served from these, a few thousand to a block. */
const BLOCK = 1 << 20;
/** As many blocks as fit in this, least recently used dropped first. */
const KEEP_BYTES = 64 * BLOCK;
/** A read larger than this -- a dataset's values -- goes straight to the file. */
const DIRECT = 4 * BLOCK;

/*
  A read can fail that has nothing to do with what is in the file: a request
  over the network, or a file on the disk that has been changed, moved or
  removed since it was picked, of which a browser reads nothing more. It is an
  I/O error to HDF5 (EIO, WASI's number for it, which is Emscripten's): HDF5
  then fails the read as it would one from a damaged disk, and unwinds as it
  should, where a JavaScript exception thrown through it would leave it half
  way. Why it failed is kept here and is what the page is told.
*/
const EIO = 29;
let readFailure = '';

function failRead(why) {
  readFailure = why;
  throw new FS.ErrnoError(EIO);
}

/** What the page is told of a failure: the read's, when one failed under it. */
function failureMessage(e) {
  return readFailure || String(e && e.message || e);
}

/** Bytes [start, end) of a file on the disk. */
function readDisk(reader, file, start, end) {
  let bytes = null;
  try { bytes = new Uint8Array(reader.readAsArrayBuffer(file.slice(start, end))); } catch (e) { failRead(`could not be read from the disk: ${e && e.name || e}`); }
  if (bytes.length !== end - start) failRead(`could not be read from the disk: ${bytes.length} bytes came where ${end - start} were asked for`);
  return bytes;
}

/*
  Over the network every block missed is a round trip, so blocks are fetched
  differently there. Opening a file lists all its paths, and HDF5 reads every
  object's header to do it: in a file written a group at a time those headers
  are spread through the file, between the data, and HDF5 goes back and forth
  between a group's own records and its members' headers.

    REMOTE_BLOCK  smaller blocks: a header is a few hundred bytes, and with the
                  datasets large, a block of a megabyte is mostly their data.
    REMOTE_RUNS   the runs of misses followed at once. A miss on the block
                  just after a run fetched doubles how many blocks its next
                  request brings, up to REMOTE_AHEAD; any other miss asks for
                  one block and starts a run of its own.
    REMOTE_DIRECT a read larger than this -- a dataset's values -- is one
                  request of its own, past the cache.

  Measured on two files, 100 ms added to every request. 103 MB of 2000
  datasets of 50 KB, its headers every 50 KB: opening it fetched all of it
  whatever the blocks (102 requests one megabyte at a time, 571 with blocks of
  128 KB and one run, 52 with eight runs). 404 MB of 100 datasets of 4 MB:
  18 MB in 103 requests with these settings, against 111 MB in 105 with
  blocks of a megabyte, and then each dataset's values in one request. So the
  bytes are what the file's layout makes them, and the requests are kept to
  about one per stretch of headers.
*/
const REMOTE_BLOCK = 1 << 17;
const REMOTE_AHEAD = 64;
const REMOTE_RUNS = 8;
const REMOTE_DIRECT = 1 << 20;

/** Why a request failed, in a few words: its status and, from a JSON error body, its reason. */
function remoteReason(xhr) {
  let reason = '';
  try {
    const body = JSON.parse(new TextDecoder().decode(xhr.response).slice(0, 20000));
    const error = body && body.error;
    if (error && Array.isArray(error.errors) && error.errors[0]) reason = String(error.errors[0].reason || '');
  } catch (_) { /* not JSON: the status says it */ }
  return `HTTP ${xhr.status}${reason ? ` (${reason})` : ''}`;
}

/**
 * Bytes [start, end) of a file read over the network, in one request for
 * that range, sent with the headers the page gave for this file and no other.
 */
function readRemote(remote, start, end) {
  const xhr = new XMLHttpRequest();
  xhr.open('GET', remote.url, false);
  xhr.responseType = 'arraybuffer';
  for (const [name, value] of Object.entries(remote.headers || {})) xhr.setRequestHeader(name, value);
  xhr.setRequestHeader('Range', `bytes=${start}-${end - 1}`);
  const fail = (why) => failRead(`could not be read over the network: ${why}`);
  try { xhr.send(); } catch (e) { fail('the connection failed'); }
  // 206 for the range; a 200 only when the range was the whole file.
  if (xhr.status === 206 || (xhr.status === 200 && start === 0 && end >= remote.size)) {
    const bytes = new Uint8Array(xhr.response);
    if (bytes.length === end - start) return bytes;
    fail(`${bytes.length} bytes came where ${end - start} were asked for`);
  }
  return fail(remoteReason(xhr));
}

/*
  Compression filters h5wasm has no decoder for, and the plugin that has one.
  The same table as rb-lazy.js (a worker cannot share the page's scripts); the
  plugins are h5wasm-plugins, the set myHDF5 loads. deflate, shuffle,
  fletcher32, szip, nbit and scale-offset are built in.
*/
const PLUGIN_BY_FILTER = {
  307: 'bz2', 32000: 'lzf', 32001: 'blosc', 32004: 'lz4', 32008: 'bshuf', 32013: 'zfp',
  32015: 'zstd', 32019: 'jpeg', 32022: 'bitgroom', 32023: 'bitround', 32026: 'blosc2'
};
const PLUGIN_BASE = 'https://cdn.jsdelivr.net/npm/h5wasm-plugins@0.3.0/plugins/';
const PLUGIN_DIR = '/plugins';

/* Compiled code that runs here, so taken only as these bytes: see rb-lazy.js. */
const PLUGIN_INTEGRITY = {
  bitgroom: 'sha384-gNVA0b4+QaFu+OqRBa6z9MSwYKsg+8aE2to15a+f6kmegamiV/gEJ3GyQXFf3P4Q',
  bitround: 'sha384-jOdazp5y+urUPmu+cRMJI+AxtCaJOH/A53ifSZe7h2SM7jPn9z+DCQjn7pczLOfq',
  blosc: 'sha384-wStCBpJ6TXigvLRdS025mvqHzK/bWK0+I/xVf1YY+/DOZGvYHmKsEZext0ZmTIrd',
  blosc2: 'sha384-Qk31oU1SEUrFCOuzUfD3xMxQTBGb0Rob7AYOZItYgaiBVJO5ShQripoqu/NySi1N',
  bshuf: 'sha384-ujAH1xIbo/qv/A10zkYe1rCobTu2vAxLGG9hLxxmhCSV5NZkOcF+SHuyBNZd48TN',
  bz2: 'sha384-4fmIBQ1G5JPoReqrAkX4brSLR7JfRsL1G1GWYkVQojVCAYdi2G08VquHo4E+Kpff',
  jpeg: 'sha384-5MaIx7yJfKrt2qIC6lTrwQpM7qJeO9wXu0AKwI3z1E2L/DFnnX6pW9EsnUuXL6cX',
  lz4: 'sha384-LA4TWzTbFqq/OCPETk+C/hoAzE323YWP3qYhVWkg7WTwn5zLqGvPQZH/IqOOQy+q',
  lzf: 'sha384-o9C1ZWqHrVZCHNETc8YTW7D/9J2vSpUXkiBBGsU6nznl4qNYXk6gr9mnyFEz+PTQ',
  zfp: 'sha384-A7oBFcSbwTKy3wdnMAEyHSNy1/gEjXOYL/8Sgj6Bwjvlx+LgeGmtc7XHan0ARdpR',
  zstd: 'sha384-lATu8NneZ295vv50ikKrsmgFwKFv+xy+H3BlMk4HZU6x+uwhk5OudWcavmXFuUQD'
};

let Module = null;
let FS = null;
let mountRoot = null;

const ready = (async () => {
  const lib = await loadH5wasm();
  const m = await lib.ready;
  Module = m.Module || m;
  FS = lib.FS;
  hearHdf5({ FS, Module });
  FS.mkdirTree(PLUGIN_DIR);
  Module.insert_plugin_search_path(PLUGIN_DIR, 0);

  const W = FS.filesystems.WORKERFS;
  const reader = new FileReaderSync();
  // A node's contents are the File picked, or { size, remote } for a file
  // read over the network.
  const bytesOf = (node, start, end) => {
    const bytes = node.contents.remote
      ? readRemote(node.contents.remote, start, end)
      : readDisk(reader, node.contents, start, end);
    // The end of the file, where the file itself puts it sooner than it is
    // (raiseHdf5End in rb-init.js): these few bytes, as they should be.
    if (node.end) {
      node.end.bytes.forEach((byte, i) => {
        const at = node.end.place + i - start;
        if (at >= 0 && at < bytes.length) bytes[at] = byte;
      });
    }
    return bytes;
  };
  const blocks = new Map();   // `${node.id}:${index}` -> Uint8Array, least recently used first
  let kept = 0;
  const keep = (key, b) => {
    blocks.set(key, b);
    kept += b.length;
    while (kept > KEEP_BYTES && blocks.size > 1) {
      const [oldest, old] = blocks.entries().next().value;
      blocks.delete(oldest);
      kept -= old.length;
    }
  };
  const ahead = new Map();    // node.id -> [{ next, span }]: a file over the network's runs of misses, latest last
  const blockOf = (node, index) => {
    const key = `${node.id}:${index}`;
    let b = blocks.get(key);
    if (b) {
      blocks.delete(key);
      blocks.set(key, b);
      return b;
    }
    if (node.contents.remote) {
      const start = index * REMOTE_BLOCK;
      let runs = ahead.get(node.id);
      if (!runs) ahead.set(node.id, runs = []);
      let run = runs.find(r => r.next === index);
      if (run) {
        runs.splice(runs.indexOf(run), 1);
        run.span = Math.min(2 * run.span, REMOTE_AHEAD);
      } else {
        run = { next: index, span: 1 };
        if (runs.length >= REMOTE_RUNS) runs.shift();
      }
      runs.push(run);
      // As many as the run asks for, up to the end of the file or a block held already.
      const last = Math.min(index + run.span, Math.ceil(node.size / REMOTE_BLOCK));
      let count = 1;
      while (index + count < last && !blocks.has(`${node.id}:${index + count}`)) count++;
      const bytes = bytesOf(node, start, Math.min(node.size, start + count * REMOTE_BLOCK));
      // Each block its own copy, so that one kept does not keep the others' bytes.
      for (let k = count - 1; k >= 0; k--) {
        const piece = bytes.slice(k * REMOTE_BLOCK, Math.min(bytes.length, (k + 1) * REMOTE_BLOCK));
        if (k === 0) b = piece;
        else keep(`${node.id}:${index + k}`, piece);
      }
      keep(key, b);
      // The run goes on past any blocks held already.
      let next = index + count;
      while (next < last && blocks.has(`${node.id}:${next}`)) next++;
      run.next = next;
      return b;
    }
    const start = index * BLOCK;
    b = bytesOf(node, start, Math.min(node.size, start + BLOCK));
    keep(key, b);
    return b;
  };
  W.stream_ops.read = (stream, buffer, offset, length, position) => {
    const node = stream.node;
    if (position >= node.size) return 0;
    const end = Math.min(node.size, position + length);
    if (end - position > (node.contents.remote ? REMOTE_DIRECT : DIRECT)) {
      buffer.set(bytesOf(node, position, end), offset);
      return end - position;
    }
    const size = node.contents.remote ? REMOTE_BLOCK : BLOCK;
    for (let at = position; at < end;) {
      const index = Math.floor(at / size);
      const b = blockOf(node, index);
      const from = at - index * size;
      const n = Math.min(end - at, b.length - from);
      buffer.set(b.subarray(from, from + n), offset + (at - position));
      at += n;
    }
    return end - position;
  };
  FS.mkdir('/work');
  mountRoot = FS.mount(W, {}, '/work');
})();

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
function hearHdf5({ FS, Module }) {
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
      if (!said.length && !(room[name] && answer < 0)) return answer;
      // (h5wasm frees the texts whose places it takes to be in that memory: none are)
      if (room[name]) {
        const at = Number(args[args.length - 1]);
        Module.HEAPU8.fill(0, at, at + room[name](...args));
      }
      const error = new Error(`HDF5: ${hdf5Reason(said.map(bytes => new TextDecoder().decode(bytes)).join('')) || 'it cannot be read'}`);
      error.answer = answer;
      throw error;
    };
  }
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

const files = new Map();   // fid -> { file: h5wasm.File, node name }
let nextFid = 0;

/** The names of a group that HDF5 did list before the error it gave. */
const listedBefore = (f, path, error) => error.answer || [];

/** An attribute holder's values, as the page reads them: name -> Attribute.value. Of one that cannot be read null, and in `errors` why. */
function attrValues(obj, errors) {
  const out = {};
  let attrs = null;
  try { attrs = obj && obj.attrs; } catch (_) { /* damaged: what it is is told without them */ }
  if (!attrs) return out;
  for (const name of Object.keys(attrs)) {
    try {
      out[name] = attrs[name].value;
    } catch (e) {
      out[name] = null;
      errors[name] = String(e && e.message || e);
    }
  }
  return out;
}

/**
 * What the page has to be told of a dataset's type that its dtype does not
 * say, by HDF5's numbers for the types: of 16-bit floats, bytes, lists, and an
 * enumeration, with its names. Null for whole numbers (0), other floats (1),
 * texts (3) and compounds (6), which is nearly all there are.
 */
function kindOf({ type, size, enum_type }) {
  if (type === 0 || type === 3 || type === 6 || (type === 1 && size !== 2)) return null;
  return { type, size, ...(enum_type ? { enum_type } : {}) };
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
  return ranges ? dataset.slice(ranges) : dataset.value;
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
    if (obj.type === 'Dataset') {
      e.shape = obj.shape;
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
  if (readFailure) throw failure;   // (what failed is the reading, and not the file)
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

const pluginLoads = new Map();

/** The plugins a dataset's filters need, fetched and installed once each. */
async function ensurePlugins(f, path) {
  let ids = [];
  try { ids = Module.get_dataset_filters(f.file_id, path).map(x => x.id); } catch (_) { return; }
  const wanted = ids.map(id => PLUGIN_BY_FILTER[id]).filter(Boolean);
  await Promise.all(wanted.map((name) => {
    if (!pluginLoads.has(name)) {
      pluginLoads.set(name, (async () => {
        const integrity = PLUGIN_INTEGRITY[name];
        if (!integrity) throw new Error(`compression plugin ${name} is not on the pinned list`);
        const res = await fetch(`${PLUGIN_BASE}libH5Z${name}.so`, { integrity });
        if (!res.ok) throw new Error(`compression plugin ${name}: HTTP ${res.status}`);
        FS.writeFile(`${PLUGIN_DIR}/libH5Z${name}.so`, new Uint8Array(await res.arrayBuffer()));
      })().catch((e) => {
        pluginLoads.delete(name);   // (asked for again with the next read)
        throw new Error(`the ${name} decompressor could not be loaded (${e && e.message || e})`);
      }));
    }
    return pluginLoads.get(name);
  }));
}

/** Everything the page's structured clone should not copy: typed arrays' buffers. */
function transferables(values) {
  const out = [];
  for (const v of Object.values(values)) {
    if (ArrayBuffer.isView(v) && !out.includes(v.buffer)) out.push(v.buffer);
  }
  return out;
}

const handlers = {
  /**
   * A File picked from disk, or `remote`: { url, headers, size } of a file
   * read over the network. `end`: { place, bytes }, where the file is to be
   * read to its end though it says that it ends before that.
   */
  async open({ file, remote, end }) {
    const fid = ++nextFid;
    const name = `f${fid}`;
    const contents = remote
      ? { size: remote.size, remote: { url: remote.url, headers: remote.headers || {}, size: remote.size } }
      : file;
    const node = FS.filesystems.WORKERFS.createNode(mountRoot, name, FS.filesystems.WORKERFS.FILE_MODE, 0, contents);
    node.end = end || null;
    try {
      const f = new self.h5wasm.File(`/work/${name}`, 'r');
      files.set(fid, { file: f, name, remote: contents.remote || null });
      const paths = pathsOf(f);
      const root = groupOf(f, '/');
      // (a read that failed under it, and not the file)
      if (readFailure) throw new Error(readFailure);
      return { fid, paths, root };
    } catch (e) {
      const held = files.get(fid);
      files.delete(fid);
      try { if (held) held.file.close(); } catch (_) { /* never opened */ }
      try { FS.unlink(`/work/${name}`); } catch (_) { /* gone already */ }
      throw e;
    }
  },

  /** New headers for a file read over the network: the reader's access, renewed. */
  async headers({ fid, headers }) {
    const held = files.get(fid);
    if (!held || !held.remote) throw new Error('no such file read over the network');
    held.remote.headers = headers || {};
    return true;
  },

  async group({ fid, path }) {
    const answer = groupOf(files.get(fid).file, path);
    // (a read that failed under it: the group is asked for again, not taken for damaged)
    if (readFailure) throw new Error(readFailure);
    return answer;
  },

  async values({ fid, paths }) {
    const f = files.get(fid).file;
    const values = {};
    const errors = {};
    for (const path of paths) {
      // Once a read has failed the rest would too, each asking again.
      if (readFailure) { errors[path] = failureMessage(); continue; }
      try {
        await ensurePlugins(f, path);
        const obj = f.get(path);
        if (!obj || obj.type !== 'Dataset') { errors[path] = 'not a dataset'; continue; }
        values[path] = valuesOf(obj);
      } catch (e) {
        errors[path] = failureMessage(e);
      }
    }
    return { result: { values, errors }, transfer: transferables(values) };
  },

  /** Part of one dataset, too large to be read whole (valuesOf). */
  async part({ fid, path, ranges }) {
    const f = files.get(fid).file;
    await ensurePlugins(f, path);
    const obj = f.get(path);
    if (!obj || obj.type !== 'Dataset') throw new Error('not a dataset');
    const values = valuesOf(obj, ranges);
    if (readFailure) throw new Error(readFailure);
    return { result: values, transfer: transferables([values]) };
  },

  async close({ fid }) {
    const held = files.get(fid);
    if (!held) return true;
    files.delete(fid);
    try { held.file.close(); } catch (_) { /* closed already */ }
    try { FS.unlink(`/work/${held.name}`); } catch (_) { /* gone already */ }
    return true;
  }
};

self.onmessage = async (event) => {
  const { id, cmd } = event.data || {};
  try {
    await ready;
    readFailure = '';
    const handler = handlers[cmd];
    if (!handler) throw new Error(`unknown command ${cmd}`);
    const answer = await handler(event.data);
    if (answer && answer.transfer) self.postMessage({ id, ok: answer.result }, answer.transfer);
    else self.postMessage({ id, ok: answer });
  } catch (e) {
    self.postMessage({ id, err: failureMessage(e) });
  }
};
