/* ==========================================================================
   THE TREE'S MENU: THE SELECTION TO STATISTICS, OR TO A FILE

   Right-click a row of the tree for what can be done with the selection:
   send it to the User Interface for statsmodels (smui.html) for analysis,
   or save it as an HDF5 file. A row outside the selection is selected
   first, as a click would select it.

   Both package the selection as one HDF5 file, written with h5wasm:
     * each selected dataset at its own path, a group's datasets beneath
       it, with their attributes and those of the groups above them; under
       a group per file when the selection spans files
     * the file's /time, made the dimension scale of every series of the
       selection (one /time when the files share their times), which is
       what makes it a series' first column in smui; a series below a
       top-level group with times of its own (/time_<group>, rb-hdf5.js
       timePathFor) has those as its scale, under their name
     * values drawn from each distribution of the selection (a pdf
       attribute) under /samples, by the dataset's name (as much of its
       path as tells two apart, and its file when two files give the same:
       kd (run 2)): n values for a parameter, n rows with a column per
       point for a lookup table. 1000, the number the histogram draws, are
       the values the histogram shows when it shows them; any other number
       is drawn anew. A distribution of type raw is its dataset's values,
       which go as they are.
     * a lookup table (a pdf per point, and an index) says lookup_table,
       which makes its index the times beside it in smui
   The file is named after the row right-clicked (run kd.h5), or is the
   selection (run selection.h5); smui names its tables after it.
   smui opens it as it opens any HDF5 file (smui-hdf5-read.js): the series
   with their times, a probabilistic run's realisations a row each, the
   samples side by side in one table.

   Sending is rb-handoff.js's handoff the other way round. smui.html is
   opened with #handoff=<this origin>, says 'smui-ready' when it is
   listening, and the file goes across as a transferred ArrayBuffer. The
   tab is opened in the click (a pop-up needs the gesture) under a name,
   so the next send goes to the same tab while it is open, and the tables
   of two sends meet there. In VS Code there is no smui to send to: the
   menu saves.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** The workbench, beside this page on the site. */
const RB_SMUI_PAGE = 'smui.html';
/** The tab's name: a second send finds the first one's tab by it. */
const RB_SMUI_WINDOW = 'kvot-smui';
/** How long the tab may take to say it is listening (smui opens a file without its Python engine). */
const RB_SMUI_READY_MS = 45000;
/** Values drawn from a distribution: as many as the histogram draws, and the most offered. */
const RB_SAMPLE_DEFAULT = 1000;
const RB_SAMPLE_MAX = 1000000;
/** One package holds at most this many datasets, and this many values in all. */
const RB_PACKAGE_MAX_DATASETS = 50000;
const RB_PACKAGE_MAX_VALUES = 250e6;
/** Attributes that are a dimension scale's own bookkeeping: the package makes its own. */
const RB_PACKAGE_SKIP_ATTRS = new Set(['DIMENSION_LIST', 'REFERENCE_LIST', 'CLASS', 'NAME', '_Netcdf4Dimid', '_Netcdf4Coordinates']);
/** What says how numbers are packed, which those of a package are not (rbValuesOf). */
const RB_PACKING_ATTRS = new Set(['scale_factor', 'add_offset', '_FillValue', 'missing_value', '_Unsigned']);

/** Whether the page runs in the VS Code extension, where there is no smui.html to send to. */
function rbInVsCode() {
  return typeof window.KvotVscodeHost !== 'undefined';
}

/* ── what is selected ───────────────────────────────────────────────────── */

/**
 * The selection as a 'selection:changed' payload, or null when there is
 * none. A group is told by what its path is: rb keeps its group flag
 * (selectedIsRadionuclidesGroup) only for a group that draws a chart.
 */
function rbSelectionPayload() {
  if (multiSelectMode && selectedDatasets.length) return { mode: 'multi', items: selectedDatasets.slice() };
  if (selectedGroups.length > 1) return { mode: 'groups', items: selectedGroups.slice() };
  if (!selectedDatasetPath) return null;
  const files = getEffectiveFiles();
  const node = files.length ? FileService.get(loadedFiles[files[0]], selectedDatasetPath) : null;
  const isGroup = node ? node.type === 'Group' : (selectedIsRadionuclidesGroup || !selectedDatasets.length);
  return { mode: isGroup ? 'group' : 'single', path: selectedDatasetPath };
}

/** Whether a tree row is part of the selection. */
function rbRowIsSelected(row) {
  return selectionHasRow(row.getAttribute('data-path'), row.getAttribute('data-file'), row.classList.contains('group'));
}

/** Select a row as a plain click selects it. */
function rbSelectRow(row) {
  selectTreeRow(row);
}

/** What the menu's first line says: the selection in a few words. */
function rbSelectionLabel(payload) {
  const last = (p) => (p === '/' ? 'the whole file' : String(p).split('/').pop());
  if (payload.mode === 'multi') return `${payload.items.length} datasets`;
  if (payload.mode === 'groups') return `${payload.items.length} groups`;
  if (payload.mode === 'group') return payload.path === '/' ? 'the whole file' : `${last(payload.path)} (a group)`;
  return last(payload.path);
}

/* ── the menu ───────────────────────────────────────────────────────────── */

/** Close the tree's menu (the page's one menu at a point: rb-utils.js). */
function closeTreeMenu(returnFocus = false) {
  closeMenuAt(returnFocus);
}

/**
 * The menu at a point, for a selection: a line naming it, then what can
 * be done with it. Arrow keys move, Enter chooses, Escape closes.
 *
 * @param {Object} payload - The selection (rbSelectionPayload)
 * @param {number} x
 * @param {number} y
 * @param {HTMLElement} row - The row it was opened on
 */
