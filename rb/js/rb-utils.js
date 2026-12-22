/* ==========================================================================
   HELPERS

   What the other scripts share and none of them owns: the wait for h5wasm,
   reading a file's nodes, attributes and values, finding a row of the tree,
   the event bus, the in-page questions, saving a file, and a few of text.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

const H5WASM_FAILED = 'The HDF5 library (h5wasm) could not be loaded: check the connection and reload the page.';

/**
 * The end of h5wasm's script: it has run, or it could not be fetched.
 *
 * rb.html defers the script, 5.7 MB, so the page is shown while it comes,
 * and a file can be opened before it is there: one dropped, chosen with
 * Open, or handed over. Such a file waits for the script however long it
 * takes to come over a slow connection -- a wait of five seconds failed it
 * while the script was still on its way -- and a script that will not come
 * (no connection, refused by its integrity hash) ends the wait at once. A
 * deferred script runs, or fails, only once the page is parsed, so these
 * listeners, put on it as this file runs, hear either. Null where there is
 * nothing to wait for: h5wasm is there already, or the page puts it there
 * in some other way.
 */
const h5wasmScriptDone = (() => {
  const tag = document.querySelector('script[src$="/h5wasm.js"]');
  if (window.h5wasm || !tag || !tag.defer || tag.async) return null;
  return new Promise((resolve, reject) => {
    tag.addEventListener('load', () => resolve(), { once: true });
    tag.addEventListener('error', () => reject(new Error(H5WASM_FAILED)), { once: true });
  });
})();
// Heard as soon as it comes, so a failure is never unhandled; each caller is told again
if (h5wasmScriptDone) h5wasmScriptDone.catch(() => {});

/**
 * Wait for h5wasm library to be loaded and ready
 */
async function waitForH5Wasm() {
  if (!window.h5wasm && h5wasmScriptDone) await h5wasmScriptDone;
  // Put there in some other way: as long as it ever took
  for (let attempts = 0; !window.h5wasm && attempts < 50; attempts++) {
    await new Promise(r => setTimeout(r, 100));
  }
  if (!window.h5wasm) throw new Error(H5WASM_FAILED);
  if (window.h5wasm.ready instanceof Promise) await window.h5wasm.ready;
  return window.h5wasm;
}

// Install a lightweight console filter to reduce noisy h5wasm/HDF5 diagnostic
// messages that are benign (e.g. "HDF5-DIAG", "Object not found").
// Disable by setting `window.SUPPRESS_H5WASM_DIAGNOSTICS = false` in the console.
(function installH5WasmDiagFilter(){
  if (window.SUPPRESS_H5WASM_DIAGNOSTICS === false) return;
  // default to enabled
  window.SUPPRESS_H5WASM_DIAGNOSTICS = true;
  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);

  function looksLikeH5Diag(args) {
    try {
      const txt = args.map(a => (typeof a === 'string' ? a : (a && a.message) ? a.message : String(a))).join(' ');
      if (!txt) return false;
      // match the common HDF5 diagnostic signatures we saw in the console
      if (!/HDF5-DIAG|Object not found|minor:\s*Object not found/i.test(txt)) return false;
      // also prefer messages originating from h5wasm (best-effort check)
      return /h5wasm/i.test(txt);
    } catch (e) {
      return false;
    }
  }

  console.error = function(...args) {
    if (looksLikeH5Diag(args)) return;
    origError(...args);
  };
  console.warn = function(...args) {
    if (looksLikeH5Diag(args)) return;
    origWarn(...args);
  };

  try { kvotTrace('H5Wasm diagnostic filter enabled — SUPPRESS_H5WASM_DIAGNOSTICS = true'); } catch (e) { ignoreFailure('installH5WasmDiagFilter', e); }
})();

