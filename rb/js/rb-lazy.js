/* ==========================================================================
   LAZY FILES AND COMPRESSION PLUGINS
   --------------------------------------------------------------------------
   Two things learnt from the HDF Group's myHDF5 (H5Web), which opens files
   this page could not.

   Large files. A file picked from disk, 256 MB or larger, is not read into
   memory: rb-lazy-worker.js opens it through WORKERFS and reads what is asked
   for. The rest of the page reads HDF5 synchronously -- file.get(path),
   group.keys(), node.attrs, dataset.value -- and it goes on doing so: what it
   is handed is an object that answers those from what has been fetched.
     * the file's paths, all of them, when it is opened: enough for keys(), the
       search, and intersect and union;
     * a group's children, with their types, shapes and attributes, when the
       group is opened in the tree or selected (RbLazyState.ensureGroup);
     * a dataset's values when a selection is about to read them
       (rbPrepareSelection, called by the selection handler before it draws).
   Something read before it was fetched is a warning on the console, never a
   silent gap, so a path this misses shows up in the tests. A large file from
   the reader's Google Drive is read the same way, over the network
   (rb-drive.js).

   Compression. HDF5 decodes lzf, blosc, zstd, lz4, bitshuffle and the rest
   with plugins, which h5wasm does not have built in. Without one, a read of
   such a dataset does not fail: it returns a buffer of whatever was in
   memory, and the chart draws that. The plugins are fetched when a selection
   needs one (h5wasm-plugins, the set myHDF5 loads), for a file in memory here
   and for a lazy file in the worker.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** A file this size or larger, picked from disk, is read lazily. */
const RB_LAZY_MIN_BYTES = 256 * 1024 * 1024;

/** How much of a lazy file's values are kept, least recently used dropped first. */
const RB_LAZY_VALUE_BUDGET = 1024 * 1024 * 1024;

/*
  Compression filters h5wasm has no decoder for, and the plugin that has one.
  deflate, shuffle, fletcher32, szip, nbit and scale-offset are built in. The
  worker keeps the same table.
*/
const RB_PLUGIN_BY_FILTER = Object.freeze({
  307: 'bz2', 32000: 'lzf', 32001: 'blosc', 32004: 'lz4', 32008: 'bshuf', 32013: 'zfp',
  32015: 'zstd', 32019: 'jpeg', 32022: 'bitgroom', 32023: 'bitround', 32026: 'blosc2'
});
const RB_PLUGIN_BASE = 'https://cdn.jsdelivr.net/npm/h5wasm-plugins@0.3.0/plugins/';

/*
  A plugin is compiled code that runs in this page, so it is taken only if it
  is byte for byte the one this list names: the browser checks each fetch
  against its hash (`integrity`) and refuses anything else, the same way the
  <script> tag for h5wasm is pinned. Hashed from h5wasm-plugins 0.3.0 as npm
  has it, which is what jsDelivr serves. The worker keeps the same list.
*/
const RB_PLUGIN_INTEGRITY = Object.freeze({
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
});

/**
 * Whether a file picked from disk is read lazily. `localStorage['kvot-rb-lazy']`
 * overrides the size rule: 'always' (which the tests use) or 'never'.
 *
 * @param {File} file
 * @returns {boolean}
 */
function wantsLazyFile(file) {
  let pref = null;
  try { pref = localStorage.getItem('kvot-rb-lazy'); } catch (_) { /* no storage: the size rule */ }
  if (pref === 'always') return true;
  if (pref === 'never') return false;
  return !!file && typeof file.size === 'number' && file.size >= RB_LAZY_MIN_BYTES;
}

/* ── the worker ─────────────────────────────────────────────────────────── */

/** Its address. (The copy for work without a network has it too: rb-offline.js.) */
const RB_LAZY_WORKER = './rb/js/rb-lazy-worker.js?v=20270102';

let _rbLazyWorker = null;
let _rbLazySeq = 0;
const _rbLazyPending = new Map();

