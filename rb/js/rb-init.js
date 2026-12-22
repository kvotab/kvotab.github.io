/* ==========================================================================
   START-UP

   Runs as the script loads, the page's elements and every other rb script
   being in place by then: the listeners of the controls the page is written
   with, the selection (EventBus 'selection:changed' -> applySelection), the
   ways a file comes in (the file input, a URL, a sample, the address's
   parameters), the dialogs, the progress ticker and the keyboard.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

// The hint under the tree: shown unless it was dismissed on an earlier visit.
(function wireMultiSelectHint() {
  try {
    if (localStorage.getItem('rb_showMultiSelectHint') === '0') {
      _showMultiSelectHint = false;
    }
  } catch (_) { ignoreFailure('wireMultiSelectHint', _); }
  updateMultiSelectHint();

  const closeBtn = document.getElementById('multiSelectHintClose');
  if (closeBtn) closeBtn.addEventListener('click', dismissMultiSelectHint);
  const showBtn = document.getElementById('showHintButton');
  if (showBtn) showBtn.addEventListener('click', showMultiSelectHint);
  updateHintToggleButton();
})();

// The lin/log switches and the tree's mode buttons.
(function wireChartAndTreeSwitches() {
  // make the whole scale-toggle area clickable and simply invert current state
  ['xScaleToggle','yScaleToggle'].forEach(id => {
    const cont = document.getElementById(id);
    if (cont) cont.addEventListener('click', () => {
      const axis = id.startsWith('x') ? 'x' : 'y';
      const current = getScaleValue(axis);
      const newVal = current === 'linear' ? 'log' : 'linear';
      setScaleValue(axis, newVal);
      // If Auto range is selected, lin/log toggle should not leave Auto range
      const sel = document.getElementById('presetSelect');
      if (sel && sel.value === 'default') {
        _suppressPresetSync = true;
        updateChartScales();
        setTimeout(() => { _suppressPresetSync = false; }, 0);
      } else {
        updateChartScales();
      }
    });
  });

  // Wire tree-mode toggle buttons (separated / intersect / union)
  const tmContainer = document.getElementById('treeModeContainer');
  if (tmContainer) {
    tmContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      if (btn.classList.contains('active')) return; // already selected
      tmContainer.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      toggleTreeMode();
    });
  }
})();

// The files bar: its Open menu, and the full window's button (rb-tabs.js).
setupFilesBar();

/*
  A single delegated listener for the whole tree. buildTree used to attach seven
  closures per rendered node, so a large tree allocated thousands of listeners
  that all had to be torn down on every refresh. Row identity comes from the
  data-path attribute the nodes already carry.
*/
(function installTreeClickDelegation() {
  const tree = document.getElementById('tree');
  if (!tree) return;
  tree.addEventListener('click', (event) => {
    const toggle = event.target.closest('.tree-toggle');
    if (toggle && !toggle.classList.contains('no-toggle')) {
      const owner = toggle.closest('.tree-item');
      if (owner) {
        event.stopPropagation();
        toggleGroupExpansion(event, owner.getAttribute('data-path'), toggle);
        return;
      }
    }

    const item = event.target.closest('.tree-item');
    if (!item || !tree.contains(item)) return;

    if (item.classList.contains('group')) {
      toggleGroup(event, item);
      return;
    }

    const path = item.getAttribute('data-path');
    if (path) selectDataset(path, event);
  });
})();


// EventBus listeners -------------------------------------------------
/*
  What a selection is about to read is fetched first when it has to be: a lazy
  file's groups and values, or a decompressor its data needs (rbPrepareSelection
  in rb-lazy.js). With nothing to fetch the selection is applied at once, as it
  always was. The newest selection wins: one overtaken while it waits is not
  drawn over the one that overtook it.
*/
let _selectionSeq = 0;
EventBus.on('selection:changed', (payload) => {
  const seq = ++_selectionSeq;
  let pending = null;
  try { pending = rbPrepareSelection(payload); } catch (e) { kvotWarn('rbPrepareSelection failed', e); }
  if (!pending) {
    applySelection(payload);
    return;
  }
  pending
    .catch((e) => kvotWarn('rbPrepareSelection failed', e))
    .then(() => { if (seq === _selectionSeq) applySelection(payload); });
});

/**
 * Applies a selection: its marks in the tree, and the information panel and
 * the chart of what is selected (drawn by rb-info.js).
 *
 * @param {Object} payload - mode 'none'; 'single' or 'group' with a path and
 *   a fileKey; 'multi' or 'groups' with items of { path, fileKey }
 */
