/* ==========================================================================
   THE TREE BY KEYBOARD

   The tree takes the keyboard as one stop of the Tab key, and inside it a
   cursor goes from row to row: Up and Down, Right into a group and Left out
   of it, Home and End, Page Up and Page Down, and a name's first letters.
   Enter or Space selects the row the cursor is on, as a click does (with
   Ctrl or Cmd it is added to the selection, as a Ctrl/Cmd+click adds it, and
   with Shift the rows from the one chosen last to it are selected); the menu
   key, or Shift+F10, opens the row's menu. Moving the cursor selects
   nothing: a selection reads data and draws a chart, and a file's tree is
   walked through faster than that. With Shift held it does: the rows it
   goes over are a range (rangeByKeys, rb-selection.js).

   The cursor is a class on a row, and for assistive technology the tree's
   aria-activedescendant; the keyboard's focus stays on the tree, so that a
   tree drawn again (a search, a file added) does not lose it.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** The id the cursor's row has while it is the cursor's (aria-activedescendant names it). */
const TREE_CURSOR_ID = 'rbTreeCursor';
/** How long the letters typed stay one word to look for, in ms. */
const TREE_TYPE_AHEAD_MS = 700;

/** The row the cursor was last put on, to find it again in a tree drawn anew. */
let _treeCursorAt = null;

/**
 * The rows of the tree that are in view, in order, as a walker to step
 * through: a group's rows where it is open (or opened by a search), and
 * nothing that a search hides.
 *
 * @param {HTMLElement} tree
 * @returns {TreeWalker}
 */
function treeRowWalker(tree) {
  return document.createTreeWalker(tree, NodeFilter.SHOW_ELEMENT, {
    acceptNode(el) {
      const cls = el.classList;
      if (cls.contains('tree-item')) return cls.contains('search-hidden') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      if (cls.contains('tree-group-children')) {
        return (cls.contains('expanded') || cls.contains('search-expanded')) ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_REJECT;
      }
      // What a row is made of holds no rows; anything else may
      return el.parentElement && el.parentElement.classList.contains('tree-item') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
    }
  });
}

/**
 * The row a number of steps from a row, among those in view; the last one
 * that way where there are fewer.
 *
 * @param {HTMLElement} tree
 * @param {HTMLElement} row
 * @param {number} steps - Down the tree when positive, up when negative
 * @returns {HTMLElement}
 */
function treeRowFrom(tree, row, steps) {
  const walker = treeRowWalker(tree);
  walker.currentNode = row;
  let at = row;
  for (let i = Math.abs(steps); i > 0; i--) {
    const next = steps > 0 ? walker.nextNode() : walker.previousNode();
    if (!next) break;
    at = next;
  }
  return at;
}

/** The rows in view from one to another, both with them, in the tree's order. */
function treeRowsBetween(tree, a, b) {
  const [first, last] = a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? [b, a] : [a, b];
  const walker = treeRowWalker(tree);
  walker.currentNode = first;
  const rows = [first];
  while (rows[rows.length - 1] !== last) {
    const next = walker.nextNode();
    if (!next) break;
    rows.push(next);
  }
  return rows;
}

/** The first row in view, or null in a tree with none. */
function treeFirstRow(tree) {
  return treeRowWalker(tree).nextNode();
}

/** The last row in view, or null in a tree with none. */
function treeLastRow(tree) {
  // (a group's rows are beside its row, not in it: the walker's last child
  // of the tree is the last row of all)
  return treeRowWalker(tree).lastChild();
}

/** The row of the group a row is in, or null for a row at the top. */
function treeParentRow(row) {
  const box = row.parentElement;
  if (!box || !box.classList.contains('tree-group-children')) return null;
  const parent = box.previousElementSibling;
  return parent && parent.classList.contains('tree-item') ? parent : null;
}

/** Whether a row is in view: not hidden by a search, and in no closed group. */
function treeRowInView(row) {
  if (!row || !row.isConnected || row.classList.contains('search-hidden')) return false;
  for (let box = row.parentElement; box && box.id !== 'tree'; box = box.parentElement) {
    if (box.classList.contains('tree-group-children')
      && !box.classList.contains('expanded') && !box.classList.contains('search-expanded')) return false;
  }
  return true;
}

/**
 * The row the cursor is on: the one marked, else the one it was last put on
 * where the tree has been drawn again, else the selection's row, else the
 * first. Null in a tree with no rows.
 *
 * @param {HTMLElement} tree
 * @returns {HTMLElement|null}
 */