function openTreeMenu(payload, x, y, row) {
  const items = [];
  if (!rbInVsCode()) {
    items.push({ text: 'Send to User Interface for statsmodels', title: 'Open the selection in smui.html as tables, for statistics',
                 action: () => rbChooseSend(payload, 'smui') });
  }
  items.push({ text: 'Save as HDF5…', title: 'Save the selection as an HDF5 file, with values drawn from its distributions',
               action: () => rbChooseSend(payload, 'save') });
  // What is about the row itself, not the selection it is part of
  if (row && row.isConnected) {
    const path = row.getAttribute('data-path');
    items.push(null);
    const offer = compareOffer(row);
    if (offer) items.push({ text: offer.text, title: offer.title, action: () => { openComparison(offer.sides); } });
    items.push({ text: 'Copy the path', action: () => { copyAndSay(path, 'The path'); } });
    const link = linkTo(selectionNow());
    if (link) items.push({ text: 'Copy a link to this', title: 'A link that opens this page with the file, and this selected in it', action: () => { copyAndSay(link, 'The link'); } });
    if (row.classList.contains('group') && row.querySelector('.tree-toggle:not(.no-toggle)')) {
      items.push({ text: 'Open every group below', action: () => { openGroupsBelow(row); } });
      items.push({ text: 'Close every group below', action: () => { closeGroupsBelow(row); } });
    }
  }
  const tree = document.getElementById('tree');
  openMenuAt({
    label: `The selection: ${rbSelectionLabel(payload)}`, head: rbSelectionLabel(payload),
    items, x, y, back: tree, over: tree,
  });
}

(function installTreeContextMenu() {
  const tree = document.getElementById('tree');
  if (!tree) return;
  tree.addEventListener('contextmenu', (event) => {
    // From the keyboard the browser asks the tree itself, with no button
    // pressed: the cursor's row (rb-keys.js), and no pointer to open it at.
    // A right-click beside the rows asks the tree too, and gets no menu.
    const byKeys = event.target === tree && event.button !== 2;
    const row = byKeys ? tree.querySelector('.tree-item.tree-cursor') : event.target.closest('.tree-item');
    if (!row || !tree.contains(row) || !row.getAttribute('data-path')) return;
    if (!row.classList.contains('group') && !row.classList.contains('dataset')) return;
    event.preventDefault();
    if (!rbRowIsSelected(row)) rbSelectRow(row);
    const payload = rbSelectionPayload();
    if (!payload) return;
    let x = byKeys ? 0 : event.clientX, y = byKeys ? 0 : event.clientY;
    // (from the keyboard there is no pointer: under the row)
    if (!x && !y) { const r = row.getBoundingClientRect(); x = r.left + 24; y = r.bottom; }
    openTreeMenu(payload, x, y, row);
  });
})();

/* ── what a send holds ──────────────────────────────────────────────────── */

/**
 * The datasets of a selection, file by file, and what is to be fetched before
 * they are known (a lazy file's groups; rbPlanFetched). A group stands for
 * every dataset beneath it; what cannot be read is `skipped`. In words a
 * thing is `called` by its path, and by its file's name where there are several.
 *
 * @returns {{items: Array, fetch: Array, draws: number, shown: number, values: number, skipped: string[], label: string,
 *   called: function(string, string): string}}
 */
