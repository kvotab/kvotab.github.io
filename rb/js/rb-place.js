/* ==========================================================================
   THE READER'S PLACE

   What is open in the tree, how far it is scrolled and what is selected,
   while the files or the tree's mode change around it. A file opened, ticked,
   moved, read again or closed changes what the page shows of that file, and
   nothing else:

     the trees      while they are apart, each file's tree is kept as it was
                    drawn, its groups open as they were left, and put where
                    the file now stands (layFileTrees); only a file that is
                    new, or has been read again, has its tree drawn. A merged
                    tree is drawn anew, and the groups that were open are
                    opened in it (reopenGroups).
     the view       the rows in view stay where they were (keepingTreeView).
     the selection  stays as far as the files ticked still hold it
                    (settleSelection). Its panel and its chart are left alone
                    unless what they were drawn from has changed; then they
                    are drawn again, the chart with the axes it had. The
                    selection itself is rb-selection.js.

   The files bar (rb-tabs.js) and the tree's mode buttons (toggleTreeMode)
   start all of this; rebuildTreeStructure (rb-tree.js) does the drawing.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/* ── the selection ──────────────────────────────────────────────────────── */

/** The files the selection shown was drawn from, as they were then (selectionIsDrawn, rb-selection.js). */
let _selectionDrawnFrom = [];

/**
 * An item selected, in the terms of the files ticked and the tree's mode as
 * they are now; null where it is not there any more. In a merged tree it is
 * of every file; with the trees apart one that was of every file becomes the
 * first file's that holds it.
 *
 * @param {SelectedItem} item
 * @returns {SelectedItem|null}
 */
function itemAsItStands({ path, fileKey }) {
  const files = getEnabledFiles();
  const holds = (key) => checkIfPathExistsInFile(key, path);
  const mode = getTreeMode();
  if (mode === 'intersect') return files.every(holds) ? { path, fileKey: null } : null;
  if (mode === 'union') return files.some(holds) ? { path, fileKey: null } : null;
  const key = fileKey ? (files.includes(fileKey) && holds(fileKey) ? fileKey : null) : files.find(holds);
  return key ? { path, fileKey: key } : null;
}

/**
 * What is left of a selection in the files ticked and the tree's mode as they
 * are now, in their terms.
 *
 * @param {Selection} selection
 * @returns {Selection} Of mode 'none' where nothing is
 */
function selectionAsItStands({ mode, items }) {
  const left = [];
  for (const item of items.map(itemAsItStands)) {
    if (item && !left.some(other => sameItem(item, other))) left.push(item);
  }
  if (!left.length) mode = 'none';
  else if (left.length === 1) mode = { multi: 'single', groups: 'group' }[mode] || mode;
  return { mode, items: left };
}

/**
 * Bring the selection up to date with the files ticked and the tree's mode:
 * what they no longer hold is dropped from it, and what is left is drawn
 * again if it is drawn from other files than it was. Nothing happens to a
 * selection the change has not touched.
 *
 * @param {Selection} [was] - The selection to go by, where it is an earlier
 *   one than what is selected now
 */
function settleSelection(was = selectionNow()) {
  const there = selectionAsItStands(was);
  const from = selectionFiles(there.items);
  if (was.mode === 'none' || (sameSelection(there, selectionNow())
    && from.length === _selectionDrawnFrom.length && from.every((file, i) => file === _selectionDrawnFrom[i]))) {
    updateStepButtons();   // (what there is to go back to may have changed)
    return;
  }
  // (the axes on the page are another chart's while this one's values are being read)
  const axes = !_selectionWaits && currentChartData && !currentPdfHistogram ? captureAxisState() : null;
  putSelection(there, { axes, step: 'same' });
}

/* ── the trees ──────────────────────────────────────────────────────────── */

/**
 * @typedef {Object} DrawnTree
 * @property {HTMLElement} root - The root's row
 * @property {HTMLElement} rows - What is below it
 * @property {Object} [file] - The file it was drawn from, where it is one file's
 * @property {string[]} [open] - Of a file since closed, all that is kept: the groups that were open
 */

/** Each file's own tree as it was last drawn, by the file's name. @type {Map<string, DrawnTree>} */
const _fileTrees = new Map();
/** The merged tree, while that is what the tree shows. @type {DrawnTree|null} */
let _mergedTree = null;
/** The files the tree is of, or is being drawn of, in order; null when it has to be drawn whatever they are. */
let _treeOfFiles = [];

/** Up to how many rows a file just opened is shown with its root open, beside others. */
const TREE_ROOT_OPEN_MAX = 40;

