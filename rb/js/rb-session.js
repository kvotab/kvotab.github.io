/* ==========================================================================
   WHAT WAS OPEN

     a file just closed   is offered back for a while, in a line at the foot of
                          the window (or Ctrl/Cmd+Z): the file, its place among
                          the others and what was selected in it. Its memory is
                          let go when the line is, or when another file opens.
     the last visit       which files were open, what of their trees was, what
                          was selected and how the chart of it was set: offered
                          when the page is come back to, to go on from there.

   The visit is kept as a record of its own beside the files opened lately
   (rb-recent.js), in this browser and nowhere else. It has no more of a file
   than where it is, its name and the paths that were open and selected: the
   file is read as it is when it is opened again. Safari and Firefox give a
   page no way back to a file on the disk, so there its reader chooses it once
   more. A file that came from another page or from Google Drive, or from an
   address that lets in whoever has it (addressIsPlain), is not in it.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/* ── a file just closed ─────────────────────────────────────────────────── */

/** How long a file that was closed is offered back, in ms. */
const CLOSED_KEPT = 12000;

/**
 * @typedef {Object} ClosedFile
 * @property {string} key
 * @property {Object} file - Itself, still open
 * @property {ArrayBuffer|undefined} buffer
 * @property {boolean} ticked
 * @property {FileSource|undefined} source - Where it came from
 */

/** What was closed last, and what there was before it was: null once it cannot be had back. */
let _closedLast = null;

/**
 * Close files as their reader does: with a way back for a while.
 *
 * @param {string[]} keys
 * @returns {Promise<void>}
 */
async function closeForNow(keys) {
  forgetClosed();
  const there = keys.filter(key => loadedFiles[key]);
  if (!there.length) return;
  const closed = {
    files: there.map(key => ({ key, file: loadedFiles[key], buffer: loadedFileBuffers[key], ticked: !!fileStates[key], source: sourceOf(key) })),
    order: fileOrder.slice(), trees: treeModeChosen(), selection: selectionNow(), axes: chartAxesNow(), left: null, timer: 0,
  };
  for (const key of there) await removeFile(key, { keep: true });
  closed.left = selectionNow();
  _closedLast = closed;
  offerClosed(there.length === 1 ? `${there[0]} is closed.` : `${there.length} files are closed.`);
  closed.timer = setTimeout(forgetClosed, CLOSED_KEPT);
}

/** Let go of what was closed: from here on it has to be opened again. */
function forgetClosed() {
  const closed = _closedLast;
  if (!closed) return;
  _closedLast = null;
  clearTimeout(closed.timer);
  for (const { key, file } of closed.files) if (loadedFiles[key] !== file) closeHdf5File(file, key);
  const line = document.getElementById('rbUndo');
  if (line) line.hidden = true;
}

/** Have back what was closed last, as it was: what is selected too, unless something else has been since. */
async function openClosedAgain() {
  const closed = _closedLast;
  if (!closed) return;
  const line = document.getElementById('rbUndo');
  const byKeys = !!line && line.contains(document.activeElement);
  for (const { key, file, buffer, ticked, source } of closed.files) {
    if (loadedFiles[key]) continue;   // (another of its name is open by now)
    loadedFiles[key] = file;
    if (buffer) loadedFileBuffers[key] = buffer;
    fileStates[key] = ticked;
    if (source && !_fileSources.includes(source)) _fileSources.push(source);
  }
  fileOrder = [...closed.order.filter(key => loadedFiles[key]), ...fileOrder.filter(key => !closed.order.includes(key))];
  forgetClosed();
  showTreeModeAs(closed.trees);
  await updateTabs();
  if (closed.selection.mode !== 'none' && sameSelection(selectionNow(), closed.left)) {
    putSelection(selectionAsItStands(closed.selection), { axes: closed.axes, step: 'same' });
    if (closed.axes) showPresetChosen(closed.axes.preset);
    await revealSelection(undefined, { all: true });
  }
  if (byKeys && keyboardStayedByBoxes()) restoreFileBoxFocus(document.getElementById('fileTabs'), { file: closed.files[0].key, close: false });
}