function rbLazyWorker() {
  if (_rbLazyWorker) return _rbLazyWorker;
  const worker = new Worker(RB_LAZY_WORKER);
  let answers = false;
  const failAll = (error) => {
    for (const pending of _rbLazyPending.values()) pending.reject(error);
    _rbLazyPending.clear();
  };
  // One that could not be fetched, or could not fetch HDF5, is no use: the next file asks for another.
  const giveUp = (error) => {
    worker.onmessage = null;
    worker.onerror = (event) => event.preventDefault();   // (Chrome can send one yet)
    worker.terminate();
    if (_rbLazyWorker === worker) _rbLazyWorker = null;
    failAll(error);
  };
  worker.onmessage = (event) => {
    const { id, ok, err, unready } = event.data || {};
    if (unready) { giveUp(new Error(err)); return; }
    answers = true;
    const pending = _rbLazyPending.get(id);
    if (!pending) return;
    _rbLazyPending.delete(id);
    if (err) pending.reject(new Error(err));
    else pending.resolve(ok);
  };
  worker.onerror = (event) => {
    const error = new Error(event && event.message ? event.message : answers ? 'the file reader stopped' : 'the part of this page that reads large files could not be loaded');
    (answers ? failAll : giveUp)(error);
  };
  _rbLazyWorker = worker;
  return worker;
}

function rbLazyCall(cmd, args) {
  return new Promise((resolve, reject) => {
    const id = ++_rbLazySeq;
    _rbLazyPending.set(id, { resolve, reject });
    rbLazyWorker().postMessage({ id, cmd, ...args });
  });
}

/** The worker's words for a read that failed for what is not in the file (failRead there). */
const RB_LAZY_UNREACHED = /could not be read (?:over the network|from the disk): /;

/**
 * The worker, asked for one file, and `failed` told of a read of it that
 * failed for what is not in the file. The page reads a file's groups and
 * values as they are looked at and says of each that it could not be read;
 * that the file cannot be reached is for the reader to be told once. Of an
 * 'open' that fails whoever opens the file tells.
 *
 * @param {function(string): void} failed - Given the worker's words for it
 * @returns {function(string, Object): Promise} Asked as rbLazyCall is
 */
function rbLazyCallTelling(failed) {
  const tell = (said) => {
    const why = said.find(message => RB_LAZY_UNREACHED.test(message));
    if (why) failed(why);
  };
  return async (cmd, args) => {
    let answer;
    try {
      answer = await rbLazyCall(cmd, args);
    } catch (err) {
      if (cmd !== 'open') tell([err.message]);
      throw err;
    }
    if (cmd === 'values') tell(Object.values(answer.errors));
    return answer;
  };
}

/* ── paths ──────────────────────────────────────────────────────────────── */

function rbLazyJoin(parent, name) {
  if (name.startsWith('/')) return rbLazyNormal(name);
  return rbLazyNormal(parent === '/' ? `/${name}` : `${parent}/${name}`);
}

function rbLazyNormal(path) {
  const parts = String(path).split('/').filter(p => p && p !== '.');
  return '/' + parts.join('/');
}

function rbLazyDirname(path) {
  const at = path.lastIndexOf('/');
  return at <= 0 ? '/' : path.slice(0, at);
}

function rbLazyBasename(path) {
  return path.slice(path.lastIndexOf('/') + 1);
}

/**
 * Attribute values in the shape the page reads them: `attrs[name].value`,
 * which throws, as h5wasm's does, where HDF5 could not read it.
 */
function rbLazyAttrs({ attrs, attrErrors }) {
  const out = {};
  for (const [name, value] of Object.entries(attrs || {})) {
    if (attrErrors && Object.hasOwn(attrErrors, name)) {
      const reason = hdf5Reason(attrErrors[name]);
      out[name] = { get value() { throw new Error(reason ? `HDF5: ${reason}` : attrErrors[name]); } };
    } else {
      out[name] = { value };
    }
  }
  return out;
}

function rbLazySize(value) {
  if (ArrayBuffer.isView(value)) return value.byteLength;
  if (Array.isArray(value)) return value.length * 16;
  return 64;
}

/* ── what the page is handed ────────────────────────────────────────────── */

/** A group of a lazy file, answering as an h5wasm Group does. */
class RbLazyGroup {
  constructor(state, path, entity) {
    this.__lazy = state;
    this.path = path;
    this.type = 'Group';
    this.attrs = rbLazyAttrs(entity);
  }

  keys() {
    return this.__lazy.childNames(this.path);
  }

  /** The error where its names are not all, '' where they are (keysTellingDamage, for a file in memory). */
  get unlisted() {
    const g = this.__lazy.groups.get(this.path);
    return (g ? g.unlisted : this.__lazy.unreached.get(this.path)) || '';
  }

  /** Why its attributes cannot be read, '' where they can be (unreadAttributes). */
  get unreadAttrs() {
    const g = this.__lazy.groups.get(this.path);
    return (g || this.__lazy.known(this.path) || {}).unreadAttrs || '';
  }

