/* ==========================================================================
   ENSDF.HTML, THE PAGE: WHAT EVERY PART OF IT USES

   The page is the ensdf-ui files, loaded in this order (ensdf.html):

     ensdf-ui-core        the state and what is kept of it for the next visit,
                          names and values as markup, the hover card, files
                          saved
     ensdf-ui-panel       the panel: its tabs, the nuclide selected, its
                          levels, its radiation and its data sets
     ensdf-ui-chain       the decay-chain view: the drawing and its notes,
                          zoomed and dragged, the settings it is built by,
                          its table and its files
     ensdf-ui-inventory   the Inventory tab: the chain's inventory over time
     ensdf-ui-find        finding a nuclide: the search field and what it
                          offers while a name is typed, and the By energy
                          view, the nuclides that have a line at an energy
     ensdf-ui             the page started: the databases, the selection and
                          the way back, the chart, its legend and what is
                          picked out on it, the views, the panel's width,
                          the full window

   The reading is ensdf-parse.js, the shared logic ensdf-core.js, the chart
   ensdf-chart.js, the chain drawing ensdf-chain.js and the inventory chart
   ensdf-inventory.js, with what those draw by alike in ensdf-dom.js; the
   databases come from ensdf-sources.js and their menu from ensdf-menu.js;
   what a name being typed may come to is ensdf-suggest.js, and the lines of
   a database and the nuclides that have them ensdf-lines.js.
   These files keep the state, load and switch databases, and fill the
   panel and the views.

   One global, EnsdfUI, which these files share and nothing else reads. Each
   file is one function, given EnsdfUI as `ui`:

     - what it uses of the files before it, it takes from ui by name at its top;
     - what the files after it use of it, it gives ui at its end;
     - what it uses of a file after it, it reads as ui.name where it is used --
       never while the files load, when that name is not there yet;
     - what changes and is read by more than one file is a field of `state`,
       since a name taken from ui is the value it had when the file loaded;
     - its own data-on-* actions it registers itself, at its end.

   One more global, ENSDFPage (ensdf-ui.js), is for the browser tests: the
   state and the chart to read, a nuclide to select and files to open.

   ensdf/tests/test-ui-files.js checks that the files keep to this.
   ========================================================================== */
