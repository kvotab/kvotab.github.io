/* ==========================================================================
   SKB QC SUMMARY: getting files in, and in again

   Files and folders are dropped or chosen, looked through for workbooks, TOML
   files and snapshots, and read one job after another: the workbooks by
   skb-qa-read.mjs, in workers where the browser has them, a few at a time;
   .xls and .xlsb, and a workbook that reader refuses, by SheetJS. A folder
   read again is read only where a file has changed, and what changed is kept
   as something to look at. Nothing leaves the browser.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/*
  What a folder is searched for: Excel's own formats, TOML files, and
  snapshots saved here. The rest is passed over, and so is what only looks
  like a workbook - the "~$" file Excel keeps beside each workbook it has
  open, and hidden files and folders, such as the "._" copies macOS leaves on
  shared drives. A folder is followed down to a depth no real tree reaches,
  which ends a loop of links, not a deep folder.
*/
const WORKBOOK = /\.(xlsx|xlsm|xlsb|xls)$/i;
const ZIPPED = /\.(xlsx|xlsm)$/i;
const TOML = /\.toml$/i;
const JSON_FILE = /\.json$/i;
const passedOver = (name) => name.startsWith('~$') || name.startsWith('.');
const MAX_DEPTH = 32;

/* The folders, and files on their own, that were added: top name → { name, folder, handle, entry }. */
const places = new Map();
/* path → the browser's handle to the file, where it gives one: to see that it has changed. */
const fileHandles = new Map();

/* ---- The parts loaded when they are first needed ------------------------------------------ */
/*
  TOML files describe calculation cases, and link.toml and data.toml among
  them tie each case to the workbooks its data come from. The rules are in
  skb-qa-config.mjs; the files are read with smol-toml.
*/
let libLoading = null, reader = null, readerLoading = null;
function loadConfigLib() {
  return libLoading ??= Promise.all([import('../../vendors/js/smol-toml-1.9.0/index.js'), import(`./skb-qa-config.mjs?v=${STAMP}`)])
    .then(([toml, rules]) => { lib = { toml, model: rules }; return lib; }, (e) => { libLoading = null; throw e; });
}
function loadReader() {
  return readerLoading ??= import(`./skb-qa-read.mjs?v=${STAMP}`).then((m) => (reader = m), (e) => { readerLoading = null; throw e; });
}
const loadSheetJS = () => loadScript('./vendors/js/xlsx-0.20.3.full.min.js?v=20261009');