// Small FileService wrapper for h5wasm File objects. Use FileService.get(file, path),
// FileService.keys(file) and FileService.attrs(node) to access HDF5 content safely.
window.FileService = {
  get(file, path) {
    try { if (!file) return null; return file.get(path); } catch (e) { if (window.SUPPRESS_H5WASM_DIAGNOSTICS) return null; kvotWarn('FileService.get error:', e && e.message ? e.message : e, path); return null; }
  },
  keys(file) {
    try { if (!file || typeof file.keys !== 'function') return []; return Array.from(file.keys()).sort(); } catch (e) { return []; }
  },
  attrs(node) {
    const out = {};
    try {
      if (!node || !node.attrs) return out;
      for (const name in node.attrs) {
        try { out[name] = attrValue(node.attrs[name]); } catch (err) { out[name] = `(unreadable: ${err.message})`; }
      }
    } catch (e) { ignoreFailure('attrs', e); }
    return out;
  }
};


/* ==========================================================================
   ATTRIBUTES AND VALUES
   ========================================================================== */

/**
 * An attribute as a node's `attrs` holds it: h5wasm wraps the value in an
 * object and reads it when `.value` is asked for, which can throw; a lazy
 * file's are wrapped the same way (rbLazyAttrs).
 *
 * @param {*} attr - node.attrs[name]
 * @returns {*} The value
 */
function attrValue(attr) {
  return (attr && typeof attr === 'object' && 'value' in attr) ? attr.value : attr;
}

/**
 * A dataset's values, read once: `.value` reads the dataset each time it is
 * asked for, and a lazy file's answers from what it has fetched. Undefined
 * for a node that has none. May throw, as the read may.
 *
 * @param {Object} node - h5wasm Dataset, or one of a lazy file
 * @returns {*} A typed array, an array, a single value, or undefined
 */
function datasetValues(node) {
  const value = node.value;
  if (typeof value !== 'undefined') return value;
  return typeof node.toArray === 'function' ? node.toArray() : undefined;
}

/**
 * Read a single attribute value from an h5wasm node by name.
 *
 * @param {Object} node - h5wasm node (Dataset/Group) with attrs
 * @param {string} name - Attribute name
 * @returns {*} Attribute value, or undefined if not found / unreadable
 */
function getAttr(node, name) {
  try {
    if (!node || !node.attrs) return undefined;
    const attrObj = node.attrs[name];
    if (attrObj === undefined || attrObj === null) return undefined;
    return attrValue(attrObj);
  } catch (e) {
    return undefined;
  }
}

/**
 * The group a dataset or group is in, or null for an object at the root of its
 * file (or when it cannot be read).
 *
 * @param {Object} node - h5wasm node (Dataset/Group), or one of a lazy file
 * @returns {Object|null} The parent group
 */
function getParentNode(node) {
  try {
    const path = node && typeof node.path === 'string' ? node.path : '';
    const cut = path.lastIndexOf('/');
    if (cut <= 0) return null;
    const parentPath = path.slice(0, cut);
    // A lazy file has loaded the group of every node it has handed out (rb-lazy.js).
    const lazy = lazyStateOf(node);
    if (lazy) {
      const group = lazy.groups.get(parentPath);
      return group ? new RbLazyGroup(lazy, parentPath, group.attrs) : null;
    }
    for (const file of Object.values(loadedFiles)) {
      if (file && !lazyStateOf(file) && file.file_id === node.file_id) return FileService.get(file, parentPath);
    }
  } catch (e) { ignoreFailure('getParentNode', e); }
  return null;
}

/**
 * Read an attribute of a dataset, or else of the group it is in. Result files
 * store the attributes the datasets of a group share (time_dependent,
 * probabilistic, unit, columns, ...) on the group only; older ones on every
 * dataset as well. A group, a dataset at the root of a file, and a dataset
 * whose name starts with '_' (an index or a background source beside the
 * results, such as _phase) have only their own attributes.
 *
 * @param {Object} node - h5wasm node (Dataset/Group) with attrs
 * @param {string} name - Attribute name
 * @returns {*} Attribute value, or undefined if neither has it
 */
function getAttrOrGroup(node, name) {
  const value = getAttr(node, name);
  if (value !== undefined || !node || node.type !== 'Dataset') return value;
  if (String(node.path).slice(String(node.path).lastIndexOf('/') + 1).startsWith('_')) return value;
  return getAttr(getParentNode(node), name);
}

