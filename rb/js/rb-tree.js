/* ==========================================================================
   THE TREE

   The tree of what the files hold. Its rows (buildTree), for each file by
   itself or, in one tree, for what the files share (intersect) or hold
   between them (union); a group's rows, fetched when it is first opened
   (loadGroupChildren); the selection of datasets and groups by click and
   ctrl-click; the paths of the merged trees, worked out in a worker where
   that can be done (tree-worker.js); the refresh after the files or the
   mode change (refreshTreeStructure), which keeps the reader's place
   (rb-place.js); and the hint on selecting several.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * Toggle the expand/collapse state of a group node in the tree.
 * Called when clicking the triangle toggle icon.
 * Does NOT select the group or trigger chart updates.
 * 
 * @param {Event} event - Click event on the toggle icon
 * @param {string} path - HDF5 path of the group
 * @returns {void}
 */
function toggleGroupExpansion(event, path, toggleArg) {
  event.stopPropagation();

  /* Delegation passes the arrow explicitly; currentTarget would be #tree. */
  const toggle = toggleArg || event.currentTarget;
  const groupItem = toggle && toggle.closest ? toggle.closest('.tree-item.group') : null;
  if (!groupItem) return;
  const childrenDiv = groupItem.nextElementSibling;
  
  if (childrenDiv && childrenDiv.classList.contains('tree-group-children')) {
    setGroupOpen(groupItem, !childrenDiv.classList.contains('expanded'));
  }
}

/**
 * Open or close a group's row: its rows shown, fetched if this is the first
 * time they are, or put away. What the arrow's click does, and the keys, the
 * tree's menu and a jump to an item (goToTreeItem) with it.
 *
 * @param {HTMLElement} groupItem - The group's row
 * @param {boolean} open
 * @returns {Promise<void>|null} The rows being fetched, where opening it
 *   fetches them; null where there is nothing to wait for
 */
function setGroupOpen(groupItem, open) {
  const toggle = groupItem.querySelector('.tree-toggle');
  const childrenDiv = groupItem.nextElementSibling;
  if (!toggle || toggle.classList.contains('no-toggle')) return null;
  if (!childrenDiv || !childrenDiv.classList.contains('tree-group-children')) return null;
  const path = groupItem.getAttribute('data-path');
  let fetching = null;

  if (!open) {
    // The row's own `expanded` class is the selected look, not the open
    // state, so closing the selected group leaves it looking selected.
    childrenDiv.classList.remove('expanded');
    toggle.classList.add('collapsed');
  } else {
    // If children were rendered as lazy placeholders, load them on first expand
    if (childrenDiv.getAttribute('data-lazy') === 'true' && childrenDiv.getAttribute('data-loaded') !== 'true') {
      // If intersect/union mode is active and this path has no allowed descendants,
      // mark it as loaded-empty and avoid the load to save work.
      const pathFilter = window._currentIntersectedPaths || null;
      const filterIndex = pathFilter ? getPathChildIndex(pathFilter) : null;
      if (filterIndex && !filterIndex.has(path)) {
        childrenDiv.replaceChildren(treeNote('(empty)', 'inset'));
        childrenDiv.setAttribute('data-loaded', 'true');
      } else {
        // it sets data-loaded when complete; nothing waits for it unless the caller does
        fetching = loadGroupChildren(groupItem, path).catch(e => console.error('Lazy load failed', e));
      }
    }
    childrenDiv.classList.add('expanded');
    toggle.classList.remove('collapsed');
  }
  syncGroupOpenState(groupItem);
  return fetching;
}

/**
 * Whether a group's rows are in view: opened, or shown by a search that
 * found something below it.
 *
 * @param {HTMLElement} groupItem - The group's row
 * @returns {boolean}
 */
function groupRowsShown(groupItem) {
  const childrenDiv = groupItem.nextElementSibling;
  return !!(childrenDiv && childrenDiv.classList.contains('tree-group-children')
    && (childrenDiv.classList.contains('expanded') || childrenDiv.classList.contains('search-expanded')));
}

/** A group's row says, for assistive technology, whether its arrow is drawn open. */
function syncGroupOpenState(groupItem) {
  const toggle = groupItem.querySelector('.tree-toggle');
  if (!toggle || toggle.classList.contains('no-toggle')) return;
  groupItem.setAttribute('aria-expanded', toggle.classList.contains('collapsed') ? 'false' : 'true');
}

/** How many groups "Open every group below" opens at most: each is a fetch and a few dozen rows. */
const TREE_OPEN_BELOW_MAX = 500;

/**
 * Open a group and every group below it, level by level, as far as
 * TREE_OPEN_BELOW_MAX groups; past that it says so and leaves the rest
 * closed, since a results file has tens of thousands.
 *
 * @param {HTMLElement} groupItem - The group's row
 * @returns {Promise<number>} How many groups were opened
 */
async function openGroupsBelow(groupItem) {
  const queue = [groupItem];
  let opened = 0;
  while (queue.length) {
    const row = queue.shift();
    if (!row.isConnected) continue;
    if (opened >= TREE_OPEN_BELOW_MAX) {
      notifyUser(`Opened ${TREE_OPEN_BELOW_MAX} groups, and left the rest closed: open them as you come to them.`);
      break;
    }
    const fetching = setGroupOpen(row, true);
    if (fetching) await fetching;
    opened++;
    const childrenDiv = row.nextElementSibling;
    if (childrenDiv && childrenDiv.classList.contains('tree-group-children')) {
      for (const child of childrenDiv.children) {
        if (child.classList.contains('group') && child.querySelector('.tree-toggle:not(.no-toggle)')) queue.push(child);
      }
    }
    if (opened % 20 === 0) await yieldForFrame();
  }
  return opened;
}

/**
 * Close every group below a group; the group itself stays as it is.
 *
 * @param {HTMLElement} groupItem - The group's row
 */
function closeGroupsBelow(groupItem) {
  const childrenDiv = groupItem.nextElementSibling;
  if (!childrenDiv || !childrenDiv.classList.contains('tree-group-children')) return;
  childrenDiv.querySelectorAll('.tree-item.group').forEach(row => setGroupOpen(row, false));
}

/**
 * Go to an item in the tree: the groups on the way to it opened, fetched
 * where they have not been, a search that hides it put away, the row brought
 * into view and selected as a click selects it. From a name in a group's
 * contents, or a group in a path (rb-values.js).
 *
 * @param {string} path
 * @param {string|null} fileKey - The file whose tree it is in; a merged tree
 *   (intersect, union) is of every file
 * @returns {Promise<HTMLElement|null>} The row, or null where the tree has none for it, or its reader has gone elsewhere meanwhile
 */
async function goToTreeItem(path, fileKey) {
  const tree = document.getElementById('tree');
  if (!tree) return null;
  const wanted = goingInTree();
  const key = (isIntersectMode() || isUnionMode()) ? null : fileKey;
  const find = (p, extra) => findTreeItem(p, { fileKey: key, allowMissingFile: true, extra, root: tree });
  const parts = String(path).split('/').filter(Boolean);
  const above = ['/'];
  for (let i = 0; i < parts.length - 1; i++) above.push('/' + parts.slice(0, i + 1).join('/'));

  // The rows on the way, fetched without opening anything yet
  for (const p of above) {
    const row = find(p, '.group');
    if (!row) break;
    const childrenDiv = row.nextElementSibling;
    if (childrenDiv && childrenDiv.getAttribute('data-lazy') === 'true' && childrenDiv.getAttribute('data-loaded') !== 'true') {
      await loadGroupChildren(row, p);
      if (!wanted()) return null;
    }
  }
  let target = find(path, '');
  if (!target) return null;

  // A search shows only what it found: put away when it hides the item.
  // (Before the groups are opened: putting it away gives the tree back as
  // it was before the search.)
  if (currentSearchTerm && currentSearchTerm.trim() && target.classList.contains('search-hidden')) {
    emptySearch();
    target = find(path, '') || target;
  }
  for (const p of above) {
    const row = p === path ? null : find(p, '.group');
    if (row && !groupRowsShown(row)) {
      const fetching = setGroupOpen(row, true);
      if (fetching) await fetching;
      if (!wanted()) return null;
    }
  }
  target = find(path, '') || target;
  target.scrollIntoView({ block: 'nearest' });
  setTreeCursor(target);
  rbSelectRow(target);
  return target;
}

let treeInfoTooltipEl = null;
let treeInfoTooltipTimer = null;
const TREE_INFO_TOOLTIP_DELAY_MS = 250;

function ensureTreeInfoTooltip() {
  if (treeInfoTooltipEl && treeInfoTooltipEl.isConnected) return treeInfoTooltipEl;
  treeInfoTooltipEl = document.createElement('div');
  treeInfoTooltipEl.id = 'treeInfoTooltip';
  treeInfoTooltipEl.className = 'tree-info-tooltip';
  treeInfoTooltipEl.style.display = 'none';
  document.body.appendChild(treeInfoTooltipEl);
  return treeInfoTooltipEl;
}