/* ---- Looking through what was added ------------------------------------------------------------ */
/*
  A file chosen on its own comes without its folder: a browser tells a page a
  file's name but not where it lies. A folder, chosen or dropped, gives every
  file in it its path from that folder down, and that is the Folder column.
  The names are given one way of writing å, ä and ö (skb-qa-sheet.js), and the
  browser is asked for a file by the name it gave.
*/
const item = (file, path, handle = null) => ({ file, name: composed(file.name), folder: folderOf(composed(path)), path: composed(path), handle });
const nothingYet = () => ({ list: [], tomls: [], states: [], others: 0, failed: [], roots: [] });
/* A JSON file is a snapshot when it begins as one; any other is no concern of this page. */
const isState = async (file) => /"kind"\s*:\s*"skb-qc-snapshot"/.test(await file.slice(0, 4096).text());
async function take(got, file, path, handle) {
  if (WORKBOOK.test(file.name)) got.list.push(item(file, path, handle));
  else if (TOML.test(file.name)) got.tomls.push(item(file, path, handle));
  else if (JSON_FILE.test(file.name) && await isState(file)) got.states.push(item(file, path, handle));
  else got.others++;
}
const isWanted = (name) => WORKBOOK.test(name) || TOML.test(name) || JSON_FILE.test(name);
async function chosenFiles(files) {
  const got = nothingYet(), tops = new Map();
  for (const file of files) {
    const path = composed(file.webkitRelativePath || file.name), top = path.split('/')[0];
    if (!tops.has(top)) tops.set(top, { name: top, folder: path !== file.name, handle: null, entry: null });
    /* The folder chosen is read even when it is hidden; what is hidden inside it is not. */
    if (path.split('/').slice(1).some(passedOver) || passedOver(file.name)) continue;
    await take(got, file, path, null);
  }
  got.roots = [...tops.values()];
  return got;
}
/*
  A drop gives a folder's entry, in every browser, and in Chrome and Edge a
  handle to it as well, which a later visit can use. Their dialog gives the
  handle alone. A folder is walked by its entry where there is one: a walk by
  the handle leaves out, without a word, each file and folder whose name has
  one of " * : < > ? | \ in it (a slash in the Finder is a colon), or a space
  or a dot at an end.
*/
const isFileNode = (x) => (x.entry ? x.entry.isFile : x.handle.kind === 'file');
const fileOfNode = (x) => (x.entry ? new Promise((resolve, reject) => x.entry.file(resolve, reject)) : x.handle.getFile());
async function* childrenOf(x) {
  if (!x.entry) { for await (const handle of x.handle.values()) yield { name: handle.name, entry: null, handle }; return; }
  const dir = x.entry.createReader();
  for (let batch; (batch = await new Promise((resolve, reject) => dir.readEntries(resolve, reject))).length;) {
    for (const entry of batch) {
      const asks = x.handle && !passedOver(entry.name) && (entry.isDirectory || isWanted(entry.name));
      yield { name: entry.name, entry, handle: asks ? await x.handle[entry.isDirectory ? 'getDirectoryHandle' : 'getFileHandle'](entry.name).catch(() => null) : null };
    }
  }
}
async function walk(got, node, path, depth, job) {
  if (job.stopped || job.cleared) return;
  if (isFileNode(node)) {
    if (passedOver(node.name)) return;
    if (!isWanted(node.name)) { got.others++; return; }
    try { await take(got, await fileOfNode(node), path, node.handle); }
    catch (e) { got.failed.push({ path, why: whyNot(e), error: true }); }
    return;
  }
  if (depth && passedOver(node.name)) return;
  if (depth >= MAX_DEPTH) { got.failed.push({ path, why: `not looked into, ${MAX_DEPTH} folders down`, error: true }); return; }
  showStatus(`Looking through ${path}…`);
  try { for await (const child of childrenOf(node)) await walk(got, child, `${path}/${child.name}`, depth + 1, job); }
  catch (e) { got.failed.push({ path, why: whyNot(e), error: true }); }
}
const whyNot = (e) => (e.name === 'NotFoundError' ? 'is not where it was' : `could not be opened: ${faultOf(e)}`);
/* To a page opened from disk Chrome gives entries that cannot be read: there the handle has to do. */
const canBeRead = (entry) => new Promise((resolve) => { const yes = () => resolve(true), no = () => resolve(false); if (entry.isFile) entry.file(yes, no); else entry.createReader().readEntries(yes, no); });
/* One of the places: its files, and itself among the roots. */
async function lookInto(got, place, job) {
  place.name = composed(place.name);
  got.roots.push(place);
  const { name, handle } = place, entry = place.entry && (!handle || await canBeRead(place.entry)) ? place.entry : null;
  await walk(got, { name, entry, handle }, name, 0, job);
}
/*
  A drop's items are asked for what they are while the drop event lasts: the
  browser takes them back once it has been handled. An item's handle or entry
  is what holds a folder. A file is the one the drop gives, which can always be
  read: one from another program, such as a mail attachment, has no entry, or
  in Safari one that leads nowhere.
*/
const dropItems = (dt) => (dt.items ? [...dt.items].filter((it) => it.kind === 'file').map((it) => ({
  handle: typeof it.getAsFileSystemHandle === 'function' ? it.getAsFileSystemHandle().catch(() => null) : null, entry: it.webkitGetAsEntry?.() ?? null, file: it.getAsFile(),
})) : [...dt.files].map((file) => ({ handle: null, entry: null, file })));
async function droppedFiles(items, job) {
  const got = nothingYet();
  for (const { handle: asked, entry, file } of items) {
    const handle = await asked, node = handle || entry, folder = handle ? handle.kind === 'directory' : !!entry?.isDirectory;
    if (node && (folder || !file)) await lookInto(got, { name: node.name, folder, handle, entry }, job);
    else if (file && !passedOver(file.name)) { got.roots.push({ name: composed(file.name), folder: false, handle, entry }); await take(got, file, file.name, handle); }
  }
  return got;
}
/* What was added, once more. One of the places that is gone, or not allowed, is said; the others are read. */
async function sameAgain(list, job) {
  const got = nothingYet();
  got.again = true;
  for (const place of list) {
    try { if (place.handle && !place.entry) await allowed(place.handle); }
    catch (e) { got.failed.push({ path: place.name, why: `could not be read: ${faultOf(e)}`, error: true }); continue; }
    await lookInto(got, place, job);
  }
  return got;
}
/* The browser asks whether the page may read a folder of an earlier visit; it has to be asked from a press. */
async function allowed(handle) {
  const mode = { mode: 'read' };
  let may = typeof handle.queryPermission === 'function' ? await handle.queryPermission(mode) : 'granted';
  if (may !== 'granted') may = await handle.requestPermission(mode);
  if (may !== 'granted') throw new Error('permission to read it was not given');
}
/*
  A folder of the same name as one read before is that one again, when the
  browser says so or, where it cannot tell, when it holds half of the files
  the other did. Another folder of the name is told apart by a number.
*/
async function settlePlaces(got) {
  const paths = new Set([...got.list, ...got.tomls].map((b) => b.path)), known = [...loadedFiles, ...tomlFiles.map((t) => t.path)];
  for (const root of got.roots) {
    root.same = false;
    if (!root.folder) continue;
    let name = root.name;
    for (let k = 2; places.has(name); k++) {
      const was = places.get(name);
      if (was === root || !was.folder) { root.same = was === root; break; }
      if (was.handle && root.handle) {
        if (await was.handle.isSameEntry(root.handle).catch(() => false)) { root.same = true; break; }
        name = `${root.name} (${k})`;
        continue;
      }
      const had = known.filter((p) => p.startsWith(`${name}/`));
      root.same = had.length > 0 && had.filter((p) => paths.has(p)).length * 2 >= had.length;
      break;
    }
    if (name === root.name) continue;
    const from = `${root.name}/`;
    for (const b of [...got.list, ...got.tomls]) if (b.path.startsWith(from) && b.root !== false) { b.path = `${name}/${b.path.slice(from.length)}`; b.folder = folderOf(b.path); b.root = false; }
    root.name = name;
  }
}