/**
 * Read all non-internal attributes from a node into a plain object.
 * Filters out attribute names starting with '_'.
 *
 * @param {Object} node - h5wasm node (Dataset/Group) with attrs
 * @returns {Object.<string, *>} Map of attribute name to value
 */
function getAllAttrs(node) {
  const out = {};
  try {
    if (!node || !node.attrs || typeof node.attrs !== 'object') return out;
    for (const attrName in node.attrs) {
      if (attrName.startsWith('_')) continue;
      try {
        out[attrName] = attrValue(node.attrs[attrName]);
      } catch (err) {
        out[attrName] = `(unreadable: ${err && err.message ? err.message : 'error'})`;
      }
    }
  } catch (e) { ignoreFailure('getAllAttrs', e); }
  return out;
}

/* ==========================================================================
   THE FILES OPEN
   ========================================================================== */

/**
 * Close an h5wasm file and delete its copy from the WASM in-memory filesystem.
 *
 * Dropping the JavaScript reference alone frees nothing: the file contents stay
 * in the WASM heap and the HDF5 handle stays open, so loading and removing a
 * large file repeatedly exhausts the tab's memory.
 *
 * @param {string} fileKey - Key in loadedFiles
 */
function releaseLoadedFile(fileKey) {
  const file = loadedFiles[fileKey];
  if (!file) return;
  /* h5wasm stores the MEMFS path in `filename`; `path` is the HDF5 group
     path ('/'), which must never be handed to unlink. */
  const internalPath = (typeof file.filename === 'string' && file.filename.startsWith('/') && file.filename !== '/')
    ? file.filename
    : null;
  try { file.close(); } catch (e) { kvotWarn('Could not close HDF5 file', fileKey, e); }
  try {
    if (internalPath && window.h5wasm && window.h5wasm.FS) window.h5wasm.FS.unlink(internalPath);
  } catch (e) { ignoreFailure('releaseLoadedFile', e); }
  delete loadedFiles[fileKey];
}

/*
  getEnabledFiles() calls this for every enabled file, and isIntersectMode() ->
  getTreeMode() -> getEnabledFiles() runs on almost every interaction — in union
  mode once per tree node. The root-key probe crosses into WASM each time, so a
  boolean mode check used to cost N HDF5 enumerations. A file object only goes
  stale when this code closes it, and releaseLoadedFile() removes it from
  loadedFiles at the same moment, so probing each object once is enough.
*/
const _probedFiles = new WeakSet();

/*
  Locating a tree node used to mean materialising every .tree-item into an array
  and filtering it. Done once that is merely wasteful; done inside a loop — over
  multi-selected datasets, or over the path segments of each of up to 50 search
  matches — it is quadratic in tree size. An attribute selector lets the browser
  do the lookup natively.
*/

/**
 * Escape a string for use inside a double-quoted CSS attribute value. A line
 * break ends a CSS string, so \n, \r and \f go in as hex escapes (\a and so
 * on, closed by a space): a group named with a line break in it, which HDF5
 * allows, made every selector for its row invalid, and the tree could not
 * open it (found 2026-09-30).
 *
 * @param {string} value
 * @returns {string}
 */
