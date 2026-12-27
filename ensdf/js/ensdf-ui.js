/* ==========================================================================
   ENSDF.HTML, THE PAGE: PUT TOGETHER AND STARTED

   Which view and which of the panel's tabs is on show; where the chain's
   settings stand; the panel's width, and the panel folded away; the
   toolbar's menu on a narrow screen; the full window; the keys that are the
   whole page's; and the start. The map of the page's files is in
   ensdf-ui-core.js.

   On a narrow screen the panel is under the views, and the page scrolls.
   When the page is narrow is the stylesheet's to say, in --nz-layout.

   ENSDFPage, at the end, is for the browser tests: the state and the chart
   to read, a nuclide to select and files to open.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, state, saveState, loadState, lead, closePop,
    // ensdf-ui-save.js
    setupSaves,
    // ensdf-ui-panel.js
    renderPanel,
    // ensdf-ui-radiation.js
    renderRadiation, setupRadiation,
    // ensdf-ui-chain.js
    renderChainView, renderChainControls, setupChainView,
    // ensdf-ui-scheme.js
    renderScheme, renderSchemeControls, setupScheme,
    // ensdf-ui-inventory.js
    renderInventory, setupInventory,
    // ensdf-ui-trends.js
    renderTrends, setupTrends,
    // ensdf-ui-find.js
    setupSearch, setupFind, renderFind,
    // ensdf-ui-help.js
    showHelp, setupHelp,
    // ensdf-ui-chart.js
    chart, setupColours, showColour, renderLegend, setupLegend,
    // ensdf-ui-place.js
    select, pickFromQuery, remember, readAddress, startWith, setupPlace,
    // ensdf-ui-db.js
    openChosen, firstDatabase,
  } = ui;

  const MENU = KVOT_ENSDF_MENU;
  const root = document.documentElement;

  const narrow = () => getComputedStyle($('nz')).getPropertyValue('--nz-layout').trim() === 'narrow';

  /* On a narrow screen the view and the panel are one under the other: the one that is to be seen is brought into sight,
     unless it is there. */
  function bring(el) {
    if (!narrow()) return;
    const { top } = el.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight * 0.6) el.scrollIntoView({ block: 'start' });
  }
  /* A tab pressed at the foot of the screen, where next to nothing of what it opens is in sight: brought up with it. */
  function tabInSight() {
    if (!narrow()) return;
    const foot = $('nz').parentElement.getBoundingClientRect().bottom;
    if (foot - $('nzTabs').getBoundingClientRect().bottom < 140) $('nzPanel').scrollIntoView({ block: 'start' });
  }
  /* A link in the panel has changed what the panel is of: read from its top, as in a window where it scrolls by itself. */
  function panelFromTop() {
    if (narrow() && $('nzPanel').getBoundingClientRect().top < 0) $('nzPanel').scrollIntoView({ block: 'start' });
  }

  /* ---------------------------------------------------------------------
     The views
     --------------------------------------------------------------------- */
  /* A view's tab and pane, before what is in it is drawn. */
  function showView(view) {
    state.view = view;
    $('nz').dataset.view = view;
    for (const b of $('nzViews').querySelectorAll('[role="tab"]')) {
      const on = b.dataset.view === view;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    for (const p of document.querySelectorAll('[data-viewpane]')) p.hidden = p.dataset.viewpane !== view;
    placeChain();
    if (view === 'chart') chart.resize();
    if (view === 'scheme') renderScheme();
    if (view === 'lines') renderFind();
  }

  function setView(view) {
    showView(view);
    renderChainView();
    remember('view');
    saveState();
    bring(document.querySelector('.nz-main'));
    lead($('nzViews').querySelector('[aria-selected="true"]'));
  }

  /* ---------------------------------------------------------------------
     The chain's settings, where there is room for them
     --------------------------------------------------------------------- */
  /*
    They are for the chart and for the decay chain, and stand in the row of
    the views' tabs: the menus themselves where they fit, and otherwise one
    button that says what they are set to and has them under it. A row that
    has no room for even the button leaves it to the bar of the view.
  */
  const SHORT_ROW = 560;   // px
  const SPARE = 24;        // px that must be over before the menus come back: the name in a tab, which is now 3H and now 242mAm, is not to have them come and go
  function placeChain() {
    const box = $('nzChainOpts'), row = $('nzViews'), room = row.clientWidth;
    if (!room || matchMedia('print').matches) return;
    const on = state.view === 'chart' || state.view === 'chain';
    const bar = on && room < SHORT_ROW ? $(state.view === 'chart' ? 'nzChartTools' : 'nzChainBar') : null;
    const next = bar ? bar.querySelector('.nz-spacer') : $('nzUnfold');
    const moves = box.nextElementSibling !== next;
    /* Open, the menus are away from the row, and it stays as it is until they are shut. */
    if (!box.contains($('nzChainSet'))) {
      if (on && !moves) return;
      closePop();
    }
    box.hidden = !on;
    if (moves) {
      const at = box.contains(document.activeElement) ? document.activeElement : null;
      next.before(box);
      if (at) at.focus({ preventScroll: true });
    }
    if (!on) return;
    const were = box.classList.contains('nz-inline');
    box.classList.toggle('nz-inline', !bar);
    if (bar) return;
    const after = $('nzUnfold').offsetWidth;
    const end = box.getBoundingClientRect().right + (after ? after + 10 : 0) + 10;
    if (end > row.getBoundingClientRect().right - (were ? 0 : SPARE)) box.classList.remove('nz-inline');
  }

  /*
    The row of the views' tabs and the panel's are as tall as each other, so
    that the lines under the two meet at one height (ensdf.css, by
    --nz-tabrow). Set in the next frame: inside the observer's own call it
    would change the size of what is observed as well, and set off a loop.
  */
  function setupRow() {
    const row = $('nzViews');
    let frame = 0;
    const watch = new ResizeObserver(() => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (matchMedia('print').matches) return;
        placeChain();
        $('nz').style.setProperty('--nz-tabrow', `${row.getBoundingClientRect().height}px`);
      });
    });
    watch.observe(row);
    watch.observe(row.querySelector('.nz-viewtabs'));
  }

  /* ---------------------------------------------------------------------
     The panel: its tabs, and whether it is there
     --------------------------------------------------------------------- */
  function showTab(tab) {
    state.tab = tab;
    renderPanel();
    remember('tab');
    saveState();
  }
  /* A tab opened from elsewhere on the page: with the panel, where that is folded away. */
  function setTab(tab) {
    if (panelFolded()) foldPanel(false);
    showTab(tab);
    bring($('nzPanel'));
    lead($('nzTabs').querySelector('[aria-selected="true"]'));
  }

  /* Folded away, the panel leaves its room to the view; on a narrow screen it is under the view, and is never folded. */
  const panelFolded = () => !state.panelOpen && !narrow();
  function showFold() {
    $('nz').classList.toggle('nz-folded', !state.panelOpen);
    $('nzUnfold').hidden = state.panelOpen;
    $('nzFold').setAttribute('aria-expanded', String(state.panelOpen));
  }
  function foldPanel(away) {
    state.panelOpen = !away;
    showFold();
    placeChain();
    saveState();
  }

  /* The keyboard to what the panel says of the nuclide: from the chart, by Enter, and from the start of the page. */
  function toNuclide() {
    setTab(state.tab === 'help' ? 'nuclide' : state.tab);
    (state.sel ? $('nzWho') : document.querySelector('.nz-pane:not([hidden])')).focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     The panel's width
     --------------------------------------------------------------------- */
  const LEAST = 330;       // px: the panel at its narrowest
  const LEFT = 360;        // px: what it always leaves the view (ensdf.css has both, for a window made smaller)
  const STEP = 24;         // px: a press on an arrow key
  const most = () => Math.max(LEAST, window.innerWidth - LEFT);

  /* As dragged or stepped to, or, for null, as wide as it is from the start. */
  function setPanelWidth(w) {
    state.panelWidth = w === null ? null : Math.round(Math.max(LEAST, Math.min(most(), w)));
    showPanelWidth();
  }
  function showPanelWidth() {
    if (state.panelWidth) $('nz').style.setProperty('--nz-panel-width', `${state.panelWidth}px`);
    else $('nz').style.removeProperty('--nz-panel-width');
  }

  function setupEdge() {
    const edge = $('nzResize'), panel = $('nzPanel');
    const width = () => panel.getBoundingClientRect().width;
    let held = null, moved = 0;
    edge.addEventListener('pointerdown', (ev) => {
      if (ev.button) return;
      moved = 0;
      held = { x: ev.clientX, y: ev.clientY, w: width() };
      edge.setPointerCapture(ev.pointerId);
      edge.classList.add('active');
    });
    edge.addEventListener('pointermove', (ev) => {
      if (!held) return;
      moved = Math.max(moved, Math.hypot(ev.clientX - held.x, ev.clientY - held.y));
      setPanelWidth(held.w - (ev.clientX - held.x));
    });
    /* Where nothing scrolls, a finger that has gone a short way has tapped as well, and the tap
       presses what is nearest: not when it has moved the edge. */
    edge.addEventListener('touchend', (ev) => { if (moved > 3 && ev.cancelable) ev.preventDefault(); });
    const end = () => {
      if (!held) return;
      held = null;
      edge.classList.remove('active');
      saveState();
    };
    edge.addEventListener('pointerup', end);
    edge.addEventListener('pointercancel', end);
    edge.addEventListener('dblclick', () => { setPanelWidth(null); saveState(); });
    edge.addEventListener('keydown', (ev) => {
      const to = { ArrowLeft: () => width() + STEP, ArrowRight: () => width() - STEP, Home: () => LEAST, End: most, Enter: () => null }[ev.key];
      if (!to) return;
      ev.preventDefault();
      setPanelWidth(to());
      saveState();
    });
    /* What the edge says of itself: the width as it is, whoever has changed it. */
    new ResizeObserver(() => {
      const w = Math.round(width());
      if (!w) return;
      edge.setAttribute('aria-valuemin', String(LEAST));
      edge.setAttribute('aria-valuemax', String(Math.max(most(), w)));
      edge.setAttribute('aria-valuenow', String(w));
      edge.setAttribute('aria-valuetext', `${w} pixels`);
    }).observe(panel);
  }

  /* ---------------------------------------------------------------------
     The toolbar on a narrow screen
     --------------------------------------------------------------------- */
  /* All of it but the search is under one button there. What is under it goes away when something in it has been chosen. */
  const moreOpen = () => $('nzBar').classList.contains('nz-more-open');
  function showMore(open) {
    $('nzBar').classList.toggle('nz-more-open', open);
    $('nzMoreBtn').setAttribute('aria-expanded', String(open));
    if (!open) $('nzMoreBtn').focus({ preventScroll: true });
  }
  function setupMore() {
    const box = $('nzMore');
    /* The arrow keys go through a closed menu's entries, and each is a choice made: only one made by a press ends it. */
    let pressed = false;
    box.addEventListener('pointerdown', () => { pressed = true; });
    box.addEventListener('keydown', () => { pressed = false; });
    box.addEventListener('click', (ev) => { if (moreOpen() && ev.target.closest('button')) showMore(false); });
    box.addEventListener('change', () => { if (moreOpen() && pressed) showMore(false); });
    $('nzBar').addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || !moreOpen() || !(box.contains(ev.target) || ev.target === $('nzMoreBtn'))) return;
      ev.preventDefault();
      showMore(false);
    });
  }

  /* ---------------------------------------------------------------------
     The full window
     --------------------------------------------------------------------- */
  /* The page without the site's header and footer (ensdf.css :root.nz-full),
     by the button at the right end of the toolbar; kept for the next visit,
     which the page's head puts in it before the first paint. The chart and
     the chain fit themselves to their new room: they watch their boxes. */
  const FULL_KEY = 'kvot.ensdf.full';
  const isFull = () => root.classList.contains('nz-full');
  const showFull = () => $('nzFull').setAttribute('aria-pressed', String(isFull()));
  function setFull(on) {
    root.classList.toggle('nz-full', on);
    try { localStorage.setItem(FULL_KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable: for this visit only */ }
    showFull();
  }

  /* ---------------------------------------------------------------------
     Keys
     --------------------------------------------------------------------- */
  /* The chart's own keys, while nothing on the page has the keyboard: unless the reader has turned such keys off, and
     without the arrow keys where they scroll the page. The drawings have theirs in ensdf-ui-zoom.js, and "/" is the
     search field's (ensdf-ui-find.js). */
  function pageKey(ev) {
    if (ev.target !== document.body || !state.oneKey || state.view !== 'chart' || document.querySelector('dialog[open]')) return;
    if (/^Arrow/.test(ev.key) ? narrow() : !/^[-+=_0]$/.test(ev.key)) return;
    chart.onKey(ev);
  }

  /* ---------------------------------------------------------------------
     The start
     --------------------------------------------------------------------- */
  /* Every control as the settings have it: as the page starts, and when an address has brought others. */
  function showSettings() {
    showColour();
    $('nzOverlay').checked = state.chainOpt.overlay;
    $('nzOneKey').checked = state.oneKey;
    renderChainControls();
    renderSchemeControls();
    showPanelWidth();
    showFold();
    showView(state.view);
  }

  let kept = null;         // what the last visit left
  /* The place that the visit begins with, and a database to show it in. */
  function begin(again) {
    const at = readAddress(location.hash);
    showSettings();
    renderPanel();
    /* A subject of the Help needs no database, and is not kept waiting for one. */
    if (at.topic) showHelp(at.topic);
    /* The database used last, if it is one of the reader's own: a release of the site gives way to a newer one. */
    const wanted = startWith(at, kept && kept.sel) || (state.dbKey.startsWith('b:') ? '' : state.dbKey);
    return firstDatabase(at.db, wanted, again);
  }
  const startAgain = () => begin(true);

  async function start() {
    kept = loadState();
    /* The Help first: it has the (i) panels' first texts, and the parts of the page add theirs to them. */
    setupHelp();
    setupColours();
    setupLegend();
    setupChainView();
    setupScheme();
    setupRadiation();
    setupInventory();
    setupTrends();
    setupSearch();
    setupFind();
    setupSaves();
    setupEdge();
    setupMore();
    setupRow();
    setupPlace();
    showFull();
    MENU.dropFiles($('nz'), 'dropping', openChosen);
    document.addEventListener('keydown', pageKey);
    /* What takes the theme's colours as it is drawn is drawn anew; the chart does so by itself. */
    root.addEventListener('kvot-theme-change', () => {
      renderLegend();
      renderChainView();
      renderScheme();
      if (state.tab === 'inventory') renderInventory();
      if (state.tab === 'radiation') renderRadiation();
      if (state.tab === 'trends') renderTrends();
    });
    await begin(false);
  }

  function boot() {
    /* A file of the page's own has not come, and the page says so (ensdf.html). */
    if ($('nzWait').dataset.form === 'missing') return;
    start().catch((e) => {
      reportFailure('ensdf:start', e, { userMessage: 'The page could not be started.' });
      if ($('nzWait').dataset.form !== 'loading') return;
      $('nzWait').dataset.form = 'missing';
      $('nzWaitTitle').textContent = 'The page could not be started.';
      $('nzWaitText').textContent = 'Load it again. If that does not help, try another browser, or the newest version of this one.';
      $('nzWaitBar').hidden = true;
      $('nzWaitReload').hidden = false;
      $('nzWaitReload').onclick = () => location.reload();
    });
  }

  registerActions({
    'nz:view': (ev, el) => setView(el.dataset.view),
    'nz:tab': (ev, el) => { showTab(el.dataset.tab); tabInSight(); },
    /* The keys of a row of tabs: the next, the one before, the first and the last, each opened as it is come to. */
    'nz:tabKeys': (ev, el) => {
      const tabs = [...el.querySelectorAll('[role="tab"]')], at = tabs.indexOf(ev.target);
      const to = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[ev.key];
      if (at < 0 || to === undefined || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      ev.preventDefault();
      tabs[to].click();
      tabs[to].focus();
    },
    'nz:fold': () => {
      const away = !panelFolded();
      foldPanel(away);
      $(away ? 'nzUnfold' : 'nzFold').focus({ preventScroll: true });
    },
    'nz:more': () => showMore(!moreOpen()),
    'nz:full': () => setFull(!isFull()),
    'nz:skip': (ev, el) => {
      if (el.dataset.to === 'panel') { toNuclide(); return; }
      const view = document.querySelector('[data-viewpane]:not([hidden])');
      view.focus({ preventScroll: true });
      bring(view);
    },
    'nz:oneKey': (ev, el) => { state.oneKey = el.checked; saveState(); },
  });

  window.ENSDFPage = {
    get state() { return state; },
    get chart() { return chart; },
    select: (q) => { const p = typeof q === 'string' ? pickFromQuery(q) : q; if (p) select(p, { from: 'test' }); return p; },
    openFiles: (files) => openChosen(files),
  };

  // Started when the page is parsed, and never before this file has given ui its names, below.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else queueMicrotask(boot);

  // What the files before this one use of it.
  Object.assign(ui, {
    setView, showView, setTab, panelFolded, panelFromTop, toNuclide, showSettings, startAgain,
  });
}(EnsdfUI));