/* ---- Reading --------------------------------------------------------------------------------------- */
/*
  Workers read the workbooks, a few at a time, while the page takes their
  results in path order. A worker that cannot start - an old browser, a page
  opened from disk - hands its workbook back, and the page reads it itself.
*/
class ReadPool {
  constructor(size) {
    this.size = size; this.workers = []; this.idle = []; this.waiting = []; this.calls = new Map(); this.next = 1; this.broken = false;
  }
  run(book) {
    if (this.broken) return Promise.reject(new Error('no worker'));
    return new Promise((resolve, reject) => { this.waiting.push({ book, resolve, reject }); this.pump(); });
  }
  spawn() {
    const w = new Worker(`./skb_qa_summary/js/skb-qa-worker.mjs?v=${STAMP}`, { type: 'module' });
    w.onmessage = (ev) => {
      const call = this.calls.get(ev.data.id);
      if (!call) return;
      this.calls.delete(ev.data.id);
      this.idle.push(w);
      if (ev.data.error != null) call.reject(new Error(ev.data.error)); else call.resolve(ev.data.result);
      this.pump();
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      this.broken = true;
      for (const [id, call] of this.calls) if (call.worker === w) { this.calls.delete(id); call.reject(new Error('no worker')); }
      for (const job of this.waiting.splice(0)) job.reject(new Error('no worker'));
    };
    return w;
  }
  pump() {
    while (this.waiting.length && !this.broken) {
      let w = this.idle.pop();
      if (!w) {
        if (this.workers.length >= this.size) return;
        try { w = this.spawn(); } catch (e) { this.broken = true; for (const job of this.waiting.splice(0)) job.reject(new Error('no worker')); return; }
        this.workers.push(w);
      }
      const job = this.waiting.shift(), id = this.next++;
      this.calls.set(id, { ...job, worker: w });
      w.postMessage({ id, book: { file: job.book.file, path: job.book.path, folder: job.book.folder, name: job.book.name } });
    }
  }
  close() {
    for (const w of this.workers) { w.onerror = (ev) => ev.preventDefault(); w.terminate(); }
    for (const call of this.calls.values()) call.reject(new Error('stopped'));
    for (const job of this.waiting) job.reject(new Error('stopped'));
    this.workers = []; this.idle = []; this.waiting = []; this.calls.clear();
  }
}
const poolSize = () => Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));