function rbPlanPackage(payload) {
  const items = [];
  const seen = new Set();
  const fetch = [];
  const skipped = [];
  const targets = rbSelectionTargets(payload);
  const several = new Set(targets.map(t => t.fileKey)).size > 1;
  const called = (fileKey, path) => (several ? `${path} in ${fileKey}` : path);
  for (const { fileKey, path, isGroup } of targets) {
    const file = loadedFiles[fileKey];
    if (!file || !path) continue;
    const lazy = lazyStateOf(file);
    const above = rbLazyDirname(path);
    // (of a lazy file nothing is known before the group it is in is here)
    const { paths, missing, cut } = lazy && !lazy.groups.has(above) && !lazy.notGroups.has(above) ? { paths: [], missing: [above], cut: [] }
      : isGroup ? rbDatasetsUnder(file, path) : { paths: [path], missing: [], cut: [] };
    if (missing.length && paths.length <= RB_PACKAGE_MAX_DATASETS) { fetch.push({ lazy, groups: missing }); continue; }
    for (const [p, why] of cut) skipped.push(`${called(fileKey, p)}: ${why}`);
    for (const p of paths) {
      const key = `${fileKey}\u0000${p}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const node = FileService.get(file, p);
      if (node && node.type === 'Damaged') skipped.push(`${called(fileKey, p)}: it cannot be read, the file is damaged there`);
      if (!node || node.type !== 'Dataset') continue;
      items.push({ fileKey, path: p, node, called: called(fileKey, p) });
    }
  }
  let draws = 0, shown = 0, values = 0;
  for (const it of items) {
    const shape = Array.isArray(it.node.shape) ? it.node.shape.map(Number) : [];
    values += shape.reduce((a, d) => a * d, 1);
    const specs = rbPdfSpecs(it.node);
    if (!specs) continue;
    specs.list.forEach((spec, i) => {
      if (!spec || rbIsRaw(spec)) return;
      draws++;
      if (rbShownSamples(it.path, it.fileKey, specs.lookup ? i : null)) shown++;
    });
  }
  // what the package is called after: the dataset or group right-clicked
  const one = (payload.mode === 'single' || payload.mode === 'group') && payload.path !== '/';
  const label = one ? String(payload.path).split('/').pop().replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').trim().slice(0, 60) : '';
  return { items, fetch, draws, shown, values, skipped: [...new Set(skipped)], label: label || 'selection', called };
}

/**
 * What is beneath a group: `paths`, of every dataset in the file's order, and
 * of what is damaged; `missing`, the groups of a lazy file that are not here
 * yet, and so not gone into; `cut`, [path, why] of each group whose names
 * HDF5 cannot list to their end.
 */
function rbDatasetsUnder(file, path) {
  const paths = [], missing = [], cut = [];
  const lazy = lazyStateOf(file);
  const walk = (p, above) => {
    if (paths.length > RB_PACKAGE_MAX_DATASETS) return;
    const node = FileService.get(file, p);
    if (!node) return;
    if (node.type === 'Dataset' || node.type === 'Damaged') { paths.push(p); return; }
    const into = node.type !== 'Group' ? null : above ? walkInto(node, p, above) : [p];
    if (!into) return;
    if (lazy && !lazy.groups.has(p)) { if (!lazy.notGroups.has(p)) missing.push(p); return; }
    let keys = [];
    try { keys = Array.from(node.keys()); } catch (_) { return; }
    if (node.unlisted) cut.push([p, `not all that it holds can be listed, ${whyUnread(node.unlisted)}`]);
    for (const k of keys) walk(p === '/' ? `/${k}` : `${p}/${k}`, into);
  };
  walk(path, null);
  return { paths, missing, cut };
}

/** The plan of a selection once every group of a lazy file that it needs is here: they are fetched a level at a time. */
async function rbPlanFetched(payload) {
  for (;;) {
    const plan = rbPlanPackage(payload);
    if (!plan.fetch.length) return plan;
    for (const { lazy, groups } of plan.fetch) {
      if (lazy.closed) throw new Error(`${lazy.name} has been closed`);
      for (const g of groups) await lazy.ensureGroup(g);
    }
  }
}

/** A dataset's distributions: { list, lookup }, a spec per point of a lookup table; null without one. */
function rbPdfSpecs(node) {
  let pdf = getAttr(node, 'pdf');
  if (pdf == null) return null;
  if (typeof pdf === 'string') {
    try { pdf = PDFSampler.parsePdf(pdf); } catch (_) { return { list: [], lookup: false, unread: true }; }
  }
  if (Array.isArray(pdf)) return { list: pdf.map(s => (s && typeof s === 'object' && s.type ? s : null)), lookup: true };
  if (pdf && typeof pdf === 'object' && pdf.type) return { list: [pdf], lookup: false };
  return { list: [], lookup: false, unread: true };
}

const rbIsRaw = (spec) => String(spec.type).toLowerCase() === 'raw';

/**
 * The values the histogram shows for a dataset's distribution (a lookup
 * table's point), when it shows them: the histogram draws 1000.
 */
function rbShownSamples(path, fileKey, point) {
  const data = currentPdfHistogram ? currentPdfHistogramData : null;
  if (!data) return null;
  const entries = data.type === 'single' ? [data] : (data.entries || []);
  const files = getEnabledFiles();
  for (const e of entries) {
    const s = e.source;
    if (!s || s.path !== path) continue;
    if ((s.point ?? null) !== point) continue;
    if ((s.fileKey || null) !== (fileKey || null) && !(files.length === 1 && (!s.fileKey || !fileKey))) continue;
    if (!e.spec || rbIsRaw(e.spec) || !e.samples || e.samples.length !== RB_SAMPLE_DEFAULT) continue;
    return Float64Array.from(e.samples, PDFSampler.toNumber);
  }
  return null;
}

/* ── asking how many values ─────────────────────────────────────────────── */

/**
 * Before a send: how many values to draw from each distribution of the
 * selection (only when it has any), or, for a lazy file, that it is to go.
 * onOk(n) runs in the OK button's click, which is the gesture the new tab
 * needs.
 */
function rbAskSampleSize(plan, how, onOk) {
  const overlay = document.createElement('div');
  overlay.className = 'url-dialog-overlay rb-ask rb-sample-ask';
  const dialog = document.createElement('div');
  dialog.className = 'url-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  const heading = document.createElement('h3');
  const verb = how === 'smui' ? 'Send' : 'Save';
  heading.textContent = plan.draws ? 'Values from the distributions' : `${verb} the selection`;
  dialog.setAttribute('aria-label', heading.textContent);
  dialog.appendChild(heading);
  const p = document.createElement('p');
  const n = plan.items.length;
  const d = plan.draws;
  const what = n === 1 ? 'One dataset' : `${n.toLocaleString('en-US')} datasets`;
  const has = d === 1 ? (n === 1 ? ' with a distribution' : ', one with a distribution') : ` with ${d.toLocaleString('en-US')} distributions`;
  p.textContent = d
    ? `${what}${has}. How many values should be drawn from ${d === 1 ? 'it' : 'each'}? Each distribution's values become a column, a row per value.`
    : `${what}, ${verb === 'Send' ? 'to the User Interface for statsmodels' : 'as an HDF5 file'}.`;
  dialog.appendChild(p);

  let radios = [];
  let other = null;
  if (plan.draws) {
    const list = document.createElement('div');
    list.className = 'sample-data-list rb-ask-choices rb-sample-choices';
    list.setAttribute('role', 'radiogroup');
    list.setAttribute('aria-label', 'Values from each distribution');
    const shownText = plan.shown === plan.draws ? 'the values the histogram shows'
      : plan.shown ? `the histogram's where it shows them, the rest drawn anew` : 'drawn anew, as many as the histogram draws';
    const row = (value, text, detail) => {
      const label = document.createElement('label');
      label.className = 'sample-data-item';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'rb-sample-size';
      radio.value = String(value);
      const words = document.createElement('span');
      words.className = 'rb-ask-choice';
      words.textContent = text;
      if (detail) {
        const small = document.createElement('span');
        small.className = 'rb-ask-detail';
        small.textContent = detail;
        words.appendChild(small);
      }
      label.append(radio, words);
      list.appendChild(label);
      radios.push(radio);
      return label;
    };
    row(RB_SAMPLE_DEFAULT, '1,000', shownText);
    for (const k of [10000, 100000, 1000000]) row(k, k.toLocaleString('en-US'), 'drawn anew');
    const otherRow = row('other', 'Another number', `from 2 to ${RB_SAMPLE_MAX.toLocaleString('en-US')}, drawn anew`);
    other = document.createElement('input');
    other.type = 'text';
    other.inputMode = 'numeric';
    other.className = 'url-input rb-sample-other';
    other.setAttribute('aria-label', 'Another number of values');
    other.placeholder = '25000';
    otherRow.querySelector('.rb-ask-choice').appendChild(other);
    other.addEventListener('focus', () => { radios[radios.length - 1].checked = true; });
    radios[0].checked = true;
    dialog.appendChild(list);
  }
  const error = document.createElement('div');
  error.className = 'url-error';
  error.setAttribute('role', 'alert');
  dialog.appendChild(error);
  const { buttons, cancel, ok } = rbDialogButtons(verb);
  dialog.appendChild(buttons);
  overlay.appendChild(dialog);

  const before = keyboardHolder();
  const finish = () => {
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
    if (before && before.isConnected && typeof before.focus === 'function') before.focus();
  };
  const go = () => {
    let count = RB_SAMPLE_DEFAULT;
    if (plan.draws) {
      const picked = radios.find(r => r.checked);
      if (picked && picked.value === 'other') {
        const t = other.value.replace(/[\s,_]/g, '');
        count = /^\d+$/.test(t) ? Number(t) : NaN;
        if (!(count >= 2 && count <= RB_SAMPLE_MAX)) {
          error.textContent = `A whole number from 2 to ${RB_SAMPLE_MAX.toLocaleString('en-US')}.`;
          other.focus();
          return;
        }
      } else if (picked) count = Number(picked.value);
    }
    finish();
    onOk(count);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); }
    else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); e.stopPropagation(); go(); }
  };
  cancel.addEventListener('click', finish);
  ok.addEventListener('click', go);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) finish(); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(overlay);
  (radios[0] || ok).focus();
}

