/* ==========================================================================
   THE SELECTION

   What is selected in the tree, in one form whatever made it (selectionNow),
   and made again from that form (putSelection). On those two stand:

     a range      from the row chosen last to this one: Shift+click, or Shift
                  with the tree's keys (selectRangeTo, rangeByKeys)
     the steps    each selection made is a step, to go back to and forward
                  from again: the two arrows by the tree's heading, Alt+Left
                  and Alt+Right (stepSelection)

   A click on a row is taken by selectDataset and toggleGroup (rb-tree.js).
   What a selection shows is drawn by applySelection (rb-init.js), and what
   becomes of it when the files change is settled by rb-place.js.

   In a file read as it is looked at, what is chosen may have to be fetched
   first. Until it has come the page shows the selection before it: that is
   selectionShown, by which everything goes that is made of the chart (its
   name, a picture, a table, a script), and selectionWaits says that it is so.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * @typedef {Object} SelectedItem - A dataset or a group that is selected
 * @property {string} path
 * @property {string|null} fileKey - The file whose tree it is in; null in a
 *   merged tree, where it stands for every file ticked
 */
/**
 * @typedef {Object} Selection
 * @property {'none'|'single'|'group'|'multi'|'groups'} mode - Nothing, one
 *   dataset, one group, several datasets, or several groups
 * @property {SelectedItem[]} items
 */

const sameItem = (a, b) => a.path === b.path && a.fileKey === b.fileKey;
const sameSelection = (a, b) => a.mode === b.mode && a.items.length === b.items.length
  && a.items.every((item, i) => sameItem(item, b.items[i]));

/** What is selected. @returns {Selection} */
function selectionNow() {
  const copy = (items) => items.map(({ path, fileKey }) => ({ path, fileKey: fileKey || null }));
  if (multiSelectMode && selectedDatasets.length) return { mode: 'multi', items: copy(selectedDatasets) };
  if (selectedGroups.length > 1) return { mode: 'groups', items: copy(selectedGroups) };
  if (!selectedDatasetPath) return { mode: 'none', items: [] };
  // (a dataset selected is among selectedDatasets, which a group selected leaves empty)
  const isGroup = selectedIsRadionuclidesGroup || !selectedDatasets.length;
  return { mode: isGroup ? 'group' : 'single', items: copy([{ path: selectedDatasetPath, fileKey: selectedFileKey }]) };
}

/**
 * Make a selection and show it. One left of several is one selected.
 *
 * @param {Selection} selection
 * @param {Object} [how]
 * @param {Object|null} [how.axes] - The axes its chart is to have (captureAxisState)
 * @param {'new'|'same'|'instead'} [how.step] - Whether it is a step of its
 *   own; the one gone to or the same drawn again; or in place of the step it
 *   follows, as a range drawn out further is
 */
function putSelection({ mode, items }, { axes = null, step = 'new' } = {}) {
  const list = items.map(({ path, fileKey }) => ({ path, fileKey: fileKey || null }));
  if (!list.length) mode = 'none';
  else if (list.length === 1) mode = { multi: 'single', groups: 'group' }[mode] || mode;
  clearSelectionState();
  const payload = { mode, axes, step };
  if (mode === 'multi') {
    multiSelectMode = true;
    selectedDatasets = list;
    payload.items = list.slice();
  } else if (mode !== 'none') {
    const { path, fileKey } = list[0];
    selectedDatasetPath = path;
    selectedFileKey = fileKey;
    if (mode === 'single') selectedDatasets = list;
    else selectedIsRadionuclidesGroup = true;
    if (mode === 'groups') {
      selectedGroups = list;
      payload.items = list.slice();
    } else {
      Object.assign(payload, { path, fileKey, isGroup: mode === 'group' });
    }
  }
  EventBus.emit('selection:changed', payload);
}

/** What a row of the tree is in a selection. @returns {SelectedItem} */
function rowItem(row) {
  return { path: row.getAttribute('data-path'), fileKey: row.getAttribute('data-file') || null };
}

