/* ==========================================================================
   RTM.HTML, THE PAGE: THE PANEL AND THE TABS

   The tab shown, the charts kept to the size of their boxes, the settings
   column and the foot dragged wider and taller, the sections open or shut, and
   the full window.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, DEFAULT_WIDTH, state, TABS, CHARTS, saveState,
    // rtm-ui-charts.js
    profilePlayer,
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
      b.classList.toggle('active', b.dataset.tab === name);
    });
    document.querySelectorAll('.rtm-pane').forEach((p) => { p.hidden = p.dataset.pane !== name; });
    saveState();
    // A chart drawn while its tab was hidden -- a run that ends, or quantities
    // that arrive, while another tab is open -- was laid out at Plotly's own
    // 700 px, and a legend that wrapped there keeps its place when the chart
    // is resized: on Against time it lay over the x axis's title. A chart not
    // as wide as its box is cleared here and drawn afresh below; one drawn
    // where it is seen keeps its zoom.
    const afresh = typeof Plotly === 'undefined' ? []
      : [...document.querySelectorAll(`.rtm-pane[data-pane="${name}"] .plot`)]
        .filter((p) => !p.hidden && p._fullLayout && Math.abs(p._fullLayout.width - p.clientWidth) > 1);
    afresh.forEach((p) => Plotly.purge(p));
    // What the tab draws (TABS); and Plotly needs telling once its div stops being display:none.
    const tab = TABS[name];
    if (tab && tab.show) {
      tab.show(afresh);
      if (tab.plots !== false) resize();
    }
  }

  // The tabs with nothing to draw when shown: the model text and the Help.
  TABS.model = {};
  TABS.help = {};

  /*
    Export, on each tab: a menu that is a popover (rtm.html), opened and shut
    by the browser -- its button, a click elsewhere, Escape. Here it is put
    under its button, right edges together, or above it where the window has
    no room below; the first format takes the focus and the arrow keys move
    through the rest; a format chosen shuts it, and so does the page
    scrolling under it, which would leave it behind. A way ticked (the
    Simple Functions' menu) leaves it open.
  */
  function setupMenus() {
    const menus = [...document.querySelectorAll('.rtm-menu[popover]')];
    if (!menus.length || typeof HTMLElement.prototype.showPopover !== 'function') return;
    const items = (menu) => [...menu.querySelectorAll('.rtm-menu-item')].filter((b) => !b.hidden && !b.disabled);
    for (const menu of menus) {
      const button = document.querySelector(`[popovertarget="${menu.id}"]`);
      menu.addEventListener('beforetoggle', (ev) => {
        if (ev.newState !== 'open' || !button) return;
        const r = button.getBoundingClientRect();
        menu.style.top = `${Math.round(r.bottom + 4)}px`;
        menu.style.right = `${Math.max(4, Math.round(document.documentElement.clientWidth - r.right))}px`;
      });
      menu.addEventListener('toggle', (ev) => {
        if (ev.newState !== 'open' || !button) return;
        const m = menu.getBoundingClientRect();
        if (m.bottom > window.innerHeight - 4) {
          menu.style.top = `${Math.max(4, Math.round(button.getBoundingClientRect().top - 4 - m.height))}px`;
        }
        // A menu wider than the room left of its button's right edge starts at the window's edge instead.
        if (m.left < 4) menu.style.right = `${Math.max(4, Math.round(document.documentElement.clientWidth - 4 - m.width))}px`;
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
    document.addEventListener('scroll', (ev) => {
      for (const menu of menus) {
        if (menu.matches(':popover-open') && !menu.contains(ev.target)) menu.hidePopover();
      }
    }, true);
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

  /** Every chart on show fitted to its box again (CHARTS). */
  function resize() {
    if (typeof Plotly === 'undefined') return;
    for (const { plot } of Object.values(CHARTS)) {
      const el = $(plot);
      if (el && !el.hidden) Plotly.Plots.resize(el);
    }
  }

  function initSideResize() {
    const handle = $('rtmResize');
    const root = document.querySelector('.rtm');
    if (state.sideWidth) root.style.setProperty('--rtm-side-width', `${state.sideWidth}px`);
    let dragging = false;
    handle.addEventListener('pointerdown', (ev) => {
      dragging = true;
      handle.classList.add('active');
      // A pointer of the page's own making, as a test's, has nothing to capture.
      try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* moves still reach the handle */ }
    });
    handle.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      const left = root.getBoundingClientRect().left;
      const w = Math.max(260, Math.min(640, ev.clientX - left));
      state.sideWidth = Math.round(w);
      root.style.setProperty('--rtm-side-width', `${state.sideWidth}px`);
      resize();
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove('active');
      saveState();
      resize();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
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
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:tab': (ev, el) => showTab(el.dataset.tab),
    'rtm:full': () => setFull(!document.documentElement.classList.contains('rtm-full')),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    showTab, setupMenus, resize, initSideResize, initFootResize, initSections, fullState,
  });
}(RtmUI));