function hideTreeInfoTooltip() {
  if (treeInfoTooltipTimer) {
    clearTimeout(treeInfoTooltipTimer);
    treeInfoTooltipTimer = null;
  }
  if (treeInfoTooltipEl) treeInfoTooltipEl.style.display = 'none';
}

function positionTreeInfoTooltip(evt) {
  if (!treeInfoTooltipEl || treeInfoTooltipEl.style.display === 'none' || !evt) return;
  const pad = 14;
  const maxX = window.innerWidth - treeInfoTooltipEl.offsetWidth - 8;
  const maxY = window.innerHeight - treeInfoTooltipEl.offsetHeight - 8;
  const x = Math.max(8, Math.min(maxX, evt.clientX + pad));
  const y = Math.max(8, Math.min(maxY, evt.clientY + pad));
  treeInfoTooltipEl.style.left = `${x}px`;
  treeInfoTooltipEl.style.top = `${y}px`;
}

function coerceInfoText(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (value instanceof Uint8Array) {
    try { return new TextDecoder().decode(value); } catch (_) { return ''; }
  }
  if (Array.isArray(value)) {
    if (value.length === 1) return coerceInfoText(value[0]);
    return value.map(v => coerceInfoText(v)).join('<br>');
  }
  return String(value);
}

function getNodeInformationHtml(node) {
  try {
    if (!node || !node.attrs) return '';

    let raw = getAttr(node, 'information');
    if (raw === undefined) {
      const key = Object.keys(node.attrs || {}).find(k => String(k).toLowerCase() === 'information');
      if (key) raw = getAttr(node, key);
    }

    /* Returned raw. It is sanitised where it enters the document, not here:
       cleaning to a string that something else later parses is what lets
       mutation-XSS through, and it is easy to lose track of which strings
       have been through the cleaner and which have not. */
    return coerceInfoText(raw).trim();
  } catch (_) {
    return '';
  }
}

function attachTreeInfoHover(element, infoText) {
  if (!element || !infoText) return;

  element.addEventListener('mouseenter', (evt) => {
    if (getTreeMode() !== 'separated') {
      hideTreeInfoTooltip();
      return;
    }
    if (treeInfoTooltipTimer) {
      clearTimeout(treeInfoTooltipTimer);
      treeInfoTooltipTimer = null;
    }
    treeInfoTooltipTimer = setTimeout(() => {
      if (getTreeMode() !== 'separated') {
        hideTreeInfoTooltip();
        return;
      }
      const tip = ensureTreeInfoTooltip();
      /* The one place this text becomes DOM, and so the one place it is
         cleaned. A fragment, not a string: nothing re-parses it afterwards. */
      tip.replaceChildren(kvotSanitizeHtml(infoText));
      tip.style.display = 'block';
      positionTreeInfoTooltip(evt);
      treeInfoTooltipTimer = null;
    }, TREE_INFO_TOOLTIP_DELAY_MS);
  });

  element.addEventListener('mousemove', (evt) => {
    if (getTreeMode() !== 'separated') {
      hideTreeInfoTooltip();
      return;
    }
    positionTreeInfoTooltip(evt);
  });

  element.addEventListener('mouseleave', () => {
    hideTreeInfoTooltip();
  });
}

/** A group's rows being fetched, by the place they go in (its `.tree-group-children`). */
const groupRowsUnderWay = new WeakMap();

/**
 * Lazy-load children for a group node the first time it is expanded.
 * Inserts the group's subtree DOM nodes into the adjacent `.tree-group-children`. (expects a DocumentFragment from `buildTree`)
 *
 * A caller that comes while the rows are being fetched waits for that fetch:
 * the search opening a path, say, while the group is still loading from a
 * click, looks for rows that are there. A fetch that fails says so in the
 * group's place and leaves it to be fetched again when it is next opened.
 *
 * @param {HTMLElement} groupItem - The group's row
 * @param {string} path
 * @returns {Promise<void>}
 */
async function loadGroupChildren(groupItem, path) {
  const childrenDiv = groupItem.nextElementSibling;
  if (!childrenDiv || childrenDiv.getAttribute('data-loaded') === 'true') return;
  let rows = groupRowsUnderWay.get(childrenDiv);
  if (!rows) {
    rows = fillGroupChildren(groupItem, childrenDiv, path).finally(() => {
      groupRowsUnderWay.delete(childrenDiv);
      childrenDiv.removeAttribute('data-loading');
    });
    groupRowsUnderWay.set(childrenDiv, rows);
  }
  return rows;
}

/**
 * What loadGroupChildren fetches: the group's rows, one level, put in its
 * place, which is then marked as filled; or what went wrong, in their stead.
 *
 * @param {HTMLElement} groupItem - The group's row
 * @param {HTMLElement} childrenDiv - Its `.tree-group-children`
 * @param {string} path
 * @returns {Promise<void>}
 */
async function fillGroupChildren(groupItem, childrenDiv, path) {
  try {
    childrenDiv.setAttribute('data-loading', 'true');
    childrenDiv.innerHTML = '<div class="loading" style="padding:8px;font-size:12px;">Loading…</div>';
    const rawFileAttr = groupItem.getAttribute('data-file');
    // In intersect/union mode, preserve null fileKey so child nodes remain file-agnostic
    // (they will be expanded to all enabled files when selected).
    const mergedMode = isIntersectMode() || isUnionMode();
    const fileKey = rawFileAttr || (mergedMode ? null : getTreeFile());
    const readFileKey = rawFileAttr || getTreeFile();
    let file = loadedFiles[readFileKey];

    // A lazy file answers for a group once the group above it is fetched.
    const askedOf = (mergedMode ? getEnabledFiles() : [readFileKey]).map(fk => lazyStateOf(loadedFiles[fk])).filter(lazy => lazy && lazy.pathSet.has(path));
    for (const lazy of askedOf) {
      try { await lazy.ensureGroup(path); } catch (e) { ignoreFailure('loadGroupChildren:lazy', e); }
    }

    // In a merged tree the first file may not have this group, or have it
    // damaged: any other that has it does.
    let node = null;
    if (file) {
      try { node = FileService.get(file, path); } catch (e) { ignoreFailure('loadGroupChildren', e); }
    }
    if ((!node || node.type === 'Damaged') && mergedMode) {
      const other = await soundOne(path, getEnabledFiles().filter(fk => fk !== readFileKey));
      if (other) ({ node, file } = other);
    }

    // The group's place filled, and marked as filled; not where it could not
    // be fetched: it is asked for again when it is opened again
    const fill = (content) => {
      childrenDiv.replaceChildren(content);
      if (!askedOf.some(lazy => lazy.unreached.has(path))) childrenDiv.setAttribute('data-loaded', 'true');
    };
    if (!file) {
      fill(treeNote('(unavailable)', 'inset'));
      return;
    }
    if (!node) {
      fill(treeNote('(unreadable)', 'inset'));
      return;
    }
    // The rows of this group alone, one level, to keep the page responsive.
    // The paths of a merged tree (intersect or union) say which of them.
    const subFrag = await buildTree(node, {
      prefix: path,
      intersectedPaths: window._currentIntersectedPaths || null,
      fileKey,
      maxDepth: 1,
      pathOwnership: window._unionPathOwnership || null
    });
    fill(subFrag && subFrag.childNodes.length > 0 ? subFrag : emptyNote(node));
  } catch (e) {
    // Not marked as filled: opened again, the group is fetched again
    console.error('loadGroupChildren error', e);
    childrenDiv.replaceChildren(treeNote(`(error: ${e?.message || e})`, 'inset failed'));
  }
}

/**
 * Select a dataset, as a click on its row does; with Ctrl or Cmd it is added
 * to the datasets selected, or taken out of them.
 *
 * @param {string} path
 * @param {Event} [evt] - The click, on the dataset's row
 */
function selectDataset(path, evt) {
  evt?.stopPropagation();
  const row = evt?.target?.closest('.tree-item');
  const item = { path, fileKey: row?.getAttribute('data-file') || null };
  if (!evt?.ctrlKey && !evt?.metaKey) {
    putSelection({ mode: 'single', items: [item] });
    return;
  }
  const others = selectedDatasets.filter(other => !sameItem(other, item));
  putSelection({ mode: 'multi', items: others.length < selectedDatasets.length ? others : [...others, item] });
}

/**
 * Select a group, as a click on its row does, though not on its arrow; with
 * Ctrl or Cmd it is added to the groups selected (toggleGroupInSelection).
 *
 * @param {Event} event - The click
 * @param {HTMLElement} [groupItemArg] - The row, where the click is delegated
 */
function toggleGroup(event, groupItemArg) {
  event.stopPropagation();
  const row = groupItemArg || event.currentTarget;
  if (event.target.classList.contains('tree-toggle') || !row.getAttribute('data-path')) return;
  const item = rowItem(row);
  if ((event.ctrlKey || event.metaKey) && toggleGroupInSelection(item)) return;
  putSelection({ mode: 'group', items: [item] });
}

/**
 * Add a group that draws a chart of its own to those selected, or take it
 * out again. Two or more are drawn as one chart, a panel each, in the order
 * they were picked. A group without a chart has nothing to add, and is left
 * to the plain click.
 *
 * @param {SelectedItem} item
 * @returns {boolean} Whether the click was taken
 */
