/* ==========================================================================
   SKB QC SUMMARY: the page started, and its parts wired together

   The last of the page's scripts: files taken from the zone, the menu and a
   drop anywhere, the tabs and lists, and what a press on a name, a number or
   an ID does.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/* ---- Files and folders ---------------------------------------------------------------------- */
const dz = $('dropzone');
/* The zone's buttons are what chooses; a press beside them is taken for files. */
dz.addEventListener('click', (e) => { if (!e.target.closest('button, a')) chooseFiles(); });
$('folder-btn').addEventListener('click', chooseFolder);
$('choose-btn').addEventListener('click', chooseFiles);
$('example-btn').addEventListener('click', openExample);
$('add-folder-btn').addEventListener('click', chooseFolder);
$('add-files-btn').addEventListener('click', chooseFiles);
$('add-snapshot-btn').addEventListener('click', () => $('snapshot-input').click());
/* Emptied once taken, so that the same files or folder chosen again are looked at again. A folder with nothing in it is said to have nothing. */
for (const input of [$('file-input'), $('folder-input')]) input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; enqueue(() => chosenFiles(files)); });
$('again-btn').addEventListener('click', readAgain);
$('reset-btn').addEventListener('click', () => { reset(); $('folder-btn').focus({ preventScroll: true }); });
/* Stop ends the reading between two workbooks, and what was read stays. */
$('stop-btn').addEventListener('click', () => { for (const job of jobs) job.stopped = true; });
$('status-close').addEventListener('click', hideStatus);
/*
  Files and folders are taken wherever on the page they are dropped. A drop
  that missed a zone would otherwise have the browser open the file in the
  page's place, and everything read so far would go with it.
*/
let dragDepth = 0;
const carriesFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
const dragging = (on) => { if (!on) dragDepth = 0; $('app').classList.toggle('dropping', on); };
document.addEventListener('dragenter', (e) => { if (carriesFiles(e)) { dragDepth++; dragging(true); } });
document.addEventListener('dragleave', (e) => { if (carriesFiles(e) && --dragDepth <= 0) dragging(false); });
document.addEventListener('dragover', (e) => { if (carriesFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
document.addEventListener('drop', (e) => {
  if (!carriesFiles(e)) return;
  e.preventDefault(); dragging(false);
  const items = dropItems(e.dataTransfer);
  enqueue((job) => droppedFiles(items, job));
});
/* Whoever comes back from Excel is told that a workbook has been saved. */
document.addEventListener('visibilitychange', () => { if (!document.hidden) lookForNews(); });
window.addEventListener('focus', lookForNews);

/* Everything taken away, and the page as it was at first; `except` is a reading that goes on. */
function reset(except = null) {
  clearFiles(except);
  emptyFilters(); searchAll = false; filterVersion++; filterCache = null;
  for (const opened of [expanded.book, expanded.set, openCases]) opened.clear();
  Object.assign(comparing, { kind: 'earlier', a: null, b: null, aspect: '' });
  Object.assign(sortBy, { params: { key: 'place', dir: 1 }, books: { key: 'path', dir: 1 }, sets: { key: 'state', dir: 1 } });
  openCard = null; openRow = -1; cardOpener = null;
  activeTab = 'overview'; filesPart = 'books'; matrixBy = 'reviewer'; tableLimit = PAGE_SIZE; cardSeen = {}; notedView = null;
  for (const pop of document.querySelectorAll('#app [popover]')) if (pop.matches(':popover-open')) pop.hidePopover();
  $('workspace').className = '';
  $('app').classList.remove('loaded');
  $('card').hidden = true; $('card').innerHTML = '';
  $('cases').hidden = true; $('facets').innerHTML = ''; $('file-info').innerHTML = '';
  hideStatus();
  renderKept();
}

/* ---- Tabs and lists ----------------------------------------------------------------------------- */
/* A click, or the arrow keys between them. */
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('[role=tab]'); if (b) { b.focus({ preventScroll: true }); showTab(b.dataset.tab); } });
$('tabs').addEventListener('keydown', (e) => {
  const list = [...$('tabs').querySelectorAll('[role=tab]:not([hidden])')], at = list.indexOf(document.activeElement);
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 }[e.key];
  if (at < 0 || to === undefined) return;
  e.preventDefault();
  const b = list[(to + list.length) % list.length];
  b.focus({ preventScroll: true }); showTab(b.dataset.tab);
});
for (const id of ['params', 'rows', 'compare']) {
  $(`${id}-more`).addEventListener('click', () => { tableLimit += PAGE_SIZE; render(); });
  $(`${id}-all`).addEventListener('click', () => { tableLimit = Infinity; render(); });
}
$('matrix-by').addEventListener('change', (e) => { matrixBy = e.target.value; render(); });

