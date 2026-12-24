/* ==========================================================================
   SKB REFERENCE CHECKER — frame

   What holds the page together: the tabs, a report's results put on them,
   the settings column and its width, the export menu, the dialog, files
   dropped or chosen, and the keys.

   One of the skbref-*.js classic scripts, which share one global scope
   (README-skbref.md has the load order).
   ========================================================================== */
'use strict';

/* ── The tabs ─────────────────────────────────────────────────────────────── */

/* What draws each tab's page; a view adds itself (skbref-overview.js …). A
   page is drawn when it is looked at, and again when what it shows changed. */
const VIEWS = {};
const TABS = ['overview', 'findings', 'citations', 'list', 'document', 'rules', 'help'];
const staleViews = new Set(TABS);
let shownTab = 'overview';

function showTab(name, { focus = false } = {}) {
  if (!TABS.includes(name)) return;
  shownTab = name;
  showSettings(false);
  for (const tab of TABS) {
    const button = $(`tab-${tab}`), on = tab === name;
    button.setAttribute('aria-selected', String(on));
    button.classList.toggle('active', on);
    button.tabIndex = on ? 0 : -1;
    $(`pane-${tab}`).hidden = !on;
  }
  if (focus) $(`tab-${name}`).focus({ preventScroll: true });
  bringTabIntoView();
  if (staleViews.delete(name)) VIEWS[name]?.();
}

/* In a window too narrow for both, the settings or the work area. */
function showSettings(open) {
  $('app').classList.toggle('settings', open);
  $('settings-btn').setAttribute('aria-expanded', String(open));
  $('settings-btn').textContent = open ? 'Close settings' : 'Settings';
}

/* What these tabs show has changed: the one on show is drawn again now, the
   others when they are looked at. */
function viewsChanged(...names) {
  for (const name of names.length ? names : TABS.filter(tab => tab !== 'help')) staleViews.add(name);
  if (staleViews.delete(shownTab)) VIEWS[shownTab]?.();
}

/* The row of tabs goes sideways where it does not fit, by a button at an end
   while there are more that way. */
function drawTabEnds() {
  const row = $('tabs');
  const back = row.scrollLeft > 2, on = row.scrollLeft + row.clientWidth < row.scrollWidth - 2;
  $('tabs-back').hidden = !back;
  $('tabs-on').hidden = !on;
  row.classList.toggle('more-back', back);
  row.classList.toggle('more-on', on);
}

function bringTabIntoView() {
  const row = $('tabs'), button = $(`tab-${shownTab}`);
  const left = button.offsetLeft - row.offsetLeft, room = 48;
  if (left - room < row.scrollLeft) row.scrollLeft = Math.max(0, left - room);
  else if (left + button.offsetWidth + room > row.scrollLeft + row.clientWidth) row.scrollLeft = left + button.offsetWidth + room - row.clientWidth;
  drawTabEnds();
}

/* A number beside a tab's name; none is no number. */
function setTabCount(name, count) {
  const badge = $(`count-${name}`);
  badge.hidden = !count;
  badge.textContent = count ? count.toLocaleString('en') : '';
}

/* ── A report on the page, or none ────────────────────────────────────────── */

/* What the page has around the tabs, for the report that is open. */
function drawFrameFor(found) {
  const open = Boolean(found), primary = $('primary-btn');
  dropzone.hidden = open;
  $('report-actions').hidden = !open;
  resetBtn.classList.toggle('show', open);
  primary.textContent = open ? 'Read again' : 'Open a report…';
  /* With no report open, the tab itself has the button to open one. */
  primary.classList.toggle('secondary', !open);
  primary.classList.remove('attention');
  $('export-btn').disabled = !open;
  $('export-word-btn').disabled = open && currentFormat !== 'docx';
  countFindings();
  countRulesOff();
  setTabCount('citations', open ? citedSources().length : 0);
  setTabCount('list', open ? found.entries.length : 0);
  if (open) drawReportFacts(); else { docInfo.classList.remove('show'); docInfo.innerHTML = ''; }
}

