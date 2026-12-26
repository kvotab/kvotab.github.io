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

   The answers must stay the answers rb-lazy-worker.js gives: hearHdf5,
   hdf5Reason, kindOf, valuesOf, attrValues, entityOf, storedAs, alongOf,
   attrsOf, linkAt, unopened, pathsOf, namesOf and groupOf below are its
   functions, and build.mjs refuses to build when rb-lazy-worker.js has
   changed since they were last compared (test/test-reader.py compares them).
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
