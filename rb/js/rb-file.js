/* ==========================================================================
   THE FILES THAT ARE OPEN

   Which files are ticked and the tree's mode over them, a file ticked,
   unticked or closed, and how a file's bytes come in whatever brought them
   (BUFFER INGESTION, below). What of the tree and the selection stays when
   the files change is in rb-place.js.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * Get list of filenames for currently enabled (visible) files.
 * Maintains the order from fileOrder array.
 * 
 * @returns {string[]} Array of enabled filenames in display order
 */
function getEnabledFiles() {
  return fileOrder.filter(key => fileStates[key] && !!getFileOrNull(key));
}

/**
 * Get the filename of the first enabled file.
 * This file's structure is used to render the tree view.
 * 
 * @returns {string|null} Filename of first enabled file, or null if none enabled
 */
function getTreeFile() {
  const enabledFiles = getEnabledFiles();
  return enabledFiles.length > 0 ? enabledFiles[0] : null;
}

/**
 * Get the current tree display mode.
 * @returns {'separated'|'intersect'|'union'}
 */
function getTreeMode() {
  if (getEnabledFiles().length < 2) return 'separated';
  const active = document.querySelector('#treeModeContainer button.active');
  return (active && active.dataset.value) || 'separated';
}

/**
 * Check if intersect mode is active.
 * @returns {boolean}
 */
function isIntersectMode() {
  return getTreeMode() === 'intersect';
}

/**
 * Check if union mode is active.
 * @returns {boolean}
 */
function isUnionMode() {
  return getTreeMode() === 'union';
}

/**
 * Set the tree's mode buttons to a mode. The tree is not drawn: a click on a
 * button does that (toggleTreeMode).
 *
 * @param {'separated'|'intersect'|'union'} mode
 */
function showTreeModeAs(mode) {
  document.querySelectorAll('#treeModeContainer button').forEach((b) => {
    b.classList.toggle('active', b.dataset.value === mode);
    b.setAttribute('aria-pressed', String(b.dataset.value === mode));
  });
}

/**
 * Get the list of files to use for info/charts.
 * In separated mode with a specific file selected, returns just that file.
 * In intersect/union modes, returns all enabled files.
 * @returns {string[]}
 */
function getEffectiveFiles() {
  if (isIntersectMode() || isUnionMode()) {
    return getEnabledFiles();
  }
  if (selectedFileKey && loadedFiles[selectedFileKey]) {
    return [selectedFileKey];
  }
  return getEnabledFiles();
}

/**
 * Toggle a file's enabled/disabled state and update the UI.
 * Enabled files contribute data to charts; disabled files are hidden.
 * 
 * @param {string} fileName - The filename to toggle
 */
function toggleFileState(fileName) {
  fileStates[fileName] = !fileStates[fileName];
  kvotTrace('[toggleFileState]', fileName, 'newState=', fileStates[fileName]);

  // Immediate visual update: change the box's class so colour/state
  // responds instantly without waiting for the expensive tree recalculation.
  try {
    const tabs = document.querySelectorAll('.file-tab');
    for (const t of tabs) {
      if (t.getAttribute('data-file') === fileName) {
        t.classList.toggle('enabled', !!fileStates[fileName]);
        t.classList.toggle('disabled', !fileStates[fileName]);
        // The tick too, when the toggle did not come from it (a click on the
        // box's edge, or a call); the numbers follow with updateTabs.
        const tick = t.querySelector('.file-tab-check');
        if (tick) tick.checked = !!fileStates[fileName];
        break;
      }
    }
  } catch (e) { ignoreFailure('toggleFileState', e); }

  // The numbers, the tree and the selection follow in updateTabs.
  scheduleUpdateTabs();
}

/**
 * Schedule an updateTabs call with debounce so rapid tab toggles are coalesced
 * into a single tree refresh. Useful when users rapidly enable/disable files.
 */
function scheduleUpdateTabs(delay = UPDATE_TABS_DEBOUNCE_MS) {
  if (_updateTabsDebounceTimer) clearTimeout(_updateTabsDebounceTimer);
  _updateTabsDebounceTimer = setTimeout(() => {
    _updateTabsDebounceTimer = null;
    updateTabs();
  }, delay);
}

/**
 * Remove a file completely from the viewer.
 * Cleans up all references and updates the UI. If this was the last
 * file, resets the viewer to its initial empty state.
 * 
 * @param {string} fileName - The filename to remove
 * @param {Object} [how]
 * @param {boolean} [how.keep] - Whether the file itself is left open, for it to be had back (closeForNow)
 * @returns {Promise<void>}
 */