function treeCursorRow(tree) {
  const marked = tree.querySelector('.tree-item.tree-cursor');
  if (treeRowInView(marked)) return marked;
  if (_treeCursorAt) {
    const again = findTreeItem(_treeCursorAt.path, { fileKey: _treeCursorAt.fileKey, allowMissingFile: true, root: tree });
    if (treeRowInView(again)) return again;
  }
  const selected = tree.querySelector('.tree-item.selected, .tree-item.group.expanded');
  if (treeRowInView(selected)) return selected;
  return treeFirstRow(tree);
}

/**
 * Put the cursor on a row, and bring the row into view.
 *
 * @param {HTMLElement|null} row
 * @param {boolean} [scroll=true]
 */
function setTreeCursor(row, scroll = true) {
  const tree = document.getElementById('tree');
  if (!tree) return;
  tree.querySelectorAll('.tree-item.tree-cursor').forEach((el) => {
    el.classList.remove('tree-cursor');
    if (el.id === TREE_CURSOR_ID) el.removeAttribute('id');
  });
  if (!row || !tree.contains(row)) {
    tree.removeAttribute('aria-activedescendant');
    _treeCursorAt = null;
    return;
  }
  row.classList.add('tree-cursor');
  row.id = TREE_CURSOR_ID;
  tree.setAttribute('aria-activedescendant', TREE_CURSOR_ID);
  _treeCursorAt = { path: row.getAttribute('data-path'), fileKey: row.getAttribute('data-file') || null };
  if (scroll) row.scrollIntoView({ block: 'nearest' });
}

/**
 * The cursor's mark, in a tree that has been drawn again: on the row the
 * cursor was on, while the keyboard is in the tree, and on no other. (A
 * file's tree that was put away and is back may have an old one.)
 */
function restoreTreeCursor() {
  const tree = document.getElementById('tree');
  if (!tree) return;
  const at = _treeCursorAt;
  const marked = [...tree.querySelectorAll('.tree-item.tree-cursor')];
  const right = marked.find(row => at && row.getAttribute('data-path') === at.path
    && (row.getAttribute('data-file') || null) === at.fileKey);
  for (const row of marked) {
    if (row === right) continue;
    row.classList.remove('tree-cursor');
    if (row.id === TREE_CURSOR_ID) row.removeAttribute('id');
  }
  if (right || document.activeElement !== tree) return;
  const row = treeCursorRow(tree);
  if (row) setTreeCursor(row, false);
}

/**
 * Select a row as a click selects it; `add` as a Ctrl/Cmd+click does, which
 * adds it to the selection or takes it out.
 *
 * @param {HTMLElement} row
 * @param {boolean} [add=false]
 */
function selectTreeRow(row, add = false) {
  const click = { target: row, currentTarget: row, ctrlKey: add, metaKey: false, stopPropagation() {} };
  if (row.classList.contains('group')) toggleGroup(click, row);
  else selectDataset(row.getAttribute('data-path'), click);
}

/** A row's name as the tree shows it, without the marks after it. */
function treeRowName(row) {
  const label = row.querySelector('.tree-label');
  return label ? getLabelText(label).trim() : '';
}

/** Whether one of the page's dialogs is open over it. */
function rbDialogOpen() {
  for (const overlay of document.querySelectorAll('.url-dialog-overlay')) {
    if (getComputedStyle(overlay).display !== 'none') return true;
  }
  return false;
}