/** The line that offers it, at the foot of the window. */
function offerClosed(text) {
  let line = document.getElementById('rbUndo');
  if (!line) {
    line = _el('div', 'rb-undo');
    line.id = 'rbUndo';
    line.setAttribute('role', 'status');
    const back = _el('button', 'rb-undo-back', 'Undo');
    back.type = 'button';
    back.title = `Open it again (${MAC_KEYS ? '⌘' : 'Ctrl+'}Z)`;
    back.addEventListener('click', () => { openClosedAgain(); });
    const away = _el('button', 'rb-undo-away', '×');
    away.type = 'button';
    away.setAttribute('aria-label', 'Dismiss');
    away.addEventListener('click', forgetClosed);
    line.append(_el('span', 'rb-undo-text'), back, away);
    document.body.appendChild(line);
  }
  line.querySelector('.rb-undo-text').textContent = text;
  line.hidden = false;
}

document.addEventListener('keydown', (event) => {
  if (!_closedLast || event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.defaultPrevented) return;
  if (rbDialogOpen() || (event.target instanceof Element && event.target.closest('input:not([type="checkbox"], [type="radio"]), textarea'))) return;
  event.preventDefault();
  openClosedAgain();
});

/* ── the last visit ─────────────────────────────────────────────────────── */

/** What the visit's record is called among the files opened lately, and how long after a change it is written, in ms. */
const VISIT_ID = '@visit';
const VISIT_WRITTEN_AFTER = 1500;

/** How many paths of open groups are kept of a tree, and of how many arrays which part was looked at. */
const VISIT_GROUPS_MAX = 300;
const VISIT_VIEWS_MAX = 40;

/** The chart's and the preview's controls that are kept: boxes by whether they are ticked, fields by what is in them. */
const VISIT_BOXES = ['dynamicLegend', 'overlayGroups', 'showTotal', 'showRatio', 'showMax', 'showCI', 'showSDOM', 'histDet', 'histPdf', 'histStats', 'histLogX', 'histLogScale'];
const VISIT_FIELDS = ['showIterNum', 'histIterNum'];

/**
 * @typedef {Object} Visit
 * @property {number} when - When it was written, in ms since the epoch
 * @property {VisitFile[]} files
 * @property {string[]} order - What was open, in the files bar's order
 * @property {string[]} ticked
 * @property {'separated'|'intersect'|'union'} trees
 * @property {Object.<string, string[]>} groups - The groups open in each file's tree
 * @property {string[]} merged - And in the merged one
 * @property {Selection} selection
 * @property {Object|null} axes - The chart's (captureAxisState), with the preset chosen
 * @property {Object} controls
 */
/**
 * @typedef {Object} VisitFile
 * @property {string} name
 * @property {string} as
 * @property {string} folder
 * @property {FileSystemFileHandle|null} handle
 * @property {string} url
 * @property {boolean} made - Whether it is one of the example's
 * @property {{modified: number, size: number}|null} was
 * @property {string[]} opens - What it was open as
 */

/** The last visit, while it can be gone on from. @type {Visit|null} */
let _lastVisit = null;
/** Whether files have been opened in this one, which is the last from then on. */
let _visitBegun = false;
let _visitTimer = 0;
let _visitWritten = '';

/** The tree's mode that is chosen, whether or not the files ticked are enough for it. */
function treeModeChosen() {
  const chosen = document.querySelector('#treeModeContainer button.active');
  return (chosen && chosen.dataset.value) || 'separated';
}

/** How the axes of the selection's chart stand, with the preset chosen; null for no chart over time, or while it is not drawn yet. */
function chartAxesNow() {
  return !_selectionWaits && _timeChartOnScreen() ? { ...captureAxisState(), preset: document.getElementById('presetSelect')?.value || 'default' } : null;
}