function toggleGroupInSelection(item) {
  if (!groupDrawsChart(item)) return false;
  const { mode, items } = selectionNow();
  const groups = mode === 'group' || mode === 'groups' ? items.filter(groupDrawsChart) : [];
  const others = groups.filter(other => !sameItem(other, item));
  putSelection({ mode: 'groups', items: others.length < groups.length ? others : [...others, item] });
  return true;
}

/**
 * The tree's mode has been changed by its buttons: the tree is drawn again
 * in the new one. What is open and what is selected stay as far as the new
 * tree has them (rb-place.js): a dataset of one file's tree is, in a merged
 * tree, that dataset in every file.
 */
async function toggleTreeMode() {
  suspendTreeSearch();
  settleSelection();

  // mark a refresh token early so the header ticker cancel button can appear
  window._treeRefreshId = (window._treeRefreshId || 0) + 1;
  window._treeRefreshCancelled = false;

  // Show header ticker for long-running recalculations
  if (getTreeMode() !== 'separated') {
    try { showFileLoadTicker(0, 0, `Calculating ${TREE_MODE_LABELS[getTreeMode()].toLowerCase()}…`); } catch (e) { ignoreFailure('toggleTreeMode', e); }
  }
  // Immediately show the root + inline spinner so the UI responds instantly
  try { showTreeUnderWay(); } catch (e) { ignoreFailure('toggleTreeMode', e); }

  // Let the browser paint the inline spinner before starting the expensive work.
  await pause(0);

  // Start refresh asynchronously so the UI paint is never blocked in Safari.
  // This returns at once, so the inline spinner stays in view while it works.
  const tmBtns = document.querySelectorAll('#treeModeContainer button');
  tmBtns.forEach(b => b.disabled = true);
  pause(50).then(refreshTreeStructure).finally(() => { tmBtns.forEach(b => b.disabled = false); });
}

/** What a merged tree's root is called. */
const TREE_MODE_LABELS = { separated: 'Separated', intersect: 'Intersection', union: 'Union' };

/** The rows that were in view when a merged tree was taken away, or one is to come. */
let _treeViewBefore = null;

/**
 * What the tree shows while it is being drawn: with the trees apart, the
 * files' trees as far as they are drawn (layFileTrees); of a merged tree its
 * root alone, at work.
 */
function showTreeUnderWay() {
  const tree = document.getElementById('tree');
  if (!tree) return;
  // Busy, for assistive technology and for the tests that wait on it
  tree.setAttribute('aria-busy', 'true');
  const apart = getTreeMode() === 'separated';
  // (one that waits to be drawn already has its view)
  if (!_treeViewBefore && (!apart || _mergedTree)) _treeViewBefore = treeViewNow();
  if (apart) {
    layFileTrees(getEnabledFiles());
    return;
  }
  const label = TREE_MODE_LABELS[getTreeMode()];
  tree.innerHTML = `
    <div class="tree-item group root-node" data-path="/">
      <div class="tree-toggle no-toggle"></div>
      <div class="tree-icon folder"></div>
      <div class="tree-label">/ (${label}) <span class="tree-inline-spinner" aria-hidden="true"></span></div>
    </div>
    <div class="tree-group-children expanded">
      <div class="loading" style="padding:8px;font-size:12px;">Calculating ${label.toLowerCase()}…</div>
    </div>
  `;
  // force layout so browsers (Safari) paint the inserted spinner immediately
  void tree.offsetHeight;
  tree.classList.remove('loading');
}

/**
 * (sync) Recursively collect all paths (groups and datasets) from an HDF5 file.
 * NOTE: kept for backward-compatibility and lightweight files; heavy scans
 * should use `collectAllPathsAsync` to avoid blocking the UI.
 *
 * @param {Object} group - h5wasm Group object
 * @param {string} prefix - Current path prefix
 * @param {string[]} [above] - The groups the walk is in (walkInto)
 * @returns {Set<string>} Set of all paths in the group
 */
function collectAllPaths(group, prefix = '', above = [prefix || '/']) {
  const lazy = lazyStateOf(group);
  if (lazy) return lazyPathsUnder(lazy, prefix);
  const paths = new Set();
  try {
    let keys = [];
    if (typeof group.keys === 'function') {
      keys = Array.from(group.keys());
    }
    for (const key of keys) {
      const path = prefix ? `${prefix}/${key}` : `/${key}`;
      paths.add(path);
      try {
        const obj = isGroupAt(group, path) ? group.get(key) : null;
        const into = obj ? walkInto(obj, path, above) : null;
        if (into) {
          for (const subPath of collectAllPaths(obj, path, into)) {
            paths.add(subPath);
          }
        }
      } catch (e) { ignoreFailure('collectAllPaths', e); }
    }
  } catch (e) { ignoreFailure('collectAllPaths', e); }
  return paths;
}

/**
 * Every path below `prefix` in a lazy file, from the list it was opened with:
 * the same set the walks below collect, without fetching a single group.
 *
 * @param {RbLazyState} lazy
 * @param {string} prefix - '' for the whole file
 * @returns {Set<string>}
 */
function lazyPathsUnder(lazy, prefix) {
  if (!prefix) return new Set(lazy.paths);
  const head = prefix.endsWith('/') ? prefix : prefix + '/';
  return new Set(lazy.paths.filter(p => p.startsWith(head)));
}

/**
 * Asynchronously collect all paths (groups and datasets) from an HDF5 file
 * without blocking the main thread. Yields to the event loop periodically
 * and honors the global cancellation flag `window._treeRefreshCancelled`.
 *
 * @param {Object} group - h5wasm Group object
 * @param {string} prefix - Current path prefix
 * @param {Object} [opts] - Options: { yieldEvery: number }
 * @returns {Promise<Set<string>>}
 */
async function collectAllPathsAsync(group, prefix = '', opts = {}) {
  const lazy = lazyStateOf(group);
  if (lazy) return lazyPathsUnder(lazy, prefix);
  const paths = new Set();
  const yieldEvery = (opts && opts.yieldEvery) || 200;
  let counter = 0;

  async function _traverse(g, p, above) {
    if (!g || typeof g.keys !== 'function') return;
    let keys;
    try { keys = Array.from(g.keys()).sort(); } catch (e) { return; }

    for (const k of keys) {
      if (window._treeRefreshCancelled) throw new Error('cancelled');

      const path = p ? `${p}/${k}` : `/${k}`;
      paths.add(path);

      let obj = null;
      try { obj = isGroupAt(g, path) ? g.get(k) : null; } catch (e) { ignoreFailure('_traverse', e); }

      const into = obj ? walkInto(obj, path, above) : null;
      if (into) await _traverse(obj, path, into);

      if (++counter % yieldEvery === 0) {
        // yield so the browser can process user input (clicks, cancel)
        await pause(0);
        if (window._treeRefreshCancelled) throw new Error('cancelled');
      }
    }
  }

  await _traverse(group, prefix, [prefix || '/']);
  return paths;
}

/**
 * Get the set of paths that exist in ALL enabled files (full-path intersection).
 * Synchronous version for quick checks; for large files use the
 * `getIntersectedPathsAsync` worker-friendly implementation below.
 *
 * @returns {Set<string>|null} Intersected paths, or null if intersect is off
 */
function getIntersectedPaths() {
  if (getTreeMode() !== 'intersect') return null;
  
  const enabledFiles = getEnabledFiles();
  if (enabledFiles.length < 2) return null;
  
  let intersection = null;
  for (const fileKey of enabledFiles) {
    const file = loadedFiles[fileKey];
    if (!file) continue;
    const filePaths = collectAllPaths(file);
    if (intersection === null) {
      intersection = filePaths;
    } else {
      // Keep only paths present in both sets
      for (const p of intersection) {
        if (!filePaths.has(p)) intersection.delete(p);
      }
    }
  }
  return intersection || new Set();
}

/**
 * Async, cooperative version of getIntersectedPaths(). Use this when the
 * enabled files are large — it yields to the event loop and honors
 * cancellation so the UI stays responsive and the cancel button works.
 *
 * @returns {Promise<Set<string>|null>}
 */