/* The columns of the parameters: this browser remembers which. */
function drawColumns() {
  $('columns-pop').innerHTML = `<div class="qc-pop-head"><span class="qc-pop-title">Columns</span></div><ul class="qc-pop-list" role="group" aria-label="Columns">${PARAM_COLUMNS.filter((c) => !c.always && columnThere(c)).map((c) => `<li><label><input type="checkbox" value="${c.key}"${columnIsOn(c) ? ' checked' : ''}><span class="opt-text">${esc(c.label)}</span></label></li>`).join('')}</ul>`
    + '<div class="qc-pop-foot"><span></span><button type="button" class="link-btn" data-usual>The usual ones</button></div>';
}
wirePop('columns-pop', () => $('columns-btn'), drawColumns, true);
$('columns-pop').addEventListener('change', (e) => {
  if (e.target.checked) columnsOn.add(e.target.value); else columnsOn.delete(e.target.value);
  settings.set('columns', [...columnsOn]);
  render();
});
$('columns-pop').addEventListener('click', (e) => {
  if (!e.target.closest('[data-usual]')) return;
  columnsOn = new Set(PARAM_COLUMNS.filter((c) => c.on).map((c) => c.key));
  settings.set('columns', [...columnsOn]);
  for (const box of $('columns-pop').querySelectorAll('input')) box.checked = columnsOn.has(box.value);
  render();
});
/* The workbooks that gave nothing, under their number. */
wirePop('notes-pop', () => $('notes-btn') || $('file-info'), drawNotes);