/*
  What was found, on the page: the report's facts, the tabs' numbers and the
  overview at once, the other tabs when they are looked at. last is what the
  page had until now: the same report, read again or checked with another
  setting, stays where it was looked at, and another starts on the overview.
*/
function renderResults(found, last = null) {
  const same = last?.document.filename === found.document.filename;
  if (last?.document !== found.document) {
    listView.open.clear();
    findingsView.ticked = new Set();
    forgetZoteroTallies();
  }
  if (!same) {
    stopZoteroSearches();
    forgetZoteroResults();
    Object.assign(findingsView, EVERY_FINDING, { group: null, limit: FINDINGS_AT_A_TIME, inGroup: false });
    Object.assign(citationsView, { filter: 'all', search: '', open: new Set(), limit: ROWS_AT_A_TIME });
    Object.assign(listView, { filter: 'all', search: '', limit: ROWS_AT_A_TIME });
    documentView.marks = 'all';
  }
  /* The findings are numbered anew: the one stood at is known by its mark. */
  const at = last?.findings.find(({ id }) => id === findingsView.current)?.mark;
  findingsView.current = found.findings.find(({ mark }) => mark === at)?.id ?? null;
  closeDocumentCard();
  drawFrameFor(found);
  staleViews.add('overview');
  viewsChanged();
  if (!same) showTab('overview');
  if (staleViews.delete('overview')) drawOverview();
  say(resultWords(found), found.changed?.gone.length ? 'ok' : '');
}

/* What came of it, in a sentence. */
function resultWords({ findings, changed }) {
  const left = findings.filter(finding => !findingIsDone(finding)), fix = left.filter(({ level }) => level === 'fix').length;
  const now = left.length ? `${fix.toLocaleString('en')} to correct and ${(left.length - fix).toLocaleString('en')} to judge.` : 'Nothing is left to look at.';
  if (!changed) return `Checked: ${now}`;
  const news = changed.gone.length || changed.fresh.size ? `${changed.gone.length.toLocaleString('en')} solved, ${changed.fresh.size.toLocaleString('en')} new` : 'nothing has changed';
  return `Read again: ${news}. ${now}`;
}

/* ── The dialog ───────────────────────────────────────────────────────────── */

/*
  Ask in a dialog of the page's own: body is its HTML, buttons its choices as
  [value, label, is it the one Enter takes]. Resolves with the value and the
  form's fields, or null where it was left. (A browser's own confirm box is
  drawn over a page in full screen, where Safari leaves it blank.)
*/
function askDialog({ title, body, buttons, ready = null }) {
  const dialog = $('dialog');
  return new Promise(resolve => {
    dialog.innerHTML = `<form method="dialog"><h2 id="dialog-title">${escHtml(title)}</h2><div>${body}</div>
      <div class="sr-dialog-buttons">${buttons.map(([value, label, main]) => `<button value="${escHtml(value)}" class="sr-btn${main ? '' : ' secondary'}"${main ? '' : ' formnovalidate'}>${escHtml(label)}</button>`).join('')}</div></form>`;
    dialog.onclose = () => {
      const form = dialog.querySelector('form');
      const answer = dialog.returnValue && dialog.returnValue !== 'cancel' ? { value: dialog.returnValue, fields: new FormData(form), form } : null;
      resolve(answer);
    };
    dialog.returnValue = '';
    dialog.showModal();
    ready?.(dialog);
  });
}

/* ── Copying ──────────────────────────────────────────────────────────────── */

/* Put text on the clipboard, and the same as HTML where there is any. */
async function copyText(text, html = '') {
  try {
    if (html && window.ClipboardItem && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' })
      })]);
    } else await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    say('The browser did not let the page copy. Select the text and copy it with Ctrl+C or Command+C.', 'warn');
    return false;
  }
}

/* A row or a paragraph that was gone to, lit up for a moment. */
function lightUp(element) {
  for (const before of document.querySelectorAll('.sr-here')) before.classList.remove('sr-here');
  if (!element) return;
  void element.offsetWidth;   // so that it is lit up anew
  element.classList.add('sr-here');
}

/* A button says for a moment what it did. */
function flashButton(button, words) {
  if (!button || button.dataset.was !== undefined) return;
  button.dataset.was = button.textContent;
  button.textContent = words;
  setTimeout(() => { button.textContent = button.dataset.was; delete button.dataset.was; }, 1400);
}

/* ── Opening files ────────────────────────────────────────────────────────── */

/* A report chosen with the browser's own dialog, by its handle where there
   is one (Chrome and Edge), so that it can be read again after saving. */
async function chooseReport() {
  if (!window.showOpenFilePicker) { fileInput.click(); return; }
  let handle;
  try {
    [handle] = await window.showOpenFilePicker({
      types: [{ description: 'Word and PDF reports', accept: {
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'], 'application/pdf': ['.pdf']
      } }]
    });
  } catch (error) {
    if (error.name !== 'AbortError') fileInput.click();
    return;
  }
  await openFiles([await handle.getFile()], [handle]);
}

/* Files dropped on the page or chosen: a report, Zotero's file (with its
   -wal), a rule pack. Of several reports one is opened, and a Word file
   before a PDF, which says less. */