  get(name) {
    return this.__lazy.entity(rbLazyJoin(this.path, String(name)));
  }

  /** Where the soft link at a path leads, null where there is none, of a group that has been fetched. */
  get_link(path) {
    return (this.__lazy.known(path) || {}).link || null;
  }

  /** The file's own close, on its root; nothing on any other group. */
  close() {
    if (this.path === '/') this.__lazy.close();
  }
}

/** A dataset of a lazy file: its shape and type now, its values once fetched. */
class RbLazyDataset {
  constructor(state, path, entity) {
    this.__lazy = state;
    this.path = path;
    this.type = 'Dataset';
    this.shape = entity.shape;
    this.dtype = entity.dtype;
    this.metadata = entity.metadata || null;   // (only of the kinds whose dtype does not say what they are)
    this.stored = entity.stored || null;   // (its chunks and filters, where it has any)
    this.scales = entity.scales || null;   // (what it is along: scalesOf, rb-scales.js)
    this.labels = entity.labels || null;
    this.attrs = rbLazyAttrs(entity);
    this.unreadAttrs = entity.unreadAttrs || '';
  }

  get value() {
    return this.__lazy.value(this.path);
  }
}

/**
 * One lazy file: what has been fetched of it, and the fetching.
 *
 * `call` is the reader that opened it, asked as rbLazyCall is asked. It is
 * rb-lazy-worker.js for a file picked or dropped here; the Data Browser
 * extension for VS Code (rb-vscode/) hands in one that reads the file in its
 * extension host, where a worker in the page cannot reach it.
 */
class RbLazyState {
  constructor(name, opened, call = rbLazyCall) {
    this.name = name;
    this.call = call;
    this.fid = opened.fid;
    this.paths = opened.paths;
    this.pathSet = new Set(opened.paths);
    this.childIndex = null;
    this.groups = new Map();      // path -> { attrs, attrErrors, order: [names], children: Map(name -> entity) }
    this.notGroups = new Set();
    this.loading = new Map();     // path -> Promise
    this.unreached = new Map();   // path -> why a group could not be fetched, until it is
    this.values = new Map();      // path -> value, least recently used first
    this.unread = new Map();      // path -> why its values could not be read
    this.valueBytes = 0;
    this.warned = new Set();
    this.closed = false;
    this.addGroup(opened.root);
    this.root = new RbLazyGroup(this, '/', opened.root);
  }

  addGroup(snapshot) {
    const children = new Map();
    const order = [];
    for (const e of snapshot.children || []) {
      children.set(e.name, { ...e, unreadAttrs: hdf5Reason(e.unreadAttrs) });
      order.push(e.name);
    }
    this.groups.set(snapshot.path, { attrs: snapshot.attrs || {}, attrErrors: snapshot.attrErrors, order, children,
      unlisted: snapshot.unlisted || '', unreadAttrs: hdf5Reason(snapshot.unreadAttrs) });
  }

  /** Something the page read before it was fetched: said once, never silent. */
  miss(what) {
    if (this.warned.has(what)) return;
    this.warned.add(what);
    kvotWarn(`${this.name}: ${what} was read before it was loaded`);
  }

  childNames(path) {
    const g = this.groups.get(path);
    if (g) return g.order.slice();
    if (this.unreached.has(path)) return [];
    if (!this.childIndex) {
      this.childIndex = new Map();
      for (const p of this.paths) {
        const parent = rbLazyDirname(p);
        if (!this.childIndex.has(parent)) this.childIndex.set(parent, []);
        this.childIndex.get(parent).push(rbLazyBasename(p));
      }
    }
    return (this.childIndex.get(path) || []).slice();
  }

  /** What is known of an entity, once its group is loaded. */
  known(path) {
    const g = this.groups.get(rbLazyDirname(path));
    return g && g.children.get(rbLazyBasename(path));
  }

  /** The entities of a loaded group, in the file's order. */
  childEntities(path) {
    const g = this.groups.get(path);
    return g ? g.order.map(name => g.children.get(name)) : [];
  }

