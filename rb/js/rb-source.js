/* ==========================================================================
   WHERE THE FILES CAME FROM

   A file opened from this computer, from an address or from Google Drive is
   known by where it came from for as long as it is open. That is what lets it be

     read again      a file that has changed on the disk since it was read has
                     a ↻ in its box, which reads it as it is now; what is open
                     in the tree, what is selected and the chart stay
                     (rb-place.js). The box's menu, by a right-click, reads
                     any of them again.
     told apart      two runs' results are often called the same in two
                     folders. The same file opened again is read again;
                     another of its name opens beside it, as "results (2).h5".
                     Of a folder dropped on the page its files are listed to
                     choose among, and two of one name told apart by the
                     folders they are in.
     linked to       a file from an address, with what is selected in it: a
                     link that opens the page with both (linkTo).

   Chrome and Edge give a page a handle to a file on the disk, by which it can
   be asked for again. Safari and Firefox give the file alone, which says
   neither where it is nor what became of it: of two of one name the reader is
   asked which it is.

   What was opened lately, for the next visit, is rb-recent.js. In VS Code the
   files are the extension's to open and to read again, and none is known here.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * @typedef {Object} FileSource
 * @property {string} name - What the file is called where it is
 * @property {string} as - What it is called here: its name, or with a number after it
 * @property {FileSystemFileHandle|null} handle - To a file on this computer, where the browser gives one
 * @property {string} [folder] - The folder it is in, where it was dropped with it
 * @property {string} url - The address it came from; '' for none
 * @property {boolean} [made] - Whether it is one of the example's, made here (rb-example.js)
 * @property {string} [drive] - Its ID in Google Drive, for one picked there (rb-drive.js)
 * @property {{modified: number, size: number}|null} was - The file on the disk as it was when it was read
 * @property {Map<string, Object>} opens - What it is open as, and the file that is: itself, or a run each of an assessment
 * @property {boolean} changed - Whether it has changed on the disk since
 */

/** Where the files open came from, those of them that are known. @type {FileSource[]} */
let _fileSources = [];

/** How often the files on the disk are looked at while the page is seen, in ms. */
const DISK_LOOK_MS = 5000;

/** Where a file open came from; undefined where that is not known. @returns {FileSource|undefined} */
function sourceOf(fileKey) {
  return _fileSources.find(({ opens }) => !!loadedFiles[fileKey] && opens.get(fileKey) === loadedFiles[fileKey]);
}

/**
 * Put down where a file that has been read came from.
 *
 * @param {Partial<FileSource> & {name: string, as: string}} source - A new one, or one known already
 * @param {string[]} names - What it was opened as; none where its reader chose no run of it
 */
function fileCameFrom(source, names) {
  if (!names.length) return;
  // (of an assessment, the runs opened before and not now are open still)
  const still = [...(source.opens || [])].filter(([key, file]) => loadedFiles[key] === file);
  Object.assign(source, {
    handle: source.handle || null, url: source.url || '', was: source.was || null, changed: false,
    opens: new Map([...still, ...names.map(name => [name, loadedFiles[name]])])
  });
  _fileSources = _fileSources.filter(other => other !== source && [...other.opens].some(([key, file]) => loadedFiles[key] === file));
  _fileSources.push(source);
  rememberOpened(source);
}

/** Whether a name is taken by a file that is open: by itself, or by the runs of an assessment. */
function fileNameTaken(name) {
  return !!loadedFiles[name] || openRunsOf(name).length > 0;
}

/** The files on their way from an address, by it: what each is to be called here, and the names it is open as when it has come. @type {Map<string, {as: string, opened: Promise<string[]>}>} */
const _filesComing = new Map();
const nameComing = (name) => [..._filesComing.values()].some(({ as }) => as === name);

/**
 * A name that no file has that is open or on its way: the file's own, or
 * with the folder it is in, where that is known, or else a number, before its
 * ending.
 *
 * @param {string} name
 * @param {string} [folder]
 * @returns {string}
 */
function freeFileName(name, folder = '') {
  const tell = (by) => (RB_FILE_ENDING.test(name) ? name.replace(RB_FILE_ENDING, ending => ` (${by})${ending}`) : `${name} (${by})`);
  const taken = (as) => fileNameTaken(as) || nameComing(as);
  if (!taken(name)) return name;
  if (folder && !taken(tell(folder))) return tell(folder);
  let n = 2;
  while (taken(tell(n))) n++;
  return tell(n);
}