function applySelection(payload) {
  try {
    if (!payload || !payload.mode) return;
    const { mode } = payload;
    // Only a selection of several groups keeps them; anything else starts over.
    if (mode !== 'groups') selectedGroups = [];
    if (!['none', 'single', 'group', 'groups', 'multi'].includes(mode)) return;

    const tree = document.getElementById('tree');
    const items = Array.isArray(payload.items) ? payload.items : [];
    const mark = (item, extra, className) => {
      const el = findTreeItem(item.path, { fileKey: item.fileKey, extra, root: tree });
      if (el) {
        el.classList.add(className);
        el.setAttribute('aria-selected', 'true');
      }
      return el;
    };
    const show = (what, draw) => {
      try { draw(); } catch (e) { kvotWarn(`selection:changed handler ${what} failed`, e); }
    };

    // The marks of the selection before
    unmarkTreeSelection(mode === 'multi');

    if (mode === 'none' || (mode === 'multi' && items.length === 0)) {
      // Nothing selected, or the last of several deselected
      resetInfoPanel();
      hideChart();
      selectedDatasetPath = null;
      selectedIsRadionuclidesGroup = false;
      selectedFileKey = null;
    } else if (mode === 'single') {
      // The dataset's row, or whichever row has its path
      if (!mark(payload, '.dataset', 'selected')) mark(payload, '', 'selected');
      show('showNodeAttributes', () => showNodeAttributes(payload.path, false));
    } else if (mode === 'group') {
      mark(payload, '.group', 'expanded');
      show('showNodeAttributes(group)', () => showNodeAttributes(payload.path, true));
    } else if (mode === 'groups') {
      // Several groups, each drawing a chart of its own: all of them marked,
      // and one chart with a panel each (see toggleGroupInSelection).
      for (const it of items) mark(it, '.group', 'expanded');
      show('showMultipleGroupAttributes', () => showMultipleGroupAttributes(items));
    } else {
      for (const it of items) mark(it, '.dataset', 'selected');
      show('showMultipleDatasetAttributes', () => showMultipleDatasetAttributes(items));
    }
  } catch (e) {
    console.error('EventBus selection:changed handler error', e);
  }
}

// Theme-change handler (subscribed to EventBus by MutationObserver)
EventBus.on('theme:changed', ({ isDark }) => {
  try {
    const el = document.getElementById('plotlyChart');
    if (!el) return;

    if (currentPdfHistogram && currentPdfHistogramData) {
      // Re-render the whole histogram with correct theme colours
      createPdfHistogram(currentPdfHistogramData);
      return;
    }

    if (!currentChartData) return;
    _suppressPresetSync = true;
    const update = forEveryPanel(el, ChartService.relayoutForTheme(isDark));
    // Given a minor gridcolor, Plotly shows the minor grid unless told not
    // to, and a linear axis has none (createBaseLayout): log axes only.
    for (const [key, ax] of Object.entries(el._fullLayout || {})) {
      if (/^[xy]axis\d*$/.test(key) && ax) update[`${key}.minor.showgrid`] = ax.type === 'log';
    }
    Plotly.relayout(el, update);
    // A black line is the text's colour on a dark chart, and black again on
    // a light one; so is what was drawn from it (rb-chart-axes.js).
    recolorLinesForTheme(el, isDark);
    setTimeout(() => { _suppressPresetSync = false; }, 0);
  } catch (e) {
    kvotWarn('theme:changed handler failed', e);
  }
});

// Toolbar actions (decoupled via EventBus)
EventBus.on('toolbar:copy-chart', () => {
  try { copyChartToClipboard(); } catch (e) { kvotWarn('toolbar:copy-chart handler failed', e); }
});
EventBus.on('toolbar:download-csv', () => {
  try { downloadChartData(); } catch (e) { kvotWarn('toolbar:download-csv handler failed', e); }
});
EventBus.on('toolbar:download-excel', () => {
  try { downloadChartDataAsExcel(); } catch (e) { kvotWarn('toolbar:download-excel handler failed', e); }
});