  entity(path) {
    if (path === '/') return this.root;
    if (!this.groups.has(rbLazyDirname(path))) {
      if (this.pathSet.has(path)) this.miss(`${path} (its group)`);
      return null;
    }
    const e = this.known(path);
    if (!e || !e.type) return null;
    if (e.type === 'Group') return new RbLazyGroup(this, path, e);
    if (e.type === 'Dataset') return new RbLazyDataset(this, path, e);
    if (e.type === 'BrokenSoftLink') return { type: 'BrokenSoftLink', target: e.target };
    if (e.type === 'ExternalLink') return { type: 'ExternalLink', filename: e.filename, obj_path: e.obj_path };
    if (e.type === 'Damaged') return new RbDamaged(path, e.error);
    return { type: e.type, path, attrs: rbLazyAttrs(e), dtype: e.dtype, metadata: e.metadata };
  }

  isDataset(path) {
    const e = this.known(path);
    return !!e && e.type === 'Dataset';
  }

  /** Its values as they were fetched; where they could not be read, why not, thrown as h5wasm does for a file in memory. */
  value(path) {
    if (this.unread.has(path)) throw new Error(this.unread.get(path));
    if (!this.values.has(path)) {
      this.miss(`the values of ${path}`);
      return undefined;
    }
    const v = this.values.get(path);
    this.values.delete(path);
    this.values.set(path, v);
    return v;
  }

  /** A group and every group above it, fetched unless they are here already. */
  async ensureGroup(path) {
    const parts = rbLazyNormal(path).split('/').filter(Boolean);
    for (let i = 0; i <= parts.length; i++) {
      await this.loadGroup(i === 0 ? '/' : '/' + parts.slice(0, i).join('/'));
    }
  }

  loadGroup(path) {
    if (this.groups.has(path) || this.notGroups.has(path) || this.closed) return Promise.resolve();
    if (!this.loading.has(path)) {
      this.loading.set(path, this.call('group', { fid: this.fid, path }).then((snapshot) => {
        this.loading.delete(path);
        this.unreached.delete(path);
        if (snapshot.missing) this.notGroups.add(path);
        else this.addGroup(snapshot);
      }, (e) => {
        this.loading.delete(path);
        this.unreached.set(path, String(e && e.message || e));
        throw e;
      }));
    }
    return this.loading.get(path);
  }

  /**
   * Datasets' values, fetched unless they are here already, or HDF5 has said
   * that it cannot read them; asked for again where the reader could not
   * reach them (RB_LAZY_UNREACHED).
   */
  async ensureValues(paths) {
    const wanted = [...new Set(paths)].filter(p => !this.values.has(p) && !hdf5Reason(this.unread.get(p)));
    if (!wanted.length || this.closed) return;
    const { values, errors } = await this.call('values', { fid: this.fid, paths: wanted });
    for (const [path, value] of Object.entries(values)) {
      this.unread.delete(path);
      this.remember(path, value);
    }
    for (const [path, message] of Object.entries(errors)) {
      const reason = hdf5Reason(message);
      this.unread.set(path, reason ? `HDF5: ${reason}` : message);
      kvotWarn(`${this.name}: could not read ${path}: ${message}`);
    }
  }