/*
  The SheetJS reading. Most workbooks in a folder hold no QC columns, so the
  first row of each sheet is read first, and only the sheets that then are a
  QC sheet or an export are read in full. A sheet whose first row is empty, or
  whose range starts below row 1, has its header out of that first read's
  sight, so it is read in full and looked at. What a sheet is, and what is
  kept of its rows, is QcSheet's to say, as in the other reader.
*/
function readWithSheetJS(buffer, book) {
  const cellsOf = (ws) => XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true, blankrows: true });
  const peek = XLSX.read(buffer, { type: 'array', sheetRows: 1 }), sheets = [], inFull = [];
  peek.SheetNames.forEach((name, i) => {
    const ws = peek.Sheets[name], ref = ws && (ws['!fullref'] || ws['!ref']);
    if (!ref) { sheets[i] = { name, kind: 'empty' }; return; }
    const header = XLSX.utils.decode_range(ref).s.r > 0 ? [] : cellsOf(ws)[0] || [];
    const took = QcSheet.isHeader(header) ? QcSheet.takeSheet(book, name, header, [], []) : null;
    if (took && !took.row) sheets[i] = took.info; else inFull.push(i);
  });
  const records = [], exports = [];
  if (inFull.length) {
    const wb = XLSX.read(buffer, { type: 'array', sheets: inFull });
    for (const i of inFull) {
      const name = wb.SheetNames[i], ws = wb.Sheets[name];
      /* The matrix starts at the sheet's first row, which need not be row 1. */
      const matrix = ws && ws['!ref'] ? cellsOf(ws) : [], top = matrix.length ? XLSX.utils.decode_range(ws['!ref']).s.r : 0;
      let took = null;
      for (let r = 0; r < matrix.length; r++) {
        const cells = matrix[r] || [];
        if (took) { took.row(top + r + 1, cells, () => cells); continue; }
        if (!QcSheet.isHeader(cells)) continue;
        took = QcSheet.takeSheet(book, name, cells, records, exports);
        if (!took.row) break;
      }
      took?.done();
      sheets[i] = took ? took.info : { name, kind: 'empty' };
    }
  }
  return { sheets: sheets.filter(Boolean), records, exports };
}

/*
  Reads come one after another, so a folder dropped while another is being
  read waits for it instead of mixing its rows in. Stop ends them between two
  workbooks and keeps what was read; Clear all ends them and keeps nothing.
*/
const jobs = new Set();
let queue = Promise.resolve();
function enqueue(gather) {
  const job = { stopped: false, cleared: false };
  jobs.add(job); showBusy();
  queue = queue.then(async () => {
    try {
      if (job.stopped || job.cleared) return;
      showStatus('Reading…'); $('status').scrollIntoView({ block: 'nearest' });
      await loadFiles(await gather(job), job);
    } catch (e) { if (!job.cleared) showStatus(`The files could not be read: ${faultOf(e)}.`, { error: true }); }
    finally { jobs.delete(job); showBusy(); }
  });
}
function showBusy() {
  $('stop-btn').hidden = !jobs.size;
  $('status-close').hidden = jobs.size > 0;
  if (jobs.size) $('status').setAttribute('aria-busy', 'true'); else $('status').removeAttribute('aria-busy');
}