// Background search-aware expansion (runs when `filterTree` emits `search:changed`)
EventBus.on('search:changed', ({ term }) => {
  if (!term || !term.trim()) return;
  const state = window._searchExpansionState;
  // The files are asked by one search at a time. A word typed while one is
  // at work, or the tree drawn again under it, is seen to when that one is
  // done (below): what the box then holds is looked for afresh.
  if (state.inProgress) { state.again = true; return; }
  if (state.lastTerm === term) return;

  state.lastTerm = term;
  state.inProgress = true;
  state.again = false;
  state.capped = false;

  showSearchTicker();

  (async () => {
    let capped = false;
    let expansions = 0;
    let failed = false;
    try {
      // The filter shows names that hold the term, unless no name does and
      // the term has a slash, a dot, a space or a star; then it shows the
      // paths that hold it (isPathSearchTerm). It can only ask the names the
      // tree has loaded, and on a file just opened that is the top level, so
      // here the files are asked: their names first, and their paths only
      // when no name in any of them holds the term. Loading the groups of
      // what is found gives the filter the same answer, and the limit a file
      // (SEARCH_LOAD_LIMIT, rb-search.js) is spent on items the filter shows.
      const enabled = getEnabledFiles();
      const nameRegex = wildcardToRegex(term);
      const pathRegex = term.includes('/') || /[.\s*]/.test(term)
        ? wildcardToRegex(normalizePathSearchTerm(term)) : null;
      const find = async (paths) => {
        const found = [];
        for (const fk of enabled) {
          const file = loadedFiles[fk];
          if (!file) continue;
          const inFile = await asyncFindMatchingPaths(file, nameRegex, SEARCH_LOAD_LIMIT, paths);
          if (inFile.length >= SEARCH_LOAD_LIMIT) capped = true;
          for (const p of inFile) found.push([fk, p]);
        }
        return found;
      };
      // A name never holds a slash, so a term with one goes to the paths.
      let found = term.includes('/') ? [] : await find(null);
      if (!found.length && pathRegex) found = await find(pathRegex);

      for (const [fk, p] of found) {
        // (the box has moved on, or the tree is another: no more of this one)
        if (state.again || currentSearchTerm !== term) break;
        if (hasTreeItemForPath(p, fk)) continue;
        const parentPath = p.substring(0, p.lastIndexOf('/')) || '/';
        await expandAndLoadPath(fk, parentPath);
        expansions++;
        await new Promise(r => setTimeout(r, 10));
      }

    } catch (e) {
      failed = true;
      console.error('search-aware expansion error', e);
    } finally {
      hideSearchTicker();
      state.inProgress = false;
    }

    // What follows filters the tree, and the filter says 'search:changed'
    // again: this search being done by now, that is a term already looked for.
    const now = currentSearchTerm;
    if (state.again) {
      // The box moved on, or the tree was drawn again, while the files were
      // being asked. What the box holds now is looked for afresh; the old
      // term is not filtered for again, which showed the tree by a word the
      // box no longer held.
      state.again = false;
      state.lastTerm = null;
      if (now && now.trim()) setTimeout(() => { if (currentSearchTerm === now) filterTree(now); }, 80);
      return;
    }
    // The box emptied meanwhile: the tree is as the clearing left it, and
    // the word, given up half way, is not one that has been looked for.
    if (now !== term) { state.lastTerm = null; return; }
    // The line under the search box says when a file had more than were
    // loaded; the filter ran before that was known, and says it now.
    if (capped && !failed) {
      state.capped = true;
      _searchCapped = true;
    }
    if (expansions > 0) setTimeout(() => { if (currentSearchTerm === term) filterTree(term); }, 80);
    else refreshSearchCount();
  })();
});

// Pre-warm tree worker shortly after startup so first intersect is fast.
// Non-blocking: worker/h5wasm init happens in background and reduces
// likelihood of the quick-fallback being triggered on first use.
setTimeout(() => {
  try { ensureTreeWorker(); computeIntersectedPathsViaWorker([]).catch(() => {}); } catch (e) { ignoreFailure('prewarmTreeWorker', e); }
}, 1200);

/* ==========================================================================
   THE TICKER

   The line beside the files that says what is going on while files are read,
   the tree is built or a search loads what it has to: a spinner, a text, a
   bar, and a Cancel button while a refresh of the tree can be cancelled.
   ========================================================================== */

/**
 * Shows the ticker with a text and, when `percent` is a number, its bar that
 * far along.
 *
 * @param {string} text
 * @param {number|null} percent - 0 to 100, or null to leave the bar as it is
 * @param {boolean} [spin] - Whether to set the spinner going; false leaves it
 *   as it is, which a refresh being cancelled has stopped
 * @returns {void}
 */
function setTicker(text, percent, spin = true) {
  try {
    const el = document.getElementById('fileLoadTicker');
    if (!el) return;
    el.hidden = false;
    const spinner = el.querySelector('.spinner');
    if (spin && spinner) spinner.style.display = 'inline-block';
    el.querySelector('.ticker-text').textContent = text;
    const bar = el.querySelector('.ticker-progress-bar');
    if (bar && percent !== null) bar.style.width = percent + '%';
    // Cancel is there only while a refresh of the tree is running
    const cancelBtn = el.querySelector('.ticker-cancel');
    if (cancelBtn) cancelBtn.style.display = (window._treeRefreshId ? 'inline-block' : 'none');
  } catch (e) { kvotWarn('file load ticker error', e); }
}

/**
 * The ticker for a count of files or items: "2/5 — name.h5" with the bar at
 * that share; with no total to count against, the text alone.
 *
 * @param {number} [current]
 * @param {number} [total]
 * @param {string} [text]
 * @returns {void}
 */
function showFileLoadTicker(current = 0, total = 0, text = '') {
  const counted = typeof current === 'number' && typeof total === 'number' && total > 0;
  setTicker(counted ? `${current}/${total}${text ? ' — ' + text : ' Loading files…'}` : (text || 'Loading...'),
            counted && current >= 0 ? Math.min(100, Math.floor((current / total) * 100)) : null);
}

/**
 * The same count moved on. The spinner is left as it is, so that progress
 * arriving late from a refresh being cancelled does not set it going again.
 *
 * @param {number} [current]
 * @param {number} [total]
 * @param {string} [text]
 * @returns {void}
 */