/* ── from this computer ─────────────────────────────────────────────────── */

/**
 * Open > Files on this computer: by the browser's dialog that gives handles
 * to them, or by the page's file input where there is none.
 */
async function chooseFiles() {
  const input = document.getElementById('fileInput');
  if (typeof window.showOpenFilePicker !== 'function') { input.click(); return; }
  let handles;
  try {
    handles = await window.showOpenFilePicker({
      id: 'data-browser', multiple: true,
      types: [{ description: 'Data files', accept: { 'application/octet-stream': input.accept.split(',') } }]
    });
  } catch (e) {
    if (e && e.name === 'AbortError') return;   // (closed with nothing chosen)
    ignoreFailure('chooseFiles', e);            // a frame that may not: the input may
    input.click();
    return;
  }
  const files = await Promise.all(handles.map(handle => handle.getFile().catch(() => null)));
  await openFiles(files.filter(Boolean), handles.filter((_, i) => files[i]));
}

/** How many files of a folder are listed at most, how many things in it looked at, and how deep. */
const FOLDER_FILES_MAX = 200;
const FOLDER_LOOK_MAX = 5000;
const FOLDER_DEEPEST = 8;

/**
 * Open what has been dropped on the page: files, and of a folder those the
 * reader chooses.
 *
 * @param {DataTransfer} dropped
 * @returns {Promise<void>}
 */
async function openDrop(dropped) {
  // The browser's handles, and its word on what is a folder, have to be asked
  // for within the drop itself; the handles come a moment later.
  const things = [...(dropped.items || [])].filter(item => item.kind === 'file').map((item) => {
    const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
    let handle = null;
    try { handle = typeof item.getAsFileSystemHandle === 'function' ? item.getAsFileSystemHandle() : null; } catch (e) { ignoreFailure('openDrop', e); }
    return { entry, file: entry && entry.isDirectory ? null : item.getAsFile(), handle: Promise.resolve(handle).catch(() => null) };
  });
  const files = Array.from(dropped.files);
  if (!things.some(({ entry }) => entry && entry.isDirectory)) {
    await openFiles(files, things.map(({ handle }) => handle));
    return;
  }
  const chosen = [];
  for (const { entry, file, handle } of things) {
    if (file) chosen.push({ file, handle: await handle });
    else if (entry && entry.isDirectory) chosen.push(...await chooseInFolder(entry, await handle));
  }
  await openFiles(chosen.map(({ file }) => file), chosen.map(({ handle }) => handle), chosen.map(({ folder }) => folder || ''));
}

/**
 * The files in a folder that the page opens, those of them that its reader
 * chooses: where there is one alone, that.
 *
 * @param {FileSystemDirectoryEntry} entry
 * @param {FileSystemHandle|null} handle - The browser's handle to it, where it gives one
 * @returns {Promise<{file: File, handle: FileSystemFileHandle|null, folder: string}[]>}
 */