async function openFiles(files, handles = []) {
  const databases = files.filter(isZoteroDatabaseFile);
  const packs = files.filter(file => /\.json$/i.test(file.name));
  const others = files.filter(file => !databases.includes(file) && !packs.includes(file));
  const readable = others.find(({ name }) => /\.docx$/i.test(name)) || others.find(({ name }) => /\.pdf$/i.test(name));
  const report = readable || others[0];
  if (databases.length) {
    $('zotero-settings').open = true;
    addZoteroDatabaseFiles(databases);
  }
  if (packs.length) {
    $('rule-packs').open = true;
    await addRulePackFiles(packs);
  }
  if (readable && others.length > 1) notifyUser(`One report at a time: ${report.name} is opened, and ${others.length === 2 ? 'the other file is' : `the other ${others.length - 1} files are`} not.`);
  if (report) await handleFile(report, handles[files.indexOf(report)] || null);
}

/* The same file as it is now. Without a handle the browser may still let the
   old File be read, or refuse because the file has changed. One that has no
   handles at all is not tried: it asks for the file at once, since Safari
   opens no box for it once a press has been waited after. */
async function readReportAgain() {
  if (!currentDocument) return;
  const { handle, file } = currentDocument;
  if (handle) {
    try {
      await handleFile(await handle.getFile(), handle);
      return;
    } catch (error) { /* moved or no longer allowed: choose it again */ }
  } else if (currentDocument.example) { openExample(); return; }
  if (!window.showOpenFilePicker) {
    say('Choose the report again: this browser does not let the page look at a file a second time.', 'warn');
    fileInput.click();
    return;
  }
  try {
    await file.slice(0, 1).arrayBuffer();
    await handleFile(file);
  } catch (error) {
    say('The file has changed or moved since it was opened. Choose it again.', 'warn');
    chooseReport();
  }
}

/* When the window is looked at again: has the report been saved since? */
async function lookForNewerReport() {
  const document_ = currentDocument;
  if (!document_?.handle || document_.told) return;
  try {
    const file = await document_.handle.getFile();
    if (currentDocument !== document_ || file.lastModified <= document_.modified) return;
    document_.told = true;
    say(`${document_.filename} has been saved since it was read. Press Read again to see what is solved.`, 'warn');
    $('primary-btn').classList.add('attention');
  } catch (error) { /* moved, or not to be read: say nothing */ }
}

/* ── The keys ─────────────────────────────────────────────────────────────── */

/* Each tab's own keys: key → what it does; a view adds its own. */
const TAB_KEYS = {};

function handleKeys(event) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  if ($('dialog').open || event.target.closest?.('input, select, textarea, [contenteditable]')) return;
  if (event.key === '/') {
    const search = $(`pane-${shownTab}`).querySelector('input[type="search"]');
    if (search) { event.preventDefault(); search.focus(); search.select(); }
    return;
  }
  const act = TAB_KEYS[shownTab]?.[event.key.toLowerCase()];
  if (act && !(event.key === ' ' && event.target.closest('button, a, summary'))) { event.preventDefault(); act(); }
}

/* ── Wiring ───────────────────────────────────────────────────────────────── */

