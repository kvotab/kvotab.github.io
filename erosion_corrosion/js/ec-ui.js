/* ==========================================================================
   EROSION_CORROSION.HTML: THE PAGE PUT TOGETHER

   The tabs and what is drawn on each, the controls that say how it is shown,
   the Export menus, the handle between the settings and the work area, the
   keys, the paper, and the start of the page. What a control does is named
   in its data-on-* attribute; the names are registered here.

   One more global: ECPage, a window on the state for the browser test.
   ========================================================================== */
/* global registerActions, KvotInfo */
(function (F) {
  'use strict';

  const { $, C, H, HS, R, state, BUILD } = F;
  const root = document.querySelector('.ec');

  /* ----------------------------------------------------------------------
     The tabs. On a phone the settings are one of them; beside a work area
     wide enough they stand to the left of it.
     ---------------------------------------------------------------------- */

  const DRAW = {
    settings: () => {}, summary: F.drawSummary, failures: F.drawFailures, histogram: F.drawHistogram, time: F.drawTime, distributions: F.drawDist,
    holes: F.drawHoles, compare: F.drawCompare, vary: F.drawVary, help: F.drawHelp,
  };
  const tabs = () => [...document.querySelectorAll('#ecTabs [role="tab"]')];

  function showTab(name, focus) {
    if (!Object.hasOwn(DRAW, name) || (name === 'settings' && !F.phone())) name = 'summary';
    state.tab = name;
    root.dataset.tab = name;
    for (const b of tabs()) {
      const on = b.dataset.tab === name;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (focus) b.focus({ preventScroll: true }); }
    }
    document.querySelectorAll('.ec-pane').forEach((p) => { p.hidden = p.dataset.pane !== name; });
    F.opened(name);
    F.save();
    draw();
  }

  /** What is seen, brought in line with the state: the controls that say how
      results are shown, and the tab that is open. */
  function draw() { F.paint('tab', drawTab); }
  function drawTab() {
    document.querySelectorAll('[data-view]').forEach((c) => {
      const v = state.view[c.dataset.view];
      if (c.type === 'checkbox') c.checked = v; else if (c.tagName === 'SELECT') c.value = v; else F.putField(c, v);
    });
    const many = !!state.run && state.run.out.results.length > 1;
    document.querySelectorAll('[data-many]').forEach((e) => { e.hidden = !many; });
    F.drawStale(state.tab);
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
    const boxes = [...document.querySelectorAll('.ec-pane:not([hidden]) .ec-table-wrap')].filter((e) => {
      const was = barred.has(e);
      const is = e.offsetHeight > e.clientHeight + 4;
      if (is) barred.add(e); else barred.delete(e);
      return was || is;
    });
    for (const px of boxes.length ? ['1px', ''] : []) { for (const e of boxes) e.style.paddingBottom = px; void root.offsetHeight; }
  }
  const widths = new ResizeObserver(settle);
  document.querySelectorAll('.ec-pane').forEach((p) => widths.observe(p));

  $('ecTabs').addEventListener('keydown', (ev) => {
    const all = tabs().filter((b) => b.offsetParent);
    const q = all.indexOf(document.activeElement);
    const to = { ArrowRight: q + 1, ArrowLeft: q - 1, Home: 0, End: all.length - 1 }[ev.key];
    if (q < 0 || to === undefined) return;
    ev.preventDefault();
    showTab(all[(to + all.length) % all.length].dataset.tab, true);
  });
  F.wideEnough.addEventListener('change', () => {
    if (dark !== null) return;   // it is the paper that is narrower: drawn while that is laid out, a chart has its titles astray
    if (state.tab === 'settings') showTab('summary'); else draw();
  });

  /* ----------------------------------------------------------------------
     The Export menus: what is on the tab as a file, the whole run as an
     Excel workbook, the chart as a picture, paper
     ---------------------------------------------------------------------- */

  const name = (what) => `${F.fileName(state.run)}${what ? `_${what}` : ''}`;
  const csv = (text, what, rows, off) => ({ text, hint: 'CSV', off, run: () => F.saveCsv(`${name(what)}.csv`, rows()) });
  const book = () => ({ text: 'All results', hint: 'Excel', off: !state.run, run: () => F.saveExcel(`${name()}.xlsx`, R.workbook(state.run)) });
  const paper = () => ['-', { text: 'Print…', run: () => window.print() }];
  /** The key outputs, a column for each realisation. */
  function keyRows() {
    const many = state.run.out.results.length > 1;
    return [['Output', ...(many ? ['Mean', 'Min', 'Max', ...state.run.names] : ['Value'])], ...R.keyTable(state.run).filter((r) => !r.group).map((r) => [r.label, ...(many ? [r.mean, r.min, r.max] : []), ...r.values])];
  }
  /** The menu's entries for a chart. */
  const chart = (make, what, off, size) => F.pictures(make, () => name(what), off, size);

  const EXPORT = {
    summary: () => [book(), csv('Key outputs', 'key', keyRows, !state.run), ...paper()],
    failures: () => [csv('This table', 'failures', F.failureTable, !state.run), book(), ...paper()],
    histogram: () => {
      const off = !F.histogramHas();
      return [csv('Bars', 'histogram', F.histogramTable, off), csv('Canisters', 'canisters', F.canisterTable, off), book(), '-', ...chart(F.histogramFigure, 'histogram', off), ...paper()];
    },
    time: () => {
      const off = !state.run;
      return [csv('This table', 'time', F.timeRows, off), book(), '-', ...chart(F.timeFigure, 'time', off, { width: 1000, height: 800 }), ...paper()];
    },
    distributions: () => [csv('These curves', `dist_${state.view.distWhich}`, F.distFile, !state.run), book(), '-', ...chart(F.distFigure, `dist_${state.view.distWhich}`, !state.run), ...paper()],
    holes: () => {
      const as = state.view.holesAs;
      const off = !state.run;
      return [csv(as === 'table' ? 'This table' : 'The table', 'holes', F.holeTable, off), book(),
        ...(as === 'map' ? ['-', ...chart(F.mapFigure, 'map', off)] : as === 'one' ? ['-', ...chart(F.copperFigure, 'copper', off)] : []), ...paper()];
    },
    compare: () => {
      const stem = 'cases';
      return [{ text: 'Cases and results', hint: 'Excel', run: () => F.saveExcel(`${stem}.xlsx`, F.compareSheets()) },
        ...F.compareSheets().map(([sheet, rows], j) => ({ text: sheet, hint: 'CSV', run: () => F.saveCsv(`${stem}_${['made', 'results', 'time'][j]}.csv`, rows) })), '-',
        ...F.pictures(F.compareFigure, () => stem), ...paper(), '-', { text: 'Take all out', run: F.dropAll }];
    },
    vary: () => {
      const stem = `${name('variations')}`;
      return [{ text: 'The runs', hint: 'CSV', run: () => F.saveCsv(`${stem}.csv`, F.varyRows()) }, { text: 'The runs', hint: 'Excel', run: () => F.saveExcel(`${stem}.xlsx`, [['Variations', F.varyRows()]]) }, '-', ...F.pictures(F.varyFigure, () => stem), ...paper()];
    },
  };

  /* ----------------------------------------------------------------------
     The handle between the settings and the work area
     ---------------------------------------------------------------------- */

  const WIDTH = 350;
  const handle = $('ecResize');

  const NARROWEST = 260;
  const widest = () => Math.max(280, Math.min(680, Math.round(root.clientWidth * 0.6)));
  const within = (w) => Math.round(Math.min(widest(), Math.max(NARROWEST, w)));

  /** The panel as wide as it was last drawn, or less while the window has no room for that beside the work area. */
  function fitWidth() {
    const now = within(state.sideWidth || WIDTH);
    root.style.setProperty('--ec-side-width', `${now}px`);
    for (const [what, v] of [['now', now], ['min', NARROWEST], ['max', widest()]]) handle.setAttribute(`aria-value${what}`, v);
    return now;
  }

  /** Another width, or its usual one again with null. */
  function setWidth(w) { state.sideWidth = w === null ? null : within(w); fitWidth(); }

  let from = null;   // where it is held
  let gone = 0;      // and how far from there it has been
  handle.addEventListener('pointerdown', (ev) => {
    if (ev.button || !ev.isPrimary) return;
    ev.preventDefault();
    handle.focus({ preventScroll: true, focusVisible: false });     // for the arrow keys; a press needs no mark of where the keyboard is
    handle.setPointerCapture(ev.pointerId);
    from = { x: ev.clientX, y: ev.clientY, w: fitWidth() };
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
    const to = { ArrowLeft: fitWidth() - 16, ArrowRight: fitWidth() + 16, Home: NARROWEST, End: widest(), Enter: null }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    setWidth(to);
    F.save();
  });

  /* ----------------------------------------------------------------------
     Keys: run, a step back, a step on
     ---------------------------------------------------------------------- */

  document.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented || ev.isComposing || ev.altKey || !(ev.metaKey || ev.ctrlKey) || document.querySelector('dialog[open]')) return;
    const at = document.activeElement;
    const typing = !!at && at.matches('input[type="text"], input[type="search"], textarea') && at.value !== (at.dataset.was || '');
    const key = ev.key.toLowerCase();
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

  /** What stands over the tab there: the case, the tab, and in words what its toolbars, which are not printed, are set to. */
  function paperHead() {
    const box = $('ecPaperHead');
    box.replaceChildren();
    const { run, tab } = state;
    if (['settings', 'summary', 'help'].includes(tab) || !(run || tab === 'compare')) return;   // Summary has a heading of its own
    const said = [...document.querySelectorAll('.ec-pane:not([hidden]) .ec-toolbar label')].filter((l) => l.offsetParent).map((l) => {
      const c = l.querySelector('select, input');
      const name = [...l.childNodes].filter((n) => n !== c).map((n) => n.textContent.trim()).join(' ').trim();
      const is = c.tagName === 'SELECT' ? c.selectedOptions[0] && c.selectedOptions[0].text : c.type === 'checkbox' ? c.checked && ' ' : c.value.trim();
      return is ? `${name} ${is}`.trim() : '';
    }).filter(Boolean);
    const title = tabs().find((b) => b.dataset.tab === tab).dataset.label;
    box.append(F.el('h2', { text: tab === 'compare' ? title : `${run.label}: ${title}` }));
    if (tab !== 'compare') box.append(F.el('p', { text: `Hydro data: ${F.T.listed(run.names, 4)}. Sulphide: ${run.sulphide.name}.${state.stale ? ' The settings have been changed since this run.' : ''}` }));
    if (said.length) box.append(F.el('p', { text: `${F.T.capital(said.join('; '))}.` }));
  }

  let dark = null;
  window.addEventListener('beforeprint', () => {
    if (dark !== null) return;
    F.finish();
    dark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.classList.add('ec-paper');
    if (dark) document.documentElement.setAttribute('data-theme', 'light');
    F.onPaper(drawTab);
    paperHead();
  });
  window.addEventListener('afterprint', () => {
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
    dark = null;
    void root.offsetHeight;     // the colours are back before anything may glide again
    document.documentElement.classList.remove('ec-paper');
    draw();
  });

  /* ----------------------------------------------------------------------
     What the controls do
     ---------------------------------------------------------------------- */

  function view(ev, c) {
    const key = c.dataset.view;
    state.view[key] = c.type === 'checkbox' ? c.checked : c.value;
    F.save();
    if (key === 'changedOnly' || key === 'showNames') F.drawFound(); else draw();
  }

  function hist(ev, c) { state.hist[c.dataset.hist] = c.value; F.save(); draw(); }

  /** A search in a table is for as long as the page is open: nothing of it is kept. */
  function find(ev, c) { state.find[c.dataset.find] = c.value.trim(); draw(); }

  registerActions({
    'ec:tab': (ev, b) => showTab(b.dataset.tab), 'ec:view': view, 'ec:hist': hist, 'ec:find': find,
    'ec:histLog': (ev, c) => { state.hist.scale = c.checked ? 'log' : 'linear'; F.save(); draw(); }, 'ec:histPct': (ev, c) => F.histPct(c), 'ec:timeAt': (ev, c) => F.timeAt(c),
    'ec:run': () => F.run(), 'ec:undo': () => F.undo(), 'ec:redo': () => F.redo(),
    'ec:auto': (ev, c) => { state.auto = c.checked; F.save(); if (state.auto && !F.cannot() && (!state.run || state.stale)) F.run(); },
    'ec:open': (ev, b) => $(b.dataset.input).click(), 'ec:files': F.picked(null), 'ec:caseFile': F.picked('case'), 'ec:inflowFile': F.picked('inflow'), 'ec:seriesFile': F.picked('series'),
    'ec:caseName': (ev, c) => F.caseName(c), 'ec:param': (ev, c) => F.param(c), 'ec:findParam': (ev, c) => F.find(c.value),
    'ec:particles': (ev, c) => F.particles(c), 'ec:totalHoles': (ev, c) => F.totalHoles(c), 'ec:inflowOut': () => F.inflowOut(),
    'ec:hsTable': (ev, c) => F.sulphideTable(c), 'ec:hsKind': (ev, c) => F.sulphideKind(c), 'ec:hsField': (ev, c) => F.sulphideField(c),
    'ec:hsUnit': (ev, c) => F.sulphideUnit(c), 'ec:hsText': (ev, c) => F.sulphideText(c), 'ec:hsFileUnit': (ev, c) => F.sulphideFileUnit(c),
    'ec:example': () => F.loadExample(), 'ec:keep': () => F.keepRun(),
    'ec:oneId': (ev, c) => F.oneId(c), 'ec:oneStep': (ev, b) => F.oneStep(Number(b.dataset.by)),
    'ec:study': () => F.runStudy(), 'ec:studyStop': () => F.stopStudy(),
  });

  /* ----------------------------------------------------------------------
     The start
     ---------------------------------------------------------------------- */

  function fold() {
    document.querySelectorAll('details.ec-sec').forEach((d) => {
      if (typeof state.sections[d.id] === 'boolean') d.open = state.sections[d.id];
      d.addEventListener('toggle', () => { if (d.classList.contains('searched')) return; state.sections[d.id] = d.open; F.save(); });
    });
  }

  async function start() {
    F.fillSelect($('ecParticles'), H.PARTICLES, 'first');
    for (const id of ['ecHsUnit', 'ecHsFileUnit']) F.fillSelect($(id), HS.UNITS.map(([u, words]) => [u, words]), 'M');
    document.querySelectorAll('[data-menu]').forEach((box) => F.menu(box, 'Export', () => { F.finish(); return EXPORT[box.dataset.menu](); }));
    for (const b of tabs()) b.dataset.label = b.textContent;
    $('ecBuild').textContent = `Build ${BUILD}.`;
    F.load();
    F.buildParams();
    F.buildHelp();
    F.steps.start(state.kase);
    fitWidth();
    fold();
    if (window.KvotInfo) KvotInfo.setup({ topics: F.TOPICS, onMore: (more) => F.helpAt(more.id) });
    Object.assign(F, { draw, showTab, settle });
    F.drawCase(true);
    F.drawButtons();
    F.initDrop();
    showTab(state.tab);
    F.status(F.cannot());
    document.documentElement.addEventListener('kvot-theme-change', () => { if (dark === null) draw(); });
    window.addEventListener('resize', fitWidth);
    window.addEventListener('hashchange', () => { if (location.hash.startsWith('#case=')) F.openLink(); else F.helpAt(location.hash.slice(1)); });
    await F.openLink();
    if (location.hash.length > 1) F.helpAt(location.hash.slice(1));
  }

  window.ECPage = Object.freeze({ getState: () => state, run: () => F.run(), showTab, loadExample: () => F.loadExample(), changed: () => C.changed(state.kase).map((d) => d.key), build: BUILD });
  start();
}(window.EC));
