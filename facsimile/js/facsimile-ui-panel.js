/* ==========================================================================
   FACSIMILE.HTML: THE ROW OF TABS, THE MENUS AND THE PANEL'S EDGE

   How the page is got about in, apart from what is on it: the tabs by
   keyboard and in a window too narrow for them all, the Export menus, the
   edge between the settings and the work area, by pointer and by keyboard,
   and the settings folded away where the window is too narrow for both.
   What each tab shows is the file's that draws it (TABS in facsimile-ui.js).
   ========================================================================== */
/* global registerActions */
(function (ui) {
  'use strict';

  const { $, state, showTab, saveState, resizeCharts } = ui;

  /* ---------------------------------------------------------------------
     The row of tabs

     As a keyboard and a screen reader have a row of tabs: each button a tab
     that names the pane it shows, the pane named after it; one stop for the
     Tab key, on the open tab, and from there Left and Right to the tab beside
     it, round the ends, Home and End to the first and the last. A tab reached
     is a tab shown, as a click shows it.

     Where the row is too narrow for all of them it scrolls sideways, with no
     scroll bar: a button at an end of the row while tabs lie out of sight
     that way, which brings them in, the row faded under it. The open tab is
     brought into sight whenever a tab is shown.
     --------------------------------------------------------------------- */
  const row = () => document.querySelector('.fac-tabs');
  const tabs = () => [...document.querySelectorAll('.fac-tabs button[data-tab]')];

  function initTabs() {
    const list = row();
    for (const b of tabs()) {
      const pane = $(`pane-${b.dataset.tab}`);
      b.setAttribute('role', 'tab');
      b.id = `facTab-${b.dataset.tab}`;
      if (!pane) continue;
      pane.setAttribute('role', 'tabpanel');
      pane.setAttribute('aria-labelledby', b.id);
      b.setAttribute('aria-controls', pane.id);
    }
    list.addEventListener('scroll', ends, { passive: true });
    new ResizeObserver(ends).observe(list);
    ends();
  }

  /** Which way tabs lie out of sight: a button at that end of the row, and the row faded under it. */
  function ends() {
    const list = row();
    const back = list.scrollLeft > 1;
    const on = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
    $('facTabsBack').hidden = !back;
    $('facTabsOn').hidden = !on;
    list.classList.toggle('more-back', back);
    list.classList.toggle('more-on', on);
  }

  // Clear of the row's end, where the button and the fade are (46 px of it, in facsimile.css).
  const EDGE = 46;

  /** A tab brought into sight in the row, moved no further than it takes. */
  function seen(b) {
    const list = row();
    if (!list || list.scrollWidth <= list.clientWidth + 1) return;
    const l = list.getBoundingClientRect();
    const r = b.getBoundingClientRect();
    if (b === list.firstElementChild) list.scrollLeft = 0;
    else if (b === list.lastElementChild) list.scrollLeft = list.scrollWidth;
    // By whole pixels: Safari drops what is over.
    else if (r.left < l.left + EDGE) list.scrollLeft -= Math.ceil(l.left + EDGE - r.left);
    else if (r.right > l.right - EDGE) list.scrollLeft += Math.ceil(r.right - (l.right - EDGE));
    ends();
  }

  /** The row moved most of its width, towards its start (by -1) or its end (by 1). */
  function move(by) {
    const list = row();
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollBy({ left: by * Math.max(120, Math.round(list.clientWidth * 0.7)), behavior: smooth ? 'smooth' : 'auto' });
  }

  function tabsKey(ev) {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    const all = tabs();
    const at = all.indexOf(ev.target.closest('button[data-tab]'));
    if (at < 0) return;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    const b = all[(to + all.length) % all.length];
    showTab(b.dataset.tab);
    b.focus();
    saveState();
  }

  /* ---------------------------------------------------------------------
     Export: a menu that is a popover, opened and shut by the browser -- its
     button, a click elsewhere, Escape. Here it is put under its button, right
     edges together, or above it where the window has no room below; the first
     entry takes the focus and the arrow keys move through the rest; an entry
     chosen shuts it, and so does whatever moves its button away from it.
     --------------------------------------------------------------------- */
  function initMenus() {
    const menus = [...document.querySelectorAll('.fac-menu[popover]')];
    if (!menus.length || typeof HTMLElement.prototype.showPopover !== 'function') return;
    const items = (menu) => [...menu.querySelectorAll('.fac-menu-item')];
    const buttonOf = (menu) => document.querySelector(`[popovertarget="${menu.id}"]`);
    let at = null;                   // where the button of the menu that is open was as it opened
    for (const menu of menus) {
      const button = buttonOf(menu);
      menu.addEventListener('beforetoggle', (ev) => {
        if (ev.newState !== 'open') return;
        const r = button.getBoundingClientRect();
        at = r;
        menu.style.top = `${Math.round(r.bottom + 4)}px`;
        menu.style.right = `${Math.max(4, Math.round(document.documentElement.clientWidth - r.right))}px`;
      });
      menu.addEventListener('toggle', (ev) => {
        if (ev.newState !== 'open') return;
        const m = menu.getBoundingClientRect();
        if (m.bottom > window.innerHeight - 4) {
          menu.style.top = `${Math.max(4, Math.round(button.getBoundingClientRect().top - 4 - m.height))}px`;
        }
        // Wider than the room left of its button's right edge: from the window's edge instead.
        if (m.left < 4) menu.style.right = `${Math.max(4, Math.round(document.documentElement.clientWidth - 4 - m.width))}px`;
        items(menu)[0].focus({ preventScroll: true });
      });
      menu.addEventListener('click', (ev) => { if (ev.target.closest('.fac-menu-item')) menu.hidePopover(); });
      menu.addEventListener('keydown', (ev) => {
        const list = items(menu);
        const now = list.indexOf(document.activeElement);
        const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: list.length - 1 }[ev.key];
        if (to === undefined) return;
        ev.preventDefault();
        list[(to + list.length) % list.length].focus();
      });
    }
    // Not at every scroll there is: a field scrolls its text back as the
    // keyboard leaves it, which the press on the button makes it do.
    const moved = () => {
      const menu = menus.find((m) => m.matches(':popover-open'));
      if (!menu) return;
      const r = buttonOf(menu).getBoundingClientRect();
      if (Math.abs(r.top - at.top) > 1 || Math.abs(r.right - at.right) > 1) menu.hidePopover();
    };
    document.addEventListener('scroll', moved, true);
    window.addEventListener('resize', moved);
    // A press anywhere but on the menu or its button shuts it. The browser
    // does that itself, except on a chart: Plotly lays a cover over the page
    // on the press, and the release lands on the cover.
    document.addEventListener('pointerdown', (ev) => {
      for (const menu of menus) {
        if (menu.matches(':popover-open') && !menu.contains(ev.target) && !buttonOf(menu).contains(ev.target)) menu.hidePopover();
      }
    }, true);
  }

  /* ---------------------------------------------------------------------
     The edge between the panel and the work area
     --------------------------------------------------------------------- */
  /** Between these the settings still fit and the charts still have a page. */
  const NARROWEST = 260;
  const frame = () => document.querySelector('.fac');
  const widest = () => Math.max(NARROWEST, frame().getBoundingClientRect().width * 0.6);

  /** The panel at a width, or at its own where there is none; the handle says which to a screen reader. */
  function setWidth(px) {
    state.sideWidth = px === null ? null : Math.round(Math.max(NARROWEST, Math.min(px, widest())));
    if (state.sideWidth === null) frame().style.removeProperty('--fac-side-width');
    else frame().style.setProperty('--fac-side-width', `${state.sideWidth}px`);
    say();
  }
  function say() {
    const handle = $('facResize');
    handle.setAttribute('aria-valuemin', String(NARROWEST));
    handle.setAttribute('aria-valuemax', String(Math.round(widest())));
    handle.setAttribute('aria-valuenow', String(Math.round($('facSide').getBoundingClientRect().width)));
  }
  /** The width as it is left: kept, and the charts told of the room they have now. */
  function settle() {
    saveState();
    window.dispatchEvent(new Event('resize'));
    resizeCharts();
  }

  function initEdge() {
    const handle = $('facResize');
    let from = null;           // where the drag began: the pointer's place and the width then
    let moved = 0;             // how far from there the pointer has been
    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button) return;
      ev.preventDefault();
      from = { x: ev.clientX, y: ev.clientY, width: $('facSide').getBoundingClientRect().width };
      moved = 0;
      handle.classList.add('active');
      handle.focus({ preventScroll: true, focusVisible: false });   // for the arrow keys; a press needs no mark of where the keyboard is
      // A pointer of the page's own making, as a test's, has nothing to capture.
      try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* moves still reach the handle */ }
    });
    handle.addEventListener('pointermove', (ev) => {
      if (!from) return;
      moved = Math.max(moved, Math.hypot(ev.clientX - from.x, ev.clientY - from.y));
      setWidth(from.width + ev.clientX - from.x);
    });
    const end = () => {
      if (!from) return;
      from = null;
      handle.classList.remove('active');
      settle();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    // To a browser a short drag by a finger is a tap as well, and the tap goes to the nearest thing that can
    // be pressed: a tab, a button of the panel. So a finger that has moved the edge does not tap.
    handle.addEventListener('touchend', (ev) => { if (moved > 3 && ev.cancelable) ev.preventDefault(); });
    // Bound here: the page's actions are delegated for click, change, input and keys, not dblclick.
    handle.addEventListener('dblclick', () => { setWidth(null); settle(); });
    handle.addEventListener('keydown', (ev) => {
      const width = $('facSide').getBoundingClientRect().width;
      const step = ev.shiftKey ? 64 : 16;
      const to = { ArrowLeft: width - step, ArrowRight: width + step, Home: NARROWEST, End: widest(), Enter: null }[ev.key];
      if (to === undefined || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      ev.preventDefault();
      setWidth(to);
      settle();
    });
    if (state.sideWidth) setWidth(state.sideWidth);
    say();
    new ResizeObserver(say).observe($('facSide'));
  }

  /* ---------------------------------------------------------------------
     A narrow window (facsimile.css, 860 px): the panel stands over the work
     area, and all of it would leave the results a strip. There it is the
     scenario, the buttons and the status line until Settings, a button shown
     only there, opens the rest.
     --------------------------------------------------------------------- */
  function foldSide() {
    const open = !!state.view.side;
    frame().classList.toggle('side-open', open);
    $('facSideMore').setAttribute('aria-expanded', String(open));
  }

  registerActions({
    'fac:sideMore': () => { state.view.side = !state.view.side; foldSide(); saveState(); resizeCharts(); },
    'fac:tabsKey': (ev) => tabsKey(ev),
    'fac:tabsOn': (ev, el) => move(Number(el.dataset.by)),
  });
  ui.onTabShown(seen);
  ui.atStart(() => { initTabs(); initMenus(); initEdge(); foldSide(); });
}(window.FacsimileUI));