  remember(path, value) {
    this.values.set(path, value);
    this.valueBytes += rbLazySize(value);
    while (this.valueBytes > RB_LAZY_VALUE_BUDGET && this.values.size > 1) {
      const [oldest, old] = this.values.entries().next().value;
      this.values.delete(oldest);
      this.valueBytes -= rbLazySize(old);
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.values.clear();
    this.call('close', { fid: this.fid }).catch(e => ignoreFailure('RbLazyState.close', e));
  }
}

/**
 * Open a file from disk lazily and register it as the page registers a file.
 * Only its first megabyte is read here, for the HDF5 signature.
 *
 * @param {File} file
 * @param {string} [context] - Label for failure reporting
 * @returns {Promise<string>} The name the file was registered under
 */
async function ingestHdf5Lazy(file, context = 'ingestHdf5Lazy') {
  const head = await file.slice(0, 1024 * 1024 + 8).arrayBuffer();
  if (!validateHdf5Buffer(head).ok) throw new Error(`${file.name}: ${whyNotOpened(head)}`);
  const end = raiseHdf5End(head, file.size);

  const call = rbLazyCallTelling(() => { tellNotOnDisk(file.name); });
  let opened;
  try { opened = await call('open', { file, end }); } catch (err) { throw hdf5OpenError(file.name, err, head, file.size); }
  const name = await registerLazyFile(file.name, opened, call, context);
  // (a copy of it is made of the file itself, as it is saved)
  if (end) noteReadPastEnd(name, end, () => new Blob([file.slice(0, end.place), end.bytes, file.slice(end.place + end.bytes.length)], { type: 'application/x-hdf5' }));
  return name;
}

/**
 * Register a file a reader has opened lazily, as the page registers a file.
 * An existing file of this name is replaced.
 *
 * @param {string} name - Display name
 * @param {Object} opened - The reader's answer to 'open': fid, paths and root
 * @param {function(string, Object): Promise} call - The reader, asked as rbLazyCall is
 * @param {string} [context] - Label for failure reporting
 * @returns {Promise<string>} The name the file was registered under
 */
async function registerLazyFile(name, opened, call, context = 'registerLazyFile') {
  const state = new RbLazyState(name, opened, call);
  // What nearly every chart reads, fetched with the file rather than per click:
  // the time points, and those of the groups that have their own (timePathFor).
  const always = ['/time', ...state.childEntities('/').filter(e => e && e.type === 'Dataset' && e.name.startsWith('time_')).map(e => `/${e.name}`)]
    .filter(p => state.isDataset(p));
  await state.ensureValues(always);

  releaseLoadedFile(name);
  delete loadedFileBuffers[name];
  loadedFiles[name] = state.root;
  fileStates[name] = true;
  if (!fileOrder.includes(name)) fileOrder.push(name);
  return name;
}

/** Whether a node, or the file it is from, is a lazy one; its state if so. */
function lazyStateOf(node) {
  return node && node.__lazy instanceof RbLazyState ? node.__lazy : null;
}

/* ── before a selection is drawn ────────────────────────────────────────── */

/** Which files and paths a selection's info panel and chart will read. */
function rbSelectionTargets(payload) {
  const out = [];
  const add = (files, path, isGroup) => { for (const fileKey of files) out.push({ fileKey, path, isGroup }); };
  if (!payload) return out;
  if (payload.mode === 'single') add(getEffectiveFiles(), payload.path, false);
  else if (payload.mode === 'group') add(getEffectiveFiles(), payload.path, true);
  else if (payload.mode === 'multi' || payload.mode === 'groups') {
    for (const it of payload.items || []) add(it.fileKey ? [it.fileKey] : getEnabledFiles(), it.path, payload.mode === 'groups');
  }
  return out;
}

/** The datasets a group's own chart reads: its members. */
function rbChartDatasets(group, path) {
  const out = [];
  let keys = [];
  try { keys = Array.from(group.keys()); } catch (_) { return out; }
  for (const k of keys) {
    const p = rbLazyJoin(path, k);
    let obj = null;
    try { obj = group.get(k); } catch (_) { continue; }
    if (obj && obj.type === 'Dataset') out.push(p);
  }
  return out;
}

/** A lazy file's part of a selection: its groups, then the values it reads. */
async function rbPrepareLazy(state, path, isGroup) {
  const groupPath = isGroup ? path : rbLazyDirname(path);
  await state.ensureGroup(groupPath);
  const reads = [];
  if (isGroup) {
    const group = state.entity(path);
    if (group && group.type === 'Group' && checkGroupForRadionuclides(state.root, path)) {
      reads.push(...rbChartDatasets(group, path));
    }
  } else if (state.isDataset(path)) {
    // (one too large to be read whole is read as it is looked at: partOf, rb-scales.js)
    if (!readInParts(state.entity(path))) reads.push(path);
    // What it is along: its scales, wherever in the file they are (rb-scales.js)
    for (const scale of new Set((state.known(path).scales || []).flat())) {
      if (!state.pathSet.has(scale)) continue;
      await state.ensureGroup(rbLazyDirname(scale));
      if (state.isDataset(scale)) reads.push(scale);
    }
  }
  // The background choices of a chart: the "_" datasets of the group, of its
  // IndexLists, and of the file's (collectBackgroundSourceOptions).
  for (const g of [groupPath, rbLazyJoin(groupPath, 'IndexLists'), '/IndexLists']) {
    if (g !== '/' && !state.pathSet.has(g)) continue;
    await state.ensureGroup(g);
    for (const e of state.childEntities(g)) {
      if (e && e.type === 'Dataset' && e.name.startsWith('_')) reads.push(rbLazyJoin(g, e.name));
    }
  }
  if (state.isDataset('/time')) reads.push('/time');
  // The time points of the selection's own top-level group, if it has them (timePathFor)
  const ownTime = `/time_${rbLazyNormal(path).split('/').filter(Boolean)[0] || ''}`;
  if (state.isDataset(ownTime)) reads.push(ownTime);
  await state.ensureValues(reads);
}

/**
 * Fetch what a selection will read before it is drawn: for a lazy file its
 * groups and values, for a file in memory the compression plugins its
 * datasets need. Null when there is nothing to fetch, so that the selection is
 * drawn at once, exactly as it was before any of this.
 *
 * @param {Object} payload - A 'selection:changed' payload
 * @returns {Promise|null}
 */
function rbPrepareSelection(payload) {
  const jobs = [];
  for (const { fileKey, path, isGroup } of rbSelectionTargets(payload)) {
    const file = loadedFiles[fileKey];
    if (!file || !path) continue;
    const state = lazyStateOf(file);
    if (state) {
      jobs.push(rbPrepareLazy(state, path, isGroup));
    } else {
      const plugins = rbPluginsFor(file, path, isGroup);
      if (plugins) jobs.push(plugins);
    }
  }
  return jobs.length ? Promise.all(jobs) : null;
}

/* ── compression plugins, for a file in memory ──────────────────────────── */

const _rbPluginLoads = new Map();
const _rbPluginsInstalled = new Set();
let _rbPluginPathReady = null;

/** The folder HDF5 looks for plugins in, made once. */
function rbPluginPath() {
  if (!_rbPluginPathReady) {
    _rbPluginPathReady = (async () => {
      const lib = await waitForH5Wasm();
      const m = await lib.ready;
      const Module = m.Module || m;
      lib.FS.mkdirTree('/plugins');
      Module.insert_plugin_search_path('/plugins', 0);
      return lib;
    })();
  }
  return _rbPluginPathReady;
}

/** A plugin fetched and installed, once however often it is asked for. */
function rbInstallPlugin(name) {
  if (!_rbPluginLoads.has(name)) {
    _rbPluginLoads.set(name, (async () => {
      const lib = await rbPluginPath();
      const integrity = RB_PLUGIN_INTEGRITY[name];
      if (!integrity) throw new Error(`compression plugin ${name} is not on the pinned list`);
      const response = await fetch(`${RB_PLUGIN_BASE}libH5Z${name}.so`, { integrity });
      if (!response.ok) throw new Error(`compression plugin ${name}: HTTP ${response.status}`);
      lib.FS.writeFile(`/plugins/libH5Z${name}.so`, new Uint8Array(await response.arrayBuffer()));
      _rbPluginsInstalled.add(name);
    })().catch((e) => {
      _rbPluginLoads.delete(name);
      reportFailure('rbInstallPlugin', e, { userMessage: `The ${name} decompressor could not be loaded, so data compressed with it cannot be read.` });
    }));
  }
  return _rbPluginLoads.get(name);
}

/**
 * The plugins a selection in a file in memory needs and does not have yet,
 * being installed: for its datasets, and for what is read with them, as
 * rbPrepareLazy has it of a file read a piece at a time -- the time points,
 * what a dataset is along, and what a chart can have behind it.
 *
 * @returns {Promise<boolean>|null} See rbPluginsOf
 */
function rbPluginsFor(file, path, isGroup) {
  let node = null;
  try { node = FileService.get(file, path); } catch (_) { return null; }
  if (!node) return null;
  const members = isGroup && node.type === 'Group';
  const beside = [timePathFor(file, path), ...scalesOf(node, file).map(scale => scale.path),
    ...collectBackgroundSourceOptions(file, members ? path : rbLazyDirname(path)).map(source => source.value)];
  return rbPluginsOf([...(members ? rbChartDatasets(node, path) : [path]), ...beside.filter(p => p && p.startsWith('/'))].map(p => FileService.get(file, p)));
}

/**
 * The plugins that datasets of a file in memory need and that are not there
 * yet, being installed.
 *
 * @param {Object[]} datasets
 * @returns {Promise<boolean>|null} Whether they are there, once they have been fetched; null where
 *   none is needed, which is nearly always
 */
function rbPluginsOf(datasets) {
  const needed = new Set();
  for (const ds of datasets) {
    if (!ds || ds.type !== 'Dataset') continue;
    let filters = [];
    try { filters = ds.filters || []; } catch (_) { continue; }
    for (const f of filters) {
      const plugin = RB_PLUGIN_BY_FILTER[f.id];
      // Waited for until it is in place, not just asked for: a second
      // selection while it downloads would otherwise read undecoded data.
      if (plugin && !_rbPluginsInstalled.has(plugin)) needed.add(plugin);
    }
  }
  return needed.size ? Promise.all([...needed].map(rbInstallPlugin)).then(() => [...needed].every(plugin => _rbPluginsInstalled.has(plugin))) : null;
}