function updateFileLoadTicker(current = 0, total = 0, text = '') {
  const count = typeof current === 'number' && total ? `${current}/${total}` : '';
  const rest = text ? (current && total ? ' — ' + text : ' ' + text) : '';
  setTicker(count + rest, total > 0 ? Math.min(100, Math.floor((current / total) * 100)) : null, false);
}

/**
 * Drive the ticker from a fraction rather than a file count.
 *
 * The count form reads "2/5 — name.h5", which is wrong for one long transfer
 * where the interesting number is how much of it has arrived. This sets the
 * text verbatim and the bar from 0..1; pass null for an indeterminate step
 * that has no measurable progress.
 *
 * @param {number|null} fraction - 0..1, or null to leave the bar alone
 * @param {string} text - Ticker text, shown as written
 * @returns {void}
 */
function setFileLoadProgress(fraction, text) {
  setTicker(text || '', typeof fraction === 'number' && isFinite(fraction)
    ? Math.max(0, Math.min(100, Math.round(fraction * 100))) : null);
}

// A search that loads groups borrows the ticker, and puts away only its own.
let _searchTickerActive = false;
function showSearchTicker() {
  _searchTickerActive = true;
  showFileLoadTicker(0, 0, 'Searching…');
}
function hideSearchTicker() {
  if (!_searchTickerActive) return;
  _searchTickerActive = false;
  hideFileLoadTicker();
}

function hideFileLoadTicker() {
  try {
    const el = document.getElementById('fileLoadTicker');
    if (!el) return;
    el.hidden = true;
    const bar = el.querySelector('.ticker-progress-bar');
    if (bar) bar.style.width = '0%';
    const cancelBtn = el.querySelector('.ticker-cancel');
    if (cancelBtn) cancelBtn.style.display = 'none';
  } catch (e) { kvotWarn('hideFileLoadTicker error', e); }
}

function cancelTreeRefresh() {
  try {
    if (!window._treeRefreshId) return;
    window._treeRefreshCancelled = true;
    window._treeRefreshId = 0;
    // notify worker if active
    try { if (treeWorker) treeWorker.postMessage({ cmd: 'cancel' }); } catch (e) { ignoreFailure('cancelTreeRefresh', e); }
    const el = document.getElementById('fileLoadTicker');
    if (el) {
      el.querySelector('.ticker-text').textContent = 'Cancelling…';
      const spinner = el.querySelector('.spinner');
      if (spinner) spinner.style.display = 'none';
      const btn = el.querySelector('.ticker-cancel');
      if (btn) btn.style.display = 'none';
    }
    kvotTrace('[tree] Refresh cancellation requested');
  } catch (e) { kvotWarn('cancelTreeRefresh failed', e); }
}


/**
 * Validate that an ArrayBuffer looks like a real HDF5 file before opening it.
 * Supports userblock offsets (0, 512, 1024, 2048, ...).
 *
 * @param {ArrayBuffer} buffer
 * @returns {{ok:boolean, reason:string}}
 */
function validateHdf5Buffer(buffer) {
  if (!buffer || typeof buffer.byteLength !== 'number' || buffer.byteLength < 8) {
    return { ok: false, reason: 'File is too small to be a valid HDF5 file.' };
  }

  const bytes = new Uint8Array(buffer);
  const sig = [0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a];
  const maxOffset = Math.min(bytes.length - sig.length, 1024 * 1024);

  let offset = 0;
  while (offset <= maxOffset) {
    let matches = true;
    for (let i = 0; i < sig.length; i++) {
      if (bytes[offset + i] !== sig[i]) {
        matches = false;
        break;
      }
    }
    if (matches) return { ok: true, reason: '' };
    offset = offset === 0 ? 512 : offset * 2;
  }

  let headText = '';
  try {
    headText = new TextDecoder('utf-8').decode(bytes.slice(0, Math.min(256, bytes.length)));
  } catch (_) { /* not text: nothing more to say of it than that it is not HDF5 */ }

  if (/version https:\/\/git-lfs\.github\.com\/spec\/v1/i.test(headText)) {
    return {
      ok: false,
      reason: 'This file looks like a Git LFS pointer, not actual HDF5 binary data.'
    };
  }
  if (/^\s*<!doctype html|^\s*<html/i.test(headText)) {
    return {
      ok: false,
      reason: 'Downloaded content is HTML, not an HDF5 file. The address of a page '
        + 'that shows a file is not the address of the file: look for a "raw" or '
        + '"download" link on that page and use the address it points at.'
    };
  }

  return {
    ok: false,
    reason: 'Missing HDF5 signature. The file is not a valid HDF5 payload.'
  };
}


/* ==========================================================================
   FILES BY ADDRESS

   The URL dialog (openUrlDialog, loadFromUrl) and, before it, what an address
   on GitHub needs: the place that serves the file itself, and the token for
   a repository that is not public.
   ========================================================================== */