function wireFrame() {
  const tabs = $('tabs');
  /* Safari gives a button that is pressed no focus, and the arrows want it. */
  tabs.addEventListener('click', event => { const tab = event.target.closest('[data-tab]'); if (tab) showTab(tab.dataset.tab, { focus: true }); });
  tabs.addEventListener('keydown', event => {
    const at = TABS.indexOf(shownTab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    showTab(TABS[(to + TABS.length) % TABS.length], { focus: true });
  });
  tabs.addEventListener('scroll', drawTabEnds, { passive: true });
  for (const [id, by] of [['tabs-back', -1], ['tabs-on', 1]]) $(id).addEventListener('click', () => { tabs.scrollLeft += by * tabs.clientWidth * 0.7; drawTabEnds(); });
  new ResizeObserver(drawTabEnds).observe(tabs);

  /* The width of the settings, by the pointer and by the keys. */
  const divider = $('side-resize'), app = $('app');
  const limits = [240, 560];
  const setWidth = width => {
    const value = Math.round(Math.max(limits[0], Math.min(limits[1], width)));
    app.style.setProperty('--sr-side', `${value}px`);
    divider.setAttribute('aria-valuenow', String(value));
    return value;
  };
  divider.setAttribute('aria-valuemin', String(limits[0]));
  divider.setAttribute('aria-valuemax', String(limits[1]));
  let width = setWidth(keepRead('side', 330));
  let moved = 0;
  divider.addEventListener('pointerdown', event => {
    if (event.button) return;
    event.preventDefault();
    divider.setPointerCapture(event.pointerId);
    divider.classList.add('active');
    /* From where it is held: the edge does not jump to the pointer. */
    const from = width - event.clientX;
    moved = 0;
    const move = to => {
      moved = Math.max(moved, Math.hypot(to.clientX - event.clientX, to.clientY - event.clientY));
      width = setWidth(from + to.clientX);
    };
    const stop = () => {
      divider.classList.remove('active');
      divider.removeEventListener('pointermove', move);
      keepWrite('side', width);
    };
    divider.addEventListener('pointermove', move);
    divider.addEventListener('pointerup', stop, { once: true });
    divider.addEventListener('pointercancel', stop, { once: true });
  });
  /* Where nothing scrolls, a finger that has gone a short way has tapped as well, and the tap
     presses what is nearest: not when it has moved the edge. */
  divider.addEventListener('touchend', event => { if (moved > 3 && event.cancelable) event.preventDefault(); });
  divider.addEventListener('keydown', event => {
    const by = { ArrowLeft: -16, ArrowRight: 16 }[event.key];
    if (!by) return;
    event.preventDefault();
    width = setWidth(width + by * (event.shiftKey ? 4 : 1));
    keepWrite('side', width);
  });

  /* The sections of the settings column open or folded as they were left. */
  const folded = keepRead('sections', {});
  for (const section of document.querySelectorAll('.sr-side details.sr-sec')) {
    if (typeof folded[section.id] === 'boolean') section.open = folded[section.id];
    section.addEventListener('toggle', () => { folded[section.id] = section.open; keepWrite('sections', folded); });
  }

  $('settings-btn').addEventListener('click', () => showSettings(!$('app').classList.contains('settings')));

  /* The export menu. */
  const menu = $('export-menu'), menuButton = $('export-btn');
  const openMenu = open => {
    menu.hidden = !open;
    menuButton.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('button:not(:disabled)')?.focus();
  };
  menuButton.addEventListener('click', () => openMenu(menu.hidden));
  menu.addEventListener('click', () => openMenu(false));
  menu.addEventListener('keydown', event => {
    const items = [...menu.querySelectorAll('button:not(:disabled)')], at = items.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
    if (event.key === 'Escape') { event.preventDefault(); openMenu(false); menuButton.focus(); } else if (to !== undefined) { event.preventDefault(); items[(to + items.length) % items.length].focus(); }
  });
  /* It shuts when a press, or the Tab key, goes elsewhere. */
  const leaveMenu = target => { if (!menu.hidden && !target.closest('#export-menu, #export-btn')) openMenu(false); };
  document.addEventListener('pointerdown', event => leaveMenu(event.target));
  document.addEventListener('focusin', event => leaveMenu(event.target));

  /* A report, Zotero's file or a rule pack dropped anywhere. */
  const over = $('drop-over');
  let depth = 0;
  const carriesFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', event => { if (carriesFiles(event)) { event.preventDefault(); depth++; over.hidden = false; } });
  window.addEventListener('dragover', event => { if (carriesFiles(event)) event.preventDefault(); });
  window.addEventListener('dragleave', event => { if (carriesFiles(event) && --depth <= 0) { depth = 0; over.hidden = true; } });
  window.addEventListener('drop', async event => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth = 0;
    over.hidden = true;
    const files = [...event.dataTransfer.files];
    /* The handles have to be asked for before the first await. */
    const handles = [...event.dataTransfer.items].filter(item => item.kind === 'file').map(item => item.getAsFileSystemHandle?.());
    await openFiles(files, await Promise.all(handles.map(handle => handle?.catch(() => null))));
  });

  fileInput.addEventListener('change', () => { const files = [...fileInput.files]; fileInput.value = ''; if (files.length) openFiles(files); });
  $('choose-file-btn').addEventListener('click', chooseReport);
  $('open-file-btn').addEventListener('click', chooseReport);
  $('example-btn').addEventListener('click', openExample);
  results.addEventListener('click', event => { if (event.target.closest('[data-start]')) chooseReport(); else followOverview(event); });
  summaryCards.addEventListener('click', followOverview);
  $('primary-btn').addEventListener('click', () => { if (currentDocument) readReportAgain(); else chooseReport(); });
  resetBtn.addEventListener('click', resetUI);
  window.addEventListener('focus', lookForNewerReport);
  document.addEventListener('keydown', handleKeys);
  $('to-rules-btn').addEventListener('click', () => showTab('rules', { focus: true }));

  /* A setting that changes what is checked runs the checks again. */
  for (const field of document.querySelectorAll('[data-page-setting]')) {
    const name = field.dataset.pageSetting;
    if (field.type === 'checkbox') field.checked = settings[name]; else field.value = settings[name];
    field.addEventListener('change', () => {
      changeSetting(name, field.type === 'checkbox' ? field.checked : field.value);
      checkCurrentDocument();
    });
  }
}