/**
 * A menu choice: Send or Save. A selection with distributions asks how
 * many values first; one in a lazy file fetches what it needs, and a send
 * then asks to go on (the new tab needs a click). Anything else goes at
 * once: the tab opens in this very click.
 */
function rbChooseSend(payload, how) {
  const plan = rbPlanPackage(payload);
  if (plan.fetch.length) {
    setFileLoadProgress(null, 'Reading the selection…');
    rbPlanFetched(payload).then((whole) => {
      hideFileLoadTicker();
      if (rbRefused(whole)) return;
      if (whole.draws || how === 'smui') rbAskSampleSize(whole, how, (n) => rbSend(whole, how, n));
      else rbSend(whole, how, RB_SAMPLE_DEFAULT);
    }, (e) => {
      hideFileLoadTicker();
      reportFailure('rbChooseSend', e, { told: `The selection could not be read. ${whyFailed(e)}` });
    });
    return;
  }
  if (rbRefused(plan)) return;
  if (plan.draws) rbAskSampleSize(plan, how, (n) => rbSend(plan, how, n));
  else rbSend(plan, how, RB_SAMPLE_DEFAULT);
}

/** Whether a plan has nothing to send, or too much; said if so. */
function rbRefused(plan) {
  if (!plan.items.length) {
    notifyUser(plan.skipped.length ? 'Nothing in the selection can be read: the file is damaged there.' : 'There is no dataset in the selection to send.');
    return true;
  }
  if (plan.items.length > RB_PACKAGE_MAX_DATASETS || plan.values > RB_PACKAGE_MAX_VALUES) {
    notifyUser(`The selection is too large to send: ${plan.items.length.toLocaleString('en-US')} datasets, ${Math.round(plan.values).toLocaleString('en-US')} values. Select less of it.`);
    return true;
  }
  return false;
}

/**
 * Package the selection and send it to smui (the tab opened now, in the
 * click) or save it.
 */
function rbSend(plan, how, n) {
  const tab = how === 'smui' ? rbOpenSmuiTab() : null;
  if (how === 'smui' && !tab) {
    notifyUser('The browser did not let this page open a new tab: allow pop-ups for this site, then send again.');
    return;
  }
  (async () => {
    try {
      setFileLoadProgress(0, 'Packaging the selection…');
      const pack = await rbBuildPackage(plan, n, (done, total) => {
        setFileLoadProgress(total ? done / total : null, `Packaging the selection: ${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} datasets`);
        if (tab) tab.progress(`The Data Browser is packaging its selection: ${done} of ${total} datasets`);
      });
      const out = pack.notes.length;
      const without = !out ? '' : ` Left out: ${pack.notes[0]}${out > 1 ? `; and ${(out - 1).toLocaleString('en-US')} more, named in the file’s description` : ''}.`;
      if (how === 'save') {
        hideFileLoadTicker();
        rbDownload(pack.buffer, pack.name);
        if (without) notifyUser(`The selection is saved.${without}`);
        return;
      }
      setFileLoadProgress(null, 'Sending to the User Interface for statsmodels…');
      const tables = await tab.send(pack.name, pack.buffer);
      hideFileLoadTicker();
      notifyUser((tables.length && tables.length <= 3
        ? `Sent to the User Interface for statsmodels: ${tables.join(', ')}.`
        : `Sent to the User Interface for statsmodels${tables.length ? `: ${tables.length} tables` : ''}.`) + without, { tone: without ? 'info' : 'success' });
    } catch (e) {
      hideFileLoadTicker();
      if (tab) tab.close();
      reportFailure('rbSend', e, { told: `The selection could not be ${how === 'smui' ? 'sent' : 'saved'}. ${whyFailed(e)}` });
    }
  })();
}