async function getIntersectedPathsAsync() {
  if (getTreeMode() !== 'intersect') return null;

  const enabledFiles = getEnabledFiles();
  if (enabledFiles.length < 2) return null;

  // Prefer using a worker when available and when we have stored file buffers
  try {
    if (treeWorkerCanMerge(enabledFiles)) {
        // If worker exists but h5wasm inside it hasn't finished, wait a bit
        // longer for readiness before launching a compute on slower machines.
        const WORKER_STARTUP_WAIT_MS = 5000;
        let tryWorker = true;
        try {
          ensureTreeWorker();
          if (!treeWorkerH5Ready) {
            tryWorker = await ensureTreeWorkerReady(WORKER_STARTUP_WAIT_MS);
            kvotTrace('[getIntersectedPathsAsync] worker readiness after wait=', tryWorker);
          }
        } catch (e) {
          tryWorker = false;
        }

        if (!tryWorker) {
          kvotTrace('[getIntersectedPathsAsync] skipping worker path (worker not ready)');
        } else {
          // Keep worker as the preferred path but eventually fall back to the
          // main-thread collector if the worker stalls. Use a longer timeout
          // so slower machines still complete the worker path instead of
          // needlessly switching to the fallback.
          const WORKER_QUICK_FALLBACK_MS = 20000;
          const workerP = computeIntersectedPathsViaWorker(enabledFiles);
          let paths;
          try {
            paths = await Promise.race([
              workerP,
              new Promise((_, rej) => setTimeout(() => rej(new Error('worker quick-fallback')), WORKER_QUICK_FALLBACK_MS))
            ]);
            kvotTrace('[getIntersectedPathsAsync] worker returned', (paths && paths.length) || 0);
            return new Set(paths || []);
          } catch (workerErr) {
            // quick fallback — try to cancel the in-flight worker request so
            // it doesn't remain pending and interfere with later runs.
            kvotWarn('[getIntersectedPathsAsync] worker slow/failed, falling back to main-thread:', workerErr);
            try {
              const wid = workerP && workerP._workerId;
              if (wid && _treeWorkerPending[wid]) {
                try { clearTimeout(_treeWorkerPending[wid]._timeout); } catch (e) { ignoreFailure('getIntersectedPathsAsync', e); }
                try { ensureTreeWorker().postMessage({ cmd: 'cancel', id: wid }); } catch (e) { ignoreFailure('getIntersectedPathsAsync', e); }
                delete _treeWorkerPending[wid];
                kvotTrace('[getIntersectedPathsAsync] cancelled in-flight worker id=', wid);
              }
            } catch (e) { ignoreFailure('getIntersectedPathsAsync', e); }

            // If the worker finishes warming up shortly after the fallback,
            // refresh the merged tree in-place without routing through
            // updateTabs(), which resets the mode to separated.
            try {
              ensureTreeWorkerReady(10000).then((ok) => {
                if (ok && isIntersectMode() && !window._treeRefreshId) {
                  kvotTrace('[getIntersectedPathsAsync] worker became ready after fallback — refreshing intersection tree');
                  refreshTreeStructure().catch((refreshErr) => {
                    kvotWarn('[getIntersectedPathsAsync] follow-up intersection refresh failed', refreshErr);
                  });
                }
              }).catch(() => {});
            } catch (e) { ignoreFailure('getIntersectedPathsAsync', e); }
          }
        }
    }
  } catch (e) { ignoreFailure('getIntersectedPathsAsync', e); }

  let intersection = null;
  for (const fileKey of enabledFiles) {
    if (window._treeRefreshCancelled) throw new Error('cancelled');
    const file = loadedFiles[fileKey];
    if (!file) {
      kvotTrace('[getIntersectedPathsAsync] skipping not-yet-loaded file=', fileKey);
      continue;
    }
    // use async collector so we don't block the UI
    kvotTrace('[getIntersectedPathsAsync] collecting paths for', fileKey);
    const filePaths = await collectAllPathsAsync(file, '');
    kvotTrace('[getIntersectedPathsAsync] collected', filePaths.size, 'paths for', fileKey);
    if (window._treeRefreshCancelled) throw new Error('cancelled');
    if (intersection === null) {
      intersection = filePaths;
    } else {
      for (const p of Array.from(intersection)) {
        if (!filePaths.has(p)) intersection.delete(p);
      }
    }
  }
  return intersection || new Set();
}

/**
 * Async, cooperative computation of the UNION of all paths across enabled
 * files. Also builds a path-ownership map so the tree can show which files
 * contain each node.
 *
 * @returns {Promise<{paths: Set<string>, ownership: Map<string, Set<string>>}|null>}
 *   null if union mode is not active.
 */
async function getUnionPathsAsync() {
  if (getTreeMode() !== 'union') return null;

  const enabledFiles = getEnabledFiles();
  if (enabledFiles.length < 2) return null;

  /** @type {Set<string>} */
  const unionPaths = new Set();
  /** @type {Map<string, Set<string>>} path → Set<fileKey> */
  const ownership = new Map();

  for (const fileKey of enabledFiles) {
    if (window._treeRefreshCancelled) throw new Error('cancelled');
    const file = loadedFiles[fileKey];
    if (!file) continue;

    kvotTrace('[getUnionPathsAsync] collecting paths for', fileKey);
    const filePaths = await collectAllPathsAsync(file, '');
    kvotTrace('[getUnionPathsAsync] collected', filePaths.size, 'paths for', fileKey);
    if (window._treeRefreshCancelled) throw new Error('cancelled');

    for (const p of filePaths) {
      unionPaths.add(p);
      let owners = ownership.get(p);
      if (!owners) { owners = new Set(); ownership.set(p, owners); }
      owners.add(fileKey);
    }
  }

  return { paths: unionPaths, ownership };
}


// Worker helpers ---------------------------------------------------------

/** The address of the worker that works out the paths of the merged trees. (The copy for work without a network has it too: rb-offline.js.) */
const RB_TREE_WORKER = './rb/js/tree-worker.js?v=20261226';

function ensureTreeWorker() {
  if (treeWorker) return treeWorker;
  try {
    treeWorkerH5Ready = false;
    treeWorker = new Worker(RB_TREE_WORKER);
    treeWorker.onmessage = (ev) => {
      const d = ev.data || {};
      // A notice of the worker's own life carries no id; any other without
      // one answers no request.
      if (!d.id) {
        if (d.cmd === 'h5ready') {
          treeWorkerH5Ready = true;
          kvotTrace('[ensureTreeWorker] worker reported h5ready');
        } else if (d.cmd === 'started') {
          kvotTrace('[ensureTreeWorker] worker thread started');
        }
        return;
      }

      const p = _treeWorkerPending[d.id];
      if (!p) {
        kvotTrace('[ensureTreeWorker] message for unknown id=', d.id, d.cmd);
        return;
      }
      if (d.cmd === 'result') {
        kvotTrace('[ensureTreeWorker] worker result id=', d.id, 'paths=', (d.intersectedPaths || []).length);
        clearTimeout(p._timeout);
        p.resolve(d.intersectedPaths || []);
        delete _treeWorkerPending[d.id];
      } else if (d.cmd === 'progress') {
        // forward progress to ticker if needed
        try { updateFileLoadTicker(d.fileIndex, d.totalFiles, 'Calculating intersection…'); } catch (e) { ignoreFailure('ensureTreeWorker', e); }
        // extend/reset the worker timeout whenever we get progress so
        // long-running but active workers aren't prematurely rejected.
        try {
          clearTimeout(p._timeout);
          p._timeout = setTimeout(() => {
            clearTimeout(p._timeout);
            delete _treeWorkerPending[d.id];
            try { treeWorker.postMessage({ cmd: 'cancel', id: d.id }); } catch (e) { ignoreFailure('ensureTreeWorker', e); }
            p.reject(new Error('worker timeout'));
          }, 30000);
        } catch (e) { ignoreFailure('ensureTreeWorker', e); }
      } else if (d.cmd === 'error') {
        kvotWarn('[ensureTreeWorker] worker error id=', d.id, d.message || '');
        clearTimeout(p._timeout);
        p.reject(new Error(d.message || 'worker error'));
        delete _treeWorkerPending[d.id];
        // (one that could not get its library asks for it no more: the next request makes another)
        if (!treeWorkerH5Ready && treeWorker) {
          treeWorker.terminate();
          treeWorker = null;
        }
      } else if (d.cmd === 'cancelled') {
        kvotTrace('[ensureTreeWorker] worker cancelled id=', d.id);
        clearTimeout(p._timeout);
        p.reject(new Error('cancelled'));
        delete _treeWorkerPending[d.id];
      }
    };
    treeWorker.onerror = (err) => { kvotWarn('treeWorker error', err); };
    return treeWorker;
  } catch (e) {
    kvotWarn('could not create tree worker', e);
    treeWorker = null;
    return null;
  }
}

function computeIntersectedPathsViaWorker(enabledFiles) {
  // return a Promise that includes the worker request id (if created)
  let _workerId = null;
  const p = new Promise((resolve, reject) => {
    const worker = ensureTreeWorker();
    if (!worker) return reject(new Error('no worker'));
    _workerId = `${Date.now()}-${Math.random().toString(36).slice(2,9)}`;
    const id = _workerId;

    kvotTrace('[computeIntersectedPathsViaWorker] starting id=', id, 'files=', enabledFiles.length);
    const files = [];
    const transfers = [];
    for (const k of enabledFiles) {
      const buf = loadedFileBuffers[k];
      if (!(buf instanceof ArrayBuffer)) {
        // fallback — abort
        kvotWarn('[computeIntersectedPathsViaWorker] missing buffer for', k);
        return reject(new Error('missing file buffer for ' + k));
      }
      const copy = buf.slice(0);
      files.push({ name: k, buffer: copy });
      transfers.push(copy);
    }

    _treeWorkerPending[id] = {
      resolve,
      reject,
      _timeout: setTimeout(() => {
        // timeout expired — proactively cancel worker and reject
        try { worker.postMessage({ cmd: 'cancel', id }); } catch (e) { ignoreFailure('computeIntersectedPathsViaWorker', e); }
        try { clearTimeout(_treeWorkerPending[id]._timeout); } catch (e) { ignoreFailure('computeIntersectedPathsViaWorker', e); }
        delete _treeWorkerPending[id];
        kvotWarn('[computeIntersectedPathsViaWorker] request timed out id=', id);
        reject(new Error('worker timeout'));
      }, 30000)
    };
    try {
      worker.postMessage({ cmd: 'computeIntersect', id, files }, transfers);
    } catch (e) {
      try { clearTimeout(_treeWorkerPending[id]._timeout); } catch (err) { ignoreFailure('computeIntersectedPathsViaWorker', err); }
      delete _treeWorkerPending[id];
      return reject(e);
    }
  });

  // attach the worker id so callers can cancel the in-flight request
  p._workerId = _workerId;
  return p;
}