/** Where the token lives: this tab, until it closes. Never localStorage. */
const GITHUB_TOKEN_KEY = 'kvot-rb-github-token';

/** The token for this tab, or '' if none has been given. */
function githubToken() {
  try {
    return sessionStorage.getItem(GITHUB_TOKEN_KEY) || '';
  } catch (_) {
    return '';
  }
}

/** Remember it for this tab, or forget it when given nothing. */
function rememberGithubToken(token) {
  try {
    if (token) sessionStorage.setItem(GITHUB_TOKEN_KEY, token);
    else sessionStorage.removeItem(GITHUB_TOKEN_KEY);
  } catch (_) {
    ignoreFailure('rememberGithubToken', new Error('session storage unavailable'));
  }
}

/**
 * How to fetch a GitHub file: where from, and with what headers.
 *
 * Pasting what the address bar says while looking at a file on GitHub is the
 * obvious thing to do and cannot work: github.com/<owner>/<repo>/blob/<ref>/
 * <path> is an HTML page about the file, and github.com sends no
 * `access-control-allow-origin`, so a browser would refuse the read even if
 * that address did return the bytes.
 *
 * Two places serve the bytes instead, and which one depends on whether there
 * is a token, because only one of them will take it:
 *
 *   no token   raw.githubusercontent.com, which is public-only but simple.
 *   a token    the Contents API with the raw media type. It is the only route
 *              a browser can authenticate: raw.githubusercontent.com answers a
 *              CORS preflight carrying `Authorization` with 403 and no
 *              `access-control-allow-headers`, so the header can never be sent
 *              there. The API allows it from any origin, and returns the file
 *              itself -- measured at 31 MB; its ceiling is 100 MB.
 *
 * THE TOKEN IS ATTACHED HERE AND NOWHERE ELSE, and only to a URL this function
 * has built for api.github.com. A URL the reader pasted is never given it, so
 * no pasted host can be handed a GitHub credential.
 *
 * @param {URL} parsed
 * @returns {{url: string, headers: object|null, authenticated: boolean}|null}
 *          null when this is not a GitHub page URL and should be left alone
 */