/** Whether the tree is of these files, in this order, and of what is in them now. */
function treeIsOfFiles(files) {
  return !!_treeOfFiles && _treeOfFiles.length === files.length
    && files.every((key, i) => _treeOfFiles[i].key === key && _treeOfFiles[i].file === loadedFiles[key]);
}

/** The tree is about to be drawn of these files. */
function treeWillBeOfFiles(files) {
  _treeOfFiles = files.map(key => ({ key, file: loadedFiles[key] }));
}

/** A tree's two elements, from the fragment buildTree made (null for one with no root's row). */
function drawnTree(fragment, file = null) {
  const root = fragment.querySelector('.root-node');
  return root && root.nextElementSibling ? { root, rows: root.nextElementSibling, file } : null;
}

/** The paths of the groups open in a tree, each after the group it is in. */
function openGroupPaths(drawn) {
  if (!drawn) return [];
  if (!drawn.rows) return drawn.open || [];
  const isOpen = (box) => !!box && box.classList.contains('tree-group-children') && box.classList.contains('expanded');
  const paths = isOpen(drawn.rows) ? ['/'] : [];
  for (const row of drawn.rows.querySelectorAll('.tree-item.group')) {
    if (isOpen(row.nextElementSibling)) paths.push(row.getAttribute('data-path'));
  }
  return paths;
}

/**
 * Open groups in a tree by their paths, as far as the tree has them, each
 * fetched where it has to be. At most TREE_OPEN_BELOW_MAX, as many as the
 * tree's menu opens at a time.
 *
 * @param {DrawnTree|null} drawn
 * @param {string[]} paths - A group before those in it
 * @param {function(): boolean} [givenUp] - Whether to stop: the refresh was cancelled or overtaken
 * @returns {Promise<void>}
 */
async function reopenGroups(drawn, paths, givenUp = () => false) {
  if (!drawn || !drawn.rows) return;
  let opened = 0;
  for (const path of paths) {
    if (givenUp() || opened >= TREE_OPEN_BELOW_MAX) return;
    const row = path === '/' ? drawn.root : findTreeItem(path, { extra: '.group', root: drawn.rows });
    if (!row) continue;
    const fetching = setGroupOpen(row, true);
    if (fetching) await fetching;
    if (++opened % 20 === 0) await yieldForFrame();
  }
}

/** The groups to open in a merged tree: those of the merged tree before it, or of the files' own trees. */
function groupsOpenForMerged(files) {
  const paths = new Set(['/']);
  const from = _mergedTree ? [_mergedTree] : files.map(key => _fileTrees.get(key));
  for (const drawn of from) for (const path of openGroupPaths(drawn)) paths.add(path);
  return [...paths];
}

/** Of a file being closed, its tree is let go and the groups open in it remembered, for when it is opened again. */
function closeFileTree(fileKey) {
  const drawn = _fileTrees.get(fileKey);
  if (drawn && drawn.rows) _fileTrees.set(fileKey, { open: openGroupPaths(drawn) });
}

/** The line that stands where a file's tree is being drawn. */
function treeBusyLine(fileKey) {
  const line = document.createElement('div');
  line.className = 'loading tree-busy';
  const spinner = document.createElement('span');
  spinner.className = 'tree-inline-spinner';
  spinner.setAttribute('aria-hidden', 'true');
  line.append(`${fileKey} `, spinner);
  return line;
}

/**
 * Put the trees of the files ticked in the tree, in the files' order: each as
 * it was drawn, or a line at work where one is still to be drawn. A file read
 * again keeps its old tree until the new one is there.
 *
 * @param {string[]} files
 * @returns {{fileKey: string, nodes: HTMLElement[], current: boolean, before: DrawnTree|undefined}[]}
 *   A place for each file: what stands there, whether that is the file as it
 *   is now, and the tree it had before
 */
function layFileTrees(files) {
  const tree = document.getElementById('tree');
  const places = files.map((fileKey) => {
    const before = _fileTrees.get(fileKey);
    const drawn = !!(before && before.rows);
    return {
      fileKey, before,
      nodes: drawn ? [before.root, before.rows] : [treeBusyLine(fileKey)],
      current: drawn && before.file === loadedFiles[fileKey]
    };
  });
  keepingTreeView(() => tree.replaceChildren(...places.flatMap(place => place.nodes)));
  tree.classList.remove('loading');
  return places;
}

/**
 * Whether a file just opened is shown with its root open: a file alone, or
 * one whose root holds few enough rows not to push the others away.
 */
function opensAtRoot(drawn, files) {
  if (files.length === 1) return true;
  let rows = 0;
  for (const el of drawn.rows.children) if (el.classList.contains('tree-item')) rows++;
  return rows <= TREE_ROOT_OPEN_MAX;
}

/* ── the view ───────────────────────────────────────────────────────────── */

