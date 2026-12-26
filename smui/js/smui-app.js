/* ==========================================================================
   SMUI.HTML: THE PAGE

   The menu bar (File, Edit, Tables, Rows, Cols, DOE, Analyze, Graph, Help),
   the side panels, and the tabs: Home, one per open table, one per report,
   and Help while it is open. The platforms and commands register themselves:

     SM.platforms.register({
       id: 'distribution', label: 'Distribution', menu: 'Analyze', order: 10,
       launch: { roles, options },          see smui-launch.js
       title(spec, table) -> 'Distributions',
       async render(ctx) { ... },           see smui-report.js
       triangle(ctx) -> the items of the top outline's red triangle,
       info: 'topic key', topics: { key: topic, ... },
       about: 'one paragraph for the Help tab',
       uses: ['statsmodels.stats.weightstats.DescrStatsW', ...],
     });

     SM.commands.register({
       menu: 'Tables', label: 'Sort…', order: 30,
       action(app, column) { ... }, enabled(app) -> bool, context: 'column',
       checked(app) -> bool                 (a ticked item)
       submenu(app, column) -> items   (instead of action, for a submenu)
     });

   The app emits 'table' (the current table changed), 'tableadded',
   'tableremoved' and 'columnselection'.

   A menu path may name a submenu, 'Analyze/Multivariate Methods'. Items
   are sorted by order; a separator goes between hundreds (10-99, 100-199,
   ...), which is how JMP groups its menus.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el, typeIcon, TYPE_LABEL, Emitter } = SM.util;

  /* ---- registries --------------------------------------------------------- */
  const platforms = new Map();
  const commands = [];
  let topicsReady = false;
  const pendingTopics = {};
  const allTopics = {};      // every topic added here, for the dialogs that build on one

  function addTopics(t) {
    if (!t || typeof KvotInfo === 'undefined') return;
    Object.assign(allTopics, t);
    if (topicsReady) KvotInfo.add(t); else Object.assign(pendingTopics, t);
  }

  SM.platforms = Object.freeze({
    register(def) {
      if (!def || !def.id || !def.label || typeof def.render !== 'function') throw new Error('a platform needs an id, a label and render(ctx)');
      platforms.set(def.id, def);
      addTopics(def.topics);
    },
    get: (id) => platforms.get(id),
    all: () => [...platforms.values()],
  });

  SM.commands = Object.freeze({
    register(def) {
      if (!def || !def.label || !def.menu || (typeof def.action !== 'function' && typeof def.submenu !== 'function')) throw new Error('a command needs a menu, a label and action(app) or submenu(app)');
      commands.push(def);
      addTopics(def.topics);
    },
    all: () => commands.slice(),
  });

  /* fn(app) once the page's app has started: now, if it has. The page's
     scripts are deferred and the app is made when they have all run, so a
     module that works on the app (smui-formula.js) waits for it here. */
  const appHooks = [];
  SM.whenApp = (fn) => { if (SM.app && SM.app.started) fn(SM.app); else appHooks.push(fn); };

  // get() gives a topic as shown: a topic may be a function of the state.
  SM.info = Object.freeze({
    add: addTopics,
    get(key) {
      const t = allTopics[key];
      try { return typeof t === 'function' ? t() : (t || null); } catch (e) { return null; }
    },
  });

  // 75 -> '1 min 15 s'
  const duration = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`);

  // Where submenus go among the items of their menu.
  const SUBMENU_ORDER = {
    'Analyze/Predictive Modeling': 120, 'Analyze/Specialized Modeling': 130, 'Analyze/Screening': 140,
    'Analyze/Multivariate Methods': 210, 'Analyze/Clustering': 220,
    'Analyze/Quality and Process': 310, 'Analyze/Reliability and Survival': 320, 'Analyze/Consumer Research': 330,
    'DOE/Classical': 110, 'DOE/Special Purpose': 120, 'DOE/Design Diagnostics': 210, 'DOE/Sample Size Explorers': 220,
    'Graph/Legacy': 310, 'Cols/Utilities': 310, 'Cols/Modeling Utilities': 320, 'Tables/Utilities': 310, 'Rows/Row Selection': 10,
  };

  const MENUS = ['File', 'Edit', 'Tables', 'Rows', 'Cols', 'DOE', 'Analyze', 'Graph', 'Python', 'Help'];

  // the files File > Open offers, by the ends of their names
  const OPEN_EXT = ['.csv', '.tsv', '.txt', '.dat', '.tab', '.xlsx', '.xlsm', '.xls', '.xlsb', '.ods', '.html', '.htm', '.json', '.sav', '.zsav', '.dta', '.sas7bdat', '.xpt', '.jmp', '.parquet', '.pq', '.feather', '.arrow', '.h5', '.hdf5', '.he5', '.hdf', '.nc', '.nc4', '.mat', '.ipynb', '.py', '.jsl'];

  // text as a filter compares it: small letters, no accents
  const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

  /* ---- the app -------------------------------------------------------------- */
  class App extends Emitter {
    constructor(host) {
      super();
      this.host = host;
      this.tables = [];
      this.reports = [];
      this.grids = new Map();
      this.current = null;       // the current table
      this.activeTab = null;
      this.log = [];
      this.undoStack = [];
      this.redoStack = [];
      this._savedAt = new WeakMap();     // table -> what of it a file has: { version, extras }
      this._turn = 0;            // goes on with what the reader does and asks for: asked()
      this._build();
    }

    // every tab, group by group in the order they sit
    get tabs() { return this.dock ? this.dock.groups.flatMap((g) => g.tabs) : []; }

    /* ---- undo ---------------------------------------------------------------
       Before a change, record(table, label) keeps a copy of the table, or
       one of the others the part of it that changes: recordCells() a few
       cells; recordBlock() a part of some columns; recordOutline() what is
       no cell (the order of the columns, their types and other properties,
       the table's name); recordRows() rows that are added, and what is typed
       in them at once. Edit > Undo puts it back. Thirty steps; a copy of
       tables of up to four million cells. A report's changes are steps too
       (recordReport, from Report._noteChange: its spec before the change, put
       back and run again), and so is closing a report (it opens again, run
       again). One history for the tables and the reports, the newest step
       first; an undo brings its tab to the front. Graph Maker keeps its own
       (_localUndo). */
    _push(entry) {
      this.undoStack.push(entry);
      if (this.undoStack.length > 30) this.undoStack.shift();
      this.redoStack = [];
    }

    recordReport(r, label, spec) { this._push({ report: r, label, spec }); }

    // a closed report, to open again: what openReport needs
    _closedOf(r) { return { platform: r.platform, spec: JSON.stringify(r.spec), table: r.table }; }

    _flipReport(e, to) {
      if (e.closed) {
        const gone = e.closed.filter((c) => c.table && !this.tables.includes(c.table));
        if (gone.length) { SM.ui.toast(`${e.label}: its table is closed`); return false; }
        const reps = e.closed.map((c) => this.openReport(c.platform, JSON.parse(c.spec), c.table));
        to.push({ reopened: reps, label: e.label });
      } else if (e.reopened) {
        const live = e.reopened.filter((r) => this.reports.includes(r));
        if (!live.length) { SM.ui.toast(`${e.label}: closed already`); return false; }
        to.push({ closed: live.map((r) => this._closedOf(r)), label: e.label });
        for (const r of live) this.closeReport(r, { record: false });
      } else {
        const r = e.report;
        if (!this.reports.includes(r)) { SM.ui.toast(`${e.label}: its report is closed`); return false; }
        to.push({ report: r, label: e.label, spec: r.undoKey });
        const tab = this.tabOf(r);
        if (tab) this.showTab(tab);
        r.restoreSpec(e.spec);
      }
      return true;
    }
    record(t, label) {
      if (!t || t.nrows * Math.max(1, t.columns.length) > 4e6) return;
      this._push({ table: t, label, snap: t.snapshot() });
    }

    // cells: [[row, column id], …]
    recordCells(t, label, cells) {
      if (!t || !cells.length) return;
      this._push({ table: t, label, cells: cells.map(([r, id]) => [r, id, t.stored(r, id)]) });
    }

    // n rows of some columns, from a row on
    recordBlock(t, label, row, n, cols) {
      if (!t || !cols.length) return;
      this._push({ table: t, label, parts: cols.map((c) => ({ id: c.id, row, values: t.storedRange(c, row, n) })) });
    }

    recordOutline(t, label, outline = null) { if (t) this._push({ table: t, label, outline: outline || t.outline() }); }

    // another order of the columns: `move` makes it, and says whether anything moved
    reorder(t, label, move) { const was = t.outline(); if (move() === false) return false; this.recordOutline(t, label, was); return true; }

    // before n empty rows are added at a row (Undo takes them away)
    recordRows(t, label, row, n) { if (t) this._push({ table: t, label, addedRows: [row, n] }); }

    _flip(from, to) {
      const e = from.pop();
      if (!e) return;
      if (e.report || e.closed || e.reopened) {
        if (this._flipReport(e, to)) SM.ui.toast(`${from === this.undoStack ? 'Undid' : 'Redid'}: ${e.label}`);
        return;
      }
      const t = e.table;
      if (!this.tables.includes(t)) { SM.ui.toast(`${e.label}: its table is closed`); return; }
      const back = { table: t, label: e.label };
      to.push(back);
      if (e.snap) {
        back.snap = t.snapshot();
        t.restore(e.snap);
      } else if (e.cells) {
        back.cells = e.cells.map(([r, id]) => [r, id, t.stored(r, id)]);
        for (const [r, id, v] of e.cells) if (t.col(id) && r < t.nrows) t.setCell(r, id, v, { silent: true });
        t._changed('data', { undo: true });
      } else if (e.parts) {
        back.parts = e.parts.map((p) => ({ id: p.id, row: p.row, values: t.storedRange(p.id, p.row, p.values.length) }));
        for (const p of e.parts) t.setRange(p.id, p.row, p.values);
        t._changed('data', { undo: true });
      } else if (e.outline) {
        back.outline = t.outline();
        t.setOutline(e.outline);
        if (e.outline.name !== t.name) this.renameTable(t, e.outline.name);
      } else if (e.addedRows) {
        const [row, n] = e.addedRows;
        back.removedRows = e.addedRows;
        // (what was typed in them is of the same step: Redo brings it back)
        back.held = t.columns.map((c) => ({ id: c.id, row, values: t.storedRange(c, row, n) })).filter((p) => p.values.some((v) => !SM.table.isMissing(v)));
        t.deleteRows(Array.from({ length: n }, (_, i) => row + i));
      } else if (e.removedRows) {
        const [row, n] = e.removedRows;
        back.addedRows = e.removedRows;
        t.addRows(n, row);
        for (const p of e.held) t.setRange(p.id, p.row, p.values);
        if (e.held.length) t._changed('data', { undo: true });
      }
      const g = this.grids.get(t.id);
      if (g) g.refresh();
      // the table comes to the front, where the change shows
      const tab = this.tabOf(t);
      if (tab && this.activeTab !== tab) this.showTab(tab);
      SM.ui.toast(`${from === this.undoStack ? 'Undid' : 'Redid'}: ${e.label}`);
    }

    // the front report's own undo (Graph Maker's), which goes first there
    _localUndo() { const r = this.activeTab && this.activeTab.report; const u = r && r.localUndo; return u && u.can() ? u : null; }
    undo() {
      const l = this._localUndo();
      if (l) { l.undo(); SM.ui.toast(`Undid: ${l.label}`); return; }
      this._flip(this.undoStack, this.redoStack);
    }
    redo() { this._flip(this.redoStack, this.undoStack); }

    /* ---- what is in a file ---------------------------------------------------
       A table opened from a file, a web address, an example, a dataset or a
       project is as its source has it until it changes: its version goes on
       with every change of its values, columns or their properties, and
       _extras is the rest of what a file of this page holds of it: which
       rows are excluded, hidden and labelled, their colours and markers, the
       name and the notes. (Which rows are selected is no work: a click changes it.)
       One made in the page (a subset, a design, pasted cells) is in no file
       from the start. Save Table, Export and Save Project write tables to
       files. unsaved() is what leaving the page takes with it unless the
       browser keeps it: smui-session.js asks before that happens. Reports
       are not counted: they are run again from their tables. */
    _extras(t) {
      const { state, color, marker } = t;
      let h = 2166136261;
      for (let i = 0, n = t.nrows; i < n; i++) {
        h = Math.imul(h ^ (state[i] & ~1), 16777619);       // (1: selected)
        h = Math.imul(h ^ color[i], 16777619);
        h = Math.imul(h ^ marker[i], 16777619);
      }
      return `${h >>> 0}|${t.name}|${t.notes || ''}`;
    }

    markSaved(t, version = t ? t.version : 0) { if (t) this._savedAt.set(t, { version, extras: this._extras(t) }); }

    unsaved() {
      return {
        tables: this.tables.filter((t) => { const at = this._savedAt.get(t); return !at || at.version !== t.version || at.extras !== this._extras(t); }),
        notebooks: SM.notebook ? SM.notebook.notebooks.filter((n) => n.dirty) : [],
      };
    }

    get grid() { return this.current ? this.grids.get(this.current.id) || null : null; }

    selectedColumns() { const g = this.grid; return g ? g.selectedColumns() : []; }

    /* ---- layout ---------------------------------------------------------- */
    _build() {
      const h = this.host;
      h.querySelector(':scope > .sm-boot')?.remove();     // the page's stand-in while its scripts load
      h.classList.add('sm');
      this.menubar = el('nav', { class: 'sm-menubar', 'aria-label': 'Menus' });
      // in the full window, where the site's header is not shown, the kvot mark goes to the home page
      const home = el('a', { class: 'sm-homelink sm-fullonly', href: './index.html', title: 'kvot ab: the home page' },
        el('img', { src: './resources/images/kvot-logotype.svg', alt: 'kvot ab: the home page', width: '20', height: '20' }));
      const sideBtn = el('button', { type: 'button', class: 'sm-sidetoggle', 'aria-label': 'Show or hide the table panels', text: '☰' });
      sideBtn.addEventListener('click', () => h.classList.toggle('side-open'));
      this.menubar.append(home, sideBtn);
      for (const name of MENUS) {
        const b = el('button', { type: 'button', text: name, 'aria-haspopup': 'menu', dataset: { menu: name } });
        const openIt = () => {
          this.menubar.querySelectorAll('button.is-open').forEach((x) => x.classList.remove('is-open'));
          b.classList.add('is-open');
          SM.ui.menu(this.menuItems(name), b, { returnFocus: b, onClose: () => b.classList.remove('is-open'), onSide: (by) => beside(by).openMenu() });
        };
        const beside = (by) => { const all = [...this.menubar.querySelectorAll('button[data-menu]')]; return all[(all.indexOf(b) + by + all.length) % all.length]; };
        b.openMenu = openIt;
        b.addEventListener('click', (ev) => { ev.stopPropagation(); if (b.classList.contains('is-open')) SM.ui.closeMenus(0); else openIt(); });
        b.addEventListener('mouseenter', () => { if (this.menubar.querySelector('button.is-open') && !b.classList.contains('is-open')) openIt(); });
        b.addEventListener('keydown', (ev) => {
          if (ev.key === 'ArrowDown') { ev.preventDefault(); openIt(); }
          else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
            ev.preventDefault();
            beside(ev.key === 'ArrowRight' ? 1 : -1).focus();
          }
        });
        this.menubar.append(b);
      }
      this.engineEl = el('button', { type: 'button', class: 'sm-engine', dataset: { state: 'off' }, 'aria-live': 'polite' });
      this.engineEl.addEventListener('click', () => this.engineDialog());
      // in the full window, the site's own theme switch (site.js keeps its icon and title)
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      const theme = el('button', { type: 'button', class: 'theme-toggle sm-fullonly', 'data-on-click': 'kvot:toggleTheme', title: dark ? 'Switch to light mode' : 'Switch to dark mode', text: dark ? '☀️' : '🌙' });
      this.fullBtn = el('button', { type: 'button', class: 'sm-fullbtn', 'aria-label': 'Full window' });
      this.fullBtn.addEventListener('click', () => this.setFull(!document.documentElement.classList.contains('sm-full')));
      // (the two at the end stay in sight at phone width, where the menu bar scrolls)
      this.menubar.append(el('span', { class: 'sm-spacer' }), this.engineEl, el('span', { class: 'sm-menuend' }, theme, this.fullBtn));
      this._fullState();

      this.side = el('aside', { class: 'sm-side', 'aria-label': 'Table, columns and rows' });
      this.handle = el('div', { class: 'sm-handle', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Resize the panels', tabindex: '0' });
      this.main = el('main', { class: 'sm-main' });
      h.append(this.menubar, el('div', { class: 'sm-body' }, this.side, this.handle, this.main));
      // the tab groups: one to start with, more when a tab is dragged aside
      this.dock = new SM.dock.Dock(this, this.main);
      this.panels = new SM.panels.Panels(this.side, this);
      this._wireHandle();

      this.fileInput = el('input', { type: 'file', accept: OPEN_EXT.join(','), multiple: true, hidden: true });
      this.fileInput.addEventListener('change', () => { const f = [...this.fileInput.files]; this.fileInput.value = ''; this.openFiles(f); });
      h.append(this.fileInput);
      this._wireDrop();

      this.homeTab = this._addTab({ kind: 'home', title: 'Home', closable: false, view: this._homeView() });
      this.helpTab = null;
      this._watch();
    }

    /* ---- what comes late ---------------------------------------------------
       A large file, a dataset or a table that Python makes can be seconds or
       minutes on the way, and the reader goes on with something else. So
       whoever asks for one takes `const asked = app.asked()` along from the
       question, and the answer comes with it (addTable's `asked`): it comes to
       the front if the reader is still waiting for it, and otherwise into a
       tab behind, with a note that has a button to show it. asked() is no
       longer true when the reader has typed or pressed since in a table, a
       report, a notebook, Help, the side panels or a field, has brought
       another tab to the front, begun an analysis or asked for something else.
       What is pressed on Home, in a dialog or in a menu is no such thing by
       itself, but what comes of it may be. */
    asked() {
      const turn = ++this._turn;
      return () => this._turn === turn;
    }

    _watch() {
      const on = (ev) => {
        const at = ev.target instanceof Element ? ev.target : null;
        if (!at || ev.repeat || ['Meta', 'Control', 'Shift', 'Alt', 'AltGraph', 'CapsLock'].includes(ev.key)) return;      // (⌘+Tab goes to another program)
        if (at.closest('.sm-modal-back, .sm-menu, .sm-toast')) return;
        const view = at.closest('.sm-view');
        if ((view && view !== this.homeTab.view) || at.closest('.sm-side, input, textarea, select, [contenteditable]:not([contenteditable="false"])')) this._turn++;
      };
      for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, on, true);
    }

    // the button of a note about a table that has come behind what is in front; null for one in front
    toShow(t) {
      const tab = this.tabOf(t);
      return !tab || tab === this.activeTab ? null : { label: 'Show It', run: () => { if (tab.group) this.showTab(tab); } };
    }

    /* The full window: the workbench without the site's header and footer
       (smui.css :root.sm-full), kept for the next visit. */
    setFull(on) {
      document.documentElement.classList.toggle('sm-full', !!on);
      try { localStorage.setItem('smui.full', on ? '1' : '0'); } catch (e) { /* storage unavailable: for this visit only */ }
      this._fullState();
    }

    _fullState() {
      const on = document.documentElement.classList.contains('sm-full');
      const b = this.fullBtn;
      b.setAttribute('aria-pressed', String(on));
      b.title = on ? 'Show the site\'s header and footer again' : 'Full window: the workbench without the site\'s header and footer';
      // four corners: out to the full window, or in again
      b.replaceChildren(SM.util.svg('svg', { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
        SM.util.svg('path', { d: on ? 'M6 2v4H2M10 2v4h4M14 10h-4v4M2 10h4v4' : 'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4' })));
    }

    _wireHandle() {
      const hd = this.handle;
      let x0 = 0, y0 = 0, w0 = 0, moved = 0;
      const move = (ev) => {
        moved = Math.max(moved, Math.hypot(ev.clientX - x0, ev.clientY - y0));
        this.host.style.setProperty('--sm-side-w', `${Math.max(170, Math.min(520, w0 + ev.clientX - x0))}px`);
      };
      const up = () => { hd.classList.remove('active'); for (const [type, on] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) hd.removeEventListener(type, on); try { localStorage.setItem('smui.sideW', this.host.style.getPropertyValue('--sm-side-w')); } catch (e) { /* ignore */ } };
      hd.addEventListener('mousedown', (ev) => ev.preventDefault());         // no text is marked on the way
      hd.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        x0 = ev.clientX; y0 = ev.clientY; w0 = this.side.getBoundingClientRect().width; moved = 0;
        hd.classList.add('active');
        try { hd.setPointerCapture(ev.pointerId); } catch (e) { /* a synthetic event has no pointer to capture */ }
        for (const [type, on] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) hd.addEventListener(type, on);
      });
      // where nothing scrolls, a finger that has gone a short way has tapped as well, and
      // the tap presses what is nearest: not when it has moved the edge
      hd.addEventListener('touchend', (ev) => { if (moved > 3 && ev.cancelable) ev.preventDefault(); });
      hd.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
        ev.preventDefault();
        const w = Math.max(170, Math.min(520, this.side.getBoundingClientRect().width + (ev.key === 'ArrowRight' ? 16 : -16)));
        this.host.style.setProperty('--sm-side-w', `${w}px`);
      });
      try { const w = localStorage.getItem('smui.sideW'); if (w) this.host.style.setProperty('--sm-side-w', w); } catch (e) { /* ignore */ }
    }

    _wireDrop() {
      const h = this.host;
      const hasFiles = (ev) => ev.dataTransfer && [...ev.dataTransfer.types].includes('Files');
      h.addEventListener('dragover', (ev) => { if (hasFiles(ev)) { ev.preventDefault(); h.classList.add('is-dropping'); } });
      h.addEventListener('dragleave', (ev) => { if (ev.target === h || !h.contains(ev.relatedTarget)) h.classList.remove('is-dropping'); });
      h.addEventListener('drop', (ev) => {
        h.classList.remove('is-dropping');
        if (!hasFiles(ev)) return;
        ev.preventDefault();
        const files = [...ev.dataTransfer.files];
        // the files' handles, where the browser has them: asked for here, as
        // the dropped items are gone once this returns
        const asked = this._dropHandles(ev.dataTransfer, files);
        if (asked) asked.then((handles) => this.openFiles(files, { handles }));
        else this.openFiles(files);
      });
    }

    // a dropped file's handle is what File > Open Recent reads it from again
    // (smui-recent.js); null where the browser has none, or nothing is kept
    _dropHandles(dt, files) {
      const items = [...(dt.items || [])].filter((i) => i.kind === 'file');
      if (!SM.recent || !SM.recent.keeps() || !items.length || typeof items[0].getAsFileSystemHandle !== 'function') return null;
      const asked = items.map((i) => { try { return Promise.resolve(i.getAsFileSystemHandle()).catch(() => null); } catch (e) { return Promise.resolve(null); } });
      return Promise.all(asked).then((hs) => files.map((f, k) => (hs[k] && hs[k].kind === 'file' && hs[k].name === f.name ? hs[k] : null)));
    }

    // whether File > Open takes a file of this name
    opens(name) { return OPEN_EXT.includes((/\.[^.]*$/.exec(String(name).toLowerCase()) || [''])[0]); }

    /* File > Open: the browser's file dialog. Where the browser gives a page
       handles to the files chosen (Chrome, Edge) they are taken, so that
       Open Recent can read a file again; elsewhere, and while nothing is
       kept in the browser, the plain file input. */
    async chooseFiles() {
      if (typeof root.showOpenFilePicker !== 'function' || !SM.recent || !SM.recent.keeps()) { this.fileInput.click(); return null; }
      let picked;
      try {
        picked = await root.showOpenFilePicker({ multiple: true, types: [{ description: 'Data, notebooks and scripts', accept: { 'application/octet-stream': OPEN_EXT } }] });
      } catch (e) {
        if (e && e.name === 'AbortError') return null;       // the dialog was closed
        this.fileInput.click();                              // (a browser that refuses it here)
        return null;
      }
      const files = [], handles = [];
      for (const hd of picked) {
        try { files.push(await hd.getFile()); handles.push(hd); } catch (e) { SM.ui.toast(`${hd.name}: ${e.message || e}`, { error: true }); }
      }
      return this.openFiles(files, { handles });
    }

    /* ---- tabs -------------------------------------------------------------
       Each tab is in one of the work area's groups (smui-dock.js). A new one
       opens in the group in use, before its Help tab. */
    _addTab({ kind, title, closable = true, view, table = null, report = null, at = null }) {
      const id = SM.util.uid('tab');
      const titleEl = el('span', { class: 'sm-tabtitle', text: title });
      const btn = el('button', { type: 'button', class: 'sm-tab', role: 'tab', 'aria-selected': 'false', id, dataset: { kind } },
        kind === 'table' ? tableGlyph() : kind === 'report' ? reportGlyph() : kind === 'notebook' || kind === 'jsl' ? notebookGlyph() : null, titleEl);
      const tab = { id, kind, title, btn, titleEl, view, table, report, closable, group: null };
      if (closable) {
        const x = el('span', { class: 'sm-tabclose', role: 'button', 'aria-label': `Close ${title}`, text: '×' });
        x.addEventListener('click', (ev) => { ev.stopPropagation(); this.closeTab(tab); });
        btn.append(x);
      }
      // (a click with the pointer goes on into what the tab shows; the keyboard goes along the tabs)
      btn.addEventListener('click', (ev) => { this.showTab(tab); if (ev.detail) this.focusFront(); });
      // the arrow keys, Home and End go along the tab's own strip;
      // ctrl/⌘+shift+left/right moves the tab along it
      btn.addEventListener('keydown', (ev) => {
        const list = tab.group ? tab.group.tabs : [tab];
        const i = list.indexOf(tab);
        if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) {
          ev.preventDefault();
          const to = ev.key === 'ArrowRight' ? i + 2 : i - 1;
          if (to >= 0 && to <= list.length) { this.dock.move(tab, tab.group, to); btn.focus(); }
          return;
        }
        let j = null;
        if (ev.key === 'ArrowRight') j = (i + 1) % list.length;
        else if (ev.key === 'ArrowLeft') j = (i - 1 + list.length) % list.length;
        else if (ev.key === 'Home') j = 0;
        else if (ev.key === 'End') j = list.length - 1;
        if (j == null) return;
        ev.preventDefault();
        const to = list[j];
        this.showTab(to);
        to.btn.focus();
      });
      btn.addEventListener('auxclick', (ev) => { if (ev.button === 1 && closable) this.closeTab(tab); });
      btn.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        const items = [];
        if (tab.report) items.push(...tab.report.redoMenu());
        else if (tab.table) items.push(...this.tableMenu());
        const place = this.dock.menuFor(tab);
        if (items.length && place.length) items.push({ separator: true });
        items.push(...place);
        if (items.length) SM.ui.menu(items, { x: ev.clientX, y: ev.clientY });
      });
      view.classList.add('sm-view');
      view.setAttribute('role', 'tabpanel');
      view.setAttribute('aria-labelledby', id);
      view.hidden = true;
      const g = this.dock.active;
      const help = this.helpTab && kind !== 'help' && this.helpTab.group === g ? g.tabs.indexOf(this.helpTab) : null;
      this.dock.add(tab, { group: g, at: at != null ? at : help });
      return tab;
    }

    /* The tab in front of its group, and that group the one in use. (came:
       what was asked for has come; else it is the reader's doing: asked()) */
    showTab(tab, { came = false } = {}) {
      if (!tab || !tab.group) return;
      if (!came) this._turn++;
      if (tab !== this.activeTab) SM.ui.closeMenus(0);      // (one still open is about what was in front: a table that came by itself)
      this.dock.show(tab);
      this._activate(tab);
      this._shown(tab);
      tab.btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      this.host.classList.remove('side-open');
      // the keyboard was in what has gone from sight, or nowhere: it goes to what is shown now
      const a = document.activeElement;
      if (!document.querySelector('.sm-modal-back') && (!a || a === document.body || (a.closest('.sm-view') && !a.getClientRects().length))) this.focusFront();
    }

    // The keyboard goes to what the front tab shows: a table's cells; a report, a notebook, Help or Home, to be scrolled.
    focusFront() {
      const tab = this.activeTab;
      const to = !tab ? null : tab.kind === 'table' ? this.grids.get(tab.table.id).scroller : tab.report ? tab.report.body : tab.view;
      if (!to) return;
      if (!to.hasAttribute('tabindex')) to.tabIndex = -1;
      to.focus({ preventScroll: true });
    }

    // The tab in front of the group in use: the page's title and the current table.
    _activate(tab) {
      this.activeTab = tab;
      if (!this.baseTitle) this.baseTitle = document.title;
      document.title = tab.kind === 'home' ? this.baseTitle : `${tab.title} — ${this.baseTitle}`;
      const table = tab.table || (tab.report && tab.report.table) || null;
      if (table && table !== this.current) this._setCurrent(table);
    }

    // A tab's view has come into view: what it shows is drawn for its room.
    _shown(tab) {
      if (tab.kind === 'home') this._renderHome();
      if (tab.kind === 'table') { const g = this.grids.get(tab.table.id); if (g) requestAnimationFrame(() => g.refresh()); }
      if (tab.report) requestAnimationFrame(() => SM.report.kickPlots(tab.report.body));
    }

    closeTab(tab) {
      if (tab.kind === 'table') return this.closeTable(tab.table);
      if (tab.kind === 'report') return this.closeReport(tab.report);
      if (tab.kind === 'notebook' && SM.notebook) return SM.notebook.close(this, tab.notebook);
      if (tab.onClose) tab.onClose();
      this._removeTab(tab);
    }

    // A tab out of its group (which goes if it is left empty); the group
    // shows the tab beside it, and if the tab was in front, that one is.
    _removeTab(tab) {
      const g = tab.group;
      if (!g) return;
      const k = g.tabs.indexOf(tab), shown = g.active === tab, front = this.activeTab === tab;
      tab.btn.remove();
      this.dock.remove(tab);
      // The Help text stays in the page, hidden, for the (i)s' Read more links.
      if (tab === this.helpTab) { this.helpTab = null; tab.view.removeAttribute('aria-labelledby'); this.dock.park(tab.view); }
      else tab.view.remove();
      const next = shown && this.dock.groups.includes(g) ? g.tabs[Math.min(k, g.tabs.length - 1)] : null;
      const inUse = this.dock.active;
      if (front) this.showTab(next || inUse.active || inUse.tabs[0] || this.homeTab);
      else if (next) this.dock.show(next, { focus: false });
    }

    _setCurrent(t) {
      this.current = t;
      this.panels.setTable(t);
      this.emit('table', t);
    }

    /* ---- tables ----------------------------------------------------------- */
    // (saved: the table is as a file, an example or a dataset has it; see unsaved().
    // asked: it was asked for a while ago, and what is in front may be another thing now; see asked())
    addTable(t, { show = true, saved = false, asked = null } = {}) {
      this.tables.push(t);
      const view = el('div', { class: 'sm-tableview' });
      const grid = new SM.grid.Grid(view, this);
      this.grids.set(t.id, grid);
      grid.setTable(t);
      const tab = this._addTab({ kind: 'table', title: t.name, view, table: t });
      t.on('schema', () => { tab.titleEl.textContent = t.name; tab.title = t.name; this.panels.renderTable(); });
      const behind = show && asked && !asked();
      if (show && !behind) this.showTab(tab, { came: !!asked }); else this.panels.renderTable();
      this._renderHome();
      this.emit('tableadded', t);
      if (saved) this.markSaved(t);
      if (behind) SM.ui.toast(`${t.name} is open in its own tab`, { action: this.toShow(t) });
      return t;
    }

    tabOf(obj) { return this.tabs.find((x) => x.table === obj || x.report === obj) || null; }

    showTable(id) {
      const t = this.tables.find((x) => x.id === id);
      if (t) this.showTab(this.tabOf(t));
    }

    closeTable(t) {
      const reps = this.reports.filter((r) => r.table === t);
      const go = () => {
        for (const r of reps) this.closeReport(r, { record: false });
        const tab = this.tabOf(t);
        this.tables.splice(this.tables.indexOf(t), 1);
        this.grids.get(t.id)?.setTable(null);
        this.grids.delete(t.id);
        if (tab) this._removeTab(tab);
        if (this.current === t) this._setCurrent(this.tables[this.tables.length - 1] || null);
        this._renderHome();
        // its steps go with it, and its closed reports' (they need it to open again)
        const keep = (e) => e.table !== t && !(e.closed && e.closed.some((c) => c.table === t));
        this.undoStack = this.undoStack.filter(keep);
        this.redoStack = this.redoStack.filter(keep);
        this.emit('tableremoved', t);
      };
      if (reps.length) {
        SM.ui.dialog({
          title: `Close ${t.name}`, narrow: true,
          body: el('p', { class: 'sm-dialog-lead', text: `Closing the table closes its ${reps.length} report${reps.length > 1 ? 's' : ''} too. Nothing is saved unless you save it first (File > Save Table).` }),
          buttons: [{ label: 'Cancel' }, { label: 'Close', primary: true, action: () => { go(); } }],
        });
      } else go();
    }

    renameTable(t, name) {
      if (!name || name === t.name) return;
      t.name = name;
      t.version++;
      t.emit('schema', { renamed: 'table' });
      t.emit('data', { renamed: 'table' });
      for (const r of this.reports) if (r.table === t) this.retitle(r);
    }

    requireTable() {
      if (this.current) return this.current;
      SM.ui.toast('Open a table first: File > Open, or an example from File > Examples.');
      return null;
    }

    /* Files, opened one after another: a line of the answer for each, { name,
       ok, error }. `handles` (one a file, or null; File > Open and a drop
       give them where the browser has them) are what Open Recent reads a
       file from again, and `origin` is the web address a file was fetched
       from (smui-web.js), whose dialog says what went wrong itself (quiet)
       and stops the reading with its `signal`. `asked` goes along from where
       the files were asked for (asked()). */
    async openFiles(files, { handles = null, origin = null, quiet = false, signal = null, asked = this.asked() } = {}) {
      const out = [];
      for (let k = 0; k < files.length; k++) {
        const f = files[k];
        let made;
        try {
          made = await this._openFile(f, { asked, signal });
        } catch (e) {
          if (!quiet) SM.ui.toast(`${f.name}: ${e.message || e}`, { error: true });      // (quiet: the caller says it)
          out.push({ name: f.name, ok: false, error: String(e.message || e) });
          continue;
        }
        // its tables are as the file has them, and know the way back to it (Read the File Again)
        for (const t of made) {
          const from = SM.io.origin(t);
          if (from && handles && handles[k]) from.handle = handles[k];
          if (from && origin) from.web = origin;
          if (origin) t.source = `from ${origin}`;
          this.markSaved(t);
        }
        if (SM.recent) {
          if (origin) SM.recent.add({ kind: 'web', name: f.name, url: origin });
          else if (handles && handles[k]) SM.recent.add({ kind: 'file', name: f.name, handle: handles[k] });
        }
        out.push({ name: f.name, ok: true });
      }
      return out;
    }

    // (the answer: the tables that were made of it)
    async _openFile(f, { asked, signal = null }) {
      const still = () => { if (signal && signal.aborted) throw new Error('cancelled'); };
      // a notebook, or a JSL script to convert
      if (/\.(ipynb|py)$/i.test(f.name) && SM.notebook) { await SM.notebook.openFile(this, f, { asked }); return []; }
      if (/\.jsl$/i.test(f.name) && SM.jsl) { await SM.jsl.openFile(this, f); return []; }
      // HDF5, told by its first bytes whatever the name (netCDF-4 is HDF5
      // too), and MATLAB MAT-files of every version: the Open HDF5 dialog
      if (SM.hdf5) {
        const kind = await SM.hdf5.sniff(f);
        if (kind === 'hdf5' || kind === 'mat') return SM.hdf5.open(this, f, { asked });
        if (kind && SM.hdf5.NOT_HDF5[kind]) throw new Error(SM.hdf5.NOT_HDF5[kind]);
        if (SM.hdf5.isHdf5Name(f.name)) throw new Error('not an HDF5 file: it does not start with the HDF5 signature');
      }
      if (SM.io.byEngine(f.name)) SM.ui.toast(`Reading ${f.name} in the Python engine…`);
      if (/\.json$/i.test(f.name)) {
        const j = JSON.parse(await f.text());
        still();
        if (j && j.format === 'smui-project') return this.loadProject(j, { asked });
        return [this.addUnique(SM.Table.fromJSON(j), { asked })];
      }
      const tables = await SM.io.readFile(f);
      still();
      // (a web page can have a great many: the one that is wanted is chosen then)
      if (tables.length > 10 && /\.html?$/i.test(f.name)) {
        const choose = () => SM.importer.open(this, f), here = asked();
        if (here) await choose();
        SM.ui.toast(`${f.name} has ${tables.length} tables: choose the one to open.`, { action: here ? null : { label: 'Choose…', run: choose } });
        return [];
      }
      for (const t of tables) { t.source = t.source || `from ${f.name}`; this.addUnique(t, { asked }); }
      SM.importer.told(this, f.name, tables);
      return tables;
    }

    openExample(key) {
      return this.addUnique(SM.io.example(key), { saved: true });
    }

    newTable() {
      const t = new SM.Table({ name: this.uniqueTableName('Untitled'), columns: [{ name: 'Column 1', dataType: 'numeric', values: new Array(20).fill(NaN) }] });
      this.addTable(t, { saved: true });       // (empty: nothing to lose until something is typed)
      return t;
    }

    // a table under a name that no other open one has: a notebook and the
    // reports' code find a table by its name
    addUnique(t, opts) {
      t.name = this.uniqueTableName(t.name);
      return this.addTable(t, opts);
    }

    uniqueTableName(base) {
      const names = new Set(this.tables.map((t) => t.name));
      if (!names.has(base)) return base;
      for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
    }

    async datasetsDialog() {
      const box = el('div', null, el('p', { class: 'sm-dialog-lead', text: 'The example datasets that come with statsmodels, loaded from the statsmodels package in the Python engine. Each one names its source and its terms; they are not part of this page.' }));
      const list = el('div', { class: 'sm-dslist' }, el('p', { class: 'sm-ob-note', text: 'Waiting for the Python engine…' }));
      box.append(list);
      const dlg = SM.ui.dialog({ title: 'statsmodels Datasets', body: box, buttons: [{ label: 'Close' }], info: 'file:datasets' });
      let items;
      try { items = await SM.engine.call('datasets.list', {}); } catch (e) { list.replaceChildren(SM.report.error(e)); return; }
      list.replaceChildren();
      for (const d of items) {
        const b = el('button', { type: 'button', class: 'sm-dsitem' }, el('strong', { text: d.title || d.name }), el('span', { text: d.short || '' }), d.copyright ? el('em', { text: d.copyright }) : null);
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { await this.openDataset(d.name, () => dlg.close()); } catch (e) { b.disabled = false; SM.ui.toast(e.message, { error: true }); }
        });
        list.append(b);
      }
    }

    // a statsmodels dataset by its name there; `first` runs once it is read, before its table shows
    async openDataset(name, first = null, asked = this.asked()) {
      const r = await SM.engine.call('datasets.load', { name });
      const t = new SM.Table({ name: r.title || r.name, source: `statsmodels.datasets.${r.name}${r.source ? `. Source: ${r.source}` : ''}`, notes: [r.note, r.copyright ? `Copyright: ${r.copyright}` : ''].filter(Boolean).join(' '), columns: SM.table.fromEngine(r.columns) });
      if (first) first();
      this.addUnique(t, { saved: true, asked });
      if (SM.recent) SM.recent.add({ kind: 'dataset', name: t.name, key: r.name });
      return t;
    }

    exportTable(kind) {
      const t = this.requireTable();
      if (!t) return;
      const base = t.name.replace(/[^\w.-]+/g, '_') || 'table';
      // (the table as it is when asked for is the one written: in a file from then on)
      const version = t.version;
      const written = () => { this.markSaved(t, version); };
      if (kind === 'csv') { SM.util.download(`${base}.csv`, SM.io.toCsv(t, ','), 'text/csv'); written(); }
      else if (kind === 'tsv') { SM.util.download(`${base}.tsv`, SM.io.toCsv(t, '\t'), 'text/tab-separated-values'); written(); }
      else if (kind === 'xlsx') {
        // (a large one takes a while, at first with the page standing still: said until it is there)
        const large = t.nrows * t.columns.length > 5e5;
        if (large) SM.ui.toast('Writing the workbook…', { ms: 6e5 });
        new Promise((r) => { if (large) setTimeout(r, 50); else r(); }).then(() => SM.xlsx.table(t)).then(({ blob, cut }) => {
          SM.util.download(`${base}.xlsx`, blob);
          written();
          if (cut) SM.ui.toast(`${cut === 1 ? 'A text was' : `${cut} texts were`} cut at 32,767 characters, the most a cell of Excel holds`);
          else if (large) SM.ui.toast('The workbook is written');
        }).catch((e) => SM.ui.toast(e.message, { error: true }));
      }
      else if (kind === 'json') { SM.util.download(`${base}.json`, JSON.stringify(t.toJSON()), 'application/json'); written(); }
    }

    saveProject() {
      const nbs = SM.notebook ? SM.notebook.notebooks : [];
      // the tab groups, a tab by what it shows: "table:2" is the third table
      const refOf = (tab) => (tab === this.homeTab ? 'home' : tab === this.helpTab ? 'help'
        : tab.kind === 'table' ? `table:${this.tables.indexOf(tab.table)}`
          : tab.kind === 'report' ? `report:${this.reports.indexOf(tab.report)}`
            : tab.notebook ? `notebook:${nbs.indexOf(tab.notebook)}` : null);
      const j = { format: 'smui-project', version: 1, saved: new Date().toISOString(), tables: this.tables.map((t) => ({ id: t.id, ...t.toJSON() })), reports: this.reports.map((r) => r.toJSON()),
        notebooks: nbs.map((n) => n.toJSON()), layout: this.dock.layout(refOf) };
      if (SM.notebook) for (const n of SM.notebook.notebooks) n.dirty = false;
      SM.util.download('smui-project.json', JSON.stringify(j), 'application/json');
      for (const t of this.tables) this.markSaved(t);
    }

    /* A project file's tables, reports, notebooks and tab groups, beside
       whatever is open; `what` names it in the note (a kept visit's work,
       smui-session.js). It comes in front and in its groups if the reader is
       still waiting for it (asked()), and else its tabs come behind until
       they are to be shown. The answer: its tables. */
    loadProject(j, { what = 'the project', saved = true, asked = this.asked() } = {}) {
      const ids = new Map();
      const made = { table: [], report: [], notebook: [] };      // by their place in the file
      for (const tj of j.tables || []) { const t = SM.Table.fromJSON(tj); ids.set(tj.id, t); this.addTable(t, { show: false, saved }); made.table.push(t); }
      for (const rj of j.reports || []) {
        const p = platforms.get(rj.platform);
        const t = rj.table ? ids.get(rj.table) : null;
        if (!p || (!t && p.needsTable !== false)) { made.report.push(null); continue; }
        if (!t) { made.report.push(this.openReport(p, rj.spec, null, { show: false })); continue; }
        // Column ids change on loading: map them through the column names saved with the report.
        const spec = remapSpec(rj.spec, t, rj.idNames);
        made.report.push(this.openReport(p, spec, t, { show: false }));
      }
      if (SM.notebook) for (const nj of j.notebooks || []) { const nb = SM.notebook.open(this, nj, { show: false }); nb.dirty = !saved; made.notebook.push(nb); }
      // the tab groups as they were saved (a file from before there were groups has none)
      const find = (ref) => {
        if (ref === 'home') return this.homeTab;
        if (ref === 'help') return this._helpTab();
        const m = /^(table|report|notebook):(\d+)$/.exec(String(ref || ''));
        const obj = m ? made[m[1]][Number(m[2])] : null;
        if (!obj) return null;
        return m[1] === 'notebook' ? this.tabs.find((x) => x.notebook === obj) || null : this.tabOf(obj);
      };
      const bring = () => {
        const front = j.layout ? this.dock.arrange(j.layout, find) : null;
        // (with no groups saved: the first table of the file, in front of whatever was open)
        const first = front || (made.table[0] ? this.tabOf(made.table[0]) : null) || this.tabs.find((x) => x.kind === 'table');
        if (first) this.showTab(first, { came: true });
      };
      const here = asked();
      if (here) bring();
      const nbs = (j.notebooks || []).length;
      SM.ui.toast(`Opened ${what}: ${(j.tables || []).length} tables, ${(j.reports || []).length} reports${nbs ? `, ${nbs} notebook${nbs > 1 ? 's' : ''}` : ''}`, { action: here ? null : { label: 'Show It', run: bring } });
      return made.table;
    }

    /* ---- reports ------------------------------------------------------------ */
    launch(id) {
      const p = platforms.get(id);
      if (!p) { SM.ui.toast(`No platform ${id}`, { error: true }); return; }
      const t = p.needsTable === false ? this.current : this.requireTable();
      if (!t && p.needsTable !== false) return;
      if (!p.launch || (p.needsTable === false && !(p.launch.roles || []).length)) { this.openReport(p, { roles: {}, options: {} }, t); return; }
      if (!t) { SM.ui.toast('This analysis needs a table: open one first.'); return; }
      SM.launch.open({ platform: p, table: t, onOK: (spec) => this.openReport(p, spec, t) });
    }

    // (asked: as for addTable)
    openReport(platform, spec, table, { show = true, asked = null } = {}) {
      if (platform.needsTable === false && !(spec && Object.values(spec.roles || {}).some((v) => v && v.length))) table = null;
      const r = new SM.report.Report(this, platform, table ? withNames(spec, table) : JSON.parse(JSON.stringify(spec || {})), table);
      this.reports.push(r);
      const tab = this._addTab({ kind: 'report', title: r.title, view: r.el, report: r });
      tab.btn.title = table ? `${table.name} – ${r.title}` : r.title;
      if (show && (!asked || asked())) this.showTab(tab, { came: !!asked });
      r.run();
      this._renderHome();
      return r;
    }

    // the same analysis in a second report, numbered after the first
    duplicateReport(r) {
      const spec = { ...JSON.parse(JSON.stringify(r.spec)), closed: Object.fromEntries(r.closed) };
      const own = spec.options.reportName;
      const same = (x) => x.platform === r.platform && x.table === r.table;
      if (own) {
        const stem = own.replace(/ \((\d+)\)$/, ''), used = new Set(this.reports.map((x) => x.title));
        let k = 2;
        while (used.has(`${stem} (${k})`)) k++;
        spec.options.reportName = `${stem} (${k})`;
      } else spec.options.reportCopy = Math.max(1, ...this.reports.filter(same).map((x) => (x.spec.options && x.spec.options.reportCopy) || 1)) + 1;
      return this.openReport(r.platform, spec, r.table);
    }

    retitle(r) {
      const tab = this.tabOf(r);
      if (tab) { tab.titleEl.textContent = r.title; tab.title = r.title; }
    }

    /* record: Edit > Undo opens it again (not when its table goes too). Its
       own steps go: an undo opens a new report, which has none yet. */
    closeReport(r, { record = true, label = 'Close Report' } = {}) {
      if (record) this._push({ closed: [this._closedOf(r)], label });
      const keep = (e) => e.report !== r;
      this.undoStack = this.undoStack.filter(keep);
      this.redoStack = this.redoStack.filter(keep);
      const tab = this.tabOf(r);
      r.close();
      this.reports.splice(this.reports.indexOf(r), 1);
      if (tab) this._removeTab(tab);
      this._renderHome();
    }

    /* ---- menus ---------------------------------------------------------------- */
    menuItems(name) {
      const core = (this[`menu${name}`] ? this[`menu${name}`]() : []);
      const reg = [];
      for (const p of platforms.values()) {
        if (!p.menu || p.hidden) continue;
        reg.push({ path: p.menu, order: p.order ?? 500, item: { label: `${p.label}${p.launch ? '…' : ''}`, action: () => this.launch(p.id), title: p.about || null } });
      }
      for (const c of commands) {
        const item = { label: c.label, disabled: c.enabled ? !c.enabled(this) : false, key: c.key || null, title: c.about || null };
        if (c.checked) item.checked = !!c.checked(this);
        if (c.submenu) item.submenu = () => c.submenu(this, null); else item.action = () => c.action(this);
        reg.push({ path: c.menu, order: c.order ?? 500, item });
      }
      return buildMenu(name, core, reg);
    }

    menuFile() {
      const ex = Object.entries(SM.io.EXAMPLES).map(([k, v]) => ({ label: v.label, action: () => this.openExample(k), title: v.about }));
      return [
        { order: 10, label: 'New Data Table', action: () => this.newTable() },
        { order: 20, label: 'Open…', key: 'CSV, Excel, SPSS, Stata, SAS, JMP', action: () => this.chooseFiles(), title: 'A table (CSV, text, Excel, OpenDocument, SPSS, Stata, SAS, JMP, Parquet, HDF5, MATLAB, the tables of a saved web page), a project, a notebook (.ipynb, .py) or a JSL script to convert (.jsl)' },
        { order: 30, label: 'Examples', submenu: ex },
        { order: 40, label: 'statsmodels Datasets…', action: () => this.datasetsDialog() },
        { order: 110, label: 'Save Table (.json)', action: () => this.exportTable('json'), disabled: !this.current },
        { order: 120, label: 'Export', disabled: !this.current, submenu: [
          { label: 'CSV (comma separated)', action: () => this.exportTable('csv') },
          { label: 'Tab separated text', action: () => this.exportTable('tsv') },
          { label: 'Excel workbook (.xlsx)', action: () => this.exportTable('xlsx') },
        ] },
        { order: 130, label: 'Save Project (tables, reports, notebooks)', action: () => this.saveProject(), disabled: !this.tables.length && !(SM.notebook && SM.notebook.notebooks.length) },
        { order: 140, label: 'Open Project…', action: () => this.fileInput.click() },
        { order: 210, label: 'Close Table', action: () => this.current && this.closeTable(this.current), disabled: !this.current },
        { order: 220, label: 'Close All Reports', action: () => {
          // one step for Edit > Undo: they all open again
          const all = this.reports.slice();
          if (!all.length) return;
          this._push({ closed: all.map((r) => this._closedOf(r)), label: 'Close All Reports' });
          for (const r of all) this.closeReport(r, { record: false });
        }, disabled: !this.reports.length },
      ];
    }

    menuEdit() {
      const t = this.current;
      const g = this.grid;
      const u = this.undoStack[this.undoStack.length - 1], r = this.redoStack[this.redoStack.length - 1];
      const l = this._localUndo();
      // what is done to cells is for the table in front; Copy and Paste bring it there
      const front = !!(t && g && t.columns.length && this.activeTab && this.activeTab.table === t);
      const report = !!(this.activeTab && this.activeTab.report);
      const inGrid = (fn) => () => { this.showTab(this.tabOf(t)); g.scroller.focus({ preventScroll: true }); return fn(); };
      return [
        { order: 1, label: l ? `Undo ${l.label}` : u ? `Undo ${u.label}` : 'Undo', key: 'ctrl Z', disabled: !l && !u, action: () => this.undo() },
        { order: 2, label: r ? `Redo ${r.label}` : 'Redo', key: 'ctrl shift Z', disabled: !r, action: () => this.redo() },
        { order: 10, label: 'Cut', key: 'ctrl X', disabled: !front, action: inGrid(() => g.cut()) },
        { order: 20, label: 'Copy', key: 'ctrl C', disabled: !g, action: report ? () => SM.ui.toast('In a report, right-click a table for Copy Table and a graph for Copy Graph') : inGrid(() => g.copy()) },
        { order: 30, label: 'Copy with Column Names', disabled: !front, action: inGrid(() => g.copy({ names: true })) },
        { order: 40, label: 'Paste', key: 'ctrl V', disabled: !g, action: inGrid(() => SM.ui.toast(`Press ctrl/⌘+V: the copied cells go in at ${g.place()}`)) },
        { order: 50, label: 'Clear Cells', key: 'delete', disabled: !front, action: inGrid(() => g.clearCells()) },
        { order: 60, label: 'Fill Down', key: 'ctrl D', disabled: !front || !g.block, title: 'The first row of the selected cells in the others; one cell takes the cell above it', action: inGrid(() => g.fillDown()) },
        { order: 110, label: 'Select All Rows', disabled: !t, action: () => t.select(Array.from({ length: t.nrows }, (_, i) => i)) },
        { order: 120, label: 'Deselect All', disabled: !t, action: () => { t.select([]); if (g) { g.colSel.clear(); g.refresh(); this.panels.markColumns(); } } },
        { order: 130, label: 'Go to Row…', disabled: !t, action: () => this.goToRow() },
      ];
    }

    menuRows() { return this.rowsMenuItems().map((it, i) => (it ? { order: it.order ?? (i + 1) * 10, ...it } : it)); }

    menuCols() { return this.colsMenuItems(); }

    menuHelp() {
      return [
        { order: 10, label: 'Help for This Page', action: () => this.showHelp() },
        { order: 20, label: 'Python Engine…', action: () => this.engineDialog() },
        { order: 110, label: 'statsmodels Documentation (new tab)', action: () => window.open('https://www.statsmodels.org/stable/index.html', '_blank', 'noopener') },
      ];
    }

    /* The Rows menu, also the Rows panel's red triangle and a row's right
       click. Acts on the selected rows. */
    rowsMenuItems() {
      const t = this.current;
      const sel = t ? t.selectedRows() : [];
      const none = !t || !sel.length;
      const all = t ? Array.from({ length: t.nrows }, (_, i) => i) : [];
      const toggleOn = (flag) => { const on = !sel.every((r) => t.has(r, flag)); this.record(t, `${on ? '' : 'un'}${flag === 'excluded' ? 'exclude' : flag === 'hidden' ? 'hide' : 'label'} rows`.replace(/^./, (x) => x.toUpperCase())); t.setState(sel, flag, on); };
      const colors = SM.util.PALETTE.map((c, i) => ({ label: ['Blue', 'Orange', 'Green', 'Red', 'Purple', 'Teal', 'Gold', 'Brown', 'Pink', 'Grey', 'Cyan', 'Violet'][i], swatch: c, action: () => { this.record(t, 'Colors'); t.setColor(sel, i); } }));
      colors.unshift({ label: 'No Color', action: () => { this.record(t, 'Colors'); t.setColor(sel, -1); } });
      const markers = SM.report.SYMBOLS.map((s, i) => ({ label: s.replace('-', ' '), action: () => { this.record(t, 'Markers'); t.setMarker(sel, i); } }));
      markers.unshift({ label: 'Default Marker', action: () => { this.record(t, 'Markers'); t.setMarker(sel, -1); } });
      return [
        { order: 10, label: 'Row Selection', disabled: !t, submenu: () => [
          { label: 'Select All Rows', action: () => t.select(all) },
          { label: 'Invert Row Selection', action: () => t.toggleState(all, 'selected') },
          { label: 'Select Where…', action: () => this.selectWhere() },
          { label: 'Select Randomly…', action: () => this.selectRandomly() },
          { label: 'Select Duplicate Rows', title: 'The rows that repeat an earlier row, in the selected columns or, with none selected, in every column', action: () => this.selectDuplicates() },
          { separator: true },
          { label: 'Select Excluded', action: () => t.select(t.rowsWith('excluded')) },
          { label: 'Select Hidden', action: () => t.select(t.rowsWith('hidden')) },
          { label: 'Select Labeled', action: () => t.select(t.rowsWith('labeled')) },
          { separator: true },
          { label: 'Clear Row Selection', action: () => t.select([]) },
          { label: 'Name Selection in Column…', action: () => this.nameSelection() },
          { label: 'Go to Row…', action: () => this.goToRow() },
        ] },
        { order: 20, label: 'Clear Row States', disabled: !t, action: () => { this.record(t, 'Clear Row States'); t.clearRowStates(); } },
        { order: 110, label: 'Exclude/Unexclude', disabled: none, action: () => toggleOn('excluded') },
        { order: 120, label: 'Hide/Unhide', disabled: none, action: () => toggleOn('hidden') },
        { order: 130, label: 'Label/Unlabel', disabled: none, action: () => toggleOn('labeled') },
        { order: 140, label: 'Hide and Exclude', disabled: none, action: () => { this.record(t, 'Hide and Exclude'); t.setState(sel, 'hidden', true); t.setState(sel, 'excluded', true); } },
        { order: 150, label: 'Colors', disabled: none, submenu: colors },
        { order: 160, label: 'Markers', disabled: none, submenu: markers },
        { order: 170, label: 'Color or Mark by Column…', disabled: !t, action: () => this.colorByColumn() },
        { order: 180, label: 'Data Filter', checked: !!(t && t.dataFilter), disabled: !t, action: () => this.toggleDataFilter() },
        { order: 210, label: 'Add Rows…', disabled: !t, action: () => this.addRowsDialog() },
        { order: 220, label: `Delete ${sel.length || ''} Selected Rows`.replace('  ', ' '), disabled: none, action: () => this.deleteRows() },
        { order: 230, label: 'Move Selected Rows to Top', disabled: none, action: () => { this.record(t, 'Move Rows'); const set = new Set(sel); t._reorder([...sel, ...all.filter((r) => !set.has(r))]); t._changed('data', { moved: true }); } },
        { order: 240, label: 'Subset of Selected Rows', disabled: none, action: () => this.addUnique(t.subset(sel, null, `${t.name} subset`)) },
      ];
    }

    rowMenu() { return this.rowsMenuItems().filter((it) => it.order >= 100 && it.order !== 180); }

    /* Rows > Data Filter: a filter of the whole table, docked in the side
       panels; it selects the matching rows (and can hide and exclude the rest). */
    toggleDataFilter(on) {
      const t = this.requireTable();
      if (!t) return;
      const want = on != null ? on : !t.dataFilter;
      if (want && !t.dataFilter) t.dataFilter = { entries: [], select: true, show: false, include: false };
      if (!want && t.dataFilter) {
        const df = t.dataFilter;
        const all = Array.from({ length: t.nrows }, (_, i) => i);
        if (SM.report.filterActive(df.entries)) {
          if (df.show) t.setState(all, 'hidden', false);
          if (df.include) t.setState(all, 'excluded', false);
        }
        t.dataFilter = null;
      }
      this.panels.renderDataFilter();
      this.host.classList.add('side-open');
    }

    /* The Cols menu, also the Columns panel's red triangle. */
    colsMenuItems() {
      const t = this.current;
      const sel = this.selectedColumns();
      const one = sel.length === 1 ? sel[0] : null;
      const types = ['continuous', 'ordinal', 'nominal'].map((m) => ({
        label: TYPE_LABEL[m], checked: sel.length > 0 && sel.every((c) => c.modelingType === m), disabled: !sel.length || (m === 'continuous' && sel.some((c) => !c.isNumeric)),
        action: () => { this.recordOutline(t, 'Modeling Type'); sel.forEach((c) => t.setType(c.id, { modelingType: m })); },
      }));
      const items = [
        { order: 10, label: 'New Column…', disabled: !t, action: () => this.newColumn() },
        { order: 20, label: 'Column Info…', disabled: !one, action: () => this.columnInfo(one) },
        { order: 30, label: 'Modeling Type', disabled: !sel.length, submenu: types },
        { order: 40, label: one && one.role === 'label' ? 'Unlabel' : 'Label', disabled: !one, action: () => { this.recordOutline(t, one.role === 'label' ? 'Unlabel' : 'Label'); const on = one.role !== 'label'; for (const c of t.columns) if (c.role === 'label') c.role = null; if (on) one.role = 'label'; t._changed('schema', { label: one.id }); } },
        { order: 50, label: 'Reorder Columns', disabled: !t, submenu: () => [
          { label: 'Move Selected to First', disabled: !sel.length, action: () => this.reorder(t, 'Reorder Columns', () => t.moveColumns(sel, t.columns[0])) },
          { label: 'Move Selected to Last', disabled: !sel.length, action: () => this.reorder(t, 'Reorder Columns', () => t.moveColumns(sel)) },
          { label: 'Reverse Order', action: () => this.reorder(t, 'Reorder Columns', () => t.orderColumns(t.columns.slice().reverse())) },
          { label: 'Sort by Name', action: () => this.reorder(t, 'Reorder Columns', () => t.orderColumns(t.columns.slice().sort((a, b) => SM.table.collator.compare(a.name, b.name)))) },
          { label: 'Sort by Modeling Type', action: () => { const o = { continuous: 0, ordinal: 1, nominal: 2 }; this.reorder(t, 'Reorder Columns', () => t.orderColumns(t.columns.slice().sort((a, b) => o[a.modelingType] - o[b.modelingType]))); } },
        ] },
        { order: 55, label: 'Column Width', disabled: !t || !t.columns.length, submenu: () => this.widthItems(sel) },
        { order: 60, label: `Delete ${sel.length > 1 ? `${sel.length} Columns` : 'Column'}`, disabled: !sel.length, action: () => this.deleteColumns(sel) },
      ];
      return items;
    }

    // The widths of these columns in the grid, or of all when there are none.
    widthItems(cols) {
      const t = this.current, g = this.grid, list = cols.length ? cols : t.columns;
      const inGrid = (fn) => () => { this.showTab(this.tabOf(t)); return fn(); };
      return [
        { label: 'Fit to Contents', title: 'As wide as the widest cell, or the name', action: inGrid(() => g.fit(list)) },
        { label: 'Automatic', checked: list.every((c) => !c.width), title: 'By the contents, up to a limit; a width set by hand is let go', action: inGrid(() => g.autoWidth(list)) },
      ];
    }

    columnMenu(c) {
      const t = this.current;
      const sorts = [{ label: 'Ascending', action: () => { this.record(t, `Sort by ${c.name}`); t.sortBy([{ col: c.id }]); } }, { label: 'Descending', action: () => { this.record(t, `Sort by ${c.name}`); t.sortBy([{ col: c.id, desc: true }]); } }];
      const extra = commands.filter((x) => x.context === 'column').map((x) => (x.submenu
        ? { label: x.label, submenu: () => x.submenu(this, c), disabled: x.enabled ? !x.enabled(this, c) : false }
        : { label: x.label, action: () => x.action(this, c), disabled: x.enabled ? !x.enabled(this, c) : false }));
      return [
        { head: c.name },
        { label: 'Column Info…', action: () => this.columnInfo(c) },
        { label: 'Modeling Type', submenu: () => ['continuous', 'ordinal', 'nominal'].map((m) => ({ label: TYPE_LABEL[m], checked: c.modelingType === m, disabled: m === 'continuous' && !c.isNumeric, action: () => { this.recordOutline(t, 'Modeling Type'); t.setType(c.id, { modelingType: m }); } })) },
        { label: 'Sort', submenu: sorts },
        { label: 'Column Width', submenu: () => this.widthItems(this.selectedColumns().length ? this.selectedColumns() : [c]) },
        ...extra,
        { separator: true },
        { label: 'Insert Column Before', action: () => this.newColumn(t.colIndex(c)) },
        { label: 'Delete Column', action: () => this.deleteColumns(this.selectedColumns().length ? this.selectedColumns() : [c]) },
      ];
    }

    tableMenu() {
      const t = this.current;
      return [
        { label: 'Rename Table…', disabled: !t, action: async () => { const v = await SM.ui.form({ title: 'Rename Table', fields: [{ key: 'name', label: 'Name', value: t.name, help: 'The name on the table\'s tab, in the Table panel and in the titles of its reports, which are renamed with it. Saved files are named after it.' }] }); if (v && v.name.trim() && v.name.trim() !== t.name) { this.recordOutline(t, 'Rename Table'); this.renameTable(t, v.name.trim()); } } },
        { label: 'Table Notes…', disabled: !t, action: async () => { const v = await SM.ui.form({ title: 'Table Notes', fields: [{ key: 'notes', label: 'Notes', type: 'textarea', value: t.notes, help: 'Free text kept with the table, such as what the rows are and what the columns mean. The Table panel shows its beginning; Save Table and Save Project keep it.' }, { key: 'source', label: 'Source', value: t.source, full: true, help: 'Where the table came from: the file it was read from, or a dataset\'s origin and copyright note. Shown in the Table panel and kept with the table.' }] }); if (v && (v.notes !== t.notes || v.source !== t.source)) { this.record(t, 'Table Notes'); t.notes = v.notes; t.source = v.source; this.panels.renderTable(); } } },
        { label: 'Read the File Again…', disabled: !t || !SM.importer.can(t), title: 'The file this table was opened from, read again as it is now, with every choice of how', action: () => SM.importer.again(this, t) },
        { separator: true },
        { label: 'Save Table (.json)', disabled: !t, action: () => this.exportTable('json') },
        { label: 'Export CSV', disabled: !t, action: () => this.exportTable('csv') },
        { label: 'Export Excel', disabled: !t, action: () => this.exportTable('xlsx') },
        { separator: true },
        { label: 'Close Table', disabled: !t, action: () => this.closeTable(t) },
      ];
    }

    /* ---- rows and columns: the dialogs ---------------------------------------- */
    async newColumn(at = null) {
      const t = this.requireTable();
      if (!t) return;
      const v = await SM.ui.form({
        title: 'New Column', info: 'cols:new',
        fields: [
          { key: 'name', label: 'Column name', value: t.uniqueName('Column'), help: 'The heading of the column and its name in launch dialogs and formulas. A name the table already has gets a number added.' },
          { key: 'dataType', label: 'Data type', type: 'select', value: 'numeric', choices: [['numeric', 'Numeric'], ['character', 'Character']], help: 'What the cells hold: Numeric for numbers (and dates and times, which are numbers underneath), Character for text. A character column is ordinal or nominal.' },
          { key: 'modelingType', label: 'Modeling type', type: 'select', value: 'continuous', choices: [['continuous', 'Continuous'], ['ordinal', 'Ordinal'], ['nominal', 'Nominal']], help: 'How analyses treat the values: Continuous as numbers on a scale, Ordinal as ordered categories, Nominal as unordered categories. Click the icon in the Columns panel to change it later.' },
          { key: 'init', label: 'Initial values', type: 'select', value: 'missing', choices: [['missing', 'Missing'], ['constant', 'Constant'], ['sequence', 'Sequence 1, 2, 3…'], ['random', 'Random normal (0, 1)'], ['uniform', 'Random uniform (0, 1)']], help: 'What the rows start with: missing values, the same value in every row (the Constant below), the row numbers, or random draws, normal with mean 0 and standard deviation 1, or uniform between 0 and 1 (a new draw each time).' },
          { key: 'constant', label: 'Constant', value: '', help: 'The value of every row when Initial values is Constant: a number for a numeric column, any text for a character one. Not used otherwise.' },
          SM.formula ? { key: 'formula', label: 'Formula', value: '', placeholder: 'e.g. log(:height) or :weight / (:height/100)^2', full: true, hint: 'Optional. A formula column recalculates when the columns it uses change.', help: 'Optional. A formula computes the column from other columns, row by row, in place of the initial values, and computes it again when they change. Columns are written `:name`; Cols > Formula edits it later, with the list of functions.' } : null,
          { key: 'count', label: 'Number of columns to add', type: 'number', value: 1, help: 'How many columns to add, 1 to 1000, all alike; the names get 2, 3, … after the first.' },
        ].filter(Boolean),
        validate: (x) => (x.dataType === 'character' && x.modelingType === 'continuous' ? 'A character column is nominal or ordinal.' : null),
      });
      if (!v) return;
      const n = t.nrows;
      // (random draws are new for each column)
      const initial = (k) => {
        if (v.init === 'constant') return new Array(n).fill(v.dataType === 'numeric' ? SM.table.toNumber(v.constant) : v.constant);
        if (v.init === 'sequence') return Array.from({ length: n }, (_, i) => (v.dataType === 'numeric' ? i + 1 : String(i + 1)));
        if (v.init === 'random' || v.init === 'uniform') { const r = SM.util.rng(`${v.name}${k}${Date.now()}`); return Array.from({ length: n }, () => (v.init === 'random' ? r.normal() : r.u())); }
        return new Array(n).fill(v.dataType === 'numeric' ? NaN : null);
      };
      const count = Math.max(1, Math.min(1000, Math.round(Number(v.count) || 1)));
      this.record(t, count > 1 ? 'New Columns' : 'New Column');
      let first = null;
      for (let k = 0; k < count; k++) {
        const c = t.addColumn({ name: v.name.trim() || 'Column', dataType: v.dataType, modelingType: v.modelingType, values: initial(k) }, at == null ? null : at + k);
        if (v.formula && SM.formula) {
          try { SM.formula.apply(t, c, v.formula); } catch (e) { SM.ui.toast(`Formula: ${e.message}`, { error: true }); break; }
        }
        first = first || c;
      }
      this.showTab(this.tabOf(t));
      return first;
    }

    deleteColumns(cols) {
      const t = this.current;
      if (!t || !cols.length) return;
      const used = this.reports.filter((r) => r.table === t && Object.values(r.spec.roles || {}).flat().some((id) => cols.some((c) => c.id === id)));
      const go = () => { this.record(t, `Delete ${cols.length > 1 ? 'Columns' : 'Column'}`); for (const c of cols) t.removeColumn(c.id); const g = this.grid; if (g) { g.colSel.clear(); g.refresh(); } };
      if (used.length) {
        SM.ui.dialog({ title: 'Delete columns', narrow: true, body: el('p', { class: 'sm-dialog-lead', text: `${cols.map((c) => c.name).join(', ')} ${cols.length > 1 ? 'are' : 'is'} used by ${used.length} report${used.length > 1 ? 's' : ''}, which will show an error when redone.` }), buttons: [{ label: 'Cancel' }, { label: 'Delete', primary: true, action: go }] });
      } else go();
    }

    columnInfo(c) {
      const t = this.current;
      if (!t || !c) return;
      const name = el('input', { type: 'text', value: c.name, id: SM.util.uid('ci') });
      const dtype = el('select', null, el('option', { value: 'numeric', text: 'Numeric' }), el('option', { value: 'character', text: 'Character' }));
      dtype.value = c.dataType;
      const mtype = el('select', null, ...['continuous', 'ordinal', 'nominal'].map((m) => el('option', { value: m, text: TYPE_LABEL[m] })));
      mtype.value = c.modelingType;
      const fkind = el('select', null, ...FORMATS.map(([v, l]) => el('option', { value: v, text: l })));
      const decimals = () => { digits.disabled = !['fixed', 'time'].includes(fkind.value); };       // (the other formats have none)
      const showFormat = (f) => { fkind.value = formatKey(f); digits.value = f && f.digits != null ? String(f.digits) : fkind.value === 'time' ? '0' : '2'; decimals(); };
      const digits = el('input', { type: 'text', inputmode: 'numeric', size: 4, 'aria-label': 'Decimals' });
      showFormat(c.format);
      // Dates and times are numbers: which, and what the first of the column's is as one, where the column gets such a format here.
      const formatNote = el('div', { class: 'sm-ob-note sm-typenote', role: 'status', hidden: true });
      const sayFormat = () => {
        const f = formatOf(fkind.value, digits.value), clock = SM.util.isTime(f), day = !!f && /date/.test(f.kind), i = c.isNumeric ? c.values.findIndex((v) => !SM.table.isMissing(v)) : -1;
        formatNote.hidden = !(clock || day) || i < 0 || dtype.value !== c.dataType || (clock ? SM.util.isTime(c.format) : was.date);
        if (formatNote.hidden) return;
        const x = { isNumeric: true, format: f }, first = SM.grid.valueText({ isNumeric: true, format: null }, c.values[i]);
        formatNote.textContent = clock && was.date ? `A date holds the milliseconds since 1970, a time the seconds after midnight. The time of day of these dates is a column of its own: Cols > New Column, with the formula Time Of Day(${SM.formula.refText(c.name)}).`
          : `${clock ? 'A time is a number of seconds after midnight' : 'A date is a number of milliseconds since 1970'}: the first here, ${first}, is shown as ${SM.grid.valueText(x, c.values[i])}.`;
      };
      let ownDigits = false;             // whether the decimals are as they were typed here
      digits.addEventListener('input', () => { ownDigits = true; sayFormat(); });
      fkind.addEventListener('change', () => {
        if (!ownDigits) digits.value = fkind.value === 'time' ? String((c.isNumeric && SM.util.timeFormat(c.values).digits) || 0) : c.format && c.format.digits != null && fkind.value === c.format.kind ? String(c.format.digits) : '2';
        decimals();
        sayFormat();
      });
      // Another data type: what becomes of the cells, before it is done. A
      // text that can be read in two ways (01/02/2025; 1,234) is asked about.
      const typeSays = el('span', { role: 'status' }), typeAsk = el('select', { 'aria-label': 'How the texts are read', hidden: true });
      const typeNote = el('div', { class: 'sm-ob-note sm-typenote', hidden: true }, typeSays, typeAsk);
      const was = { mtype: c.modelingType, date: !!(c.format && /date/.test(c.format.kind || '')) };
      let reading = null;                 // how the texts are read: SM.table.numbersOf
      const wayOf = (r) => (r && typeAsk.value ? { [typeAsk.dataset.of]: typeAsk.value } : {});       // (dates, times or decimal)
      const readTexts = () => {
        const texts = t.storedValues(c);
        const way = wayOf(reading);
        reading = SM.table.numbersOf(texts, way);
        if (reading.either) {
          const { either, of, sample } = reading;
          typeAsk.dataset.of = of;
          typeAsk.replaceChildren(el('option', { value: '', text: 'Choose…' }), ...either.map((k) => el('option', { value: k, text: of === 'dates' ? SM.readText.DATE_WORD[k] : of === 'times' ? SM.readText.TIME_WORD[k] : `${SM.readText.number(sample, k)}` })));
          typeAsk.hidden = false;
          typeSays.textContent = `${sample} can be read in two ways. ${of === 'dates' ? 'The order of the dates' : 'It is'}:`;
          return;
        }
        const are = !reading.format ? 'numbers' : /date/.test(reading.format.kind) ? 'dates' : SM.util.isTime(reading.format) ? 'times' : 'numbers';
        const n = reading.values.reduce((k, x) => k + (Number.isNaN(x) ? 0 : 1), 0);
        const lost = [...new Set(texts.filter((s, i) => !SM.table.isMissing(s) && Number.isNaN(reading.values[i])))];
        const any = texts.filter((s) => !SM.table.isMissing(s)).length;
        typeSays.textContent = !n ? 'No cell holds a number, a date or a time: all of the column becomes missing.'
          : `${n} of ${any} cells are ${are}${lost.length ? `; the others become missing: ${lost.slice(0, 4).join(', ')}${lost.length > 4 ? ', …' : ''}` : ''}.`;
        showFormat(reading.format);
      };
      dtype.addEventListener('change', () => {
        const numeric = dtype.value === 'numeric', other = dtype.value !== c.dataType;
        reading = null;
        typeAsk.hidden = true;
        typeAsk.replaceChildren();
        typeNote.hidden = !other;
        typeSays.textContent = '';
        msg.textContent = '';
        showFormat(other ? null : c.format);
        ownDigits = false;
        sayFormat();
        // (numbers are mostly measurements, texts never are; to be changed just below)
        mtype.value = !other ? was.mtype : numeric ? (was.mtype === 'nominal' ? 'continuous' : was.mtype) : (mtype.value === 'continuous' ? 'nominal' : mtype.value);
        if (other && numeric) readTexts();
        else if (other) { typeSays.textContent = was.date ? 'The dates become texts as they are shown.' : SM.util.isTime(c.format) ? 'The times become texts as they are shown.' : ''; typeNote.hidden = !typeSays.textContent; }
      });
      typeAsk.addEventListener('change', () => { if (typeAsk.value) { msg.textContent = ''; readTexts(); } });
      const notes = el('textarea', { rows: 3 });
      notes.value = c.notes || '';
      const isLabel = el('input', { type: 'checkbox' });
      isLabel.checked = c.role === 'label';
      // the limits, written and read as the column's values are (a phone's pad of digits has no : for a time)
      const sl = c.specLimits || {}, plain = !was.date && !SM.util.isTime(c.format);
      const specText = (key) => (sl[key] == null ? '' : plain ? String(sl[key]) : SM.grid.editText(c, sl[key]));
      const specs = [['lsl', 'LSL'], ['target', 'Target'], ['usl', 'USL']].map(([key, label]) => ({ key, label, input: el('input', { type: 'text', inputmode: plain ? 'decimal' : null, size: 10, style: SM.dates.fieldStyle(c), 'aria-label': label, placeholder: label, value: specText(key) }) }));
      const limitOf = ({ key, input }) => (input.value.trim() === '' ? null : input.value === specText(key) ? sl[key] : SM.grid.typedValue(c, input.value));
      // Value order, for categorical columns
      let order = t.levels(c).slice();
      const orderWas = order.join('\u0001');
      const orderList = el('ul', { class: 'sm-role-list sm-orderlist', role: 'listbox', 'aria-label': 'Value order' });
      let orderSel = -1;
      const renderOrder = () => {
        orderList.replaceChildren(...order.slice(0, 200).map((v, i) => { const li = el('li', { role: 'option', text: SM.grid.cellText(c, v), 'aria-selected': String(i === orderSel) }); if (i === orderSel) li.classList.add('is-selected'); li.addEventListener('click', () => { orderSel = orderMark.at = i; renderOrder(); }); return li; }));
        if (order.length > 200) orderList.append(el('li', { text: `… ${order.length - 200} more` }));
        orderKeys.show();
      };
      // one level at a time; alt with an arrow moves it, as the buttons do
      const orderMark = { anchor: null, at: null };
      const orderKeys = SM.ui.listbox(orderList, {
        ids: () => order.slice(0, 200).map((_, i) => i), sel: () => new Set(orderSel < 0 ? [] : [orderSel]), item: (i) => orderList.children[i], mark: orderMark,
        changed: () => { orderSel = orderMark.at; renderOrder(); }, move: (by) => mv(by),
      });
      const mv = (d) => { if (orderSel < 0) return; const j = orderSel + d; if (j < 0 || j >= order.length) return; [order[orderSel], order[j]] = [order[j], order[orderSel]]; orderSel = orderMark.at = j; renderOrder(); };
      renderOrder();
      const ob = (label, fn) => { const b = el('button', { type: 'button', class: 'sm-btn small', text: label }); b.addEventListener('click', fn); return b; };
      const orderBox = el('div', { class: 'sm-orderbox' }, orderList, el('div', { class: 'sm-orderbtns' },
        ob('Move Up', () => mv(-1)), ob('Move Down', () => mv(1)), ob('Reverse', () => { order.reverse(); renderOrder(); }), ob('Sort', () => { order = SM.table.sortLevels(order, c.isNumeric); renderOrder(); })));
      const formulaRow = c.formula ? el('div', { class: 'full sm-dialog-lead' }, 'Formula: ', el('code', { text: c.formula.expr || '' }), SM.formula ? ob('Edit Formula…', () => { dlg.close(); SM.formula.edit(t, c); }) : null) : null;
      const summary = columnSummary(t, c);
      // the column properties (Missing Value Codes, Value Labels, Profit Matrix), SM.colprops
      const props = SM.colprops ? SM.colprops.editors(t, c) : null;
      const grid = el('div', { class: 'sm-form' },
        el('label', { for: name.id, text: 'Column name' }), name,
        el('label', { text: 'Data type' }), dtype, typeNote,
        el('label', { text: 'Modeling type' }), mtype,
        el('label', { text: 'Format' }), el('div', { class: 'sm-inline' }, fkind, el('span', { text: 'decimals' }), digits), formatNote,
        el('label', { text: 'Label column' }), el('label', { class: 'sm-inline' }, isLabel, 'Use the values as row labels in graphs'),
        el('span', { text: 'Value order' }), c.isCategorical || order.length <= 60 ? orderBox : el('span', { class: 'sm-ob-note', text: `${order.length} distinct values; the order applies to ordinal and nominal columns` }),
        c.isNumeric ? el('label', { text: 'Spec Limits' }) : null, c.isNumeric ? el('div', { class: 'sm-inline sm-speclimits' }, ...specs.map((x) => el('label', { class: 'sm-inline' }, el('span', { text: x.label }), x.input))) : null,
        ...(props ? props.nodes : []),
        el('label', { text: 'Notes' }), notes,
        formulaRow,
        el('div', { class: 'full sm-ob-note', text: summary }));
      const msg = el('div', { class: 'sm-launch-msg' });
      const dlg = SM.ui.dialog({
        title: `Column Info: ${c.name}`, body: el('div', null, grid, msg), info: 'cols:info',
        buttons: [
          { label: 'Cancel' },
          { label: 'OK', primary: true, action: () => {
            const perr = props ? props.check() : null;
            if (perr) { msg.textContent = perr; return false; }
            if (dtype.value === 'character' && mtype.value === 'continuous') { msg.textContent = 'A character column is nominal or ordinal.'; return false; }
            if (reading && reading.either) { msg.textContent = 'Choose how the texts are read, under Data type.'; typeAsk.focus(); return false; }
            const bad = c.isNumeric && dtype.value === 'numeric' && specs.find((x) => Number.isNaN(limitOf(x)));
            if (bad) { msg.textContent = `Spec Limits: “${bad.input.value.trim()}” is not ${noneOf(c)}.`; bad.input.focus(); return false; }
            // (as they are read now, before the column has another format)
            const lim = c.isNumeric && dtype.value === 'numeric' ? Object.fromEntries(specs.map((x) => [x.key, limitOf(x)])) : null;
            this.record(t, 'Column Info');
            const retyped = dtype.value !== c.dataType;
            if (retyped) t.setType(c.id, { dataType: dtype.value, modelingType: mtype.value, ...wayOf(reading) });
            else if (mtype.value !== c.modelingType) t.setType(c.id, { modelingType: mtype.value });
            if (props) props.apply();
            c.format = formatOf(fkind.value, digits.value);
            c.notes = notes.value;
            if (lim) c.specLimits = lim.lsl == null && lim.usl == null && lim.target == null ? null : lim;
            if (isLabel.checked && c.role !== 'label') { for (const x of t.columns) if (x.role === 'label') x.role = null; c.role = 'label'; }
            else if (!isLabel.checked && c.role === 'label') c.role = null;
            // (an order made here: a missing value code alone, which hides a value or brings one back, makes none; and it is the old type's values when that was changed)
            if (!retyped && order.length && order.join('\u0001') !== orderWas) c.valueOrder = order.slice();
            if (name.value.trim() && name.value.trim() !== c.name) t.renameColumn(c.id, name.value.trim());
            else t._changed('schema', { info: c.id });
            return true;
          } },
        ],
      });
    }

    async selectWhere() {
      const t = this.requireTable();
      if (!t) return;
      const ops = [['eq', 'equals'], ['ne', 'does not equal'], ['gt', 'is greater than'], ['ge', 'is greater than or equal to'], ['lt', 'is less than'], ['le', 'is less than or equal to'],
        ['contains', 'contains'], ['ncontains', 'does not contain'], ['starts', 'starts with'], ['missing', 'is missing'], ['nmissing', 'is not missing']];
      const pre = this.selectedColumns()[0];
      const v = await SM.ui.form({
        title: 'Select Where', info: 'rows:selectwhere',
        fields: [
          { key: 'col', label: 'Column', type: 'select', value: pre ? pre.id : t.columns[0]?.id, choices: t.columns.map((c) => [c.id, c.name]), help: 'The column whose values are tested; it starts at the selected column.' },
          { key: 'op', label: 'Condition', type: 'select', value: 'eq', choices: ops, help: 'How each value is compared with Value. On a numeric column, equals and the greater and less conditions compare numbers (a date column reads Value as a date, one of times as a time); on a character column they compare the text, numbers within it in natural order. contains, does not contain and starts with look at the text as the grid shows it, ignoring case. is missing and is not missing need no Value.' },
          { key: 'value', label: 'Value', value: '', help: 'What the values are compared with: a number, a date (yyyy-mm-dd) or a time (hh:mm, hh:mm:ss) for a numeric column, as it shows its own, text for a character one. A missing value matches no condition but is missing.' },
          { key: 'mode', label: 'Current selection', type: 'select', value: 'replace', choices: [['replace', 'Clear it'], ['add', 'Extend it'], ['restrict', 'Restrict it']], help: 'Clear it: only the matching rows are selected. Extend it: the matching rows are added to the selection. Restrict it: of the rows selected now, only those that match stay selected.' },
        ],
        // (else no row would match, and nothing say why)
        validate: (x) => {
          const c = t.col(x.col);
          if (!c.isNumeric || !/^(eq|ne|[gl][te])$/.test(x.op) || !Number.isNaN(SM.grid.typedValue(c, x.value))) return null;
          return String(x.value).trim() === '' ? `${c.name} is compared with a value: type one.` : `“${String(x.value).trim()}” is not ${noneOf(c)}.`;
        },
      });
      if (!v) return;
      const c = t.col(v.col);
      const num = c.isNumeric;
      const target = num ? SM.grid.typedValue(c, v.value) : v.value;
      const txt = String(v.value).toLowerCase();
      const test = (x) => {
        const miss = SM.table.isMissing(x);
        if (v.op === 'missing') return miss;
        if (v.op === 'nmissing') return !miss;
        if (miss) return false;
        const s = SM.grid.cellText(c, x).toLowerCase();
        switch (v.op) {
          case 'eq': return num ? x === target : String(x) === v.value;
          case 'ne': return num ? x !== target : String(x) !== v.value;
          case 'gt': return num ? x > target : SM.table.collator.compare(String(x), v.value) > 0;
          case 'ge': return num ? x >= target : SM.table.collator.compare(String(x), v.value) >= 0;
          case 'lt': return num ? x < target : SM.table.collator.compare(String(x), v.value) < 0;
          case 'le': return num ? x <= target : SM.table.collator.compare(String(x), v.value) <= 0;
          case 'contains': return s.includes(txt);
          case 'ncontains': return !s.includes(txt);
          case 'starts': return s.startsWith(txt);
          default: return false;
        }
      };
      const hits = [];
      for (let i = 0; i < t.nrows; i++) if (test(c.values[i])) hits.push(i);
      if (v.mode === 'restrict') { const cur = new Set(t.selectedRows()); t.select(hits.filter((r) => cur.has(r))); }
      else t.select(hits, v.mode === 'add' ? 'add' : 'replace');
      SM.ui.toast(`${hits.length} rows match; ${t.counts().selected} selected`);
    }

    async selectRandomly() {
      const t = this.requireTable();
      if (!t) return;
      const v = await SM.ui.form({ title: 'Select Randomly', lead: 'Select rows at random, without replacement, in place of the current selection.', fields: [{ key: 'n', label: 'Sampling rate (below 1) or number of rows', type: 'number', value: 0.1, helpLabel: 'Sampling rate or number of rows', help: 'Below 1: that share of the table\'s rows, rounded to whole rows (0.1 selects a tenth). 1 or more: that many rows, at most all of them. Excluded and hidden rows can be drawn too.' }, { key: 'seed', label: 'Seed (empty: a new draw)', value: '', helpLabel: 'Seed', help: 'Any text or number. The same seed with the same number of rows selects the same rows again, so a sample can be repeated; empty draws new rows each time.' }] });
      if (!v || !(v.n > 0)) return;
      const k = v.n < 1 ? Math.round(v.n * t.nrows) : Math.min(t.nrows, Math.round(v.n));
      const r = SM.util.rng(v.seed || String(Date.now()));
      const idx = Array.from({ length: t.nrows }, (_, i) => i);
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r.u() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      t.select(idx.slice(0, k).sort((a, b) => a - b));
    }

    /* A column that marks the selected rows, as JMP's Name Selection in Column. */
    /* The rows that repeat an earlier one: alike in the selected columns,
       or in every column when none is selected. The first of each stays
       unselected, so that deleting the selection leaves one of each. A
       missing value is like another missing value. */
    selectDuplicates() {
      const t = this.current;
      if (!t) return;
      const sel = this.selectedColumns();
      const cols = sel.length ? sel : t.columns;
      const seen = new Set(), dup = [];
      for (let i = 0; i < t.nrows; i++) {
        // (JSON has no infinity: written as it is, it would be like a missing value)
        const key = JSON.stringify(cols.map((c) => { const v = SM.table.storedOf(c, i); return SM.table.isMissing(v) ? null : typeof v === 'number' && !Number.isFinite(v) ? { n: String(v) } : v; }));
        if (seen.has(key)) dup.push(i); else seen.add(key);
      }
      t.select(dup);
      const where = sel.length ? ` in ${sel.map((c) => c.name).join(', ')}` : '';
      SM.ui.toast(dup.length ? `${dup.length} row${dup.length === 1 ? ' repeats' : 's repeat'} an earlier row${where}: selected` : `No row repeats an earlier one${where}`);
    }

    async nameSelection() {
      const t = this.requireTable();
      if (!t) return;
      const v = await SM.ui.form({ title: 'Name Selection in Column', fields: [
        { key: 'name', label: 'Column name', value: t.uniqueName('Selected'), help: 'The new column, nominal, that records which rows are selected now. It does not follow later changes of the selection.' },
        { key: 'yes', label: 'Selected', value: '1', help: 'The value in the rows selected now.' }, { key: 'no', label: 'Unselected', value: '0', help: 'The value in the other rows. When both values are numbers the column is numeric, otherwise character.' },
      ] });
      if (!v) return;
      const numeric = [v.yes, v.no].every((x) => Number.isFinite(SM.table.toNumber(x)));
      const vals = Array.from({ length: t.nrows }, (_, i) => (t.has(i, 'selected') ? v.yes : v.no));
      this.record(t, 'Name Selection in Column');
      t.addColumn({ name: v.name || 'Selected', dataType: numeric ? 'numeric' : 'character', modelingType: 'nominal', values: numeric ? vals.map(Number) : vals });
    }

    async goToRow() {
      const t = this.requireTable();
      if (!t) return;
      const v = await SM.ui.form({ title: 'Go to Row', fields: [{ key: 'row', label: 'Row number', type: 'number', value: 1, help: 'The row to show: the grid scrolls to it, puts the cursor on it and selects it. A number past the end goes to the last row.' }] });
      if (!v || !(v.row >= 1)) return;
      const r = Math.min(t.nrows, Math.round(v.row)) - 1;
      this.showTab(this.tabOf(t));
      t.select([r]);
      this.grid.goTo(r, this.grid.cursor.col);
    }

    async addRowsDialog() {
      const t = this.requireTable();
      if (!t) return;
      const v = await SM.ui.form({ title: 'Add Rows', fields: [{ key: 'n', label: 'How many rows', type: 'number', value: 1, help: 'How many empty rows to insert, at most 100,000 at a time. Their cells are missing until values are typed or pasted in; formula columns fill theirs.' }, { key: 'where', label: 'Where', type: 'select', value: 'end', choices: [['end', 'At the end'], ['start', 'At the start'], ['after', 'After the first selected row']], help: 'At the end of the table, before the first row, or after the first selected row (at the end when no row is selected).' }] });
      if (!v || !(v.n >= 1)) return;
      const sel = t.selectedRows();
      const at = v.where === 'start' ? 0 : v.where === 'after' && sel.length ? sel[0] + 1 : t.nrows;
      const n = Math.min(100000, Math.round(v.n));
      this.recordRows(t, 'Add Rows', at, n);
      t.addRows(n, at);
    }

    deleteRows() {
      const t = this.current;
      const sel = t ? t.selectedRows() : [];
      if (!sel.length) return;
      SM.ui.dialog({ title: 'Delete rows', narrow: true, body: el('p', { class: 'sm-dialog-lead', text: `Delete ${sel.length} selected row${sel.length > 1 ? 's' : ''} from ${t.name}? Edit > Undo brings them back; Rows > Exclude/Unexclude leaves rows out of analyses without deleting them.` }), buttons: [{ label: 'Cancel' }, { label: 'Delete', primary: true, action: () => { this.record(t, 'Delete Rows'); t.deleteRows(sel); } }] });
    }

    async colorByColumn() {
      const t = this.requireTable();
      if (!t) return;
      const pre = this.selectedColumns()[0];
      const v = await SM.ui.form({
        title: 'Color or Mark by Column', info: 'rows:colorby',
        fields: [
          { key: 'col', label: 'Column', type: 'select', value: pre ? pre.id : t.columns[0]?.id, choices: t.columns.map((c) => [c.id, `${c.name} (${TYPE_LABEL[c.modelingType].toLowerCase()})`]), help: 'A nominal or ordinal column gives each level a colour and a marker of its own, in value order. A continuous column gives a colour ramp from its smallest value (blue) to its largest (red), and five markers from low to high. Rows with a missing value lose their colour or marker.' },
          { key: 'color', label: 'Set colours', type: 'check', value: true, help: 'Colour every row by the column. The colours show in every graph of the table, and as a dot by the row number in the grid.' },
          { key: 'marker', label: 'Set markers', type: 'check', value: false, help: 'Give every row a marker (the shape of its points in graphs) by the column.' },
        ],
      });
      if (!v) return;
      this.record(t, 'Color or Mark by Column');
      const c = t.col(v.col);
      const all = Array.from({ length: t.nrows }, (_, i) => i);
      if (c.isCategorical || !c.isNumeric) {
        const lv = t.levels(c);
        const m = new Map(lv.map((x, i) => [x, i]));
        for (const r of all) {
          const k = m.get(c.values[r]);
          if (v.color) t.color[r] = k == null ? -1 : k % SM.util.PALETTE.length;
          if (v.marker) t.marker[r] = k == null ? -1 : k % SM.report.SYMBOLS.length;
        }
      } else {
        let lo = Infinity, hi = -Infinity;
        for (const x of c.values) if (Number.isFinite(x)) { if (x < lo) lo = x; if (x > hi) hi = x; }
        for (const r of all) {
          const x = c.values[r];
          if (v.color) t.color[r] = Number.isFinite(x) ? 100 + Math.round(63 * (hi > lo ? (x - lo) / (hi - lo) : 0.5)) : -1;
          if (v.marker) t.marker[r] = Number.isFinite(x) ? Math.min(4, Math.floor(5 * (hi > lo ? (x - lo) / (hi - lo) : 0))) : -1;
        }
      }
      t.emit('rowstate', { kind: 'color' });
    }

    /* ---- the engine ---------------------------------------------------------------- */
    engineDialog() {
      const e = SM.engine;
      const lines = [['State', e.state], ['Status', e.text]];
      if (e.state === 'loading') lines.push(['Loading for', duration(e.elapsed || 0)], ['Last news from the engine', `${duration(e.quiet || 0)} ago`]);
      if (e.versions) for (const [k, v] of Object.entries(e.versions)) lines.push([k, v]);
      if (e.loadSeconds) lines.push(['Loaded in', `${e.loadSeconds.toFixed(1)} s`]);
      const body = el('div', null,
        el('p', { class: 'sm-dialog-lead', text: 'The statistics run in Python in this browser: Pyodide (CPython compiled to WebAssembly) with numpy, scipy, pandas and statsmodels, in a background worker. The first visit downloads about 40 MB from the jsDelivr CDN; the browser keeps it afterwards. The data never leave the browser.' }),
        SM.report.kv(lines.map(([k, v]) => [k, String(v), 'text'])));
      if (e.failed && e.failed.length) body.append(el('p', { class: 'sm-ob-warn', text: `Analysis modules that did not load: ${e.failed.map((f) => `${f.module} (${f.error})`).join('; ')}` }));
      const log = el('pre', { class: 'sm-log', text: this.log.slice(-200).join('\n') || '(no output yet)' });
      body.append(el('details', { class: 'sm-code' }, el('summary', { text: 'Python output' }), log));
      if (e.traceback) body.append(el('details', { class: 'sm-code' }, el('summary', { text: 'Error details' }), el('pre', { text: e.traceback })));
      SM.ui.dialog({ title: 'Python Engine', body, narrow: true, info: 'engine', buttons: [{ label: 'Restart Engine', action: () => { e.restart(); } }, { label: 'Close', primary: true }] });
    }

    _engineStatus() {
      const e = SM.engine;
      this.engineEl.dataset.state = e.state;
      // while loading, how long it has taken: a slow download is then told from a stuck one
      const took = e.state === 'loading' && e.elapsed >= 5 ? ` (${duration(e.elapsed)})` : '';
      // a call that has run for a while: how long (the analysis's own report says more)
      const working = e.state === 'ready' && e.running ? Math.floor((performance.now() - e.running.since) / 1000) : 0;
      this.engineEl.textContent = e.state === 'ready' ? (e.loading || (working >= 3 ? `Python · working ${duration(working)}` : `Python · statsmodels ${e.versions.statsmodels}`)) : `${e.text}${took}`;
      this.engineEl.title = e.loading || (e.slow && e.state === 'loading' ? `${e.text}${took}. Still loading: click for what it is doing.` : e.text);
      this.engineEl.dataset.loading = e.loading ? '1' : '0';
      this.engineEl.dataset.slow = e.slow && e.state === 'loading' ? '1' : '0';
      // past SLOW_AFTER (smui-engine.js) the home page says what may be wrong, once
      if (e.slow && e.state === 'loading' && !this._slowShown) { this._slowShown = true; this._renderHome(); }
      if (e.state !== 'loading') this._slowShown = false;
    }

    /* ---- home and help --------------------------------------------------------------- */
    _homeView() {
      this.homeEl = el('div', { class: 'sm-home-inner' });
      return el('div', { class: 'sm-home' }, this.homeEl);
    }

    _renderHome() {
      const h = this.homeEl;
      if (!h) return;
      // (Home is drawn again as tables open and the engine reports: a filter
      // being typed in keeps the keyboard and its place in the text)
      const was = h.querySelector('.sm-exfilter');
      const typing = was && document.activeElement === was ? [was.selectionStart, was.selectionEnd] : null;
      h.replaceChildren();
      const openBtn = el('button', { type: 'button', class: 'sm-btn primary', text: 'Open a file…' });
      openBtn.addEventListener('click', () => this.chooseFiles());
      const webBtn = SM.web ? el('button', { type: 'button', class: 'sm-btn', text: 'Open a web address…' }) : null;
      if (webBtn) webBtn.addEventListener('click', () => SM.web.open(this));
      const dsBtn = el('button', { type: 'button', class: 'sm-btn', text: 'statsmodels datasets…' });
      dsBtn.addEventListener('click', () => this.datasetsDialog());
      const newBtn = el('button', { type: 'button', class: 'sm-btn', text: 'New empty table' });
      newBtn.addEventListener('click', () => this.newTable());
      const clipBtn = SM.paste ? el('button', { type: 'button', class: 'sm-btn', text: 'Table from clipboard…' }) : null;
      if (clipBtn) clipBtn.addEventListener('click', () => SM.paste.open(this));
      const nbBtn = SM.notebook ? el('button', { type: 'button', class: 'sm-btn', text: 'New notebook' }) : null;
      if (nbBtn) nbBtn.addEventListener('click', () => SM.notebook.open(this));
      const jslBtn = SM.jsl ? el('button', { type: 'button', class: 'sm-btn', text: 'JSL to Python…' }) : null;
      if (jslBtn) jslBtn.addEventListener('click', () => SM.jsl.open(this));
      h.append(
        el('h2', { text: 'Statistics in the browser, with statsmodels' }),
        el('p', { text: 'Open a table, choose an analysis from the Analyze or Graph menu, cast columns into roles, and read the report. Each report is live: select points and the rows light up everywhere; exclude rows and redo; open the red triangles for more. Under every result is the Python that computes it: edit it and run it where it is, or take it to a notebook (Python > New Notebook), where the open tables are at hand. Python > JSL to Python turns a JMP script into Python.' }),
        el('div', { class: 'sm-homebtns' }, openBtn, webBtn, dsBtn, newBtn, clipBtn, nbBtn, jslBtn),
        el('p', { class: 'sm-ob-note', text: 'CSV, tab-separated text, Excel (.xlsx, .xls, .xlsb), OpenDocument (.ods), SPSS (.sav, .zsav), Stata (.dta), SAS (.sas7bdat, .xpt), JMP (.jmp), Parquet and Arrow (.parquet, .feather, .arrow), HDF5 (.h5, .hdf5; netCDF-4 .nc too), MATLAB (.mat), the tables of a saved web page (.html) and this page\'s JSON tables open by drop or by File > Open, and so do notebooks (.ipynb, .py) and JSL scripts (.jsl). Cells copied in a spreadsheet become a table by a paste on this page (ctrl/⌘+V). Nothing is uploaded: the data stay in this browser.' }),
        // the files opened lately (smui-recent.js), and the work of earlier
        // visits, kept in this browser (smui-session.js)
        ...(SM.recent ? [SM.recent.homeBox(this)].filter(Boolean) : []),
        ...(SM.session ? [SM.session.homeBox(this)] : []),
        el('h3', { text: 'Examples (simulated for this page)' }));
      /* The examples, a card each, under a filter: a card stays while every
         word typed is in its name or its line (capitals and accents make no
         difference). What is typed is kept while the page is open. */
      const exBox = el('div', { class: 'sm-examples' });
      const cards = Object.entries(SM.io.EXAMPLES).map(([k, v]) => {
        const b = el('button', { type: 'button', class: 'sm-exitem' }, el('strong', { text: v.label }), el('span', { text: v.about }));
        b.addEventListener('click', () => this.openExample(k));
        exBox.append(b);
        return [b, fold(`${v.label} ${v.about}`)];
      });
      const filter = el('input', { type: 'search', class: 'sm-exfilter', placeholder: 'Filter the examples', 'aria-label': 'Filter the examples', autocomplete: 'off', spellcheck: 'false' });
      filter.value = this._exFilter || '';
      const said = el('span', { class: 'sm-exsaid', role: 'status' });
      const sift = () => {
        this._exFilter = filter.value;
        const words = fold(filter.value).split(/\s+/).filter(Boolean);
        let n = 0;
        for (const [b, text] of cards) { const on = words.every((w) => text.includes(w)); b.hidden = !on; if (on) n++; }
        said.textContent = !words.length ? '' : n ? `${n} of ${cards.length}` : `None of the ${cards.length} examples has that`;
        said.classList.toggle('is-none', words.length > 0 && !n);
      };
      filter.addEventListener('input', sift);
      // Escape empties it (and only then is the key anyone else's)
      filter.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && filter.value) { ev.preventDefault(); ev.stopPropagation(); filter.value = ''; sift(); } });
      sift();
      h.append(el('div', { class: 'sm-exbar' }, filter, said, typeof KvotInfo !== 'undefined' ? KvotInfo.slot('home:examples') : null), exBox);
      if (typing) { filter.focus({ preventScroll: true }); try { filter.setSelectionRange(typing[0], typing[1]); } catch (e) { /* a field that has no selection */ } }
      if (this.tables.length) {
        h.append(el('h3', { text: 'Open tables and reports' }));
        const ul = el('ul', { class: 'sm-homelist' });
        for (const t of this.tables) {
          const a = el('button', { type: 'button', class: 'sm-linkbtn', text: `${t.name} (${t.nrows} × ${t.columns.length})` });
          a.addEventListener('click', () => this.showTab(this.tabOf(t)));
          const sub = el('ul');
          for (const r of this.reports.filter((x) => x.table === t)) {
            const b = el('button', { type: 'button', class: 'sm-linkbtn', text: r.title });
            b.addEventListener('click', () => this.showTab(this.tabOf(r)));
            sub.append(el('li', null, b));
          }
          ul.append(el('li', null, tableGlyph(), a, sub.children.length ? sub : null));
        }
        h.append(ul);
      }
      const e = SM.engine;
      if (e.state === 'loading' && e.slow) {
        const restart = el('button', { type: 'button', class: 'sm-btn', text: 'Restart the engine' });
        restart.addEventListener('click', () => { e.restart(); this._renderHome(); });
        const what = el('button', { type: 'button', class: 'sm-btn', text: 'What it is doing' });
        what.addEventListener('click', () => this.engineDialog());
        // at the top, under the heading, where it is seen
        h.insertBefore(el('div', { class: 'sm-ob-warn sm-home-slow', role: 'status' },
          el('p', null, el('strong', { text: 'The Python engine is taking long to load. ' }), 'The first visit downloads about 40 MB from cdn.jsdelivr.net (the browser keeps it for the next time), which on a slow line takes a few minutes. If it does not end:'),
          el('ul', null,
            el('li', { text: 'A firewall, a company proxy or a browser extension (an ad or script blocker) may be holding the download: allow cdn.jsdelivr.net, or try another network.' }),
            el('li', { text: 'An old browser, or one short of memory, may not run it: a current Chrome, Edge, Firefox or Safari does. Other tabs closed free memory.' })),
          el('div', { class: 'sm-homebtns' }, restart, what)), h.children[1] || null);
      }
      if (e.state === 'error') {
        h.insertBefore(el('div', { class: 'sm-ob-warn sm-home-slow', role: 'status' },
          el('p', null, el('strong', { text: 'The Python engine did not start. ' }), e.text || ''),
          el('p', { text: 'Its files come from cdn.jsdelivr.net: a firewall, a company proxy or a blocker may stop them, and an old browser may lack WebAssembly or module workers. Python Engine (in the Help menu, or the status line at the top right) shows the details and can restart it.' })), h.children[1] || null);
      }
      h.append(el('p', { class: 'sm-ob-note sm-home-engine', text: e.state === 'ready' ? `Python engine ready: statsmodels ${e.versions.statsmodels}, scipy ${e.versions.scipy}, pandas ${e.versions.pandas}, numpy ${e.versions.numpy} on Python ${e.versions.python} (Pyodide ${e.versions.pyodide}), loaded in ${e.loadSeconds.toFixed(1)} s.` : `Python engine: ${e.text || 'not started'}` }));
    }

    /* The Help text is made at the start but kept hidden, so that every
       (i)'s Read more link has its target. Its tab appears when asked for
       (Help > Help for This Page, a Read more link, a dialog's Help button)
       and closes with its ×. */
    _makeHelp() {
      const view = el('div', { class: 'sm-help sm-view', role: 'tabpanel', hidden: true });
      this.helpView = view;
      this.dock.park(view);
      if (SM.help) SM.help.render(view, this); else view.append(el('div', { class: 'sm-help-inner', text: 'Help did not load.' }));
    }

    // the Help tab, opened (in the group in use) if it is not open
    _helpTab() {
      if (!this.helpView) this._makeHelp();
      if (!this.helpTab) this.helpTab = this._addTab({ kind: 'help', title: 'Help', view: this.helpView, closable: true });
      return this.helpTab;
    }

    showHelp(anchor) {
      this.showTab(this._helpTab());
      if (anchor) {
        const target = this.helpView.querySelector(`#help-${CSS.escape(anchor)}`);
        if (target) target.scrollIntoView({ block: 'start' });
      } else this.helpView.scrollTop = 0;
    }

    /* ---- start ------------------------------------------------------------------------ */
    start({ version = '', topics = {} } = {}) {
      this._makeHelp();
      if (typeof KvotInfo !== 'undefined') {
        // the frame's topics (smui-help.js) are there for SM.info.get too; a
        // platform's own topic of the same name wins, as in the panel
        for (const [k, v] of Object.entries({ ...(SM.help ? SM.help.topics : {}), ...topics })) if (!(k in allTopics)) allTopics[k] = v;
        KvotInfo.setup({ topics: { ...(SM.help ? SM.help.topics : {}), ...topics, ...pendingTopics }, morePrefix: 'Read more in Help: ', onMore: (more) => this.showHelp(more && more.id ? more.id.replace(/^help-/, '') : null) });
        topicsReady = true;
      }
      this.on('columnselection', () => this.panels.markColumns());
      SM.engine.on('status', () => { this._engineStatus(); if (SM.engine.state === 'ready' || SM.engine.state === 'error') this._renderHome(); });
      SM.engine.on('busy', (n) => {
        this.engineEl.dataset.busy = n > 0 ? '1' : '0';
        // while Python works, the status says for how long, every second
        if (n > 0 && !this._busyTimer) this._busyTimer = setInterval(() => this._engineStatus(), 1000);
        else if (n === 0 && this._busyTimer) { clearInterval(this._busyTimer); this._busyTimer = null; this._engineStatus(); }
      });
      SM.engine.on('log', (m) => { this.log.push(m.text); if (this.log.length > 2000) this.log.splice(0, 1000); });
      // ctrl/⌘+Z undoes and shift+ctrl/⌘+Z or ctrl/⌘+Y redoes anywhere: the grid
      // has its own (it prevents this one), a text field keeps the browser's
      // undo of its text, and an open dialog keeps the page behind it as it is
      document.addEventListener('keydown', (ev) => {
        if (ev.defaultPrevented || !(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
        const k = ev.key.toLowerCase();
        if (k !== 'z' && k !== 'y') return;
        const t = ev.target;
        if (t && t.closest && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), .sm-modal-back')) return;
        if (document.querySelector('.sm-modal-back')) return;
        ev.preventDefault();
        if (k === 'y' || ev.shiftKey) this.redo(); else this.undo();
      });
      this._engineStatus();
      SM.engine.start(version);
      this.showTab(this.homeTab);
      const want = new URLSearchParams(location.search).get('example');
      if (want && SM.io.EXAMPLES[want]) this.openExample(want);
      this.started = true;
      for (const fn of appHooks.splice(0)) { try { fn(this); } catch (e) { console.error('SM: an app hook failed', e); } }
      return this;
    }
  }

  /* ---- helpers --------------------------------------------------------------------------- */
  function buildMenu(top, core, reg) {
    const entries = core.filter(Boolean).map((it) => ({ order: it.order ?? 500, item: it }));
    const subs = new Map();
    for (const r of reg) {
      const parts = r.path.split('/');
      if (parts[0] !== top) continue;
      if (parts.length === 1) entries.push({ order: r.order, item: r.item });
      else {
        const key = parts.slice(0, 2).join('/');
        if (!subs.has(key)) subs.set(key, []);
        subs.get(key).push({ order: r.order, item: r.item, rest: parts.slice(2) });
      }
    }
    for (const [key, list] of subs) {
      const label = key.split('/')[1];
      const existing = entries.find((e) => e.item.label === label && e.item.submenu);
      const items = list.sort((a, b) => a.order - b.order);
      const make = () => withSeparators(items.map((x) => ({ order: x.order, item: x.item })));
      if (existing) {
        const base = existing.item.submenu;
        existing.item.submenu = () => withSeparators([...(typeof base === 'function' ? base() : base).map((it, i) => ({ order: it.order ?? i, item: it })), ...items]);
      } else entries.push({ order: SUBMENU_ORDER[key] ?? 900, item: { label, submenu: make } });
    }
    const out = withSeparators(entries.sort((a, b) => a.order - b.order));
    if (!out.length) out.push({ label: '(nothing here yet)', disabled: true });
    return out;
  }

  function withSeparators(entries) {
    const out = [];
    let group = null;
    for (const e of entries) {
      if (e.item && e.item.separator) { out.push(e.item); group = null; continue; }
      const g = Math.floor((e.order ?? 0) / 100);
      if (group != null && g !== group && out.length && !out[out.length - 1].separator) out.push({ separator: true });
      group = g;
      out.push(e.item);
    }
    return out;
  }

  // Specs keep column ids, and the names beside them, so that a saved
  // project finds its columns again.
  function withNames(spec, table) {
    const s = JSON.parse(JSON.stringify(spec || {}));
    s.roleNames = {};
    for (const [k, ids] of Object.entries(s.roles || {})) s.roleNames[k] = (ids || []).map((id) => (table.col(id) || {}).name || null);
    return s;
  }

  /* A saved report's spec with the column ids of the table as opened now.
     idNames (old id -> name) covers every column; older files have only the
     role names. Ids are rewritten wherever they appear: roles, option keys
     scoped by columns ('c12|qq', 'c3~c7|fit'), option values, the filter,
     the column switcher and the keys of closed outlines. */
  function remapSpec(spec, table, idNames) {
    const s = JSON.parse(JSON.stringify(spec || {}));
    const map = new Map();
    for (const [old, name] of Object.entries(idNames || {})) { const c = table.col(name); if (c) map.set(old, c.id); }
    const names = s.roleNames || {};
    for (const [k, ids] of Object.entries(s.roles || {})) {
      s.roles[k] = (ids || []).map((id, i) => {
        const c = (map.has(id) && table.col(map.get(id))) || table.col(names[k] && names[k][i]) || table.col(id);
        if (c && id !== c.id) map.set(id, c.id);
        return c ? c.id : id;
      });
    }
    if (!map.size) return s;
    const id = (x) => (map.has(x) ? map.get(x) : x);
    const scope = (key) => { const i = key.indexOf('|'); return i < 0 ? key : `${key.slice(0, i).split('~').map(id).join('~')}${key.slice(i)}`; };
    const deep = (v) => {
      if (typeof v === 'string') return id(v);
      if (Array.isArray(v)) return v.map(deep);
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [id(k), deep(x)]));
      return v;
    };
    if (s.options) s.options = Object.fromEntries(Object.entries(s.options).map(([k, v]) => [scope(k), deep(v)]));
    // A platform's own parts of the spec (Fit Model's effects) hold ids too.
    for (const k of Object.keys(s)) if (!['roles', 'roleNames', 'options', 'filter', 'switcher', 'closed', 'platform'].includes(k)) s[k] = deep(s[k]);
    if (Array.isArray(s.filter)) s.filter = s.filter.map((e) => ({ ...e, col: id(e.col) }));
    if (s.switcher) s.switcher = { ...s.switcher, list: (s.switcher.list || []).map(id) };
    if (s.closed) s.closed = Object.fromEntries(Object.entries(s.closed).map(([k, v]) => [k.replace(/\bc\d+\b/g, id), v]));
    return s;
  }

  /* ---- the formats that Column Info lists ------------------------------------- */
  // (an hour and a minute alone is a choice of its own; the decimals go with the seconds)
  const FORMATS = [['best', 'Best'], ['fixed', 'Fixed decimals'], ['percent', 'Percent'], ['date', 'Date (yyyy-mm-dd)'], ['datetime', 'Date and time'], ['clock', 'Time (hh:mm)'], ['time', 'Time (hh:mm:ss)']];
  const formatKey = (f) => (!f ? 'best' : SM.util.isTime(f) && f.short ? 'clock' : f.kind || 'best');
  function formatOf(key, digits) {
    const d = String(digits).trim() === '' ? NaN : Number(digits);
    if (key === 'best') return null;
    if (key === 'clock') return { kind: 'time', short: true };
    return key === 'time' ? { kind: 'time', digits: Number.isFinite(d) ? Math.max(0, Math.min(6, Math.round(d))) : 0 } : { kind: key, digits: Number.isFinite(d) ? Math.max(0, Math.min(12, d)) : 2 };
  }
  // what a text is not, that a numeric column's values are
  const noneOf = (c) => (c.format && /date/.test(c.format.kind || '') ? 'a date (write 2025-12-31)' : SM.util.isTime(c.format) ? 'a time (write 08:30, or 08:30:00)' : 'a number');

  function columnSummary(t, c) {
    let n = 0, miss = 0;
    for (const v of c.values) { if (SM.table.isMissing(v)) miss++; else n++; }
    const lv = c.isCategorical ? t.levels(c).length : null;
    return `${n} values, ${miss} missing${lv != null ? `, ${lv} levels` : ''}.`;
  }

  function tableGlyph() {
    return SM.util.svg('svg', { viewBox: '0 0 12 12', width: 11, height: 11, 'aria-hidden': 'true', class: 'sm-tabicon' },
      SM.util.svg('rect', { x: 1, y: 1.5, width: 10, height: 9, rx: 1, fill: 'none', stroke: 'currentColor', 'stroke-width': 1 }),
      SM.util.svg('path', { d: 'M1 4.5 H11 M4.5 1.5 V10.5', stroke: 'currentColor', 'stroke-width': 1 }));
  }

  function reportGlyph() {
    return SM.util.svg('svg', { viewBox: '0 0 12 12', width: 11, height: 11, 'aria-hidden': 'true', class: 'sm-tabicon' },
      SM.util.svg('path', { d: 'M1.5 10.5 V6 M4.5 10.5 V3 M7.5 10.5 V5 M10.5 10.5 V1.5', stroke: 'currentColor', 'stroke-width': 1.6 }));
  }

  // a notebook (and the JSL converter): a page of code, its lines ragged
  function notebookGlyph() {
    return SM.util.svg('svg', { viewBox: '0 0 12 12', width: 11, height: 11, 'aria-hidden': 'true', class: 'sm-tabicon' },
      SM.util.svg('path', { d: 'M4 3 L1.5 6 L4 9 M8 3 L10.5 6 L8 9', stroke: 'currentColor', 'stroke-width': 1.5, fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  }

  SM.App = App;
  // For JSL to Python, whose specs name their columns: ids put in wherever a spec holds them.
  SM.specs = Object.freeze({ remap: remapSpec, withNames });
}(typeof self !== 'undefined' ? self : this));
