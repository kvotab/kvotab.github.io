/* ==========================================================================
   RTM.HTML, THE PAGE: WHAT EVERY PART OF IT USES

   The page is the rtm-ui files, loaded in this order (rtm.html):

     rtm-ui-core          the state and what is kept of it for the next visit, the
                          worker, the status line and the time axis
     rtm-ui-solver        the solver's settings: the controls, and as the worker
                          is given them
     rtm-ui-pq            PHREEQC as the page has it: its state, database, worker
     rtm-ui-charts        what is drawn and where (the species picker, the runs
                          kept beside, the cells, the units), Against time,
                          Against distance, Gradient
     rtm-ui-composition   the Composition tab
     rtm-ui-diagrams      the Diagrams tab
     rtm-ui-sweeps        the Sweeps tab
     rtm-ui-fit           the Fit tab
     rtm-ui-uncertainty   the Uncertainty tab
     rtm-ui-export        a chart saved as a figure, numbers or a page; the run
                          as CSV and as an HDF5 file
     rtm-ui-panel         the settings column, the tabs, the full window
     rtm-ui-text          the model text: the examples, the colouring, the texts
                          put aside, what has changed, files
     rtm-ui-phreeqc       the PHREEQC tab
     rtm-ui-batch         the Batch tab
     rtm-ui-run           compiling and running; the Jacobian checked and drawn
     rtm-ui-topics        what the (i) panels say
     rtm-ui-help          the Help tab: its contents, and the box that looks
                          through it
     rtm-ui-edit          the model text's editing aids: Find and Replace, a
                          name changed everywhere, lines commented out, and
                          the keys the page answers to
     rtm-ui               the page started

   None of the chemistry is here: the compiler is rtm-model.js, the solvers are
   facsimile-solver.js and the ode_julia ports, and the work happens in
   rtm-worker.js on a Worker thread. These files keep the state, draw the charts
   and say what happened.

   One global, RtmUI, which these files share and nothing else reads. Each file
   is one function, given RtmUI as `ui`:

     - what it uses of the files before it, it takes from ui by name at its top;
     - what the files after it use of it, it gives ui at its end;
     - what it uses of a file after it, it reads as ui.name where it is used --
       never while the files load, when that name is not there yet;
     - what changes and is read by more than one file is a field of `state`,
       since a name taken from ui is the value it had when the file loaded;
     - its own data-on-* actions it registers itself, at its end.

   rtm/tests/test-ui-files.js checks that the files keep to this.
   ========================================================================== */