/** Whether the worker can work out what these files share: it is sent their bytes, and of a file read a piece at a time the page has none. */
function treeWorkerCanMerge(files) {
  return files.length > 1 && files.every(key => loadedFileBuffers[key] instanceof ArrayBuffer);
}

/** The timer that starts the worker ahead of the first ∩. */
let _treeWorkerAhead = null;

/**
 * Starts the worker ahead of the first ∩, a moment after there are files for
 * it. Not before that: its HDF5 is one more for the browser to read and to
 * keep, and a visit with one file never needs it.
 *
 * @param {string[]} files - The files that are ticked
 */
function readyTreeWorkerFor(files) {
  clearTimeout(_treeWorkerAhead);
  if (!treeWorker && treeWorkerCanMerge(files)) _treeWorkerAhead = setTimeout(() => ensureTreeWorkerReady(), 1200);
}

/**
 * Ensure the tree worker is initialized and h5wasm in-worker is ready.
 * Returns a Promise<boolean> that resolves true when ready, false on timeout.
 */
function ensureTreeWorkerReady(timeoutMs = 5000) {
  try {
    // fast-path if worker already reported h5wasm readiness
    if (treeWorkerH5Ready) return Promise.resolve(true);

    ensureTreeWorker();
    // race a pre-warm compute (which forces h5wasm init in the worker)
    // against a timeout so we don't block file loading indefinitely.
    return Promise.race([
      computeIntersectedPathsViaWorker([]).then(() => true).catch((e) => {
        kvotTrace('[ensureTreeWorkerReady] pre-warm failed', e && e.message ? e.message : e);
        return false;
      }),
      new Promise(resolve => setTimeout(() => resolve(false), timeoutMs))
    ]);
  } catch (e) {
    kvotWarn('[ensureTreeWorkerReady] error', e && e.message ? e.message : e);
    return Promise.resolve(false);
  }
}

/**
 * Draws the tree again from the files that are ticked: a tree for each, or
 * one tree of what they share (intersect) or hold between them (union). The
 * ticker's Cancel stops it, and so does a newer refresh; either leaves the
 * tree saying so. Called through refreshTreeStructure.
 *
 * @param {Object} [options]
 * @param {boolean} [options.byFiles] - The files changed, and not the mode,
 *   so files with nothing in common are shown apart
 * @param {Object} [options.selectionBefore] - What was selected before they
 *   changed (selectionNow), which those apart may have where all together do not
 * @returns {Promise<void>}
 */
async function rebuildTreeStructure({ byFiles = false, selectionBefore } = {}) {
  const tree = document.getElementById('tree');
  const searchContainer = document.querySelector('.search-container');
  const enabledFiles = getEnabledFiles();

  // Busy, for assistive technology and for the tests that wait on it
  tree.setAttribute('aria-busy', 'true');
  // This refresh's token: Cancel clears it, and a newer refresh takes its place
  window._treeRefreshId = (window._treeRefreshId || 0) + 1;
  const _myTreeRefreshId = window._treeRefreshId;
  window._treeRefreshCancelled = false;
  const overtaken = () => window._treeRefreshCancelled || window._treeRefreshId !== _myTreeRefreshId;
  const cancelledNote = () => {
    const note = document.createElement('div');
    note.className = 'loading';
    note.textContent = '(cancelled)';
    return note;
  };
  // A refresh that stops before it is done: the ticker put away, the tree no
  // longer busy, and drawn whole the next time (a newer refresh sees to that itself)
  const stop = () => {
    if (window._treeRefreshId !== _myTreeRefreshId && window._treeRefreshId) return;
    hideFileLoadTicker();
    tree.removeAttribute('aria-busy');
    _treeOfFiles = null;
  };

  if (enabledFiles.length === 0) {
    showTreeStartNote();
    showNothingSelected();
    hideChart();
    tree.removeAttribute('aria-busy');
    // Nothing to do, so nothing to cancel
    window._treeRefreshId = 0;
    window._treeRefreshCancelled = false;
    return;
  }

  try {
    let treeMode = getTreeMode();
    let intersectedPaths = null;
    let unionResult = null;

    // Clear previous union ownership data
    window._unionPathOwnership = null;

    // The paths of a merged tree. Cancelled while they are worked out, the
    // tree says so.
    try {
      if (treeMode === 'intersect') intersectedPaths = await getIntersectedPathsAsync();
      else if (treeMode === 'union') unionResult = await getUnionPathsAsync();
    } catch (err) {
      if (!String(err && err.message).toLowerCase().includes('cancel')) throw err;
      tree.replaceChildren(cancelledNote());
      stop();
      return;
    }

    // Files that have come to share nothing (one opened that is of another
    // kind) would leave an empty tree: each is shown in its own instead.
    if (byFiles && treeMode === 'intersect' && intersectedPaths && intersectedPaths.size === 0 && !overtaken()) {
      showTreeModeAs('separated');
      treeMode = 'separated';
      intersectedPaths = null;
      settleSelection(selectionBefore);
      notifyUser('The files ticked now have no path in common, so each is shown in a tree of its own.');
    }

    if (treeMode === 'intersect') {
      window._currentIntersectedPaths = intersectedPaths;
      kvotTrace('[refreshTreeStructure] intersectedPaths size=', intersectedPaths ? intersectedPaths.size : 'null', 'enabledFiles=', enabledFiles);

      // If intersect produced an empty set unexpectedly, allow one short retry
      if (intersectedPaths && intersectedPaths.size === 0 && enabledFiles.length > 1) {
        try {
          kvotTrace('[refreshTreeStructure] intersectedPaths empty — retrying once after 150ms');
          await new Promise(r => setTimeout(r, 150));
          const retry = await getIntersectedPathsAsync();
          intersectedPaths = retry || intersectedPaths;
          window._currentIntersectedPaths = intersectedPaths;
          kvotTrace('[refreshTreeStructure] retry intersectedPaths size=', intersectedPaths ? intersectedPaths.size : 'null');
        } catch (e) {
          kvotTrace('[refreshTreeStructure] retry failed or cancelled', e && e.message);
        }
      }
    } else if (treeMode === 'union') {
      // The union path set as the current path filter (used by lazy loading
      // etc.); where none was worked out, none, and not the last tree's
      intersectedPaths = unionResult ? unionResult.paths : null;
      window._currentIntersectedPaths = intersectedPaths;
      window._unionPathOwnership = unionResult ? unionResult.ownership : null;
      if (unionResult) kvotTrace('[refreshTreeStructure] unionPaths size=', intersectedPaths.size);
    } else {
      // Separated mode
      window._currentIntersectedPaths = null;
    }

    // Cancelled, or overtaken by a newer refresh, while the paths were worked out
    if (overtaken()) {
      stop();
      return;
    }

    // A rough count of what is to come, for the ticker's bar: the files'
    // top-level keys, at no cost of walking them. A small count says too
    // little, and the ticker then only spins.
    let totalItems = 0;
    try {
      for (const fk of enabledFiles) {
        const f = loadedFiles[fk];
        if (!f || typeof f.keys !== 'function') continue;
        totalItems += Array.from(f.keys()).length || 0;
      }
      if (totalItems < 20) totalItems = 0;
    } catch (e) {
      totalItems = 0;
    }

    // use a single progress callback shared across builds (throttled)
    let progressSeen = 0;
    const progressCb = (() => {
      let lastPct = -1;
      let lastTs = 0;
      return (inc = 1, label = '') => {
        progressSeen += (typeof inc === 'number' ? inc : 1);
        const now = Date.now();
        if (totalItems > 0) {
          const pct = Math.floor((progressSeen / totalItems) * 100);
          if (pct !== lastPct) {
            lastPct = pct;
            updateFileLoadTicker(progressSeen, totalItems, label || 'Building the tree…');
          }
        } else {
          // indeterminate — update at most every 500ms or on coarse increments
          if (now - lastTs > 500 || progressSeen % 100 === 0) {
            lastTs = now;
            updateFileLoadTicker(progressSeen, 0, label || 'Building the tree…');
          }
        }
      };
    })();

    // The reader's place in it (rb-place.js): what was open is opened in the
    // new tree before it is shown, and the rows in view stay in view.
    if (intersectedPaths) {
      // With a count the ticker shows how far; without one, its spinner alone
      showFileLoadTicker(0, totalItems, 'Building the tree…');
      const paths = groupsOpenForMerged(enabledFiles);
      const fromApart = !_mergedTree;
      // Intersect or Union mode: single tree from first file, filtered/expanded
      const fileFrag = await buildTree(loadedFiles[enabledFiles[0]], {
        fileName: TREE_MODE_LABELS[treeMode],
        intersectedPaths,
        progressCb,
        lazyLoad: true,
        pathOwnership: window._unionPathOwnership || null
      });
      const drawn = drawnTree(fileFrag);
      await reopenGroups(drawn, paths, overtaken);
      if (overtaken()) {
        if (window._treeRefreshCancelled) tree.replaceChildren(fileFrag, cancelledNote());
        stop();
        return;
      }
      tree.replaceChildren(fileFrag.childNodes.length > 0 ? fileFrag : treeNote('No items found'));
      _mergedTree = drawn;
      markTreeSelection();
      showTreeView(_treeViewBefore);
      if (fromApart) await revealSelection(overtaken);
      _treeViewBefore = null;
    } else {
      const fromMerged = _mergedTree;
      const places = layFileTrees(enabledFiles);
      const toDraw = places.filter(place => !place.current);
      if (toDraw.length) showFileLoadTicker(0, totalItems, 'Building the tree…');
      let opened = null;
      // Each file's tree is put in its place as it is drawn
      for (const { fileKey, nodes, before } of toDraw) {
        const file = loadedFiles[fileKey];
        const fileFrag = await buildTree(file, { fileName: fileKey, fileKey, progressCb, lazyLoad: true });
        const drawn = drawnTree(fileFrag, file);
        // As it was open before; a file just opened, open at its root
        const paths = openGroupPaths(before);
        const isNew = !before || !before.rows;
        if (isNew && !paths.length && drawn && opensAtRoot(drawn, enabledFiles)) paths.push('/');
        await reopenGroups(drawn, paths, overtaken);
        // Stop early if the user cancelled the refresh
        if (overtaken()) {
          if (window._treeRefreshCancelled) {
            tree.querySelectorAll('.tree-busy').forEach(line => line.remove());
            tree.appendChild(cancelledNote());
          }
          stop();
          return;
        }
        const content = drawn ? [drawn.root, drawn.rows] : [treeNote('(empty)', 'inset')];
        keepingTreeView(() => {
          nodes[0].before(...content);
          for (const el of nodes) el.remove();
        });
        if (drawn) _fileTrees.set(fileKey, drawn);
        if (isNew && !opened) opened = drawn;
        // yield to allow the browser to paint between files
        await pause(0);
        if (overtaken()) {
          stop();
          return;
        }
      }
      markTreeSelection();
      if (fromMerged) {
        // What was open in the merged tree is opened in the tree of the file
        // that the selection is now in, or in the first
        const fileKey = (selectionNow().items[0] || {}).fileKey || enabledFiles[0];
        await reopenGroups(_fileTrees.get(fileKey), openGroupPaths(fromMerged), overtaken);
        showTreeView(_treeViewBefore);
        await revealSelection(overtaken);
        _mergedTree = null;
        _treeViewBefore = null;
      } else if (opened && enabledFiles.length > 1) {
        showFileTree(opened);
      }
      if (overtaken()) {
        stop();
        return;
      }
    }

    // finalize progress and UI
    if (totalItems > 0) updateFileLoadTicker(totalItems, totalItems, 'Done');
    hideFileLoadTicker();
    tree.classList.remove('loading');
    searchContainer.classList.add('visible');
    tree.removeAttribute('aria-busy');
    restoreTreeCursor();
  } catch (err) {
    tree.innerHTML = `<div class="error">Error loading tree: ${escapeHtml(err.message)}</div>`;
    console.error(err);
    searchContainer.classList.remove('visible');
    tree.removeAttribute('aria-busy');
    _treeOfFiles = null;
  } finally {
    /*
      Clear the token only when this invocation is still the current refresh.
      Clearing unconditionally let a finishing refresh zero the token of a newer
      one, which then saw `_treeRefreshId !== _myTreeRefreshId` and aborted
      itself — losing the newest tree.
    */
    if (window._treeRefreshId === _myTreeRefreshId) {
      window._treeRefreshId = 0;
      window._treeRefreshCancelled = false;
    }
  }
}

