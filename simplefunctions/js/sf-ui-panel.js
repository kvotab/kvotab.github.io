/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE ROW OF TABS, THE MENUS AND THE PANEL'S EDGE

   How the page is got about in, apart from what is on it: the tabs by
   pointer and by keyboard, and in a window too narrow for them all; the
   Export menus and Case; the edge between the settings and the work area;
   the sections of the settings; the settings folded away where the window is
   too narrow for both; and files dropped on the page.
   ========================================================================== */
/* global registerActions */
(function (ui) {
  'use strict';

  const { $, state, TABS, saveState, resizeCharts } = ui;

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
  const row = () => document.querySelector('.sf-tabs');
  const tabs = () => [...document.querySelectorAll('.sf-tabs button[data-tab]')];

  function showTab(name) {
    const at = tabs().find((b) => b.dataset.tab === name) || tabs()[0];
    state.tab = at.dataset.tab;
    for (const b of tabs()) {
      const on = b === at;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      $(`pane-${b.dataset.tab}`).hidden = !on;
    }
    ui.drawNow();
    seen(at);
    saveState();
    ui.shown.forEach((f) => f(state.tab));
    resizeCharts();
  }

  function initTabs() {
    const list = row();
    for (const b of tabs()) {
      const pane = $(`pane-${b.dataset.tab}`);
      b.setAttribute('role', 'tab');
      b.id = `sfTab-${b.dataset.tab}`;
      b.setAttribute('aria-controls', pane.id);
      pane.setAttribute('role', 'tabpanel');
      pane.setAttribute('aria-labelledby', b.id);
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
    $('sfTabsBack').hidden = !back;
    $('sfTabsOn').hidden = !on;
    list.classList.toggle('more-back', back);
    list.classList.toggle('more-on', on);
  }

  // Clear of the row's end, where the button and the fade are (46 px of it, in simplefunctions.css).
  const EDGE = 46;

  /** A tab brought into sight in the row, moved no further than it takes. */
  function seen(b) {
    const list = row();
    if (list.scrollWidth <= list.clientWidth + 1) return;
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
    b.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     The menus: popovers, opened and shut by the browser -- the button, a
     click elsewhere, Escape. Here one is put under its button, right edges
     together, or above it where the window has no room below; the first entry
     takes the focus and the arrow keys move through the rest; an entry chosen
     shuts it, and so does whatever moves its button away from it.
     --------------------------------------------------------------------- */
  function initMenus() {
    const all = [...document.querySelectorAll('.sf-menu[popover]')];
    if (typeof HTMLElement.prototype.showPopover !== 'function') return;
    const items = (menu) => [...menu.querySelectorAll('.sf-menu-item:not(:disabled)')];
    const buttonOf = (menu) => document.querySelector(`[popovertarget="${menu.id}"]`);
    let at = null;                   // where the button of the menu that is open was as it opened
    for (const menu of all) {
      const button = buttonOf(menu);
      menu.addEventListener('beforetoggle', (ev) => {
        button.setAttribute('aria-expanded', String(ev.newState === 'open'));
        if (ev.newState !== 'open') return;
        at = button.getBoundingClientRect();
        menu.style.top = `${Math.round(at.bottom + 4)}px`;
        menu.style.right = `${Math.max(4, Math.round(document.documentElement.clientWidth - at.right))}px`;
      });
      menu.addEventListener('toggle', (ev) => {
        if (ev.newState !== 'open') return;
        const m = menu.getBoundingClientRect();
        if (m.bottom > window.innerHeight - 4) menu.style.top = `${Math.max(4, Math.round(button.getBoundingClientRect().top - 4 - m.height))}px`;
        // Wider than the room left of its button's right edge: from the window's edge instead.
        if (m.left < 4) menu.style.right = `${Math.max(4, Math.round(document.documentElement.clientWidth - 4 - m.width))}px`;
        const first = items(menu)[0];
        if (first) first.focus({ preventScroll: true });
      });
      menu.addEventListener('click', (ev) => { if (ev.target.closest('.sf-menu-item')) menu.hidePopover(); });
      menu.addEventListener('keydown', (ev) => {
        const list = items(menu);
        const now = list.indexOf(document.activeElement);
        const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: list.length - 1 }[ev.key];
        if (to === undefined || !list.length) return;
        ev.preventDefault();
        list[(to + list.length) % list.length].focus();
      });
    }
    // Not at every scroll there is: a field scrolls its text back as the
    // keyboard leaves it, which the press on the button makes it do.
    const moved = () => {
      const menu = all.find((m) => m.matches(':popover-open'));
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
      for (const menu of all) if (menu.matches(':popover-open') && !menu.contains(ev.target) && !buttonOf(menu).contains(ev.target)) menu.hidePopover();
    }, true);
  }

  /* ---------------------------------------------------------------------
     The edge between the panel and the work area
     --------------------------------------------------------------------- */
  /** Between these the settings still fit and the charts still have a page. */
  const NARROWEST = 260;
  const frame = () => document.querySelector('.sf');
  const widest = () => Math.max(NARROWEST, frame().getBoundingClientRect().width * 0.6);

  /** The panel at a width, or at its own where there is none; the handle says which to a screen reader. */
  function setWidth(px) {
    state.sideWidth = px === null ? null : Math.round(Math.max(NARROWEST, Math.min(px, widest())));
    if (state.sideWidth === null) frame().style.removeProperty('--sf-side-width');
    else frame().style.setProperty('--sf-side-width', `${state.sideWidth}px`);
    say();
  }
  function say() {
    const handle = $('sfResize');
    handle.setAttribute('aria-valuemin', String(NARROWEST));
    handle.setAttribute('aria-valuemax', String(Math.round(widest())));
    handle.setAttribute('aria-valuenow', String(Math.round($('sfSide').getBoundingClientRect().width)));
  }
  /** The width as it is left: kept, and the charts told of the room they have now. */
  function settle() { saveState(); resizeCharts(); }

  function initEdge() {
    const handle = $('sfResize');
    let from = null;           // where the drag began: the pointer's place and the width then
    let gone = 0;              // the farthest the pointer has been from there
    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button) return;
      ev.preventDefault();
      from = { x: ev.clientX, y: ev.clientY, width: $('sfSide').getBoundingClientRect().width };
      gone = 0;
      handle.classList.add('active');
      handle.focus({ preventScroll: true, focusVisible: false });   // for the arrow keys; a press needs no mark of where the keyboard is
      // A pointer of the page's own making, as a test's, has nothing to capture.
      try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* moves still reach the handle */ }
    });
    handle.addEventListener('pointermove', (ev) => {
      if (!from) return;
      gone = Math.max(gone, Math.hypot(ev.clientX - from.x, ev.clientY - from.y));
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
    // To a browser a finger that went only a little way has tapped as well, and the tap goes to the nearest thing that
    // can be pressed: Run, or a field. One that did not move is let tap, as two quick taps are a double click.
    handle.addEventListener('touchend', (ev) => { if (gone > 3 && ev.cancelable) ev.preventDefault(); });
    // Bound here: the page's actions are delegated for click, change, input and keys, not dblclick.
    handle.addEventListener('dblclick', () => { setWidth(null); settle(); });
    handle.addEventListener('keydown', (ev) => {
      const width = $('sfSide').getBoundingClientRect().width;
      const step = ev.shiftKey ? 64 : 16;
      const to = { ArrowLeft: width - step, ArrowRight: width + step, Home: NARROWEST, End: widest(), Enter: null }[ev.key];
      if (to === undefined || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      ev.preventDefault();
      setWidth(to);
      settle();
    });
    if (state.sideWidth) setWidth(state.sideWidth);
    say();
    new ResizeObserver(say).observe($('sfSide'));
  }

  /** The sections of the settings as they were left. */
  function initSections() {
    document.querySelectorAll('details.sf-sec').forEach((sec) => {
      if (typeof state.sections[sec.id] === 'boolean') sec.open = state.sections[sec.id];
      sec.addEventListener('toggle', () => { state.sections[sec.id] = sec.open; saveState(); });
    });
  }

  /* ---------------------------------------------------------------------
     A narrow window (simplefunctions.css, 860 px): the panel stands over the
     work area, and all of it would leave the results a strip. There it is
     the buttons and the status line until Settings, a button shown only
     there, opens the rest.
     --------------------------------------------------------------------- */
  function foldSide() {
    frame().classList.toggle('side-open', state.side);
    $('sfSideMore').setAttribute('aria-expanded', String(state.side));
  }

  /* ---------------------------------------------------------------------
     A file dropped anywhere on the page, and a table pasted anywhere but in
     a field. While a file is over the page a sheet says what it may be; the
     drop itself lands on the page under it.
     --------------------------------------------------------------------- */
  function initDrops() {
    const sheet = $('sfDrop');
    const files = (ev) => !!ev.dataTransfer && [...ev.dataTransfer.types].includes('Files');
    let over = 0;                    // when a file was last over the page: leaving it is not always told
    const gone = () => { sheet.hidden = true; clearInterval(over); over = 0; };
    let last = 0;
    document.addEventListener('dragover', (ev) => {
      if (!files(ev)) return;
      ev.preventDefault();
      last = Date.now();
      if (sheet.hidden) {
        sheet.hidden = false;
        over = setInterval(() => { if (Date.now() - last > 400) gone(); }, 200);
      }
    });
    document.addEventListener('drop', (ev) => {
      if (!files(ev)) return;
      ev.preventDefault();
      gone();
      ui.openFiles([...ev.dataTransfer.files]);
    });
    document.addEventListener('paste', (ev) => {
      if (document.querySelector('dialog[open]') || (ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable]'))) return;
      const text = ev.clipboardData ? ev.clipboardData.getData('text/plain') : '';
      if (!/[\n\r]/.test(text.trim())) return;
      ev.preventDefault();
      ui.pasted(text);
    });
  }

  registerActions({
    'sf:tab': (ev, el) => showTab(el.dataset.tab),
    'sf:tabsKey': (ev) => tabsKey(ev),
    'sf:tabsOn': (ev, el) => move(Number(el.dataset.by)),
    'sf:sideMore': () => { state.side = !state.side; foldSide(); saveState(); resizeCharts(); },
  });

  /** Called when the tabs have been started: the menus it wires are of their making. */
  function startPanel() { initTabs(); initMenus(); initEdge(); initSections(); foldSide(); initDrops(); }
  Object.assign(ui, { showTab, startPanel });
}(window.SFUI));