/** This visit as it is now; null while nothing is open that could be found again. @returns {Visit|null} */
function visitNow() {
  const files = [];
  for (const source of _fileSources) {
    const opens = [...source.opens].filter(([key, file]) => loadedFiles[key] === file).map(([key]) => key);
    // (one from Google Drive has to be picked again: the access to it is this tab's alone)
    if (!opens.length || source.drive || (source.url && !addressIsPlain(source.url))) continue;
    const { name, as, folder = '', handle = null, url = '', made = false, was = null } = source;
    files.push({ name, as, folder, handle, url, made, was, opens });
  }
  if (!files.length) return null;
  const known = new Set(files.flatMap(({ opens }) => opens));
  const order = fileOrder.filter(key => known.has(key));
  const controls = { histogramMode: { ...histogramMode }, background: selectedBackgroundOverlaySource,
    scales: [getScaleValue('x'), getScaleValue('y')], prefixes: [getAxisPrefix('x'), getAxisPrefix('y')],
    views: [..._views].slice(-VISIT_VIEWS_MAX), dims: [..._viewDims], places: [..._viewPlaces] };
  for (const id of VISIT_BOXES) controls[id] = !!document.getElementById(id)?.checked;
  for (const id of VISIT_FIELDS) controls[id] = document.getElementById(id)?.value || '';
  const { mode, items } = selectionNow();
  return {
    when: Date.now(), files, order, ticked: order.filter(key => fileStates[key]), trees: treeModeChosen(),
    groups: Object.fromEntries(order.map(key => [key, openGroupPaths(_fileTrees.get(key)).slice(0, VISIT_GROUPS_MAX)])),
    merged: openGroupPaths(_mergedTree).slice(0, VISIT_GROUPS_MAX),
    selection: { mode, items: items.filter(({ fileKey }) => !fileKey || known.has(fileKey)) }, axes: chartAxesNow(), controls,
  };
}

/** Write this visit down, where it is another than was written last. @returns {Promise<void>} */
function writeVisit() {
  clearTimeout(_visitTimer);
  _visitTimer = 0;
  if (!_visitBegun) return Promise.resolve();
  const visit = visitNow();
  if (!visit) return Promise.resolve();
  const text = JSON.stringify({ ...visit, when: 0 });
  if (text === _visitWritten) return Promise.resolve();
  _visitWritten = text;
  _lastVisit = visit;
  return recentTransaction('readwrite', (store) => { store.put({ id: VISIT_ID, ...visit }); })
    .catch((e) => { _visitWritten = ''; ignoreFailure('writeVisit', e); });
}

/** Something may have changed of what is kept of the visit: it is written a moment later. */
function visitChanged() {
  if (_visitBegun && !_visitTimer) _visitTimer = setTimeout(writeVisit, VISIT_WRITTEN_AFTER);
}

/** Files have been opened: this visit is the last from now on. */
function visitBegins() {
  if (rbInVsCode() || !window.indexedDB) return;
  _visitBegun = true;
  visitChanged();
}