const RtmUI = {};
(function (ui) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  /*
    PLOTLY, each chart's drawing and clearing kept in order. Plotly.react
    can leave work to finish after it returns -- the margins its axes need,
    worked out and the chart drawn again a moment later -- and a chart
    purged in between leaves that work nothing to finish on: a TypeError
    in the console, reading '_redrawFromAutoMarginCount' of undefined, as
    when the last two species ticked on Against time are unticked at once.
    Here a chart's purge waits for its last drawing to finish, and is
    dropped if the chart is drawn again meanwhile. Undefined where the
    page has no Plotly, as the global would be.
  */
  const Plotly = (() => {
    const P = typeof window !== 'undefined' ? window.Plotly : undefined;
    if (!P) return undefined;
    // Each chart's last drawing still going, or the purge waiting on one.
    const pending = new WeakMap();
    const drawn = (gd, pr) => {
      if (pr && typeof pr.then === 'function') {
        pending.set(gd, pr);
        const done = () => { if (pending.get(gd) === pr) pending.delete(gd); };
        pr.then(done, done);
      }
      return pr;
    };
    return {
      version: P.version,
      Plots: P.Plots,
      toImage: (...args) => P.toImage(...args),
      react: (gd, ...args) => drawn(gd, P.react(gd, ...args)),
      newPlot: (gd, ...args) => drawn(gd, P.newPlot(gd, ...args)),
      purge: (gd) => {
        const pr = pending.get(gd);
        if (!pr) return P.purge(gd);
        const wait = {};
        pending.set(gd, wait);
        const go = () => { if (pending.get(gd) === wait) { pending.delete(gd); P.purge(gd); } };
        pr.then(go, go);
        return gd;
      },
    };
  })();
  /** Text made safe to write into markup, an attribute's value included. */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** "a", "a and b", "a, b and c". */
  const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  /** "a, b and c", or the first `max` of them and how many more. */
  function someOf(names, max = 10) {
    return names.length <= max ? listOf(names) : `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
  }
  /** "1 water", "1,200 waters": a count with its word. */
  const howMany = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
  /** The type-7 quantile q (0 to 1) of sorted values, as R and NumPy give it: between the two values it falls between. */
  function quantile(sorted, q) {
    const h = (sorted.length - 1) * q;
    const lo = Math.floor(h);
    return lo + 1 < sorted.length ? sorted[lo] + (h - lo) * (sorted[lo + 1] - sorted[lo]) : sorted[lo];
  }

  const STORAGE_KEY = 'kvot-rtm-v1';
  const WORKER_URL = 'rtm/js/rtm-worker-entry.js?v=20261216b';
  const DEFAULT_WIDTH = 330;

  /* ---------------------------------------------------------------------
     State

     One object that every file of the page reads. What is written out here
     is what was chosen and what the page has: the choices are kept for the
     next visit (KEPT and KEPT_PARTS below), the text compiled and the run
     are not. A file adds to it, where its own code begins, what it holds
     that other files read or change while the page is used -- the Diagrams
     tab's state.dgResult, the diagram last worked out, which a new text
     takes away.
     --------------------------------------------------------------------- */
  const state = {
    text: typeof RTM_DEFAULT_MODEL === 'string' ? RTM_DEFAULT_MODEL : '',
    // facsimile.html's settings, since the two pages run the same solver, with
    // this page's own defaults: a tighter rtol, and a stalled Newton correction
    // taken (see stagnationTol in solverPayload).
    solver: {
      method: 'ndf', bdf: false, tend: '', rtol: '1e-6', atol: '1e-20', matrix: 'auto', norm: 'max',
      maxOrder: 5, minOrder: 1, hmax: '0', h0: '0', normControl: false, jacobianMode: 'analytic', kappa: '1e-3',
      maxJacAge: '20', belowTolRun: '5', stagnationTol: '0.5',
      maxSteps: '500000', maxPoints: '4000', nonNegative: true, autoAtol: false, smoothEst: true,
    },
    picked: [],            // species names drawn on the time chart
    cell: 0,               // which cell the time chart is of
    layer: 0,              // 0 the fracture, j the j-th matrix layer behind it
    profileAxis: 'fracture',
    profileLayer: 0,
    gradLayer: 0,
    profileSpecies: '',
    profileTimes: '',      // empty for a spread over the run; else a list
    // The slider's time on Against distance, in the model's unit: null for the Times; and how fast play goes through the run.
    profileAt: null,
    profilePace: '10',
    gradSpecies: '',
    gradScale: 'YlOrRd',
    gradView: 'map',       // the gradient as a map, as contours of it, or as a surface
    gradTMin: '1e-6',
    // Where each log concentration axis starts (logFloor): empty for the least drawn.
    yFrom: '',
    profileYFrom: '',
    gradCFrom: '',
    // The unit a concentration is shown in (CONC_UNITS): empty for the model's own.
    concUnit: '',
    // What time is shown in: '' the model's own unit, s, min, h, d or a another, 'pv' pore volumes (on Against time,
    // Against distance and Gradient; elsewhere the model's own unit).
    timeIn: '',
    // Against time at several cells: the list typed in Cells; empty for the one cell Cell chooses.
    cells: '',
    // Under Against time, where each curve is half-way and what has gone out of the column (breakthrough numbers).
    btc: false,
    every: true,           // every species in numbers, under Against time
    // The list of what to draw on Against time, as tall as its corner was dragged; 0 for its own height.
    seriesHeight: 0,
    // The composition tab: what it shows, of which element, in what, as what, along the run or the column, where.
    compView: 'where',
    compBeside: false,     // the water as PHREEQC lists it, with PHREEQC's own numbers beside
    compBudgetOf: '',      // a budget over the run: 'element:Ca' or 'species:X'
    compBudgetBy: 'where', // by where it is held, by each <REACTIONS> line ('lines'), or where an element goes ('flows')
    compBudgetAt: 'column', // by each line: over the whole column, or at a cell (its number)
    compElement: '',
    compIn: 'water',
    compAs: 'percent',
    compAlong: 'time',
    compCell: 0,
    compLayer: 0,
    compTimes: '',
    compTMin: '1e-6',
    // The column at the slider's one time, in the model's unit: null for At; and how fast play goes through the run.
    compAt: null,
    compPace: '10',
    // Principal components: of what, and whether an amount is taken as its log.
    compPcaVars: '',
    compPcaLog: true,
    // The Diagrams tab: whose water, and what is varied over what range; then what is drawn of it.
    dg: {
      cell: 0, at: 'start',
      x: { kind: 'pH', sp: '', from: '2', to: '12', n: '101' },
      y: { kind: '', sp: '', from: '-12', to: '16', n: '41', phases: '' },
      show: 'shares', el: '', in: 'water', q: '', satAt: 0,
    },
    // The Sweeps tab: what is varied over what values, the cell kept; then what is drawn of the runs.
    sw: { what: '', values: '', what2: '', values2: '', cell: 0, show: 'summary', key: '', of: 'end', logT: true },
    // The Fit tab: the numbers fitted and where each starts, and the <DATA> columns left out.
    fit: { params: [], off: [] },
    // The Uncertainty tab: each number drawn and its distribution, how many runs, how drawn, the cell kept; the last fit's
    // correlations where its numbers were taken; then what is drawn of the runs.
    unc: { rows: [], n: '100', scheme: 'lhs', seed: '1', cell: 0, useCorr: true, corr: null, show: 'time', key: '', of: 'end' },
    tab: 'time',
    syntax: true,          // colour the model text in the editor
    lineNumbers: true,     // the line numbers beside the model text
    findCase: false,       // Find in the model text: capitals count
    findWord: false,       // and only what is not part of a longer word
    modelName: null,       // the name Save… offers: what the text was saved under, or opened from; null, its title's
    sideWidth: null,
    footHeight: null,      // the run's area, as tall as its top edge was dragged; null, as its buttons and status need
    sections: {},
    compiled: null,        // the summary from the worker
    compileError: null,
    compiledText: null,    // the text that summary, or that error, is of: the tests wait for it to be the text in the box
    result: null,          // { t, states, n, width, model, stats }
    running: false,
    ran: null,             // the solver options and text the last run was given
    verify: null,
    storedStamp: null,
    storedEdited: null,
    textNote: null,
  };

  /*
    THE TABS AND THE CHARTS, each given here by the part of the page that
    draws it, so that what shows a tab, saves a chart or fits the charts to
    the window again reads one list.

    TABS, by a tab's name (data-tab in rtm.html): `show`, what showing it
    draws -- given the charts cleared to be drawn afresh (showTab) -- and
    `plots: false` where it has no chart to fit to the window afterwards. A
    tab with nothing to draw is still named, since a visit opens on the tab
    the last one ended on only where the page has that tab.

    CHARTS, by the name a chart's Export menu gives it (data-pane): `plot`,
    the element it is drawn in; `note`, the element that says what it shows;
    `name`, what a page saved of it is called; `table`, its numbers for CSV
    and Excel, where it has any, and `text`, what it lists as text; `ofRun`,
    that it is of the run on show and there is nothing to save before one;
    `ofBatch`, that it is of a batch through PHREEQC, whose own input goes
    under it.
  */
  const TABS = Object.create(null);
  const CHARTS = Object.create(null);

  /** How fast play goes through a run (runPlayer): the whole run in so many seconds, or a stored point a frame. */
  const PLAY_PACES = ['5', '10', '30', 'points'];

  /** The solver settings as the page ships them, before a visit's own are read over them: the (i) panels quote these as the defaults. */
  const SOLVER_DEFAULTS = Object.freeze({ ...state.solver });

  /** A cheap, stable fingerprint. Not a checksum: only equality. */
  function stampOf(text) {
    const s = String(text);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return `${s.length.toString(36)}-${h.toString(36)}`;
  }

  /*
    WHAT IS KEPT BETWEEN VISITS (localStorage, STORAGE_KEY). KEPT names each
    field of state that is one value, with what a stored value must be for
    it to be taken: one that is not leaves the page's own. KEPT_PARTS are the
    fields that are more than one value, each taking what it can of what was
    stored. A field is kept from one visit to the next by being named here.
  */
  const isText = (v) => typeof v === 'string';
  const isFlag = (v) => typeof v === 'boolean';
  const isCount = (v) => Number.isInteger(v) && v >= 0;
  const isTimeOrNone = (v) => v === null || Number.isFinite(v);
  const among = (...values) => (v) => values.includes(v);
  const KEPT = {
    text: (v) => isText(v) && v.trim() !== '',
    cell: (v) => Number.isFinite(v) || v === 'left' || v === 'right',
    tab: isText,
    syntax: isFlag,
    lineNumbers: isFlag,
    findCase: isFlag,
    findWord: isFlag,
    modelName: (v) => isText(v) && v !== '',
    sideWidth: Number.isFinite,
    footHeight: (v) => Number.isFinite(v) && v > 0,
    layer: Number.isFinite,
    profileAxis: among('matrix', 'fracture'),
    profileLayer: Number.isFinite,
    gradLayer: Number.isFinite,
    profileSpecies: isText,
    profileTimes: isText,
    profileAt: isTimeOrNone,
    profilePace: (v) => PLAY_PACES.includes(v),
    gradSpecies: isText,
    gradScale: isText,
    gradView: among('map', 'contour', 'surface'),
    gradTMin: isText,
    yFrom: isText,
    profileYFrom: isText,
    gradCFrom: isText,
    concUnit: (v) => isText(v) && (v === '' || !!ui.CONC_UNITS[v]),
    timeIn: (v) => v === '' || v === 'pv' || SHOW_UNITS.some(([sym]) => sym === v),
    cells: isText,
    btc: isFlag,
    every: isFlag,
    seriesHeight: (v) => Number.isFinite(v) && v >= 0,
    compView: among('where', 'listing', 'budget', 'fronts', 'piper', 'durov', 'schoeller', 'stiff', 'ussl', 'wilcox', 'pca'),
    compBeside: isFlag,
    compBudgetOf: isText,
    compBudgetBy: among('where', 'lines', 'flows'),
    compBudgetAt: (v) => v === 'column' || Number.isInteger(v),
    compElement: isText,
    compIn: among('water', 'all'),
    compAs: among('percent', 'amount'),
    compAlong: among('time', 'distance'),
    compCell: isCount,
    compLayer: isCount,
    compTimes: isText,
    compTMin: isText,
    compPcaVars: isText,
    compPcaLog: isFlag,
    compAt: isTimeOrNone,
    compPace: (v) => PLAY_PACES.includes(v),
  };
  const KEPT_PARTS = {
    solver: (v) => { if (v && typeof v === 'object') Object.assign(state.solver, v); },
    picked: (v) => { if (Array.isArray(v)) state.picked = v.filter((x) => typeof x === 'string'); },
    sections: (v) => { if (v && typeof v === 'object') state.sections = v; },
    dg: (v) => {
      if (!v || typeof v !== 'object') return;
      const d = state.dg;
      if (isCount(v.cell)) d.cell = v.cell;
      if (v.at === 'start' || v.at === 'end') d.at = v.at;
      for (const key of ['x', 'y']) {
        const ax = v[key];
        if (!ax || typeof ax !== 'object') continue;
        if (['pH', 'pe', 'Eh', 'la', 'ratio', 'tot', ...(key === 'y' ? ['', 'pHheld', 'sat'] : [])].includes(ax.kind)) d[key].kind = ax.kind;
        for (const f of ['sp', 'from', 'to', 'n']) if (isText(ax[f])) d[key][f] = ax[f];
      }
      if (v.y && isText(v.y.phases)) d.y.phases = v.y.phases;
      if (isCount(v.satAt)) d.satAt = v.satAt;
      for (const f of ['show', 'el', 'q']) if (isText(v[f])) d[f] = v[f];
      if (v.in === 'water' || v.in === 'all') d.in = v.in;
    },
    sw: (v) => {
      if (!v || typeof v !== 'object') return;
      for (const f of ['what', 'values', 'what2', 'values2', 'show', 'key']) if (isText(v[f])) state.sw[f] = v[f];
      if (isCount(v.cell)) state.sw.cell = v.cell;
      if (['end', 'max', 'min'].includes(v.of)) state.sw.of = v.of;
      if (isFlag(v.logT)) state.sw.logT = v.logT;
    },
    fit: (v) => {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v.params)) {
        state.fit.params = v.params.filter((x) => x && isText(x.what) && isText(x.start))
          .slice(0, 4).map((x) => ({ what: x.what, start: x.start }));
      }
      if (Array.isArray(v.off)) state.fit.off = v.off.filter((x) => typeof x === 'string');
    },
    unc: (v) => {
      if (!v || typeof v !== 'object') return;
      const u = state.unc;
      if (Array.isArray(v.rows)) {
        u.rows = v.rows.filter((r) => r && isText(r.what) && ui.UN_FAMILIES[r.family]).slice(0, 8)
          .map((r) => ({ what: r.what, family: r.family, a: String(r.a ?? ''), b: String(r.b ?? ''), c: String(r.c ?? '') }));
      }
      for (const f of ['n', 'seed', 'key']) if (isText(v[f])) u[f] = v[f];
      if (['lhs', 'sobol', 'random'].includes(v.scheme)) u.scheme = v.scheme;
      if (['time', 'profile', 'spread', 'matters', 'indices'].includes(v.show)) u.show = v.show;
      if (['end', 'max', 'min'].includes(v.of)) u.of = v.of;
      if (isCount(v.cell)) u.cell = v.cell;
      if (isFlag(v.useCorr)) u.useCorr = v.useCorr;
      if (v.corr && Array.isArray(v.corr.whats) && Array.isArray(v.corr.m)) u.corr = v.corr;
    },
  };

  function saveState() {
    try {
      const kept = {};
      for (const key of [...Object.keys(KEPT), ...Object.keys(KEPT_PARTS)]) kept[key] = state[key];
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        ...kept,
        // Which built-in model this text was written against, and whether the
        // reader had changed it. Without both, a stored text shadows a built-in
        // model that has moved on and no amount of reloading shifts it -- it is
        // in localStorage, not the cache. See migrateStoredText.
        modelStamp: stampOf(RTM_DEFAULT_MODEL),
        textEdited: state.text !== RTM_DEFAULT_MODEL,
      }));
    } catch (e) { /* storage unavailable: nothing to do */ }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      for (const [key, taken] of Object.entries(KEPT)) if (taken(s[key])) state[key] = s[key];
      for (const [key, take] of Object.entries(KEPT_PARTS)) take(s[key]);
      state.storedStamp = typeof s.modelStamp === 'string' ? s.modelStamp : null;
      state.storedEdited = typeof s.textEdited === 'boolean' ? s.textEdited : null;
    } catch (e) { /* a corrupt entry: start fresh */ }
  }

  /**
   * Bring a stored text forward when the built-in model has changed.
   *
   * Whether the reader edited it cannot be worked out here -- a stored text
   * that differs from today's built-in differs either because they changed it
   * or because the built-in did, and afterwards the two look the same -- so it
   * is recorded at save time. A state stored before that was recorded is asked
   * the question anyway, which errs towards keeping the reader's text.
   */
  function migrateStoredText() {
    if (state.storedStamp === stampOf(RTM_DEFAULT_MODEL)) return;
    if (state.text === RTM_DEFAULT_MODEL) return;
    const edited = state.storedEdited === null ? true : state.storedEdited;
    if (edited) {
      state.textNote = 'Note: the built-in model has been updated since the text on the Model tab '
        + 'was saved, and that text is what you are looking at — it is kept in this browser and a '
        + 'reload does not touch it. "Reset to the built-in model" takes the new one.';
      return;
    }
    state.text = RTM_DEFAULT_MODEL;
    state.textNote = 'The built-in model has been updated, and this is the new one.';
  }

  /* ---------------------------------------------------------------------
     The worker, or the page itself
     --------------------------------------------------------------------- */
  let worker = null;
  let workerKind = 'none';       // 'worker' | 'inline'
  let workerSolvers = null;
  let nextId = 1;
  const pending = new Map();
  /*
    A page opened straight off the disk cannot start a Worker: the browser will
    not let a file:// document load a file:// script as one. Everything then
    runs on the page's own thread, which works -- the solvers are all here as
    ordinary scripts, the ported ones included -- but the page cannot repaint
    until the run is over, so Stop does nothing and the progress bar cannot
    move. Serving the folder is the fix, and is worth saying rather than
    leaving someone to wonder why the page went quiet.
  */
  const INLINE_NOTE = 'There is no background worker here, so a run holds the page until it '
    + 'finishes: the progress bar cannot move and Stop cannot be heard.';
  const SERVE_NOTE = location.protocol === 'file:'
    ? ' A page opened from the disk cannot start one. Serving this folder — '
      + '"python3 -m http.server" in it, then the address it prints — gives you a '
      + 'background worker, a live progress bar and a Stop that works.'
    : '';

  function ensureWorker() {
    if (worker || workerKind === 'inline') return;
    if (typeof Worker === 'undefined') { workerKind = 'inline'; return; }
    try {
      worker = new Worker(WORKER_URL);
      workerKind = 'worker';
      worker.onmessage = (ev) => receive(ev.data);
      worker.onerror = () => {
        worker = null;
        workerKind = 'inline';
        setStatus(INLINE_NOTE, 'error');
      };
      askCapabilities();
    } catch (e) {
      worker = null;
      workerKind = 'inline';
    }
  }

  function askCapabilities() {
    request({ type: 'capabilities' }).then((reply) => {
      workerSolvers = reply.solvers || null;
    }).catch(() => { workerSolvers = null; });
  }

  function receive(msg) {
    const entry = pending.get(msg.id);
    if (!entry) return;
    if (msg.type === 'progress') { if (entry.onProgress) entry.onProgress(msg); return; }
    pending.delete(msg.id);
    if (msg.type === 'error') entry.reject(Object.assign(new Error(msg.error), msg));
    else entry.resolve(msg);
  }

  function request(message, onProgress) {
    ensureWorker();
    const id = nextId++;
    const full = { ...message, id };
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, onProgress });
      if (worker) { worker.postMessage(full); return; }
      // Inline: the same handler, called directly. It replies synchronously,
      // so the promise settles before this returns.
      try {
        self.handleRtmMessage(full, (reply) => receive(reply));
      } catch (e) {
        pending.delete(id);
        reject(e);
      }
    });
  }

  /**
   * A question to the worker about run r. The worker keeps the last runs it
   * was sent under their keys (message.runKey) and says so -- missing -- when
   * it no longer has the one asked about, having made a run since or been
   * started again: the question is then put again with the run itself, and
   * with the text it was made with where `text` gives one.
   */
  async function askAboutRun(r, message, onProgress, text) {
    let reply = await request(message, onProgress);
    if (reply.missing) {
      reply = await request({ ...message, ...(text === undefined ? {} : { text }),
        t: Float64Array.from(r.t), states: Float64Array.from(r.states), n: r.n, width: r.width }, onProgress);
    }
    return reply;
  }

  /**
   * Why this method cannot be run here, or null.
   *
   * The ported solvers used to be refused whenever there was no worker. They
   * are loaded on the page as ordinary scripts and run perfectly well there,
   * so what that refusal actually did was stop anyone who had opened the file
   * from disk from using them at all. It is a warning now, not a refusal --
   * see inlineWarning.
   */
  function methodRefusal(method) {
    ensureWorker();
    if (worker && workerSolvers && !workerSolvers.includes(method)) {
      return `The background worker does not have ${method}. That usually means the browser is `
        + 'holding an older copy of it; reload the page, with a hard reload if that does not do it.';
    }
    if ((/^julia_/.test(method) || method === 'auto') && typeof FacsimileOdeJulia === 'undefined') {
      return `${method} is not loaded on this page. Reload it, with a hard reload if that does `
        + 'not do it.';
    }
    // Equilibria held throughout the run are algebraic equations, which the
    // NDF solves and Auto hands to it at once; the others take no mass matrix.
    const m = state.compiled;
    if (m && m.heldEquilibria && method !== 'ndf' && method !== 'auto') {
      return 'EQUILIBRATE = always holds the equilibria as algebraic equations, which only the NDF '
        + 'solves (Auto hands such a model to it). Choose NDF, with or without its BDF formulas, or '
        + 'give the equilibria a kf and EQUILIBRATE = 1 to run them as fast pairs.';
    }
    return null;
  }

  /** Whether the page does the work itself, there being no worker: a run then holds it until it ends. */
  const worksInline = () => workerKind === 'inline';

  /** What to say before a run that will hold the page, or ''. */
  function inlineWarning() {
    if (workerKind !== 'inline') return '';
    return ` ${INLINE_NOTE}${SERVE_NOTE}`;
  }

  /** The worker ended in the middle of its work: what waited on it never hears, and the next question starts another. */
  function endWorker() {
    if (worker) { worker.terminate(); worker = null; workerKind = 'none'; pending.clear(); }
  }

  /** Let the browser paint before something that will block it. */
  function repaint() {
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }

  /** A script brought in when it is first needed. */
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`${src.split('?')[0]} could not be loaded`));
      document.head.appendChild(s);
    });
  }

  /** What to call the file: the example it came from, or just the page. */
  function fileStem() {
    const picked = $('rtmExample') && $('rtmExample').value;
    return (picked ? `rtm_${picked}` : 'rtm').replace(/[^\w.-]+/g, '_');
  }

  /** The (i) panels written again: called wherever what they quote of the page changes. */
  const infoRefresh = () => { if (typeof KvotInfo !== 'undefined') KvotInfo.refresh(); };

  /* ---------------------------------------------------------------------
     Status and progress
     --------------------------------------------------------------------- */
  function setStatus(text, tone) {
    const el = $('rtmStatus');
    el.textContent = text;
    // The box is a fixed height and scrolls; a new message starts at its
    // beginning rather than wherever the last one had been scrolled to.
    el.scrollTop = 0;
    el.className = 'rtm-status'
      + (tone === 'error' ? ' error' : tone === 'warn' ? ' warn' : tone === 'ok' ? ' ok' : '');
  }

  function setProgress(frac) {
    const bar = $('rtmProgress');
    titleProgress(frac);
    if (frac === null) { bar.hidden = true; return; }
    bar.hidden = false;
    $('rtmProgressFill').style.width = `${Math.max(1.5, Math.min(100, frac * 100))}%`;
  }

  /*
    THE BROWSER'S OWN TAB, while the bar is on: its title says how far the
    work has come -- "43 % · Reactive Transport" -- so that a long run, a
    sweep, a fit or a batch can be left for another tab or another window
    and still be followed. Where the work ends while the page is out of
    sight, the title says how it ended, Done, Failed or Stopped, until the
    page is looked at again; where it ends in sight the title is the page's
    own again at once, the status line having said it. How it ended is read
    off the status line a moment after the bar goes, since the line is
    written before the bar is taken away by some of the page's parts and
    after it by others.
  */
  const PAGE_TITLE = document.title;
  let titleBusy = false;
  let titleTimer = null;
  function titleProgress(frac) {
    clearTimeout(titleTimer);
    if (frac !== null) {
      titleBusy = true;
      document.title = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)} % · ${PAGE_TITLE}`;
      return;
    }
    if (!titleBusy) return;
    titleBusy = false;
    if (!document.hidden) { document.title = PAGE_TITLE; return; }
    titleTimer = setTimeout(() => {
      if (titleBusy) return;
      const line = $('rtmStatus');
      const how = line.classList.contains('error') ? 'Failed' : /^Stopped/.test(line.textContent) ? 'Stopped' : 'Done';
      document.title = document.hidden ? `${how} · ${PAGE_TITLE}` : PAGE_TITLE;
    }, 60);
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !titleBusy) { clearTimeout(titleTimer); document.title = PAGE_TITLE; }
  });

  /*
    The model's own time unit, and what one of them is in seconds. The text
    says which; until something has compiled it is seconds, which is what a
    model that says nothing means.
  */
  function timeUnit() {
    const m = state.compiled;
    /*
      A clock that is no time (CLOCK = reaction added (mmol)): its unit, one
      to each of the model's own, its words what an axis is titled, and no
      ladder of times to climb. `plural` is how the unit is said after "a
      number of".
    */
    if (m && m.clock) {
      return { name: m.clock.unit || 'unit', symbol: m.clock.unit, seconds: 1, clock: m.clock.label,
        plural: m.clock.unit || 'units on its clock' };
    }
    const u = (m && m.timeUnit) || { name: 'second', symbol: 's', seconds: 1 };
    return { ...u, plural: `${u.name}s` };
  }

  /**
   * A time in the model's own unit, written for a person: in the unit Time in
   * shows, where one is chosen.
   *
   * Else scaled up the ladder when that reads better -- 5000 s is 1.39 h -- but
   * never below the model's own unit: a model written in years has nothing to
   * say about seconds, and "3.16e7 s" where the reader wrote 1 would answer a
   * question nobody asked.
   */
  /** A time's number for a person: to three figures, those from a thousand to a million written out -- 1890, not 1.89e+3. */
  const fmtTimeNumber = (v) => {
    const r = Number(v.toPrecision(3));
    return Math.abs(r) >= 1e3 && Math.abs(r) < 1e6 ? String(r) : v.toPrecision(3);
  };

  const fmtTime = (t) => {
    const clock = timeUnit();
    // A clock that is no time: the number in its own unit, never scaled up a ladder of times.
    if (clock.clock) return `${fmtTimeNumber(t)}${clock.symbol ? ` ${clock.symbol}` : ''}`;
    const st = shownTime();
    if (st.fixed) return `${fmtTimeNumber(t * st.per)} ${st.sym}`;
    const u = timeUnit();
    const s = t * u.seconds;
    const ladder = [[1, 's'], [60, 'min'], [3600, 'h'], [86400, 'd'], [365.25 * 86400, 'a']];
    let pick = Math.max(0, ladder.findIndex(([sec]) => sec === u.seconds));
    while (pick + 1 < ladder.length && Math.abs(s) >= ladder[pick + 1][0]) pick++;
    return `${fmtTimeNumber(s / ladder[pick][0])} ${ladder[pick][1]}`;
  };

  /** A number for a person: as written when it is short, to four figures when it is not. */
  const fmtNumber = (v) => {
    if (!Number.isFinite(v)) return String(v);
    if (String(v).length <= 8) return String(v);
    return Math.abs(v) >= 1e-3 && Math.abs(v) < 1e6 ? String(Number(v.toPrecision(4))) : v.toExponential(3);
  };

  /** A number as a table writes it: four figures. */
  const fit4 = (v) => (Math.abs(v) >= 1e-3 && Math.abs(v) < 1e5 ? String(Number(v.toPrecision(4))) : v.toExponential(3));

  /** A pe, or the range of pe over the cells: [lowest, highest]. */
  const fmtPe = ([lo, hi]) => (Math.abs(hi - lo) < 5e-3 ? lo.toFixed(2) : `${lo.toFixed(2)} to ${hi.toFixed(2)}`);
  // A potential, from volts, in millivolts: one, or the range over the cells.
  const fmtMv = ([lo, hi]) => (Math.abs(hi - lo) < 5e-5 ? `${(lo * 1e3).toFixed(1)} mV`
    : `${(lo * 1e3).toFixed(1)} to ${(hi * 1e3).toFixed(1)} mV`);

  /** A thickness, in mm or µm where that reads better than metres. */
  const fmtLength = (x) => {
    const a = Math.abs(x);
    if (a >= 1) return `${Number(x.toPrecision(3))} m`;
    if (a >= 1e-3) return `${Number((x * 1e3).toPrecision(3))} mm`;
    if (a >= 1e-6) return `${Number((x * 1e6).toPrecision(3))} µm`;
    return `${x.toExponential(2)} m`;
  };

  /*
    Times may be written with a unit, because a model whose TEND is in years is
    painful to talk to in seconds. The units are the ones fmtTime prints back,
    so what is typed and what appears in the legend agree.
  */
  const TIME_UNITS = { s: 1, min: 60, h: 3600, d: 86400, a: 365.25 * 86400, y: 365.25 * 86400 };

  /**
   * "0, 1 h, 30 d, 500 y, 2 PV" -> times in the model's own unit, plus whatever could not be read.
   *
   * A unit is glued to its number first, so that a space between the two does
   * not split them, and a bare list of numbers still separates on spaces.
   * PV is pore volumes, where the water flows. A bare number is read on the
   * time axis ax (timeAxis) where there is one -- in the unit Time in shows,
   * or in pore volumes -- and in the model's own unit where there is none.
   */
  function parseTimes(text, ax = null) {
    const glued = String(text).replace(/(\d)\s+(s|min|h|d|a|y|pv)\b/gi, '$1$2');
    const times = [];
    const bad = [];
    const own = timeUnit().seconds;
    const tw = poreTime();
    for (const tok of glued.split(/[\s,;]+/).filter(Boolean)) {
      const m = /^([0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?)(s|min|h|d|a|y|pv)?$/i.exec(tok);
      if (!m) { bad.push(tok); continue; }
      const unit = m[2] ? m[2].toLowerCase() : '';
      if (unit === 'pv') {
        if (tw > 0) times.push(Number(m[1]) * tw);
        else bad.push(tok);
        continue;
      }
      if (!unit && ax) { times.push(Number(m[1]) / ax.per); continue; }
      // A bare number is in the model's own unit; a suffixed one is converted
      // into it, so "500 a" means the same thing whatever the model counts in.
      times.push((Number(m[1]) * (unit ? TIME_UNITS[unit] : own)) / own);
    }
    return { times, bad };
  }

  /** The stored point nearest a wanted time; the run is stored thinned. */
  function nearestIndex(t, want) {
    let best = 0;
    let gap = Infinity;
    for (let i = 0; i < t.length; i++) {
      const d = Math.abs(t[i] - want);
      if (d < gap) { gap = d; best = i; }
    }
    return best;
  }

  /*
    TIME IN, on Against time, Against distance and Gradient: one choice for
    the three of how a time is shown -- in the model's own unit, as it comes;
    in another of seconds to years; or, where the water flows, in the pore
    volumes that have flowed into the column, t/t_w, t_w the time the water
    takes to cross it: TRAVEL_TIME, or LENGTH over the pore-water speed
    |VELOCITY|/POROSITY. The flow is one number for the whole run, so a pore
    volume is a fixed length of time, and every axis is the model's time
    scaled: ax.per, what a time of the model is multiplied by to be on it.
    The model and its run are as they are; only the showing changes. A run
    kept beside counts in its own pore volumes: two runs at different speeds
    line up.
  */
  const SHOW_UNITS = [['s', 'seconds', 1], ['min', 'minutes', 60], ['h', 'hours', 3600], ['d', 'days', 86400],
    ['a', 'years', 365.25 * 86400]];
  /**
   * The time unit times are shown in, on every tab and wherever the page writes
   * one: { fixed, per, sym } -- the unit Time in has chosen, or the model's own
   * where none is, or where pore volumes are, which only the three charts with
   * Time in are drawn in. per is what a time of the model is multiplied by.
   */
  function shownTime() {
    const own = timeUnit();
    // A clock that is no time is shown in its own unit alone.
    if (own.clock) return { fixed: false, per: 1, sym: own.symbol };
    const want = SHOW_UNITS.find(([sym]) => sym === state.timeIn && sym !== own.symbol);
    return want ? { fixed: true, per: own.seconds / want[2], sym: want[0] } : { fixed: false, per: 1, sym: own.symbol };
  }
  /** What an axis of times is titled: time in the unit shown, or what a clock that is no time counts (CLOCK). */
  const timeTitle = () => timeUnit().clock || `time (${shownTime().sym})`;
  /** A time of the model as it is shown; anything not a number as it is. */
  const showT = (t) => (Number.isFinite(t) ? t * shownTime().per : t);
  /** Composition's "from", typed in the unit shown, in the model's unit. */
  const compFrom = () => (Number(state.compTMin) || 0) / shownTime().per;
  /** A number typed on one time axis -- { per } -- written on another. */
  const turnTime = (v, from, to) => {
    const x = Number(((v / from.per) * to.per).toPrecision(6));
    return x !== 0 && (Math.abs(x) < 1e-3 || Math.abs(x) >= 1e6) ? x.toExponential() : String(x);
  };
  /** The bare numbers of a list of times written on another axis; those with a unit as they were typed. */
  const turnBareTimes = (text, from, to) => String(text).replace(
    /(^|[\s,;])([0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?)(?!\s*(?:s|min|h|d|a|y|pv)\b)(?=$|[\s,;])/gi,
    (all, lead, num) => `${lead}${turnTime(Number(num), from, to)}`);
  /** A pore volume of run r -- the time its water takes to cross the column, in its model's unit -- or 0 where it does not flow. */
  function poreTime(r = state.result) {
    const m = r ? r.model : state.compiled;
    return m && m.transport && m.travelTime > 0 ? m.travelTime : 0;
  }
  /**
   * The time axis run r is shown on: { pv, fixed, tw, per, sym, title, why } -- pv whether in pore volumes, fixed whether
   * in a unit chosen (pore volumes or a time unit not the model's), tw a pore volume (0 where the water does not flow),
   * per what a time of the model is multiplied by to be on the axis, sym what a number on it is in, why the note's words
   * where pore volumes are chosen and r has none.
   */
  function timeAxis(r = state.result) {
    const tw = poreTime(r);
    // A clock that is no time: titled with what it counts, as the model's CLOCK says it.
    const own = timeUnit();
    if (own.clock) return { pv: false, fixed: false, tw, per: 1, sym: own.symbol, title: own.clock, why: '' };
    if (state.timeIn === 'pv' && tw > 0) return { pv: true, fixed: true, tw, per: 1 / tw, sym: 'PV', title: 'pore volumes', why: '' };
    const m = r ? r.model : state.compiled;
    const st = shownTime();
    return { pv: false, fixed: st.fixed, tw, per: st.per, sym: st.sym, title: `time (${st.sym})`,
      why: state.timeIn === 'pv' && m ? `time in ${timeUnit().plural}: ${m.transport ? 'the water does not flow' : 'a batch has no pore volumes'}` : '' };
  }
  /** Run r's stored times on the axis: its own, or scaled, kept with the run. */
  function axisTimes(r, ax) {
    if (ax.per === 1) return r.t;
    if (!r.axisT || r.axisT.per !== ax.per) r.axisT = { per: ax.per, x: Float64Array.from(r.t, (t) => t * ax.per) };
    return r.axisT.x;
  }
  /** A time of the run, in the model's unit, for a person on the axis: 1.25 PV, 3.50 h, or as fmtTime writes it. */
  const fmtOnAxis = (ax, t) => (ax.fixed ? `${fmtTimeNumber(t * ax.per)} ${ax.sym}` : fmtTime(t));
  /** A number on the axis -- a "from" -- for a person. */
  const fmtAxisNumber = (ax, v) => (ax.fixed ? `${Number(v.toPrecision(3))} ${ax.sym}` : fmtTime(v));

  // The Time in selects, on Against time, Against distance and Gradient, as one: what the run on show can be shown in.
  const TIME_SELECTS = ['rtmTimeInTime', 'rtmTimeInProfile', 'rtmTimeInGrad'];
  function renderTimeIn() {
    const r = state.result || (state.compiled ? { model: state.compiled } : null);
    const flows = poreTime(r) > 0;
    // Every time unit, the model's own said so; pore volumes only where the water flows.
    const u = timeUnit();
    const own = u.symbol;
    // A clock that is no time is shown in nothing else: the one choice, its words.
    const html = u.clock ? `<option value="">${esc(u.clock)}</option>`
      : SHOW_UNITS.map(([sym, name]) => `<option value="${sym}">${name}${sym === own ? ' (the model’s)' : ''}</option>`).join('')
        + (flows ? '<option value="pv">pore volumes</option>' : '');
    const ax = timeAxis(r);
    for (const id of TIME_SELECTS) {
      const sel = $(id);
      if (!sel) continue;
      sel.innerHTML = html;
      sel.value = u.clock ? '' : ax.pv ? 'pv' : ax.sym;
      sel.disabled = !!u.clock;
    }
    // A "from" is read on the axis.
    $('rtmTMinUnit').textContent = ax.sym;
    $('rtmGradTMinUnit').textContent = ax.sym;
  }
  /*
    What was typed on one time axis, put on the other, so that the picture
    stays as it was: each "from", and each bare number of the Times; a time
    with its unit means the same on either and stays as typed.
  */
  function retypeTimes(from, to) {
    for (const id of ['rtmTMin', 'rtmGradTMin']) {
      const el = $(id);
      const v = Number(el.value);
      if (el.value.trim() && Number.isFinite(v)) el.value = turnTime(v, from, to);
    }
    state.gradTMin = $('rtmGradTMin').value;
    const times = $('rtmProfileTimes');
    times.value = turnBareTimes(times.value, from, to);
    state.profileTimes = times.value;
  }
  /** Composition's "from" and Times, in the unit shown, put in another: pore volumes are not among them. */
  function retypeShown(from, to) {
    const v = Number(state.compTMin);
    if (String(state.compTMin).trim() && Number.isFinite(v)) state.compTMin = turnTime(v, from, to);
    state.compTimes = turnBareTimes(state.compTimes, from, to);
    $('rtmCompTMin').value = state.compTMin;
    $('rtmCompTimes').value = state.compTimes;
  }

  // What the files after this one use of it.
  Object.assign(ui, {
    $, Plotly, esc, listOf, someOf, howMany, quantile, DEFAULT_WIDTH, state, TABS, CHARTS, PLAY_PACES, SOLVER_DEFAULTS,
    saveState, loadState, migrateStoredText, request, askAboutRun, methodRefusal, worksInline, inlineWarning, endWorker,
    repaint, loadScript, fileStem, infoRefresh, setStatus, setProgress, timeUnit, fmtTime, fmtNumber, fit4, fmtPe, fmtMv,
    fmtLength, parseTimes, nearestIndex, SHOW_UNITS, shownTime, timeTitle, showT, compFrom, poreTime, timeAxis, axisTimes,
    fmtOnAxis, fmtAxisNumber, renderTimeIn, retypeTimes, retypeShown,
  });
}(RtmUI));