function githubFetchPlan(parsed) {
  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') return null;
  // /<owner>/<repo>/blob/<rest...>, and the /raw/ spelling of the same.
  const m = /^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/.exec(parsed.pathname);
  if (!m) return null;
  const [, owner, repo, rest] = m;
  const token = githubToken();
  if (!token) {
    return {
      url: `https://raw.githubusercontent.com/${owner}/${repo}/${rest}${parsed.search}`,
      headers: null,
      authenticated: false
    };
  }
  // The API wants the ref and the path apart. The first segment is the ref,
  // which is right for a branch, tag or SHA without a slash in it; a branch
  // name containing one would need the ?ref= spelled out by hand.
  const cut = rest.indexOf('/');
  if (cut < 1) return null;
  const ref = rest.slice(0, cut);
  const path = rest.slice(cut + 1).split('/').map(encodeURIComponent).join('/');
  return {
    url: `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
       + `/contents/${path}?ref=${encodeURIComponent(ref)}`,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw' },
    authenticated: true
  };
}

/** Open the URL input dialog */
function openUrlDialog() {
  const dialog = document.getElementById('urlDialog');
  const input = document.getElementById('urlInput');
  const error = document.getElementById('urlError');
  if (!dialog) return;
  error.style.display = 'none';
  error.textContent = '';
  input.value = '';
  // Put back whatever this tab was given, so a second file from the same
  // private repository does not ask again.
  const token = document.getElementById('urlToken');
  const auth = document.getElementById('urlAuth');
  if (token) token.value = githubToken();
  if (auth) auth.open = !!githubToken();
  dialog.style.display = '';
  input.focus();
}

/**
 * The message for a failed URL load, with the GitHub cases named.
 *
 * A private repository is a 404 to an unauthenticated reader, not a 403 --
 * GitHub declines to admit it exists -- so "not found" is exactly the answer
 * that needs a word about tokens rather than being taken at face value.
 */
function explainUrlFailure(err, plan) {
  const message = err && err.message ? err.message : String(err);
  if (!plan) return message;
  if (!plan.authenticated && /\b404\b/.test(message)) {
    return `${message} If that repository is private, open “Private GitHub repository” `
      + 'below and give a token: GitHub answers 404 rather than 403 for a repository '
      + 'you have not proved you can see.';
  }
  if (plan.authenticated && /\b401\b/.test(message)) {
    return `${message} The token was refused. Check it has not expired.`;
  }
  if (plan.authenticated && /\b40[34]\b/.test(message)) {
    return `${message} The token was accepted for the request but not for this file. `
      + 'A fine-grained token needs Contents: Read-only on this repository in particular.';
  }
  return message;
}

/** Close the URL input dialog */
function closeUrlDialog() {
  const dialog = document.getElementById('urlDialog');
  if (dialog) dialog.style.display = 'none';
}

/**
 * Fetch an HDF5 file from the URL entered in the dialog,
 * load it via h5wasm, and add it to the file tabs.
 */
async function loadFromUrl() {
  const input = document.getElementById('urlInput');
  const errorEl = document.getElementById('urlError');
  const loadBtn = document.getElementById('urlLoadBtn');
  const url = (input.value || '').trim();

  errorEl.style.display = 'none';
  errorEl.textContent = '';

  if (!url) {
    errorEl.textContent = 'Please enter a URL.';
    errorEl.style.display = '';
    return;
  }

  // Basic URL validation
  let parsed;
  try {
    parsed = new URL(url);
  } catch (_) {
    errorEl.textContent = 'Invalid URL format.';
    errorEl.style.display = '';
    return;
  }

  // Taken before the plan is made: the plan picks its route by whether there
  // is one. Emptying the box forgets it.
  const tokenEl = document.getElementById('urlToken');
  rememberGithubToken(tokenEl ? tokenEl.value.trim() : '');

  // An address that shows the file rather than serving it is corrected here.
  // The corrected one goes back in the box when it is a plain address the
  // reader could use again; an API address is not shown, since it is an
  // implementation detail and is useless without the token.
  const plan = githubFetchPlan(parsed);
  const target = plan ? plan.url : url;
  const headers = plan ? plan.headers : null;
  if (plan) {
    parsed = new URL(plan.authenticated ? url : plan.url);
    if (!plan.authenticated) input.value = plan.url;
  }

  const fileName = hdf5FileNameFromUrl(parsed);

  loadBtn.disabled = true;
  loadBtn.textContent = 'Loading…';

  try {
    showFileLoadTicker(0, 1, fileName);

    await ingestHdf5FromUrl(target, 'loadFromUrl', (read, total) => {
      setFileLoadProgress(total ? read / total : null,
                          total
                            ? `${fileName} — ${kvotFormatBytes(read)} of ${kvotFormatBytes(total)}`
                            : `${fileName} — ${kvotFormatBytes(read)}`);
    }, headers);

    await showOpenedFiles('loadFromUrl');
    closeUrlDialog();
    kvotTrace('[loadFromUrl] Loaded', fileName, 'from', target);
  } catch (err) {
    hideFileLoadTicker();
    console.error('[loadFromUrl] Error loading from URL', target, err);
    errorEl.textContent = `Failed to load: ${explainUrlFailure(err, plan)}`;
    errorEl.style.display = '';
    // A rejected or missing token is the one failure worth pointing at the
    // field that causes it.
    if (/\b(401|403|404)\b/.test(err.message) && document.getElementById('urlAuth')) {
      document.getElementById('urlAuth').open = true;
    }
  } finally {
    loadBtn.disabled = false;
    loadBtn.textContent = 'Load';
  }
}

// ── Sample Data dialog ──────────────────────────────────────────────

/** Open the sample-data picker dialog, fetching the manifest. */
async function openSampleDataDialog() {
  const dialog  = document.getElementById('sampleDataDialog');
  const listEl  = document.getElementById('sampleDataList');
  const errorEl = document.getElementById('sampleDataError');
  if (!dialog) return;

  errorEl.style.display = 'none';
  errorEl.textContent = '';
  listEl.innerHTML = '';
  dialog.style.display = '';
  // Nothing to load until the manifest says there is. The button is enabled
  // again below, per file listed.
  setSampleDataLoadEnabled(false);

  try {
    /*
      A manifest that is not there means the same thing as an empty one: no
      samples are published at the moment. The site is served from a
      repository the files can be taken out of -- they were, so as not to
      publish them -- and a reader who opens this should be told there are
      none, not shown "HTTP 404" as though the page were broken. Any other
      failure (a manifest that is not JSON, a network that is down) is still
      reported, because those are faults.
    */
    const resp = await fetch('./rb/data/files.json');
    if (resp.status === 404) {
      listEl.innerHTML = '<div class="sample-data-empty">No sample files available.</div>';
      return;
    }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const files = await resp.json();

    if (!Array.isArray(files) || files.length === 0) {
      listEl.innerHTML = '<div class="sample-data-empty">No sample files available.</div>';
      return;
    }

    setSampleDataLoadEnabled(true);
    files.forEach(name => {
      const alreadyLoaded = !!loadedFiles[name];
      const item = document.createElement('div');
      item.className = 'sample-data-item';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.id = 'sd_' + name;
      cb.value = name;
      if (alreadyLoaded) cb.disabled = true;

      const lbl = document.createElement('label');
      lbl.htmlFor = cb.id;
      lbl.textContent = name + (alreadyLoaded ? ' (loaded)' : '');

      item.appendChild(cb);
      item.appendChild(lbl);
      listEl.appendChild(item);
    });
  } catch (err) {
    errorEl.textContent = 'Could not load sample file list: ' + err.message;
    errorEl.style.display = '';
  }
}

/**
 * Enable or disable the dialog's Load button.
 *
 * With no files listed there is nothing to select, and a live button whose
 * only answer is "Select at least one file" is a dead end.
 */
function setSampleDataLoadEnabled(on) {
  const btn = document.getElementById('sampleDataLoadBtn');
  if (!btn) return;
  btn.disabled = !on;
  btn.title = on ? '' : 'There are no sample files to load';
}

/** Close the sample-data dialog. */
function closeSampleDataDialog() {
  const dialog = document.getElementById('sampleDataDialog');
  if (dialog) dialog.style.display = 'none';
}

// ── VS Code extension dialog ────────────────────────────────────────

/** Where rb-vscode/release.mjs puts the latest package of the extension, and what it says of it. */
const VSCODE_RELEASE_DIR = './rb-vscode/dist/';

/**
 * Open the dialog that hands out the VS Code extension. What is on offer is
 * read from rb-vscode/dist/latest.json each time, so a release needs no
 * change to the page. A note that is not there means nothing is published,
 * which is said as that; anything else that goes wrong is reported.
 */
async function openVscodeDialog() {
  const dialog = document.getElementById('vscodeDialog');
  if (!dialog) return;
  const release = document.getElementById('vscodeRelease');
  const errorEl = document.getElementById('vscodeError');
  const link = document.getElementById('vscodeDownload');
  const cli = document.getElementById('vscodeCli');
  errorEl.style.display = 'none';
  errorEl.textContent = '';
  link.style.display = 'none';
  release.textContent = 'Looking for the latest version…';
  dialog.style.display = '';
  try {
    const resp = await fetch(VSCODE_RELEASE_DIR + 'latest.json', { cache: 'no-cache' });
    if (resp.status === 404) {
      release.textContent = 'No version of the extension is published at the moment.';
      return;
    }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const latest = await resp.json();
    const version = String((latest && latest.version) || '');
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('the release note names no version');
    // Saved under a name that says the version; the query keeps a cached older copy from being handed out.
    const saveAs = `hdf5-browser-${version}.vsix`;
    link.href = `${VSCODE_RELEASE_DIR}hdf5-browser.vsix?v=${version}`;
    link.setAttribute('download', saveAs);
    link.style.display = '';
    cli.textContent = `code --install-extension ${saveAs}`;
    const parts = [`Version ${version}`];
    if (Number(latest.bytes) > 0) parts.push(`${(Number(latest.bytes) / 1048576).toFixed(1)} MB`);
    const released = latest.released ? new Date(latest.released) : null;
    if (released && !isNaN(released)) parts.push(`released ${released.toISOString().slice(0, 10)}`);
    const needs = /^\^?(\d+\.\d+)/.exec(String(latest.vscode || ''));
    if (needs) parts.push(`for VS Code ${needs[1]} or later`);
    release.textContent = parts.join(', ');
  } catch (err) {
    release.textContent = '';
    errorEl.textContent = 'Could not find the latest version: ' + err.message;
    errorEl.style.display = '';
  }
}

/** Close the VS Code extension dialog. */
function closeVscodeDialog() {
  const dialog = document.getElementById('vscodeDialog');
  if (dialog) dialog.style.display = 'none';
}

/** Load the files the user checked in the sample-data dialog. */
async function loadSelectedSampleData() {
  const listEl  = document.getElementById('sampleDataList');
  const errorEl = document.getElementById('sampleDataError');
  const loadBtn = document.getElementById('sampleDataLoadBtn');

  const checked = Array.from(listEl.querySelectorAll('input[type="checkbox"]:checked'))
                       .map(cb => cb.value);

  if (checked.length === 0) {
    errorEl.textContent = 'Select at least one file.';
    errorEl.style.display = '';
    return;
  }

  errorEl.style.display = 'none';
  loadBtn.disabled = true;
  loadBtn.textContent = 'Loading…';

  try {
    showFileLoadTicker(0, checked.length, 'Starting…');
    await waitForH5Wasm();

    for (let i = 0; i < checked.length; i++) {
      const fileName = checked[i];
      updateFileLoadTicker(i, checked.length, fileName);

      const resp = await fetch('./rb/data/' + encodeURIComponent(fileName));
      if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${fileName}`);
      const buffer = await resp.arrayBuffer();

      await ingestFileBuffer(fileName, buffer, 'loadSelectedSampleData');
    }

    await showOpenedFiles('loadSelectedSampleData', checked.length);
    closeSampleDataDialog();
  } catch (err) {
    hideFileLoadTicker();
    errorEl.textContent = 'Failed to load: ' + err.message;
    errorEl.style.display = '';
  } finally {
    // Only back on if there is still something listed to load.
    setSampleDataLoadEnabled(!!listEl.querySelector('input[type="checkbox"]'));
    loadBtn.textContent = 'Load Selected';
  }
}