for (const what of ['pointerup', 'keyup', 'change', 'drop']) document.addEventListener(what, visitChanged, true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') writeVisit(); });

/** The last visit as it was kept, where that is what this page writes. @returns {Promise<Visit|null>} */
async function readVisit() {
  const kept = await recentTransaction('readonly', store => store.get(VISIT_ID));
  const lists = kept && [kept.files, kept.order, kept.ticked, kept.merged, kept.selection && kept.selection.items];
  if (!lists || !lists.every(Array.isArray) || !kept.files.length || !kept.groups || !kept.controls) return null;
  return kept.files.every(({ name, as, opens }) => typeof name === 'string' && typeof as === 'string' && Array.isArray(opens)) ? kept : null;
}

/** Look for a visit to go on from, as the page opens. */
function loadVisit() {
  if (rbInVsCode() || !window.indexedDB) return;
  readVisit().then((visit) => {
    if (_visitBegun || !visit) return;
    _lastVisit = visit;
    showRecent();
  }).catch(e => ignoreFailure('loadVisit', e));
}

/** The visit is not to be gone on from. */
function forgetVisit() {
  _lastVisit = null;
  _visitWritten = '';
  return changeRecent(async () => {
    await recentTransaction('readwrite', (store) => { store.delete(VISIT_ID); });
    showRecent();
  });
}

/** Whether a file of a visit can be read without its reader choosing it again. */
const visitFileFound = ({ handle, url, made }) => !!(handle || url || made);

/** Files of this computer, chosen in the browser's dialog: to be asked for within a click. @returns {Promise<File[]>} */
function chooseAgain() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    Object.assign(input, { type: 'file', multiple: true, hidden: true, accept: document.getElementById('fileInput').accept });
    const chosen = (files) => { input.remove(); resolve(files); };
    input.addEventListener('change', () => chosen([...input.files]));
    input.addEventListener('cancel', () => chosen([]));
    // (in the page for as long as it is asked: Safari may forget one that is not, and says nothing of what was chosen)
    document.body.append(input);
    input.click();
  });
}

/** Of the files chosen the one that a visit had: of its name, and of two such the one that is as it was. */
function chosenFor({ name, was }, chosen) {
  const same = chosen.filter(file => file.name === name);
  return (was && same.find(file => file.size === was.size && file.lastModified === was.modified)) || same[0] || null;
}

/**
 * Go on from the last visit: open its files, and put the trees, the selection
 * and the chart as they were. What cannot be read is told of, and the rest is
 * put as it was all the same.
 *
 * @returns {Promise<void>}
 */
async function continueVisit() {
  const visit = _lastVisit;
  if (!visit) return;
  // (within the click: only then does a browser let a page show its dialog, or ask for leave to read)
  const chosen = visit.files.every(visitFileFound) ? [] : await chooseAgain();
  const mayBeRead = new Map();
  for (const file of visit.files) if (file.handle) mayBeRead.set(file, await mayRead(file.handle).catch(() => false));
  if (!visit.files.some(file => file.url || file.made || mayBeRead.get(file) || chosenFor(file, chosen))) return;

  const context = 'continueVisit';
  const before = selectionNow();
  const count = visit.files.length;
  const left = [];
  showFileLoadTicker(0, count, 'Starting…');
  try {
    await waitForH5Wasm();
    for (const [i, file] of visit.files.entries()) {
      const { name, as, folder, handle, url, made, opens } = file;
      updateFileLoadTicker(i, count, as);
      for (const key of opens) if (!_fileTrees.has(key)) _fileTrees.set(key, { open: visit.groups[key] || [] });
      try {
        if (made) await openMadeFile(name, context);
        else if (url) await openAddress(url, { context, as, reopen: opens });
        else {
          const there = handle ? mayBeRead.get(file) && await handle.getFile() : chosenFor(file, chosen);
          if (there) await readFromDisk({ name, as, folder, handle }, there, { reopen: opens });
          else left.push(as);
        }
      } catch (err) {
        reportFailure(context, err, { told: notOpened(as, err) });
      }
    }
    if (left.length) notifyUser(`Left out: ${left.join(', ')}, which ${left.length === 1 ? 'was' : 'were'} not chosen, or the browser was not let read.`);
    if (!fileOrder.length) { hideFileLoadTicker(); return; }
    // (its reader has gone on with something else meanwhile: the files are opened beside that, and nothing else is changed)
    if (!nothingChosenSince(before)) { await showOpenedFiles(count); return; }

    fileOrder = [...visit.order.filter(key => fileOrder.includes(key)), ...fileOrder.filter(key => !visit.order.includes(key))];
    for (const key of visit.order) if (loadedFiles[key]) fileStates[key] = visit.ticked.includes(key);
    showTreeModeAs(visit.trees);
    if (visit.trees !== 'separated') _mergedTree = { open: visit.merged };
    putControls(visit.controls);
    await showOpenedFiles(count);
    const selection = selectionAsItStands(visit.selection);
    if (selection.mode === 'none' || !nothingChosenSince(before)) return;
    putSelection(selection, { axes: visit.axes });
    if (visit.axes) showPresetChosen(visit.axes.preset);
    await revealSelection(undefined, { all: true });
  } catch (err) {
    hideFileLoadTicker();
    reportFailure(context, err, { told: `The last visit could not be gone on from. ${whyFailed(err)}` });
  }
}