async function chooseInFolder(entry, handle) {
  const found = [];
  let seen = 0;
  // What is in a folder, by handles, which can be read again, or else by the older way that every browser has
  const inside = async (at) => {
    if (at.kind === 'directory') {
      const out = [];
      for await (const one of at.values()) out.push({ name: one.name, isFolder: one.kind === 'directory', at: one });
      return out;
    }
    const reader = at.createReader();
    const out = [];
    for (;;) {
      const some = await new Promise((resolve, reject) => { reader.readEntries(resolve, reject); });
      if (!some.length) return out;
      for (const one of some) out.push({ name: one.name, isFolder: one.isDirectory, at: one });
      if (out.length > FOLDER_LOOK_MAX) return out;
    }
  };
  const walk = async (at, path, depth) => {
    const things = (await inside(at)).filter(({ name }) => !name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    for (const { name, isFolder, at: one } of things) {
      if (++seen > FOLDER_LOOK_MAX || found.length >= FOLDER_FILES_MAX) return;
      if (isFolder && depth < FOLDER_DEEPEST) await walk(one, [...path, name], depth + 1);
      else if (!isFolder && RB_FILE_ENDING.test(name)) {
        const file = one.kind ? await one.getFile() : await new Promise((resolve, reject) => { one.file(resolve, reject); });
        if (TEXT_ENDING.test(name) && !await textHoldsTable(await file.slice(0, TABLE_HEAD).arrayBuffer())) continue;
        found.push({ file, handle: one.kind ? one : null, folder: path[path.length - 1], path: [...path.slice(1), name].join('/') });
      }
    }
  };
  setFileLoadProgress(null, `Looking in ${entry.name}…`);
  try {
    await walk(handle && handle.kind === 'directory' ? handle : entry, [entry.name], 0);
  } catch (e) {
    reportFailure('chooseInFolder', e, { userMessage: `Could not look in ${entry.name}.` });
  }
  hideFileLoadTicker();
  if (!found.length) notifyUser(`There is no file in ${entry.name} that this page opens.`);
  if (found.length < 2) return found;
  const chosen = await rbAskChoices({
    title: `Files in ${entry.name}`,
    message: found.length >= FOLDER_FILES_MAX ? `The first ${FOLDER_FILES_MAX} that this page opens. Choose those to open.` : `${found.length} that this page opens. Choose those to open.`,
    okLabel: 'Open', allLabel: 'All of them',
    choices: found.map(({ file, path }) => ({ label: path, detail: `${kvotFormatBytes(file.size)} · saved ${momentText(file.lastModified)}`, checked: found.length <= 8 }))
  });
  return (chosen || []).map(i => found[i]);
}

/**
 * Open files from this computer, chosen or dropped. One that cannot be
 * opened is told of, and the others open all the same.
 *
 * @param {File[]} files
 * @param {(FileSystemHandle|null|Promise<FileSystemHandle|null>)[]} [handles] - The browser's handles to them, where it gives them
 * @param {string[]} [folders] - The folders they are in, where they are known
 * @returns {Promise<void>}
 */
async function openFiles(files, handles = [], folders = []) {
  if (!files.length) return;
  showFileLoadTicker(0, files.length, 'Starting…');
  try {
    await waitForH5Wasm();
    for (const [i, file] of files.entries()) {
      updateFileLoadTicker(i, files.length, file.name);
      try {
        const handle = await handles[i];
        await openFileFromDisk(file, handle && handle.kind === 'file' ? handle : null, folders[i] || '');
      } catch (err) {
        /*
          Report and carry on to the next file. This used to raise a modal,
          which halted a multi-file drop until the user dismissed it — once per
          bad file — and then continued regardless of what they clicked.
        */
        reportFailure('fileInput:load', err, { told: notOpened(file.name, err) });
      }
    }
    await showOpenedFiles(files.length);
  } catch (err) {
    hideFileLoadTicker();
    reportFailure('fileInput:handler', err, { userMessage: 'Adding files failed.' });
  }
}

/** One file from this computer: read again where it is open already, and beside another of its name. */
async function openFileFromDisk(file, handle, folder) {
  const known = await sourceOnDisk(file, handle, folder);
  if (known === null) return;   // (asked, and called off)
  await readFromDisk(known || { name: file.name, as: freeFileName(file.name, folder), handle, folder }, file);
}

/**
 * Which file open is this one: by its handle where the browser gives one, and
 * else by its name and by asking.
 *
 * @param {File} file
 * @param {FileSystemFileHandle|null} handle
 * @param {string} folder - The one it is in, where that is known
 * @returns {Promise<FileSource|undefined|null>} Undefined where it is none of them; null where the reader, asked, called it off
 */
async function sourceOnDisk(file, handle, folder) {
  const open = _fileSources.filter(({ opens }) => [...opens].some(([key, was]) => loadedFiles[key] === was));
  if (handle) {
    for (const source of open) {
      if (source.handle && await source.handle.isSameEntry(handle).catch(() => false)) return source;
    }
  }
  if (!fileNameTaken(file.name)) return undefined;
  // (sent here by another page: that one gives way, as it always has)
  const there = open.find(source => source.as === file.name);
  if (!there) return { name: file.name, as: file.name, handle };
  if ((handle && there.handle) || there.url || there.made || there.drive || (folder && there.folder && folder !== there.folder)) return undefined;
  if (there.was && there.was.modified === file.lastModified && there.was.size === file.size) return there;
  const answer = await rbAsk({
    title: `${file.name} is open already`,
    message: 'Is this the same file, to be read as it is now, or another one of that name?',
    okLabel: 'The same: read it again', otherLabel: 'Another: open both'
  });
  return answer === null ? null : answer === 'other' ? undefined : there;
}

/**
 * Read a file from the disk, by the name it has here: one open under that name
 * gives way to it. Of an assessment chosen anew the reader is asked which runs
 * to open, as for the first time; read again, the ones that are open are, or
 * those that `reopen` says were.
 */
async function readFromDisk(source, file, { again = false, reopen = again ? openRunsOf(source.as) : null } = {}) {
  const { as } = source;
  let names;
  // A file that is written out as HDF5 in memory is read whole.
  if (wantsLazyFile(file) && !await opensWhole(as, file)) {
    // Read from disk as it is looked at, in a worker, whatever its size: see
    // rb-lazy.js. The limit below is for reading it whole.
    names = [await ingestHdf5Lazy(as === file.name ? file : new File([file], as), 'fileInput:load')];
  } else {
    /*
      Checked before the read, not after. An HDF5 result set is read into
      memory whole and then copied into the h5wasm filesystem, so an oversized
      file costs twice its own size and gave no signal at all beyond a tab
      that stopped responding.
    */
    const size = kvotFileTooLarge(file, KVOT_FILE_SIZE_LIMITS.dataset);
    if (size.tooLarge) throw new Error(size.reason);
    names = await ingestFileBuffer(as, await file.arrayBuffer(), 'fileInput:load', { reopen });
  }
  if (names.length) source.was = { modified: file.lastModified, size: file.size };
  fileCameFrom(source, names);
}

/* ── from an address ────────────────────────────────────────────────────── */

/**
 * Open the file at an address: one open from there already is read again,
 * one on its way from there is waited for, and one of another address with
 * the same name opens beside it. An address on GitHub that shows a file is
 * taken for the file (githubFetchPlan).
 *
 * @param {string} address
 * @param {Object} [how]
 * @param {string} [how.context] - Label for failure reporting
 * @param {function(string, number, number|null): void} [how.onProgress] - Told the file's name, and how much of it has come
 * @param {boolean} [how.again] - Of an assessment: the runs that are open, without asking which
 * @param {string[]|null} [how.reopen] - Or these
 * @param {string} [how.as] - What it is to be called here, where that is known
 * @returns {Promise<string[]>} The names it is open as
 */
async function openAddress(address, { context = 'openAddress', onProgress = null, again = false, reopen = null, as = '' } = {}) {
  let parsed;
  try { parsed = new URL(address, window.location.href); } catch (_) { throw new Error('Invalid URL format.'); }
  const plan = githubFetchPlan(parsed);
  const name = hdf5FileNameFromUrl(parsed);
  // (a blob: address is of this moment, and of no use later)
  const url = /^https?:$/.test(parsed.protocol) ? parsed.href : '';
  const coming = _filesComing.get(url);
  if (coming) return coming.opened;
  const known = url && _fileSources.find(source => source.url === url && [...source.opens.keys()].some(key => sourceOf(key) === source));
  const there = _fileSources.find(source => source.as === name && source.opens.size && [...source.opens.keys()].some(key => sourceOf(key) === source));
  const source = known || { name, as: as || (url && (there || nameComing(name)) ? freeFileName(name) : name), url };
  const opened = (async () => {
    const names = await ingestHdf5FromUrl(plan ? plan.url : parsed.href, context,
                                          onProgress && ((read, total) => onProgress(source.as, read, total)),
                                          plan ? plan.headers : null, { as: source.as, reopen: again ? openRunsOf(source.as) : reopen });
    if (url) fileCameFrom(source, names);
    return names;
  })();
  if (url) _filesComing.set(url, { as: source.as, opened });
  try {
    return await opened;
  } finally {
    _filesComing.delete(url);
  }
}

/**
 * Whether an address can be put in a list or in a link: not one that holds a
 * password, a token or a signature, which let in whoever has the address.
 */
function addressIsPlain(url) {
  let parsed;
  try { parsed = new URL(url); } catch (_) { return false; }
  return /^https?:$/.test(parsed.protocol) && !parsed.username && !parsed.password
    && ![...parsed.searchParams.keys()].some(name => /token|sig|key|auth|pass|pwd|secret|cred|session|jwt|ticket|code/i.test(name));
}

/**
 * A link that opens the page with these items selected. What it says comes
 * after its #, which a browser does not send to this site.
 *
 * @param {Selection} selection
 * @returns {string|null} None where a file they are drawn from did not come from an address that can be given away
 */
function linkTo({ items }) {
  if (rbInVsCode() || !items.length) return null;
  const merged = items.some(({ fileKey }) => !fileKey);
  const files = merged ? getEnabledFiles() : [...new Set(items.map(({ fileKey }) => fileKey))];
  const sources = files.map(sourceOf);
  if (!files.length || sources.some(source => !source || source.opens.size > 1 || !addressIsPlain(source.url))) return null;
  const said = new URLSearchParams();
  for (const { url } of sources) said.append('url', url);
  if (merged && files.length > 1) said.append('trees', getTreeMode());
  for (const { path, fileKey } of items) said.append('path', fileKey && files.length > 1 ? `${files.indexOf(fileKey) + 1}:${path}` : path);
  // (a slash and a colon mean nothing after a #, and the addresses are read more easily with them)
  return `${window.location.origin}${window.location.pathname}#${String(said).replace(/%2F/g, '/').replace(/%3A/g, ':')}`;
}

/**
 * Open what the page's own address names, if anything: `url`, once for each
 * file, and `path`, for what is to be selected in them (linkTo). After its #
 * or, as other pages send a file here (rb-handoff.js), in its query. Of a
 * reader who has chosen something else by the time the files have come, that
 * stays selected.
 *
 * @returns {Promise<void>}
 */
async function openFromPageAddress() {
  const { hash, search } = window.location;
  const said = new URLSearchParams(/^#url=/.test(hash) ? hash.slice(1) : search);
  const urls = said.getAll('url').filter(Boolean);
  if (!urls.length) { if (/[#?&]url=/.test(hash + search)) expectFile(''); return; }

  const before = selectionNow();
  let from = null;
  try { from = new URL(urls[0], window.location.href); } catch (e) { ignoreFailure('openFromPageAddress', e); }   // (told of below)
  expectFile(urls.length > 1 ? `Opening the ${urls.length} files that the link names…` : from ? `Opening ${hdf5FileNameFromUrl(from)} from ${from.host}…` : 'Opening the file that the link names…');
  setFileLoadProgress(0, 'Loading…');
  const files = [];
  for (const url of urls) {
    try {
      const names = await openAddress(url, {
        context: 'openFromPageAddress',
        onProgress: (name, read, total) => setFileLoadProgress(total ? read / total : null,
          total ? `Loading ${kvotFormatBytes(read)} of ${kvotFormatBytes(total)}…` : `Loading ${kvotFormatBytes(read)}…`)
      });
      files.push(names[0] || null);
    } catch (err) {
      files.push(null);
      reportFailure('openFromPageAddress', err, { told: notOpened('The file at the address in the link', err) });
    }
  }
  if (!files.some(Boolean)) { hideFileLoadTicker(); expectFile(''); return; }
  const trees = said.get('trees');
  if (files.length > 1 && (trees === 'union' || trees === 'intersect') && nothingChosenSince(before)) showTreeModeAs(trees);
  await showOpenedFiles();
  expectFile('');
  const paths = said.getAll('path');
  if (nothingChosenSince(before)) await selectAsLinked(paths, files);
  else if (paths.length) {
    notifyUser(`What the link names is open, and not selected, as you had chosen something else by then: ${paths[0]}${paths.length > 1 ? ` and ${paths.length - 1} more` : ''} in ${files.filter(Boolean).join(', ')}.`);
  }
}

/** Select what a link names: datasets, or groups; what is not in its file is told of. */
async function selectAsLinked(paths, files) {
  const merged = isIntersectMode() || isUnionMode();
  const found = [];
  const missing = [];
  for (const text of paths) {
    const [, place, path] = /^(?:(\d{1,3}):)?(\/.*)$/.exec(text) || [];
    const file = files[place ? Number(place) - 1 : 0];
    if (!path || !file) continue;
    const holder = (merged ? files.filter(Boolean) : [file]).find(key => checkIfPathExistsInFile(key, path));
    const node = holder && FileService.get(loadedFiles[holder], path);
    if (node && ['Group', 'Dataset', 'Damaged'].includes(node.type)) found.push({ path, fileKey: merged ? null : file, isGroup: node.type === 'Group' });
    else missing.push(path);
  }
  if (missing.length) notifyUser(`The link names ${missing[0]}${missing.length > 1 ? ` and ${missing.length - 1} more` : ''}, which ${missing.length > 1 ? 'are' : 'is'} not in the file.`);
  if (!found.length) return;
  const isGroup = found[0].isGroup;
  const items = found.filter(item => item.isGroup === isGroup).slice(0, RANGE_MAX);
  putSelection({ mode: !isGroup ? 'multi' : items.length > 1 && items.every(groupDrawsChart) ? 'groups' : 'group',
                 items: isGroup && !items.every(groupDrawsChart) ? items.slice(0, 1) : items });
  await revealSelection(undefined, { all: true });
}

window.addEventListener('hashchange', () => { if (/^#url=/.test(window.location.hash)) openFromPageAddress(); });

/* ── read again ─────────────────────────────────────────────────────────── */

/**
 * Read a file again from where it came from. One that cannot be read any
 * more stays as it is.
 *
 * @param {string} fileKey
 * @returns {Promise<void>}
 */
async function readFileAgain(fileKey) {
  const source = sourceOf(fileKey);
  if (!source || (!source.handle && !source.url)) return;
  setFileLoadProgress(null, `Reading ${source.as} again…`);
  try {
    await waitForH5Wasm();
    if (source.handle) {
      if (!await mayRead(source.handle)) throw new Error('the browser was not let read it');
      await readFromDisk(source, await source.handle.getFile(), { again: true });
    } else {
      await openAddress(source.url, { context: 'readFileAgain', again: true });
    }
    await showOpenedFiles();
  } catch (err) {
    hideFileLoadTicker();
    if (err && err.name === 'NotFoundError') notifyUser(`${source.name} is no longer where it was. What is shown is what it held before.`);
    else reportFailure('readFileAgain', err, { told: `${source.as} could not be read again. ${whyNotRead(source.as, err)} What is shown is what it held before.` });
  }
}

/** Whether the page may read a file by its handle: the browser asks its reader, once a visit. */
async function mayRead(handle) {
  const how = { mode: 'read' };
  if (typeof handle.queryPermission !== 'function' || await handle.queryPermission(how) === 'granted') return true;
  return typeof handle.requestPermission === 'function' && await handle.requestPermission(how) === 'granted';
}

/** The files the reader has been told of that no more can be read of (tellNotOnDisk). @type {WeakSet<Object>} */
const _notOnDiskTold = new WeakSet();

/**
 * A large file, which is read a piece at a time as it is looked at, is not on
 * the disk as it was when it was opened: a browser reads nothing more of such
 * a one. Tell the reader, once, and how to go on.
 *
 * @param {string} fileKey
 * @returns {Promise<void>}
 */
async function tellNotOnDisk(fileKey) {
  const file = loadedFiles[fileKey];
  if (!file || _notOnDiskTold.has(file)) return;
  _notOnDiskTold.add(file);
  const source = sourceOf(fileKey);
  let what = 'has been changed, moved or removed on the disk since it was opened';
  let next = ': open it again';
  if (source && source.handle) {
    try {
      await source.handle.getFile();
      source.changed = true;
      markChangedFiles();
      what = 'has changed on the disk since it was opened';
      next = ': the ↻ in its box reads it as it is now';
    } catch (e) {
      what = 'is no longer where it was';
      next = '';
    }
  }
  notifyUser(`${fileKey} ${what}. What is shown is what it held before, and no more of it can be read${next}.`);
}

let _diskLookedAt = 0;
let _lookingAtDisk = false;

/** See whether the files open have changed on the disk since they were read, and mark the boxes of those that have. */
async function lookAtDisk() {
  if (_lookingAtDisk || document.visibilityState !== 'visible') return;
  _lookingAtDisk = true;
  _diskLookedAt = Date.now();
  try {
    let news = false;
    for (const source of _fileSources) {
      const { was } = source;
      if (!source.handle || !was) continue;
      let file;
      // (gone, or not to be read just now: what is shown is still what it held)
      try { file = await source.handle.getFile(); } catch (e) { continue; }
      if (source.was !== was) continue;   // (read again meanwhile)
      const changed = file.lastModified !== was.modified || file.size !== was.size;
      news = news || changed !== source.changed;
      source.changed = changed;
    }
    if (news) markChangedFiles();
  } finally {
    _lookingAtDisk = false;
  }
}
window.addEventListener('focus', () => { lookAtDisk(); });
document.addEventListener('visibilitychange', () => { lookAtDisk(); });
setInterval(() => { if (Date.now() - _diskLookedAt >= DISK_LOOK_MS) lookAtDisk(); }, DISK_LOOK_MS);

/** The ↻ in the boxes of the files that have changed on the disk, and in no others. */
function markChangedFiles() {
  for (const box of document.querySelectorAll('#fileTabs .file-tab')) {
    const fileKey = box.getAttribute('data-file');
    const source = sourceOf(fileKey);
    const mark = box.querySelector('.file-tab-again');
    if (!source || !source.changed) {
      if (mark) mark.remove();
      continue;
    }
    if (mark) continue;
    const button = _el('button', 'file-tab-again');
    button.type = 'button';
    button.title = 'It has changed on the disk since it was read: read it again';
    button.setAttribute('aria-label', `${fileKey} has changed on the disk since it was read: read it again`);
    // (drawn, as ∅ ∩ ∪ are: the page's typeface has no such sign)
    button.innerHTML = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 6a4 4 0 1 1-1.3-2.95M10 1.2v2.4H7.6"/></svg>';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      hideFileTabTooltip(event);
      readFileAgain(fileKey);
    });
    box.querySelector('.file-tab-close').before(button);
  }
}

/** What is known of a file where it came from, for its box's tooltip: '' for nothing. */
function fileFactsText(fileKey) {
  const source = sourceOf(fileKey);
  if (!source) return '';
  const { was, url, changed } = source;
  const facts = [];
  if (was) facts.push(kvotFormatBytes(was.size), `saved ${momentText(was.modified)}`);
  if (url && addressIsPlain(url)) facts.push(url);
  if (changed) facts.push('changed on the disk since it was read');
  return facts.join(' · ');
}

/** A moment to read beside others: "today 14:02", or "23 Dec 2026 14:02". */
function momentText(ms) {
  const when = new Date(ms);
  if (Number.isNaN(when.getTime())) return '';
  const time = `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
  if (when.toDateString() === new Date().toDateString()) return `today ${time}`;
  return `${when.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][when.getMonth()]} ${when.getFullYear()} ${time}`;
}

/* ── a box's menu ───────────────────────────────────────────────────────── */

/**
 * What can be done with a file, by a right-click on its box or, with the
 * keyboard on it, the menu key.
 *
 * @param {MouseEvent} event - The browser's own 'contextmenu'
 * @param {string} fileKey
 */
function openFileMenu(event, fileKey) {
  event.preventDefault();
  hideFileTabTooltip(event);
  const box = event.currentTarget;
  const source = sourceOf(fileKey);
  const others = fileOrder.filter(key => key !== fileKey);
  const ticked = getEnabledFiles();
  const other = ticked.includes(fileKey) ? ticked.find(key => key !== fileKey) : undefined;
  const link = linkTo({ mode: 'group', items: [{ path: '/', fileKey }] });
  const items = [];
  if (source && (source.handle || source.url)) {
    items.push({ text: 'Read it again', title: source.handle ? 'The file as it is on the disk now' : 'The file as it is at its address now', action: () => { readFileAgain(fileKey); } });
  }
  if (other) items.push({ text: `Compare with ${other}…`, title: 'What differs between the two files', action: () => { openComparison(ticked.filter(key => key === fileKey || key === other).map(key => ({ fileKey: key, base: '/' }))); } });
  if (others.length && !(ticked.length === 1 && ticked[0] === fileKey)) {
    items.push({ text: 'Show only this file', title: 'Tick this one and none of the others', action: () => { tickOnly(fileKey); } });
  }
  if (link) items.push({ text: 'Copy a link to it', title: 'A link that opens this page with the file', action: () => { copyAndSay(link, 'The link'); } });
  if (items.length) items.push(null);
  items.push({ text: 'Close', action: () => { closeFileBox(fileKey, true); } });
  if (others.length) items.push({ text: others.length > 1 ? 'Close the others' : 'Close the other', action: () => { closeForNow(others); } });
  const check = box.querySelector('.file-tab-check');
  const place = box.getBoundingClientRect();
  // (from the keyboard there is no pointer: under the box)
  const byKeys = event.button !== 2 || (!event.clientX && !event.clientY);
  openMenuAt({ label: `The file ${fileKey}`, head: fileKey, items, back: check,
               x: byKeys ? place.left : event.clientX, y: byKeys ? place.bottom + 2 : event.clientY });
}

/** Tick one file and no other. */
function tickOnly(fileKey) {
  for (const key of fileOrder) fileStates[key] = key === fileKey;
  updateTabs();
}

/** Close files, one after another: the tree is drawn when the last is gone. */
async function closeFiles(keys) {
  for (const key of keys) await removeFile(key);
}
