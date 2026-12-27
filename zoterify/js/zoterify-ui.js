/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: THE TABS, THE PANEL, AND THE PAGE STARTED

   The last of the page's files (zoterify-ui-core.js lists them): the row of
   tabs, the keys that work everywhere, the settings column's folding
   sections and its width, and the start.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, TABS, UNFOLDED, state, saveSettings, loadSettings, writeControls, version, stand, workOf,
    // zoterify-ui-out.js
    download,
    // zoterify-ui-cards.js
    cardHtml,
    // zoterify-ui-review.js
    renderAll, undo,
    // zoterify-ui-views.js
    renderTab,
    // zoterify-ui-files.js
    addFiles, initFiles,
    // zoterify-ui-kept.js
    initKept,
    // zoterify-ui-run.js
    analyse,
    // zoterify-ui-save.js
    save,
    // zoterify-ui-topics.js
    TOPICS,
  } = ui;

  /* ---------------------------------------------------------------------
     The tabs: one stop of the Tab key, the arrows go along the row. Where
     they do not all fit the row moves, with no scroll bar: by a button at
     an end while tabs lie out of sight that way, the row faded under it.
     --------------------------------------------------------------------- */
  const tabRow = document.querySelector('.zf-tabs');
  const TAB_EDGE = 46; // what the button and the fade take of an end (zoterify.css)

  function tabEnds() {
    const back = tabRow.scrollLeft > 1;
    const on = tabRow.scrollLeft + tabRow.clientWidth < tabRow.scrollWidth - 1;
    $('zfTabsBack').hidden = !back;
    $('zfTabsOn').hidden = !on;
    tabRow.classList.toggle('more-back', back);
    tabRow.classList.toggle('more-on', on);
  }

  /** The open tab brought into sight, the row moved no further than it
      takes. The row alone: scrollIntoView would move a narrow page too. */
  function tabSeen() {
    const l = tabRow.getBoundingClientRect();
    const r = $(`zfTab-${state.tab}`).getBoundingClientRect();
    if (r.left < l.left + TAB_EDGE) tabRow.scrollLeft -= Math.ceil(l.left + TAB_EDGE - r.left);
    else if (r.right > l.right - TAB_EDGE) tabRow.scrollLeft += Math.ceil(r.right - (l.right - TAB_EDGE));
    tabEnds();
  }

  function initTabs() {
    tabRow.addEventListener('scroll', tabEnds, { passive: true });
    // The numbers in the tabs come and grow: each is watched, and the row.
    const watch = new ResizeObserver(tabSeen);
    for (const e of [tabRow, ...tabRow.children]) watch.observe(e);
  }

  let started = false;
  function showTab(name, focus) {
    state.tab = name;
    for (const id of TABS) {
      const b = $(`zfTab-${id}`);
      const on = id === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      $(`zfPane-${id}`).hidden = !on;
      if (on && focus) b.focus({ preventScroll: true });
    }
    tabSeen();
    renderTab();
    // In a narrow window the work area is under the panel.
    if (started) document.querySelector('.zf-main').scrollIntoView({ block: 'nearest' });
  }

  function tabKey(ev) {
    const tabs = TABS.filter((t) => !$(`zfTab-${t}`).hidden);
    const at = tabs.indexOf(state.tab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1 + tabs.length, Home: 0, End: tabs.length - 1 }[ev.key];
    if (to === undefined || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    ev.preventDefault();
    showTab(tabs[to % tabs.length], true);
  }

  /** A place in the Help, with the keyboard on it. */
  function helpTo(id) {
    const to = document.getElementById(id);
    showTab('help');
    to.scrollIntoView({ block: 'start' });
    to.tabIndex = -1;
    to.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     The keys that work everywhere, with Ctrl, or Cmd on a Mac: Enter
     analyses, S saves, Z takes a decision back and Shift-Z makes it again
     --------------------------------------------------------------------- */
  const WRITES = 'input:not([type="checkbox"]):not([type="range"]), textarea';

  function pageKey(ev) {
    if (!(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.isComposing || document.querySelector('dialog[open]')) return;
    const key = ev.key.toLowerCase();
    const field = document.activeElement && document.activeElement.matches(WRITES) ? document.activeElement : null;
    if ((key === 'z' && !(field && field.value)) || (key === 'y' && !ev.metaKey && !field)) { // (in a box with words in it the key is the box's own)
      ev.preventDefault();
      undo(key === 'y' || ev.shiftKey);
      return;
    }
    const button = { s: $('zfSave'), enter: $('zfAnalyse') }[key];
    if (!button || ev.shiftKey) return;
    ev.preventDefault();
    // What is typed in a box counts from when the box is left: it is left, and come back to.
    if (field) field.blur();
    if (!button.disabled) button.click();
    if (field && field.isConnected) field.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     The settings column
     --------------------------------------------------------------------- */
  const WIDTH = { usual: 340, least: 260, most: 640, step: 16 };
  const WORK_LEAST = 380; // the column gives way in a narrow window: this much is the work area's

  function initSideResize() {
    const handle = $('zfResize');
    const root = $('zf');
    const most = () => Math.max(WIDTH.least, Math.min(WIDTH.most, root.clientWidth - handle.offsetWidth - WORK_LEAST));
    const fit = (w) => Math.round(Math.max(WIDTH.least, Math.min(most(), w)));
    const now = () => fit(state.settings.sideWidth || WIDTH.usual);
    // a narrow window changes what is shown, not the width that is kept
    const show = () => {
      root.style.setProperty('--zf-side-width', `${now()}px`);
      handle.setAttribute('aria-valuenow', String(now()));
      handle.setAttribute('aria-valuemax', String(most()));
    };
    const set = (w) => { state.settings.sideWidth = w === null ? null : fit(w); show(); };
    handle.setAttribute('aria-valuemin', String(WIDTH.least));
    show();
    new ResizeObserver(show).observe(root);

    let from = null; // while it is dragged: where the pointer would be with the panel 0 px wide
    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button) return;
      from = ev.clientX - now();
      handle.classList.add('active');
      handle.setPointerCapture(ev.pointerId);
    });
    handle.addEventListener('pointermove', (ev) => { if (from !== null) set(ev.clientX - from); });
    const end = () => { if (from === null) return; from = null; handle.classList.remove('active'); saveSettings(); };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    // To the browser a short drag by a finger is a tap as well, and the tap goes to the nearest thing that
    // can be pressed, such as a button beside the edge. So a finger that has moved does not tap.
    let at = null, moved = 0; // where the finger was put down, and how far from there it has been
    handle.addEventListener('pointerdown', (ev) => { at = [ev.clientX, ev.clientY]; moved = 0; });
    handle.addEventListener('pointermove', (ev) => { if (at) moved = Math.max(moved, Math.hypot(ev.clientX - at[0], ev.clientY - at[1])); });
    handle.addEventListener('touchend', (ev) => { if (moved > 3 && ev.cancelable) ev.preventDefault(); });
    handle.addEventListener('dblclick', () => { set(null); saveSettings(); });
    handle.addEventListener('keydown', (ev) => {
      const by = WIDTH.step * (ev.shiftKey ? 4 : 1);
      const to = { ArrowLeft: now() - by, ArrowRight: now() + by, Home: WIDTH.least, End: WIDTH.most, Enter: null }[ev.key];
      if (to === undefined) return;
      ev.preventDefault();
      set(to);
      saveSettings();
    });
  }

  /** Folded and unfolded as the user left them; only what is not as at first is kept. One unfolded at the foot of the
      column comes up, so that what is in it is seen. */
  function initSections() {
    const own = state.settings.sections;
    for (const sec of document.querySelectorAll('details.zf-sec')) {
      const usual = UNFOLDED.has(sec.id);
      sec.open = own[sec.id] === undefined ? usual : own[sec.id];
      sec.addEventListener('toggle', () => {
        if (sec.open === usual) delete own[sec.id]; else own[sec.id] = sec.open;
        saveSettings();
      });
      sec.querySelector('summary').addEventListener('click', () => { if (!sec.open) requestAnimationFrame(() => sec.scrollIntoView({ block: 'nearest' })); });
    }
  }

  registerActions({
    'zf:tab': (ev, el) => showTab(el.dataset.tab, el.role !== 'tab'), // (a button in one tab that leads to another)
    'zf:tabKey': (ev) => tabKey(ev),
    'zf:tabsOn': (ev, el) => tabRow.scrollBy({ left: Number(el.dataset.by) * Math.max(120, Math.round(tabRow.clientWidth * 0.7)), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }),
    'zf:helpTo': (ev, el) => { ev.preventDefault(); helpTo(el.getAttribute('href').slice(1)); },
  });

  /* ---------------------------------------------------------------------
     Start

     A part of the page that comes empty is no error of its tag. What is not used at once, and so not missed at once, is
     asked for here: the script at the head of the page hears of it, and says that the page is not whole.
     --------------------------------------------------------------------- */
  const GIVEN = [typeof KvotFullWindow, typeof reportFailure, typeof KVOT_ICONS, typeof JSZip, typeof ZFFile, typeof ZFNumbers, typeof ZFMatch, typeof ZFDocx,
    typeof ZFCheck, typeof ZFEntry, typeof ZFKeep, typeof download, typeof cardHtml, typeof save, typeof TOPICS];
  if (GIVEN.includes('undefined')) throw new Error('A part of the page came empty.');

  loadSettings();
  writeControls();
  initSideResize();
  initSections();
  initFiles();
  initKept();
  initTabs();
  showTab(state.tab);
  renderAll();
  document.addEventListener('keydown', pageKey);
  $('zfVersion').textContent = version();
  started = true;
  KvotInfo.setup({ topics: TOPICS, onMore: () => showTab('help') });
  // A link to a place in the Help: zoterify.html#help-names.
  if (/^#help-[a-z]+(?:-[a-z]+)*$/u.test(location.hash) && document.getElementById(location.hash.slice(1))) helpTo(location.hash.slice(1));

  // A window on the page for the browser test.
  window.ZFPage = Object.freeze({
    getState: () => state,
    addFiles, analyse, save,
    /** The item reference i is linked to and how, or null. */
    resolve: (i) => { const s = stand(workOf(i)); return s.item ? { item: s.item, how: s.status } : null; },
    /** Where reference i stands. */
    statusOf: (i) => stand(workOf(i)).status,
  });

  // What the files before this one use of it.
  Object.assign(ui, {
    showTab,
  });
}(ZFUi));
