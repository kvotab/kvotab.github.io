/* ==========================================================================
   FARF31.HTML: THE PAGE PUT TOGETHER

   The tabs and what is drawn on each, the controls that say how it is shown,
   the handle between the settings and the work area, the keys, the paper,
   and the start of the page. What a control does is named in its data-on-*
   attribute; the names are registered here.

   One more global: F31Page, a window on the state for the browser test.
   ========================================================================== */
/* global registerActions, KvotInfo */
(function (F) {
  'use strict';

  const { $, C, D, state, fmt, BUILD } = F;
  const root = document.querySelector('.f31');

  /* ----------------------------------------------------------------------
     The tabs. On a phone the settings are one of them; beside a work area
     wide enough they stand to the left of it.
     ---------------------------------------------------------------------- */

  const DRAW = {
    settings: () => {},
    input: () => { F.drawSeries(); F.showFigure('f31ChartInput', F.inputFigure()); },
    release: F.drawRelease, responses: F.drawResponses, table: F.drawTable, compare: F.drawCompare, vary: F.drawVary, summary: F.drawSummary,
    help: F.drawHelp,
  };
  const tabs = () => [...document.querySelectorAll('#f31Tabs [role="tab"]')];

  function showTab(name, focus) {
    if (!DRAW[name] || (name === 'settings' && !F.phone())) name = 'release';
    state.tab = name;
    root.dataset.tab = name;
    for (const b of tabs()) {
      const on = b.dataset.tab === name;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (focus) b.focus({ preventScroll: true }); }
    }
    document.querySelectorAll('.f31-pane').forEach((p) => { p.hidden = p.dataset.pane !== name; });
    F.opened(name);
    F.save();
    draw();
  }

  /** What is seen, brought in line with the state: the controls that say how
      results are shown, and the tab that is open. */
  function draw() {
    const R = state.result;
    F.giveColors();
    document.querySelectorAll('[data-view]').forEach((c) => {
      const v = state.view[c.dataset.view];
      if (c.type === 'checkbox') c.checked = v; else if (c.tagName === 'SELECT') c.value = v; else F.putField(c, v);
    });
    const none = !R || R.empty;
    document.querySelectorAll('[data-on-click="f31:keep"], [data-on-click="f31:nextTube"]').forEach((b) => { b.disabled = none; });
    const old = R && R.stale && !F.busy(), error = old ? C.modelInput(state.kase).error : null;
    $('f31Stale').hidden = !old || state.tab === 'input' || state.tab === 'help' || state.tab === 'settings';
    $('f31StaleText').textContent = error ? `These are the results of the run before; the case as it is now cannot be run: ${error}` : 'The case has been changed: these are the results of the run before.';
    $('f31StaleRun').hidden = !!error;
    DRAW[state.tab]();
    settle();
    if (window.KvotInfo) KvotInfo.refresh();
  }

  /* Safari counts a scroll bar that has just come under a table, or gone, into the height of what is
     round it only at the layout after that: until then what follows lies over the bar, or too far down,
     and moves away under the first press. So that layout is had at once, where a bar takes room: before
     a chart measures its place, and when all is drawn. */
  const barred = new WeakSet();
  function settle() {
    const boxes = [...document.querySelectorAll('.f31-pane:not([hidden]) :is(.f31-table-wrap, .f31-nuc)')].filter((e) => {
      const was = barred.has(e), is = e.offsetHeight > e.clientHeight + 4;
      if (is) barred.add(e); else barred.delete(e);
      return was || is;
    });
    for (const px of boxes.length ? ['1px', ''] : []) { for (const e of boxes) e.style.paddingBottom = px; void root.offsetHeight; }
  }
  const widths = new ResizeObserver(settle);
  document.querySelectorAll('.f31-pane').forEach((p) => widths.observe(p));

  $('f31Tabs').addEventListener('keydown', (ev) => {
    const all = tabs().filter((b) => b.offsetParent), q = all.indexOf(document.activeElement);
    const to = { ArrowRight: q + 1, ArrowLeft: q - 1, Home: 0, End: all.length - 1 }[ev.key];
    if (q < 0 || to === undefined) return;
    ev.preventDefault();
    showTab(all[(to + all.length) % all.length].dataset.tab, true);
  });
  F.wideEnough.addEventListener('change', () => {
    if (dark !== null) return;   // it is the paper that is narrower: drawn while that is laid out, a chart has its titles astray
    if (state.tab === 'settings') showTab('release'); else draw();
  });

  /* ----------------------------------------------------------------------
     The handle between the settings and the work area
     ---------------------------------------------------------------------- */

  const WIDTH = 340, handle = $('f31Resize');

  function setWidth(w) {
    const most = Math.max(280, Math.min(640, Math.round(root.clientWidth * 0.6)));
    state.sideWidth = w === null ? null : Math.round(Math.min(most, Math.max(260, w)));
    const now = state.sideWidth || WIDTH;
    root.style.setProperty('--f31-side-width', `${now}px`);
    for (const [name, v] of [['now', now], ['min', 260], ['max', most]]) handle.setAttribute(`aria-value${name}`, v);
  }

  let from = null, gone = 0;   // where it is held, and how far from there it has been
  handle.addEventListener('pointerdown', (ev) => {
    if (ev.button || !ev.isPrimary) return;
    ev.preventDefault();
    handle.focus({ preventScroll: true, focusVisible: false });   // for the arrow keys; a press needs no mark of where the keyboard is
    handle.setPointerCapture(ev.pointerId);
    from = { x: ev.clientX, y: ev.clientY, w: state.sideWidth || WIDTH };
    gone = 0;
    handle.classList.add('active');
  });
  handle.addEventListener('pointermove', (ev) => {
    if (!from) return;
    gone = Math.max(gone, Math.hypot(ev.clientX - from.x, ev.clientY - from.y));
    if (Math.abs(ev.clientX - from.x) > 1) setWidth(from.w + ev.clientX - from.x);
  });
  // a finger that has gone a short way has tapped as well, to a browser: on the nearest thing that can be pressed
  handle.addEventListener('touchend', (ev) => { if (gone > 3 && ev.cancelable) ev.preventDefault(); });
  const release = () => { if (from) { from = null; handle.classList.remove('active'); F.save(); } };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, release);
  handle.addEventListener('dblclick', () => { setWidth(null); F.save(); });
  handle.addEventListener('keydown', (ev) => {
    const by = { ArrowLeft: -16, ArrowRight: 16 }[ev.key];
    if (by === undefined && ev.key !== 'Enter') return;
    ev.preventDefault();
    setWidth(by === undefined ? null : (state.sideWidth || WIDTH) + by);
    F.save();
  });

  /* ----------------------------------------------------------------------
     Keys: run, a step back, a step on
     ---------------------------------------------------------------------- */

  document.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented || ev.isComposing || ev.altKey || !(ev.metaKey || ev.ctrlKey) || document.querySelector('dialog[open]')) return;
    const at = document.activeElement, typing = at && at.matches('input[type="text"], input[type="search"], textarea') && at.value !== at.dataset.was, key = ev.key.toLowerCase();
    if (key === 'enter') {
      ev.preventDefault();
      if (typing) { at.blur(); at.focus({ preventScroll: true }); }   // what is being typed is part of the case
      if (state.tab === 'vary') F.runStudy(); else F.run();
      return;
    }
    if (typing) return;   // the field's own undo
    if (key === 'z') { ev.preventDefault(); if (ev.shiftKey) F.redo(); else F.undo(); }
    else if (key === 'y' && ev.ctrlKey) { ev.preventDefault(); F.redo(); }
  });

  /* ----------------------------------------------------------------------
     Paper: the tab that is open, in the colours of the light theme. The
     class stops the transitions, which would be printed half way.
     ---------------------------------------------------------------------- */

  let dark = null;
  window.addEventListener('beforeprint', () => {
    if (dark !== null) return;
    dark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.classList.add('f31-paper');
    if (dark) document.documentElement.setAttribute('data-theme', 'light');
    F.onPaper(() => { F.drawCase(); draw(); });
  });
  window.addEventListener('afterprint', () => {
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
    dark = null;
    F.drawCase(); draw();
    requestAnimationFrame(() => document.documentElement.classList.remove('f31-paper'));
  });

  /* ----------------------------------------------------------------------
     What the controls do
     ---------------------------------------------------------------------- */

  function view(ev, c) {
    const key = c.dataset.view;
    state.view[key] = c.type === 'checkbox' ? c.checked : c.value;
    if (c.type === 'text') F.takenField(c);
    F.save();
    if (key === 'varT' || key === 'varWhat') F.newStudyTime();
    draw();
  }

  function loadExample(id) {
    const e = D.EXAMPLES.find((q) => q.id === id);
    if (e) F.newCase(C.example(id), `the example “${e.label}”`, `The example “${e.label}”.`);
  }

  /** A select that does something: it goes back to its first line at once, so
      that the same choice can be made again. */
  const doing = (what) => (ev, c) => { const id = c.value; c.value = ''; if (id) what(id); };

  registerActions({
    'f31:tab': (ev, b) => showTab(b.dataset.tab),
    'f31:view': view,
    'f31:line': (ev, c) => { F.setLine(c.value); F.takenField(c); F.save(); draw(); },
    'f31:run': () => F.run(), 'f31:stop': () => F.stop(), 'f31:undo': () => F.undo(), 'f31:redo': () => F.redo(),
    'f31:auto': (ev, c) => { state.auto = c.checked; F.save(); if (state.auto && (!state.result || state.result.stale)) F.run(); draw(); },
    'f31:param': (ev, c) => F.param(c), 'f31:setting': (ev, c) => F.setting(c), 'f31:caseName': (ev, c) => F.caseName(c),
    'f31:open': (ev, b) => $(b.dataset.input).click(),
    'f31:files': F.picked(null), 'f31:cmpFiles': F.picked('compare'), 'f31:seriesFiles': F.picked('series'), 'f31:tubesFile': F.picked('tubes'),
    'f31:saveCase': () => F.saveCase(), 'f31:copyLink': () => F.copyLink(),
    'f31:example': doing(loadExample), 'f31:preset': doing((id) => F.preset(id)),
    'f31:addNuclide': () => F.addNuclide(), 'f31:chain': () => F.openChain(),
    'f31:seriesText': (ev, box) => F.seriesText(box), 'f31:shapeKind': () => F.drawShape(), 'f31:shape': (ev, b) => F.useShape(b.dataset.mode === 'add'), 'f31:nextTube': () => F.nextTube(),
    'f31:pairs': (ev, b) => F.tickPairs(b.dataset.to === 'all'),
    'f31:keep': () => F.keepRun(),
    'f31:study': () => F.runStudy(), 'f31:studyStop': () => F.stopStudy(),
  });

  /* ----------------------------------------------------------------------
     The start
     ---------------------------------------------------------------------- */

  function fold() {
    document.querySelectorAll('details.f31-sec').forEach((d) => {
      if (typeof state.sections[d.id] === 'boolean') d.open = state.sections[d.id];
      d.addEventListener('toggle', () => { state.sections[d.id] = d.open; F.save(); });
    });
  }

  async function start() {
    $('f31Example').append(...F.options(D.EXAMPLES.map((e) => [e.id, e.label])));
    $('f31Preset').append(...F.options(D.PRESETS.map((p) => [p.id, p.label])));
    $('f31Build').textContent = `Build ${BUILD}.`;
    if (!F.load()) state.kase = C.example('np');
    F.giveSlots();
    F.steps.start(state.kase);
    setWidth(state.sideWidth);
    fold();
    if (window.KvotInfo) KvotInfo.setup({ topics: F.TOPICS, onMore: (more) => F.helpAt(more.id) });
    Object.assign(F, { draw, showTab, settle });
    F.drawCase(true);
    F.drawFiles();
    F.initDrop();
    showTab(state.tab);
    F.status('');
    document.documentElement.addEventListener('kvot-theme-change', () => { if (dark === null) { F.drawCase(); draw(); } });
    window.addEventListener('resize', () => setWidth(state.sideWidth));
    window.addEventListener('hashchange', () => { if (location.hash.startsWith('#case=')) F.openLink(); else F.helpAt(location.hash.slice(1)); });
    await F.openLink();
    if (!F.busy() && (!state.result || state.result.stale)) F.run();   // a link's case too, also where it is not run as it is changed
    if (location.hash.length > 1) F.helpAt(location.hash.slice(1));
  }

  window.F31Page = Object.freeze({
    getState: () => state, run: () => F.run(), showTab, loadExample, fmt, build: BUILD,
    outputAt: (i, t) => (state.result ? F.R.valueAt(state.result, i, t) : NaN),
  });
  start();
}(window.F31));