/**
 * Refreshes the tree after the files, their order or the tree's mode have
 * changed, and what goes with a new tree however the refresh ended: the hint
 * on selecting several, and the search in the box, applied to the new rows.
 *
 * @param {Object} [options] - See rebuildTreeStructure
 * @returns {Promise<void>}
 */
async function refreshTreeStructure(options) {
  await rebuildTreeStructure(options);
  updateMultiSelectHint();
  updateHintToggleButton();
  const searchTerm = document.getElementById('treeSearch').value;
  // (a new tree has none of the groups the last search loaded: the files
  // are asked again, where the term was taken as one already looked for and
  // a search showed nothing of what the closed groups hold)
  if (window._searchExpansionState) window._searchExpansionState.lastTerm = null;
  if (searchTerm) setTimeout(() => filterTree(searchTerm), 50);
}

/*
  Intersect and union modes previously scanned the whole intersected-path set
  once per group — twice, in fact: once to collect the allowed child names and
  once to decide whether the group was expandable, the latter also allocating a
  full array copy of the set. That is O(paths x groups); at 20 000 paths and
  2 000 groups it measured about 143 ms for one of the two scans alone, on the
  main thread. Indexing the set by parent path once makes both a single Map hit.
*/
const _pathChildIndexCache = new WeakMap();

/**
 * Build (or reuse) a parent -> child-names index for a set of full HDF5 paths.
 * The root's parent key is '' so it matches buildTree's empty top-level prefix.
 *
 * @param {Set<string>} paths
 * @returns {Map<string, Set<string>>|null}
 */
function getPathChildIndex(paths) {
  if (!paths || typeof paths[Symbol.iterator] !== 'function') return null;
  const cached = _pathChildIndexCache.get(paths);
  if (cached) return cached;

  const index = new Map();
  for (const full of paths) {
    if (typeof full !== 'string' || full.charCodeAt(0) !== 47 /* '/' */) continue;
    let start = 1;
    let parent = '';
    for (;;) {
      const slash = full.indexOf('/', start);
      const name = slash === -1 ? full.slice(start) : full.slice(start, slash);
      if (!name) break;
      let bucket = index.get(parent);
      if (!bucket) { bucket = new Set(); index.set(parent, bucket); }
      bucket.add(name);
      if (slash === -1) break;
      parent = full.slice(0, slash);
      start = slash + 1;
    }
  }
  _pathChildIndexCache.set(paths, index);
  return index;
}

/**
 * A bare .tree-item div with the given extra classes.
 *
 * Was a closure inside buildTree; it captures nothing, so nesting it only kept
 * it out of reach of the branch builder split out of the same function.
 *
 * @param {string} [classes] - extra class names
 * @returns {HTMLDivElement}
 */
function makeTreeItem(classes = '') {
  const el = document.createElement('div');
  el.className = `tree-item ${classes}`.trim();
  return el;
}

/** The tree with no file to show: a line of why, where files are open but none is ticked, and the search box put away. */
function showTreeStartNote() {
  const tree = document.getElementById('tree');
  tree.replaceChildren(...(fileOrder.length ? [treeNote('No file is ticked in the bar above.')] : []));
  document.querySelector('.search-container').classList.remove('visible');
}

/** The tree's rows without the marks of a selection. */
function unmarkTreeSelection() {
  document.querySelectorAll('.tree-item.selected, .tree-item.group.expanded').forEach((el) => {
    el.classList.remove('selected', 'expanded');
    el.setAttribute('aria-selected', 'false');
  });
}

/**
 * A line in the tree in place of rows: nothing found, an empty file or group,
 * a group that cannot be read. Styled by .tree-note in rb.css.
 *
 * @param {string} text
 * @param {string} [kind] - 'inset' under a group's row; 'failed' for an error
 * @returns {HTMLDivElement}
 */
function treeNote(text, kind = '') {
  const note = document.createElement('div');
  note.className = `tree-note ${kind}`.trim();
  note.textContent = text;
  return note;
}

/** The note under a group with no rows: that it is empty, or that what it holds cannot be listed. */
function emptyNote(group) {
  return group.unlisted ? treeNote(`What it holds cannot be listed: ${whyUnread(group.unlisted)}.`, 'inset failed') : treeNote('(empty)', 'inset');
}

/**
 * A row's name, with its badges after it.
 *
 * @param {string} text
 * @param {...(Element|null)} badges - The link and availability badges, where there are any
 * @returns {HTMLDivElement}
 */
function treeLabel(text, ...badges) {
  const label = document.createElement('div');
  label.className = 'tree-label';
  label.appendChild(document.createTextNode(text));
  for (const badge of badges) {
    if (badge) label.appendChild(badge);
  }
  return label;
}

/**
 * What is at a path in the first of some files that has it whole: for a
 * merged tree, where the file that it is drawn from does not have it, or has
 * it damaged. One that is damaged in each of them is given as it is.
 *
 * @param {string} path
 * @param {Iterable<string>} fileKeys
 * @returns {Promise<{node: Object, file: Object}|null>} Null where none of them has it
 */