const byPath = (a, b) => comparePaths(a.path, b.path);
/* The rows in the order of their files, in whatever order those were read. */
function inFileOrder(all) {
  const files = new Map();
  for (const r of all) { const list = files.get(r.path); if (list) list.push(r); else files.set(r.path, [r]); }
  return [...files.keys()].sort(comparePaths).flatMap((p) => files.get(p));
}
async function readTomls(list, job, noData) {
  const out = [];
  if (!list.length) return out;
  showStatus(`Reading ${plural(list.length, 'TOML file')}…`);
  try { await loadConfigLib(); }
  catch (e) { for (const t of list) noData.push({ path: t.path, why: `not read: the TOML reader could not be loaded (${faultOf(e)})`, error: true }); return out; }
  for (const t of list) {
    if (job.stopped || job.cleared) break;
    let data = null, error = null;
    try { data = lib.toml.parse(composed(await t.file.text())); }
    catch (e) { error = faultOf(e) + (e.line ? ` (line ${e.line}, column ${e.column})` : ''); }
    out.push({ path: t.path, folder: t.folder, name: t.name, data, error, from: t });
    if (error) noData.push({ path: t.path, why: `could not be read as TOML: ${error}`, error: true });
  }
  return out;
}
async function readBooks(books, job, noData, taken) {
  if (books.some((b) => ZIPPED.test(b.name))) { try { await loadReader(); } catch (e) { reader = null; } }
  /* Each workbook is started ahead of the one being taken, as many as there are workers. */
  const pool = reader && typeof Worker === 'function' ? new ReadPool(poolSize()) : null, started = new Array(books.length);
  const start = (i) => {
    if (i >= books.length || started[i]) return;
    const book = books[i], size = kvotFileTooLarge(book.file);
    if (size.tooLarge) { started[i] = Promise.resolve({ skipped: size.reason }); return; }
    if (!reader) { started[i] = Promise.resolve({ fallback: 'SheetJS' }); return; }
    started[i] = (pool ? pool.run(book) : reader.readBook(book)).catch((e) => (e.message === 'no worker' ? reader.readBook(book) : Promise.reject(e)));
    started[i].catch(() => {});
  };
  try {
    for (const [n, book] of books.entries()) {
      if (job.stopped || job.cleared) break;
      showStatus(`Reading ${n + 1} of ${books.length}: ${book.path}`, { progress: books.length > 1 ? 100 * n / books.length : null });
      for (let k = n; k < n + (pool ? pool.size * 2 : 1); k++) start(k);
      let found;
      try {
        found = await started[n];
        if (found.skipped) { noData.push({ path: book.path, why: found.skipped, error: true }); continue; }
        if (found.fallback) { await loadSheetJS(); found = readWithSheetJS(await book.file.arrayBuffer(), book); }
      } catch (e) {
        if (job.cleared) break;
        noData.push({ path: book.path, why: `could not be read: ${faultOf(e)}`, error: true });
        continue;
      }
      if (!found.records.length && !found.exports.length && !found.sheets.some((s) => s.kind === 'qc')) noData.push({ path: book.path, why: 'no sheet with ID and the three QC columns, and not an input-set export' });
      taken(book, found);
      if (!pool) await new Promise((resolve) => setTimeout(resolve));
    }
  } finally {
    pool?.close();
  }
}