function rbDownload(buffer, name) {
  saveFileAs(new Blob([buffer], { type: 'application/x-hdf5' }), name);
}

/* ── the package ────────────────────────────────────────────────────────── */

/** An attribute's value as the package keeps it: text, a number, or a list of either. */
function rbPlainAttr(v) {
  if (v == null) return null;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return v.length > 100000 ? v.slice(0, 100000) : v;
  if (ArrayBuffer.isView(v)) return Array.from(v, PDFSampler.toNumber).filter(x => typeof x === 'number');
  if (Array.isArray(v)) {
    const out = v.map(x => (typeof x === 'bigint' ? Number(x) : x));
    return out.every(x => typeof x === 'number' || typeof x === 'string') ? out : null;
  }
  return null;
}

/** An object's attributes, as the package keeps them; those that cannot be read are left out, and named in `notes` as those of what it is `called`. */
function rbAttrsOf(node, notes, called) {
  const out = {};
  const unread = [];
  const all = FileService.attrs(node, unread);
  const packed = node.type === 'Dataset' && !!packingOf(node);
  const lost = (what) => { const note = `${called}: ${what} cannot be read, the file is damaged there`; if (!notes.includes(note)) notes.push(note); };
  if (!Object.keys(all).length && unreadAttributes(node)) lost('its attributes');
  for (const [k, v] of Object.entries(all)) {
    if (RB_PACKAGE_SKIP_ATTRS.has(k) || (packed && RB_PACKING_ATTRS.has(k))) continue;
    if (unread.includes(k)) { lost(`its attribute ${k}`); continue; }
    const p = rbPlainAttr(v);
    if (p != null && !(Array.isArray(p) && !p.length)) out[k] = p;
  }
  return out;
}

/** Attributes onto an h5wasm object: text, numbers, lists of either. */
function rbSetAttrs(obj, attrs) {
  for (const [name, v] of Object.entries(attrs || {})) {
    try {
      if (typeof v === 'string') obj.create_attribute(name, v);
      else if (typeof v === 'number') obj.create_attribute(name, v, [], Number.isInteger(v) && Math.abs(v) < 2 ** 31 ? '<i' : '<d');
      else if (Array.isArray(v) && v.length) {
        if (v.every(x => typeof x === 'number')) obj.create_attribute(name, Float64Array.from(v), [v.length], '<d');
        else obj.create_attribute(name, v.map(x => (x == null ? '' : String(x))));
      }
    } catch (e) { ignoreFailure('rbSetAttrs', e); }
  }
}

/** A dataset's values as the package writes them: doubles, or texts. */
function rbValuesOf(node) {
  let v;
  try { v = datasetValues(node); } catch (e) { return { why: `it cannot be read, ${whyUnread(e)}` }; }
  const shape = Array.isArray(node.shape) ? node.shape.map(Number) : [];
  if (v === undefined || v === null) return { why: 'no values' };
  if (typeof v === 'number' || typeof v === 'bigint') return { data: Float64Array.of(Number(v)), shape };
  if (typeof v === 'string') return { data: [v], shape };
  if (ArrayBuffer.isView(v)) return { data: v instanceof Float64Array ? v : Float64Array.from(v, Number), shape };
  if (Array.isArray(v) && v.every(x => x == null || typeof x === 'string')) return { data: v.map(x => (x == null ? '' : x)), shape };
  return { why: 'a compound or nested type, which is not sent' };
}

/** A lookup table's point as a column name: a time is t=…, a name is itself. */
function rbPointName(name, label) {
  const s = String(label ?? '').trim();
  return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) ? `${name} t=${s}` : `${name} ${s}`;
}

/**
 * The values drawn for a dataset's distributions: { data, shape, attrs } for
 * /samples, or null (no distribution, or one rb does not draw from).
 */