/* ---- What a press does ------------------------------------------------------------------------------ */
/* A place on the page, as a number of the heading or the overview names it. */
function goTo(where) {
  const [name, part] = where.split(':');
  if (name === 'matrix') { matrixBy = 'reviewer'; render(); $('matrix-panel').scrollIntoView({ block: 'nearest' }); $('matrix-by').focus({ preventScroll: true }); return; }
  /* The checks that ask for attention, or those of them that are chosen already. */
  if (name === 'attention') { const all = CHECKS.filter((c) => c.level === 1).map((c) => c.key), chosen = all.filter((k) => filters.check.has(k)); showWith('params', { check: chosen.length ? chosen : all }); return; }
  if (part) filesPart = part;
  showTab(name);
}
/* All rows of one parameter, whatever the filters hid. */
function showRowsOf(e) {
  emptyFilters();
  idList = listOfIds([e.id]);
  showWith('rows', { file: [e.path] });
}
const toggle = (set, value) => { if (set.has(value)) set.delete(value); else set.add(value); render(); };
/* What each kind of button does, by the attribute that names what it is about. */
const PRESSES = {
  param: (v, b, e) => openParam(+v, { at: b.dataset.at === undefined ? -1 : +b.dataset.at, opener: !$('card').contains(b), keyboard: e.detail === 0 }),
  go: goTo,
  clear: clearFilters,
  'list-status': (v) => showWith('params', { status: [v] }),
  cell: (v, b) => showWith('params', { ...(b.dataset.cellStatus ? { status: [b.dataset.cellStatus] } : {}), [matrixBy]: [v] }),
  only: (v) => setFilter(matrixBy, [v]),
  check: (v) => showWith('params', { check: [v] }),
  sort: (v) => sortPressed(...v.split(':')),
  part: (v) => { filesPart = v; render(); },
  'open-book': (v) => toggle(expanded.book, v),
  'open-set': (v) => toggle(expanded.set, v),
  'list-book': (v) => showWith('params', { file: [v] }),
  'list-set': (v) => showWith('params', { set: [v] }),
  'list-case': (v) => showWith('params', { case: [v] }),
  'filter-book': (v) => setFilter('file', [v]),
  'filter-set': (v) => setFilter('set', [v]),
  'compare-book': (v) => compareOther('books', v),
  'compare-set': (v) => compareOther('sets', v),
  'compare-case': (v) => compareOther('cases', v),
  'rows-param': (v) => showRowsOf(model.params[+v]),
};
const dataName = (name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
$('app').addEventListener('click', (e) => {
  if (!model) return;
  const b = e.target.closest('button');
  if (b) {
    for (const [name, act] of Object.entries(PRESSES)) {
      if (!b.hasAttribute(`data-${name}`)) continue;
      /* Over the page, the panel makes way for what it was asked to show. */
      if (name !== 'param' && $('card').contains(b) && cardOver()) openCard = null;
      act(b.dataset[dataName(name)], b, e);
      return;
    }
    return;
  }
  /* A line of the parameters opens as its ID does, unless a text in it is being marked. */
  const line = e.target.closest('tr[data-param-row]');
  if (line && !e.target.closest('a, input') && !String(getSelection())) openParam(+line.dataset.paramRow, { opener: true });
});
/* In a list of parameters the arrows go from line to line, and the panel beside it goes along. */
$('app').addEventListener('keydown', (e) => {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !e.target.matches?.('.qc-view tbody .id-btn')) return;
  const body = e.target.closest('tbody'), down = e.key === 'ArrowDown', more = $(`${activeTab}-more`);
  const near = () => { const all = [...body.querySelectorAll('.id-btn')]; return all[all.indexOf(document.activeElement) + (down ? 1 : -1)]; };
  let next = near();
  e.preventDefault();
  /* After the last line drawn, those that follow it. */
  if (!next && down && more && !more.hidden) { more.click(); next = near(); }
  if (!next) return;
  next.focus();
  if (openCard && !cardOver()) openParam(+next.dataset.param, { at: next.dataset.at === undefined ? -1 : +next.dataset.at, opener: true, walking: true });
});
/* A slash is the search, as on many pages. */
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || !rows.length || document.activeElement?.matches('input:not([type=checkbox]), textarea, select')) return;
  e.preventDefault();
  $('id-search').focus();
  $('id-search').select();
});

/* ---- The window, paper and the start ------------------------------------------------------------------- */
window.addEventListener('resize', () => { fitBarLabels(); fitTables(); });
/* On paper the filters are words, above what they leave. */
window.addEventListener('beforeprint', () => {
  if (!model) return;
  const words = filterWords();
  $('print-note').textContent = `${$(`tab-btn-${activeTab}`).firstChild.textContent.trim()}, ${new Date().toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}. ${words.length ? `Showing only ${words.map((w) => `${w.name.toLowerCase()}: ${w.all || w.text}`).join('; ')}.` : 'Everything that was read.'}`;
});
/* A link to a view waits for the files it is a view of. */
function readLinked() {
  readLink();
  if (linkedView && model) { const v = linkedView; linkedView = null; showView(v); }
  $('link-note').hidden = !linkedView;
}
window.addEventListener('hashchange', readLinked);

wireFacets();
wireCases();
wireCompare();
wireCard();
wireExports();
wireMenu('export-menu', 'export-menu-btn');
wireMenu('add-menu', 'add-menu-btn');
if (typeof KvotInfo !== 'undefined') KvotInfo.setup({ topics: infoTopics(), morePrefix: '' });
readLinked();
renderKept();