/** Whether a row of the tree is part of the selection: by its path and its file, not by the path alone. */
function selectionHasRow(path, fileKey, isGroup) {
  const { mode, items } = selectionNow();
  if (isGroup !== (mode === 'group' || mode === 'groups')) return false;
  return items.some(item => sameItem(item, { path, fileKey: fileKey || null }));
}

/**
 * The files a selection is drawn from, each once, in the order they are drawn.
 *
 * @param {SelectedItem[]} items
 * @returns {Object[]} The files themselves, so that a file read again under its name is another
 */
function selectionFiles(items) {
  const files = [];
  for (const { fileKey } of items) {
    for (const key of fileKey ? [fileKey] : getEnabledFiles()) {
      const file = loadedFiles[key];
      if (file && !files.includes(file)) files.push(file);
    }
  }
  return files;
}

/** Whether a group draws a chart of its own, in a file it is of: such groups are selected together. */
function groupDrawsChart({ path, fileKey }) {
  return (fileKey ? [fileKey] : getEnabledFiles())
    .some(key => loadedFiles[key] && checkGroupForRadionuclides(loadedFiles[key], path));
}

/**
 * A selection's marks on the tree's rows: on a tree that has been drawn
 * again, or before the selection is made (rangeByKeys).
 *
 * @param {Selection} [selection]
 */
function markTreeSelection({ mode, items } = selectionNow()) {
  const tree = document.getElementById('tree');
  unmarkTreeSelection();
  const isGroup = mode === 'group' || mode === 'groups';
  for (const { path, fileKey } of items) {
    const row = findTreeItem(path, { fileKey, extra: isGroup ? '.group' : ':not(.group)', root: tree })
      || findTreeItem(path, { fileKey, root: tree });
    if (!row) continue;
    row.classList.add(isGroup ? 'expanded' : 'selected');
    row.setAttribute('aria-selected', 'true');
  }
}

/* ── a range ────────────────────────────────────────────────────────────── */

/** How many a range selects at most: each is read and drawn. */
const RANGE_MAX = 100;
/** How long the keys rest before the range they have drawn out is shown, in ms. */
const RANGE_KEYS_REST_MS = 200;

/** Where the range that is selected begins: the next one begins there too. @type {SelectedItem|null} */
let _rangeStart = null;
/** The range the keys are drawing out, not made yet. @type {{start: SelectedItem, timer: number}|null} */
let _rangeUnderWay = null;

/** Where a range begins: where the one selected does, else at what was chosen last. @returns {SelectedItem|null} */
function rangeStart() {
  const { items } = selectionNow();
  return (_rangeStart && items.find(item => sameItem(item, _rangeStart))) || items[items.length - 1] || null;
}

/**
 * What a range selects: the datasets in view from one row to another or,
 * where both are groups, the groups there that draw a chart. In the tree's
 * order whichever way it was drawn out, so that the chart is the same.
 *
 * @param {HTMLElement} from
 * @param {HTMLElement} to
 * @returns {Selection & {found: number}} `found` is how many there are, of which RANGE_MAX are taken, from the start
 */
function rangeBetween(from, to) {
  const rows = treeRowsBetween(document.getElementById('tree'), from, to);
  const ofGroups = [from, to].every(row => row.classList.contains('group'));
  const items = rows.filter(row => row.classList.contains(ofGroups ? 'group' : 'dataset')).map(rowItem);
  const all = ofGroups ? items.filter(groupDrawsChart) : items;
  const taken = rows[0] === from ? all.slice(0, RANGE_MAX) : all.slice(-RANGE_MAX);
  return { mode: ofGroups ? 'groups' : 'multi', items: taken, found: all.length };
}

/**
 * Select a range.
 *
 * @param {ReturnType<typeof rangeBetween>} range
 * @param {SelectedItem} start - Where it begins
 * @param {boolean} [add=false] - Whether what is selected already, of the same kind, stays so
 * @returns {boolean} False for a range with nothing in it, which selects nothing
 */
