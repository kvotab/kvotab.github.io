/* ==========================================================================
   RTM.HTML, THE PAGE: STARTED

   The last of the page's files (rtm-ui-core.js lists them): what was kept from
   the last visit is read, the controls are written from it, the listeners that
   cannot be delegated are set, and the text is compiled.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, esc, state, TABS, saveState, loadState, migrateStoredText, setStatus, renderTimeIn,
    // rtm-ui-solver.js
    ADVANCED_KEY, showAdvanced, writeSolverControls, updateSolverOptions,
    // rtm-ui-pq.js
    pq, pqLoad, pqWriteControls,
    // rtm-ui-charts.js
    renderUnits,
    // rtm-ui-panel.js
    showTab, initTabs, setupMenus, resize, watchPlots, initSideResize, initFootResize, initSections, fullState,
    // rtm-ui-text.js
    renderExamples, applyLineNumbers, applySyntaxMode, loadAside, loadOpened, setOpened, initDrop, openLink,
    // rtm-ui-gallery.js
    initGallery,
    // rtm-ui-phreeqc.js
    pqReport,
    // rtm-ui-batch.js
    SF_DB_NAME, pqSfDatabase,
    // rtm-ui-run.js
    compile, scheduleUses,
    // rtm-ui-topics.js
    TOPICS,
    // rtm-ui-edit.js
    initKeys,
    // rtm-ui-tune.js
    initTune,
  } = ui;

  /*
    THE LIST ON AGAINST TIME, AS TALL AS IT IS DRAGGED. The browser's own
    resize corner sets its height; the cap that keeps it short until then is
    lifted as a drag on that corner begins, from the height it has, so that
    the drag can take it anywhere. The height a drag leaves is kept, for the
    next visit too.
  */
  function initSeriesResize() {
    const list = $('rtmSeries');
    const apply = () => {
      list.classList.toggle('sized', state.seriesHeight > 0);
      list.style.height = state.seriesHeight > 0 ? `${state.seriesHeight}px` : '';
    };
    const atCorner = (ev) => {
      const b = list.getBoundingClientRect();
      return ev.clientX >= b.right - 18 && ev.clientY >= b.bottom - 18;
    };
    list.addEventListener('pointerdown', (ev) => {
      if (!atCorner(ev)) return;
      list.style.height = `${list.getBoundingClientRect().height}px`;
      list.classList.add('sized');
    });
    // A double click on the corner gives it back its own height.
    list.addEventListener('dblclick', (ev) => {
      if (!atCorner(ev)) return;
      state.seriesHeight = 0;
      apply();
      saveState();
    });
    // What the drag left, once it has stopped moving: a list sized, whose height changes, is kept at it.
    let keep = null;
    new ResizeObserver(() => {
      if (!list.classList.contains('sized') || !list.offsetHeight) return;
      clearTimeout(keep);
      keep = setTimeout(() => {
        const h = Math.round(list.getBoundingClientRect().height);
        if (h > 0 && h !== state.seriesHeight) { state.seriesHeight = h; saveState(); }
      }, 300);
    }).observe(list);
    apply();
  }

  /* ---------------------------------------------------------------------
     Boot
     --------------------------------------------------------------------- */
  loadState();
  loadAside();
  migrateStoredText();
  // What the text is compared with: kept from the last visit, else the built-in model or the text as it now is.
  loadOpened();
  if (!state.opened) setOpened(state.text === RTM_DEFAULT_MODEL ? { text: state.text, kind: 'builtin' } : { text: state.text, kind: 'loaded' });
  $('rtmText').value = state.text;
  // scroll does not bubble, so it cannot be delegated like the rest.
  $('rtmText').addEventListener('scroll', () => {
    const pre = $('rtmHighlight');
    const ta = $('rtmText');
    // The copy under the text, where it is drawn: coloured, or for Find's marks.
    if (pre && (state.syntax || state.findOpen)) { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; }
    if (state.lineNumbers) $('rtmLineNos').firstElementChild.style.transform = `translateY(${-ta.scrollTop}px)`;
  }, { passive: true });
  // Where the caret is: the name it is on, and where that is used (showUses). selectionchange comes to the
  // document, or to the textarea itself in the browsers that send it there; the rest are for those that send neither.
  for (const type of ['keyup', 'mouseup', 'focus', 'select', 'selectionchange']) {
    $('rtmText').addEventListener(type, scheduleUses);
  }
  document.addEventListener('selectionchange', () => {
    if (document.activeElement === $('rtmText')) scheduleUses();
  });
  applySyntaxMode();
  applyLineNumbers();
  renderExamples();
  $('rtmProfileTimes').value = state.profileTimes;
  writeSolverControls();
  updateSolverOptions();
  watchPlots();
  initSideResize();
  initFootResize();
  initSeriesResize();
  // Ready to save, closed without its Save…: a cancel.
  $('rtmSaveReady').addEventListener('close', () => {
    const r = state.saveReady;
    state.saveReady = null;
    if (r && !r.asked) r.reject(new DOMException('The file was not saved.', 'AbortError'));
  });
  initSections();
  initDrop();
  initGallery();
  initTune();
  fullState();
  showAdvanced(!!state.sections[ADVANCED_KEY]);
  $('rtmGradScale').value = state.gradScale;
  $('rtmGradView').value = state.gradView;
  $('rtmGradTMin').value = state.gradTMin;
  $('rtmYFrom').value = state.yFrom;
  $('rtmProfileYFrom').value = state.profileYFrom;
  $('rtmGradCFrom').value = state.gradCFrom;
  $('rtmCells').value = state.cells;
  renderUnits();
  renderTimeIn();
  // The (i)s: "Read more in Help" shows the Help tab, and kvot-info.js then
  // scrolls it to the heading.
  if (typeof KvotInfo !== 'undefined') KvotInfo.setup({ topics: TOPICS, onMore: () => showTab('help') });
  setupMenus();
  pqLoad();
  pqWriteControls();
  // The Simple Functions' database, chosen last time, is made again: the page has all it takes.
  if (pq.missingDb === SF_DB_NAME) {
    pq.missingDb = null;
    pqSfDatabase().catch((e) => setStatus(`${SF_DB_NAME} could not be made again, so phreeqc.dat is in use: ${e.message}`, 'warn'));
  }
  if (pq.missingDb) {
    pqReport(`<p class="warn">${esc(pq.missingDb)} was the database last time. A database you open is not kept `
      + 'between visits, so phreeqc.dat is in use until it is opened again.</p>');
  }
  initTabs();
  initKeys();
  // On the tab the last visit ended on, where the page has it.
  showTab(TABS[state.tab] ? state.tab : 'time');
  window.addEventListener('resize', resize);
  compile();
  // What the address asks for after its #: an example, a model text carried in it, or a section of the Help.
  openLink();
  window.addEventListener('hashchange', () => { openLink(); });
}(RtmUI));