function rbSamplesOf(item, n, notes) {
  const specs = rbPdfSpecs(item.node);
  if (!specs) return null;
  const name = item.path.split('/').pop();
  if (specs.unread || !specs.list.length) {
    notes.push(`${item.called}: its distribution is not one this page draws from`);
    return null;
  }
  const values = rbValuesOf(item.node);
  const flat = values.data && !Array.isArray(values.data) ? values.data : null;
  const attrs = { probabilistic: 'TRUE', time_dependent: 'FALSE' };
  const unit = unitOf(item.node);
  if (unit != null) attrs.unit = String(unit);
  const pdf = getAttr(item.node, 'pdf');
  if (typeof pdf === 'string') attrs.pdf = pdf;
  let drawn = 0, shown = 0;
  // a raw distribution is its dataset's values, which go as they are
  if (!specs.lookup && rbIsRaw(specs.list[0])) return null;
  if (specs.lookup && specs.list.every(sp => !sp || rbIsRaw(sp))) return null;
  const draw = (spec, point) => {
    if (n === RB_SAMPLE_DEFAULT) {
      const seen = rbShownSamples(item.path, item.fileKey, point);
      if (seen) { shown++; return seen; }
    }
    const s = generatePdfSamples(spec, n);
    if (s) drawn++;
    return s ? Float64Array.from(s) : null;
  };
  if (!specs.lookup) {
    const spec = specs.list[0];
    const data = draw(spec, null);
    if (!data) { notes.push(`${item.called}: no values could be drawn from its distribution (${spec.type})`); return null; }
    attrs.drawn = shown ? 'the 1000 values the histogram shows' : `${n} values drawn from the distribution`;
    return { data, shape: [data.length], attrs };
  }
  // a lookup table: a column per point, a row per value drawn
  const labels = pdfIndexLabels(getAttr(item.node, 'index'));
  const k = specs.list.length;
  const columns = [];
  for (let i = 0; i < k; i++) {
    const spec = specs.list[i];
    let col;
    if (!spec) col = flat && i < flat.length ? Float64Array.of(flat[i]) : Float64Array.of(NaN);
    else if (rbIsRaw(spec)) {
      // its rows are the realisations, a column per point
      const rows = flat ? Math.floor(flat.length / k) : 0;
      const from = spec.include_deterministic ? 1 : 0;
      col = new Float64Array(Math.max(0, rows - from));
      for (let r = from; r < rows; r++) col[r - from] = flat[r * k + i];
    } else col = draw(spec, i) || Float64Array.of(NaN);
    columns.push(col);
  }
  const rows = Math.max(...columns.map(c => c.length));
  const data = new Float64Array(rows * k);
  for (let i = 0; i < k; i++) {
    const c = columns[i];
    // a point without a distribution is its value in every row
    for (let r = 0; r < rows; r++) data[r * k + i] = c.length === 1 && rows > 1 && !specs.list[i] ? c[0] : (r < c.length ? c[r] : NaN);
  }
  const points = columns.map((_, i) => labels[i] ?? i + 1);
  attrs.columns = points.map(l => rbPointName(name, l));
  attrs.drawn = shown && !drawn ? 'the 1000 values the histogram shows, per point' : `${n} values drawn per point`;
  return { data, shape: [rows, k], attrs, points };
}

/** The package's tree: groups by name, datasets with a load() of their values. */
function rbTreeGroup(attrs = {}) {
  return { kind: 'group', attrs, children: new Map() };
}

function rbTreeAt(root, parts, attrsAt) {
  let at = root;
  let path = '';
  for (const part of parts) {
    path += `/${part}`;
    let next = at.children.get(part);
    if (!next || next.kind !== 'group') {
      next = rbTreeGroup(attrsAt ? attrsAt(path) : {});
      at.children.set(part, next);
    }
    at = next;
  }
  return at;
}