/* What a job adds: the snapshots, the TOML files, small, which say what the workbooks are for, and then the workbooks. */
async function loadFiles(got, job) {
  const books = got.list.sort(byPath), tomls = got.tomls.sort(byPath), noData = [...got.failed];
  if (job.cleared) return;
  /* The example makes way for the reader's own files. */
  if (!got.example && isExample() && (books.length || tomls.length || got.states.length)) reset(job);
  const states = await takeStates(got.states, noData);
  if (!books.length && !tomls.length) {
    if (states.length) { if (model) compareWith(snapshot); afterStates(states, noData); return; }
    if (job.stopped) { showStatus('Stopped before anything was read.'); return; }
    if (got.again || (noData.length && !got.others)) { showStatus(`Not read${got.again ? ' again' : ''}: ${some(noData.map((f) => `“${f.path}” ${f.why}`)) || 'there is no file in it now'}.${got.again ? ' What was read before stands.' : ''}`, { error: true }); return; }
    showStatus(`There is no workbook (.xlsx, .xlsm, .xlsb or .xls), TOML file or snapshot among what was added${got.others ? `, only ${plural(got.others, 'other file')}` : ''}.`, { error: true, files: noData });
    return;
  }
  await settlePlaces(got);
  /* A file that is as it was when it was read need not be read again. */
  const known = new Set([...loadedFiles, ...tomlFiles.map((t) => t.path)]), found = new Set([...books, ...tomls].map((b) => b.path));
  const isAsItWas = (b) => { const s = fileStamps.get(b.path); return known.has(b.path) && !!s && s.modified === b.file.lastModified && s.size === b.file.size; };
  const kept = [...books, ...tomls].filter(isAsItWas).length;
  const newBooks = books.filter((b) => !isAsItWas(b)), newTomls = await readTomls(tomls.filter((b) => !isAsItWas(b)), job, noData);
  const newRows = [], newSheets = [], newExports = [], read = [];
  await readBooks(newBooks, job, noData, (book, result) => { read.push(book); newSheets.push([book.path, result.sheets]); for (const r of result.records) newRows.push(asRow(r)); for (const e of result.exports) newExports.push({ ...e, path: book.path, folder: book.folder, name: book.name, set: book.name.replace(/\.[^.]+$/, '') }); });
  if (job.cleared) return;
  /* A file read again replaces what it gave before, and one that a folder read again no longer has is taken away. */
  const gone = new Set();
  if (!job.stopped && !got.failed.length) for (const root of got.roots) if (root.same) for (const p of known) if (p.startsWith(`${root.name}/`) && !found.has(p)) gone.add(p);
  const out = new Set([...read.map((b) => b.path), ...newTomls.map((t) => t.path), ...gone]), replaced = [...out].filter((p) => known.has(p));
  const first = !model;
  noteLastReading(replaced, got, read);
  rows = inFileOrder(rows.filter((r) => !out.has(r.path)).concat(newRows));
  validSheets = validSheets.filter((k) => !out.has(k.split('|||')[0]));
  for (const p of out) { otherSheets.delete(p); fileStamps.delete(p); fileHandles.delete(p); }
  for (const k of sheetInfo.keys()) if (out.has(k.split('|||')[0])) sheetInfo.delete(k);
  for (const [path, sheets] of newSheets) for (const s of sheets) {
    if (s.kind === 'qc') { validSheets.push(sheetId(path, s.name)); sheetInfo.set(sheetId(path, s.name), s); }
    else if (s.header) otherSheets.set(path, [...(otherSheets.get(path) || []), s]);
  }
  loadedFiles = loadedFiles.filter((p) => !out.has(p)).concat(read.map((b) => b.path)).sort(comparePaths);
  exportFiles = exportFiles.filter((e) => !out.has(e.path)).concat(newExports).sort((a, b) => byName(a.set, b.set) || comparePaths(a.path, b.path));
  tomlFiles = tomlFiles.filter((t) => !out.has(t.path)).concat(newTomls.map(({ from, ...t }) => t)).sort(byPath);
  for (const b of [...read, ...newTomls.map((t) => t.from)]) fileStamps.set(b.path, { modified: b.file.lastModified, size: b.file.size });
  for (const b of [...books, ...tomls]) if (b.handle && fileStamps.has(b.path)) fileHandles.set(b.path, b.handle);
  for (const root of got.roots) {
    /* Added in a way that cannot be repeated, a folder that was dropped before still can be. */
    const was = places.get(root.name);
    if (root.same && was && !root.handle && !root.entry) Object.assign(root, { handle: was.handle, entry: was.entry });
    places.set(root.name, root);
    if (root.folder && root.handle && !got.example) Kept.keep(root.handle);
  }
  readAt = new Date();
  diskNews = [];
  rebuildAll();
  showWorkspace(first);
  sayWhatWasRead({ job, got, books: newBooks, read, newRows, newExports, newTomls, kept, gone, replaced, noData, states });
}