function putRange({ mode, items, found }, start, add = false) {
  if (!items.length) return false;
  const now = selectionNow();
  const sameKind = (now.mode === 'group' || now.mode === 'groups') === (mode === 'groups');
  const kept = add && sameKind ? now.items.filter(item => !items.some(other => sameItem(item, other))) : [];
  const further = !!_rangeStart && sameItem(_rangeStart, start);
  putSelection({ mode, items: [...kept, ...items] }, { step: further ? 'instead' : 'new' });
  _rangeStart = start;   // (forgotten with every selection made)
  if (found > items.length) {
    notifyUser(`Selected the first ${items.length} of the ${found} there: a range takes no more at a time.`);
  }
  return true;
}

/**
 * Select from the row chosen last to this one, as Shift+click does.
 *
 * @param {HTMLElement} row
 * @param {boolean} [add=false] - With Ctrl or Cmd too: what is selected already stays so
 * @returns {boolean} False where that is no range, and the row is to be selected by itself:
 *   nothing is selected, or where the range would begin is not in view
 */
function selectRangeTo(row, add = false) {
  const start = rangeStart();
  const from = start && findTreeItem(start.path, { fileKey: start.fileKey });
  if (!treeRowInView(from) || from === row) return false;
  return putRange(rangeBetween(from, row), start, add);
}

/**
 * Draw a range out to a row by the tree's keys, Shift held. Its rows are
 * marked at once; it is made, and its chart drawn, when the keys rest.
 *
 * @param {HTMLElement} from - The row the cursor was on: the range begins
 *   there, unless that row is part of a selection already
 * @param {HTMLElement} to - The row it is on now
 */
function rangeByKeys(from, to) {
  const start = _rangeUnderWay ? _rangeUnderWay.start
    : selectionHasRow(from.getAttribute('data-path'), from.getAttribute('data-file'), from.classList.contains('group'))
      ? rangeStart() : rowItem(from);
  forgetRangeUnderWay();
  const first = findTreeItem(start.path, { fileKey: start.fileKey });
  if (!treeRowInView(first)) return;
  const range = rangeBetween(first, to);
  _rangeUnderWay = {
    start,
    timer: setTimeout(() => {
      _rangeUnderWay = null;
      if (!putRange(range, start)) markTreeSelection();
    }, RANGE_KEYS_REST_MS)
  };
  if (range.items.length) markTreeSelection(range);
}

function forgetRangeUnderWay() {
  if (_rangeUnderWay) clearTimeout(_rangeUnderWay.timer);
  _rangeUnderWay = null;
}

/* ── back and forward ───────────────────────────────────────────────────── */

/** How many steps are kept. */
const STEPS_MAX = 100;

/** The selections made, in order. Its axes are how its chart was left, where they had been moved. @type {(Selection & {axes?: Object|null})[]} */
const _steps = [];
/** Which of them was made or gone to last. */
let _stepAt = -1;
/** The one whose chart is on the page: not yet the last while that is being read. */
let _stepShown = null;

/** The selection that the page shows, and the files that were ticked when it was drawn. @type {Selection & {ticked: string[]}} */
let _shown = { mode: 'none', items: [], ticked: [] };

/**
 * What the page shows: the selection drawn last. Another may have been
 * chosen since, whose values are being fetched (selectionNow).
 *
 * @returns {Selection & {ticked: string[]}} With the files that were ticked then
 */
function selectionShown() {
  return _shown;
}

/** A selection is drawn (applySelection): what is shown from now on, what it is drawn from, and as which step. */
function selectionIsDrawn(mode) {
  _shown = { ...(mode === 'none' ? { mode, items: [] } : selectionNow()), ticked: getEnabledFiles().slice() };
  _selectionDrawnFrom = selectionFiles(_shown.items);
  _stepShown = mode === 'none' ? null : _steps[_stepAt] || null;
}

/**
 * Whether its reader has chosen nothing since: for what opens files, and
 * selects something in them when they are there.
 *
 * @param {Selection} was - What was selected then (selectionNow)
 * @returns {boolean} True too where nothing is selected
 */
function nothingChosenSince(was) {
  const now = selectionNow();
  return now.mode === 'none' || sameSelection(now, was);
}

/** How many times something in the tree has been gone to from elsewhere on the page. */
let _goings = 0;