const EnsdfUI = {};
(function (ui) {
  'use strict';

  const C = KVOT_ENSDF_CORE;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => kvotEscapeHtml(s);
  const STORAGE_KEY = 'kvot-ensdf-v1';
  /* The panel's tabs, as the page has them, and the main area's views. */
  const TABS = ['nuclide', 'levels', 'radiation', 'datasets', 'inventory', 'about'];
  const VIEWS = ['chart', 'chain', 'lines'];

  /* ---------------------------------------------------------------------
     State
     --------------------------------------------------------------------- */
  const state = {
    releases: [],          // built-in, newest first
    stored: [],            // remembered opened databases: {key, label, names, size, opened}
    transient: null,       // one opened in this visit that the browser would not keep: {key, label, src} (ensdf-menu.js)
    archive: null,        // the NNDC archive: {page, base, releases: [{id, label, files, parts?, missing?}]}
    source: null,          // {key, label, kind, summary, detail(a)}
    idx: null,
    details: new Map(),    // a -> detail, for the current source
    sel: null,             // {z, a, k}
    root: null,            // start of the chain on show
    chain: null,
    view: 'chart',
    tab: 'nuclide',
    colour: 'halflife',
    chainOpt: { minBranch: 0, life: 'iso', overlay: true, dir: 'down', style: 'grid' },   // dir: 'down' to the daughters, 'up' to the parents; style: how the chain is drawn, 'grid' (Z across, A down) or 'series' (circles as rdc.html draws them)
    inv: { from: 0, end: 0, unit: 'y', qty: 'Bq', sum: false, xLog: true, yLog: true, for: '', cursor: null, at: null },   // sum: an energy integrated over time; cursor: the drawn time the table shows; at: a time typed in its place, in the span's unit
    inventories: {},       // chain start key ('up:' first for the parents) -> {member key: [value, unit]}
    /* The By energy view: g gamma rays or a alpha particles; the energies as typed; how far off a line may
       be, keV; the least intensity, % of decays; the least half-life (an id of ensdf-ui-find.js's LIVES);
       the column the list is ordered by, and whether that order is turned round. */
    lines: { kind: 'g', text: '', tol: 1, minI: 0, life: 'any', by: 'intensity', rev: false },
    pick: null,            // nuclides picked out on the chart, the rest drawn faint: {ids: Set of z * 1000 + a, text}
    legend: { open: null, held: [] },   // open: the legend unfolded, or null for by the room there is; held: the classes kept picked out
    levelsAll: false,
    radSort: 'energy',
    radAll: false,
    panelWidth: null,
    dbKey: '',
    loading: false,
  };

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        colour: state.colour, chainOpt: state.chainOpt, tab: state.tab, view: state.view, panelWidth: state.panelWidth,
        dbKey: state.dbKey, sel: state.sel, radSort: state.radSort, lines: state.lines, legendOpen: state.legend.open,
        inv: { from: state.inv.from, end: state.inv.end, unit: state.inv.unit, qty: state.inv.qty, sum: state.inv.sum, xLog: state.inv.xLog, yLog: state.inv.yLog, for: state.inv.for },
        inventories: Object.fromEntries(Object.entries(state.inventories).slice(-20)),
      }));
    } catch (e) { /* storage unavailable */ }
  }

  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!s) return null;
      if (C.COLOUR_MODES[s.colour]) state.colour = s.colour;
      if (s.chainOpt && typeof s.chainOpt === 'object') {
        if (Number.isFinite(s.chainOpt.minBranch)) state.chainOpt.minBranch = s.chainOpt.minBranch;
        if (typeof s.chainOpt.life === 'string') state.chainOpt.life = s.chainOpt.life;
        if (typeof s.chainOpt.overlay === 'boolean') state.chainOpt.overlay = s.chainOpt.overlay;
        if (s.chainOpt.dir === 'up' || s.chainOpt.dir === 'down') state.chainOpt.dir = s.chainOpt.dir;
        if (s.chainOpt.style === 'grid' || s.chainOpt.style === 'series') state.chainOpt.style = s.chainOpt.style;
      }
      if (TABS.includes(s.tab)) state.tab = s.tab;
      if (s.inv && typeof s.inv === 'object') {
        if (s.inv.end > 0) state.inv.end = s.inv.end;
        if (s.inv.from > 0) state.inv.from = s.inv.from;
        if (['s', 'min', 'h', 'd', 'y'].includes(s.inv.unit)) state.inv.unit = s.inv.unit;
        if (typeof s.inv.qty === 'string') state.inv.qty = s.inv.qty;
        if (typeof s.inv.sum === 'boolean') state.inv.sum = s.inv.sum;
        if (typeof s.inv.xLog === 'boolean') state.inv.xLog = s.inv.xLog;
        if (typeof s.inv.yLog === 'boolean') state.inv.yLog = s.inv.yLog;
        if (typeof s.inv.for === 'string') state.inv.for = s.inv.for;
      }
      if (s.inventories && typeof s.inventories === 'object') {
        for (const [k, v] of Object.entries(s.inventories)) {
          if (!/^(up:)?\d+,\d+,\d+$/.test(k) || !v || typeof v !== 'object') continue;
          const clean = {};
          for (const [mk, e] of Object.entries(v)) if (/^\d+,\d+,\d+$/.test(mk) && Array.isArray(e) && Number.isFinite(+e[0]) && ['Bq', 'mol', 'g'].includes(e[1])) clean[mk] = [+e[0], e[1]];
          state.inventories[k] = clean;
        }
      }
      if (VIEWS.includes(s.view)) state.view = s.view;
      if (s.lines && typeof s.lines === 'object') {
        const L = state.lines;
        if (s.lines.kind === 'a' || s.lines.kind === 'g') L.kind = s.lines.kind;
        if (typeof s.lines.text === 'string') L.text = s.lines.text.slice(0, 200);
        if (s.lines.tol >= 0 && Number.isFinite(s.lines.tol)) L.tol = s.lines.tol;
        if (s.lines.minI >= 0 && Number.isFinite(s.lines.minI)) L.minI = s.lines.minI;
        if (typeof s.lines.life === 'string') L.life = s.lines.life;
        if (['intensity', 'energy', 'name', 'life'].includes(s.lines.by)) L.by = s.lines.by;
        L.rev = s.lines.rev === true;
      }
      if (typeof s.legendOpen === 'boolean') state.legend.open = s.legendOpen;
      if (Number.isFinite(s.panelWidth)) state.panelWidth = s.panelWidth;
      if (typeof s.dbKey === 'string') state.dbKey = s.dbKey;
      if (s.radSort === 'intensity') state.radSort = 'intensity';
      return s;
    } catch (e) { return null; }
  }

  /* ---------------------------------------------------------------------
     Names and values as markup
     --------------------------------------------------------------------- */
  function nameHtml(z, a, k, nuc) {
    const n = C.name(z, a, k, nuc);
    return n.mass ? `<sup>${esc(n.mass)}</sup>${esc(n.sym)}` : esc(n.sym);
  }

  function nucLink(z, a, k) {
    const nuc = state.idx.get(z, a);
    if (!nuc) return `<span class="nz-missing" title="Not in this database">${nameHtml(z, a, 0, null)}</span>`;
    return `<a href="#${esc(C.name(z, a, k, nuc).key)}" class="nz-nuc" data-on-click="nz:go" data-z="${z}" data-a="${a}" data-k="${k}">${nameHtml(z, a, k, nuc)}</a>`;
  }

  /*
    Superscript characters (β⁻, ×10⁻⁵, ¹⁴C) come from ensdf-core as Unicode
    so they work on a canvas and in a title. In markup they are set as <sup>
    (why, ensdf-core.js's supRuns() says); in what is built without markup,
    by KVOT_ENSDF_DOM.supNodes().
  */
  const supHtml = (text) => C.supRuns(text).map((r) => (r.sup ? `<sup>${esc(r.t)}</sup>` : esc(r.t))).join('');
  /* A state's decay modes as the file states them: "α 100 %", "β⁻ ≈ 0.1 %", "ε ?". */
  const statedModes = (st) => (st.dm || []).map((dm) => { const m = C.modeStated(dm); return `${m.mode} ${m.value === '?' ? '?' : (m.rel ? m.rel + ' ' : '') + m.value + ' %'}`; });

  /* A member of a chain by name, as C.name() gives it: its key, its text. */
  const nameOf = (n) => C.name(n.z, n.a, n.k, n.nuc);

  function fmtDate(yyyymm) {
    if (!/^\d{6}$/.test(yyyymm || '')) return yyyymm || '';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const m = +yyyymm.slice(4, 6);
    return m >= 1 && m <= 12 ? `${months[m - 1]} ${yyyymm.slice(0, 4)}` : yyyymm.slice(0, 4);
  }

  /* ---------------------------------------------------------------------
     The chain: the setting it is built by, and its members
     --------------------------------------------------------------------- */
  /* How long a member must live to be drawn in a chain: one of the settings
     ensdf-core.js keeps for every page that draws one, as chosen here. */
  function lifeOption() {
    return C.LIFE_OPTIONS.find((o) => o.id === state.chainOpt.life) || C.LIFE_OPTIONS.find((o) => o.id === C.DEFAULT_LIFE);
  }

  /* The members of a chain in the order its tables list them: nearest the start first, then heaviest. */
  function chainRows(ch) {
    return ch.nodes.filter((n) => n.kind !== 'fission').sort((p, q) => (p.depth - q.depth) || (q.a - p.a) || (q.z - p.z));
  }

  /* ---------------------------------------------------------------------
     The hover card
     --------------------------------------------------------------------- */
  const tip = () => $('nzTip');
  function showTip(content, x, y) {
    const t = tip();
    t.replaceChildren(content);
    t.hidden = false;
    const r = t.getBoundingClientRect();
    let left = x + 14, top = y + 16;
    if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
    if (top + r.height > window.innerHeight - 8) top = y - r.height - 12;
    t.style.left = `${Math.max(8, left)}px`;
    t.style.top = `${Math.max(8, top)}px`;
  }
  function hideTip() { tip().hidden = true; }

  /* ---------------------------------------------------------------------
     Files saved
     --------------------------------------------------------------------- */
  function download(name, blobOrText, type) {
    const blob = blobOrText instanceof Blob ? blobOrText : new Blob([blobOrText], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const cell = (v) => kvotCsvCell(v === undefined || v === null ? '' : String(v));

  /*
    An SVG drawing saved as a PNG at twice its size, drawn into a canvas
    from its file: `name` is the file's, and `where` and `what` name it in
    the report of a failure.
  */
  function savePng(svgText, w, h, name, where, what) {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = w * 2; c.height = h * 2;
      const g = c.getContext('2d');
      g.scale(2, 2);
      g.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      c.toBlob((b) => download(name, b), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); reportFailure(where, new Error(`the ${what} could not be turned into an image`), { userMessage: 'The PNG could not be made.' }); };
    img.src = url;
  }

  // What the files after this one use of it.
  Object.assign(ui, {
    $, esc, state, TABS, VIEWS, saveState, loadState, nameHtml, nucLink, supHtml, statedModes, nameOf, fmtDate, lifeOption, chainRows, showTip, hideTip, download, cell, savePng,
  });
}(EnsdfUI));