/* When the last job ended, and what has changed on the disk since: paths. */
let readAt = null, diskNews = [];
/* The parameters of the files about to be replaced, as they were: the state "what the last reading replaced". */
function noteLastReading(replaced, got, read) {
  if (!model) return;
  const only = new Set(replaced), before = model.params.filter((e) => only.has(e.path)).map(factsOf);
  /* A workbook that is new in a folder read again is a change too. */
  for (const root of got.roots) if (root.same) for (const b of read) if (b.path.startsWith(`${root.name}/`)) only.add(b.path);
  if (!before.length && only.size === replaced.length) return;
  const was = lastReading;
  lastReading = baselineOf(before, { name: 'before the last reading', saved: readAt, kind: 'reading', only });
  if (snapshot && snapshot === was) snapshot = lastReading;
}
/* "3 parameters changed, 2 are new and 1 is gone." */
function changesInWords(lines) {
  const n = (only) => lines.filter((x) => x.only === only).length, is = (k) => (k === 1 ? 'is' : 'are'), out = [];
  for (const [k, says] of [[n(''), () => 'changed'], [n('b'), (x) => `${is(x)} new`], [n('a'), (x) => `${is(x)} gone`]]) if (k) out.push(`${out.length ? fmt(k) : plural(k, 'parameter')} ${says(k)}`);
  return `${some(out)}.`;
}
function sayWhatWasRead({ job, got, books, read, newRows, newExports, newTomls, kept, gone, replaced, noData, states }) {
  const say = [], actions = [];
  if (books.length) {
    const folders = new Set(read.map((b) => b.folder).filter(Boolean)).size, values = newExports.reduce((n, e) => n + e.values, 0), gave = [];
    if (newRows.length || !newExports.length) gave.push(plural(newRows.length, 'data point'));
    if (newExports.length) gave.push(`${plural(newExports.length, 'input-set export')} of ${plural(values, 'value')}`);
    say.push(`${job.stopped ? `Stopped after ${read.length} of ${plural(books.length, 'workbook')}` : `${plural(read.length, 'workbook')} read`}${folders ? ` from ${plural(folders, 'folder')}` : ''}: ${gave.join(' and ')}.`);
  }
  if (newTomls.length) {
    const names = newTomls.filter((t) => !t.error).map((t) => t.name.toLowerCase()), named = ['link.toml', 'data.toml'].filter((n) => names.includes(n));
    say.push(`${plural(newTomls.length, 'TOML file')} read: ${[plural(names.filter((n) => !named.includes(n)).length, 'calculation case'), ...named].join(', ')}.`);
  }
  if (kept) say.push(books.length || newTomls.length ? `${plural(kept, 'other file')} ${kept === 1 ? 'is as it was' : 'are as they were'}.` : `Nothing has changed: ${kept === 1 ? 'the file is as it was' : `the ${fmt(kept)} files are as they were`} when ${kept === 1 ? 'it was' : 'they were'} read.`);
  if (gone.size) say.push(`${plural(gone.size, 'file')} no longer there ${gone.size === 1 ? 'is' : 'are'} taken away.`);
  if (states.length) say.push(sayStates(states));
  if (noData.length) say.push(`${fmt(noData.length)} gave no data.`);
  if (replaced.length && lastReading && (books.length || gone.size)) {
    const { lines } = changesSince(lastReading);
    if (lines.length) { say.push(changesInWords(lines)); actions.push({ label: 'Show what changed', run: () => compareWith(lastReading) }); }
    else say.push('No parameter changed.');
  }
  showStatus(say.join(' '), { error: noData.some((f) => f.error) || (!rows.length && !tomlFiles.length && !exportFiles.length), files: noData, actions });
}