const rbLinkName = (s) => {
  const out = String(s ?? '').replace(/\//g, '⁄').trim();
  return out === '' || out === '.' || out === '..' ? '_' : out;
};

/**
 * The selection written as an HDF5 file: { buffer, name }.
 *
 * @param {Object} plan - From rbPlanPackage
 * @param {number} n - Values to draw from each distribution
 * @param {function(number, number): void} [onProgress]
 */
async function rbBuildPackage(plan, n, onProgress) {
  const files = [...new Set(plan.items.map(it => it.fileKey))];
  const several = files.length > 1;
  const notes = plan.skipped.slice();
  const root = rbTreeGroup();
  const timeOf = new Map();          // fileKey and a time dataset's path in it -> its path in the package, or null
  const timeKey = (fk, timePath) => `${fk}\n${timePath}`;
  const samples = [];                // [{ it, s }]: the values drawn

  // each file's times, once: its /time, and those of a top-level group that
  // has its own (timePathFor: /time_<group>, under that name); times that
  // are the same share one
  const times = [];
  for (const fk of files) {
    const file = loadedFiles[fk];
    const wanted = [...new Set(plan.items.filter(it => it.fileKey === fk && rbIsSeries(file, it)).map(it => timePathFor(file, it.path)))]
      .sort((a, b) => (a !== '/time') - (b !== '/time'));
    for (const timePath of wanted) {
      const key = timeKey(fk, timePath);
      const called = plan.called(fk, timePath);
      const t = FileService.get(file, timePath);
      const lazy = lazyStateOf(file);
      if (lazy && t && t.type === 'Dataset') await lazy.ensureValues([timePath]);
      const v = t && t.type === 'Dataset' ? rbValuesOf(t) : {};
      if (!v.data || Array.isArray(v.data) || !Array.isArray(t.shape) || t.shape.length !== 1) {
        timeOf.set(key, null);
        const why = v.why || (t && t.type === 'Damaged' ? `it cannot be read, ${whyUnread(t)}` : '');
        if (why && !plan.items.some(it => it.fileKey === fk && it.path === timePath) && !notes.some(n => n.startsWith(`${called}: `))) notes.push(`${called}: ${why}`);
        continue;
      }
      const same = times.find(x => x.data.length === v.data.length && x.data.every((y, i) => y === v.data[i]));
      if (same) { timeOf.set(key, same.path); continue; }
      const leaf = timePath.slice(1);
      const parts = several && times.some(x => x.fileKey !== fk) ? [rbLinkName(fk), leaf] : [leaf];
      const path = `/${parts.join('/')}`;
      times.push({ data: v.data, path, fileKey: fk });
      timeOf.set(key, path);
      const at = rbTreeAt(root, parts.slice(0, -1));
      at.children.set(leaf, { kind: 'dataset', attrs: rbAttrsOf(t, notes, called), shape: v.shape, load: async () => v.data, scale: 'time' });
    }
  }

  for (const it of plan.items) {
    const file = loadedFiles[it.fileKey];
    if (timeOf.get(timeKey(it.fileKey, it.path))) continue;          // its times, written above
    const prefix = several ? [rbLinkName(it.fileKey)] : [];
    const parts = it.path.split('/').filter(Boolean).map(rbLinkName);
    const groupAttrs = (p) => {
      const sourcePath = several ? p.slice(prefix[0].length + 1) || '/' : p;
      const g = sourcePath && sourcePath !== '/' ? FileService.get(file, sourcePath) : null;
      return g && g.type === 'Group' ? rbAttrsOf(g, notes, plan.called(it.fileKey, sourcePath)) : {};
    };
    const at = rbTreeAt(root, [...prefix, ...parts.slice(0, -1)], several ? (p) => (p === `/${prefix[0]}` ? { file: it.fileKey } : groupAttrs(p)) : groupAttrs);
    const leaf = parts[parts.length - 1];
    const series = rbIsSeries(file, it);
    const attrs = rbAttrsOf(it.node, notes, it.called);
    const specs = rbPdfSpecs(it.node);
    // a lookup table: a pdf per point and an index
    if (specs && specs.lookup && attrs.index != null && attrs.lookup_table == null) attrs.lookup_table = 'true';
    const node = {
      kind: 'dataset', attrs, shape: Array.isArray(it.node.shape) ? it.node.shape.map(Number) : [],
      item: it,
      scaleOf: (series && timeOf.get(timeKey(it.fileKey, timePathFor(file, it.path)))) || null,
    };
    at.children.set(leaf, node);
    // (a lookup table's samples read its values: here first, a lazy file's fetched)
    if (rbPdfSpecs(it.node)) {
      const lazy = lazyStateOf(file);
      if (lazy) await lazy.ensureValues([it.path]);
      else await rbEnsurePlugins(it.node);
    }
    const s = rbSamplesOf(it, n, notes);
    if (s) samples.push({ it, s });
  }
  const names = files.map(fileStem);
  // the values drawn, side by side under /samples, each by its name, or by
  // as much of its path as tells it apart (a.b), and its file's when the
  // same comes from two files: kd (run 2)
  let samplesAt = 'samples';
  for (let k = 2; root.children.has(samplesAt); k++) samplesAt = `samples ${k}`;     // (the file's own samples kept)
  if (samples.length) {
    const sat = rbTreeAt(root, [samplesAt]);
    const tail = (x, k) => x.words.slice(-k).join('.');
    for (const x of samples) x.words = x.it.path.split('/').filter(Boolean);
    for (const x of samples) {
      let k = 1;
      while (k < x.words.length && samples.some(y => y !== x && y.it.fileKey === x.it.fileKey && tail(y, k) === tail(x, k))) k++;
      x.name = tail(x, k);
    }
    for (const x of samples) {
      const twice = samples.some(y => y.it.fileKey !== x.it.fileKey && y.name === x.name);
      let name = rbLinkName(twice ? `${x.name} (${names[files.indexOf(x.it.fileKey)]})` : x.name);
      for (let k = 2, base = name; sat.children.has(name); k++) name = `${base} ${k}`;
      if (x.s.points) x.s.attrs.columns = x.s.points.map(l => rbPointName(name, l));
      x.s.attrs.source_path = x.it.path;
      if (several) x.s.attrs.source_file = x.it.fileKey;
      sat.children.set(name, { kind: 'dataset', attrs: x.s.attrs, shape: x.s.shape, load: async () => x.s.data });
    }
  }

  const drawnNote = plan.draws
    ? ` Values from the distributions (under /${samplesAt}): ${n === RB_SAMPLE_DEFAULT && plan.shown ? 'the 1000 the histogram shows where it shows them, the rest' : `${n.toLocaleString('en-US')} per distribution,`} independent random draws (Monte Carlo) from each one's pdf attribute, not the realisations of a run.`
    : '';
  // (said once everything is written, with what could not be)
  const rootAttrs = (written) => ({
    source: `the Data Browser (rb.html): ${files.join(', ')}`,
    created_time: rbStamp(new Date()),
    description: `${written === 1 ? 'One dataset' : `${written} datasets`} sent from the Data Browser.${drawnNote}${notes.length ? ` Left out: ${notes.slice(0, 8).join('; ')}${notes.length > 8 ? `; and ${notes.length - 8} more` : ''}.` : ''}`,
  });
  const buffer = await rbWritePackage(root, plan.items.length, onProgress, notes, rootAttrs);
  const name = (files.length > 1 ? `${plan.label} (${names[0]} and ${files.length - 1} more).h5` : `${names[0]} ${plan.label}.h5`).replace(/[\\/]/g, '_');
  return { buffer, name, notes };
}

/** A local date and time as result files write it: 2026-10-11 10:30:00. */
function rbStamp(d) {
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Whether a dataset is a series over its file's /time: time_dependent said by it or its group. */
function rbIsSeries(file, it) {
  let td = getAttr(it.node, 'time_dependent');
  if (td == null) {
    const parent = it.path.slice(0, it.path.lastIndexOf('/')) || '/';
    const g = parent !== '/' ? FileService.get(file, parent) : null;
    td = g ? getAttr(g, 'time_dependent') : null;
  }
  return td != null && isTruthyAttribute(td);
}

/**
 * The tree written with h5wasm in memory, as an assessment's run is
 * (easWriteHdf5): stopping now and then to let the page draw, a lazy
 * file's values fetched a few at a time. Scales are made, and attached to
 * the first dimension of their series, once everything is written.
 */
async function rbWritePackage(root, total, onProgress, notes, rootAttrs) {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const path = `/rb_smui_${Date.now()}_${Math.random().toString(36).slice(2, 11)}.h5`;
  let done = 0;
  let unread = 0;
  let paused = performance.now();
  const scales = [];
  const attach = [];
  try {
    const f = new File(path, 'w');
    try {
      const walk = async (into, node, at) => {
        for (const [name, child] of node.children) {
          const here = at === '/' ? `/${name}` : `${at}/${name}`;
          if (child.kind === 'group') {
            const g = into.create_group(name);
            rbSetAttrs(g, child.attrs);
            await walk(g, child, here);
            continue;
          }
          let v;
          if (child.load) v = { data: await child.load(), shape: child.shape };
          else {
            const lazy = lazyStateOf(loadedFiles[child.item.fileKey]);
            if (lazy) await lazy.ensureValues([child.item.path]);
            else await rbEnsurePlugins(child.item.node);
            v = rbValuesOf(child.item.node);
          }
          if (!v.data) { notes.push(`${child.item.called}: ${v.why}`); unread++; continue; }
          const ds = Array.isArray(v.data)
            ? into.create_dataset({ name, data: v.data, shape: v.shape.length ? v.shape : undefined })
            : into.create_dataset({ name, data: v.data, shape: v.shape, dtype: '<d' });
          rbSetAttrs(ds, child.attrs);
          if (child.scale) scales.push({ path: here, name: child.scale });
          if (child.scaleOf && v.shape.length) attach.push({ path: here, scale: child.scaleOf });
          if (!child.load) done++;
          if (performance.now() - paused > 150) {
            if (onProgress) onProgress(done, total);
            await yieldForFrame();
            paused = performance.now();
          }
        }
      };
      await walk(f, root, '/');
      for (const s of scales) {
        try { f.get(s.path).make_scale(s.name); } catch (e) { ignoreFailure('rbWritePackage', e); }
      }
      for (const a of attach) {
        try { f.get(a.path).attach_scale(0, a.scale); } catch (e) { ignoreFailure('rbWritePackage', e); }
      }
      rbSetAttrs(f, rootAttrs ? rootAttrs(total - unread) : root.attrs);
    } finally {
      f.close();
    }
    const bytes = FS.readFile(path);
    return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
  } finally {
    try { FS.unlink(path); } catch (e) { ignoreFailure('rbWritePackage', e); }
  }
}

/** The decompressors a dataset of a file in memory needs, installed before it is read. */
async function rbEnsurePlugins(node) {
  let filters = [];
  try { filters = node.filters || []; } catch (_) { return; }
  const wanted = filters.map(f => RB_PLUGIN_BY_FILTER[f.id]).filter(p => p && !_rbPluginsInstalled.has(p));
  if (wanted.length) await Promise.all(wanted.map(rbInstallPlugin));
}

/* ── the tab in smui.html ───────────────────────────────────────────────── */

/**
 * The smui tab to send to: the one sent to before when it is still open,
 * else a new one. Opened here, in the click; null when the browser
 * refused (a pop-up blocker).
 */
function rbOpenSmuiTab() {
  const url = new URL(RB_SMUI_PAGE, window.location.href);
  url.hash = `handoff=${encodeURIComponent(window.location.origin)}`;
  let win = null;
  try { win = window.open('', RB_SMUI_WINDOW); } catch (_) { win = null; }
  if (!win) return null;
  let open = false;
  try { open = /\/smui\.html$/.test(win.location.pathname) && !!win.SM; } catch (_) { open = false; }
  if (!open) {
    try { win.location.replace(url.href); } catch (_) { win.location.href = url.href; }
  }
  try { win.focus(); } catch (_) { /* the browser decides */ }
  return rbSmuiChannel(win, url.origin);
}

/**
 * Talking to the tab: asks it whether it is listening until it says so
 * ('smui-ready'; a new tab also says it unasked once it is), then sends.
 */
function rbSmuiChannel(win, origin) {
  let ready = false;
  let onReady = null;
  let settle = null;
  const listen = (ev) => {
    if (ev.source !== win || ev.origin !== origin || !ev.data || typeof ev.data !== 'object') return;
    const kind = ev.data.kvot;
    if (kind === 'smui-ready') { ready = true; if (onReady) onReady(); }
    else if (kind === 'smui-opened' && settle) settle({ ok: true, tables: Array.isArray(ev.data.tables) ? ev.data.tables.map(String) : [] });
    else if (kind === 'smui-error' && settle) settle({ ok: false, message: String(ev.data.message || '') });
  };
  window.addEventListener('message', listen);
  const ask = () => { try { win.postMessage({ kvot: 'smui-ping' }, origin); } catch (_) { /* not there yet */ } };
  const pinger = setInterval(() => { if (ready || win.closed) clearInterval(pinger); else ask(); }, 1000);
  ask();
  const close = () => { clearInterval(pinger); window.removeEventListener('message', listen); };
  return {
    close,
    progress(text) { if (ready) { try { win.postMessage({ kvot: 'smui-progress', text }, origin); } catch (_) { /* gone */ } } },
    async send(name, buffer) {
      if (!ready) {
        const came = await new Promise((resolve) => {
          const timer = setTimeout(() => { onReady = null; resolve(false); }, RB_SMUI_READY_MS);
          onReady = () => { clearTimeout(timer); onReady = null; resolve(true); };
        });
        if (!came) {
          close();
          throw new Error(win.closed ? 'the User Interface for statsmodels tab was closed' : `the User Interface for statsmodels did not answer from ${origin} (it may still be loading, or not take files from ${window.location.origin})`);
        }
      }
      // (no time limit on the answer: smui may ask its reader what to open)
      const answer = new Promise((resolve) => {
        settle = (r) => { settle = null; clearInterval(watch); resolve(r); };
        const watch = setInterval(() => { if (win.closed && settle) settle({ ok: false, message: 'the tab was closed' }); }, 1000);
      });
      win.postMessage({ kvot: 'smui-open', name, buffer }, origin, [buffer]);
      const r = await answer;
      close();
      if (!r.ok) throw new Error(r.message || 'the User Interface for statsmodels refused the file');
      return r.tables;
    },
  };
}