async function soundOne(path, fileKeys) {
  let damaged = null;
  for (const fk of fileKeys) {
    const file = loadedFiles[fk];
    if (!file) continue;
    try {
      const lazy = lazyStateOf(file);
      if (lazy) await lazy.ensureGroup(rbLazyDirname(path));
      const node = FileService.get(file, path);
      if (node && node.type !== 'Damaged') return { node, file };
      if (node && !damaged) damaged = { node, file };
    } catch (e) { ignoreFailure('soundOne', e); }
  }
  return damaged;
}

/**
 * A note for each file whose own part of a group is not whole in a merged
 * tree: that has the group damaged, or can list only some of what it holds.
 *
 * @param {string} path
 * @returns {Promise<HTMLDivElement[]>}
 */
async function cutNotes(path) {
  const notes = [];
  for (const fk of getEnabledFiles()) {
    const file = loadedFiles[fk];
    if (!file) continue;
    try {
      const lazy = lazyStateOf(file);
      // (one that cannot be fetched says why itself)
      if (lazy) await lazy.ensureGroup(path).catch(() => {});
      const node = path === '/' ? file : FileService.get(file, path);
      const why = !node ? '' : node.type === 'Damaged' ? node : node.type === 'Group' && node.keys() && node.unlisted;
      if (why) notes.push(treeNote(`Not all that it holds in ${fk} can be listed: ${whyUnread(why)}.`, 'inset failed'));
    } catch (e) { ignoreFailure('cutNotes', e); }
  }
  return notes;
}

/**
 * Whether a group's row has anything to open: always in a file's own tree;
 * in a merged tree, where the paths drawn hold something under it.
 *
 * @param {Set<string>|null} intersectedPaths - The merged tree's paths
 * @param {string} path - The group's path; '' for the root
 * @returns {boolean}
 */
function groupIsExpandable(intersectedPaths, path) {
  if (!intersectedPaths) return true;
  const childIndex = getPathChildIndex(intersectedPaths);
  return !!(childIndex && childIndex.has(path));
}

/**
 * What a row is for assistive technology: an item of the tree, how deep it
 * is (a file's root is level 1), and whether it is selected.
 *
 * @param {HTMLElement} row
 * @param {string} path
 * @param {boolean} isSelected
 */
function treeRowRole(row, path, isSelected) {
  row.setAttribute('role', 'treeitem');
  row.setAttribute('aria-level', String(path === '/' ? 1 : String(path).split('/').length));
  row.setAttribute('aria-selected', isSelected ? 'true' : 'false');
}

/**
 * A group's row: the arrow that opens it, where it has anything to open, a
 * folder and its name. The row is drawn closed, and marked `expanded` where
 * the group is selected.
 *
 * @param {Object} o
 * @param {string} o.path
 * @param {string|null} o.fileKey
 * @param {string} o.labelText
 * @param {boolean} o.expandable
 * @param {boolean} o.isSelected
 * @param {string} [o.extraClass] - 'root-node' for a file's root
 * @param {Array<Element|null>} [o.badges]
 * @returns {HTMLDivElement}
 */
function groupTreeRow({ path, fileKey, labelText, expandable, isSelected, extraClass = '', badges = [] }) {
  const row = makeTreeItem(['group', extraClass, isSelected ? 'expanded' : ''].filter(Boolean).join(' '));
  row.setAttribute('data-path', path);
  if (fileKey) row.setAttribute('data-file', fileKey);
  treeRowRole(row, path, isSelected);
  if (expandable) row.setAttribute('aria-expanded', 'false');

  const toggle = document.createElement('div');
  if (expandable) {
    toggle.className = 'tree-toggle collapsed';
    toggle.textContent = '▶';
  } else {
    toggle.className = 'tree-toggle no-toggle';
  }
  const icon = document.createElement('div');
  icon.className = 'tree-icon folder';
  row.append(toggle, icon, treeLabel(labelText, ...badges));
  return row;
}

/**
 * A row for what is not a group -- a dataset, a named datatype, a link that
 * leads nowhere or out of the file, or what HDF5 cannot open: its icon, its
 * name with its badges, and a note at the right. Marked `selected` when it is
 * selected.
 *
 * @param {string} kind - 'dataset', 'datatype', 'broken-link', 'external-link'
 *   or 'damaged': the row's class and its icon's
 * @param {Object} o
 * @param {string} o.key - Its name
 * @param {string} o.path
 * @param {string|null} o.fileKey
 * @param {string} o.metaText - The note at the right
 * @param {Element|null} [o.linkBadgeEl]
 * @param {Element|null} [o.availBadgeEl]
 * @returns {HTMLDivElement}
 */
function leafTreeRow(kind, { key, path, fileKey, metaText, linkBadgeEl = null, availBadgeEl = null }) {
  const isSelected = selectionHasRow(path, fileKey, false);
  const row = makeTreeItem(kind + (isSelected ? ' selected' : ''));
  row.setAttribute('data-path', path);
  if (fileKey) row.setAttribute('data-file', fileKey);
  treeRowRole(row, path, isSelected);

  const icon = document.createElement('div');
  icon.className = `tree-icon ${kind}`;
  const meta = document.createElement('div');
  meta.className = 'tree-meta';
  meta.textContent = metaText;
  row.append(icon, treeLabel(key, linkBadgeEl, availBadgeEl), meta);
  return row;
}

/**
 * Append one group row to the tree, with its children beneath it.
 *
 * The children come from recursing into buildTree, except at the top level
 * under lazy loading, where an empty placeholder is appended instead and
 * filled when the group is first expanded.
 *
 * A group whose recursion returns nothing is not necessarily empty - it may
 * have been depth-limited - so the wrapper is marked lazy when the group does
 * have keys, or in a merged tree has them in another of the files, and
 * labelled "(empty)" only when it genuinely has none.
 *
 * @param {Object} ctx - see the destructuring below
 * @returns {Promise<void>}
 */
async function appendGroupTreeRow(ctx) {
  const {
    obj, key, path, container, fileKey, intersectedPaths, pathOwnership,
    progressCb, topLevelLazy, prefix, maxDepth, linkBadgeEl, availBadgeEl
  } = ctx;
  const isSelected = selectionHasRow(path, fileKey, true);

  const groupItem = groupTreeRow({
    path, fileKey, labelText: key, isSelected,
    expandable: groupIsExpandable(intersectedPaths, path),
    badges: [linkBadgeEl, availBadgeEl]
  });
  const groupInfoHtml = getNodeInformationHtml(obj);
  if (groupInfoHtml) attachTreeInfoHover(groupItem, groupInfoHtml);
  container.appendChild(groupItem);
  if (typeof progressCb === 'function') progressCb(1, path);

  const childrenWrapper = document.createElement('div');
  childrenWrapper.setAttribute('role', 'group');
  try {
    childrenWrapper.className = 'tree-group-children';
    const markLazy = () => {
      childrenWrapper.setAttribute('data-lazy', 'true');
      childrenWrapper.setAttribute('data-loaded', 'false');
    };
    if (topLevelLazy && prefix === '') {
      markLazy();
    } else {
      const subFrag = await buildTree(obj, {
        prefix: path, intersectedPaths, fileKey, progressCb, pathOwnership,
        maxDepth: typeof maxDepth === 'number' ? maxDepth - 1 : Infinity
      });
      // (what a lazy file's group holds is not known before it has been fetched)
      const lazy = lazyStateOf(obj);
      const holds = (FileService.keys(obj) || []).length > 0 || (lazy && !lazy.groups.has(path))
        || (intersectedPaths && groupIsExpandable(intersectedPaths, path));
      if (subFrag && subFrag.childNodes.length > 0) childrenWrapper.appendChild(subFrag);
      else if (holds) markLazy();
      else childrenWrapper.appendChild(emptyNote(obj));
    }
    container.appendChild(childrenWrapper);
  } catch (subErr) {
    console.error('Error getting sub-items for', key, subErr);
    const errorWrapper = document.createElement('div');
    errorWrapper.className = 'tree-group-children';
    errorWrapper.appendChild(treeNote(`(error: ${subErr?.message || subErr})`, 'inset failed'));
    container.appendChild(errorWrapper);
    if (typeof progressCb === 'function') progressCb(1, path);
  }
}

/**
 * The rows of a group as a DocumentFragment: a row for each group, dataset
 * and link in it, with the rows of the groups under them as far down as
 * `maxDepth` allows. At the top of a file (no prefix) the fragment starts
 * with the file's root row. Rows that were selected are marked selected.
 *
 * @param {Object} group - h5wasm Group or File (or a lazy file's stand-in)
 * @param {Object} [options]
 * @param {string} [options.prefix] - The group's path; '' for a file's root
 * @param {string} [options.fileName] - What the root row says the tree is of
 * @param {Set<string>|null} [options.intersectedPaths] - A merged tree's paths: only these are drawn
 * @param {string|null} [options.fileKey] - The file the rows belong to; null in a merged tree
 * @param {Function|null} [options.progressCb] - Called (1, path) for each row made
 * @param {boolean} [options.lazyLoad] - Leave the top-level groups to be filled when first opened
 * @param {number} [options.maxDepth] - How many levels to draw
 * @param {Map<string, Set<string>>|null} [options.pathOwnership] - Union mode: the files that hold each path
 * @returns {Promise<DocumentFragment>}
 */