function cssAttrValue(value) {
  return String(value).replace(/[\\"\n\r\f]/g, c => (c === '\\' || c === '"' ? `\\${c}` : `\\${c.charCodeAt(0).toString(16)} `));
}

/**
 * Find one tree node by HDF5 path.
 *
 * @param {string} path - data-path value to match
 * @param {Object} [opts]
 * @param {string} [opts.fileKey] - Restrict to this data-file
 * @param {boolean} [opts.allowMissingFile] - Also accept nodes with no data-file
 * @param {string} [opts.extra] - Extra class selector, e.g. '.group'
 * @param {Element} [opts.root] - Container to search (defaults to #tree)
 * @returns {Element|null}
 */
function findTreeItem(path, opts = {}) {
  const root = opts.root || document.getElementById('tree');
  if (!root) return null;
  const base = `.tree-item${opts.extra || ''}[data-path="${cssAttrValue(path)}"]`;
  if (!opts.fileKey) return root.querySelector(base);
  const scoped = root.querySelector(`${base}[data-file="${cssAttrValue(opts.fileKey)}"]`);
  if (scoped || !opts.allowMissingFile) return scoped;
  return root.querySelector(`${base}:not([data-file])`);
}

/**
 * True when a tree node exists for this path, matching the file when given or
 * when the node carries no file attribute at all.
 *
 * @param {string} path
 * @param {string} fileKey
 * @returns {boolean}
 */
function hasTreeItemForPath(path, fileKey) {
  return !!findTreeItem(path, { fileKey, allowMissingFile: true });
}

/**
 * Get a loaded file object, or null if the reference is stale / missing.
 * Automatically cleans up stale entries from the global maps.
 *
 * @param {string} fileKey - Filename key in loadedFiles
 * @returns {Object|null} The h5wasm File object, or null
 */
function getFileOrNull(fileKey) {
  const file = loadedFiles[fileKey];
  if (!file) return null;
  if (_probedFiles.has(file)) return file;
  try {
    // Quick sanity check — attempt to access root keys
    if (typeof file.keys === 'function') file.keys();
    _probedFiles.add(file);
    return file;
  } catch (e) {
    kvotWarn(`Stale file reference for ${fileKey}, removing`);
    releaseLoadedFile(fileKey);
    delete fileStates[fileKey];
    delete loadedFileBuffers[fileKey];
    fileOrder = fileOrder.filter(k => k !== fileKey);
    return null;
  }
}

/**
 * Simple EventBus (pub/sub) for decoupling UI actions.
 * - synchronous delivery to preserve existing behavior expectations
 * - API: EventBus.on(name, fn), .off(name, fn), .emit(name, payload), .once(name, fn)
 */
window.EventBus = (function() {
  const _handlers = Object.create(null);
  return {
    on(name, fn) {
      if (!name || typeof fn !== 'function') return;
      (_handlers[name] = _handlers[name] || []).push(fn);
    },
    off(name, fn) {
      if (!name) return;
      if (!fn) { delete _handlers[name]; return; }
      const arr = _handlers[name];
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx !== -1) arr.splice(idx, 1);
    },
    once(name, fn) {
      const wrapper = function(payload) { fn(payload); EventBus.off(name, wrapper); };
      EventBus.on(name, wrapper);
    },
    emit(name, payload) {
      const arr = _handlers[name];
      if (!arr || !arr.length) return;
      // synchronous delivery
      for (let i = 0; i < arr.length; i++) {
        try { arr[i](payload); } catch (e) { console.error('EventBus handler error for', name, e); }
      }
    }
  };
})();


/**
 * Escape HTML special characters for safe rendering
 */
function escapeHtml(text) {
  /* One implementation, in resources/js/kvot-safe.js. */
  return kvotEscapeHtml(text);
}

/**
 * Detect if an HDF5 path is a soft link, external link, or broken soft link.
 * @param {Object} group - h5wasm Group or File object
 * @param {string} path - Absolute HDF5 path
 * @param {Object} [obj] - The object returned by group.get(key), if already fetched
 * @returns {Object|null} Link info or null if not a link
 */
function getLinkInfo(group, path, obj) {
  try {
    // don't treat the root "/" as a link
    if (!path || path === '/') return null;

    // explicit link object types first
    if (obj && String(obj.type) === 'BrokenSoftLink') {
      // normalize target to string when possible
      const t = obj.target;
      const targetStr = (typeof t === 'string') ? t
                        : (t instanceof Uint8Array ? new TextDecoder().decode(t) : (t?.toString?.() ?? '?'));
      return { type: 'broken', target: targetStr };
    }
    if (obj && String(obj.type) === 'ExternalLink') {
      return { type: 'external', filename: obj.filename || '?', obj_path: obj.obj_path || '?' };
    }

    // If the caller already provided `obj` (group.get(name)), avoid calling
    // the potentially noisy `group.get_link()` lookup — h5wasm may log
    // "Object not found" for non-link names. Only attempt get_link when
    // `obj` is not available.
    if (!obj && typeof group.get_link === 'function') {
      const localName = String(path).split('/').pop();
      try {
        const softTarget = group.get_link(localName);
        if (softTarget) {
          if (typeof softTarget === 'string') return { type: 'soft', target: softTarget };
          if (softTarget && typeof softTarget === 'object') {
            if (typeof softTarget.target === 'string') return { type: 'soft', target: softTarget.target };
            if (softTarget instanceof Uint8Array) {
              try { return { type: 'soft', target: new TextDecoder().decode(softTarget) }; } catch (e) { ignoreFailure('getLinkInfo', e); }
            }
          }
        }
      } catch (e) { ignoreFailure('getLinkInfo', e); }
    }
  } catch (e) { ignoreFailure('getLinkInfo', e); }
  return null;
}

/**
 * Build a small link badge element for the tree view.
 * @param {Object} linkInfo - Link info from getLinkInfo()
 * @returns {HTMLElement|null} span element or null when no badge
 */
function buildLinkBadge(linkInfo) {
  if (!linkInfo) return null;
  let tooltip, cls;
  if (linkInfo.type === 'broken') {
    tooltip = 'Broken link → ' + linkInfo.target;
    cls = 'broken';
  } else if (linkInfo.type === 'external') {
    tooltip = 'External → ' + linkInfo.filename + ':' + linkInfo.obj_path;
    cls = 'external';
  } else {
    tooltip = 'Link → ' + linkInfo.target;
    cls = 'soft';
  }

  const span = document.createElement('span');
  span.className = 'link-badge ' + cls;
  span.title = tooltip;
  // static SVG icon (safe, not user-provided)
  span.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
  return span;
}

/* ==========================================================================
   ASKING THE READER

   In-page questions where the page used to call prompt() and confirm().
   Those block the whole tab and cannot be styled, and in a frame sandboxed
   without allow-modals they show nothing at all: prompt() returns null and
   confirm() false at once. A VS Code webview is such a frame, so there a
   preset could be neither saved nor deleted, with no sign of why.
   ========================================================================== */

/**
 * Ask for one line of text.
 *
 * @param {{title: string, label?: string, value?: string, okLabel?: string}} opts
 * @returns {Promise<string|null>} What was typed, or null if the reader cancelled
 */
function rbAskText(opts) {
  return rbAsk(Object.assign({}, opts, { input: true }));
}

/**
 * Ask a yes-or-no question.
 *
 * @param {{title: string, message?: string, okLabel?: string}} opts
 * @returns {Promise<boolean>} True for the OK button, false for anything else
 */
function rbAskConfirm(opts) {
  return rbAsk(Object.assign({}, opts, { input: false })).then(answer => answer !== null);
}

/**
 * Ask which of several things to take, a tick box each, with one more above
 * them that ticks or clears them all.
 *
 * @param {{title: string, message?: string, okLabel?: string, allLabel?: string,
 *   choices: Array<{label: string, detail?: string, checked?: boolean}>}} opts
 * @returns {Promise<number[]|null>} The positions ticked, in order, or null if
 *   the reader cancelled. OK is disabled while nothing is ticked.
 */
function rbAskChoices(opts) {
  return rbAsk(Object.assign({}, opts, { input: false }));
}

/**
 * The row of buttons under a dialog made here: Cancel, and the one that says yes.
 *
 * @param {string} okLabel
 * @returns {{buttons: HTMLElement, cancel: HTMLButtonElement, ok: HTMLButtonElement}}
 */
function rbDialogButtons(okLabel) {
  const buttons = document.createElement('div');
  buttons.className = 'url-dialog-buttons';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'url-btn url-btn-cancel';
  cancel.textContent = 'Cancel';
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'url-btn url-btn-load';
  ok.textContent = okLabel;
  buttons.append(cancel, ok);
  return { buttons, cancel, ok };
}

/**
 * The dialog behind rbAskText, rbAskConfirm and rbAskChoices, in the URL
 * dialog's styles. Everything in it is set as text, so a name taken from a
 * file cannot become markup here. Escape, Cancel and a click outside all mean no.
 *
 * @returns {Promise<string|true|number[]|null>}
 */
function rbAsk({ title, message = '', label = '', value = '', okLabel = 'OK', input = false,
                 choices = null, allLabel = 'All' }) {
  return new Promise((resolve) => {
    const before = document.activeElement;

    const overlay = document.createElement('div');
    overlay.className = 'url-dialog-overlay rb-ask';
    const dialog = document.createElement('div');
    dialog.className = 'url-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    const heading = document.createElement('h3');
    heading.textContent = title;
    dialog.appendChild(heading);
    if (message) {
      const p = document.createElement('p');
      p.textContent = message;
      dialog.appendChild(p);
    }
    let field = null;
    if (input) {
      field = document.createElement('input');
      field.type = 'text';
      field.className = 'url-input';
      field.autocomplete = 'off';
      field.value = value;
      field.placeholder = label;
      field.setAttribute('aria-label', label || title);
      dialog.appendChild(field);
    }
    let boxes = null;
    let all = null;
    if (Array.isArray(choices)) {
      // The sample-data dialog's list, a row per choice.
      const list = document.createElement('div');
      list.className = 'sample-data-list rb-ask-choices';
      const row = (text, detail, checked) => {
        const item = document.createElement('label');
        item.className = 'sample-data-item';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = !!checked;
        const words = document.createElement('span');
        words.className = 'rb-ask-choice';
        words.textContent = text;
        if (detail) {
          const small = document.createElement('span');
          small.className = 'rb-ask-detail';
          small.textContent = detail;
          words.appendChild(small);
        }
        item.append(box, words);
        list.appendChild(item);
        return box;
      };
      all = row(allLabel, '', false);
      all.closest('.sample-data-item').classList.add('rb-ask-all');
      boxes = choices.map(c => row(String(c.label ?? ''), c.detail ? String(c.detail) : '', c.checked));
      dialog.appendChild(list);
    }
    const { buttons, cancel, ok } = rbDialogButtons(okLabel);
    dialog.appendChild(buttons);
    overlay.appendChild(dialog);

    const finish = (answer) => {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      if (before && typeof before.focus === 'function' && document.contains(before)) before.focus();
      resolve(answer);
    };
    /*
      Captured on the document, and stopped there: the preset manager closes
      itself on an Escape that reaches the document, and this dialog opens on
      top of it. Enter is taken only in the text field; on a button it is the
      button's own click, so Enter on Cancel still cancels.
    */
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
      } else if (e.key === 'Enter' && field && e.target === field) {
        e.preventDefault();
        e.stopPropagation();
        finish(field.value);
      }
    };
    cancel.addEventListener('click', () => finish(null));
    const picked = () => (boxes ? boxes.map((b, i) => (b.checked ? i : -1)).filter(i => i >= 0) : null);
    if (boxes) {
      // The box above the rest says whether all are ticked, and sets them all.
      const sync = () => {
        const n = picked().length;
        all.checked = n === boxes.length;
        all.indeterminate = n > 0 && n < boxes.length;
        ok.disabled = n === 0;
      };
      all.addEventListener('change', () => {
        boxes.forEach(b => { b.checked = all.checked; });
        sync();
      });
      boxes.forEach(b => b.addEventListener('change', sync));
      sync();
    }
    ok.addEventListener('click', () => finish(boxes ? picked() : field ? field.value : true));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) finish(null); });
    document.addEventListener('keydown', onKey, true);

    document.body.appendChild(overlay);
    if (field) {
      field.focus();
      field.select();
    } else {
      ok.focus();
    }
  });
}


