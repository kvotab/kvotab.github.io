/* ==========================================================================
   THE FILES THAT ARE OPEN

   Which files are ticked and the tree's mode over them, a file ticked,
   unticked or closed, the selection drawn again after the files change, and
   how a file's bytes come in whatever brought them (BUFFER INGESTION, below).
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
 * Reset the tree mode toggle to "separated" and clear all selections.
 * Called whenever file tabs change (enable/disable, add/remove, reorder)
 * to avoid complex stale-state issues with intersect/union modes.
 */
function resetTreeModeToSeparated() {
  // Reset toggle button UI
  const treeModeContainer = document.getElementById('treeModeContainer');
  if (treeModeContainer) {
    treeModeContainer.querySelectorAll('button').forEach(b =>
      b.classList.toggle('active', b.dataset.value === 'separated')
    );
  }

  // Clear cached intersect/union data
  window._currentIntersectedPaths = null;
  window._unionPathOwnership = null;

  // Clear selection state
  clearSelectionState();

  // Reset right-hand panel
  resetInfoPanel();
  hideChart();

  // Remove visual selection in tree
  unmarkTreeSelection();

  // Hide multi-select hint
  const hint = document.getElementById('multiSelectHint');
  if (hint) hint.style.display = 'none';

  kvotTrace('[resetTreeModeToSeparated] tree mode reset to separated, selections cleared');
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

  // Always reset tree mode to separated and clear selections on any tab change.
  // updateTabs() will handle the full reset.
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
 * @returns {Promise<void>}
 */
async function removeFile(fileName) {
  const wasEnabled = !!fileStates[fileName];

  releaseLoadedFile(fileName);
  delete fileStates[fileName];
  delete loadedFileBuffers[fileName];
  fileOrder = fileOrder.filter(k => k !== fileName);
  
  if (!wasEnabled) {
    // Disabled file had no effect on the tree — just remove its tab element
    // without resetting tree mode, selections, or triggering a tree rebuild.
    try {
      const tab = document.querySelector(`.file-tab[data-file="${CSS.escape(fileName)}"]`);
      if (tab) tab.remove();
    } catch (e) { ignoreFailure('removeFile', e); }
    return;
  }

  // Enabled file removed — full reset via updateTabs()
  updateTabs();
  
  if (getEnabledFiles().length === 0) {
    // No enabled files - show initial placeholder
    currentTreeFile = null;
    showTreeStartNote();
  }
}

/**
 * Refresh the info panel and chart display after file selection changes.
 * Verifies the selected path still exists in the current tree file.
 * If the path no longer exists, clears the selection.
 * 
 * @returns {void}
 */
function refreshInfoAndChart() {
  if (!selectedDatasetPath) {
    return;
  }

  // Use selectedFileKey if available, otherwise first enabled file
  const checkFile = selectedFileKey || getTreeFile();
  
  // If the selected path no longer exists in the current file OR
  // is excluded by the active intersected-path set, clear selection.
  const intersected = window._currentIntersectedPaths || getIntersectedPaths();
  if (!checkFile || !checkIfPathExistsInFile(checkFile, selectedDatasetPath) || (isIntersectMode() && intersected && !intersected.has(selectedDatasetPath))) {
    // Clear selection if path doesn't exist or is outside the intersection
    resetInfoPanel();
    hideChart();
    selectedDatasetPath = null;
    selectedIsRadionuclidesGroup = false;
    selectedFileKey = null;
    selectedGroups = [];
    unmarkTreeSelection();
    return;
  }

  // Path exists, refresh display -- once what it reads is here, which for a
  // lazy file just enabled may be nothing yet (rbPrepareSelection).
  const payload = selectedIsRadionuclidesGroup && selectedGroups.length > 1
    ? { mode: 'groups', items: selectedGroups.slice() }
    : { mode: selectedIsRadionuclidesGroup ? 'group' : 'single', path: selectedDatasetPath };
  let pending = null;
  try { pending = rbPrepareSelection(payload); } catch (e) { kvotWarn('rbPrepareSelection failed', e); }
  if (pending) {
    pending.catch((e) => kvotWarn('rbPrepareSelection failed', e)).then(() => redrawSelection(checkFile));
    return;
  }
  redrawSelection(checkFile);
}

/** The info panel and chart for the selection as it stands. */
function redrawSelection(checkFile) {
  if (selectedIsRadionuclidesGroup && selectedGroups.length > 1) {
    showMultipleGroupAttributes(selectedGroups);
  } else if (selectedIsRadionuclidesGroup) {
    showNodeAttributes(selectedDatasetPath, true);
    Promise.resolve().then(() => createRadionuclidesChart(selectedDatasetPath));
  } else {
    showNodeAttributes(selectedDatasetPath, false);
    
    try {
      const file = loadedFiles[checkFile];
      const dataset = FileService.get(file, selectedDatasetPath);
      if (dataset && dataset.type.toLowerCase() === 'dataset' && isTimeDependent(dataset)) {
        createPlotlyChart(selectedDatasetPath);
      }
    } catch (e) {
      kvotWarn('Error checking if dataset is time-dependent:', e);
    }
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

  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  if (!FS || !File) throw new Error('h5wasm not ready');

  loadedFileBuffers[fileName] = buffer;

  /*
    Writing the buffer into the h5wasm filesystem blocks the main thread for
    about a second per 100 MB. Yielding first lets whatever the caller put in
    the ticker actually reach the screen before that happens.
  */
  await yieldForPaint();

  const internalName = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}.h5`;
  FS.writeFile('/' + internalName, new Uint8Array(buffer));
  const hf = new File('/' + internalName, 'r');

  if (loadedFiles[fileName]) {
    try { loadedFiles[fileName].close(); } catch (_) { ignoreFailure(context, _); }
  }

  loadedFiles[fileName] = hf;
  fileStates[fileName] = true;
  if (!fileOrder.includes(fileName)) fileOrder.push(fileName);

  return fileName;
}

/**
 * Open a file handed over by any transport, whatever it is: HDF5 as itself,
 * an Ecolego assessment as a file for each run it keeps, a MATLAB MAT-file as
 * a file of its variables (rb-mat.js), a JSON or XML file as a file of its
 * values (rb-json.js, rb-xml.js). Does not refresh the tree.
 *
 * @param {string} fileName - Display name
 * @param {ArrayBuffer} buffer - The file's bytes
 * @param {string} [context] - Label for failure reporting
 * @param {{reopen?: string[]}} [options] - For an assessment: see
 *   ingestEcolegoAssessment
 * @returns {Promise<string[]>} The names registered; none when the reader
 *   chose no run
 */
async function ingestFileBuffer(fileName, buffer, context = 'ingestFileBuffer', options = {}) {
  if (isEcolegoAssessment(fileName, buffer)) return ingestEcolegoAssessment(fileName, buffer, context, options);
  if (isMatFile(fileName, buffer)) return ingestMatFile(fileName, buffer, context);
  if (isJsonFile(fileName, buffer)) return ingestJsonFile(fileName, buffer, context);
  if (isXmlFile(fileName, buffer)) return ingestXmlFile(fileName, buffer, context);
  return [await ingestHdf5Buffer(fileName, buffer, context)];
}

/**
 * Whether a file of this name is one ingestFileBuffer writes out as HDF5 in
 * memory -- an Ecolego assessment, a MAT-file, a JSON or XML file -- and so
 * has to be read whole: a worker reading a file a piece at a time (rb-lazy.js)
 * cannot do that.
 *
 * @param {string} fileName
 * @returns {boolean}
 */
function isConvertedOnOpening(fileName) {
  return isEcolegoAssessment(fileName, null) || isMatFile(fileName, null)
    || isJsonFile(fileName, null) || isXmlFile(fileName, null);
}

/**
 * What every way of opening files ends with, once the files are in: the tree
 * worker given a moment to be ready, the tabs and the tree drawn again, and
 * the ticker put away. Meanwhile the ticker says the tree is being refreshed,
 * after the count of files where the opener counted them.
 *
 * @param {string} context - The opener, for the log
 * @param {number|null} [count] - How many files, where the ticker counted them
 * @returns {Promise<void>}
 */
async function showOpenedFiles(context, count = null) {
  try { await ensureTreeWorkerReady(5000); } catch (_) { ignoreFailure(context, _); }
  if (count === null) setFileLoadProgress(1, 'Refreshing tree…');
  else updateFileLoadTicker(count, count, 'Refreshing tree…');
  await updateTabs(true);
  hideFileLoadTicker();
}

/**
 * Derive a display name from a URL's last path segment.
 * blob: and data: URLs carry no meaningful name, so they get a generated one.
 *
 * @param {URL} parsed
 * @returns {string} A name ending in .h5 / .hdf5 / .he5, an Ecolego
 *   assessment's .eas, a MAT-file's .mat, a figure's .fig, or .json or .xml
 */
function hdf5FileNameFromUrl(parsed) {
  const parts = (parsed.pathname || '').split('/').filter(Boolean);
  let name = parts.length > 0 ? decodeURIComponent(parts[parts.length - 1]) : '';
  if (parsed.protocol === 'blob:' || parsed.protocol === 'data:' || !name) {
    name = 'handoff.h5';
  }
  if (!/\.(h5|hdf5|he5|eas|mat|fig|json|xml)$/i.test(name)) name += '.h5';
  return name;
}

/**
 * Read a response body, reporting how much has arrived as it goes.
 *
 * Falls back to response.arrayBuffer() when the body cannot be streamed or the
 * length is unknown — the caller still gets the bytes, just without a
 * percentage to show.
 *
 * @param {Response} response
 * @param {function(number, number|null): void} [onProgress] - (bytesRead, bytesTotal|null)
 * @returns {Promise<ArrayBuffer>}
 */
async function readResponseWithProgress(response, onProgress) {
  const declared = Number(response.headers.get('content-length'));
  const total = Number.isFinite(declared) && declared > 0 ? declared : null;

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
 * @returns {Promise<string>} The display name the file was registered under:
 *   for an assessment, its runs' names; empty when the reader chose none
 */
async function ingestHdf5FromUrl(url, context = 'ingestHdf5FromUrl', onProgress, headers = null) {
  let parsed;
  try {
    parsed = new URL(url, window.location.href);
  } catch (_) {
    throw new Error('Invalid URL format.');
  }

  if (!['https:', 'http:', 'blob:'].includes(parsed.protocol)) {
    throw new Error(`Unsupported URL scheme "${parsed.protocol}".`);
  }

  const fileName = hdf5FileNameFromUrl(parsed);
  // `headers` carries a credential when the caller built this URL itself --
  // see githubFetchPlan. Nothing here adds one to a URL it was merely handed.
  const response = await fetch(parsed.href, headers ? { headers } : undefined);
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);

  const buffer = await readResponseWithProgress(response, onProgress);
  return (await ingestFileBuffer(fileName, buffer, context)).join(', ');
}
