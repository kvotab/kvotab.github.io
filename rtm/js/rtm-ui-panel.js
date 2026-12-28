/* ==========================================================================
   RTM.HTML, THE PAGE: THE PANEL AND THE TABS

   The tab shown and the row of tabs, the charts kept to the size of their
   boxes, the settings column and the foot dragged wider and taller, the
   sections open or shut, and the full window.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, DEFAULT_WIDTH, state, TABS, CHARTS, saveState,
    // rtm-ui-libs.js
    chartsNote,
    // rtm-ui-charts.js
    profilePlayer, chartTheme,
    // rtm-ui-composition.js
    compPlayer,
  } = ui;

  /* ---------------------------------------------------------------------
     The panel, the tabs and the drag handle
     --------------------------------------------------------------------- */
  function showTab(name) {
    state.tab = name;
    if (name !== 'profile') profilePlayer.stop();
    if (name !== 'composition') compPlayer.stop();
    document.querySelectorAll('.rtm-tabs button').forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle('active', on);
      // One stop in the order the Tab key goes: the open tab, the arrow keys going from it to the others (tabsKey).
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) tabSeen(b);
    });
    document.querySelectorAll('.rtm-pane').forEach((p) => { p.hidden = p.dataset.pane !== name; });
    saveState();
    // A chart last drawn at another width -- the window or the panel has been
    // dragged since, with another tab open -- keeps the place of a legend that
    // wrapped there when it is resized: on Against time it lay over the x
    // axis's title. A chart not as wide as its box is cleared here and drawn
    // afresh below.
    const afresh = !Plotly.there ? []
      : [...document.querySelectorAll(`.rtm-pane[data-pane="${name}"] .plot`)]
        .filter((p) => !p.hidden && p._fullLayout && Math.abs(p._fullLayout.width - p.clientWidth) > 1);
    afresh.forEach((p) => Plotly.purge(p));
    chartsNote();
    ui.tellRun();
    // What the tab draws (TABS); and Plotly needs telling once its div stops being display:none.
    const tab = TABS[name];
    if (tab && tab.show) {
      tab.show(afresh);
      if (tab.plots !== false) resize();
    }
  }

  // The tab with nothing to draw when shown: the model text. (The Help's is rtm-ui-help.js's.)
  TABS.model = {};

  /*
    THE ROW OF TABS, as a keyboard and a screen reader have a row of tabs:
    each button a tab that names the pane it shows, the pane named after it;
    one stop for the Tab key, on the open tab, and from there Left and Right
    to the tab beside it, round the ends, Home and End to the first and the
    last -- a tab reached is a tab shown, as a click shows it.

    Where the row is too narrow for all of them it scrolls sideways, with no
    scroll bar: a button at an end of the row while tabs lie out of sight
    that way, which brings them in, the row faded under it; and the open tab
    is brought into sight whenever a tab is shown, so that the tab the page
    opens on, or one a link or an example goes to, is never out of it.
  */
  const tabList = () => document.querySelector('.rtm-tabs');
  const tabButtons = () => [...document.querySelectorAll('.rtm-tabs button[data-tab]')];

  function initTabs() {
    const list = tabList();
    for (const b of tabButtons()) {
      const pane = document.querySelector(`.rtm-pane[data-pane="${b.dataset.tab}"]`);
      b.setAttribute('role', 'tab');
      b.id = `rtmTab-${b.dataset.tab}`;
      if (!pane) continue;
      pane.id = `rtmPane-${b.dataset.tab}`;
      pane.setAttribute('role', 'tabpanel');
      pane.setAttribute('aria-labelledby', b.id);
      b.setAttribute('aria-controls', pane.id);
    }
    list.addEventListener('scroll', tabEnds, { passive: true });
    new ResizeObserver(tabEnds).observe(list);
    tabEnds();
  }

  /** Which way tabs lie out of sight: a button at that end of the row, and the row faded under it. */
  function tabEnds() {
    const list = tabList();
    const back = list.scrollLeft > 1;
    const on = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
    $('rtmTabsBack').hidden = !back;
    $('rtmTabsOn').hidden = !on;
    list.classList.toggle('more-back', back);
    list.classList.toggle('more-on', on);
  }

  // Clear of the row's end, where the button and the fade are (46 px of it, in rtm.css).
  const TAB_EDGE = 46;

  /** A tab brought into sight in the row, moved no further than it takes: in whole pixels, as some browsers have no less. */
  function tabSeen(b) {
    const list = tabList();
    if (!list || list.scrollWidth <= list.clientWidth + 1) return;
    const l = list.getBoundingClientRect();
    const r = b.getBoundingClientRect();
    const first = b === list.firstElementChild;
    const last = b === list.lastElementChild;
    if (first) list.scrollLeft = 0;
    else if (last) list.scrollLeft = list.scrollWidth;
    else if (r.left < l.left + TAB_EDGE) list.scrollLeft -= Math.ceil(l.left + TAB_EDGE - r.left);
    else if (r.right > l.right - TAB_EDGE) list.scrollLeft += Math.ceil(r.right - (l.right - TAB_EDGE));
    tabEnds();
  }

  /** The row moved most of its width, towards its start (by -1) or its end (by 1). */
  function tabsOn(by) {
    const list = tabList();
    const smooth = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    list.scrollBy({ left: by * Math.max(120, Math.round(list.clientWidth * 0.7)), behavior: smooth ? 'smooth' : 'auto' });
  }

  /** Left and Right, Home and End, with the keyboard on a tab: to that tab, shown, the keyboard on it. */
  function tabsKey(ev) {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    const all = tabButtons();
    const at = all.indexOf(ev.target.closest('button[data-tab]'));
    if (at < 0) return;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    const b = all[(to + all.length) % all.length];
    showTab(b.dataset.tab);
    b.focus();
  }

  /*
    Export, on each tab: a menu that is a popover (rtm.html), opened and shut
    by the browser -- its button, a click elsewhere, Escape. Here it is put
    under its button, right edges together, or above it where the window has
    no room below, and goes with it while it is open: the page is scrolled,
    the window made another size, the line over the tab a line longer for
    what a tick has done. It is shut as the button goes out of sight. The
    first format takes the focus and the arrow keys move through the rest; a
    format chosen shuts it, and a way ticked (the Simple Functions' menu)
    leaves it open.
  */
  function setupMenus() {
    const menus = [...document.querySelectorAll('.rtm-menu[popover]')];
    if (!menus.length || typeof HTMLElement.prototype.showPopover !== 'function') return;
    const items = (menu) => [...menu.querySelectorAll('.rtm-menu-item')].filter((b) => !b.hidden && !b.disabled);
    /** The menu where its button is; one wider than the room left of the button's right edge starts at the window's edge instead. */
    const place = (menu, button) => {
      const r = button.getBoundingClientRect();
      const { width, height } = menu.getBoundingClientRect();
      const wide = document.documentElement.clientWidth;
      const above = r.bottom + 4 + height > window.innerHeight - 4;
      menu.style.top = `${Math.round(above ? Math.max(4, r.top - 4 - height) : r.bottom + 4)}px`;
      menu.style.right = `${Math.round(Math.max(4, Math.min(wide - r.right, wide - 4 - width)))}px`;
    };
    /** Whether a press at the button's middle would reach it, or the menu, which lies over it where a window is low. */
    const inSight = (menu, button) => {
      const r = button.getBoundingClientRect();
      const at = r.width ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      return !!at && (button.contains(at) || menu.contains(at));
    };
    /**
     * Looked at in each frame while the menu is open: what moves a button is not always something that tells of it. Opened by
     * a key, the menu may have its button under the site's header from the start, and stays.
     */
    const follow = (menu, button, was = '', seen = false) => {
      if (!menu.matches(':popover-open')) return;
      const r = button.getBoundingClientRect();
      const now = [r.right, r.bottom, window.innerWidth, window.innerHeight].join();
      const sees = now === was ? seen : inSight(menu, button);
      if (seen && !sees) { menu.hidePopover(); return; }
      if (now !== was) place(menu, button);
      requestAnimationFrame(() => follow(menu, button, now, sees));
    };
    for (const menu of menus) {
      const button = document.querySelector(`[popovertarget="${menu.id}"]`);
      menu.addEventListener('beforetoggle', (ev) => { if (ev.newState === 'open' && button) place(menu, button); });
      menu.addEventListener('toggle', (ev) => {
        if (ev.newState !== 'open' || !button) return;
        follow(menu, button);
        const first = items(menu)[0];
        if (first) first.focus({ preventScroll: true });
      });
      // A format chosen shuts the menu; a way ticked (menuitemcheckbox) leaves it open, to tick the next or choose.
      menu.addEventListener('click', (ev) => {
        const item = ev.target.closest('.rtm-menu-item');
        if (item && item.getAttribute('role') !== 'menuitemcheckbox') menu.hidePopover();
      });
      menu.addEventListener('keydown', (ev) => {
        const list = items(menu);
        const at = list.indexOf(document.activeElement);
        const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[ev.key];
        if (to === undefined || !list.length) return;
        ev.preventDefault();
        list[(to + list.length) % list.length].focus();
      });
    }
    // A press anywhere but on the menu or its button shuts it. The browser does
    // that itself, except on a chart: Plotly lays a cover over the page on the
    // press, the release lands on the cover, and the menu stayed open.
    document.addEventListener('pointerdown', (ev) => {
      for (const menu of menus) {
        if (!menu.matches(':popover-open') || menu.contains(ev.target)) continue;
        const button = document.querySelector(`[popovertarget="${menu.id}"]`);
        if (!button || !button.contains(ev.target)) menu.hidePopover();
      }
    }, true);
  }

  /** Every chart on show fitted to its box again (CHARTS); one behind another tab has no width, and is fitted once its tab is shown. */
  function resize() {
    if (!Plotly.there) return;
    for (const { plot } of Object.values(CHARTS)) {
      const el = $(plot);
      if (el && el.clientWidth) Plotly.Plots.resize(el);
    }
  }

  /** What draws the charts has come (rtm-ui-libs.js): the open tab's is drawn, as showing the tab would. */
  function chartsCame() {
    const tab = TABS[state.tab];
    if (!tab || !tab.show || tab.plots === false) return;
    tab.show([]);
    resize();
  }

  /**
   * What is in sight drawn again as it is, nothing worked out again: the charts of the open tab alone, so that what stands in
   * a field of it, typed and not yet entered, is left there. The other tabs' are drawn as they are shown.
   */
  function drawAgain() {
    const tab = TABS[state.tab];
    if (!tab || !tab.show) return;
    if (tab.plots === false) tab.show([]);
    else for (const { plot, draw } of Object.values(CHARTS)) if ($(plot).clientWidth) draw();
  }

  /*
    THE PAGE IN ITS OTHER THEME, by the switch at its foot or with the
    computer's own: the charts in its colours, with the part zoomed in on, the
    curves put out and the runs kept beside as they were.
  */
  let theme = chartTheme();
  document.documentElement.addEventListener('kvot-theme-change', () => {
    // (The site says so as the page loads too, with nothing changed.)
    if (chartTheme() === theme) return;
    theme = chartTheme();
    drawAgain();
  });

  /*
    EACH CHART KEPT TO ITS BOX. A chart's box is what its tab has left over
    (rtm.css), which changes without the window changing: a table comes under
    the chart, a note above it runs to a second line. The drawing is fitted
    again whenever the two are a pixel apart.
  */
  function watchPlots() {
    if (typeof ResizeObserver !== 'function') return;
    const seen = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        const drawn = target._fullLayout;
        if (target.hidden || !drawn || !target.clientWidth || !target.clientHeight) continue;
        if (Math.abs(drawn.width - target.clientWidth) > 1 || Math.abs(drawn.height - target.clientHeight) > 1) Plotly.Plots.resize(target);
      }
    });
    for (const { plot } of Object.values(CHARTS)) if ($(plot)) seen.observe($(plot));
  }

  /**
   * To the browser a short drag by a finger is a tap as well, and the tap goes to the
   * nearest thing that can be pressed, such as the Run button under the lower edge.
   * So a finger that has moved an edge does not tap.
   */
  function dragIsNoTap(handle) {
    let at = null, moved = 0; // where the finger was put down, and how far from there it has been
    handle.addEventListener('pointerdown', (ev) => { at = [ev.clientX, ev.clientY]; moved = 0; });
    handle.addEventListener('pointermove', (ev) => { if (at) moved = Math.max(moved, Math.hypot(ev.clientX - at[0], ev.clientY - at[1])); });
    handle.addEventListener('touchend', (ev) => { if (moved > 3 && ev.cancelable) ev.preventDefault(); });
  }

  function initSideResize() {
    const handle = $('rtmResize');
    const root = document.querySelector('.rtm');
    if (state.sideWidth) root.style.setProperty('--rtm-side-width', `${state.sideWidth}px`);
    let from = null; // while it is dragged: the panel's width, less where the pointer is
    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button) return;
      from = $('rtmSide').getBoundingClientRect().width - ev.clientX;
      handle.classList.add('active');
      // A pointer of the page's own making, as a test's, has nothing to capture.
      try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* moves still reach the handle */ }
    });
    handle.addEventListener('pointermove', (ev) => {
      if (from === null) return;
      const w = Math.max(260, Math.min(640, from + ev.clientX));
      state.sideWidth = Math.round(w);
      root.style.setProperty('--rtm-side-width', `${state.sideWidth}px`);
      resize();
    });
    const end = () => {
      if (from === null) return;
      from = null;
      handle.classList.remove('active');
      saveState();
      resize();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    dragIsNoTap(handle);
    // A double click gives the panel its own width back. Bound here: the page's
    // actions are delegated for click, change, input and keys, not dblclick.
    handle.addEventListener('dblclick', resetWidth);
  }

  function resetWidth() {
    state.sideWidth = DEFAULT_WIDTH;
    document.querySelector('.rtm').style.setProperty('--rtm-side-width', `${DEFAULT_WIDTH}px`);
    saveState();
    resize();
  }

  /*
    THE RUN'S AREA, Run and the status under it, as tall as its top edge is
    dragged upwards -- the status taking the height, so that a long report
    is read without scrolling -- from as tall as its buttons and status need
    to 120 px short of the panel; and back by dragging it down, a double
    click on the edge, or the arrow keys with the edge in focus. The height is
    kept for the next visit, and the panel's own height bounds it as the
    window changes (rtm.css).
  */
  const FOOT_STEP = 18;
  const FOOT_ROOM = 120;

  function setFootHeight(h) {
    const foot = $('rtmSideFoot');
    state.footHeight = Number.isFinite(h) && h > 0 ? Math.round(h) : null;
    foot.classList.toggle('sized', state.footHeight !== null);
    foot.style.height = state.footHeight !== null ? `${state.footHeight}px` : '';
    $('rtmFootResize').setAttribute('aria-valuenow', String(Math.round(foot.getBoundingClientRect().height)));
  }

  /** As tall as the area's buttons and status need, and as tall as the panel lets it be. */
  function footBounds() {
    const foot = $('rtmSideFoot');
    const was = foot.style.height;
    const sized = foot.classList.contains('sized');
    foot.classList.remove('sized');
    foot.style.height = '';
    const min = Math.ceil(foot.getBoundingClientRect().height);
    foot.classList.toggle('sized', sized);
    foot.style.height = was;
    return { min, max: Math.max(min, Math.floor($('rtmSide').getBoundingClientRect().height) - FOOT_ROOM) };
  }

  /** To h, between the bounds: at the least, the area as its contents make it. */
  function footTo(h, bounds) {
    const b = bounds || footBounds();
    const to = Math.max(b.min, Math.min(b.max, h));
    setFootHeight(to > b.min ? to : null);
  }

  function initFootResize() {
    const handle = $('rtmFootResize');
    const foot = $('rtmSideFoot');
    if (state.footHeight) setFootHeight(state.footHeight);
    let drag = null;
    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      drag = { y: ev.clientY, h: foot.getBoundingClientRect().height, bounds: footBounds() };
      handle.classList.add('active');
      // A pointer of the page's own making, as a test's, has nothing to capture.
      try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* moves still reach the handle */ }
      ev.preventDefault();
    });
    handle.addEventListener('pointermove', (ev) => {
      if (drag) footTo(drag.h + drag.y - ev.clientY, drag.bounds);
    });
    const end = () => {
      if (!drag) return;
      drag = null;
      handle.classList.remove('active');
      saveState();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    dragIsNoTap(handle);
    handle.addEventListener('dblclick', () => { setFootHeight(null); saveState(); });
    handle.addEventListener('keydown', (ev) => {
      const by = { ArrowUp: FOOT_STEP, ArrowDown: -FOOT_STEP }[ev.key];
      if (!by) return;
      ev.preventDefault();
      footTo(foot.getBoundingClientRect().height + by);
      saveState();
    });
  }

  function initSections() {
    document.querySelectorAll('details.rtm-sec').forEach((sec) => {
      if (Object.prototype.hasOwnProperty.call(state.sections, sec.id)) sec.open = !!state.sections[sec.id];
      sec.addEventListener('toggle', () => { state.sections[sec.id] = sec.open; saveState(); });
    });
  }

  /* ---------------------------------------------------------------------
     The full window
     --------------------------------------------------------------------- */
  /* The page without the site's header and footer (rtm.css :root.rtm-full),
     by the button at the right end of the tab bar; kept for the next visit,
     which the page's head puts in it before the first paint. */
  const FULL_KEY = 'kvot.rtm.full';

  function setFull(on) {
    document.documentElement.classList.toggle('rtm-full', !!on);
    try { localStorage.setItem(FULL_KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable: for this visit only */ }
    fullState();
    // The charts follow the window and not their box, and a pane's scroll bar
    // can come or go with its new height.
    resize();
  }

  function fullState() {
    const on = document.documentElement.classList.contains('rtm-full');
    const b = $('rtmFull');
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Show the site\'s header and footer again' : 'Full window: the page without the site\'s header and footer';
  }

  /* ---------------------------------------------------------------------
     Windows over the page
     --------------------------------------------------------------------- */
  const ready = new WeakSet();
  /** A window of the page's own, a <dialog>, opened over it: Escape shuts it, its cross, and a press beside it. */
  function openWindow(id) {
    const box = $(id);
    if (!ready.has(box)) {
      ready.add(box);
      box.addEventListener('click', (ev) => { if (ev.target === box) box.close(); });
    }
    if (!box.open) box.showModal();
    return box;
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:tab': (ev, el) => showTab(el.dataset.tab),
    'rtm:tabsKey': (ev) => tabsKey(ev),
    'rtm:tabsOn': (ev, el) => tabsOn(Number(el.dataset.by)),
    'rtm:full': () => setFull(!document.documentElement.classList.contains('rtm-full')),
    'rtm:winClose': (ev, el) => el.closest('dialog').close(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    showTab, chartsCame, drawAgain, initTabs, setupMenus, resize, watchPlots, initSideResize, initFootResize, initSections, fullState, openWindow,
  });
}(RtmUI));