async function removeFile(fileName, { keep = false } = {}) {
  const wasEnabled = !!fileStates[fileName];

  closeFileTree(fileName);
  if (keep) delete loadedFiles[fileName];
  else releaseLoadedFile(fileName);
  delete fileStates[fileName];
  delete loadedFileBuffers[fileName];
  fileOrder = fileOrder.filter(k => k !== fileName);
  // (with the last file goes the way the trees were put together)
  if (!fileOrder.length) showTreeModeAs('separated');
  
  if (!wasEnabled) {
    // A file that is not ticked is in neither the tree nor the selection:
    // only its box goes.
    try {
      const tab = document.querySelector(`.file-tab[data-file="${CSS.escape(fileName)}"]`);
      if (tab) tab.remove();
    } catch (e) { ignoreFailure('removeFile', e); }
    comparisonFollowsFiles();
    return;
  }

  // The tree and the selection without it
  updateTabs();
  
  if (getEnabledFiles().length === 0) {
    // No enabled files - show initial placeholder
    currentTreeFile = null;
    showTreeStartNote();
  }
}

/* ==========================================================================
   BUFFER INGESTION

   Every way of getting a file into this page — the picker, a drop, the URL
   dialog, the sample-data list, a postMessage handoff — ends in the same four
   steps: validate the bytes, write them into the h5wasm filesystem, open a
   handle, and register the file. That sequence used to be copied at each call
   site; it lives here now so a new transport is a fetch plus one call.
   ========================================================================== */

/**
 * The files read past the end they give for themselves (raiseHdf5End), by the
 * file as it is open: what each says, how long it is, and a copy of it that
 * says so, null where the page does not have its bytes.
 *
 * @type {WeakMap<Object, {said: number, size: number, copy: (function(): Blob)|null}>}
 */
const _readPastEnd = new WeakMap();
/** Of those, the ones opened just now, which the reader is still to be told of. @type {string[]} */
let _readPastEndUntold = [];

/** A file is open that was read past the end it gives for itself. */
function noteReadPastEnd(fileKey, { said, size }, copy) {
  _readPastEnd.set(loadedFiles[fileKey], { said, size, copy });
  _readPastEndUntold.push(fileKey);
}

/** Tell the reader of the files just opened that say they end before they do, once they are all in. */
function tellReadPastEnd() {
  const names = _readPastEndUntold.filter(key => _readPastEnd.has(loadedFiles[key]));
  _readPastEndUntold = [];
  if (!names.length) return;
  const { said, size } = _readPastEnd.get(loadedFiles[names[0]]);
  notifyUser((names.length === 1
    ? `${names[0]} says that it ends before it does: ${kvotFormatBytes(said)} of its ${kvotFormatBytes(size)}. All of it is read here`
    : `${names.length} of the files say that they end before they do. All of each is read here`)
    + ', but not by other programs: its own row in the tree tells more.');
}

/**
 * Mount an in-memory HDF5 file and register it under a display name.
 *
 * Does not refresh the tree — callers usually load several files and want a
 * single updateTabs(true) at the end.
 *
 * @param {string} fileName - Display name; an existing file of this name is replaced
 * @param {ArrayBuffer} buffer - Raw file bytes
 * @param {string} [context] - Label for failure reporting
 * @returns {Promise<string>} The display name the file was registered under
 * @throws {Error} If the bytes are empty, oversized, not HDF5, or h5wasm is unavailable
 */
