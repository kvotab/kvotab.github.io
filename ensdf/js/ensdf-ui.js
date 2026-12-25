/* ==========================================================================
   ENSDF.HTML, THE PAGE: STARTED

   The page put together and started: the databases it reads, the nuclide
   selected and the way back to the places before, the chart, its legend
   and what is picked out on it, the views, the panel's width and the full
   window. The map of the page's files is in ensdf-ui-core.js.

   Databases. The page starts on the newest release built into the site. A
   visitor can open another -- a release zip from the NNDC archive, or ENSDF
   text files -- which is read in a worker, never uploaded, and kept in this
   browser so the database menu can switch back to it later. NNDC's server
   sends no CORS header, so the page cannot fetch a release from there by
   itself. The menu lists every release in NNDC's archive anyway, and
   choosing one that is not to hand says which file to download and opens it
   once it is here. Where each of those comes from is ensdf-sources.js,
   which Radionuclide Decay Chains (rdc.html) uses as well.

   ENSDFPage, at the end, is for the browser tests: the state and the chart
   to read, a nuclide to select and files to open.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, TABS, VIEWS, saveState, loadState, supHtml, statedModes, assumedBranches, fmtDate, lifeOption, showTip, hideTip, download, cell,
    // ensdf-ui-panel.js
    renderPanel,
    // ensdf-ui-radiation.js
    renderRadiation, setupRadiation,
    // ensdf-ui-chain.js
    renderChainView, renderChainControls, setupChainView,
    // ensdf-ui-scheme.js
    renderScheme, setupScheme,
    // ensdf-ui-inventory.js
    renderInventory, setupInventory,
    // ensdf-ui-find.js
    setupSearch, setupLines, renderFind,
    // ensdf-ui-lists.js
    setupLists,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const DOM = KVOT_ENSDF_DOM;
  const SRC = KVOT_ENSDF_SOURCES;
  const IDB = SRC.IDB;
  const MENU = KVOT_ENSDF_MENU;

  /* ---------------------------------------------------------------------
     Status line
     --------------------------------------------------------------------- */
  function status(text, tone) {
    const el = $('nzStatus');
    el.textContent = text;
    el.title = text;
    el.className = 'nz-status' + (tone ? ' ' + tone : '');
  }

  function sourceStatus() {
    if (!state.source) return;
    const r = state.source.summary.release;
    status(`${state.source.label} · ${r.nuclides.toLocaleString('en')} nuclides · ${r.datasets.toLocaleString('en')} data sets`);
  }

  /* ---------------------------------------------------------------------
     Databases
     --------------------------------------------------------------------- */
  async function useSource(src) {
    state.source = src;
    state.idx = C.index(src.summary);
    state.details = new Map();
    state.dbKey = src.key;
    chart.setIndex(state.idx);
    renderDbMenu();
    sourceStatus();
    renderLegend();
    /* What was picked out was found in the database before. */
    pickOnChart(null);
    /* Keep the nuclide the reader was on, if the new database has it. */
    if (state.sel && state.idx.get(state.sel.z, state.sel.a)) {
      const n = state.idx.get(state.sel.z, state.sel.a);
      select({ z: state.sel.z, a: state.sel.a, k: Math.min(state.sel.k, n.s.length - 1) }, { from: 'db', keepView: true });
    } else if (state.sel) {
      state.sel = null;
      state.root = null;
      state.chain = null;
      chart.select(null);
      chart.setChain(null);
      renderPanel();
      renderChainView();
      renderScheme();
    } else {
      renderPanel();
      renderScheme();
    }
    renderFind();
    saveState();
  }

  async function switchDb(key) {
    if (!key || (state.source && state.source.key === key)) return;
    if (key.startsWith('n:')) {
      /* Not to hand: say where to get it, and stay on the database in use. */
      renderDbMenu();
      MENU.showGet('nzGet', state.archive, key.slice(2), GET_WORDS);
      return;
    }
    state.loading = true;
    try {
      if (key.startsWith('b:')) {
        const rel = state.releases.find((r) => `b:${r.id}` === key);
        if (!rel) throw new Error('that release is not on this site');
        status(`Loading ${rel.label}…`);
        await useSource(await SRC.builtinSource(rel));
      } else if (key.startsWith('s:')) {
        const rec = (await IDB.list()).find((r) => r.key === key.slice(2));
        if (!rec) throw new Error('that database is no longer stored in this browser');
        await readAndUse(rec.files, rec);
      } else if (key.startsWith('o:') && state.transient && state.transient.key === key) {
        /* Opened in this visit where the browser would not keep it: still
           here, as read. */
        await useSource(state.transient.src);
      }
    } catch (e) {
      reportFailure('ensdf:switchDb', e, { userMessage: 'The database could not be opened.' });
      renderDbMenu();
      sourceStatus();
    } finally {
      state.loading = false;
    }
  }

  async function readAndUse(files, rec) {
    const names = files.map((f) => f.name || 'file').join(', ');
    status(`Reading ${names}…`);
    const t0 = performance.now();
    /* Kept for next time, if the browser lets us. */
    const res = await SRC.read(files, rec, (p) => status(`Reading ${names}: ${p.done} of ${p.total} files`));
    const src = res.src;
    const r = src.summary.release;
    if (!rec) MENU.afterRead(state, res);
    await useSource(src);
    notifyUser(`${src.label}: ${r.nuclides.toLocaleString('en')} nuclides read in ${((performance.now() - t0) / 1000).toFixed(1)} s.`, { tone: 'success' });
  }

  /* The menu of databases, as ensdf-menu.js lists them. */
  function renderDbMenu() {
    const sel = $('nzDb');
    const ensdf = MENU.entries(state);
    sel.innerHTML = MENU.optgroups([
      ['On this site', ensdf.here],
      ['Opened in this browser', ensdf.opened],
      ['At NNDC: download, then open', ensdf.nndc],
    ]);
    if (state.source) sel.value = state.source.key;
    $('nzForget').hidden = !(state.source && state.source.key.startsWith('s:'));
  }

  /* A release in NNDC's archive that is not to hand: the dialog that says
     how to get it, as ensdf-menu.js says it, in this page's classes and words. */
  const GET_WORDS = { dim: 'nz-dim', warn: 'nz-note-warn', list: 'nz-files', lacks: 'the chart will have', kept: 'in the menu' };
  const closeGet = () => MENU.closeGet('nzGet');

  /* ---------------------------------------------------------------------
     Selection
     --------------------------------------------------------------------- */
  function hashFor(sel) {
    const n = state.idx && state.idx.get(sel.z, sel.a);
    return n ? C.name(sel.z, sel.a, sel.k, n).key : '';
  }

  /* A state of a nuclide in this database, held to the states it has: null if it has none. */
  function stateIn(s) {
    const n = s && state.idx && state.idx.get(s.z, s.a);
    return n ? { z: s.z, a: s.a, k: Math.max(0, Math.min(s.k || 0, Math.max(0, n.s.length - 1))) } : null;
  }

  /**
   * @param {{z, a, k}} sel
   * @param {{from?: string, keepView?: boolean, centre?: boolean, root?: {z, a, k}}} [how]
   *   from 'chain' keeps the chain where it starts; everything else moves
   *   the start of the chain to the new selection, or to `root`, a place in
   *   the history's own. `from` also says whether the reader went somewhere
   *   (see remember()).
   */
  function select(sel, how = {}) {
    if (!state.idx) return;
    const s = stateIn(sel);
    if (!s) return;
    state.sel = s;
    const root = stateIn(how.root);
    if (root) state.root = root;
    else if (how.from !== 'chain') state.root = { ...state.sel };
    state.levelsAll = false;
    state.radAll = false;
    if (['search', 'hash', 'start', 'history'].includes(how.from)) chart.centreOn(sel.z, sel.a, 30);
    chart.select(state.sel, how.centre !== false && how.from !== 'chart' && how.from !== 'keys');
    computeChain();
    renderPanel();
    renderChainView();
    renderScheme();
    remember(how.from);
    saveState();
  }

  /* ---------------------------------------------------------------------
     Back
     --------------------------------------------------------------------- */
  /*
    Every place the reader goes to is an entry in the browser's history, so
    that Back -- the toolbar's, or the browser's own -- returns to where they
    were: the nuclide selected, the start of the chain and which way it
    runs, the view and the tab. A click on the chart, on a box of the chain
    or on a link, a search and a new start of the chain go somewhere; a run
    of arrow-key steps over the chart is one place, the last; the tab, the
    view and the chain's direction change the place the reader is at.
  */
  let histIndex = 0;       // this entry's number among the page's own entries: 0 is the first
  let lastFrom = '';       // what made the place: arrow-key steps go on in their own
  const GOES = ['chart', 'keys', 'chain', 'panel', 'search', 'test'];

  /* A place in words, for the Back button's title: "234Th, in the chain of 238U". */
  function placeText(p) {
    const nm = (s) => { const n = s && state.idx && state.idx.get(s.z, s.a); return n ? C.name(s.z, s.a, s.k, n).text : ''; };
    const sel = nm(p.sel), root = nm(p.root);
    if (!sel) return '';
    if (!root || root === sel) return sel;
    return `${sel}, in the ${p.dir === 'up' ? 'parents' : 'chain'} of ${root}`;
  }

  let lastPlace = null;    // the place last remembered, for an entry the browser made itself

  function remember(from) {
    if (!state.sel) return;
    const cur = history.state && history.state.nz ? history.state : null;
    const here = { nz: 1, sel: state.sel, root: state.root, dir: state.chainOpt.dir, view: state.view, tab: state.tab };
    const same = cur && ['sel', 'root'].every((f) => cur[f] && here[f] && cur[f].z === here[f].z && cur[f].a === here[f].a && cur[f].k === here[f].k);
    const go = !!cur && !same && GOES.includes(from) && !(from === 'keys' && lastFrom === 'keys');
    const h = '#' + hashFor(state.sel);
    try {
      if (go) {
        history.pushState({ ...here, i: histIndex + 1, back: placeText(cur) }, '', h);
        histIndex += 1;
      } else {
        /* An address typed in, or a plain link followed, is an entry the browser made, with nothing in it yet. */
        const back = cur ? cur.back : from === 'hash' && lastPlace ? placeText(lastPlace) : '';
        history.replaceState({ ...here, i: histIndex, back }, '', h);
      }
    } catch (e) { /* file:// in some browsers */ }
    lastFrom = from;
    lastPlace = here;
    renderBack();
  }

  /* A place from the history, as it was left. */
  function goTo(p) {
    if (!state.idx || !stateIn(p.sel)) return;
    if ((p.dir === 'up' || p.dir === 'down') && p.dir !== state.chainOpt.dir) {
      state.chainOpt.dir = p.dir;
      $('nzChainDir').value = p.dir;
    }
    if (TABS.includes(p.tab)) state.tab = p.tab;
    if (VIEWS.includes(p.view) && p.view !== state.view) showView(p.view);
    select(p.sel, { from: 'history', root: p.root });
  }

  function renderBack() {
    const b = $('nzBack');
    const p = history.state && history.state.nz ? history.state : null;
    const on = !!p && histIndex > 0;
    b.disabled = !on;
    b.title = on ? `Back to ${p.back || 'the place before'}` : 'Nothing to go back to yet';
    b.setAttribute('aria-label', on ? b.title : 'Back');
  }

  /* The database, start and settings the chain on show was built for: the
     same again give the same chain, which is kept -- and with it the
     drawing's layout, so that a click on a box among a few hundred parents
     does not lay them all out again. */
  let chainFor = null;
  function computeChain() {
    if (!state.root || !state.idx) { state.chain = null; chainFor = null; chart.setChain(null); return; }
    const r = state.root;
    const life = lifeOption();
    const sig = [r.z, r.a, r.k, state.chainOpt.minBranch, life.id, state.chainOpt.dir].join('|');
    if (!state.chain || !chainFor || chainFor.idx !== state.idx || chainFor.sig !== sig) {
      state.chain = C.buildChain(state.idx, r.z, r.a, r.k, { minBranch: state.chainOpt.minBranch, minHalfLifeS: life.life, minIsomerS: life.iso, up: state.chainOpt.dir === 'up' });
      chainFor = { idx: state.idx, sig };
    }
    if (!state.chainOpt.overlay) { chart.setChain(null); return; }
    const cells = new Set();
    const arrows = [];
    for (const nd of state.chain.nodes) if (nd.kind !== 'fission') cells.add(nd.z * 1000 + nd.a);
    const drawn = new Set();
    for (const e of state.chain.edges) {
      if (e.to.kind === 'fission' || (e.from.z === e.to.z && e.from.a === e.to.a)) continue;
      /* A direct arrow and one through a left-out isomer join the same two cells. */
      const pair = `${e.from.z},${e.from.a}>${e.to.z},${e.to.a}`;
      if (drawn.has(pair)) continue;
      drawn.add(pair);
      arrows.push({ z0: e.from.z, n0: e.from.a - e.from.z, z1: e.to.z, n1: e.to.a - e.to.z, faint: e.pct === null || e.inferred });
    }
    chart.setChain({ cells, arrows, dim: false });
  }

  function pickFromQuery(q) {
    const p = C.parseQuery(q);
    if (!p || !state.idx) return null;
    if (p.a === undefined) {
      /* An element alone: a stable isotope if it has one -- the best studied,
         by number of data sets, standing in for the most abundant, which ENSDF
         does not record -- otherwise its longest-lived isotope. */
      const iso = state.idx.list.filter((n) => n.z === p.z && n.s.length && !n.hidden);
      if (!iso.length) return null;
      const rank = (n) => (n.s[0].st ? [1, n.nd || 0] : [0, n.s[0].ts || 0]);
      iso.sort((x, y) => { const rx = rank(x), ry = rank(y); return (ry[0] - rx[0]) || (ry[1] - rx[1]); });
      return { z: p.z, a: iso[0].a, k: 0 };
    }
    const n = state.idx.get(p.z, p.a);
    if (!n) return null;
    const k = C.stateForLabel(n, p.iso);
    return { z: p.z, a: p.a, k: k < 0 ? 0 : k };
  }

  /* ---------------------------------------------------------------------
     Views and the legend
     --------------------------------------------------------------------- */
  function setView(view) {
    showView(view);
    renderChainView();
    remember('view');
    saveState();
  }

  /* A view's tab and pane, before it is drawn. */
  function showView(view) {
    state.view = view;
    document.querySelectorAll('.nz-views [data-view]').forEach((b) => {
      const on = b.dataset.view === view;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('[data-viewpane]').forEach((p) => { p.hidden = p.dataset.viewpane !== view; });
    $('nzChartTools').hidden = view !== 'chart';
    /* The chain settings are the chart's and the chain's: faint and out of reach in the other views (ensdf.css). */
    const opts = document.querySelector('.nz-chainopts');
    const away = view !== 'chart' && view !== 'chain';
    opts.classList.toggle('nz-away', away);
    opts.inert = away;
    if (view === 'chart') chart.resize();
    if (view === 'scheme') renderScheme();
    if (view === 'lines') renderFind();
  }

  /* The legend unfolded: as the reader left it, or by the room the chart has. */
  let chartSmall = false;
  const legendOpen = () => state.legend.open ?? !chartSmall;

  function renderLegend() {
    const box = $('nzLegend');
    const mode = state.colour;
    const spec = C.COLOUR_MODES[mode];
    const theme = chart.theme;
    const pal = C.PALETTE[theme];
    const items = [];
    const open = legendOpen();
    const held = new Set(state.legend.held);
    const sw = (colour) => `<span class="nz-sw" style="background:${esc(colour)}"></span>`;
    /* An entry is a button: a press holds its class picked out on the chart, and another lets it go. */
    const item = (cls, colour, label) => `<li data-cls="${esc(String(cls))}"><button type="button" class="nz-legend-item" data-on-click="nz:legendHold" aria-pressed="${held.has(String(cls))}">${sw(colour)}<span>${label}</span></button></li>`;
    /* The heading folds the legend away and brings it back; "Show all" lets go of every class held. */
    const head = (title, classes) => `<div class="nz-legend-head"><button type="button" class="nz-legend-fold" data-on-click="nz:legendFold" aria-expanded="${open}" aria-controls="nzLegendBody"><svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5"/></svg><span>${title}</span></button>${classes ? `<button type="button" class="nz-link nz-legend-clear" data-on-click="nz:legendClear"${held.size ? '' : ' hidden'}>Show all</button>` : ''}</div>`;
    const body = (html) => `<div class="nz-legend-body" id="nzLegendBody"${open ? '' : ' hidden'}>${html}</div>`;
    box.classList.toggle('holding', held.size > 0 && (mode === 'halflife' || mode === 'mode'));
    if (mode === 'halflife') {
      items.push(item(-2, pal.stable, 'stable'));
      C.HALF_LIFE_CLASSES.forEach((c, i) => items.push(item(i, pal.halfLife[i], supHtml(c.label))));
      items.push(item(-1, pal.unknown, 'not known'));
      box.innerHTML = head('Half-life of the ground state', true) + body(`<ul class="nz-legend-list">${items.join('')}</ul>`);
    } else if (mode === 'mode') {
      for (const [k, label] of C.MODE_LEGEND) items.push(item(k, pal.mode[k], supHtml(label)));
      box.innerHTML = head('Main decay mode', true) + body(`<ul class="nz-legend-list">${items.join('')}</ul>`);
    } else {
      const d = chart.domain;
      if (!d) { box.innerHTML = head(supHtml(spec.label), false) + body('<p class="nz-dim">No values.</p>'); return; }
      const stops = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const v = d.kind === 'diverging' ? d.lo + (d.hi - d.lo) * t : (d.kind === 'log' ? Math.pow(10, d.lo + (d.hi - d.lo) * t) : d.lo + (d.hi - d.lo) * t);
        stops.push(C.scaleColour(d, v, theme));
      }
      const fmt = (x) => (mode === 'year' ? String(Math.floor(x)) : Math.abs(x) >= 1000 ? `${String(+(x / 1000).toPrecision(3))} MeV` : `${String(+x.toPrecision(3))} keV`).replace(/^-/, '−');
      const lo = d.kind === 'log' ? Math.pow(10, d.lo) : d.lo, hi = d.kind === 'log' ? Math.pow(10, d.hi) : d.hi;
      box.innerHTML = head(supHtml(spec.label), false) + body(`
        <div class="nz-ramp" style="background:linear-gradient(90deg,${stops.map(esc).join(',')})"></div>
        <div class="nz-ramp-ticks"><span>${esc(fmt(lo))}</span>${d.kind === 'diverging' ? '<span>0</span>' : ''}<span>${esc(fmt(hi))}${mode === 'year' ? '' : ' or more'}</span></div>
        <ul class="nz-legend-list"><li>${sw(pal.unknown)}<span>no value</span></li></ul>
        <p class="nz-legend-note">${esc(spec.note || '')}</p>`);
    }
  }

  /* ---------------------------------------------------------------------
     What is picked out on the chart
     --------------------------------------------------------------------- */
  /*
    The chart draws faint whatever is not picked out. Three things pick out:
    the legend's classes that are held, by a press on each; the class under
    the pointer, for as long as it is there; and a set of nuclides found
    elsewhere (the Find nuclides view's). A nuclide is drawn in full where it is
    in every one of those that is in use: of the classes held or pointed at,
    and among the nuclides found.
  */
  let legendPoint = null;   // the class under the pointer
  let legendQuiet = null;   // the class just pressed: the pointer still on it shows nothing more

  function applyHighlight() {
    const classes = state.colour === 'halflife' || state.colour === 'mode' ? new Set(state.legend.held) : new Set();
    if (legendPoint !== null) classes.add(legendPoint);
    const ids = state.pick ? state.pick.ids : null;
    if (!classes.size && !ids) { chart.setHighlight(null); return; }
    chart.setHighlight((n, c) => (!classes.size || classes.has(String(c))) && (!ids || ids.has(n.z * 1000 + n.a)));
  }

  /* The entries as held, without drawing the legend again: the pointer and the keyboard stay on the one pressed. */
  function markLegend() {
    const box = $('nzLegend');
    const held = new Set(state.legend.held);
    box.classList.toggle('holding', held.size > 0);
    for (const li of box.querySelectorAll('li[data-cls]')) li.firstElementChild.setAttribute('aria-pressed', String(held.has(li.dataset.cls)));
    const clear = box.querySelector('.nz-legend-clear');
    if (clear) clear.hidden = !held.size;
  }

  function setupLegend() {
    const box = $('nzLegend');
    box.addEventListener('pointerover', (ev) => {
      /* A finger does not point: its press holds. */
      if (ev.pointerType === 'touch') return;
      const li = ev.target.closest('li[data-cls]');
      const cls = li ? li.dataset.cls : null;
      if (cls !== null && cls === legendQuiet) return;
      legendQuiet = null;
      if (cls === legendPoint) return;
      legendPoint = cls;
      applyHighlight();
    });
    box.addEventListener('pointerleave', () => {
      legendQuiet = null;
      if (legendPoint === null) return;
      legendPoint = null;
      applyHighlight();
    });
    /* Folded by itself where the chart is small, until the reader says otherwise. */
    new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      if (!r.width || !r.height) return;
      const small = r.width < 520 || r.height < 560;
      if (small === chartSmall) return;
      chartSmall = small;
      if (state.legend.open === null && chart) renderLegend();
    }).observe($('nzChart'));
  }

  /* Nuclides picked out on the chart, {ids, text}, or none: the box over the legend says which, and lets them go. */
  function pickOnChart(pick) {
    state.pick = pick && pick.ids.size ? pick : null;
    $('nzPicked').hidden = !state.pick;
    $('nzPickedText').textContent = state.pick ? `Picked out: ${state.pick.text}.` : '';
    if (!chart) return;
    applyHighlight();
    chart.setMarks(state.pick ? state.pick.ids : null);
    /* Shown with all of them in view. */
    if (state.pick) { setView('chart'); chart.frame([...state.pick.ids], 3); }
  }

  /* ---------------------------------------------------------------------
     The chart's hover card
     --------------------------------------------------------------------- */
  function chartTip(n) {
    const box = document.createElement('div');
    const g = n.s && n.s[0];
    const head = document.createElement('div');
    head.className = 'nz-tip-head';
    head.appendChild(DOM.supNodes(C.plainName(n.z, n.a, 0, n)));
    const long = document.createElement('span');
    long.className = 'nz-tip-long';
    long.textContent = C.name(n.z, n.a, 0, n).long;
    head.appendChild(long);
    box.appendChild(head);
    const line = (text, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.appendChild(DOM.supNodes(text)); box.appendChild(d); };
    if (!g) { line('no adopted data'); return box; }
    line(g.st ? 'stable' : `T½ ${C.halfLifeText(g, true)}${C.halfLifeAlt(g) && !/ y$/.test(C.halfLifeText(g)) ? ` (${C.halfLifeAlt(g)})` : ''}`);
    const modes = statedModes(g);
    const inf = assumedBranches(g).map((b) => `${C.modeText(b[0])} ${C.pctText(b[1])} (inferred)`);
    if (modes.length || inf.length) line(modes.concat(inf).join(', '));
    const bits = [];
    if (g.j) bits.push(`Jπ ${g.j}`);
    if (n.s.length > 1) bits.push(`${n.s.length - 1} isomer${n.s.length > 2 ? 's' : ''}`);
    if (bits.length) line(bits.join(' · '), 'nz-tip-dim');
    if (n.aq) line(`adopted data set: ${n.aq.toLowerCase()}`, 'nz-tip-dim');
    const mode = state.colour;
    if (mode !== 'halflife' && mode !== 'mode') {
      const v = C.COLOUR_MODES[mode].get(n);
      line(`${C.COLOUR_MODES[mode].label} ${Number.isFinite(v) ? (mode === 'year' ? fmtDate(n.ev[1]) : `${v} keV`) : '—'}`, 'nz-tip-dim');
    }
    return box;
  }

  /* ---------------------------------------------------------------------
     The chart saved
     --------------------------------------------------------------------- */
  const releaseTag = () => (state.source ? state.source.summary.release.id || 'ensdf' : 'ensdf');

  function chartCsv() {
    const head = ['Z', 'N', 'A', 'nuclide', 'element', 'half-life', 'half-life unc', 'half-life (s)', 'J pi', 'decay modes', 'Q(beta-) keV', 'dQ', 'S(n) keV', 'dS(n)', 'S(p) keV', 'dS(p)', 'Q(alpha) keV', 'dQ(alpha)', 'E(2+) keV', 'isomers', 'evaluated', 'citation'];
    const rows = [head.map(cell).join(',')];
    for (const n of state.idx.list) {
      const g = n.s && n.s[0];
      const q = n.q || [];
      const modes = g ? (g.dm || []).map((d) => `${d[0]}${d[1] === '=' ? '=' : ' ' + d[1] + ' '}${d[2]}${d[3] ? ' ' + d[3] : ''}`).join('; ') : '';
      rows.push([n.z, n.a - n.z, n.a, C.name(n.z, n.a, 0, n).text, C.ELEMENTS[n.z] ? C.ELEMENTS[n.z][1] : '', g ? (g.st ? 'stable' : g.t) : '', g ? g.dt || '' : '', g && g.ts !== undefined ? g.ts : (g && g.st ? 'Infinity' : ''), g ? g.j : '', modes,
        q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], n.e2 || '', Math.max(0, (n.s || []).length - 1), n.ev ? n.ev[1] : '', n.ev ? n.ev[4] : ''].map(cell).join(','));
    }
    download(`ensdf-${releaseTag()}-ground-states.csv`, rows.join('\r\n'), 'text/csv');
  }

  /* ---------------------------------------------------------------------
     Opening files
     --------------------------------------------------------------------- */
  async function openChosen(files) {
    files = MENU.filesToRead(files, closeGet);
    if (!files) return;
    try {
      await readAndUse(files, null);
    } catch (e) {
      reportFailure('ensdf:open', e, { userMessage: 'The ENSDF file could not be read.' });
      sourceStatus();
    }
  }

  /* ---------------------------------------------------------------------
     The panel's width
     --------------------------------------------------------------------- */
  function applyPanelWidth() {
    if (state.panelWidth) $('nz').style.setProperty('--nz-panel-width', `${state.panelWidth}px`);
    else $('nz').style.removeProperty('--nz-panel-width');
  }

  /* The panel's width, dragged or stepped: at least 330 px, and no more
     than leaves the chart 360 of the window. */
  function setPanelWidth(w) {
    const max = Math.max(320, window.innerWidth - 360);
    state.panelWidth = Math.round(Math.max(330, Math.min(max, w)));
    applyPanelWidth();
  }

  function setupResize() {
    const handle = $('nzResize');
    let start = null, moved = 0;
    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button) return;
      moved = 0;
      start = { x: ev.clientX, y: ev.clientY, w: $('nzPanel').getBoundingClientRect().width };
      handle.setPointerCapture(ev.pointerId);
      handle.classList.add('active');
    });
    handle.addEventListener('pointermove', (ev) => {
      if (!start) return;
      moved = Math.max(moved, Math.hypot(ev.clientX - start.x, ev.clientY - start.y));
      setPanelWidth(start.w - (ev.clientX - start.x));
    });
    /* Where nothing scrolls, a finger that has gone a short way has tapped as well, and the tap
       presses what is nearest: not when it has moved the edge. */
    handle.addEventListener('touchend', (ev) => { if (moved > 3 && ev.cancelable) ev.preventDefault(); });
    const end = () => { if (start) { start = null; handle.classList.remove('active'); saveState(); } };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('dblclick', () => { state.panelWidth = null; applyPanelWidth(); saveState(); });
    handle.addEventListener('keydown', (ev) => {
      const d = ev.key === 'ArrowLeft' ? 24 : ev.key === 'ArrowRight' ? -24 : 0;
      if (!d) return;
      ev.preventDefault();
      setPanelWidth($('nzPanel').getBoundingClientRect().width + d);
      saveState();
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

  function setFull(on) {
    document.documentElement.classList.toggle('nz-full', !!on);
    try { localStorage.setItem(FULL_KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable: for this visit only */ }
    fullState();
  }

  function fullState() {
    const on = document.documentElement.classList.contains('nz-full');
    const b = $('nzFull');
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Show the site’s header and footer again' : 'Full window: the chart without the site’s header and footer';
  }

  /* ---------------------------------------------------------------------
     Start
     --------------------------------------------------------------------- */
  let chart = null;

  async function start() {
    const saved = loadState();
    applyPanelWidth();
    fullState();
    $('nzColour').value = state.colour;
    renderChainControls();
    setupSearch();
    /* The (i) and its panel are the site's (kvot-info.js); each view adds its own topic. */
    KvotInfo.setup({ onMore: () => { state.tab = 'about'; renderPanel(); saveState(); } });
    setupRadiation();
    setupLines();
    setupLists();
    setupScheme();
    chart = KVOT_ENSDF_CHART.createChart($('nzChart'), {
      onSelect: (s) => select(s, { from: s.via === 'key' ? 'keys' : 'chart', centre: s.via !== 'chart' }),
      onHover: (n, x, y) => { if (n) showTip(chartTip(n), x, y); else hideTip(); },
    });
    chart.setMode(state.colour);
    document.documentElement.addEventListener('kvot-theme-change', () => { renderLegend(); if (state.view === 'chain') renderChainView(); renderScheme(); if (state.tab === 'inventory') renderInventory(); if (state.tab === 'radiation') renderRadiation(); });
    setupInventory();
    setupResize();
    MENU.dropFiles($('nz'), 'dropping', openChosen);
    /* The panel's row of tabs stands as tall as the main area's, which holds
       the chain settings too and puts them above its tabs where they do not
       fit beside them: so the lines under the two rows meet (ensdf.css). */
    const viewRow = document.querySelector('.nz-views');
    /* Set in the next frame: set inside the observer's own call, it would
       change the size of the Inventory pane, which is observed as well, and
       set off a resize loop. */
    let tabRow = 0;
    new ResizeObserver(() => {
      if (tabRow) return;
      tabRow = requestAnimationFrame(() => { tabRow = 0; $('nz').style.setProperty('--nz-tabrow', `${viewRow.getBoundingClientRect().height}px`); });
    }).observe(viewRow);
    setupChainView();
    setView(state.view);
    renderPanel();

    /* The NNDC archive only adds to the menu, and may come after the rest;
       the menu is drawn again with it once the rest of it is known. */
    let menuReady = false;
    SRC.archive().then((archive) => { state.archive = archive; if (menuReady) renderDbMenu(); }, () => {});
    try {
      state.releases = await SRC.releases();
    } catch (e) {
      state.releases = [];
    }
    try { state.stored = await IDB.list(); } catch (e) { state.stored = []; }
    menuReady = true;
    let key = state.dbKey;
    const known = (k) => (k.startsWith('b:') && state.releases.some((r) => `b:${r.id}` === k)) || (k.startsWith('s:') && state.stored.some((s) => `s:${s.key}` === k));
    if (!key || !known(key)) key = state.releases.length ? `b:${state.releases[0].id}` : (state.stored[0] ? `s:${state.stored[0].key}` : '');
    if (!key) {
      status('No ENSDF release is installed on this site. Open one with “Open ENSDF…”.', 'warn');
      renderDbMenu();
      return;
    }
    await switchDb(key);
    if (!state.source && state.releases.length) await switchDb(`b:${state.releases[0].id}`);
    /* An entry of the page's own history (a reload, or Back from another
       page to one of its places) is that place; otherwise the address, or
       the nuclide selected when the page was last left. */
    const kept = history.state && history.state.nz ? history.state : null;
    if (kept) histIndex = kept.i || 0;
    const fromHash = decodeURIComponent(location.hash.slice(1));
    const pick = (fromHash && pickFromQuery(fromHash)) || (saved && saved.sel && state.idx && state.idx.get(saved.sel.z, saved.sel.a) ? saved.sel : null);
    if (kept && stateIn(kept.sel)) goTo(kept);
    else if (pick) select(pick, { from: 'start' });
    window.addEventListener('popstate', (ev) => {
      const p = ev.state;
      if (!p || !p.nz) return;   // an address typed in: the hashchange takes it
      histIndex = p.i || 0;
      goTo(p);
    });
    window.addEventListener('hashchange', () => {
      const p = pickFromQuery(decodeURIComponent(location.hash.slice(1)));
      if (!p || (state.sel && p.z === state.sel.z && p.a === state.sel.a && p.k === state.sel.k)) return;
      /* The browser has made an entry for the new address. */
      if (!(history.state && history.state.nz)) histIndex += 1;
      select(p, { from: 'hash' });
    });
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'nz:colour': (ev, el) => {
      /* The classes held were the other colours'. */
      state.colour = el.value;
      state.legend.held = [];
      legendPoint = null;
      chart.setMode(state.colour);
      renderLegend();
      applyHighlight();
      saveState();
    },
    'nz:legendHold': (ev, el) => {
      const cls = el.closest('li').dataset.cls;
      const held = state.legend.held;
      if (held.includes(cls)) held.splice(held.indexOf(cls), 1); else held.push(cls);
      legendQuiet = cls;
      legendPoint = null;
      markLegend();
      applyHighlight();
    },
    'nz:legendClear': () => { state.legend.held = []; legendPoint = null; markLegend(); applyHighlight(); $('nzLegend').querySelector('.nz-legend-fold').focus(); },
    'nz:legendFold': () => {
      state.legend.open = !legendOpen();
      renderLegend();
      $('nzLegend').querySelector('.nz-legend-fold').focus();
      saveState();
    },
    'nz:pickClear': () => pickOnChart(null),
    'nz:db': (ev, el) => switchDb(el.value),
    'nz:open': () => $('nzFile').click(),
    'nz:getOpen': () => { closeGet(); $('nzFile').click(); },
    'nz:getClose': () => closeGet(),
    'nz:fileChosen': (ev, el) => { const f = [...el.files]; el.value = ''; openChosen(f); },
    'nz:forget': async () => {
      if (!state.source || !state.source.key.startsWith('s:')) return;
      const key = state.source.key.slice(2);
      try { await IDB.remove(key); state.stored = await IDB.list(); } catch (e) { reportFailure('ensdf:forget', e); }
      if (state.releases.length) await switchDb(`b:${state.releases[0].id}`);
      renderDbMenu();
      notifyUser('The opened database is no longer kept in this browser.');
    },
    'nz:full': () => setFull(!document.documentElement.classList.contains('nz-full')),
    'nz:view': (ev, el) => setView(el.dataset.view),
    'nz:back': () => { if (histIndex > 0) history.back(); },
    'nz:go': (ev, el) => { ev.preventDefault(); select({ z: +el.dataset.z, a: +el.dataset.a, k: +el.dataset.k }, { from: state.view === 'chain' ? 'chain' : 'panel' }); },
    'nz:overlay': (ev, el) => { state.chainOpt.overlay = el.checked; computeChain(); saveState(); },
    'nz:chainFrame': () => {
      if (!state.chain) return;
      /* The chain on the chart: with the chart's Chain box off there would be none to see, so it is ticked. */
      if (!state.chainOpt.overlay) { state.chainOpt.overlay = true; $('nzOverlay').checked = true; computeChain(); }
      setView('chart');
      chart.frame([...new Set(state.chain.nodes.filter((n) => n.kind !== 'fission').map((n) => n.z * 1000 + n.a))]);
    },
    'nz:zoomIn': () => chart.zoom(1.5),
    'nz:zoomOut': () => chart.zoom(1 / 1.5),
    'nz:fit': () => chart.fit(),
    'nz:chartPng': () => chart.toBlob((b) => download(`chart-of-nuclides-${releaseTag()}.png`, b)),
    'nz:chartCsv': () => { if (state.idx) chartCsv(); },
  });

  window.ENSDFPage = {
    get state() { return state; },
    get chart() { return chart; },
    select: (q) => { const p = typeof q === 'string' ? pickFromQuery(q) : q; if (p) select(p, { from: 'test' }); return p; },
    openFiles: (files) => openChosen(files),
  };

  function boot() {
    setupLegend();
    start().catch((e) => reportFailure('ensdf:start', e, { userMessage: 'The chart could not be loaded.' }));
  }
  // Started when the page is parsed, and never before this file has given ui its names, below.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else queueMicrotask(boot);

  // What the files after this one use of it.
  Object.assign(ui, {
    select, remember, computeChain, pickFromQuery, pickOnChart, setView,
  });
}(EnsdfUI));