/**
 * Something in the tree is gone to, and rows may have to be fetched on the
 * way: whether that is wanted still. It is not once something else has been
 * chosen, or gone to, meanwhile.
 *
 * @returns {function(): boolean}
 */
function goingInTree() {
  const was = selectionNow();
  const going = ++_goings;
  return () => going === _goings && sameSelection(selectionNow(), was);
}

/** How the chart's axes stand, and the preset they are of; null while they fit the data by themselves. */
function axesAsLeft() {
  const preset = document.getElementById('presetSelect')?.value;
  if (_axesLocked || !_timeChartOnScreen() || !preset || preset === 'default') return null;
  return { ...captureAxisState(), preset };
}

/**
 * The step to go to that way: the first with something left of it in the
 * files ticked that is not what is selected now.
 *
 * @param {number} by - -1 back, 1 forward
 * @returns {number} Its place, or -1
 */
function stepThatWay(by) {
  const now = selectionNow();
  // (back from nothing, or from what a closed file has left, is to the step itself)
  for (let i = by < 0 ? _stepAt : _stepAt + 1; i >= 0 && i < _steps.length; i += by) {
    const there = selectionAsItStands(_steps[i]);
    if (there.mode !== 'none' && !sameSelection(there, now)) return i;
  }
  return -1;
}

/**
 * Go back to the selection before this one, or forward again: as it was
 * left, its chart zoomed as it was and its rows in view in the tree.
 *
 * @param {number} by - -1 back, 1 forward
 * @returns {Promise<void>}
 */
async function stepSelection(by) {
  const at = stepThatWay(by);
  if (at < 0) return;
  _stepAt = at;
  const step = _steps[at];
  const axes = _axesLocked ? null : step.axes || null;
  putSelection(selectionAsItStands(step), { axes, step: 'same' });
  if (axes) showPresetChosen(axes.preset);
  await revealSelection(undefined, { all: true });
}

/** The two arrows: there once there is a way to go, each saying where to. */
function updateStepButtons() {
  const box = document.getElementById('stepButtons');
  if (!box) return;
  const ways = [...box.querySelectorAll('button')].map(button => [button, stepThatWay(Number(button.dataset.by))]);
  // (while one has the keyboard they stay, for it not to be lost)
  if (ways.some(([, at]) => at >= 0)) box.hidden = false;
  else if (!box.contains(document.activeElement)) box.hidden = true;
  for (const [button, at] of ways) {
    const back = button.dataset.by === '-1';
    const step = _steps[at];
    button.setAttribute('aria-disabled', String(!step));
    button.title = step
      ? `${back ? 'Back' : 'Forward'} to ${rbSelectionLabel({ ...step, path: step.items[0].path })} (Alt+${back ? '←' : '→'})`
      : `This is the ${back ? 'first' : 'last'} selection made`;
  }
}

// Before the selection is drawn (rb-init.js, loaded later, does that)
EventBus.on('selection:changed', ({ step = 'new' } = {}) => {
  forgetRangeUnderWay();
  _rangeStart = null;
  if (_stepShown) _stepShown.axes = axesAsLeft();
  const now = selectionNow();
  if (step !== 'same' && now.mode !== 'none' && !(_steps[_stepAt] && sameSelection(_steps[_stepAt], now))) {
    _steps.splice(step === 'instead' ? Math.max(0, _stepAt) : _stepAt + 1, Infinity, now);
    if (_steps.length > STEPS_MAX) _steps.shift();
    _stepAt = _steps.length - 1;
  }
  updateStepButtons();
});

document.addEventListener('keydown', (event) => {
  const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!by || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
  // (on a Mac they go from word to word in a text; a file's box takes them itself, rb-tabs.js)
  const inText = event.target instanceof Element && event.target.closest('input:not([type="checkbox"], [type="radio"]), textarea');
  if (!_steps.length || rbDialogOpen() || (inText && MAC_KEYS)) return;
  // Taken where there is no step left too: it is the browser's own way back,
  // off the page and the files open in it
  event.preventDefault();
  stepSelection(by);
});
