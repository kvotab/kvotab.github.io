/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: WHAT THE TABS SHARE

   The page's state and how it is kept, numbers and formulas as the page
   prints them, typed fields, the waters and the compiled dataset the tabs
   calculate with, long calculations off the page's thread, charts in the
   page's colours, and files written. No tab of its own: each of those is in
   the file named after it (sf-ui-summary.js, …), which adds its drawing to
   SFUI.TABS and is started by sf-ui.js.

   One global, SFUI.
   ========================================================================== */
/* global SFModel, SFData, SFNumber, SFChem, SFCase, SFResults, SFJobs, SFIO, SFTable, Plotly, KvotInfo, XlsxWriter, JSZip, registerActions, reportFailure */
window.SFUI = (function () {
  'use strict';

  const BUILD = '2026-12-23';
  const STORAGE_KEY = 'kvot-sf-v1';
  const TABLE_KEY = 'kvot-sf-table-v1';
  const WORKER_URL = './simplefunctions/js/sf-worker.js?v=20261223';

  const $ = (id) => document.getElementById(id);
  const { esc } = SFChem;
  const count = (n) => n.toLocaleString('en');
  const many = (n, one, more) => `${count(n)} ${n === 1 ? one : more || `${one}s`}`;

  /* ---------------------------------------------------------------------
     The state

     VIEWS is what each tab shows and how: a list is what a value may be, its
     first the one it starts with. A control in the page that says
     data-view="dist.kind" sets it (sf:view) and the tab is drawn again.
     --------------------------------------------------------------------- */
  const VIEWS = {
    summary: { show: ['table', 'chart'], set: ['3', '7', 'all', 'own'], own: '10, 50, 90', as: ['log', 'value'], limits: false, sort: '', down: false },
    dist: { show: ['one', 'all'], kind: ['hist', 'cdf', 'ccdf'], phase: true, fit: false, others: true, width: ['0.1', '0.05', '0.2', '0.5'] },
    sens: { show: ['one', 'all', 'between'], top: ['12', '25', 'all'], input: '', pair: '' },
    sweep: { show: ['one', 'all', 'species', 'map'], v: 'pH', from: '', to: '', v2: 'HCO3', from2: '', to2: '', band: false, amount: ['share', 'log'] },
    compare: { other: '', show: ['table', 'chart'] },
    samples: { as: ['value', 'log'], solids: false, sort: '', down: false },
    table: { show: ['waters', 'chart'], x: 'pH', y: 'HCO3', sort: '', down: false },
    output: { decimal: ['point', 'comma'] },
  };
  const startView = (rules) => Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  function readView(rules, from) {
    const out = startView(rules);
    if (from && typeof from === 'object') {
      for (const [k, v] of Object.entries(rules)) {
        const x = from[k];
        if (Array.isArray(v) ? v.includes(x) : typeof x === typeof v && (typeof x !== 'string' || x.length <= 200)) out[k] = x;
      }
    }
    return out;
  }

  const state = {
    data: SFData.clone(SFData.SRSITE),
    options: { ...SFCase.OPTIONS },
    run: { ...SFCase.RUN },
    units: 'molkg',
    addMg: true,
    example: '',
    table: null,            // {name, sheet, notes, left, waters, use, opened}
    use: null,              // which waters of the example are drawn from, as kept: read back with it
    own: '',                // the name of the table, where it is the user's own
    tab: 'summary',
    sideWidth: null,
    side: false,            // the settings unfolded, in a narrow window
    sections: {},
    el: 'U',                // the element looked at, the same on every tab
    dataEl: 'U',            // that of the Data tab, or 'major'
    water: { row: 1, edits: {}, realisation: 0 },
    view: Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, startView(v)])),
    refUnits: 'auto',
    // From here on not kept between visits.
    result: null,           // the run shown: {res, summary, plan, waters, cfg, options, table, notes, edits, addMg, key, made, seconds}
    kept: [],               // runs kept to lay beside it (SFResults.keep)
    ref: null,              // {name, format, data, unit}
    running: null,          // the calculation under way: {what, stop, done}
  };

  let saving = 0;
  /** The state kept in this browser, soon: a change of several values is written once. */
  function saveState() {
    if (!saving) saving = setTimeout(saveNow, 150);
  }
  function saveNow() {
    clearTimeout(saving);
    saving = 0;
    try {
      const { options, run, units, addMg, example, own, table, tab, sideWidth, side, sections, el, dataEl, water, view, refUnits } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        options, run, units, addMg, example, own, tab, sideWidth, side, sections, el, dataEl, view, refUnits,
        use: example && table ? table.use : null,
        water: { row: water.row, edits: water.edits },
        data: SFCase.diff(state.data) ? state.data : null,
      }));
    } catch (e) { /* storage unavailable or full: nothing is kept */ }
  }

  /** What was kept, read back: whether there was anything. */
  function loadState() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { /* nothing that can be read */ }
    if (!s || typeof s !== 'object') return false;
    state.options = SFCase.options(s.options);
    state.run = SFCase.run(s.run);
    if (s.units === 'molm3') state.units = 'molm3';
    if (s.addMg === false) state.addMg = false;
    if (typeof s.example === 'string') state.example = s.example;
    state.use = s.use;
    if (typeof s.own === 'string') state.own = s.own.slice(0, 200);
    if (typeof s.tab === 'string') state.tab = s.tab;
    if (Number.isFinite(s.sideWidth)) state.sideWidth = s.sideWidth;
    state.side = !!s.side;
    if (s.sections && typeof s.sections === 'object') state.sections = s.sections;
    if (typeof s.el === 'string') state.el = s.el;
    if (typeof s.dataEl === 'string') state.dataEl = s.dataEl;
    if (['auto', 'molkg', 'molm3'].includes(s.refUnits)) state.refUnits = s.refUnits;
    if (s.view && typeof s.view === 'object') for (const [k, rules] of Object.entries(VIEWS)) state.view[k] = readView(rules, s.view[k]);
    if (s.water && typeof s.water === 'object') {
      state.water.row = Number.isInteger(s.water.row) && s.water.row > 0 ? s.water.row : 1;
      for (const k of SFCase.NUMBERS) if (s.water.edits && Number.isFinite(s.water.edits[k])) state.water.edits[k] = s.water.edits[k];
    }
    if (s.data) { const d = SFCase.cleanData(s.data); if (d) state.data = d; }
    return true;
  }

  /* ---------------------------------------------------------------------
     Numbers and formulas as the page prints them
     --------------------------------------------------------------------- */
  const minus = (s) => s.replace('-', '−');
  /** log10 of a solubility: two decimals, a real minus. */
  const logText = (x, digits = 2) => (Number.isFinite(x) ? minus(x.toFixed(digits)) : '–');
  const signed = (x, digits = 2) => (Number.isFinite(x) ? `${x > 0 ? '+' : ''}${minus(x.toFixed(digits))}`.replace(/^\+(0(\.0+)?)$/, '$1').replace(/^−(0(\.0+)?)$/, '$1') : '–');
  /** A share as %, nothing said to be none or all that is not. */
  function percent(share) {
    if (!Number.isFinite(share)) return '–';
    if (share <= 0) return '0';
    if (share >= 1) return '100';
    const p = 100 * share;
    if (p < 0.1) return '<0.1';
    if (p > 99.9) return '>99.9';
    return p < 1 || p > 99 ? p.toFixed(1) : p.toFixed(0);
  }
  const perKg = () => state.units !== 'molm3';
  const unitText = () => (perKg() ? 'mol/kg' : 'mol/m³');
  const scale = () => (perKg() ? 1 : 1000);
  const shift = () => (perKg() ? 0 : 3);
  /** A solubility given as its log10 in mol/kg, printed in the units chosen: as the number or as its log10. */
  const solubility = (logS, as = 'value') => (as === 'log' ? logText(logS + shift()) : SFNumber.html(10 ** (logS + shift()), 3, true));

  /** What a property of the water is called: [as markup, as plain text, unit]. */
  const WORDS = {
    pH: ['pH', 'pH', ''], I: ['Ionic strength', 'Ionic strength', 'mol/kg'], HCO3: ['free HCO<sub>3</sub><sup>−</sup>', 'free HCO3-', 'mol/kg'],
    SO4: ['SO<sub>4</sub> total', 'SO4 total', 'mol/kg'], Cl: ['Cl total', 'Cl total', 'mol/kg'], Ca: ['Ca total', 'Ca total', 'mol/kg'],
    Mg: ['Mg total', 'Mg total', 'mol/kg'], Na: ['Na total', 'Na total', 'mol/kg'], K: ['K total', 'K total', 'mol/kg'],
    Si: ['Si total', 'Si total', 'mol/kg'], Eh: ['Eh', 'Eh', 'mV'], Fe: ['Fe total', 'Fe total', 'mol/kg'],
  };
  const wordOf = (key) => (WORDS[key] || [key])[0];
  /** The same for the choices of a select, which take no markup: with the small digits there are. */
  const choiceOf = (key) => WORDS[key][1].split(' ').map(SFChem.unicode).join(' ');
  /** An axis over a property: log10 of a concentration, the thing itself otherwise. */
  const axisOf = (key) => (SFResults.isLog(key) ? `log<sub>10</sub> ${wordOf(key)}, mol/kg` : `${wordOf(key)}${WORDS[key] && WORDS[key][2] ? `, ${WORDS[key][2]}` : ''}`);

  /** What a water is called: its name, or its place. */
  const waterName = (w, i) => (w && w.id ? w.id : `water ${i + 1}`);

  /* ---------------------------------------------------------------------
     The dataset, compiled, and the waters
     --------------------------------------------------------------------- */
  function modelOptions(o = state.options) {
    const { version, reactionTerms, polyStoichiometry, singleRaOH, analogueDraws, limit } = o;
    return { version, reactionTerms, polyStoichiometry, singleRaOH, analogueDraws, limit, ehFactor: o.ehExact ? 0.05916 : 0.059 };
  }

  let dataAt = 0;                       // how often the dataset has changed
  const made = { key: '', plan: null, error: '' };
  const changed = { at: -1, list: [] };
  /** Told whenever state.data is given other values: the compiled dataset and the list of edits are made anew. */
  function dataChanged() { dataAt++; }
  /** Where the dataset differs from SR-Site's (SFCase.changes). */
  function edits() {
    if (changed.at !== dataAt) { changed.at = dataAt; changed.list = SFCase.changes(state.data); }
    return changed.list;
  }
  /** The dataset compiled with the options, or null where it cannot be (planError says why). */
  function plan() {
    const key = `${dataAt} ${JSON.stringify(modelOptions())}`;
    if (made.key !== key) {
      made.key = key;
      made.plan = null;
      made.error = '';
      try {
        made.plan = SFModel.compile(state.data, modelOptions());
        const bad = made.plan.issues.find((i) => i.severity === 'error');
        if (bad) made.error = `${bad.where}: ${bad.message}`;
      } catch (e) { made.error = e.message; }
    }
    return made.plan;
  }
  const planError = () => { plan(); return made.error; };

  let tableAt = 0;
  const used = { key: '', waters: [] };
  /** Told whenever state.table, or which of its waters are used, is another. */
  function tableChanged() { tableAt++; }
  /** What tells one table, with its choice of waters, from another in this visit. */
  const tableKey = () => String(tableAt);

  /**
   * Whether a water is one of those drawn from. `use` is {domain, text,
   * range}: a group, words in its name, and the range the tool is meant for.
   */
  function isUsed(use, w) {
    if (!use) return true;
    if (use.domain && (w.domain || '') !== use.domain) return false;
    if (use.text && !`${w.id || ''} ${w.domain || ''}`.toLowerCase().includes(use.text.toLowerCase())) return false;
    if (use.range && !(w.I <= 0.2 && w.pH > 6 && w.pH < 11)) return false;
    return true;
  }
  /** The waters calculated with, Mg added to Ca where it is to be; `at` is a water's place in the table. */
  function waters() {
    const key = `${tableAt} ${state.addMg}`;
    if (used.key !== key) {
      used.key = key;
      const { table } = state;
      used.waters = !table ? [] : table.waters.map((w, at) => ({ ...w, Ca: state.addMg && w.Mg > 0 ? w.Ca + w.Mg : w.Ca, at })).filter((w) => isUsed(table.use, w));
    }
    return used.waters;
  }

  /** What a run would be made from as things stand, in the shape of a run: for its settings, and to tell whether the one shown is still true. */
  function asSet() {
    return { cfg: { ...state.run }, options: modelOptions(), waters: waters(), table: state.table ? state.table.name : '', addMg: state.addMg, edits: edits() };
  }
  /** All that the numbers of a run hang on, as one text. */
  function keyNow() {
    const { limit, ...o } = modelOptions();
    const r = state.run;
    const run = { n: r.n, seed: r.seed, lhs: r.lhs, varyTD: r.varyTD, draw: r.draw, fixed: r.draw === 'fixed' ? r.fixedWater : 0 };
    return JSON.stringify([o, run, tableAt, state.addMg, edits()]);
  }
  /** Whether the run shown was made with other settings than those the panel has. */
  const isStale = () => !!state.result && state.result.key !== keyNow();

  /* ---------------------------------------------------------------------
     A long calculation, off the page's thread where that can be had
     --------------------------------------------------------------------- */
  let noWorker = false;
  /**
   * A job of sf-jobs.js: {promise, stop()}. The promise fails with the
   * message 'stopped' when it is stopped. Where no worker can be started --
   * under file://, or where its script did not come -- the page does the job
   * itself, a slice at a time.
   */
  function job(kind, input, onProgress = () => {}) {
    let stop = () => {};
    const promise = new Promise((resolve, reject) => {
      const here = () => {
        let going = true;
        stop = () => { going = false; reject(new Error('stopped')); };
        const channel = new MessageChannel();
        let work;
        try { work = SFJobs.start(kind, input); } catch (e) { reject(e); return; }
        channel.port1.onmessage = () => {
          if (!going) return;
          try {
            const done = work.step(24);
            onProgress(work.done, work.total);
            if (done) resolve(work.result()); else channel.port2.postMessage(0);
          } catch (e) { reject(e); }
        };
        channel.port2.postMessage(0);
      };
      if (noWorker) { here(); return; }
      let worker;
      try { worker = new Worker(WORKER_URL); } catch (e) { noWorker = true; here(); return; }
      let over = false;
      const end = (f, x) => { if (over) return; over = true; worker.terminate(); f(x); };
      stop = () => end(reject, new Error('stopped'));
      worker.onmessage = (ev) => {
        const m = ev.data || {};
        if (over) return;
        if (m.type === 'progress') onProgress(m.done, m.total);
        else if (m.type === 'done') end(resolve, m.result);
        else if (m.type === 'error') end(reject, new Error(m.message));
      };
      worker.onerror = (ev) => {
        // Its script did not load. A stopped worker can send one of these late: that is nothing.
        ev.preventDefault();
        if (over) return;
        over = true;
        worker.terminate();
        noWorker = true;
        here();
      };
      worker.postMessage({ kind, input });
    });
    return { promise, stop: () => stop() };
  }

  /** A calculation shown while it is done: Run gives way to Stop, a bar goes along, and one runs at a time. */
  async function work(what, kind, input) {
    if (state.running) throw new Error('stopped');
    const bar = $('sfProgressBar');
    const j = job(kind, input, (done, total) => { bar.style.width = `${(100 * done / total).toFixed(1)}%`; });
    let over;
    state.running = { what, stop: j.stop, done: new Promise((go) => { over = go; }) };
    bar.style.width = '0';
    running(true);
    status(`${what}…`);
    try { return await j.promise; } finally { state.running = null; running(false); over(); }
  }
  function running(on) {
    $('sfProgress').hidden = !on;
    $('sfRun').hidden = on;
    $('sfStop').hidden = !on;
    document.querySelectorAll('[data-idle]').forEach((b) => { b.disabled = on; });
    // An empty tab does not ask for a run that is being done.
    if (!state.result) draw();
  }

  /* ---------------------------------------------------------------------
     What is said, under the buttons
     --------------------------------------------------------------------- */
  function status(text, tone = '') {
    const el = $('sfStatus');
    el.innerHTML = SFChem.prose(text);
    el.className = `sf-status${tone ? ` ${tone}` : ''}`;
  }
  /** Why something that was opened or pasted is not there: `what` is its name. */
  function notRead(what, e) {
    if (e.message === 'stopped') status(`${what} was not read: it was stopped.`, 'warn');
    else status(`${what} could not be read: ${e.message}.`.replace(/\.\.$/, '.'), 'error');
  }

  /* ---------------------------------------------------------------------
     Typed fields

     What is typed stays in the field. Where it is no number the field is
     marked and the reason stands beside it until it is put right; what is
     calculated goes on from the last value that was one.
     --------------------------------------------------------------------- */
  let named = 0;
  function why(field, text) {
    const box = field.closest('.sf-row, .sf-field, td, th') || field.parentElement;
    let said = box.querySelector(':scope > .sf-why');
    if (!text) {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
      if (said) said.remove();
      return;
    }
    if (!said) {
      said = document.createElement('span');
      said.className = 'sf-why';
      said.id = `${field.id || `sfField${++named}`}-why`;
      said.setAttribute('role', 'alert');
      box.append(said);
    }
    said.textContent = text;
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', said.id);
  }

  /**
   * The number a field holds, or undefined, the reason said beside it.
   * `rule`: {least, most, above, whole, empty}; `empty` is what an empty
   * field stands for, where it may be empty.
   */
  function numberIn(field, rule = {}) {
    if (rule.whole) {
      const got = SFNumber.readCount(field.value, rule.least, rule.most);
      why(field, got.state === 'number' ? '' : got.why);
      return got.value;
    }
    const got = SFNumber.read(field.value);
    if (got.state === 'empty' && 'empty' in rule) { why(field, ''); return rule.empty; }
    let bad = got.state === 'empty' ? 'Type a number.' : got.state !== 'number' ? `“${field.value.trim()}” is not a number.` : '';
    const { least = -Infinity, most = Infinity, above = -Infinity } = rule;
    if (!bad && !(got.value > above && got.value >= least && got.value <= most)) {
      const print = (x) => (Number.isInteger(x) && Math.abs(x) >= 1000 ? count(x).replace('-', '−') : SFNumber.print(x));
      const low = Number.isFinite(above) ? `above ${print(above)}` : Number.isFinite(least) ? `not below ${print(least)}` : '';
      const high = Number.isFinite(most) ? `not above ${print(most)}` : '';
      bad = `Type a number ${Number.isFinite(least) && Number.isFinite(most) ? `from ${print(least)} to ${print(most)}` : [low, high].filter(Boolean).join(' and ')}.`;
    }
    why(field, bad);
    return bad ? undefined : got.value;
  }
  /** A value put in a field, unless somebody is in it or what is typed there already is that value. */
  function put(field, value) {
    const text = typeof value === 'number' ? SFNumber.write(value) : String(value);
    if (document.activeElement === field) return;
    const got = SFNumber.read(field.value);
    if (typeof value === 'number' && got.state === 'number' && got.value === value) { why(field, ''); return; }
    field.value = text;
    why(field, '');
  }

  /* ---------------------------------------------------------------------
     Drawing

     SFUI.TABS[name] = {draw, needsRun, ofRun}: a tab that needs a run says
     so while there is none; one that is of a run, or needs it, has the strip
     over it when the run is of other settings than those the panel has.

     A tab is drawn when it is shown and when what it shows changes. While a
     button is held down nothing is drawn: what is pressed has to be there
     still when it is let go, or the press is lost. Letting go is not always
     told: the browser's own menu, at a right click, keeps it to itself, and
     so does another window.
     --------------------------------------------------------------------- */
  const TABS = {};
  let held = false, letting = 0, waiting = false, frame = 0;
  document.addEventListener('pointerdown', () => { clearTimeout(letting); held = true; }, true);
  // After the click that follows the release; a press that comes before it, as the second of a double click may, is held in its turn.
  const letGo = () => { clearTimeout(letting); letting = setTimeout(() => { held = false; if (waiting) { waiting = false; draw(); } }, 0); };
  for (const type of ['pointerup', 'pointercancel', 'contextmenu']) document.addEventListener(type, letGo, true);
  window.addEventListener('blur', letGo);
  /** The open tab drawn again, once however many ask for it. */
  function draw() {
    if (held) { waiting = true; return; }
    if (frame) return;
    // Not a frame of the screen's: a window that is not seen has none.
    frame = setTimeout(() => { frame = 0; drawNow(); }, 0);
  }
  function drawNow() {
    const pane = $(`pane-${state.tab}`);
    const tab = TABS[state.tab];
    drawStale();
    if (!tab || !pane) return;
    const none = !!tab.needsRun && !state.result;
    pane.classList.toggle('is-empty', none);
    pane.classList.toggle('is-running', none && !!state.running);
    if (none) return;
    const focus = document.activeElement && pane.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    try { tab.draw(); } catch (e) {
      if (typeof reportFailure === 'function') reportFailure(`sf:draw:${state.tab}`, e);
      status(`This tab could not be drawn: ${e.message}`, 'error');
    }
    // What had the keyboard and was drawn anew has it again.
    if (focus && !pane.contains(document.activeElement)) {
      const again = pane.querySelector(`[data-key="${CSS.escape(focus)}"]`);
      if (again) again.focus({ preventScroll: true });
    }
    KvotInfo.mount(pane);
  }

  /** The strip over the results that says they are of other settings than those the panel has, and which. */
  function drawStale() {
    const strip = $('sfStale');
    const tab = TABS[state.tab];
    const stale = !!tab && !!(tab.needsRun || tab.ofRun) && isStale();
    strip.hidden = !stale;
    if (!stale) return;
    const named = SFResults.differences(state.result, asSet()).map(([what]) => what);
    if (!named.length) named.push('the groundwater');
    $('sfStaleText').innerHTML = `Changed since this run: ${SFChem.prose(named.slice(0, 4).join(', '))}${named.length > 4 ? ` and ${named.length - 4} more` : ''}.`;
  }

  /* ---------------------------------------------------------------------
     Colours and charts

     A solid has the colour of its place in its element, the same on every
     tab. The order is one in which neighbours are told apart by those who
     see colours differently too; a name stands beside every colour.
     --------------------------------------------------------------------- */
  const LIGHT = {
    dark: false, paper: '#ffffff', text: '#161b22', muted: '#5d6773', grid: '#e6e9ed', line: '#848e9a', surface: '#f2f4f6',
    run: '#a8473a', water: '#257de0', constants: '#f47230', both: '#6f7a86', kept: ['#257de0', '#00b894', '#6a4ce2'],
    solids: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
    blue: ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'], middle: '#efefef', red: '#ec4647',
  };
  const DARK = {
    dark: true, paper: '#0d1015', text: '#e4e8ec', muted: '#949ea9', grid: '#232a33', line: '#6f7a86', surface: '#151a20',
    run: '#c0604c', water: '#338ced', constants: '#e76624', both: '#949ea9', kept: ['#338ced', '#00a888', '#9887ef'],
    solids: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
    blue: ['#0e3d7e', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd'], middle: '#383838', red: '#eb6263',
  };
  const colours = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? DARK : LIGHT);
  const solidColour = (k, c = colours()) => c.solids[k] || c.muted;
  /** The colour of a correlation, red above nought and blue below it, grey where there is none, and the ink that is read on it. */
  function heat(rho, c = colours()) {
    const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const from = parts(c.middle), to = parts(rho < 0 ? c.water : c.red);
    const a = Math.min(1, Math.abs(rho) || 0);
    const mix = from.map((x, i) => Math.round(x + (to[i] - x) * a));
    const light = mix.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return { back: `rgb(${mix.join()})`, ink: 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2] > 0.179 ? '#0b0e13' : '#ffffff' };
  }

  const FONT = "'IBM Plex Sans', system-ui, sans-serif";
  const coarse = () => window.matchMedia('(pointer: coarse)').matches;
  /** What every chart has: the page's type and lines, no more than an axis needs. */
  function dressed(layout, c) {
    const axis = { gridcolor: c.grid, linecolor: c.line, zerolinecolor: c.grid, tickcolor: c.line, ticks: 'outside', ticklen: 4, automargin: true, zeroline: false, tickfont: { size: 11, color: c.muted }, fixedrange: coarse() };
    const out = {
      paper_bgcolor: c.paper, plot_bgcolor: c.paper, font: { family: FONT, size: 12, color: c.text },
      margin: { l: 58, r: 16, t: 12, b: 44 }, showlegend: false, hoverlabel: { bgcolor: c.surface, bordercolor: c.line, font: { family: FONT, size: 12, color: c.text } },
      legend: { orientation: 'h', x: 0, y: 1, yanchor: 'bottom', font: { size: 12, color: c.text }, bgcolor: 'rgba(0,0,0,0)' }, separators: '.,',
      ...layout,
    };
    for (const k of Object.keys(out)) if (/^[xy]axis\d*$/.test(k)) out[k] = { ...axis, ...out[k], title: typeof out[k].title === 'string' ? { text: out[k].title, font: { size: 12, color: c.text }, standoff: 8 } : out[k].title };
    return out;
  }
  const charts = new Map();             // id -> {build, name}
  /**
   * A chart: `build(colours, forFile)` gives {data, layout}. It is one
   * picture to a screen reader, called `label`; `name` is that of its files,
   * which are drawn in the light colours whatever the page has, and with
   * the names the page has beside the chart in the picture.
   */
  function chart(id, build, { label = '', name = 'chart' } = {}) {
    const host = $(id);
    host.hidden = false;
    host.setAttribute('role', 'img');
    host.setAttribute('aria-label', label);
    charts.set(id, { build, name });
    if (typeof Plotly === 'undefined') {
      host.innerHTML = '<p class="sf-empty">The charts are drawn by Plotly, which could not be loaded. The tables and the files do without it.</p>';
      return null;
    }
    const c = colours();
    const { data, layout } = build(c);
    Plotly.react(host, data, dressed(layout, c), { displayModeBar: false, doubleClick: 'reset', responsive: false });
    return host;
  }
  function noChart(id) { $(id).hidden = true; charts.delete(id); }
  function resizeCharts() {
    if (typeof Plotly === 'undefined') return;
    document.querySelectorAll('.sf-pane:not([hidden]) .plot:not([hidden])').forEach((d) => { if (d.data) Plotly.Plots.resize(d); });
  }
  /** A chart as a file, svg or png, in the light colours and as large as it is seen, or a little larger. */
  async function saveChart(id, format) {
    const it = charts.get(id);
    if (!it || typeof Plotly === 'undefined') { status('There is no chart to save.', 'warn'); return; }
    const { data, layout } = it.build(LIGHT, true);
    const box = $(id).getBoundingClientRect();
    const size = { width: Math.max(700, Math.round(box.width)), height: Math.max(400, Math.round(box.height)) };
    const url = await Plotly.toImage({ data, layout: { ...dressed(layout, LIGHT), ...size } }, { format, ...size, scale: format === 'png' ? 3 : 1 });
    const blob = await (await fetch(url)).blob();
    save(`${it.name}.${format}`, blob);
    status(`${it.name}.${format} written.`, 'ok');
  }

  /* ---------------------------------------------------------------------
     Files and the clipboard
     --------------------------------------------------------------------- */
  function save(name, content, type = 'text/plain') {
    const blob = content instanceof Blob ? content : new Blob(Array.isArray(content) ? content : [content], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  /** A row as a line of a CSV file: with a decimal comma where that is chosen, semicolons between the cells then. */
  function csvLine(row) {
    if (state.view.output.decimal !== 'comma') return row.map(SFIO.csvCell).join(',');
    return row.map((v) => (typeof v === 'number' ? SFIO.csvCell(v).replace('.', ',') : SFIO.csvCell(v))).join(';');
  }
  /** Rows as a CSV file. */
  function saveCsv(name, rows) {
    save(name, `${rows.map(csvLine).join('\n')}\n`, 'text/csv');
    status(`${name} written.`, 'ok');
  }
  /**
   * A long file from its pieces, made some at a time so that the page answers
   * meanwhile. `what` is what it holds, in words, for the line that says it is
   * being written.
   */
  async function savePieces(name, pieces, type, what) {
    const out = [];
    let t = Date.now();
    for (const piece of pieces) {
      out.push(piece);
      if (Date.now() - t < 40) continue;
      status(`Writing ${what}…`);
      await new Promise((go) => { setTimeout(go, 0); });
      t = Date.now();
    }
    save(name, out, type);
    status(`${name} written: ${what}.`, 'ok');
  }
  /**
   * A workbook of sheets, [{name, rows, widths, freezeColumns}], the first row
   * of each its header. A text that begins with "=", as a water's name in a
   * file may, is no formula: a blank stands before it.
   */
  async function saveExcel(name, sheets) {
    if (typeof XlsxWriter === 'undefined' || typeof JSZip === 'undefined') { status('The Excel writer could not be loaded. CSV does without it.', 'error'); return; }
    const x = new XlsxWriter(name);
    const bold = x.addFormat({ bold: true });
    const plain = (v) => (typeof v === 'string' && v[0] === '=' ? ` ${v}` : v);
    for (const s of sheets) {
      s.rows[0].forEach((v, c) => x.write(0, c, plain(v), bold, s.name));
      x.writeData(s.rows.slice(1).map((r) => r.map(plain)), s.name, { xlPos: 'A2' });
      (s.widths || []).forEach((w, i) => x.setColumn(i, i, w, null, {}, s.name));
      x.freezePanes(s.name, 1, s.freezeColumns || 0);
    }
    await x.saveAs(name);
    status(`${name} written.`, 'ok');
  }
  /** Rows, or a promise of them, on the clipboard, as cells to a spreadsheet. */
  async function copyRows(rows) {
    const comma = state.view.output.decimal === 'comma';
    const cell = (v) => (v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v)) ? '' : typeof v === 'number' ? (comma ? String(v).replace('.', ',') : String(v)) : String(v).replace(/[\t\n]+/g, ' '));
    const textOf = (list) => list.map((r) => r.map(cell).join('\t')).join('\n');
    const ok = await copyText(Array.isArray(rows) ? textOf(rows) : rows.then(textOf));
    status(ok ? `Copied: ${many((await rows).length - 1, 'row')}, to paste in a spreadsheet.` : 'The browser did not allow the copy.', ok ? 'ok' : 'warn');
  }
  /**
   * A text, or a promise of one, on the clipboard: whether it got there.
   * Safari lets a page write only while it answers a press, so a text that is
   * not ready by then is handed over as the promise it is.
   */
  async function copyText(text) {
    if (typeof text !== 'string' && typeof ClipboardItem === 'function' && navigator.clipboard && navigator.clipboard.write) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]);
        return true;
      } catch (e) { /* not allowed, or it takes no promise: written when it is there */ }
    }
    const ready = await text;
    try { await navigator.clipboard.writeText(ready); return true; } catch (e) { /* not allowed, or no such thing: the older way */ }
    const t = document.createElement('textarea');
    t.value = ready;
    t.className = 'sf-offscreen';
    document.body.append(t);
    t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* neither */ }
    t.remove();
    return ok;
  }

  /* ---------------------------------------------------------------------
     Pieces of a page
     --------------------------------------------------------------------- */
  /** The head of a table whose columns sort it: [{key, html, cls, title}]; a column without a key does not. */
  function head(columns, sort, down, action) {
    return `<tr>${columns.map((c) => {
      const cls = [c.cls || '', c.key && c.key === sort ? 'sorted' : ''].join(' ').trim();
      const attrs = `${cls ? ` class="${cls}"` : ''}${c.key === sort && c.key ? ` aria-sort="${down ? 'descending' : 'ascending'}"` : ''}${c.span ? ` colspan="${c.span}"` : ''}`;
      if (!c.key) return `<th scope="col"${attrs}>${c.html}</th>`;
      // The mark of the way it is sorted, beside the name and not under its unit.
      const arrow = c.key === sort ? `<span class="sf-arrow" aria-hidden="true">${down ? '▾' : '▴'}</span>` : '';
      return `<th scope="col"${attrs}><button type="button" class="sf-sort" data-on-click="${action}" data-sort="${esc(c.key)}" data-key="sort:${esc(c.key)}">${c.html.replace(/(?=<small>)|$/, arrow)}</button></th>`;
    }).join('')}</tr>`;
  }
  /** The sort a press on a heading asks for: another column, the other way, and at the third press none. */
  function nextSort(view, key, downFirst = true) {
    if (view.sort !== key) { view.sort = key; view.down = downFirst; } else if (view.down === downFirst) view.down = !downFirst; else { view.sort = ''; view.down = false; }
  }
  /** The options of a select of the elements of a dataset, the chosen one kept where it has it. */
  function fillElements(select, elements) {
    const names = elements.map((E) => E.el);
    if (select.dataset.has !== names.join()) {
      select.dataset.has = names.join();
      select.innerHTML = elements.map((E) => `<option value="${esc(E.el)}">${esc(E.el)} – ${esc(E.name)}</option>`).join('');
    }
    if (!names.includes(state.el)) state.el = names.includes('U') ? 'U' : names[0];
    select.value = state.el;
    return names.indexOf(state.el);
  }
  const swatch = (colour) => `<span class="sf-swatch" style="background:${colour}"></span>`;

  /** The pages of a long table, "‹ 1–100 of 6,916 ›". An end that is reached keeps its buttons, which do nothing there, so that the keyboard stays where it is. */
  function pager(host, page, n, size, action, what) {
    const last = Math.max(0, Math.ceil(n / size) - 1);
    const go = (to, glyph, label) => `<button type="button" class="sf-btn secondary small" data-on-click="${action}" data-page="${Math.max(0, Math.min(last, to))}" data-key="page:${label}" aria-label="${label}"${to < 0 || to > last || to === page ? ' aria-disabled="true"' : ''}>${glyph}</button>`;
    host.innerHTML = `${go(0, '«', 'First page')}${go(page - 1, '‹', 'Page before')}<span>${n ? count(page * size + 1) : 0}–${count(Math.min(n, (page + 1) * size))} of ${count(n)} ${what}</span>${go(page + 1, '›', 'Next page')}${go(last, '»', 'Last page')}`;
  }

  /* ---------------------------------------------------------------------
     The controls that say what they set

     data-view="dist.kind" on a select, a tick box, a field or a row of
     buttons (sf-seg) sets that value of state.view and draws the tab again.
     --------------------------------------------------------------------- */
  function setView(path, value) {
    const [tab, key] = path.split('.');
    state.view[tab][key] = value;
    writeViews();
    saveState();
    draw();
  }
  function writeViews() {
    document.querySelectorAll('[data-view]').forEach((el) => {
      const [tab, key] = el.dataset.view.split('.');
      const v = state.view[tab][key];
      if (el.classList.contains('sf-seg')) el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === v)));
      else if (el.type === 'checkbox') el.checked = v;
      else if (document.activeElement !== el || el.tagName === 'SELECT') el.value = v;
    });
  }

  /* ---------------------------------------------------------------------
     Export: one menu to a tab, made from the list the tab gives
     --------------------------------------------------------------------- */
  const menus = {};
  /** `items`: [{label, hint, run, id}], or null for a line between two. */
  function exports(tab, items) {
    menus[tab] = items;
    const slot = document.querySelector(`[data-export="${tab}"]`);
    const id = `sfExport-${tab}`;
    slot.innerHTML = `<button type="button" class="sf-btn secondary small sf-menu-btn" popovertarget="${id}" aria-haspopup="menu">Export</button>
      <div class="sf-menu" id="${id}" popover role="menu" aria-label="Export">${items.map((it, i) => (it
    ? `<button type="button" class="sf-menu-item" role="menuitem" data-on-click="sf:export" data-tab="${tab}" data-i="${i}" data-hint="${esc(it.hint || '')}">${esc(it.label)}</button>`
    : '<div class="sf-menu-sep" role="separator"></div>')).join('')}</div>`;
  }
  const figures = (id) => [null, { label: 'PNG picture', hint: 'the chart, light', run: () => saveChart(typeof id === 'function' ? id() : id, 'png') }, { label: 'SVG drawing', hint: 'the chart, to edit', run: () => saveChart(typeof id === 'function' ? id() : id, 'svg') }];

  registerActions({
    'sf:view': (ev, el) => {
      const seg = el.closest('.sf-seg');
      if (seg) setView(seg.dataset.view, el.dataset.value);
      else setView(el.dataset.view, el.type === 'checkbox' ? el.checked : el.value);
    },
    'sf:element': (ev, el) => { state.el = el.value; saveState(); draw(); },
    'sf:export': async (ev, el) => {
      const it = menus[el.dataset.tab][Number(el.dataset.i)];
      try { await it.run(); } catch (e) {
        if (e.message === 'stopped') { status('Another run took the place of this one: nothing was written.', 'warn'); return; }
        if (typeof reportFailure === 'function') reportFailure('sf:export', e);
        status(`The file could not be written: ${e.message}.`.replace(/\.\.$/, '.'), 'error');
      }
    },
  });

  /* ---------------------------------------------------------------------
     The parts the other files add
     --------------------------------------------------------------------- */
  const topics = {};
  const starts = [], shown = [];
  return {
    BUILD, STORAGE_KEY, TABLE_KEY, VIEWS, state, $, esc, count, many,
    saveState, saveNow, loadState, readView,
    minus, logText, signed, percent, perKg, unitText, scale, shift, solubility, WORDS, wordOf, choiceOf, axisOf, waterName,
    modelOptions, dataChanged, edits, plan, planError, tableChanged, tableKey, isUsed, waters, asSet, keyNow, isStale,
    job, work, status, notRead, why, numberIn, put, TABS, draw, drawNow, drawStale,
    LIGHT, DARK, colours, solidColour, heat, chart, noChart, resizeCharts, saveChart, charts,
    save, csvLine, saveCsv, savePieces, saveExcel, copyRows, copyText,
    head, nextSort, fillElements, swatch, pager, setView, writeViews, exports, figures,
    topics, addTopics: (more) => Object.assign(topics, more),
    starts, atStart: (f) => starts.push(f),
    shown, onTabShown: (f) => shown.push(f),
  };
}());