// The dialogs' ways out, and the keys of the URL dialog's address box
document.addEventListener('DOMContentLoaded', () => {
  const urlInput = document.getElementById('urlInput');
  if (urlInput) {
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); loadFromUrl(); }
      if (e.key === 'Escape') { e.preventDefault(); closeUrlDialog(); }
    });
  }

  // A dialog closes by a click on the page behind it, and by Escape wherever
  // the focus is -- but for the URL dialog, which takes the key in its
  // address box alone (above).
  const dismissible = (id, close, byEscape = true) => {
    const dialog = document.getElementById(id);
    if (!dialog) return;
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) close();
    });
    if (!byEscape) return;
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dialog.style.display !== 'none') {
        e.preventDefault();
        close();
      }
    });
  };
  dismissible('urlDialog', () => closeUrlDialog(), false);
  dismissible('sampleDataDialog', () => closeSampleDataDialog());
  dismissible('vscodeDialog', () => closeVscodeDialog());
  dismissible('pythonDialog', () => closePythonDialog());

  // Populate chart preset dropdown from localStorage / defaults
  populatePresetDropdown();
  // The presets window takes its own keys, Escape among them, when it opens
  // (rb-chart-presets.js): it floats over the page and blocks nothing, so
  // it answers only keys typed in it.
});