/**
 * Which rows are in the tree's view, and where in it they stand.
 *
 * @returns {{scrollTop: number, rows: {row: HTMLElement, path: string, fileKey: string|null, offset: number}[]}|null}
 */
function treeViewNow() {
  const tree = document.getElementById('tree');
  if (!tree) return null;
  const top = tree.getBoundingClientRect().top;
  const bottom = top + tree.clientHeight;
  const rows = [];
  // (at the top there is nothing to look for: the top is where it stays)
  if (tree.scrollTop >= 1) {
    const walker = treeRowWalker(tree);
    for (let row = walker.nextNode(); row; row = walker.nextNode()) {
      const box = row.getBoundingClientRect();
      if (box.bottom <= top) continue;
      if (box.top >= bottom) break;
      rows.push({ row, path: row.getAttribute('data-path'), fileKey: row.getAttribute('data-file') || null, offset: box.top - top });
    }
  }
  return { scrollTop: tree.scrollTop, rows };
}

/**
 * Scroll the tree so that the first of those rows it still has stands where
 * it stood. A tree that was at its top stays there.
 *
 * @param {ReturnType<typeof treeViewNow>} view
 */
function showTreeView(view) {
  const tree = document.getElementById('tree');
  if (!tree || !view) return;
  if (view.scrollTop < 1) {
    tree.scrollTop = 0;
    return;
  }
  for (const at of view.rows) {
    const row = tree.contains(at.row) ? at.row
      : findTreeItem(at.path, { fileKey: at.fileKey, allowMissingFile: true, root: tree });
    if (!treeRowInView(row)) continue;
    tree.scrollTop += row.getBoundingClientRect().top - tree.getBoundingClientRect().top - at.offset;
    return;
  }
  tree.scrollTop = view.scrollTop;
}

/** Change what is in the tree, with the rows in view left where they stand. */
function keepingTreeView(change) {
  const view = treeViewNow();
  change();
  showTreeView(view);
}

/** Bring a file's tree into view: its root's row and the first few below it. */
function showFileTree(drawn) {
  if (!drawn || !drawn.root.isConnected) return;
  const tree = document.getElementById('tree');
  let last = treeRowFrom(tree, drawn.root, 6);
  if (!drawn.rows.contains(last)) last = treeLastRowOf(drawn) || drawn.root;
  last.scrollIntoView({ block: 'nearest' });
  drawn.root.scrollIntoView({ block: 'nearest' });
}

/** The last row in view of a file's tree, or null where its root is closed. */
function treeLastRowOf(drawn) {
  const rows = [...drawn.rows.querySelectorAll('.tree-item')].filter(treeRowInView);
  return rows.length ? rows[rows.length - 1] : null;
}

/** How many groups are opened to show the rows of a selection of many. */
const REVEAL_GROUPS_MAX = 20;

/**
 * Bring the selection's row into view, the groups on the way to it opened: in
 * a tree of another mode, or where something other than a click in the tree
 * made the selection.
 *
 * @param {function(): boolean} [givenUp] - Asked on the way: whether something later has taken over
 * @param {{all?: boolean}} [how] - Of a selection of several: whether the groups of all are opened, not the first one's alone
 * @returns {Promise<void>}
 */
async function revealSelection(givenUp = () => false, { all = false } = {}) {
  const tree = document.getElementById('tree');
  const { items } = selectionNow();
  if (!items.length || !tree) return;
  const opened = new Set();
  for (const { path, fileKey } of all ? items : items.slice(0, 1)) {
    const parts = path.split('/').filter(Boolean);
    const holder = `${fileKey}|${parts.slice(0, -1).join('/')}`;
    if (opened.has(holder)) continue;
    if (opened.size === REVEAL_GROUPS_MAX) break;
    opened.add(holder);
    for (let i = 0; i < parts.length; i++) {
      if (givenUp()) return;
      const above = i ? '/' + parts.slice(0, i).join('/') : '/';
      const row = findTreeItem(above, { fileKey, extra: '.group', root: tree });
      if (!row) break;
      const fetching = setGroupOpen(row, true);
      if (fetching) await fetching;
    }
  }
  markTreeSelection();
  const row = findTreeItem(items[0].path, { fileKey: items[0].fileKey, root: tree });
  if (row) row.scrollIntoView({ block: 'nearest' });
}

/* ── the search, meanwhile ──────────────────────────────────────────────── */

/**
 * Give the tree back as it was before the search, the term staying in the
 * box: what is open is then what the reader opened, and refreshTreeStructure
 * searches the new tree for the term again.
 */
function suspendTreeSearch() {
  if (currentSearchTerm && currentSearchTerm.trim()) filterTree('');
}