/* ==========================================================================
   A MENU AT A POINT

   The menu a right-click opens, in the tree (rb-smui.js) and on the chart
   (rb-export.js): a line that names what it is about, then what can be done
   with it. Arrow keys move, Enter chooses, Escape closes and gives the focus
   back, and a press anywhere else closes it. One at a time.
   ========================================================================== */

let _rbMenuOpen = null;

/**
 * Close the menu, if one is open.
 *
 * @param {boolean} [returnFocus] - Give the focus back to what the menu was opened from
 */
function closeMenuAt(returnFocus = false) {
  const open = _rbMenuOpen;
  if (!open) return;
  _rbMenuOpen = null;
  open.cleanup();
  open.menu.remove();
  if (returnFocus && open.back && open.back.isConnected && typeof open.back.focus === 'function') open.back.focus();
}

/**
 * Open a menu at a point of the window, kept inside it.
 *
 * @param {Object} o
 * @param {string} o.label - What the menu is, for assistive technology
 * @param {string} o.head - Its first line: what it is about
 * @param {Array<{text: string, title?: string, action: Function}|null>} o.items -
 *   What can be done; null draws a line between two parts
 * @param {number} o.x
 * @param {number} o.y
 * @param {Element|null} [o.back] - What takes the focus when Escape closes it
 * @param {Element|null} [o.over] - What it was opened over: scrolled, it closes the menu
 * @returns {HTMLElement} The menu
 */