(function installTreeKeys() {
  const tree = document.getElementById('tree');
  const search = document.getElementById('treeSearch');
  if (!tree) return;

  tree.tabIndex = 0;
  tree.setAttribute('role', 'tree');
  tree.setAttribute('aria-label', 'What the files hold');
  tree.setAttribute('aria-multiselectable', 'true');

  // The cursor's ring is for the keyboard: a press of the mouse puts the
  // cursor on the row with no ring, and the next key shows it.
  let pressed = false;
  tree.addEventListener('pointerdown', (event) => {
    pressed = true;
    setTimeout(() => { pressed = false; }, 0);
    tree.classList.remove('keys');
    const row = event.target.closest ? event.target.closest('.tree-item') : null;
    if (row && tree.contains(row)) setTreeCursor(row, false);
  });
  tree.addEventListener('focus', () => {
    if (pressed) return;
    tree.classList.add('keys');
    setTreeCursor(treeCursorRow(tree));
  });
  tree.addEventListener('blur', () => tree.classList.remove('keys'));

  let typed = '';
  let typedAt = 0;

  tree.addEventListener('keydown', (event) => {
    if (event.target !== tree || event.altKey) return;
    const key = event.key;
    if (key === '/') return;          // the search's key (below)
    const add = event.ctrlKey || event.metaKey;
    if (add && key !== 'Enter' && key !== ' ') return;
    const row = treeCursorRow(tree);
    if (!row) return;
    const isGroup = row.classList.contains('group');
    const canOpen = isGroup && !!row.querySelector('.tree-toggle:not(.no-toggle)');
    const move = (to) => { if (to) setTreeCursor(to); };
    const moveOver = (to) => {
      if (!to) return;
      setTreeCursor(to);
      if (event.shiftKey) rangeByKeys(row, to);
    };
    const page = () => Math.max(1, Math.floor(tree.clientHeight / Math.max(1, row.getBoundingClientRect().height + 4)) - 1);
    const now = Date.now();
    const growing = !!typed && now - typedAt < TREE_TYPE_AHEAD_MS;
    let taken = true;

    if (key === 'ArrowDown') moveOver(treeRowFrom(tree, row, 1));
    else if (key === 'ArrowUp') moveOver(treeRowFrom(tree, row, -1));
    else if (key === 'PageDown') moveOver(treeRowFrom(tree, row, page()));
    else if (key === 'PageUp') moveOver(treeRowFrom(tree, row, -page()));
    else if (key === 'Home') moveOver(treeFirstRow(tree));
    else if (key === 'End') moveOver(treeLastRow(tree));
    else if (key === 'ArrowRight') {
      if (canOpen && !groupRowsShown(row)) {
        // The cursor stays on the group; its rows are a Down away once here
        setGroupOpen(row, true);
      } else if (canOpen) {
        const first = treeRowFrom(tree, row, 1);
        if (first !== row && treeParentRow(first) === row) move(first);
      }
    } else if (key === 'ArrowLeft') {
      // (a group a search holds open stays open: Left goes up from it)
      const box = row.nextElementSibling;
      const bySearch = !!(box && box.classList.contains('search-expanded'));
      if (canOpen && groupRowsShown(row) && !bySearch) setGroupOpen(row, false);
      else move(treeParentRow(row));
    } else if (key === 'Enter' || (key === ' ' && !growing)) {
      setTreeCursor(row);
      if (!event.shiftKey || !selectRangeTo(row, add)) selectTreeRow(row, add);
    } else if (key === 'ContextMenu' || (key === 'F10' && event.shiftKey)) {
      // The row's menu, as a right-click opens it (rb-smui.js); with no
      // pointer it opens under the row
      setTreeCursor(row);
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0, view: window }));
    } else if (key.length === 1) {
      // A name's first letters: the next row that begins with them. One
      // letter pressed again goes on to the next name with it.
      const letter = key.toLowerCase();
      const again = growing && [...typed].every(c => c === letter);
      const onward = growing && !again;
      typed = onward ? typed + letter : letter;
      typedAt = now;
      const fits = (r) => treeRowName(r).toLowerCase().startsWith(typed);
      const start = onward ? row : treeRowFrom(tree, row, 1);
      const walker = treeRowWalker(tree);
      let found = null;
      walker.currentNode = start;
      for (let at = start; at && !found; at = walker.nextNode()) if (fits(at)) found = at;
      if (!found) {
        walker.currentNode = tree;
        for (let at = walker.nextNode(); at && at !== start && !found; at = walker.nextNode()) if (fits(at)) found = at;
      }
      if (found) setTreeCursor(found);
    } else {
      taken = false;
    }

    if (taken) {
      event.preventDefault();
      tree.classList.add('keys');
    }
    if (key.length !== 1) typed = '';
  });

  // The tree drawn again loses the cursor's mark; put it back while the
  // keyboard is in the tree. (Not while it is being drawn: its rows are not
  // all there, and the cursor would go to one that is. See restoreTreeCursor.)
  new MutationObserver(() => {
    if (tree.getAttribute('aria-busy') !== 'true') restoreTreeCursor();
  }).observe(tree, { childList: true });

  if (search) {
    // Down from the search goes into the tree, to the first thing found
    search.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown' || event.altKey || event.ctrlKey || event.metaKey) return;
      const first = tree.querySelector('.tree-item.search-match:not(.search-hidden)');
      const to = treeRowInView(first) ? first : treeFirstRow(tree);
      if (!to) return;
      event.preventDefault();
      setTreeCursor(to);
      pressed = true;                 // the cursor is set: focus need not look for it
      tree.focus();
      pressed = false;
      tree.classList.add('keys');
    });

    // "/" anywhere on the page puts the keyboard in the search
    document.addEventListener('keydown', (event) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const el = document.activeElement;
      if (el && el !== tree && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (rbDialogOpen()) return;
      event.preventDefault();
      search.focus();
      search.select();
    });
  }
})();