async function buildTree(group, options = {}) {
  const {
    prefix = '', fileName = '', intersectedPaths = null, fileKey = null,
    progressCb = null, lazyLoad = false, maxDepth = Infinity, pathOwnership = null
  } = options;
  const frag = document.createDocumentFragment();
  // depth guard for incremental rendering (maxDepth=0 => render nothing)
  if (typeof maxDepth === 'number' && maxDepth <= 0) return frag;

  // A lazy file's group is fetched before it is listed -- in union mode in
  // every file that can supply a child of it (see rb-lazy.js).
  try {
    const here = prefix || '/';
    const lazy = lazyStateOf(group);
    if (lazy) await lazy.ensureGroup(here);
    if (pathOwnership) {
      for (const fk of getEnabledFiles()) {
        const other = lazyStateOf(loadedFiles[fk]);
        if (other && other !== lazy && (here === '/' || other.pathSet.has(here))) await other.ensureGroup(here);
      }
    }
  } catch (e) { ignoreFailure('buildTree:lazy', e); }

  // Add root group item only at top level
  let rootChildren = null;
  if (prefix === '') {
    const isRootSelected = selectionHasRow('/', fileKey, true);
    const rootLabel = fileName ? fileName : 'root';
    const rootItem = groupTreeRow({
      path: '/', fileKey, labelText: `/ (${rootLabel})`, isSelected: isRootSelected,
      expandable: groupIsExpandable(intersectedPaths, ''), extraClass: 'root-node'
    });

    let rootInfoHtml = getNodeInformationHtml(group);
    if (!rootInfoHtml) {
      try {
        const rootNode = FileService.get(group, '/');
        rootInfoHtml = getNodeInformationHtml(rootNode);
      } catch (_) {
        rootInfoHtml = '';
      }
    }
    if (rootInfoHtml) {
      const rootTooltipHtml = `<div class="file-tab-tooltip-title">${escapeHtml(rootLabel)}</div><div class="file-tab-tooltip-info">${rootInfoHtml}</div>`;
      attachTreeInfoHover(rootItem, rootTooltipHtml);
    }
    frag.appendChild(rootItem);

    rootChildren = document.createElement('div');
    rootChildren.setAttribute('role', 'group');
    rootChildren.className = 'tree-group-children';
    frag.appendChild(rootChildren);
  }

  // container for child nodes: rootChildren when at top level, otherwise the fragment
  const container = rootChildren || frag;

  try {
    let keys = [];
    try {
      if (typeof group.keys === 'function') keys = Array.from(group.keys());
      keys.sort();

      if (intersectedPaths && intersectedPaths.size > 0) {
        const childIndex = getPathChildIndex(intersectedPaths);
        const allowed = (childIndex && childIndex.get(prefix)) || new Set();
        if (pathOwnership) {
          // Union mode: add keys from other files that this file doesn't have
          const keySet = new Set(keys);
          for (const k of allowed) {
            if (!keySet.has(k)) keys.push(k);
          }
          keys.sort();
        } else if (allowed.size > 0 && keys.length > 0) {
          // Intersect mode: filter to common keys
          keys = keys.filter(k => allowed.has(k));
        }
      }
    } catch (e) {
      console.error('Error getting keys:', e.message);
      return frag;
    }

    const topLevelLazy = !!lazyLoad && prefix === '';
    if (keys.length === 0) return frag;

    let _yieldCounter = 0;
    for (const key of keys) {
      if (window._treeRefreshCancelled) {
        kvotTrace('buildTree: aborting early due to cancellation');
        break;
      }

      try {
        let obj = null;
        let holder = group;   // whose it is
        try { obj = group.get(key); } catch (e) { ignoreFailure('buildTree', e); }
        const path = prefix ? `${prefix}/${key}` : `/${key}`;

        // A merged tree: another file's, where this one does not have it or has it damaged
        if ((!obj || obj.type === 'Damaged') && intersectedPaths) {
          const other = await soundOne(path, pathOwnership ? pathOwnership.get(path) || [] : getEnabledFiles());
          if (other) ({ node: obj, file: holder } = other);
        }
        if (!obj) continue;

        if (intersectedPaths && !pathOwnership && !intersectedPaths.has(path)) continue;

        const linkInfo = getLinkInfo(holder, path, obj);
        const objType = linkInfo && linkInfo.type === 'broken' ? 'brokensoftlink' : String(obj.type).toLowerCase();
        const linkBadgeEl = buildLinkBadge(linkInfo);

        // Union mode: build availability badge when not all files have this path
        let availBadgeEl = null;
        if (pathOwnership) {
          const owners = pathOwnership.get(path);
          const totalFiles = getEnabledFiles().length;
          if (owners && owners.size < totalFiles) {
            availBadgeEl = document.createElement('span');
            availBadgeEl.className = 'tree-availability';
            availBadgeEl.textContent = `${owners.size}/${totalFiles}`;
            const ownerNames = Array.from(owners).map(f => {
              const parts = f.split('/');
              return parts[parts.length - 1];
            });
            availBadgeEl.title = `Present in ${owners.size} of ${totalFiles} files: ${ownerNames.join(', ')}`;
          }
        }

        if (objType === 'group') {
          await appendGroupTreeRow({
            obj, key, path, container, fileKey, intersectedPaths, pathOwnership,
            progressCb, topLevelLazy, prefix, maxDepth, linkBadgeEl, availBadgeEl
          });
        } else {
          const row = { key, path, fileKey, linkBadgeEl, availBadgeEl };
          let leaf = null;
          if (objType === 'brokensoftlink') {
            leaf = leafTreeRow('broken-link', { ...row, metaText: 'broken link' });
          } else if (objType === 'externallink') {
            leaf = leafTreeRow('external-link', { ...row, metaText: `→ ${linkInfo ? linkInfo.filename : '?'}` });
          } else if (objType === 'damaged') {
            leaf = leafTreeRow('damaged', { ...row, metaText: 'cannot be read' });
          } else if (objType === 'datatype') {
            leaf = leafTreeRow('datatype', { ...row, metaText: `${formatDataType(obj.dtype, obj.metadata)} type` });
          } else if (objType === 'dataset') {
            leaf = leafTreeRow('dataset', { ...row, metaText: `${formatDataType(obj.dtype, obj.metadata)} [${shapeText(obj.shape)}]` });
            const datasetInfoHtml = getNodeInformationHtml(obj);
            if (datasetInfoHtml) attachTreeInfoHover(leaf, datasetInfoHtml);
          }
          if (leaf) {
            container.appendChild(leaf);
            if (typeof progressCb === 'function') progressCb(1, path);
          }
        }
      } catch (e) {
        console.error('Error with key', key, ':', e.message || e);
        const errEl = document.createElement('div');
        errEl.className = 'tree-item';
        errEl.style.color = 'red'; errEl.style.fontSize = '12px';
        errEl.textContent = `⚠️ ${key}`;
        container.appendChild(errEl);
      }

      if (++_yieldCounter % 50 === 0) await pause(0);
    }
    if (intersectedPaths) {
      container.append(...await cutNotes(prefix || '/'));
    } else if (group.unlisted) {
      container.appendChild(treeNote(`The rest cannot be listed: ${whyUnread(group.unlisted)}.`, 'inset failed'));
    }
  } catch (e) {
    console.error('buildTree error:', e);
  }

  return frag;
}

/**
 * Hide or show the multi-select hint element depending on state.
 */
function updateMultiSelectHint() {
  const hint = document.getElementById('multiSelectHint');
  if (!hint) return;
  let hasData = false;
  const tree = document.getElementById('tree');
  if (tree) {
    // treat any tree-item as evidence of data; loading state will clear hint
    if (tree.querySelector('.tree-item')) hasData = true;
  }
  hint.style.display = (_showMultiSelectHint && hasData) ? '' : 'none';
}

/**
 * Permanently dismiss the multi-select hint (stored in localStorage).
 */
function dismissMultiSelectHint() {
  _showMultiSelectHint = false;
  try { localStorage.setItem('rb_showMultiSelectHint','0'); } catch (_) { ignoreFailure('dismissMultiSelectHint', _); }
  updateMultiSelectHint();
  updateHintToggleButton();
}

/**
 * Update visibility of the lamp button that can restore the tip.
 */
function updateHintToggleButton() {
  const btn = document.getElementById('showHintButton');
  if (!btn) return;
  // show when hint is dismissed but tree has data
  const tree = document.getElementById('tree');
  const hasData = tree && tree.querySelector('.tree-item');
  btn.style.display = (!_showMultiSelectHint && hasData) ? '' : 'none';
}

/**
 * Restore the multi-select hint and hide the lamp.
 */
function showMultiSelectHint() {
  _showMultiSelectHint = true;
  try { localStorage.removeItem('rb_showMultiSelectHint'); } catch (_) { ignoreFailure('showMultiSelectHint', _); }
  updateMultiSelectHint();
  updateHintToggleButton();
}