/** The chart's and the preview's controls as they were, as far as the page has them. */
function putControls(controls) {
  for (const id of VISIT_BOXES) {
    const box = document.getElementById(id);
    if (box && typeof controls[id] === 'boolean') box.checked = controls[id];
  }
  for (const id of VISIT_FIELDS) {
    const field = document.getElementById(id);
    if (field && typeof controls[id] === 'string') field.value = controls[id];
  }
  dynamicLegendEnabled = !!document.getElementById('dynamicLegend')?.checked;
  for (const kind of Object.keys(histogramMode)) {
    const mode = (controls.histogramMode || {})[kind];
    if (document.querySelector(`#histModeToggle button[data-mode="${CSS.escape(String(mode))}"]`)) histogramMode[kind] = mode;
  }
  if (typeof controls.background === 'string') selectedBackgroundOverlaySource = controls.background;
  for (const [i, axis] of ['x', 'y'].entries()) {
    if (['linear', 'log'].includes((controls.scales || [])[i])) setScaleValue(axis, controls.scales[i]);
    setAxisPrefix(axis, (controls.prefixes || [])[i]);
  }
  const are = (view, n) => view && Number.isInteger(view.rows) && Number.isInteger(view.cols) && view.rows >= 0 && view.rows < n && view.cols >= -1 && view.cols < n && view.rows !== view.cols;
  for (const [key, view] of controls.views || []) {
    const n = Number(key.split('\n').pop());
    if (are(view, n) && Array.isArray(view.at) && view.at.length === n && view.at.every(at => Number.isInteger(at) && at >= 0)) _views.set(key, view);
  }
  for (const [key, dims] of controls.dims || []) if (are(dims, key.split('\n').length)) _viewDims.set(key, dims);
  for (const [key, at] of controls.places || []) if (Number.isInteger(at) && at >= 0) _viewPlaces.set(key, at);
}

/** What the start of the page says of the last visit: its files and when it was. Null where there is none to go on from. */
function visitCard() {
  if (!_lastVisit || fileOrder.length || rbInVsCode()) return null;
  const { files, order, when } = _lastVisit;
  const names = order.length ? order : files.map(({ as }) => as);
  const card = _el('div', 'rb-visit');
  const go = _el('button', 'rb-visit-go', 'Continue where you left off');
  go.type = 'button';
  go.addEventListener('click', () => { continueVisit(); });
  const again = files.filter(file => !visitFileFound(file)).map(({ name }) => name);
  if (again.length) go.title = `This browser gives a page no way back to a file on the disk: choose ${again.join(', ')} again`;
  const forget = _el('button', 'rb-recent-forget', '×');
  forget.type = 'button';
  forget.title = 'Forget it';
  forget.setAttribute('aria-label', 'Forget the last visit');
  forget.addEventListener('click', () => { forgetVisit(); });
  const said = _el('span', 'rb-recent-facts', `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''} · ${momentText(when)}${again.length ? ` · choose ${again.length === 1 ? 'it' : 'them'} again` : ''}`);
  card.append(go, forget, said);
  return card;
}

document.addEventListener('DOMContentLoaded', loadVisit);