/**
 * File input change handler.
 * Processes selected HDF5 files, loads them via h5wasm,
 * and adds them to the file tabs for viewing.
 * 
 * @listens change
 */
document.getElementById('fileInput').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (files.length === 0) return;

  showFileLoadTicker(0, files.length, 'Starting…');

  try {
    await waitForH5Wasm();

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      updateFileLoadTicker(i, files.length, file.name);
      try {
        // A file that is written out as HDF5 in memory is read whole
        // (isConvertedOnOpening, rb-file.js).
        if (!isConvertedOnOpening(file.name) && wantsLazyFile(file)) {
          // Read from disk as it is looked at, in a worker, whatever its
          // size: see rb-lazy.js. The limit below is for reading it whole.
          await ingestHdf5Lazy(file, 'fileInput:load');
          continue;
        }
        /*
          Checked before the read, not after. An HDF5 result set is read into
          memory whole and then copied into the h5wasm filesystem, so an
          oversized file costs twice its own size and gave no signal at all
          beyond a tab that stopped responding.
        */
        const size = kvotFileTooLarge(file, KVOT_FILE_SIZE_LIMITS.dataset);
        if (size.tooLarge) throw new Error(size.reason);

        const buffer = await file.arrayBuffer();
        await ingestFileBuffer(file.name, buffer, 'fileInput:load');
      } catch (err) {
        /*
          Report and carry on to the next file. This used to raise a modal,
          which halted a multi-file drop until the user dismissed it — once per
          bad file — and then continued regardless of what they clicked.
        */
        reportFailure('fileInput:load', err, { userMessage: `Could not load ${file.name}.` });
      }
    }

    await showOpenedFiles('fileInput:load', files.length);
  } catch (err) {
    hideFileLoadTicker();
    reportFailure('fileInput:handler', err, { userMessage: 'Adding files failed.' });
  }

  e.target.value = '';
});

/**
 * Search input handler with 200ms debouncing.
 * Filters the tree view to show only matching items.
 * Shows/hides the clear button based on input state.
 * 
 * @listens input
 */
document.getElementById('treeSearch').addEventListener('input', (e) => {
  const searchTerm = e.target.value;
  const clearBtn = document.getElementById('clearSearch');
  
  if (searchTerm) {
    clearBtn.classList.add('visible');
  } else {
    clearBtn.classList.remove('visible');
  }
  
  // Debounce the search
  if (searchTimeout) {
    clearTimeout(searchTimeout);
  }
  
  searchTimeout = setTimeout(() => {
    filterTree(searchTerm);
  }, 200);
});

/**
 * Clear search button handler.
 * Resets search input, removes filter, and refocuses the input.
 * 
 * @listens click
 */
document.getElementById('clearSearch').addEventListener('click', () => {
  const searchInput = document.getElementById('treeSearch');
  searchInput.value = '';
  document.getElementById('clearSearch').classList.remove('visible');
  filterTree('');
  searchInput.focus();
});

/**
 * Keyboard shortcut: Escape key clears the search input.
 * Provides quick way to reset the tree filter.
 * 
 * @listens keydown
 */
document.getElementById('treeSearch').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.getElementById('clearSearch').click();
  }
});

/**
 * Responsive chart resizing using ResizeObserver.
 * Automatically resizes the Plotly chart when its container changes size.
 * Debounced to 100ms to prevent excessive resize operations.
 */
const plotlyChart = document.getElementById('plotlyChart');
let resizeTimeout;
const resizeObserver = new ResizeObserver(entries => {
  if (resizeTimeout) {
    clearTimeout(resizeTimeout);
  }
  resizeTimeout = setTimeout(() => {
    for (const entry of entries) {
      if (entry.target === plotlyChart && plotlyChart.data) {
        Plotly.Plots.resize(plotlyChart);
      }
    }
  }, 100);
});

if (plotlyChart) {
  resizeObserver.observe(plotlyChart);
}
