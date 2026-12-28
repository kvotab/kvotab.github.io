/* ==========================================================================
   RTM.HTML, THE PAGE: THE MODEL TEXT

   The model text around its editing: the examples, the colouring and the line
   numbers, the texts put aside, what has changed since the text was opened,
   files opened, dropped and saved, and a model in a link.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, listOf, howMany, redraw, state, keptFor, keepAs, saveState, fileStem, setStatus, renderTimeIn,
    // rtm-ui-libs.js
    need,
    // rtm-ui-solver.js
    forgetTend,
    // rtm-ui-pq.js
    pq, pqSave, pqWriteControls,
    // rtm-ui-charts.js
    renderBeside, CONC_UNITS, renderUnits, profilePlayer,
    // rtm-ui-composition.js
    compPlayer,
    // rtm-ui-diagrams.js
    dgGo,
    // rtm-ui-sweeps.js
    swGo,
    // rtm-ui-fit.js
    fitGo,
    // rtm-ui-uncertainty.js
    unGo,
    // rtm-ui-export.js
    saveBlob,
    // rtm-ui-panel.js
    showTab,
  } = ui;

  /* ---------------------------------------------------------------------
     The examples
     --------------------------------------------------------------------- */
  const EXAMPLES = typeof RTM_EXAMPLES !== 'undefined' ? RTM_EXAMPLES : [];
  // The reader's own models, by name (rtm-ui-gallery.js): [{ id, name }].
  state.mine = [];

  /** The picker, grouped as the set is grouped. */
  function renderExamples() {
    const sel = $('rtmExample');
    if (!sel) return;
    const groups = [];
    for (const e of EXAMPLES) {
      let g = groups.find((x) => x.name === e.group);
      if (!g) { g = { name: e.group, items: [] }; groups.push(g); }
      g.items.push(e);
    }
    const was = sel.value;
    const mine = (state.mine.length ? '<optgroup label="Your models">'
      + state.mine.map((m) => `<option value="mine:${esc(m.id)}">${esc(m.name)}</option>`).join('') + '</optgroup>' : '')
      + (state.aside.length ? '<optgroup label="Your earlier texts">'
      + state.aside.map((x, i) => `<option value="aside:${i}">${esc(`${x.title} — ${asideWhen(x.at)}`)}</option>`).join('')
      + '</optgroup>' : '');
    sel.innerHTML = '<option value="">— choose one —</option>' + mine
      + groups.map((g) => `<optgroup label="${esc(g.name)}">`
        + g.items.map((e) => `<option value="${esc(e.id)}">${esc(e.label)}</option>`).join('')
        + '</optgroup>').join('');
    if (was && [...sel.options].some((o) => o.value === was)) sel.value = was;
  }

  /**
   * Load one, and say what it is.
   *
   * The text is replaced outright and nothing is asked first, which is what
   * "Reset to the built-in model" beside it does too -- the picker says the
   * text is replaced, and a blocking dialog in the middle of a page that has
   * none anywhere else is worse than the warning already on the control.
   * With `go` it is run as well, as from its card in the gallery.
   */
  function chooseExample(id, go = false) {
    const e = EXAMPLES.find((x) => x.id === id);
    const about = $('rtmExampleAbout');
    if (!e) { about.hidden = true; $('rtmExample').value = ''; return; }
    const kept = putAside(e.text);
    setOpened({ text: e.text, kind: 'example', name: e.label });
    state.text = e.text;
    state.modelName = `${e.id}.rtm`;
    $('rtmText').value = e.text;
    renderHighlight();
    about.textContent = e.about + (e.reference ? `  ${e.reference}` : '');
    about.hidden = false;
    anotherModel();
    applyExampleView(e.view || null);
    showAside(kept);
    saveState();
    if (go) ui.run(); else ui.compile();
  }

  /**
   * Another text in place of the one there: what a file, a model of the
   * reader's own and one from a link have in common. The text there is put
   * aside first, where it is worth keeping. `opened` is what the new one is
   * compared with from now on (setOpened), `fileName` what Save... offers,
   * `said` the line under the toolbar, `view` how its first run is shown, as
   * an example's is. The Model tab is shown and the text compiled; with `go`
   * it is run, and the tab its view opens on shown.
   */
  function takeText(raw, { opened, fileName = null, said = '', view = null, go = false }) {
    // As a text box holds a text: its lines ended one way.
    const text = raw.replace(/\r\n?/g, '\n');
    const kept = putAside(text);
    setOpened({ text, ...opened });
    state.text = text;
    state.modelName = fileName;
    const about = $('rtmExampleAbout');
    about.textContent = said;
    about.hidden = !said;
    $('rtmExample').value = '';
    $('rtmText').value = text;
    renderHighlight();
    anotherModel();
    if (view) applyExampleView(view);
    showAside(kept);
    showTab(go && view ? view.tab : 'model');
    if (go) ui.run(); else ui.scheduleCompile(0);
  }

  /**
   * A model loaded whole -- an example, a file, a water from PHREEQC: what
   * runs is of the one before, and is stopped; a diagram, a sweep or a fit of
   * that one is no longer this one's, and the numbers fitted start afresh
   * from this one's, where they were the other's.
   *
   * What the one before compiled to goes too. Until this one is compiled
   * there is no model to hold the tabs' choices to, and those an example
   * brings (applyExampleView) stay as it gives them, whichever tab is shown
   * meanwhile: held to the one before, a sweep of what that has not got
   * became a sweep of its velocity.
   */
  function anotherModel() {
    ui.stop();
    clockEnds();
    forgetTend();
    state.modelNumber++;
    state.compiled = null;
    state.compileError = null;
    state.problems = [];
    state.compiledText = null;
    state.dgResult = null;
    state.swResult = null;
    state.fitResult = null;
    state.unResult = null;
    state.fit.params = [];
    state.fit.off = [];
    state.unc.rows = [];
    state.unc.corr = null;
    state.unticked = false;
    state.ticked = null;
    // What the charts opened on was the page's choice, by the run of the one before; what the reader chose stays.
    for (const [key, was] of Object.entries(state.opensOn)) if (state[key] === was) state[key] = '';
    state.opensOn = {};
    // Nor is its run: the charts are empty until this one has been run.
    state.result = null;
    state.verify = null;
    pendingView = null;
    Plotly.afresh();
    ui.tuneClear();
    renderBeside();
    ui.tellRun();
  }

  /*
    An example's view: the tab it opens on once it has run, and what is
    drawn there -- the time chart's picks, the gradient's, the composition
    tab's, a diagram or a sweep, which are then worked out. Set when the
    example is chosen; the tab follows the first run, so that the text the
    reader has just loaded stays in front of them until they run it.
  */
  let pendingView = null;
  function applyExampleView(v) {
    pendingView = v;
    // Where each log concentration axis starts: what the example gives, and from the least drawn where it gives nothing.
    const floors = { yFrom: v && v.yFrom, profileYFrom: v && v.profile && v.profile.from, gradCFrom: v && v.grad && v.grad.from };
    for (const [k, id] of [['yFrom', 'rtmYFrom'], ['profileYFrom', 'rtmProfileYFrom'], ['gradCFrom', 'rtmGradCFrom']]) {
      state[k] = typeof floors[k] === 'string' ? floors[k] : '';
      $(id).value = state[k];
    }
    // Where each log time axis starts: what the example gives, and by itself where it gives nothing (firstChange).
    $('rtmTMin').value = v && typeof v.tMin === 'string' ? v.tMin : '';
    state.gradTMin = v && v.grad && typeof v.grad.tMin === 'string' ? v.grad.tMin : '';
    $('rtmGradTMin').value = state.gradTMin;
    state.compTMin = v && v.comp && typeof v.comp.tMin === 'string' ? v.comp.tMin : '';
    $('rtmCompTMin').value = state.compTMin;
    // The unit the concentrations are shown in: the example's, and the model's own where it gives none.
    state.concUnit = v && CONC_UNITS[v.unit] ? v.unit : '';
    renderUnits();
    // Time in pore volumes where the example asks, else in the model's unit; at the cells it lists, else at its one cell.
    state.timeIn = v && v.timeIn === 'pv' ? 'pv' : '';
    state.cells = v && typeof v.cells === 'string' ? v.cells : '';
    $('rtmCells').value = state.cells;
    renderTimeIn();
    // Against distance along the fracture, or across the rock behind the example's cell where it asks; at the Times, or at
    // the example's one time on the slider; the Composition tab at At.
    state.profileAxis = v && v.profile && v.profile.axis === 'matrix' ? 'matrix' : 'fracture';
    state.profileLayer = v && v.profile && Number.isInteger(v.profile.layer) ? v.profile.layer : 0;
    profilePlayer.stop();
    state.profileAt = v && v.profile && Number.isFinite(v.profile.at) ? v.profile.at : null;
    compPlayer.stop();
    state.compAt = null;
    // Its Times on Against distance and on Composition, or none: another example's are of its own run, in its own unit.
    state.profileTimes = v && v.profile && typeof v.profile.times === 'string' ? v.profile.times : '';
    $('rtmProfileTimes').value = state.profileTimes;
    state.compTimes = v && v.comp && typeof v.comp.times === 'string' ? v.comp.times : '';
    $('rtmCompTimes').value = state.compTimes;
    if (!v) return;
    if (v.picked) state.picked = v.picked.slice();
    // The time chart's cell, or an end of the column: what goes out through it.
    if (Number.isInteger(v.cell) || v.cell === 'left' || v.cell === 'right') state.cell = v.cell;
    if (typeof v.logT === 'boolean') $('rtmLogT').checked = v.logT;
    if (typeof v.logY === 'boolean') $('rtmLogY').checked = v.logY;
    if (v.profile) {
      if (v.profile.species) state.profileSpecies = v.profile.species;
      if (typeof v.profile.log === 'boolean') $('rtmProfileLog').checked = v.profile.log;
    }
    if (v.grad) {
      if (v.grad.species) state.gradSpecies = v.grad.species;
      if (v.grad.view) { state.gradView = v.grad.view; $('rtmGradView').value = v.grad.view; }
      if (typeof v.grad.logT === 'boolean') $('rtmGradLogT').checked = v.grad.logT;
    }
    if (v.comp) {
      // The Composition tab's own log-time box, where a path through the run is coloured by its times.
      const { logT, tMin, ...comp } = v.comp;
      for (const [k, val] of Object.entries(comp)) state[`comp${k[0].toUpperCase()}${k.slice(1)}`] = val;
      if (typeof logT === 'boolean') $('rtmCompLogT').checked = logT;
    }
    if (v.dg) {
      for (const [k, val] of Object.entries(v.dg)) {
        if (k === 'x' || k === 'y') Object.assign(state.dg[k], val);
        else state.dg[k] = val;
      }
    }
    if (v.sw) Object.assign(state.sw, v.sw);
    // What a fit fits and from where, what the uncertainty draws and how, and PHREEQC's inverse model's waters and phases.
    if (v.fit) state.fit = { params: v.fit.params.map((p) => ({ ...p })), off: (v.fit.off || []).slice() };
    if (v.unc) {
      const { logT, logY, ...unc } = v.unc;
      Object.assign(state.unc, { ...unc, rows: (unc.rows || []).map((row) => ({ ...row })), corr: null });
      if (typeof logT === 'boolean') $('rtmUnLogT').checked = logT;
      if (typeof logY === 'boolean') $('rtmUnLogY').checked = logY;
    }
    if (v.pqInv) {
      // The database the example was written from, the built-in phreeqc.dat, and the run's waters as they are, nothing filled in.
      const { db, fill, ...inv } = v.pqInv;
      Object.assign(pq.inv, inv);
      if (db === 'builtin') { pq.db = 'builtin'; pq.missingDb = null; }
      if (typeof fill === 'boolean') pq.fill = fill;
      pqWriteControls();
      pqSave();
    }
  }

  /*
    A CLOCK THAT COUNTS NO TIME (CLOCK) -- the reaction added, the degrees
    it has warmed, the cells the water has moved -- goes along a linear axis
    from the model's first run on: a logarithm is for what goes fast at first
    and slowly later. The boxes are the reader's after that, and stand as
    they did when another model is loaded.
  */
  const LOG_TIMES = ['rtmLogT', 'rtmGradLogT', 'rtmCompLogT'];
  let clockOf = null;         // the model it has been done for, by its number
  let clockWas = null;        // how the boxes stood before
  function clockBegins(r) {
    if (!r.model.clock || clockOf === state.modelNumber) return;
    clockOf = state.modelNumber;
    if (pendingView && typeof pendingView.logT === 'boolean') return;
    clockWas = clockWas || [...LOG_TIMES.map((id) => $(id).checked), state.sw.logT];
    for (const id of LOG_TIMES) $(id).checked = false;
    state.sw.logT = false;
  }
  function clockEnds() {
    if (!clockWas) return;
    LOG_TIMES.forEach((id, k) => { $(id).checked = clockWas[k]; });
    state.sw.logT = clockWas[LOG_TIMES.length];
    clockWas = null;
  }

  /**
   * After a run, the view an example asked for: its tab, drawn as it is shown, and a diagram, a sweep, a fit, the uncertainty
   * or an inverse model worked out there. Whether there was one.
   */
  function openExampleView() {
    const v = pendingView;
    pendingView = null;
    if (!v || !v.tab) return false;
    showTab(v.tab);
    // After the run has let go of the worker: a sweep waits for no run.
    setTimeout(() => {
      if (v.tab === 'diagram' && v.go) dgGo();
      if (v.tab === 'sweep' && v.go) swGo();
      if (v.tab === 'fit' && v.go) fitGo();
      if (v.tab === 'uncertainty' && v.go) unGo();
      if (v.tab === 'phreeqc' && v.go) ui.pqInverse();
    }, 0);
    return true;
  }

  /* ---------------------------------------------------------------------
     Syntax colouring for the model editor

     A textarea cannot colour its own text, so the coloured copy is a <pre>
     underneath it and the textarea's own text is made transparent over it.
     That keeps native editing whole -- undo, selection, the caret, the
     spell-checker being off -- which a contenteditable div would not, and it
     is why the two boxes must agree on every metric that decides where a
     character lands: font, size, line height, padding, border and tab size
     are set together in rtm.css.

     What is coloured is what the compiler reads: the sections, the settings
     and the words their values may take come from rtm-model.js's own tables,
     so the colouring cannot drift from the meaning.
     --------------------------------------------------------------------- */

  /*
    The words that mean something on their own, and the names that do where
    they take a value, `NAME = ...`, are those rtm-words.js has a sentence
    for: what is coloured is what the line under the text can explain. The
    words after a <TABLE>'s name are in its heading, which is one colour.
  */
  const hlWords = (table, section) => (section !== 'TABLE' && table[section]) || {};
  const hlHas = (words, w) => Object.prototype.hasOwnProperty.call(words, w);
  /*
    A species name ends in a charge -- H+, OH-, C2O4-2 -- and the charge is
    part of the name only when it is written against it, which is the same
    rule the compiler splits a stoichiometry by. Read the other way, the 2 of
    UO2+2 would be coloured as a number of its own.
  */
  const HL_TOKEN = /(\s+)|(<=>|=>|<=)|((?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*(?:[+-][0-9]+)?)|([=])|([\s\S])/g;
  const hlSpan = (cls, text) => `<span class="hl-${cls}">${esc(text)}</span>`;

  /** The settings and their word values, read from the compiler's table. */
  let hlSettings = null;
  function settingWords() {
    if (hlSettings) return hlSettings;
    const table = (typeof RtmModel !== 'undefined' && RtmModel.SETTINGS) || {};
    const names = new Set();
    const values = new Set(['yes', 'no', 'true', 'false', 'on', 'off']);
    for (const [name, spec] of Object.entries(table)) {
      names.add(name.toLowerCase());
      for (const word of spec.of || []) values.add(String(word).toLowerCase());
      for (const word of Object.keys(spec.words || {})) values.add(word);
    }
    hlSettings = { names, values };
    return hlSettings;
  }

  /**
   * A line without its comment, and the comment: whatever follows a # at the
   * start of the line or after a space, the rule the compiler strips by, so
   * that what is greyed out is exactly what it never sees.
   */
  function commentOff(raw) {
    const at = /(^|\s)#/.exec(raw);
    const cut = at ? at.index + at[1].length : raw.length;
    return [raw.slice(0, cut), raw.slice(cut)];
  }
  const HL_HEADING = /^\s*<\s*([A-Za-z_]+)(?:\s+[^<>]*)?>\s*$/;

  /** One line of the model text as HTML, given the section it is in. */
  function highlightLine(raw, section) {
    if (!raw) return '';
    const [own, comment] = commentOff(raw);
    if (/^\s*<[^<>]*>\s*$/.test(own)) return hlSpan('sec', own) + (comment ? hlSpan('com', comment) : '');
    // Coloured as it is read, print's → as an arrow and its 1.0×10⁻³ as a number, and drawn as it is written: the columns are the same.
    const code = RtmNotation.evened(own, section);
    let m = null;
    const drawn = (cls) => { const s = own.slice(m.index, HL_TOKEN.lastIndex); return cls ? hlSpan(cls, s) : esc(s); };
    const words = hlWords(RtmWords.WORDS, section);
    const assign = hlWords(RtmWords.KEYS, section);
    const fns = typeof FacsimileModel !== 'undefined' ? FacsimileModel.FUNCTIONS : {};
    const settings = settingWords();
    let html = '';
    HL_TOKEN.lastIndex = 0;
    while ((m = HL_TOKEN.exec(code)) !== null) {
      if (m[1] !== undefined) { html += drawn(''); continue; }
      if (m[2] !== undefined) { html += drawn('op'); continue; }
      if (m[3] !== undefined) { html += drawn('num'); continue; }
      if (m[4] !== undefined) {
        const word = m[4];
        const lower = word.toLowerCase();
        const rest = code.slice(HL_TOKEN.lastIndex);
        const takesValue = /^\s*=[^=>]/.test(rest) || /^\s*=$/.test(rest);
        // A species' line begins with its name, whatever that is: a = 1.
        const name = section === 'SPECIES' && !code.slice(0, m.index).trim();
        // A rate law's SI(phase) and SR(phase) are functions of the page's own.
        const fn = /^\s*\(/.test(rest) && (fns[lower] || (section === 'REACTIONS' && (word === 'SI' || word === 'SR')));
        const key = section === 'SETTINGS' ? (takesValue && settings.names.has(lower)) || settings.values.has(lower) : takesValue && hlHas(assign, lower);
        html += drawn(name ? '' : fn ? 'fn' : key || hlHas(words, lower) ? 'key' : '');
        continue;
      }
      html += drawn(m[5] !== undefined ? 'op' : '');
    }
    return html + (comment ? hlSpan('com', comment) : '');
  }

  /*
    THE COLOURED COPY, REPAINTED A LINE AT A TIME: only the lines that are not
    as they were are coloured again, by kvot-line-painter.js, which
    facsimile.html's editor shares. What a line's section is (lineSections)
    and how a line is coloured (highlightLine) are this page's own.
  */

  /** Each line's section, resolved from the top down. */
  function lineSections(lines) {
    const secs = new Array(lines.length);
    let section = '';
    for (let i = 0; i < lines.length; i += 1) {
      // <TABLE name> carries a name after the word; the section is the word.
      const sec = lines[i].includes('<') && HL_HEADING.exec(commentOff(lines[i])[0]);
      if (sec) section = sec[1].toUpperCase();
      secs[i] = section;
    }
    return secs;
  }

  /** A whole text as HTML, coloured: for where one is shown and not written, whether or not the box is coloured. */
  function colouredText(text) {
    const lines = text.split('\n');
    const sections = lineSections(lines);
    return lines.map((line, i) => highlightLine(line, sections[i])).join('\n');
  }

  /*
    With the colouring off the copy is not drawn, and the box being typed in
    shows its own text -- except while Find's bar is open (state.findOpen,
    rtm-ui-edit.js), whose marks need something to lie on: the copy is then
    drawn as the text is, uncoloured. A line drawn plain is told from the
    same line coloured by what stands for its section.
  */
  state.findOpen = false;
  const PLAIN = '(as it is)';
  const painter = KvotLinePainter.create({
    sectionsOf: (lines) => (state.syntax ? lineSections(lines) : new Array(lines.length).fill(PLAIN)),
    markup: (line, section) => (section === PLAIN ? esc(line) : highlightLine(line, section)),
  });
  /** Whether the copy under the text is drawn: coloured, or for Find's marks. */
  const copyDrawn = () => !!state.syntax || !!state.findOpen;

  /*
    THE LINE NUMBERS, in a column of their own beside the text: one a line,
    as many as the text has -- an empty last line is a line the caret can
    stand on -- moved up as far as the text is scrolled. The lines something
    is said of (state.problems) are marked in its tone, a warning's or an
    error's, and the lines that name the name the caret is on (showUses) in
    bold. Drawn again only when the count or the marks change; until the text
    compiles again, the marks stay on the lines they were given.
  */
  let lineNosDrawn = '';
  function lineMarks() {
    const marks = new Map();
    for (const p of state.problems) if (p.line) marks.set(p.line, p.tone);
    // The lines that name the name the caret is on (showUses).
    for (const line of state.useLines) marks.set(line, marks.has(line) ? `${marks.get(line)} use` : 'use');
    return marks;
  }

  function renderLineNumbers() {
    const col = $('rtmLineNos');
    const ta = $('rtmText');
    if (!col || !ta) return;
    const inner = col.firstElementChild;
    if (!state.lineNumbers) {
      if (lineNosDrawn) { inner.textContent = ''; lineNosDrawn = ''; }
      return;
    }
    const text = ta.value;
    let n = 1;
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n += 1;
    const marks = lineMarks();
    const key = `${n}|${[...marks].map(([line, kind]) => `${line}${kind}`).join(',')}`;
    if (key !== lineNosDrawn) {
      lineNosDrawn = key;
      const out = new Array(n);
      for (let i = 1; i <= n; i += 1) {
        const kind = marks.get(i);
        out[i - 1] = kind ? `<span class="${kind}">${i}</span>` : String(i);
      }
      inner.innerHTML = out.join('\n');
    }
    inner.style.transform = `translateY(${-ta.scrollTop}px)`;
  }

  /** Shows the line numbers or puts them away. */
  function applyLineNumbers() {
    const box = $('rtmCodeBox');
    const check = $('rtmLineNumbers');
    if (check) check.checked = !!state.lineNumbers;
    if (box) box.classList.toggle('no-lines', !state.lineNumbers);
    renderLineNumbers();
  }

  /** Repaints the coloured copy and keeps it under the same part of the text; the line numbers with it. */
  function renderHighlight() {
    const pre = $('rtmHighlight');
    const ta = $('rtmText');
    if (!pre || !ta) return;
    renderLineNumbers();
    // Where the name the caret is on is used, read again from the text as it now is, and marked again.
    ui.scheduleUses();
    const code = pre.firstElementChild;
    if (copyDrawn()) {
      painter.paint(code, ta.value);
      pre.scrollTop = ta.scrollTop;
      pre.scrollLeft = ta.scrollLeft;
    } else painter.clear(code);
    // What Find found, looked for again in the text as it now is, and marked on the copy just drawn.
    ui.findRefresh();
  }

  /** Turns the colouring on or off. */
  function applySyntaxMode() {
    const box = $('rtmCodeBox');
    const check = $('rtmSyntax');
    if (check) check.checked = !!state.syntax;
    if (box) box.classList.toggle('hl', copyDrawn());
    renderHighlight();
  }

  /* ---------------------------------------------------------------------
     Texts put aside
     --------------------------------------------------------------------- */
  /*
    Whatever replaces the model text -- an example, Reset, a file, a water
    from PHREEQC, the fitted values put in -- first puts the text there
    aside, if it is one worth keeping: a text the reader changed or opened,
    not an example or the built-in model as they come, or one of the
    reader's own models as it is kept, which can be had again. The browser's own undo stops where the page sets the text, so
    without this an afternoon's edits went with one slip on the Example
    picker. The line under the toolbar offers the text just put aside back;
    the last ASIDE_MAX are kept between visits under a key of their own --
    not in the state saved at every compile -- and the Example picker lists
    them under "Your earlier texts". The gallery (rtm-ui-gallery.js) has
    them under Your models, each to be brought back, kept or forgotten: a
    computer others use need not keep what was open on it. Nothing is asked
    first.
  */
  const ASIDE_KEY = 'kvot-rtm-aside-v1';
  const ASIDE_MAX = 5;
  state.aside = [];           // [{ text, title, at, opened }], the latest first

  function loadAside() {
    try {
      const a = JSON.parse(localStorage.getItem(ASIDE_KEY) || '[]');
      if (Array.isArray(a)) {
        state.aside = a.filter((x) => x && typeof x.text === 'string' && typeof x.title === 'string' && Number.isFinite(x.at))
          .slice(0, ASIDE_MAX).map((x) => ({ ...x, opened: RtmWork.openedOf(x.opened) }));
      }
    } catch (e) { state.aside = []; }
  }

  /** Kept between visits: as many as the browser will keep, the oldest let go first; all of them for this visit. */
  function saveAside() {
    for (let n = state.aside.length; n >= 0; n -= 1) {
      try {
        if (n) localStorage.setItem(ASIDE_KEY, JSON.stringify(state.aside.slice(0, n)));
        else localStorage.removeItem(ASIDE_KEY);
        return;
      } catch (e) { /* more than the browser keeps: one fewer */ }
    }
  }

  /** A text worth keeping: not empty, and none that is there to be opened again as it stands. */
  function worthKeeping(text) {
    return !!String(text || '').trim() && text !== RTM_DEFAULT_MODEL && !EXAMPLES.some((e) => e.text === text) && !ui.isMine(text);
  }

  /** What a text is called: its ## title, else its first comment, else how long it is. */
  function textTitle(text) {
    let title = ui.modelAbout(text).title;
    if (!title) {
      const lines = String(text).split(/\r?\n/);
      const comment = lines.slice(0, 12).map((l) => (/^\s*#/.test(l) ? l.replace(/^\s*#+\s*/, '').trim() : ''))
        .find((l) => /[A-Za-z]/.test(l) && !/^[=\-#\s]+$/.test(l));
      title = comment || `a text of ${lines.length} lines`;
    }
    return title;
  }
  /** The same, short enough for a list. */
  function asideTitle(text) {
    const title = textTitle(text);
    return title.length > 60 ? `${title.slice(0, 59)}…` : title;
  }

  /** When it was put aside, as the list says it: the time today, the day and the time before. */
  function asideWhen(at) {
    const d = new Date(at);
    const now = new Date();
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (d.toDateString() === now.toDateString()) return `today ${hm}`;
    const day = `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`;
    return `${day}${d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`} ${hm}`;
  }

  /**
   * The text there now put aside, before next replaces it: the entry, or
   * null where it is not kept -- nothing changes, or it is not worth keeping.
   * A text already in the list moves to its top.
   */
  function putAside(next) {
    const text = state.text;
    if (text === next || !worthKeeping(text)) return null;
    ui.keepVersion('open', text);
    // With what it was opened as, for the list of what has changed when it comes back.
    const entry = { text, title: asideTitle(text), at: Date.now(), opened: state.opened };
    setAside([entry, ...state.aside.filter((x) => x.text !== text)].slice(0, ASIDE_MAX));
    return entry;
  }

  /** The texts put aside from now on: kept between visits, and in the picker. */
  function setAside(texts) {
    state.aside = texts;
    saveAside();
    renderExamples();
  }

  /** Some of the texts put aside gone, from the browser too; the line under the toolbar with them, where it offers one of those. */
  function forgetAside(gone) {
    if (gone.includes(state.aside[0])) showAside(null);
    setAside(state.aside.filter((x) => !gone.includes(x)));
  }

  /** And there again, each where it was: by when it was put aside. */
  function asideAgain(texts) {
    setAside([...state.aside, ...texts].sort((a, b) => b.at - a.at).slice(0, ASIDE_MAX));
  }

  /** The line under the toolbar: the text just put aside, with the button that brings it back; or the one come back. */
  function showAside(kept, back) {
    const note = $('rtmAsideNote');
    if (!note) return;
    if (!kept && !back) { note.hidden = true; return; }
    $('rtmAsideText').textContent = back
      ? `“${back.title}” is back${kept ? `, and the text it replaced, “${kept.title}”, was put aside.` : '.'}`
      : `Your earlier text, “${kept.title}”, was put aside.`;
    $('rtmBringBack').hidden = !kept;
    note.hidden = false;
  }

  /** One of the texts put aside, the i-th from the latest, back in the text; the one it replaces put aside in turn. */
  function bringBack(i) {
    const entry = state.aside[i];
    $('rtmExample').value = '';
    if (!entry) return;
    setAside(state.aside.filter((x) => x !== entry));
    const kept = putAside(entry.text);
    state.text = entry.text;
    state.modelName = null;
    $('rtmText').value = entry.text;
    renderHighlight();
    $('rtmExampleAbout').hidden = true;
    anotherModel();
    showAside(kept, entry);
    // Compared again with what it was opened as, where that came with it.
    setOpened(entry.opened || { text: entry.text, kind: 'back', name: entry.title });
    saveState();
    ui.compile();
  }

  /* ---------------------------------------------------------------------
     What has changed since the text was opened
     --------------------------------------------------------------------- */
  /*
    THE TEXT AS OPENED -- from a file, as an example, the built-in model, the
    model PHREEQC wrote -- kept, and a line under the text saying how much
    has changed since: "1 line changed since you opened set.zip". Show lists
    each change: the line it is on now, a link to it, what it was and what
    it is, the part that changed marked. Copy the list puts the list on the
    clipboard as plain text. For skbrtm's files a change names the file and
    line it came from (RtmImport's origins), where the same change belongs
    in the set itself. It is kept between visits under a key of its own, and
    with a text put aside, so that a text brought back is compared with what
    it was opened as. The fitted values put in are a change, not a new text.
  */
  const OPENED_KEY = 'kvot-rtm-opened-v1';
  state.opened = null;          // { text, kind, name, at, origins, mine }
  let changesOpen = false;    // the list shown
  let changesNow = [];        // RtmModel.lineChanges from opened.text to the text

  function loadOpened() {
    state.opened = RtmWork.openedOf(keptFor(OPENED_KEY));
  }

  /** The text as opened from now on, kept between visits; the list put away. */
  function setOpened(o) {
    state.opened = { text: o.text, kind: o.kind, name: o.name || '', at: o.at || Date.now(), origins: o.origins || null,
      mine: o.mine || null };
    changesOpen = false;
    keepOpened();
  }
  // Where there is no room for it, it is there for this visit.
  const keepOpened = () => { keepAs(OPENED_KEY, state.opened); };

  /** The text in the page is now also one of the reader's own models, by its id: what it is compared with stays as it was. */
  function openedIs(id) {
    if (!state.opened) return;
    state.opened.mine = id;
    keepOpened();
  }

  /** What the text is compared with, said two ways: after "1 line changed", and as the copied list's heading. */
  function openedSaid() {
    const { kind, name, at } = state.opened;
    if (kind === 'file') return [`since you opened ${name}`, `${name} as opened`];
    if (kind === 'example') return [`since you chose the example “${name}”`, `the example “${name}”`];
    if (kind === 'reset') return ['since you reset it to the built-in model', 'the built-in model'];
    if (kind === 'builtin') return ['from the built-in model', 'the built-in model'];
    if (kind === 'phreeqc') return ['since PHREEQC wrote it', 'the model PHREEQC wrote'];
    if (kind === 'back') return [`since “${name}” came back`, `“${name}” as it came back`];
    if (kind === 'link') return ['since you opened it from a link', 'the model the link brought'];
    if (kind === 'mine') return [`since you opened “${name}” from your models`, `“${name}” as you opened it`];
    if (kind === 'case') return [`since you opened the problem “${name}”`, `the problem “${name}”`];
    if (kind === 'help') return [`since you took “${name}” from the Help`, `“${name}” as the Help has it`];
    if (kind === 'new') return [`since “${name}” was written from your answers`, `“${name}” as your answers made it`];
    return [`since the page was opened, ${asideWhen(at)}`, `the text when the page was opened, ${asideWhen(at)}`];
  }

  /** "1 line changed", "2 lines changed, 1 added and 1 removed". */
  function changesCount(hunks) {
    let changed = 0;
    let added = 0;
    let removed = 0;
    for (const h of hunks) {
      const c = Math.min(h.was.length, h.now.length);
      changed += c;
      added += h.now.length - c;
      removed += h.was.length - c;
    }
    const lines = (k) => `${k} line${k === 1 ? '' : 's'}`;
    const parts = [];
    if (changed) parts.push(`${lines(changed)} changed`);
    if (added) parts.push(`${parts.length ? added : lines(added)} added`);
    if (removed) parts.push(`${parts.length ? removed : lines(removed)} removed`);
    return listOf(parts);
  }

  /** Where a change stands now: "Line 169", "Lines 12–14", "Line 30, added", "Removed after line 7". */
  function changeWhere(h) {
    if (!h.now.length) return h.at > 1 ? ['Removed after line', h.at - 1] : ['Removed at the top', 0];
    const last = h.at + h.now.length - 1;
    return [h.now.length === 1 ? `Line ${h.at}` : `Lines ${h.at}–${last}`, h.at, h.was.length ? '' : ', added'];
  }

  /** Where in skbrtm's files the lines a change replaced came from: "reaction.in, line 119"; '' where none did. */
  function changeOrigin(h) {
    if (!state.opened || !state.opened.origins || !h.was.length) return '';
    const byFile = new Map();
    for (const o of state.opened.origins) {
      if (o.line < h.from || o.line >= h.from + h.was.length) continue;
      if (!byFile.has(o.file)) byFile.set(o.file, []);
      byFile.get(o.file).push(o.at);
    }
    const runs = (ats) => {
      const out = [];
      for (const at of ats) {
        const last = out[out.length - 1];
        if (last && at === last[1] + 1) last[1] = at; else out.push([at, at]);
      }
      return out.map(([a, b]) => (a === b ? String(a) : `${a}–${b}`)).join(', ');
    };
    return [...byFile].map(([file, ats]) => `${file}, line${ats.length === 1 ? '' : 's'} ${runs(ats)}`).join('; ');
  }

  /** A line of a change, the part that changed marked: was the part taken out, now the part put in. */
  function changeLine(label, text, other) {
    const row = document.createElement('div');
    row.className = 'rtm-change-line';
    const tag = document.createElement('span');
    tag.className = 'rtm-change-tag';
    tag.textContent = label;
    const code = document.createElement('code');
    if (!text) {
      code.className = 'rtm-change-empty';
      code.textContent = '(an empty line)';
    } else {
      // The two lines' common start and end, the part between marked; a line with no other, all of it.
      let p = 0;
      let s = 0;
      if (other !== null) {
        while (p < text.length && p < other.length && text[p] === other[p]) p += 1;
        while (s < text.length - p && s < other.length - p && text[text.length - 1 - s] === other[other.length - 1 - s]) s += 1;
      }
      const mark = document.createElement('span');
      mark.className = label === 'was' ? 'rtm-change-out' : 'rtm-change-in';
      mark.textContent = text.slice(p, text.length - s);
      code.append(text.slice(0, p), mark, text.slice(text.length - s));
    }
    row.append(tag, code);
    return row;
  }

  function changeEl(h) {
    const el = document.createElement('div');
    el.className = 'rtm-change';
    const head = document.createElement('p');
    head.className = 'rtm-change-head';
    const [said, line, more] = changeWhere(h);
    if (line && !h.now.length) {
      head.append(`${said} `);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rtm-line-link';
      b.dataset.onClick = 'rtm:goLine';
      b.dataset.line = String(line);
      b.textContent = String(line);
      head.append(b);
    } else if (line) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rtm-line-link';
      b.dataset.onClick = 'rtm:goLine';
      b.dataset.line = String(line);
      b.textContent = said;
      head.append(b, more || '');
    } else head.append(said);
    const where = changeOrigin(h);
    if (where) head.append(` · ${where}`);
    el.append(head);
    const pairs = Math.min(h.was.length, h.now.length);
    h.was.forEach((t, i) => el.append(changeLine('was', t, i < pairs ? h.now[i] : null)));
    h.now.forEach((t, i) => el.append(changeLine('now', t, i < pairs ? h.was[i] : null)));
    return el;
  }

  /** The line under the text, and the list where it is shown: hidden where nothing has changed. */
  function showChanges() {
    const box = $('rtmChanges');
    if (!box) return;
    changesNow = state.opened ? RtmModel.lineChanges(state.opened.text, $('rtmText').value) : [];
    box.hidden = !changesNow.length;
    if (!changesNow.length) { changesOpen = false; return; }
    $('rtmChangesSaid').textContent = `${changesCount(changesNow)} ${openedSaid()[0]}.`;
    const toggle = $('rtmChangesToggle');
    redraw(toggle, [changesOpen ? 'Hide' : 'Show']);
    toggle.setAttribute('aria-expanded', String(changesOpen));
    $('rtmChangesCopy').hidden = !changesOpen;
    const list = $('rtmChangesList');
    list.hidden = !changesOpen;
    if (changesOpen) redraw(list, changesNow.map(changeEl));
  }

  /** A text on the clipboard: by the browser's clipboard, or the older way where that is refused. Whether it went. */
  async function toClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch (err) { copied = false; }
      ta.remove();
      return copied;
    }
  }

  /** The list as plain text on the clipboard, for a note or a report. */
  async function copyChanges() {
    if (!changesNow.length) return;
    const out = [`Changes to the model text from ${openedSaid()[1]}:`, ''];
    for (const h of changesNow) {
      const [said, line, more] = changeWhere(h);
      const where = changeOrigin(h);
      const at = !h.now.length && line ? `${said} ${line}` : `${said}${more || ''}`;
      out.push(where ? `${at} (${where})` : at);
      for (const t of h.was) out.push(`  was: ${t}`);
      for (const t of h.now) out.push(`  now: ${t}`);
      out.push('');
    }
    const copied = await toClipboard(out.join('\n'));
    if (copied) setStatus(`The list of changes is on the clipboard: ${changesCount(changesNow)}.`, 'ok');
    else setStatus('The list of changes could not be put on the clipboard: the browser would not allow it.', 'warn');
  }

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  /** Save…, by the name the text was saved under or opened from, so that it takes the place of what it was; else as its other files are called. */
  async function saveFile() {
    const saved = await saveBlob(new Blob([state.text], { type: 'text/plain' }), state.modelName || `${fileStem().replace(/^rtm$/, 'model')}.rtm`);
    if (saved && saved.asked) {
      state.modelName = saved.name;
      saveState();
      setStatus(`Saved as ${saved.name}.`, 'ok');
    }
  }

  /*
    Open… takes a model text, or skbrtm's databases: any of reaction.in,
    solutions.in, diffusion.in, sourceterm*.in and doserate*.in, and the
    Python script that runs them, which says which of them are read, in what
    order, and for how long. Those are converted to one model text by
    RtmImport, which writes at the top of it everything skbrtm itself would
    read differently. A .zip of any of these opens as its folder would. An
    input or a database of PHREEQC's goes where PHREEQC is asked: into the
    panel a water is written from, or the Batch tab (rtm-ui-phreeqc.js
    pqTakeFiles).
  */
  function fileChosen(ev) {
    const picked = Array.from((ev.target.files) || []);
    ev.target.value = '';
    if (picked.length) takeFiles(picked);
  }
  /** Files by themselves, each meant: chosen, or those the computer opened the page with. */
  async function takeFiles(picked) {
    let read;
    try {
      read = await readFiles([], picked, true);
    } catch (e) {
      setStatus(e.message, 'error');
      return;
    }
    landFiles(read);
  }

  /*
    DROPPED ON THE PAGE. A model text, skbrtm's files, the folder they are in
    -- an skbrtm example's own folder, script and databases/ together -- or a
    .zip of either, opens as Open... would open it; so does an input or a
    database of PHREEQC's. What is read is what the page can use; a folder's
    or a .zip's notes, plots and results are passed over, and a folder is not
    followed without end. One file by itself, whatever it is called, is
    looked at for what it holds: PHREEQC's inputs often have no ending.

    A file of work (rtm-work.js), by its name or by what it says of itself,
    is none of these: it is opened by itself, in a window of its own
    (rtm-ui-work.js), whatever came with it.
  */
  const READABLE = /\.(rtm|txt|in|py|pqi|phr|pqc|phrq)$/i;
  const ZIPPED = /\.zip$/i;
  const TABLE = /\.(csv|tsv|xlsx?)$/i;
  const DROP_MAX_FILES = 200;
  const DROP_MAX_BYTES = 20e6;
  const NOTHING_TO_OPEN = 'Nothing here can be opened: a model text (.rtm, .txt), a file of work (.rtmwork), an input or a database of PHREEQC\'s '
    + '(.pqi, .dat), skbrtm\'s databases and script (.in, .py), the folder they are in, or a .zip of any of these.';

  /*
    The files under what was dropped or chosen: { files, skipped, passed,
    tables, refused, origin }.

      files     those read, as { name, text, stood, older, phreeqc }: a
                folder's, and a .zip's, by their paths in it, `stood` for
                those of a .zip whose order means something
                (RtmLibrary.inOrder), `older` for a text that is not UTF-8,
                `phreeqc` its kind where it is PHREEQC's (RtmFiles), and
                with a database its `bytes` and the file's `date`
      skipped   those there was no room for, as { name, size }, null if none
      passed    how many are of a kind that nothing here reads, `tables` of
                them tables, which the Batch tab does
      refused   what is said of those that hold no text
      work      a file of work among them, and then nothing else of this

    A file chosen by name with Open… is read whatever it is called; in a
    folder or a .zip, only what the page can use, and not what a Mac adds to
    a .zip it makes -- under __MACOSX/, a ._ copy of each file's attributes
    named as the file is, which holds no text. At most DROP_MAX_FILES files
    and DROP_MAX_BYTES in all, a .zip's entry counted at the size it says it
    is before it is read out, and at the size it was once it has been.
  */
  async function readFiles(entries, plain, chosen) {
    const out = [];
    const over = [];
    const refused = [];
    let bytes = 0;
    let passed = 0;
    let tables = 0;
    let work = null;
    const baseOf = (name) => name.split('/').pop();
    // One of a kind that nothing here reads; what a system keeps for itself in a folder is not spoken of.
    const pass = (base) => { if (!base.startsWith('.')) { passed++; if (TABLE.test(base)) tables++; } };
    const add = async (name, size, read, { stood = false, sure = true, date = null } = {}) => {
      if (out.length >= DROP_MAX_FILES || bytes + size > DROP_MAX_BYTES) { over.push({ name, size }); return; }
      let got;
      let holds;
      try {
        holds = await read();
        got = RtmFiles.decode(holds, baseOf(name));
      } catch (e) {
        if (sure) refused.push(e.message); else pass(baseOf(name));
        return;
      }
      const used = Math.max(size, got.text.length);
      if (bytes + used > DROP_MAX_BYTES) { over.push({ name, size: used }); return; }
      const model = RtmLibrary.isModel(got.text);
      // Named as PHREEQC's inputs are, it is one, unless it is a model text; by any other name what it holds has to say so.
      const phreeqc = model ? null : RtmFiles.phreeqcOf(got.text) || (/\.(pqi|phr|pqc|phrq)$/i.test(name) ? 'input' : null);
      if (!sure && !model && !phreeqc) { pass(baseOf(name)); return; }
      bytes += used;
      out.push({ name, text: got.text, stood, older: got.older, phreeqc, ...(phreeqc === 'database' ? { bytes: holds, date } : {}) });
    };
    const unzip = async (file, folder) => {
      let JSZip;
      try {
        JSZip = await need('jszip');
      } catch (e) {
        throw new Error(`${file.name} is a .zip, and ${e.message} Unzipped, what it holds can be opened as it is.`);
      }
      let zip;
      try {
        zip = await JSZip.loadAsync(file);
      } catch (e) {
        throw new Error(`${file.name} could not be read as a .zip: ${e.message}`);
      }
      if (RtmWork.isOne(zip.comment)) { work = file; return; }
      // The page's own .zip of all of Your models has them as they stood there.
      const stood = zip.comment === RtmLibrary.ALL_SAVED;
      for (const entry of Object.values(zip.files)) {
        const base = entry.name.split('/').pop();
        if (entry.dir || /(^|\/)__MACOSX\//.test(entry.name) || base.startsWith('._')) continue;
        if (!READABLE.test(base)) { pass(base); continue; }
        // eslint-disable-next-line no-underscore-dangle
        const said = entry._data && Number.isFinite(entry._data.uncompressedSize) ? entry._data.uncompressedSize : 0;
        // eslint-disable-next-line no-await-in-loop
        await add(folder + entry.name, said, () => entry.async('uint8array'), { stood });
      }
    };
    const bytesOf = async (file) => new Uint8Array(await file.arrayBuffer());
    // `alone`, for a file that is not one of a folder's.
    const take = async (file, name, alone) => {
      if (RtmWork.isNamed(file.name)) { work = file; return; }
      if (ZIPPED.test(file.name)) {
        await unzip(file, name.slice(0, name.length - file.name.length));
        return;
      }
      const sure = chosen || READABLE.test(file.name);
      if (!sure && (!alone || TABLE.test(file.name) || file.size > DROP_MAX_BYTES)) { pass(file.name); return; }
      await add(name, file.size, () => bytesOf(file), { sure, date: file.lastModified || null });
    };
    // What was chosen or dropped, by name -- a .zip, a folder, a file -- for Save… to offer.
    const origin = (entries.find(Boolean) || {}).name || (plain[0] && plain[0].name) || '';
    if (entries.some(Boolean)) {
      const walk = async (entry, prefix, depth) => {
        if (entry.isFile) {
          const file = await new Promise((res, rej) => entry.file(res, rej));
          await take(file, prefix + entry.name, !depth);
        } else if (entry.isDirectory && depth < 6) {
          const reader = entry.createReader();
          for (;;) {
            // eslint-disable-next-line no-await-in-loop
            const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
            if (!batch.length) break;
            // eslint-disable-next-line no-await-in-loop
            for (const e of batch) await walk(e, `${prefix}${entry.name}/`, depth + 1);
          }
        }
      };
      for (const e of entries) if (e) await walk(e, '', 0);
    } else {
      for (const f of plain) await take(f, f.name, !f.webkitRelativePath);
    }
    return { files: out, skipped: over.length ? over : null, passed, tables, refused, origin, work };
  }

  /** Whether what was read is skbrtm's: its script, or one of its databases. */
  const isSkbrtm = (files) => typeof RtmImport !== 'undefined'
    && files.some((f) => /\.py$/i.test(f.name) || RtmImport.isDatabase(f.text));

  function initDrop() {
    const app = document.querySelector('.rtm');
    if (!app) return;
    let depth = 0;
    const withFiles = (ev) => !!ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files');
    // The page says what a drop does, and so does the window of models where that lies over it.
    const said = (on) => { for (const el of [app, $('rtmGallery')]) el.classList.toggle('dropping', on); };
    const done = () => { depth = 0; said(false); };
    document.addEventListener('dragenter', (ev) => {
      if (!withFiles(ev)) return;
      depth++;
      said(true);
    });
    document.addEventListener('dragleave', (ev) => {
      if (!withFiles(ev)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) said(false);
    });
    // Accepting the drag everywhere also keeps a file dropped beside the app
    // from replacing the page with the file's own text.
    document.addEventListener('dragover', (ev) => {
      if (!withFiles(ev)) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = 'copy';
    });
    document.addEventListener('drop', (ev) => {
      if (!withFiles(ev)) return;
      ev.preventDefault();
      done();
      // The browser takes the items back once this handler returns, so they
      // are read out now and the files read later. A folder is gone through by
      // its entry; without one the files are read as they came, which needs no
      // place on the disk to find them at (what a program hands over may have none).
      const dt = ev.dataTransfer;
      // A table by itself, where a table of waters belongs.
      if (state.tab === 'batch' && !ui.galleryOpen() && dt.files && dt.files.length === 1 && TABLE.test(dt.files[0].name)) {
        ui.pqBatchTakeTable(dt.files[0]);
        return;
      }
      const entries = Array.from(dt.items || [])
        .map((it) => (it.kind === 'file' && typeof it.webkitGetAsEntry === 'function' ? it.webkitGetAsEntry() : null));
      const plain = Array.from(dt.files || []);
      readFiles(entries.some((e) => e && e.isDirectory) ? entries : [], plain, false).then(landFiles,
        (e) => setStatus(`The drop could not be read: ${e.message}`, 'error'));
    });
    window.addEventListener('dragend', done);
  }

  /** What Open… or a drop read, opened; or what was not. */
  function landFiles({ files, skipped, passed, tables, refused, origin, work }) {
    if (work) { ui.openWork(work); return; }
    // Several models at once are kept, all of them, under Your models, and so is what comes while those are shown.
    const models = files.filter((f) => RtmLibrary.isModel(f.text));
    const phreeqc = files.filter((f) => f.phreeqc);
    const theirs = phreeqc.length > 0 && !models.length && !isSkbrtm(files);
    if (models.length > 1 || (ui.galleryOpen() && files.length && !theirs && !isSkbrtm(files))) {
      ui.keepFiles(models, { others: files.length - models.length + passed + refused.length, skipped });
      return;
    }
    // What was not opened, and why; with a file that was, said after what is said of that.
    const not = [...refused.slice(0, 3), refused.length > 3 ? `And ${howMany(refused.length - 3, 'file')} more.` : '', skipped ? leftOut(skipped) : ''].filter(Boolean);
    const empty = files.length > 0 && files.every((f) => !f.text.trim());
    if (!files.length || empty) {
      const why = empty ? [`${files.length === 1 ? `${files[0].name} is` : 'These files are'} empty: nothing was opened.`, ...not] : not;
      const said = (why.length ? why.join(' ') : NOTHING_TO_OPEN) + (tables ? ' A table of waters is opened on the Batch tab, or dropped there.' : '');
      // Under a window the status line is not seen.
      if (ui.galleryOpen()) ui.gallerySay(said); else setStatus(said, 'warn');
      return;
    }
    if (ui.galleryOpen()) $('rtmGallery').close();
    const older = files.filter((f) => f.older).map((f) => f.name.split('/').pop());
    const notes = [...(older.length ? [RtmFiles.olderSaid(older)] : []), ...not];
    if (theirs) { ui.pqTakeFiles(phreeqc, notes); return; }
    if (notes.length) {
      state.textNote = notes.join(' ');
      if (not.length) state.textNoteTone = 'warn';
    }
    openFiles(files, origin);
  }
  /** Of files there was no room for, [{ name, size }], what is said: the size is why, or how many they are. */
  function leftOut(over) {
    if (over.length === 1 && over[0].size > DROP_MAX_BYTES) return RtmFiles.tooLarge(over[0].name, over[0].size, DROP_MAX_BYTES);
    const limit = `what is opened at once is ${DROP_MAX_FILES} files and ${RtmFiles.sizeSaid(DROP_MAX_BYTES)} at most`;
    const [first] = [...over].sort((a, b) => b.size - a.size);
    if (over.length === 1) return `${first.name}, ${RtmFiles.sizeSaid(first.size)}, was left out: ${limit}.`;
    return `${over.length} files were left out, the largest ${first.name} with ${RtmFiles.sizeSaid(first.size)}: ${limit}.`;
  }

  /** A model text, or skbrtm's files, however they arrived: [{name, text}], and what was chosen or dropped. */
  function openFiles(files, origin = '') {
    const skbrtm = isSkbrtm(files);
    let next;
    let said = '';
    let ranIn = null;
    let from = '';
    let origins = null;
    if (skbrtm) {
      let res;
      try {
        res = RtmImport.convert(files);
      } catch (e) {
        setStatus(`These could not be opened as skbrtm databases: ${e.message}`, 'error');
        return;
      }
      next = res.text;
      ranIn = res.timeUnit;
      origins = res.origins || null;
      // Named for what was opened: the .zip or the folder, else the script, else the first database.
      from = origin || (files.find((f) => /\.py$/i.test(f.name)) || files[0]).name;
      const n = files.filter((f) => /\.py$/i.test(f.name) || RtmImport.isDatabase(f.text)).length;
      said = `Opened ${n} skbrtm file${n === 1 ? '' : 's'} as one model.`
        + (res.warnings.length ? ` ${res.warnings.length} thing${res.warnings.length === 1 ? '' : 's'} that `
          + 'skbrtm would read differently, or that needs a look, are noted at the top of the text.' : '');
    } else {
      // The model among the texts that came with it.
      const pick = files.find((f) => RtmLibrary.isModel(f.text)) || files.find((f) => /\.rtm$/i.test(f.name)) || files[0];
      if (files.length > 1) {
        // Said with what the compile has to say.
        state.textNote = `${pick.name} was opened; the other ${files.length === 2 ? 'file is' : `${files.length - 1} files are`} no model text.`
          + (state.textNote ? ` ${state.textNote}` : '');
      }
      next = pick.text;
      from = pick.name;
    }
    /*
      skbrtm counts in seconds, and so does the model made of its files; the
      script's t_span says what it ran for in a unit of its own, and the run
      is shown in that: ten years in years.
    */
    if (ranIn) {
      const sym = { seconds: 's', minutes: 'min', hours: 'h', days: 'd', years: 'a' }[ranIn];
      if (sym) state.timeIn = sym === 's' ? '' : sym;
    }
    const name = String(from).replace(/^.*[\\/]/, '');
    takeText(next, { opened: { kind: 'file', name: name || 'the file', origins }, fileName: `${name.replace(/\.[^.]*$/, '') || 'model'}.rtm`, said });
  }

  /* ---------------------------------------------------------------------
     A model in a link
     --------------------------------------------------------------------- */
  /*
    AN ADDRESS THAT OPENS THE PAGE ON A MODEL (the rules are rtm-link.js):
    #example=<id> for an example as it comes, #model=<the text, packed> for
    any other. Copy link writes the one for the text as it stands.

    The address is read when the page starts and whenever it changes under
    the page. An example is the page's own text, and is opened as the picker
    opens it. A text carried in the address is somebody else's until the
    reader takes it: the page makes a model's equations into code, so a text
    reaches the compiler by an act of the reader's -- typed, pasted, a file
    chosen -- and following a link is not one. The text is unpacked, measured
    and offered in a line over the model text, and Open it is the act; Leave
    it lets it go. Either way the part after the # is taken off the address,
    so that the page loaded again opens on the work kept, not on the link
    once more. An address that names a section of the Help is the Help's
    (rtm-ui-help.js helpAt), and is left as it is.
  */
  // An address past this many characters is one some mail and chat programs cut short.
  const LINK_LONG = 2000;
  let linked = null;          // the text a link brought, offered and not yet taken

  /** An address of the page that opens it on the text as it stands, on the clipboard. */
  async function copyLink() {
    const text = $('rtmText').value;
    if (!text.trim()) { setStatus('There is no model text to make a link to.', 'warn'); return; }
    const e = EXAMPLES.find((x) => x.text === text);
    const here = location.href.replace(/#.*$/, '');
    const making = e ? Promise.resolve(`${here}${RtmLink.hashFor({ example: e.id })}`)
      : RtmLink.pack(text).then((packed) => `${here}${RtmLink.hashFor({ packed })}`);
    let copied = false;
    // Handed to the clipboard as a promise, where a browser takes one: the press is then still the reason for the
    // copy when the text has been packed, which a browser that counts the time since the press would otherwise refuse.
    if (typeof ClipboardItem === 'function' && navigator.clipboard && navigator.clipboard.write) {
      try {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': making.then((url) => new Blob([url], { type: 'text/plain' })),
        })]);
        copied = true;
      } catch (err) { copied = false; }
    }
    let url;
    try { url = await making; } catch (err) {
      setStatus(`The link could not be made: ${err.message}`, 'error');
      return;
    }
    if (!copied) copied = await toClipboard(url);
    if (!copied) {
      setStatus('The link could not be put on the clipboard: the browser would not allow it.', 'warn');
      return;
    }
    if (e) { setStatus(`A link to the example “${e.label}” is on the clipboard.`, 'ok'); return; }
    setStatus(`A link that carries the model text is on the clipboard: an address of ${url.length.toLocaleString('en')} characters.`
      + (url.length > LINK_LONG ? ' Some mail and chat programs cut an address that long; Save… and the file are the way round them.' : ''),
    'ok');
  }

  /** The line over the text: the model a link brought, offered; or why a link brought none. */
  function showLinked(failed) {
    const note = $('rtmLinkNote');
    if (!note) return;
    if (!linked && !failed) { note.hidden = true; return; }
    if (failed) $('rtmLinkText').textContent = failed;
    else {
      const title = asideTitle(linked);
      const lines = linked.split('\n').length;
      $('rtmLinkText').textContent = `A link brought a model text, “${title}”: ${lines.toLocaleString('en')} line${lines === 1 ? '' : 's'}, `
        + `${linked.length.toLocaleString('en')} characters. It is not in the page until you open it.`;
    }
    $('rtmLinkOpen').hidden = !!failed;
    $('rtmLinkLeave').textContent = failed ? 'Close' : 'Leave it';
    note.hidden = false;
  }

  /** The model a link brought, taken: opened as a file is, the text there put aside first. */
  function linkOpen() {
    const text = linked;
    linked = null;
    showLinked();
    if (text) takeText(text, { opened: { kind: 'link' } });
  }

  /** What the page's address asks for, done; the part after its # taken off it. */
  async function openLink() {
    const what = typeof RtmLink !== 'undefined' ? RtmLink.readHash(location.hash) : null;
    if (!what) { ui.helpAt(location.hash.slice(1)); return; }
    try { history.replaceState(null, '', location.href.replace(/#.*$/, '')); } catch (e) { /* an address that stays as it is */ }
    showTab('model');
    if (what.example) {
      const e = EXAMPLES.find((x) => x.id === what.example);
      if (!e) { showLinked(`The link names an example the page does not have: ${what.example}.`); return; }
      linked = null;
      showLinked();
      if ($('rtmText').value === e.text) return;
      $('rtmExample').value = e.id;
      chooseExample(e.id);
      return;
    }
    let text;
    try {
      // As a text box holds a text: its lines ended one way.
      text = (await RtmLink.unpack(what.model)).replace(/\r\n?/g, '\n');
    } catch (e) {
      linked = null;
      showLinked(`The model in the link could not be read: ${e.message}. Nothing was opened.`);
      return;
    }
    if (text === $('rtmText').value) {
      linked = null;
      showLinked('The model in the link is the text already here.');
      return;
    }
    linked = text;
    showLinked();
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:textChanged': () => {
      state.text = $('rtmText').value;
      // Typing goes on with this text: the offer of the one put aside goes, the picker keeps it.
      showAside(null);
      // Synchronously, not on the compile's timer: the textarea's own text is
      // transparent while the colouring is on, so the coloured copy is what
      // the reader is watching themselves type.
      renderHighlight();
      ui.scheduleCompile(400);
    },
    'rtm:syntaxToggle': (ev, el) => { state.syntax = !!el.checked; applySyntaxMode(); saveState(); },
    'rtm:lineNumbersToggle': (ev, el) => { state.lineNumbers = !!el.checked; applyLineNumbers(); saveState(); },
    'rtm:resetModel': () => {
      const kept = putAside(RTM_DEFAULT_MODEL);
      setOpened({ text: RTM_DEFAULT_MODEL, kind: 'reset' });
      state.text = RTM_DEFAULT_MODEL;
      state.modelName = null;
      $('rtmText').value = state.text;
      renderHighlight();
      // As on a first visit: no example's name, what it says of itself, or the view it asks for.
      $('rtmExample').value = '';
      $('rtmExampleAbout').hidden = true;
      state.picked = [];
      anotherModel();
      applyExampleView(null);
      showAside(kept);
      ui.scheduleCompile(0);
    },
    'rtm:chooseExample': (ev, el) => {
      if (el.value.startsWith('mine:')) ui.openMine(el.value.slice(5));
      else if (el.value.startsWith('aside:')) bringBack(Number(el.value.slice(6)));
      else chooseExample(el.value);
    },
    'rtm:bringBack': () => bringBack(0),
    'rtm:changesToggle': () => { changesOpen = !changesOpen; showChanges(); },
    'rtm:changesCopy': () => copyChanges(),
    'rtm:loadFile': () => $('rtmFile').click(),
    'rtm:fileChosen': (ev) => { fileChosen(ev); },
    'rtm:saveFile': () => saveFile(),
    'rtm:copyLink': () => { copyLink(); },
    'rtm:linkOpen': () => linkOpen(),
    'rtm:linkLeave': () => { linked = null; showLinked(); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    EXAMPLES, renderExamples, chooseExample, takeText, anotherModel, clockBegins, openExampleView, colouredText, renderLineNumbers, applyLineNumbers,
    renderHighlight, applySyntaxMode, loadAside, asideWhen, putAside, showAside, bringBack, forgetAside, asideAgain, worthKeeping, textTitle, asideTitle, changesCount, changeEl, toClipboard,
    leftOut, ASIDE_MAX, loadOpened, setOpened, openedIs, showChanges,
    saveFile, DROP_MAX_FILES, DROP_MAX_BYTES, readFiles, takeFiles, initDrop, openLink,
  });
}(RtmUI));