function openMenuAt({ label, head, items, x, y, back = null, over = null }) {
  closeMenuAt();
  const menu = document.createElement('div');
  menu.className = 'rb-tree-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', label);
  const headEl = document.createElement('div');
  headEl.className = 'rb-tree-menu-head';
  headEl.textContent = head;
  menu.appendChild(headEl);
  const buttons = [];
  for (const it of items) {
    if (!it) {
      const sep = document.createElement('div');
      sep.className = 'rb-tree-menu-sep';
      sep.setAttribute('role', 'separator');
      menu.appendChild(sep);
      continue;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rb-tree-menu-item';
    b.setAttribute('role', 'menuitem');
    b.textContent = it.text;
    if (it.title) b.title = it.title;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMenuAt();
      it.action();
    });
    menu.appendChild(b);
    buttons.push(b);
  }
  document.body.appendChild(menu);

  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - r.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - r.height - 4))}px`;

  const onKey = (e) => {
    const at = buttons.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenuAt(true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      buttons[(at + step + buttons.length) % buttons.length].focus();
    } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); buttons[e.key === 'Home' ? 0 : buttons.length - 1].focus(); }
    else if (e.key === 'Tab') closeMenuAt();
  };
  const onDown = (e) => { if (!menu.contains(e.target)) closeMenuAt(); };
  const onAway = () => closeMenuAt();
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onDown, true);
  window.addEventListener('resize', onAway);
  window.addEventListener('blur', onAway);
  if (over) over.addEventListener('scroll', onAway, { passive: true });
  _rbMenuOpen = {
    menu, back,
    cleanup() {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', onAway);
      window.removeEventListener('blur', onAway);
      if (over) over.removeEventListener('scroll', onAway);
    },
  };
  if (buttons.length) buttons[0].focus();
  return menu;
}

/**
 * Put a text on the clipboard. Where the page has not the clipboard's
 * permission (an old browser, some frames), by the selection's copy.
 *
 * @param {string} text
 * @returns {Promise<boolean>} Whether it is there
 */
async function rbCopyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(area);
      area.select();
      const ok = !!(document.execCommand && document.execCommand('copy'));
      area.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }
}

/* ==========================================================================
   THE PAGE
   ========================================================================== */

/** Whether the page is in its dark theme. */
function isDarkTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

/**
 * The browser's next frame, or the end of `ms` where none comes first: a
 * page out of view is given no frames, and neither is one whose display has
 * gone to sleep.
 *
 * @param {number} ms
 * @returns {Promise<*>}
 */
function frameOrTimeout(ms) {
  return Promise.race([new Promise(requestAnimationFrame),
                       new Promise(resolve => setTimeout(resolve, ms))]);
}

/** How long yieldForPaint waits for a frame: far longer than a frame takes. */
const PAINT_FRAME_WAIT_MS = 250;

/**
 * Let the browser paint before a step that blocks the main thread.
 *
 * Writing a large buffer into the h5wasm filesystem holds the thread long
 * enough that a ticker shown immediately beforehand never appeared — the DOM
 * was updated but no frame was produced. Two yields: one for the frame, one
 * for the task queue behind it. A page given no frame goes on without one
 * (frameOrTimeout): there is nothing on screen to paint, and waiting for the
 * frame held a group's chart, and a file being opened, until the page was
 * looked at again.
 *
 * @returns {Promise<void>}
 */
async function yieldForPaint() {
  await frameOrTimeout(PAINT_FRAME_WAIT_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * A pause in long work for the page to show how far it has come: a frame
 * when the page is in view; a timer when it is not, which gets none.
 *
 * @returns {Promise<*>}
 */
function yieldForFrame() {
  return frameOrTimeout(50);
}

/**
 * Hand the reader a file to save, through a link clicked for them. The
 * address made for a blob is given up a second later: at once is too soon
 * for a browser that has not yet begun to read it.
 *
 * @param {Blob|string} what - The file's content, or an address that holds it (a data: URL)
 * @param {string} name - The name it is saved under
 */
function saveFileAs(what, name) {
  const url = typeof what === 'string' ? what : URL.createObjectURL(what);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof what !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ==========================================================================
   TEXT
   ========================================================================== */

/**
 * The ending of a name of a file the page opens: HDF5, an Ecolego
 * assessment, a MATLAB MAT-file or figure, JSON or XML (as the readers in
 * ingestFileBuffer know them by name).
 */
const RB_FILE_ENDING = /\.(h5|hdf5|he5|eas|mat|fig|json|jsonc|geojson|xml)$/i;

/**
 * A file's name without the ending that says what kind of file it is: what
 * tells two files apart in a legend or a label.
 *
 * @param {string} name
 * @returns {string}
 */
function fileStem(name) {
  return String(name).replace(RB_FILE_ENDING, '');
}

/**
 * Escape value for CSV export (handle commas, quotes, newlines)
 */
function escapeCSV(value) {
  if (value === null || value === undefined) {
    return '';
  }
  
  const str = String(value);
  
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  
  return str;
}

/**
 * Format HDF5 data type into human-readable string
 */
function formatDataType(dtype) {
  if (!dtype) return 'unknown';
  
  let name = '';
  
  if (typeof dtype === 'object' && dtype.name) {
    name = dtype.name;
  } else if (typeof dtype === 'string') {
    name = dtype;
  } else {
    return String(dtype);
  }
  
  const typeMap = {
    'i': 'Integer', 'u': 'Unsigned Integer', 'f': 'Float', 'c': 'Complex',
    'q': 'Integer', 'Q': 'Unsigned Integer',
    'S': 'String (fixed)', 'U': 'Unicode String', 'V': 'Void/Compound',
    'O': 'Object Reference', 'b': 'Boolean', 't': 'Time', 'm': 'Timedelta',
    'M': 'Datetime', 'a': 'Bytes', 'A': 'Any', 'd': 'Float'
  };
  
  name = name.replace(/^[<>|=]/, '');
  
  const match = name.match(/^([a-zA-Z])(\d+)$/);
  if (match) {
    const [, type, bytes] = match;
    const baseType = typeMap[type] || type;
    const bitSize = parseInt(bytes) * 8;
    return `${baseType} (${bitSize}-bit)`;
  }
  
  const singleTypeMatch = name.match(/^([a-zA-Z])$/);
  if (singleTypeMatch) {
    const type = singleTypeMatch[1];
    return typeMap[type] || name;
  }
  
  return name;
}

/**
 * Check if a value represents a truthy attribute (handles various formats)
 * @param {*} value - The value to check
 * @returns {boolean} True if the value is truthy
 */
function isTruthyAttribute(value) {
  return value === true || value === 1 || value === 'TRUE' || value === 'True' || value === 'true';
}