/* ---- Earlier states of the review --------------------------------------------------------------------- */
async function takeStates(list, noData) {
  const added = [];
  for (const s of list) {
    try {
      const base = readSnapshot(JSON.parse(await s.file.text()), s.name);
      const twin = snapshots.find((x) => +x.saved === +base.saved && x.count === base.count);
      if (!twin) snapshots.push(base);
      added.push(twin || base);
    } catch (e) { noData.push({ path: s.path, why: `could not be read as a snapshot: ${faultOf(e)}`, error: true }); }
  }
  snapshots.sort((a, b) => (a.saved || 0) - (b.saved || 0));
  if (added.length) snapshot = added.reduce((a, b) => ((b.saved || 0) > (a.saved || 0) ? b : a));
  return added;
}
const stateName = (base) => (base.kind === 'reading' ? `before the last reading${base.saved ? `, ${base.saved.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}` : base.saved ? base.saved.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : base.name || 'without a date');
const sayStates = (states) => (states.length === 1 ? `Comparing with the snapshot of ${stateName(states[0])} (${plural(states[0].count, 'parameter')}).` : `${plural(states.length, 'snapshot')} read; comparing with the latest, of ${stateName(snapshot)}.`);
function afterStates(states, noData) {
  showStatus(`${sayStates(states)}${model ? '' : ' Add the workbooks to see what has changed since.'}${noData.length ? ` ${fmt(noData.length)} gave no data.` : ''}`, { error: noData.some((f) => f.error), files: noData });
}

/* ---- The same once more, and what has changed on the disk ----------------------------------------------- */
const canReadAgain = () => [...places.values()].some((p) => p.handle || p.entry);
function readAgain() {
  const list = [...places.values()];
  /* A folder chosen where the browser gives no handle has to be chosen again: its dialog opens from the press itself. */
  if (!canReadAgain()) { (list.some((p) => p.folder) ? $('folder-input') : $('file-input')).click(); return; }
  enqueue(async (job) => {
    const got = await sameAgain(list.filter((p) => p.handle || p.entry), job);
    for (const p of list) if (!p.handle && !p.entry) got.failed.push({ path: p.name, why: 'was added in a way the browser does not let the page repeat: add it again' });
    return got;
  });
}
/* Have the files read changed since? Asked when the reader comes back to the page, of the files the browser has given handles to. */
let looking = false, lookedAt = 0;
async function lookForNews() {
  if (looking || jobs.size || !fileHandles.size || Date.now() - lookedAt < 3000) return;
  looking = true;
  try {
    const list = [...fileHandles], news = [];
    const may = await list[0][1].queryPermission?.({ mode: 'read' });
    if (may && may !== 'granted') return;
    for (let at = 0; at < list.length; at += 24) {
      await Promise.all(list.slice(at, at + 24).map(async ([path, handle]) => {
        try { const f = await handle.getFile(), s = fileStamps.get(path); if (s && (s.modified !== f.lastModified || s.size !== f.size)) news.push(path); }
        catch (e) { if (e.name === 'NotFoundError') news.push(path); }
      }));
      if (jobs.size) return;
    }
    if (news.length === diskNews.length && news.every((p) => diskNews.includes(p))) return;
    diskNews = news.sort(comparePaths);
    renderHead();
  } finally { looking = false; lookedAt = Date.now(); }
}

/* ---- Choosing -------------------------------------------------------------------------------------------- */
/*
  Where the browser has a dialog that gives the page the folder itself
  (Chrome and Edge), the folder can be read again without choosing it again.
  Elsewhere, and where that dialog is refused, the older one, which gives the
  files.
*/
async function chooseFolder() {
  if (typeof window.showDirectoryPicker !== 'function') { $('folder-input').click(); return; }
  let handle;
  try { handle = await window.showDirectoryPicker({ id: 'skb-qc', mode: 'read' }); }
  catch (e) { if (e.name !== 'AbortError') $('folder-input').click(); return; }
  openPlace(handle);
}
const openPlace = (handle) => enqueue(async (job) => { const got = nothingYet(); await allowed(handle); await lookInto(got, { name: handle.name, folder: handle.kind === 'directory', handle, entry: null }, job); return got; });
const chooseFiles = () => $('file-input').click();
/* The folders of earlier visits, on the start page. Drawn anew only when they are others: a press that has begun is lost with its button. */
let keptDrawn = '';
async function renderKept() {
  const list = await Kept.folders(), box = $('kept');
  const html = list.length ? `<span class="muted">Opened here before:</span>${list.map((f) => `<span class="qc-kept"><button type="button" class="link-btn" data-kept="${f.id}">${esc(f.name)}</button><button type="button" class="qc-x" data-forget="${f.id}" aria-label="Forget ${esc(f.name)}" title="Forget this folder">×</button></span>`).join('')}` : '';
  box.hidden = !list.length;
  if (html !== keptDrawn) { keptDrawn = html; redraw(box, html); }
  box.onclick = async (e) => {
    const open = e.target.closest('[data-kept]'), out = e.target.closest('[data-forget]');
    if (open) openPlace(list.find((f) => f.id === +open.dataset.kept).handle);
    else if (out) { await Kept.forget(+out.dataset.forget); await renderKept(); (box.querySelector('.link-btn') || $('folder-btn')).focus(); }
  };
}

/* ---- Taking all of it away ----------------------------------------------------------------------------------- */
function clearFiles(except = null) {
  for (const job of jobs) if (job !== except) job.cleared = true;
  rows = []; validSheets = []; loadedFiles = []; exportFiles = []; tomlFiles = []; cases = null; model = null;
  sheetInfo = new Map(); otherSheets = new Map(); fileStamps = new Map();
  snapshots = []; lastReading = null; snapshot = null; readAt = null; diskNews = [];
  places.clear(); fileHandles.clear(); texts.clear(); sourceKeys.clear();
}
