/* ==========================================================================
   PYLAB.HTML: THE DESKTOP

   Puts the parts together: the toolstrip (HOME, PLOTS, EDITOR), the
   address bar of the current folder, the Current Folder and Details, the
   Editor over the Command Window, the Workspace over the Command History,
   the status bar, and the figure windows over all of it.

   It runs what is typed and what the Editor asks for through the engine,
   keeps the panels up to date after each run, and drives the debugger:
   breakpoints set in the Editor's margin, the stop at one (the arrow, the
   K>> prompt in the paused function's workspace), and the steps. Files
   dropped from the computer are copied in and opened (wireDrops).

   What is typed in the Editor and not saved is kept in the browser's
   storage (keepDraft) and is there again at the next visit; a folder is
   saved on the computer as one ZIP file (downloadFolder).
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el, icon, Emitter } = U;

  const HOME = '/home/user';
  /* A file's text that is not saved is kept in the browser's storage up to this many characters (the storage
     holds some five million in all, the command history among them). */
  const DRAFT_MAX = 1000000;
  /* A folder is packed into a ZIP file up to this size and this many files (the file is made in memory). */
  const ZIP_MAX = 500 * 1024 * 1024;
  const ZIP_COUNT = 20000;
  /* The files whose text is kept when they are changed (as pylab-store.mjs has it). */
  const VERSIONED = /\.(m|txt|md|json|csv|tsv|dat|xml|html?|fis|inp|ini|cfg|tex)$/i;
  const SLOW = 'Loading is slow: Python and its packages (about 35 MB) come from cdn.jsdelivr.net, which a firewall or a blocker may be holding back.';
  const SILENT = 'Nothing has come from the network for a while: PyLAB asks again.';
  const FUNCTION_TEMPLATE = (name) => `function output = ${name}(input)\n%${name.toUpperCase()}  One line about what ${name} does.\n%   output = ${name}(input) says more.\n\noutput = input;\nend\n`;

  /* A toolstrip button: big (its icon over its label) or small (beside it). One whose label ends in ▾ opens a menu. */
  function stripBtn(cls, name, label, title, fn, iconCls) {
    // (named by its label also where only its icon is shown, on a phone: its title would be its name there)
    const b = el('button', { class: cls, type: 'button', title: title || label, 'aria-label': label.replace(/ ▾$/, '') }, icon(name, iconCls), el('span', null, U.downLabel(label)));
    // (what a title adds to the label is read after it: of Save (Ctrl+S) the keys)
    if (title && title.startsWith(`${label} (`)) b.setAttribute('aria-description', title.slice(label.length + 2, -1));
    if (/ ▾$/.test(label)) opensMenu(b);
    b.addEventListener('click', (ev) => fn(b, ev));
    return b;
  }
  const opensMenu = (b) => { b.setAttribute('aria-haspopup', 'menu'); return b; };
  const big = (...a) => stripBtn('pl-big', ...a);
  const small = (...a) => stripBtn('pl-small', ...a);

  /* A tab's button, as the desktop's tabs all have it: its title and a × (a middle click is the × too); a
     click shows the tab, a right-click opens its menu. By the keys: U.tabKeys. o: { cls, tip, closeTip, iconName, named (the
     title is the name of a file or a variable), show, close, menu }. */
  function tabButton(title, o) {
    // (the × is for the mouse and a finger: a tab can hold no button for the ear, and the keys have Delete. It takes no focus)
    const x = el('button', { class: 'x', type: 'button', tabindex: '-1', 'aria-hidden': 'true', title: o.closeTip }, '×');
    x.addEventListener('mousedown', (ev) => ev.preventDefault());
    x.addEventListener('click', (ev) => { ev.stopPropagation(); o.close(); });
    const btn = el('div', { class: o.cls ? `pl-edtab ${o.cls}` : 'pl-edtab', role: 'tab', tabindex: '0', 'aria-label': title, title: o.tip || title },
      o.iconName ? icon(o.iconName, 'pl-tabicon') : null, el('span', { class: 't', translate: o.named ? 'no' : null }, title), x);
    btn.addEventListener('click', () => o.show());
    btn.addEventListener('auxclick', (ev) => { if (ev.button === 1) o.close(); });
    btn.addEventListener('contextmenu', (ev) => { ev.preventDefault(); o.menu(ev); });
    return btn;
  }

  /* A time in seconds as text: 3.2 s, 2 min 5 s, 1 h 12 min; whole seconds when they are being counted. */
  function duration(s, whole = false) {
    if (s < 60) return `${whole ? Math.floor(s) : s < 10 ? s.toFixed(1) : Math.round(s)} s`;
    if (s < 3600) return `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`;
    return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  }

  /* Files picked from the computer through a file input of the moment (gone again when they are, or when
     the picking is given up). */
  function pickFiles(attrs, fn) {
    const input = el('input', Object.assign({ type: 'file', style: { display: 'none' } }, attrs));
    input.addEventListener('change', () => { const files = [...input.files]; input.remove(); fn(files); });
    input.addEventListener('cancel', () => input.remove());
    document.body.append(input);
    input.click();
  }

  /* ---- the plot gallery (PLOTS tab) ------------------------------------------------- */
  class PlotGallery {
    constructor(app) {
      this.app = app;
      this.sel = [];
      this.kinds = [
        ['plot', 'plot', 'g_plot', 1, 9], ['scatter', 'scatter', 'g_scatter', 2, 2], ['bar', 'bar', 'g_bar', 1, 2],
        ['histogram', 'histogram', 'g_hist', 1, 1], ['area', 'area', 'g_area', 1, 2], ['stairs', 'stairs', 'g_stairs', 1, 2],
        ['stem', 'stem', 'g_stem', 1, 2], ['plot3', 'plot3', 'g_plot3', 3, 3], ['surf', 'surf', 'g_surf', 1, 3],
        ['mesh', 'mesh', 'g_mesh', 1, 3], ['contour', 'contour', 'g_contour', 1, 3], ['imagesc', 'imagesc', 'g_image', 1, 1],
        ['pie', 'pie', 'g_pie', 1, 1], ['semilogy', 'semilogy', 'g_plot', 1, 2],
      ];
      this.buttons = new Map();
      this.newFigure = false;
    }

    build() {
      const grid = el('div', { class: 'pl-gallery' });
      for (const [fn, label, ic] of this.kinds) {
        const b = el('button', { type: 'button', title: `${fn}(…) of the selected variables`, disabled: true }, icon(ic), label);
        b.addEventListener('click', () => this.plot(fn));
        this.buttons.set(fn, b);
        grid.append(b);
      }
      this.note = el('div', { class: 'pl-gallery-note' }, 'Select variables in the Workspace (Ctrl or ⌘ for several), then pick a chart.');
      const nf = el('label', { class: 'pl-small' }, el('input', { type: 'checkbox' }), 'In a new figure');
      nf.querySelector('input').addEventListener('change', (ev) => { this.newFigure = ev.target.checked; });
      return [grid, el('div', { class: 'pl-col', style: { justifyContent: 'center' } }, this.note, nf)];
    }

    update(sel) {
      this.sel = sel.filter((r) => ['double', 'single', 'logical'].includes(r.class) || /int/.test(r.class));
      const n = this.sel.length;
      for (const [fn, , , lo, hi] of this.kinds) {
        const b = this.buttons.get(fn);
        if (b) b.disabled = !(n >= lo && n <= hi);
      }
      this.note.textContent = n ? `Selected: ${this.sel.map((r) => r.name).join(', ')}` : 'Select variables in the Workspace (Ctrl or ⌘ for several), then pick a chart.';
    }

    canPlot(fn) { const k = this.kinds.find((x) => x[0] === fn); return k && this.sel.length >= k[3] && this.sel.length <= k[4]; }

    plot(fn) {
      const names = this.sel.map((r) => r.name);
      if (!names.length) return;
      const pre = this.newFigure ? 'figure; ' : '';
      this.app.runCommand(`${pre}${fn}(${names.join(',')})`);
    }
  }

  /* ---- an open document in the editor area ----------------------------------------------- */
  class Doc {
    constructor(app, kind, key, title) {
      this.app = app;
      this.kind = kind;      // 'file', 'var', 'python', 'help', 'image'
      this.key = key;
      this.title = title;
      this.view = el('div', { class: 'pl-edview', role: 'region' });
      this.tab = tabButton(title, { cls: kind === 'var' ? 'is-var' : '', tip: key, closeTip: 'Close', named: ['file', 'var', 'image', 'page', 'python', 'compare', 'versions'].includes(kind),
        show: () => app.showDoc(this), close: () => app.closeDoc(this), menu: (ev) => app.tabMenu(this, ev) });
      this.dirty = false;
      this._named();
    }

    // what a screen reader calls the tab and the window
    _named() {
      this.tab.setAttribute('aria-label', this.dirty ? `${this.title}, not saved` : this.title);
      this.view.setAttribute('aria-label', this.kind === 'var' ? `Variable ${this.title}` : this.title);
    }

    // as a tab of the desktop (pylab-dock.js)
    get btn() { return this.tab; }
    get id() { return `doc:${this.key}`; }

    menuItems() {
      const app = this.app, file = this.kind === 'file';
      return [
        { label: 'Close', action: () => app.closeDoc(this) },
        { label: 'Close the others', disabled: app.docs.length < 2, action: () => app.closeDocs(app.docs.filter((d) => d !== this)) },
        { label: 'Close all', action: () => app.closeDocs([...app.docs]) },
        file ? '-' : null,
        file ? { label: 'Save', action: () => app.save(this) } : null,
        app.docs.filter((d) => d.dirty).length > 1 ? { label: 'Save all', action: () => app.saveAll() } : null,
        file ? { label: 'Run', action: () => { app.showDoc(this); app.runCurrent(); } } : null,
        file && this.dirty ? { label: 'Compare with the saved file', action: () => app.compareWithSaved(this) } : null,
        file ? { label: 'Earlier versions…', action: () => app.openVersions(this.key) } : null,
        file ? { label: 'Show in the Current Folder', action: () => app.showInFolder(this.key) } : null,
        file ? { label: 'Copy the path', action: () => navigator.clipboard?.writeText(this.key) } : null,
      ];
    }

    setTitle(t) { this.title = t; U.setText(this.tab.querySelector('.t'), t); this._named(); }
    // a file's new path (Save As, a rename); what is kept of its unsaved text goes with it at once
    setKey(path) {
      this.key = path;
      this.setTitle(U.basename(path));
      this.tab.title = path;
      if (this.editor) this.editor.ta.setAttribute('aria-label', `Editor: ${this.title}`);
      if (this.kind === 'file') this.app.keepDraft(this);
    }
    // (what is not saved is kept for the next visit, and no longer once it is saved)
    setDirty(d) {
      if (d !== this.dirty) { this.dirty = d; this.tab.classList.toggle('is-dirty', d); this._named(); }
      if (this.kind === 'file') { this.app.scheduleDraft(this); this.app.compareSoon(); }
    }
  }

  /* ---- the desktop ------------------------------------------------------------------------ */
  class App extends Emitter {
    constructor(root) {
      super();
      this.root = root;
      this.history = new PL.History();
      this.docs = [];
      this.current = null;
      this.cwd = HOME;
      this.waiting = [];           // files that were open in a folder of the computer that is not open yet
      this.unkept = '';            // why the last changes to the files are not in the browser's storage
      this.writing = false;        // whether they are on their way there, and take their time
      this.back = [];
      this.fwd = [];
      this.breakpoints = U.store.get('breakpoints', {});
      // by file and line: a breakpoint's condition, and whether it is turned off ({cond, on})
      this.bpInfo = U.store.get('breakpointInfo', {});
      this.debug = null;          // {file, line, waitId} while paused
      this.inputId = null;
      this.state = 'loading';
      this.lintTimers = new Map();
      this.evals = new Map();      // the commands given at K>> that have not answered: number -> what to do then
      this.plotGallery = new PlotGallery(this);
    }

    start({ version }) {
      this.version = version;
      U.listen();
      this.build();
      this.wire();
      U.holdPresses();
      U.watchHands();
      document.addEventListener('focusin', (ev) => { this._hadKeys = ev.target; });
      U.keepScale();
      U.watchKeys((field) => {
        if (field === this.cmd.ta) return this.cmd.lineBox();
        const doc = this.docs.find((d) => d.editor && d.editor.ta === field);
        return doc ? doc.editor.lineBox() : null;
      });
      const page = PL.start.wanted();
      if (page) this.startPage(false);
      // (what PyLAB is, and where the examples are, stands on the Start page when that is there)
      this.cmd.write(page ? 'Type a command and press Enter, or help for an overview.\n\n'
        : 'PyLAB: programs in the MATLAB language, compiled to Python and run in this tab.\nType help for an overview, or open the examples folder.\n\n', 'info');
      PL.engine.start(version);
      this.setState('loading', 'Starting…');
      U.say('Python is loading');
      this.tabName().then((tab) => PL.engine.named({ tab, keep: U.store.get('keepWorkspace', true) }));
    }

    /* This tab's own name, the same when its page is loaded again: the workspace is kept under it. A tab made as a
       copy of another begins with that one's name, and gets one of its own while the other is open. */
    async tabName() {
      let tab = '';
      const make = () => { tab = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; try { sessionStorage.setItem('pylab.tab', tab); } catch (e) { /* closed to the page */ } };
      try { tab = sessionStorage.getItem('pylab.tab') || ''; } catch (e) { /* closed to the page */ }
      if (!tab) make();
      if (!navigator.locks) return tab;
      const take = () => new Promise((resolve) => {
        navigator.locks.request(`pylab-tab-${tab}`, { ifAvailable: true }, (lock) => { resolve(!!lock); return lock ? new Promise(() => {}) : null; }).catch(() => resolve(true));
      });
      if (!(await take())) { make(); take(); }
      return tab;
    }

    /* ---- building ----------------------------------------------------------------- */
    build() {
      const r = this.root;
      // toolstrip
      this.tabsEl = el('div', { class: 'pl-tabs' });
      this.stripEl = el('div', { class: 'pl-strip', id: 'pl-strip', role: 'tabpanel', tabindex: '-1' });
      this.stripTabs = {};
      const row = el('div', { class: 'pl-striptabs', role: 'tablist', 'aria-label': 'Toolstrip' });
      const homeLink = el('a', { class: 'pl-homelink pl-fullonly', href: './index.html', title: 'kvot ab: home' }, el('img', { src: './resources/images/kvot-logotype.svg', alt: 'kvot ab' }));
      this.tabsEl.append(homeLink, row);
      for (const [key, label] of [['home', 'Home'], ['plots', 'Plots'], ['editor', 'Editor']]) {
        const t = el('button', { class: 'pl-tab', id: `pl-strip-${key}`, role: 'tab', type: 'button', 'aria-selected': 'false', 'aria-label': label, 'aria-controls': 'pl-strip' }, label.toUpperCase());
        t.addEventListener('click', () => this.pressStrip(key));
        // (where there is no button for it, on a phone, two quick taps are no wish to fold it)
        t.addEventListener('dblclick', () => { if (this.foldBtn.getClientRects().length) this.foldStrip(!r.classList.contains('is-folded')); });
        this.stripTabs[key] = t;
        row.append(t);
      }
      U.tabKeys(row, { along: (t) => { this.showStrip(t.id.slice(9)); this.callStrip(true); } });
      const themeBtn = el('button', { class: 'pl-iconbtn theme-toggle pl-fullonly', type: 'button', 'data-on-click': 'kvot:toggleTheme', title: 'Switch theme' }, document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙');
      this.fullBtn = U.iconBtn('full', 'Full window (no site header and footer)', () => this.toggleFull(),
        { pressed: document.documentElement.classList.contains('pl-full') });
      this.searchBox = new PL.SearchBox(this);
      this.foldBtn = U.iconBtn('fold', 'Fold the toolstrip away', () => this.foldStrip(!this.root.classList.contains('is-folded')), { cls: 'pl-foldbtn' });
      this.tabsEl.append(el('div', { class: 'pl-tabs-end' }, this.searchBox.el, this.searchBox.btn, themeBtn, this.foldBtn, this.fullBtn));
      this.strips = { home: this.buildHome(), plots: this.buildPlots(), editor: this.buildEditorStrip() };

      // address bar
      this.btnBack = U.iconBtn('back', 'Back', () => this.goBack());
      this.btnFwd = U.iconBtn('fwd', 'Forward', () => this.goFwd());
      this.btnUp = U.iconBtn('up', 'Up one folder', () => this.cd(U.dirname(this.cwd)));
      this.crumbs = el('div', { class: 'pl-crumbs', role: 'group', 'aria-label': 'The folders it is in', title: 'The current folder (click to type a path)', translate: 'no' });
      this.crumbs.addEventListener('dblclick', () => this.editPath());
      this.crumbs.addEventListener('click', (ev) => { if (ev.target === this.crumbs) this.editPath(); });
      this.btnPlaces = U.iconBtn('browse', 'Places', (b) => { const r = b.getBoundingClientRect(); U.menu(r.left, r.bottom + 2, PL.disk.places(this), 'Places'); }, { menu: true });
      this.address = el('div', { class: 'pl-address', role: 'group', 'aria-label': 'Current folder' }, this.btnBack, this.btnFwd, this.btnUp, this.btnPlaces, this.crumbs,
        U.iconBtn('refresh', 'Refresh the Current Folder', async () => { await PL.disk.look(); this.folder.refresh(); }));

      // panels
      this.folder = new PL.FolderPanel(this);
      this.details = new PL.DetailsPanel();
      this.ws = new PL.WorkspacePanel(this);
      this.histPanel = new PL.HistoryPanel(this.history, this);
      this.cmd = new PL.CommandWindow({ history: this.history });

      // a window's actions (its tab's menu, and the ⋮ of its group)
      const panel = (key, title, body, menu) => {
        const head = el('div', { class: 'pl-panel-head' }, el('span', { class: 'pl-ptitle' }, title));
        if (menu) head.append(U.iconBtn('more', `${title} actions`, (b, ev) => U.menu(ev.clientX, ev.clientY, menu()), { menu: true }));
        const p = el('section', { class: `pl-panel pl-p-${key}`, 'aria-label': title }, head, el('div', { class: 'pl-panel-body', tabindex: '-1' }, body));
        p._menu = menu || null;
        return p;
      };
      this.pFolder = panel('folder', 'Current Folder', this.folder.el, () => this.folder.folderItems());
      this.pDetails = panel('details', 'Details', this.details.el);
      this.pCmd = panel('cmd', 'Command Window', this.cmd.el, () => [
        { label: 'Clear Command Window', kbd: 'clc', action: () => this.cmd.clear() },
        { label: 'Copy all', action: () => navigator.clipboard?.writeText(this.cmd.out.textContent) },
        { label: 'Stop the program', kbd: 'Ctrl+C', disabled: !PL.engine.busy, action: () => this.interrupt() },
        { label: 'Restart Python…', action: () => this.restartEngine() },
        ...(U.isPhone() ? ['-',
          { label: 'Current Folder', checked: this.toolShown('folder'), action: () => this.togglePanel('left') },
          { label: 'Workspace and Command History', checked: this.toolShown('ws'), action: () => this.togglePanel('right') }] : []),
      ]);
      this.pCmd.querySelector('.pl-panel-body').style.overflow = 'hidden';
      this.pWs = panel('ws', 'Workspace', this.ws.el, () => this.ws.menuItems());
      this.pHist = panel('hist', 'Command History', this.histPanel.el, () => [
        { label: 'Clear Command History…', action: () => this.histPanel.askClear() },
      ]);

      // the windows: tabs in groups, the groups in splits (pylab-dock.js)
      this.main = el('div', { class: 'pl-main pl-dock', tabindex: '-1' });
      this.dock = new PL.Dock(this, this.main);
      this.toolTabs = {};
      for (const [key, p] of [['folder', this.pFolder], ['details', this.pDetails], ['cmd', this.pCmd], ['ws', this.pWs], ['hist', this.pHist]]) {
        this.toolTabs[key] = this.toolTab(key, p.getAttribute('aria-label'), p);
      }
      this.figTabs = new Map();

      // status bar (it is read when it is asked for, not at every change of it: what is to be heard at once is said, tell)
      this.stateEl = el('span', { class: 'pl-state is-busy' }, el('span', { class: 'pl-dot' }), el('span', { class: 'txt' }, 'Starting'));
      this.statusText = el('span', { class: 'pl-grow' });
      this.caretEl = el('span');
      this.versionEl = el('span');
      this.stopBtn = el('button', { type: 'button', hidden: true, title: 'Stop the running program (Ctrl+C)' }, 'Stop');
      this.stopBtn.addEventListener('click', () => this.interrupt());
      this.restartBtn = el('button', { type: 'button', hidden: true, title: 'Start Python again (the workspace is cleared)' }, 'Restart Python');
      this.restartBtn.addEventListener('click', () => this.restartEngine());
      this.loadBar = el('span', { class: 'pl-loadbar', role: 'progressbar', 'aria-label': 'Python loading', 'aria-valuemin': '0', 'aria-valuemax': '100', hidden: true }, el('span'));
      this.keptEl = el('button', { type: 'button', class: 'pl-unkept', hidden: true, title: 'The browser does not keep the last changes to your files: press to see why' }, 'Files not kept');
      this.keptEl.addEventListener('click', () => this.filesAndStorage());
      this.diskEl = el('button', { type: 'button', class: 'pl-unkept', hidden: true });
      this.diskEl.addEventListener('click', () => PL.disk.again(this, this.diskEl.dataset.root));
      this.newEl = el('button', { type: 'button', class: 'pl-newer', hidden: true, title: 'The site has a newer version of PyLAB: press to have it' }, 'New version');
      this.newEl.addEventListener('click', () => this.takeNewVersion());
      this.netEl = el('span', { class: 'pl-nonet', hidden: navigator.onLine !== false, title: 'This device has no network: PyLAB runs all the same' }, 'No network');
      this.status = el('div', { class: 'pl-status', role: 'status', 'aria-live': 'off' }, this.stateEl, this.loadBar, this.stopBtn, this.restartBtn, this.keptEl, this.diskEl, this.newEl, this.netEl, this.statusText, this.caretEl, this.versionEl);

      this.figLayer = el('div', { class: 'pl-figlayer' });
      this.figures = new PL.Figures(this.figLayer);
      // windows open over the desktop's own area, clear of the toolstrip and the address bar
      this.figures.area = () => { const a = this.main.getBoundingClientRect(), l = this.figLayer.getBoundingClientRect(); return { l: a.left - l.left, t: a.top - l.top, w: a.width, h: a.height }; };
      this.figures.on('opened', (w) => { this._cameUp = w; });
      this.figures.on('dock', (w) => this.dockFigure(w));
      this.figures.on('undock', (w) => this.dropFigureTab(w.id));
      this.figures.on('closed', (id) => this.dropFigureTab(id));
      this.figures.on('left', (had) => { if (U.byKeys()) U.giveBack(had, () => this.keepKeys()); });
      this.figures.on('show', (w) => { const tb = this.figTabs.get(w.id); if (tb && tb.group) { this.dock.show(tb, { focus: false }); this.bringUp(tb); } });
      this.figures.on('retitle', (w) => { const tb = this.figTabs.get(w.id); if (tb) tb.setTitle(w.title.textContent); });
      r.replaceChildren(this.tabsEl, this.stripEl, this.address, this.main, this.status, this.figLayer);
      this.wireDrops();
      // the code's font size chosen in Preferences
      const fontSize = U.store.get('fontSize', null);
      if (fontSize) r.style.setProperty('--pl-mono-size', `${fontSize}px`);
      this.restoreLayout();
      // at phone width the groups stack and the side windows wait to be asked for; wider, the saved layout comes back
      // (a sheet of paper is as narrow, or no window at all, for as long as the browser prints: nothing moves for that)
      let phone = U.isPhone();
      window.matchMedia(U.PHONE).addEventListener('change', () => {
        const now = U.isPhone();
        if (now === phone || window.matchMedia('print').matches) return;
        phone = now;
        if (now) this.phoneLayout();
        else this.restoreLayout();
      });
      this.showStrip('home');
      if (U.store.get('stripFolded', false)) this.foldStrip(true);
      this.fitStrip();
      // (again when the fonts are in, and when the strip's width changes: a strip too wide for it has a scrollbar)
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this.fitStrip());
      let stripWidth = 0;
      new ResizeObserver(() => {
        const w = this.stripEl.clientWidth;
        if (w === stripWidth) return;
        stripWidth = w;
        cancelAnimationFrame(this._fitf);
        this._fitf = requestAnimationFrame(() => this.fitStrip());
      }).observe(this.stripEl);
      this.renderCrumbs();
    }

    group(label, ...items) {
      return el('div', { class: 'pl-group', role: 'group', 'aria-label': label }, el('div', { class: 'pl-group-items' }, ...items), el('div', { class: 'pl-group-label', 'aria-hidden': 'true' }, label));
    }

    buildHome() {
      const k = U.modName;
      return [
        this.group('File',
          big('newscript', 'New Script', `A new script (${k}N)`, () => this.newFile('script')),
          el('div', { class: 'pl-col' },
            small('newfunc', 'New Function', 'A new function file', () => this.newFile('function')),
            small('newapp', 'Design App', 'Lay out an app and write its class file (appdesigner)', () => PL.designer && PL.designer.open(null)),
            small('open', 'Open…', `Open a file (${k}O)`, () => this.openDialog()),
            small('upload', 'Upload Files…', 'Copy files from your computer into the current folder', () => this.pickUpload(this.cwd))),
          el('div', { class: 'pl-col' },
            small('recent', 'Recent ▾', 'The files opened last', (b) => this.recentMenu(b)),
            small('findfiles', 'Find Files', `Text looked for in the files of the current folder (${U.isMac ? '⇧⌘' : 'Ctrl+Shift+'}F)`, () => this.findFiles()),
            PL.disk.can ? small('openfolder', 'Open Folder…', 'Work in a folder on your computer: its files are read from there, and what you save goes there', () => PL.disk.open(this)) : null)),
        this.group('Variable',
          el('div', { class: 'pl-col' },
            small('import', 'Import Data…', 'Variables from a file of your computer: a MAT-file, a spreadsheet or a text file', () => this.importData()),
            small('savews', 'Save Workspace…', 'Save the workspace as a MAT-file', () => this.saveWorkspace()),
            small('variable', 'Open Variable…', 'Open a variable as a table', () => this.openVariableAsk())),
          el('div', { class: 'pl-col' },
            small('clearws', 'Clear Workspace', 'Remove every variable (clear)', () => this.clearWorkspace()),
            small('clear', 'Clear Commands', 'Empty the Command Window (clc)', () => this.cmd.clear()))),
        this.group('Environment',
          opensMenu(big('layout', 'Layout', 'Show, hide and arrange the windows', (b) => this.layoutMenu(b))),
          big('prefs', 'Preferences', 'Number format, fonts, and what the Editor and the desktop do by themselves', () => this.preferences()),
          el('div', { class: 'pl-col' },
            small('storage', 'Files and Storage', 'How much your files take and where they are, a copy of them all, and the files deleted', () => this.filesAndStorage()))),
        this.group('Resources',
          big('help', 'Help', 'How the desktop works, and every function', () => this.openHelp()),
          el('div', { class: 'pl-col' },
            small('home', 'Start Page', 'Ways to begin, the files opened last and the examples', () => this.startPage()),
            small('examples', 'Examples', 'Go to the examples folder', () => this.cd(`${HOME}/examples`)),
            small('python', 'Python Engine', 'What runs the programs', () => this.engineInfo()),
            small('info', 'About PyLAB', 'Its version, what it is made of, and what to send with a question', () => this.about()))),
      ];
    }

    buildPlots() {
      return [this.group('Plots', ...this.plotGallery.build())];
    }

    buildEditorStrip() {
      const k = U.modName;
      // (a button that has nothing to do without a file, or without a text)
      const on = (what, b) => { b.dataset.for = what; return b; };
      this.runBtn = big('run', 'Run', 'Run the file (F5)', () => this.runCurrent(), 'pl-ic-run');
      this.runSecBtn = big('runsec', 'Run Section', `Run the section under the cursor (${k}Enter)`, () => this.runSection(false), 'pl-ic-run');
      this.runAdvBtn = small('runadv', 'Run and Advance', 'Run the section, then go to the next', () => this.runSection(true), 'pl-ic-run');
      this.runSelBtn = small('runsel', 'Run Selection', 'Run the selected lines (F9)', () => this.runSelection(), 'pl-ic-run');
      this.runTimeBtn = small('runtime', 'Run and Time', 'Run the file and show where its time goes', () => this.runAndTime(), 'pl-ic-run');
      this.pauseBtn = small('pause', 'Pause', 'Stop at the next line and debug', () => this.pauseRun());
      this.stepBtn = big('step', 'Step', 'Run the next line (F10)', () => this.dbg('step'));
      this.stepInBtn = small('stepin', 'Step In', 'Into the function on this line (F11)', () => this.dbg('stepin'));
      this.stepOutBtn = small('stepout', 'Step Out', 'Run to the end of this function (Shift+F11)', () => this.dbg('stepout'));
      this.contBtn = big('cont', 'Continue', 'Run to the next breakpoint (F5)', () => this.dbg('continue'), 'pl-ic-run');
      this.quitBtn = big('quitdbg', 'Quit Debugging', 'Stop the program (Shift+F5)', () => this.dbg('quit'), 'pl-ic-stop');
      this.stopErrBtn = small('bperr', 'Stop on Errors', 'Where a program meets an error, stop and debug (dbstop if error)', () => this.setStopOnErrors(this.stopErrBtn.getAttribute('aria-pressed') !== 'true'));
      this.stopErrBtn.setAttribute('aria-pressed', 'false');
      this.besideBtn = on('file', big('beside', 'Output Beside', 'What a program writes and draws, beside the lines that do it', () => PL.beside.set(this, !PL.beside.on)));
      this.besideBtn.setAttribute('aria-pressed', String(PL.beside.on));
      this.runGroup = this.group('Run', this.runBtn, this.runSecBtn, el('div', { class: 'pl-col' }, this.runAdvBtn, this.runSelBtn, this.runTimeBtn, this.pauseBtn));
      // the functions running, while the program is stopped: the one whose workspace is looked at
      this.stackSel = el('select', { 'aria-label': 'The functions running', title: 'The functions running, the innermost first: choose the one whose variables the Workspace and K>> show' });
      this.stackSel.addEventListener('change', () => this.sendDebug({ cmd: 'frame', k: this.stackSel.selectedIndex }));
      this.evalSelBtn = small('runsel', 'Run Selection', 'Run the selected lines in the workspace looked at (F9)', () => this.runSelection(), 'pl-ic-run');
      this.debugGroup = this.group('Debug', el('label', { class: 'pl-stack' }, 'Workspace of', this.stackSel), this.stepBtn, el('div', { class: 'pl-col' }, this.stepInBtn, this.stepOutBtn, this.evalSelBtn), this.contBtn, this.quitBtn);
      return [
        this.group('File',
          on('file', big('save', 'Save', `Save (${k}S)`, () => this.save())),
          el('div', { class: 'pl-col' },
            on('file', small('saveas', 'Save As…', 'Save under another name', () => this.saveAs())),
            on('file', small('download', 'Download', 'Download the file to your computer', () => this.current && this.current.kind === 'file' && this.downloadFile(this.current.key))),
            on('file', small('compare', 'Compare ▾', 'The file beside its earlier versions, the saved file or another file', (b) => this.compareMenu(b))),
            small('newscript', 'New', 'A new script', () => this.newFile('script')))),
        this.group('Navigate',
          el('div', { class: 'pl-col' },
            on('text', small('find', 'Find', `Find and replace (${k}F)`, () => this.withEditor((e) => e.find()))),
            this.gotoBtn = on('file', small('goto', 'Go To ▾', 'A line, a section or a function of the file', (b) => this.goToMenu(b))),
            small('findfiles', 'Find Files', `Text looked for in the files of the current folder (${U.isMac ? '⇧⌘' : 'Ctrl+Shift+'}F)`, () => this.findFiles()))),
        this.group('Edit',
          el('div', { class: 'pl-col' },
            on('file', small('comment', 'Comment', `Comment the lines out (${k}/)`, () => this.withEditor((e) => e.commentLines(true)))),
            on('file', small('comment', 'Uncomment', 'Take the comment marks away', () => this.withEditor((e) => e.commentLines(false)))),
            on('file', small('indent', 'Smart Indent', `Indent by the blocks (${k}I)`, () => this.withEditor((e) => e.smartIndent()))),
            on('file', small('rename', 'Rename…', 'Another name for the variable or function at the cursor, everywhere it is used in the file (F2)', () => this.renameName())))),
        this.group('Breakpoints',
          el('div', { class: 'pl-col' },
            on('file', small('bp', 'Set/Clear', 'A breakpoint on the cursor line (F12)', () => this.withBreakpointHere((d, ln) => this.toggleBreakpoint(d, ln)))),
            on('file', small('bpoff', 'Enable/Disable', 'Turn the breakpoint on the cursor line off, keeping it, or on again', () => this.withBreakpointHere((d, ln) => this.enableBreakpoint(d, ln)))),
            on('file', small('bpcond', 'Set Condition', 'Stop at the cursor line only when an expression is true', () => this.withBreakpointHere((d, ln) => this.breakpointCondition(d, ln)))),
            small('bpclear', 'Clear All', 'Remove every breakpoint', () => this.clearAllBreakpoints())),
          el('div', { class: 'pl-col' }, this.stopErrBtn)),
        this.runGroup,
        this.debugGroup,
        this.publishGroup = this.group('Output', this.besideBtn,
          this.publishBtn = big('publish', 'Publish', 'Run the script and write it as a page to read: its text, code, output and figures', () => this.publish())),
        this.group('Python',
          on('file', big('python', 'View Python', 'The Python this file compiles to', () => this.viewPython()))),
        this.appGroup = this.group('App',
          this.designBtn = big('newapp', 'Design App', 'Open this app in the app designer (for an app made there)', () => this.current && PL.designer.open(this.current.key))),
      ];
    }

    /* A press on one of the toolstrip's tabs. Where the window is low (a phone on its side) the strip is folded away
       and its tab brings it down over the windows; it goes again with that tab, with a press on one of its buttons
       and with one elsewhere (wire). In a higher window it always stands there, called or not. */
    pressStrip(key) {
      const called = this.stripEl.classList.contains('is-called') && this.stripKey === key;
      this.showStrip(key);
      this.callStrip(!called);
    }
    callStrip(on) { this.stripEl.classList.toggle('is-called', on); }

    /* The toolstrip folded away, for more room under it, or there again: only its tabs stay, and one pressed brings it down
       over the windows as in a low window. */
    foldStrip(on) {
      this.root.classList.toggle('is-folded', on);
      this.foldBtn.classList.toggle('is-down', on);
      this.foldBtn.title = on ? 'Keep the toolstrip open' : 'Fold the toolstrip away';
      this.foldBtn.setAttribute('aria-label', this.foldBtn.title);
      U.store.set('stripFolded', on);
      this.callStrip(false);
      if (!on) this.fitStrip();
      setTimeout(() => this.figures.redrawAll(), 50);
    }

    showStrip(key) {
      this.stripKey = key;
      for (const [k, t] of Object.entries(this.stripTabs)) { t.setAttribute('aria-selected', String(k === key)); t.tabIndex = k === key ? 0 : -1; }
      this.stripEl.setAttribute('aria-labelledby', `pl-strip-${key}`);
      this.stripEl.replaceChildren(...this.strips[key]);
      this.updateRunButtons();
    }

    /* The toolstrip as tall as the tallest of its tabs, whichever is shown: the desktop under it stays where
       it is when another tab is picked. */
    fitStrip() {
      const s = this.stripEl;
      const focused = s.contains(document.activeElement) ? document.activeElement : null;
      // (Safari counts a scroll bar that comes or goes with a tab one layout late: another layout first)
      const layout = (least) => { s.style.minHeight = least; return s.getBoundingClientRect().height; };
      let h = 0;
      for (const k of Object.keys(this.strips)) {
        s.replaceChildren(...this.strips[k]);
        layout('1px');
        h = Math.max(h, layout(''));
      }
      s.replaceChildren(...this.strips[this.stripKey]);
      if (h) s.style.minHeight = `${Math.ceil(h)}px`;
      if (focused) focused.focus({ preventScroll: true });
    }

    /* ---- the windows: tabs in groups (pylab-dock.js) ---------------------------------
       The Command Window, Workspace, Command History, Current Folder and
       Details are tabs as the open files, Help, variables and docked
       figures are; Layout shows and hides them, and the layout is kept. */
    toolTab(key, title, view) {
      const tab = { id: `tool:${key}`, key, kind: 'tool', title, view, menuItems: view._menu };
      tab.btn = tabButton(title, { cls: 'pl-tooltab', closeTip: `Close ${title}`,
        show: () => this.showTab(tab), close: () => this.hideTool(key), menu: (ev) => this.tabMenu(tab, ev) });
      return tab;
    }

    /* A tab's menu: its window's actions, then where the tab can go. */
    tabMenu(tab, ev, at) {
      const items = tab.menuItems ? tab.menuItems().filter(Boolean) : [];
      if (tab.kind === 'tool') items.push(...(items.length ? ['-'] : []), { label: `Close ${tab.title}`, action: () => this.hideTool(tab.key) });
      const dk = this.dock.menuFor(tab);
      if (dk.length) items.push('-', ...dk);
      const r = at ? at.getBoundingClientRect() : null;
      U.menu(r ? r.left : ev.clientX, r ? r.bottom + 2 : ev.clientY, items, `${tab.title}, actions`);
    }

    showTab(tab) {
      if (tab instanceof Doc) { this.showDoc(tab); return; }
      if (tab.kind === 'tool' && !tab.group) this.showTool(tab.key);
      this.dock.show(tab);
      this.bringUp(tab);
      if (tab.kind === 'figure') this.figures.focus(tab.win);
      if (tab.key === 'cmd') this.cmd.focus();
    }

    /* At phone width the groups stand one under another and the desktop scrolls: the group with this tab is brought
       into view, unless most of it is there. */
    bringUp(tab) {
      const g = U.isPhone() && !this._restoring && tab.view.closest('.pl-dk-group');
      if (!g) return;
      const a = g.getBoundingClientRect(), b = this.dock.host.getBoundingClientRect();
      const seen = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (seen < Math.min(a.height, b.height) * 0.7) this.dock.host.scrollTop += a.top - b.top;
    }

    /* At phone width the Command Window is out of sight while the Editor is worked in: what a program run from there has
       written comes into view, and the keyboard of the device goes. */
    showOutput() {
      const t = this.toolTabs.cmd, a = document.activeElement;
      if (!U.isPhone() || !t.group) return;
      if (U.byTouch() && a && a.matches('textarea, input') && !this.cmd.el.contains(a)) a.blur();
      this.dock.show(t, { focus: false });
      this.bringUp(t);
    }

    // the dock's calls: a group came into use, a tab into view, the layout changed
    _activate(tab) {
      if (tab instanceof Doc) this.setCurrentDoc(tab);
      else if (tab.kind === 'figure') this.figures.focus(tab.win);
    }

    _shown(tab) {
      if (tab instanceof Doc) {
        if (tab.editor) requestAnimationFrame(() => tab.editor._gutterDraw());
        if (tab.kind === 'var' && tab.vv) tab.vv.refresh();
      } else if (tab.kind === 'figure') tab.win.redrawSoon();
    }

    _changed() {
      // (a layout being put back is saved once it is back, not halfway)
      if (this._restoring) return;
      clearTimeout(this._layoutTimer);
      this._layoutTimer = setTimeout(() => { this.saveLayout(); this.figures.redrawAll(); }, 250);
    }

    toolShown(key) { return !!(this.toolTabs[key] && this.toolTabs[key].group); }

    hideTool(key) {
      const t = this.toolTabs[key];
      if (!t || !t.group) return;
      this.dock.remove(t);
      this.dock.park(t.view);
      this.keepKeys();
    }

    /* A window shown again: beside its partner (Current Folder and Details,
       Workspace and Command History), else at its side of the desktop. */
    showTool(key) {
      const t = this.toolTabs[key];
      if (!t || t.group) return t;
      const partner = { folder: 'details', details: 'folder', ws: 'hist', hist: 'ws' }[key];
      const p = partner && this.toolTabs[partner].group;
      if (p) this.dock.place(t, p, key === 'details' || key === 'hist' ? 'bottom' : 'top', 0.4);
      else if (key === 'cmd') {
        const d = this.docGroup();
        this.dock.place(t, d || this.dock.root, 'bottom', d ? 0.45 : 0.5);
      } else if (!this.dock.tabs.length) this.dock.add(t, { group: this.dock.groups[0] });
      else this.dock.place(t, this.dock.root, key === 'folder' || key === 'details' ? 'left' : 'right', key === 'folder' || key === 'details' ? 0.18 : 0.24);
      return t;
    }

    // the references a saved layout keeps: the windows, files and Help (variables and figures do not outlast the page)
    tabRef(t) {
      if (t.kind === 'tool') return t.id;
      if (t instanceof Doc) return t.kind === 'file' ? `file:${t.key}` : t.kind === 'help' ? 'help' : null;
      return null;
    }

    tabByRef(r) {
      if (typeof r !== 'string') return null;
      if (r.startsWith('tool:')) return this.toolTabs[r.slice(5)] || null;
      if (r.startsWith('file:')) return this.docs.find((d) => d.kind === 'file' && d.key === r.slice(5)) || null;
      if (r === 'help') return this.docs.find((d) => d.kind === 'help') || null;
      return null;
    }

    /* The default layout: the Current Folder over Details at the left, the
       open files over the Command Window in the middle (docked figures at
       their right), the Workspace over the Command History at the right. */
    defaultTree() {
      const ids = (pred) => this.dock.tabs.filter(pred).map((t) => t.id);
      const docs = ids((t) => t instanceof Doc), figs = ids((t) => t.kind === 'figure');
      let center = { tabs: ['tool:cmd'] };
      if (docs.length) center = { split: 'col', sizes: [0.55, 0.45], parts: [{ tabs: docs, shown: this.current ? this.current.id : null }, center] };
      if (figs.length) center = { split: 'row', sizes: [0.58, 0.42], parts: [center, { tabs: figs }] };
      return {
        root: { split: 'row', sizes: [0.18, 0.58, 0.24], parts: [
          { split: 'col', sizes: [0.65, 0.35], parts: [{ tabs: ['tool:folder'] }, { tabs: ['tool:details'] }] },
          center,
          { split: 'col', sizes: [0.6, 0.4], parts: [{ tabs: ['tool:ws'] }, { tabs: ['tool:hist'] }] }] },
        active: 2,      // the first group in the middle: the files, or the Command Window
      };
    }

    arrangeDefault() {
      this.dock.arrange(this.defaultTree(), (r) => this.dock.tabs.find((t) => t.id === r) || null);
    }

    /* A saved layout put back; the tabs it does not name (a file opened
       since, a figure) go where their kind goes, not into its first group. */
    arrangeSaved(tree) {
      const named = new Set();
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n.parts)) n.parts.forEach(walk);
        else for (const r of Array.isArray(n.tabs) ? n.tabs : []) { const tb = this.tabByRef(r); if (tb) named.add(tb); }
      };
      walk(tree.root);
      const strays = this.dock.tabs.filter((tb) => !named.has(tb));
      this.dock.arrange(tree, (r) => this.tabByRef(r));
      for (const tb of strays) {
        this.dock.remove(tb);
        if (tb.kind === 'tool') { this.dock.park(tb.view); this.showTool(tb.key); continue; }
        const isDoc = tb instanceof Doc;
        const mate = isDoc ? this.docs.find((d) => d !== tb && d.group) : [...this.figTabs.values()].find((f) => f !== tb && f.group);
        if (mate) this.dock.add(tb, { group: mate.group });
        else if (isDoc && this.toolTabs.cmd.group) this.dock.place(tb, this.toolTabs.cmd.group, 'top', 0.55);
        else if (!isDoc) this.dock.place(tb, this.docGroup() || this.toolTabs.cmd.group || this.dock.groups[0], 'right', 0.45);
        else this.dock.add(tb, { group: this.dock.groups[0] });
        this.dock.show(tb, { focus: false });
      }
    }

    saveLayout() {
      if (U.isPhone() || this._restoring) return;
      U.store.set('dock', {
        tree: this.dock.layout((t) => this.tabRef(t)),
        hidden: Object.keys(this.toolTabs).filter((k) => !this.toolTabs[k].group),
      });
    }

    /* The layout last left (the windows shown, the groups and their sizes),
       or the default one; at phone width the side windows wait. */
    restoreLayout() {
      const saved = U.store.get('dock', null);
      let hidden = saved && Array.isArray(saved.hidden) ? saved.hidden.slice() : [];
      if (!saved) {
        // the sides hidden before the windows were tabs stay hidden
        const old = U.store.get('layout', {});
        if (old.hide && old.hide.left) hidden.push('folder', 'details');
        if (old.hide && old.hide.right) hidden.push('ws', 'hist');
      }
      this._restoring = true;
      try {
        for (const [k, t] of Object.entries(this.toolTabs)) {
          if (hidden.includes(k)) this.hideTool(k);
          else if (!t.group) this.dock.add(t, { group: this.dock.groups[0] });
        }
        this.arrangeDefault();
        if (saved && saved.tree) this.arrangeSaved(saved.tree);
        // (what was in front stays there: a window made narrow and wide again puts the tabs back one by one)
        if (this.current && this.current.group) this.dock.show(this.current, { focus: false });
      } finally { this._restoring = false; }
      if (U.isPhone()) this.phoneLayout();
    }

    /* At phone width: one group under another, the Current Folder and the
       Workspace hidden until asked for (not kept as the wide layout). */
    phoneLayout() {
      this._restoring = true;
      try { for (const k of ['folder', 'details', 'ws', 'hist']) this.hideTool(k); } finally { this._restoring = false; }
    }

    layoutMenu(b) {
      const r = b.getBoundingClientRect();
      const tool = (k, label) => ({ label, checked: this.toolShown(k), action: () => (this.toolShown(k) ? this.hideTool(k) : this.showTab(this.toolTabs[k])) });
      const wins = [...this.figures.wins.values()].filter((w) => !w.fig.dialog && w.fig.windowStyle !== 'modal');
      U.menu(r.left, r.bottom + 2, [
        { heading: 'Show' },
        tool('cmd', 'Command Window'), tool('ws', 'Workspace'), tool('hist', 'Command History'), tool('folder', 'Current Folder'), tool('details', 'Details'),
        '-',
        { heading: 'Figures' },
        { label: 'Dock new figures in the desktop', checked: this.figures.dockNew, action: () => this.figures.setDockNew(!this.figures.dockNew) },
        { label: 'Dock all figures', disabled: !wins.some((w) => !w.docked), action: () => wins.forEach((w) => this.figures.dock(w)) },
        { label: 'Undock all figures', disabled: !wins.some((w) => w.docked), action: () => wins.forEach((w) => this.figures.undock(w)) },
        { label: 'Tile the figures', title: 'Side by side over the desktop', disabled: !wins.some((w) => !w.docked && !w.el.hidden), action: () => this.figures.tile() },
        { label: 'Close all figures', disabled: !wins.length, action: () => wins.forEach((w) => this.figures.requestClose(w)) },
        '-',
        { label: 'Default layout', action: () => this.resetLayout() },
        { label: 'Command Window only', action: () => this.commandOnly() },
        { label: 'Join all groups', disabled: this.dock.groups.length < 2, action: () => this.dock.join() },
      ]);
    }

    commandOnly() { for (const k of ['folder', 'details', 'ws', 'hist']) this.hideTool(k); this.showTab(this.toolTabs.cmd); }

    /* The left side (Current Folder and Details) or the right (Workspace
       and Command History) shown or hidden together. */
    togglePanel(which) {
      const keys = which === 'left' ? ['folder', 'details'] : ['ws', 'hist'];
      if (keys.some((k) => this.toolShown(k))) keys.forEach((k) => this.hideTool(k));
      else {
        keys.forEach((k) => this.showTool(k));
        this.bringUp(this.toolTabs[keys[0]]);
      }
    }

    setPanels(left, right) {
      for (const [keys, on] of [[['folder', 'details'], left], [['ws', 'hist'], right]]) keys.forEach((k) => (on ? this.showTool(k) : this.hideTool(k)));
    }

    resetLayout() {
      for (const k of Object.keys(this.toolTabs)) this.showTool(k);
      this.arrangeDefault();
      U.store.set('figplaces', {});
      this.figures.places = {};
    }

    toggleFull() {
      const on = !document.documentElement.classList.contains('pl-full');
      document.documentElement.classList.toggle('pl-full', on);
      this.fullBtn.setAttribute('aria-pressed', String(on));
      try { localStorage.setItem('pylab.full', on ? '1' : '0'); } catch (e) { /* ignore */ }
      setTimeout(() => this.figures.redrawAll(), 50);
    }

    /* A window to the front: shown (Layout's way, if it was closed) in its group. */
    activePanel(p) {
      const t = Object.values(this.toolTabs).find((x) => x.view === p);
      if (t) { this.showTool(t.key); this.dock.show(t); }
    }

    // where the Editor's files are (the group of the file shown last), for drops and for new files
    get pEditor() { const g = this.docGroup(); return g ? g.el : this.main; }

    docGroup() {
      if (this.current && this.current.group) return this.current.group;
      const d = this.docs.find((x) => x.group);
      return d ? d.group : null;
    }

    figGroup() {
      const t = [...this.figTabs.values()].reverse().find((x) => x.group);
      return t ? t.group : null;
    }

    /* A figure docked (Figures' 'dock'): a tab of its own, with the other
       docked figures, or in a new group beside the files or the Command Window. */
    dockFigure(w) {
      let tb = this.figTabs.get(w.id);
      if (!tb) {
        const title = w.title.textContent || `Figure ${w.fig.number}`;
        tb = { id: `fig:${w.id}`, kind: 'figure', title, view: el('div', { class: 'pl-figdock', role: 'region', 'aria-label': title }), win: w };
        const btn = tabButton(title, { cls: 'pl-figtab', closeTip: 'Close the figure', iconName: 'figure',
          show: () => this.showTab(tb), close: () => this.figures.requestClose(w), menu: (ev) => this.tabMenu(tb, ev) });
        tb.btn = btn;
        tb.menuItems = () => [
          { label: 'Undock', action: () => this.figures.undock(w) },
          { label: 'Close the figure', action: () => this.figures.requestClose(w) },
        ];
        tb.setTitle = (s) => { tb.title = s; btn.title = s; U.setText(btn.querySelector('.t'), s); for (const e of [btn, tb.view]) e.setAttribute('aria-label', s); };
        this.figTabs.set(w.id, tb);
      }
      tb.view.append(w.el);
      if (!tb.group) {
        const g = this.figGroup();
        if (g) this.dock.add(tb, { group: g });
        else this.dock.place(tb, this.docGroup() || (this.toolTabs.cmd.group) || this.dock.groups[0], 'right', 0.45);
      }
      this.dock.show(tb, { focus: false });
      this.bringUp(tb);
    }

    dropFigureTab(id) {
      const tb = this.figTabs.get(id);
      if (!tb) return;
      if (tb.group) this.dock.remove(tb);
      tb.view.remove();
      this.figTabs.delete(id);
    }

    /* ---- the engine ------------------------------------------------------------------- */
    wire() {
      const E = PL.engine;
      // (the toolstrip called down in a low window goes again)
      window.addEventListener('pointerdown', (ev) => { if (!this.stripEl.contains(ev.target) && !this.tabsEl.contains(ev.target)) this.callStrip(false); }, true);
      this.stripEl.addEventListener('click', (ev) => { if (ev.target.closest('button')) this.callStrip(false); });
      E.on('status', (t, at, silent) => {
        this.setState('loading', t);
        this.showLoading(at);
        if (silent) this.tell(SILENT);
        else if (this.statusText.textContent === SILENT) this.statusText.textContent = '';
      });
      E.on('slow', () => this.tell(SLOW));
      E.on('fatal', (m, why) => this.engineFailed(m, why));
      window.addEventListener('online', () => { this.netEl.hidden = true; if (this._unreached) this.restartEngine(); });
      window.addEventListener('offline', () => { this.netEl.hidden = false; });
      document.addEventListener('keydown', (ev) => this.typedNowhere(ev));
      E.on('waits', () => this.filesWait());
      E.on('home', (m) => { this._files = this.filesHere(m); });
      E.on('ready', (info, versions) => this.ready(info, versions));
      E.on('busy', (b) => { if (!b) for (const n of [...this.evals.keys()]) this.evalDone(n, null); this.runClock(b); this.cmd.setBusy(b); if (!this.debug) this.setState(b ? 'busy' : 'ready'); this.stopBtn.hidden = !b; this.updateRunButtons(); });
      E.on('out', (m) => this.cmd.write(m.text, m.kind));
      E.on('figures', (m) => this.figures.apply(m));
      E.on('beside', (m) => PL.beside.take(m));
      E.on('raise', (m) => this.figures.raise(m.figure, true));
      E.on('clc', () => this.cmd.clear());
      E.on('cwd', (m) => this.setCwd(m.path, true));
      E.on('files', (m) => { if (!m.path || m.path === this.cwd || m.path.startsWith(this.cwd)) this.folder.refresh(); if (m.got) this.filesCame(m); this.compareSoon(); });
      E.on('wrote', () => this.compareSoon());
      E.on('fault', (m) => PL.errors.stopped(this, m));
      E.on('stored', (m) => this.filesKept(m));
      E.on('disk', (m) => PL.disk.state(this, m));
      E.on('diskask', (m) => PL.disk.ask(this, m));
      // (back from another program, which may have changed something in a folder of the computer)
      window.addEventListener('focus', () => PL.disk.look(true));
      E.on('edit', (m) => (m.path ? this.openFile(m.path) : this.newFile('script')));
      E.on('appdesigner', (m) => PL.designer && PL.designer.open(m.path || null));
      E.on('desktop', (m) => this.desktopAsk(m));
      E.on('web', (m) => this.openWeb(m.url));
      E.on('input', (m) => this.askInput(m));
      E.on('request', (m) => this.pageRequest(m.request));
      E.on('dbg', (m) => this.onDebug(m));
      E.on('dbgwait', (m) => { if (this.debug) this.debug.waitId = m.id; this.flushDebugQueue(); });
      E.on('restart', (ran) => { this.ws.update([]); this.figures.clear(); this.stopTimers(); if (ran) this.cmd.write('\nPython was restarted: the workspace is empty and the figures are closed.\n\n', 'warn'); });
      E.on('cut', (ran, left) => {
        this._cut = true;
        if (ran) this.cmd.write('\nThis page was left while a file was on its way to the browser’s storage, so Python has to be started again.\n', 'warn');
        if (left.length) this.cmd.write(`Too large to be kept meanwhile, and as before the last change: ${left.map((p) => p.replace(`${HOME}/`, '')).join(', ')}.\n`, 'warn');
      });
      E.on('pool', (m) => this.poolProgress(m));
      E.on('timer', (m) => this.timer(m));
      E.on('movegui', (m) => this.figures.move(m.figure, m.where));
      E.on('inspect', (m) => this.figures.inspectObject(m.figure, m.id));
      E.on('plotedit', (m) => this.figures.plotEdit(m.figure, m.on));
      E.on('focus', (m) => this.figures.focusControl(m.id));
      E.on('help', (m) => this.openHelp(m.name || undefined));
      E.on('sound', (m) => this.playSound(m));
      E.on('soundctl', (m) => this.soundControl(m));

      this.cmd.on('submit', (code) => this.submit(code));
      this.cmd.on('interrupt', () => this.interrupt());
      this.cmd.on('reply', (text) => this.answerInput(text));
      this.cmd.on('link', (path, line) => this.openFile(path, line));
      this.cmd.on('help', (name, call) => this.helpOn(name, call));
      this.cmd.on('script', (text) => this.newScript(text));
      this.cmd.on('page', (what, link) => {
        if (what.startsWith('workspace ')) this.bringBack(what.slice(10), true);
        if (what.startsWith('open ')) window.open(what.slice(5), '_blank', 'noopener');
        if (what === 'restart') this.restartEngine();
        else if (what === 'storage') this.filesAndStorage();
        else if (what === 'without') PL.engine.withoutFiles();
        if (what.startsWith('explain ')) PL.errors.toggle(this, Number(what.slice(8)), link);
        if (what.startsWith('versions ')) this.openVersions(what.slice(9));
        if (what.startsWith('disk ')) PL.disk.again(this, what.slice(5));
        if (what.startsWith('compare ')) { const d = this.docs.find((x) => x.kind === 'file' && x.key === what.slice(8)); if (d) this.compareWithSaved(d); }
      });
      this.ws.on('selection', (sel) => this.plotGallery.update(sel));
      this.folder.on('select', (p, it) => this.details.show(p, it));
      this.figures.on('event', (ev) => PL.engine.call('figure_event', JSON.stringify(ev)).catch(() => {}));
      this.figures.on('run', (code) => this.runCommand(code, { silent: true, noHistory: true }));
      this.figures.on('ui', (ev) => this.uiEvent(ev));
      this.figures.holds = (fig) => PL.beside.holds(this, fig);
      document.documentElement.addEventListener('kvot-theme-change', () => { this.figures.redrawAll(); PL.beside.redrawAll(); });
      window.addEventListener('keydown', (ev) => this.globalKey(ev));
      // The browser's own Print, from its menu: a figure over the desktop is what is printed when it has the keyboard, and of
      // a variable the cells that are here, not only those in view. (Safari takes a phone's column back to its top.)
      let column = 0;
      window.addEventListener('beforeprint', () => {
        this.root.classList.toggle('prints-figure', !!document.activeElement.closest('.pl-figwin.is-current:not(.is-docked)'));
        const cells = this.shownGrid();
        if (cells) cells.drawForPaper();
        column = this.main.scrollTop;
      });
      window.addEventListener('afterprint', () => {
        const cells = this.shownGrid();
        if (cells) cells.drawForScreen();
        this.main.scrollTop = column;
      });
      // leaving the page: what is not saved is kept for the next visit, and the browser asks only about what
      // could not be kept (a text too long for the storage, or a storage that is full or shut), and about what
      // is not in the browser's storage yet, or on the computer's disk, and belongs there
      window.addEventListener('beforeunload', (ev) => {
        if (!this.keepDrafts() || this.unkept || this.writing || PL.disk.unsafe()) { ev.preventDefault(); ev.returnValue = ''; }
        PL.engine.going();
      });
      // (a phone's browser puts a page away without that event. One that the browser keeps, to come back to, is told both
      // ways: what is under way in its storage would stand there and keep other pages waiting, see pylab-store.mjs)
      window.addEventListener('pagehide', (ev) => { this.keepDrafts(); PL.engine.leave(ev.persisted); });
      window.addEventListener('pageshow', (ev) => { if (ev.persisted) PL.engine.back(); });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { this.keepDrafts(); PL.engine.flush(); } });
      new ResizeObserver(() => { cancelAnimationFrame(this._swf); this._swf = requestAnimationFrame(() => this.sendWidth()); }).observe(this.cmd.el);
    }

    /* A parfor loop's passes on the pool's workers, in the status bar while they run. */
    poolProgress(m) {
      this.statusText.textContent = m.end ? '' : `parfor: ${m.done} of ${m.total} passes done, on ${m.workers} worker${m.workers === 1 ? '' : 's'}`;
    }

    /* How far the loading has come (0 to 1; nothing: it is over), as a bar in the status bar. */
    showLoading(at) {
      const on = at !== undefined && at !== null;
      this.loadBar.hidden = !on;
      this.loading = on ? at : null;
      if (on) {
        const n = Math.round(100 * Math.min(1, at));
        this.loadBar.firstChild.style.width = `${n}%`;
        this.loadBar.setAttribute('aria-valuenow', String(n));
      }
      this.emit('loading', this.loading);
    }

    /* Python did not start, or broke down: what it means for the person, and the way on. */
    engineFailed(m, why) {
      this.showLoading(null);
      this.debugEnd();
      this.stopTimers();
      this._unreached = why === 'network';
      this.statusText.textContent = '';
      const again = (text) => `\x01page:restart\x02${text}\x03`;
      const kept = U.store.get('keepWorkspace', true) ? ' The workspace from before the last command can be brought back then.' : '';
      if (why === 'network') {
        this.setState('error', 'Python could not be fetched');
        this.cmd.write(navigator.onLine === false
          ? `This computer is offline, so Python could not be fetched. PyLAB starts by itself when the connection is back.\n${again('Try now')}\n\n`
          : `Python could not be fetched from cdn.jsdelivr.net, where it is kept with its packages: the connection was lost, or a firewall, a blocker or an extension of the browser holds that address back. Your files are where they were. PyLAB starts by itself when it can be reached.\n${again('Try again')}\n\n`, 'warn');
        this.cmd.write(`(${m})\n`, 'internal');
        this.lookForNetwork();
      } else if (why === 'stopped') {
        this.setState('error', 'Python has stopped');
        this.cmd.write(`Python broke down and has to be started again: ${m}. Your files are kept.${kept}\n${again('Start Python again')}\n\n`, 'err');
      } else {
        this.setState('error', 'Python could not start');
        this.cmd.write(`The Python engine could not start: ${m}\n${why === 'browser' ? '' : `${again('Try again')}\n`}\n`, 'err');
      }
      this.restartBtn.textContent = why === 'stopped' ? 'Restart Python' : 'Try again';
      this.restartBtn.hidden = why === 'browser';
      U.say(this.stateEl.textContent);
    }

    /* Python could not be fetched: asked for now and then, and started when it answers (at most three times over: what
       answers may still be held back). */
    lookForNetwork() {
      clearTimeout(this._looks);
      if ((this._starts || 0) >= 3) return;
      const look = async () => {
        if (!this._unreached) return;
        const there = !document.hidden && navigator.onLine !== false && await PL.engine.reached();
        if (!this._unreached) return;
        if (!there) { this._looks = setTimeout(look, 15000); return; }
        this._starts = (this._starts || 0) + 1;
        this.restartEngine();
      };
      this._looks = setTimeout(look, 15000);
    }

    /* Files that another tab of PyLAB, or in a folder of the computer another program, made, changed or deleted: here now
       too. An open one shows its new text, unless it has changes of its own, which stay. */
    filesCame({ got = [], gone = [], clashes = [], refused = [], disk = '' }) {
      const mine = (p) => this.docs.find((d) => d.kind === 'file' && d.key === p);
      for (const p of got) {
        const d = mine(p);
        if (d && d.dirty) this.cmd.write(`${d.title} was ${disk ? 'changed by another program' : 'saved in another tab'}. The Editor here has other changes, not saved: \x01page:compare ${p}\x02compare them\x03.\n`, 'warn');
        if (d) this.reloadDoc(p);
      }
      for (const p of gone) {
        const d = mine(p);
        if (!d) continue;
        if (disk) this.cmd.write(`${d.title} was deleted by another program${d.dirty ? '. The Editor has its text, not saved: saved, the file is there again' : ''}.\n`, d.dirty ? 'warn' : 'info');
        if (!d.dirty) this.closeDoc(d); else { d.saved = null; d.setDirty(true); }
      }
      for (const p of clashes) this.cmd.write(`${U.basename(p)} was changed ${disk ? 'here and by another program' : 'in two tabs'} at once. The later text stands; the other is in its \x01page:versions ${p}\x02earlier versions\x03.\n`, 'warn');
      for (const [p, why] of refused.slice(0, 5)) this.cmd.write(`${p.slice(disk.length + 1)} is not on your computer as it is here: ${why}.\n`, 'warn');
      if (refused.length > 5) this.cmd.write(`(and ${refused.length - 5} more)\n`, 'warn');
    }

    /* Whether the browser keeps the files: told when it no longer does, for as long as it lasts, and when it does again. */
    filesKept({ ok, why, writing }) {
      this.writing = writing;
      if (ok === !this.unkept) return;
      this.unkept = ok ? '' : why;
      this.keptEl.hidden = ok;
      if (ok) { this.cmd.write('The files are kept in the browser again.\n', 'info'); return; }
      this.cmd.write(why === 'room'
        ? 'Your last changes are not kept: the browser has no more room for this site. Delete files you do not need, or download them first (Files and Storage in the HOME tab shows what takes the room).\n'
        : why === 'answer'
          ? 'Your last changes are not kept yet: the browser’s storage does not answer. They are written as soon as it does. Until then, leave this page open or download what you want to keep.\n'
          : `Your last changes are not kept: the browser did not write them (${why}). Download what you want to keep.\n`, 'warn');
    }

    /* The start waits: the files are in the browser's storage, and it does not answer. */
    filesWait() {
      this._filesLate = true;
      this.setState('loading', 'Waiting for your files');
      this.cmd.write('Your files are kept in the browser’s storage, and it does not answer. In Safari, a page that you have left can hold it: close this tab then, and open PyLAB in a new one. PyLAB goes on by itself as soon as the storage answers.\n'
        + '\x01page:without\x02Start without the files\x03 (they stay where they are, but what you save here then lasts only until the tab closes)\n\n', 'warn');
    }

    /* The files are there, long before Python is: the folder and the files open at the last visit are shown, and can be
       worked on. (After a restart of Python they are open as they were.) */
    async filesHere({ persistent, without }) {
      this.persistent = persistent;
      if (this._filesLate && persistent) this.cmd.write('The storage has answered: your files are here.\n\n', 'info');
      this._filesLate = false;
      const disks = PL.disk.start(this).catch(() => {});
      if (this._came) { await disks; if (this._cut) await this.lookAtSaved(); return; }
      this._came = true;
      // (a large folder of the computer is not waited for: what was open in it comes when it does)
      await Promise.race([disks, new Promise((resolve) => { setTimeout(resolve, 2500); })]);
      const dir = U.store.get('cwd', HOME);
      const ok = await PL.engine.fs('exists', { path: dir }).catch(() => false);
      this.setCwd(ok === 'dir' ? dir : HOME, false);
      this._wanted = ok !== 'dir' && PL.disk.away(dir) ? dir : null;
      await this.restoreDocs(without);
      this.emit('files');
    }

    /* Python was stopped as the page was left, in the middle of keeping a file: what was saved in the Editor and did not
       come through is there still, as a text that is not saved. */
    async lookAtSaved() {
      this._cut = false;
      for (const d of this.docs.filter((x) => x.kind === 'file' && x.editor)) {
        const was = d.dirty;
        d.saved = await PL.engine.fs('read', { path: d.key }).catch(() => null);
        d.setDirty(d.editor.value !== d.saved);
        if (d.dirty && !was) this.cmd.write(`${d.title}, as the Editor has it, is not in its file: save it once more${d.saved === null ? '' : ` (\x01page:compare ${d.key}\x02compare them\x03)`}.\n`, 'warn');
      }
    }

    /* A folder of the computer is open (again): the files that were open in it, and the folder one was in when it could not
       be waited for and nobody has gone elsewhere. */
    async diskOpened(at) {
      const inIt = (p) => PL.disk.rootOf(p) === at, files = this.waiting.filter(inIt);
      this.waiting = this.waiting.filter((p) => !inIt(p));
      if (files.length) this.backAsLeft(await this.reopen(files));
      if (this._wanted && inIt(this._wanted) && this.cwd === HOME) await this.cd(this._wanted);
      else if (inIt(this.cwd)) this.folder.refresh();
    }

    async ready(info, versions) {
      await this._files;
      this.versions = versions;
      this.persistent = info.persistent;
      this._unreached = false;
      this._starts = 0;
      this.restartBtn.textContent = 'Restart Python';
      this.showLoading(null);
      if (this.statusText.textContent === SLOW) this.statusText.textContent = '';
      this.builtins = info.builtins;
      this.versionEl.textContent = `Python ${versions.python} · NumPy ${versions.numpy} · SciPy ${versions.scipy}`;
      this.setState('ready');
      U.say('Ready');
      this.restartBtn.hidden = true;
      this.ws.askStats();
      const fmt = U.store.get('format', null);
      if (fmt) PL.engine.call('set_format', JSON.stringify(fmt)).catch(() => {});
      this.sendWidth();
      const startDir = this.cwd;
      try {
        const ok = await PL.engine.call('set_cwd', startDir);
        this.setCwd(ok ? startDir : HOME, false);
        if (!ok) await PL.engine.call('set_cwd', HOME);
      } catch (e) { this.setCwd(HOME, false); }
      for (const [path, lines] of Object.entries(this.breakpoints)) PL.engine.call('set_breakpoints', path, JSON.stringify(lines), JSON.stringify(this.bpInfo[path] || {})).catch(() => {});
      if (U.store.get('stopOnErrors', false)) this.setStopOnErrors(true);
      if (!info.persistent) this.cmd.write(info.without ? 'PyLAB has started without your files. What you save here lasts until the tab closes: download what you want to keep. Your files come back when you open PyLAB again.\n' : 'This browser keeps no files between visits here: download what you want to keep.\n', 'warn');
      if (info.fresh && !this.docs.some((d) => d.kind === 'start')) this.cmd.write('The examples are in the examples folder: double-click one in the Current Folder.\n\n', 'info');
      for (const d of this.docs) if (d.editor && d.kind === 'file') this.scheduleLint(d);
      if (info.kept) this.offerWorkspace(info.kept);
      // (not from where somebody has begun to work meanwhile)
      const a = document.activeElement;
      if (!a || a === document.body || !a.getClientRects().length) this.toCommand();
      PL.offline.start(this);
    }

    /* The keys to the Command Window where nobody has pressed it: as PyLAB starts, or when what had them is gone. Not where
       a finger is the pointer: the device's own keyboard would come up over half the page (Start, most of the time). There
       the first key of a real keyboard takes them there. */
    toCommand() { if (!U.byTouch()) this.cmd.focus(); }

    typedNowhere(ev) {
      const a = document.activeElement;
      if (ev.key.length !== 1 || ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented || (a && a !== document.body)) return;
      if (U.byTouch() && this.cmd.ta.getClientRects().length) this.cmd.focus();
    }

    /* The workspace kept from before: this tab's own put back when its page was loaded again; after Python was
       restarted, or at a later visit, offered by a link. */
    offerWorkspace({ own, before, last }) {
      if (own) { this.bringBack(own.tab, false); return; }
      const r = before || last;
      if (!r || !r.count) return;
      const names = r.names.length > 6 ? `${r.names.slice(0, 5).join(', ')} and ${r.count - 5} more` : r.names.join(', ');
      const when = new Date(r.t);
      const day = when.toDateString() === new Date().toDateString() ? '' : `${when.toLocaleDateString([], { day: 'numeric', month: 'short' })} `;
      this.cmd.write(`${before ? 'The workspace from before the restart' : `The workspace of your last visit (${day}${when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`} is kept: ${names}. \x01page:workspace ${r.tab}\x02Bring it back\x03\n\n`, 'info');
    }

    async bringBack(tab, asked) {
      if (asked && PL.engine.busy) { U.toast('A program is running: bring the variables back when it has ended.'); return; }
      let r = null;
      try { r = await PL.engine.session('load', { tab }); } catch (e) { this.cmd.write(`The kept workspace could not be read: ${e.message}\n`, 'warn'); return; }
      if (!r) { if (asked) this.cmd.write('That workspace is no longer kept.\n', 'info'); return; }
      this.ws.update(await PL.engine.call('workspace_json').catch(() => this.ws.rows));
      const n = r.got.length;
      const out = [...r.lost, ...r.left];
      const list = (a) => (a.length > 5 ? `${a.slice(0, 4).join(', ')} and ${a.length - 4} more` : a.join(', '));
      const many = `${n} variable${n === 1 ? '' : 's'}`;
      const one = r.used.length === 1;
      const used = r.used.length ? ` ${list(r.used)} ${one ? 'has' : 'have'} a value by now, which ${one ? 'it keeps' : 'they keep'}${asked ? `: clear ${one ? 'it' : 'them'}, and the same link brings the former one${one ? '' : 's'} back` : ''}.` : '';
      if (n || out.length || used || r.again) {
        this.cmd.write(`${!n ? (r.again ? 'Its variables are back already.' : 'No variable came back.') : used || r.again ? `${many} came back.` : `The workspace is as you left it: ${many}.`}${used}`
          + `${out.length ? ` Not kept: ${list(out)} (figures, open files and what is larger than 64 MB in all are not).` : ''}\n\n`, 'info');
      }
      this.refreshVariableViews();
    }

    setState(kind, text) {
      this.state = kind;
      this.stateEl.className = `pl-state is-${kind}`;
      const took = kind === 'ready' && this.took ? ` · took ${this.took}` : kind === 'busy' && this._t0 && performance.now() - this._t0 > 1000 ? ` ${duration((performance.now() - this._t0) / 1000, true)}` : '';
      this.stateEl.querySelector('.txt').textContent = (text || { ready: 'Ready', busy: 'Busy', debug: 'Paused in the debugger', error: 'Error', loading: 'Starting' }[kind] || kind) + took;
    }

    /* How long a program has run, in the status bar from its first second on, and how long it took once it has ended
       (not when it waited for somebody: at a breakpoint, for an answer). */
    runClock(on) {
      clearInterval(this._clock);
      if (on) {
        this._t0 = performance.now();
        this._waited = false;
        this.took = '';
        this._clock = setInterval(() => { if (this.state === 'busy') this.setState('busy'); }, 1000);
      } else if (this._t0) {
        const s = (performance.now() - this._t0) / 1000;
        this._t0 = 0;
        this.took = s >= 1 && !this._waited ? duration(s) : '';
      }
    }

    sendWidth() {
      const w = this.cmd.el.clientWidth;
      if (!w || PL.engine.state !== 'ready') return;
      const probe = el('span', { style: { position: 'absolute', visibility: 'hidden', fontFamily: 'var(--font-mono)', fontSize: 'var(--pl-mono-size)' } }, 'x'.repeat(50));
      this.cmd.el.append(probe);
      const cw = probe.getBoundingClientRect().width / 50 || 7.8;
      probe.remove();
      const cols = Math.max(40, Math.floor((w - 24) / cw));
      if (cols !== this.lastCols) {
        this.lastCols = cols;
        PL.engine.call('set_format', JSON.stringify({ width: cols })).catch(() => {});
      }
    }

    /* ---- running ---------------------------------------------------------------------- */
    submit(code) {
      this.cmd.echo(code, this.debug ? 'K>> ' : '>> ');
      if (code.trim()) this.runCommand(code, { echoed: true });
    }

    /* Run code as a command line; while a program is stopped at K>>, in the workspace of the function looked at.
       opts: silent (no output but errors), noHistory, echoed (already shown), beside (the lines of the program doc that
       are run, for the column beside them: { doc, path, first, last }; path is '' when the lines themselves are sent). */
    async runCommand(code, opts = {}) {
      if (PL.engine.state !== 'ready' && !(await this.whenReady('the command will run'))) { this.cmd.write('Python is not running: restart it, then run the command again.\n', 'err'); return null; }
      if (!opts.echoed && !opts.silent) this.cmd.echo(code, this.debug ? 'K>> ' : '>> ', true);
      if (!opts.noHistory && !opts.silent) this.history.add(code);
      const t = code.trim();
      if (/^(doc|helpwin)(\s|$)/.test(t)) { this.openHelp(t.split(/\s+/)[1]); return null; }
      if (/^help(\s|$)/.test(t)) {
        const name = t.split(/\s+/)[1] || '';
        const h = await PL.engine.call('help_text', name, Math.max(30, Math.min(76, this.cmd.columns() || 76))).catch(() => null);
        if (h) this.cmd.write(`${h.linked || h.text}\n`, 'out');
        // a function with a page of its own: a link to it
        const idx = name && PL.helpDocs ? await PL.helpDocs.names().catch(() => null) : null;
        if (h && idx && idx.names[name]) this.cmd.write(`\n    Documentation, with examples: \x01doc:${name}\x02doc ${name}\x03\n`, 'out');
        this.cmd.ended();
        return null;
      }
      if (!opts.silent) PL.errors.clear(this);
      const since = performance.now(), stopped = !!this.debug, ed = this.current && this.current.editor, text = ed && ed.value;
      // (a command of the person's is told of: that it still runs, when nothing is heard of it, and that it has ended)
      const still = opts.silent ? 0 : setTimeout(() => { if (this.state === 'busy' && this.inputId == null && !this._asked) this.cmd.still(); }, 3000);
      if (!opts.silent) this.figures.news();            // (what was drawn before is none of its doing)
      let res = null;
      const b = opts.beside, column = !stopped && b && b.doc.beside, run = column ? column.begin(b.first, b.last) : null;
      try {
        if (stopped) res = await this.evalStopped(code, !!opts.silent);
        else {
          const going = PL.engine.run(code, { silent: !!opts.silent, beside: run ? { path: b.path, first: run.first, run: run.n } : undefined });
          if (run) run.id = PL.engine.seq;
          res = await going;
        }
      } catch (e) {
        if (PL.engine.state !== 'error') this.cmd.write(`${e.message}\n`, 'err');      // (that Python broke down has been told)
        if (!opts.silent) this.cmd.ended();
        return null;
      } finally {
        clearTimeout(still);
        if (run) column.end(run, res, this._waited);
      }
      if (res) {
        if (!opts.noHistory && !opts.silent) this.history.markLast(res.ok);
        this.afterRun(res);
        if (!opts.silent) {
          const s = (performance.now() - since) / 1000, waited = this._waited && !stopped;
          const wrote = this.cmd.voice.said || !!this.cmd.voice.text, drew = this.figures.news();
          this.cmd.ended(drew, s >= 3 && !this._waited ? duration(s) : '', waited, !!res.asked);
          // (not to one who typed the command there, or goes on typing in the Editor, nor away from a figure just drawn)
          if (!opts.echoed && !run && wrote && (!res.ok || !drew.length) && (!ed || ed.value === text)) this.showOutput();
        }
        // callbacks the run left waiting (a window's SizeChangedFcn when it is first shown) run now
        if (res.pending) this.runCallbacks();
      }
      return res;
    }

    /* A command given to the stopped program, which answers when it has run; nothing when the program goes on, or
       ends, before that. */
    evalStopped(code, silent) {
      const n = this._evalN = (this._evalN || 0) + 1;
      return new Promise((resolve) => {
        this.evals.set(n, resolve);
        this.sendDebug({ cmd: 'eval', text: code, silent, n });
      });
    }

    evalDone(n, res) {
      const done = this.evals.get(n);
      this.evals.delete(n);
      if (done) done(res);
    }

    /* The desktop after a run: the workspace, the current folder and the variables open. */
    afterRun(res) {
      this.ws.update(res.ws);
      if (res.stopOnError !== undefined && String(res.stopOnError) !== this.stopErrBtn.getAttribute('aria-pressed')) {
        this.stopErrBtn.setAttribute('aria-pressed', String(res.stopOnError));      // (from a command)
        U.store.set('stopOnErrors', res.stopOnError);
      }
      if (res.cwd !== this.cwd) this.setCwd(res.cwd, true);
      this.refreshVariableViews();
    }

    interrupt() {
      if (this.inputId != null) { PL.engine.reply(this.inputId, { interrupt: true }); this.inputId = null; this.cmd.setMode('normal'); }
      PL.engine.interrupt();
      clearTimeout(this.stuckTimer);
      const which = PL.engine.underWay;
      this.stuckTimer = setTimeout(() => {
        if (which && PL.engine.underWay === which) {      // (that one still, and not one begun since)
          const then = U.store.get('keepWorkspace', true) ? 'the workspace from before the program can be brought back then' : 'the workspace will be lost';
          this.cmd.write(`The program does not stop (it is inside a long calculation). Restart Python to stop it; ${then}.\n`, 'warn');
          this.restartBtn.hidden = false;
        }
      }, 3000);
    }

    async restartEngine() {
      if (PL.engine.state === 'ready' && !(await U.confirm('Restart Python', 'Start Python again? The workspace is cleared and the figures close; your files stay.', 'Restart'))) return;
      this.restartBtn.hidden = true;
      this.debugEnd();
      // (the files stay: also what a program has written this very moment, when the worker can still answer)
      if (PL.engine.state === 'ready') { this.setState('loading', 'Restarting'); await Promise.race([PL.engine.kept(), new Promise((resolve) => { setTimeout(resolve, 1500); })]); }
      PL.engine.restart();
    }

    askInput(m) {
      this._waited = true;
      this.inputId = m.id;
      if (m.kind === 'key') {
        this.cmd.setMode('input', '');
        this.tell('Paused: press Enter in the Command Window to go on.');
      } else this.cmd.setMode('input', m.prompt);
      this.cmd.focus();
    }

    answerInput(text) {
      const id = this.inputId;
      this.inputId = null;
      this.statusText.textContent = '';
      this.cmd.setMode(this.debug ? 'debug' : 'normal');
      if (id != null) PL.engine.reply(id, text);
    }

    async pageRequest(req) {
      // (a reason the person can do something about is for the person)
      const failed = (e) => { if (e.tell) this.cmd.write(`${e.message}\n`, 'warn'); else console.error(e); };
      if (req.type === 'render' || req.type === 'frame') {
        // a figure as a picture (print, saveas), or an axes' frame (getframe), once it is drawn
        await new Promise((r) => requestAnimationFrame(r));
        let data = null;
        try {
          data = await (req.type === 'render' ? this.figures.render(req.figure, req.format, req.scale || 2) : this.figures.frame(req.figure, req.axes, req.rect));
        } catch (e) { failed(e); }
        PL.engine.reply(req.id, data);
      } else if (req.type === 'drawn') {
        // drawnow: the figures sent before this were drawn as their message came (in order), so the program may go on
        PL.engine.reply(req.id, true);
      } else if (req.type === 'breakpoints') {
        // dbstop and dbclear: the engine has them already; the Editor and the page's store follow
        this.breakpointsFromEngine(req.path, req.lines || [], req.info || {});
        PL.engine.reply(req.id, true);
      } else if (req.type === 'clipboard') {
        PL.engine.reply(req.id, await this.programClipboard(req));
      } else if (req.type === 'recordstart') {
        PL.engine.reply(req.id, await this.recordStart(req));
      } else if (req.type === 'recordstop' || req.type === 'recorddata') {
        PL.engine.reply(req.id, this.recordData(req.rec, req.type === 'recordstop'));
      } else if (req.type === 'ginput') {
        this._waited = true;
        this.tell('Click points in the figure; Enter ends.');
        this.figures.startGinput(req.figure, req.n, (pts) => { this.statusText.textContent = ''; PL.engine.reply(req.id, pts); });
      } else if (PL.asks && PL.asks[req.type]) {
        let answer = null;
        this._waited = true;
        this._asked = (this._asked || 0) + 1;
        try { answer = await PL.asks[req.type](this, req); } catch (e) { failed(e); }
        this._asked -= 1;
        PL.engine.reply(req.id, answer === undefined ? null : answer);
      } else PL.engine.reply(req.id, null);
    }

    /* ---- what a browser does only at a press of the reader's ------------------------------------ */
    /* Safari opens a page and reads the clipboard only during a press, and writes to the clipboard or
       starts a sound only within some seconds of one. A program asks for these whenever it gets there:
       what the browser refuses then waits here for a press. */

    /* web: a page in a tab of its own, or its address as a link in the Command Window. */
    openWeb(url) {
      if (!/^https?:/i.test(url)) { window.open(url, '_blank', 'noopener'); return; }   // (where the address of a script does nothing)
      const w = window.open(url, '_blank');
      if (w) w.opener = null;
      else this.cmd.write(`The browser holds back a page that a program opens. Press its address: \x01page:open ${url}\x02${url}\x03\n`, 'info');
    }

    /* A dialog whose button is that press: what go gives then, or null. */
    askPress({ title, text, label, go, onOpen }) {
      this._waited = true;
      return U.dialog({ title, body: el('p', { style: { margin: 0 } }, text), onOpen,
        buttons: [{ label: 'Cancel', value: null }, { label, primary: true, value: go }] });
    }

    askCopy(what, go) {
      return this.askPress({ title: 'Copy to the clipboard', label: 'Copy', go,
        text: `A program has a ${what} for the clipboard. The browser lets it write there when you press Copy.` });
    }

    /* clipboard('copy', text) and clipboard('paste'). The keys for a paste do as well as its button: they
       need nobody's leave (nor does Safari's Edit menu, which has Paste outside a field when told that it is taken). */
    async programClipboard(req) {
      const told = (e) => ({ error: (e && e.message) || String(e) });
      const none = { error: 'Cancel was pressed.' };
      if (req.op === 'copy') {
        const write = () => navigator.clipboard.writeText(req.text).then(() => true);
        try { return await write(); } catch (e) { return (await this.askCopy('text', () => write().catch(told))) || none; }
      }
      const read = async () => ({ text: await navigator.clipboard.readText() });
      try { return await read(); } catch (e) { /* asked for */ }
      let pasted = null, submit = null;
      const can = (ev) => ev.preventDefault();
      const keys = (ev) => { ev.preventDefault(); pasted = { text: ev.clipboardData.getData('text/plain') }; submit(); };
      document.addEventListener('beforepaste', can);
      document.addEventListener('paste', keys);
      try {
        return (await this.askPress({ title: 'Paste from the clipboard', label: 'Paste', go: () => pasted || read().catch(told), onOpen: (body, done) => { submit = done; },
          text: `A program asks for the text on the clipboard. The browser lets it read there when you press Paste${U.isPhone() ? '' : ` or ${U.modName}V`}.` })) || none;
      } finally {
        document.removeEventListener('beforepaste', can);
        document.removeEventListener('paste', keys);
      }
    }

    /* A sound for audio that does not run yet. The browser lets it start now, and it is heard at once; or only at
       the next press, and then the last of those that came is, when it is not long since. */
    async holdSound(m) {
      const sound = { m, t: performance.now() };
      if (this._held) { this._held.push(sound); return; }
      this._held = [sound];
      const ctx = this.audio;
      const play = (sounds) => { this._held = null; for (const one of sounds) this.playSound(one.m); };
      await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
      if (ctx.state === 'running') { play(this._held); return; }
      const LONG = 20000;
      const note = U.toast('The browser holds back a sound until you press something: a click or a key plays it.', LONG / 2);
      const kinds = ['pointerup', 'click', 'keydown'];
      const press = async () => {
        await ctx.resume().catch(() => {});
        if (ctx.state !== 'running' || !this._held) return;
        for (const k of kinds) window.removeEventListener(k, press, true);
        note.remove();
        play(this._held.slice(-1).filter((one) => performance.now() - one.t < LONG));
      };
      for (const k of kinds) window.addEventListener(k, press, true);
    }

    /* ---- programs' user interfaces ------------------------------------------------------------ */
    /* Something a person did in a figure: the engine sets what it sets at
       once, and when it queued callbacks they run, as a run of their own (or
       sooner, at a running program's drawnow or pause). */
    async uiEvent(ev) {
      if (PL.engine.state !== 'ready') return;
      let r = null;
      try { r = await PL.engine.call('ui_event', JSON.stringify(ev)); } catch (e) { return; }
      if (r && r.queued > 0) this.runCallbacks();
    }

    runCallbacks() {
      if (this._callbacks) { this._callbacksAgain = true; return; }
      this._callbacks = true;
      PL.engine.run('', { callbacks: true }).then((res) => {
        this._callbacks = false;
        if (res) this.afterRun(res);
        this.cmd.voice.flush(true);
        // what came in while they ran
        if (this._callbacksAgain || (res && res.pending)) { this._callbacksAgain = false; this.runCallbacks(); }
      }).catch(() => { this._callbacks = false; });
    }

    /* timer objects: the page keeps their time; each tick is an event. */
    timer(m) {
      const T = this.timers || (this.timers = new Map());
      const old = T.get(m.id);
      if (old) { clearTimeout(old.t); clearInterval(old.i); T.delete(m.id); }
      if (m.op !== 'start') return;
      const rec = {};
      const tick = () => this.uiEvent({ type: 'timer', id: m.id });
      rec.t = setTimeout(() => {
        tick();
        if (m.mode !== 'singleShot') rec.i = setInterval(tick, Math.max(1, m.period * 1000));
      }, Math.max(0, m.delay * 1000));
      T.set(m.id, rec);
    }

    stopTimers() {
      for (const r of (this.timers || new Map()).values()) { clearTimeout(r.t); clearInterval(r.i); }
      if (this.timers) this.timers.clear();
    }

    /* sound, soundsc and beep: float32 samples, a channel after the other, played at
       once through the page's audio. The samples are brought to the audio's own rate
       here, so any rate plays (browsers refuse buffers of rates below 3000 or 8000). */
    playSound(m) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = this.audio || (this.audio = new AC());
        if (ctx.state !== 'running') { this.holdSound(m); return; }
        const all = new Float32Array(U.bytesOf(m.data).buffer);
        const n = all.length / m.channels;
        const len = Math.max(1, Math.round(n * ctx.sampleRate / m.rate));
        const buf = ctx.createBuffer(m.channels, len, ctx.sampleRate);
        for (let c = 0; c < m.channels; c++) {
          const src = all.subarray(c * n, (c + 1) * n);
          const dst = buf.getChannelData(c);
          for (let i = 0; i < len; i++) {
            const x = i * m.rate / ctx.sampleRate;
            const k = Math.min(Math.floor(x), n - 1);
            dst[i] = src[k] + (src[Math.min(k + 1, n - 1)] - src[k]) * (x - k);
          }
        }
        const node = ctx.createBufferSource();
        node.buffer = buf;
        node.connect(ctx.destination);
        node.start();
        if (m.id) {
          // an audioplayer's sound: kept so that pause and stop can end it
          this.sounds = this.sounds || {};
          if (this.sounds[m.id]) { try { this.sounds[m.id].stop(); } catch (e) { /* ended */ } }
          this.sounds[m.id] = node;
          node.onended = () => { if (this.sounds[m.id] === node) delete this.sounds[m.id]; };
        }
        this.lastSound = { rate: m.rate, channels: m.channels, samples: n, seconds: len / ctx.sampleRate, id: m.id || null };
      } catch (e) { /* a page with no audio plays nothing */ }
    }

    soundControl(m) {
      const node = this.sounds && this.sounds[m.id];
      if (this._held && m.op === 'stop') this._held = this._held.filter((one) => one.m.id !== m.id);
      if (node && m.op === 'stop') { try { node.stop(); } catch (e) { /* ended */ } delete this.sounds[m.id]; }
    }

    /* An audiorecorder's microphone: the samples at the rate asked for, kept until fetched. */
    async recordStart(req) {
      let stream, ctx;
      try {
        this.recorders = this.recorders || {};
        const old = this.recorders[req.rec];
        if (old) this.recordEnd(old);
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: req.channels, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        const AC = window.AudioContext || window.webkitAudioContext;
        try { ctx = new AC({ sampleRate: req.rate }); } catch (e) { ctx = new AC(); }
        // (a browser that does not let it run says nothing: no press yet, or in Firefox no loudspeaker)
        if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 5000))]);
        if (ctx.state !== 'running') throw new Error('it does not let sound run here.');
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(4096, req.channels, req.channels);
        const rec = { stream, ctx, src, proc, chunks: Array.from({ length: req.channels }, () => []), channels: req.channels, rate: ctx.sampleRate,
          samples: 0, max: req.seconds ? Math.round(req.seconds * ctx.sampleRate) : Infinity, done: false };
        proc.onaudioprocess = (e) => {
          if (rec.done) return;
          const take = Math.min(e.inputBuffer.length, rec.max - rec.samples);
          if (take <= 0) { this.recordEnd(rec); return; }
          for (let c = 0; c < rec.channels; c++) {
            const d = e.inputBuffer.getChannelData(Math.min(c, e.inputBuffer.numberOfChannels - 1));
            rec.chunks[c].push(new Float32Array(d.subarray(0, take)));
          }
          rec.samples += take;
          if (rec.samples >= rec.max) this.recordEnd(rec);
        };
        src.connect(proc);
        proc.connect(ctx.destination);
        this.recorders[req.rec] = rec;
        return { ok: true, rate: ctx.sampleRate };
      } catch (e) {
        if (stream) for (const t of stream.getTracks()) t.stop();
        if (ctx) ctx.close().catch(() => {});
        return { error: (e && e.message) || String(e) };
      }
    }

    recordEnd(rec) {
      if (rec.done) return;
      rec.done = true;
      try { rec.proc.disconnect(); rec.src.disconnect(); } catch (e) { /* gone */ }
      for (const t of rec.stream.getTracks()) t.stop();
      rec.ctx.close().catch(() => {});
    }

    recordData(id, stop) {
      const rec = this.recorders && this.recorders[id];
      if (!rec) return { data: '', channels: 1, rate: 8000 };
      if (stop) { this.recordEnd(rec); delete this.recorders[id]; }
      const n = rec.chunks[0].reduce((k, a) => k + a.length, 0);
      const all = new Float32Array(n * rec.channels);
      for (let c = 0; c < rec.channels; c++) { let k = c * n; for (const a of rec.chunks[c]) { all.set(a, k); k += a.length; } }
      if (!stop) { rec.chunks = Array.from({ length: rec.channels }, () => []); }
      return { data: U.base64Of(new Uint8Array(all.buffer)), channels: rec.channels, rate: rec.rate };
    }

    /* ---- the debugger --------------------------------------------------------------------- */
    onDebug(m) {
      if (m.state === 'paused') {
        // (a command given at the prompt leaves the keyboard there, for what is typed at K>>. On a phone the Editor is brought up)
        const stay = document.activeElement === this.cmd.ta && !U.isPhone();
        this._waited = true;
        // (a program run at K>> can stop in its turn: what was asked for after it is asked at its K>>)
        this.debug = { file: m.file, line: m.line, waitId: null, stack: m.stack || [], at: m.at || 0, queue: this.debug ? this.debug.queue : [] };
        this.stackSel.replaceChildren(...this.debug.stack.map((f) => el('option', null, f.line ? `${f.name}: ${f.line}` : f.name)));
        this.stackSel.selectedIndex = this.debug.at;
        this.clearArrows();
        this.setState('debug');
        this.cmd.setMode('debug');
        this.ws.update(m.ws);
        // (keyboard typed in the Command Window stops in no file)
        if (m.file) {
          this.openFile(m.file, null, stay).then((doc) => {
            if (doc && doc.editor && this.debug && this.debug.file === m.file) doc.editor.setArrow(m.line);
            this.sayStop(doc, m.line);
          });
        } else U.say('Paused');
        this.updateRunButtons();
        this.showStrip('editor');
      } else if (m.state === 'frame') {
        const f = this.debug && this.debug.stack[m.k];
        if (!f) return;
        Object.assign(this.debug, { at: m.k, file: f.file });
        this.stackSel.selectedIndex = m.k;
        this.ws.update(m.ws);
        this.refreshVariableViews();
        // (the keyboard to K>>, whose workspace it is now, or still in the list where it was chosen by the keys)
        const at = U.isPhone() ? null : document.activeElement === this.stackSel && U.byKeys() ? this.stackSel : this.cmd.ta;
        const there = () => { if (at) at.focus({ preventScroll: true }); U.say(f.file ? `The workspace of ${f.name}, line ${f.line}` : `The ${f.name}`); };
        if (!f.file) there();
        else {
          this.openFile(f.file, null, !!at).then((doc) => {
            if (doc && doc.editor) doc.editor.gotoLine(f.line, !!at);
            there();
          });
        }
      } else if (m.state === 'evaluated') {
        if (m.asked) this._stepped = m.asked.startsWith('step');       // (dbstep, as the toolbar's Step)
        this.evalDone(m.n, m);
      } else if (m.state === 'running') {
        this.clearArrows();
        if (this.debug) this.debug.waitId = null;
        this.cmd.setMode('normal');
        if (PL.engine.busy) this.setState('busy');
        this.debugPausedEnd();
      }
    }

    /* Where the program has stopped, told: the function, the line and what stands on it; after a step within a function the
       line alone. (Once the Editor has the keyboard: that is told first.) */
    sayStop(doc, line) {
      const f = this.debug && this.debug.stack[this.debug.at], name = f ? f.name : '';
      const code = doc && doc.editor ? (doc.editor.value.split('\n')[line - 1] || '').trim() : '';
      const where = this._stepped && this._stopIn === name ? `Line ${line}` : `${this._stepped ? '' : 'Paused in '}${name}, line ${line}`;
      this._stopIn = name;
      this._stepped = false;
      setTimeout(() => U.say(`${where}${code ? `: ${code}` : ''}`), 100);
    }

    debugPausedEnd() {
      const left = this.debug ? this.debug.queue : [];
      this.debug = null;
      for (const c of left) if (c.n) this.evalDone(c.n, null);
      this.updateRunButtons();
    }

    debugEnd() {
      this.debug = null;
      for (const n of [...this.evals.keys()]) this.evalDone(n, null);
      this.clearArrows();
      this.cmd.setMode('normal');
      this.updateRunButtons();
    }

    clearArrows() {
      for (const d of this.docs) if (d.editor) d.editor.setArrow(0);
    }

    sendDebug(cmd) {
      if (!this.debug) return;
      this.debug.queue.push(cmd);
      this.flushDebugQueue();
    }

    flushDebugQueue() {
      const d = this.debug;
      if (!d || d.waitId == null || !d.queue.length) return;
      const cmd = d.queue.shift();
      const id = d.waitId;
      d.waitId = null;
      PL.engine.reply(id, cmd);
    }

    dbg(kind) {
      if (!this.debug) {
        if (kind === 'continue') this.runCurrent();
        return;
      }
      if (kind !== 'eval') this.clearArrows();
      this._stepped = kind.startsWith('step');
      this.sendDebug({ cmd: kind });
    }

    setStopOnErrors(on) {
      U.store.set('stopOnErrors', on);
      this.stopErrBtn.setAttribute('aria-pressed', String(on));
      this.runCommand(on ? 'dbstop if error' : 'dbclear if error', { silent: true, noHistory: true });
    }

    pauseRun() {
      if (PL.engine.busy) PL.engine.call('debug_command', JSON.stringify({ cmd: 'pause' })).catch(() => {});
    }

    updateRunButtons() {
      const paused = !!this.debug;
      const busy = PL.engine.busy;
      if (!this.runGroup) return;
      // (what works on a file, or on the text of an Editor, has none now)
      const has = { file: !!this.current && this.current.kind === 'file', text: !!this.current && !!this.current.editor };
      for (const group of this.strips.editor) for (const b of group.querySelectorAll('[data-for]')) b.disabled = !has[b.dataset.for];
      this.debugGroup.hidden = !paused;
      // (what starts a program gives its place, while one is stopped, to what steps through it)
      for (const g of [this.runGroup, this.publishGroup]) g.hidden = paused;
      for (const b of [this.stepBtn, this.stepInBtn, this.stepOutBtn, this.contBtn, this.quitBtn]) b.disabled = !paused;
      const file = this.current && this.current.kind === 'file';
      this.runBtn.disabled = !file || paused;
      this.runSecBtn.disabled = !file || paused;
      this.runAdvBtn.disabled = !file || paused;
      this.runTimeBtn.disabled = !file || paused || busy;
      this.publishBtn.disabled = !file || paused || busy;
      this.runSelBtn.disabled = this.evalSelBtn.disabled = !file;
      this.pauseBtn.disabled = !busy || paused;
      this.designBtn.disabled = !(file && PL.designer && PL.designer.isApp(this.current.editor.value));
      this.appGroup.hidden = paused || this.designBtn.disabled;           // (there for an app only)
    }

    /* Breakpoints: kept per file, in the page and in the engine. */
    async toggleBreakpoint(doc, line) {
      const path = doc.key;
      if (!(this.breakpoints[path] || []).includes(line) && !(await this.canStop(doc, line))) {
        this.noStatement(line);
        return;
      }
      const set = new Set(this.breakpoints[path] || []);
      if (set.has(line)) set.delete(line); else set.add(line);
      const lines = [...set].sort((a, b) => a - b);
      if (lines.length) this.breakpoints[path] = lines; else delete this.breakpoints[path];
      this.syncBreakpoints(path);
      U.say(`Breakpoint ${set.has(line) ? 'set' : 'cleared'} at line ${line}`);
    }

    /* A comment, a blank line or an end is never reached: no breakpoint there. */
    noStatement(line) {
      this.flashStatus(`Line ${line} has no statement to stop at: a breakpoint goes where a statement begins.`);
    }

    /* A note in the status bar that is said too. */
    tell(text) { this.statusText.textContent = text; U.say(text); }

    /* A note in the status bar for five seconds. */
    flashStatus(msg) {
      this.tell(msg);
      setTimeout(() => { if (this.statusText.textContent === msg) this.statusText.textContent = ''; }, 5000);
    }

    /* A file's breakpoints to the page's store, its Editor and the engine: the lines, and by line a condition or that
       one is turned off (what neither has is left out). */
    syncBreakpoints(path) {
      const lines = this.breakpoints[path] || [];
      const info = this.bpInfo[path] || {};
      for (const k of Object.keys(info)) if (!lines.includes(+k) || (!info[k].cond && info[k].on !== false)) delete info[k];
      if (Object.keys(info).length) this.bpInfo[path] = info; else delete this.bpInfo[path];
      this.keepBreakpoints(path);
      PL.engine.call('set_breakpoints', path, JSON.stringify(lines), JSON.stringify(this.bpInfo[path] || {})).catch(() => {});
    }

    /* The breakpoints to the page's store, and a file's to its Editor when it is open. */
    keepBreakpoints(path) {
      U.store.set('breakpoints', this.breakpoints);
      U.store.set('breakpointInfo', this.bpInfo);
      const doc = this.docs.find((d) => d.kind === 'file' && d.key === path);
      if (doc && doc.editor) doc.editor.setBreakpoints(this.breakpoints[path] || [], this.bpInfo[path]);
    }

    /* A condition for the breakpoint at a line, one set there if there is none: the program stops there only when the
       expression is true (as if's condition), in the function's workspace. Empty, it always stops. */
    async breakpointCondition(doc, line) {
      const path = doc.key;
      const has = (this.breakpoints[path] || []).includes(line);
      if (!has && !(await this.canStop(doc, line))) { this.noStatement(line); return; }
      const cur = (this.bpInfo[path] || {})[line] || { cond: '', on: true };
      const r = await U.prompt('Breakpoint condition', `Stop at line ${line} only when this is true (empty: every time)`, cur.cond || '');
      if (r === null) return;
      if (!(this.breakpoints[path] || []).includes(line)) this.breakpoints[path] = [...(this.breakpoints[path] || []), line].sort((a, b) => a - b);
      (this.bpInfo[path] || (this.bpInfo[path] = {}))[line] = { cond: r.trim(), on: cur.on !== false };
      this.syncBreakpoints(path);
      U.say(`Breakpoint at line ${line}, ${r.trim() ? `when ${r.trim()}` : 'every time'}`);
    }

    /* The breakpoint at a line turned off (kept, but the program goes past it) or on again; on undefined turns it over. */
    enableBreakpoint(doc, line, on) {
      const path = doc.key;
      if (!(this.breakpoints[path] || []).includes(line)) { this.flashStatus(`Line ${line} has no breakpoint to turn off or on.`); return; }
      const cur = (this.bpInfo[path] || {})[line] || { cond: '', on: true };
      const now = on === undefined ? cur.on === false : !!on;
      (this.bpInfo[path] || (this.bpInfo[path] = {}))[line] = { cond: cur.cond || '', on: now };
      this.syncBreakpoints(path);
      U.say(`Breakpoint at line ${line} turned ${now ? 'on' : 'off'}`);
    }

    /* The Editor's margin, right-clicked: what can be done with the breakpoint at that line, or to set one. */
    breakpointMenu(doc, line, x, y) {
      const has = (this.breakpoints[doc.key] || []).includes(line);
      const cur = (this.bpInfo[doc.key] || {})[line] || {};
      const off = cur.on === false;
      U.menu(x, y, has ? [
        { heading: `Breakpoint, line ${line}` },
        // the condition as written (the heading's capitals would change it)
        cur.cond ? { label: `Stops when ${cur.cond}`, disabled: true } : null,
        { label: cur.cond ? 'Edit Condition…' : 'Set Condition…', action: () => this.breakpointCondition(doc, line) },
        { label: off ? 'Enable Breakpoint' : 'Disable Breakpoint', action: () => this.enableBreakpoint(doc, line, off) },
        { label: 'Clear Breakpoint', action: () => this.toggleBreakpoint(doc, line) },
      ] : [
        { label: 'Set Breakpoint', kbd: 'F12', action: () => this.toggleBreakpoint(doc, line) },
        { label: 'Set Conditional Breakpoint…', action: () => this.breakpointCondition(doc, line) },
      ]);
    }

    /* The open file's cursor line, for the toolstrip's breakpoint buttons. */
    withBreakpointHere(fn) {
      const d = this.current;
      if (d && d.kind === 'file') fn(d, d.editor.cursorLine());
    }

    /* Whether a statement begins on the line, so that a breakpoint there can stop: the engine parses the Editor's text
       as it stands; while it cannot (the text half written, the engine busy), comments and blank lines at least are
       refused. */
    async canStop(doc, line) {
      const text = doc.editor.value;
      let lines = null;
      if (PL.engine.state === 'ready') {
        try {
          lines = await Promise.race([PL.engine.call('statement_lines', text), new Promise((r) => setTimeout(() => r(null), 1500))]);
        } catch (e) { lines = null; }
      }
      if (Array.isArray(lines)) return lines.includes(line);
      const state = { block: 0, depth: 0 };
      const all = text.split('\n');
      for (let i = 0; i < line - 1 && i < all.length; i++) PL.lang.lineTokens(all[i], state);
      const toks = PL.lang.lineTokens(all[line - 1] || '', state);
      return toks.some(([c, s]) => c !== 'c' && c !== 'sc' && s.trim());
    }

    breakpointsFromEngine(path, lines, info = {}) {
      if (lines.length) this.breakpoints[path] = [...lines].sort((a, b) => a - b); else delete this.breakpoints[path];
      if (Object.keys(info).length) this.bpInfo[path] = info; else delete this.bpInfo[path];
      this.keepBreakpoints(path);
    }

    clearAllBreakpoints() {
      for (const path of Object.keys(this.breakpoints)) PL.engine.call('set_breakpoints', path, '[]').catch(() => {});
      this.breakpoints = {};
      this.bpInfo = {};
      U.store.set('breakpoints', {});
      U.store.set('breakpointInfo', {});
      for (const d of this.docs) if (d.editor && d.kind === 'file') d.editor.setBreakpoints([]);
      U.say('Every breakpoint cleared');
    }

    /* ---- the current folder ----------------------------------------------------------------- */
    setCwd(path, fromEngine, told = false) {
      if (path !== this.cwd) {
        this.back.push(this.cwd);
        if (this.back.length > 50) this.back.shift();
        this.fwd = [];
      }
      this.cwd = path;
      U.store.set('cwd', path);
      PL.disk.noteCwd(path);
      this.renderCrumbs();
      this.folder.show(path, told);
    }

    /* A folder gone to in the desktop: where one has come is said. */
    async cd(path, record = true) {
      if (!path) return;
      const p = path.startsWith('/') ? path : U.joinPath(this.cwd, path);
      this._wanted = null;
      let ok = false;
      // (the files are there before Python is, which is told of the folder when it comes)
      try { ok = PL.engine.state === 'loading' && PL.engine.files ? (await PL.engine.fs('exists', { path: p })) === 'dir' : await PL.engine.call('set_cwd', p); } catch (e) { ok = false; }
      if (!ok) { U.toast(`There is no folder ${p}`); return; }
      if (record) this.setCwd(p, false, true);
      else { this.cwd = p; U.store.set('cwd', p); PL.disk.noteCwd(p); this.renderCrumbs(); this.folder.show(p, true); }
    }

    goBack() { const p = this.back.pop(); if (p) { this.fwd.push(this.cwd); this.cd(p, false); } }
    goFwd() { const p = this.fwd.pop(); if (p) { this.back.push(this.cwd); this.cd(p, false); } }

    renderCrumbs() {
      const parts = this.cwd.split('/').filter(Boolean);
      const frag = [];
      let acc = '';
      frag.push(this.crumbBtn('/', '/'));
      frag[0].setAttribute('aria-label', '/, the top folder');
      parts.forEach((p, i) => {
        acc += `/${p}`;
        frag.push(this.crumbBtn(p, acc));
        if (i < parts.length - 1) frag.push(el('span', { class: 'pl-sep', 'aria-hidden': 'true' }, '›'));
      });
      const last = frag[frag.length - 1], had = this.crumbs.contains(document.activeElement);
      last.setAttribute('aria-current', 'location');
      this.crumbs.replaceChildren(...frag);
      if (had) last.focus({ preventScroll: true, focusVisible: U.byKeys() });
      this.btnBack.disabled = !this.back.length;
      this.btnFwd.disabled = !this.fwd.length;
      this.btnUp.disabled = this.cwd === '/';
      const there = !!PL.disk.rootOf(this.cwd);
      if (this.btnPlaces.dataset.there !== String(there)) {
        this.btnPlaces.dataset.there = String(there);
        this.btnPlaces.replaceChildren(icon(there ? 'computer' : 'browse'));
        this.btnPlaces.title = there ? 'Places (this folder is on your computer)' : 'Places';
        this.btnPlaces.setAttribute('aria-label', this.btnPlaces.title);
      }
    }

    crumbBtn(label, path) {
      const b = el('button', { type: 'button' }, label);
      b.addEventListener('click', (ev) => { ev.stopPropagation(); this.cd(path); });
      return b;
    }

    editPath() {
      const input = el('input', { type: 'text', value: this.cwd, spellcheck: 'false', 'aria-label': 'Current folder' });
      this.crumbs.replaceChildren(input);
      input.focus();
      input.select();
      const done = (go) => { if (go && input.value.trim() && input.value.trim() !== this.cwd) this.cd(input.value.trim()); else this.renderCrumbs(); };
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); done(true); }
        if (ev.key === 'Escape') { ev.preventDefault(); done(false); }
      });
      input.addEventListener('blur', () => done(false), { once: true });
    }

    /* ---- files --------------------------------------------------------------------- */
    async newFile(kind, folder) {
      if (!(await this.whenFiles())) return null;
      const dir = folder || this.cwd;
      let name = kind === 'function' ? 'untitled_function' : 'untitled';
      let n = 1;
      const exists = async (nm) => !!(await PL.engine.fs('exists', { path: U.joinPath(dir, `${nm}.m`) }).catch(() => false));
      let candidate = name;
      while (await exists(candidate)) { n += 1; candidate = `${name}${n}`; }
      const path = U.joinPath(dir, `${candidate}.m`);
      const text = kind === 'function' ? FUNCTION_TEMPLATE(candidate) : '';
      await PL.engine.fs('write', { path, data: text });
      this.folder.refresh();
      const doc = await this.openFile(path);
      if (doc) doc.isNew = true;
      return doc;
    }

    async newScript(text) {
      const doc = await this.newFile('script');
      if (doc && text) { doc.editor.value = text; doc.setDirty(true); }
    }

    async newFolder(dir) {
      const name = await U.prompt('New folder', 'Folder', 'New Folder');
      if (!name) return;
      await PL.engine.fs('mkdir', { path: U.joinPath(dir || this.cwd, name) }).catch((e) => U.toast(e.message));
      this.folder.refresh();
    }

    /* Open: the folders as a program's uigetfile shows them (pylab-ui.js). */
    async openDialog() {
      if (!(await this.whenFiles())) return;
      const got = await PL.asks.pickfile(this, { mode: 'open', start: this.cwd, filters: [] });
      if (got) this.openAny(U.joinPath(got.path, got.names[0]));
    }

    /* A file opened as its kind is: a figure as a figure, a MAT-file loads, a picture shows; the rest goes to the Editor. */
    openAny(r) {
      const how = this.opens(r);
      const q = U.mstr(r);
      if ((how === 'openfig' || how === 'load') && q) this.runCommand(`${how}(${q})`);
      else if (how === 'image') this.previewImage(r);
      else if (how === 'import') this.importFile(r);
      else this.openFile(r);
    }

    /* Recent: the files opened last that are still there, the ones with the same name told apart by their folder. */
    async recentMenu(b) {
      const r = b.getBoundingClientRect();
      const files = (await this.recentFiles()).slice(0, 12);
      U.menu(r.left, r.bottom + 2, files.length ? [
        ...files.map((f) => ({ label: U.basename(f.p), kbd: PL.disk.called(U.dirname(f.p)), title: f.p, action: () => this.openFile(f.p) })),
        '-', { label: 'Clear the list', action: () => PL.recent.clear() },
      ] : [{ label: 'No file has been opened yet', disabled: true }]);
    }

    /* The files opened last, without those that are gone (of a folder of the computer that is not open nobody knows). */
    async recentFiles() {
      const there = PL.engine.files ? new Set(await PL.engine.fs('all').catch(() => [])) : null;
      return PL.recent.list().filter((f) => !there || PL.disk.away(f.p) || !/^\/(home\/user|disk)\//.test(f.p) || there.has(f.p));
    }

    // go: the keyboard goes there too
    startPage(go = U.byKeys()) {
      this.openView('start', 'Start', PL.StartView);
      if (go) this.giveKeys(this.current);
    }

    /* A file in the Editor. keep: showDoc's. */
    async openFile(path, line, keep) {
      if (!path || !(await this.whenFiles())) return null;
      if (PL.disk.away(path) && !(await PL.disk.again(this, PL.disk.rootOf(path), false))) return null;
      let doc = this.docs.find((d) => d.kind === 'file' && d.key === path);
      if (!doc) {
        let text;
        try { text = await PL.engine.fs('read', { path }); } catch (e) { U.toast(`Could not open ${path}: ${e.message}`); return null; }
        if (/\.(png|jpe?g|gif|svg)$/i.test(path)) { this.previewImage(path); return null; }
        // (a file that is no text would be shown as noise, and saved from the Editor it would be ruined)
        if (text.includes('\u0000')) { U.toast(`${U.basename(path)} is not a text file, so the Editor does not open it.`, 5000); return null; }
        doc = new Doc(this, 'file', path, U.basename(path));
        const program = /\.m$/i.test(path);
        const ed = new PL.Editor({ value: text, label: `Editor: ${U.basename(path)}`, language: program ? 'matlab' : 'text',
          complete: program ? (before) => this.completeFor(before) : null,
          forms: program ? (name) => {
            // a function of the file itself, as the line that starts it; else what the engine knows
            const f = PL.lang.functions(doc.editor.value).find((x) => x.name === name);
            return f ? Promise.resolve({ forms: [f.form], summary: 'a function of this file' }) : this.formsOf(name);
          } : null });
        doc.editor = ed;
        doc.saved = text;
        ed.setBreakpoints(this.breakpoints[path] || [], this.bpInfo[path]);
        ed.on('change', (v) => { doc.setDirty(v !== doc.saved); this.scheduleLint(doc); this.saveDocs(); if (doc === this.current) this.updateRunButtons(); });
        ed.on('moved', (to) => this.moveBreakpoints(doc, to));
        ed.worth = (name) => this.valueText(doc, name);
        if (program) ed.uses = (text, at) => (PL.engine.state === 'ready' ? PL.engine.call('name_uses', text, at) : Promise.resolve(null));
        ed.on('gutter', (ln) => this.toggleBreakpoint(doc, ln));
        ed.on('gutterMenu', (ln, x, y) => this.breakpointMenu(doc, ln, x, y));
        ed.on('cursor', () => { if (doc === this.current) this.showCaret(doc); });
        ed.on('key', (ev) => this.editorKey(ev, doc));
        ed.on('jump', () => this.openAt(doc));
        doc.view.append(ed.el);
        this.addDoc(doc);
        PL.beside.join(this, doc);
        this.scheduleLint(doc);
      }
      if (!this._restoring) PL.recent.note(path);
      this.showDoc(doc, keep);
      if (line) doc.editor.gotoLine(line);
      return doc;
    }

    /* An open file (or Help, a variable, ...) as a tab: with the files, or
       the first of them over the Command Window. */
    addDoc(doc) {
      this.docs.push(doc);
      const g = this.docGroup();
      if (g) this.dock.add(doc, { group: g });
      else if (this.toolTabs.cmd.group) this.dock.place(doc, this.toolTabs.cmd.group, 'top', 0.55);
      else this.dock.add(doc, { group: this.dock.active });
      this.saveDocs();
    }

    /* A document's tab to the front, and the keyboard into its Editor; keep: not from where it is, if that is still seen. */
    showDoc(doc, keep) {
      this.setCurrentDoc(doc);
      if (doc.group) { this.dock.show(doc); this.bringUp(doc); }
      if (doc.editor) {
        const alone = this._restoring && U.byTouch();      // (nobody pressed it: see toCommand)
        requestAnimationFrame(() => { doc.editor._gutterDraw(); if (!alone && (!keep || !document.activeElement.getClientRects().length)) doc.editor.focus(); });
      } else {
        this._cameUp = doc;
        // (it lies over what had the keyboard, such as the Command Window: then it takes it)
        const a = document.activeElement, had = !a || a === document.body ? this._hadKeys : a;
        if (U.byKeys() && had && had.isConnected && !had.getClientRects().length) this.giveKeys(doc);
      }
      if (doc.kind === 'var' && doc.vv) doc.vv.refresh();
      if (doc.shown && doc.shown.follow) doc.shown.follow();
    }

    /* The comparisons in view follow the files and the Editor's texts. */
    compareSoon() {
      if (this._compares || !this.docs.some((d) => d.shown && d.shown.follow)) return;
      this._compares = setTimeout(() => {
        this._compares = 0;
        for (const d of this.docs) if (d.shown && d.shown.follow && d.view.getClientRects().length) d.shown.follow();
      }, 300);
    }

    // the document the EDITOR tab, Save and Run work on
    setCurrentDoc(doc) {
      this.current = doc;
      if (doc.kind === 'file') this.showStrip('editor');
      this.updateRunButtons();
      this.saveDocs();
      this.showCaret(doc);
    }

    // the status bar's line and column: those of the Editor shown (nothing for a variable, Help or a picture), and
    // what the code checker says of that line
    showCaret(doc) {
      const ed = doc && doc.editor && doc.kind === 'file' ? doc.editor : null;
      this.caretEl.textContent = ed ? `Ln ${ed.cursorLine()}, Col ${ed.cursorCol()}` : '';
      const m = ed ? ed.messageHere() : null;
      const text = m ? `Line ${m.line}: ${m.message}` : '';
      if (text || this._said === this.statusText.textContent) this.statusText.textContent = text;
      this._said = text;
      // for the ear: what the margin and the underlines show of a line that the caret has come to
      const line = ed ? ed.cursorLine() : 0, came = line !== this._lineAt || doc !== this._lineOf;
      this._lineAt = line;
      this._lineOf = doc;
      if (ed && came && !ed.quiet && document.activeElement === ed.ta) U.say(ed.lineSaid(line));
    }

    /* Several closed at once: asked once about all that is not saved in them. */
    async closeDocs(docs) {
      const open = docs.filter((d) => d.dirty);
      if (open.length === 1) { this.showDoc(open[0]); }
      if (open.length > 1) {
        const r = await U.dialog({
          title: 'Save changes',
          body: el('div', null, el('p', { style: { margin: '0 0 6px' } }, `${open.length} files have changes that are not saved:`),
            el('ul', { class: 'pl-dlist' }, open.map((d) => el('li', { title: d.key }, d.title)))),
          buttons: [{ label: 'Cancel', value: null }, { label: 'Don’t save', value: 'no' }, { label: 'Save all', primary: true, value: 'yes' }],
        });
        if (!r) return;
        for (const d of open) {
          if (r === 'yes') { if (!(await this.save(d))) return; } else d.setDirty(false);
        }
      }
      for (const d of docs) if (this.docs.includes(d)) await this.closeDoc(d);
    }

    async saveAll() {
      for (const d of this.docs.filter((x) => x.dirty)) if (!(await this.save(d))) return;
    }

    /* A name about to be given to a file: true when nothing has it, or when the person lets what has it go. A folder
       is never replaced, and never replaces a file. */
    async mayReplace(path, dir = false) {
      const there = await PL.engine.fs('exists', { path }).catch(() => false);
      if (!there) return true;
      const name = U.basename(path), where = U.basename(U.dirname(path)) || '/';
      if (there === 'dir' || dir) { U.toast(`There is ${there === 'dir' ? 'a folder' : 'a file'} ${name} in ${where} already.`, 4000); return false; }
      return U.confirm('Replace the file', `${name} is in ${where} already. Replace it? ${this.persistent && VERSIONED.test(name) ? 'What is in it now is kept among its earlier versions.' : 'What is in it now is lost.'}`, 'Replace');
    }

    /* The Current Folder on a file's folder, the file chosen in it. */
    async showInFolder(path) {
      if (U.dirname(path) !== this.cwd) await this.cd(U.dirname(path));
      this.activePanel(this.pFolder);
      await this.folder.refresh();
      const it = this.folder.items.find((i) => i.name === U.basename(path));
      if (it) this.folder.select(it);
    }

    async closeDoc(doc) {
      if (doc.dirty) {
        const r = await U.dialog({
          title: 'Save changes',
          body: el('p', { style: { margin: 0 } }, `Save the changes to ${doc.title}?`),
          buttons: [{ label: 'Cancel', value: null }, { label: 'Don’t save', value: 'no' }, { label: 'Save', primary: true, value: 'yes' }],
        });
        if (!r) return;
        if (r === 'yes' && !(await this.save(doc))) return;
      }
      const i = this.docs.indexOf(doc);
      this.docs.splice(i, 1);
      this.dropDraft(doc);
      // closed without saving: the breakpoints are where they were in the file as it is
      if (doc.bpWas) {
        if (doc.bpWas.lines) this.breakpoints[doc.key] = doc.bpWas.lines; else delete this.breakpoints[doc.key];
        if (doc.bpWas.info) this.bpInfo[doc.key] = doc.bpWas.info; else delete this.bpInfo[doc.key];
        this.syncBreakpoints(doc.key);
      }
      if (doc.editor) { doc.editor._closeTip(); doc.editor._closeComplete(); }
      PL.beside.leave(doc);
      const g = doc.group;
      let next = null;
      this.dock.remove(doc);
      doc.view.remove();
      if (this.current === doc) {
        this.current = null;
        this.showCaret(null);
        // the file next to it in its group, or another
        next = g && g.active instanceof Doc ? g.active : this.docs[Math.min(i, this.docs.length - 1)];
        if (next) this.showDoc(next);
      }
      if (!next || !next.editor) this.keepKeys(g);      // (an Editor that is shown takes the keyboard by itself, in the next frame)
      this.saveDocs();
      this.updateRunButtons();
    }

    // the Editor shown (a file's, or the Python of one, which reads only: its text never changes)
    withEditor(fn) {
      const d = this.current;
      if (d && d.editor) fn(d.editor);
    }

    async save(doc = this.current) {
      if (!doc || doc.kind !== 'file') return false;
      const text = doc.editor.value;
      try {
        await PL.engine.fs('write', { path: doc.key, data: text });
      } catch (e) { U.toast(`Could not save: ${e.message}`); return false; }
      doc.saved = text;
      if (doc.dirty) U.say(`${doc.title} saved`);
      doc.setDirty(false);
      if (doc.bpWas) { doc.bpWas = null; this.syncBreakpoints(doc.key); }      // (lines moved: the engine has the text they are for now)
      if (U.dirname(doc.key) === this.cwd) this.folder.refresh();
      this.saveDocs();
      this.askToKeep();
      return true;
    }

    /* The browser asked, once a visit and when something is first saved, to keep this page's files for good: a
       browser short of room clears the storage of pages it has not promised that (some ask the person first). Safari
       clears it by the calendar, whatever it has promised: that is told once. */
    askToKeep() {
      if (PL.keeping.sevenDays() && !U.store.get('toldSevenDays', false)) {
        U.store.set('toldSevenDays', true);
        this.cmd.write('Safari deletes the files of a page that you have not used for seven days of browsing. \x01page:storage\x02Files and Storage\x03 makes a backup of them.\n\n', 'warn');
      }
      const st = navigator.storage;
      if (this._askedToKeep || !st || !st.persist || !st.persisted) return;
      this._askedToKeep = true;
      st.persisted().then((yes) => yes || st.persist()).catch(() => false);
    }

    async saveAs(doc = this.current) {
      if (!doc || doc.kind !== 'file') return;
      const got = await PL.asks.pickfile(this, { mode: 'save', title: 'Save As', start: U.dirname(doc.key), name: U.basename(doc.key), filters: [], ask: false });
      if (!got) return;
      const name = got.names[0];
      const path = name.startsWith('/') ? name : U.joinPath(got.path, /\.\w+$/.test(name) ? name : `${name}.m`);
      if (path === doc.key) { this.save(doc); return; }
      if (!(await this.mayReplace(path))) return;
      try { await PL.engine.fs('write', { path, data: doc.editor.value }); } catch (e) { U.toast(e.message); return; }
      const old = doc.key;
      await this.closeReplaced(path, doc);
      doc.setKey(path);
      doc.saved = doc.editor.value;
      doc.setDirty(false);
      this.folder.refresh();
      this.saveDocs();
      return old;
    }

    /* A file whose place another has taken: its tab goes, or two tabs would stand for one file. Null when it has none. */
    closeReplaced(path, but) {
      const d = this.docs.find((x) => x !== but && x.kind === 'file' && x.key === path);
      if (!d) return null;
      d.setDirty(false);
      return this.closeDoc(d);
    }

    /* A file, or a folder with all in it, under another name: its tabs and its breakpoints go with it. */
    async fileRenamed(from, to) {
      const inIt = (p) => p === from || p.startsWith(`${from}/`);
      const moved = (p) => to + p.slice(from.length);
      for (const d of this.docs.filter((x) => x.kind === 'file' && inIt(x.key))) {
        const gone = this.closeReplaced(moved(d.key), d);
        if (gone) await gone;       // (else at once: its unsaved text is kept by the new name whatever comes next)
        d.setKey(moved(d.key));
      }
      for (const d of this.docs.filter((x) => x.kind === 'versions' && inIt(x.shown.path))) {
        d.shown.setPath(moved(d.shown.path));
        d.key = `versions:${d.shown.path}`;
        d.setTitle(`${U.basename(d.shown.path)}: versions`);
        d.tab.title = `Earlier versions of ${d.shown.path}`;
      }
      PL.recent.moved(from, to);
      const paths = [...new Set([...Object.keys(this.breakpoints), ...Object.keys(this.bpInfo)])].filter(inIt);
      for (const p of paths) {
        const lines = this.breakpoints[p], info = this.bpInfo[p];
        delete this.breakpoints[p];
        delete this.bpInfo[p];
        PL.engine.call('set_breakpoints', p, '[]').catch(() => {});
        if (lines) this.breakpoints[moved(p)] = lines;
        if (info) this.bpInfo[moved(p)] = info;
        this.syncBreakpoints(moved(p));
      }
      this.saveDocs();
    }

    fileRemoved(path) {
      PL.recent.forget(path);
      for (const d of [...this.docs]) if (d.kind === 'file' && (d.key === path || d.key.startsWith(`${path}/`))) { d.setDirty(false); this.closeDoc(d); }
    }

    async duplicateFile(path) {
      const dir = U.dirname(path);
      const base = U.basename(path).replace(/(\.\w+)?$/, '');
      const ext = (/\.\w+$/.exec(path) || [''])[0];
      let n = 1;
      let to;
      do { to = U.joinPath(dir, `${base}_copy${n > 1 ? n : ''}${ext}`); n += 1; } while (await PL.engine.fs('exists', { path: to }));
      const data = await PL.engine.fs('read', { path, binary: true });
      await PL.engine.fs('write', { path: to, data, binary: true }, [data]);
      this.folder.refresh();
    }

    /* A file for the person to save on the computer: as the Editor has it, when its text is not saved there. */
    async downloadFile(path) {
      const text = this.unsaved(path);
      try {
        const data = text !== null ? text : await PL.engine.fs('read', { path, binary: true });
        U.download(U.basename(path), new Blob([data]));
        if (text !== null) U.toast(`${U.basename(path)}, with the changes that are not saved yet.`, 3500);
      } catch (e) { U.toast(`Could not download: ${e.message}`); }
    }

    /* A file's text in the Editor when it is not the file's own, or null. */
    unsaved(path) {
      const d = this.docs.find((x) => x.kind === 'file' && x.key === path && x.dirty);
      return d ? d.editor.value : null;
    }

    /* A folder with all that is in it, as one ZIP file for the person to save: the folder's own name leads each
       path in it, so that unpacked it is the folder again (empty folders too); only: the names of those in it to
       take, when not all; as: another name for the ZIP file. Files whose names begin with
       a dot are left out, as the Current Folder leaves them out. */
    async downloadFolder(path, only = null, as = '') {
      if (this._zipping) { U.toast('A folder is being packed already.'); return; }
      // (taken before anything is waited for: asked twice at once, it is packed once)
      this._zipping = true;
      const top = U.basename(path) || 'files';
      const files = [];            // { name, path, size, time }
      const entries = [];
      let total = 0;
      try {
        if (!(await this.whenReady('the folder will be packed'))) { U.toast('Python is not running: restart it, then download the folder again.', 5000); return; }
        const walk = async (dir, rel) => {
          const res = await PL.engine.call('list_dir', dir);
          if (res.error) throw new Error(res.error);
          if (only && dir === path) res.items = res.items.filter((i) => only.includes(i.name));
          if (!res.items.length) entries.push({ name: `${rel}/`, time: new Date() });
          for (const it of res.items) {
            if (files.length >= ZIP_COUNT) throw new Error(`it holds more than ${ZIP_COUNT} files`);
            if (it.dir) await walk(U.joinPath(dir, it.name), `${rel}/${it.name}`);
            else { files.push({ name: `${rel}/${it.name}`, path: U.joinPath(dir, it.name), time: new Date(it.mtime * 1000) }); total += it.size; }
          }
        };
        this.tell(`Packing ${top}…`);
        await walk(path, top);
        if (total > ZIP_MAX) throw new Error(`it holds ${U.fmtBytes(total)}, and ${U.fmtBytes(ZIP_MAX)} is the most that is packed at once`);
        let n = 0;
        let unsaved = 0;
        for (const f of files) {
          n += 1;
          if (files.length > 5) this.statusText.textContent = `Packing ${n} of ${files.length}: ${f.name}`;
          const text = this.unsaved(f.path);
          if (text !== null) unsaved += 1;
          entries.push(text !== null ? { name: f.name, data: new TextEncoder().encode(text), time: new Date() }
            : { name: f.name, data: new Uint8Array(await PL.engine.fs('read', { path: f.path, binary: true })), time: f.time });
        }
        const blob = await U.zip(entries);
        U.download(`${as || top}.zip`, blob, 'application/zip');
        U.toast(`${as || top}.zip: ${files.length} file${files.length === 1 ? '' : 's'}, ${U.fmtBytes(blob.size)}${unsaved ? ` (${unsaved === 1 ? 'one' : unsaved} with changes that are not saved yet)` : ''}.`, 4000);
      } catch (e) {
        U.toast(`${top} was not packed: ${e.message || e}.`, 6000);
      } finally {
        this._zipping = false;
        this.statusText.textContent = '';
      }
    }

    pickUpload(dir) {
      pickFiles({ multiple: true }, (files) => this.upload(files, dir));
    }

    // a folder of the computer's with all that is in it
    pickUploadFolder(dir) {
      pickFiles({ webkitdirectory: true, multiple: true }, (files) => files.length && this.upload(files, dir));
    }

    upload(files, dir) {
      return this.copyIn(files.map((file) => ({ entry: null, file })), dir || this.cwd, false);
    }

    /* ---- files dropped from the computer -------------------------------------------- */
    /* Dropped anywhere on the page, files are copied into the current folder
       and opened as a double-click in the Current Folder opens them: programs
       and text in the Editor, MAT-files loaded into the workspace (the load
       shows in the Command Window, as if typed), pictures shown; other files
       are only copied. The Current Folder only copies what is dropped on it,
       into the folder under the pointer. A dropped folder is copied with what
       it holds. */
    wireDrops() {
      const hasFiles = (ev) => [...(ev.dataTransfer?.types || [])].includes('Files');
      this.deskZone = el('div', { class: 'pl-dropzone is-desk', hidden: true }, el('strong', null, 'Drop to open'), el('span'));
      this.root.append(this.deskZone);
      window.addEventListener('dragover', (ev) => {
        if (!hasFiles(ev)) return;
        ev.preventDefault();      // a file dropped anywhere is the page's, never the browser's to open
        const modal = !!document.querySelector('.pl-modal-back, .pl-figveil');
        ev.dataTransfer.dropEffect = modal ? 'none' : 'copy';
        this.showDeskZone(!modal && !ev.target.closest?.('.pl-p-folder'));
      });
      window.addEventListener('drop', (ev) => {
        if (!hasFiles(ev)) return;
        const taken = ev.defaultPrevented;    // the Current Folder copied it
        ev.preventDefault();
        this.showDeskZone(false);
        if (taken || document.querySelector('.pl-modal-back, .pl-figveil')) return;
        this.takeDrop(ev.dataTransfer, this.cwd, true);
      });
    }

    /* The zone is hidden again when dragover stops coming: the drag left the
       window or was given up (neither tells the page reliably). */
    showDeskZone(on) {
      clearTimeout(this._zoneTimer);
      if (on) {
        if (this.deskZone.hidden) this.deskZone.lastChild.textContent = `They are copied into ${U.basename(this.cwd) || '/'}: programs open in the Editor, MAT-files load into the workspace.`;
        this._zoneTimer = setTimeout(() => { this.deskZone.hidden = true; }, 250);
      }
      this.deskZone.hidden = !on;
    }

    /* What a drop holds must be taken while its event lasts. */
    takeDrop(dt, into, open) {
      const items = [];
      for (const it of dt.items || []) {
        if (it.kind !== 'file') continue;
        items.push({ entry: it.webkitGetAsEntry ? it.webkitGetAsEntry() : null, file: it.getAsFile() });
      }
      if (!items.length) for (const file of dt.files || []) items.push({ entry: null, file });
      if (items.length) return this.copyIn(items, into, open);
      return null;
    }

    /* True once the files are there: a second or two after the page, long before Python is ready. */
    whenFiles() {
      if (PL.engine.files) return Promise.resolve(true);
      if (PL.engine.state !== 'loading') { U.toast('Your files are not here: Python has to be started first.', 4000); return Promise.resolve(false); }
      return new Promise((resolve) => {
        const offs = [];
        const end = (ok) => { offs.forEach((off) => off()); resolve(ok); };
        offs.push(PL.engine.on('home', () => end(true)), PL.engine.on('fatal', () => end(false)));
      });
    }

    /* True once Python is ready (at once if it is), false if it is not running or fails to start; while it
       starts, the Command Window says what waits ('the files will be copied'). */
    whenReady(waits) {
      if (PL.engine.state === 'ready') return Promise.resolve(true);
      if (PL.engine.state !== 'loading') return Promise.resolve(false);
      this.cmd.write(`Python is still starting: ${waits} when it is ready.\n`, 'info');
      return new Promise((resolve) => {
        const offs = [];
        const end = (ok) => { offs.forEach((off) => off()); resolve(ok); };
        offs.push(PL.engine.on('ready', () => end(true)), PL.engine.on('fatal', () => end(false)));
      });
    }

    /* Files (and folders, as entries) copied into a folder; with open, each
       file is then opened. A name already there asks first. Gives the names
       the files got in the folder, or null when nothing was copied. */
    async copyIn(items, into, open) {
      const MAX_FILE = 200 * 1024 * 1024, MAX_ALL = 1024 * 1024 * 1024, MAX_COUNT = 5000;
      const files = [];      // { rel: 'top/sub/name', file }
      const dirs = [];
      const tops = [];       // { name, dir }
      try {
        const walk = async (entry, rel) => {
          if (files.length > MAX_COUNT) throw new Error(`there are more than ${MAX_COUNT} files`);
          if (entry.isFile) files.push({ rel, file: await new Promise((res, rej) => entry.file(res, rej)) });
          else if (entry.isDirectory) {
            dirs.push(rel);
            const reader = entry.createReader();
            for (;;) {
              const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
              if (!batch.length) break;
              for (const e of batch) if (!e.name.startsWith('.')) await walk(e, `${rel}/${e.name}`);
            }
          }
        };
        for (const { entry, file } of items) {
          const rel = file && file.webkitRelativePath;
          if (entry && entry.isDirectory) { tops.push({ name: entry.name, dir: true }); await walk(entry, entry.name); }
          else if (rel) {
            // (one of a folder picked: its path in that folder; what begins with a dot is left out, as in a drop)
            const parts = rel.split('/');
            if (parts.some((p) => p.startsWith('.'))) continue;
            if (!tops.some((t) => t.name === parts[0])) tops.push({ name: parts[0], dir: true });
            files.push({ rel, file });
          }
          else if (file) { tops.push({ name: file.name, dir: false }); files.push({ rel: file.name, file }); }
        }
      } catch (e) { U.toast(`The dropped files could not be read: ${e.message || e}.`, 5000); return null; }
      if (!tops.length) return null;
      const big = files.filter((f) => f.file.size > MAX_FILE);
      const total = files.reduce((s, f) => s + f.file.size, 0);
      if (files.length > MAX_COUNT || total - big.reduce((s, f) => s + f.file.size, 0) > MAX_ALL) {
        U.toast(`Not copied: at most ${MAX_COUNT} files and 1 GB at a time (these are ${files.length} files, ${U.fmtBytes(total)}).`, 6000);
        return null;
      }
      if (!(await this.whenReady('the files will be copied'))) { U.toast('Python is not running: restart it, then copy the files again.', 5000); return null; }
      const exists = (p) => PL.engine.fs('exists', { path: p }).catch(() => false);
      const rename = new Map();
      const clash = [];
      for (const t of tops) if (await exists(U.joinPath(into, t.name))) clash.push(t);
      if (clash.length) {
        const names = clash.map((t) => t.name);
        const list = names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ').replace(/, ([^,]*)$/, ' and $1');
        const folders = clash.some((t) => t.dir);
        const r = await U.dialog({
          title: 'Replace files',
          body: el('p', { style: { margin: 0 } }, `${list} ${names.length > 1 ? 'are' : 'is'} already in ${U.basename(into) || '/'}. Replace ${names.length > 1 ? 'them' : 'it'}, or keep both (what you dropped gets a new name)?`
            + (folders ? ' A folder replaced keeps the files that the dropped one does not have.' : '')),
          buttons: [{ label: 'Cancel', value: null }, { label: 'Keep both', value: 'both' }, { label: 'Replace', primary: true, value: 'replace' }],
        });
        if (!r) return null;
        if (r === 'both') {
          for (const t of clash) {
            const dot = t.dir ? -1 : t.name.lastIndexOf('.');
            const [base, ext] = dot > 0 ? [t.name.slice(0, dot), t.name.slice(dot)] : [t.name, ''];
            let n = 2;
            while (await exists(U.joinPath(into, `${base}_${n}${ext}`))) n += 1;
            rename.set(t.name, `${base}_${n}${ext}`);
          }
        }
      }
      const target = (rel) => {
        const i = rel.indexOf('/');
        const top = i < 0 ? rel : rel.slice(0, i);
        return U.joinPath(into, (rename.get(top) || top) + (i < 0 ? '' : rel.slice(i)));
      };
      const failed = [];
      let copied = 0;
      try {
        for (const d of dirs) await PL.engine.fs('mkdir', { path: target(d) });
        for (const f of files) {
          if (f.file.size > MAX_FILE) { failed.push(`${f.rel} (larger than 200 MB)`); continue; }
          if (files.length > 5) this.statusText.textContent = `Copying ${copied + 1} of ${files.length}: ${f.rel}`;
          try {
            const data = await f.file.arrayBuffer();
            await PL.engine.fs('write', { path: target(f.rel), data, binary: true }, [data]);
            copied += 1;
            this.reloadDoc(target(f.rel));
          } catch (e) { failed.push(`${f.rel} (${e.message || e})`); }
        }
      } finally {
        this.statusText.textContent = '';
        this.folder.refresh();
      }
      const where = U.basename(into) || '/';
      if (failed.length) U.toast(`${copied ? `${copied} of ${files.length} files copied into ${where}. ` : ''}Not copied: ${failed.slice(0, 3).join('; ')}${failed.length > 3 ? ` and ${failed.length - 3} more` : ''}.`, 7000);
      else if (!open || tops.some((t) => t.dir || !this.opens(t.name))) {
        const what = tops.length === 1 && tops[0].dir ? `The folder ${rename.get(tops[0].name) || tops[0].name} (${copied} file${copied === 1 ? '' : 's'}) was` : `${copied} file${copied === 1 ? ' was' : 's were'}`;
        U.toast(`${what} copied into ${where}.`);
      }
      const named = tops.filter((t) => !failed.some((x) => x.startsWith(`${t.name} (`))).map((t) => ({ name: rename.get(t.name) || t.name, dir: t.dir }));
      if (open) await this.openDropped(named, into);
      return named;
    }

    /* How a dropped file is opened, by its extension (as the Current Folder sorts them). */
    opens(name) {
      const ext = (/\.[^./]+$/.exec(name.toLowerCase()) || [''])[0];
      if (ext === '.m') return 'editor';
      if (ext === '.mat') return 'load';
      if (ext === '.fig') return 'openfig';
      if (['.png', '.jpg', '.jpeg', '.svg', '.gif'].includes(ext)) return 'image';
      if (['.txt', '.csv', '.dat', '.json', '.md', '.tsv'].includes(ext)) return 'editor';
      if (ext === '.xlsx' || ext === '.xlsm') return 'import';
      return null;
    }

    async openDropped(tops, into) {
      for (const t of tops) {
        if (t.dir) continue;
        const path = U.joinPath(into, t.name);
        const how = this.opens(t.name);
        if (how === 'editor') await this.openFile(path);
        else if (how === 'image') await this.previewImage(path);
      }
      const sheet = tops.find((t) => !t.dir && this.opens(t.name) === 'import');
      if (sheet) this.importFile(U.joinPath(into, sheet.name));
      for (const t of tops) {
        const how = t.dir ? null : this.opens(t.name);
        if (how !== 'load' && how !== 'openfig') continue;
        const q = U.mstr(into === this.cwd ? t.name : U.joinPath(into, t.name));
        if (q) this.cmd.enter(`${how}(${q})`);
        else U.toast(`${t.name.replace(/[\u0000-\u001f\u007f]/g, '?')} was copied but not ${how === 'load' ? 'loaded' : 'opened'}: its name holds a control character.`, 5000);
      }
    }

    /* A file written over while it is open in the Editor: the Editor shows
       the new text, unless it holds changes not saved (they stay, as changes
       to the new file). */
    async reloadDoc(path, force = false) {
      const doc = this.docs.find((d) => d.kind === 'file' && d.key === path);
      if (!doc) return;
      let text;
      try { text = await PL.engine.fs('read', { path }); } catch (e) { return; }
      if (doc.dirty && !force) { doc.saved = text; doc.setDirty(doc.editor.value !== text); return; }
      doc.saved = text;
      doc.editor.renew(text);
      doc.setDirty(false);
      if (doc.bpWas) { doc.bpWas = null; this.syncBreakpoints(path); }      // (moved with their lines)
      this.scheduleLint(doc);
    }

    /* The text of a file open in the Editor (saved or not), or null. */
    docText(path) {
      const doc = this.docs.find((d) => d.kind === 'file' && d.key === path);
      return doc && doc.editor ? doc.editor.value : null;
    }

    async previewImage(path) {
      const data = await PL.engine.fs('read', { path, binary: true });
      const url = URL.createObjectURL(new Blob([data], { type: path.endsWith('.svg') ? 'image/svg+xml' : 'image/png' }));
      let doc = this.docs.find((d) => d.kind === 'image' && d.key === path);
      if (!doc) {
        doc = new Doc(this, 'image', path, U.basename(path));
        doc.view.append(el('div', { style: { position: 'absolute', inset: '0', overflow: 'auto', display: 'grid', placeItems: 'center', padding: '12px' } }, el('img', { src: url, alt: U.basename(path), style: { maxWidth: '100%' } })));
        this.addDoc(doc);
      }
      this.showDoc(doc);
    }

    /* Open files are remembered, and what of their text is not saved is kept too (keepDraft). */
    saveDocs() {
      const files = [...this.docs.filter((d) => d.kind === 'file').map((d) => d.key), ...this.waiting];
      U.store.set('open', { files, current: this.current && this.current.kind === 'file' ? this.current.key : null });
    }

    /* The files open at the last visit, open again, each with the text it had when that was not saved; a file
       that has such text kept comes back even if it was not among them (another tab's list was kept last). Those in a
       folder of the computer that is not open wait for it (diskOpened). */
    async restoreDocs(without = false) {
      const o = U.store.get('open', null) || {};
      const files = [...(o.files || [])];
      const kept = U.store.keys('draft:').map((k) => k.slice(6));
      for (const p of kept) if (!files.includes(p)) files.push(p);
      this.waiting = files.filter((p) => PL.disk.away(p) && (PL.disk.known.has(PL.disk.rootOf(p)) || kept.includes(p)));
      const here = files.filter((p) => !PL.disk.away(p));
      if (!here.length) return;
      // (the layout they were in, read before reopening them changes it)
      const saved = U.store.get('dock', null);
      // (the files back in the groups they were in)
      const back = await this.reopen(here, () => { if (saved && saved.tree && !U.isPhone()) this.arrangeSaved(saved.tree); });
      // (those that are not here because the start did not wait for the files are open again at the next one)
      if (without) this.waiting.push(...here.filter((p) => !this.docs.some((d) => d.key === p)));
      const cur = this.docs.find((d) => d.key === o.current);
      if (cur) {
        this._restoring = true;      // (a phone begins at the Command Window)
        try { this.showDoc(cur); } finally { this._restoring = false; }
      }
      this.backAsLeft(back);
      this.toCommand();
    }

    /* Files opened, each with the text it had when that was not saved: the titles of those that have one. then: what else
       is done before the layout is kept again. */
    async reopen(files, then = () => {}) {
      const kept = U.store.keys('draft:').map((k) => k.slice(6));
      const back = [];
      this._restoring = true;
      try {
        for (const p of files) {
          const d = kept.includes(p) ? U.store.get(`draft:${p}`, null) : null, text = d && typeof d.text === 'string' ? d.text : '';
          let exists = await PL.engine.fs('exists', { path: p }).catch(() => null);
          // (a file that is gone, made a moment before the page went or deleted by another: what was not saved of it is not)
          if (exists === false && text.trim()) exists = await PL.engine.fs('write', { path: p, data: '' }).then(() => 'file', () => null);
          const doc = exists === 'file' ? await this.openFile(p) : null;
          if (!kept.includes(p)) continue;
          if (text.trim() && !(doc && doc.editor)) continue;      // (it stays, for another time)
          if (doc && doc.editor && d && text !== doc.saved) {
            doc.editor.value = text;
            doc.editor.ta.setSelectionRange(0, 0);
            doc.draftKey = `draft:${p}`;
            doc.setDirty(true);
            if (this.breakpoints[p]) doc.bpWas = { lines: this.breakpoints[p], info: this.bpInfo[p] };
            this.scheduleLint(doc);
            back.push(doc.title);
          } else U.store.remove(`draft:${p}`);      // (the file has that text by now)
        }
        then();
      } finally { this._restoring = false; }
      return back;
    }

    backAsLeft(back) {
      if (!back.length) return;
      const list = back.length > 3 ? `${back.slice(0, 3).join(', ')} and ${back.length - 3} more` : back.join(', ').replace(/, ([^,]*)$/, ' and $1');
      this.cmd.write(`${list} ${back.length > 1 ? 'are' : 'is'} open as you left ${back.length > 1 ? 'them' : 'it'}, with changes that are not saved yet.\n\n`, 'info');
    }

    /* ---- what is not saved, kept -------------------------------------------------------- */
    /* A file's text as the Editor has it is kept in the browser's storage while it differs from the file, and
       taken out again once it does not (saved, put back, or its tab closed without saving): what is typed
       outlasts a reload, a tab closed by mistake and a browser that stops. It is written a moment after the
       last change. */
    scheduleDraft(doc) {
      clearTimeout(doc._draftTimer);
      doc._draftTimer = setTimeout(() => this.keepDraft(doc), 400);
    }

    /* Kept now; false when it could not be (the text too long, the storage full or shut to the page). */
    keepDraft(doc) {
      clearTimeout(doc._draftTimer);
      if (doc.kind !== 'file' || !doc.editor) return true;
      const key = `draft:${doc.key}`;
      // (the file has another path by now: Save As, a rename)
      if (doc.draftKey && doc.draftKey !== key) { U.store.remove(doc.draftKey); doc.draftKey = null; }
      if (!doc.dirty) {
        if (doc.draftKey) { U.store.remove(key); doc.draftKey = null; }
        return true;
      }
      const text = doc.editor.value;
      const ok = text.length <= DRAFT_MAX && U.store.set(key, { text, t: Date.now() });
      if (ok) doc.draftKey = key;
      else if (doc.draftKey) { U.store.remove(key); doc.draftKey = null; }      // never an older text in its place
      return ok;
    }

    /* Every open file's unsaved text kept now; false when some of it could not be. */
    keepDrafts() {
      let all = true;
      for (const d of this.docs) if (d.kind === 'file' && !this.keepDraft(d)) all = false;
      return all;
    }

    // a file closed (its changes saved or given up): nothing of it is kept
    dropDraft(doc) {
      clearTimeout(doc._draftTimer);
      if (doc.kind !== 'file') return;
      if (doc.draftKey) U.store.remove(doc.draftKey);
      doc.draftKey = null;
    }

    /* The code checker looks at a program a moment after its text changed. Mistakes are marked always, what might be
       one unless Preferences says otherwise. Whatever else the engine is asked waits for it (a second for some ten
       thousand lines), so there is one check at a time, the next no sooner than the last one took, and none of a text
       so long that the Editor colours none of it. */
    scheduleLint(doc) {
      if (!/\.m$/i.test(doc.key)) return;
      clearTimeout(this.lintTimers.get(doc));
      this.lintTimers.set(doc, setTimeout(() => (this._linting ? this.scheduleLint(doc) : this.lint(doc)), Math.min(5000, Math.max(600, this._lintTook || 0))));
    }

    async lint(doc) {
      if (PL.engine.state !== 'ready') return;
      const ed = doc.editor, text = ed.value;
      if (ed.long) { ed.checked = undefined; ed.setLint([]); return; }
      const t = performance.now();
      this._linting = true;
      try {
        const items = await PL.engine.call('lint', text, U.basename(doc.key).replace(/\.m$/i, ''));
        this._lintTook = performance.now() - t;
        if (ed.value !== text) return;          // typed on meanwhile: it is asked again
        ed.checked = true;
        ed.setLint(U.store.get('warnings', true) ? items : items.filter((x) => x.kind === 'error'));
        if (this.current === doc) {
          this.showCaret(doc);
          const bad = items.find((x) => x.kind === 'error');
          if (bad && !ed.messageHere()) this.statusText.textContent = this._said = `Line ${bad.line}: ${bad.message}`;
        }
      } catch (e) { /* the engine was restarted, or is inside a long calculation */ } finally { this._linting = false; }
    }

    /* A name's value for the Editor's tip, as the Workspace shows it: in the function the debugger has stopped in, or
       in a script (whose variables are the workspace's) when nothing runs. */
    valueText(doc, name) {
      if (this.debug ? this.debug.file !== doc.key : (PL.engine.busy || /^\s*(function|classdef)\b/m.test(doc.editor.value.replace(/^\s*%.*$/gm, '')))) return null;
      const r = this.ws.rows.find((x) => x.name === name);
      return r ? `${r.name} = ${r.value}${r.size === '1×1' ? '' : `   ${r.size}`} ${r.class}` : null;
    }

    /* The Editor's text was changed: breakpoints stay with their lines. The engine hears of it once the text is saved,
       as until then it runs the file as it was. */
    moveBreakpoints(doc, to) {
      const path = doc.key, lines = this.breakpoints[path];
      if (!lines) return;
      const info = this.bpInfo[path] || {}, out = [], inf = {};
      for (const ln of lines) {
        const n = to(ln - 1) + 1;
        if (n < 1 || out.includes(n)) continue;
        out.push(n);
        if (info[ln]) inf[n] = info[ln];
      }
      if (out.length === lines.length && out.every((n, i) => n === lines[i])) return;
      if (!doc.bpWas) doc.bpWas = { lines, info: this.bpInfo[path] };
      if (out.length) this.breakpoints[path] = out.sort((a, b) => a - b); else delete this.breakpoints[path];
      if (Object.keys(inf).length) this.bpInfo[path] = inf; else delete this.bpInfo[path];
      this.keepBreakpoints(path);
    }

    /* ---- running files ------------------------------------------------------------------- */
    async runCurrent() {
      const d = this.current;
      if (!d || d.kind !== 'file') return;
      if (this.debug) { this.dbg('continue'); return; }
      if (d.dirty && !(await this.save(d))) return;
      const path = d.key;
      if (!/\.m$/i.test(path)) { U.toast('Only program files (.m) run.'); return; }
      this.runFile(path);
    }

    /* A program in the current folder runs by its name, as typed; any other
       (or one whose name is no name) through run. */
    runFile(path) {
      const name = U.basename(path).replace(/\.m$/i, '');
      const doc = this.docs.find((d) => d.kind === 'file' && d.key === path);
      // (the lines of a text with changes that are not saved are not those that run)
      const opts = doc && !doc.dirty ? { beside: { doc, path } } : {};
      if (U.dirname(path) === this.cwd && U.isName(name)) return this.runCommand(name, opts);
      const q = U.mstr(path);
      if (q) return this.runCommand(`run(${q})`, opts);
      U.toast('A file whose name holds a control character cannot be run: rename it first.', 5000);
      return Promise.resolve(null);
    }

    /* Run with the profiler on, then where the time went, in a tab. */
    async runAndTime(path) {
      const d = path ? this.docs.find((x) => x.kind === 'file' && x.key === path) : this.current;
      const file = path || (d && d.kind === 'file' ? d.key : null);
      if (!file) return;
      if (PL.engine.busy) { U.toast('A program is running: run and time when it has ended.'); return; }
      if (d && d.dirty && !(await this.save(d))) return;
      if (!/\.m$/i.test(file)) { U.toast('Only program files (.m) run.'); return; }
      const quiet = { silent: true, noHistory: true };
      await this.runCommand('profile on', quiet);
      await this.runFile(file);
      await this.runCommand('profile off', quiet);
      this.openView('profile', 'Profiler', PL.ProfileView).refresh(file);
    }

    /* The program in the Editor as a page (publish, in the engine): it comes back by openReport. */
    async publish(path) {
      const d = path ? this.docs.find((x) => x.kind === 'file' && x.key === path) : this.current;
      const file = path || (d && d.kind === 'file' ? d.key : null);
      if (!file) return;
      if (PL.engine.busy) { U.toast('A program is running: publish when it has ended.'); return; }
      if (d && d.dirty && !(await this.save(d))) return;
      if (!/\.m$/i.test(file)) { U.toast('Only program files (.m) are published.'); return; }
      const name = U.basename(file).replace(/\.m$/i, '');
      const q = U.dirname(file) === this.cwd && U.isName(name) ? `'${name}'` : U.mstr(file);
      if (q) this.runCommand(`publish(${q})`);
    }

    /* A page in a tab: one tab for each file. source: the program it was made of. */
    openReport(path, source) {
      const key = `page:${path}`;
      let doc = this.docs.find((d) => d.key === key);
      if (!doc) {
        doc = new Doc(this, 'page', key, U.basename(path));
        doc.tab.title = path;
        doc.shown = new PL.ReportView(this, path);
        doc.view.append(doc.shown.el);
        this.addDoc(doc);
      }
      this.showDoc(doc);
      doc.shown.refresh(source);
    }

    /* ---- views of one kind each: Find Files, the profiler -------------------------------- */
    openView(kind, title, View) {
      let doc = this.docs.find((d) => d.kind === kind);
      if (!doc) {
        doc = new Doc(this, kind, kind, title);
        doc.shown = new View(this);
        doc.view.append(doc.shown.el);
        this.addDoc(doc);
      }
      this.showDoc(doc);
      return doc.shown;
    }

    /* ---- texts compared, and what files were (pylab-diff.js, pylab-files.js) --------------- */
    /* Two texts in a tab of their own; key names the tab (the same two again: the same tab). o: CompareView.show's. */
    openCompare(key, title, o) {
      let doc = this.docs.find((d) => d.key === `compare:${key}`);
      if (!doc) {
        doc = new Doc(this, 'compare', `compare:${key}`, title);
        doc.tab.title = title;
        doc.shown = new PL.CompareView(this);
        doc.view.append(doc.shown.el);
        this.addDoc(doc);
      }
      doc.shown.follow = null;
      this.showDoc(doc);
      doc.shown.show(o);
      if (U.byKeys()) this.giveKeys(doc);
      return doc;
    }

    /* The Editor's text and the saved file; again: the view there is, as the two are now (one closed or deleted since: as it was). */
    async compareWithSaved(doc, view = null) {
      let text;
      try { text = await PL.engine.fs('read', { path: doc.key }); } catch (e) { if (!view) U.toast(`${doc.title} is not there any more: ${e.message}`); return; }
      if (view && !this.docs.includes(doc)) return;
      const o = {
        title: [el('b', null, doc.title), ': the saved file, and the Editor’s text'], program: /\.m$/i.test(doc.key),
        a: { name: 'Saved', text }, b: { name: 'In the Editor', text: doc.editor.value }, none: 'Everything is saved',
        acts: [
          { label: 'Take the Saved Text', title: 'The Editor gets the saved file’s text (Undo there brings its own back)', disabled: text === doc.editor.value, fn: () => doc.editor.replaceRange(0, doc.editor.value.length, text) },
          { label: 'Save', title: 'The Editor’s text into the file', primary: true, disabled: text === doc.editor.value, fn: () => this.save(doc) },
        ],
      };
      if (view) { view.show(o); return; }
      const at = this.openCompare(`saved:${doc.key}`, `${doc.title}: changes`, o);
      at.shown.follow = () => this.compareWithSaved(doc, at.shown);
    }

    /* Two files side by side, as the Editor has them where they are open. */
    async compareFiles(a, b, view = null) {
      const text = async (p) => {
        const t = this.docText(p);
        if (t !== null) return t;
        const s = await PL.engine.fs('read', { path: p });
        if (s.includes('\u0000')) throw new Error(`${U.basename(p)} is not a text file`);
        return s;
      };
      let ta, tb;
      try { [ta, tb] = [await text(a), await text(b)]; } catch (e) { if (!view) U.toast(`They cannot be compared: ${e.message}.`, 4000); return; }
      const [na, nb] = U.basename(a) === U.basename(b) ? [a, b] : [U.basename(a), U.basename(b)];
      const o = { a: { name: na, text: ta }, b: { name: nb, text: tb }, program: /\.m$/i.test(a) && /\.m$/i.test(b) };
      if (view) { view.show(o); return; }
      const at = this.openCompare(`${a} ${b}`, `${U.basename(a)} and ${U.basename(b)}`, o);
      at.shown.follow = () => this.compareFiles(a, b, at.shown);
    }

    async compareAsk(path) {
      const got = await PL.asks.pickfile(this, { mode: 'open', title: `Compare ${U.basename(path)} with`, start: U.dirname(path), filters: [] });
      if (got) this.compareFiles(path, U.joinPath(got.path, got.names[0]));
    }

    compareMenu(b) {
      const d = this.current;
      if (!d || d.kind !== 'file') return;
      const r = b.getBoundingClientRect();
      U.menu(r.left, r.bottom + 2, [
        { label: 'Earlier versions…', title: 'The texts the file had before it was changed', action: () => this.openVersions(d.key) },
        { label: 'With the saved file', title: 'What has been changed in the Editor and is not saved', disabled: !d.dirty, action: () => this.compareWithSaved(d) },
        { label: 'With another file…', action: () => this.compareAsk(d.key) },
      ]);
    }

    /* A file's earlier versions: one tab for each file. */
    openVersions(path) {
      const key = `versions:${path}`;
      let doc = this.docs.find((d) => d.key === key);
      if (!doc) {
        doc = new Doc(this, 'versions', key, `${U.basename(path)}: versions`);
        doc.tab.title = `Earlier versions of ${path}`;
        doc.shown = new PL.VersionsView(this, path);
        doc.view.append(doc.shown.el);
        this.addDoc(doc);
      }
      this.showDoc(doc);
      if (U.byKeys()) this.giveKeys(doc);
      return doc.shown.last;
    }

    filesAndStorage() { return PL.keeping.storage(this); }
    deletedFiles() { return PL.keeping.deleted(this); }
    // (a promise: done when the backup chosen is in, or none was)
    pickBackup() { return new Promise((resolve) => { pickFiles({ accept: '.zip,application/zip' }, (files) => resolve(files.length ? PL.keeping.restore(this, files[0]) : null)); }); }

    /* Text looked for in files: the one selected in the Editor to begin with. */
    findFiles(text) {
      const d = this.current;
      const sel = text || (d && d.editor ? d.editor.selectedText() : '');
      const v = this.openView('find', 'Find Files', PL.FindFilesView);
      requestAnimationFrame(() => v.focus(sel && !sel.includes('\n') ? sel : ''));
    }

    /* ---- getting about in a program -------------------------------------------------------- */
    /* Go To: a line, the next message, and the file's sections and functions by name. */
    goToMenu(b) {
      const d = this.current;
      if (!d || !d.editor || d.kind !== 'file') return;
      const ed = d.editor, text = ed.value, k = U.modName;
      const line = ed.cursorLine();
      const secs = PL.lang.sections(text).filter((s) => /^\s*%%(\s|$)/.test(text.split('\n', s.start + 1)[s.start] || ''));
      const fns = PL.lang.functions(text);
      // (the one the caret is in is ticked)
      const inFn = [...fns].reverse().find((f) => f.line <= line), inSec = [...secs].reverse().find((s) => s.start < line);
      const back = this.trail && this.trail[this.trail.length - 1];
      const r = b.getBoundingClientRect();
      U.menu(r.left, r.bottom + 2, [
        { label: 'Line…', kbd: `${k}G`, action: () => ed.askLine() },
        { label: 'Where the name at the cursor is defined', kbd: `${k}D`, action: () => this.openAt(d) },
        { label: back ? `Back to line ${back.line} of ${U.basename(back.path)}` : 'Back', disabled: !back, action: () => this.goBackTo() },
        { label: 'Next message', kbd: 'F8', disabled: !ed.lint.length, action: () => ed.nextMessage(1) },
        ...(secs.length ? [{ heading: 'Sections' }, ...secs.map((s) => ({ label: s.title.trim() || `(line ${s.start + 1})`, checked: s === inSec, kbd: String(s.start + 1), action: () => this.jump(d, s.start + 1) }))] : []),
        ...(fns.length ? [{ heading: 'Functions' }, ...fns.map((f) => ({ label: f.name, title: f.form, checked: f === inFn, kbd: String(f.line), action: () => this.jump(d, f.line) }))] : []),
      ]);
    }

    // a line of a file gone to, from where Back returns
    jump(doc, line) {
      if (doc === this.current && doc.editor) this.leaveTrail(doc);
      doc.editor.gotoLine(line);
    }

    /* Another name for the variable or the function at the caret, wherever the file means the same by it (names.py): asked
       for with what is wrong with it told as it is typed, and put in as one step of undo. */
    async renameName(doc = this.current) {
      const ed = doc && doc.kind === 'file' && doc.editor;
      if (!ed || !/\.m$/i.test(doc.key)) { U.toast('Only names in a program file (.m) are changed.'); return; }
      const text = ed.value;
      let r;
      try { r = await PL.engine.call('name_uses', text, ed.ta.selectionStart); } catch (e) { U.toast('Python has to be running for this: it reads the file.', 4000); return; }
      const no = !r ? 'Put the cursor on the name of a variable, or of a function that is in this file.'
        : r.error ? `Line ${r.line} cannot be read (${r.error.replace(/\.$/, '')}), so it is not known what each name in the file is.`
          : r.kind === 'other' ? `${r.name} is no name of this file’s own: it can change its variables, and the functions that are in it.`
            : r.fixed ? `${r.name} is a name that the language gives.` : '';
      if (no) { U.toast(no, 5000); return; }
      const n = r.spans.length, places = `${n} place${n === 1 ? '' : 's'}`;
      const taken = new Set(r.taken);
      const input = el('input', { type: 'text', value: r.name, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', class: 'is-code' });
      const said = el('p', { class: 'pl-dsaid', role: 'status' });
      const wrong = () => {
        const v = input.value.trim();
        if (v === r.name) return '';
        if (!/^[A-Za-z]\w*$/.test(v)) return 'A name begins with a letter, and has only letters, digits and _ after it.';
        if (v.length > 63) return 'A name has 63 characters at most.';
        if (PL.lang.KEYWORDS.has(v)) return `${v} is a word of the language.`;
        if (taken.has(v)) return `There is a ${v} ${r.where} already.`;
        return '';
      };
      const tell = () => {
        const v = input.value.trim(), w = wrong();
        said.classList.toggle('is-wrong', !!w);
        input.setAttribute('aria-invalid', String(!!w));
        U.setText(said, w || `At ${places} ${r.where}.${v !== r.name && this.builtins && this.builtins.includes(v) ? ` ${v} is also a function of PyLAB’s: this hides it there.` : ''}`);
      };
      input.addEventListener('input', tell);
      tell();
      const name = await U.dialog({
        title: `Rename ${r.name}`,
        body: el('div', null, el('label', null, 'New name', input), said),
        buttons: [{ label: 'Cancel', value: null }, { label: 'Rename', primary: true, holds: () => { const w = wrong(); if (w) { U.say(w); input.focus(); } return !!w; }, value: () => input.value.trim() }],
      });
      if (!name || name === r.name || ed.value !== text) return;
      ed.replaceAt(r.spans, name);
      const old = r.texts.length > 3 ? `Texts on ${r.texts.length} lines have` : `${r.texts.length > 1 ? 'Texts on lines' : 'A text on line'} ${r.texts.join(', ').replace(/, (\d+)$/, ' and $1')} ${r.texts.length > 1 ? 'have' : 'has'}`;
      const more = [r.main ? `Other programs call it by the file’s name, ${doc.title}, as before.` : '',
        r.kind === 'global' ? 'It is global: other files that use it are as they were.' : '',
        r.texts.length ? `${old} the old name still.` : ''].filter(Boolean).join(' ');
      U.toast(`${r.name} is ${name} now, at ${places}.${more ? ` ${more}` : ''}`, more ? 8000 : 2600);
    }

    leaveTrail(doc) {
      this.trail = this.trail || [];
      this.trail.push({ path: doc.key, line: doc.editor.cursorLine() });
      if (this.trail.length > 50) this.trail.shift();
    }

    goBackTo() {
      const t = this.trail && this.trail.pop();
      if (t) this.openFile(t.path, t.line);
    }

    /* To where the name at the caret is defined: a function of this file, a variable's first value in the function the
       caret is in, a program file of its own; Help for one of the built-in functions. */
    async openAt(doc) {
      const ed = doc.editor, name = ed.wordAtCaret();
      if (!name) return;
      const text = ed.value, here = ed.cursorLine();
      const fns = PL.lang.functions(text);
      const f = fns.find((x) => x.name === name);
      if (f) { if (f.line !== here) this.jump(doc, f.line); return; }
      // the lines of the function the caret is in
      const from = [...fns].reverse().find((x) => x.line <= here), to = fns.find((x) => x.line > here);
      const lines = text.split('\n');
      const a = from ? from.line - 1 : 0, z = to ? to.line - 1 : lines.length;
      const part = lines.slice(a, z);
      if (PL.lang.assigned(part.join('\n')).has(name)) {
        let i = part.findIndex((l) => PL.lang.assigned(l).has(name));
        if (i < 0) i = 0;
        if (a + i + 1 !== here) this.jump(doc, a + i + 1);
        return;
      }
      const h = await PL.engine.call('help_text', name).catch(() => null);
      if (h && h.kind === 'file') { this.leaveTrail(doc); this.openFile(h.path); } else if (h && h.kind === 'builtin') this.openHelp(name);
      else if (this.ws.rows.some((r) => r.name === name)) this.openVariable(name);
      else this.flashStatus(`${name} is not defined here, and no function or file has that name.`);
    }

    runSection(advance) {
      const d = this.current;
      if (!d || !d.editor) return;
      const text = d.editor.value;
      const line = d.editor.cursorLine() - 1;
      const secs = PL.lang.sections(text);
      const s = secs.find((x) => line >= x.start && line <= x.end) || secs[0];
      if (!s) return;
      const code = text.split('\n').slice(s.start, s.end + 1).join('\n');
      this.runCommand(code, { noHistory: false, beside: { doc: d, path: '', first: s.start + 1, last: s.end + 1 } });
      if (advance) {
        const next = secs[secs.indexOf(s) + 1];
        if (next) d.editor.gotoLine(next.start + 1);
      }
    }

    runSelection() {
      const d = this.current;
      if (!d || !d.editor) return;
      const sel = d.editor.selectedText() || d.editor.value.split('\n')[d.editor.cursorLine() - 1];
      const first = d.editor.cursorLine();
      if (sel.trim()) this.runCommand(sel, { beside: { doc: d, path: '', first, last: first + sel.replace(/\n$/, '').split('\n').length - 1 } });
    }

    async viewPython() {
      const d = this.current;
      if (!d || d.kind !== 'file') { U.toast('Open a program file first.'); return; }
      const res = await PL.engine.call('python_of', d.key, d.editor.value);
      const key = `python:${d.key}`;
      let doc = this.docs.find((x) => x.key === key);
      if (!doc) {
        doc = new Doc(this, 'python', key, `${U.basename(d.key)} (Python)`);
        doc.editor = new PL.Editor({ value: '', readOnly: true, language: 'python', label: 'Compiled Python' });
        doc.view.append(doc.editor.el);
        this.addDoc(doc);
      }
      doc.editor.value = res.ok ? res.python : `# The file does not compile:\n# line ${res.line}: ${res.message}\n`;
      this.showDoc(doc);
    }

    editorKey(ev, doc) {
      const mod = U.mod(ev);
      if (ev.key === 'F5' && !ev.shiftKey) { ev.preventDefault(); this.runCurrent(); return; }
      if (ev.key === 'F5' && ev.shiftKey) { ev.preventDefault(); this.dbg('quit'); return; }
      if (ev.key === 'F9') { ev.preventDefault(); this.runSelection(); return; }
      if (ev.key === 'F10') { ev.preventDefault(); this.dbg('step'); return; }
      if (ev.key === 'F11' && !ev.shiftKey) { ev.preventDefault(); this.dbg('stepin'); return; }
      if (ev.key === 'F11' && ev.shiftKey) { ev.preventDefault(); this.dbg('stepout'); return; }
      if (ev.key === 'F12') { ev.preventDefault(); this.toggleBreakpoint(doc, doc.editor.cursorLine()); return; }
      if (ev.key === 'F2' && !mod && !ev.shiftKey && !ev.altKey) { ev.preventDefault(); this.renameName(doc); return; }
      if (ev.key === 'F1') { ev.preventDefault(); this.helpOn(doc.editor.wordAtCaret(), doc.editor.callAtCaret()); return; }
      if (mod && !ev.shiftKey && !ev.altKey && (ev.key === 'd' || ev.key === 'D')) { ev.preventDefault(); this.openAt(doc); return; }
      if (mod && ev.key === 'Enter') { ev.preventDefault(); this.runSection(ev.shiftKey); return; }
      if (mod && (ev.key === 's' || ev.key === 'S')) { ev.preventDefault(); if (ev.shiftKey) this.saveAs(doc); else this.save(doc); }
    }

    globalKey(ev) {
      const mod = U.mod(ev);
      if (document.querySelector('.pl-modal-back, .pl-figveil') || (PL.designer && PL.designer.takesKey(ev))) return;
      if (mod && (ev.key === 'n' || ev.key === 'N') && !ev.shiftKey && !ev.altKey) { ev.preventDefault(); this.newFile('script'); return; }
      if (mod && (ev.key === 'o' || ev.key === 'O') && !ev.shiftKey) { ev.preventDefault(); this.openDialog(); return; }
      if (mod && (ev.key === 'k' || ev.key === 'K') && !ev.shiftKey && !ev.altKey) { ev.preventDefault(); this.searchBox.open(); return; }
      if (mod && ev.shiftKey && !ev.altKey && (ev.key === 'f' || ev.key === 'F')) { ev.preventDefault(); this.findFiles(); return; }
      // (the key of 0 by its place too: with Shift it is = on a Swedish or a German keyboard, and a French one has the 0 itself
      // with Shift. Not with Alt: on Windows that and Ctrl type a sign)
      const zero = mod && !ev.altKey && (ev.key === '0' || ev.code === 'Digit0');
      if (zero && !ev.shiftKey) { ev.preventDefault(); this.activePanel(this.pCmd); this.cmd.focus(); return; }
      if (zero || (mod && ev.key === ')')) { ev.preventDefault(); if (this.current && this.current.editor) this.showDoc(this.current); return; }
      if (mod && (ev.key === 's' || ev.key === 'S')) { ev.preventDefault(); this.save(); return; }
      if (mod && (ev.key === 'p' || ev.key === 'P') && !ev.shiftKey && !ev.altKey) { const own = this.ownPrint(); if (own) { ev.preventDefault(); own(); } return; }
      if (ev.key === 'F6' && !mod && !ev.altKey && !ev.ctrlKey) { ev.preventDefault(); this.nextWindow(ev.shiftKey ? -1 : 1); return; }
      if (ev.key === 'F5' && this.debug) { ev.preventDefault(); this.dbg('continue'); return; }
      if (ev.key === 'F10' && this.debug) { ev.preventDefault(); this.dbg('step'); }
    }

    /* ---- the windows by the keys ------------------------------------------------------- */
    /* F6: the keyboard to the next window (Shift+F6: the one before): the toolstrip, the window that each group shows, from the
       left and from the top, and the figures over them. What has come up since (Help, a figure, a variable) is gone to first,
       and Shift+F6 goes back from there to where one was. */
    nextWindow(d) {
      const a = document.activeElement;
      // (the App Designer lies over the desktop: its own parts then, and the windows, such as the app that has been run)
      const ad = PL.designer && PL.designer.parts();
      const stops = [
        ...(ad || [{ has: (e) => this.tabsEl.contains(e) || this.stripEl.contains(e) || this.address.contains(e), go: () => this.stripTabs[this.stripKey].focus({ focusVisible: true }) },
          ...this.dock.groups.filter((g) => g.active).map((g) => ({ of: g.active, has: (e) => g.el.contains(e), go: () => this.giveKeys(g.active) }))]),
        ...[...this.figures.wins.values()].filter((w) => !w.docked && !w.el.hidden).map((w) => ({ of: w, has: (e) => w.el.contains(e), go: () => this.giveKeys(w) })),
        ...[this.figures.inspector].filter((i) => i && i.isOpen()).map((i) => ({ of: i.el, has: (e) => i.el.contains(e), go: () => i.takeKeys() })),
      ];
      const up = this._cameUp && stops.find((s) => s.of && (s.of === this._cameUp || s.of.win === this._cameUp));
      this._cameUp = null;
      const went = this._wentUp;
      this._wentUp = null;
      if (up && d > 0 && !up.has(a)) { this._wentUp = { of: up.of, from: a }; up.go(); return; }
      const back = went && d < 0 && stops.some((s) => s.of === went.of && s.has(a)) && stops.find((s) => s.has(went.from));
      if (back) { back.go(); return; }
      let at = stops.findIndex((s) => s.has(a));
      if (at < 0) at = stops.findIndex((s) => s.of && s.of.group === this.dock.active);
      stops[(at + d + stops.length) % stops.length].go();
    }

    /* The keyboard into a window (a tab's, or a figure over the desktop): to what is typed in, else its list, else all of it. */
    giveKeys(t) {
      const w = t.win || (t.el && t.fig ? t : null);
      if (w) { this.figures.focus(w); w.takeKeys(); return; }
      this.bringUp(t);
      const part = t.editor || t.vv || t.help || t.shown || { cmd: this.cmd, folder: this.folder, details: this.details, ws: this.ws, hist: this.histPanel }[t.key];
      if (part && part.takeKeys) part.takeKeys();
      else if (part && part.focus) part.focus();
      if (!t.view.contains(document.activeElement)) { t.view.tabIndex = -1; t.view.focus({ focusVisible: true }); }
    }

    /* A window closed by the keys does not leave them nowhere: they go on in the one shown in its place, or the one in use. */
    keepKeys(g) {
      if (!U.byKeys() || document.activeElement !== document.body) return;
      const t = (g && g.active) || (this.dock.active && this.dock.active.active);
      if (t) this.giveKeys(t);
    }

    // the cells of the variable in use
    shownGrid() { const t = this.dock.active && this.dock.active.active; return t && t.vv ? t.vv.grid : null; }

    /* What prints the window in use when it has a print of its own: a figure (sharper than it is on the screen) and a
       published page (as the page it is). Any other the browser prints, as the style sheet's @media print has it. */
    ownPrint() {
      const over = document.activeElement.closest('.pl-figwin.is-current'), tab = this.dock.active && this.dock.active.active;
      const w = over ? this.figures.wins.get(this.figures.current) : tab && tab.kind === 'figure' ? tab.win : null;
      if (w) return () => PL.asks.print(this, { figure: w.id }).catch((e) => U.toast(e.message, 12000));
      return tab && tab.kind === 'page' ? () => tab.shown.print() : null;
    }

    /* commandwindow, commandhistory, workspace, filebrowser and openvar: a
       program shows a part of the desktop (a hidden side opened first). */
    desktopAsk(m) {
      if (m.what === 'commandwindow') { this.activePanel(this.pCmd); this.cmd.focus(); }
      else if (m.what === 'history') this.activePanel(this.pHist);
      else if (m.what === 'workspace') this.activePanel(this.pWs);
      else if (m.what === 'files') this.activePanel(this.pFolder);
      else if (m.what === 'report') this.openReport(m.path, m.source);
      else if (m.what === 'profiler') this.openView('profile', 'Profiler', PL.ProfileView).refresh();
      else if (m.what === 'openvar' && m.name) this.openVariable(m.name);
      else if (m.what === 'compare') this.compareFiles(m.a, m.b);
    }

    /* ---- variables ---------------------------------------------------------------------- */
    /* go: the keyboard goes there too. */
    openVariable(name, go) {
      const key = `var:${name}`;
      let doc = this.docs.find((d) => d.key === key);
      if (!doc) {
        doc = new Doc(this, 'var', key, name);
        doc.vv = new PL.VariableView(this, name);
        doc.view.append(doc.vv.el);
        this.addDoc(doc);
      }
      this.showDoc(doc);
      if (go) this.giveKeys(doc);
    }

    refreshVariableViews() {
      for (const d of this.docs) if (d.kind === 'var' && d.vv && d.group && !d.view.hidden) d.vv.refresh();
    }

    async openVariableAsk() {
      const name = await U.prompt('Open Variable', 'Variable (or an expression such as s.data)', this.ws.selected()[0]?.name || '');
      if (name) this.openVariable(name);
    }

    // a name no variable has: base, or base with the first number that is free
    freeVariable(base) {
      const has = (n) => this.ws.rows.some((r) => r.name === n);
      if (!has(base)) return base;
      let k = 1;
      while (has(`${base}${k}`)) k += 1;
      return `${base}${k}`;
    }

    /* Whether a variable may get a name: one of the language's, and in use only when the person lets what has it go. */
    async mayName(name) {
      if (!U.isName(name)) { U.toast(`${name} is no name for a variable: a letter first, then letters, digits and _.`, 5000); return false; }
      const r = this.ws.rows.find((x) => x.name === name);
      return !r || U.confirm('Replace the variable', `${name} is a variable already (${r.size} ${r.class}). Replace it? Its value is lost.`, 'Replace');
    }

    async newVariable() {
      const name = await U.prompt('New variable', 'Variable', this.freeVariable('unnamed'));
      if (!name || !(await this.mayName(name.trim()))) return;
      await this.runCommand(`${name.trim()} = 0;`, { silent: true });
      this.openVariable(name.trim());
    }

    async renameVariable(name) {
      const nn = ((await U.prompt('Rename variable', `Rename ${name} to`, name)) || '').trim();
      if (nn && nn !== name && (await this.mayName(nn))) this.runCommand(`${nn} = ${name}; clear ${name}`, { silent: true });
    }

    duplicateVariable(name) {
      this.runCommand(`${this.freeVariable(`${name}Copy`)} = ${name};`, { silent: true });
    }

    /* A text from the clipboard as a new variable: numbers a matrix, columns under names a table, else strings. */
    async pasteVariable(text) {
      if (text === undefined) {
        try { text = await navigator.clipboard.readText(); } catch (e) { U.toast(`The browser did not let the page read the clipboard: click in the Workspace and press ${U.modName}V.`, 5000); return; }
      }
      if (PL.engine.busy && !this.debug) { U.toast('A program is running: paste when it has ended.'); return; }
      let r;
      try { r = await PL.engine.call('var_new', text, '{}'); } catch (e) { r = { error: e.message }; }
      if (r.error) { U.toast(r.error, 4000); return; }
      this.ws.update(r.ws);
      this.openVariable(r.made);
    }

    async clearWorkspace() {
      const n = this.ws.rows.length;
      if (!n) return;
      if (await U.confirm('Clear Workspace', n === 1 ? `Remove the variable ${this.ws.rows[0].name}? Its value is lost.` : `Remove all ${n} variables? Their values are lost.`, 'Clear')) this.runCommand('clear');
    }

    async saveWorkspace(names) {
      const fname = await U.prompt('Save workspace', 'MAT-file (in the current folder)', 'workspace.mat');
      if (!fname) return;
      const q = U.mstr(fname);
      if (!q) { U.toast('A file name cannot hold a control character.'); return; }
      if (!(await this.mayReplace(U.joinPath(this.cwd, /\.\w+$/.test(fname) ? fname : `${fname}.mat`)))) return;
      const list = (names || []).filter(U.isName).map((n) => `,'${n}'`).join('');
      const r = await this.runCommand(`save(${q}${list})`, { silent: true });
      if (r && r.ok) U.toast(`Saved ${fname}.`);
    }

    /* Variables from a file of the computer: it is copied into the current folder; a MAT-file loads, a text file or a
       spreadsheet is shown as it would be read first. */
    importData() {
      pickFiles({ accept: '.mat,.csv,.tsv,.txt,.dat,.xlsx,.xlsm' }, async ([f]) => {
        if (!f) return;
        const got = await this.upload([f], this.cwd);
        if (got && got.length) this.importFile(U.joinPath(this.cwd, got[0].name));
      });
    }

    async importFile(path) {
      const name = U.basename(path);
      if (!/\.mat$/i.test(name)) {
        if (!(await this.whenReady('the file will be read'))) return;
        if (PL.engine.busy && !this.debug) { U.toast('A program is running: import when it has ended.'); return; }
        PL.importData(this, path);
        return;
      }
      const q = U.mstr(U.dirname(path) === this.cwd ? name : path);
      if (q) this.runCommand(`load(${q})`);
    }

    complete(text, pos) {
      return PL.engine.call('complete', text, pos);
    }

    /* For the Editor's Tab: what the engine has that completes a line's text up to the caret (variables,
       files, keywords, functions, a struct's fields), its start counted in that text. null when Python is not
       running or does not answer in time (it is inside a long calculation): the Editor then completes by the
       file's own names alone. */
    completeFor(before) {
      if (PL.engine.state !== 'ready') return Promise.resolve(null);
      const text = before.length > 500 ? before.slice(-500) : before;
      const cut = before.length - text.length;
      return Promise.race([
        PL.engine.call('complete', text, text.length).then((r) => (r && Array.isArray(r.items) ? { start: r.start + cut, items: r.items } : null)),
        new Promise((resolve) => { setTimeout(() => resolve(null), 700); }),
      ]).catch(() => null);
    }

    /* The ways to call a function, for the hint while one is typed: a built-in one's are asked for once, a file's each
       time (the file changes). Not waited for longer than a moment. */
    formsOf(name) {
      this.forms = this.forms || new Map();
      if (this.forms.has(name)) return Promise.resolve(this.forms.get(name));
      if (PL.engine.state !== 'ready') return Promise.resolve(null);
      const ask = PL.engine.call('call_forms', name).then((r) => { if (r && r.kind === 'builtin') this.forms.set(name, r); return r; });
      return Promise.race([ask, new Promise((resolve) => { setTimeout(() => resolve(null), 900); })]).catch(() => null);
    }

    /* F1: the Help panel on a name (the one at the caret); where that is none of a function, as a variable's, or there is
       none, on call, the function whose inputs are being typed; else its first page. */
    async helpOn(name, call) {
      const knows = async (n) => { const f = n && U.isName(n) ? await this.formsOf(n) : null; return !!f && f.kind !== 'none'; };
      if (call) { const [at, over] = await Promise.all([knows(name), knows(call)]); if (over && !at) name = call; }
      this.openHelp(name && U.isName(name) ? name : undefined);
    }

    /* ---- help, preferences, info ------------------------------------------------------------- */
    // go: the keyboard goes to the page, at its heading
    openHelp(name, go = false) {
      let doc = this.docs.find((d) => d.kind === 'help');
      if (!doc) {
        doc = new Doc(this, 'help', 'help', 'Help');
        doc.help = new PL.HelpView(this);
        doc.view.append(doc.help.el);
        this.addDoc(doc);
      }
      this.showDoc(doc);
      if (name) doc.help.show(name); else doc.help.home();
      if (go) this.giveKeys(doc);
    }

    /* ---- what can be asked of the desktop, for Search (pylab-search.js) ---- */
    /* The buttons of HOME and EDITOR as they are, and what else there is: { label, detail, where, keys, pic, off (why not now), run }. */
    commands() {
      const out = [], had = new Set();
      const file = !!this.current && this.current.kind === 'file';
      for (const [key, tab] of [['home', 'Home'], ['editor', 'Editor']]) {
        for (const group of this.strips[key]) {
          for (const b of group.querySelectorAll('.pl-big, .pl-small')) {
            const label = b.getAttribute('aria-label'), title = b.title, keys = (/ \(([^()]+)\)$/.exec(title) || [])[1] || '';
            // (what is hidden now, as the debugger's Run Selection, only where nothing else has its name)
            if (!label || had.has(label + title) || (group.hidden && had.has(label))) continue;
            had.add(label + title).add(label);
            const off = !b.disabled && !group.hidden ? ''
              : group === this.debugGroup ? 'That is for a program that is stopped at a breakpoint.'
                : this.debug ? 'Not while a program is stopped.' : !file ? 'Open a program file first.' : PL.engine.busy ? 'Not while a program runs.' : 'There is nothing for it to do now.';
            const about = title.replace(/ \([^()]+\)$/, '');
            out.push({ label, detail: about === label ? '' : about, where: `${tab} › ${group.getAttribute('aria-label')}`, keys, off,
              pic: () => b.querySelector('svg').cloneNode(true),
              // (a menu opens at its button, which has to be seen)
              run: () => { if (b.getAttribute('aria-haspopup')) { this.showStrip(key); this.callStrip(true); } b.click(); } });
          }
        }
      }
      const more = (pic, where, label, detail, run, off = '') => out.push({ label, detail, where, off, run, pic: () => U.icon(pic) });
      const wins = [...this.figures.wins.values()].filter((w) => !w.fig.dialog);
      more('folder', 'Files', 'Go to Folder…', 'The current folder, by its path', () => this.editPath());
      more('folder', 'Files', 'New Folder…', 'In the current folder', () => this.newFolder());
      more('download', 'Files', 'Download This Folder as ZIP', 'The current folder and all that is in it, as one file', () => this.downloadFolder(this.cwd));
      more('undo', 'Files', 'Deleted Files…', 'Those of the last 30 days, to be restored', () => this.deletedFiles());
      more('undo', 'Files', 'Earlier Versions…', 'What the file in the Editor was before it was changed', () => this.openVersions(this.current.key), file ? '' : 'Open a file first.');
      more('save', 'Files', 'Save All', 'Every file with changes that are not saved', () => this.saveAll(), this.docs.some((d) => d.dirty) ? '' : 'All files are saved.');
      more('close', 'Files', 'Close All Files', 'Every tab beside the windows of the desktop', () => this.closeDocs([...this.docs]), this.docs.length ? '' : 'No file is open.');
      more('layout', 'Layout', 'Default Layout', 'Every window at its place', () => this.resetLayout());
      more('layout', 'Layout', 'Command Window Only', 'The sides put away', () => this.commandOnly());
      more('full', 'Layout', 'Full Window', 'Without the site’s header and footer, or with them again', () => this.toggleFull());
      more('fold', 'Layout', 'Fold the Toolstrip', 'Only its tabs stay; or all of it again', () => this.foldStrip(!this.root.classList.contains('is-folded')));
      more('dock', 'Figures', 'Dock New Figures', 'A new figure as a tab of the desktop, or in a window of its own again', () => this.figures.setDockNew(!this.figures.dockNew));
      more('figure', 'Figures', 'Tile the Figures', 'Side by side over the desktop', () => this.figures.tile(), wins.some((w) => !w.docked && !w.el.hidden) ? '' : 'No figure is open in a window.');
      more('figure', 'Figures', 'Close All Figures', '', () => wins.forEach((w) => this.figures.requestClose(w)), wins.length ? '' : 'No figure is open.');
      if (PL.offline.canInstall()) more('download', 'PyLAB', 'Install as an App…', 'A window and an icon of its own; your files are the same there', () => PL.offline.install());
      more('stop', 'Python', 'Stop the Program', 'Ctrl+C in the Command Window', () => this.interrupt(), PL.engine.busy ? '' : 'No program is running.');
      more('refresh', 'Python', 'Restart Python…', 'The workspace is cleared; the files stay', () => this.restartEngine());
      more('clear', 'Command History', 'Clear Command History…', '', () => this.histPanel.askClear());
      if (window.KVOT && KVOT.toggleTheme) more('prefs', 'Look', 'Light or Dark', 'The other theme', () => KVOT.toggleTheme());
      return out;
    }

    /* The site has a newer version than the one that is open (pylab-offline.js): said once, and the way to it stays. */
    newVersion() {
      if (!this.newEl.hidden) return;
      this.newEl.hidden = false;
      U.say('There is a newer version of PyLAB: a button in the status bar loads it');
    }
    async takeNewVersion() {
      const busy = PL.engine.busy ? ' The program that runs now is stopped.' : '';
      const ok = await U.dialog({ title: 'A newer version of PyLAB', width: 460,
        body: el('p', { style: { margin: '0' } }, `The page is loaded again to have it. Your files stay, and so does what is not saved in the Editor${U.store.get('keepWorkspace', true) ? ', and the variables' : '; the variables go'}.${busy}`),
        buttons: [{ label: 'Later', value: false }, { label: 'Load It Now', primary: true, value: true }] });
      if (ok) location.reload();
    }

    /* What this is and what it is made of, and a text about it to send with a question. */
    about() {
      const v = this.versions || {}, build = document.documentElement.dataset.build || '';
      const made = [['Pyodide', v.pyodide, 'Python for the browser', 'MPL 2.0', 'https://pyodide.org'], ['Python', v.python, 'the language the programs are compiled to', 'PSF', 'https://www.python.org'],
        ['NumPy', v.numpy, 'arrays and linear algebra', 'BSD', 'https://numpy.org'], ['SciPy', v.scipy, 'numerical methods, statistics', 'BSD', 'https://scipy.org'], ['IBM Plex', '', 'the typefaces', 'OFL 1.1', 'https://github.com/IBM/plex']];
      const facts = () => [`PyLAB ${build}`, `Python ${v.python || '(not loaded)'}, NumPy ${v.numpy || '-'}, SciPy ${v.scipy || '-'}, Pyodide ${v.pyodide || '-'}`, `Engine: ${PL.engine.state}${PL.engine.busy ? ', running a program' : ''}`,
        `Browser: ${navigator.userAgent}`, `Window: ${window.innerWidth} by ${window.innerHeight}, ${window.devicePixelRatio} pixels to a point, ${document.documentElement.dataset.theme} theme`, `Files kept: ${this.persistent === false ? 'no' : this.unkept ? `no (${this.unkept})` : 'yes'}`].join('\n');
      const body = el('div', { class: 'pl-about' },
        el('p', null, 'A desktop for programs in the MATLAB language. They are compiled to Python and run on NumPy and SciPy in this browser tab; nothing you write is sent to a server.'),
        el('table', { class: 'pl-table', 'aria-label': 'What it is made of' }, el('tbody', null, ...made.map(([name, ver, what, licence, url]) => el('tr', null,
          el('td', { role: 'rowheader' }, el('a', { href: url, target: '_blank', rel: 'noopener' }, name)), el('td', { class: 'pl-mono' }, ver || ''), el('td', null, what), el('td', null, licence))))),
        el('p', { class: 'pl-muted' }, `Version ${build}, by kvot ab. MATLAB is a registered trademark of The MathWorks, Inc., which neither made nor endorses PyLAB.`));
      U.dialog({ title: 'About PyLAB', body, width: 560, buttons: [{ label: 'Copy the details', value: 'copy' }, { label: 'Close', primary: true, value: null }] }).then((r) => {
        if (r !== 'copy') return;
        const done = navigator.clipboard ? navigator.clipboard.writeText(facts()) : Promise.reject(new Error('no clipboard'));
        done.then(() => U.toast('Copied: the versions, the browser and the state of the engine. Paste it with your question.', 5000), () => this.cmd.write(`${facts()}\n\n`, 'info'));
      });
    }

    async preferences() {
      const cur = U.store.get('format', { mode: 'short', spacing: 'loose' });
      const fontSize = U.store.get('fontSize', 13);
      const modes = ['short', 'long', 'shortE', 'longE', 'shortG', 'longG', 'bank', 'rat', 'hex'];
      // what the Editor and the desktop do by themselves: [key in the store, text], each on unless turned off here
      const does = [
        ['warnings', 'Mark what might be a mistake in a program (mistakes are marked always)'],
        ['hints', 'Show how a function is called while the call is typed'],
        ['pairs', 'Close brackets and quotes as they are typed in the Editor'],
        ['keepWorkspace', 'Keep the workspace’s variables in this browser: back when the page is loaded again'],
      ];
      const part = (title, ...kids) => el('fieldset', { class: 'pl-prefs' }, el('legend', null, title), ...kids);
      const body = el('div', { style: { display: 'grid', gap: '12px' } },
        part('Command Window',
          el('label', null, 'Numeric format (format …)', el('select', { name: 'mode' }, modes.map((m) => el('option', { value: m, selected: m === cur.mode }, m)))),
          el('label', null, 'Line spacing', el('select', { name: 'spacing' }, ['loose', 'compact'].map((m) => el('option', { value: m, selected: m === cur.spacing }, m)))),
          el('label', null, 'Font size of code (px)', el('select', { name: 'font' }, [11, 12, 13, 14, 15, 16, 18].map((s) => el('option', { value: s, selected: s === fontSize }, String(s)))))),
        part('While you work', ...does.map(([key, text]) => {
          const box = el('input', { type: 'checkbox', name: key });
          box.checked = U.store.get(key, true);
          return el('label', { class: 'pl-check' }, box, el('span', null, text));
        })));
      const read = (b) => ({ mode: b.querySelector('[name=mode]').value, spacing: b.querySelector('[name=spacing]').value, font: Number(b.querySelector('[name=font]').value),
        does: Object.fromEntries(does.map(([key]) => [key, b.querySelector(`[name=${key}]`).checked])) });
      const r = await U.dialog({ title: 'Preferences', body, width: 480, buttons: [{ label: 'Cancel', value: null }, { label: 'OK', primary: true, value: read }] });
      if (!r) return;
      U.store.set('format', { mode: r.mode, spacing: r.spacing });
      U.store.set('fontSize', r.font);
      const kept = U.store.get('keepWorkspace', true);
      for (const [key] of does) U.store.set(key, r.does[key]);
      this.root.style.setProperty('--pl-mono-size', `${r.font}px`);
      if (kept !== r.does.keepWorkspace) {
        PL.engine.keeps.keep = r.does.keepWorkspace;
        PL.engine.session('on', { keep: r.does.keepWorkspace }).catch(() => {});
      }
      for (const d of this.docs) if (d.editor && d.kind === 'file') this.scheduleLint(d);
      await PL.engine.call('set_format', JSON.stringify({ mode: r.mode, spacing: r.spacing }));
      for (const d of this.docs) if (d.editor) d.editor._draw(true);
    }

    engineInfo() {
      const v = this.versions || {};
      // whether the browser has promised to keep the files (askToKeep asks it to, at the first save)
      const files = el('p', null, `Your files live in this browser (IndexedDB), in /home/user${PL.disk.rootOf(this.cwd) ? '; those of a folder on your computer stay there, and are here in /disk' : ''}.`);
      const st = navigator.storage;
      if (st && st.persisted) {
        st.persisted().then((yes) => {
          files.append(PL.keeping.sevenDays() ? ' Safari deletes them when you have not used PyLAB for seven days of browsing: Files and Storage makes a backup of them.'
            : yes ? ' The browser keeps them until this site’s data is cleared.'
            : ' A browser short of room may clear them: Download this folder as ZIP, in the Current Folder’s menu, gives you a copy of your own.');
        }).catch(() => {});
      }
      U.dialog({
        title: 'The Python engine',
        body: el('div', null,
          el('p', { style: { marginTop: 0 } }, 'Programs are compiled to Python and run in a worker of this tab, on Pyodide (CPython compiled to WebAssembly).'),
          el('table', { class: 'pl-table', 'aria-label': 'Versions' }, el('tbody', null, Object.entries(v).map(([k, x]) => el('tr', null, el('td', { role: 'rowheader' }, k), el('td', { class: 'pl-mono' }, x))))),
          files),
        buttons: [{ label: 'Restart Python…', value: 'restart' }, { label: 'Close', primary: true, value: null }],
      }).then((r) => { if (r === 'restart') this.restartEngine(); });
    }
  }

  PL.App = App;
})(window);