async function ingestHdf5Buffer(fileName, buffer, context = 'ingestHdf5Buffer') {
  if (!buffer || typeof buffer.byteLength !== 'number' || buffer.byteLength === 0) {
    throw new Error(`${fileName} is empty.`);
  }

  /*
    The picker checks size before reading, which is better because it avoids
    the read entirely. This is the backstop for the transports that hand over
    bytes already in memory, where there is nothing to check beforehand.
  */
  if (buffer.byteLength > KVOT_FILE_SIZE_LIMITS.dataset) {
    throw new Error(kvotFileTooLarge({ name: fileName, size: buffer.byteLength },
                                     KVOT_FILE_SIZE_LIMITS.dataset).reason);
  }

  const h5Check = validateHdf5Buffer(buffer);
  if (!h5Check.ok) throw new Error(`${fileName}: ${h5Check.reason}`);
  const pastEnd = raiseHdf5End(buffer, buffer.byteLength);

  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  if (!FS || !File) throw new Error('h5wasm not ready');

  /*
    Writing the buffer into the h5wasm filesystem blocks the main thread for
    about a second per 100 MB. Yielding first lets whatever the caller put in
    the ticker actually reach the screen before that happens.
  */
  await yieldForPaint();

  const internalName = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}.h5`;
  FS.writeFile('/' + internalName, new Uint8Array(buffer));
  let hf;
  try {
    hf = tellsDamage(new File('/' + internalName, 'r'));
  } catch (err) {
    FS.unlink('/' + internalName);
    throw hdf5OpenError(fileName, err, buffer, buffer.byteLength);
  }

  // The one it takes the place of, and the memory that held it
  releaseLoadedFile(fileName);
  loadedFiles[fileName] = hf;
  loadedFileBuffers[fileName] = buffer;
  fileStates[fileName] = true;
  if (!fileOrder.includes(fileName)) fileOrder.push(fileName);
  if (pastEnd) noteReadPastEnd(fileName, pastEnd, () => new Blob([buffer], { type: 'application/x-hdf5' }));

  return fileName;
}

/**
 * Open a file handed over by any transport, whatever it is: HDF5 as itself,
 * an Ecolego assessment as a file for each run it keeps, a MATLAB MAT-file as
 * a file of its variables (rb-mat.js), a NetCDF file of an older format, NumPy's
 * arrays, a JSON or XML file and a table in text as a file of what each holds
 * (rb-netcdf.js, rb-numpy.js, rb-json.js, rb-xml.js, rb-table.js), and what
 * is in a file that is packed (rb-packed.js). Known by its name or by how it
 * begins (rb-kinds.js); of any other file it is said what it is. Does not
 * refresh the tree.
 *
 * @param {string} fileName - Display name
 * @param {ArrayBuffer} buffer - The file's bytes
 * @param {string} [context] - Label for failure reporting
 * @param {Object} [options]
 * @param {string[]|null} [options.reopen] - Of an assessment or an archive,
 *   what is open of it: see ingestEcolegoAssessment
 * @param {string} [options.called] - Its name where that is not the one it is
 *   shown by: of a file packed in another, its own
 * @param {number} [options.depth] - How deep in packed files it is
 * @returns {Promise<string[]>} The names registered; none when the reader
 *   chose no run
 */
async function ingestFileBuffer(fileName, buffer, context = 'ingestFileBuffer', options = {}) {
  const called = options.called || fileName;
  if (!buffer || typeof buffer.byteLength !== 'number' || buffer.byteLength === 0) throw new Error(`${fileName} is empty.`);
  if (/\.eas$/i.test(called)) return ingestEcolegoAssessment(fileName, buffer, context, options);
  if (isMatFile(called, buffer)) {
    const names = await ingestMatFile(fileName, buffer, context);
    names.forEach(noteWrittenHere);
    return names;
  }
  if (validateHdf5Buffer(buffer).ok) return [await ingestHdf5Buffer(fileName, buffer, context)];

  const kind = fileKind(buffer);
  switch (kind && kind.kind) {
    case 'zip': return ingestZipFile(fileName, buffer, context, options);
    case 'gzip': return ingestGzipFile(fileName, buffer, context, options);
    case 'netcdf': return ingestNetcdfFile(fileName, buffer, context);
    case 'numpy': return ingestNumpyFile(fileName, buffer, context);
    default:
  }
  if (!kind) {
    if (isJsonFile(called, buffer)) return ingestJsonFile(fileName, buffer, context);
    if (isXmlFile(called, buffer)) return ingestXmlFile(fileName, buffer, context);
    const names = isText(buffer) ? await ingestTableFile(fileName, buffer, context) : null;
    if (names) return names;
  }
  throw new Error(`${fileName}: ${whyNotOpened(buffer, kind)}`);
}

/**
 * Whether a file of this name is one ingestFileBuffer writes out as HDF5 in
 * memory -- an Ecolego assessment, a MAT-file, a table, one that is packed --
 * and so has to be read whole: a worker reading a file a piece at a time
 * (rb-lazy.js) cannot do that. A name that several kinds of file have (.nc)
 * says nothing: how the file begins does (opensWhole).
 *
 * @param {string} fileName
 * @returns {boolean}
 */
function isConvertedOnOpening(fileName) {
  return /\.(?:eas|npy|npz|csv|tsv|tab|txt|dat|gz|gzip|tgz|zip)$/i.test(String(fileName || ''))
    || isMatFile(fileName, null) || isJsonFile(fileName, null) || isXmlFile(fileName, null);
}

/**
 * Whether a file on this computer has to be read whole, told by its name and
 * by how it begins. One that this page does not open is refused here, before
 * all of it is read.
 *
 * @param {string} fileName
 * @param {Blob} file
 * @returns {Promise<boolean>}
 */
async function opensWhole(fileName, file) {
  const head = await file.slice(0, KIND_HEAD).arrayBuffer();
  // (HDF5 can be called .mat and be no MAT-file)
  if (isMatFile(fileName, null) ? isMatFile(fileName, head) : isConvertedOnOpening(fileName)) return true;
  const kind = fileKind(head);
  if (kind && !OPENED_KINDS.includes(kind.kind)) throw new Error(`${fileName}: ${whyNotOpened(head, kind)}`);
  return !!kind;
}

/**
 * What every way of opening files ends with, once the files are in: the tabs
 * and the tree drawn again, and the ticker put away. Meanwhile the ticker says
 * the tree is being refreshed, after the count of files where the opener
 * counted them. (The tree's worker is not waited for: only one tree of what
 * several files share asks for it, and waits for it itself.)
 *
 * @param {number|null} [count] - How many files, where the ticker counted them
 * @returns {Promise<void>}
 */
async function showOpenedFiles(count = null) {
  forgetClosed();
  visitBegins();
  if (count === null) setFileLoadProgress(1, 'Refreshing tree…');
  else updateFileLoadTicker(count, count, 'Refreshing tree…');
  await updateTabs(true);
  hideFileLoadTicker();
  tellReadPastEnd();
}

/**
 * Derive a display name from a URL's last path segment.
 * blob: and data: URLs carry no meaningful name, so they get a generated one.
 *
 * @param {URL} parsed
 * @returns {string} A name with the ending of a file the page opens
 *   (RB_FILE_ENDING), .h5 where it had none
 */
function hdf5FileNameFromUrl(parsed) {
  const parts = (parsed.pathname || '').split('/').filter(Boolean);
  let name = parts.length > 0 ? parts[parts.length - 1] : '';
  // (a % that is no escape, as in 100%.h5, leaves the name as it is written)
  try { name = decodeURIComponent(name); } catch (e) { ignoreFailure('hdf5FileNameFromUrl', e); }
  if (parsed.protocol === 'blob:' || parsed.protocol === 'data:' || !name) {
    name = 'handoff.h5';
  }
  if (!RB_FILE_ENDING.test(name)) name += '.h5';
  return name;
}

/**
 * Read a response body, reporting how much has arrived as it goes.
 *
 * Falls back to response.arrayBuffer() when the body cannot be streamed or the
 * length is unknown — the caller still gets the bytes, just without a
 * percentage to show. Of a file that a server packs for the way, the length it
 * gives is of what it sends and not of what comes out here: none is known then.
 * From another site only the length is heard, and not that it was packed: that
 * shows when more has come than there should be.
 *
 * @param {Response} response
 * @param {function(number, number|null): void} [onProgress] - (bytesRead, bytesTotal|null)
 * @returns {Promise<ArrayBuffer>}
 */
async function readResponseWithProgress(response, onProgress) {
  const declared = Number(response.headers.get('content-length'));
  let total = Number.isFinite(declared) && declared > 0 && !response.headers.get('content-encoding') ? declared : null;

  if (typeof onProgress !== 'function' || !response.body || !response.body.getReader) {
    return await response.arrayBuffer();
  }

  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    if (received > total) total = null;
    onProgress(received, total);
  }

  /*
    Concatenated by hand rather than via new Blob(chunks).arrayBuffer(), which
    would hold a second full copy of a large file while it resolves.
  */
  const out = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

/**
 * Fetch an HDF5 file, or an Ecolego assessment, over http(s) or from a blob:
 * URL and mount it. Does not refresh the tree.
 *
 * @param {string} url
 * @param {string} [context] - Label for failure reporting
 * @param {function(number, number|null): void} [onProgress] - (bytesRead, bytesTotal|null)
 * @param {Object|null} [headers]
 * @param {{as?: string, reopen?: string[]}} [options] - What it is to be called, where that is not its name there; and see ingestFileBuffer
 * @returns {Promise<string[]>} The display names the file was registered under:
 *   for an assessment, its runs' names; none when the reader chose none
 */
async function ingestHdf5FromUrl(url, context = 'ingestHdf5FromUrl', onProgress, headers = null, { as = null, reopen = null } = {}) {
  let parsed;
  try {
    parsed = new URL(url, window.location.href);
  } catch (_) {
    throw new Error('Invalid URL format.');
  }

  if (!['https:', 'http:', 'blob:'].includes(parsed.protocol)) {
    throw new Error(`Unsupported URL scheme "${parsed.protocol}".`);
  }

  const fileName = as || hdf5FileNameFromUrl(parsed);
  // `headers` carries a credential when the caller built this URL itself --
  // see githubFetchPlan. Nothing here adds one to a URL it was merely handed.
  const response = await fetch(parsed.href, headers ? { headers } : undefined);
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);

  const buffer = await readResponseWithProgress(response, onProgress);
  return ingestFileBuffer(fileName, buffer, context, { reopen });
}
